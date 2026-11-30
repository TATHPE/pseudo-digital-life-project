import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember } from "../src/store.ts";
import { linkIfNew } from "../src/links.ts";
import { loadGraph, pprRanks, firstHops, type Graph } from "../src/graph.ts";
import { expandByLinks, type Hit } from "../src/retrieve.ts";

const NOW = new Date("2026-11-22T12:00:00Z");
const H = () => mkdtempSync(join(tmpdir(), "jj-graph-"));

/** 手工构一张图，纯函数层用（不碰库） */
function mkGraph(edges: Array<[number, number, number?]>): Graph {
  const adj = new Map<number, Array<{ to: number; rel: string; weight: number; why: string }>>();
  const push = (from: number, to: number, w: number) => {
    const arr = adj.get(from);
    const l = { to, rel: "related", weight: w, why: "cos 0.80·字面 0.3 测试" };
    if (arr) arr.push(l);
    else adj.set(from, [l]);
  };
  for (const [a, b, w] of edges) {
    push(a, b, w ?? 1);
    push(b, a, w ?? 1);
  }
  return { adj, nodes: adj.size };
}

/** 造一条真记忆，返回 id */
function mem(db: ReturnType<typeof openDb>["db"], text: string): number {
  return remember(db, { layer: "narrative", kind: "episode", text, now: NOW });
}

const hit = (id: number): Hit => ({
  id, text: "seed", score: 1, stage: "active", weight: 0.6, cite: `mem:${id}`, relevance: 1, via: "active",
});

// ── 纯函数：PPR 的排序性质 ────────────────────────────────
test("PPR：直连永远排在多跳前面（一跳份额 > 二跳）", () => {
  const g = mkGraph([[1, 2], [2, 3]]); // 1—2—3
  const r = pprRanks(g, [1]);
  assert.ok(r.get(2)! > r.get(3)!, `2 跳应该更弱：1→2=${r.get(2)} 2→3=${r.get(3)}`);
  assert.ok(r.get(2)! > 0, "直连必须收到分");
  assert.ok(r.get(3)! > 0, "两跳也要收到分（这正是旧的一跳做不到的）");
});

test("PPR 反向：两跳的分数必然再乘一次 alpha；断边后必须为 0（不是凭空给的）", () => {
  const g = mkGraph([[1, 2], [2, 3]]);
  const r = pprRanks(g, [1], { alpha: 0.1, iters: 12 });
  assert.ok(
    (r.get(3) ?? 0) < (r.get(2) ?? 0) * 0.11,
    `两跳必须衰减一次 alpha：2=${r.get(2)} 3=${r.get(3)}`,
  );
  // 断掉 2—3 边：同样的种子、同样的参数，3 必须是 0
  const cut = mkGraph([[1, 2]]);
  const r2 = pprRanks(cut, [1], { alpha: 0.1, iters: 12 });
  assert.equal(r2.get(3) ?? 0, 0, "没有 2—3 边时 3 必须是 0");
});

test("PPR：种子不在图里 → 空（没有边就没有传播，不许编）", () => {
  const g = mkGraph([[2, 3]]);
  assert.equal(pprRanks(g, [99]).size, 0);
});

test("PPR：种子自己排第一，但不会吃掉全部（与「只返回邻居」的区别）", () => {
  const g = mkGraph([[1, 2], [1, 3]]);
  const r = pprRanks(g, [1]);
  const sorted = [...r.entries()].sort((a, b) => b[1] - a[1]);
  assert.equal(sorted[0]![0], 1, "种子应排第一（重启分量保底）");
  assert.ok(sorted[0]![1] < 1, "但份额必须小于 1，否则等于没扩散");
});

test("firstHops：万节点链只做一次 BFS，不再逐节点回溯", () => {
  const g = mkGraph(Array.from({ length: 11_999 }, (_, i) => [i + 1, i + 2]));
  const hops = firstHops(g, [1]);
  assert.equal(hops.size, 11_999);
  assert.equal(hops.get(12_000)!.from, 1);
});

test("firstHops：返回从种子到每个节点的最短路径第一跳，环不会死循环", () => {
  const g = mkGraph([[1, 2], [2, 3], [3, 1]]); // 三角形环
  const hops = firstHops(g, [1]);
  assert.equal(hops.get(2)!.from, 1, "2 的第一跳应来自种子 1");
  assert.equal(hops.get(3)!.from, 1, "3 经环也可由 1 直接到（1—3 有边）");
  assert.equal(hops.get(1), undefined, "种子自己不产生 hop");
});

// ── 集成：真库 + 边 + expandByLinks ─────────────────────────
test("两跳扩展：A—B—C 链，cap=2 时能摸到 C（旧的一跳做不到）", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "主人说下周三要买蛋糕");
  const b = mem(db, "蛋糕店在小区南门");
  const c = mem(db, "南门那家蛋糕店周三休息");
  linkIfNew(db, a, b, "related", 0.8, "cos 0.88·字面 0.4 同一件事", NOW);
  linkIfNew(db, b, c, "related", 0.8, "cos 0.85·字面 0.3 同一件事", NOW);

  const out = expandByLinks(db, [hit(a)], { k: 2, now: NOW });
  const ids = out.map((h) => h.id);
  assert.deepEqual(ids, [b, c], `应依次是 B、C（直连优先），实际 ${ids}`);
  // 每条都要说出经过哪条边
  for (const h of out) assert.ok(h.viaLink?.why, `#${h.id} 缺 viaLink.why`);
});

test("两跳反向验证：断掉 B—C 边后 C 不可达 —— 证明 C 是「走线走到的」", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "主人说下周三要买蛋糕");
  const b = mem(db, "蛋糕店在小区南门");
  const c = mem(db, "南门那家蛋糕店周三休息");
  linkIfNew(db, a, b, "related", 0.8, "cos 0.88·字面 0.4", NOW);
  // 只建 a—b，故意不建 b—c
  const out = expandByLinks(db, [hit(a)], { k: 2, now: NOW });
  assert.deepEqual(out.map((h) => h.id), [b], "没有 b—c 边时不许出现 C");
  assert.ok(!out.some((h) => h.id === c));
});

test("作废的边不扩（valid_to 已过）", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "主人说想去看海");
  const b = mem(db, "海边那家民宿订满了");
  linkIfNew(db, a, b, "related", 0.9, "cos 0.9·字面 0.5", NOW);
  db.prepare("UPDATE memory_links SET valid_to=? WHERE src_id=? AND dst_id=?")
    .run("2026-11-01T00:00:00.000Z", a, b);
  assert.deepEqual(expandByLinks(db, [hit(a)], { k: 2, now: NOW }), [], "止期已过的边不该再带路");
});

test("没有 why 的边不载入（说不清为什么连的线不许参与回想）", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "她在整理书架");
  const b = mem(db, "书架第二层有本旧相册");
  db.prepare("INSERT INTO memory_links(src_id,dst_id,rel,weight,why,created_at) VALUES(?,?,?,?,?,?)")
    .run(a, b, "related", 0.9, "", NOW.toISOString());
  assert.deepEqual(expandByLinks(db, [hit(a)], { k: 2, now: NOW }), []);
});

test("dormant 邻居不靠线强拉（只扩 active/fading）", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "她说想去坐船");
  const b = mem(db, "码头的船票要提前买");
  linkIfNew(db, a, b, "related", 0.9, "cos 0.9·字面 0.5", NOW);
  db.prepare("UPDATE memories SET stage='dormant' WHERE id=?").run(b);
  assert.deepEqual(expandByLinks(db, [hit(a)], { k: 2, now: NOW }), [], "dormant 走 flashback，不走线");
});

test("空图直接返回空（零条链接时不许报错，也不许编）", () => {
  const home = H();
  const db = openDb(join(home, "m.db")).db;
  const a = mem(db, "只有一条记忆");
  assert.deepEqual(expandByLinks(db, [hit(a)], { k: 2, now: NOW }), []);
  assert.equal(loadGraph(db, NOW).nodes, 0);
});

// ── 变异测试抓到的盲区（2026-11-23）：默认参数从没被断言 ──────────────
test("默认 alpha 是 0.55：一跳/二跳的比值必须与 1/α 一致（±5%）", () => {
  const g = mkGraph([[1, 2], [2, 3]]);
  const r = pprRanks(g, [1]); // 不传 opts —— 测的就是默认值
  const ratio = r.get(2)! / r.get(3)!;
  // 注意是 2/α 而不是 1/α：2 有**两个**邻居（1 和 3，邻接是双向的），份额要平分。
  assert.ok(
    Math.abs(ratio - 2 / 0.55) < 0.15,
    `默认 α 变了：r2/r3=${ratio.toFixed(3)}，α=0.55 时应≈${(2 / 0.55).toFixed(3)}`,
  );
});

test("默认 iters 收敛到位：再多迭代两轮，排名不变", () => {
  const g = mkGraph([[1, 2], [2, 3], [3, 4]]);
  const a = pprRanks(g, [1]);
  const b = pprRanks(g, [1], { iters: 30 });
  for (const id of [2, 3, 4]) {
    assert.ok(Math.abs((a.get(id) ?? 0) - (b.get(id) ?? 0)) < 0.005, `#${id} 未收敛：${a.get(id)} vs ${b.get(id)}`);
  }
});
