# Island 文档入口

> 面向 AI 与开发者的项目地图。先读本页，再按「任务定位」跳到对应文档；不要从这里开始通读全部文档。

## 阅读路径

| 场景 | 顺序 |
|---|---|
| 第一次接手项目 | 本页 → [架构总览](architecture/overview.md) → `quickstart` 技能 |
| 改一个具体功能 | 本页「任务定位」→ 对应 `architecture/*` → 源码 |
| 找可复用控件/函数/样式 | [ui-inventory](reference/ui-inventory.md) → [ui-kit](guides/ui-kit.md) → `grep` 现有调用点 |
| 看控件实物、对比尺寸/状态 | Island Launcher 顶栏 → Showcase。已运行 `npm run electron:dev` 时也可直接打开 [控件预览](http://localhost:5173/showcase.html) |
| 新增跨层能力（IPC/DB/设置） | [recipes](guides/recipes.md) → 对应 skill → `reference/*` |
| 查 API / 设置键 / 表结构 | [IPC](reference/ipc.md) / [设置](reference/settings.md) / [数据库](reference/database.md) |
| 发布打包 | [verify-and-release](guides/verify-and-release.md) → `release-and-package` 技能 |
| 当前状态 / 活约束 / 坑 | [memory](ai/memory.md) → [troubleshooting](guides/troubleshooting.md) |
| 查历史决策原因 | [decisions-index](ai/decisions-index.md) 速查 → 按 D-id `grep` [decisions-archive](ai/decisions-archive.md)（不整篇读） |

## 信息分层

| 层 | 位置 | 内容 | 加载方式 |
|---|---|---|---|
| 路由 | `AGENTS.md` | 硬规则、命令、入口 | 每次会话自动 |
| 技能 | `skills/*/SKILL.md` | 任务步骤清单 | 任务匹配时 |
| 深度文档 | `docs/**` | 流程、不变量、坑 | 按需 |
| 机械事实 | `docs/reference/*.md` | IPC、设置、表结构、代码地图 | 按需，由脚本生成 |
| 当前记忆 | `docs/ai/memory.md` | 当前状态、活约束、最近决策 | 会话起步只读前两节 |
| 历史决策 | `docs/ai/decisions-index.md` / `decisions-archive.md` | 仍有效的结论速查 / 完整原文 | 默认不读；按 D-id 或关键词 grep |

## 任务定位

| 想改什么 | 先读 | 主要文件 |
|---|---|---|
| 主导航、模块路由、应用外壳 | [renderer](architecture/renderer.md) | `src/App.tsx`、`src/components/AppSidebar.tsx` |
| 对象系统轻量化、外置媒体库与附件边界 | [最终实施计划](design/object-media-plan.md)、[媒体库授权](architecture/main-process.md#外置媒体库) | [媒体库格式与备份](architecture/data-model.md#媒体库数据库)，[首次导入验收](design/object-media-plan.md#首次导入与验收)，媒体库入口 `electron/gallery.ts` |
| 对象身份、能力与视图的现状和改进顺序 | [对象系统设计复核](design/object-system-review.md) | v3.1.0 代码基线、同类产品对照、分步验收 |
| 统一对象体系、跨分区引用与关联（原分阶段设计） | [对象、内容、关系与视图](design/unified-objects.md) | [前五阶段总结与手动验收](guides/unified-objects-acceptance.md) |
| 统一数据目录、旧库迁移、复制换机 | [单一数据目录重构方案](design/single-data-root.md) | [阶段 0 基线](design/single-data-root-baseline.md)、阶段 1–4 开发手验 |
| 对象重构后的编辑、搜索、关联与历史兼容优化 | [对象编辑与工作流实施计划](design/object-workflows.md) | 按任务编号领取，先看依赖、验收与交接规则 |
| 文档标签、分屏、工作区恢复 | [renderer](architecture/renderer.md) | `src/lib/workspace/WorkspaceProvider.tsx`、`src/components/workspace/DocumentWorkspace.tsx` |
| 笔记列表、搜索、收藏集、拖拽 | [features](architecture/features.md) | `src/components/library/NoteLibraryContent.tsx`、`src/components/useCollections.ts` |
| PDF 库、阅读器、封面、收藏集 | [features](architecture/features.md) | `src/components/library/PdfLibraryContent.tsx`、`src/components/pdf/PdfReader.tsx` |
| 白板库、画布、节点/边/容器 | [canvas](architecture/canvas.md) | `src/components/canvas/CanvasEditor.tsx`、`src/lib/canvas/model.ts` |
| 任务：日期、分组、完成、新建 | [features](architecture/features.md) | `src/components/growth/GrowthTaskDrawer.tsx`、`src/components/growth/GrowthTaskListView.tsx`、`src/components/growth/GrowthTaskCalendarView.tsx`、`src/lib/taskDates.ts`、`electron/database.ts` |
| 养成：能力量表 / 挑战 / 赛季 / 印章匣 / 作品 | [growth](architecture/growth.md) | `src/components/growth/GrowthView.tsx`、`GrowthMedalCase.tsx`、`src/lib/growth.ts`、`electron/database.ts` |
| 养成：手帐 / 日记月历 | [growth-diary](architecture/growth-diary.md) | `src/components/growth/GrowthTodayView.tsx`、`GrowthDiaryArchive.tsx`、`electron/diary.ts`、`src/shared/diary.ts` |
| 日记存储（独立私密根） | [growth-diary](architecture/growth-diary.md)、[main-process](architecture/main-process.md) | `src/components/settings/DiarySection.tsx`、`src/lib/diaryVault.ts`、`electron/main.ts` |
| 安卓养成同步 | [配套应用](../android/README.md)、[主进程](architecture/main-process.md) | `android/`、`electron/mobileSync.ts`、`electron/mobileGrowth.ts`、`electron/diarySync.ts` |
| Markdown 阅读/编辑、块容器、嵌入 | [editor](architecture/editor.md) | `src/components/editor/NoteEditor.tsx`、`src/components/editor/livePreview.ts` |
| 右键菜单、动作排序与图标 | [右键菜单规范](guides/context-menus.md) | `src/lib/menuGroups.ts`、`src/lib/useObjectActions.ts`、`src/components/MenuRows.tsx` |
| 设置项、设置页、快捷键 | [ui-kit](guides/ui-kit.md)、[recipes](guides/recipes.md) | `src/shared/settings.ts`、`src/components/settings/*` |
| 找可复用控件/函数/样式 | [ui-kit](guides/ui-kit.md)、[ui-inventory](reference/ui-inventory.md) | `src/components/`、`src/lib/` |
| 关闭行为、托盘、开机启动 | [main-process](architecture/main-process.md) | `electron/main.ts`、`src/components/settings/GeneralSection.tsx` |
| IPC 通道、数据库、跨进程模型 | [main-process](architecture/main-process.md)、[data-model](architecture/data-model.md) | `electron/main.ts`、`electron/preload.ts`、`electron/database.ts`、`src/shared/models.ts` |
| 私密仓库、解锁、加密迁移 | [main-process](architecture/main-process.md) | `electron/privateVault.ts`、`src/lib/vaultLock.tsx` |
| 动效、退场、重排、减少动态效果 | [动效规范与手测](guides/motion.md) | `src/styles/motion.css`、`src/lib/motion.ts` |
| 主题、颜色、字号、视觉效果 | [ui-kit](guides/ui-kit.md)、[主题作者模型](design/theme-authoring.md)、[透明材质](design/surface-materials.md) | `src/shared/themes.ts`、`src/shared/mdPalettes.ts`、`src/index.css`、`tailwind.config.js` |
| 书案风格覆盖范围与手动验收 | [工作区界面清单](guides/workspace-appearance.md) | 导航、系统页、异常文件、编辑器、阅读器和通用控件 |
| 五轮 UI 改造的剩余部分完成项 | [分组清单](design/ui-polish.md) | 7 组共 60 项，保留原顺序编号 |
| 写更新记录 | [更新记录写作规范](guides/verify-and-release.md#更新记录写作规范)、[安卓更新记录](../android/README.md#更新记录) | 电脑用 `src/data/changelog.ts`、`package.json`，安卓用 `AndroidChangelog.kt`、`app/build.gradle.kts` |
| 构建、打包、版本、发布 | [verify-and-release](guides/verify-and-release.md) | `package.json`、`vite.config.ts`、`src/data/changelog.ts` |
| 中文术语对应哪个代码名 | [glossary](ai/glossary.md) | — |

## 文档清单

### 架构

| 文档 | 职责 |
|---|---|
| [总览](architecture/overview.md) | 产品、技术栈、进程模型、启动链、目录和不变量 |
| [主进程](architecture/main-process.md) | IPC、vault/PDF 扫描、watcher、私密仓库、协议、窗口 |
| [渲染层](architecture/renderer.md) | Provider、App 外壳、工作区、全局侧栏、工具栏、异步模式 |
| [数据模型](architecture/data-model.md) | SQLite、sidecar、设置、workspace、路径约定、事件 |
| [功能域](architecture/features.md) | 资料库、PDF、白板库、任务、设置 |
| [养成](architecture/growth.md) | 能力量表、挑战、赛季、作品、任务 |
| [养成：手帐 / 日记](architecture/growth-diary.md) | 手帐、私密日记与月历 |
| [编辑器](architecture/editor.md) | Markdown 双管线、块会话、容器、嵌入、自动保存 |
| [白板](architecture/canvas.md) | 画布格式、模型、编辑器、资料库分组、冲突 |

### 指南

| 文档 | 职责 |
|---|---|
| [UI 组件与视觉规范](guides/ui-kit.md) | 语义 token、基础控件、覆盖层、行为、命名约定 |
| [改动配方](guides/recipes.md) | IPC、DB、设置、i18n、快捷键、主题、模块、块类型的步骤 |
| [验证与发布](guides/verify-and-release.md) | 开发、检查、md smoke test、打包、版本、Git |
| [排错](guides/troubleshooting.md) | 原生模块、端口、路径、watcher、私密仓库、白板等常见问题 |

### 参考资料（自动生成）

| 文档 | 来源 |
|---|---|
| [IPC](reference/ipc.md) | `electron/preload.ts`、`electron/main.ts` |
| [设置](reference/settings.md) | `src/shared/settings.ts`、`src/components/settings/*.tsx` |
| [数据库](reference/database.md) | `electron/database.ts` |
| [代码地图](reference/code-map.md) | `src/**`、`electron/**`、`scripts/**` |
| [共享控件与样式清单](reference/ui-inventory.md) | `src/components/*.tsx`、`src/lib/**`、`src/index.css`、`tailwind.config.js` |

### 记忆与历史

| 文档 | 职责 |
|---|---|
| [项目记忆](ai/memory.md) | 当前状态、活约束、最近决策、待办、更新协议 |
| [历史决策归档](ai/decisions-archive.md) | D-001–D-150 完整原文；按需 grep，不整篇读 |
| [有效决策索引](ai/decisions-index.md) | 仍影响当前实现的决策，按主题一行一条 |
| [术语表](ai/glossary.md) | 中文 UI 术语 ↔ 代码名 ↔ 文件 |
| [历史：网页资源并入资料库](design/web-resources-as-library.md) | 该功能已移除（D-231），仅供追溯旧设计 |
| [编辑器块重构](design/editor-block-refactor.md) | 历史设计依据（路径可能已变，仅作背景） |
| [表格容器升级](design/table-container-upgrade.md) | gogoga-table 源码研究、已采纳/否决清单、容器层关系 |
| [表格列宽元数据](design/table-column-metadata.md) | 推翻「不做列宽」的完整代价：块边界、渲染、拖拽、分阶段实施 |

## 写作约定

- 中文叙述；代码、标识符、路径、命令保持原文。
- 只写源码里读不出来的东西：入口、数据流、不变量、坑、验证方式。
- **不写行号**；定位用「文件 + 符号名/注释标题」。行号只允许出现在生成物中（当前也不生成）。
- 手写文档 ≤300 行 / ≤32 KB；超了就拆或删。大文档必须带 TL;DR / 目录，方便只读相关节。
- 仓库路径用反引号，链接用相对路径；`npm run docs:check` 会校验路径、链接和脚本名。
- 同一事实只写一处：IPC → `reference/ipc.md`；设置 → `reference/settings.md`；表结构 → `reference/database.md`；当前状态 → `ai/memory.md`；历史原因 → `ai/decisions-archive.md`；其余交叉链接。
- `docs/reference/*.md` 是生成物，顶部有 Banner，不要手改；改源码后跑 `npm run docs`。

## 上下文预算

| 读取项 | 目标 |
|---|---|
| `AGENTS.md` | ≤10 KB（常驻；硬上限 12 KB） |
| `quickstart` / 单个技能 | ≤5 KB（硬上限 6 KB） |
| `docs/ai/memory.md` | ≤8 KB（硬上限 12 KB；会话起步只读前两节） |
| 单篇架构 / 指南 | ≤32 KB（硬上限 36 KB；先看 TL;DR / 目录，只读相关节） |
| `docs/ai/decisions-archive.md` | 默认不读；按 D-id / 关键词 grep |
| 生成参考 | grep 后只读命中段，不整篇读 |

`npm run docs:check` 按字节、行数和单行长度检查上述预算；`npm run docs:report` 打印各文件大小与粗略 token 估算。

## 维护矩阵

| 变化 | 必须做 |
|---|---|
| 调色、局部布局、单组件行为、普通 bugfix | 只改代码，不动文档 |
| IPC / DB / 设置 / 快捷键 / 主题 / i18n 契约变化 | `npm run docs` + `npm run docs:check` |
| 一整块功能或重构完成 | 更新对应架构/功能文档 + `ai/memory.md` 最近决策；被取代的结论同步 `decisions-index.md`，原文留在归档 |
| 发布 | 更新 changelog 与版本 + `ai/memory.md` + `npm run release:win` |
| 文件/目录改名 | `docs:check` 会报路径错误，修所有引用 |
| 发现新坑 | 追加 `troubleshooting.md` 与 `memory.md` |
