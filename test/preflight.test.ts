import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight, lastPreflight, resetPreflight, missingFrom, describeSkip, PREFLIGHT_TTL_MS } from "../src/preflight.ts";

const B = "http://127.0.0.1:11434";

test("C-3 不可达 ≠ 失败：返回 online:false，不抛异常", async () => {
  resetPreflight();
  let calls = 0;
  const st = await preflight(B, { probe: async () => { calls++; return { online: false, names: [], error: "ECONNREFUSED" }; } });
  assert.equal(st.online, false);
  assert.equal(st.error, "ECONNREFUSED");
  assert.equal(calls, 1, "探一次就够，不许重试风暴");
});

test("C-3 按端点缓存 5 分钟：短时间内只探一次，force 可强制重探", async () => {
  resetPreflight();
  let calls = 0;
  let t = 1_000_000;
  const probe = async () => { calls++; return { online: true, names: ["bge-m3:latest"] }; };
  await preflight(B, { probe, now: () => t });
  t += 60_000;                       // 1 分钟后：命中缓存
  const second = await preflight(B, { probe, now: () => t });
  assert.equal(calls, 1, "TTL 内不该再敲端口");
  assert.equal(second.cached, true);

  t += PREFLIGHT_TTL_MS;             // 超过 TTL
  await preflight(B, { probe, now: () => t });
  assert.equal(calls, 2, "过了 TTL 要重探");

  await preflight(B, { probe, now: () => t, force: true });
  assert.equal(calls, 3, "force 必须绕过缓存");
});

test("C-3 并发去重：同一时刻的多个调用共享一次探测", async () => {
  resetPreflight();
  let calls = 0;
  let release: (v: { online: boolean; names: string[] }) => void = () => {};
  const probe = () => { calls++; return new Promise<{ online: boolean; names: string[] }>((r) => { release = r; }); };
  const p1 = preflight(B, { probe, force: true });
  const p2 = preflight(B, { probe, force: true });
  release({ online: true, names: [] });
  await Promise.all([p1, p2]);
  assert.equal(calls, 1, "并发应共享同一个 in-flight 请求");
});

test("C-3 lastPreflight 只读缓存：没探过就是 null（/health 不许自己探头）", async () => {
  resetPreflight();
  assert.equal(lastPreflight(B), null);
  await preflight(B, { probe: async () => ({ online: true, names: ["bge-m3"] }) });
  assert.equal(lastPreflight(B)?.online, true);
});

test("C-3 missingFrom 容忍 :latest；describeSkip 分清三种原因", async () => {
  resetPreflight();
  const st = await preflight(B, { probe: async () => ({ online: true, names: ["bge-m3:latest"] }) });
  assert.deepEqual(missingFrom(st, ["bge-m3"]), [], "bge-m3 与 bge-m3:latest 是同一个");
  assert.deepEqual(missingFrom(st, ["qwen2.5:7b"]), ["qwen2.5:7b"]);

  // ① 端点不可达
  resetPreflight();
  const off = await preflight(B, { probe: async () => ({ online: false, names: [], error: "ECONNREFUSED" }) });
  assert.match(String(describeSkip(off, [{ role: "extract", model: "bge-m3" }])), /不可达/);

  // ② 没配
  const on = await preflight(B, { force: true, probe: async () => ({ online: true, names: ["bge-m3"] }) });
  assert.match(String(describeSkip(on, [{ role: "extract", model: "" }])), /未配置/);

  // ③ 配了但没装
  assert.match(String(describeSkip(on, [{ role: "extract", model: "qwen2.5:7b" }])), /未安装/);

  // ④ 都齐了 → null（不跳过）
  assert.equal(describeSkip(on, [{ role: "extract", model: "bge-m3" }]), null);
});

test("C-3 night 的跳过原因能区分「端点不可达」与「没装模型」", async () => {
  // 这一条测的是 describeSkip 的语义；night 直接用它，所以原因不会混
  resetPreflight();
  const off = await preflight(B, { probe: async () => ({ online: false, names: [] }) });
  const a = describeSkip(off, [{ role: "extract", model: "bge-m3" }]);
  const on = await preflight(B, { force: true, probe: async () => ({ online: true, names: [] }) });
  const b = describeSkip(on, [{ role: "extract", model: "bge-m3" }]);
  assert.notEqual(a, b);
  assert.match(String(a), /不可达/);
  assert.match(String(b), /未安装/);
});

test("C-3 embed 已配不能盖住“聊天角色没配”（night 报错过一次）", async () => {
  resetPreflight();
  const on = await preflight(B, { force: true, probe: async () => ({ online: true, names: ["bge-m3"] }) });
  const why = describeSkip(on, [
    { role: "route", model: "" }, { role: "extract", model: "" }, { role: "night", model: "" },
  ]);
  assert.match(String(why), /未配置本地模型/);
  // 已配但没装的那类要同时报出来
  const both = describeSkip(on, [{ role: "route", model: "" }, { role: "extract", model: "qwen2.5:7b" }]);
  assert.match(String(both), /未配置/);
  assert.match(String(both), /未安装/);
});

test("lastPreflight 过期即 null：一次失败的探活不许永久污染 /health（2026-11-23 实机 bug）", async () => {
  resetPreflight();
  // 模拟「启动瞬间 Ollama 忙、3 秒超时」这一次失败
  await preflight(B, { probe: async () => ({ online: false, names: [], error: "The operation was aborted" }) });
  assert.equal(lastPreflight(B)?.online, false, "刚探完的结果要能读到");
  // 但过了 maxAge 之后就不算数 —— 否则 /health 会一直说 ollama-unreachable，
  // 而实际 Ollama 在线（实机：/api/ps 里还列着 bge-m3）
  assert.equal(lastPreflight(B, 0), null, "超过 maxAge 必须返回 null，让调用方重探");
  assert.equal(lastPreflight(B, -1), null);
});

test("失败结果只缓存 30 秒（成功仍 5 分钟）：启动瞬间的假阴性要能自己好", async () => {
  resetPreflight();
  let t = 1_000_000;
  const now = () => t;
  // 启动瞬间：Ollama 忙，探活超时
  await preflight(B, { now, probe: async () => ({ online: false, names: [], error: "aborted" }) });
  // 20 秒后：还在负缓存期内，不重探（省端口）
  t += 20_000;
  const hit = await preflight(B, { now, probe: async () => { throw new Error("不该重探"); } });
  assert.equal(hit.online, false);
  assert.equal(hit.cached, true, "30 秒内应命中缓存");
  // 35 秒后：必须重探，假阴性自愈
  t += 15_000;
  const again = await preflight(B, { now, probe: async () => ({ online: true, names: ["bge-m3"] }) });
  assert.equal(again.online, true, "超过 30 秒还在用失败结果 —— 假阴性会挂满 5 分钟");
  assert.equal(again.cached, false);
});
