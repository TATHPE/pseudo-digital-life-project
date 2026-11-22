/**
 * 图记忆：PPR 多跳扩展（2026-11-22，对照 Lysmor 的 ppr_expand 实现）。
 *
 * 为什么要有它：`memory_links` 建表很久、写侧也有（nightly 的 contradicts/supersede、
 * interpret 的 related、人判的 supersede），但**读取只有一跳、cap 2** ——
 * 「想起一个，顺着想到另一个，再想到第三个」做不到。真实的回想常常是两跳以上的：
 * 朋友的朋友、起因的后果、同一件事的另一面。
 *
 * 算法：标准 Personalized PageRank（重启到种子）：
 *
 *   r_{t+1} = (1-α)·seed + α·Wᵀr_t
 *
 * α=0.55 / 12 轮，与 Lysmor 取值一致。理由：α 是传播概率，(1-α)=0.45 是重启概率；
 * 0.55²·0.45 ≈ 13.6%（两跳还留得住），0.55³ ≈ 7.5%（三跳已很弱），
 * 0.55^12 ≈ 0.0008（12 轮后收敛到没有意义）。不会无限蔓延。
 *
 * 边界一条不少（全是旧实现已有的约束，不放宽）：
 *   · 只走有效边（valid_to 空或未过期）—— 作废的边不能把人带偏
 *   · 只说得出 why 的边（`why` 为空的不载入）—— 说不清为什么连的边不参与回想
 *   · 只扩 active/fading（在 retrieve 侧按 stage 过滤，dormant 走 flashback 那条路）
 * 新增一条：
 *   · 每条扩展都要能说出**经过哪条边**（多源 BFS 的最短路径第一跳）。
 *     宁可少给一条，也不给「不知道怎么就想到的」。
 */
import type { DatabaseSync } from "node:sqlite";

/** 一条邻接（双向表里的一侧）。weight 参与传播分配，不参与是否连通的判断。 */
export interface GraphLink {
  to: number;
  rel: string;
  weight: number;
  why: string;
}

export interface Graph {
  /** 双向邻接：A—B 的边在 A、B 两边各存一份 */
  adj: Map<number, GraphLink[]>;
  /** 有边的节点数（0 表示图是空的，调用方可以提前返回） */
  nodes: number;
}

/** 载入有效边。`why` 为空的边不载 —— 与 listLinks/expandByLinks 的口径一致。 */
export function loadGraph(db: DatabaseSync, now = new Date()): Graph {
  const rows = db.prepare(
    `SELECT src_id, dst_id, rel, weight, why FROM memory_links
      WHERE (valid_to IS NULL OR julianday(valid_to) > julianday(?))
        AND why IS NOT NULL AND why <> ''`,
  ).all(now.toISOString()) as Array<{ src_id: number; dst_id: number; rel: string; weight: number; why: string }>;
  const adj = new Map<number, GraphLink[]>();
  const push = (from: number, l: GraphLink) => {
    const arr = adj.get(from);
    if (arr) arr.push(l);
    else adj.set(from, [l]);
  };
  for (const r of rows) {
    const w = Number(r.weight);
    const why = String(r.why);
    push(r.src_id, { to: r.dst_id, rel: r.rel, weight: w, why });
    push(r.dst_id, { to: r.src_id, rel: r.rel, weight: w, why });
  }
  return { adj, nodes: adj.size };
}

export interface PprOpts {
  /** 传播概率（0.55 与 Lysmor 一致）；1.0 = 不重启，2 跳起归零 */
  alpha?: number;
  /** 迭代轮数（12 轮后 0.55^12 ≈ 0.0008） */
  iters?: number;
}

/**
 * 标准 PPR，纯函数便于单测。
 *
 * 注意：种子的份额是「重启分量 + 从邻居传回来的分量」之和 —— 所以种子自己永远排第一，
 * 但不会吃掉全部（这正是 PPR 与「只返回邻居」的区别）。
 */
export function pprRanks(g: Graph, seeds: readonly number[], opts: PprOpts = {}): Map<number, number> {
  const alpha = opts.alpha ?? 0.55;
  const iters = opts.iters ?? 12;
  const uniq = [...new Set(seeds.filter((s) => g.adj.has(s)))];
  if (!uniq.length) return new Map();
  const boost = (1 - alpha) / uniq.length;
  let rank = new Map<number, number>(uniq.map((s) => [s, 1 / uniq.length]));
  for (let it = 0; it < iters; it++) {
    const next = new Map<number, number>();
    for (const s of uniq) next.set(s, boost);
    for (const [id, v] of rank) {
      if (v <= 0) continue;
      const nb = g.adj.get(id);
      if (!nb || !nb.length) continue;
      const total = nb.reduce((s, l) => s + Math.max(0, l.weight), 0) || nb.length;
      for (const l of nb) {
        const share = alpha * v * (Math.max(0, l.weight) / total);
        next.set(l.to, (next.get(l.to) ?? 0) + share);
      }
    }
    rank = next;
  }
  return rank;
}

/** 一次多源 BFS：返回「每个可达节点 → 从种子到它的最短路径第一跳」。 */
export interface Hop {
  from: number;
  to: number;
  rel: string;
  why: string;
}

export function firstHops(g: Graph, seeds: readonly number[]): Map<number, Hop> {
  const start = [...new Set(seeds.filter((s) => g.adj.has(s)))];
  const out = new Map<number, Hop>();
  if (!start.length) return out;
  const prev = new Map<number, { from: number; link: GraphLink }>();
  const seen = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const cur = queue.shift() as number;
    for (const l of g.adj.get(cur) ?? []) {
      if (seen.has(l.to)) continue;
      seen.add(l.to);
      prev.set(l.to, { from: cur, link: l });
      queue.push(l.to);
    }
  }
  // 回溯：从每个节点往种子方向走，最后一次赋值的 hop 就是第一跳
  for (const node of prev.keys()) {
    let cur = node;
    let hop: Hop | null = null;
    for (;;) {
      const p = prev.get(cur);
      if (!p) break;
      hop = { from: p.from, to: cur, rel: p.link.rel, why: p.link.why };
      cur = p.from;
    }
    if (hop) out.set(node, hop);
  }
  return out;
}
