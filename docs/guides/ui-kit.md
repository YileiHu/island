# UI 组件与视觉规范

> 改 UI 前按需查本页、`docs/reference/ui-inventory.md` 和调用点。

## 复用与提取

- 优先复用，其次扩展，最后新建。禁止复制近似控件。
- 第二处出现就提取：逻辑/hook → `src/lib/`；跨模块视觉件 → `src/components/` 根目录；设置行/块 → `components/settings/controls.tsx`。模块内专用件放 `src/components/<module>/`，不要跨模块 import。
- 复用语义 token 和共用样式，`src/index.css` 不加一次性类。
- 新增/调整共享件：在本页补一行，跑 `npm run docs` 更新清单，再 `npm run verify`。

## 语义 token

- 表面：`base` / `surface` / `elevated` / `hover` / `tint` / `overlay`
- 文字：`primary` / `secondary` / `tertiary` / `muted` / `faint`
- 线：`line` / `strong`
- 状态：`accent` / `danger` / `success` / `warning` / `info`；前景 `on-accent` / `on-danger`
- [装饰与材质](../design/theme-authoring.md)仅由共享层消费 `--chrome-tint` 和 `--fx-blur`。
- 界面字号沿用 `meta` 11（紧凑徽章）、`caption` 12（日期与计数）、`control` 13（说明和紧凑控件）、`body` 14（列表与表单正文）、`section` 16（区块标题）。月份用 `text-lg` 18，详情标题用 `text-xl` 20，设置标题用 `text-2xl` 24，日记标题用 `text-3xl` 30。展示字沿用 `DisplayTitle`（养成标题与更新记录版本号）。
- 正文 400、标签 500、标题 600。日期、计数与进度加 `tabular-nums`。文字按基线，图标、按钮与徽章按中心对齐。阅读、编辑与界面共用 `--font-sans`，代码用 `--font-mono`。品牌、分区、弹窗和展示标题用 `--font-display`（Cinzel + 思源宋体），文件名保留界面字。
- 间距按 4px 步进。图标与文字相距 4–8px，关联控件相距 8–12px，区块内部留 12–16px，章节间留 24–32px。紧凑行高与点击热区沿用控件规格。资料库、养成总览、设置与更新记录的水平留白用 `clamp(16px,3%,44px)`，列表限宽 `max-w-6xl`，展示区限宽 `max-w-screen-2xl`，阅读区跟随正文宽度设置。
- 列表（正文，编辑与阅读共用）：`--md-list-indent`（22px 缩进步长兼 marker 槽宽）、`--md-list-gap`、`--md-list-dot-1/2/3`（5 / 4.5 / 3.5px）。marker 用 CSS 形状而非字体字符：无序实心 → 空心 → 小实心圆（`--accent-2`）；有序是正文同号的等宽数字（`--accent-2-text`、右对齐、1–99 两位），不加底块；todo 13px 方框、`radius 2px`，勾选填 `--accent`，勾用 SVG mask 居中、文字转 `--c-muted`
- 圆角：`chip` / `control` / `card`
- 笔记正文/标题/加粗：`--md-body` / `--md-h1..h6` / `--md-bold`，编辑器与阅读态共用。默认由主题写 `--theme-md-body/h1/h2/h3/bold`（`shared/mdPalettes.ts`，`body` 缺省 = `rgb(var(--c-primary))`）；`<html data-md-theme-colors>`（`md_colors_fixed` 关，默认）时这些别名重指向主题值，六档标题按层级逐渐混向 `--md-body`，加粗保留 42% 主题强调色；开关打开后属性移除，回落到设置页手选的固定色（含正文）。表格 `th` 也用 `--md-body`（表头是标签不是标题，靠 600 字重 + 叠色区分）。
- 笔记和 PDF 共用无底板的页边大纲（`OutlineCard`），用缩进、字号和字重区分层级，当前项用 `active-bar` 和主色文字。留白不足时自动收起，笔记禁用展开，PDF 仍可手动打开带底板的浮层。
- 阴影：`popover` / `modal` / `drag` / `toast`
- 层级：`menu-backdrop` / `menu` / `context` / `toast`

规则：

- **禁止**硬编码 `gray-*`、`red-*`、`#hex` 等；主色用 `bg-[var(--accent)]`、`text-[var(--accent-text)]`、`bg-[var(--accent-muted)]`，状态色用语义 token。副色 `--accent-2` 负责结构装饰，编号用 `--accent-2-text`、弱底用 `--accent-2-muted`、引用线用 `--accent-2-border`。选中、激活、焦点用主色。
- 两套模式共用 token；主题差异在 `src/shared/themes.ts` 的数据里，**不在组件里写 `themeId` 特例**（需要"某主题特殊"时先改数据/共享层，不写分支）。单模式主题（仅深色 / 仅浅色）由 `resolveAppearance` 锁定模式，组件只读 `resolvedMode`。
- 颜色数据（标签/资源/任务徽标）用 `src/lib/colors.ts` 的 `resolveTagColor` / `TAG_COLORS` / `hashColor` / `PALETTE`，选择菜单用 `ColorPicker.tsx`。旧色值经 `findTagColor` 对应到同色系的新选项，自动配色沿用前四个色位。能力等级和赛季段位保留独立色板。

## 区域分层

- `.app-header` 和 `.chrome-bg` 共用布纹，活动页签和 `.toolbar-band` 以 `--chrome-flat` 衔接。外壳各自挂 `Desk.module.css` 的 `materials`，`--c-chrome-*` 继承主区色板。装饰关闭或强制颜色时去掉纹理，保留状态。
- `body` 用 `--c-base` 纯色作全局底色，外壳自身透明。
- 外壳与内容各自提供底面。`Desk.module.css` 的 `materials` 只定义材质，`desk` 才会画布面和窗影。装饰档位通过 `data-decoration` 生效，浮层用 `[data-glass-surface]`，详见[透明材质](../design/surface-materials.md)。
- 共用效果类：`.tab-close`（页签关闭只突出 X）、`.theme-active`（统一选中态：`accent-muted` 底 + `accent-text` + 1px `accent-border` inset；NavItem 自定义选中态）、`.theme-hover-danger`（危险项的悬停与按压）、`.active-bar` / `.selection-bar`、`.surface-raised`、`.card-interactive`、`.image-tile` / `.image-tile-zoom`、`.field-inset`、`.accent-ring`、`.tab-fade-left/right`。
- `.field-inset` 用 `--field-*`。开启装饰后输入框与开关轨道轻凹，选择器与手柄轻抬。`--inset-*` 用于轨道和分组。
- 调宽分隔条用 `ResizeHandle`，1px 线两侧各扩展 6px 命中区。侧栏用 px，分屏用 %，`onPreview` 预览，`onChange` 提交。
- 页面新增用工具栏 `trailing`（唯一 `primary/xs` 图文按钮），区块新增用标题末尾的 `SectionAddButton`（养成用 `add`）。空态保留入口，复用回调。
- 普通分组用标题和留白，养成复用 `GrowthSectionHeading`。折叠、拖排、独立滚动列表、等级摘要和可编辑图片轨保留 `SectionCard`。正文、说明和单行不套卡片。
- [透明材质](../design/surface-materials.md) 卡片用 `--content-card-bg` 和细边界。外层用 `rounded-card`，内层控件与图片轨切片用 `rounded-control`，小图标与微型缩略图用 `rounded-chip`。贴合的封面沿用外轮廓。
- 静态卡片无投影。`.card-interactive` 只抬起交互目标内的表面，图纸固定、夹子活动。减少动效时保持原位，详见[动效规范](motion.md)。PDF 纸张与书封保留轻投影，养成书案按装饰偏好投影。通知、菜单、拖拽、弹窗依次用 `shadow-toast`、`shadow-popover`、`shadow-drag`、`shadow-modal`。
- 图片轨在正文区滚动并留 `p-2`。`.image-tile` 统一 16∶10 裁切，宽度由调用方指定。只读放大切片与大图 `ImageGallery` 复用 `.image-tile-zoom`，悬停加深边框，聚焦用内环。
- 浅色卡片：内置主题的 `paper` 覆盖通用 `LIGHT_RAMP`。卡片混合 `surface` 和 `elevated`，字段与菜单用更亮的 `elevated`。
- 聚焦：输入框、默认键盘轮廓和侧栏共用 `--field-focus-border`。深色用主色，浅色用 60% 主色混 40% 交互文字色。输入框用 1px 边框和 1px 内侧同色线，不改边框宽度，避免裁切和位移。
- 错误态：`.field-inset[aria-invalid="true"]` 把边框换成视觉 2px danger；控件传 `invalid` 时设置 `aria-invalid`，不要另加红框类。
- 滑杆用 `Slider`。18px 手柄由 12px 主色芯与 3px 边组成，悬停或聚焦时显示光晕。

## 基础控件（`src/components/`）

| 需要 | 用 |
|---|---|
| 按钮 | `Button`（7 型见下）；尺寸 `xs` / `sm` / `icon-xs` / `icon-sm` |
| 输入 | `Input`、`PasswordInput`（显隐与大写锁定）、`Textarea`、`SearchInput`、`TagInput`（输入 + 建议下拉 + **固定高度的已选槽**：空槽是虚线占位、有标签是实线托盘，点槽聚焦输入）、`NumericInput`（数字：普通文本框 + 字符过滤 + `suffix` / `invalid`，**禁止** `type="number"` 的原生上下按钮）、`NumberInput`（`number \| null` + 失焦解析、`min`/`max` clamp、`allowEmpty`；表单和弹窗用这个） |
| Markdown 正文 | `MarkdownEditorField`（养成字段）。与笔记、提示块共用 `useMarkdownEditing`、`SlashInsertMenu` 和选区浮栏。 |
| 选择 | `SelectButton`（`groups` 分段，加 `cascade` 与右键菜单共用 `MenuRows`、`emptyLabel` 提供「不关联」项；菜单按视口剩余高度自动限高滚动（`DropdownMenu` 统一处理，长选项换行不截断）、组标题吸顶；`variant="pill"` 用于工具栏，高 31px，与 `SearchInput`、`SegmentedToggle` 对齐，`rounded-pill`、字号 12px，调用处不覆盖高度）、`SegmentedToggle`（编辑/阅读、标题/正文等分段切换。高 31px，27px 选项居中。29px 滑块盖住 25px 的 `field-inset` 轨道上下边缘，使用 `rounded-pill` 与 `leading-none`。隐藏的粗体标签为选中态预留字宽）、`ThemeOptions`（灯塔滤光匣） |
| 日期 | `DateField`（受控的 `YYYY-MM-DD` 字符串，浮层日历与快捷日期即选即填，Esc 取消）、`DateCalendar`（月历本体，任务与养成共用） |
| 文档状态 | `OpenDocumentBadge` 复用 `Badge`，按工作区标签 ID 显示「已打开」。用于资料库、收藏集和搜索结果，独立于多选与焦点。 |
| 标签 | `Badge`（variant / palette，见下）、`GlowBadge`（accent/warning / palette 光晕，见下）、`GrowthRankBadge`（赛季段位徽章，`index` 取 `SEASON_RANKS` 序号）、`CollectionLabel`（笔记、PDF、媒体库共用收藏集 Badge） |
| 列表行 | `ItemRow`（统一 `px-2 py-1.5` + `rounded-control`，悬停显示圆角底色）、`NavItem`、`SortableList` |
| 多选 | `useMultiSelect`（`src/lib/`，选择态/hook）、`SelectModeButton`（工具栏开关）、`SelectionCheck`（行/卡勾选块，纯展示）、`BatchActionBar`（通用批量条，见「多选」） |
| 空/载入 | `EmptyState`、`DashedCard`（统一虚线占位：`shape="control"` 用于行 / 槽，`shape="card"` 用于卡片；传 `onClick` 时渲染真实按钮并带 hover / focus；虚线由 SVG 描边绘制，固定 6px 实 / 4px 空、颜色 `strong/60`，不填底色，hover 加深；挑战过程 / 复盘空块、添加行 / 添加卡与 `TagInput` 空槽共用）、`Skeleton` / `SkeletonRows`、`Spinner` |
| 结构 | `Sidebar`、`CollapsibleSidebar`、`Collapse`（0fr/1fr 网格折叠，`axis="cols"` 横向）、`FlipList`（短列表 FLIP，行带 `data-flip-id`）、`ScrollFade`（仅 Modal 正文区的边缘渐隐，配 `useScrollEdges`）、`SectionCard`、`ImageGallery`（水平图片条：原生横向滚动条；单张铺满，多张滑动；可选 `onImageClick` 点击放大）、`ImageViewer`（全幅图片查看器，见「覆盖层」） |
| 标题装饰 | `DiamondRule` 渐隐线配菱形，左右用默认与 mirror。标题前用 `ChapterMark`。设置、更新记录、养成共用。 |
| 展示标题 | `DisplayTitle`（Cinzel + 思源宋体，`tier` 分 `s` / `l` / `xl`，带字形柔光；养成标题与更新记录版本号共用，`glowColor` 跟随场景）。样式常量在 `src/lib/displayTitle.ts`。 |
| 资料库导入 | 笔记、PDF 和媒体库共用 `ImportMenu`、`useImportItems`、`useImportMenuItem`、`ImportProgress` 与 `fileDrop`。媒体库用 `GalleryConnectionActions`、`useGalleryConnection` 管连接，`GalleryTask` 管导入。与 PDF 共用 `LibraryViewControls`、`LibraryScale`、`DirectoryActions`、`BackupGuide`。 |
| 对象信息 | `PropertyShell` 航邮信封与正文卡片共用 `PostageStamp` 图案。address 放标题栏位或 `RelationAddress`。信息页用 `ObjectInfoDialog`、`PropertyPath`、`ObjectFacts`，关系页用 `ObjectRelationsPanel`。弹窗级粘贴走 `Modal.onPaste`，长列表折叠释放用 `SectionCard.unmountOnExit`。 |
| 对象选择 | `ObjectPicker` 共用搜索、分类和键盘导航，命令限全局模式。`ObjectCard` 复用笔记卡片，`CanvasMiniature` 共用白板缩略图，`EdgeEnds` 共用连线端点。 |
| 媒体库选择 | `MediaPickerGrid` 按容器分页，共用 `PageControls`、`MonthJump`。 |
| 正文引用 | `ObjectReferences` 共用读写展示，右键切换或移除。无根字段开启 `allowObjects`。`ToolbarPropertiesButton` 统一打开属性，行右键解绑。挑战参考用 `RelatedCard`、`RelationRows` 和 `filesOnly`。 |
| 搜索与选择 | `ObjectPickerModal`、引用插入和图标选择共用 `SearchReceiver`、`ReceiverKeys`、`ReceiverEmpty` 和 `useSearchNavigation`。分类用 `NavItem`，不足 600px 用 `SelectButton`。库内筛选用 `AppToolbar` 的 `search`。 |
| 资料库/复合 | `CollectionDetail` 管分组折叠、定位和拖放，行经 `renderNote` 复用总索引。`CreateNoteModal` 支持预选分组。其余复用 `DragPreview`/`CatalogIssues`/`MaintenanceReport`/`DataIssueIndicator`/`DataIssueDetails`/`IssueHint`/`IssueFilePlaceholder`。 |
| 搜索结果行 | `SearchResultRow` 复用 `ItemRow` 和 `SearchHighlight` 展示图标、标题、路径或摘要，主题色高亮字面命中。 |
| 滑杆 | `Slider` 拖动预览，释放提交。设置页由 `settings/controls` 继续导出。 |

- `SelectButton iconOnly` 收起仅显图标，菜单按内容定宽。
- **选值一律 `SelectButton`**（多选用 `multiple` + `values` / `onChangeMany`，菜单展开并打勾，`emptyLabel` 清空）：不要用 `Button` + `DropdownMenu` 手拼下拉；`DropdownMenu` 只做自定义动作 / 排序菜单，允许文件登记在 `scripts/ai/lib/reuse.mjs`，新文件会被 `docs:check` 拦下。
- **`SectionCard` 的标题与底色**：外框用 `rounded-control`，44px 标题栏用 `--font-display`，计数保留界面字体。`tintColor` 默认只染标题栏，右侧铺 6% 透明度枝叶纹，不随标题长度变化；无配色无纹样。`tintScope="full"` 用于整卡淡色摘要，`showHeader={false}` 隐藏标题栏。`accent` 仍用于单卡激活强调。
- `SegmentedToggle` 放在卡片外，卡片标题栏与正文均禁用。用 `label` 常显筛选范围，文字混合主题强调色与弱化文字色。全页筛选优先放工具栏 `trailing`，搜索范围紧邻搜索框，区块筛选放在相应列表上方的卡片外区域。`SegmentedToggle` 的选中色块在选项间滑动，减少动态效果时立即定位。
- `DropdownMenu` / `SelectButton` 的菜单由 `DropdownMenu` 按视口剩余高度封顶并滚动（与 `ContextMenu` 同一套「放得下→翻转→两侧都不够→取空间大的一侧滚动」逻辑）；长选项用 `min-w-0 break-words` 换行，调用点不要手写 `max-h-*` / `truncate`。`matchWidth` 时菜单宽度跟随触发器；菜单项由 `DropdownMenuItem` 统一行高。

### Modal 的三种容器

写弹窗前先判档，不要先写 JSX：

| 档位 | 判定 | 容器 | 例子 |
|---|---|---|---|
| **快速** | 确认、单输入、≤4 个短字段 | `sm` 400 / `md` 520（未传 420） | 任务、预估、补实际、结算、赛季结束、证据、Prompt / Rename / Confirm |
| **结构化** | 多字段但以短输入为主，填完即走 | `lg` 600（必要时 `width="680px"`） | 能力编辑、赛季编辑、挑战编辑、校准、资源新增/编辑、作品添加/编辑 |
| **媒体** | 自绘舞台 | `variant="media"` | `ImageViewer`、`MediaPlayer`、`GalleryViewer` 共用 `MediaViewerStage`、`useMediaFullscreen`、`useMediaControls`。附件与媒体引用混排用 `MediaObjectViewer`，按出现顺序传 `ViewerSequence`。音频封面用 `AudioCover` |

养成详情在 `GrowthPane` 内整页滚动。能力与挑战复用 `GrowthDetailLayout`，作品用相册。表单和确认仍用弹窗。

### 弹窗里的滚动

- 普通弹窗固定标题与页脚，最大高度 `100vh - 48px`。
- 正文滚动区由 `Modal` 提供：`scrollbar-none` + `useScrollEdges` + `ScrollFade`（上下渐隐）；调用方不要再包一层 `max-h` / `overflow-y-auto`。
- **表单弹窗（`lg`）也用这个正文区**；标题/页脚固定由 `Modal` 负责，不要为了固定页脚自己造内滚。
- **弹窗内部的单个列表 / 内嵌框 / 图片槽一律用普通滚动条**（默认 6px）：不要 `scrollbar-none` + 渐隐或提示箭头；`ScrollFade` 只属于整个 Modal 正文区，其他内部滚动区不要再嵌套渐隐。
- 菜单类下拉（`DropdownMenu` / `SelectButton` 的列表）保留默认细滚动条。

### 列表行（`ItemRow`）的行为约定

- `ItemRow.menuItems` 接受 `MenuItem[]` 或 `() => MenuItem[]`。构建成本较高的收藏集、搜索结果与文件菜单在触发右键时求值。没有可用菜单时传 `undefined`，避免错误提示。
- **行尾不放操作**：删除、移除、结算这类动作一律进右键菜单 `menuItems`（危险项加 `danger: true`）。行尾的 `Button`、图标按钮、`hoverActions` 悬浮操作都不允许。
- **编辑走整行**：编辑类动作（打开详情/弹窗/结算表单）用 `onPrimaryClick`，点行即触发，不必先进右键菜单。
- **行内勾选放 `leading`**：完成/重开这类就地状态切换用 `leading` 里的勾选控件（如养成任务行），`onClick` 必须 `stopPropagation()`，否则会同时触发整行编辑；行仍保留 `onPrimaryClick`。
- **行间不加分割线**：不要给行加 `border-b` / `divide-y`，行与行靠 hover 的圆角块区分；需要分组时用 section 标题或卡片间距。**分节之间**可以有一条规则线（如养成任务卡「已完成」上方），但同一列表的行之间不出现。
- **hover 高亮代表「可操作」**：能点开的行、以及只有右键菜单的行（如已结算的预测记录）都要有 hover 底色；完全没有操作的行（快照、成果明细）不高亮，避免暗示不存在的交互。
- `trailing` / `meta` 只放状态徽章、时间、数值等**非交互**内容。
- **多选态**：传 `selectable` + `checked`（勾选块由 `ItemRow` 渲染，行仍负责点击），`selected` 决定底色；`onPrimaryClick` 收到 click/keydown 事件，用 `event.shiftKey` 做范围选择。连续选中的行再传 `selectionEdge`（见「多选」），否则单行按 8px 圆角处理。需要 dnd ref 时用 `rowRef`，不要给行套 `forwardRef`。

### 多选（列表容器）

列表多选是一套共享件，不要在页面里重写 `selectMode` / `selectedPaths`：

- 状态：`useMultiSelect({ scopeKey, keys, containerRef })` → `active / selected / count / enter / exit / toggle / selectAll / clear / isSelected`。
- 可聚焦滚动容器（`tabIndex={-1}` + `focus:outline-none`）传给 `containerRef`。`enter()` 聚焦，`Ctrl/Cmd+A` 仅此处全选可见项，跳过输入框、弹窗和编辑器。
- 工具栏 `SelectModeButton` 切换，`Esc` 或批量条「取消」退出。单击切换，`Shift` 单击按 `keys` 顺序追加区间。
- `scopeKey` 变化（库、收藏集、搜索词/范围、标签）退出并清空。按 `keys` 剪枝。
- `BatchActionBar` 接收 `BatchAction[]`，`menu` 传 `MenuItem[]` 给 `MenuRows`。删除用 `ghost-danger` + `ConfirmDialog`。
- `SelectionCheck` 只展示（`aria-hidden` + `pointer-events-none`），整行/整卡响应点击。选中用 `bg-accent` + 1px `border-accent`，未选用透明底 + `border-strong/60`，不加浮雕或投影。
- **连续选中是一整块**：列表按显示顺序用 `selectionEdgeAt(keys, index, selected)` 算出 run 边（`only` / `first` / `middle` / `last`），只有首尾行保留 8px 外圆角，中间行 `rounded-none`；外框用 `.selection-bar`（1px 主题色内描边，相邻行只绘制整组外沿），不要用逐行的 `.active-bar`（60% 高的胶囊，堆叠时会出现断条）。虚拟化列表用完整 `keys` 计算，不要用渲染窗口，否则滚动时圆角会跳。
- 被外部删掉的条目（`missing`）可以选中，但删除类动作跳过它们并单独计数。

### 数字输入的三层

1. `Input`：只有样式（`CONTROL_CLASSES`），不碰值。
2. `NumericInput`：值固定是 `string`，过滤非法字符、给 `inputMode`；加 `suffix` 显示单位，`invalid` 显示错误态。输入中间态（`-`、`3.`、空）都能表示，解析留给调用方。
3. `NumberInput`：`number | null`，失焦时解析、按 `min`/`max` clamp、`allowEmpty` 控制能否清空。表单和弹窗优先用它，不要各自写 `Math.min(max, Math.max(min, …))`。

### Button 的 7 个型

按「强调层级 × 是否破坏」选，不要按颜色直觉选。

| 型 | 角色 | 用在哪 | 不要用在哪 |
|---|---|---|---|
| `primary` | 主操作 | 弹窗确认/保存、空态 CTA、表单唯一提交、解锁/创建 | 取消/关闭、工具栏普通图标、同一区域多个并列 |
| `soft` | 中性底板、细边与轻投影 | 页面次操作、独立覆盖内容的图标（媒体切换、关闭、PDF 大纲、白板备注） | 工具栏、弹窗页脚 |
| `secondary` | 次操作（描边） | 弹窗「取消/返回」、卡片内次操作 | 图标工具栏、纯链接、同一弹窗第二个主操作 |
| `plain` | 轻量文字操作 | 排序表头、输入框内嵌图标，仅变前景色，保留焦点轮廓 | 工具栏图标、主操作、危险操作 |
| `ghost` | 工具操作 | 工具栏图标、切换/筛选（`active`）、面板头关闭、内联链接式动作 | 弹窗底部取消、最终危险确认 |
| `danger` | 危险确认 | 最终确认：`ConfirmDialog` 或自定义确认弹窗 | 入口按钮、行内删除、批量条触发 |
| `ghost-danger` | 危险入口 | 行/卡/批量条的删除入口（不在内容 modal 内），后面必须接确认 | 最终确认、非破坏性「清除」 |

`primary` 沿用 `accent-muted` 底、`accent-border` 边和 `--primary-button-text` 字色。`primary` 与 `secondary` 在装饰开启时有浅压边。`danger` 保持实色。

### 尺寸与形状

| size | 尺寸 | 形状 | 用在哪 | 不要用在哪 |
|---|---|---|---|---|
| `xs` | 文字 caption | `rounded-control` | 设置行、面板里的短操作 | 弹窗主操作 |
| `sm` | 文字 body | `rounded-control` | 弹窗主/次操作、表单提交、空态 CTA | 图标操作 |
| `icon-xs` | 24×24 | `rounded-pill`（默认圆形，主题可改方角） | 28–32px 标题栏、标签页、日历翻月 | 列表行删除/重置 |
| `icon-sm` | 32×32 | `rounded-control` | 工具栏、列表行删除/重置 | 28px 胶囊标签内（会溢出） |

> `rounded-chip` / `rounded-control` / `rounded-card` / `rounded-pill` / `rounded-segment` 都是主题 token
> （`--radius-*`）：默认 4/8/12/9999/5，主题可通过 `radius` 覆盖。

### 允许的组合

| variant | 文字 `xs` / `sm` | `icon-xs` | `icon-sm` |
|---|---|---|---|
| `primary` | ✓ | — | — |
| `secondary` | ✓ | — | — |
| `soft` | ✓ | ✓ | ✓ |
| `plain` | ✓ | — | ✓ |
| `ghost` | ✓ | ✓ | ✓ |
| `danger` | ✓ | — | — |
| `ghost-danger` | ✓ | — | ✓ |

- 状态：default / hover / disabled 由 variant 定义；`active` 只用于 `ghost`（工具栏切换/持久选中），`danger` / `ghost-danger` 是动作，不能持续选中。
- loading 不单独做 variant：主/危险操作里放 `Spinner`，不要让按钮在异步中静默。
- 业务组件不要手写 `<button>` 做图标/文字操作，用 `Button`；原生 `<button>` 只允许基础控件实现、窗口 chrome、编辑器嵌入工具栏和自绘复合控件（行 / chip / checkbox / 色板）。
- 独立悬浮图标用 `soft`，已有底板用 `ghost`，危险图标用 `ghost-danger`。
- `primary` 要有文字标签；一个可见区域最多一个。
- 图标按钮带 `aria-label` + `title`。
- 破坏性操作必须走确认：`ghost-danger` 触发 → `danger` 确认；不要把 `danger` 直接当入口。内容 modal 内不放删除入口（见「弹窗」一节）。
- 新 variant / 新 size 至少 5 个产品调用点 + 独立语义，且必须**先提出请求并得到确认**。请求包含：语义、现有型为何不够、预计调用点、视觉规格、深浅色/密度/可访问性影响；未确认前不要改 `Button` 类型或本页表格，也不要边做边加。

### Badge 的边界

`Badge` 是只读、单行、内联的元信息标签，不是按钮、筛选器或可编辑标签。

| variant | 语义 | 例子 |
|---|---|---|
| `neutral` | 类型 / 元数据 | 证据类型、任务关联能力 |
| `outline` | 淡墨标签 | 半衰期、可迁移性、作品类型 |

- `palette` 只表达身份色（集合 / 标签 / 预测类型），必须来自 `colors.ts`；**不要和 `variant` 同时传**。
- 字号与高度：所有 `Badge` 固定 `h-5`（20px）/ `text-meta`，不再提供任何尺寸 prop；领域标签也不单独放大。
- `Badge` 用 `src/assets/badge-brush.svg` 遮罩底色，左浓右淡，文字和图标不裁切。`outline` 比 `neutral` 更淡。雷达图顶点沿用 20px 高度，字号随图宽变化。
- 符号属于内容和文案：需要 `◆` / `▲` 时直接写进 children，不要为它加专用结构。
- 交互：`Badge` 只读，不接受点击；需要点击筛选/跳转时用 `SelectButton`、`NavItem` 或 `Button`，不要给 Badge 加 `onClick`。
- 可删除的已选标签由 `TagInput` 复合实现，不复制这套结构。
- `danger` / `accent` / `warning` 不再作为 Badge variant：`danger` 已删除；`accent` / `warning` 由 `GlowBadge` 承担。
- `ConfidenceBadge` 是 C0–C5 计量条，内部复用 `GlowBadge`；它仍是领域组件，不当作通用标签推广。

### GlowBadge

`GlowBadge` 是**单条强调/警示**的发光徽章，默认不表达身份色；固定语义色（如能力等级 C–SSS）是唯一例外。

| tone | 用在哪 | 例子 |
|---|---|---|
| `accent` | 需要被看见的高亮 | 更新记录里程碑 |
| `warning` | 需要关注，但没坏 | 笔记「未分类」、能力「stale」 |
| `palette` | 固定语义色板（等级等） | 能力等级 chip，光晕随等级色加深 |

- `intensity`：0–1，控制背景透明度/光晕强度；默认 0.35。等级 chip 用 0.16（C）→ 0.8（SSS）递增。
- `palette`：`{ name, bar }`（通常直接传 `TagColorOption`），笔触底色和光晕改用该色板，覆盖 `tone`；只用于等级这类固定语义色，不当作任意分类标签。
- `muted`：淡墨、无光晕、50% 透明度；用于 C0「还没有证据」。
- 尺寸与 `Badge` 一致：固定 `h-5`（20px）/ `text-meta`，没有 size prop。
- 每行或详情信息区只强调一个等级 chip。`GrowthGradeMark` 在图例、目标、快照用裸字（SSS 白色发光），能力表盘用 `hero`（64px）。领域标签用 `GrowthDomainBadge`。

## 设置控件（`src/components/settings/controls.tsx`）

- `SectionHeader` 分区，`SettingRow` 左右、`SettingBlock` 上下。只读位置用 `LocationRow` 或共享 `LocationPath`，文件路径用 `FolderPathField`。
- 行内文字用 `SettingAction`（`soft/xs`），含媒体库连接。标题工具 `ghost/icon-xs`，行内工具 `ghost/icon-sm`，危险入口 `ghost-danger/icon-sm`。弹窗用 `sm`。
- `Toggle`（可禁用）、`Select`、`TextField`、`Slider` 和数字 `NumberInput`。新增见 [recipes](recipes.md)。

## 覆盖层

| 需要 | 用 |
|---|---|
| 通用弹窗 | `Modal`（`icon` 收 `LucideIcon`，尺寸/配色统一） |
| 单输入弹窗 | `PromptModal`，用于 `RenameModal`、`CreateCollectionModal`、`CreateGroupModal` 和 `CreateNoteModal`。标题旁用 `RenameButton`，日记用 `DiaryRenameModal` 支持取消命名。 |
| 确认 | `ConfirmDialog` |
| 下拉菜单 | `DropdownMenu` / `DropdownMenuItem` / `DropdownMenuDivider` |
| [右键菜单](context-menus.md) | 用 `menuGroups` 组合导航、业务操作、引用和危险项，遵循链接中的命名与图标表。`ContextMenu` + `useContextMenu()`（`MenuItem[]`）。选择图标时，收藏集用 `useIconPicker`，笔记库用 `useVaultIconPicker`，共用 `CollectionIconPicker` 和 `CollectionIcon`。 |
| 颜色选择 | `ColorSwatchPicker` / `buildColorMenuItem` |
| 悬浮提示 | 每窗一个 `TooltipLayer`，复用 `FloatingTooltip`。Button 用 `title`，DOM 仅用 `data-tooltip`，快捷键用 `shortcutTitle`。图表自行定位。 |

- 弹窗页脚右对齐，取消在左，确认或保存在右，辅助动作靠左。**右上角已有叉号，页脚不重复放「关闭」**（纯展示或单主操作只留主操作，防误关流程才留「取消」）。Tab 在当前层可见控件间循环，输入法选词时 Enter 不触发表单提交。长文阅读列上限 800px。`Modal` 默认**垂直居中**；`position="top"` 只作为显式特例保留，新增弹窗勿依赖默认值。
- `Modal` 支持 `headerActions`：只放**非破坏性图标动作**（如打开链接、编辑），显示在标题右侧、关闭前；标题单行截断。内容区不要重复这些动作；删除不放 `headerActions`（见下条）。
- **内容 modal 不放删除入口**：查看 / 编辑 / 详情 / 表单弹窗内不得直接放删除按钮、删除图标或 footer `ghost-danger`；删除入口放打开它的行 / 卡片右键 `menuItems`（`danger: true`），最终确认走 `ConfirmDialog`。`ConfirmDialog` 自身是确认层，不受此限；modal 内的子项列表（如证据行）同样用右键菜单。
- `Modal` 共用 `src/lib/modalStack.ts` 的对话框栈：**Esc 只关最上层**，下层自动 `inert` / `aria-hidden`，z-index 按栈深递增（仍低于菜单 `z-menu` 与 `toast`）。新增弹窗直接用 `Modal`，不要再手写 document 级 Esc 或层级判断。
- 叠层时保留下层遮罩，上层遮罩照常 `motion-overlay` 淡入、`motion-exit` 淡出：背景会从一层约 60% 平滑压到两层约 84%（三层更暗），用更暗背景换过渡，不会出现“先亮后暗”。
- 菜单/右键菜单/下拉属于轻层，不进入 Modal 栈；它们继续用 capture 阶段处理 Esc，以便先于底层 Modal 关闭。

浮层需要时 `createPortal` 到 `document.body`；不要自己算 fixed 坐标。

## 外壳专用（App 直接使用）

| 需要 | 用 |
|---|---|
| 工具栏路径 | `Breadcrumbs` 接收可点击的 `parents` 和当前标题 `current`。`breadcrumbHeading` 同时提供标题与最近的上级，长路径折叠不影响返回。 |
| 文档标签条 / 窗口按钮 | `TabStrip`（`TabStripItem` 为单个标签） |
| 文档保存反馈 | `SaveStatus` 共用未保存圆点、写入中转圈、成功时间和失败提示，放在工具栏 `subtitle`。 |
| 主题与明暗模式 | 顶栏 `ThemePickerButton` 打开 `Modal`，设置页用 `SettingBlock`，共用 `ThemeOptions`。取景窗和手帐共用 `IslandHorizon` 与 `IslandBeacon`。 |
| 系统标签 | `SystemPane` 为 `Settings` 和 `ChangelogView` 提供窗格焦点、工具栏作用域和分屏按钮。 |
| 页内目录 | `IndexedPage` 提供纸页和可选目录。更新记录仅用纸页。 |
| 标识 | `IslandBrand` 用于侧栏和托盘，`CompassRose` 复用于任务抽屉和更新记录的拱门。 |
| 启动画面 | `SplashScreen` 与整窗提示共用 `IslandHorizon`，复用 `IslandBeacon`、笔记索引的 `ChartCoastline`、赛季页的 `CompassDial` 和 `CompassRose`。 |
| 加载提示 | 窗格用 `LoadingSurface`，子项以 `PendingContent` 报告等待。独立提示用 `TideLoader`，骨架切换用 `LoadingFade`。嵌入用 `Tide`，按钮用 `Spinner`，后台刷新用 `RefreshBar`。`Skeleton` 按 `shape` 区分墨迹、书封与图纸。 |
| 整窗提示 | `WindowNotice` 承载数据目录启动与 `ErrorBoundary` 错误提示。 |

这些是外壳组成部分，新功能页不要直接复用；模块页从 [文档入口](../index.md) 的对应架构文档开始。

## 布局与外壳

- `AppSidebar` 常驻，养成、仓库、笔记库各用 `SidebarSection` 独立折叠。段名印在纸耳上，字号 `caption`，整行 28px 可点。收起时纸耳保留当前位置。设置分类、异常文件来源用页内目录，窄窗改用工具栏 `SelectButton`。更新记录始终用工具栏筛选。
- `SidebarNavigation` 包裹同组 `NavItem`，当前行用行内高亮层自绘并整层淡入淡出；聚焦用内缩描边。
- 禁止平铺侧栏或条件替换槽位内容。
- 工具栏用 `useToolbarContribution` + `useMemo`，复用 `ToolbarControls`。组内 4px、组间 8px，无竖线，[同操作同图标](../architecture/renderer.md#工具栏)。排序与任务分组共用 `ToolbarSortMenu`，有升降序时同时传入 `ascending` 和 `onDirection`。收藏集在侧栏展开的仓库行末用 `SectionAddButton` 新建。
- 工作区标签和分屏见 [renderer](../architecture/renderer.md)。内容入场复用 `animateViewEntrance`，时长与缓动见[动效规范](motion.md)。

## 行为约定

- **设置**：先在 `src/shared/settings.ts` 注册，再 `useSettings().values/set/reset`；UI 放 `components/settings/<Section>.tsx`。
- **Toast**：`useToast()(msg, "error" | { type?, action?, duration? })`；写操作失败必须提示；可撤销操作用 `action`（约 5 秒）。
- **快捷键**：在 `src/shared/shortcuts.ts` 注册动作，`useGlobalShortcuts` 分发；同时在 `ShortcutsSection.tsx` 加一行。
- **拖拽**　同列表用 dnd-kit 的 `SortableList`，纵横向用 `direction`，换行网格传 `sortingStrategy={rectSortingStrategy}`。拖拽遮罩默认用 `DragPreview` 行样式，胶囊条 `overlayShape="pill"`、图片瓦片 `"card"`，布局 class 走 `overlayClassName`，`dropAnimation={false}` 关回落动画。跨区用 `DndContext` + `SortableContext`，点击与拖拽共存加 `useDragClickGuard`。外部文件拖入用 `lib/fileDrop`。拖放高亮、选中封面与焦点环复用 `SelectionCheck.tsx` 的 `DROP_TARGET_CLASSES` / `DROP_TARGET_INSET_CLASSES` / `SELECTED_COVER_CLASSES` / `CARD_FOCUS_CLASSES`。
- **资料库收藏集**：唯一归属，读取归一化，写入按移动处理。统一用「移动到收藏集 / 移出收藏集 / 删除」。`CollectionField` 收起只显名称。展开选项、移动菜单和侧栏共用 `CollectionMarker`，图标右下角显示色点，无图标只显色点，空项无标记。
- `RetryNotice` 用于局部读取或刷新失败，说明影响并提供重试。异步列表首载 `Skeleton`；空态 `EmptyState`；刷新保留旧数据。页面级空态见 [renderer](../architecture/renderer.md#异步与交互模式)。
- **i18n**：`useT()` + `i18n/zh.ts` / `en.ts` 双份；参数用 `.replace("{count}", …)`；禁止硬编码界面文字。
- **主题**通过 `useTheme()` 读 `themeId/mode/resolvedMode/pinned/setTheme/setMode`。内置主题与阅读色板按 ID 配对，见[主题作者模型](../design/theme-authoring.md)。

## 命名约定

- 视觉枚举 prop 用 `variant`；数据驱动配色用 `palette`；单个开关保持 boolean。
- `active` 导航/搜索（`ItemRow active`）共用渐变短线，菜单用轻渐变，主题镜片用选中环与勾号，分段滑块沿用纸面侧光和短投影。`selected` 多选，`checked` 勾选，`parentActive` 仅强调父级前景。
- 组件内局部 props 用 `interface Props`；需要导出或多类型并存时用 `XProps`。
- 路径参数：`vaultPath` 库根、`repoPath` PDF 库根、`notePath(s)` 笔记绝对路径、`filePath(s)` 通用文件、`relPath` 库内相对路径。

## 编辑器/白板相关

编辑器的块容器、嵌入卡片、Markdown 渲染有独立约定，见 [编辑器](../architecture/editor.md)；白板节点/边/容器见 [白板](../architecture/canvas.md)。不要在本页重复它们的内部结构。

## 控件预览页

从 Launcher 点 Showcase，或打开[开发预览](http://localhost:5173/showcase.html)。新增通用控件时同步 `src/dev/ControlShowcase.tsx` 的分类、检索名和样例。只用示例数据，不参与打包。[安卓端](../../android/README.md#外观与共享资源)共用 `IslandFieldFrame`、`IslandFilterRow`、`IslandSectionDrawer`、`IslandMarkdown` 和 `IslandCheckMark`。动效见 `IslandMotion.kt`，预览用 `IslandPreviews.kt`。

## 验证

`npm run verify` 检查生成物、硬编码颜色、原生数字输入、重复导出与共享控件登记；视觉 / 交互由用户手动验收，说明里列出手测路径与复用的现有件。
