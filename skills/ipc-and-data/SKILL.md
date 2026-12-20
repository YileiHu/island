---
name: ipc-and-data
description: >-
  Island IPC and data-layer changes — use when adding or changing an IPC channel,
  SQLite table/column, shared domain model, vault scan, or .vault-meta sidecar.
whenToUse: >-
  "add IPC channel", "new database column", "change models.ts", "vault scan",
  "sidecar", "window.desktop"
user-invocable: true
---

# IPC 与数据层改动

不适用：纯 UI 状态、样式、文案（用 `ui-settings-i18n`）。

## 先读

- `docs/architecture/main-process.md` 与 `data-model.md` 的相关节。
- 当前契约：`docs/reference/ipc.md` / `database.md`（生成物，grep 后只读命中段）。
- 新增 IPC / 表列的步骤见 `docs/guides/recipes.md`。

## A. 新增 IPC 请求通道

1. 需要新结构时在 `src/shared/models.ts` 加类型，用领域语言，不暴露行结构。
2. 需要落库时在 `electron/database.ts` 加 CRUD；行 → 模型映射只在这里做。
3. `electron/main.ts` 的 `registerIpcHandlers()` 加 `ipcMain.handle("域:动作", …)`：收窄参数；路径先 `findOwningVault`（笔记库 ∪ 日记根），笔记库级操作用 `findOwningNoteVault` / `requireNoteVaultRoot`，日记 IPC 用 `requireDiaryVaultRoot` / `requireDiaryReady`；`registeredVaultPaths()` 只含笔记库，`exclusionRoots()` 负责扫描排除；仅日记加密，读写先查解锁态；返回领域模型。
4. `electron/preload.ts` 对应分组加方法，`ipcRenderer.invoke` 并断言返回类型。
5. 渲染层只调 `window.desktop.*`；失败 toast。
6. `npm run docs` 更新 `docs/reference/ipc.md`。

## B. 新增 main → renderer 事件

1. 主进程 `webContents.send("域:事件", payload)`。
2. `preload.ts` 加 `onXxx(cb)`（`ipcRenderer.on`），返回取消订阅函数；payload 类型放 `models.ts`。
3. 渲染层 `useEffect` 订阅并返回取消；`npm run docs` 会校验每个事件都有订阅。

## C. 新增表 / 列

1. 新根直接创建当前表结构与唯一索引，数据库位于数据根的 .island/app.db。
2. 已有根验证 root_identity、schema 摘要和外键。结构变化须先设计版本与迁移策略，禁止在启动时隐式改表。
3. CRUD 保持 snake_case + 0/1 在边界内转换。
4. `npm run docs`，并在 `docs/architecture/data-model.md` 补表名与语义。
5. 完全退出后备份整个数据根，手测创建、重开与退出后手动移动同一数据集的重新定位。

## D. vault 扫描 / watcher / sidecar

- 扫描：`scanVaultIncremental`（mtime diff、批量读、标签提取）；保存笔记时写真实 mtime，避免重复扫描。
- watcher：`watchVault` / `scheduleVaultScan` / `rescanAndNotify`；只推实际变化 `{ upserted, deleted }`；私密库不索引，嵌套私密根从父库排除。
- sidecar 统一用 `readSidecar` / `writeSidecar`（临时文件 + rename）；库根校验 `requireVaultRoot`；损坏按不存在处理并留 `.bak`；有版本时保留 `version` 并规范化。

## 不变量

- 渲染层零 Node API；所有 DB 经 IPC。
- 跨进程类型只在 `src/shared/models.ts`；不让 snake_case 泄漏。
- 路径必须经过拥有者校验，不用字符串 `startsWith` 自己判断。
- 私密库未解锁不读、不索引；解密数据不得写磁盘缓存。
- 事件订阅必须可取消；生成物 `docs/reference/*` 不手改。

## 验证与收尾

- 契约变化：`npm run docs` → `npm run docs:check`；收尾 `npm run verify`。
- 手测：新通道错误路径有 toast；事件取消订阅后不再更新；已有根正常重开；外部增删文件后列表/搜索更新；私密库锁定/解锁；损坏 `.vault-meta` 不崩。
- 整块功能：更新 `docs/architecture/main-process.md` / `data-model.md`，并在 `docs/ai/memory.md`「最近决策」加一行；说明需要用户手测什么。
