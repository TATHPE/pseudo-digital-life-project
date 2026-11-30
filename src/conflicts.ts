/**
 * 矛盾的裁决落地（2026-11-21）。
 *
 * 缺口：抽检卡（surface.ts::reviewQueue）点「拆掉」只走 `cutLink` ——
 * 作废的是**那根线**（memory_links.valid_to）+ 拉黑，两条记忆仍然
 * `status='active'`、仍然被召回、confidence 都停在 0.6。
 * 也就是说：人判了「这两句对不上」，但**谁对谁错从没落库**。
 *
 * 这个模块补写侧。三条纪律：
 *  ① **只动被取代的那条**：写 `valid_to` + `superseded_by` + `status='archived'`，
 *    另一条只抬一点信心；不删、不改原文（02 §8.3：有止期 = 已了结，历史仍查得到）。
 *  ② **taint 单向**：外部内容（taint=external）不能推翻内部记忆 ——
 *    网页上那句话不能把「她答应过的事」判成错的。
 *  ③ **判过就不再判**：任一条已归档 / 已有止期 → E_ALREADY，避免同一对反复写事件。
 *
 * 为什么它能立刻生效：检索侧全部按 `status='active'` 取
 * （retrieve.ts:109/181/403、store.ts:125/142/183），归档一写就查不到了。
 */
import type { DatabaseSync } from "node:sqlite";
import { linkIfNew } from "./links.ts";
import { readMeta } from "./embedindex.ts";
import { transaction } from "./db.ts";

export interface ResolveInput {
  /** 判为准的那条 */
  keepId: number;
  /** 判为错的那条（会被归档，不删） */
  dropId: number;
  /** 人给的理由，≤60 字，落在 supersedes 边上 */
  why?: string;
}

export type ResolveCode = "E_SAME" | "E_NOT_FOUND" | "E_ALREADY" | "E_STALE" | "E_TAINT_DIRECTION";

export interface ResolveResult {
  ok: boolean;
  code?: ResolveCode;
  kept?: number;
  dropped?: number;
  note?: string;
}

const BLOCK_KEY = "links_blocked";

/**
 * 两个方向一起拉黑：夜里重建边时不用猜方向。
 * 只拉黑 contradicts —— 别的 rel 是规则推出来的，人没判过。
 */
function blockContradicts(db: DatabaseSync, a: number, b: number): void {
  const cur = String(readMeta(db, BLOCK_KEY) ?? "");
  const set = new Set(cur.split(String.fromCharCode(10)).filter(Boolean));
  set.add(`${a}:${b}:contradicts`);
  set.add(`${b}:${a}:contradicts`);
  db.prepare("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(BLOCK_KEY, [...set].join(String.fromCharCode(10)));
}

function resolveConflictInner(db: DatabaseSync, input: ResolveInput, now = new Date()): ResolveResult {
  const keepId = Number(input.keepId);
  const dropId = Number(input.dropId);
  if (!Number.isInteger(keepId) || !Number.isInteger(dropId) || keepId <= 0 || dropId <= 0) {
    return { ok: false, code: "E_NOT_FOUND" };
  }
  if (keepId === dropId) return { ok: false, code: "E_SAME" };

  const rows = db
    .prepare("SELECT id, taint, status, valid_to, superseded_by FROM memories WHERE id IN (?,?)")
    .all(keepId, dropId) as Array<{ id: number; taint: string | null; status: string; valid_to: string | null; superseded_by: number | null }>;
  const keep = rows.find((r) => Number(r.id) === keepId);
  const drop = rows.find((r) => Number(r.id) === dropId);
  if (!keep || !drop) return { ok: false, code: "E_NOT_FOUND" };
  if (keep.status !== "active" || keep.valid_to || keep.superseded_by) return { ok: false, code: "E_STALE" };
  if (drop.status !== "active" || drop.valid_to || drop.superseded_by) return { ok: false, code: "E_ALREADY" };

  // taint 单向：外部来的不能当"更可信"的那条
  if ((keep.taint ?? "trusted") === "external" && (drop.taint ?? "trusted") === "trusted") {
    return { ok: false, code: "E_TAINT_DIRECTION" };
  }

  const ts = now.toISOString();
  const why = String(input.why ?? "人判：这条为准").slice(0, 60);

  // ① 被取代的那条：止期 + 取代链 + 归档（不删，历史仍查得到）
  db.prepare("UPDATE memories SET valid_to=?, superseded_by=?, status='archived', updated_at=? WHERE id=?")
    .run(ts, keepId, ts, dropId);

  // ② 判为准的那条：抬一点信心，证明它不是白赢的
  db.prepare("UPDATE memories SET confidence=MIN(1,confidence+0.05), updated_at=? WHERE id=?").run(ts, keepId);

  // ③ 取代边（方向：keep → drop，与 nightly 的 supersede 分支同向）
  linkIfNew(db, keepId, dropId, "supersedes", 1, why, now);

  // ④ 作废那根矛盾线（两个方向都止期），并拉黑，避免夜里被重建
  db.prepare(
    "UPDATE memory_links SET valid_to=? WHERE rel='contradicts' AND ((src_id=? AND dst_id=?) OR (src_id=? AND dst_id=?))",
  ).run(ts, keepId, dropId, dropId, keepId);
  blockContradicts(db, keepId, dropId);

  // ⑤ 留痕：谁判的、判成什么
  db.prepare("INSERT INTO events(ts,kind,actor,target,payload,ok) VALUES(?,?,?,?,?,1)")
    .run(ts, "conflict_resolved", "user", `${keepId}<${dropId}`, why);

  return {
    ok: true,
    kept: keepId,
    dropped: dropId,
    note: "后者归档（不删，历史仍查得到），前者抬信心",
  };
}

/** 人判矛盾：状态、关系边、黑名单、审计事件要么一起落库，要么整体回滚。 */
export function resolveConflict(db: DatabaseSync, input: ResolveInput, now = new Date()): ResolveResult {
  return transaction(db, () => resolveConflictInner(db, input, now));
}

/** 有待人判的矛盾吗：给 CLI / 面板报个数，不让"没人判"这件事静默过去 */
export function pendingConflicts(db: DatabaseSync, limit = 20): Array<{ src_id: number; dst_id: number; why: string | null }> {
  return db
    .prepare(
      `SELECT l.src_id, l.dst_id, l.why FROM memory_links l
       JOIN memories a ON a.id=l.src_id JOIN memories b ON b.id=l.dst_id
       WHERE l.rel='contradicts' AND l.valid_to IS NULL
         AND a.status='active' AND b.status='active'
         AND a.valid_to IS NULL AND b.valid_to IS NULL
         AND a.superseded_by IS NULL AND b.superseded_by IS NULL
       ORDER BY l.created_at DESC LIMIT ?`,
    )
    .all(limit) as Array<{ src_id: number; dst_id: number; why: string | null }>;
}
