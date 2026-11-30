import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember } from "../src/store.ts";
import { linkIfNew } from "../src/links.ts";
import { resolveConflict, pendingConflicts } from "../src/conflicts.ts";
import { search } from "../src/retrieve.ts";

const H = () => mkdtempSync(join(tmpdir(), "jj-cfl-"));
const NOW = new Date(Date.UTC(2026, 10, 21, 12));

function pair() {
  const home = H();
  const d = openDb(join(home, "m.db"));
  const a = remember(d.db, { layer: "narrative", kind: "fact", text: "她的生日是十一月三日", now: NOW });
  const b = remember(d.db, { layer: "narrative", kind: "fact", text: "她的生日是十一月五日", now: NOW });
  linkIfNew(d.db, a, b, "contradicts", 0.6, "极性相反·反证（两条都留）", NOW);
  return { db: d.db, a, b };
}

test("裁决落库：被取代的归档、写止期、链上取代方；判为准的抬信心", () => {
  const { db, a, b } = pair();
  const r = resolveConflict(db, { keepId: a, dropId: b, why: "人判：以第一次说的为准" }, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.kept, a);
  assert.equal(r.dropped, b);

  const drop = db.prepare("SELECT status, valid_to, superseded_by FROM memories WHERE id=?").get(b) as
    { status: string; valid_to: string | null; superseded_by: number | null };
  assert.equal(drop.status, "archived", "被取代的必须归档（检索按 status='active' 取）");
  assert.ok(drop.valid_to, "必须写止期：有止期 = 已了结");
  assert.equal(Number(drop.superseded_by), a, "取代链必须指回判为准的那条");

  const keep = db.prepare("SELECT status, confidence FROM memories WHERE id=?").get(a) as { status: string; confidence: number };
  assert.equal(keep.status, "active");
  assert.ok(keep.confidence > 0.7, "判为准的不该还是原来 0.7 的信心");

  const sup = db.prepare("SELECT weight, why FROM memory_links WHERE src_id=? AND dst_id=? AND rel='supersedes'")
    .get(a, b) as { weight: number; why: string } | undefined;
  assert.ok(sup, "必须建 keep→drop 的 supersedes 边（方向不能反）");
  assert.match(String(sup!.why), /为准/, "理由要留在边上，人以后能看懂");

  const cfl = db.prepare("SELECT valid_to FROM memory_links WHERE rel='contradicts'").get() as { valid_to: string | null };
  assert.ok(cfl.valid_to, "作废的矛盾线要给止期，不能留着一根活线");
});

test("裁决后：被归档的那条真的检索不到了（走真实 search，不看标志位）", async () => {
  const { db, a, b } = pair();
  const before = await search(db, null, "十一月五日", { k: 8 });
  assert.ok(before.hits.some((h) => Number(h.id) === b), "裁决前本来能检索到 —— 否则这个测试没有对照");

  resolveConflict(db, { keepId: a, dropId: b }, NOW);

  const after = await search(db, null, "十一月五日", { k: 8 });
  assert.ok(!after.hits.some((h) => Number(h.id) === b), "归档后仍被召回 = 写侧白写了");
  assert.ok(after.hits.some((h) => Number(h.id) === a), "判为准的那条不能被一起带走");
});

test("裁决后：夜里的重建被黑名单挡住，不会复活那根矛盾线", () => {
  const { db, a, b } = pair();
  resolveConflict(db, { keepId: a, dropId: b }, NOW);
  const again = linkIfNew(db, a, b, "contradicts", 0.6, "夜间重建", NOW);
  assert.equal(again, false, "人判过的矛盾不该被规则重新接回来");
  const reverse = linkIfNew(db, b, a, "contradicts", 0.6, "夜间重建（反方向）", NOW);
  assert.equal(reverse, false, "两个方向都要拉黑，否则换个方向就复活了");
});

test("三种拒绝：同一条 / 不存在 / 已经判过", () => {
  const { db, a, b } = pair();
  assert.equal(resolveConflict(db, { keepId: a, dropId: a }, NOW).code, "E_SAME");
  assert.equal(resolveConflict(db, { keepId: a, dropId: 999999 }, NOW).code, "E_NOT_FOUND");
  assert.equal(resolveConflict(db, { keepId: a, dropId: b }, NOW).ok, true);
  assert.equal(resolveConflict(db, { keepId: a, dropId: b }, NOW).code, "E_ALREADY", "重复判不能重复写事件");
});

test("判准方已过期或被取代：拒绝裁决，不能误归档有效对方", () => {
  const { db, a, b } = pair();
  const c = remember(db, { layer: "narrative", kind: "fact", text: "新事实" });
  db.prepare("UPDATE memories SET status='archived', superseded_by=? WHERE id=?").run(c, a);
  const r = resolveConflict(db, { keepId: a, dropId: b }, NOW);
  assert.equal(r.code, "E_STALE");
  assert.equal(db.prepare("SELECT status FROM memories WHERE id=?").get(b)!.status, "active");
  assert.equal(pendingConflicts(db).length, 0, "过期端点不能继续进待判队列");
});

test("taint 单向：外部内容不能推翻内部记忆", () => {
  const home = H();
  const d = openDb(join(home, "m.db"));
  const trusted = remember(d.db, { layer: "narrative", kind: "fact", text: "她说她不吃香菜", now: NOW });
  const external = remember(d.db, {
    layer: "narrative", kind: "fact", text: "网页上说她其实爱吃香菜", taint: "external", now: NOW,
  });
  const r = resolveConflict(d.db, { keepId: external, dropId: trusted }, NOW);
  assert.equal(r.code, "E_TAINT_DIRECTION");
  const row = d.db.prepare("SELECT status FROM memories WHERE id=?").get(trusted) as { status: string };
  assert.equal(row.status, "active", "被拒绝时不能留半截改动");
});

test("待判队列：判完就空了", () => {
  const { db, a, b } = pair();
  assert.equal(pendingConflicts(db).length, 1);
  resolveConflict(db, { keepId: a, dropId: b }, NOW);
  assert.equal(pendingConflicts(db).length, 0);
});
