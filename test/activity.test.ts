import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember } from "../src/store.ts";
import { meta, setMeta } from "../src/db.ts";
import { localDay } from "../src/localday.ts";
import { runActivity, makeChooser, activityLog, type Chooser, type ActivityId } from "../src/activity.ts";
import type { SampleReport } from "../src/perception.ts";
import { listReceipts } from "../src/notify.ts";

const H = () => mkdtempSync(join(tmpdir(), "jj-activity-"));
/** 20:00 北京时间（非静默） */
const EVENING = new Date("2026-11-22T12:00:00Z");
/** 03:00 北京时间（静默段内） */
const NIGHT = new Date("2026-11-22T19:00:00Z");

const rig = (now = EVENING) => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  return { home, db, now };
};

const fixed = (id: ActivityId, why = "测试"): Chooser => async () => ({ id, why });

test("静默时段不跑，而且 chooser 一次都不该被调用（门禁在决策之前）", async () => {
  const { home, db } = rig(NIGHT);
  let called = 0;
  const spy: Chooser = async () => { called++; return { id: "rest", why: "x" }; };
  const r = await runActivity({ db, home, dataRoot: home, now: NIGHT, choose: spy });
  assert.equal(r.ok, false);
  assert.equal(r.skipped, "quiet");
  assert.equal(called, 0, "静默时段不该把她叫起来做选择");
});

test("每日配额：到 3 次就不再跑", async () => {
  const { home, db } = rig();
  setMeta(db, `activity_sessions_${localDay(EVENING)}`, "3");
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("rest") });
  assert.equal(r.skipped, "cap");
});

test("冷却：刚做过不到 2 小时不再跑", async () => {
  const { home, db } = rig();
  setMeta(db, "activity_last_at", new Date(EVENING.getTime() - 10 * 60_000).toISOString());
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("rest") });
  assert.equal(r.skipped, "cooldown");
  assert.equal(r.ok, false, "被冷却挡下不是「做成了」（ok 被改成 true 也过，变异测试抓到的）");
});

// ── 核心：决定真的驱动行为（两个 chooser → 两种行为）──────────────
test("她决定 look 就去采样；决定 rest 就不碰采样 —— 同一份代码，两种结果", async () => {
  let sampled = 0;
  const sample = async (): Promise<SampleReport> => {
    sampled++;
    return { ok: true, collected: 3, stored: 1, tokenCost: 120, judged: true, notes: [], receiptId: "r1" };
  };

  const a = rig();
  const r1 = await runActivity({ db: a.db, home: a.home, dataRoot: a.home, now: a.now, choose: fixed("look"), sample });
  assert.equal(r1.activity, "look");
  assert.equal(sampled, 1, "决定看，就必须真的看");

  const b = rig();
  const r2 = await runActivity({ db: b.db, home: b.home, dataRoot: b.home, now: b.now, choose: fixed("rest"), sample });
  assert.equal(r2.activity, "rest");
  assert.equal(sampled, 1, "决定休息，采样一次都不许被调（没新增）");
});

test("采样失败（配额用完）如实降级，但仍然留痕：ok=false、回执照样写", async () => {
  const { home, db } = rig();
  const sample = async (): Promise<SampleReport> => ({ ok: false, skipped: "budget", collected: 0, stored: 0, tokenCost: 0, judged: false, notes: [] });
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("look"), sample });
  assert.equal(r.ok, false);
  assert.equal(r.skipped, "budget");
  assert.ok(r.receiptId, "没看成也要留下痕迹（她今天想看来着）");
  const ev = db.prepare("SELECT count(*) n FROM events WHERE kind='activity'").get() as { n: number };
  assert.equal(ev.n, 1);
});

test("reminisce：真的把那条记忆「想起来」了（recall_count +1），不是只读一遍", async () => {
  const { home, db } = rig();
  const id = remember(db, {
    layer: "narrative", kind: "episode", text: "主人说海边的风很舒服", now: new Date("2026-11-01T00:00:00Z"),
  });
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("reminisce") });
  assert.equal(r.activity, "reminisce");
  const row = db.prepare("SELECT recall_count FROM memories WHERE id=?").get(id) as { recall_count: number };
  assert.equal(row.recall_count, 1, "想起就该加固（reconsolidate 的判据：真被想起，不是被检索到）");
  assert.match(r.detail ?? "", /海边/);
});

test("rest 也是一个决定：留 event、留回执，不是静默跳过", async () => {
  const { home, db } = rig();
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("rest", "今天不想做事") });
  assert.equal(r.ok, true);
  assert.equal(r.activity, "rest");
  const row = db.prepare("SELECT payload FROM events WHERE kind='activity'").get() as { payload: string };
  assert.match(row.payload, /不想做事/);
  assert.equal(activityLog(db, 5).length, 1);
});

test("dryRun：只算决定，不执行、不计数、不留痕", async () => {
  const { home, db } = rig();
  let sampled = 0;
  const sample = async (): Promise<SampleReport> => { sampled++; return { ok: true, collected: 0, stored: 0, tokenCost: 0, judged: false, notes: [] }; };
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("look"), sample, dryRun: true });
  assert.equal(r.activity, "look");
  assert.equal(r.ok, true, "dry-run 是一条正常的决定，ok 必须为 true（原来只断言 activity，ok 被改成 false 也过）");
  assert.match(r.detail ?? "", /她会看看外面/, "dry-run 要预告「会做什么」，用的是活动中文名");
  assert.equal(sampled, 0);
  assert.equal(meta(db, `activity_sessions_${localDay(EVENING)}`) ?? null, null, "预览不占配额");
  assert.equal((db.prepare("SELECT count(*) n FROM events WHERE kind='activity'").get() as { n: number }).n, 0);
});

test("跑完真的占一次配额（第二次同小时会被冷却挡住）", async () => {
  const { home, db } = rig();
  await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("rest") });
  assert.equal(meta(db, `activity_sessions_${localDay(EVENING)}`), "1");
  const again = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("rest") });
  assert.equal(again.skipped, "cooldown");
});

// ── chooser 的容错 ────────────────────────────────────────
test("makeChooser：模型吐合法 JSON 就用它；吐垃圾/报错就回落 rest（宁可待着，不硬演）", async () => {
  const ok = makeChooser(async () => ({ text: '选这个 {"id":"reminisce","why":"想起了海边"}', tokens: 42 }));
  const c1 = await ok({ now: EVENING, idleHours: 3, recent: [], options: [] as never });
  assert.equal(c1.id, "reminisce");
  assert.equal(c1.tokens, 42);

  const bad = makeChooser(async () => ({ text: "我觉得应该去看看", tokens: 10 }));
  const c2 = await bad({ now: EVENING, idleHours: 3, recent: [], options: [] as never });
  assert.equal(c2.id, "rest");

  const boom = makeChooser(async () => { throw new Error("模型挂了"); });
  const c3 = await boom({ now: EVENING, idleHours: 3, recent: [], options: [] as never });
  assert.equal(c3.id, "rest");
  assert.equal(c3.tokens, 0);
});

test("makeChooser：prompt 里必须带上「她最近做过什么」（避免连着做同一件）", async () => {
  let seen = "";
  const c = makeChooser(async (p) => { seen = p; return { text: '{"id":"rest","why":"x"}', tokens: 1 }; });
  await c({ now: EVENING, idleHours: 5, recent: ["look", "reminisce"], options: [] as never });
  assert.match(seen, /最近做过：look、reminisce/);
});

// ── 可选项过滤（2026-11-22 真实踩坑：22:52 选了 look，采样回 quiet）──────
test("22:52：选项里没有 look（感知窗口已关），不许让她选一件注定做不成的事", async () => {
  const { home, db } = rig();
  const late = new Date("2026-11-22T14:52:00Z"); // 北京 22:52
  let seen: string[] = [];
  const spy: Chooser = async (ctx) => {
    seen = ctx.options.map((o) => o.id);
    return { id: "rest", why: "太晚了" };
  };
  await runActivity({ db, home, dataRoot: home, now: late, choose: spy });
  assert.deepEqual(seen, ["reminisce", "rest"], "夜里只剩「想点什么」和「待着」");
});

test("20:00：三个选项都在（窗口内）", async () => {
  const { home, db } = rig();
  let seen: string[] = [];
  const spy: Chooser = async (ctx) => {
    seen = ctx.options.map((o) => o.id);
    return { id: "rest", why: "x" };
  };
  await runActivity({ db, home, dataRoot: home, now: EVENING, choose: spy });
  assert.deepEqual(seen, ["look", "reminisce", "rest"]);
});

test("makeChooser：选项外的 id（夜里说要看外面）不认，回落 rest", async () => {
  const { ACTIVITIES: A } = await import("../src/activity.ts");
  const c = makeChooser(async () => ({ text: '{"id":"look","why":"想看看"}', tokens: 5 }));
  const r = await c({ now: EVENING, idleHours: 1, recent: [], options: [A[1]!, A[2]!] });
  assert.equal(r.id, "rest");
});

// ── 想起旧事的产出（2026-11-22 实测：她曾编造不存在的回忆）──────────────
test("reminisce：她对着**真实内容**说一句，产出落成带来源的记忆", async () => {
  const { home, db } = rig();
  const id = remember(db, { layer: "narrative", kind: "episode", text: "主人说海边的风很舒服", now: EVENING });
  const r = await runActivity({
    db, home, dataRoot: home, now: EVENING, choose: fixed("reminisce"),
    think: async (p) => {
      assert.match(p, /海边的风很舒服/, "必须把真实内容摆给她看，否则理由就是编的");
      return { text: "那天的风确实很舒服。", tokens: 33 };
    },
  });
  assert.match(r.detail ?? "", /她说/);
  const row = db.prepare(
    "SELECT text, source_ref, scored_by, importance FROM memories WHERE scored_by='tool:activity.reminisce'",
  ).get() as { text: string; source_ref: string; scored_by: string; importance: number };
  assert.equal(row.text, "那天的风确实很舒服。");
  assert.equal(row.source_ref, `mem:${id}`, "要能回溯到想起的是哪条");
  assert.equal(row.importance, 1, "低重要性（1–5 里最低档）：她的感想不该比原记忆更重");
});

test("反向：think 挂了就只翻出来，**绝不代她编一句**", async () => {
  const { home, db } = rig();
  remember(db, { layer: "narrative", kind: "episode", text: "书架第二层有本旧相册", now: EVENING });
  const r = await runActivity({
    db, home, dataRoot: home, now: EVENING, choose: fixed("reminisce"),
    think: async () => { throw new Error("模型挂了"); },
  });
  assert.ok(!/她说/.test(r.detail ?? ""), "不许编");
  const n = (db.prepare("SELECT count(*) n FROM memories WHERE scored_by='tool:activity.reminisce'").get() as { n: number }).n;
  assert.equal(n, 0, "没想出来就不落记忆");
});

// ── 变异测试抓到的盲区（2026-11-23）──────────────────────────────
test("08:00 整点：选项里有 look（窗口边界属于「内」，不是「外」）", async () => {
  const { home, db } = rig();
  const eight = new Date("2026-11-23T00:00:00Z"); // 北京 08:00 整
  let seen: string[] = [];
  await runActivity({
    db, home, dataRoot: home, now: eight,
    choose: async (ctx) => { seen = ctx.options.map((o) => o.id); return { id: "rest", why: "x" }; },
  });
  assert.ok(seen.includes("look"), "08:00 整点在窗口内，必须可看：" + seen.join(","));
});

test("回执标题写的是活动的中文名，不是 id（人要看懂）", async () => {
  const { home, db } = rig();
  const r = await runActivity({ db, home, dataRoot: home, now: EVENING, choose: fixed("reminisce", "想翻翻") });
  const mine = listReceipts(home, { limit: 5 }).find((x) => x.id === r.receiptId);
  assert.ok(mine, "回执要真的写出来");
  assert.match(mine!.title, /想点什么/, "标题要是人话：" + mine!.title);
});
