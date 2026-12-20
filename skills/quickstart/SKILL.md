---
name: quickstart
description: >-
  Island architecture cheat sheet — use when starting a session, locating a
  feature, or checking where to read next.
whenToUse: >-
  "start an Island session", "where is X", "which file should I edit",
  "project conventions", "how do I verify"
user-invocable: true
---

# Island Quickstart — 会话起步

## 60 秒定位

本地优先的个人知识管理桌面应用：Electron 43 + React 19 + TS + Vite + better-sqlite3。笔记库、PDF 库、白板库和养成共用一个窗口；笔记与日记是普通 `.md`，白板保存在 `Whiteboards/*.json`，SQLite 只做索引与事务数据。

- 主进程 `electron/main.ts`，preload `electron/preload.ts`，DB `electron/database.ts`；渲染层只经 `window.desktop`。
- 渲染入口 `src/main.tsx` → Provider 链 → `src/App.tsx`；编辑器与白板是最复杂的子系统。
- 养成日记是独立私密仓库（`growth_diary_vault`），不在 `vault_paths`、不进资料库/索引，只从养成进入。
- 打包版数据在 `%APPDATA%\island`，开发版在 `%APPDATA%\island-dev`；`ISLAND_USER_DATA=<绝对路径>` 可指定测试 profile。

## 会话起步

1. `git status --short` 确认工作区。
2. 读 `docs/ai/memory.md` 的「当前状态 / 活约束」即可；**不要读历史决策**。需要原因时按 D-id `grep` `docs/ai/decisions-archive.md`，常用结论查 `docs/ai/decisions-index.md`。
3. 在 `docs/index.md` 找到子系统，只读对应 `docs/architecture/*` 的相关章节；大文档先看 TL;DR / 目录。
4. 改 UI 或通用逻辑前，先查 `docs/reference/ui-inventory.md` 与 `docs/guides/ui-kit.md` 的相关节，再 `grep` 现有调用点；复用 > 扩展 > 新建。
5. 跨层改动才加载 `ipc-and-data` / `ui-settings-i18n` / `editor-and-canvas` 技能；技能是清单，规则以 `AGENTS.md` 为准。

## 常用入口

- 全量任务路由：`docs/index.md`（不要在这里再背一份）。
- 契约查询：`docs/reference/ipc.md`、`settings.md`、`database.md`（生成物，按需 grep，不整篇读）。
- 改完先 `npm run lint`；契约变化 `npm run docs` + `npm run docs:check`；收尾 `npm run verify`。

## 三个起步坑

- Vite 固定 5173 且 `strictPort`；换端口 Electron 白屏。
- 升级 Electron / 重装依赖后先 `npm run rebuild`（better-sqlite3 原生模块）。
- 私密库锁定后标签关闭、索引不可用是预期行为；日记 / 私密库 IPC 用 `requireDiaryReady` 一类守卫。

## 验证

- 自动验证只跑 `npm run verify`（= lint + docs:check）；不做 CDP / Playwright / 截图 / 隔离 Electron。
- UI 由用户手动验收；改完写清「需要手动验证什么」和「复用了什么 / 新增了什么共享件」。
- 沙箱阻止 npm 子进程时：`node node_modules/typescript/bin/tsc --noEmit` + `node scripts/ai/check-docs.mjs`。
