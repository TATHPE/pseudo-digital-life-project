import { test } from "node:test";
import assert from "node:assert/strict";
import { modelKeyOf } from "../src/config.ts";

/**
 * 索引身份 / embed 指纹都用这个键（6 处手拼过，抽出来就是为了只有一处）。
 *
 * 2026-11-23 实机 bug：配置里 embed 写的是 `bge-m3:latest`，索引记录写的是 `bge-m3`，
 * 两个键不相等 → `/health` 一直报 embed-index-stale，让人以为"换了模型、召回不可信"。
 * 而 Ollama 里这两个是同一个模型（`isInstalled` 早就按这个口径认）。
 */
test("Ollama 的 :latest 归一化：同一个模型的两个写法，键必须相等", () => {
  assert.equal(
    modelKeyOf({ provider: "ollama", model: "bge-m3:latest" }),
    modelKeyOf({ provider: "ollama", model: "bge-m3" }),
  );
  assert.equal(modelKeyOf({ provider: "ollama", model: "bge-m3" }), "ollama:bge-m3");
  assert.equal(modelKeyOf({ provider: "ollama", model: "qwen2.5:7b-instruct" }), "ollama:qwen2.5:7b-instruct", "非默认 tag 不许动");
});

test("真换了模型仍然不同（归一化不能把真变更吃掉）", () => {
  const a = modelKeyOf({ provider: "ollama", model: "bge-m3" });
  const b = modelKeyOf({ provider: "ollama", model: "nomic-embed-text" });
  assert.notEqual(a, b);
  assert.notEqual(modelKeyOf({ provider: "ollama", model: "bge-m3:latest" }), b);
});

test("云端不吃这套（远端没有 :latest 的默认 tag 语义）", () => {
  assert.equal(
    modelKeyOf({ provider: "openai", model: "text-embedding-3:latest" }),
    "openai:text-embedding-3:latest",
  );
});

test("缺 provider 默认 ollama；缺 model 返回 null", () => {
  assert.equal(modelKeyOf({ model: "bge-m3" }), "ollama:bge-m3");
  assert.equal(modelKeyOf({ provider: "ollama" }), null);
  assert.equal(modelKeyOf(null), null);
  assert.equal(modelKeyOf(undefined), null);
});
