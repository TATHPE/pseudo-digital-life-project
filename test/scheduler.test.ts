import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/cli/jingjing.ts"), "utf8");

test("ui.beat 只包住主动开口，不包住 standing/activity 后台调度", () => {
  const beatIf = src.indexOf('if (rest.includes("--beat") || beatFromUi)');
  const beatClose = src.indexOf("\n      }\n      // 常驻指令调度", beatIf);
  const standing = src.indexOf("let standingBusy = false", beatClose);
  const activity = src.indexOf("let activityBusy = false", standing);
  assert.ok(beatIf > 0 && beatClose > beatIf, "要能找到心跳分支边界");
  assert.ok(standing > beatClose && activity > standing, "后台调度必须在心跳分支之外");
});
