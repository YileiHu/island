# 表格容器升级研究：gogoga Table 源码可借鉴点

> 研究对象：[JackWeiGogoga/gogoga-table](https://github.com/JackWeiGogoga/gogoga-table)（MIT，v0.39.0，`main` 分支 2026-12-05 提交，33 stars）。
> 对照实现：本仓库 `src/components/editor/` 下的表格容器。阅读时间为 2026-12-06，结论基于源码静态阅读，未在 Obsidian 内实测。
> 本文只记录「可以学什么、怎么落到 Island」，不是实施记录；真正动手时按第 5 节分阶段，并同步 `docs/architecture/editor.md`。
> D-170 已重新评估列宽并采用专用注释，当前契约见[编辑器架构](../architecture/editor.md)。第 5 节保留 D-169 的历史选择。

## 0. 结论先行

Island 的表格容器目前是「**把 GFM 表格换成一张可点击的网格，点谁就把谁换成一个 textarea**」。gogoga Table 做的是「**一张常驻的表格实例，一个跟着选区走的输入框**」。两者差距不在功能清单，而在三个结构性选择：

1. **身份**：gogoga 的表格 DOM 只建一次，换格只改 class 和浮层；Island 的 `TableWidget.eq` 把 `activeCell` 算进比较，**每换一格就整表重建 + 全表 markdown 重渲染**。这是当前最大的性能与体验瓶颈。
2. **模型**：gogoga 把表格抽成纯函数模型（`Table` + `ops.ts` 全量返回新表），结构操作、元数据迁移、序列化都在无 DOM 层完成；Island 的结构操作直接在 CM 事务里拼字符串（`rowText`），顺带把用户的空格对齐「洗掉」。
3. **输入**：gogoga 一个输入框跟着选区走，于是方向键、Shift 选区、打字替换、IME、边缘跳格全都自然成立；Island 每格一个新 textarea，交互只能到「Tab 换格」。

按性价比排序，最值得先做的四件事：**换格不重建整表 → 只对有标记的格子跑 markdown → 补方向键/Esc/Delete/多行 → 结构操作走纯函数 + 保形序列化**。

## 1. 研究对象的分层

gogoga-table 共 45 个源文件，三层，边界很干净：

| 层 | 目录 | 内容 | 特点 |
| --- | --- | --- | --- |
| 纯逻辑 | `src/core/` | `table.ts`（模型 + 解析/序列化）、`ops.ts`（53 KB 操作集）、`diff.ts`、`clipboard.ts`、`fill.ts`、`coltype.ts`、`find.ts`（在文档里定位表格） | 不依赖 Obsidian、不碰 DOM，可单测 |
| 编辑器 UI | `src/editor/` | `editor.ts`（6.2k 行，表格实例）、`cell-input.ts`（输入框抽象） | 只认「宿主」接口，不认 Obsidian |
| 宿主适配 | `src/obsidian/` | `live-preview.ts`、`reading.ts`、`host.ts`、`keys.ts` | 把 CM6 装饰、事件拦截、命令注册接到 Obsidian |

磁盘格式仍是标准 GFM：对齐用冒号写法，Markdown 表达不了的东西（列宽、底色、合并、列类型）放在**表格正下方一行 HTML 注释**里：

```markdown
| Plan | Price |
| :--- | ---: |
| Basic | $1 |
<!-- gogoga-table: {"w":[120,null],"bg":{"B2":"yellow"}} -->
```

注释必须在表格**下方**：放上面紧贴表格时，Obsidian 的原生 Live Preview 不把上面几行当表格（`find.ts` 文件头注释、README「What's stored in your notes」）。

## 2. Island 现状盘点

| 关注点 | 现状 | 位置 |
| --- | --- | --- |
| 解析 | 按 lezer `Table` 节点逐行扫 `\|`，保留单元格原始源码（含 `\|` 转义），对齐从分隔行读 | `tableModel.ts:119` `tableModelAt` |
| 嵌套 | 列表/引用里的表格**直接放弃接管**，保持源码 | `tableModel.ts:123` `isNestedInContainer` |
| 渲染 | `Decoration.replace({ block: true })` 整块换成 `<table>`，每格先 `textContent`，再异步 `renderInlineMarkdown` 覆盖，最后整树 `hydrateMarkdown` | `blockRender.ts:412` `TableWidget` |
| 重建条件 | `eq` 比内容 + `sessionId` + `activeCell.row/col/offset` | `blockRender.ts:422` |
| 编辑 | 只有「当前格」有 `<textarea>`；Enter 提交、Tab/Shift-Tab 换格、末格 Tab 追加行、Esc 也是提交 | `blockRender.ts` `makeCell`、`blockSession.ts:199` `writeTableCell` |
| 单元格内容 | 换行被拍平成空格；`\|` 原样显示在编辑框里 | `blockSession.ts:173` `escapeTableCellPipes` |
| 结构操作 | 插/删行列时用 `rowText` 重写**整行**，格式归一为 `\| a \| b \|` | `blockActions.ts:233-414` |
| 菜单 | 右键：上下插行、删行、左右插列、删列、列对齐、删表 | `containers/table.ts` |
| 没有的 | 方向键导航、多格选区、复制粘贴多格、Delete 清空、列宽、底色、合并、全屏、吸顶、排序 | — |

## 3. 值得学的点（按性价比排序）

### 3.1 换格不要重建整张表（最高优先）

**gogoga 怎么做**：`TableEditor` 只建一次 DOM；`markSel()`（`editor.ts:1851`）换格时只做两件事——给旧格去 class、把**同一个输入框** `appendChild` 进新格，再用绝对定位的浮层画选区框。整个 `render()`（`editor.ts:1196`）只在内容/结构真的变了时才跑。

**Island 的问题**：`eq` 把 `activeCell` 算进去，所以 Tab 一下 → widget 不等 → CM 调 `toDOM` 重建 `<table>` → 每个格子再跑一次 `renderInlineMarkdown` + `hydrateMarkdown`。30 行 × 5 列的表，一次换格就是 150 次 innerHTML 渲染 + 一次整树 hydration，还会丢掉横向滚动位置。

**两条路，先做便宜的**：

- **3.1a（P0，不动契约）**：重建不可避免时把成本压到接近零。
  - 只有含 markdown 标记的格子才走 `renderInlineMarkdown`（判据：`[ ] * _ \` $ < ! ~ # \\` 任一），其余 `textContent`。gogoga 的性能章节第一条就是这条（「纯文本/数字格直接显示，不逐格走 Markdown 渲染」）。
  - 按 `cell.text` 缓存渲染结果（`Map<string, string>`，LRU 上限几百条），换格重建时命中缓存直接 `innerHTML`。
  - `hydrateMarkdown` 只对确实注入了链接/图片/公式的格子跑，不要整树跑。
- **3.1b（P1，动契约）**：把 `activeCell` 从 `eq` 里拿掉，widget 内部自己维护选中态（`setActiveCell(row, col)`，由 `livePreview` 的 update 调用或 widget 自己监听 session 变化）。这样换格只剩「移 textarea + 改两个 class」。
  - 代价：`docs/architecture/editor.md` 第 14 条（「追加行与单元格写入必须同一事务」）依赖现在的提交路径，改这个要连 `blockSession.ts` 的 `createBlockSession` 一起动，属于整块重构，必须更新架构文档并在 `docs/ai/memory.md` 加一行决策。

### 3.2 单元格内容：转义归一 + 多行 + 按需渲染

gogoga 在模型层就把转义还原了：`splitRow` 把 `\|` 读成 `|`（`table.ts:161`），`cellToSource` 写回时再转义（`table.ts:343`）。于是编辑框里看到的是用户想看到的文字，而不是 `a \| b`。多行用 `<br>` 往返：`cellFromSource` / `cellToSource`（`table.ts:322/343`），Shift+Enter 在格内换行。

Island 现在：编辑框里能看到 `\|`；`escapeTableCellPipes` 把换行拍成空格，单元格内无法换行。

建议：
- `tableModel.ts` 解析时把 `\|` 还原成 `|`（保留 `\\` 不动），写回时统一 `escapeTableCellPipes`。这一步只改两处，收益立刻可见。
- 支持 `Shift+Enter` → 输入 `\n` → 写回 `\n` 转成 `<br>`，读回时 `<br>` 转 `\n`。渲染态由 `renderInlineMarkdown` 处理 `<br>` 即可。
- 首尾空白/空行按 gogoga 的 `finishCellText`（`table.ts:335`）处理：没改就原样保留，改了才 trim；全空白算空格子。避免「点一下格子就悄悄改了内容」。

### 3.3 单一输入框 + 完整键盘模型

gogoga 的 `onKey`（`editor.ts:2588`）把表格键盘行为写全了，这套映射值得直接抄成 Island 的规格：

| 场景 | 键 | 行为 |
| --- | --- | --- |
| 未编辑 | 方向键 | 换格；Shift+方向键扩选区 |
| 未编辑 | 直接打字 | 替换整格内容（`input.reset("")` 后聚焦，第一次输入即开始编辑） |
| 未编辑 | Enter / F2 / Space | 进入编辑，光标在末尾 |
| 未编辑 | Delete / Backspace | 清空选区，选区保留 |
| 未编辑 | Esc | 收选区 → 再按退出表格 |
| 编辑中 | 方向键 | 光标在格边才跳格（`atEdge`），否则正常移光标 |
| 编辑中 | Enter | 提交并下移；Shift+Enter 格内换行 |
| 编辑中 | Tab / Shift-Tab | 提交并左右移，末格 Tab 追加行 |
| 编辑中 | Esc | 提交退出（不是取消） |

其中 `atEdge`（`cell-input.ts:177`）是「光标到边才跳格」的关键：textarea 拿不到光标坐标时用隐藏镜像元素量（`mirror()`），CM 输入框直接用 `moveByChar`/`moveVertically` 试探。Island 只有 textarea 一种，照 `TextareaInput.atEdge` 实现即可。

**Island 需要的改动**：`TableWidget` 的 `keydown` 处理（现在只在 `bindContainerField` 里处理 Enter/Tab），加上方向键/Delete/Esc/打字替换；`containers/table.ts` 的 `entry` 目标要能表达「选区」（现在只有 `{row, col, offset}`，多格选区需要 `anchor` + `focus` 两个点）。

### 3.4 选区画在浮层上，不改格子样式

gogoga 的 `markSel`（`editor.ts:1851`）和 `markCross`（`editor.ts:1780`）都遵守同一条纪律：**先把所有写操作做完，再统一读位置**，并且选区框/十字色带是绝对定位的 `<div>`，不给每个格子加 `background`。注释写得很直白：「大表格里每次『改了再读』都要整张表重排一遍」。

Island 一旦要做多格选区，别用「给每个 td 加 class」的做法（100 格 = 100 次样式重算 + 布局抖动），用一个 `position: absolute` 的框 + 一层淡色色带，跟着 `getBoundingClientRect` 走。合并单元格存在时按行/列的实际边线算（`selBox`，`editor.ts:1731`），不要按格子拼。

### 3.5 纯函数表模型 + 保形序列化

gogoga 的 `ops.ts` 每个操作都是 `(Table) => Table`，不碰文档；`insertCol`（`ops.ts:182`）只做三件事：每行 `splice` 插入空串、`align` 同步、`remapCells` 迁移元数据。`serializeTable`（`table.ts:453`）负责「原样写回」：

- `style.padded`：原表是补空格对齐的，写回还补空格对齐，且用 `displayWidth`（CJK 算 2，`table.ts:381`）算宽度；
- `style.outerPipes`：原表没有首尾竖线，写回也不加；
- 对齐列的分隔行按列宽生成 `:---:` / `---:`，不是固定 `---`。

Island 现在 `rowText` 把所有行归一成 `| a | b |`，`tableSetAlignment` 写固定 `:---`。用户手写对齐过的表，一插列就全表重排。这是「看不见但每次都在发生」的破坏。

建议新增 `src/components/editor/tableOps.ts`（纯函数，输入输出都是 `TableModel`）+ `serializeTable`（保形），`blockActions.ts` 里的表格段退化成「ops 算新模型 → diff 成 changes → dispatch」。好处：结构操作可单测、`sameTableModel` 可继续用于 widget 比较、以后加元数据只需在 ops 里加一次 remap。

### 3.6 字符级 diff 写回（为保真，不为性能）

`diff.ts` 的 `diffText` 把「整块替换」拆成每行一处最小改动；行数变了才退化成一次公共前后缀 diff。

对 Island 要说清楚：**这不是性能优化**。gogoga 需要它是因为 Obsidian 背后的原生表格看到「整块替换」会整表重建（2 万格约 10 秒）；Island 的 widget 本来就是整块替换，diff 不会减少重建次数。它真正的价值是**保真**：没动过的行、没动过的空格一个字节都不改，`tableSetAlignment` 只改分隔行那一小段，撤销粒度也更自然。所以：值得做，但别指望它让表格变快。

配套的两个小细节也值得抄：
- **写之前先把 CM 光标挪到表格外**（`cursorBesideTable`，`live-preview.ts:297`，用 `addToHistory.of(false)` 不污染撤销）。Island 现在表格里编辑时 CM 光标停在单元格位置上，撤销会把视口拽回表格中间。
- **撤销时保持视口**（`historyKeepingPlace`，`live-preview.ts:313`，`scrollSnapshot` 回放）。表格很长时体验差别明显。

### 3.7 剪贴板：TSV + HTML + 源文回传

`clipboard.ts` 只有 100 行，但把三件事说清了：
- 复制给纯文本 TSV（Excel/Numbers 认，含引号转义规则 `tsvCell`）；
- 同时给 HTML `<table>`（飞书/Word/邮件认，首行 `<th>`）；
- 把 Markdown 原文塞进 HTML 的一个属性（`data-ggt-src`，`sourceAttr`），粘回自己的表格时优先还原原文，于是链接、加粗、颜色不丢。

Island 现在完全没有表格剪贴板。最小可用版：**复制选区为 TSV + 粘贴 TSV 自动扩行列**（`pasteGrid`，`ops.ts:449`）。这一步不需要任何元数据，纯 GFM 就能成立，性价比很高；HTML 与源文回传可以放到有列宽/底色之后再做。

### 3.8 列表/引用里的表格

gogoga 支持缩进在列表项下的表格：`find.ts` 的 `ownerOf` 往上找「缩进更少的第一行是不是列表项」，`indent` 记录每行前缀，`writeBlock`（`find.ts:263`）写回时原样补前缀。

Island 直接放弃（`tableModel.ts:123`），于是列表里的表格永远显示源码。lezer 其实能给出 `Table` 节点，缺的只是「每行前缀」这一层：`TableModel` 加 `prefix: string`（或 `indent` + `quoteDepth`），写回时拼回去，`replaceFrom/replaceTo` 保持整行范围。这是把「渲染覆盖不到的地方」补齐，不是新功能，但要小心 `blockSession` 的锚点计算（`cell.from` 已含前缀，通常没问题）。

### 3.9 元数据旁注（列宽/底色/合并）——二期，且必须先解决 remap

gogoga 用一行 HTML 注释存所有 Markdown 表达不了的东西，Island 若要做列宽/底色/合并，这是最省事的方案（不引入 sidecar 文件、不影响其他编辑器、坏了就退化成普通表）。但有两个坑必须先想清楚：

1. **解析**：注释行紧贴表格下方、中间不能有空行，否则会被当成独立 HTML 块。Island 用 lezer 的 `Table` 节点，注释在表外，需要在 `tableModelAt` 之外再识别一次，并在渲染时用 block replace 把它藏起来（gogoga 是两段 replace：表格一段、注释一段，`live-preview.ts:380`）。
2. **迁移**：一旦有 per-cell 元数据，插/删/移动行列**必须**同步迁移，否则颜色/宽度错位。gogoga 的 `remapCells`（`ops.ts:59`）+ `spliceCols`（`ops.ts:106`）就是干这个的，所有结构操作都调用；这是 3.5 里「ops 层」存在的真正理由。

Island 的额外约束：`AGENTS.md` 要求「新增共享控件 variant/size 必须先请求审核」，列宽拖拽手柄属于新交互控件，动手前要先过评审；`docs/guides/ui-kit.md` 的控件映射表里也没有「拖拽手柄」这一类，需要先定语义。

### 3.10 全屏表

gogoga 的「展开」把表格放进一个接近窗口大小的 dialog（宽表不用横向挤）。Island 有现成的 `Modal layout="document"`（固定头尾、只滚正文），把 `TableWidget` 的渲染函数抽出来复用到 modal 里即可，不需要新控件。这是**宽表体验最划算的一步**，比做列宽拖拽便宜得多。

注意：modal 里的表格编辑仍要走同一套提交路径（写回文档 → 关闭后 widget 重建），不要做第二套编辑状态。

## 4. 明确不建议照搬

| 能力 | 不抄的理由 |
| --- | --- |
| 加密列（`secret*.ts`）、公式列（`formula.ts`）、合计行 | 与 Island「笔记是普通 `.md`」的定位冲突；公式结果写回单元格会制造「打开别的编辑器就变脏」的问题 |
| 状态列/多选/日期列/进度条（`coltype.ts`） | 属于「表格变成数据库」的产品方向，和 Obsidian Bases / CSV 重叠；Island 的表格应停在「好看的 Markdown 表」 |
| Obsidian 宿主适配层 | `editorLivePreviewField`、`stopPropagation` 全家桶、吸顶的四种降级（`stickHeader`，`editor.ts:1047`）都是为绕开 Obsidian 原生表格逻辑，Island 没有这个问题 |
| `editor.ts` 单文件 6200 行 | 反面教材。Island 若要重写表格容器，按 selection / edit / render / menu / clipboard 拆文件，别造第二个巨石 |
| 折叠（`fold`）、行过滤（`rowfilter.ts`）、填充柄（`fill.ts`） | 好玩但低频；`fillSeries` 的序列识别（日期/周几/编号）可以留作以后单独做的独立小功能 |

## 5. 落地路线（2026-12-06 已定）

### 采纳（已实施，D-169）

1. **换格不重建整表**：`TableWidget.updateDOM` + `TableDom` 控制器，一份 DOM、一个输入框跟着选区走。
2. **按需渲染 + 缓存**：只有含 markdown 标记的格子走 `renderInlineMarkdown`，结果按文本缓存；没有格子需要时跳过 `hydrateMarkdown`。
3. **转义归一**：解析时 `\|` → `|`，写回统一转义，编辑框不再显示反斜杠。
4. **格内多行**：`Shift+Enter` → `\n` → 源码 `<br>`；`markdown.ts` 加一条只认 `<br>` 的行内规则（`html: false` 下仍按硬换行渲染）。
5. **键盘**：方向键在光标到格边时换格（含镜像测量的 `atEdge`）；单击选中整格（打字即替换），再击定位光标。
6. **保形写回**：`formatTableRow` / `formatDelimiterRow` 记住 `padded` / `outerPipes`，按 CJK 宽度补空格；插删行列、改对齐不再把对齐表洗成紧凑表。

验证：`node node_modules/typescript/bin/tsc --noEmit` + `node scripts/ai/check-docs.mjs`（均 0 error）；UI 由用户手测（清单见 `docs/architecture/editor.md` 第 9 节第 2 条）。

### 明确不做

| 项 | 理由 |
| --- | --- |
| 多格选区 / 批量操作 | 需要给 `BlockTarget` 加选区两端 + 浮层，收益集中在大表，本期不做 |
| 复制 / 粘贴 TSV | 与「笔记是普通 md」不冲突，但优先级低于手感问题 |
| 列表 / 引用里的表格 | 要引入每行前缀回填，改动面比收益大 |
| 表内查找 | 低频 |
| 全屏表 | 有用，但宽表问题在真实笔记里不常见 |
| 底色 / 合并 | 需要旁注元数据，改「块」的定义 |
| 列宽 | 唯一还在为旁注元数据付账的功能；没有底色/合并分摊成本，单独做不划算。2026-12 复核了完整代价后仍不做；连「编辑时冻结列宽」这个临时方案也试过并回退，表格维持 auto 布局：见 [表格列宽元数据](table-column-metadata.md) 第 0 节 |
| 表头吸顶 | 滚动结构限制，需 JS 降级，收益中 |
| 悬浮 `+` 按钮 / 行列手柄 | 新交互控件，未过评审 |
| 排序 / 合计 / 公式 / 列类型 / 加密列 / 填充柄 / 折叠 | 会把表格变成数据库，与定位冲突 |

### 若以后重启列宽

最小形态：注释只存 `w`、只在编辑视图生效、拖拽结束才写一次、结构操作对 `w` 做 splice。前提是先有第二个需要旁注元数据的功能（底色或合并），否则成本摊不薄。


## 6. 附：能力对照

| 能力 | gogoga Table | Island 现状 | 结论 |
| --- | --- | --- | --- |
| 渲染态网格 | ✅ 常驻实例 | ✅ 常驻 DOM（`updateDOM`） | 已对齐 |
| 单元格编辑 | 单输入框跟随选区 | ✅ 单输入框跟随选区 | 已对齐 |
| 键盘导航 | 方向键/Tab/Enter/Esc/Delete/打字替换 | ✅ 方向键（到边换格）/Tab/Shift+Enter/单击选中 | 已对齐 |
| 多格选区 | ✅ 拖选/Shift | ❌ | 不做 |
| 复制粘贴 | TSV + HTML + 源文 | ❌ | 不做 |
| 格内多行 | `<br>` + Shift+Enter | ✅ `<br>` + Shift+Enter | 已对齐 |
| 转义显示 | `\|` ↔ `\|` 归一 | ✅ 已归一 | 已对齐 |
| 保形写回 | padded/CJK/outerPipes | ✅ 结构操作保形 | 已对齐 |
| 列表内表格 | ✅ 缩进前缀 | ❌ 显示源码 | 不做 |
| 列宽/底色/合并 | ✅ meta 注释 | ❌ | 不做 |
| 全屏表 | ✅ dialog | ❌ | 不做 |
| 表头吸顶 | ✅ 四种降级 | ❌ | 不做 |
| 排序/合计/公式/列类型/加密 | ✅ | ❌ | 不做 |

## 7. 参考索引（gogoga-table）

| 文件 | 看什么 |
| --- | --- |
| `src/core/table.ts` | 模型、坐标（A1）、`splitRow` 转义、`serializeTable` 保形、meta 注释 |
| `src/core/ops.ts` | 纯函数操作集、`remapCells`/`spliceCols` 元数据迁移 |
| `src/core/diff.ts` | 字符级最小改动，60 行，可直接照思路实现 |
| `src/core/find.ts` | 在文档里定位表格（列表缩进、引用、代码块排除）、`writeBlock` 前缀回填 |
| `src/core/clipboard.ts` | TSV/HTML 双向、`data-ggt-src` 源文回传 |
| `src/core/fill.ts` | 序列识别（数字/日期/周几/编号），独立小功能备选 |
| `src/editor/cell-input.ts` | 输入框抽象、`atEdge` 边缘判定、IME 处理 |
| `src/editor/editor.ts` | `render` / `markSel` / `markCross` / `onKey` / `commit`（只读这几段，别整篇读） |
| `src/obsidian/live-preview.ts` | 双段 block replace（表格 + 注释）、光标移出表格、撤销保视口 |

## 8. 与 Island 容器底层的关系：不冲突，也不需要换架构

结论：**Island 的容器层已经具备 gogoga 那种效率所需的全部接缝，缺的只是 `TableWidget` 内部的一层拆分**。换架构是过度反应，而且会把现在做对的地方（文档是唯一真相源）换掉。

### 8.1 Island 容器层已经有什么

| 机制 | 位置 | 对 gogoga 式实现的支撑 |
| --- | --- | --- |
| 会话是 StateField，不是组件状态 | `blockState.ts` `blockSessionField` | 选区/编辑态天然跨重建存活、参与撤销映射 |
| 装饰增量重建（按块开窗） | `livePreview.ts` `computeWindow` + `mergeDecorations` | 换格只重建那一个块，不重建全文 |
| 换格被明确当作「effect-only」 | `computeWindow` 里 `sameContainerState` 那段注释与比较 | 容器状态变化 → 只 include 受影响块 |
| widget 复用靠 `eq`，DOM 可存活 | `TableWidget.eq`、`livePreview.ts` 开窗处的注释 | 「开着的容器编辑器 DOM 和草稿不丢」已经是既定契约 |
| 块级替换是原子区间 | `atomicRanges` | 光标不会误入隐藏源码 |
| 五类容器共用一套注册表 | `containers/registry.ts`、`ContainerSpec` | 表格的行为改动不外溢到 code/callout/math/embed |

gogoga 之所以要自建一个 6200 行的 `TableEditor`（自带 DOM、选区、输入框、事件全拦截），是因为 Obsidian **没有**上面这套接缝：它的原生表格会被光标进入而重排，插件只能整块 replace 并把事件全 `stopPropagation`。Island 没有这个敌人，容器层本身就是那个「TableEditor」的宿主。

### 8.2 真正的冲突只有两处，都在 `TableWidget` 里面

1. **选区被塞进了 widget 身份**：`eq` 比 `activeCell.row/col/offset`，于是「换格」被表达成「换 widget」，DOM 只能重建。
2. **`toDOM` 里的闭包绑死旧实例**：`makeCell` / `commitCell` / `isActiveCell` 都闭包捕获当时的 `this`。即使 DOM 被复用，事件处理仍指向旧数据和旧选区。

这两点不涉及 doc/装饰/会话任何一层。

### 8.3 官方接缝就是 `updateDOM`

CM6 的 `WidgetType.updateDOM(dom, view, from: this)` 语义（`node_modules/@codemirror/view/dist/index.d.ts:227`、调用点 `index.js:2590`）：**`eq` 返回 false、但构造器相同、且 `updateDOM` 返回 true 时，DOM 原样复用**，只把新实例交给它。默认实现返回 false，所以现在必然重画。

所以最小改法是：

- `eq` 保持现状（内容 + session + 选区），不用改；
- 把 `TableWidget` 拆成「**数据**（widget 的只读字段）+ **DOM 控制器**（挂在 root 上的可变对象，`toDOM` 时创建一次）」；
- 控制器持有 model 快照、当前选区、输入框、提交回调；事件处理一律走控制器，不闭包 `this`；
- `updateDOM(dom, view, prev)` 判断「内容没变、只有选区/session 变了」→ 移动输入框 + 换两个 class → 返回 true；内容变了返回 false，走原 `toDOM`。

改动范围：`blockRender.ts` 一个类（约 300 行拆成 300 + 150），加上 `livePreview.ts` 里构造 widget 的那一处。`blockState.ts`、`blockSession.ts`、`containers/*`、装饰窗口、原子区间都不用动。

### 8.4 不能照搬的那一半：真相源

gogoga 的 `TableEditor` 把 `this.table` 当作可变真相，改完再 `host.onChange(next)` 写回。Island 必须保持「doc 是真相、widget 是 doc 的函数」：

- 撤销/重做由 CM 统一管，widget 自己存一份就会和 `doc` 打架；
- 外部改文件（另一个窗口、git checkout）时 widget 必须跟着 doc 走；
- `eq` 的内容比较是「块被上方编辑 map 到新位置时不重建」的前提。

所以借它的 **DOM 生命周期管理**，不借它的 **状态所有权**。

### 8.5 什么情况下才真的算「换架构」

只有一件：给表格加 sidecar 元数据（列宽/底色/合并）。那会改变「块」的定义——从「几行表格」变成「表格 + 下方注释行」，要同时改 `tableModelAt` 的边界、`replaceFrom/replaceTo`、装饰（两段 replace）、`sameContainerState`、以及所有行列操作的 remap。这仍然是一个功能的改动范围，不是换容器架构；但它是唯一一个会波及容器层的改动，应该单独立项。

多格选区反而很轻：把 `BlockTarget` 的 table 目标从 `{ row, col, offset }` 扩成 `{ anchor, focus }`（或加 `range`），同步 `sameContainerState` 与 `containers/table.ts` 即可，其余层不用碰。
