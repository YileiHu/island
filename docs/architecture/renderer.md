# 渲染层

资料库以 [v5 说明](features.md#资料库-v5) 为准。异常页由 `useCatalog` 管理，按来源分栏，总览下钻后分页。收藏集与分组的读取和写入统一经 `useCatalogOrganization`（`library:summary` / `library:list` / `library:command`），各 hook 只维护自己的命令修订基线。白板收藏选择同步工作区导航。

> 入口：`src/main.tsx`、`src/App.tsx`。视觉组件规范见 [UI kit](../guides/ui-kit.md)。
>
> **目录**：Provider 链 · App 外壳 · 覆盖层 · 全局侧栏 · 工具栏 · 工作区 · 资料库数据 · 异步与交互模式 · 常见改动点 · 验证

## 对象关系

统一从「属性」进入。公共资源和已有任务可切换基本信息与对象关系，能力、挑战、作品和赛季只显示对象关系。共用 `ObjectRelationsPanel`，按来源分组，行内显示原文字段、行号或白板节点 ID。单击打开，右键可分屏、查看对方关系；只有「相关对象」里的手动关系能右键解除。正文引用仍回原文编辑。窗口内的加号复用 `ObjectPicker`，支持搜索及粘贴对象链接。

挑战「参考资料」用 `RelatedCard` 合并手动关联和正文引用的笔记、PDF、白板和媒体，按对象去重。与窗口共用 `useObjectRelations` 和关系行，停放时卸载，权限变化时重置。

## Provider 链

启动页负责新建或打开数据目录。已登记目录失联时只能重试、重新定位同一数据集或退出。业务窗口读取语言及库根后再挂载。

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
  └ ObjectProvider（全局搜索、业务弹窗、对象关系）
    └ LibraryDragScope（常驻导航、顶栏、工具栏、模块页、工作区）
```

- `SettingsProvider` 启动时 `getAllSettings()` 一次性载入并解码；`set()` 立即更新内存、异步写回，失败不回滚（下次编辑重试）。
- `VaultLockProvider` 轮询/订阅私密仓库状态，维护锁定态与解锁请求队列，并托管唯一的 `UnlockVaultModal`；锁定事件会让 `App` 关闭该库标签。资料库与日记的锁定页共用 `VaultLockedEmptyState`（锁定占位 → 共享解锁弹窗），仓库名一律取注册的显示名，不用目录名。
- `WorkspaceProvider` 负责标签/分屏/当前模块/资料库的单一状态源；`workspace_v3` 保存完整现场（标签、激活文档、分屏、模块、资料库），冷启动取非系统标签、资料库与分屏比例，托盘重建窗口时取全部。
- `LibraryDataProvider` 只在 `App` 内，聚合笔记库、PDF 库、白板库数据；不要把它的 hook 挪到 Provider 链更外层。

## App 外壳

外壳和主区共用[主题色板](../design/theme-authoring.md)。`buildVariant` 先生成主区色板，再合并可选的外壳覆盖。`src/index.css` 统一计算标签底板、当前标签与工具栏、侧栏渐变。区域间的明度关系由主题层维护，页面组件只使用语义颜色。

```
<LibraryDragScope>
  <AppSidebar header={折叠按钮 + 品牌} section={当前业务分区或 null} />
  <header class="app-header">
    TabStrip（文档标签 + 主题快捷菜单 + 设置 + 窗口按钮）
  </header>
  <AppToolbar />
  <main class="app-main">
    模块页 ×2（growth / library，常驻，按 module 切换可见性）
    DocumentWorkspace（工作区激活时可见）
  </main>
</LibraryDragScope>
```

- 主窗口等到 `ready-to-show` 再显示。Vite 将 `SplashScreen` 和动画样式预渲染进 `index.html`，在 React 根节点外显示。主窗口和托盘菜单从 preload 继承原生窗口的主题和明暗模式，React 首次渲染直接使用该配色。启动页读取 ui_lang，工作区提交 `hydrated` 后淡出，恢复失败时也会移除。托盘唤回已有窗口时不重播。
- `IslandHorizon` 只出现在启动页与全局侧栏的剩余空间。插画从当前主题取色，不参与交互。
- 模块、文档和弹窗等待用 `TideLoader`。与 Showcase 共用 `Tide` 和 `useTidePhase`，150 ms 显示波纹、500 ms 显示操作说明、3 秒与 8 秒更新提示，实际加载完成即卸载。`useDelayedLoading` 复用首档 150 ms，供资料库和养成首载骨架屏使用。笔记库和 PDF 库已有内容时，后台扫描只展示延迟出现的 `RefreshBar`，旧数据保持可见。
- [动效规范与手测](../guides/motion.md)。Vite 内联 motionBoot，SettingsProvider 同步 motion 设置，主窗口、托盘菜单、Showcase 共用 data-motion。CSS 与 Tailwind 经 PostCSS 读取同一偏好，JS 通过 motion.ts 与 useReducedMotion 读取。
- src/styles/motion.css 定义时长、缓动和 motion-*。useViewTransition 管模块与主题快照，animateViewEntrance 管局部切换。useAnimatedMount 退场默认 press，Collapse 可按 base 收起后卸载。短列表用 FlipList，跨组任务由同一个 useFlip 计算位移。虚拟列表用 useListOrderMotion 处理同组排序，拖拽位移归 dnd-kit 管理。

- 有激活文档时显示工作区，侧栏标明所属模块（日记和养成详情归养成，其他文件归资料库，系统标签不选中一级模块），顶栏标明当前标签；没有文档激活时显示当前模块。
- 默认进入养成「今天」。聚焦日记、养成详情或普通文件只更新对应入口的选中状态，系统页清除业务高亮，保留树的展开状态和滚动位置。
- `paneStyle(active, viewTransitionName?)` 用 `position:absolute` + `visibility:hidden` + `opacity:0` + `pointer-events:none` 隐藏非活动页；`opacity:0` 让带 transition/transform 的卡片层彻底退出合成，避免切换时残留一帧。**不要改成条件渲染**，否则编辑器/PDF/画布状态会丢；每个 pane 固定 `key`，防止插入模块时 React 复用错 DOM。激活时附加的 `viewTransitionName` 只给当前窗格。
- 当前工具栏作用域：`module:<id>` 或 `doc:single` / `doc:<focusedSide>`。

## 全局搜索

- [对象目录](../../src/lib/objects.ts) 与查找结果不保存打开函数。`lookup` 只给出身份、标题和可选位置。`openTarget` 在入口确认后按类型和 UID 复查最新目录，文件复用已核验结果。私密入口不记任务、赛季最近记录。
- `relationScope` 随锁定、换根及笔记库可见性变化。旧请求失效，选择器及引用预览重新取数。权限和文件身份由主进程校验。
- [预览](../../src/lib/objectPreviews.ts)按范围与 URI 合并在途解析，按范围、本机身份和路径合并笔记摘要。刷新清空在途表，完成即移除，旧请求不清新请求。
- 全局搜索按能力、挑战、作品、赛季、任务分类。recordCatalog 从共享 recordFields 生成快照，标题优先于摘要和正文，同一对象显示最佳字段片段并在内存保留其他字段命中。选择和插入仅匹配标题、摘要。
- 笔记、PDF、白板在专用标签编辑或阅读，能力、挑战、作品开详情标签。任务开表单，赛季定位视图。菜单和 DocumentWorkspace 拖放按 objectRegistry.split 限前六类，ObjectReferences 按 excerpt 选择摘要，赛季使用专用预览。打开仍校验可见性，搜索只定位到对象。
- 全局搜索、白板绑定和添加关联共用 `ObjectPickerModal`，与 `InsertModal` 内嵌的 `ObjectPicker` 使用相同查询，按权限变化重新挂载。引用场景禁用命令，空输入按最近优先浏览文件。编辑器固定文件类型，笔记限定当前库。白板仅绑定对象，排除当前画布。
- `App` 在页面之外组合 `useGrowthController` 和 `useFileViewSource`。`useObjectActions` 提供记录快照、任务、文件来源与打开动作。`ObjectPicker` 和 `DocumentPane` 不读取分区 Context。文件来源适配器负责核对当前根、查收藏集与同步改名，业务弹窗由 `GrowthContext` 连接。跨类型视图可直接复用 [objectViews](../../src/lib/objectViews.ts) 的纯查询，筛选不改写引用、归属或 UID。
- 能力领域与范围、编年史年月按当前窗格的历史项原位更新。赛季按 UID 定位。托盘重建读取可选的 `growthView`、`seasonUid`、`filters`，旧快照缺字段沿用默认值。滚动偏移与前进后退栈只在当前窗口保留，搜索词与日记内容不写入筛选。
- `useObjectActions` 统一解析、打开、复制和菜单。`useSplitMenu` 按分屏和权限过滤。笔记、PDF、媒体库共用 `collectionMenuItems`。搜索支持 URI 回车打开。媒体仅显式选媒体库检索，用 GalleryViewer，不分屏、不记最近。`objectLinks.ts` 拖放用会话令牌，外部仅标题。正文及画布优先接收，文档窗格仅接收可分屏对象。

- 养成目录按 UID 建立，文件命中选中后才经 IPC 核验。分区名仅用于分组，系统设置和新建任务等命令独立执行。
- 能力、挑战、作品只按 UID 恢复，任务走弹窗，赛季选中对应视图。公共文件标签以 fileRef 核验，路径仅作查找提示及窗格 ID，改名后重映射分屏和活动标签。

- 主窗口顶栏、双击 Shift（可关闭）或可配置的 Ctrl+K 打开 `ObjectPickerModal`。Ctrl+F 保留给 CodeMirror 编辑器查找，主窗口不拦截。快捷键录制、组合键、输入法组词、其他模态和菜单期间不触发手势。
- 空查询复用工作区最近与关闭标签，文件经 `restoreVaultFiles` 复核。搜索词不落盘。Tab / Shift+Tab 切换类型，方向键选择，Enter 打开，Esc 关闭。输入 > 仅查操作和设置分类。笔记分类按需显示普通笔记库和全部 / 标题 / 正文选择，命中后读取对应库的收藏集与分组。
- 复用资料库和养成快照。60ms 后查询文件标题和路径，250ms 后补笔记正文。按类型分组，标题优先，路径去重，后到结果保留键盘选中项。
- 打开文件走工作区，赛季沿用养成的选中状态，任务打开属性。手测窄窗口、中英文输入、分屏、已关闭标签、私密库、快速改词和无结果。

## 覆盖层

- [材质分层](../design/surface-materials.md) 由 `transparency_effects` 与系统偏好共同控制。
- 主窗口和控件预览各挂一个 `TooltipLayer`。文档级委托选择最近的 `data-tooltip`，首次悬浮 500ms，连续切换和键盘聚焦 80ms。只在显示时测量和观察当前锚点，空闲无定时任务、全树观察或鼠标移动跟踪。浮层通过 portal 进入 body，滚动、点击、按键和失焦时关闭。图表沿用自己的即时数据提示。入口数量与原生提示回归由 `checkTooltips` 检查。

- 所有对话框（`Modal` 以及 `ConfirmDialog` / `PromptModal` / `RenameModal` / `DateField` 的二次封装）共用一个 **Modal 栈**：`src/lib/modalStack.ts`。
- `Modal` 默认垂直居中；`position="top"` 仅作为显式特例保留，不再靠调用方遗漏 `position` 决定位置。
- 普通 `Modal` 固定标题与页脚，高度随内容（最大 `100vh - 48px`）。正文滚动区由 Modal 提供隐藏滚动条和上下渐隐，内部列表用普通滚动条。详情导航见[养成](growth.md)。
- `Modal variant="media"` 是自绘媒体舞台（目前只有 `ImageViewer` 用）：面板 `p-0`、四边 48px、正文 `overflow-hidden` 且不挂 `ScrollFade`；标题只保留为无障碍名称（`sr-only`），关闭按钮浮在右上角，把整块面板让给画面；`size` / `position` 被忽略。它仍是 Modal 栈成员，Esc / 层级 / 焦点陷阱不变，因此图片查看器叠在作品详情页上时 Esc 只关查看器。
- `ImageViewer`（`src/components/ImageViewer.tsx`）是共享图片查看器：滚轮缩放（触控板捏合即 `ctrl+wheel`，同一条路径）、拖动平移、双击切换缩放、`+/-/0`、方向键（适应时切图、放大时平移）、多图上一张/下一张 + `1/N` 计数。滚轮必须用原生 `addEventListener("wheel", …, { passive: false })`，React 的 `onWheel` 是 passive。它只接收现成的 `src` / `alt`，不解析路径（`growthCoverUrl`、`vault-file://` 由调用方给）。
- 栈保证：Esc 只关最上层；下层 `inert` / `aria-hidden`；容器 z-index 为 `50 + 栈深`。
- 叠层时保留下层遮罩，上层遮罩照常 `motion-overlay` / `motion-exit` 淡入淡出：背景从一层约 60% 平滑压到两层约 84%（三层更暗），用更暗的背景换过渡，不会先亮再暗。
- 菜单、右键菜单、TagInput 下拉、拖拽预览、Toast 不进入 Modal 栈：它们是轻层，固定在 `menu` / `context` / `toast` 等更高 z-index；菜单用 capture 阶段先消费 Esc。
- 需要叠加弹窗时直接渲染 `Modal` 即可，层级、Esc 与焦点由栈处理；不要在弹窗里再手写 document 级 Esc 监听。是否在打开子流程时关闭父弹窗由具体业务流程决定，不要为了规避层级 bug 而关闭。

## 全局侧栏

- 右键只标出目标，菜单键和 Shift+F10 从焦点行打开。分区与底部空白通过 sidebarState 广播展开、折叠及宽度重置。库的「设置」直达数据管理对应区块。
- 跨库命令先核对预览目标，再由 LibraryDataProvider 在 showModule 过渡回调内同步提交来源与命令。仅本次导航且库与收藏集匹配时执行，切换目标或锁定后丢弃。预览行复用 GroupNavRow，不注册拖放。

- App 直接挂载一个全高 `AppSidebar`，与右侧内容列并排。CollapsibleSidebar 内的固定标题和导航共享背景、宽度及贯穿全高的 ResizeHandle。标题允许拖动窗口，按钮和调宽区域排除拖动。顶栏的更新公告按钮紧邻设置按钮，未读点只显示在公告按钮上，聚焦公告标签后用 localStorage 的 `ui_seen_changelog` 记录已读版本。
- GrowthSidebar 与 LibrarySidebar 共用一棵常驻树。两个 SidebarSection 独立折叠，localStorage 的 ui_sidebar_collapsed_growth / ui_sidebar_collapsed_library 记忆状态。分区折叠时内容保持挂载并置为 inert。LibraryDragScope 让侧栏和资料库正文共用拖拽上下文，收藏集弹窗由 LibrarySidebar 管理。
- 养成和仓库共用滚动区，分区标题吸顶，IslandHorizon 填充底部余量。方向键在可见节点间移动或切换展开，Home / End 跳首尾，Enter 激活。各库用 ui_sidebar_open_ 前缀独立记忆展开状态，箭头只折叠，名称进入上次列表，白板没有子项，锁定库解锁成功后才切换。
- 聚焦的文档决定侧栏定位，隐藏的子项由最近可见祖先标示。标签切换不覆盖收藏集选择或折叠偏好。非当前笔记库按需用 loadNoteCollections 读取目录。点击子项时 pendingVisit 立即定位预览行，目标库就绪后校验并应用收藏集 ID。预览行与可编辑行共用 data-nav-row，避免重复滚动或播放选中动效。只有已加载且归属匹配的笔记库提供编辑和拖放。
- 侧栏折叠状态在 `src/lib/sidebarState.ts`（`useSyncExternalStore` + localStorage），各模块与文档侧栏共用 `CollapsibleSidebar`，收起后通过 `inert` 退出键盘导航。
- `SidebarNavigation` 只是同组 `NavItem` 的容器，当前行凭 `aria-current="page"` 由行内 `[data-nav-highlight]` 单层绘制渐变底、内描边与左侧强调条，切换时整层淡入淡出（进 150ms ease-out、出 120ms ease-in），悬停/聚焦同层减弱，`:focus-visible` 用内缩描边即时出现，不再有浮动选中底板。仅仓库处于活动状态时强调所属来源，切至养成后保留仓库选择但取消强调。
- 侧栏滚动定位走 `AppSidebar` 的 `revealRow`：行须完整落在吸顶分区标题（28px）下方 8px 至视口底 8px 的安全区内，否则滚动最小距离；分区标题 sticky 可见时不滚动。键盘导航与自动跟随当前项共用它，不用 `scrollIntoView({ block: "nearest" })`（部分可见时它不滚动）。

## 工具栏

- 主工具栏高 44px，单行居中。后退、前进与标题区相隔 12px。标题、状态之后依次为搜索、选择器、内容操作、窗格操作、更多、常驻主操作或模式。组间 8px，组内用 `ToolbarGroup` 保持 4px。禁用竖线和页面自行叠加外边距。溢出菜单沿用组内间距和顺序。
- 同操作同图标。复用 `ToolbarControls` 中的 `ToolbarCreateButton`（Plus）、`ToolbarEditButton`（Pencil）、`ToolbarSplitButton`（Columns3）。关闭用 X，打开文件夹用 FolderOpen，锁定用 Lock，校准用 Gauge，结算用 Flag，PDF 双页用 Columns2，分组管理复用 `LibraryGroupActions`。普通图标按钮用 ghost / icon-sm，图标 16px，操作名通过 Button title 提供提示和无障碍名称。

- `ToolbarProvider` 是一个小型外部 store：`useToolbarContribution(key, contribution)` 注册，`AppToolbar` 按当前 `scopeKey` 读取。
- `contribution` 支持 `title` / `subtitle` / `tabs` / `search` / `controls` / `actions` / `trailing`。调用方用 `useMemo` 保持对象引用稳定。
- `tabs` 放常驻切换器。资料库通过 `search` 提供筛选值和回调，`AppToolbar` 统一显示漏斗，点击展开，Esc 或关闭按钮清空并收起。四库搜索仅全库显示（笔记另排除私密库），进收藏集隐藏并清空。白板按名称筛选期间禁用拖拽，避免用筛选后的下标改变完整分组。`trailing` 固定在最右侧，保留主操作及当前模式：笔记/白板的「新建」、PDF/媒体库的导入统一用 `ToolbarCreateButton`，媒体库类型筛选并列其后。标题过长截断，悬停显示名称和路径。搜索框保留输入焦点，排序等次要控件用 `controls`；分组管理统一用 `LibraryGroupActions`。宽度不足时先把能腾出空间的 `actions` 放进「…」，再考虑 `controls`。
- 文档打开时侧栏树标出所属位置，当前页签与工具栏共用背景。展开时库入口用 `NavItem parentActive`，选中底跟随「全部」或当前收藏集。收起、锁定或进入白板时高亮库入口。快捷键提示用 `shortcutTitle`，可配置组合键从当前设置读取。
- 工作区、收藏集与设置复用 `Breadcrumbs`。文档标题由 `DocumentPane` 传到各编辑器。库名经 `LibraryDataProvider.visitLibrary` 等待目标库就绪再清除筛选，中间层显示所属收藏集（白板显示分组），无归属则省略。点击进入收藏集或展开并滚动到白板分组；物理路径仅用于悬停提示，标签右键可定位文件。标题图标与侧栏共用 growthViewMeta 和 librarySources。日记从「日记」起步，能力从「能力」起步，挑战和关联作品在「赛季」下显示可点击的具体赛季。共用工具栏在面包屑左侧提供后退和前进。两者与面包屑都保留标签。
- 笔记、日记和白板在工具栏副标题共用 `SaveStatus`。写入结果与 dirty 分开，写入期间再编辑，旧写入成功后仍显示未保存。
- 新增模块/文档类型时，给自己的作用域注册贡献；缺省时 `AppToolbar` 使用 `fallback`。

## 工作区

状态类型在 `src/lib/workspace/types.ts`：

- `WorkspaceTab` 包含 `SystemTab`（设置、更新公告）、`GrowthTab` 和三种 `FileTab`：note（`vaultPath` + 绝对 `path` + 可选 `origin: "diary"`）| pdf（`repoPath` + 相对 `relPath`）| canvas（`vaultPath` + 绝对 `path`）。
- doc id：`note::<normalizePath>`、`pdf::<repo>::<rel>`、`canvas::<normalizePath>`；同一文档只保留一个标签。
- 日记根在启动时确定。手动移动整个数据目录前先退出应用，重启后重新定位。

扩展与生命周期：

- 新类型在 `types.ts` 声明身份和构造函数，`tabRegistry.ts` 登记图标、归属、更新、序列化、启动恢复、关闭后重新校验（`reopen`）和可选的仓库归属判断，`App` 传给 `DocumentWorkspace` 的 `tabPanes` 选择内容组件。无路径对象独立于 `FileTab`；仅会话标签的 `serialize` 返回 null。未知类型恢复时丢弃。
- 系统页用 `makeSystemTab(page)` 打开，每页一个 `system::<page>`，标题和图标由 `SYSTEM_PAGES` 提供。设置窗格宽度达到 760px 时显示页内目录，较窄时用工具栏分类选择器。公告在工具栏选择版本。`keepMounted` 保留已打开页面，切换标签时维持设置分类、公告展开与阅读位置。最后一个系统标签关闭时回到原模块。快照只记页标识，托盘重建可恢复 settings 和 changelog，冷启动过滤这两页。
- 养成详情的 ID 是 `growth::<detailKind>::<uid>`。`ObjectProvider` 常驻记录控制器与弹窗，`GrowthPane` 按窗格注册工具栏。恢复先校验元数据，成功读取快照后按类型与 UID 核对身份，旧标签兼容整数 ID 与创建时间。更新标题或移除失效标签，加载失败保留重试入口。挑战和作品草稿仅存内存，关闭或级联删除前确认放弃。
- 每个打开的 ID 拥有一个 `TabSession`。窗格按标签 ID 挂载，切换左右或单栏不会重建编辑器。未声明 `keepMounted` 的干净后台标签释放组件，`createSessionSlot` 为每种内容保存轻量状态（笔记模式、选区和滚动位置，白板选择和详情展开）；PDF 沿用阅读进度。关闭或失效后释放，临时状态不写入工作区快照。
- 写入者通过 `useTabGuard` 提供实时待保存检查、修订号和关闭前保存操作。待保存标签显示圆点，在后台保留编辑器并隔离工具栏。单关、批量关与退出共用 `useTabLifecycle`；保存失败统一确认放弃，存在冲突时回到对应标签。确认后重新检查会话身份与修订，取消不会移除任何目标。资料库改名前 `flushTab`，删除成功和锁库才直接 `invalidateDocs`。
- 手测切换单栏和分屏后光标与阅读位置、输入后立刻切页和批量关闭、保存失败取消、锁库清理、托盘退出和旧快照恢复。

关键行为：

- `openDoc` 去重后追加/替换；分屏存在时，若文档不在任一窗格，则替换聚焦窗格。
- `openDoc(tab, "other")` 与标签菜单共用 `navigation.place`，保留焦点窗格，在另一侧打开。单栏时以当前或最近的其他标签配对，已有目标需要换边时交换窗格。列表使用 `useSplitMenu`。标签拖入正文左右各 25% 的区域可指定侧，预览与实际分屏同宽；中部取消、标签栏内排序。
- `navigation.ts` 的 Runtime 维护窗口内最近使用顺序、每窗格最多 100 条访问记录（打开的标签、资料库来源、笔记/PDF 收藏集、养成子页和具体赛季）和最近 30 个主动关闭的标签。Ctrl+Tab / Ctrl+Shift+Tab 在按住修饰键期间固定顺序；工具栏箭头、Alt+← / → 或鼠标侧键只导航焦点窗格，跳过另一侧显示的标签。回退后新访问会截断前进记录。收藏集按库路径和 ID 恢复，待目标库就绪后由 `resolvePage` 原位补齐当前条目（仅替换游标处同类页，不追加访问、不清空前进记录），失效时回全部；赛季未落定或失效时同样原位回退，不截断前进记录。临时筛选、排序与同页白板分组不单独入栈。usePageScroll 在窗口内记忆最近 100 个笔记、PDF 与赛季列表的滚动位置。Ctrl+Shift+T 按原位置恢复，先校验可访问性与身份，不恢复已放弃的草稿。锁库、删除和移除仓库清理对应记录。键位在设置中可改。
- `activateDoc` 在分屏中会同步 `focused`；关闭窗格内文档会拆掉分屏并把幸存者设为激活。
- 日记标签按**绝对路径**判定：`tab.kind === "note"` 且 `tab.path` 位于当前 `diaryVaultPath` 内，或带 `origin: "diary"`。不只看 `origin`：笔记链接/深链/旧 workspace 会产生无 origin 同库标签。日记标签：点击日记面包屑回到日记归档页；`DocumentWorkspace` 焦点同步 effect 跳过 `setLibrary`，保留仓库选择并高亮「日记」。普通笔记标签仍选中资料库。`origin` 随 `workspace_v3` 持久化；关闭当前标签优先保留另一窗格，其次按会话最近使用回退，无记录选相邻标签。关闭最后一个活动文档回所属模块，后台关闭不切页。归档里今天的条目切回「今天」页，不新开标签。
- `documentPreload.ts` 在资料库条目悬停 110ms 后预加载对应组件，同时最多一个预读任务。普通笔记和白板通过主进程预读至多 4 MiB 的文件，私密库和日记只加载组件。主动打开不排队。
- `loadTiming.ts` 向本地 User Timing 写入 `island:` 开头的阶段耗时，不含路径和标题。可在开发者工具 Performance 中查看工作区恢复、资料库摘要、笔记读取与预览、编辑器创建、白板读取解析、PDF 打开与首次页面绘制。阶段耗时不等同于点击到首屏的总时长。
- `hydrate(vaults, resume)`：
  1. 读取 workspace_v3，用文件 URI、日记日期、养成 UID 和库 ID 恢复标签。
  2. 缺少快照时从空标签开始。
  3. 后台扫描普通库。文件验证身份，跳过失效标签和锁定日记。
  4. 上次 `library` 失效或指向日记时回退到首个笔记库、PDF 或白板库；
  5. 把标签与库写回状态，标记 `hydrated`；`resume=false`（冷启动）时固定 `module = "growth"`、`activeId = null`、`split = null`，所以每次都落在养成的今天页；
  6. `resume=true`（主进程重建窗口时 URL 带 `?restore-workspace=1`）时按快照恢复 `module` / `activeId` / `split`；`activeId` 为 `null` 表示用户当时在模块页，保持模块页而不是回退到第一个标签，也不恢复被模块页遮住的分屏。
- hydration 前由深链打开的文档在两种模式下都优先；已有窗口的托盘恢复、第二实例和 `app:activate` 只 `show()`，不重新 hydrate，现场原样保留。
- 持久化：`hydrated` 后 150ms 去抖写快照；切换库/标签/分屏/模块都会触发。`diaryVaultPath` 不写入。
- 激活文档会把 `library` 切到它所属的库；用户手动切换库后，直到下次激活文档才覆盖。日记和养成详情不改变资料库选择。
- `WorkspaceProvider` 在 `workspace_v3.splitRatio` 记忆左栏占比（默认 50%，范围 25%–75%），`DocumentWorkspace` 在拖动结束或键盘调整时提交，拖动时直接改 DOM 宽度，不 setState 每一帧；模块页隐藏工作区但不卸载，阅读位置/缩放得以保留。
- 分屏标签标出左右，当前窗格顶部显示强调线。鼠标与窗格内键盘焦点同步 `focused`，忽略 portal。侧栏与分屏共用 `ResizeHandle` 和 `resizeSeparator`，按像素或百分比预览，拖动结束后提交，聚焦分隔条后支持左右键、Home / End，双击恢复默认宽度。

## 文档视口

- PDF 的 `useVirtualizer` 只挂载可见行及上下各两行。双页以同行较高的一页为准，未知尺寸按首页比例估算。缩放、分屏改宽和单双页切换后重新测量，按页码换算行号调用 `scrollToIndex`，目录和进度恢复也走同一路径。`PdfPage` 接近视口才绘制，卸载时取消任务并清空 Canvas。
- 阅读正文与编辑态图片卡共用 `src/lib/noteImage.ts`。本地 PNG/JPEG 在距视口 800px 时开始加载，最多同时处理两张。普通库静态大图按显示宽度和屏幕像素比缩小，预览宽度上限 2048px。离屏释放对象 URL，按原比例占位。最多保留 16 张不超过 512 KiB 的压缩缩略图，卸载时清除。私密图片、动图和超过 16 MiB 的源文件沿用原图加载，查看器始终读取原图。
- 手测 PDF 混合横竖页、奇数尾页、快速拖动、跳转未挂载页、分屏恢复进度，以及多图笔记滚动、修改图片宽度、点击看原图、切换模式和锁库。

## 资料库数据

`LibraryDataProvider` 聚合三种来源：

- `note`：`useNoteLibrary(vaultPath, vaults, requestedId, catalog)` + `useCollections`（经 `useCatalogOrganization`）；
- `pdf`：`usePdfDocuments` + `usePdfCollections`（经 `useCatalogOrganization`）；
- `canvas`：`useCanvasLibrary` + `useCanvasGroups`（只读 catalog 归属）；

它额外维护：

- 切到 PDF/白板/媒体库时保留上一个笔记库路径，切回来不用重扫；
- PDF 库路径与当前 `library` 不一致时纠正；

媒体库、PDF 与白板共用侧栏分支和收藏集导航，`LibraryView` 按需挂载[媒体库](features.md#外置媒体库浏览)。白板顶层收藏集走同一分支（含「全部白板」、排序、拖放与右键新建白板），白板二级分组仅在内容区显示。

### 资料库共用层

三类仓库的数据源保持独立，但分组相关的展示与交互共用一层：

- `libraryGroups.ts`：把笔记收藏集、PDF 收藏集与白板目录节点适配成 `LibraryGroup { id, name, color, count, source }`；`GroupNavRow` / 分组卡 / 拖拽预览只消费这个视图模型。
- `librarySources.ts`：来源的标签、图标、分组标题、全部行文案等静态元数据；侧栏不再散落 `kind` 分支文案。
- `SidebarSectionHeading` 统一分区、库名和设置组标题。库名右侧提供新建收藏集入口。「全部」位于 `CollectionSection` 之前，不参与收藏集排序。笔记和 PDF 共用排序与空态。
- `GroupNavRow`：侧栏分组行的唯一实现（彩色圆点、计数、选中、右键菜单、拖拽把手、拖放高亮）；`CollectionNavRow` 复用它。
- `SectionCard` / `SectionHeading`：分组标题共用同一基线（44px 高、展示字体 `text-section font-semibold tracking-[0.04em]`、`text-caption tabular-nums text-tertiary` 计数、标题前 `icon-xs` 折叠按钮、长标题截断带 tooltip）；`SectionCard` 是笔记分组卡片外壳（头部、chevron、tint、计数、折叠、拖拽/右键），`SectionHeading` 用于 PDF/白板/媒体库月份/异常来源等页面流标题，`SECTION_HEADING_HEIGHT` / `SECTION_HEADING_SPACE` 供虚拟列表估算。
- 四库页面水平留白统一 `px-[clamp(16px,3%,44px)]`；网格首行 `pt-6`、列表 `pt-1`，默认 `pb-6`，底部浮层（缩放/多选）存在时 `pb-16`（媒体库窄屏 `pb-28`）。卡片封面 `rounded-control`，标题 `mt-3 px-1 text-body font-medium leading-[1.4]` 单行截断或两行 `line-clamp-2`，元信息 `mt-1 text-caption tabular-nums text-tertiary`。
- 右键菜单统一「导航、组织、属性、危险操作」顺序；「移动到收藏集」复用 `collectionMenuItems`，只列一级收藏集（分组归属走拖拽），「移出收藏集」只在收藏集内出现；文件定位只走属性面板（异常详情修复与无属性弹窗的日记条目例外）；进入系统回收站统一写「移入系统回收站」，仅取消归属写「仅移除归属」，确认复用 `ConfirmDialog`。
- `CollectionDialogs`：收藏集的重命名与删除对话框；`useNotePdfDialogs` 统一笔记/PDF 的选中、删除撤销与 toast，`LibraryView` 持有一份。
- `useLibraryDnd` + `LibraryDragOverlay`：vault 排序、收藏集排序、笔记/PDF/白板拖入收藏集与分组、拖拽浮层的唯一状态机；由 LibraryView 挂载一次，预览通过 portal 显示在正文之外。拖入收藏集是**移动**语义（单归属）。拖拽源统一降为 `opacity-40`，悬停高亮共用 `SelectionCheck.tsx` 的 `DROP_TARGET_CLASSES` / `DROP_TARGET_INSET_CLASSES`；筛选或搜索期间禁用会改变归属的拖拽，取消时清理浮层。
- `LibraryTitle` / `SearchLimitHint`：工具栏标题与搜索上限提示的共用展示。
- `IssueFilePlaceholder`：异常缩略图与文件卡片共用占位（图标 + 归一化类别标签，`showLabel` 供小图关闭），PDF 封面、白板缩略图解析失败也复用；紧凑表面按 `issueDisplayReason` 显示，详情保留细分原因。
- `lib/librarySelection.ts`：分组选择记忆的 key 构造与读写；笔记/PDF 保持旧 key。

新增来源时：优先在 `librarySources.ts` 注册元数据、在 `libraryGroups.ts` 加适配器，再接内容组件；不要复制一套侧栏行/对话框/拖拽状态机。

## 异步与交互模式

- `ContextMenu` 和 `SelectButton cascade` 通过 `MenuRows` 共用二级菜单。一级菜单分别按指针和触发器定位，二级菜单独立挂到 body，按父行位置翻转和限高。鼠标跨行切换延迟 150ms，点击或右方向键直接展开，左方向键回到父行。普通分组选择保留吸顶标题。

- **三态列表**：首载无数据 → `Skeleton` / `SkeletonRows`；已加载为空 → `EmptyState`；刷新时保留旧数据，不闪空。笔记、PDF、白板和媒体库已有内容时请求失败仍保留旧列表。页面级空态统一 `EmptyState size="module" fill`：32px `text-faint` 图标（错误态语义色）、`text-xl` 标题、`text-body` 说明、单个 `primary sm` 主操作（次操作 `soft`、链接 `ghost`）；文案对齐工具栏主按钮，`sm` 图标 14px；区块空态仍用 `size="card"`。
- **列表查询缓存**：跨筛选 / 分页 / 切换来源的列表用 `src/lib/useCachedQuery.ts`（`createQueryCache` + `useCachedQuery`）按查询键缓存、按范围保留最后一次结果；新键加载期间显示旧数据并标 `refreshing`，仅首次显示骨架；筛选变化不要用 `key` 重挂载视图，分页在视图内按筛选签名同步重置。`useCatalogRows` 遵循同一语义：`loading` 仅表示尚无任何视图，旧结果保留期间只标 `refreshing`。排序偏好记忆统一用 `src/lib/librarySort.ts` 的 `useSortPreference`（按库 + 收藏集，换字段取自然方向）。
- **笔记库切换**：侧栏与正文共用 [按库快照](features.md)。命中时直接选择目标收藏集，未命中才保留旧普通库的只读视图。切库与后台刷新分别使用 `useTidePhase` 延迟提示，二者互斥；按库隔离异步响应和写入。
- **写操作失败**：必须 `useToast()(msg, "error")`；可撤销操作使用 toast `action`（约 5 秒）。
- **右键菜单**：`useContextMenu()` + `MenuItem[]`；用 `menuGroups` 组合非空组，见[右键菜单规范](../guides/context-menus.md)。
- **拖拽**：统一 dnd-kit；同列表排序用 `SortableList`（`direction` 纵向 / 横向），跨区用 `DndContext` + `SortableContext`；点击与拖拽共存用 `useDragClickGuard`。标签栏与图片画廊共用它，标签只保留激活态、关闭 / 中键 / 右键与 chrome 样式。
- **键盘与焦点**：可打开卡片和列表行统一 Enter / Space 触发（忽略长按重复与输入法组合），焦点环用 `CARD_FOCUS_CLASSES` 或 `ItemRow` 内嵌焦点环，多选态用 `aria-pressed` 表达。
- **深链**：`window.dispatchEvent(new CustomEvent("workspace:open-note", { detail }))`；`App` 在库列表就绪前后都能处理。
- **错误边界**：`App` 外层 `ErrorBoundary`；模块级错误不要静默吞掉。

## 常见改动点

| 要改什么 | 先看 |
|---|---|
| 主导航/模块路由 | `src/App.tsx`、`src/lib/workspace/types.ts` 的 `ModuleId` |
| 标签栏/标签菜单 | `src/components/TabStrip.tsx`、`App.tsx` 的 `handleTabContextMenu` |
| 分屏行为 | `WorkspaceProvider` 的 `openInSplit`/`closeSplit`、`DocumentWorkspace` |
| 工作区恢复 | `WorkspaceProvider.hydrate` 与 `PersistedWorkspace` |
| 全局侧栏 | `src/components/AppSidebar.tsx` |
| 工具栏 | `src/components/toolbar/ToolbarProvider.tsx`、`AppToolbar.tsx` |
| 资料库模式 | `src/components/library/LibraryDataProvider.tsx`、`LibraryView.tsx` |
| 资料库分组行/卡片/对话框 | `LibraryGroup` 适配器、`GroupNavRow`、`SectionCard`、`CollectionDialogs` |
| 资料库拖拽 | `useLibraryDnd`、`LibraryDragOverlay` |
| 分组选择记忆 | `src/lib/librarySelection.ts` |

## 验证

- 自动：`npm run verify`。
- 手测：切模块再切回文档，编辑/滚动/PDF 页是否保留；打开/关闭/重排标签；分屏左右聚焦与替换；重启恢复标签/分屏/当前库；找不到文件的标签被丢弃；深链打开笔记；窄窗口下侧栏折叠。
- 日记：从归档打开/恢复日记标签时高亮「日记」且资料库选择不变；笔记链接/深链产生的无 origin 日记标签返回「日记」；切到普通笔记标签高亮对应仓库内容；日记锁定时清理 `diaryCache`；冷启动锁定不恢复日记标签。
