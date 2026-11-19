/**
 * 配置 / 诊断 / 项目 / 导出路由（从 web/server.ts 抽出，行为逐字不变）。
 * 命中任一路由就自己写响应并 return true；没命中 return false。
 * 只通过 ConfigCtx 拿闭包量，不与 server.ts 形成运行期循环依赖。
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { readJson } from "../body.ts";
import type { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { readFileConfig, writeFileConfig, resolveConfig, configSources, normalizeAgentName, UI_THEMES } from "../../configfile.ts";
import { ttsPatch, visionPatch, cfgGroupsPatch, rawPatch, rawView } from "../../config-custom.ts";
import { lastPreflight, preflight } from "../../preflight.ts";
import { capabilities, type Capabilities } from "../../capabilities.ts";
import { CLI_COMMANDS } from "../../commands.ts";
import { indexState } from "../../embedindex.ts";
import { modelKeyOf } from "../../config.ts";
import { isInstalled } from "../../ollama.ts";
import { fingerprint, type Provider } from "../../auth.ts";
import { gate as coolGate, reset as coolReset } from "../../cooldown.ts";
import { currentGeneration, bumpGenerationIfChanged } from "../../generation.ts";
import { loadPersonaText, savePersonaFile, PERSONA_FILES, type PersonaFile } from "../../persona.ts";
import { appendEvent, newEventId } from "../../journal.ts";
import { loadPolicy, type Policy } from "../../policy.ts";
import { listProject } from "../../project.ts";
import { execute } from "../../execute.ts";
import type { ToolRegistry } from "../../tools.ts";

type SecretStore = ReturnType<typeof import("../../auth.ts").createStore>;
const joinDir = (a: string, b: string) => join(a, b);

/** 只声明本模块真正用到的 deps 字段（结构化类型，WebDeps 天然可赋值）。
 *  不 import server.ts 的 WebDeps —— 连 type-only 反向引用都不留。 */
export interface ConfigDeps {
  db: DatabaseSync;
  home: string;
  inboxDir: string;
  tools?: ToolRegistry;
  mcpInfo?: { servers: string[]; tools: string[]; errors: string[]; running?: string | null };
  getConfig: () => { roles: Record<string, { provider: string; model: string; baseUrl?: string }>; ollama: string };
  budgetUsd?: number;
  deskToken?: string;
  policy?: Policy;
}

export interface ConfigCtx {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  deps: ConfigDeps;
  now: () => Date;
  json: (res: ServerResponse, code: number, obj: unknown) => void;
  readBody: (req: IncomingMessage) => Promise<string>;
  writeGuarded: (req: IncomingMessage) => { ok: boolean; reason?: string };
  secrets: () => SecretStore;
}

/**
 * 能力自述的取数口径：`/api/capabilities` 与 `/api/overview` 共用，
 * 避免两处各写一份参数导致「同一时刻两份状态不一致」。
 * 只读缓存，不主动探头（preflight 内部按需走本地回环）。
 */
async function readCapabilities(deps: ConfigDeps): Promise<Capabilities> {
  const cfgNow = deps.getConfig();
  const pf = lastPreflight(cfgNow.ollama);
  return capabilities({
    db: deps.db, home: deps.home, cfg: resolveConfig(deps.home),
    ollama: pf ? { base: pf.base, online: pf.online, names: pf.names, ...(pf.error ? { error: pf.error } : {}) } : null,
    ...(deps.mcpInfo ? { mcp: deps.mcpInfo } : {}),
    hooks: (await import("../../hooks.ts")).loadHooks(deps.home),
    commands: CLI_COMMANDS,
    panel: true,
  });
}

export async function handleConfig(ctx: ConfigCtx): Promise<boolean> {
  const { req, res, url, deps, now, json, readBody, writeGuarded, secrets } = ctx;
      if (req.method === "GET" && url.pathname === "/api/tools") {
        const reg = deps.tools;
        json(res, 200, (reg ? reg.list() : []).map((t) => ({ name: t.name, description: t.description, tier: t.tier, parameters: t.parameters })));
        return true;
      }
      // ── 本地模型（C-4）：一个端点、列已装、拿当前生效值，面板据此分两块 ──
      // B-0：能力自述（工具来自 verbs / provider 来自配置 / degraded 来自真探测）
      // ── 外观偏好（现在只剩开机片头档位；头像框已删 2026-11-01）──
      if (req.method === "GET" && url.pathname === "/api/ui") {
        const boot = await import("../boot.ts");
        const ui = readFileConfig(deps.home).ui ?? {};
        json(res, 200, {
          splash: boot.splashMode(ui),
          theme: UI_THEMES.includes(ui.theme ?? "") ? (ui.theme as string) : "carbon",
          modes: boot.SPLASH_MODES,
          shell: ui.shell === "classic" ? "classic" : "notebook",
          shells: ["classic", "notebook"],
          // 两个状态分开报，别把「配置开了」谎报成「正在跑」（2026-11-15 决策 2）
          // 「正在跑」只认运行期信号：配置驱动的启动没有 --beat，认 argv 会报反
          beat: ui.beat === true,
          beatRunning: process.env.JJ_BEAT_RUNNING === "1",
          // 2026-11-15：把**原始值**也报出来。上面几个是运行时归一化后的档位（没设就给默认），
          // 界面要显示的是用户到底写没写、写了什么，不能拿归一化值冒充。
          raw: { sound: ui.sound, volume: ui.volume, cfgGroups: ui.cfgGroups ?? null, theme: ui.theme ?? null,
            splash: ui.splash ?? null, shell: ui.shell ?? null },
        });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/ui") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as Record<string, unknown>;
        const boot = await import("../boot.ts");
        // 都能单独改：只传哪个就改哪个（别把别的顺手写回默认值）
        const patch: Record<string, unknown> = {};
        if (body.theme !== undefined) {
          const v = String(body.theme ?? "");
          if (!UI_THEMES.includes(v)) {
            json(res, 400, { error: "E_BAD_THEME", why: "只能是 " + UI_THEMES.join(" / ") });
            return true;
          }
          patch.theme = v;
        }
        if (body.splash !== undefined) {
          const v = String(body.splash ?? "");
          if (!(boot.SPLASH_MODES as readonly string[]).includes(v)) {
            json(res, 400, { error: "E_BAD_SPLASH", why: "只能是 " + boot.SPLASH_MODES.join(" / ") });
            return true;
          }
          patch.splash = v;
        }
        if (body.shell !== undefined) {
          const v = String(body.shell ?? "");
          if (v !== "classic" && v !== "notebook") {
            json(res, 400, { error: "E_BAD_SHELL", why: "只能是 classic / notebook" });
            return true;
          }
          patch.shell = v;
        }
        // 心跳开关：只收真布尔。字符串 "false" 在这里会被当 truthy，必须显式拒
        if (body.beat !== undefined) {
          if (typeof body.beat !== "boolean") {
            json(res, 400, { error: "E_BAD_BEAT", why: "beat 只能是 true / false" });
            return true;
          }
          patch.beat = body.beat;
        }
        // 声音：以前前端写死 CP_SOUND=true，点了刷新就回去。现在由用户写进 config。
        if (body.sound !== undefined) {
          if (typeof body.sound !== "boolean") { json(res, 400, { error: "E_BAD_SOUND", why: "sound 只能是 true / false" }); return true; }
          patch.sound = body.sound;
        }
        if (body.volume !== undefined) {
          const v = typeof body.volume === "string" ? Number(body.volume) : body.volume;
          if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) {
            json(res, 400, { error: "E_BAD_VOLUME", why: "volume 要在 0–1 之间" }); return true;
          }
          patch.volume = v;
        }
        // 设置页分组 / 顺序：用户自己的布局，整份校验，null = 恢复内置默认
        if (body.cfgGroups !== undefined) {
          const r = cfgGroupsPatch(body.cfgGroups);
          if (!r.ok) { json(res, 400, { error: r.error, why: r.why }); return true; }
          patch.cfgGroups = r.patch;
        }
        if (!Object.keys(patch).length) { json(res, 400, { error: "E_EMPTY_PATCH" }); return true; }
        writeFileConfig(deps.home, { ui: patch });
        json(res, 200, { ok: true, ...patch });
        return true;
      }

      // ── 对话上下文预算（2026-11-16）：工作档不设总预算，聊天档的 2600 可关 ──
      if (req.method === "GET" && url.pathname === "/api/brief") {
        const b = readFileConfig(deps.home).brief ?? {};
        const briefMod = await import("../../brief.ts");
        json(res, 200, { ok: true, chatUnlimited: b.chatUnlimited === true,
          chatTotal: b.chatUnlimited === true ? null : briefMod.CHAT_TOTAL,
          workTotal: null, why: "工作档不设总预算；聊天关掉后同样不做总量收口" });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/brief") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { chatUnlimited?: unknown };
        // 只收真布尔：字符串 "false" 会被当 truthy，必须显式拒（与 beat 同一条规矩）
        if (typeof body.chatUnlimited !== "boolean") {
          json(res, 400, { error: "E_BAD_BRIEF", why: "chatUnlimited 只能是 true / false" });
          return true;
        }
        writeFileConfig(deps.home, { brief: { chatUnlimited: body.chatUnlimited } });
        const briefMod = await import("../../brief.ts");
        json(res, 200, { ok: true, chatUnlimited: body.chatUnlimited,
          chatTotal: body.chatUnlimited ? null : briefMod.CHAT_TOTAL, workTotal: null });
        return true;
      }

      // ── AstrBot 插件市场（只读浏览）：源地址由人配；GET 只从 config 读，不接受 query 覆盖，
      //    否则任何前端都能让服务端去 fetch 任意 URL（SSRF 面）。
      // @seam SEAM-07 面：市场路由只读（GET）—— 安装/启用不许在浏览路径里发生（全块见 src/plugins.ts parseMarketRecords 上方）。
      if (req.method === "GET" && url.pathname === "/api/market") {
        const { OFFICIAL_MARKET, fetchMarket } = await import("../../plugins.ts");
        const registry = String(readFileConfig(deps.home).market?.registry ?? "").trim();
        const s = String(url.searchParams.get("sort") ?? "stars");
        const sort = s === "downloads" || s === "updated" || s === "name" ? s : "stars";
        const n = Number(url.searchParams.get("limit") ?? 60);
        try {
          const v = await fetchMarket(registry || OFFICIAL_MARKET, {
            q: String(url.searchParams.get("q") ?? "").slice(0, 120),
            limit: Number.isFinite(n) ? n : 60, sort,
            force: url.searchParams.get("force") === "1",
          });
          json(res, 200, { ok: true, official: !registry, registry, ...v });
        } catch (e) {
          json(res, 502, { ok: false, error: String((e as Error).message ?? e).slice(0, 200) });
        }
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/market") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const { marketUrlError, resetMarketCache } = await import("../../plugins.ts");
        const body = await readJson(req) as { registry?: unknown };
        const registry = body.registry === null || body.registry === undefined
          ? "" : String(body.registry).trim().slice(0, 500);
        const why = registry ? marketUrlError(registry) : null;
        if (why) { json(res, 400, { error: "E_BAD_MARKET_URL", why }); return true; }
        writeFileConfig(deps.home, { market: { registry } });
        resetMarketCache();
        json(res, 200, { ok: true, registry });
        return true;
      }

      // ── 直接编辑配置（VS Code 式 settings.json）：只开放 ui / tts / vision 三个命名空间。
      //     GET 脱敏（密钥在 SecretStore，不在这份里）；PUT 按命名空间合并，别的一律不动。
      if (req.method === "GET" && url.pathname === "/api/config/raw") {
        json(res, 200, { ok: true, ...rawView(readFileConfig(deps.home)),
          namespaces: ["ui", "tts", "vision"] });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/config/raw") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as Record<string, unknown>;
        const r = rawPatch(body);
        if (!r.ok) { json(res, 400, { error: r.error, why: r.why }); return true; }
        const cfg = writeFileConfig(deps.home, r.patch);
        json(res, 200, { ok: true, ...rawView(cfg) });
        return true;
      }

      // ── 任务编排（M7 最小切片）：列表 / 推进 / 改状态 / 新建 ──
      if (req.method === "GET" && url.pathname === "/api/tasks") {
        const tk = await import("../../tasks.ts");
        const all = tk.listTasks(deps.db);
        json(res, 200, { tasks: all.map((t) => ({ id: t.id, goal: t.goal, status: t.status, stalled: t.stalled,
          steps: t.steps.map((x) => ({ n: x.n, intent: x.intent, verb: x.verb ?? null, ok: x.ok ?? null,
            verified: x.verified ?? null, result: (x.result ?? "").slice(0, 400), verifyWhy: x.verifyWhy ?? null, at: x.at })) })) });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/tasks") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { action?: string; id?: number; goal?: string };
        const tk = await import("../../tasks.ts");
        if (body.action === "create") {
          try {
            const t = tk.createTask(deps.db, String(body.goal ?? ""));
            json(res, 200, { ok: true, task: { id: t.id, goal: t.goal, status: t.status } });
          } catch (e) { json(res, 400, { error: String((e as Error).message) }); }
          return true;
        }
        const id = Number(body.id ?? 0);
        const t = tk.getTask(deps.db, id);
        if (!t) { json(res, 404, { error: "E_NO_TASK" }); return true; }
        if (body.action === "pause" || body.action === "resume" || body.action === "done" || body.action === "abandon") {
          const map = { pause: "paused", resume: "active", done: "done", abandon: "abandoned" } as const;
          tk.setTaskStatus(deps.db, id, map[body.action as keyof typeof map]);
          json(res, 200, { ok: true, status: map[body.action as keyof typeof map] });
          return true;
        }
        if (body.action === "tick") {
          if (t.status !== "active") { json(res, 409, { error: "E_TASK_NOT_ACTIVE", status: t.status }); return true; }
          const { tickOnce, localAsk, realRun } = await import("../../taskrunner.ts");
          const verdict = await tickOnce({ db: deps.db, home: deps.home, ask: localAsk(deps.home), run: realRun(deps.home, deps.db) }, t);
          json(res, 200, { ok: true, kind: verdict.kind, stalled: verdict.task.stalled, status: verdict.task.status,
            step: "step" in verdict ? { n: verdict.step.n, intent: verdict.step.intent, ok: verdict.step.ok, verified: verdict.step.verified ?? null, result: (verdict.step.result ?? "").slice(0, 400) } : null });
          return true;
        }
        json(res, 400, { error: "E_BAD_ACTION", why: "create / tick / pause / resume / done / abandon" });
        return true;
      }

      // ── 工作区域：数据放哪（2026-11-06 用户：不能全在 C 盘）──
      if (req.method === "GET" && url.pathname === "/api/where") {
        const dd = await import("../../datadir.ts");
        const root = dd.readRoot();
        json(res, 200, {
          root: root ?? dd.defaultRoot(),
          home: deps.home,
          custom: Boolean(root),
          defaultRoot: dd.defaultRoot(),
          hasPointer: Boolean(dd.whereFilePath()),
        });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/where") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const dd = await import("../../datadir.ts");
        const body = await readJson(req) as { root?: string; move?: boolean };
        const v = dd.validRoot(String(body.root ?? ""));
        if (!v.ok) { json(res, 400, { error: v.why }); return true; }
        // 搬迁是可选的：默认不搬（安全），搬的时候先复制、核对文件数
        let report = null as null | { ok: boolean; files: number; why?: string; to: string };
        if (body.move) {
          const m = dd.moveData(deps.home, v.root);
          report = { ok: m.ok, files: m.files, to: m.to, ...(m.why ? { why: m.why } : {}) };
          if (!m.ok) { json(res, 500, { error: m.why ?? "E_MOVE_FAILED", moved: report }); return true; }
        }
        try { dd.writeRoot(v.root); } catch (e) { json(res, 400, { error: String((e as Error).message) }); return true; }
        json(res, 200, { ok: true, root: v.root, moved: report, needsRestart: true });
        return true;
      }

      // ── 清空重来：先备份 → 写标记 → 下次启动在 openDb 之前真删（2026-11-06）──
      if (req.method === "POST" && url.pathname === "/api/reset") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { action?: string; confirm?: string };
        if (body.action !== "wipe") { json(res, 400, { error: "E_BAD_ACTION", why: "只支持 wipe" }); return true; }
        if (String(body.confirm ?? "") !== "清空") { json(res, 400, { error: "E_NEED_CONFIRM", why: "确认词要写「清空」" }); return true; }
        const dd = await import("../../datadir.ts");
        const ts = now().toISOString().replace(/[:.]/g, "-");
        const backup = join(dirname(deps.home), "backup-" + ts);
        try {
          const { cpSync } = await import("node:fs");
          cpSync(deps.home, backup, { recursive: true });
        } catch (e) { json(res, 500, { error: "E_BACKUP_FAILED", why: String((e as Error).message) }); return true; }
        try { dd.markWipe(deps.home, backup); }
        catch (e) { json(res, 500, { error: "E_WIPE_MARK_FAILED", why: String((e as Error).message), backup }); return true; }
        json(res, 200, { ok: true, backup, needsRestart: true });
        return true;
      }

      // ── 宿主层：跑脚本用哪个解释器（默认 PowerShell；Git Bash 让用户自己配）──
      if (req.method === "GET" && url.pathname === "/api/host") {
        const h = await import("../../host.ts");
        const found = h.detectShells({ gitbashPath: readFileConfig(deps.home).host?.gitbashPath });
        const cur = h.resolveShell(deps.home);
        json(res, 200, {
          wanted: readFileConfig(deps.home).host?.shell ?? "auto",
          active: { kind: cur.shell.kind, label: cur.shell.label, path: cur.shell.path, profile: h.profileOf(cur.shell) },
          fellBack: cur.fellBack, reason: cur.reason ?? null,
          available: Object.values(found).filter((x) => x.kind !== "none").map((x) => ({ kind: x.kind, label: x.label, path: x.path })),
          gitbashPath: readFileConfig(deps.home).host?.gitbashPath ?? null,
        });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/host") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { shell?: string; gitbashPath?: string };
        const allowed = ["auto", "powershell", "pwsh", "gitbash", "bash"];
        const shell = String(body.shell ?? "auto");
        if (!allowed.includes(shell)) { json(res, 400, { error: "E_BAD_SHELL", why: "只能是 " + allowed.join(" / ") }); return true; }
        const patch: { shell: string; gitbashPath?: string } = { shell };
        if (typeof body.gitbashPath === "string") {
          const p = body.gitbashPath.trim();
          if (p && !existsSync(p)) { json(res, 400, { error: "E_NO_BASH", why: "这个路径上找不到 bash.exe：" + p }); return true; }
          if (p) patch.gitbashPath = p;
        }
        writeFileConfig(deps.home, { host: patch });
        json(res, 200, { ok: true, host: patch });
        return true;
      }

      // ── 超级权限（2026-11-01）：完全接管电脑，也能改记忆与人格 ──
      // 模型**没有**任何路径能开它：只有这里，且要手输确认词（前端的 confirm 只是提示，
      // 真正的关口是下面的 word 校验 + writeGuarded + 审计事件）。
      if (req.method === "GET" && url.pathname === "/api/super") {
        const sg = await import("../../supergrant.ts");
        json(res, 200, {
          ...sg.readSuper(deps.home),
          stillDeny: [...sg.SUPER_STILL_DENY],
          keepDirs: [...sg.SUPER_KEEP_DIRS],
        });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/super") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const sg = await import("../../supergrant.ts");
        const body = await readJson(req) as { action?: string; word?: string; because?: string };
        if (body.action === "off") {
          const r = sg.disableSuper(deps.home) as Extract<Awaited<ReturnType<typeof sg.disableSuper>>, { ok: true }>;
          try {
            appendEvent(deps.inboxDir, {
              v: 1, id: newEventId(), ts: now().toISOString(), kind: "super_grant_close", actor: "user", payload: {},
            });
          } catch { /* 事件写不下不影响 */ }
          json(res, 200, { ok: true, state: r.state });
          return true;
        }
        // 2026-11-01 用户定：**确认步骤取消** —— 点一下就能开。
        // 边界改由这几条扛：只有人在设置里能点（writeGuarded + 同源）、必须留一句理由、
        // 开关写进 super.json 与 inbox、随时一键收回。
        const r = sg.enableSuper(deps.home, { because: body.because, now: now() });
        if (!r.ok) { json(res, 400, r); return true; }
        try {
          appendEvent(deps.inboxDir, {
            v: 1, id: newEventId(), ts: now().toISOString(), kind: "super_grant_open", actor: "user",
            payload: { because: body.because ?? "" },
          });
        } catch { /* 同上 */ }
        json(res, 200, { ok: true, state: r.state });
        return true;
      }

      // ── 插件（MCP）与技能：装/删（写操作，走 writeGuarded + 审计）──
      if (req.method === "GET" && url.pathname === "/api/plugins") {
        const pl = await import("../../plugins.ts");
        json(res, 200, { ok: true, ...pl.installedPlugins(deps.home) });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/plugins") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const pl = await import("../../plugins.ts");
        const body = await readJson(req) as {
          action?: string; kind?: string; name?: string; command?: string; args?: string[]; trust?: string; tools?: string[]; content?: string;
        };
        const kind = body.kind === "skill" ? "skill" : "mcp";
        const action = body.action === "remove" ? "remove" : "add";
        const name = String(body.name ?? "");
        const r = kind === "skill"
          ? (action === "remove" ? pl.removeSkill(deps.home, name) : pl.writeSkill(deps.home, { id: name, content: body.content }))
          : (action === "remove" ? pl.removeMcpServer(deps.home, name)
             : pl.addMcpServer(deps.home, { name, command: body.command, args: body.args, trust: body.trust, tools: body.tools }));
        if (r.ok) {
          try {
            appendEvent(deps.inboxDir, {
              v: 1, id: newEventId(), ts: now().toISOString(),
              kind: (kind === "skill" ? "skill_" : "mcp_") + action, actor: "user",
              payload: { name, command: body.command ?? null },
            });
          } catch { /* 事件写不下不影响结果 */ }
          try {
            deps.db.prepare(
              "INSERT INTO exec_audit(id,ts,verb,tier,argv_json,cwd,exit_code,duration_ms,decision,deny_reason) VALUES(?,?,?,?,?,?,?,?,?,?)",
            ).run(newEventId(), now().toISOString(), kind === "skill" ? "panel.skill" : "panel.mcp", "T1",
              JSON.stringify({ action, name }).slice(0, 500), deps.home, 0, 0, "allowed", null);
          } catch { /* 审计失败不该拖垮结果，但上面已经有 inbox 事件 */ }
        }
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true, note: r.note ?? null, ...pl.installedPlugins(deps.home) } : r);
        return true;
      }

      // ── git 校样（只读）：status / diff / log 都走 verbs → execute → policy → audit ──
      if (req.method === "GET" && url.pathname === "/api/git") {
        const what = String(url.searchParams.get("what") ?? "status");
        const verb = what === "diff" ? "git.diff" : what === "log" ? "git.log" : "git.status";
        const path = url.searchParams.get("path");
        const policy = deps.policy ?? await loadPolicy(deps.home);
        const r = await execute({ db: deps.db, policy, ctx: { home: deps.home, now } },
          verb, path ? { path } : {});
        json(res, r.ok ? 200 : 400, { ok: r.ok, what, output: r.output.slice(0, 200_000), tier: r.tier, code: r.code ?? null });
        return true;
      }

      // ── 文件面板（只读）：项目两个根下的目录与文件，白名单与 project.* 同一套 ──
      if (req.method === "GET" && url.pathname === "/api/project/tree") {
        const dir = String(url.searchParams.get("dir") ?? "");
        try {
          const entries = listProject(dir);
          json(res, 200, { ok: true, dir, roots: ["jingjing", "docs"], entries });
        } catch (e) {
          json(res, 400, { ok: false, error: String((e as Error).message ?? e).slice(0, 200) });
        }
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/project/file") {
        const path = String(url.searchParams.get("path") ?? "");
        const policy = deps.policy ?? await loadPolicy(deps.home);
        const r = await execute({ db: deps.db, policy, ctx: { home: deps.home, now } },
          "project.read", { path });
        json(res, r.ok ? 200 : 400, { ok: r.ok, path, text: r.output.slice(0, 200_000), code: r.code ?? null });
        return true;
      }

      // ── 技能（docs/runtime/11 第二优先）：只读列表；正文走 skill.read（同一条闸门） ──
      if (req.method === "GET" && url.pathname === "/api/skills") {
        const sk = await import("../../skills.ts");
        const agentsDir = join(process.env.AGENTS_HOME ?? join(homedir(), ".agents"), "skills");
        json(res, 200, {
          dirs: [join(deps.home, "skills"), agentsDir],
          skills: sk.scanSkills(deps.home).map((x) => ({
            id: x.id, name: x.name, description: x.description, source: x.source,
            bytes: x.bytes, parsed: x.parsed, file: x.file,
          })),
        });
        return true;
      }

      // ── 诊断 / 部署 / 导出：面板要能自己说清楚「现在什么状态」──
      if (req.method === "GET" && url.pathname === "/api/doctor") {
        try {
          const { doctor } = await import("../../doctor.ts");
          const rep = await doctor({ db: deps.db, home: deps.home });
          json(res, 200, rep);
        } catch (e) { json(res, 500, { error: String((e as Error)?.message ?? e).slice(0, 200) }); }
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/deploy") {
        try {
          const { coreFpFromHome } = await import("../../deploy/fingerprint.ts");
          const pkgPath = joinDir(process.cwd(), "package.json");
          let version = "?";
          try { version = (JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string }).version ?? "?"; } catch { /* dev 下没有也正常 */ }
          let dbBytes = 0;
          try { dbBytes = statSync(joinDir(deps.home, "memory.db")).size; } catch { /* 新装还没建库 */ }
          json(res, 200, {
            version,
            mode: deps.deskToken ? "desktop" : "dev",
            home: deps.home,
            node: process.version,
            uptimeS: Math.round(process.uptime()),
            dbBytes,
            fingerprint: coreFpFromHome(deps.home),
          });
        } catch (e) { json(res, 500, { error: String((e as Error)?.message ?? e).slice(0, 200) }); }
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/export") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        try {
          const { exportHome, defaultExportDir } = await import("../../handoff.ts");
          const r = exportHome(deps.home, defaultExportDir(deps.home));
          json(res, 200, { ...r, ok: true });
        } catch (e) { json(res, 500, { error: String((e as Error)?.message ?? e).slice(0, 200) }); }
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/export/verify") {
        const dir = String(url.searchParams.get("dir") ?? "");
        if (!dir) { json(res, 400, { error: "E_NO_DIR" }); return true; }
        try {
          const { verifyExport } = await import("../../handoff.ts");
          const v = verifyExport(dir);
          json(res, 200, { ok: v.ok, files: v.manifest ? Object.keys(v.manifest.files).length : 0, counts: v.manifest?.counts ?? null, problems: v.problems.slice(0, 10) });
        } catch (e) { json(res, 500, { error: String((e as Error)?.message ?? e).slice(0, 200) }); }
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/capabilities") {
        json(res, 200, await readCapabilities(deps));
        return true;
      }
      // 状态总览（阶段 1，2026-11-15）：能力 / 配置体检 / 模型与接口 / 资源当前快照。
      // **纯只读**：不写任何文件、不新增写入端点、不 spawn 外部进程。
      // 尤其不调 wsl.status()（内部会 spawnSync wsl.exe，本环境有命令安全黑名单）。
      if (req.method === "GET" && url.pathname === "/api/overview") {
        const {
          buildOverview, scanHome,
        } = await import("../../overview.ts");
        const cfg = resolveConfig(deps.home);
        const file = readFileConfig(deps.home);
        const cap = await readCapabilities(deps);
        const pf = lastPreflight(cfg.ollama);

        // 只报「有没有登记」，不取密钥值
        const secretFlags: Record<string, boolean> = {};
        for (const p of ["deepseek", "anthropic", "openai", "vision", "tts"] as Provider[]) {
          secretFlags[p] = Boolean(secrets().get(p));
        }

        const memoryRow = deps.db.prepare(
          `SELECT count(*) AS total,
                  sum(CASE WHEN julianday(created_at) > julianday('now','-7 days') THEN 1 ELSE 0 END) AS added7d
             FROM memories WHERE status='active'`,
        ).get() as { total?: number; added7d?: number } | undefined;
        const { spentToday, dayRange } = await import("../../budget.ts");
        // 和 spentToday 同一口径（见 status.ts /api/usage）：本地日界 → UTC 区间
        const dr = dayRange();
        const usageRow = deps.db.prepare(
          `SELECT count(*) n, sum(in_tokens) i, sum(out_tokens) o FROM usage WHERE ts >= ? AND ts < ?`,
        ).get(dr.start, dr.end) as { n?: number; i?: number; o?: number } | undefined;
        const mem = process.memoryUsage();

        json(res, 200, buildOverview({
          cfg,
          file,
          sources: configSources(deps.home),
          caps: cap,
          secrets: secretFlags,
          // 心跳：只认运行期信号（serve 真启动了才置位），配置只代表「下次启动会开」
          beatRunning: process.env.JJ_BEAT_RUNNING === "1",
          beatConfigured: (file.ui ?? {}).beat === true,
          memory: {
            total: Number(memoryRow?.total ?? 0),
            added7d: Number(memoryRow?.added7d ?? 0),
          },
          usage: {
            todayUsd: +spentToday(deps.db).toFixed(6),
            calls: Number(usageRow?.n ?? 0),
            inTokens: Number(usageRow?.i ?? 0),
            outTokens: Number(usageRow?.o ?? 0),
          },
          proc: {
            rss: mem.rss,
            heapUsed: mem.heapUsed,
            external: mem.external,
            uptimeS: Math.round(process.uptime()),
            node: process.version,
            pid: process.pid,
          },
          scan: scanHome(deps.home),
          ollamaProbed: Boolean(pf),
          now: now(),
        }));
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/models") {
        const cfg = deps.getConfig();
        const src = configSources(deps.home);
        // 设置页每次打开都强制重探：preflight 的 5 分钟缓存会把「Ollama 没起」的旧结果
        // 留到它起来之后 —— 用户看到的就是「Ollama 识别不到了」。一次tags 请求很便宜。
        const force = url.searchParams.get("force") === "1";
        const probe = await preflight(cfg.ollama, { force });
        json(res, 200, {
          endpoint: cfg.ollama,
          online: probe.online,
          error: probe.error ?? null,
          installed: probe.names,
          index: (() => {
            try {
              const e = cfg.roles["embed"];
              return indexState(deps.db, modelKeyOf(e));
            } catch { return null; }
          })(),
          roles: ["embed", "route", "extract", "salience", "conflict", "night"].map((r) => ({
            role: r, model: cfg.roles[r]?.model ?? "", source: src[r] ?? "default",
            installed: cfg.roles[r]?.model ? isInstalled(probe.names, cfg.roles[r]!.model) : null,
          })),
        });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/models") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { default?: string; night?: string; embed?: string };
        const patch: Record<string, string> = {};
        for (const k of ["default", "night", "embed"] as const) {
          const v = body[k];
          if (v === undefined) continue;
          if (typeof v !== "string" || v.length > 120 || /[\u0000-\u001f]/.test(v)) {
            json(res, 400, { error: "E_BAD_MODEL" }); return true;
          }
          patch[k] = v;
        }
        if (!Object.keys(patch).length) { json(res, 400, { error: "E_NOTHING_TO_DO" }); return true; }
        writeFileConfig(deps.home, { local: patch });
        const cfg = deps.getConfig();
        json(res, 200, { ok: true, now: Object.fromEntries(Object.entries(cfg.roles).map(([r, c]) => [r, c.model || null])) });
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/config") {
        const cfg = deps.getConfig();
        const store = secrets();
        const ex = cfg.roles["express"]!;
        // 只读一次：每次 get() 在 Windows 上是一个 PowerShell 进程（DPAPI 解密）
        const key = store.get(ex.provider as Provider);
        json(res, 200, {
          agent: { name: normalizeAgentName(readFileConfig(deps.home).agent?.name) },
          provider: ex.provider,
          model: ex.model,
          baseUrl: ex.baseUrl ?? null,
          ollama: cfg.ollama,
          secretStore: store.kind,
          hasKey: Boolean(key),
          keyFingerprint: key ? fingerprint(key) : null,
          // D-2：冷却中要让 banner 说得出来（不是静默失败）
          cooldown: (() => {
            const g = coolGate(ex.provider);
            return g.blocked ? { reason: g.reason ?? "冷却中", remainingMs: g.remainingMs ?? 0 } : null;
          })(),
          budgetUsd: deps.budgetUsd ?? 2,
        });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/config") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as {
          provider?: string; model?: string; baseUrl?: string; key?: string | null;
          agent?: { name?: string };
        };
        // 改她的名字：「鲸鲸」只是预置人格名，不是项目名（和接口配置无关，单独一次请求）
        if (body.agent && typeof body.agent.name === "string") {
          const name = normalizeAgentName(body.agent.name);
          writeFileConfig(deps.home, { agent: { name } });
          json(res, 200, { ok: true, agent: { name } });
          return true;
        }
        // key: null = 清除（不能用 ""，那个语义已经被“没传”占用了）
        if (body.key === null) {
          const provider = (body.provider ?? deps.getConfig().roles["express"]!.provider) as Provider;
          const removed = secrets().clear(provider);
          json(res, 200, { ok: true, provider, removed, hasKey: false });
          return true;
        }
        if (body.key !== undefined && body.key !== "") {
          if (body.key.includes("�")) { json(res, 400, { error: "E_ENCODING" }); return true; }
          if (!/^\S{8,}$/.test(body.key)) { json(res, 400, { error: "E_BAD_KEY" }); return true; }
          const provider = (body.provider ?? deps.getConfig().roles["express"]!.provider) as Provider;
          secrets().set(provider, body.key.trim());
          coolReset(provider);          // 换了新 key 就立刻解冷却，否则"换好了还要等 5 分钟"没法学
        }
        const patch: Record<string, unknown> = {};
        if (body.provider || body.model || body.baseUrl) {
          patch.express = {
            ...(body.provider ? { provider: body.provider } : {}),
            ...(body.model ? { model: body.model } : {}),
            ...(body.baseUrl ? { baseUrl: body.baseUrl } : {}),
          };
        }
        if (Object.keys(patch).length) writeFileConfig(deps.home, patch as any);
        const cfg = deps.getConfig();
        json(res, 200, {
          ok: true,
          provider: cfg.roles["express"]!.provider,
          model: cfg.roles["express"]!.model,
          hasKey: Boolean(secrets().get(cfg.roles["express"]!.provider as Provider)),
        });
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/persona") {
        // H-5：连当前代一起给面板（面板要显示「第几代」）
        const gen = currentGeneration(deps.db, deps.home);
        json(res, 200, { files: loadPersonaText(deps.home), editable: PERSONA_FILES, generation: gen });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/persona") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { file?: string; content?: string; because?: string };
        try {
          const r = savePersonaFile(deps.home, body.file as PersonaFile, body.content ?? "", now(), String(body.because ?? "").slice(0, 500));
          // H-5 分代：人格**真的变了**才开新代（重复保存不该产生新一代）
          let gen = null;
          if ((r as { changed?: boolean }).changed) {
            const b = bumpGenerationIfChanged(deps.db, deps.home, String(body.because ?? ""), now());
            gen = b.generation;
            if (b.bumped) {
              appendEvent(deps.inboxDir, {
                v: 1, id: newEventId(), ts: now().toISOString(), kind: "persona_gen", actor: "user",
                payload: { gen: gen.gen, fingerprint: gen.fingerprint, because: gen.because },
              } as never);
            }
          } else {
            gen = currentGeneration(deps.db, deps.home);
          }
          json(res, 200, {
            ok: true, ...r,
            generation: gen,
            note: "之后的记忆属于这一代；旧记忆仍按原来的代解释（要追溯请用 jingjing persona migrate）",
          });
        } catch (e) {
          json(res, 400, { error: String(e).replace(/^Error: /, "") });
        }
        return true;
      }

      // ── WSL 之手（2026-11-12）：她自己的 Linux 小房子 ──
      if (req.method === "GET" && url.pathname === "/api/wsl") {
        const w = await import("../../wsl.ts");
        json(res, 200, w.status(deps.home));
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/wsl") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { autonomous?: boolean; distro?: string };
        const w = await import("../../wsl.ts");
        writeFileConfig(deps.home, { wsl: {
          ...(typeof body.autonomous === "boolean" ? { autonomous: body.autonomous } : {}),
          ...(body.distro ? { distro: String(body.distro).slice(0, 40) } : {}),
        } });
        json(res, 200, { ok: true, ...w.status(deps.home) });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/wsl/setup") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const w = await import("../../wsl.ts");
        const r = w.setup(deps.home);
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true, ...w.status(deps.home) } : { ok: false, error: r.why });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/wsl/snapshot") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const w = await import("../../wsl.ts");
        const r = w.snapshot(deps.home);
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true, file: r.file, snapshots: w.listSnapshots(deps.home) } : { ok: false, error: r.why });
        return true;
      }

      // ── 眼（2026-11-12）：视觉配置 + 云闸 + key ──
      if (req.method === "GET" && url.pathname === "/api/vision") {
        const v = await import("../../vision.ts");
        const key = secrets().get("vision");
        json(res, 200, { ...v.visionConfig(deps.home),
          raw: readFileConfig(deps.home).vision ?? {},
          hasKey: Boolean(key), keyFingerprint: key ? fingerprint(key) : null });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/vision") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as Record<string, unknown>;
        if (body.key === null) secrets().clear("vision");
        else if (typeof body.key === "string" && body.key.trim()) {
          if (!/^\S{8,}$/.test(body.key.trim())) { json(res, 400, { error: "E_BAD_KEY" }); return true; }
          secrets().set("vision", body.key.trim());
        }
        const r = visionPatch(body);
        if (!r.ok) { json(res, 400, { error: r.error, why: r.why }); return true; }
        if (Object.keys(r.patch).length) writeFileConfig(deps.home, { vision: r.patch });
        const v = await import("../../vision.ts");
        json(res, 200, { ok: true, ...v.visionConfig(deps.home),
          raw: readFileConfig(deps.home).vision ?? {}, hasKey: Boolean(secrets().get("vision")) });
        return true;
      }

      // ── 自我更新接回路（2026-11-12）：她写的技能草稿箱 ──
      if (req.method === "GET" && url.pathname === "/api/skills/drafts") {
        const su = await import("../../selfupdate.ts");
        json(res, 200, {
          drafts: su.listDrafts(deps.home),
          versions: su.recentVersions(deps.home, 8),
          frozenUntil: su.frozenUntil(deps.db, now()),
        });
        return true;
      }
      const promoteM = url.pathname.match(/^\/api\/skills\/drafts\/([A-Za-z0-9_-]+)\/promote$/);
      if (req.method === "POST" && promoteM) {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const su = await import("../../selfupdate.ts");
        const r = su.promoteDraft(deps.home, deps.db, promoteM[1]!, now());
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true, version: r.version, rollback: r.rollback } : { ok: false, error: r.code, why: r.why });
        return true;
      }
      const dropM = url.pathname.match(/^\/api\/skills\/drafts\/([A-Za-z0-9_-]+)\/drop$/);
      if (req.method === "POST" && dropM) {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const su = await import("../../selfupdate.ts");
        const r = su.dropDraft(deps.home, dropM[1]!);
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true } : { ok: false, error: r.why });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/skills/revert") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { id?: string; why?: string };
        const su = await import("../../selfupdate.ts");
        const r = su.revertSkill(deps.home, deps.db, String(body.id ?? ""), String(body.why ?? ""), now());
        json(res, r.ok ? 200 : 400, r.ok ? { ok: true, version: r.version } : { ok: false, error: r.code, why: r.why });
        return true;
      }

      // ── TTS（2026-11-12，陪伴视图 P2）：她开口说话 ──
      if (req.method === "GET" && url.pathname === "/api/tts/voices") {
        const t = await import("../../tts.ts");
        json(res, 200, await t.listVoices(deps.home));
        return true;
      }
      if (req.method === "GET" && url.pathname === "/api/tts/status") {
        const t = await import("../../tts.ts");
        const key = secrets().get("tts");
        // raw 是用户真正写下的值（没写就是空），status 是运行时归一化后的可用性 —— 两者分开报，
        // 别拿默认值冒充用户配置（2026-11-15「别替我预设」）。
        json(res, 200, { ...(await t.ttsStatus(deps.home)),
          raw: readFileConfig(deps.home).tts ?? {}, hasKey: Boolean(key),
          keyFingerprint: key ? fingerprint(key) : null });
        return true;
      }
      if (req.method === "PUT" && url.pathname === "/api/tts") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as Record<string, unknown>;
        // key 单独走 SecretStore，绝不进 config.json（与 vision / express 同一套）
        if (body.apiKey === null) secrets().clear("tts");
        else if (typeof body.apiKey === "string" && body.apiKey.trim()) {
          if (!/^\S{8,}$/.test(body.apiKey.trim())) { json(res, 400, { error: "E_BAD_KEY" }); return true; }
          secrets().set("tts", body.apiKey.trim());
        }
        const r = ttsPatch(body);
        if (!r.ok) { json(res, 400, { error: r.error, why: r.why }); return true; }
        // 只有「真的传了配置字段」才写；单独传 apiKey 也是一次合法操作
        if (Object.keys(r.patch).length) writeFileConfig(deps.home, { tts: r.patch });
        const t = await import("../../tts.ts");
        const cfg = readFileConfig(deps.home);
        json(res, 200, { ok: true, ...(await t.ttsStatus(deps.home)), raw: cfg.tts ?? {},
          hasKey: Boolean(secrets().get("tts")) });
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/tts") {
        const g = writeGuarded(req); if (!g.ok) { json(res, 403, { error: g.reason }); return true; }
        const body = await readJson(req) as { text?: string; voice?: string };
        const t = await import("../../tts.ts");
        try {
          const r = await t.synthesize(deps.home, String(body.text ?? ""), body.voice ? String(body.voice) : undefined,
            { key: secrets().get("tts") });
          res.writeHead(200, { "content-type": r.mime, "content-length": String(r.data.length), "cache-control": "no-store" });
          res.end(r.data);
        } catch (e) {
          json(res, 400, { error: String((e as Error).message ?? e).replace(/^Error: /, "") });
        }
        return true;
      }

  return false;
}
