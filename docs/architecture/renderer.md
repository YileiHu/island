# 渲染层

> 入口：`src/main.tsx`、`src/App.tsx`。视觉组件规范见 [UI kit](../guides/ui-kit.md)。
>
> **目录**：Provider 链 · App 外壳 · 覆盖层 · 侧栏槽位 · 工具栏 · 工作区 · 资料库数据 · 异步与交互模式 · 常见改动点 · 验证

## Provider 链

`src/main.tsx` 的顺序是约定，不要随意调换：

```
ThemeProvider
└ LangProvider
  └ SettingsProvider
    └ ToolbarProvider
      └ PdfDocumentsProvider
        └ VaultLockProvider
          └ WorkspaceProvider
            └ ContextMenuProvider
              └ App
```

`App` 内部再挂：

```
LibraryDataProvider
└ ToastProvider
  └ 外壳（header / sidebar slot / toolbar / main panes / workspace）
```

- `SettingsProvider` 启动时 `getAllSettings()` 一次性载入并解码；`set()` 立即更新内存、异步写回，失败不回滚（下次编辑重试）。
- `VaultLockProvider` 轮询/订阅私密仓库状态，维护锁定态与解锁请求队列，并托管唯一的 `UnlockVaultModal`；锁定事件会让 `App` 关闭该库标签。资料库与日记的锁定页共用 `VaultLockedEmptyState`（锁定占位 → 共享解锁弹窗），仓库名一律取注册的显示名，不用目录名。
- `WorkspaceProvider` 负责标签/分屏/当前模块/资料库的单一状态源；`workspace_v1` 保存完整现场（标签、激活文档、分屏、模块、资料库），冷启动只取标签与资料库，托盘重建窗口时取全部。
- `LibraryDataProvider` 只在 `App` 内，聚合笔记库、PDF 库、白板库与网页资源数据；不要把它的 hook 挪到 Provider 链更外层。

## App 外壳

```
<AppSidebarSlotProvider navigation={侧栏折叠按钮 + 养成/仓库切换}>
  <header class="app-header">
    TabStrip（文档标签 + 主题快捷菜单 + 设置 + 窗口按钮）
  </header>
  <AppToolbar />
  <main class="app-main">
    模块页 ×4（growth / library / settings / changelog，常驻，按 module 切换可见性）
    DocumentWorkspace（工作区激活时可见）
  </main>
</AppSidebarSlotProvider>
<SplashScreen />
```

- `IslandHorizon` 只出现在启动页与普通侧栏的剩余空间。`fill` 侧栏保留完整的列表高度。插画从当前主题取色，不参与交互。
- 系统启用减少动态效果时，CSS 清除延迟和过渡。`lib/motion.ts` 的 `prefersReducedMotion()` 与 `scrollBehavior()` 让启动页、图表、任务、滚动及白板定位跳过动画等待。

- 有激活文档时显示工作区，侧栏标明所属模块（日记归养成，其他文档归仓库），顶栏标明当前标签；没有文档激活时显示当前模块。
- 默认模块是 `growth`（养成），默认落到「今天」页；所有模块共用左侧栏槽位，没有例外。工作区激活时槽位由 `DocumentSidebar` 占用；但当焦点文档是日记标签时，`GrowthView` 的 `GrowthSidebar` 保持 active（`sidebarActive`），`DocumentSidebar` 的 `ModuleSidebar` 变 inactive——养成页 ↔ 日记标签侧栏不 remount、不换宽，切到普通笔记标签才换回资料库侧栏。
- `paneStyle(active)` 用 `position:absolute` + `visibility:hidden` + `opacity:0` + `pointer-events:none` 隐藏非活动页；`opacity:0` 让带 transition/transform 的卡片层彻底退出合成，避免切换时残留一帧。**不要改成条件渲染**，否则编辑器/PDF/画布状态会丢；每个 pane 固定 `key`，防止插入模块时 React 复用错 DOM。
- 当前工具栏作用域：`module:<id>` 或 `doc:single` / `doc:<focusedSide>`。

## 覆盖层

- 所有对话框（`Modal` 以及 `ConfirmDialog` / `PromptModal` / `RenameModal` / `DateField` 的二次封装）共用一个 **Modal 栈**：`src/lib/modalStack.ts`。
- `Modal` 默认垂直居中；`position="top"` 仅作为显式特例保留，不再靠调用方遗漏 `position` 决定位置。
- 普通 `Modal` 固定标题与页脚，高度随内容（最大 `100vh - 48px`）。正文滚动区由 Modal 提供隐藏滚动条和上下渐隐，内部列表用普通滚动条。详情导航见[养成](growth.md)。
- `Modal variant="media"` 是自绘媒体舞台（目前只有 `ImageViewer` 用）：面板 `p-0`、四边 48px、正文 `overflow-hidden` 且不挂 `ScrollFade`；标题只保留为无障碍名称（`sr-only`），关闭按钮浮在右上角，把整块面板让给画面；`size` / `position` 被忽略。它仍是 Modal 栈成员，Esc / 层级 / 焦点陷阱不变，因此图片查看器叠在作品详情页上时 Esc 只关查看器。
- `ImageViewer`（`src/components/ImageViewer.tsx`）是共享图片查看器：滚轮缩放（触控板捏合即 `ctrl+wheel`，同一条路径）、拖动平移、双击切换缩放、`+/-/0`、方向键（适应时切图、放大时平移）、多图上一张/下一张 + `1/N` 计数。滚轮必须用原生 `addEventListener("wheel", …, { passive: false })`，React 的 `onWheel` 是 passive。它只接收现成的 `src` / `alt`，不解析路径（`growthCoverUrl`、`vault-file://` 由调用方给）。
- 栈保证：Esc 只关最上层；下层 `inert` / `aria-hidden`；容器 z-index 为 `50 + 栈深`。
- 叠层时保留下层遮罩，上层遮罩照常 `anim-overlay` / `anim-exit` 淡入淡出：背景从一层约 60% 平滑压到两层约 84%（三层更暗），用更暗的背景换过渡，不会先亮再暗。
- 菜单、右键菜单、TagInput 下拉、拖拽预览、Toast 不进入 Modal 栈：它们是轻层，固定在 `menu` / `context` / `toast` 等更高 z-index；菜单用 capture 阶段先消费 Esc。
- 需要叠加弹窗时直接渲染 `Modal` 即可，层级、Esc 与焦点由栈处理；不要在弹窗里再手写 document 级 Esc 监听。是否在打开子流程时关闭父弹窗由具体业务流程决定，不要为了规避层级 bug 而关闭。

## 侧栏槽位

- `AppSidebarSlotProvider` 创建全高左侧槽位与右侧内容列。左列宽度由活动侧栏决定，顶部固定模块切换，右列从文档页签开始。折叠或专注时模块入口缩为顶栏左侧图标。更新日志入口在设置工具栏，查看后用 localStorage 的 ui_seen_changelog 记录已读版本。
- 每个模块用 `<ModuleSidebar active={...}>` 把侧栏 portal 进槽位；`active=false` 时 `display:none`，但组件保持挂载。
- 只有活动模块的侧栏贡献宽度；不要在每个模块内部再包一层固定宽度侧栏。
- 侧栏折叠状态在 `src/lib/sidebarState.ts`（`useSyncExternalStore` + localStorage），各模块与文档侧栏共用 `CollapsibleSidebar`，收起后通过 `inert` 退出键盘导航。
- `SidebarNavigation` 在同一个滚动区内跟踪 `NavItem` 的 `aria-current`，挂载和布局变化时直接定位，组内切换时移动玻璃底板。仓库入口和库内导航各自滚动。

## 工具栏

- `ToolbarProvider` 是一个小型外部 store：`useToolbarContribution(key, contribution)` 注册，`AppToolbar` 按当前 `scopeKey` 读取。
- 今天页专注写作时，`GrowthView` 隐藏侧栏并通过 `hideSidebar` 隐藏侧栏折叠按钮，不写入全局折叠偏好。
- 文档专注由 `App` 按当前笔记路径调用 `useWritingFocus`。与今天页共用可配置的 `writingFocus` 快捷键，默认 Ctrl+Shift+F。专注时 `DocumentWorkspace` 隐藏另一窗格和分隔条，保留挂载、分屏比例和工作区状态。
- `contribution` 支持 `title` / `subtitle` / `tabs` / `search` / `controls` / `actions` / `trailing`。调用方用 `useMemo` 保持对象引用稳定。
- `tabs` 放常驻切换器。有搜索框时紧跟 `search`（笔记搜索范围），其余紧跟标题（年份、赛季）。`trailing` 固定在最右侧，保留主操作及当前模式，包括编辑 / 阅读、白板分组、PDF 单双页与翻页。标题过长时截断，悬停显示名称和路径。搜索框保留输入焦点，排序等次要控件用 `controls`。宽度不足时优先将能腾出空间的 `actions` 放进「…」，再考虑 `controls`。
- 文档打开时侧栏分段控件选中所属模块，当前页签与工具栏共用背景。各库入口用 `NavItem parentActive`，选中底只跟随「全部」、白板或当前收藏集。快捷键提示用 `shortcutTitle`，可配置组合键从当前设置读取。
- 工作区、收藏集与设置复用 `Breadcrumbs`。文档标题由 `DocumentPane` 传到各编辑器。库名经 `LibraryDataProvider.visitLibrary` 等待目标库就绪再清除筛选，目录通过 `showItemInFolder` 定位下一级。日记只显示养成、日记和日期。面包屑保留标签，返回箭头关闭标签并恢复所属收藏集。
- 笔记、日记和白板在工具栏副标题共用 `SaveStatus`。写入结果与 dirty 分开，写入期间再编辑，旧写入成功后仍显示未保存。
- 新增模块/文档类型时，给自己的作用域注册贡献；缺省时 `AppToolbar` 使用 `fallback`。

## 工作区

状态类型在 `src/lib/workspace/types.ts`：

- `DocTab` = note（`vaultPath` + 绝对 `path` + 可选 `origin: "diary"`）| pdf（`repoPath` + 相对 `relPath`）| canvas（`vaultPath` + 绝对 `path`）。
- doc id：`note::<normalizePath>`、`pdf::<repo>::<rel>`、`canvas::<normalizePath>`；同一文档只保留一个标签。
- `WorkspaceState`：`module`、`tabs`、`activeId`、`split`、`library`、`hydrated`、`diaryVaultPath`。`diaryVaultPath` 是**非持久化**的当前日记存储根：`hydrate` 从 `diary:vault-state` 读取，运行中由 `diary:vault-changed` 协调器更新；用于判断“哪些标签属于日记”。

关键行为：

- `openDoc` 去重后追加/替换；分屏存在时，若文档不在任一窗格，则替换聚焦窗格。
- `activateDoc` 在分屏中会同步 `focused`；关闭窗格内文档会拆掉分屏并把幸存者设为激活。
- 日记标签按**绝对路径**判定：`tab.kind === "note"` 且 `tab.path` 位于当前 `diaryVaultPath` 内，或带 `origin: "diary"`。不只看 `origin`，因为 wikilink/深链/旧 workspace 会产生无 origin 的同库标签。日记标签：编辑器的返回按钮显示「返回日记」，关闭标签并回到日记归档页；`DocumentWorkspace` 焦点同步 effect 跳过 `setLibrary`，资料库侧栏不激活，工作区侧栏继续显示 `GrowthSidebar`（`App` 传 `sidebarActive`）。普通笔记标签仍选中资料库。`origin` 随 `workspace_v1` 持久化；关闭当前标签优先保留另一窗格，其次按会话最近使用顺序回退，无记录时选相邻标签。关闭最后一个活动文档回所属模块，后台关闭不切页。归档里今天的条目切回「今天」页，不新开标签。
- `hydrate(vaults, resume)`：
  1. 读取 `workspace_v1`、`restore_note_tabs` 与 `diary:vault-state`；
  2. 合并旧版 `note_tabs_<vault>` / `pdf_tabs_<repo>`；
  3. 用当前笔记/PDF/白板列表校验标题与存在性，删掉找不到文件的标签；日记标签不查笔记索引，按绝对路径位于日记根 + 文件名去 `.md` 推导标题并标记 `origin: "diary"`，只有日记“存在 + 私密 + 未锁定”时恢复，锁定/缺失/未私密一律丢弃；
  4. 校验上次 `library` 仍指向存在的笔记库（日记路径不是笔记库，回退到第一个笔记库/资源库）；
  5. 把标签与库写回状态，标记 `hydrated`；`resume=false`（冷启动）时固定 `module = "growth"`、`activeId = null`、`split = null`，所以每次都落在养成-能力总览；
  6. `resume=true`（主进程重建窗口时 URL 带 `?restore-workspace=1`）时按 `workspace_v1` 恢复 `module` / `activeId` / `split`；`activeId` 为 `null` 表示用户当时在模块页，保持模块页而不是回退到第一个标签，也不恢复被模块页遮住的分屏。
- hydration 前由深链打开的文档在两种模式下都优先；已有窗口的托盘恢复、第二实例和 `app:activate` 只 `show()`，不重新 hydrate，现场原样保留。
- 持久化：`hydrated` 后 150ms 去抖写 `workspace_v1`；切换库/标签/分屏/模块都会触发。`diaryVaultPath` 不写入。
- `diary:vault-changed` 由 `App` 唯一协调：更新 `diaryVaultPath` → `closeVaultDocs(previousPath)`（按标签 `path` 位于旧根内也关闭）→ 清 `diaryCache` → `settings.refresh()` → 派发 `vaults-changed`。
- 激活文档会把 `library` 切到它所属的库；用户手动切换库后，直到下次激活文档才覆盖。日记标签例外，不改变资料库选择。
- `DocumentWorkspace` 维护分屏比例（默认 50%，最小 25%），拖动时直接改 DOM 宽度，不 setState 每一帧；模块页隐藏工作区但不卸载，阅读位置/缩放得以保留。
- 分屏标签标出左右，当前窗格顶部显示强调线。鼠标与窗格内键盘焦点同步 `focused`，忽略 portal。侧栏与分屏共用 `resizeSeparator`，聚焦分隔条后支持左右键、Home / End，双击恢复默认宽度。

## 资料库数据

`LibraryDataProvider` 聚合四种来源：

- `note`：`useNoteLibrary(vaultPath)` + `useCollections`；
- `pdf`：`usePdfDocuments` + `usePdfCollections`；
- `canvas`：`useCanvasLibrary` + `useCanvasGroups`；
- `resources`：`useResourceLibrary`（全局单例，无路径；标签作分组）。

它额外维护：

- 切到 PDF/网页资源时保留上一个笔记库路径，切回来不用重扫；
- 白板视图切换时写 `last_coll_<vault> = "__canvas__"`；
- PDF 库路径与当前 `library` 不一致时纠正；
- 资源搜索词、卡片折叠状态只在内存中跨来源保留；选中收藏集持久化到 `last_resource_coll`。

`LibraryView` 按 `library.kind` 渲染 `NoteLibraryContent` / `CanvasLibraryContent` / `PdfLibraryContent` / `ResourcesLibraryContent`，侧栏统一由 `LibrarySidebar` 提供；资源模式下侧栏「收藏集」分区由 `ResourceCollectionList` 渲染，工作区侧栏（`DocumentSidebar`）自动获得同一入口。侧栏顶部依次列出笔记库（`vault_paths`，不含日记存储）、PDF 库和网页资源库。下方以当前库名为标题，展示对应的内容与收藏集导航。

### 资料库共用层

三类仓库的数据源保持独立，但分组相关的展示与交互共用一层：

- `libraryGroups.ts`：把笔记收藏集、PDF 收藏集、网页资源收藏集适配成 `LibraryGroup { id, name, color, count, source }`；`GroupNavRow` / 分组卡 / 拖拽预览只消费这个视图模型。
- `librarySources.ts`：来源的标签、图标、分组标题、全部行文案等静态元数据；侧栏不再散落 `kind` 分支文案。
- `CollectionSection`：侧栏收藏集列表的可折叠/空态外壳，笔记、PDF、资源三处共用。
- `GroupNavRow`：侧栏分组行的唯一实现（彩色圆点、计数、选中、右键菜单、拖拽把手、拖放高亮）；`CollectionNavRow` 和资源收藏集都复用它。
- `SectionCard`：笔记/白板分组卡与资源分组卡共用的卡片外壳（头部、chevron、tint、计数、折叠、拖拽/右键透传）。
- `CollectionDialogs`：收藏集的重命名与删除对话框；`useNotePdfDialogs` 统一笔记/PDF 的选中、删除撤销与 toast，`LibraryView`、`DocumentSidebar`、`ResourceCollectionList` 共用。
- `useLibraryDnd` + `LibraryDragOverlay`：vault 排序、收藏集排序、笔记/PDF 拖入收藏集、拖拽浮层的唯一状态机；两个侧栏宿主只挂载一次。拖入收藏集是**移动**语义（单归属）。
- `LibraryTitle` / `SearchLimitHint`：工具栏标题与搜索上限提示的共用展示。
- `lib/librarySelection.ts`：分组选择记忆的 key 构造与读写；笔记/PDF 保持旧 key，资源收藏集用 `last_resource_coll`。

新增来源时：优先在 `librarySources.ts` 注册元数据、在 `libraryGroups.ts` 加适配器，再接内容组件；不要复制一套侧栏行/对话框/拖拽状态机。

## 异步与交互模式

- **三态列表**：首载无数据 → `Skeleton` / `SkeletonRows`；已加载为空 → `EmptyState`；刷新时保留旧数据，不闪空。
- **暖切换**：`useNoteLibrary` 在切库时保留旧库数据（可带 150ms 延迟提示），新数据到达再替换；异步响应必须用请求序号/库路径校验，避免旧响应覆盖新库。
- **写操作失败**：必须 `useToast()(msg, "error")`；可撤销操作使用 toast `action`（约 5 秒）。
- **右键菜单**：`useContextMenu()` + `MenuItem[]`；不要自己写浮层定位。
- **拖拽**：统一 dnd-kit；同列表排序用 `SortableList`（`direction` 纵向 / 横向），跨区用 `DndContext` + `SortableContext`；点击与拖拽共存用 `useDragClickGuard`。标签栏与图片画廊共用它，标签只保留激活态、关闭 / 中键 / 右键与 chrome 样式。
- **深链**：`window.dispatchEvent(new CustomEvent("workspace:open-note", { detail }))`；`App` 在库列表就绪前后都能处理。
- **错误边界**：`App` 外层 `ErrorBoundary`；模块级错误不要静默吞掉。

## 常见改动点

| 要改什么 | 先看 |
|---|---|
| 顶部导航/模块切换 | `src/App.tsx`、`src/lib/workspace/types.ts` 的 `ModuleId` |
| 标签栏/标签菜单 | `src/components/TabStrip.tsx`、`App.tsx` 的 `handleTabContextMenu` |
| 分屏行为 | `WorkspaceProvider` 的 `openInSplit`/`closeSplit`、`DocumentWorkspace` |
| 工作区恢复 | `WorkspaceProvider.hydrate` 与 `PersistedWorkspace` |
| 侧栏槽位 | `src/components/AppSidebarSlot.tsx` |
| 工具栏 | `src/components/toolbar/ToolbarProvider.tsx`、`AppToolbar.tsx` |
| 资料库模式 | `src/components/library/LibraryDataProvider.tsx`、`LibraryView.tsx` |
| 资料库分组行/卡片/对话框 | `LibraryGroup` 适配器、`GroupNavRow`、`SectionCard`、`CollectionDialogs` |
| 资料库拖拽 | `useLibraryDnd`、`LibraryDragOverlay` |
| 分组选择记忆 | `src/lib/librarySelection.ts` |

## 验证

- 自动：`npm run verify`。
- 手测：切模块再切回文档，编辑/滚动/PDF 页是否保留；打开/关闭/重排标签；分屏左右聚焦与替换；重启恢复标签/分屏/当前库；找不到文件的标签被丢弃；深链打开笔记；窄窗口下侧栏折叠。
- 日记：从归档打开/恢复日记标签时侧栏是养成导航且资料库选择不变；wikilink/深链产生的无 origin 日记标签返回「日记」；切到普通笔记标签资料库侧栏回来；更换/移除日记存储后旧标签关闭、`diaryCache` 清理；冷启动锁定不恢复日记标签。
