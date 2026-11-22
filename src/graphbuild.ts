/**
 * 建 related 边（2026-11-22）。PPR 多跳的**前置条件**。
 *
 * 为什么必须有它：`memory_links` 的 CHECK 允许四种 rel，但真实生产者只有三种 ——
 * contradicts（夜间·极性相反）、supersedes（夜间/人判/解释·新顶旧）、
 * derived_from（解释·来自哪些记忆）。**related 零个写入方**。
 * 所以 `memory_links` 长期 0 条，`expandByLinks` 的一跳扩展、以及刚接的 PPR，
 * 一直在空图上跑。
 *
 * 为什么不用"越像越连"：真实库实测（2026-11-22，23 条记忆 253 对）——
 * cos ≥ 0.92 有 131 对，全是「进程被杀 X 分钟」这类重复记录。
 * 把它们连成 related，等于把「同一件事的重复记录」冒充「相关记忆」，
 * 图和记忆一样冗余。**高相似度该走 nightly 的 near-dup 合并（supersede），不是建边。**
 *
 * 所以区间是两头都卡：
 *   [minCos, maxCos) = 相关但不重复 → related
 *   ≥ maxCos → 跳过（留给 supersede 合并）
 *   < minCos → 跳过（不相关）
 *
 * 确定性，不经模型：cos 阈值 + 字面重叠都算得出来，不需要"判断"。
 * 幂等：走 linkIfNew（ON CONFLICT 只刷新 weight/why），配 links_blocked 黑名单。
 */
import type { DatabaseSync } from "node:sqlite";
import { linkIfNew } from "./links.ts";

export interface BuildOpts {
  /** 低于这个不算"相关"（默认 0.75） */
  minCos?: number;
  /** 高于这个交给 near-dup 合并，不建 related（默认 0.92，与 02 §8.3.3 的取代阈值一致） */
  maxCos?: number;
  /** 每个节点最多建几条（按 cos 降序），防稠密轰炸（默认 3） */
  perNode?: number;
  /** 只算不写 */
  dryRun?: boolean;
  now?: Date;
}

export interface BuiltEdge {
  a: number;
  b: number;
  cos: number;
  lit: number;
}

export interface BuildReport {
  /** 有向量的 active 记忆数 */
  nodes: number;
  /** 实际比较过的对数 */
  pairs: number;
  /** 新建/刷新的边数 */
  built: number;
  /** 太像而跳过（该走 supersede 的） */
  skippedDup: number;
  /** 被 links_blocked 拦下（人拆过的线永不接回） */
  skippedBlocked: number;
  /** 算出来了但被 perNode 上限挤掉的 */
  skippedCap: number;
  edges: BuiltEdge[];
}

/** 字面重叠：bigram 集合的 Jaccard，用来给 why 补第二个判据（J-3b 要求可核对的数字） */
function literalOverlap(a: string, b: string): number {
  const grams = (s: string): Set<string> => {
    const t = s.replace(/[\s，。！？、；：""''（）()【】\[\]…—,.]/g, "");
    const out = new Set<string>();
    for (let i = 0; i + 2 <= t.length; i++) out.add(t.slice(i, i + 2));
    return out;
  };
  const A = grams(a);
  const B = grams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

const vecOf = (b: Uint8Array): Float32Array => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);

const cosOf = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
};

export function buildRelatedLinks(db: DatabaseSync, opts: BuildOpts = {}): BuildReport {
  const minCos = opts.minCos ?? 0.75;
  const maxCos = opts.maxCos ?? 0.92;
  const perNode = Math.max(1, opts.perNode ?? 3);
  const now = opts.now ?? new Date();
  const report: BuildReport = { nodes: 0, pairs: 0, built: 0, skippedDup: 0, skippedBlocked: 0, skippedCap: 0, edges: [] };

  const rows = db.prepare(
    `SELECT m.id, m.text, v.embedding
       FROM memories m JOIN vec_memories v ON v.memory_id = m.id
      WHERE m.status='active' AND m.stage IN ('active','fading')`,
  ).all() as Array<{ id: number; text: string; embedding: Uint8Array }>;
  report.nodes = rows.length;
  if (rows.length < 2) return report;

  // 先算出所有候选对（一次 O(n²)，n 小；超大会提前在调用方拦），再按节点限额落边
  type Cand = { a: number; b: number; cos: number; lit: number };
  const byNode = new Map<number, Cand[]>();
  for (let i = 0; i < rows.length; i++) {
    const ra = rows[i]!;
    const va = vecOf(ra.embedding);
    for (let j = i + 1; j < rows.length; j++) {
      const rb = rows[j]!;
      report.pairs++;
      const c = cosOf(va, vecOf(rb.embedding));
      if (c >= maxCos) { report.skippedDup++; continue; }
      if (c < minCos) continue;
      const cand: Cand = { a: ra.id, b: rb.id, cos: c, lit: literalOverlap(ra.text, rb.text) };
      for (const id of [ra.id, rb.id]) {
        const arr = byNode.get(id);
        if (arr) arr.push(cand);
        else byNode.set(id, [cand]);
      }
    }
  }

  // 按节点限额：按 cos 从高到低贪心，**两端都还没满**才建 ——
  // 语义是"每个节点最多 perNode 条"，不是"任一端选中就建"（后者会让中心节点爆度）。
  const all = [...byNode.values()].flat().sort((x, y) => y.cos - x.cos);
  const candSeen = new Set<Cand>();
  const picked: Cand[] = [];
  const deg = new Map<number, number>();
  for (const c of all) {
    if (candSeen.has(c)) continue;
    candSeen.add(c);
    const da = deg.get(c.a) ?? 0;
    const dbDeg = deg.get(c.b) ?? 0;
    if (da >= perNode || dbDeg >= perNode) {
      report.skippedCap++;
      continue;
    }
    deg.set(c.a, da + 1);
    deg.set(c.b, dbDeg + 1);
    picked.push(c);
  }

  const chosen = picked.sort((x, y) => y.cos - x.cos);
  for (const c of chosen) {
    report.edges.push({ a: c.a, b: c.b, cos: +c.cos.toFixed(3), lit: +c.lit.toFixed(2) });
    if (opts.dryRun) continue;
    const why = `cos ${c.cos.toFixed(2)}·字面 ${c.lit.toFixed(2)} 向量相近`;
    const w = +(c.cos * 0.9 + c.lit * 0.1).toFixed(3);
    if (linkIfNew(db, c.a, c.b, "related", w, why, now)) report.built++;
    else report.skippedBlocked++;
  }
  if (opts.dryRun) report.built = chosen.length;
  return report;
}
