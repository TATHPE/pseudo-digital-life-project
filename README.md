# Pseudo Digital Life Project

> **Naming**: the project is **Pseudo Digital Life Project (PDLP)**. "Jingjing" (鲸鲸) is only the **default persona name** (changeable in settings), not the project name; `jingjing` in paths and CLI commands is a historical internal identifier.

> A digital-life prototype that runs on your own machine: **memories that fade, a persona that versions, and data that never leaves the box.**

[![ci](https://github.com/TATHPE/pseudo-digital-life-project/actions/workflows/ci.yml/badge.svg)](https://github.com/TATHPE/pseudo-digital-life-project/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A524-brightgreen.svg)](https://nodejs.org)

[中文](README.zh-CN.md) · **English**

![Companion mode — ocean (Night Garden)](docs/images/companion-ocean-dark.png?v=20261124)

> Captured 2026-11-24 from the Night Garden build using isolated sample data. The companion window is above; the notebook is shown below.

## What it is

A conversation partner that **slowly gets to know you**, on your machine. Not a prompt wrapper around a chat API — memory here is data with a lifecycle:

- What it remembers **decays**: things never recalled lose weight
- What you bring up repeatedly is **reconsolidated**: weight recovers, original wording kept
- Some things **never decay**: how to address you, boundaries, promises — they live in a *contract layer*
- Once a day (or after 20 idle hours) it **organizes itself**: extracts facts from conversations, compares them against old memories, supersedes what is out of date

There is exactly one interface, a **notebook**: days down the left, prose in the middle, four panels on the right for evidence, memories, process and tool traces.

## What it is not

- **Not a cloud service**: everything runs on loopback; the memory store is a local SQLite file
- **Not a general assistant**: no web search, no plugin marketplace; the 33 capabilities are local read/write/exec
- **Not a mature product**: 0.1.0 (version reset and re-released 2026-11-17), built and used by one person; the rough edges are documented in `docs/` (Chinese)

> **2026-11-30 re-release (supersedes the 2026-11-17 deletion notice)**: Release **v0.1.0 and its assets are back** —
> a freshly built NSIS installer (Windows x64) is attached to the
> [v0.1.0 Release](https://github.com/TATHPE/pseudo-digital-life-project/releases/tag/v0.1.0), together with
> `release.json` (SHA-256 + byte count). The repository stays public; the code version remains 0.1.0 and the
> `v0.1.0` tag points at this build. Download, verify with `npm run release:verify`, then install manually —
> there is no silent auto-update. Verification and distribution status: workspace `docs/ops/22 §0.5`.

## Companion mode

The same memory and persona can live in a lighter window: she stands on your desk over a **room** or **ocean** backdrop, one line of conversation at a time. Switch scenes with the buttons in the top right, or tap **Notebook** to return to the three-column workbench. The bundled whale-girl is a layered 2D rig (blink / mouth sprites); Live2D/Cubism models you import stay in your data directory and are never shipped with the installer.

> Her name is the **default persona name** (changeable in Settings). The project is Pseudo Digital Life Project (PDLP).

## Today

| Companion · Ocean (default Night Garden) | Notebook · Chat (default Night Garden) |
|---|---|
| ![Companion mode — ocean backdrop (Night Garden)](docs/images/companion-ocean-dark.png?v=20261124) | ![Notebook, three columns — chat surface](docs/images/workbench.png?v=20261124) |

Only **Night Garden** is maintained. Legacy ledger / hermes / daylight / carbon config values automatically fall back to night. Only the three-column notebook remains; legacy `classic` focus-shell configs automatically fall back to `notebook`. Chat, work and companion are three explicit surfaces; auto / chat / work only controls the response strategy. The boot splash defaults to the simple tier. Switch at runtime; there is no "new chat" button, silence gaps remain visible, and the status line stays "awake + time since last". Screenshots use isolated sample data with the setup banner hidden to show the shell.

## What it does

| | |
|---|---|
| **Long-term memory** | Decay curves, four-stage lifecycle, anchors, reconsolidation; a contract layer that never decays |
| **Retrieval** | FTS5 bigram lexical ∪ vector k-NN, fused by RRF, MMR de-duplication; three abstain gates; optional local reranker |
| **Nightly consolidation** | Cursor-based and incremental; a failed run never advances the cursor; idempotent (re-running writes nothing twice) |
| **Tools** | 33 capabilities (T0 read-only → T3 exec) behind a grant window, one-shot tokens and a full audit log |
| **Persona** | Six persona blocks + interview drafts + sealing; changes only ever apply forward, never rewrite the past |
| **Desktop shell** | Tauri, with the Node runtime and source bundled, so it runs wherever you install it; data directory is yours to choose (defaults off the C: drive) |

## Quick start

### Installer (Windows x64)

Download `Pseudo Digital Life Project_0.1.0_x64-setup.exe` from the
[v0.1.0 Release](https://github.com/TATHPE/pseudo-digital-life-project/releases/tag/v0.1.0). It bundles Node 24 and the
source, so no separate runtime install is needed. Verify before installing:

```bash
npm run release:verify            # compares the local installer against release.json (SHA-256 + size)
```

Data lives outside the install directory (defaults to a non-C: drive), so overwriting the install does not touch
your memories. See [`docs/ops/26`](docs/ops/26-更新与卸载策略.md) for the upgrade/uninstall procedure.
To build from source instead, use the next section.

First launch opens a guided setup (eight steps): environment check → install Ollama → pull embedding model → pull chat model → (optional) API key → persona → smoke test → first sentence.
**Every step can be paused, stepped back or skipped.** If you skip, a banner stays at the top until a model is actually configured.

### From source

```bash
git clone https://github.com/TATHPE/pseudo-digital-life-project.git
cd pseudo-digital-life-project
npm ci --ignore-scripts

node src/cli/jingjing.ts serve 7700     # then open http://127.0.0.1:7700
```

Requires **Node ≥ 24** (`node:sqlite` is still experimental in 22). No build step — TypeScript runs directly.
`sqlite-vec` is optional: without it retrieval degrades to lexical-only and says so on `/health`.

## Data and privacy

| | |
|---|---|
| Where data lives | Installs default to `D:\Pseudo Digital Life Project\data` (changeable in Settings → Workspace); dev runs use the repo's `data/` |
| What is in there | `memory.db` (memories), `persona/` (six blocks), `inbox/` (raw events), `secrets/` (API keys) |
| How keys are stored | DPAPI-encrypted on Windows — only this machine can decrypt them |
| Does it go online | Only to local Ollama by default; when using a cloud model, memories marked `local_only` never leave the machine |
| Does uninstalling delete data | **No.** Use Settings → Workspace → "Reset" to wipe it (it backs up first). Before uninstalling a dev install, run `npm run uninstall:guard` (see [`docs/ops/26`](docs/ops/26-更新与卸载策略.md)) |

## How it works

```
inbox (raw events — the single source of truth)
   ↓ nightly, or after 20 idle hours
extract → verify quotes verbatim → compare with old memories → write / supersede / merge
   ↓
SQLite: memories + chunks + FTS5 + vectors
   ↓ every turn
recall: lexical ∪ vector → RRF → MMR → three abstain gates → (optional) rerank
   ↓
briefing (fixed slots P1–P20) + tool loop
```

Design documents (Chinese) live in `docs/`:

| Topic | Read |
|---|---|
| Definition and acceptance criteria | [`docs/design/0-定义-数字生命.md`](docs/design/0-定义-数字生命.md) |
| Decay, lifecycle, reconsolidation | [`docs/design/01-记忆动力学.md`](docs/design/01-记忆动力学.md) |
| Schema, chunking, two-stage retrieval | [`docs/design/02-存储与索引层.md`](docs/design/02-存储与索引层.md) |
| Capability tiers T0–T4, permissions | [`docs/runtime/04-执行层与权限分级.md`](docs/runtime/04-执行层与权限分级.md) |
| UI and context trade-offs | [`docs/design/17-界面与上下文.md`](docs/design/17-界面与上下文.md) |
| Local fallback, auto mode, task orchestration | [`docs/runtime/26-降级与编排.md`](docs/runtime/26-降级与编排.md) |
| Benchmarks: what we can and cannot claim | [`docs/ops/24-基准与口径.md`](docs/ops/24-基准与口径.md) |
| Papers we read while designing memory | [`docs/papers/`](docs/papers/) |
| Code map (one line per file) | [`AGENTS.md`](AGENTS.md) |

## Development

```bash
npm run check        # types + all tests + STATUS freshness (failed tests are retried; pass-on-retry is reported as FLAKY)
npm run ui:test      # headless Edge, real clicks (needs the server running)
npm run map          # generate/verify docs/map.md (files · error codes · verbs · commands)
node src/cli/jingjing.ts eval         # the four retrieval gates
node src/cli/jingjing.ts redteam      # interception cases
node src/cli/jingjing.ts night        # run consolidation once, manually
npm run eval:hard                     # 20 hand-written hard cases
npm run eval:assembly                 # assembly layer: leak / label / age / budget / abstain (needs Ollama)
npm run eval:assembly:ci              # same, but replays pre-computed vectors; no Ollama (the CI step)
node src/cli/jingjing.ts doctor --perms       # permission audit: why is this verb unavailable?
node src/cli/jingjing.ts decay --history 1    # weight change history for one memory
```

CI runs `check`, `map:check`, `eval:assembly:ci`, `release:check` and `bench:baseline:ci` on Ubuntu/Node 24, plus an informational probe for optional native modules; UI tests and the Ollama-backed evals stay local.
After changing the assembly fixtures or the embed model, run `--refresh-embeddings` and commit `embeddings.json` with them (the table is fingerprinted, CI goes red otherwise).

## Known limits

- 17 of 20 hand-written hard cases pass; the two misses are "answers when it should abstain" — four different approaches failed, it is a local-model calibration limit (numbers in `docs/ops/24`)
- If you skip the setup guide, chat only works when a local chat model is installed: it then falls back to that model, which **cannot use tools** and says so in the top bar. With no local model, the banner keeps telling you to configure one
- Task orchestration advances one step per tick and stops after two steps without progress; there is no planning tree, no parallelism
- `memory.db` is plain SQLite; secrets are sealed with DPAPI and do not survive a machine move
- No **silent** auto-update: new versions are downloaded from the [v0.1.0 Release](https://github.com/TATHPE/pseudo-digital-life-project/releases/tag/v0.1.0), SHA-256 verified and installed manually (`/api/version` reports the installed build; see [`docs/ops/26`](docs/ops/26-更新与卸载策略.md)); no system integration beyond the tray, single user
- The installer bundles the Cubism Core and the whale-girl mesh rig: the former follows the Live2D official license (free for personal / small-scale use; commercial distribution needs its own terms), the latter is generated from artwork via RuiC-2D (see `src/web/static/pal/VENDOR.md`); Live2D models you import stay in your data directory and are **never shipped with the installer**
- P10 still lets 1–2 weakly related memories in: vector candidates have no relevance floor (cos 0.49–0.60 lands next to a true hit at 0.72). A threshold would cut the true hits too; a cross-encoder was evaluated and deliberately dropped on 2026-11-10 (see `docs/ops/24`), so this is an accepted known limit
## License

[MIT](LICENSE)
