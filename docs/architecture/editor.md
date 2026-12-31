# 编辑器子系统

> 阅读和编辑共用 Markdown 源码。下文说明两条渲染管线、块会话和切换时的位置恢复。
>
> **目录**：适用场景 · 数据源与双管线 · 文件职责 · 阅读管线 · 编辑管线 · 块会话 · 容器注册表 · 嵌入 / 图片 / 附件 · 保存与视图切换 · 不变量与坑 · 改动地图 · 验证

## 1. 适用场景与相关文档

按第 3 节找文件，按第 11 节定位改动入口。

相关：[总览](./overview.md)、[渲染层](./renderer.md)、[UI kit](../guides/ui-kit.md)、[recipes](../guides/recipes.md)、[主进程](./main-process.md)、[块重构（历史）](../design/editor-block-refactor.md)。

## 2. 数据源与双管线

**Markdown 源码是唯一持久化数据。** 打开笔记时 `window.desktop.readNote` 返回字符串，保存时 `window.desktop.saveNote` 把字符串写回 `.md` 文件；SQLite 里的笔记表只是索引。两条管线都从这同一个字符串出发，都不产生第二份文档状态。

| 管线 | 机制 | 产物 |
|---|---|---|
| 阅读 | markdown-it 一次性把源码渲染成 HTML 字符串 | React `dangerouslySetInnerHTML` + `hydrateMarkdown` 行为补挂 |
| 编辑 | 一个 CodeMirror 6 `EditorView`，doc 就是源码 | decoration 隐藏标记、block widget 显示卡片、局部 input/textarea 编辑块内容 |

**共享的逻辑**（改一处两边都会受影响）：

- `markdown.ts` 的 `renderMarkdown` / `renderInlineMarkdown`：阅读视图、`CalloutWidget`（callout 卡片正文）、`TableWidget`（单元格内联 markdown）共用。
- `markdownHydration.ts`：阅读视图、`TableWidget`、`CalloutWidget` 共用同一套后处理（callout 图标、点击分发）。
- `callouts.ts`（类型别名/默认标题/正文前缀剥离）、`imageSize.ts`、`assetUrl.ts`、`imagePath.ts`、`taskToggle.ts`、`linkResolver.ts`。
- `src/components/embeds/model.ts`、`src/components/embeds/EmbedCard.tsx`、`src/components/embeds/embedMount.tsx`、`src/components/embeds/loader.ts`：嵌入的解析、卡片 UI 与加载缓存。
- `codeHighlight.ts`：markdown-it 的 `highlight` 选项与编辑态代码卡共用同一个 highlight.js core 实例。

**不能合并的原因**：

- 阅读的产物是 HTML 字符串；编辑需要保留源码位置、可映射的 `ChangeSet` 范围和增量重算。CM6 decoration 无法从 HTML 反推。
- 显隐规则不同：阅读无条件渲染一切；编辑只在选择不与某个构造相交时隐藏标记，块也只有「未失焦」时才被整块替换成卡片。
- 焦点模型不同：阅读没有 caret；编辑态容器会话里 DOM 焦点在局部控件上，主 CM 选区只是逻辑锚点。
- 加载时机不同：`MarkdownPreview` 是 `lazy(() => import("./MarkdownPreview"))` 独立 chunk；编辑态 widget 会懒加载 `markdown.ts`/`codeHighlight.ts`，缓存后必须同步渲染（否则离开块编辑会闪一帧空卡片）。

## 3. 文件职责分组表

下表给完整路径；后文提到 `src/components/editor/` 下的文件时用相对该目录的简写（例如 `livePreview.ts`、`containers/registry.ts`），其它目录一律写仓库相对路径。

| 分组 | 文件 | 一句话职责 |
|---|---|---|
| 入口/会话 | `src/components/editor/NoteEditor.tsx` | 编辑器组件入口：读文件、建 `EditorView`、模式切换、自动保存、右键/插入菜单、大纲与滚动锚点。 |
| 入口/会话 | `src/components/editor/cmExtensions.ts` | CM6 扩展组装、主题与高亮、全局 keymap、粘贴/拖放图片。 |
| 入口/会话 | `src/components/editor/blockState.ts` | 会话与块聚焦的 StateField/StateEffect 定义，外加代码折叠状态。 |
| 入口/会话 | `src/components/editor/blockSession.ts` | 会话协调器：进入会话、写回草稿、选区映射、焦点兜底。 |
| 入口/会话 | `src/components/editor/blockFocus.ts` | 方向键/块边界聚焦、块级键盘协议、聚焦块描边。 |
| 模型/解析 | `src/components/editor/blockModel.ts` | 统一 `BlockRef` 联合类型与 `blockAt`（code/table/callout/math/embed）。 |
| 模型/解析 | `src/components/editor/tableModel.ts` | 表格行/列/单元格的精确范围、对齐、`flatTableCells`、`\|` 归一与 `<br>` 往返、CJK 宽度与保形格式化（`formatTableRow`/`formatDelimiterRow`）。 |
| 表格 | `src/lib/markdownTable.ts` | 行与单元格范围、转义与换行偏移、短文本换行规则。笔记与养成共用。 |
| 表格 | `src/components/editor/tableLayout.ts`、`tableEditing.ts` | 列宽范围、草稿行高、光标位置和适应内容的列宽测量。 |
| 模型/解析 | `src/components/editor/mathModel.ts` | `$$` 块索引 `mathBlocksField`，增量扫描。 |
| 模型/解析 | `src/components/editor/embedBlockModel.ts` | 单行内 `![[...]]`/`![](...)` 的收集、独占行判定。 |
| 模型/解析 | `src/components/editor/callouts.ts` | callout 类型族、默认标题、`parseCalloutLine`、正文 `>` 前缀剥离/还原。 |
| [对象引用](../design/unified-objects.md) | `useMarkdownObjects`、`objectMarkdown`、`ObjectReferences` | 普通笔记与养成正文共用解析和 React portal，嵌入由前缀 ! 表示，白板宽度直接写在别名后，不接受额外的 preview 字段，编辑态按原文替换，文件预览订阅嵌入失效事件。 |
| 模型/解析 | `src/lib/linkResolver.ts` | 把标准 `.md` 链接转成绝对路径。`openDocument.ts` 仅打开本库匹配的路径，不按标题回退或新建。 |
| 实时预览 | `src/components/editor/livePreview.ts` | decoration StateField、增量重建窗口、块 widget 挂载、`atomicRanges`。 |
| 实时预览 | `src/components/editor/codeHighlight.ts` | highlight.js 注册与 `highlightCode`（含大小上限）。 |
| 实时预览 | `src/components/editor/codeLanguages.ts` | 代码块语言候选列表（不引入 highlight.js）。 |
| 块会话 | `src/components/editor/blockActions.ts` | 结构操作与源码态操作：插入块/段落、表格行列、语言/折叠、删除块。 |
| 块会话 | `src/components/editor/blockMenu.tsx` | 右键菜单骨架，拼装 `BlockSpec.menu` 与公共项。 |
| containers | `src/components/editor/containers/registry.ts` | 按 `BlockKind` 注册/查找 `BlockSpec`。 |
| containers | `src/components/editor/containers/types.ts` | `BlockSpec`/`ContainerEntry`/`ContainerMenuContext` 契约。 |
| containers | `src/components/editor/containers/bind.ts` | 所有容器字段统一的按键、焦点、auto-grow 协议。 |
| containers | `src/components/editor/containers/code.ts` 等五个 spec | 每类块的进入目标、源码锚点、专属菜单与删除文案。 |
| 渲染 | `src/components/editor/blockRender.ts` | code/table/callout 三类 block widget（卡片、局部编辑器、提交）。 |
| 渲染 | `src/components/editor/mathRender.ts` | 行内 `MathWidget` 与 `$$` 块 `MathBlockWidget`。 |
| 渲染 | `src/components/editor/CalloutEditor.tsx` | 提示块卡片内的标题、正文与块会话。 |
| markdown | `src/components/editor/markdown.ts` | markdown-it 工厂：插件、core/inline/renderer 规则、frontmatter 与大纲。 |
| markdown | `src/components/editor/MarkdownPreview.tsx` | 阅读视图：渲染、标题折叠、大纲高亮、滚动容器。 |
| markdown | `src/components/editor/OutlineCard.tsx` | 页边大纲，PDF 展开有底板。 |
| markdown | `src/components/editor/folds.ts` | 标题折叠状态（localStorage `ui_md_folds`）与折叠键生成。 |
| hydration | `src/components/editor/markdownHydration.ts` | 渲染后处理：callout 图标、链接/任务点击分发。 |
| 工具 | `src/components/editor/taskToggle.ts` | 按序号翻转源码中的任务复选框。 |
| 工具 | `src/components/editor/InsertModal.tsx`、`insertContent.ts` | 工具栏和右键共享插入清单、段落级落点及块会话入口。 |
| 工具 | `src/components/editor/markdown-plugins.d.ts` | 第三方 markdown-it 插件的类型声明。 |
| 资源 | `src/components/editor/assetUrl.ts`、`imagePath.ts`、`imageSize.ts` | 本地资源 URL、附件引用风格、图片尺寸 token。 |
| 资源 | `src/components/embeds/model.ts`、`src/components/embeds/EmbedCard.tsx`、`src/components/embeds/embedMount.tsx`、`src/components/embeds/loader.ts` | 嵌入 spec 与卡片、独立 React root 挂载、按目标类型加载。 |

## 4. 阅读管线

阅读模式先提交 Markdown 预览，再用 `requestIdleCallback` 初始化唯一的 CodeMirror 实例。直接编辑、切换模式、勾选任务、插入和改名可以通过 `ensureEditor` 立即取得实例。预览滚动位置独立于编辑器恢复。异步嵌入卡片在距离视口 600px 内开始加载并订阅更新。

`MarkdownPreview` 调用 `renderMarkdown` 并启用 `mapSource`。仅整篇预览需要 `preview_blocks` 写入块的源码起止行与前置空行数。下表按注册顺序排列。

| 阶段 | 处理 | 位置与符号 |
|---|---|---|
| 预处理 | 两种模式用 `splitFrontmatter` 解析 YAML，保留日期字符串 | `FrontmatterCard` 受 `show_frontmatter` 控制 |
| 解析 · 插件（`md.use`） | `==高亮==`、任务列表、KaTeX 的 `$...$` 与 `$$...$$`（`throwOnError: false`） | `markdown-it-mark`、`markdown-it-task-lists`（`enabled: true, label: true`）、`@mdit/plugin-katex` |
| 解析 · 行内规则（按此优先级依次尝试） | 对象引用 → `#tag` → 图片和外链嵌入 → 标准 link | `tagRule`（`tag`）、`embedRule`（`resource_embed`）、`installReferences`（`object_reference`），都用 `inline.ruler.before` 插在 `link` 之前 |
| 解析 · 块规则与 core | 关联表格列宽注释，保留行号映射 | `island_block_layout`；顶层和提示块正文表格输出 `colgroup` |
| 解析 · core 规则（都挂在 `inline` 之后） | callout 块改写；独占行的图片/嵌入加居中 class；短表格单元格加 `md-cell-nowrap` | `transformCallouts`（`callouts`）、`standalone_images`、`table_nowrap`；三者互不依赖，都只读已解析 token |
| 解析 · core 规则（`ruler.push`，排在 core 链末尾） | 标题 id 与大纲 | `heading_outline`（写入 `env.outline`，id 形如 `hd-N`） |
| 渲染 · renderer 规则 | 嵌入、对象引用、图片、tag 药丸、表格滚动框、代码高亮 | `resource_embed` / `object_reference` / `image` / `mdtag` / `table_open`+`table_close` 规则；代码高亮走 markdown-it 的 `highlight` 选项 → `highlightCode`（超过 `CODE_HIGHLIGHT_LIMIT` 只转义） |
| 后处理（React 侧） | 标题折叠、大纲高亮、行为补挂、任务点击 | `MarkdownPreview` 的 layout effect + `OutlineCard` + `hydrateMarkdown`（callout 图标、链接/任务点击分发） |

图片的尺寸在这里确定：`md.renderer.rules.image` 用 `parseImageAlt` 从 alt 尾部取 `宽`/`宽x高` token，`imageSizeAttrs` 输出 `width`/`height`，本地 ref 由 `vaultFileUrl` 变成 `vault-file://`；没有 `assetContext` 时输出 `md-img-missing`。嵌入尺寸同理走 `parseEmbedSpec`/`clampEmbedSize`。

要点：`renderMarkdown` 通过模块级 `assetCtx` 传上下文，**只在一次同步渲染期间有效**，不要跨调用缓存它。文件对象预览由 `ObjectReferences` 解析 URI 并挂载，`image`/`link` 直接输出 HTML。任务勾选不修改 DOM，而是 `hydrateMarkdown` 算出局部序号交给 `NoteEditor.handleToggleTask`，再由 `toggleTaskInSource` 重写整篇源码。

## 5. 编辑管线

`NoteEditor` 用 `EditorState.create({ doc: note.content, extensions: [...buildExtensions(hooks, options), updateListener] })` 建唯一的编辑视图。`buildExtensions` 的顺序是有意的：

**嵌入模式**：手帐用 `embedded` / `initialMode` 挂载编辑器，编辑器提供模式切换和插入，模块提供标题与日记命名。普通笔记从标题旁打开 `RenameModal`，提交块会话并写完正文后才改文件名。

两种模式共用 `NotePage.module.css` 的正文列、空行和页边距，标题排版由 `index.css` 定义。输入法组词时仅映射已有装饰，结束后重建。

`BlockToolbar.tsx` 统一定位文字与块操作，复用测量、溢出、吸附与焦点管理。拖选时收起，选定后由 `textToolbar.tsx` 提供格式和链接命令，`textFormat.ts` 与键盘共用。空行 `/` 或 `／` 打开 `slashInsert.tsx`，配置类操作确认时才用插入结果替换查询，一次撤销。

1. `schemeCompartment` / `indentCompartment` / `wrapCompartment`（运行时可 reconfigure，不重建视图）。
2. `history()`、`dropCursor()`、`allowMultipleSelections`、`bracketMatching()`、`search({ top: true })`；**刻意不加 `drawSelection()`**，让选区严格贴合可见文字，不覆盖被隐藏的行首语法。
3. `markdown({ base: markdownLanguage, codeLanguages: languages })`：必须用 GFM 语言（`Table`/`TaskMarker`/`StrikethroughMark` 节点来自它）。
4. `syntaxHighlighting(highlightStyle)` + `editorTheme`：颜色全部来自 `src/index.css` 的 CSS 变量。
5. `livePreview(hooks)`：返回 `focusedBlockField`、`blockSessionField`、`codeFoldField`、`mathBlocksField`、decoration StateField、`parseViewportOnDemand()`、`atomicRanges`、Ctrl/Cmd+点击链接的 DOM handler。
6. 粘贴/拖放图片、`focusedBlockHighlighter`、`Prec.highest` 的块键盘处理、`Prec.high` 的 Tab/方向键 keymap、`Prec.highest` 的 `Mod-s`/`Mod-b`/`Mod-i`，最后才是 `defaultKeymap`/`historyKeymap`/`searchKeymap`/`indentWithTab`。

**decoration 计算**：`livePreview` 的 `decorationsField` 是 StateField——块级 decoration 不能来自 ViewPlugin。`buildDecorations` 分四段：语法树遍历（标题行 class、列表符号、任务框、行内链接、callout/table/code 的整块 replace、标记隐藏）、`mathBlockRefs` 的 `$$` 块、frontmatter（默认整块换成只读卡片，选区进入块内时退回源码行）、逐行 regex 与嵌入（`collectRegexDecorations` + `collectEmbeds`）。增量更新走 `needsFullRebuild`（结构字符、超 2000 字符、fold/source effect 触发全量）→ `computeWindow`（选择、变更、容器会话、折叠涉及的行窗口）与 `treeAdvanceWindow`（后台解析推进）→ `mergeDecorations` 只替换窗口内的装饰。`parseViewportOnDemand` 在滚动停稳后用 `forceParsing` 补齐可见区。代码、表格和有已知尺寸的独占嵌入提供高度估算，减少拖动滚动条时的锚点校正。

**编辑视图 frontmatter 卡片**：`show_frontmatter` 打开且 YAML 可解析出至少一个键时，`FrontmatterWidget` 用 `Decoration.replace({ block: true })` 替换整个 `--- … ---` 块，渲染与阅读视图相同的 `FrontmatterCard`（独立 React root）。位置 0 不算「进入块内」，所以卡片可见；`NoteEditor` 在打开带 frontmatter 的笔记时把初始光标放到正文第一行，避免第一次按键在不可见的顶部写坏元信息。卡片头部的「源码」按钮把光标放到开分隔符之后，卡片撤回、原始 YAML 带 `.cm-md-frontmatter` 行样式出现，点回正文后卡片恢复。设置切换经 `refreshLivePreview` effect 全量重建装饰，不重建编辑器。空块、解析失败或 YAML 为空时保持源码，不隐藏内容。

**块 widget 与原子范围**：`CodeBlockWidget`、`TableWidget`、`CalloutWidget`、`MathBlockWidget`、`EmbedPreviewWidget`、`FrontmatterWidget` 都以 `Decoration.replace({ block: true, widget })` 替换整块源码；`atomicRanges` 收集块与隐藏的链接边界，所以块被替换时方向键跨过它，源码会话或选中块时 replace 消失、原子性解除。widget 的 `eq` 按内容与语义比较（语言/正文/表格内容/session id/target），不比绝对位置，因此上方编辑把 widget map 到新位置时不会重建正在编辑的块（行内 `MathWidget` 例外：比构造时记录的点击锚点）。

**表格的 DOM 复用**。块起点、行列数与资源上下文相同时，`TableWidget.updateDOM` 在进入、换格与退出时保留表格及滚动位置。原内容隐藏后仍决定列宽和行高，唯一的 `textarea` 覆盖当前格。输入后按需增高当前行，窄标签和过长的 Markdown 源码在格内滚动。提交有改动的单元格后才重新排版。短行末尾的空格首次写入时补分隔符。提示块和养成预览按行号、列号和横向滚动位置进入对应格。

**选区与焦点映射**：会话里的 `anchor`/`restore` 是逻辑源码位置，`beginBlockSession`/`endBlockSession` 用 `caretOutsideBlock` 找块后的可见行；提交后用 `outsideCaretAfterChanges` 计算提交后的落点；`commitActiveBlock(view, focusView, preserveSelection)` 的 `preserveSelection` 让「点击别处」这类外部提交不覆盖刚设好的新选区。唯一持有 DOM 焦点的是当前活动的局部控件；主 CM 只在源码会话或普通文本时真正聚焦。

## 6. 块会话生命周期

**块布局**：`blockLayout.ts` 统一解析表格、独立公式、代码、Callout 和独占一行的嵌入附带的 `island-block` 注释。注释与块隔一空行，随块选中、复制和删除。Callout 正文通过原有写回机制保留 `>` 前缀。`align`、`caption` 和 `w` 仅保存已设字段，缺失时使用默认布局。表格列宽统一写入 island-block 的 w 数组。独占一行的 Wiki 图片沿用引用内的对齐和题注。阅读解析仍禁用原始 HTML。

**阅读与编辑外观**：共用正文尺寸、属性卡、代码语言角标、表格换行规则、行内样式和提示卡类型图标。代码行数进右键菜单，公式输入区仅在编辑时展开，块焦点用内描边。编辑器按语法树显示列表编号、引用边线和分隔线，选择进入标记时恢复源码。

**列表**：两模式共用 `--md-list-*`（规格见 `ui-kit.md`）。marker 用 CSS 形状而非字符，`ListMarkerWidget` 只输出 `class` + `data-label`；`start` 由 `ordered_list_start` 写成 `--md-list-start`；光标入行恢复源码 `- `，槽宽固定不抖。

`BlockSession`（`blockState.ts`）记录递增 `id`、`kind`、`mode`（`container` 卡内编辑 / `source` 整块源码）、映射后的 `from`/`to`、逻辑锚点 `anchor`、原光标 `restore` 与具体字段 `target`。每个 `EditorView` 最多一个会话。widget 用 `registerBlockEditor` 登记到 `activeEditors`，销毁时注销。表格还在 `adopt` 时随会话更新登记，焦点回调用 `id` 排除过期操作。

进入方式：

- 代码、表格和提示块单击时由 `activateBlockFromDom` 定位字段并开启块会话。点提示块标题或正文就地编辑，链接、图片、任务框和对象引用保留原操作。
- `useMarkdownEditing` 按最近的编辑器处理右键和点击。笔记、提示块和养成字段共享[菜单分组](../guides/context-menus.md)、选区浮栏与斜杠插入，按正文环境过滤命令。选择期间保留草稿，确认后在捕获位置插入。
- **方向键**：`focusAdjacentBlock` / `blockBoundaryKeydown` 先选中块；Ctrl/Cmd+Enter 进入编辑，Enter 在旁边插入段落。
- **浮栏**：`BlockToolbar.tsx` 按悬停、选中与编辑状态定位块，依次尝试上方、下方或页头。题注和大小弹窗打开时保留草稿。

写入与退出：

- 卡片字段草稿保留在 DOM。提交时 widget 重新定位块，一次写入内容、会话和选区；未改动时走 `closeUnchangedSession` 恢复光标。
- 提示块先提交正文内的活动字段，再由 `writeCallout` 一次写回标题与正文，可整步撤销。Esc 从内向外逐层提交，保存、切模式、挂起标签时提交整个会话。
- `commitContainerOnFocusOut` 在下一帧检查会话、焦点和选择器占用情况。点击普通正文时先设选区，再以 `preserveSelection` 提交旧草稿。点击编辑器外部时不抢焦点。

键位协议：

| 场景 | 键 | 行为 |
|---|---|---|
| 容器字段 | `Esc` / `Ctrl/Cmd+Enter` | 提交并退出（`commit(true)`） |
| 容器字段 | `Ctrl/Cmd+S` | 先提交，再 `hooks.onSave()` |
| 容器字段 | `Enter` | 按 `ContainerField.enter`：`newline`（代码正文）/ `focus`（callout 标题→正文）/ `commit`（表格单元格） |
| 容器字段 | `Tab` / `Shift-Tab` | 按 `tab`：`indent`（代码块缩进）/ `focus`（callout 标题↔正文）/ `cells`（表格相邻格，末格追加一行） |
| 容器字段 | `Shift+Enter` | 表格单元格：格内换行（源码写 `<br>`，阅读视图按硬换行渲染）；其他字段不特殊处理 |
| 表格单元格 | 方向键到达格边 | 向左到左邻格末尾，向右到右邻格开头，上下按视觉行保留横向位置。越界提交并退出 |
| 表格单元格 | 单击 | 按文字位置放置光标，换格时提交原格。双击选词和全选沿用输入框行为 |
| 笔记和提示块表头 | 拖动或双击列右边界 | 实时调整或按内容适配该列，保留当前格草稿与选区。养成字段保持自动列宽 |
| 行首、表头手柄 | 拖动 / 按住 Shift 开始拖动 | 按指示线移动 / 只交换两项。固定表头，列对齐和列宽随列移动，Esc 取消 |
| 表格右键 | 任意状态 | 目标格描边 + 菜单顶部坐标；编辑态也能插删，动作先写回当前格再改结构 |
| 聚焦块 | `Enter` / `Shift+Enter` | 在块下方 / 上方插入段落 |
| 聚焦块 | `Delete`/`Backspace` | 删除整块（`deleteBlockSource`） |
| 聚焦块 | 方向键 | 离开块或跳到相邻块 |
| 聚焦块 | `Tab` | 进入浮栏。左右键切换按钮，`Esc` 依次关闭弹层、返回块、离开块 |
| 源码会话 | `Esc` | `exitBlockEdit`；选区离开块范围时 `blockSessionField` 也会自动清空 |

## 7. 容器注册表

`containers/registry.ts` 注册五类 `BlockSpec`。`entry` / `sourceAnchor` 定位容器内编辑与源码，`presentation` / `primaryCommands` 声明布局能力与浮栏主操作。`blockMenu.tsx` 和 `blockToolbarActions.tsx` 复用 `menu` 命令。修改布局或语言经 `containerCommand.ts` 提交并恢复活动字段；表格右键按指向的格操作。

| spec | 文件 | 分工 |
|---|---|---|
| code | `containers/code.ts` | 进入正文起点；菜单：语言、复制、折叠 |
| table | `containers/table.ts` | 从 `[data-cell-row]`/`[data-cell-col]` 定位单元格；菜单：行列增删、对齐、删除 |
| callout | `containers/callout.ts` | 新建默认 Note 并进入正文，浮栏和右键可换类型。标题按 Enter 进入正文，正文开头按 Shift-Tab 回标题。 |
| math | `containers/math.ts` | 进入 TeX 正文偏移；复制 TeX |
| embed | `containers/embed.ts` | `container: false`，无子编辑器。图片、外链和独立对象引用共用块焦点、源码入口和浮栏。 |

`containers/bind.ts` 是所有容器共用的键位/焦点协议；`ContainerField` 的 `enter`/`tab` 策略与 `nextField`/`onTab` 回调决定了上面那张键位表。

新增块见 [recipes](../guides/recipes.md)。依次改 blockState、blockModel、渲染 widget、livePreview 替换与增量窗口、containers 注册、blockSession、文案与样式。

## 8. 嵌入、图片与附件

普通笔记通过 `referenceBlocks` 启用引用块。顶层独占一行的预览走 `embed` 协议，`ObjectReferences` 按挂载节点提供对象命令，右键与浮栏共用。方向键聚焦，Enter 在旁插入段落，Ctrl+Enter 打开目标，移除仅影响本文。行内链接、旧混排、私密及无根宿主不升级为块。普通段落中插入或切换为预览时一次事务拆行，切回链接保留段落边界。

工具栏、右键和提示块共用 `insertTypes`。所有笔记与日记统一通过「对象引用」插入文件。解锁后的日记可单向引用公共对象，支持快速输入、粘贴、拖放和动态预览。图片与外部链接各自独立。

`NoteEditor` 按来源区分插入选项和公共关系权限。私密来源无自身公共链接和关系入口，引用与别名只存入加密正文。选择普通文件沿用目标库的链接身份登记，不写来源。跳转任务和赛季时跳过最近建议，打开公共标签仍遵循工作区导航。锁定后卸载编辑器和弹窗，清除右键菜单回调。

`ObjectReferences` 按身份解析。PDF 按根和路径匹配，白板按路径加载。媒体 v2 按可见性授权缩略图，别名与宽度随引用保存，阅读态按媒体预览出现顺序翻页。旧文件嵌入和 Wiki 链接保留为文本，不解析、不创建反链。标准相对 `.md` 链接仍按文件路径打开。



- `window.desktop.saveAttachment(vaultPath, ext, bytes)` 把剪贴板图片写成 `<vault>/attachments/<YYYY-MM-DD-HHmmss>.<ext>`，返回 vault 相对、正斜杠的 ref；私有仓库走加密分支并要求已解锁。「插入图片」直接调用 `window.desktop.pickAttachment` 打开系统文件选择器。
- `imagePathFor` 按 `image_path_style` 设置生成 `note`（相对笔记目录，`../attachments/x.png`）、`vault`（库根相对）、`name`（仅文件名）三种引用。粘贴与插入统一得到 `![[...]]`，不是标准 `![](...)`。
- `assetUrl.ts` 的 `assetSrc`/`vaultFileUrl` 把本地 ref 变成 `vault-file:///asset?vault=…&ref=…&dir=…&pv=…`；`bumpAssetEpoch` 在日记锁定/解锁后让 URL 失效重建。
- 阅读正文与编辑图片卡共用 [图片预览](renderer.md#文档视口)。`data-original` 供查看器打开原图。表格行内 HTML 使用原生懒加载。
- 编辑态：`collectEmbeds` 识别 `![[...]]` 与 `![alt](src)`。独占嵌入用整行卡片；混排嵌入原位显示，选区触及才露出对应源码。卡片复用尺寸、题注、复制和删除操作。
- 单图语法 ![[target|label|align|size]]。仅独占行支持左右或居中对齐，默认居中省略。题注随图宽折行。居中拖动宽度变化翻倍，靠边只留可动侧手柄，支持方向键和 Home/End。
- 阅读态：`embedRule` 只处理图片和外链卡片并直接输出 HTML。`hydrateMarkdown` 负责图片和链接交互。
- 尺寸 token 由 `imageSize.ts` 的 `parseImageAlt`/`parseSizeToken` 解析（`宽` 或 `宽x高`），`withSizeInAlt`/`serializeEmbedSpec` 写回；渲染前图片经 `clampImageSize`（下限 80、无上限）、白板经 `clampEmbedSize`（300–600）收敛。两者不要混用：白板默认宽度就是 `EMBED_SIZE_MAX`。
- .md-embed-frame 不裁剪浮栏，内卡裁圆角。工具栏用 Button。编辑态 mountEmbedCard 使用 sync 和 flushSync 避免重建时闪烁。
- **点图看大图**：三处共用 `ImageViewer`（交互与层级见 [renderer.md](renderer.md)「覆盖层」）。阅读态 `markdownHydration.onOpenImage` 收集整篇 `.md-embed-card-image img` 序列；编辑态 `EmbedCard.onOpenImage` 只送单张；状态归 `NoteEditor`。

## 9. 保存、CRLF、外部重载与视图切换

- **自动保存**：每次非 remote 的 `docChanged` 调 `scheduleSave`（置 dirty + `useAutosaveTimer` 重排，延迟取 `autosave_delay`）。`doSave` 先清定时器；**存在容器会话时只重排定时、不落盘**（避免保存半提交状态）；其余情况仅在 dirty 时保存，且在 `await` 之前清 dirty，期间的新编辑会重新排一次保存。文件缺失回调 `onNoteGone`，其他保存错误保留 dirty。
- **CRLF**：载入时用 `note.content.includes("\r\n")` 记住 `crlfRef`，CM doc 内始终是 LF；保存时统一替换成 `\r\n`。外部重载时先归一化成 LF 再比较。不要假设 `doc.toString()` 能原样写回文件。
- **Ctrl/Cmd+S**：CM keymap 的 `Mod-s` → `hooks.onSave` → `doSave`；容器字段内的 `Mod-s` 被字段自身拦下，先提交再保存。工作区关闭前先 `commitActiveBlock` 再保存，标签失效后卸载不补写。
- **外部重载/冲突**：`onVaultUpdated` 在 dirty 或存在容器会话时直接跳过；否则读文件、比较后以 `Transaction.remote` + `addToHistory: false` 整篇替换（外部改动不可撤销），`updateListener` 发现所有事务都带 `remote` 标注时不触发自动保存。目前没有「双方都改」的合并 UI：有未保存修改时外部改动被忽略。
- `modeScroll.ts` 按源码行范围对齐中线，首尾贴边。阅读选区按块内文本定位，无法映射时回到可见正文。切换前保留原画面，等阅读折叠完成或 CM 实测后再显示。图片加载时短暂校正，用户操作即停止。
- **大纲**：阅读用 `hd-N`，编辑用源码行号。`outlineScroll.ts` 统一中线参照。逐帧实测落位，失败由 CM 居中，滚动中保持点击项。留白不足时折叠，多出 24px 恢复偏好。独立标签的纸面在两种视图外按正文宽度绘制，内嵌手帐沿用原底纸。
- **拖动滚动条**：主编辑区保留原生滑块外观，`editorScrollbar.ts` 在滚动条槽内接管拖动。位移按帧换算为滚动增量，沿用 CodeMirror 校正后的当前位置。
- **折叠**：`folds.ts` 按笔记、标题级别、文本和出现序号保存到 `ui_md_folds`。阅读折叠 `.md-fold-body`，编辑用 `headingFolds.tsx` 解析顶层章节并替换正文，切换重读折叠集。大纲跳转先展开祖先。代码块独立用 `codeFoldField`。

## 10. 不变量与坑

1. **每窗格一个主 `EditorView`**。提示块正文的临时视图随块会话销毁。分屏会话独立。
2. **Markdown 源唯一**：widget/会话不保存内容，提交必须写回 CM doc，保存只序列化 doc。不要为卡片另建状态再「同步」。
3. **阅读视图渲染 `docText` 快照**，只在切换模式、外部重载、任务勾选时刷新；不要指望阅读态实时反映编辑中的 doc。
4. **widget 比较内容而非绝对位置**：`eq` 比语言/正文/表格内容/session/target（行内 `MathWidget` 是例外，它比点击锚点），块位置一律在提交时用 `view.posAtDOM` + `blockAt` 反查。存绝对位置会在上方编辑后指向错误内容。
5. **同一 `EditorView` 最多一个活动块**。提示块草稿写回前，先提交草稿内的活动字段。
6. **块是黑盒**：`focusedBlockKeydown` 吞掉可打印字符与 `Tab`；块边界 Backspace/Delete 第一次只聚焦、第二次才删；删除统一走 `deleteBlockSource`（会连带吃掉相邻换行），不要自己拼 `from`/`to`。
7. **方向键不能进入隐藏源码**：`atomicRanges` 跳过整块与链接边界；渲染态表格的 `tableTab` 返回 `true` 但不移动光标；块内移动由 `focusAdjacentBlock`/`moveOutOfBlock` 负责。
8. **提示块禁止新增嵌套提示块**。正文隐藏对应插入项，正文与主编辑器均按语法树校验，保留已有内容和围栏中的示例。
9. **粘贴/插入图片产出 `![[target]]`**（不是 `![]()`）；ref 是库内正斜杠相对路径，显示时才转 `vault-file://`（开发单根日记用 `diary-file://`）；私有仓库未解锁会 toast 失败，别吞异常。
10. **React 严格模式**：`MarkdownPreview` 在折叠 effect 清理时还原节点，折叠按钮用 portal 挂载。`mountEmbedCard` 用 rAF 延后 `createRoot`（react#37804），`NoteEditor` 的建视图 effect 用 `cancelled` 防泄漏。
11. **块级 decoration 必须来自 StateField**（`decorationsField`），不能由 ViewPlugin 动态给出；ViewPlugin 只做 `parseViewportOnDemand`、聚焦高亮这类无 block decoration 的事。
12. **外部重载不写回**：`Transaction.remote` 的 update 不排自动保存；有 dirty 或容器会话时 watcher 更新被忽略；会话字段遇到 remote 事务直接清空。
13. **任务勾选按渲染范围定位**。阅读视图用整篇源码，编辑态提示块只查自身的 `TaskMarker` 并改一个字符，避免引用层级和围栏示例影响计数。
14. **表格提交要重新解析**。`writeTableCell` 从 DOM 反查 model，末格写入和追加行同一事务。`TableSorting.tsx` 按需挂载 dnd-kit，两个方向独立排序。放下时 `tableStructureFromSession` 先提交草稿，按原文切片重排，一次撤销排序，重开原单元格。拖动期间文档变化则放弃排序。
15. **图片点击交给查看器**。`canEditMarkdownAt` 与表格的 `isActionTarget` 排除图片和操作控件，避免提前进入块编辑。表格图片异步注入，按结构选择器判断。

## 11. 改动地图

| 要改什么 | 先看哪个文件 |
|---|---|
| 阅读视图的 Markdown 语法/输出 | `src/components/editor/markdown.ts`（core/inline/renderer 规则），再看 `src/components/editor/MarkdownPreview.tsx` |
| 编辑态显隐、卡片替换、性能 | `src/components/editor/livePreview.ts`（`buildDecorations`、`computeWindow`、`needsFullRebuild`） |
| 某类块的点击进入/写回/焦点 | 对应 widget（`src/components/editor/blockRender.ts`、`mathRender.ts`）+ `src/components/editor/blockSession.ts` |
| 右键菜单项 | `src/components/editor/blockMenu.tsx` + `src/components/editor/containers/` 下对应 spec 的 `menu` |
| 键盘行为（Esc/Enter/Tab/方向键） | `src/components/editor/containers/bind.ts`（容器内）、`blockFocus.ts`（块聚焦）、`cmExtensions.ts`（全局 keymap） |
| 新增一种块类型 | 第 7 节入口清单，起点 `src/components/editor/blockState.ts` 与 `blockModel.ts` |
| 嵌入卡片行为/加载/缓存 | `src/components/embeds/EmbedCard.tsx`、`src/components/embeds/loader.ts`、`src/components/embeds/model.ts`；编辑态在 `livePreview.ts` 的 `EmbedPreviewWidget` |
| 图片路径/尺寸/附件 | `src/components/editor/imagePath.ts`、`imageSize.ts`、`cmExtensions.ts` 的粘贴/拖放、`electron/main.ts` 的 `vault:save-attachment` |
| 点图看大图 / 图片查看器 | `src/components/ImageViewer.tsx` + `src/lib/useImageZoom.ts`；阅读态 `markdownHydration.ts` 的 `onOpenImage`、编辑态 `EmbedCard.tsx` 的 `onOpenImage`、状态在 `NoteEditor.tsx` |
| 自动保存/CRLF/外部重载 | `src/components/editor/NoteEditor.tsx`（`doSave`/`scheduleSave`/`onVaultUpdated`）、`src/lib/useAutosave.ts` |
| 阅读⇄编辑锚点、大纲、折叠 | `src/components/editor/modeScroll.ts`、`NoteEditor.tsx`、`MarkdownPreview.tsx`、`folds.ts` |

## 12. 验证

自动检查只跑 `npm run verify`（TypeScript、文档与复用检查）。UI 由用户手动验收。

UI 手测清单（按风险排序）：

1. 阅读⇄编辑对照正文、选区、同名章节折叠与大纲跳转。测分屏浮栏收纳、格式叠加撤销、中文组词、`/` 过滤插入及取消。
2. 表格在分屏和宽表下反复进出，检查列宽、行高和滚动位置。试空格、长链接、中文输入、箭头换格、末格 Tab、格内换行、右键插删。拖动和双击调宽后检查草稿、撤销、重置、重开、阅读态和损坏注释回退。
3. 代码：角标和菜单行数、点击具体行、语言切换、复制、折叠/展开、Tab 缩进、编辑源码。
4. 提示块手测单击定位、浮栏换类型、右键和键盘入口、深浅色长文、逐层退出、撤销、表格列宽、快速引用与嵌套拦截。
5. 公式：行内 `$…$` 可点、`$$` 块点击进入 TeX 编辑、KaTeX 出错不炸页面。
6. 嵌入：独占与混排图片/note/canvas/PDF/链接各一张，测同一行的重复嵌入与带括号的图片路径；打开、改尺寸、改题注、删除和原位编辑源码。
7. 图片排版：对齐左/中/右（阅读态与编辑态位置一致）、题注输入与清空、拖左右手柄改宽（居中时两侧对称、左对齐只有右手柄）、拖动时工具条隐藏、`Ctrl/⌘+Z` 一步撤回、源码写成 `![[x|题注|right|520]]` 且默认状态不写任何字段。
8. 图片：剪贴板粘贴、拖放、插入弹窗三条路径都能落盘并显示，引用风格随 `image_path_style` 变化。
9. 自动保存：输入后等 `autosave_delay`、Ctrl/Cmd+S、外部改文件、切走再切回；CRLF 文件保存后仍是 CRLF。
10. 分屏：两个窗格各自打开块编辑、互不抢焦点，工具栏与模式切换只作用于聚焦窗格。
