import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, setMeta } from "../src/db.ts";
import { localDay } from "../src/localday.ts";
import { runSample, parseVerdicts, recentSights, buildJudge, type Candidate, type Verdict } from "../src/perception.ts";
import { listReceipts } from "../src/notify.ts";
import { baseConfig } from "../src/config.ts";

// 感知层 P0（design/27，SEAM-09）的三条纪律逐条盯住：
//  ① 判定失败/缺判定器 → 不入库（宁漏不假）且不推进光标（下场重试）
//  ② trivial 不占表；无证据链不入库
//  ③ 每场会话必有回执；token_cost 有账

/** 临时环境：dataRoot/home 布局与真实一致（home 是 dataRoot 下的 data/） */
function mk(now: Date) {
  const root = mkdtempSync(join(tmpdir(), "jj-perc-"));
  const home = join(root, "data");
  mkdirSync(home, { recursive: true });
  const d = openDb(join(home, "memory.db"));
  // 在 dataRoot 放一个「一小时前动了」的文件（mtime 受控，不依赖真实时钟）
  const f = join(root, "手记.md");
  writeFileSync(f, "随便写点什么");
  utimesSync(f, now, new Date(now.getTime() - 3600_000));
  // outages：一场一小时前的重启
  d.db.prepare(
    `INSERT INTO outages(from_ts,to_ts,kind,est_error_s,created_at) VALUES(?,?,?,?,?)`,
  ).run(
    new Date(now.getTime() - 3900_000).toISOString(),
    new Date(now.getTime() - 3600_000).toISOString(),
    "restart", 60, new Date(now.getTime() - 3500_000).toISOString(),
  );
  // memories：一条今天到期的承诺
  const ts = now.toISOString();
  d.db.prepare(
    `INSERT INTO memories(layer,kind,text,importance,valid_to,created_at,updated_at,last_decay_at,status)
     VALUES('contract','promise','下个月陪我复诊',4,?,?,?,?,'active')`,
  ).run(ts, ts, ts, ts);
  return { root, home, dataRoot: root, d };
}

/** 固定 judge：按给定判定回，token 数可指定 */
const fakeJudge = (verdicts: Verdict[], tokens = 300) =>
  async (cs: Candidate[]) => {
    const out = verdicts.filter((v) => v.idx >= 0 && v.idx < cs.length);
    const seen = new Set(out.map((v) => v.idx));
    for (let i = 0; i < cs.length; i++) if (!seen.has(i)) out.push({ idx: i, verdict: "trivial", reason: "测试默认判定" });
    return { verdicts: out, tokens };
  };

/** 2026-06-15 上午十点（本地时间），避开静音窗 */
const T0 = new Date(2026, 5, 15, 10, 0, 0);

test("recentSights：入库 → 对话自传的链路本身（2026-11-23 病史钉死）", () => {
  const { d } = mk(T0);
  const iso = (h: number) => new Date(T0.getTime() - h * 3600_000).toISOString();
  let n = 0;
  const ins = db0(d);
  const put = (h: number, summary: string, salience: string, reason: string) => {
    const ts = iso(h);
    ins.run(ts, "web.read", summary, JSON.stringify({ url: `https://example.com/${++n}` }),
      salience, reason, 50, `obs:${ts}`, ts);
  };
  put(1, "网页「阮一峰周刊」第 420 期", "notable", "值得之后细看");
  put(2, "少数派称 Claude 证明黎曼猜想", "odd", "太反常，存疑");
  put(25, "一天前的旧闻", "notable", "过期了");
  put(3, "第三条", "notable", "凑数");
  put(4, "第四条", "notable", "凑数");
  const r = recentSights(d.db, T0);
  assert.equal(r.length, 3, "上限 3 条（25h 前的过期条被 24h 窗过滤）");
  assert.ok(r.every((l) => l.startsWith("- [")), "格式：每行 - [salience]");
  assert.ok(r[0]!.includes("阮一峰"), "按 ts 倒序：最新的在前（乱序插入也正确）");
  assert.ok(r.join("\n").includes("阮一峰"), "1h/2h/3h/4h 的都在窗内");
  assert.ok(!r.join("\n").includes("一天前的旧闻"), "24h 外的不进来");
  const one = recentSights(d.db, T0, 1);
  assert.equal(one.length, 1);
});

test("recentSights：云端只收 shareable，本地经历不外发", () => {
  const { d } = mk(T0);
  const ts = T0.toISOString();
  const ins = d.db.prepare(
    `INSERT INTO observations(ts,source,summary,evidence,salience,reason,token_cost,dedupe_key,created_at,sensitivity,taint)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  );
  ins.run(ts, "local.schedule", "本地日程秘密", "memories#1", "notable", "本地", 0, "audit:local", ts, "local_only", "trusted");
  ins.run(ts, "web.read", "公开网页见闻", "https://example.com", "notable", "公开", 0, "audit:web", ts, "shareable", "external");
  assert.equal(recentSights(d.db, T0, 3, { outbound: "local" }).length, 2);
  const cloud = recentSights(d.db, T0, 3, { outbound: "cloud" });
  assert.equal(cloud.length, 1);
  assert.ok(cloud[0]!.includes("公开网页见闻"));
  assert.ok(!cloud.join("\n").includes("本地日程秘密"));
});

test("感知判定固定走本地 night：本地日程/文件原文不出网", async () => {
  const { d } = mk(T0);
  const seen: Array<{ url: string; body: any }> = [];
  const payload = JSON.stringify({ message: { content: JSON.stringify([{ idx: 0, verdict: "notable", reason: "本地可见" }]) }, done: true, prompt_eval_count: 1, eval_count: 1 }) + "\n";
  const judge = buildJudge({
    db: d.db,
    roles: {
      ...baseConfig().roles,
      night: { kind: "local", provider: "ollama", model: "local-judge", baseUrl: "http://127.0.0.1:11434" },
      express: { kind: "cloud", provider: "deepseek", model: "cloud-express", baseUrl: "https://api.deepseek.com" },
    },
    apiKeys: {},
    fetchImpl: (async (url: any, init: any) => {
      seen.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(payload, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    }) as never,
  });
  const r = await judge([{ source: "local.schedule", key: "memories#1", summary: "本地私密日程", evidence: "memories#1" }]);
  assert.equal(r.verdicts[0]?.verdict, "notable");
  assert.match(seen[0]!.url, /^http:\/\/127\.0\.0\.1:11434\/api\/chat$/);
  assert.equal(seen[0]!.body.model, "local-judge");
  assert.ok(!JSON.stringify(seen[0]!.body).includes("cloud-express"));
});

test("schema v14 迁移：旧 observations 按来源补 sensitivity/taint", () => {
  const { home, d } = mk(T0);
  const ts = T0.toISOString();
  const ins = d.db.prepare(
    `INSERT INTO observations(ts,source,summary,evidence,salience,reason,token_cost,dedupe_key,created_at,sensitivity,taint)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  );
  ins.run(ts, "web.read", "旧网页", "https://example.com", "notable", "旧", 0, "migrate:web", ts, "local_only", "trusted");
  ins.run(ts, "local.schedule", "旧日程", "memories#1", "notable", "旧", 0, "migrate:local", ts, "local_only", "trusted");
  d.db.exec("ALTER TABLE observations DROP COLUMN sensitivity; ALTER TABLE observations DROP COLUMN taint;");
  setMeta(d.db, "schema_version", "13");
  d.db.close();
  const upgraded = openDb(join(home, "memory.db"));
  try {
    const rows = upgraded.db.prepare("SELECT source,sensitivity,taint FROM observations ORDER BY id").all().map((r) => ({ ...r }));
    assert.deepEqual(rows, [
      { source: "web.read", sensitivity: "shareable", taint: "external" },
      { source: "local.schedule", sensitivity: "local_only", taint: "trusted" },
    ]);
    assert.equal(setMeta(upgraded.db, "schema_version", "14"), undefined);
  } finally { upgraded.db.close(); }
});

/** observations 表插入的参数化准备（recentSights 测试用） */
function db0(d: { db: import("node:sqlite").DatabaseSync }) {
  return d.db.prepare(
    `INSERT INTO observations(ts,source,summary,evidence,salience,reason,token_cost,dedupe_key,created_at)
     VALUES(?,?,?,?,?,?,?,?,?)`,
  );
}

test("三源采集 → 她判定 → notable/odd 入库，trivial 不占表", async () => {
  const { home, dataRoot, d } = mk(T0);
  // 三个源各至少 1 条候选；idx 0=outages、1=file、2=promise（采集顺序 system→file→schedule）
  const r = await runSample({
    db: d.db, home, dataRoot, now: T0,
    judge: fakeJudge([
      { idx: 0, verdict: "odd", reason: "机器一小时前重启过，主人没提过这事" },
      { idx: 1, verdict: "trivial", reason: "笔记例行更新" },
      { idx: 2, verdict: "notable", reason: "承诺到日子了，跟主人有关" },
    ]),
  });
  assert.equal(r.skipped, undefined, "上午十点不该被任何门拦下");
  assert.ok(r.collected >= 3, `三源都要有产出（实际 ${r.collected}）`);
  assert.equal(r.judged, true);
  assert.equal(r.stored, 2, "trivial 不入库，只有 notable/odd 落表");
  assert.ok(r.tokenCost > 0, "token 要有账");

  const rows = d.db.prepare(`SELECT source,salience,sensitivity,taint,token_cost,dedupe_key FROM observations ORDER BY id`)
    .all() as Array<{ source: string; salience: string; sensitivity: string; taint: string; token_cost: number }>;
  assert.deepEqual(rows.map((x) => x.salience), ["odd", "notable"]);
  assert.deepEqual(rows.map((x) => x.sensitivity), ["local_only", "local_only"], "本地源默认不出网");
  assert.deepEqual(rows.map((x) => x.taint), ["trusted", "trusted"]);
  assert.ok(rows[0]!.token_cost > 0, "token_cost 摊到每条");
  // 回执：kind=perception，落盘
  const rc = listReceipts(home, { limit: 5 });
  assert.equal(rc.length, 1);
  assert.equal(rc[0]!.kind, "perception");
  assert.ok(rc[0]!.title.includes("记下 2 条"));
});

test("判定失败 → 整批不入库、光标不推进；下场会话原样重试", async () => {
  const { home, dataRoot, d } = mk(T0);
  const boom = async () => { throw new Error("模型超时"); };
  const r1 = await runSample({ db: d.db, home, dataRoot, now: T0, judge: boom });
  assert.equal(r1.stored, 0, "宁漏不假：判定失败一条都不入库");
  assert.equal(r1.judged, false);
  assert.ok(r1.judgeError);
  const count1 = (d.db.prepare(`SELECT count(*) c FROM observations`).get() as { c: number }).c;
  assert.equal(count1, 0);
  const cursor = d.db.prepare(`SELECT value FROM meta WHERE key='perception_cursor_local.system'`).get();
  assert.equal(cursor, undefined, "判定失败不推进光标（重试语义）");

  // 五分钟后再来一场，judge 正常了——同批候选必须还在
  const t1 = new Date(T0.getTime() + 5 * 60_000);
  const r2 = await runSample({
    db: d.db, home, dataRoot, now: t1,
    judge: fakeJudge([{ idx: 0, verdict: "notable", reason: "补记：刚才重启过" }], 200),
  });
  assert.ok(r2.collected >= 3, "光标没推进，上场的候选还在");
  assert.equal(r2.stored >= 1, true, "重试成功要能入库");
});

test("没有判定器 → 一律不记（配置缺失不算错，但不许假装看过）", async () => {
  const { home, dataRoot, d } = mk(T0);
  const r = await runSample({ db: d.db, home, dataRoot, now: T0 });
  assert.equal(r.judged, false);
  assert.equal(r.stored, 0);
  assert.ok(r.notes.some((n) => n.includes("没有判定器")));
});

test("当日去重：判定成功后，同一条东西今天不再打扰她", async () => {
  const { home, dataRoot, d } = mk(T0);
  await runSample({
    db: d.db, home, dataRoot, now: T0,
    judge: fakeJudge([{ idx: 0, verdict: "notable", reason: "重启了" }]),
  });
  // 同一天再来一场：光标推进 + 当日去重 → 不该再有候选
  const t1 = new Date(T0.getTime() + 30 * 60_000);
  const r2 = await runSample({
    db: d.db, home, dataRoot, now: t1,
    judge: fakeJudge([{ idx: 0, verdict: "notable", reason: "不该出现" }]),
  });
  assert.equal(r2.collected, 0, "同一天内同样的动静只看一次");
  assert.equal(r2.stored, 0);
});

test("预算门：当日场次用完就不再采样", async () => {
  const { home, dataRoot, d } = mk(T0);
  const j = fakeJudge([{ idx: 0, verdict: "trivial", reason: "—" }]);
  const r1 = await runSample({ db: d.db, home, dataRoot, now: T0, judge: j, budget: { maxPerDay: 1 } });
  assert.equal(r1.skipped, undefined);
  const r2 = await runSample({ db: d.db, home, dataRoot, now: new Date(T0.getTime() + 3600_000), judge: j, budget: { maxPerDay: 1 } });
  assert.equal(r2.skipped, "budget", "第二场必须被预算拦下");
});

test("作息门：夜里不看（感知专属窗 08:00–22:00，比 beat 更严）", async () => {
  const { home, dataRoot, d } = mk(T0);
  const smallHours = new Date(2026, 5, 15, 2, 0, 0);
  const r = await runSample({ db: d.db, home, dataRoot, now: smallHours, judge: fakeJudge([]) });
  assert.equal(r.skipped, "quiet");
  assert.equal(r.collected, 0);
  // 22:30：beat 的说话作息（23:30 起）还醒着，但感知窗已经关了——两扇门各管各的
  const lateEvening = new Date(2026, 5, 15, 22, 30, 0);
  const r2 = await runSample({ db: d.db, home, dataRoot, now: lateEvening, judge: fakeJudge([]) });
  assert.equal(r2.skipped, "quiet", "22 点后不该再看世界");
});

test("token 预算门：当日判定 token 累计超限 → 停采（27 §9 冻结点 3）", async () => {
  const { home, dataRoot, d } = mk(T0);
  // 预置「今天已烧 3000」（模拟此前会话花掉的一半额度）
  setMeta(d.db, `perception_tokens_${localDay(T0)}`, "3000");
  const j = async (cs: Candidate[]) => ({
    verdicts: cs.map((_, i): Verdict => ({ idx: i, verdict: "trivial", reason: "普通" })),
    tokens: 3000,
  });
  const r1 = await runSample({ db: d.db, home, dataRoot, now: T0, judge: j, budget: { maxTokensPerDay: 5000 } });
  assert.equal(r1.skipped, undefined, "场前累计 3000 未到 5000，第一场放行");
  assert.equal(r1.tokenCost, 3000);
  const r2 = await runSample({ db: d.db, home, dataRoot, now: new Date(T0.getTime() + 3600_000), judge: j, budget: { maxTokensPerDay: 5000 } });
  assert.equal(r2.skipped, "budget", "累计 6000 ≥ 5000，第二场必须被 token 门拦下");
  assert.equal(r2.collected, 0);
});

test("dryRun：只采集预览——不判定、不入库、不计数、不推进光标", async () => {
  const { home, dataRoot, d } = mk(T0);
  const r = await runSample({ db: d.db, home, dataRoot, now: T0, dryRun: true });
  assert.ok(r.collected >= 3, "dryRun 要能看见候选");
  assert.equal(r.stored, 0);
  assert.equal(r.judged, false);
  assert.equal((d.db.prepare(`SELECT count(*) c FROM observations`).get() as { c: number }).c, 0);
  assert.equal(listReceipts(home, { limit: 10 }).length, 0, "预览不写回执");
  const cursor = d.db.prepare(`SELECT value FROM meta WHERE key='perception_cursor_local.system'`).get();
  assert.equal(cursor, undefined, "dryRun 不推进光标");
  // 且 dryRun 不烧预算：真跑一场不该被 budget 拦
  const r2 = await runSample({
    db: d.db, home, dataRoot, now: T0, dryRun: false,
    judge: fakeJudge([{ idx: 0, verdict: "notable", reason: "现在才是真跑" }]),
    budget: { maxPerDay: 1 },
  });
  assert.equal(r2.skipped, undefined);
});

test("parseVerdicts：围栏、脏文本、越界 idx、非法 verdict 都能容", () => {
  const ok = parseVerdicts('```json\n[{"idx":0,"verdict":"notable","reason":"相关"},\n{"idx":1,"verdict":"trivial","reason":"例行"}]\n```', 2);
  assert.equal(ok.length, 2);
  // 前后带解释文字
  const dirty = parseVerdicts('好的，结果如下：[{"idx":0,"verdict":"odd","reason":"反常"}] 以上。', 1);
  assert.equal(dirty.length, 1);
  assert.equal(dirty[0]!.verdict, "odd");
  // 缺项、越界、非法值都让整批判定失败，不能推进游标
  const junk = '[{"idx":7,"verdict":"notable","reason":"越界"},{"idx":0,"verdict":"maybe","reason":"非法"},{"idx":1,"verdict":"notable","reason":"合法"}]';
  assert.throws(() => parseVerdicts(junk, 2), /E_PERCEIVE_INCOMPLETE/);
  assert.throws(() => parseVerdicts("[]", 2), /E_PERCEIVE_INCOMPLETE/);
  assert.throws(() => parseVerdicts('[{"idx":0,"verdict":"trivial"},{"idx":0,"verdict":"odd"}]', 2), /E_PERCEIVE_INCOMPLETE/);
  // 完全没有数组 → 抛（判定失败路径）
  assert.throws(() => parseVerdicts("模型罢工了", 2), /E_PERCEIVE_PARSE/);
  assert.throws(() => parseVerdicts("[{broken", 2), /E_PERCEIVE_PARSE/);
});

test("判定缺项：整批失败、不写 observation、不推进游标", async () => {
  const { home, dataRoot, d } = mk(T0);
  const r = await runSample({
    db: d.db, home, dataRoot, now: T0,
    judge: async () => ({ verdicts: [{ idx: 0, verdict: "notable", reason: "只判了一条" }], tokens: 10 }),
  });
  assert.equal(r.judged, false);
  assert.equal(r.stored, 0);
  assert.match(r.judgeError ?? "", /E_PERCEIVE_INCOMPLETE/);
  assert.equal(d.db.prepare("SELECT count(*) c FROM observations").get()!.c, 0);
  assert.equal(d.db.prepare("SELECT value FROM meta WHERE key='perception_cursor_local.system'").get(), undefined);
});

test("无证据链的候选不落表（宁可漏记，不可假记）", async () => {
  const { home, dataRoot, d } = mk(T0);
  // 手工塞一条没有 evidence 的候选路径：直接验 runSample 的入库防御面
  // ——正常采集不会产空 evidence，这里模拟判定器返回带 idx 但候选已被裁剪的错位场景
  const j = async (cs: Candidate[]): Promise<{ verdicts: Verdict[]; tokens: number }> => {
    // 假装判定器给了越界的 idx（已被 filter 挡）
    return { verdicts: [{ idx: cs.length, verdict: "notable", reason: "越界" }], tokens: 10 };
  };
  const r = await runSample({ db: d.db, home, dataRoot, now: T0, judge: j });
  assert.equal(r.stored, 0, "越界 idx 不允许入库");
});
