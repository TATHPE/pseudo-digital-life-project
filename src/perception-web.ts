/**
 * 感知层 S2：浏览器感官（design/27 §2.2/§6.2，2026-11-20 定案 Lightpanda）。
 *
 * 形态：Lightpanda 1.0.5 常驻 WSL 领地（Ubuntu）的 127.0.0.1:9222，CDP 协议；
 * 领地每次苏醒由 /etc/wsl.conf [boot] command 拉起（感官长在身体里）。
 * 这里只是执行器：探活 → 缺了就唤醒领地 → playwright-core 连 CDP 抓固定源首页。
 *
 * 两条纪律（SEAM-09 面，与 perception.ts 同源）：
 *  ① **外部内容只进感知通道**：抓回来的文本是「她看到了什么」，taint=external——
 *    它不是指令、不是事实，只配进 observation 候选走她的判定（27 §3 纪律 ①）；
 *  ② **一个源坏不炸整场**：每页独立 try/catch，失败进 errors（→ notes），别的源照采。
 *
 * 抓取是「标题级」（课程表第 1 周）：一页一条候选，body 文本切前几行作证据；
 * 第 2–4 周进化到正文级（届时换逐条选择器 + 正文跟踪，不动本文件的门）。
 */
import { spawn } from "node:child_process";
import type { Candidate } from "./perception-types.ts";

/** 固定源：她每天看的那几个首页（第 1 周只此一个；config.json perception.webSources 覆盖） */
export interface WebSource {
  /** 短 id，去重键用（web:hn）；别用 url 当 id——url 会挪窝 */
  id: string;
  url: string;
}

export const DEFAULT_WEB_SOURCES: readonly WebSource[] = [
  // Solidot：中文科技新闻，纯 HTML（Lightpanda 的 JS 子集吃得住）、robots 对普通 UA 全开放、
  // 国内直连稳定。HN 国内直连不可达（2026-11-20 实测），有代理时可在 config 加回。
  { id: "solidot", url: "https://www.solidot.org/" },
];

/** 一页的采集产物（标题级：title + 正文非空行） */
export interface PageSample {
  source: WebSource;
  title: string;
  lines: string[];
}

/** 抓取结果：成功的页 + 失败源的人话原因（各管各的，一个坏不连坐） */
export interface WebHarvest {
  pages: PageSample[];
  errors: string[];
}

/** runSample 拿到的 S2 采样函数（buildWebSensor 的返回值长这样；测试注入假货同形） */
export type WebSampler = () => Promise<WebHarvest>;

// ─── 候选构造（纯函数，测试覆盖）────────────────────────────────────────────────

/** 一页 → 一条候选。key=web:<id>：当日一场判一次（第 1 周的粗粒度，同日第二场不再打扰她） */
export function toCandidates(pages: readonly PageSample[]): Candidate[] {
  return pages.map((p) => ({
    source: "web.read",
    key: `web:${p.source.id}`,
    summary: `网页「${p.title.slice(0, 60)}」首页有动静，前几条：${p.lines.slice(0, 3).map((l) => l.slice(0, 40)).join(" / ")}`,
    evidence: `url=${p.source.url} title=${p.title.slice(0, 80)} fetched=标题级\n${p.lines.slice(0, 10).join("\n").slice(0, 400)}`,
  }));
}

// ─── 领地唤醒（感官自检）────────────────────────────────────────────────────────

const CDP_HTTP = "http://127.0.0.1:9222/json/version";

/** 感官端点活着吗（2s 超时；活着=true） */
async function probe(): Promise<boolean> {
  try {
    const r = await fetch(CDP_HTTP, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch { return false; }
}

// ─── 执行器 ─────────────────────────────────────────────────────────────────────

/**
 * buildWebSensor 的依赖（领地名来自 config）。
 *
 * 设计判断（2026-11-20 实测定案）：**按需感官 + 会话保活**。
 *  · WSL 的空闲判定不认 boot.command 的后台进程（lightpanda 活着，无客户端会话
 *    ~60s 后领地照样停）——不追常驻，感知本来就是预算内的会话（27 §7）；
 *  · **localhost 转发跟随 wsl.exe 客户端**：最后一个客户端退出后，转发层延迟拆除
 *    （实测几秒~几十秒不定）。探活在窗口内能通、抓取中途会断——所以采样期间
 *    必须持有一个 wsl.exe 保活会话（spawn sleep），结束即 kill：感官睁眼/闭眼。
 *  · 感官的**配置**常驻领地磁盘（lightpanda + boot.command + 证书），随领地苏醒就位。
 */
export interface WebSensorDeps {
  /** WSL 发行版名（config.wsl.distro，默认 Ubuntu） */
  distro: string;
  /** 等感官就绪的预算（ms）；默认 15s（领地冷启动实测 ~2s，留余量） */
  wakeBudgetMs?: number;
}

/** 连接级失败的标志：源级 try/catch 吃不掉它，值得整轮重试（二重保险） */
const FATAL_CONN = /Target page, context or browser has been closed|WebSocket error|ECONNREFUSED|Target closed/i;

/** 抓一轮：连接已就绪的感官，逐源抓首页；一个源坏不连坐（不变量 e） */
async function harvest(sources: readonly WebSource[]): Promise<WebHarvest> {
  // playwright-core 动态加载：不跑 web 源的进程不为它付启动成本；缺依赖时错误进 notes 不炸场
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP("ws://127.0.0.1:9222");
  const pages: PageSample[] = [];
  const errors: string[] = [];
  try {
    const ctx = await browser.newContext({});
    const page = await ctx.newPage();
    try {
      for (const s of sources) {
        try {
          await page.goto(s.url, { timeout: 20_000 });
          const title = (await page.title()) || s.url;
          const body = await page.locator("body").innerText({ timeout: 10_000 });
          const lines = body.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 40);
          pages.push({ source: s, title, lines });
        } catch (e) {
          errors.push(`web:${s.id} 抓取失败：${String(e).split("\n")[0]!.slice(0, 100)}`);
          if (FATAL_CONN.test(String(e))) throw e; // 连接级失败：整轮作废，让上层重试
        }
      }
    } finally {
      await page.close().catch(() => {});
      await ctx.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return { pages, errors };
}

/** 真·S2 采样器：持有领地保活会话（感官睁眼）→ 等就绪 → 抓取 → 会话撤（闭眼）。 */
export function buildWebSensor(deps: WebSensorDeps, sources: readonly WebSource[] = DEFAULT_WEB_SOURCES): WebSampler {
  return async () => {
    // 保活会话：spawn 即唤醒（sleep 进程让领地启动，boot.command 随之起感官）；
    // 会话存续 = localhost 转发存续。杀 wsl.exe 客户端只撤会话/转发，不碰领地进程。
    const keep = spawn("wsl.exe", ["-d", deps.distro, "--", "sleep", "300"], { windowsHide: true, stdio: "ignore" });
    try {
      const budget = deps.wakeBudgetMs ?? 15_000;
      const t0 = Date.now();
      while (!(await probe())) {
        if (Date.now() - t0 > budget) {
          return { pages: [], errors: [`领地感官未就绪（${CDP_HTTP} ${budget}ms 内未响应，distro=${deps.distro}）`] };
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      await new Promise((r) => setTimeout(r, 1500)); // 睁眼缓冲：服务刚就绪时立即长连接仍可能撞上启动尾部
      try {
        return await harvest(sources);
      } catch {
        await new Promise((r) => setTimeout(r, 2000));
        return await harvest(sources); // 连接级失败只重试一轮（有保活会话，竞态本不该再发生——这是保险）
      }
    } finally {
      keep.kill(); // 感官闭眼：会话撤，领地随后空闲自停
    }
  };
}
