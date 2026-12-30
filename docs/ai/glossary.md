# 术语表

> UI 是中文，代码是英文；先在这里对齐，再搜代码。路径均为仓库相对路径。

## 产品与导航

| 中文 | 代码/类型 | 主要位置 |
|---|---|---|
| 仓库 / 资料库 | `LibraryView` / module `library` | `src/components/library/LibraryView.tsx` |
| 养成 / 成长 | `GrowthView` / module `growth` | `src/components/growth/GrowthView.tsx` |
| 媒体库（原图库） | `gallery` / `galleryId` / `ISGL` | `electron/gallery.ts`、`src/components/library/GalleryLibrary.tsx` |
| 资料库来源 | `LibraryRef`（`note` / `canvas` / `pdf`） | `src/lib/workspace/types.ts` |
| 资料库分组 | `LibraryGroup` / `libraryGroups.ts` | `src/components/library/libraryGroups.ts` |
| 分组行 / 卡片 / 对话框 | `GroupNavRow` / `SectionCard` / `CollectionDialogs` | `src/components/library/` |
| 资料库拖拽 | `useLibraryDnd` / `LibraryDragOverlay` | `src/components/library/useLibraryDnd.ts` |
| 设置 | `Settings` / module `settings` | `src/components/Settings.tsx` |
| 工作区 | `WorkspaceProvider` / `WorkspaceState` | `src/lib/workspace/WorkspaceProvider.tsx` |
| 文档标签 | `WorkspaceTab` / `TabStrip` | `src/lib/workspace/types.ts`、`src/components/TabStrip.tsx` |
| 分屏 | `SplitState` / `openInSplit` | `src/lib/workspace/WorkspaceProvider.tsx` |
| 全局侧栏 | `AppSidebar` | `src/components/AppSidebar.tsx` |
| 工具栏 | `ToolbarProvider` / `AppToolbar` | `src/components/toolbar/ToolbarProvider.tsx` |
| 启动屏 | `SplashScreen` | `src/components/SplashScreen.tsx` |
| 更新日志 | `ChangelogView` / `changelog.ts` | `src/components/ChangelogView.tsx`、`src/data/changelog.ts` |

## 资料库

| 中文 | 代码/类型 | 主要位置 |
|---|---|---|
| 笔记库 | `vault` / `VaultEntry` / `vaultPath` | `src/types.ts`、`src/components/settings/VaultsSection.tsx` |
| 笔记 | `NoteBrief` / `notePath` | `src/shared/models.ts` |
| 收藏集 | `NoteCollectionData` / `CollectionData` | `src/components/useCollections.ts`、`src/components/collectionTypes.ts` |
| 分组 | `NoteGroupData` / `CollectionDetail` | `src/components/collectionTypes.ts` |
| PDF 库 | `PdfDocumentsProvider` / `repoPath` | `src/components/pdf/PdfDocumentsProvider.tsx` |
| PDF 收藏集 | `PdfCollectionData` / `usePdfCollections` | `src/components/pdf/usePdfCollections.ts` |
| 回收站 | `trashFile` / `deleteNotes` / `deletePdfDocuments` | `electron/main.ts` |

## 白板

| 中文 | 代码/类型 | 主要位置 |
|---|---|---|
| 白板 / 思维导图 | `canvas` / `CanvasDoc` | `src/lib/canvas/model.ts` |
| 白板库 | `useCanvasLibrary` / `CanvasLibraryContent` | `src/components/library/CanvasLibraryContent.tsx` |
| 白板库分组 | `CatalogNode`（`shared/models.ts`） | `library:summary`、`src/components/library/useCanvasGroups.ts`、`src/lib/useCatalogOrganization.ts` |
| 画布内部容器 | `CanvasGroup`（`lib/canvas/model.ts`） | `src/lib/canvas/model.ts`、`src/components/canvas/nodes/GroupNode.tsx` |
| 卡片 / 节点 | `CanvasNode` / `BoardNode` | `src/lib/canvas/model.ts`、`src/components/canvas/nodes/BoardNode.tsx` |
| 连线 | `CanvasEdge` / `ArrowEdge` | `src/components/canvas/edges/ArrowEdge.tsx` |
| 预设 | `CanvasPreset` / `PresetBar` | `src/shared/settings.ts`、`src/components/canvas/PresetBar.tsx` |

## 任务（养成模块内）

| 中文 | 代码 | 主要位置 |
|---|---|---|
| 任务 | `GrowthTask` | `src/shared/models.ts`、`src/components/growth/GrowthTaskDrawer.tsx`、`src/components/growth/GrowthTaskRow.tsx` |
| 任务详情 | `GrowthTaskModal` | `src/components/growth/GrowthTaskModal.tsx` |
| 未安排 | 无日期的任务分组 | `src/lib/taskDates.ts` |
| 起始日期 | `scheduledDate` | `src/components/DateCalendar.tsx` |
| 截止日期 | `dueDate` | `src/components/DateCalendar.tsx` |
| 日期区间 | `taskDateRange` / `isTaskActiveOn` / `bucketGrowthTasks` | `src/lib/taskDates.ts` |
| 逾期 | `isTaskOverdue`（只看截止） | `src/lib/taskDates.ts` |
| 已完成 | `completedAt` | `src/components/growth/GrowthTaskRow.tsx`、`src/components/growth/GrowthTaskListView.tsx` |

## 日记（养成模块内）

| 中文 | 代码 | 主要位置 |
|---|---|---|
| 手帐（主页） | `GrowthTodayView` / `GrowthViewKey "today"` | `src/components/growth/GrowthTodayView.tsx` |
| 日记月历 | `GrowthDiaryArchive`（手帐内页与全年缩图） | `src/components/growth/GrowthDiaryArchive.tsx` |
| 日记仓库 | 数据根中的 `Diary/` 专用私密存储；不登记为公开笔记库、不进资料库或 SQLite 索引 | `electron/diaryAccess.ts`、`src/components/settings/DiarySection.tsx` |
| 日记文件 | `Diary/<YYYY>/<YYYY-MM-DD>.md`（相对数据根） | `electron/diary.ts` |
| 星标日记 | 按日期标记的日记；`Diary/.vault-meta/diary-marks.json`，`diary:marks` / `diary:set-mark` | `electron/diary.ts`、`src/lib/useDiaryMarks.ts` |

## 养成（对象关系）

| 中文 | 代码 | 主要位置 |
|---|---|---|
| 能力 / 养成能力 | `GrowthCapability` | `src/shared/models.ts`、`src/components/growth/GrowthCapabilityDetail.tsx` |
| 能力测绘图 | 赛季公告板的领域与能力 | `src/components/growth/GrowthBoard.tsx`、`GrowthDomainDistribution.tsx` |
| 挑战 / 验证 | `GrowthChallenge` | `src/components/growth/GrowthChallengeBoard.tsx`、`GrowthChallengeDetail.tsx` |
| 赛季 | `GrowthSeason` | `src/components/growth/GrowthSeasonRankCard.tsx` |
| 段位 / 赛季段位 | `GrowthSeasonRank` / `GrowthSeasonRankTier` | `src/shared/seasonRank.ts`、`src/components/growth/GrowthSeasonRankCard.tsx` |
| 印章匣 | `GrowthMedalCase` | `src/components/growth/GrowthMedalCase.tsx`、`src/components/growth/GrowthSeasonRankTile.tsx` |
| 最终段位 | `GrowthSeasonRank.finalTier` | 结算写入 `growth_season_rank.final_tier` |
| 校准 / 能力校验 | `reviewGrowthCapability` | `src/components/growth/GrowthReviewModal.tsx` |
| 证据 | `GrowthEvidence` | `src/components/growth/GrowthEvidenceModal.tsx` |
| 作品 | `GrowthArtifact` | `src/components/growth/GrowthArtifactCard.tsx` |
| 领域 | `GrowthDomain` | `src/components/growth/GrowthBoard.tsx` |
| 上下文链接 | `GrowthPredictionLink` / `GrowthTaskDefaults` | `src/components/growth/types.ts` |

> 对象链：任务 → 挑战 → 赛季，三者都指向能力。任务首次完成计 1 赛季分但不改能力等级；只有校准改能力等级。详见 [养成架构](../architecture/growth.md#对象关系)。

## 编辑器

| 中文 | 代码 | 主要位置 |
|---|---|---|
| 阅读模式 | `MarkdownPreview` | `src/components/editor/MarkdownPreview.tsx` |
| 编辑模式 | `NoteEditor` / CodeMirror | `src/components/editor/NoteEditor.tsx` |
| 实时预览 | `livePreview.ts` | `src/components/editor/livePreview.ts` |
| 块 / 容器 | `BlockRef` / `BlockSession` / `containers/*` | `src/components/editor/blockModel.ts`、`src/components/editor/blockSession.ts` |
| 提示卡 | callout | `src/components/editor/callouts.ts` |
| 嵌入 | embed / `![[…]]` | `src/components/embeds/model.ts`、`src/components/editor/markdown.ts` |
| 大纲 | `OutlineCard` / `HeadingOutline` | `src/components/editor/OutlineCard.tsx` |
| 附件 | 主数据根或所属库下的 `attachments/`，由附件服务和 `saveAttachment` 管理 | `electron/attachmentService.ts`、`electron/main.ts` |

## 通用

| 中文 | 代码 | 主要位置 |
|---|---|---|
| 日记加密存储 | `PVD1` / 日记专用私密存储 | `electron/diaryAccess.ts`、`electron/privateVault.ts` |
| 解锁 / 锁定 | `unlockVault` / `lockVault` / `VaultLockProvider` | `src/lib/vaultLock.tsx` |
| 主题 | `themeId` / `themes` / `theme()` | `src/shared/themes.ts` |
| 模式（深/浅/系统） | `mode` / `resolvedMode` / `pinned` | `src/shared/settings.ts`、`src/shared/themes.ts`、`src/theme/ThemeProvider.tsx` |
| 语义 token | `index.css` / Tailwind 主题 | `src/index.css`、`tailwind.config.js` |
| 设置项 | `AppSettings` / `SETTING_KEYS` | `src/shared/settings.ts` |
| 快捷键 | `ShortcutAction` / `ShortcutMap` | `src/shared/shortcuts.ts` |
| 托盘 / 最小化到托盘 | `Tray` / `syncTray` / `close_behavior = "tray"` | `electron/main.ts` |
| 开机自动启动 / 隐藏启动 | `auto_launch` / `auto_launch_hidden` / `--hidden` / `applyAutoLaunch` | `electron/main.ts`、`src/shared/settings.ts` |
| 呼出主界面 | `showMain` / `GLOBAL_SHORTCUT_ACTIONS` / `applyGlobalShortcuts` | `src/shared/shortcuts.ts`、`electron/main.ts` |
| 深链 | `workspace:open-note` | `src/App.tsx` |
| 写操作提示 | `useToast` | `src/lib/toast.tsx` |

## 命名约定

- 路径参数：`vaultPath`、`repoPath`、`notePath(s)`、`filePath(s)`、`relPath`、`canvasPath`。文件操作参数只在主进程运行时解析，刷新事件使用来源 ID。
- 视觉枚举用 `variant`；数据配色用 `palette`；选中态 `active`/`selected`/`checked`/`parentActive`。
- 组件局部 props 用 `interface Props`；导出/多类型并存用 `XProps`。
- 跨进程模型只在 `src/shared/models.ts`；DB 行 snake_case + 0/1 只在 `electron/database.ts` 内部。
