import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember, updateMemoryText } from "../src/store.ts";
import { resolveConflict } from "../src/conflicts.ts";
import { cutLink } from "../src/links.ts";
import { closeThread } from "../src/threads.ts";
import { writeInterpretation } from "../src/interpret.ts";
import { verbByName } from "../src/verbs.ts";

const fresh = () => {
  const home = mkdtempSync(join(tmpdir(), "jj-memory-write-"));
  const d = openDb(join(home, "m.db"));
  return { home, db: d.db };
};

test("remember：FTS 写入失败时整条记忆回滚", () => {
  const { db } = fresh();
  db.exec("DROP TABLE memories_fts");
  assert.throws(() => remember(db, { layer: "narrative", kind: "episode", text: "不应留下半条" }), /no such table: memories_fts/);
  assert.equal(db.prepare("SELECT count(*) n FROM memories").get()!.n, 0);
});

test("updateMemoryText：FTS 失败时正文不变", () => {
  const { db } = fresh();
  const id = remember(db, { layer: "narrative", kind: "episode", text: "原文" });
  db.exec("DROP TABLE memories_fts");
  assert.throws(() => updateMemoryText(db, id, "改文", "human:test"), /no such table: memories_fts/);
  assert.equal(db.prepare("SELECT text FROM memories WHERE id=?").get(id)!.text, "原文");
});

test("resolveConflict：关系边失败时裁决整体回滚", () => {
  const { db } = fresh();
  const a = remember(db, { layer: "narrative", kind: "fact", text: "甲", sensitivity: "shareable" });
  const b = remember(db, { layer: "narrative", kind: "fact", text: "乙", sensitivity: "shareable" });
  db.exec("CREATE TRIGGER fail_links BEFORE INSERT ON memory_links BEGIN SELECT RAISE(ABORT,'forced'); END;");
  assert.throws(() => resolveConflict(db, { keepId: a, dropId: b }), /forced/);
  assert.equal(db.prepare("SELECT status FROM memories WHERE id=?").get(b)!.status, "active");
  assert.equal(db.prepare("SELECT count(*) n FROM memory_links").get()!.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM events WHERE kind='conflict_resolved'").get()!.n, 0);
});

test("cutLink：审计失败时止期与黑名单一起回滚", () => {
  const { db } = fresh();
  const a = remember(db, { layer: "narrative", kind: "episode", text: "甲" });
  const b = remember(db, { layer: "narrative", kind: "episode", text: "乙" });
  db.prepare("INSERT INTO memory_links(src_id,dst_id,rel,weight,why,created_at) VALUES(?,?,?,?,?,?)")
    .run(a, b, "related", 1, "测试", new Date().toISOString());
  db.exec("CREATE TRIGGER fail_events BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'forced'); END;");
  assert.throws(() => cutLink(db, { src_id: a, dst_id: b, rel: "related" }, new Date()), /forced/);
  assert.equal(db.prepare("SELECT valid_to FROM memory_links WHERE src_id=? AND dst_id=?").get(a, b)!.valid_to, null);
  assert.equal(db.prepare("SELECT value FROM meta WHERE key='links_blocked'").get(), undefined);
});

test("writeInterpretation：证据边失败时解释与旧解释归档一起回滚", () => {
  const { db } = fresh();
  const basis = remember(db, { layer: "narrative", kind: "episode", text: "她今天安静" });
  db.exec("CREATE TRIGGER fail_interpret_links BEFORE INSERT ON memory_links BEGIN SELECT RAISE(ABORT,'forced'); END;");
  assert.throws(() => writeInterpretation(db, { text: "她在专注工作", basis: [basis] }), /forced/);
  assert.equal(db.prepare("SELECT count(*) n FROM memories").get()!.n, 1, "新解释不能单独留下");
  assert.equal(db.prepare("SELECT count(*) n FROM memory_links").get()!.n, 0);
});

test("memory.remember 仲裁：已关闭承诺与语义不同的同正文不复用", async () => {
  const { home, db } = fresh();
  const first = await verbByName("memory.remember")!.run(
    { text: "明天提醒我买蛋糕", layer: "contract", kind: "promise", sensitivity: "shareable" },
    { home, db, embedder: null, now: () => new Date() },
  );
  assert.match(first, /已记住/);
  const id = Number(db.prepare("SELECT id FROM memories WHERE text='明天提醒我买蛋糕'").get()!.id);
  assert.equal(closeThread(db, id, "已经买了"), true);
  const second = await verbByName("memory.remember")!.run(
    { text: "明天提醒我买蛋糕", layer: "contract", kind: "promise", sensitivity: "shareable" },
    { home, db, embedder: null, now: () => new Date() },
  );
  assert.doesNotMatch(second, /沿用已有记忆/);
  assert.equal(db.prepare("SELECT count(*) n FROM memories WHERE text='明天提醒我买蛋糕'").get()!.n, 2);
  const third = await verbByName("memory.remember")!.run(
    { text: "明天提醒我买蛋糕", layer: "narrative", kind: "episode", sensitivity: "shareable" },
    { home, db, embedder: null, now: () => new Date() },
  );
  assert.doesNotMatch(third, /沿用已有记忆/);
  assert.equal(db.prepare("SELECT count(*) n FROM memories WHERE text='明天提醒我买蛋糕'").get()!.n, 3);
});

test("memory.remember 工具：精确重复沿用旧 id，不再插第二条", async () => {
  const { home, db } = fresh();
  const tool = verbByName("memory.remember")!;
  const ctx = { home, db, embedder: null, now: () => new Date() };
  const first = await tool.run({ text: "同一句契约", layer: "contract", kind: "boundary" }, ctx);
  const second = await tool.run({ text: "同一句契约", layer: "contract", kind: "boundary" }, ctx);
  assert.match(first, /已记住/);
  assert.match(second, /沿用已有记忆/);
  assert.equal(db.prepare("SELECT count(*) n FROM memories WHERE text='同一句契约' AND status='active'").get()!.n, 1);
});
