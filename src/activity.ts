/**
 * 她自己的日子（2026-11-22，活动自由）。
 *
 * 为什么要有它：beat 管「要不要跟主人说话」，感知层管「看不看外面」，
 * standing 管「到点跑哪段脚本」—— 三者都是**程序安排**的事。
 * 「她想做什么就去做」这一层一直是空的：她只能等被问、等被挂单。
 *
 * 边界（与 beat / 感知层同一哲学：**模型决策、程序护栏**）：
 *   · 她决定**做不做、做什么** —— 由注入的 `choose` 决定（默认实现调模型），
 *     这个文件里没有任何一行写死"这一次该做哪件"；
 *   · 程序决定**能不能**（静默时段 / 每日次数 / 冷却）；
 *   · 每件事都留痕（event + 回执）；**「什么都不做」也是一个决定，也要留痕**。
 *
 * 三个活动（v1，全部只用已有能力，不开新权限面）：
 *   look       看看外面 —— 跑一次感知采样（配额/窗口由感知层自己管）
 *   reminisce  想点什么 —— 从最久没被想起的记忆里捞一条，并真的加固它
 *   rest       什么都不做 —— 待着
 */
import type { DatabaseSync } from "node:sqlite";
import { localDay } from "./localday.ts";
import { inQuietHours, DEFAULT_PROFILE } from "./heartbeat.ts";
import { meta, setMeta } from "./db.ts";
import { pushReceipt } from "./notify.ts";
import { remember, reinforce } from "./store.ts";
import { PERCEPTION_WINDOW, type SampleReport } from "./perception.ts";

export type ActivityId = "look" | "reminisce" | "rest";

export interface ActivityDef {
  id: ActivityId;
  title: string;
  hint: string;
}

export const ACTIVITIES: readonly ActivityDef[] = [
  { id: "look", title: "看看外面", hint: "读点东西，了解一下今天外面发生了什么" },
  { id: "reminisce", title: "想点什么", hint: "翻一条很久没想起的旧事" },
  { id: "rest", title: "什么都不做", hint: "待着。不做事也是一个决定" },
] as const;

export interface ChoiceContext {
  now: Date;
  /** 主人已经多少小时没说话（判定空闲的原料；没人说过话时为 null） */
  idleHours: number | null;
  /** 最近做过的几件（让她别连着做同一件） */
  recent: ActivityId[];
  options: readonly ActivityDef[];
}

export interface ActivityChoice {
  id: ActivityId;
  why: string;
  tokens?: number;
}

/** 决策函数。默认实现由 CLI 用模型装配；测试注入 stub。 */
export type Chooser = (ctx: ChoiceContext) => Promise<ActivityChoice>;

export interface ActivityDeps {
  db: DatabaseSync;
  home: string;
  dataRoot: string;
  now?: Date;
  choose: Chooser;
  /** 跑一次感知采样（CLI 注入装配好的 runSample；不传 = 没有感官，look 会如实跳过） */
  sample?: (now: Date) => Promise<SampleReport>;
  /**
   * 让她对着真实内容说一句话（reminisce 用）。
   *
   * 为什么必须有：2026-11-22 实测暴露 —— 选活动时她看不到库里有什么，
   * 于是理由编成「回忆大学时代的第一次编程经验」，而实际翻出来的是「进程被杀 25 分钟」。
   * **回执里那句理由是会被主人看到的**，编造等于对着主人撒谎。
   * 现在改成：先把真实记忆摆给她，再让她说（说之前看得见，就编不出来）。
   * 不传则只翻出来、不生成感想（降级，绝不代她编）。
   */
  think?: (prompt: string) => Promise<{ text: string; tokens: number }>;
  maxPerDay?: number;
  cooldownMin?: number;
  /** 只预览她的决定，不执行、不计数、不留痕 */
  dryRun?: boolean;
  /** 主人最后一次说话的时间（空闲判定用） */
  lastUserAt?: Date | null;
}

export interface ActivityReport {
  ok: boolean;
  skipped?: "quiet" | "budget" | "cooldown" | "cap";
  activity?: ActivityId;
  why?: string;
  tokens?: number;
  detail?: string;
  receiptId?: string;
}

const DEFAULT_MAX_PER_DAY = 3;
const DEFAULT_COOLDOWN_MIN = 120;

/**
 * 此刻真的能做哪些事。
 *
 * 为什么要在让她选之前过滤：`look` 依赖感知窗口（08:00–22:00），比活动的静默门
 * （23:30–08:00）窄。不过滤的话，她在 22:30 会选「看看外面」，然后必然失败 ——
 * 那不是自由，是让她选了件做不成的事（2026-11-22 真实踩到：22:52 选了 look，
 * 采样如实回了 skipped=quiet）。**给她真实的可选项，比事后解释失败更尊重她。**
 */
export function availableActivities(now: Date): ActivityDef[] {
  const m = now.getHours() * 60 + now.getMinutes();
  const canLook = m >= PERCEPTION_WINDOW.startMin && m < PERCEPTION_WINDOW.endMin;
  return ACTIVITIES.filter((a) => a.id !== "look" || canLook);
}

/** 最近做过什么：从 events 里取（最多 3 条，供 chooser 参考） */
function recentActivities(db: DatabaseSync, limit = 3): ActivityId[] {
  const rows = db.prepare(
    "SELECT target FROM events WHERE kind='activity' ORDER BY id DESC LIMIT ?",
  ).all(limit) as Array<{ target: string | null }>;
  return rows.map((r) => r.target as ActivityId).filter((x): x is ActivityId => !!x);
}

/** 从最久没被想起的记忆里挑一条（排除契约层：那些是要办的事，不是"旧事"） */
function pickOldMemory(db: DatabaseSync): { id: number; text: string } | null {
  return (db.prepare(
    `SELECT id, text FROM memories
      WHERE status='active' AND stage IN ('active','fading') AND layer <> 'contract'
      ORDER BY recall_count ASC, julianday(last_decay_at) ASC, id ASC
      LIMIT 1`,
  ).get() as { id: number; text: string } | undefined) ?? null;
}

/**
 * 跑一次「她自己的时间」。
 *
 * 顺序刻意是：门禁 → 她决定 → 执行 → 留痕。**门禁在决定之前**——
 * 不该让她在静默时段被叫起来做选择（那也是一种打扰）。
 */
export async function runActivity(deps: ActivityDeps): Promise<ActivityReport> {
  const now = deps.now ?? new Date();
  const db = deps.db;
  const maxPerDay = Math.max(1, deps.maxPerDay ?? DEFAULT_MAX_PER_DAY);
  const cooldownMin = Math.max(0, deps.cooldownMin ?? DEFAULT_COOLDOWN_MIN);

  // ① 作息门：与 beat 共用一套静默时段（23:30–08:00）。她夜里不做自己的事。
  const minuteOfDay = now.getHours() * 60 + now.getMinutes();
  if (inQuietHours(minuteOfDay, DEFAULT_PROFILE)) return { ok: false, skipped: "quiet" };

  // ② 配额门 / 冷却门
  const day = localDay(now);
  const used = Number(meta(db, `activity_sessions_${day}`) ?? "0");
  if (used >= maxPerDay) return { ok: false, skipped: "cap" };
  const lastAt = meta(db, "activity_last_at");
  if (lastAt) {
    const gap = now.getTime() - Date.parse(lastAt);
    if (Number.isFinite(gap) && gap >= 0 && gap < cooldownMin * 60_000) {
      return { ok: false, skipped: "cooldown" };
    }
  }

  // ③ 她决定（这一步是"自由"的所在：本文件不指定结果）
  const idleHours = deps.lastUserAt
    ? Math.max(0, (now.getTime() - deps.lastUserAt.getTime()) / 3_600_000)
    : null;
  const choice = await deps.choose({
    now, idleHours, recent: recentActivities(db), options: availableActivities(now),
  });

  if (deps.dryRun) {
    const label = ACTIVITIES.find((a) => a.id === choice.id)?.title ?? choice.id;
    return { ok: true, activity: choice.id, why: choice.why, tokens: choice.tokens ?? 0, detail: `（dry-run）如果真跑，她会${label}` };
  }

  // ④ 执行
  let ok = true;
  let skipped: ActivityReport["skipped"];
  let detail = "";
  if (choice.id === "look") {
    if (!deps.sample) {
      ok = false;
      skipped = "budget";
      detail = "（没有可用的感官：sampler 未装配）";
    } else {
      const r = await deps.sample(now);
      if (!r.ok) {
        ok = false;
        if (r.skipped) skipped = "budget";
        detail = `（没看成：${r.skipped ?? "未知原因"}）`;
      } else {
        detail = `看了 ${r.collected} 条候选，记下 ${r.stored} 条${r.receiptId ? `，回执 ${r.receiptId}` : ""}`;
      }
    }
  } else if (choice.id === "reminisce") {
    const m = pickOldMemory(db);
    if (!m) {
      detail = "（库里还没有什么可想起的）";
    } else {
      // 她在活动里是**真的想起**了这条（读过、留了痕），不是"被检索到"——
      // 所以走 reinforce（reconsolidate 的封装），与 /api/say 的是同一个判据。
      reinforce(db, [m.id], now);
      const shown = String(m.text).replace(/\s+/g, " ").slice(0, 200);
      let thought = "";
      if (deps.think) {
        try {
          const r = await deps.think(
            `你翻到自己以前记的一件事：「${shown}」\n` +
            "用第一人称写一句你此刻的想法（不超过 40 字，口语）。" +
            "只写你从这段话里真能得出的东西，不要添加这段话里没有的情节、时间、地点。" +
            "里面有技术名词（进程名、错误码）就用你自己的话说，别照搬。只输出这一句。",
          );
          thought = String(r.text).trim().replace(/^["「]|["」]$/g, "").slice(0, 60);
          choice.tokens = (choice.tokens ?? 0) + r.tokens;
        } catch { /* 想不出来就只翻出来 */ }
      }
      if (thought) {
        // 她的产出落成一条她自己的记忆（带来源，可回溯到"因为想起了哪条"）。
        // 护栏：低重要性 + 每天最多 3 次 —— 记忆不该互相繁殖成噪音。
        remember(db, {
          layer: "narrative", kind: "episode", text: thought, importance: 1, // importance 是 1–5 的整数（store.ts:64），1 = 最低档
          sourceRef: `mem:${m.id}`, scoredBy: "tool:activity.reminisce", now,
        });
        detail = `想起了 #${m.id}（${shown.slice(0, 30)}），她说：${thought}`;
      } else {
        detail = `想起了 #${m.id}：${shown.slice(0, 40)}`;
      }
    }
  } else {
    detail = "待着，什么也没做";
  }

  // ⑤ 留痕：event（"不做事"也留）+ 回执（人能看到她今天自己做了什么）
  const ts = now.toISOString();
  const label = ACTIVITIES.find((a) => a.id === choice.id)?.title ?? choice.id;
  db.prepare("INSERT INTO events(ts,kind,actor,target,payload,ok) VALUES(?,?,?,?,?,?)")
    .run(ts, "activity", "system", choice.id,
      JSON.stringify({ why: choice.why, detail, tokens: choice.tokens ?? 0, skipped: skipped ?? null }), ok ? 1 : 0);
  const receipt = pushReceipt(deps.home, {
    kind: "activity",
    ok,
    title: `她自己${label}：${detail.slice(0, 80)}`,
    body: `${detail}\n\n为什么：${choice.why}` + (choice.tokens ? `\n\n决策花掉约 ${choice.tokens} token` : ""),
    source: "activity",
  }, now);

  // ⑥ 计数（dry-run 已在上面返回，不占配额）
  setMeta(db, `activity_sessions_${day}`, String(used + 1));
  setMeta(db, "activity_last_at", ts);

  return { ok, ...(skipped ? { skipped } : {}), activity: choice.id, why: choice.why, tokens: choice.tokens ?? 0, detail, receiptId: receipt.id };
}

/**
 * 默认 chooser：让她自己从三个里挑一个。
 *
 * 用 `night` 角色（本地小模型）：这是她的日常，不是要花钱的对话；
 * 模型不可用/输出不合法时**回落到 rest**（不是随机乱做——宁可待着，不要为了显得自主而硬演）。
 */
export function makeChooser(
  chat: (prompt: string) => Promise<{ text: string; tokens: number }>,
): Chooser {
  return async (ctx) => {
    const lines = ctx.options.map((o) => `- ${o.id}：${o.title}（${o.hint}）`).join("\n");
    const prompt = [
      `现在是 ${ctx.now.getHours()}:${String(ctx.now.getMinutes()).padStart(2, "0")}。`,
      ctx.idleHours == null ? "主人今天还没跟你说过话。" : `主人已经 ${ctx.idleHours.toFixed(1)} 小时没说话了。`,
      ctx.recent.length ? `你最近做过：${ctx.recent.join("、")}。` : "",
      "这段时间是你自己的。你可以做一件事，也可以什么都不做：",
      lines,
      "注意：这里的 why 要说的是**你现在为什么想做这件事**（比如「有点安静，想翻翻以前的事」），",
      "不要编造具体回忆内容 —— 你会翻到哪条记忆，由翻的时候才知道。",
      '只输出一行 JSON，不要解释：{"id":"look|reminisce|rest","why":"一句话，说清为什么想做这个"}',
    ].filter(Boolean).join("\n");
    const pool = ctx.options.length ? ctx.options : ACTIVITIES;
    try {
      const r = await chat(prompt);
      const m = String(r.text).match(/\{[\s\S]*\}/);
      if (m) {
        const j = JSON.parse(m[0]) as { id?: string; why?: string };
        const id = String(j.id ?? "");
        // 只认**此刻可选项**里的：她说了选项外的事（比如夜里说要看外面），就当没想好
        if (pool.some((a) => a.id === id)) {
          return { id: id as ActivityId, why: String(j.why ?? "").slice(0, 120), tokens: r.tokens };
        }
      }
      return { id: "rest", why: "（没想好做什么，就待着）", tokens: r.tokens };
    } catch {
      return { id: "rest", why: "（没法想事，就待着）", tokens: 0 };
    }
  };
}

/** CLI 用：她今天自己做了几件事、最近三件是什么 */
export function activityLog(db: DatabaseSync, limit = 5): Array<{ ts: string; id: string; why: string; detail: string }> {
  const rows = db.prepare(
    "SELECT ts, target, payload FROM events WHERE kind='activity' ORDER BY id DESC LIMIT ?",
  ).all(limit) as Array<{ ts: string; target: string | null; payload: string | null }>;
  return rows.map((r) => {
    let p: { why?: string; detail?: string } = {};
    try { p = JSON.parse(r.payload ?? "{}"); } catch { /* 老数据 */ }
    return { ts: r.ts, id: String(r.target ?? ""), why: String(p.why ?? ""), detail: String(p.detail ?? "") };
  });
}
