import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveConfig, readFileConfig } from "../src/configfile.ts";

test("mode 真源：auto 不会被 resolveConfig 折叠成 chat", () => {
  const home = mkdtempSync(join(tmpdir(), "jj-mode-config-"));
  try {
    for (const mode of ["auto", "chat", "work"] as const) {
      writeFileSync(join(home, "config.json"), JSON.stringify({ mode }));
      assert.equal(readFileConfig(home).mode, mode);
      assert.equal(resolveConfig(home, {}).mode, mode);
    }
    writeFileSync(join(home, "config.json"), "{}");
    assert.equal(resolveConfig(home, {}).mode, "auto");
  } finally { rmSync(home, { recursive: true, force: true }); }
});
