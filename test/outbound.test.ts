import test from "node:test";
import assert from "node:assert/strict";
import { filterOutbound } from "../src/outbound.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { remember, openContracts } from "../src/store.ts";

test("P6 契约：openContracts 必须带敏感度，云载荷剔除 local_only", () => {
  const home = mkdtempSync(join(tmpdir(), "jj-outbound-contract-"));
  const d = openDb(join(home, "m.db"));
  try {
    const now = new Date();
    remember(d.db, { layer: "contract", kind: "boundary", text: "本地边界", sensitivity: "local_only", now });
    remember(d.db, { layer: "contract", kind: "boundary", text: "公开边界", sensitivity: "shareable", now });
    const rows = openContracts(d.db, now);
    assert.deepEqual(filterOutbound(rows, "cloud").map((x) => x.text), ["公开边界"]);
    assert.equal(filterOutbound(rows, "local").length, 2);
  } finally { d.db.close(); }
});

test("出网过滤：local 全收，cloud 只收 shareable；缺标签默认拒绝", () => {
  const items = [
    { text: "公开", sensitivity: "shareable" as const, taint: "trusted" as const },
    { text: "本地", sensitivity: "local_only" as const, taint: "trusted" as const },
    { text: "外部", sensitivity: "shareable" as const, taint: "external" as const },
    { text: "未分类" },
  ];
  assert.deepEqual(filterOutbound(items, "local").map((x) => x.text), ["公开", "本地", "外部", "未分类"]);
  assert.deepEqual(filterOutbound(items, "cloud").map((x) => x.text), ["公开"]);
  assert.deepEqual(filterOutbound(items, "cloud", { allowExternal: true }).map((x) => x.text), ["公开", "外部"]);
});
