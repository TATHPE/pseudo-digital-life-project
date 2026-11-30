<!-- 自动生成：npm run map（别手改；改了 map:check 会红） -->
# 项目地图（H-3）

> 这张表由 `tools/gen-map.mjs` 从代码里读出来，`npm run map:check` 会**重新生成一遍再比**：
> 只要代码变了而这里没更新，check 就红。**它是防「文档说的和代码不一样」的那道闸。**

## 统计

| 项 | 数量 |
|---|---|
| 源文件（src/**/*.ts） | 147 |
| 错误码 E_* | 292 |
| verbs | 33 |
| CLI 子命令 | 44 |

## 错误码 E_*

| 错误码 | 抛出位置 |
|---|---|
| `E_ABSOLUTE_PATH` | `src/project.ts` |
| `E_AGENDA_DUP` | `src/agenda.ts` |
| `E_AGENDA_EMPTY` | `src/agenda.ts` |
| `E_AGENDA_FULL` | `src/agenda.ts` |
| `E_AGENDA_NO_SOURCE` | `src/agenda.ts` |
| `E_ALREADY` | `src/conflicts.ts` `src/profile.ts` |
| `E_BACKUP_CHECK` | `src/datadir.ts` |
| `E_BACKUP_FAILED` | `src/web/routes/config.ts` |
| `E_BAD_ACTION` | `src/web/routes/config.ts` `src/web/routes/control.ts` `src/web/routes/setup.ts` |
| `E_BAD_ARG` | `src/plugins.ts` |
| `E_BAD_ARG_VALUE` | `src/toolsmoke.ts` |
| `E_BAD_ARGS` | `src/toolsmoke.ts` |
| `E_BAD_ARGV` | `src/agentguard.ts` `src/execute.ts` `src/permcheck.ts` `src/shell.ts` `src/verbs.ts` `src/wsl.ts` |
| `E_BAD_AVATAR` | `src/pal.ts` `src/web/server.ts` |
| `E_BAD_BEAT` | `src/web/routes/config.ts` |
| `E_BAD_BRIEF` | `src/web/routes/config.ts` |
| `E_BAD_COMMAND` | `src/plugins.ts` |
| `E_BAD_ENDPOINT` | `src/transport.ts` |
| `E_BAD_GROUPS` | `src/config-custom.ts` |
| `E_BAD_IMAGE` | `src/pal.ts` `src/web/server.ts` |
| `E_BAD_JSON` | `src/web/body.ts` `src/web/server.ts` |
| `E_BAD_KEY` | `src/web/routes/config.ts` |
| `E_BAD_LINK` | `src/web/routes/control.ts` |
| `E_BAD_MARKET_URL` | `src/web/routes/config.ts` |
| `E_BAD_MODE` | `src/web/server.ts` |
| `E_BAD_MODEL` | `src/web/routes/config.ts` |
| `E_BAD_NAME` | `src/plugins.ts` `src/selfupdate.ts` `src/web/server.ts` |
| `E_BAD_PATH` | `src/gitview.ts` `src/web/routes/control.ts` `src/web/server.ts` |
| `E_BAD_PRESET` | `src/web/routes/control.ts` |
| `E_BAD_RANGE` | `src/decayparams.ts` |
| `E_BAD_RAW` | `src/config-custom.ts` |
| `E_BAD_REGEX` | `src/project.ts` |
| `E_BAD_RELEASE_ID` | `src/deploy/slot.ts` |
| `E_BAD_ROLE` | `src/cli/jingjing.ts` `src/web/server.ts` |
| `E_BAD_SENSITIVITY` | `src/web/routes/memory.ts` |
| `E_BAD_SHELL` | `src/web/routes/config.ts` |
| `E_BAD_SLOT` | `src/shell.ts` |
| `E_BAD_SOUND` | `src/web/routes/config.ts` |
| `E_BAD_SPEED` | `src/config-custom.ts` |
| `E_BAD_SPLASH` | `src/web/routes/config.ts` |
| `E_BAD_STEP` | `src/web/routes/setup.ts` |
| `E_BAD_TARGET` | `src/decayparams.ts` `src/permcheck.ts` |
| `E_BAD_TEMPLATE` | `src/shell.ts` |
| `E_BAD_TEST` | `src/web/routes/setup.ts` |
| `E_BAD_THEME` | `src/web/routes/config.ts` |
| `E_BAD_VERSION` | `src/release.ts` |
| `E_BAD_VOLUME` | `src/config-custom.ts` `src/web/routes/config.ts` |
| `E_BAD_WS` | `src/web/server.ts` |
| `E_BAD_ZIP` | `src/pal.ts` `src/web/server.ts` |
| `E_BRIDGE_HTTP_` | `src/bridge.ts` |
| `E_CALL` | `src/toolsmoke.ts` |
| `E_CONFIG` | `src/cli/night.ts` `src/transport.ts` `src/web/server.ts` |
| `E_CONFIG_CORRUPT` | `src/startupcheck.ts` |
| `E_CONTENT_TYPE` | `src/web/server.ts` |
| `E_CONTROL_CHAR` | `src/persona.ts` |
| `E_CONVERT` | `src/ingest.ts` |
| `E_COOLDOWN` | `src/transport.ts` |
| `E_CORE_PROTECTED` | `src/cli/redteam.ts` `src/verbs.ts` |
| `E_CSRF` | `src/web/server.ts` |
| `E_DECAY_PARAM` | `src/startupcheck.ts` |
| `E_DENIED` | `src/agentguard.ts` `src/execute.ts` `src/permcheck.ts` `src/policy.ts` `src/tools.ts` |
| `E_DEPLOY_FROZEN` | `src/deploy/watchdog.ts` |
| `E_DEPLOY_NO_REASON` | `src/deploy/slot.ts` |
| `E_DEPLOY_STATE` | `src/deploy/slot.ts` |
| `E_DEST_NOT_EMPTY` | `src/datadir.ts` |
| `E_DISABLED` | `src/shell.ts` |
| `E_EMBED` | `src/embed.ts` `src/ingest.ts` `src/reembed.ts` |
| `E_EMBED_COUNT` | `src/transport.ts` |
| `E_EMBED_DOWN` | `src/retrieve.ts` |
| `E_EMBED_EMPTY` | `src/retrieve.ts` |
| `E_EMPTY` | `src/agentguard.ts` `src/datadir.ts` `src/ingest.ts` `src/plugins.ts` `src/profile.ts` `src/selfupdate.ts` `src/store.ts` `src/web/server.ts` |
| `E_EMPTY_EMBEDDING` | `src/embed.ts` |
| `E_EMPTY_GOAL` | `src/tasks.ts` |
| `E_EMPTY_PATCH` | `src/config-custom.ts` `src/web/routes/config.ts` |
| `E_ENCODING` | `src/ingest.ts` `src/persona.ts` `src/web/routes/config.ts` `src/web/server.ts` |
| `E_EXISTS` | `src/plugins.ts` `src/verbs.ts` |
| `E_EXPORT_CORRUPT` | `src/handoff.ts` |
| `E_EXPORT_DIR_NOT_EMPTY` | `src/handoff.ts` |
| `E_EXPORT_INSIDE_HOME` | `src/handoff.ts` |
| `E_EXTRACT` | `src/nightagent.ts` `src/nightly.ts` |
| `E_FROZEN` | `src/selfupdate.ts` |
| `E_GEN_NONE` | `src/generation.ts` |
| `E_GEN_REASON` | `src/generation.ts` |
| `E_GIT` | `src/gitview.ts` |
| `E_GIT_TIMEOUT` | `src/gitview.ts` |
| `E_GRANT_ARGV` | `src/grant.ts` |
| `E_GRANT_BECAUSE` | `src/grant.ts` |
| `E_GRANT_COMMAND` | `src/grant.ts` |
| `E_GRANT_FULL_DENY` | `src/grant.ts` |
| `E_GRANT_NEEDS_FULL` | `src/grant.ts` `src/verbs.ts` |
| `E_GRANT_NO_MATCH` | `src/grant.ts` |
| `E_GRANT_PATH` | `src/grant.ts` |
| `E_GRANT_SCOPE` | `src/grant.ts` |
| `E_GRANT_SECRET` | `src/grant.ts` |
| `E_INDEX` | `src/assert.ts` |
| `E_INSTALL` | `src/selfupdate.ts` |
| `E_INTERP_BAD_BASIS` | `src/interpret.ts` |
| `E_INTERP_NO_BASIS` | `src/interpret.ts` |
| `E_INTERP_RESTATE` | `src/interpret.ts` |
| `E_INTERP_SHORT` | `src/interpret.ts` |
| `E_INTERP_UNGROUNDED` | `src/interpretnight.ts` |
| `E_IS_DIR` | `src/verbs.ts` |
| `E_JSON` | `src/web/routes/memory.ts` |
| `E_KEEP_NOT_IN_LINK` | `src/web/routes/control.ts` |
| `E_MARKET_HTTP` | `src/plugins.ts` |
| `E_MARKET_PARSE` | `src/plugins.ts` |
| `E_MARKET_SCHEMA` | `src/plugins.ts` |
| `E_MARKET_SHAPE` | `src/plugins.ts` |
| `E_MARKET_TOO_BIG` | `src/plugins.ts` |
| `E_MARKET_URL` | `src/plugins.ts` |
| `E_MAX_STEPS` | `src/agent.ts` `src/web/server.ts` |
| `E_MCP` | `src/mcp.ts` |
| `E_MCP_CLOSED` | `src/mcp.ts` |
| `E_MCP_EXIT` | `src/mcp.ts` |
| `E_MCP_TIMEOUT` | `src/mcp.ts` |
| `E_METADATA_ONLY` | `src/store.ts` |
| `E_MISSING` | `src/assert.ts` |
| `E_MISSING_ARG` | `src/toolsmoke.ts` |
| `E_MODEL` | `src/autobio.ts` `src/eval.ts` `src/provider.ts` `src/transport.ts` |
| `E_MOVE_FAILED` | `src/web/routes/config.ts` |
| `E_NEED_CONFIRM` | `src/web/routes/config.ts` |
| `E_NEED_WHY` | `src/selfupdate.ts` |
| `E_NEEDS_CONFIRM` | `src/confirm.ts` `src/execute.ts` `src/permcheck.ts` `src/posture.ts` |
| `E_NEEDS_EGRESS` | `src/egress.ts` `src/posture.ts` `src/project.ts` `src/supergrant.ts` `src/verbs.ts` |
| `E_NIGHT` | `src/web/routes/control.ts` |
| `E_NIGHTLOG` | `src/web/routes/status.ts` |
| `E_NO_ARGV` | `src/shell.ts` |
| `E_NO_ASSET` | `src/web/server.ts` |
| `E_NO_AVATAR` | `src/pal.ts` `src/web/server.ts` |
| `E_NO_BASH` | `src/web/routes/config.ts` |
| `E_NO_BG` | `src/pal.ts` |
| `E_NO_CALL` | `src/toolsmoke.ts` |
| `E_NO_CANDIDATES` | `src/agentguard.ts` |
| `E_NO_CAPABILITY` | `src/execute.ts` `src/permcheck.ts` `src/tools.ts` |
| `E_NO_CMD` | `src/cli/deploy.ts` |
| `E_NO_COMMAND` | `src/plugins.ts` |
| `E_NO_CONVERTER` | `src/ingest.ts` |
| `E_NO_DB` | `src/cli/jingjing.ts` `src/verbs.ts` |
| `E_NO_DIR` | `src/web/routes/config.ts` |
| `E_NO_DOC` | `src/web/routes/memory.ts` |
| `E_NO_DRAFT` | `src/interview.ts` `src/web/routes/setup.ts` |
| `E_NO_EMBED_MODEL` | `src/cli/jingjing.ts` |
| `E_NO_EMBEDDER` | `src/fillvec.ts` `src/verbs.ts` |
| `E_NO_GIT` | `src/gitview.ts` |
| `E_NO_GRANT` | `src/grant.ts` `src/permcheck.ts` `src/web/routes/control.ts` |
| `E_NO_HOME` | `src/handoff.ts` |
| `E_NO_HUB` | `src/web/server.ts` |
| `E_NO_KEY` | `src/web/server.ts` |
| `E_NO_LINK` | `src/cli/jingjing.ts` |
| `E_NO_MEMORY` | `src/store.ts` |
| `E_NO_MODEL` | `src/cli/night.ts` |
| `E_NO_NIGHT` | `src/web/routes/control.ts` |
| `E_NO_NOTE` | `src/web/server.ts` |
| `E_NO_PATH` | `src/project.ts` `src/web/server.ts` |
| `E_NO_PREV` | `src/selfupdate.ts` |
| `E_NO_REASON` | `src/decayparams.ts` |
| `E_NO_RELEASE` | `src/cli/deploy.ts` `src/deploy/slot.ts` `src/deploy/watchdog.ts` |
| `E_NO_ROLE` | `src/cli/jingjing.ts` |
| `E_NO_RULE` | `src/permcheck.ts` `src/policy.ts` |
| `E_NO_SERVER` | `src/mcphub.ts` |
| `E_NO_SESSION` | `src/web/server.ts` |
| `E_NO_SHELL` | `src/verbs.ts` |
| `E_NO_SKILL` | `src/skills.ts` |
| `E_NO_SNAPSHOT` | `src/wsl.ts` |
| `E_NO_TARGET` | `src/cli/deploy.ts` |
| `E_NO_TASK` | `src/web/routes/config.ts` |
| `E_NO_TEMPLATE` | `src/shell.ts` |
| `E_NO_TRASH` | `src/verbs.ts` |
| `E_NO_TURN` | `src/web/server.ts` |
| `E_NO_WHERE_FILE` | `src/datadir.ts` |
| `E_NOT_A_REPO` | `src/gitview.ts` |
| `E_NOT_ABS` | `src/datadir.ts` |
| `E_NOT_CONFLICT` | `src/cli/jingjing.ts` |
| `E_NOT_DELETED` | `src/web/routes/memory.ts` |
| `E_NOT_DIR` | `src/project.ts` |
| `E_NOT_FILE` | `src/project.ts` |
| `E_NOT_FOUND` | `src/agentguard.ts` `src/conflicts.ts` `src/pathsafe.ts` `src/plugins.ts` `src/selfupdate.ts` `src/verbs.ts` `src/web/routes/memory.ts` `src/web/server.ts` |
| `E_NOT_ZIP` | `src/pal.ts` `src/web/server.ts` |
| `E_NOTHING_TO_DO` | `src/web/routes/config.ts` |
| `E_NOTHING_TO_UNDO` | `src/web/server.ts` |
| `E_OLLAMA_DOWN` | `src/cli/jingjing.ts` |
| `E_ORIGIN` | `src/web/server.ts` |
| `E_OUT_OF_PROJECT` | `src/agentguard.ts` `src/project.ts` |
| `E_OUT_OF_RANGE` | `src/decayparams.ts` |
| `E_OUTPUT_TRUNCATED` | `src/web/routes/setup.ts` |
| `E_OUTSIDE_HOME` | `src/web/server.ts` |
| `E_PATH_DENIED` | `src/agentguard.ts` `src/pathsafe.ts` `src/project.ts` `src/shell.ts` `src/verbs.ts` `src/web/server.ts` |
| `E_PENDING_` | `src/web/routes/control.ts` |
| `E_PENDING_EXPIRED` | `src/web/routes/control.ts` |
| `E_PENDING_ID` | `src/confirm.ts` |
| `E_PENDING_NOT_FOUND` | `src/confirm.ts` `src/web/routes/control.ts` |
| `E_PERCEIVE_INCOMPLETE` | `src/perception.ts` |
| `E_PERCEIVE_PARSE` | `src/perception.ts` |
| `E_PERSONA_FILE` | `src/persona.ts` |
| `E_PERSONA_TOO_BIG` | `src/persona.ts` |
| `E_POLICY_CORRUPT` | `src/startupcheck.ts` |
| `E_POLICY_MODEL_CORRUPT` | `src/startupcheck.ts` |
| `E_PRESET_READ_ONLY` | `src/grant.ts` |
| `E_PRIVACY` | `src/cli/jingjing.ts` `src/provider.ts` |
| `E_PROMOTE` | `src/verbs.ts` |
| `E_PROPOSAL_ARGV_BIN` | `src/proposals.ts` |
| `E_PROPOSAL_ARGV_PIPE` | `src/proposals.ts` |
| `E_PROPOSAL_BACKLOG` | `src/proposals.ts` |
| `E_PROPOSAL_ID` | `src/proposals.ts` |
| `E_PROPOSAL_NOT_FOUND` | `src/cli/jingjing.ts` `src/web/routes/control.ts` |
| `E_PROPOSAL_TITLE` | `src/proposals.ts` |
| `E_PROPOSAL_TOUCH_ABS` | `src/proposals.ts` |
| `E_PROPOSAL_TOUCH_DOTDOT` | `src/proposals.ts` |
| `E_PROPOSAL_TOUCH_ROOT` | `src/proposals.ts` |
| `E_PROPOSAL_WHY` | `src/proposals.ts` |
| `E_PROVIDER` | `src/cooldown.ts` `src/transport.ts` |
| `E_READING_CONTRACT` | `src/store.ts` |
| `E_RECEIPT_ID` | `src/notify.ts` |
| `E_RECEIPT_NOT_FOUND` | `src/cli/jingjing.ts` `src/web/routes/control.ts` |
| `E_RECONNECT` | `src/web/server.ts` |
| `E_RELEASE_CORRUPT` | `src/deploy/slot.ts` |
| `E_RELEASE_EXISTS` | `src/deploy/slot.ts` |
| `E_RERANK_HTTP_` | `src/rerank.ts` |
| `E_RERANK_PARSE` | `src/rerank.ts` |
| `E_ROLE_MISSING` | `src/provider.ts` |
| `E_ROOT_DIR` | `src/datadir.ts` |
| `E_SAME` | `src/conflicts.ts` |
| `E_SANDBOX_UNAVAILABLE` | `src/shell.ts` |
| `E_SCHEMA_MISMATCH` | `src/startupcheck.ts` |
| `E_SCREEN_CAPTURE` | `src/vision.ts` |
| `E_SETUP_BUSY` | `src/web/routes/setup.ts` |
| `E_SKILL_NAME` | `src/skills.ts` |
| `E_SKILL_READ` | `src/skills.ts` |
| `E_SMOKE` | `src/selfupdate.ts` |
| `E_SPLASH` | `src/web/server.ts` |
| `E_STALE` | `src/conflicts.ts` |
| `E_STANDING_BECAUSE` | `src/standing.ts` |
| `E_STANDING_ID` | `src/standing.ts` |
| `E_STANDING_NOT_FOUND` | `src/cli/jingjing.ts` `src/web/routes/control.ts` |
| `E_STANDING_NOTIFY` | `src/standing.ts` |
| `E_STANDING_TEMPLATE` | `src/cli/jingjing.ts` `src/standing.ts` |
| `E_STANDING_WHEN` | `src/standing.ts` |
| `E_STEER_EMPTY` | `src/web/server.ts` |
| `E_STEER_MODEL` | `src/web/server.ts` |
| `E_STEP_MISMATCH` | `src/web/routes/setup.ts` |
| `E_SUPER_KEEP` | `src/grant.ts` `src/verbs.ts` |
| `E_SUPER_STILL_DENY` | `src/grant.ts` |
| `E_TAINT_CONTRACT` | `src/store.ts` |
| `E_TAINT_DIRECTION` | `src/conflicts.ts` |
| `E_TARGET_NOT_EMPTY` | `src/handoff.ts` |
| `E_TASK_MODEL_HTTP_` | `src/taskrunner.ts` |
| `E_TASK_NOT_ACTIVE` | `src/web/routes/config.ts` |
| `E_TASK_PARSE` | `src/taskrunner.ts` |
| `E_TASK_REPEAT` | `src/taskrunner.ts` |
| `E_THREAD_CLOSED` | `src/cli/jingjing.ts` `src/web/routes/control.ts` |
| `E_TIMEOUT` | `src/verbs.ts` |
| `E_TOKEN_EXPIRED` | `src/shell.ts` |
| `E_TOKEN_MISMATCH` | `src/shell.ts` |
| `E_TOKEN_UNKNOWN` | `src/shell.ts` |
| `E_TOKEN_USED` | `src/shell.ts` |
| `E_TOO_BIG` | `src/ingest.ts` `src/pal.ts` `src/plugins.ts` `src/project.ts` `src/selfupdate.ts` `src/verbs.ts` `src/web/server.ts` |
| `E_TOO_MANY` | `src/pal.ts` |
| `E_TOOL` | `src/mcp.ts` `src/tools.ts` |
| `E_TOOL_DENIED` | `src/agent.ts` |
| `E_TOOL_FAILED` | `src/agent.ts` |
| `E_TTS_EMPTY` | `src/tts.ts` |
| `E_TTS_HTTP_` | `src/tts.ts` |
| `E_TTS_NO_BACKEND` | `src/tts.ts` |
| `E_TTS_NO_BASEURL` | `src/tts.ts` |
| `E_TTS_NO_MODEL` | `src/tts.ts` |
| `E_TTS_TOO_LONG` | `src/tts.ts` |
| `E_UNKNOWN_FIELD` | `src/decayparams.ts` |
| `E_UNKNOWN_GAP` | `src/profile.ts` |
| `E_UNKNOWN_KIND` | `src/decayparams.ts` |
| `E_UNKNOWN_PARAM` | `src/decayparams.ts` |
| `E_UNKNOWN_TOOL` | `src/toolsmoke.ts` |
| `E_UNSUPPORTED` | `src/ingest.ts` `src/transport.ts` `src/web/server.ts` |
| `E_UNSUPPORTED_CONTENT` | `src/mcp.ts` |
| `E_UPLOAD` | `src/web/server.ts` |
| `E_VERB` | `src/agentguard.ts` `src/execute.ts` |
| `E_VISION_CLOUD_OFF` | `src/vision.ts` |
| `E_VISION_HTTP` | `src/vision.ts` |
| `E_VISION_NO_CONFIG` | `src/vision.ts` |
| `E_VISION_NO_KEY` | `src/vision.ts` |
| `E_VISION_NO_MODEL` | `src/vision.ts` |
| `E_WIPE_MARK_FAILED` | `src/web/routes/config.ts` |
| `E_WRITE` | `src/reembed.ts` |
| `E_WRONG_TOOL` | `src/toolsmoke.ts` |
| `E_WSL_DENY` | `src/grant.ts` `src/verbs.ts` |
| `E_WSL_EXPORT` | `src/wsl.ts` |
| `E_WSL_IMPORT` | `src/wsl.ts` |
| `E_WSL_INIT` | `src/wsl.ts` |
| `E_WSL_INSTALL` | `src/wsl.ts` |
| `E_WSL_NO_DISTRO` | `src/wsl.ts` |
| `E_WSL_UNAVAILABLE` | `src/wsl.ts` |
| `E_WSL_UNREGISTER` | `src/wsl.ts` |
| `E_ZIP_METHOD` | `src/pal.ts` |

## verbs（能力目录）

| verb | 档位 |
|---|---|
| `doc.list` | T0 |
| `doc.search` | T0 |
| `fs.list` | T0 |
| `fs.mkdir` | T1 |
| `fs.read` | T0 |
| `fs.restore` | T1 |
| `fs.search` | T0 |
| `fs.stat` | T0 |
| `fs.trash` | T1 |
| `fs.write` | T1 |
| `git.diff` | T1 |
| `git.log` | T0 |
| `git.status` | T1 |
| `memory.remember` | T1 |
| `memory.search` | T0 |
| `msg.notify` | T2 |
| `project.list` | T0 |
| `project.read` | T0 |
| `project.search` | T0 |
| `proposal.create` | T1 |
| `screen.capture` | T1 |
| `script.run` | T3 |
| `shell.exec` | T3 |
| `shell.run` | T3 |
| `shell.templates` | T0 |
| `skill.list` | T0 |
| `skill.promote` | T1 |
| `skill.propose` | T1 |
| `skill.read` | T0 |
| `time.now` | T0 |
| `vision.see` | T1 |
| `wsl.exec` | T3 |
| `wsl.status` | T0 |

## CLI 子命令

`migrate` · `remember` · `search` · `verify` · `outage` · `serve` · `config` · `models` · `links` · `threads` · `proposal` · `grant` · `standing` · `persona` · `setup` · `capabilities` · `doctor` · `reembed` · `auth` · `usage` · `test` · `night` · `shell` · `ingest` · `docs` · `forget-doc` · `export` · `verify-export` · `import` · `smoke-tools` · `templates` · `redteam` · `verb` · `beat` · `eval` · `decay` · `bench` · `profile` · `bridge` · `task` · `wsl` · `tts` · `perceive` · `activity`

## 源文件

| 文件 | 干什么 |
|---|---|
| `src/activity.ts` | 她自己的日子（2026-11-22，活动自由）。 |
| `src/agenda.ts` | 她自己的惦记（H-a）—— 人性缺的第一块。 |
| `src/agent.ts` | 工具循环（agent loop）：模型 → 工具 → 模型 … → 回答。 |
| `src/agentguard.ts` | Agent 回路的三条硬规矩（C-1 / C-3 / C-2）。 |
| `src/assert.ts` | 越界即抛（比 `!` 安全：漏了会炸而不是 NaN 悄悄传播） */ |
| `src/auth.ts` | 凭据存储（13 §3） |
| `src/autobio.ts` | 自传（01 §9.1）：一天一条，第一人称，只能引用当日记忆 id。 |
| `src/autocommit.ts` | 她写文件 → 自动 git commit（2026-11-03）。 |
| `src/boot.ts` | 断电/停机感知（18 §2） |
| `src/bridge.ts` | OneBot 11 网桥：连 NapCat（/ LLOneBot / Lagrange）的 WS，收消息 → 问她自己 → 回消息。 |
| `src/brief.ts` | 情境简报（06 §3 / 17 §2） |
| `src/budget.ts` | 记账与预算闸（13 §6）：cached_tokens 必须单独记，否则看不出缓存有没有生效 */ |
| `src/capabilities.ts` | 能力自述（B-0） |
| `src/chunk.ts` | 分块（02 §5.2）——**召回上限在这一步就定了**，后面怎么调都补不回来。 |
| `src/cli/brief-demo.ts` | M1 第一个可执行产物：渲染第 1 轮与第 100 轮的简报，打印槽位与 token 预算。 |
| `src/cli/deploy.ts` | !/usr/bin/env node |
| `src/cli/eval.ts` | CLI：eval —— 跑评估（19 §0.1 W-B）。 |
| `src/cli/jingjing.ts` | !/usr/bin/env node |
| `src/cli/night.ts` | CLI：night —— 跑一次闲时整理（抽取 + 冲突消解 + 归并 + 自传）。 |
| `src/cli/redteam.ts` | 红队用例（04 §10）：21 条（17 拦 + 4 放行反例），可执行、可回归。 |
| `src/commands.ts` | CLI 子命令表（B-0 用）。它必须与 `src/cli/jingjing.ts` 的 switch 分支一致 —— |
| `src/config-custom.ts` | 用户自定义配置（2026-11-15）：把「声音 / 视觉」从我预设的几档里放开。 |
| `src/config.ts` | 角色配置（13 §2） |
| `src/configfile.ts` | 可持久化的配置（13 §2）：env > data/config.json > 默认值 |
| `src/confirm.ts` | 待确认清单（04 §4.1 的"人那一侧"） |
| `src/conflicts.ts` | 矛盾的裁决落地（2026-11-21）。 |
| `src/cooldown.ts` | 云端失败冷却（D-2） |
| `src/coreguard.ts` | 记忆核心的**结构性保护**（用户 2026-10-31 定的边界）： |
| `src/datadir.ts` | 工作区域（数据放哪）：2026-11-06。 |
| `src/db.ts` | import { DatabaseSync } from "node:sqlite"; |
| `src/decay.ts` | 记忆动力学（01 §4/§5）——全项目唯一"写完之后不用改"的模块。 |
| `src/decayparams.ts` | 衰减参数的可调边界（E-4） |
| `src/deploy/fingerprint.ts` | 三重指纹（02 §4.3 / §6，18 §1.3）：schema / tool / embed。 |
| `src/deploy/slot.ts` | A/B 双槽（18 §4.3 / §4.5，99 §5.1） |
| `src/deploy/smoke.ts` | 冒烟 20 项（18 §4.3 / §4.5，99 §5.1） |
| `src/deploy/watchdog.ts` | 看门狗 + 自动回滚（18 §4.3 / §4.5，99 §5.1） |
| `src/doctor.ts` | 体检（D-6） |
| `src/egress.ts` | H-7：代码外发的**按次授权**。 |
| `src/embed.ts` | Embedding（13 §2 role: embed） |
| `src/embedindex.ts` | 索引身份（C-2） |
| `src/erosion.ts` | 三段侵蚀（2026-11-03）。学自 whale-card 的 `render_predicate()`： |
| `src/eval.ts` | 评估（19 §0.1 W-B / 01 §13）：唯一能证明"它变好了"的东西。 |
| `src/execute.ts` | 执行入口（04 §4）：**策略 → 执行 → 审计**，一个都不能少。 |
| `src/explicit.ts` | 当场记住（2026-11-04）：用户**明说**要记的事，不经过模型，直接落库。 |
| `src/filelock.ts` | import { closeSync, openSync, statSync, unlinkSync, writeFileSync } fr |
| `src/fillvec.ts` | 补向量：只补**缺的**，不重建全部（2026-11-03）。 |
| `src/firstrun.ts` | 试运行 + 第一句话（H-4 第 ⑦⑧ 步）。 |
| `src/fsx.ts` | 原子写 + fsync（18 §1.2） |
| `src/gapnote.ts` | 离线补账（2026-11-03）。学自 whale-card 的一句话： |
| `src/generation.ts` | 设定封存的**分代**（H-5）。 |
| `src/gitview.ts` | git 校样（只读）：把"她改了什么"摊开给人看。 |
| `src/grant.ts` | 会话式授权（K-3）：**窗口内**可以用模型给的 argv，窗口外回到 6 个模板。 |
| `src/graph.ts` | 图记忆：PPR 多跳扩展（2026-11-22，对照 Lysmor 的 ppr_expand 实现）。 |
| `src/graphbuild.ts` | 建 related 边（2026-11-22）。PPR 多跳的**前置条件**。 |
| `src/handoff.ts` | 搬家协议（19 §7.4 / 09 §5）：**quiesce → export → 校验 → import → 补跑** |
| `src/heartbeat.ts` | 心跳与主动性（01 §10）。 |
| `src/hooks.ts` | 钩子（hooks）—— `docs/runtime/11` 六类能力里最后一块。 |
| `src/host.ts` | 宿主层（host）的**解释器选择**（2026-11-01 用户要求）： |
| `src/ingest.ts` | 摄入管道（02 §5.1 转换 → §5.2 分块 → §5.3 幂等） |
| `src/interpret.ts` | 记忆的「意义层」（H-b）—— 人性缺的第二块。 |
| `src/interpretnight.ts` | 「她对你的理解」的提炼（2026-11-03）。 |
| `src/interview.ts` | 人格访谈（H-4 第 ⑥ 步）。 |
| `src/journal.ts` | inbox：原始事件的唯一事实源（18 §1.1） |
| `src/links.ts` | 记忆之间的线（J-5）：抽检与"一句话拆线"。 |
| `src/localday.ts` | 本地日界（2026-11-14）：全仓「今天」一律走这里，不再各写各的 UTC 切片。 |
| `src/mcp.ts` | 最小 MCP stdio 客户端（11 §3 方向 B）。 |
| `src/mcphub.ts` | MCP 连接中心（2026-11-03）。 |
| `src/md.ts` | 极简 Markdown → HTML（够用、可测、零依赖；所有文本先转义） */ |
| `src/memoryonly.ts` | 「本地模型只管理记忆」这条边界，写成**结构**（用户 2026-10-31 再次确认）。 |
| `src/mode.ts` | 自动切档：这一句话该按「聊天」还是「工作」处理（2026-11-07）。 |
| `src/nightagent.ts` | 夜间整理的「工具循环」抽取器（P0-2） |
| `src/nightdue.ts` | 闲时整理的自动触发（2026-11-03）。 |
| `src/nightly.ts` | 闲时整理（01 §9）：消化 inbox → 抽取 → 冲突消解 → 归并。 |
| `src/notify.ts` | 回执通道（D-3 的前置，`docs/ops/25 §4`）。 |
| `src/ollama.ts` | Ollama 探测（C-4）：一次 /api/tags + 两个最小调用探针。 |
| `src/onebot.ts` | OneBot 11 适配器（2026-11-05）：把 QQ 消息接进来，把她的回话发出去。 |
| `src/outbound.ts` | 出网载荷的唯一隐私仲裁点：local 全收，cloud 只收 shareable。 */ |
| `src/overview.ts` | 状态总览（阶段 1 数据层 + 阶段 2 开关 + 阶段 3 存储下钻，2026-11-15）： |
| `src/pal.ts` | 陪伴形象与背景（2026-11-13）：内置 + 用户自定义，设置页里点一下就换。 |
| `src/pathsafe.ts` | 路径安全与项目根（叶子模块，2026-11-09 从 verbs.ts / project.ts 抽出）。 |
| `src/perception-types.ts` | 感知层共享类型（SEAM-09）：只放 S1/S2 都要用的形状，无任何依赖。 |
| `src/perception-web.ts` | 感知层 S2：浏览器感官（design/27 §2.2/§6.2，2026-11-20 定案 Lightpanda）。 |
| `src/perception.ts` | 感知层（design/27）：无人时段的采样会话——S1 本地源采集 → 她的显著性判定 → observations 入库 → 回执。 |
| `src/permcheck.ts` | 权限自查（docs/ops/22 §0.4「权限自查」）：回答「**这个能力现在为什么不能用**」。 |
| `src/persona.ts` | import { readFileSync, mkdirSync, existsSync, readdirSync } from "node |
| `src/plugins.ts` | 扩展（MCP / 技能 / 市场浏览）。 |
| `src/policy.ts` | 策略层（04 §4 / 12 §9.2）：唯一有权说"不"的地方。 |
| `src/posture.ts` | 默认姿态（用户 2026-10-31 的判断）： |
| `src/preflight.ts` | 本地端点前置检查（C-3） |
| `src/profile.ts` | 「关于你」的缺口（2026-11-04） |
| `src/project.ts` | 项目读取（K-1） |
| `src/proposals.ts` | 提议（K-2）：让它会**提要求**，而不是只会照做。 |
| `src/provider.ts` | 角色路由（13 §2）+ 隐私闸门（19 §0.1 W-A） |
| `src/pyenv.ts` | 找 MarkItDown 用的 Python（H-1） |
| `src/queryrewrite.ts` | 查询改写 / 别名归一（E-10，2026-11-02） |
| `src/recall.ts` | 召回装配（17 §2 的 P10 槽位该放什么） |
| `src/reembed.ts` | 重建向量索引（C-2） |
| `src/release.ts` | 发布与更新：版本真源、发布清单、产物校验（2026-11-14 P2 产品化）。 |
| `src/rerank.ts` | 选择性重排（2026-11-05，docs/ops/24 的标准：R@1 和 abstain **同时**变好才落地）。 |
| `src/retrieve.ts` | 两阶段检索（02 §7.1 实测修订 / 12 §9.1） |
| `src/schema.ts` | M0 schema（02 §4 + 18 §1 的 outage/审计）。14 起：observations 带出网敏感度与来源标签 */ |
| `src/selfupdate.ts` | 自我更新三件套（2026-11-03）。按 `docs/runtime/18 §4.3` 的流程，落到我们能实现的那部分： |
| `src/sessions.ts` | 会话对象（2026-11-05）：把「一串消息」变成「一次可指认的对话」。 |
| `src/setup.ts` | 首次配置事务（H-4）。 |
| `src/setupsteps.ts` | 引导步骤的执行（H-4 的第 2–4 步）。 |
| `src/shell.ts` | T3 受限命令执行（04 §5.2 模板 / §4.1 一次性令牌 / §6 宿主层） |
| `src/skills.ts` | 技能（SKILL.md）—— docs/runtime/11 的第二优先。 |
| `src/standing.ts` | 常驻指令（D-3）：有范围的预授权 + 调度。 |
| `src/startup.ts` | 启动自检（18 §1.3 / §2.2）：断电检测 → 记 outage → 写一条记忆 → 补算衰减。 |
| `src/startupcheck.ts` | 启动前配置校验（D-5） |
| `src/state.ts` | 自我状态（01 §8）：慢变量，不是每次对话随机生成的情绪标签。 |
| `src/store.ts` | 记忆读写（M0 最小面）：remember / 载入候选 / 批量衰减 */ |
| `src/supergrant.ts` | 超级权限（2026-11-01，用户要的）： |
| `src/surface.ts` | 浮现时机（J-4） |
| `src/taskrunner.ts` | 任务编排的**执行器**（M7 最小切片的 tick）。 |
| `src/tasks.ts` | 任务编排的最小切片（M7 起步，2026-11-07）。 |
| `src/territory.ts` | 领地（16 §3.5）：它自己的那块磁盘。 |
| `src/text.ts` | 中文 FTS5 必须用 bigram（12 §9.1 实测：unicode61 对中文完全失效） */ |
| `src/threads.ts` | 线索层（借自衔枝 Twig 的 thread 概念，但**不新建表**）。 |
| `src/tokens.ts` | Token 估算（零依赖）。 |
| `src/toolhint.ts` | 工具调用 → 一句人话（2026-11-03）。 |
| `src/tools.ts` | 工具面（给模型看）——现在只有**一条**执行路径： |
| `src/toolsmoke.ts` | 工具调用冒烟（P0-1） |
| `src/transport.ts` | 真正的模型调用层（13 §2 / 19 §0.1 W-A） |
| `src/trends.ts` | 记忆趋势（阶段 5，2026-11-15）：把「近 N 天新增 / 累计 / 衰减」算成能直接画图的结构。 |
| `src/tts.ts` | TTS（2026-11-12 建，2026-11-15 放开）：她开口说话。 |
| `src/types.ts` | export type Tier = "T0" / "T1" / "T2" / "T3" / "T4"; |
| `src/verbs.ts` | 能力目录（04 §3）：PDLP 能碰到的东西**只有这张表里的**。 |
| `src/vision.ts` | 眼（2026-11-12）：截图 + 视觉理解，本地 / 云双路。 |
| `src/web/body.ts` | 请求体读取与 JSON 解析（2026-11-14） |
| `src/web/boot.ts` | 开机片头（2026-11-02）。 |
| `src/web/brand.ts` | 品牌图标（鲸）。旧面板（src/web/page.ts）2026-11-05 撤下、2026-11-06 已删除； |
| `src/web/desk.ts` | 桌面端的**启动令牌**（2026-11-01：软件只有桌面端，不提供浏览器入口）。 |
| `src/web/notebook.ts` | 第二条壳：工作记录本（2026-11-05） |
| `src/web/query.ts` | 查询参数里的整数（2026-11-14） |
| `src/web/routes/config.ts` | 配置 / 诊断 / 项目 / 导出路由（从 web/server.ts 抽出，行为逐字不变）。 |
| `src/web/routes/control.ts` | 面板控制路由（从 web/server.ts 抽出，行为逐字不变）：提议 / 外发 / 闲时整理 / |
| `src/web/routes/memory.ts` | 记忆 / 文档视图与增删改路由（从 web/server.ts 抽出，行为逐字不变）。 |
| `src/web/routes/setup.ts` | 首次配置 / 人格访谈路由（从 web/server.ts 抽出，行为逐字不变）。 |
| `src/web/routes/status.ts` | 状态 / 只读 GET 路由（从 web/server.ts 抽出，行为逐字不变）。 |
| `src/web/server.ts` | 本地 Web 面板（17 §4）：127.0.0.1:7700，零前端依赖，SSE 流式。 |
| `src/web/splash.ts` | 片头（完整档）：**在 dsh-550c-boot 的 550C 骨架上改出来的那一个**。 |
| `src/web/state.ts` | 状态行（17 §4.1）：一句话，不是数字仪表盘 */ |
| `src/web/timeline.ts` | 时间轴渲染（17 §4）：**没有"会话"，只有时间；空白要可见** */ |
| `src/web/welcome.ts` | 首次配置引导页（`/welcome`）。 |
| `src/weighthistory.ts` | 权重变更历史（E-3b，2026-11-10）。 |
| `src/wsl.ts` | WSL 之手（2026-11-12）：她自己的 Linux 小房子。 |
