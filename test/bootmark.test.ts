import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { markStart, markCleanShutdown } from "../src/boot.ts";

// 干净关机标记的生命周期（2026-11-20 修）：写到 → 读走 → 当场吃掉。
// 以前 markStart 只读不删，clearCleanShutdown 是死代码（require 在 ESM 里不存在，
// 还被 try/catch 吞掉）—— 标记一旦落盘就永远在，之后的真崩溃全被误读成正常关机。
test("干净关机标记是一次性的：读到就吃掉，只覆盖一个启停周期", () => {
  const dir = mkdtempSync(join(tmpdir(), "jj-bootmark-"));
  // 全新目录：没有标记，clean = false（可疑关机）
  const first = markStart(dir);
  assert.equal(first.clean, false, "没写过标记就是可疑关机");

  // 体面退出写标记
  markCleanShutdown(dir);
  assert.ok(existsSync(join(dir, ".clean_shutdown")), "标记要真的落盘");

  // 下次启动：读到 clean = true，且当场吃掉
  const second = markStart(dir);
  assert.equal(second.clean, true, "标记要能被读到");
  assert.ok(!existsSync(join(dir, ".clean_shutdown")),
    "读到就删 —— 不吃掉的话，之后的真崩溃也会被误读成正常关机");

  // 再下次（中间没人再写）：回到可疑
  const third = markStart(dir);
  assert.equal(third.clean, false, "吃过一次就没了，标记只覆盖一个启停周期");
});
