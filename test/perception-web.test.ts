import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { runSample, type Verdict } from "../src/perception.ts";
import { toCandidates, DEFAULT_WEB_SOURCES, type PageSample, type WebHarvest } from "../src/perception-web.ts";

// 感知层 S2（design/27 §2.2/§6.2，SEAM-09 面 d/e 两条不变量）：
//  d) web.read 候选来自固定源，内容只作被看到的材料（prompt 纪律在 perception.ts，这里盯数据流）
//  e) 感官不可达/抓取失败 → 记 notes 不炸场、不连坐其他源
// 执行器本体（buildWebSensor：CDP 连真领地）不做单测——真机 --dry 验证，见 AGENTS.md。

/** 临时环境：home 放 db；dataRoot 是**空目录**（S1 三源归零，本文件只验 S2 数据流） */
function mk() {
  const root = mkdtempSync(join(tmpdir(), "jj-pweb-"));
  const home = join(root, "data");
  mkdirSync(home, { recursive: true });
  const dataRoot = join(root, "workbench");
  mkdirSync(dataRoot, { recursive: true });
  return { root, home, dataRoot, d: openDb(join(home, "memory.db")) };
}

const T0 = new Date(2026, 5, 15, 10, 0, 0); // 上午十点，避开静音窗

const pageSD: PageSample = {
  source: DEFAULT_WEB_SOURCES[0]!,
  title: "Solidot",
  lines: ["Zig 1.0 发布了", "RISC-V 单板机量产", "树莓派 RP2 评测", "水帖", "水帖2"],
};

const harvestOf = (pages: PageSample[], errors: string[] = []): WebHarvest => ({ pages, errors });
const allNotable = (tokens = 100) =>
  async (cs: Array<{ source: string }>) => ({
    verdicts: cs.map((_, i): Verdict => ({ idx: i, verdict: "notable", reason: "看见了" })),
    tokens,
  });

test("toCandidates：一页一候选，key=web:<id>，标题级证据链", () => {
  const cs = toCandidates([pageSD]);
  assert.equal(cs.length, 1);
  assert.equal(cs[0]!.source, "web.read");
  assert.equal(cs[0]!.key, "web:solidot");
  assert.ok(cs[0]!.summary.includes("Solidot"));
  assert.ok(cs[0]!.summary.includes("Zig"), "摘要带前几条标题");
  assert.ok(cs[0]!.evidence.startsWith("url=https://www.solidot.org/"));
  assert.ok(cs[0]!.evidence.includes("fetched=标题级"));
  // 空页不产候选
  assert.equal(toCandidates([]).length, 0);
});

test("S2 候选进判定流：web.read 落表、token 有账、回执可见", async () => {
  const { home, dataRoot, d } = mk();
  const r = await runSample({
    db: d.db, home, dataRoot, now: T0,
    web: async () => harvestOf([pageSD]),
    judge: allNotable(),
  });
  assert.equal(r.collected, 1);
  assert.equal(r.stored, 1);
  assert.equal(r.judged, true);
  const row = d.db.prepare(`SELECT source,dedupe_key FROM observations`).get() as { source: string; dedupe_key: string };
  assert.equal(row.source, "web.read");
  assert.equal(row.dedupe_key, "web:solidot");
});

test("当日去重盖住 web：同源今天判过，第二场不再打扰她（第 1 周的粗粒度）", async () => {
  const { home, dataRoot, d } = mk();
  await runSample({
    db: d.db, home, dataRoot, now: T0,
    web: async () => harvestOf([pageSD]),
    judge: allNotable(),
  });
  const r2 = await runSample({
    db: d.db, home, dataRoot, now: new Date(T0.getTime() + 30 * 60_000),
    web: async () => harvestOf([{ ...pageSD, lines: ["换了批新帖"] }]), // 页面内容变了，源没变
    judge: allNotable(),
  });
  assert.equal(r2.collected, 0, "同一天同源只看一场");
});

test("一个源坏不连坐：错误进 notes、好页照采（不变量 e）", async () => {
  const { home, dataRoot, d } = mk();
  const other: PageSample = { source: { id: "ap", url: "https://example.com/" }, title: "Example", lines: ["hello"] };
  const r = await runSample({
    db: d.db, home, dataRoot, now: T0,
    web: async () => harvestOf([other], ["web:solidot 抓取失败：超时"]),
    judge: allNotable(),
  });
  assert.equal(r.collected, 1, "坏源不连坐好源");
  assert.ok(r.notes.some((n) => n.includes("web:solidot 抓取失败")), "失败原因要在回执可见");
  assert.equal(r.stored, 1);
});

test("感官整体不可达（web 抛异常）→ 记 notes、S1 照常、不炸场（不变量 e）", async () => {
  const { home, dataRoot, d } = mk();
  const r = await runSample({
    db: d.db, home, dataRoot, now: T0,
    web: async () => { throw new Error("领地感官未就绪"); },
    judge: allNotable(),
  });
  assert.equal(r.ok, true, "web 塌了整场还是要跑完");
  assert.ok(r.notes.some((n) => n.includes("web 采样失败")));
  assert.equal(r.collected, 0);
});
