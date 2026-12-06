# 编辑器子系统

> 读完本文应能回答：Markdown 如何变成阅读视图与编辑视图、两条管线哪些共享哪些不能合并、块编辑会话如何开始与结束、五类块容器各管什么、嵌入/图片/公式/提示卡在哪实现、改不同需求该看哪些文件、哪些不变量与坑不能碰。
>
> **目录**：适用场景 · 数据源与双管线 · 文件职责 · 阅读管线 · 编辑管线 · 块会话 · 容器注册表 · 嵌入 / 图片 / 附件 · 保存与视图切换 · 不变量与坑 · 改动地图 · 验证

## 1. 适用场景与相关文档

改动「阅读/编辑」行为从这里起步：Markdown 渲染、块级编辑（表格/代码/callout/公式/嵌入）、图片与附件、自动保存、阅读⇄编辑切换。先判断属于阅读管线还是编辑管线，再按第 3 节分组表定位。

相关：[总览](./overview.md)、[渲染层](./renderer.md)、[UI kit](../guides/ui-kit.md)、[recipes](../guides/recipes.md)、[主进程](./main-process.md)、[块重构（历史）](../design/editor-block-refactor.md)。

## 2. 数据源与双管线

**Markdown 源码是唯一持久化数据。** 打开笔记时 `window.desktop.readNote` 返回字符串，保存时 `window.desktop.saveNote` 把字符串写回 `.md` 文件；SQLite 里的笔记表只是索引。两条管线都从这同一个字符串出发，都不产生第二份文档状态。

| 管线 | 机制 | 产物 |
|---|---|---|
| 阅读 | markdown-it 一次性把源码渲染成 HTML 字符串 | React `dangerouslySetInnerHTML` + `hydrateMarkdown` 行为补挂 |
| 编辑 | 一个 CodeMirror 6 `EditorView`，doc 就是源码 | decoration 隐藏标记、block widget 显示卡片、局部 input/textarea 编辑块内容 |

**共享的逻辑**（改一处两边都会受影响）：

- `markdown.ts` 的 `renderMarkdown` / `renderInlineMarkdown`：阅读视图、`CalloutWidget`（callout 卡片正文）、`TableWidget`（单元格内联 markdown）共用。
- `markdownHydration.ts`：阅读视图、`TableWidget`、`CalloutWidget` 共用同一套后处理（callout 图标、嵌入卡片挂载、点击分发）。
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
| 模型/解析 | `src/components/editor/tableLayout.ts` | 阅读与编辑共用的列宽注释格式、校验和像素范围。 |
| 模型/解析 | `src/components/editor/mathModel.ts` | `$$` 块索引 `mathBlocksField`，增量扫描。 |
| 模型/解析 | `src/components/editor/embedBlockModel.ts` | 单行内 `![[...]]`/`![](...)` 的收集、独占行判定。 |
| 模型/解析 | `src/components/editor/callouts.ts` | callout 类型族、默认标题、`parseCalloutLine`、正文 `>` 前缀剥离/还原。 |
| 模型/解析 | `src/components/editor/linkResolver.ts` | wikilink 目标解析与相对 `.md` 链接转绝对路径。 |
| 实时预览 | `src/components/editor/livePreview.ts` | decoration StateField、增量重建窗口、块 widget 挂载、`atomicRanges`。 |
| 实时预览 | `src/components/editor/codeHighlight.ts` | highlight.js 注册与 `highlightCode`（含大小上限）。 |
| 实时预览 | `src/components/editor/codeLanguages.ts` | 代码块语言候选列表（不引入 highlight.js）。 |
| 块会话 | `src/components/editor/blockActions.ts` | 结构操作与源码态操作：插入块/段落、表格行列、语言/折叠、删除块。 |
| 块会话 | `src/components/editor/blockMenu.tsx` | 右键菜单骨架，拼装 `ContainerSpec.menu` 与公共项。 |
| containers | `src/components/editor/containers/registry.ts` | 按 `BlockKind` 注册/查找 `ContainerSpec`。 |
| containers | `src/components/editor/containers/types.ts` | `ContainerSpec`/`ContainerEntry`/`ContainerMenuContext` 契约。 |
| containers | `src/components/editor/containers/bind.ts` | 所有容器字段统一的按键、焦点、auto-grow 协议。 |
| containers | `src/components/editor/containers/code.ts` 等五个 spec | 每类块的进入目标、源码锚点、专属菜单与删除文案。 |
| 渲染 | `src/components/editor/blockRender.ts` | code/table/callout 三类 block widget（卡片、局部编辑器、提交）。 |
| 渲染 | `src/components/editor/mathRender.ts` | 行内 `MathWidget` 与 `$$` 块 `MathBlockWidget`。 |
| 渲染 | `src/components/editor/calloutSubEditor.ts` | callout 正文的嵌套迷你 live-preview 编辑器。 |
| markdown | `src/components/editor/markdown.ts` | markdown-it 工厂：插件、core/inline/renderer 规则、frontmatter 与大纲。 |
| markdown | `src/components/editor/MarkdownPreview.tsx` | 阅读视图：渲染、标题折叠、大纲高亮、滚动容器。 |
| markdown | `src/components/editor/OutlineCard.tsx` | 浮层大纲卡片，两种模式共用外观。 |
| markdown | `src/components/editor/folds.ts` | 标题折叠状态（localStorage `ui_md_folds`）与折叠键生成。 |
| hydration | `src/components/editor/markdownHydration.ts` | 渲染后处理：callout 图标、嵌入卡片挂载、链接/任务点击分发。 |
| 工具 | `src/components/editor/taskToggle.ts` | 按序号翻转源码中的任务复选框。 |
| 工具 | `src/components/editor/InsertModal.tsx`、`insertContent.ts` | 工具栏和右键共享插入清单、段落级落点及块会话入口。 |
| 工具 | `src/components/editor/markdown-plugins.d.ts` | 第三方 markdown-it 插件的类型声明。 |
| 资源 | `src/components/editor/assetUrl.ts`、`imagePath.ts`、`imageSize.ts` | 本地资源 URL、附件引用风格、图片尺寸 token。 |
| 资源 | `src/components/embeds/model.ts`、`src/components/embeds/EmbedCard.tsx`、`src/components/embeds/embedMount.tsx`、`src/components/embeds/loader.ts` | 嵌入 spec 与卡片、独立 React root 挂载、按目标类型加载。 |

## 4. 阅读管线

`MarkdownPreview` 调用 `renderMarkdown(content, assetContext)`，得到 `{ html, frontmatter, outline }`。各处理落在下面这些阶段；表格行的先后是 `markdown.ts` 里的书写/注册顺序，只有「行内规则」那一行同时就是匹配优先级。

| 阶段 | 处理 | 位置与符号 |
|---|---|---|
| 预处理（`md.render` 之前） | 剥离并解析 frontmatter（js-yaml，失败不报错） | `stripFrontmatter` / `FRONTMATTER_RE`；卡片 `FrontmatterCard`（阅读与编辑视图共用，受 `show_frontmatter` 设置控制） |
| 解析 · 插件（`md.use`） | `==高亮==`、任务列表、KaTeX 的 `$...$` 与 `$$...$$`（`throwOnError: false`） | `markdown-it-mark`、`markdown-it-task-lists`（`enabled: true, label: true`）、`@mdit/plugin-katex` |
| 解析 · 行内规则（按此优先级依次尝试） | `#tag` → `![[target\|label\|尺寸]]` 嵌入 → `[[target\|alias]]` wikilink → 标准 link | `tagRule`（`tag`）、`embedRule`（`wikilink_embed`）、`wikilinkRule`（`wikilink`），都用 `inline.ruler.before` 插在 `link` 之前 |
| 解析 · 块规则与 core（`block` 之后） | 识别顶层表格的列宽注释并关联表格 token，保留行号映射 | `island_table_layout`；`table_open` 据此输出 `colgroup` |
| 解析 · core 规则（都挂在 `inline` 之后） | callout 块改写；独占行的图片/嵌入加居中 class；短表格单元格加 `md-cell-nowrap` | `transformCallouts`（`callouts`）、`standalone_images`、`table_nowrap`；三者互不依赖，都只读已解析 token |
| 解析 · core 规则（`ruler.push`，排在 core 链末尾） | 标题 id 与大纲 | `heading_outline`（写入 `env.outline`，id 形如 `hd-N`） |
| 渲染 · renderer 规则 | wikilink、嵌入、图片、tag 药丸、表格滚动框、代码高亮 | `wikilink` / `wikilink_embed` / `image` / `mdtag` / `table_open`+`table_close` 规则；代码高亮走 markdown-it 的 `highlight` 选项 → `highlightCode`（超过 `CODE_HIGHLIGHT_LIMIT` 只转义） |
| 后处理（React 侧） | 标题折叠、大纲高亮、行为补挂、任务点击 | `MarkdownPreview` 的 layout effect + `OutlineCard` + `hydrateMarkdown`（callout 图标、`.md-embed-pending` → `mountEmbedCard`、wikilink/链接/任务点击分发） |

图片的尺寸在这里确定：`md.renderer.rules.image` 用 `parseImageAlt` 从 alt 尾部取 `宽`/`宽x高` token，`imageSizeAttrs` 输出 `width`/`height`，本地 ref 由 `vaultFileUrl` 变成 `vault-file://`；没有 `assetContext` 时输出 `md-img-missing`。嵌入尺寸同理走 `parseEmbedSpec`/`clampEmbedSize`。

要点：`renderMarkdown` 通过模块级 `assetCtx` 传上下文，**只在一次同步渲染期间有效**，不要跨调用缓存它。嵌入的 `canvas`/`note`/`pdf` 在 HTML 里只是 `.md-embed-pending` 占位，真正的卡片由 `hydrateMarkdown` 异步挂载；`image`/`link` 直接输出 HTML。任务勾选不修改 DOM，而是 `hydrateMarkdown` 算出局部序号交给 `NoteEditor.handleToggleTask`，再由 `toggleTaskInSource` 重写整篇源码。

## 5. 编辑管线

`NoteEditor` 用 `EditorState.create({ doc: note.content, extensions: [...buildExtensions(hooks, options), updateListener] })` 建唯一的编辑视图。`buildExtensions` 的顺序是有意的：

**嵌入模式**：`NoteEditor` 可传 `embedded` / `initialMode` / `renamable` 挂在模块页（目前是养生日记的今天页）。嵌入时隐藏返回资料库、关闭、分屏与内联重命名，工具栏只保留编辑/阅读切换与插入，并使用独立 toolbar scope。嵌入编辑器不会收到 App 级切换阅读/编辑快捷键，模块页需自己做入口。

1. `schemeCompartment` / `indentCompartment` / `wrapCompartment`（运行时可 reconfigure，不重建视图）。
2. `history()`、`dropCursor()`、`allowMultipleSelections`、`bracketMatching()`、`search({ top: true })`；**刻意不加 `drawSelection()`**，让选区严格贴合可见文字，不覆盖被隐藏的行首语法。
3. `markdown({ base: markdownLanguage, codeLanguages: languages })`：必须用 GFM 语言（`Table`/`TaskMarker`/`StrikethroughMark` 节点来自它）。
4. `syntaxHighlighting(highlightStyle)` + `editorTheme`：颜色全部来自 `src/index.css` 的 CSS 变量。
5. `livePreview(hooks)`：返回 `focusedBlockField`、`blockSessionField`、`codeFoldField`、`mathBlocksField`、decoration StateField、`parseViewportOnDemand()`、`atomicRanges`、Ctrl/Cmd+点击链接的 DOM handler。
6. 粘贴/拖放图片、`focusedBlockHighlighter`、`Prec.highest` 的块键盘处理、`Prec.high` 的 Tab/方向键 keymap、`Prec.highest` 的 `Mod-s`/`Mod-b`/`Mod-i`，最后才是 `defaultKeymap`/`historyKeymap`/`searchKeymap`/`indentWithTab`。

**decoration 计算**：`livePreview` 的 `decorationsField` 是 StateField——块级 decoration 不能来自 ViewPlugin。`buildDecorations` 分四段：语法树遍历（标题行 class、列表符号、任务框、行内链接、callout/table/code 的整块 replace、标记隐藏）、`mathBlockRefs` 的 `$$` 块、frontmatter（默认整块换成只读卡片，选区进入块内时退回源码行）、逐行 regex 与嵌入（`collectRegexDecorations` + `collectEmbeds`）。增量更新走 `needsFullRebuild`（结构字符、超 2000 字符、fold/source effect 触发全量）→ `computeWindow`（选择、变更、容器会话、折叠涉及的行窗口）与 `treeAdvanceWindow`（后台解析推进）→ `mergeDecorations` 只替换窗口内的装饰。`parseViewportOnDemand` 在滚动停稳后用 `forceParsing` 补齐可见区。代码、表格和有已知尺寸的独占嵌入提供高度估算，减少拖动滚动条时的锚点校正。

**编辑视图 frontmatter 卡片**：`show_frontmatter` 打开且 YAML 可解析出至少一个键时，`FrontmatterWidget` 用 `Decoration.replace({ block: true })` 替换整个 `--- … ---` 块，渲染与阅读视图相同的 `FrontmatterCard`（独立 React root）。位置 0 不算「进入块内」，所以卡片可见；`NoteEditor` 在打开带 frontmatter 的笔记时把初始光标放到正文第一行，避免第一次按键在不可见的顶部写坏元信息。卡片头部的「源码」按钮把光标放到开分隔符之后，卡片撤回、原始 YAML 带 `.cm-md-frontmatter` 行样式出现，点回正文后卡片恢复。设置切换经 `refreshLivePreview` effect 全量重建装饰，不重建编辑器。空块、解析失败或 YAML 为空时保持源码，不隐藏内容。

**块 widget 与原子范围**：`CodeBlockWidget`、`TableWidget`、`CalloutWidget`、`MathBlockWidget`、`EmbedPreviewWidget`、`FrontmatterWidget` 都以 `Decoration.replace({ block: true, widget })` 替换整块源码；`atomicRanges` 只收集 `spec.block && spec.widget` 的区间，所以块被替换时方向键跨过它，源码会话或选中块时 replace 消失、原子性解除。widget 的 `eq` 按内容与语义比较（语言/正文/表格内容/session id/target），不比绝对位置，因此上方编辑把 widget map 到新位置时不会重建正在编辑的块（行内 `MathWidget` 例外：比构造时记录的点击锚点）。

**表格的 DOM 复用**：`TableWidget.updateDOM` 在块起点、行列数、编辑态与资源上下文一致时接管旧 DOM，按需重绘单元格并移动唯一的 `<textarea>`。`TableWidget.source` 参与 `eq`，因此改空格、对齐或列宽也能走 `adopt`。

**选区与焦点映射**：会话里的 `anchor`/`restore` 是逻辑源码位置，`beginBlockSession`/`endBlockSession` 用 `caretOutsideBlock` 找块后的可见行；提交后用 `outsideCaretAfterChanges` 计算提交后的落点；`commitActiveBlock(view, focusView, preserveSelection)` 的 `preserveSelection` 让「点击别处」这类外部提交不覆盖刚设好的新选区。唯一持有 DOM 焦点的是当前活动的局部控件；主 CM 只在源码会话或普通文本时真正聚焦。

## 6. 块会话生命周期

**块布局**：`blockLayout.ts` 统一解析表格、独立公式、代码、Callout 和独占一行的嵌入附带的 `island-block` 注释。注释与块隔一空行，随块选中、复制和删除。Callout 正文通过原有写回机制保留 `>` 前缀。`align`、`caption` 和 `w` 仅保存已设字段，缺失时使用默认布局。顶层表格继续读取旧 `island-table`，修改布局时合并。独占一行的 Wiki 图片沿用引用内的对齐和题注。阅读解析仍禁用原始 HTML。

**阅读与编辑外观**：共用正文尺寸、属性卡、代码语言角标、表格换行规则、行内样式和提示卡类型图标。代码行数进右键菜单，公式输入区仅在编辑时展开，块焦点用内描边。编辑器按语法树显示列表编号、引用边线和分隔线，选择进入标记时恢复源码。

`BlockSession`（`blockState.ts`）字段：`id`（单调递增，旧回调靠它失效）、`kind`、`mode`（`container` 卡片内编辑 / `source` 整块源码）、`from`/`to`（随 `ChangeSet` 映射）、`anchor`（逻辑锚点）、`restore`（无改动退出时光标回到哪）、`target`（具体单元格/行/标题/正文）。一个 `EditorView` 同时最多一个会话；`activeEditors` 是 `WeakMap<EditorView, ActiveBlockEditor>`，`registerBlockEditor` 由 widget 在 `toDOM` 时注册、`destroy` 时注销。

进入方式：

- **单击卡片**：`CodeBlockWidget`/`TableWidget`/`CalloutWidget` 的 `mousedown` 把点击点映射成 `BlockTarget`，再调 `activateBlockFromDom`（先提交已有会话，再用 `view.posAtDOM` 重新解析当前 `BlockRef`，最后 `beginBlockSession`）。
- **右键**：先定位所在编辑视图，再用 `blockMenuItems` 拼块菜单或用 `editorContextActions` 拼正文菜单。正文插入、顶栏和 Callout 浮栏共用类型清单。选择期间保留草稿，确认后在捕获位置所属段落后插入并进入新块会话。阅读态确认后才切换编辑。
- **方向键**：`focusAdjacentBlock`/`blockBoundaryKeydown` 先把块标成 `focusedBlock`（描边、光标隐藏），再按 Enter 或 Ctrl/Cmd+Enter 由 `editFocusedBlock` 走 `ContainerSpec.entry`；`container: false` 的嵌入直接进源码会话。
- **浮栏**：`BlockToolbar.tsx` 按悬停、选中与编辑状态定位块，优先放上方，再翻到下方或停靠页头工具区。Callout 子编辑器使用自己的块坐标。题注和大小弹窗打开时保留当前草稿。

写入与退出：

- 草稿只存在 DOM 里，不逐键 dispatch。提交时 widget 重新解析 `BlockRef`（`writeCodeBody`、`writeTableCell`、`writeCallout`、`writeMathBody`），把规范化后的文本与当前内容比较：**未变化走 `closeUnchangedSession`（不产生事务，恢复 `restore` 光标）**，有变化则一个事务里同时写 changes、`setBlockSession(null)`、提交后的选区（除非 `preserveSelection`）。
- 没有「丢弃草稿」的通用路径：容器字段的 Esc 也是提交（`bindContainerField`）；只有源码会话的 Esc（`exitBlockEdit`）只是关闭会话，因为源码本来就是实时编辑。表格已提交的单元格不会因后续取消而回滚。
- 焦点兜底：`commitContainerOnFocusOut` 在 rAF 后检查 session id 和真实 `document.activeElement`，编辑器外点击不调用 `view.focus()`，让侧栏/工具栏正常取焦点。`NoteEditor.handleEditorMouseDownCapture` 则在「有容器会话且点在普通文本上」时先 `preventDefault` 设好新选区，再以 `preserveSelection` 提交旧草稿——保证第一次点击就落到目标位置。

键位协议：

| 场景 | 键 | 行为 |
|---|---|---|
| 容器字段 | `Esc` / `Ctrl/Cmd+Enter` | 提交并退出（`commit(true)`） |
| 容器字段 | `Ctrl/Cmd+S` | 先提交，再 `hooks.onSave()` |
| 容器字段 | `Enter` | 按 `ContainerField.enter`：`newline`（代码正文）/ `focus`（callout 标题→正文）/ `commit`（表格单元格） |
| 容器字段 | `Tab` / `Shift-Tab` | 按 `tab`：`indent`（代码块缩进）/ `focus`（callout 标题↔正文）/ `cells`（表格相邻格，末格追加一行） |
| 容器字段 | `Shift+Enter` | 表格单元格：格内换行（源码写 `<br>`，阅读视图按硬换行渲染）；其他字段不特殊处理 |
| 表格单元格 | 方向键（光标已在格边） | 提交并移到相邻格；移出网格则提交并退出 |
| 表格单元格 | 单击另一格 | 提交并移过去；单击当前格只把光标放进去 |
| 表格右键 | 任意状态 | 目标格描边 + 菜单顶部坐标；编辑态也能插删，动作先写回当前格再改结构 |
| 聚焦块 | `Enter` / `Shift+Enter` | 在块下方 / 上方插入段落 |
| 聚焦块 | `Delete`/`Backspace` | 删除整块（`deleteBlockSource`） |
| 聚焦块 | 方向键 | 离开块或跳到相邻块 |
| 聚焦块 | `Tab` | 进入浮栏。左右键切换按钮，`Esc` 依次关闭弹层、返回块、离开块 |
| 源码会话 | `Esc` | `exitBlockEdit`；选区离开块范围时 `blockSessionField` 也会自动清空 |

## 7. 容器注册表

`containers/registry.ts` 注册五类 `ContainerSpec`。`entry` / `sourceAnchor` 定位容器内编辑与源码，`presentation` / `primaryCommands` 声明布局能力与浮栏主操作。`blockMenu.tsx` 和 `blockToolbarActions.tsx` 复用 `menu` 命令。修改布局或语言经 `containerCommand.ts` 提交并恢复活动字段；表格右键按指向的格操作。

| spec | 文件 | 分工 |
|---|---|---|
| code | `containers/code.ts` | 进入正文起点；菜单：语言、复制、折叠 |
| table | `containers/table.ts` | 从 `[data-cell-row]`/`[data-cell-col]` 定位单元格；菜单：行列增删、对齐、删除 |
| callout | `containers/callout.ts` | 正文是主编辑面；标题靠点击标题进入（`target.part: "title"`），标题上 Tab/Shift+Tab 都前进到正文；菜单：类型切换 |
| math | `containers/math.ts` | 进入 TeX 正文偏移；复制 TeX |
| embed | `containers/embed.ts` | `container: false`，只有源码入口；菜单：复制语法（源码态为空） |

`containers/bind.ts` 是所有容器共用的键位/焦点协议；`ContainerField` 的 `enter`/`tab` 策略与 `nextField`/`onTab` 回调决定了上面那张键位表。

新增一种块类型需要动的入口（只列位置，步骤见 [recipes](../guides/recipes.md)）：`blockState.ts` 的 `BlockKind`/`BlockTarget` → `blockModel.ts` 的 `BlockRef` 联合与 `blockAt` → 新模型文件（参照 `mathModel.ts`）→ `blockRender.ts` 或 `mathRender.ts` 的 widget → `livePreview.ts` 的 `buildDecorations`（新 replace 分支）、`computeWindow`/`renderBlockRangeAt`（增量窗口）→ 在 `src/components/editor/containers/` 新增 spec（参照 `containers/math.ts`）并在 `registry.ts` 注册 → `blockSession.ts` 的初始文本与写回函数 → i18n 文案与 `src/index.css` 卡片样式。

## 8. 嵌入、图片与附件

链路：`saveAttachment`/`pickAttachment` 落盘 → `imagePathFor` 生成引用 → 源码里写入 `![[target]]` → 渲染时 `assetUrl.ts` 转成 `vault-file://` URL；编辑态由 `embedBlockModel` 解析同一段源码。

- `window.desktop.saveAttachment(vaultPath, ext, bytes)` 把剪贴板图片写成 `<vault>/<attachments_dir>/<YYYY-MM-DD-HHmmss>.<ext>`，返回 vault 相对、正斜杠的 ref；私有仓库走加密分支并要求已解锁。「插入图片」直接调用 `window.desktop.pickAttachment` 打开系统文件选择器。
- `imagePathFor` 按 `image_path_style` 设置生成 `note`（相对笔记目录，`../attachments/x.png`）、`vault`（库根相对）、`name`（仅文件名）三种引用。粘贴与插入统一得到 `![[...]]`，不是标准 `![](...)`。
- `assetUrl.ts` 的 `assetSrc`/`vaultFileUrl` 把本地 ref 变成 `vault-file:///asset?vault=…&ref=…&dir=…&pv=…`；`bumpAssetEpoch` 在私密仓库锁定/解锁后让 URL 失效重建。
- 编辑态：`collectEmbeds` 识别 `![[...]]` 与 `![alt](src)`。独占嵌入用整行卡片；混排嵌入原位显示，选区触及才露出对应源码。卡片复用尺寸、题注、复制和删除操作。
- 单张图片的三项排版：**对齐**（`left`/`center`/`right`，只对独占整行的 `![[...]]` 开放——`EmbedPreviewWidget` 用 `justify-content` 移动整行，阅读态用 `.md-embed-align-*` 改 margin）、**题注**（复用 label，显示在图片下方，`width:0;min-width:100%` 让它按图片宽度折行而不撑宽卡片）、**宽度**（卡片左右拖动手柄：居中时宽度按 ×2 变化、左/右对齐只保留能动的那一侧；`role="slider"` + 方向键/Home/End 保键盘可达，拖动时隐藏工具条）。默认居中且不写源码，段序固定为 `target|label|align|size`，例：`![[海边.png|图 1|right|520]]`。
- 阅读态：`markdown.ts` 的 `embedRule`/`wikilink_embed` 规则对 `image`/`link` 直接输出 HTML，对 `canvas`/`note`/`pdf` 输出占位，再由 `hydrateMarkdown` → `mountEmbedCard` 挂独立 React root；`src/components/embeds/loader.ts` 负责解析目标、缓存与失效，打开动作通过 `EmbedOpenTarget` 交回工作区。
- 尺寸 token 由 `imageSize.ts` 的 `parseImageAlt`/`parseSizeToken` 解析（`宽` 或 `宽x高`），`withSizeInAlt`/`serializeEmbedSpec` 写回；渲染前图片经 `clampImageSize`（下限 80、无上限）、白板经 `clampEmbedSize`（300–600）收敛。两者不要混用：白板默认宽度就是 `EMBED_SIZE_MAX`。
- 卡片外壳 `.md-embed-frame` 是不裁剪的定位上下文：卡片自己 `overflow:hidden` 裁图片圆角，工具条挂在 frame 上才不会被窄图截断（工具条 `left:50%` + `translateX(-50%)` 居中，可以长出卡片两侧）。工具条按钮统一用 `Button`（`ghost` / 删除用 `ghost-danger`，`size="icon-sm"`），只有「打开」是文字按钮。编辑态 `mountEmbedCard(..., { sync: true })` 用 `flushSync` 同步挂载：否则每次重建卡片会空一帧，高度塌陷看起来就是「松手闪一下」。
- **点图看大图**：三处共用 `ImageViewer`（交互与层级见 [renderer.md](renderer.md)「覆盖层」）。阅读态 `markdownHydration.onOpenImage` 收集整篇 `.md-embed-card-image img` 序列；编辑态 `EmbedCard.onOpenImage` 只送单张；状态归 `NoteEditor`。

## 9. 保存、CRLF、外部重载与视图切换

- **自动保存**：每次非 remote 的 `docChanged` 调 `scheduleSave`（置 dirty + `useAutosaveTimer` 重排，延迟取 `autosave_delay`）。`doSave` 先清定时器；**存在容器会话时只重排定时、不落盘**（避免保存半提交状态）；其余情况仅在 dirty 时保存，且在 `await` 之前清 dirty，期间的新编辑会重新排一次保存。失败时 `VAULT_LOCKED` 只 toast、其他错误按「笔记已删除」处理并回调 `onNoteGone`。
- **CRLF**：载入时用 `note.content.includes("\r\n")` 记住 `crlfRef`，CM doc 内始终是 LF；保存时统一替换成 `\r\n`。外部重载时先归一化成 LF 再比较。不要假设 `doc.toString()` 能原样写回文件。
- **Ctrl/Cmd+S**：CM keymap 的 `Mod-s` → `hooks.onSave` → `doSave`；容器字段内的 `Mod-s` 被字段自身拦下，先提交再保存。Unmount 时先 `commitActiveBlock`、再存一次、再 `destroy`。
- **外部重载/冲突**：`onVaultUpdated` 在 dirty 或存在容器会话时直接跳过；否则读文件、比较后以 `Transaction.remote` + `addToHistory: false` 整篇替换（外部改动不可撤销），`updateListener` 发现所有事务都带 `remote` 标注时不触发自动保存。目前没有「双方都改」的合并 UI：有未保存修改时外部改动被忽略。
- **阅读⇄编辑锚点**：切换前 `captureScrollAnchor(mode)` 记录锚点。阅读→编辑用渲染标题的 `data-source-line` 取源码区段、段内比例与中线 token；阅读画面保留到 CodeMirror 测量定位完成（token 优先，否则区段高度比例；250ms 兜底）再切换。编辑→阅读按源标题行号映射回渲染标题，再恢复滚动与 token。源码与渲染标题序号可能不一致；跨模式定位以 `data-source-line` 为准。
- **大纲**：阅读态用 `env.outline`（`hd-N` id）+ `scrollend` 算高亮；编辑态用 `sourceHeadings`（跳过 fenced code）把 1-based 行号当 id，`jumpToEditHeading` 走 `scrollIntoView(..., { y: "start" })` 并加 `jumpLock` 防抖，只在可能改到标题集合时重扫。
- **拖动滚动条**：主编辑区保留原生滑块外观，`editorScrollbar.ts` 在滚动条槽内接管拖动。位移按帧换算为滚动增量，沿用 CodeMirror 校正后的当前位置。
- **折叠**：阅读态把每个标题的后续兄弟节点包进 `.md-fold-body`，状态由 `folds.ts` 存 localStorage `ui_md_folds`（键 `h{level}:{text}#{occurrence}`），折叠体 `display: none`，大纲跳转前先 `unfoldRef` 展开；编辑态只有代码块折叠（`codeFoldField`），`toggleCodeFoldAt` 先把选区挪到块外。标题折叠只有阅读视图消费。

## 10. 不变量与坑

1. **每个窗格只有一个主 `EditorView`**；不要为块新建常驻 CM 视图。唯一例外是 callout 正文的嵌套视图（`calloutSubEditor.ts`），它有自己的会话与 decoration 栈；分屏是两个独立 `EditorView`，会话互不影响。
2. **Markdown 源唯一**：widget/会话不保存内容，提交必须写回 CM doc，保存只序列化 doc。不要为卡片另建状态再「同步」。
3. **阅读视图渲染 `docText` 快照**，只在切换模式、外部重载、任务勾选时刷新；不要指望阅读态实时反映编辑中的 doc。
4. **widget 比较内容而非绝对位置**：`eq` 比语言/正文/表格内容/session/target（行内 `MathWidget` 是例外，它比点击锚点），块位置一律在提交时用 `view.posAtDOM` + `blockAt` 反查。存绝对位置会在上方编辑后指向错误内容。
5. **同一 `EditorView` 最多一个活动块**：`activateBlockFromDom` 先提交旧会话，`blockSessionField` 只存一个。父 callout 提交前必须 `nested.flushActiveBlock()`，否则子块草稿丢失。
6. **块是黑盒**：`focusedBlockKeydown` 吞掉可打印字符与 `Tab`；块边界 Backspace/Delete 第一次只聚焦、第二次才删；删除统一走 `deleteBlockSource`（会连带吃掉相邻换行），不要自己拼 `from`/`to`。
7. **方向键不能进入隐藏源码**：`atomicRanges` 只覆盖整块 replace；渲染态表格的 `tableTab` 返回 `true` 但不移动光标；块内移动由 `focusAdjacentBlock`/`moveOutOfBlock` 负责。
8. **callout 正文是独立编辑器**：`escapePolicy` 只在子编辑器内部没有活动块/聚焦块时才把 Esc、Ctrl/Cmd+Enter 交给父会话；`onCommit` 用 `queueMicrotask` 推迟，避免在自身 keydown 中销毁 widget。
9. **粘贴/插入图片产出 `![[target]]`**（不是 `![]()`）；ref 是库内正斜杠相对路径，显示时才转 `vault-file://`；私有仓库未解锁会 toast 失败，别吞异常。
10. **React 严格模式**：`MarkdownPreview` 的折叠 effect 有幂等 guard 和 `foldBuildKeyRef`，`mountEmbedCard` 用 rAF 延后 `createRoot`（react#37804），`NoteEditor` 的建视图 effect 用 `cancelled` 防泄漏。重跑 effect 不能重复包折叠体或重复挂 React root。
11. **块级 decoration 必须来自 StateField**（`decorationsField`），不能由 ViewPlugin 动态给出；ViewPlugin 只做 `parseViewportOnDemand`、聚焦高亮这类无 block decoration 的事。
12. **外部重载不写回**：`Transaction.remote` 的 update 不排自动保存；有 dirty 或容器会话时 watcher 更新被忽略；会话字段遇到 remote 事务直接清空。
13. **任务勾选是整篇替换**：`handleToggleTask`/`toggleTaskInSource` dispatch 一个覆盖全文的 change，撤销粒度是整篇，不是单行。
14. **表格提交要重新解析**：`writeTableCell` 用当前 DOM 反查 model；追加行与单元格写入必须在同一事务里，分开 dispatch 会让 widget 中途被拆掉。
15. **图片点击属于查看器，不是块激活**：`blockRender.isActionTarget` 必须排除 `.md-embed-card-image img`，否则 callout / 表格的 `mousedown` 会先 `activateBlockFromDom` 进块编辑，查看器打不开。用结构选择器而非 hydration 打标记（表格图片是异步注入的）。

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
| 阅读⇄编辑锚点、大纲、折叠 | `src/components/editor/NoteEditor.tsx`（`captureScrollAnchor`）、`MarkdownPreview.tsx`（`jumpToHeading`）、`folds.ts` |

## 12. 验证

自动检查只有一条：

```bash
npm run verify
```

它等于 `npm run lint`（`tsc --noEmit`）+ `npm run docs:check`（文档路径、链接、IPC/设置/i18n 契约、生成物新鲜度）。UI 行为不做自动化测试，由用户执行 `npm run electron:dev` 手动验收。

UI 手测清单（按风险排序）：

1. 阅读⇄编辑对照正文、属性卡、标题、列表编号、引用和行内标记；测长文档滚动恢复、分屏折行以及保持源码可编辑。
2. 表格：换格、末格 Tab 追加行、格内换行、右键插删、源码转义与保形；拖列宽后检查撤销、重置、重开、分屏、编辑⇄阅读、源码仅写注释和损坏注释回退。
3. 代码：角标和菜单行数、点击具体行、语言切换、复制、折叠/展开、Tab 缩进、编辑源码。
4. callout：深浅色及长标题、标题和正文编辑、类型切换、正文里嵌套表格/代码/公式/嵌入。
5. 公式：行内 `$…$` 可点、`$$` 块点击进入 TeX 编辑、KaTeX 出错不炸页面。
6. 嵌入：独占与混排图片/note/canvas/PDF/链接各一张，测同一行的重复嵌入与带括号的图片路径；打开、改尺寸、改题注、删除和原位编辑源码。
7. 图片排版：对齐左/中/右（阅读态与编辑态位置一致）、题注输入与清空、拖左右手柄改宽（居中时两侧对称、左对齐只有右手柄）、拖动时工具条隐藏、`Ctrl/⌘+Z` 一步撤回、源码写成 `![[x|题注|right|520]]` 且默认状态不写任何字段。
8. 图片：剪贴板粘贴、拖放、插入弹窗三条路径都能落盘并显示，引用风格随 `image_path_style` 变化。
9. 自动保存：输入后等 `autosave_delay`、Ctrl/Cmd+S、外部改文件、切走再切回；CRLF 文件保存后仍是 CRLF。
10. 分屏：两个窗格各自打开块编辑、互不抢焦点，工具栏与模式切换只作用于聚焦窗格。
