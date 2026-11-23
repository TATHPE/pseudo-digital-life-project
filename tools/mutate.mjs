#!/usr/bin/env node
/**
 * 轻量变异测试（2026-11-23）。
 *
 * 为什么要有它：958 个测试、958 全绿，但**没有任何东西在衡量这些测试的杀伤力**——
 * 一行 `assert.equal(x, x)` 也能让数字变绿。工业界的共识（Google Testing Blog、
 * Thoughtworks 2026 雷达、SQLite 自己也是这么做的）：覆盖率只说明"跑到过"，
 * 变异分数才说明"改了行为有没有人发现"。
 *
 * 做法：对源码做**一处**小改动（把一个比较符翻过来、删掉一次抛错、把常量挪一点），
 * 跑相关测试：
 *   · 有测试红 → killed（这一处在测试的看守下）
 *   · 全绿     → survived（这一处**没有任何测试能发现它被改坏**）
 * 存活清单 = 测试盲区地图。它不是分数，是待办。
 *
 * 纪律（照工业做法，不追 100%）：
 *   1) 只在**核心模块**上跑，不全仓；`--max` 限每个文件的变异数
 *   2) 不做 CI 门禁，按需/每周跑；门禁交给普通测试就够了
 *   3) 等价 mutant（改了但行为不变）原则上杀不掉，占存活 5–15%，分诊时人工标注
 *   4) **绝不在脏工作区跑**：启动前要求 `git status` 干净，每个 mutant 用 finally 恢复并校验 sha
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const ROOT = process.cwd();

// ── 变异算子 ─────────────────────────────────────────────
// 只做**能在单行上确定改写**的几类：比较符、逻辑、布尔、抛错、数值常量。
// 不做 AST —— 这个项目零依赖；误伤的 mutant 会被 tsc 挡住，记 invalid 跳过。
const OP = [
  { id: "ge>gt", re: />=/g, to: ">", why: "边界：>= 改成 >" },
  { id: "le<lt", re: /<=/g, to: "<", why: "边界：<= 改成 <" },
  { id: "ne=eq", re: /!==/g, to: "===", why: "取反：!== 改成 ===" },
  { id: "eq=ne", re: /(?<![=!])===(?!=)/g, to: "!==", why: "取反：=== 改成 !==" },
  { id: "and>or", re: /&&/g, to: "||", why: "逻辑：&& 改成 ||" },
  { id: "or>and", re: /\|\|/g, to: "&&", why: "逻辑：|| 改成 &&" },
  { id: "drop-throw", re: /^(\s*)throw new Error\(([^\n]*)\);\s*$/gm, to: "$1void 0; // mutation: throw removed", why: "删掉一次抛错（错误路径有没有测试守着）" },
  { id: "true>false", re: /\btrue\b/g, to: "false", why: "布尔：true 改成 false" },
  { id: "false>true", re: /\bfalse\b/g, to: "true", why: "布尔：false 改成 true" },
  { id: "const-shift", re: /(\b\d+\.\d+)\b/g, to: null, why: "数值常量挪一点（浮点）" },
];

/** 这些行明显不是可执行逻辑（import / 类型 / 注释），跳过 —— 改了也是 invalid */
const SKIP_LINE = /^\s*(import |export type |export interface |interface |type |\/\/|\*|\/\*|#)/;

/**
 * 目标模块 → 该跑哪些测试。
 *
 * **不手写清单**（2026-11-23 踩过）：手写只放了 3 个文件，漏掉 validto.test.ts，
 * 于是 EXPIRED_DAMP 明明补了精确断言还是被报"存活" —— 变异测试的映射漏一个文件，
 * 就会凭空造出一个假盲区。改成从测试源码里**自动推导**（谁 import 了这个模块），
 * 再补少量间接依赖（recall 用 search、nightly 会调 decay）。
 */
const EXTRA = {
  "src/retrieve.ts": ["test/recall.test.ts", "test/eval-rank.test.ts"],
  "src/decay.ts": ["test/nightly.test.ts"],
};

const TARGETS = ["src/decay.ts", "src/retrieve.ts", "src/graph.ts", "src/activity.ts"];

function testsFor(srcFile) {
  const mod = srcFile.replace(/^src\//, "").replace(/\.ts$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`from\\s+"\\.\\./src/${mod}\\.ts"`);
  const direct = readdirSync("test")
    .filter((f) => f.endsWith(".test.ts"))
    .filter((f) => re.test(readFileSync(join("test", f), "utf8")))
    .map((f) => "test/" + f);
  return [...new Set([...direct, ...(EXTRA[srcFile] ?? [])])];
}

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const only = arg("file", null);
const maxPerFile = Number(arg("max", 10));
const timeoutMs = Number(arg("timeout", 120)) * 1000;
const jsonOut = arg("json", null);
const verbose = !!arg("verbose", false);

console.log("注意：本脚本会临时改写被测源码。跑之前请关掉 serve / 面板，避免运行中的服务读到半截文件。");

// ── 前置：工作区必须干净（改源码的脚本，不许在有未提交改动时跑）──────
const st = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" });
if (st.status !== 0) { console.error("E_GIT: 读不到 git 状态，拒绝运行"); process.exit(2); }
const dirtyLines = String(st.stdout).trim().split("\n").filter(Boolean);
// 只拒绝 **tracked 文件的改动**：untracked 的（新脚本/新文档）不影响 git 恢复原文件。
const trackedDirty = dirtyLines.filter((l) => !l.startsWith("??"));
if (trackedDirty.length) {
  console.error("E_DIRTY: 有未提交的 tracked 改动，变异测试会临时改写源码 —— 先提交或 stash。");
  console.error(trackedDirty.slice(0, 8).map((l) => "  " + l).join("\n"));
  process.exit(2);
}
if (dirtyLines.length) {
  console.log(`（忽略 ${dirtyLines.length} 个 untracked 项：${dirtyLines.slice(0, 3).map((l) => l.slice(3)).join(", ")}…）`);
}

const files = only ? [String(only)] : TARGETS;
const report = { startedAt: new Date().toISOString(), files: {}, totals: { mutants: 0, killed: 0, survived: 0, invalid: 0, timeout: 0 } };

for (const f of files) {
  const tests = testsFor(f);
  if (!tests.length) { console.error(`E_TARGET: ${f} 没有任何测试 import 它（变异测试无从判断）`); process.exit(2); }
  const missing = tests.filter((t) => !existsSync(join(ROOT, t)));
  if (missing.length) { console.error(`E_TEST_MISSING: ${missing.join(", ")}`); process.exit(2); }

  const original = readFileSync(f, "utf8");
  const originalSha = sha(original);
  const lines = original.split("\n");

  // 收集变异点：(行号, 变异后整行文本, 算子, 说明)
  // 只在**代码部分**变异：行内 `//` 之后是注释，改注释不会改变行为，
  // 那种 mutant 存活是假盲区（2026-11-23 抓到：retrieve 的 `// 默认 0.15` 被当成代码改）
  const codeOf = (l) => {
    const i = l.indexOf("//");
    return i < 0 ? l : l.slice(0, i);
  };
  const spots = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SKIP_LINE.test(line)) continue;
    const code = codeOf(line);
    if (!code.trim()) continue;
    for (const op of OP) {
      if (!op.re.test(code)) { op.re.lastIndex = 0; continue; }
      op.re.lastIndex = 0;
      let mutatedCode;
      if (op.id === "const-shift") {
        // 浮点常量 ±10%（至少有两位小数，避免把 0 / 1 改成离谱的值）
        let hit = false;
        mutatedCode = code.replace(/\b(\d+\.\d+)\b/g, (m) => {
          const v = Number(m);
          if (!Number.isFinite(v) || v === 0) return m;
          hit = true;
          const dir = m.length % 2 === 0 ? 1.1 : 0.9;
          return (v * dir).toFixed(Math.min(4, (m.split(".")[1] || "").length + 1));
        });
        if (!hit) continue;
      } else {
        mutatedCode = code.replace(op.re, op.to);
      }
      if (mutatedCode === code) continue;
      spots.push({ line: i + 1, before: line.trim().slice(0, 90), after: mutatedCode.trim().slice(0, 90), op: op.id, why: op.why });
      break; // 一行只取第一个算子，避免多重改动
    }
  }

  const picked = spots.slice(0, maxPerFile);
  console.log(`\n══ ${f}：${spots.length} 个可变异点，取前 ${picked.length} 个（每轮跑 ${tests.length} 个测试文件）`);
  const rec = { tested: tests, nodes: picked.length, survivors: [], killed: [], invalid: [], timeout: [] };

  for (let k = 0; k < picked.length; k++) {
    const sp = picked[k];
    const mutLines = lines.slice();
    const op = OP.find((o) => o.id === sp.op);
    // 只改代码部分，行内注释原样保留（与收集阶段同一口径）
    const raw = mutLines[sp.line - 1];
    const ci = raw.indexOf("//");
    const codeOnly = ci < 0 ? raw : raw.slice(0, ci);
    const tail = ci < 0 ? "" : raw.slice(ci);
    let newCode;
    if (sp.op === "const-shift") {
      newCode = codeOnly.replace(/\b(\d+\.\d+)\b/g, (m) => {
        const v = Number(m);
        if (!Number.isFinite(v) || v === 0) return m;
        return (v * (m.length % 2 === 0 ? 1.1 : 0.9)).toFixed(Math.min(4, (m.split(".")[1] || "").length + 1));
      });
    } else {
      newCode = codeOnly.replace(op.re, op.to);
    }
    mutLines[sp.line - 1] = newCode + tail;

    writeFileSync(f, mutLines.join("\n"));
    let verdict;
    try {
      const tr = spawnSync(process.execPath, ["--test", ...tests], { encoding: "utf8", timeout: timeoutMs });
      const out = String(tr.stdout ?? "") + String(tr.stderr ?? "");
      if (tr.error && tr.error.code === "ETIMEDOUT") {
        verdict = "timeout";
      } else if (/SyntaxError|ERR_IMPORT|Cannot find module|Unexpected token/.test(out)) {
        // 变异把语法改坏了 —— 这种 mutant 没有意义，不算存活也不算被杀
        verdict = "invalid";
      } else {
        verdict = tr.status === 0 ? "survived" : "killed";
      }
    } finally {
      writeFileSync(f, original);
      if (sha(readFileSync(f, "utf8")) !== originalSha) {
        console.error(`\n!! 恢复失败，已中止：${f}（原文件 sha 不符）`);
        process.exit(3);
      }
    }

    report.totals.mutants++;
    report.totals[verdict]++;
    rec[verdict === "killed" ? "killed" : verdict === "timeout" ? "timeout" : verdict === "invalid" ? "invalid" : "survivors"].push(sp);
    const mark = verdict === "killed" ? "✗" : verdict === "survived" ? "存活" : verdict === "timeout" ? "超时" : "无效";
    console.log(`  [${k + 1}/${picked.length}] ${mark}  L${sp.line} ${sp.op}  ${sp.before.slice(0, 60)}`);
    if (verbose && verdict === "survived") console.log(`        → ${sp.after}`);
  }

  report.files[f] = rec;
  const sv = rec.survivors.length;
  console.log(`  ── ${f}：存活 ${sv} / ${rec.nodes}（kill 率 ${rec.nodes ? (((rec.nodes - sv) / rec.nodes) * 100).toFixed(0) : "-"}%）`);
}

// ── 汇总 ────────────────────────────────────────────────
const t = report.totals;
const scored = t.mutants - t.invalid;
report.finishedAt = new Date().toISOString();
console.log("\n" + "═".repeat(60));
console.log(`变异 ${t.mutants} 个：killed ${t.killed} / survived ${t.survived} / timeout ${t.timeout} / invalid ${t.invalid}`);
if (scored > 0) console.log(`变异分数（不含无效）：${((t.killed + t.timeout) / scored * 100).toFixed(1)}%`);
if (t.survived) {
  console.log("\n存活的（这些位置没有任何测试能发现被改坏 —— 按类型分诊）：");
  for (const [f, r] of Object.entries(report.files)) {
    for (const s of r.survivors) console.log(`  ${f}:${s.line}  ${s.op}  ${s.before.slice(0, 70)}`);
  }
}
if (jsonOut) {
  writeFileSync(String(jsonOut), JSON.stringify(report, null, 2));
  console.log(`\n明细写入 ${jsonOut}`);
}
// 报告制：有存活不等于脚本失败（它是一张待办清单）。要当门禁就加 --fail-on-survivor。
process.exit(arg("fail-on-survivor", false) && t.survived > 0 ? 1 : 0);
