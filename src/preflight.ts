/**
 * 本地端点前置检查（C-3）
 *
 * 为什么要统一：`/api/tags` 这件事之前被抄了三遍 —— `night` 的 `missingLocalModels()`、
 * `smoke-tools` 里的一段、`models` 命令的 `probeOllama()`。三份实现迟早会漂，
 * 而漂的方式很难发现（“某一处说没模型，另一处说没事”）。
 *
 * 三条纪律（借 OpenClaw 的 `skipped` 语义）：
 *  1. **不可达 ≠ 失败**。端点没起来是“这次跳过”，不是“模型不会干活”——
 *     所以调用方拿到的是 `{ online:false }`，不是异常。
 *  2. **按端点缓存 5 分钟**（不是按角色/模型）：一台机器只有一个 Ollama，
 *     一次探活就够；否则每个角色、每次对话都去敲一次端口。
 *  3. **并发去重**：同一时刻多个调用共享一个 promise，不打端口风暴。
 *
 * 注意：这里只探活 + 列模型，**不加载模型**（那是 `models doctor` 的事）。
 */
import { probeOllama } from "./ollama.ts";

export interface PreflightState {
  base: string;
  online: boolean;
  names: string[];
  error?: string;
  /** 这次结果的时间戳（ms） */
  at: number;
  /** 是不是命中缓存（测试/日志用） */
  cached: boolean;
}

export const PREFLIGHT_TTL_MS = 5 * 60 * 1000;

/**
 * **失败结果**的缓存期（2026-11-23）。
 *
 * 背景：服务启动瞬间要在同一段事件循环里补算衰减、扫 inbox、补向量 —— 这期间
 * Ollama 探活很容易撞上 3 秒超时，探出一个假阴性。而假阴性被缓存 5 分钟，
 * `/health` 就会挂着「ollama-unreachable」让人去修一个没坏的东西。
 *
 * 工业上的通行做法：负面结果用更短的 TTL（negative caching）。30 秒后自愈，
 * 用户基本看不到；真离线的话，30 秒后重探仍然失败，也不会漏报。
 */
export const NEGATIVE_TTL_MS = 30_000;

interface Entry { at: number; state: Omit<PreflightState, "cached"> }
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<PreflightState>>();

export interface PreflightOpts {
  /** 缓存有效期，默认 5 分钟 */
  ttlMs?: number;
  /** 忽略缓存强制重探 */
  force?: boolean;
  now?: () => number;
  /** 测试注入 */
  probe?: (base: string) => Promise<{ online: boolean; names: string[]; error?: string }>;
}

export async function preflight(base: string, o: PreflightOpts = {}): Promise<PreflightState> {
  const ttl = o.ttlMs ?? PREFLIGHT_TTL_MS;
  const now = o.now ?? Date.now;
  const key = base.replace(/\/+$/, "");

  if (!o.force) {
    const hit = cache.get(key);
    if (hit) {
      // 失败结果只缓存 30 秒：启动瞬间的假阴性不该挂 5 分钟（见 NEGATIVE_TTL_MS）
      const eff = hit.state.online ? ttl : Math.min(ttl, NEGATIVE_TTL_MS);
      if (now() - hit.at < eff) return { ...hit.state, cached: true };
    }
  }
  // 并发去重**与 force 无关**：force 只是“不信缓存”，不该变成“同时打两个请求”。
  const busy = inflight.get(key);
  if (busy) return busy;

  const probe = o.probe ?? ((b: string) => probeOllama(b));
  const p = (async (): Promise<PreflightState> => {
    const r = await probe(key);
    const state = { base: key, online: r.online, names: r.names, ...(r.error ? { error: r.error } : {}), at: now() };
    cache.set(key, { at: state.at, state });
    return { ...state, cached: false };
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}

/** 只读缓存，不触发探测（`/health` 用：探针不该把探针拖慢） */
/**
 * 只读上一次探活结果，**不探头**（探针不该拉长探针）。
 *
 * `maxAgeMs`（2026-11-23 修）：原来不看过期，缓存里最后一次结果**永久有效**。
 * 后果是实机碰到的：服务启动瞬间 Ollama 正忙、3 秒超时失败一次 → 之后 `/health`
 * 一直报「ollama-unreachable、已装模型为空」，而 Ollama 明明在线（`/api/ps` 里还列着
 * bge-m3）。健康检查说谎比没有健康检查更糟 —— 它会让人去修一个没坏的东西。
 *
 * 默认给 `PREFLIGHT_TTL_MS`：和 `preflight()` 的缓存期同一个数，过期即 null，
 * 调用方自然会走重探分支。
 */
export function lastPreflight(base: string, maxAgeMs = PREFLIGHT_TTL_MS): PreflightState | null {
  const hit = cache.get(base.replace(/\/+$/, ""));
  if (!hit) return null;
  const effMax = hit.state.online ? maxAgeMs : Math.min(maxAgeMs, NEGATIVE_TTL_MS);
  if (Number.isFinite(effMax) && Date.now() - hit.at >= effMax) return null;
  return { ...hit.state, cached: true };
}

/** 测试/搬家后清缓存 */
export function resetPreflight(base?: string): void {
  if (base) cache.delete(base.replace(/\/+$/, ""));
  else { cache.clear(); inflight.clear(); }
}

/** 端点在线时，这些模型名里谁没装（容忍 :latest 后缀） */
export function missingFrom(state: PreflightState, wanted: readonly string[]): string[] {
  if (!state.online) return [];
  const has = (m: string) => state.names.includes(m) || state.names.includes(m + ":latest");
  return [...new Set(wanted.filter(Boolean))].filter((m) => !has(m));
}

/** 给调用方一句人话：为什么这次要跳过 */
export function describeSkip(state: PreflightState, localRoles: Array<{ role: string; model: string }>): string | null {
  if (!state.online) return `本地端点不可达（${state.base}${state.error ? " · " + state.error : ""}）`;
  // 两件事要分开报：**没配**（该配没配）与**配了但没装**（要 pull）。
  // 以前只看 wanted.some(Boolean) —— 于是 embed 一配，聊天角色全空也会被判成“没事”。
  const unset = localRoles.filter((r) => !r.model).map((r) => r.role);
  const miss = missingFrom(state, localRoles.map((r) => r.model));
  const parts: string[] = [];
  if (unset.length) parts.push(`未配置本地模型（${unset.join("/")}）`);
  if (miss.length) parts.push(`本地模型未安装：${miss.join(", ")}`);
  return parts.length ? parts.join("；") : null;
}
