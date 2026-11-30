/**
 * 可持久化的配置（13 §2）：env > data/config.json > 默认值
 * 面板里改 API 走这里；key 不进这个文件（走 auth.ts 的 DPAPI）。
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { atomicWriteFile } from "./fsx.ts";
import { applyEnv, baseConfig, type AppConfig } from "./config.ts";

/**
 * 内置主题清单（唯一真源：/api/ui 校验、config-custom 校验、首屏 data-theme 都读它）。
 * 2026-11-25 起只维护 Night Garden；旧配置里的 ledger/hermes/daylight/carbon 读取时回退 night。
 */
export const UI_THEMES: readonly string[] = ["night"];
export const DEFAULT_THEME = "night";
export function normalizeTheme(theme: unknown): string {
  return typeof theme === "string" && UI_THEMES.includes(theme) ? theme : DEFAULT_THEME;
}
/** 只保留三栏记录本；旧 classic 配置读取时回退 notebook。 */
export const UI_SHELLS: readonly string[] = ["notebook"];
export const DEFAULT_SHELL = "notebook";
export function normalizeShell(shell: unknown): string {
  return typeof shell === "string" && UI_SHELLS.includes(shell) ? shell : DEFAULT_SHELL;
}

/** 设置页的自定义布局：一组里放哪些节、按什么顺序。用户自己写，代码不预设内容。 */
export interface CfgGroup {
  name: string;
  hint?: string;
  secs: string[];
}

export interface FileConfig {
  ollama?: string;
  express?: { provider?: string; model?: string; baseUrl?: string };
  plan?: { provider?: string; model?: string };
  budget?: { dailyUsd?: number };
  /**
   * 对话上下文预算（2026-11-16 用户要求）。
   *
   * 原先两档都有总预算：聊天 2600、工作 5200，超了就按 DROP_ORDER 丢槽位。
   * 现在：
   *   · **工作档不设总预算**（不做总量收口；召回条数 / 契约条数 / 最近几轮行数等
   *     分项上限照旧，否则上下文会不可控）；
   *   · **聊天档默认仍是 2600**，`chatUnlimited: true` 时不设总预算。
   * 只影响「超量时丢不丢槽」，不影响分项上限 —— 别把「不设预算」理解成「不限条数」。
   */
  brief?: { chatUnlimited?: boolean };
  /**
   * AstrBot 插件市场源（2026-11-17）：只做浏览，不安装不运行。
   * 留空 = 官方源；自定义地址由人写（接口有 writeGuarded），模型改不了。
   */
  market?: { registry?: string };
  /**
   * 本地模型（C-4）：沿用「共享默认 + 单个例外」这个已存在的语义，
   * 不摊成 5 个格子 —— 5 个角色 × N 个模型的下拉框没人会去调。
   *   default → route / extract / salience / conflict（night 也跟着它，除非单设）
   *   night   → 自传/反思（建议比 default 大一档）
   *   embed   → 向量模型（换它必须重建索引，见 docs/ops/22 C-2）
   */
  local?: { default?: string; night?: string; embed?: string };
  /**
   * 衰减参数覆盖（E-4）。**必须在这里声明并合并** —— 以前 writeFileConfig 只合并
   * express/plan/budget/persona/local/ui，别的字段靠 `...patch` 整体替换；
   * 于是"先写参数、再 bump 版本号"的第二步会把参数整块抹掉（实测踩到）。
   */
  decay?: {
    version?: number;
    kinds?: Record<string, Record<string, number>>;
    globals?: Record<string, number>;
  };
  persona?: { name?: string };
  /** 外观偏好（头像框）——与模型配置分开放，清理接口配置时不会被意外抹掉 */
  ui?: {
    /** 头像框（已删，保留字段兼容旧配置） */
    avatar?: string;
    /**
     * 开机片头档位（照 dsh-550c-boot 的 off / simple / full）：
     *   off    不播
     *   simple 约 3.4s：logo 描边 → 填充 → 呼吸 → 项目名
     *   full   约 9s：多一层网格擦出 + 逐条真实读数 + READY
     * 默认 simple —— 2026-11-17 用户改定简易档（2026-11-02 曾明确要完整档，历史决定见 git）。
     */
    splash?: string;
    /** 主题：只维护 night（夜生花园）；旧四档配置值读取时自动回退 night，清单见 UI_THEMES */
    theme?: string;
    /** 外壳：只保留 notebook（三栏记录本）；旧 classic 配置值读取时自动回退 notebook */
    shell?: string;
    /**
     * 主动开口（心跳）是否随面板启动（2026-11-15 用户决策 2：启动参数级开关做成界面开关）。
     *
     * 为什么要有它：以前只有 `jingjing serve --beat` 这一条路，桌面壳以 `serve 0` 启动，
     * 于是界面上「主动开口」永远是关的，用户也没法从界面打开 —— 能力在，入口不在。
     *
     * **语义必须说清**：这是「下次启动要不要带心跳」的持久开关，不是热开关。
     * 写它不会让当前进程开始心跳，改完要重启（overview 里 restartRequired=true）；
     * 界面显示"已开启 / 运行中"两个状态，不许把「配置开了」谎报成「正在跑」。
     */
    beat?: boolean;
    /**
     * 陪伴视图「她开口说话」的开关与音量（2026-11-15）。
     * 以前前端写死 `CP_SOUND = true`、点一下只在内存里翻转，刷新就回去 —— 用户管这叫「给我固定了」。
     * 这两项**不设默认值**：没写就是「没设置过」，运行时按开 / 原音量走，但绝不把默认值写回配置。
     */
    sound?: boolean;
    volume?: number;
    /**
     * 设置页的分组与顺序（2026-11-15）。用户自己决定哪几节、放在哪组、排第几；
     * 不配置才用内置默认。结构与校验在 /api/ui，见 CfgGroup。
     */
    cfgGroups?: CfgGroup[];
  };
  /**
   * 她叫什么（2026-11-01）：**"鲸鲸" 只是预置人格的名字，不是项目名**。
   * 用户第一次就该能自己取；这里存下来，面板/引导页/窗口标题都读它。
   */
  agent?: { name?: string };
  /**
   * 工作模式还是聊天模式（2026-11-03 用户要求）。
   *
   * chat（手动聊天）：靠「记忆 + 召回」代替历史，简报总预算 **2600 token** —— 日常闲聊、一百轮也不爆预算。
   * work（手动工作）：带更多轮真实对话（最多 16 条 / 12 行）、**上下文不设总预算**（分项封顶）、
   * auto（未配置时默认）：按每句话自己判 chat/work，短句沿用上一轮。
   *       工具步数放宽到 45（super 60）、单轮输出上限仍是 3000。
   * 为什么必须分开：「不随轮数增长」在闲聊里成立，在连续干活时是错的 ——
   * 你连着问三件有依赖的事时，聊天模式会断片（实测她说「我看不到你的界面」）。
   */
  /** chat / work / auto（auto：按每句话自己判，2026-11-07） */
  mode?: "chat" | "work" | "auto";
  /**
   * 宿主层：跑脚本文件时用哪个解释器（2026-11-01 用户要求：PowerShell 默认，Git Bash 自配）。
   * 只影响「跑 home 里的脚本文件」，**不影响**任意命令的 argv 直传（见 src/host.ts 的头注释）。
   */
  host?: {
    /** auto | powershell | pwsh | gitbash | bash */
    shell?: string;
    /** Git Bash 的 bash.exe 绝对路径（安装位置五花八门，探测不到就让用户填） */
    gitbashPath?: string;
  };
  /**
   * WSL 之手（2026-11-12）：她自己的 Linux 小房子（docs/design/00 爆炸半径 1）。
   * autonomous 只能人开（config 写入没有模型 verb）；开了她在里面完全自主，
   * 兜底 = 逐条审计 + 定期快照 + 硬禁区（见 src/wsl.ts）。
   */
  wsl?: {
    /** 发行版名（默认 Ubuntu） */
    distro?: string;
    /** 完全自主开关：true 时 wsl.exec 不逐次问（持久，人开） */
    autonomous?: boolean;
  };
  /**
   * 感知层 S2 固定源（design/27 §6，2026-11-20）：她每天用领地 Lightpanda 看的首页清单。
   * 不配置 = 默认 Hacker News 一个；标题级起步，课程表见 27 §6.3。
   */
  perception?: {
    webSources?: Array<{ id: string; url: string }>;
  };
  /**
   * 眼（2026-11-12）：截图 + 视觉理解。屏幕内容默认只走本地；cloudEnabled 是人开的隐私闸，
   * 开了才允许把截图发云端（key 走 SecretStore 的 vision 槽）。
   * 2026-11-15：provider 不再限定 `ollama | cloud` 两个字面量 —— 那是把用户的选择钉死。
   * 现在任意字符串都存得下；运行时只区分「ollama 走 /api/chat」与「其余走 OpenAI 兼容
   * /v1/chat/completions」，厂商名只是给人看的标签。
   */
  vision?: {
    /** 任意名字：ollama / cloud / 你自己的厂商名。空 = 未设置 */
    provider?: string;
    /** 模型名，自己填；空 = 未设置 */
    model?: string;
    /** OpenAI 兼容地址 / Ollama 地址，自己填 */
    baseUrl?: string;
    /** 屏幕内容可发云端（隐私闸，默认关） */
    cloudEnabled?: boolean;
  };
  /**
   * TTS（2026-11-12 建，2026-11-15 放开）：字段口径对齐 OpenAI 兼容 /audio/speech 与
   * 常见本地推理服务（Ollama 11434/v1、LM Studio 1234/v1、llama.cpp 8080/v1、vLLM 8000/v1）：
   * baseUrl + apiKey + model + voice + speed + format；本地服务的 apiKey 常只是占位符。
   * backend 任意字符串：local=sherpa-onnx、cloud=msedge-tts、其余按 OpenAI 兼容 HTTP 走。
   * **空值就是「没设置」，不替用户补默认值**；apiKey 不落 config.json，走 SecretStore 的 tts 槽。
   */
  tts?: {
    backend?: string;
    baseUrl?: string;
    model?: string;
    voice?: string;
    /** 语速，OpenAI 口径 0.25–4.0（本地后端各自钳到自己的范围） */
    speed?: number;
    /** 播放音量 0–1（前端 Audio.volume） */
    volume?: number;
    /** response_format：mp3 / wav / opus / aac / flac / pcm */
    format?: string;
    /** gpt-4o-mini-tts 一类模型支持的语气指令 */
    instructions?: string;
    /** 本地 sherpa 模型目录 */
    modelPath?: string;
  };
  /**
   * 陪伴形象与背景（2026-11-13）：设置页里点选，素材本体在 <home>/pal/（见 src/pal.ts）。
   * 这里只存「选了哪个」；指向不存在的素材时 palState 会退回内置，不会白屏。
   */
  pal?: {
    /** 形象 id：内置 whale，或导入的 u-xxxxxxxx */
    avatar?: string;
    /** 背景 id：内置 ocean / room，或上传图的 slug */
    bg?: string;
  };
}

/**
 * 预置人格的名字。**这不是项目名** —— 项目叫 Pseudo Digital Life Project（见 tauri.conf 的 productName）。
 * 用户第一次进来就该能改：这里只是"没人取名时"的默认值。
 */
export const PRESET_AGENT_NAME = "鲸鲸";
export const MAX_AGENT_NAME = 16;

/** 名字只能是可打印字符、≤16 字、不含控制字符；空 = 用预置名 */
export function normalizeAgentName(x: unknown): string {
  const s = String(x ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!s) return PRESET_AGENT_NAME;
  return s.slice(0, MAX_AGENT_NAME);
}

let cache: { at: number; cfg: FileConfig } | null = null;

export function readFileConfig(home: string): FileConfig {
  const f = join(home, "config.json");
  if (!existsSync(f)) return {};
  const at = statSync(f).mtimeMs;
  if (cache && cache.at === at) return cache.cfg;
  try {
    const cfg = JSON.parse(readFileSync(f, "utf8")) as FileConfig;
    cache = { at, cfg };
    return cfg;
  } catch { return {}; }
}

export function writeFileConfig(home: string, patch: FileConfig): FileConfig {
  const cur = readFileConfig(home);
  const next: FileConfig = {
    ...cur, ...patch,
    express: { ...(cur.express ?? {}), ...(patch.express ?? {}) },
    plan: { ...(cur.plan ?? {}), ...(patch.plan ?? {}) },
    local: { ...(cur.local ?? {}), ...(patch.local ?? {}) },
    decay: {
      ...(cur.decay ?? {}), ...(patch.decay ?? {}),
      kinds: { ...(cur.decay?.kinds ?? {}), ...(patch.decay?.kinds ?? {}) },
      globals: { ...(cur.decay?.globals ?? {}), ...(patch.decay?.globals ?? {}) },
    },
    budget: { ...(cur.budget ?? {}), ...(patch.budget ?? {}) },
    brief: { ...(cur.brief ?? {}), ...(patch.brief ?? {}) },
    market: { ...(cur.market ?? {}), ...(patch.market ?? {}) },
    persona: { ...(cur.persona ?? {}), ...(patch.persona ?? {}) },
    ui: { ...(cur.ui ?? {}), ...(patch.ui ?? {}) },
    agent: { ...(cur.agent ?? {}), ...(patch.agent ?? {}) },
    host: { ...(cur.host ?? {}), ...(patch.host ?? {}) },
    wsl: { ...(cur.wsl ?? {}), ...(patch.wsl ?? {}) },
    perception: { ...(cur.perception ?? {}), ...(patch.perception ?? {}) },
    vision: { ...(cur.vision ?? {}), ...(patch.vision ?? {}) },
    tts: { ...(cur.tts ?? {}), ...(patch.tts ?? {}) },
    pal: { ...(cur.pal ?? {}), ...(patch.pal ?? {}) },
  };
  atomicWriteFile(join(home, "config.json"), JSON.stringify(next, null, 2) + "\n");
  cache = null;
  return next;
}

/**
 * 合并优先级（**这是硬规矩**）：env > data/config.json > 内置默认值。
 *
 * 以前是“defaultConfig(env) 之后再把文件叠上去”，结果文件盖过了 env，
 * 和注释写的优先级正好相反；而且本地角色根本不在文件里，所以既管不了也切不了。
 */
export function resolveConfig(home: string, env: Record<string, string | undefined> = process.env): AppConfig {
  const f = readFileConfig(home);
  const roles = { ...baseConfig().roles };

  const ex = f.express ?? {};
  if (ex.provider || ex.model || ex.baseUrl) {
    roles["express"] = {
      ...roles["express"]!,
      ...(ex.provider ? { provider: ex.provider } : {}),
      ...(ex.model ? { model: ex.model } : {}),
      ...(ex.baseUrl ? { baseUrl: ex.baseUrl } : {}),
    };
  }
  const pl = f.plan ?? {};
  if (pl.provider || pl.model) {
    roles["plan"] = {
      ...roles["plan"]!,
      ...(pl.provider ? { provider: pl.provider } : {}),
      ...(pl.model ? { model: pl.model } : {}),
    };
  }

  // 本地模型：default 覆盖 4 个记忆角色；night 缺省跟随 default（与 env 语义一致）
  const lo = f.local ?? {};
  const small = lo.default;
  for (const r of ["route", "extract", "salience", "conflict"]) {
    if (small) roles[r] = { ...roles[r]!, model: small };
  }
  const night = lo.night ?? small;
  if (night) roles["night"] = { ...roles["night"]!, model: night };
  if (lo.embed) roles["embed"] = { ...roles["embed"]!, model: lo.embed };

  const out: AppConfig = {
    ollama: f.ollama ?? "http://127.0.0.1:11434", roles,
    mode: f.mode === "work" || f.mode === "chat" || f.mode === "auto" ? f.mode : "auto",
    // 预算：以前这一块只写在 FileConfig 里、resolveConfig 不往外带，读的人只能拿到常量 2
    ...(f.budget ? { budget: { ...f.budget } } : {}),
  };
  // 最后并 env —— 它永远赢
  return applyEnv(out, env);
}

/** 每个本地/云端角色的“这个值从哪来”，给 `jingjing config` 和面板用 */
export type Source = "env" | "file" | "default";
export function configSources(home: string, env: Record<string, string | undefined> = process.env): Record<string, Source> {
  const f = readFileConfig(home);
  const lo = f.local ?? {};
  const out: Record<string, Source> = {};
  for (const r of ["route", "extract", "salience", "conflict"]) {
    out[r] = env.JJ_MODEL_DEFAULT ? "env" : lo.default ? "file" : "default";
  }
  out["night"] = env.JJ_MODEL_NIGHT || env.JJ_MODEL_DEFAULT ? "env" : lo.night || lo.default ? "file" : "default";
  out["embed"] = env.JJ_MODEL_EMBED ? "env" : lo.embed ? "file" : "default";
  out["express"] = env.JJ_MODEL_EXPRESS || env.JJ_PROVIDER_EXPRESS || env.JJ_BASE_EXPRESS ? "env" : f.express?.model ? "file" : "default";
  out["plan"] = env.JJ_MODEL_PLAN ? "env" : f.plan?.model ? "file" : "default";
  return out;
}
