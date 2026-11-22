import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember } from "../src/store.ts";
import { buildRelatedLinks } from "../src/graphbuild.ts";

const NOW = new Date("2026-11-22T12:00:00Z");
const H = () => mkdtempSync(join(tmpdir(), "jj-gbuild-"));

/** 造一条带向量的记忆（vec_memories 是 vec0 虚表，memory_id 主键，blob 是 Float32）
 *  维度钉死 512（JJ_EMBED_DIM），传入的短向量自动补零 —— cos 只由非零维决定，不受影响。 */
function memWithVec(db: ReturnType<typeof openDb>["db"], text: string, v: number[]): number {
  const id = remember(db, { layer: "narrative", kind: "episode", text, now: NOW });
  const full = new Array(512).fill(0);
  for (let i = 0; i < Math.min(v.length, 512); i++) full[i] = v[i];
  db.prepare("INSERT OR REPLACE INTO vec_memories(memory_id, embedding) VALUES(?, ?)")
    .run(BigInt(id), new Uint8Array(new Float32Array(full).buffer));
  return id;
}

const linkCount = (db: ReturnType<typeof openDb>["db"]) =>
  (db.prepare("SELECT count(*) n FROM memory_links WHERE rel='related'").get() as { n: number }).n;

test("建 related：相似的建边、不相似的不建", () => {
  const db = openDb(join(H(), "m.db")).db;
  // 1.0 归一化向量：A 与 B 夹角小（cos≈0.85），C 正交（cos≈0）
  const a = memWithVec(db, "主人说下周三要买蛋糕", [1, 0, 0, 0]);
  const b = memWithVec(db, "蛋糕店在小区南门", [0.85, 0.53, 0, 0]);
  memWithVec(db, "今天服务器重启了三次", [0, 0, 1, 0]);
  const r = buildRelatedLinks(db, { now: NOW });
  assert.equal(r.built, 1);
  assert.deepEqual(r.edges.map((e) => [e.a, e.b]), [[a, b]]);
  assert.ok(r.edges[0]!.cos >= 0.8);
  // why 必须以可核对的数字起头（J-3b）
  const why = (db.prepare("SELECT why FROM memory_links").get() as { why: string }).why;
  assert.match(why, /^cos 0\.\d+·字面 0\.\d+ /);
});

test("反向：太像（≥ maxCos）不建 related —— 那是 near-dup，该走 supersede 合并", () => {
  const db = openDb(join(H(), "m.db")).db;
  memWithVec(db, "进程被杀 18 分钟（11-13 20:11）", [1, 0, 0, 0]);
  memWithVec(db, "进程被杀 19 分钟（11-13 19:41）", [0.99, 0.14, 0, 0]); // cos≈0.99
  const r = buildRelatedLinks(db, { now: NOW });
  assert.equal(r.built, 0, "cos≈0.99 的两条不该连成 related");
  assert.ok(r.skippedDup >= 1, "应记为 skippedDup");
  assert.equal(linkCount(db), 0);
});

test("幂等：跑两次边数不变（走 linkIfNew 的 ON CONFLICT）", () => {
  const db = openDb(join(H(), "m.db")).db;
  memWithVec(db, "她喜欢下雨天", [1, 0, 0, 0]);
  memWithVec(db, "下雨天她会把窗开一条缝", [0.8, 0.6, 0, 0]);
  buildRelatedLinks(db, { now: NOW });
  const first = linkCount(db);
  buildRelatedLinks(db, { now: NOW });
  assert.equal(linkCount(db), first, "重复跑不许翻倍");
});

test("dryRun：只算不写", () => {
  const db = openDb(join(H(), "m.db")).db;
  memWithVec(db, "她想学做面包", [1, 0, 0, 0]);
  memWithVec(db, "面包要发酵两小时", [0.8, 0.6, 0, 0]);
  const r = buildRelatedLinks(db, { now: NOW, dryRun: true });
  assert.equal(r.built, 1, "报告里要算出来");
  assert.equal(linkCount(db), 0, "但库里不许落");
});

test("perNode 限额：每个节点最多 perNode 条，挤掉的计入 skippedCap", () => {
  const db = openDb(join(H(), "m.db")).db;
  // 一条中心 + 四条都在同一方向但彼此错开（都跟中心像，彼此也像）
  const c = memWithVec(db, "中心记忆", [1, 0, 0, 0]);
  memWithVec(db, "邻居一", [0.8, 0.6, 0, 0]);
  memWithVec(db, "邻居二", [0.8, 0.55, 0.2, 0]);
  memWithVec(db, "邻居三", [0.8, 0.5, 0.3, 0]);
  memWithVec(db, "邻居四", [0.8, 0.45, 0.4, 0]);
  const r = buildRelatedLinks(db, { now: NOW, perNode: 2 });
  const deg = db.prepare(
    "SELECT count(*) n FROM memory_links WHERE rel='related' AND (src_id=? OR dst_id=?)",
  ).get(c, c) as { n: number };
  assert.ok(deg.n <= 2, `中心节点最多 2 条，实际 ${deg.n}`);
  assert.ok(r.skippedCap > 0, "被上限挤掉的要如实计数");
});

test("人拆过的线不会接回（links_blocked）", () => {
  const db = openDb(join(H(), "m.db")).db;
  const a = memWithVec(db, "她讨厌香菜", [1, 0, 0, 0]);
  const b = memWithVec(db, "香菜要切得很碎", [0.8, 0.6, 0, 0]);
  db.prepare(
    "INSERT INTO meta(key,value) VALUES('links_blocked',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).run(`${a}:${b}:related`);
  const r = buildRelatedLinks(db, { now: NOW });
  assert.equal(r.built, 0, "黑名单里的边不许建");
  assert.equal(r.skippedBlocked, 1);
});
