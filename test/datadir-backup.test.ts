import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember } from "../src/store.ts";
import { backupData, moveData } from "../src/datadir.ts";

const home = () => mkdtempSync(join(tmpdir(), "jj-datadir-"));

test("运行中的 SQLite 用在线备份，不复制 WAL/SHM 半截状态", async () => {
  const src = home();
  const d = openDb(join(src, "memory.db"));
  remember(d.db, { layer: "narrative", kind: "episode", text: "在线备份里的记忆" });
  mkdirSync(join(src, "persona"));
  writeFileSync(join(src, "persona", "core.md"), "人格原文");
  const dst = join(home(), "backup");
  const files = await backupData(src, dst);
  assert.ok(files >= 2);
  assert.equal(existsSync(join(dst, "memory.db-wal")), false);
  assert.equal(existsSync(join(dst, "memory.db-shm")), false);
  assert.equal(readFileSync(join(dst, "persona", "core.md"), "utf8"), "人格原文");
  const copied = openDb(join(dst, "memory.db"));
  assert.equal(copied.db.prepare("SELECT text FROM memories").get()!.text, "在线备份里的记忆");
  copied.db.close();
  d.db.close();
});

test("moveData 返回一致性备份，目标非空时拒绝覆盖", async () => {
  const src = home();
  const d = openDb(join(src, "memory.db"));
  remember(d.db, { layer: "narrative", kind: "episode", text: "搬迁记忆" });
  const root = home();
  const moved = await moveData(src, root);
  assert.equal(moved.ok, true);
  const copied = openDb(join(root, "data", "memory.db"));
  assert.equal(copied.db.prepare("SELECT text FROM memories").get()!.text, "搬迁记忆");
  copied.db.close();
  const again = await moveData(src, root);
  assert.equal(again.ok, false);
  assert.match(again.why ?? "", /E_DEST_NOT_EMPTY/);
  d.db.close();
});
