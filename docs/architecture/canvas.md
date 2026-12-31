# 白板 / 思维导图子系统

> 读完本文应能回答：白板数据存在哪、如何解析/迁移/保存、两个 `CanvasGroup` 有何区别、编辑器与资料库如何协作、改一块功能该动哪些文件，以及哪些约束不能破。
>
> **目录**：适用场景 · 文件位置与格式 · 两种 CanvasGroup · 模型层 · 编辑器层 · 资料库层 · 嵌入预览 · 设置与预设 · 不变量与坑 · 改动地图 · 验证

## 适用场景与相关文档

- 修改白板 JSON 格式、版本校验、保存或冲突处理。
- 修改画布交互：选择、拖动、容器、连线、对齐、撤销。
- 修改资料库「白板」视图、收藏集与内容区分组。
- 修改笔记里的白板嵌入预览。
- 修改白板设置或卡片预设。

相关文档：[架构总览](./overview.md)、[功能域](./features.md)、[改动配方](../guides/recipes.md)、[IPC 参考](../reference/ipc.md)。

## 文件位置与格式

数据根内固定 Whiteboards。独立附件入口只接受已核验的白板根，存入 attachments。白板标签与节点引用沿用对象 URI，副本首次编辑前校验旧摘要，原子保存后更新本机别名与摘要。

### 存放位置

白板 JSON 统一存放在数据根的 Whiteboards 目录，由主进程启动时绑定。
- `listCanvasFiles` 只扫描第一层。创建、列表、收藏集 IPC 校验白板根，`assertCanvasFile` 读写全局文件时仅允许根下直接的 JSON 文件。旧库目录解析保留给历史文件和加密操作。
- 文件名来自标题：非法字符 `<>:"/\|?*` 替换为 `-`，空标题回退 `Untitled`，重名追加 ` 1`、` 2`；`canvasTitle` 去掉末尾 `.json`。
- 白板只在独立公开根 Whiteboards 中读写，文件格式与对象 URI 不变。

### CanvasDoc v3

`CanvasDoc`（`src/lib/canvas/model.ts`）是 v3 文档形状，`CANVAS_VERSION = 3`：

| 字段 | 含义 |
|---|---|
| `version` / `kind` | 固定 `3` / `"canvas"` |
| `viewport` | `{ x, y, zoom }`；`sanitizeViewport` 把 zoom 限制在 0.2–2.5 |
| `nodes` | 卡片数组，关键字段见「模型层」 |
| `groups` | 画布内部容器数组，不是白板收藏集 |
| `edges` | 连线数组，关键字段见「模型层」 |
| `ink` | `unknown[]`，当前只做透传（克隆/解析/序列化保留），没有渲染逻辑 |

`serializeCanvas` 用固定键序和两空格缩进，保证同一白板重复保存时 diff 小；遍历顺序与 `nodes`/`groups`/`edges` 数组一致，数组顺序本身就是持久化数据。

### 解析、迁移与损坏

`parseCanvas` 返回 `{ doc, corrupt }`：

- 只读取 version 为 3、kind 为 canvas、nodes 为数组的白板。格式不支持或解析失败时标记 corrupt 并阻塞保存，避免覆盖原件。
- v3 清洗在 `parseV3` / `sanitize*`：非法或重复 id 重新生成；越界尺寸/字号/视口/标签位置夹取；非法枚举回退默认值；连线两端必须是存在的节点、不能自连；相同 `source|target|handles` 的重复连线丢弃；空 handle 固定为 right/left。
- `normalizeHandle` 与「卡片所有 Handle 都声明为 source + `ConnectionMode.Loose`」配合：React Flow 才能解析到左/上/下/右任意端点。

### 时间戳与保存冲突

- `CanvasFile.modifiedAt` / `CanvasContent.modifiedAt` 仅用作冲突令牌。工具栏 `SaveStatus` 展示本地写入进度与成功时间。
- `canvas:save` 的 `expectedModifiedAt` 为 `null` 表示强制覆盖；否则校验读取凭据并与磁盘 mtime 比较，差值超过 0.5ms 就返回 `{ conflict: true, modifiedAt }`，不写入。
- 写入先落到同目录唯一临时文件再 `rename`，避免半截文件。
- `CanvasEditor.doSave` 成功后更新 `modifiedAtRef` 并 `notifyCanvasSaved`；失败若匹配 `CANVAS_MISSING` 进入 `missing` 状态。
- 冲突弹窗只给两个选择：重新加载磁盘版本（丢弃本地）或覆盖保存。
- 自动保存由 `useAutosaveTimer` + `autosave_delay` 驱动；`Ctrl+S` 立即保存；切走时保留待保存实例，关闭前由工作区等待保存，冲突交给白板弹窗。

## 两种 CanvasGroup

项目里有两个同名但无关的类型，import 时看清来源：

| 维度 | 白板收藏集 | 画布内部容器 |
|---|---|---|
| 类型 | `CanvasGroup`，`src/shared/models.ts` | `CanvasGroup`，`src/lib/canvas/model.ts` |
| 持久化 | v5 主库登记，旧 JSON 不再读取 | 每个白板 JSON 的 `groups` 数组 |
| 字段 | `id`、`name`、`color?`、`paths` | `id`、`name`、`color`、`moveContents`、`locked`、`x/y/width/height` |
| 用途 | 资料库「白板」视图的侧栏收藏集与内容区二级分组，管文件归属 | 画布上的可视框，管卡片/连线布局 |
| 操作 | `LibraryBranch`、`CanvasLibraryContent`、`useCanvasGroups`（只读兼容） | `CanvasEditor`、`BoardFlow`、`GroupNode`、`FrameDetailPanel` |
| 关系 | 目录节点两层（收藏集 → 分组）；一个路径最多属于一个收藏集 | 纯几何包含；不嵌套，也没有父子字段 |

- 白板收藏集 v5 存主库 `library_collections` / `library_memberships`；旧 `.vault-meta/whiteboard-collections.json` 已不读取。
- 画布内部容器在 React Flow 里 `type: "frame"`、`zIndex: -1`、不可连线；UI 文案叫「容器」，`FrameDetailPanel` 的 `frame` 就是它。
- 两者互不转换：重命名/删除白板收藏集不会改白板 JSON；移动/删除容器也不会改主库归属或旧旁车。

## 模型层

所有画布数据结构与纯函数都在 `src/lib/canvas/`，不依赖 React。

| 文件 | 职责 |
|---|---|
| `src/lib/canvas/model.ts` | 常量、类型、`createNode`/`createGroup`/`createCanvasDoc`、`cloneCanvas`、清洗与夹取、`parseCanvas`/`serializeCanvas` |
| `src/lib/canvas/geometry.ts` | `alignNodes`（left/centerX/right/top/centerY/bottom，≥2 个节点）、`distributeNodes`（水平/垂直，≥3 个节点），返回舍入后的 `NodeMove[]`（`{ id, x, y }`） |
| `src/lib/canvas/graph.ts` | 文档增删改：节点/容器/连线的 add/update/remove、`duplicateNodes`、`hasConnection`；无变化时返回原引用 |
| `src/lib/canvas/history.ts` | `CanvasHistory` 的 past/future，上限 100；`recordHistory` 记录变更前快照，`undoHistory`/`redoHistory` 交换 |
| `src/lib/canvas/presets.ts` | `PRESET_MIME`、`presetFromNode`（只取样式和尺寸）、`newPresetId` |
| `src/lib/canvas/events.ts` | `canvas:changed` / `canvas:saved` 的常量、detail 类型与派发函数 |

关键数据形状（只列关键字段）：

- 节点用 kind 区分 text、object、image，均有独立 ID、几何、颜色和备注。未知节点或非法图片路径禁止回存。
- 对象节点必须有 target。display 固定为 preview，读取旧 card 时自动转为预览。ObjectCard 沿用笔记的 Reference、EmbedCard 和正文排版，默认自然定宽高。嵌套白板只绘制静态缩略图。caption 仅在本白板显示。媒体使用 v2 URI，放置时 title 留空，在线按需取缩略图。旧版可能丢弃未知 URI 节点，含媒体的白板请勿用旧版保存。
- 图片节点保存 src 和 caption。选图、粘贴和拖放均复制到 Whiteboards/attachments。删除节点保留文件供其他引用和撤销使用。双击或 Alt+单击图片和媒体对象时按 y、x 升序固定本次浏览顺序，保留重复节点。
- 媒体图片加载成功后与附件共用等比手柄。首次手动调整在 v3 对象节点保存可选的 `photoSized: true`，此后宽高归用户编辑，离线占位、迟到测量和撤销恢复均不得用自动尺寸覆盖。旧文件无此标志，音视频和其他卡片仍自动测量。
- 文字卡片 TextNode：`id`、`text`、`notes`、`color`、`align`（left/center/right）、`valign`（top/middle/bottom）、`fontSize`（默认 14，10–48）、`bold`、`x/y/width/height`（120×44 到 1200×1200）、`manualMinHeight`。
- 新文字卡片的 `manualMinHeight` 为 null，宽度随内容在 120–420 之间变化，超过后换行增高。拖动手柄后固定宽度，纵向拖动设置最小高度，内容仍可撑高至 1200。预设保留原尺寸。右键「适应内容」恢复自动宽高。
- `lib/canvas/cardSize.ts` 在画布缩放层外测量文本。就地编辑和详情面板只预览草稿，提交时一次写入文本与尺寸。字号和粗体变化也会重新测量。
- 容器 `CanvasGroup`：`id`、`name`（最长 80）、`color`、`moveContents`（默认 true）、`locked`（默认 false）、`x/y/width/height`（默认 420×280，160×100 到 6000×6000）。
- 连线 `CanvasEdge`：`id`、`source`、`target`、`sourceHandle`/`targetHandle`、`color`、`label`、`labelPosition`（默认 0.5，0.05–0.95）、`strokeWidth`（预设 1.5/2.5/4，清洗范围 1–8）、`lineStyle`（solid/dashed/dotted/dashDot）、`pathType`（straight/step/rounded/bezier/arc）、`sourceEnd` 和 `targetEnd`（独立端点）。
- `arc` 表示弧高与两连接点间距离之比（−1 至 1，默认 0.2）。折线的 `avoidNodes` 默认关闭。可选 `bends` 保存相对两连接点中点的手动拐点（最多 128 个），复制或整体平移时保留形状。
- 视口 `CanvasViewport`：`x`、`y`、`zoom`；只有对象节点持有 CanvasTarget，创建后不可更换引用。
- 预设 `CanvasPreset`（`src/shared/settings.ts`）：`id`、`name`、`color`、`fontSize`、`bold`、`align`、`valign`、`width`、`height`。

关键约定：

- `graph.ts` 的函数克隆整份文档再改，调用方用返回值替换 `doc`；不要原地改 `docRef.current`。
- `copySelection` 收集选中容器、卡片和两端都在集合里的连线。容器与拖动共用 `containsCard`，仅在开启 `moveContents` 时带走完全在内的卡片。混选去重，`insertFragment` 重建 ID 并整体平移，保留相对拐点。
- 历史快照是整份 `CanvasDoc` 的深拷贝（`cloneCanvas`），不是操作日志；视口变化不入历史。
- `presetFromNode` 不保存 `text`、`notes`、`target`，预设只是卡片外观模板。

## 编辑器层

白板复用书案纸面和工具托盘。底纸固定，只有 React Flow 绘制和缩放网格。空白时隐藏导览图，首个节点或容器加入后恢复原偏好。

### 分工

- `src/components/canvas/CanvasEditor.tsx` 是白板会话的唯一所有者：`load`/`parse`、`doc` 与 `historyRef`、`modifiedAtRef`、dirty/冲突/自动保存、选中集合（卡片和容器共用 `selectedIds`）、`editingId`、详情面板、右键菜单、快捷键、工具栏贡献、预设 CRUD、目标选择、创建/删除/复制/对齐/分布/适配视图。
- `src/components/canvas/BoardFlow.tsx` 把 `CanvasDoc` 映射成 React Flow 的 `nodes/edges`，只保留短命的交互状态（拖动跟随、框选矩形、React Flow 内部节点副本）。选中是受控的，`selected` 从编辑器传入，选择变化回传 id 集合。自动尺寸对象的 `width/height` 缓存 React Flow 实测值，供对齐、分组和下次保存使用。测量本身不触发保存或写入撤销栈。
- 读取时 `key={viewKey}` 重挂 `BoardFlow`，让 `defaultViewport` 生效；之后视口由 React Flow 自己维护，`onMoveEnd` 写回 `doc.viewport`。

### 渲染文件

| 文件 | 内容 |
|---|---|
| `nodes/BoardNode.tsx` | 文字用纸面，图片和媒体库图片对象仅沿图像描边。四向圆点连线，与容器共用 `BoardResizer` 方形手柄和尺寸提示。对象复用 `ObjectCard`，双击或 Alt+点击打开 |
| `nodes/GroupNode.tsx` | 容器档签标明锁定或独立移动，双击改名。嵌入预览的档签向内排，避免被裁掉。双击空白处插入卡片 |
| `edges/ArrowEdge.tsx` | 连线、拖出预览与嵌入预览共用 `lib/canvas/edgeGeometry.ts`，按端点尺寸缩短线身。标签沿用 v3 贝塞尔参数，其余路径按长度比例定位与拖动 |
| `edges/RouteHandles.tsx` | 选中后拖动圆点或按方向键调整路径，拖动时局部预览，松手提交一次历史。手动折线优先，重置路径后恢复原避障偏好 |
| `NodeDetailPanel.tsx` / `FrameDetailPanel.tsx` / `EdgeDetailPanel.tsx` | 右侧详情面板：卡片文本/对齐/字号/目标/颜色/备注；容器名称/颜色/`moveContents`/`locked`；连线文字/颜色/粗细/线型 |
| `SelectionToolbar.tsx` / `PresetBar.tsx` | 多选浮动工具条（对齐/分布/围绕所选建容器）；预设卡片拖拽条 |
| `ObjectPicker.tsx` / `CreateCanvasModal.tsx` | 目标选择（笔记/PDF/白板/养成对象/任务，排除当前白板）；新建白板 |

### 交互

- 选择：点击卡片/容器/连线；点空白清空；框选用 `SelectionMode.Partial`；`Shift`/`Meta`/`Ctrl` 多选。单选时自动打开对应详情面板。
- 拖动：左键拖空白是框选，右键拖平移（`panOnDrag={[2]}`）。拖动结束只提交一次 `onMoveMany`，因此一次拖动=一步撤销。
- 容器拖动：`handleDragStart` 在拖拽开始时算「完全落在启用 `moveContents` 的容器内」的卡片，拖动过程中在本地平移它们，`onNodeDragStop` 与所选节点一起提交。只包含完全在内（四条边都 ≤/≥）的卡片；容器之间不嵌套。
- 缩放/平移：滚轮缩放，范围 0.2–2.5；`fitView` 用 padding 0.2、动画 250ms；空白画布 `setViewport({ x: 0, y: 0, zoom: 1 })`；插入卡片或 `requestFocus` 时 `setCenter` 到卡片中心（zoom 1）。
- 容器绘制：左侧容器按钮进入绘制模式，按下拖动出矩形（在 window 上跟踪指针），小于 60×60 时退回默认 420×280；`Escape` 取消。
- 锁定与 `moveContents`：`locked` 让容器 `draggable: false` 且不显示 resizer；`moveContents` 关掉后拖动容器不会带走内部卡片。锁定不影响卡片本身的移动。
- 画布焦点下 `Ctrl+C/X/V` 复制、剪切、粘贴，输入框沿用原生行为。`Ctrl+D` 向右下偏移 24 个画布单位创建副本，不改剪贴板，已有自定义绑定优先。剪切写入后回读确认快照一致且文档未变才删除，撤销一次恢复整个选区内容。
- 同库白板共享渲染进程内的最近一次快照。系统剪贴板 HTML 只携带随机标记和可公开文字。图片复用附件，对象保持原引用，禁止引入白板自引用。
- 粘贴以鼠标所在画布位置为中心，指针离开后用视口中心，右键使用点击位置。相同内容在同点连续粘贴向右下错开。外部图片、对象 URI、纯文本分别创建对应节点。
- 对齐/分布：右键菜单或多选工具条；≥2 个对齐、≥3 个分布；`frameSelection` 用 padding 40 在所选卡片外画一个容器（纯几何，不建立父子关系）。
- 删除：`Delete`/`Backspace`；`deleteIds` 先按 id 是否属于 `doc.groups` 分流，删节点时 `removeNodes` 连带删掉两端失效的连线；删容器不删卡片。
- 历史：`applyDoc` 每次提交前 `recordHistory`；`Ctrl+Z` 撤销，`Ctrl+Shift+Z` / `Ctrl+Y` 重做；上限 100；载入/重载清空；撤销后剔除已不存在的选中 id。
- 快捷键：`Ctrl+A` 全选（卡片+容器）、`F2`/`Enter` 编辑单选、`Escape` 退出绘制/清空选择、`Ctrl+S` 保存。
- 文字卡双击进入 `Textarea`，失焦提交、`Escape` 取消。`NodeDetailPanel` 实时预览文字和题注，按 `Enter` 提交、`Shift+Enter` 换行，输入法组词除外。题注不参与卡片尺寸测量。备注失焦提交。
- 工具栏、右键菜单、拖放或粘贴 URI 均独立放置对象。双击或 Alt+点击打开对象。文字卡片不支持绑定，拖入对象不会改写已有节点。
- 关系索引只提取对象节点的预览引用，记录节点 ID。白板连线不写入对象手动关系。
- 列表、读取和关系查询均不改写白板。`parseCanvas` 遇到旧路径绑定会拒绝编辑，防止保存时丢失目标。

## 资料库层

白板是独立来源。侧栏仅提供入口，内容页按收藏集内的各分组和未分组排列 16:10 缩略图，各区按修改时间降序。无分组时隐藏未分组标题。
- `CanvasLibraryContent` 支持折叠、区块新增、右键分类管理、批量移动和拖放。搜索临时展开匹配区块。原有收藏集直接作为分类，`collapsed` 记录折叠区块，删除分类保留文件。
- `canvas:changed` 通知资料库列表和嵌入缓存。保存后 `canvas:saved` 携带真实修改时间，列表只更新对应白板。打开的编辑器靠保存时的 mtime 冲突发现外部修改。
- 资料库的 `CanvasThumbnail` 只为可见卡片读取文件，按路径和修改时间缓存最近 24 份静态预览。白板和笔记摘要合计最多并发 3 项。离屏时取消排队任务并卸载预览。
- `libraryPreview` 按需加载连线几何，保留手动折点，不重算避障。每张图最多绘制 100 张卡片、24 个容器、160 条连线，加载 4 张图片和 2 份普通笔记摘要。按显示空间隐藏细节，没有可读标题时提取一行主题。嵌套白板仍只绘制结构。空白文件显示点阵，读取失败显示警告。全部白板中最后修改的一张白板显示「最近编辑」。

## 嵌入预览

笔记通过对象引用插入白板预览 `![[URI]]`，宽度和说明随引用保存。

- `ObjectReferences` 按 URI 核验目标，`loadCanvasFile` 读取已确认的路径并通过 `parseCanvas` 解析。
- 嵌入缓存按绝对路径和本机身份匹配，失败仅移除本次请求。窗口聚焦时清空后刷新，`canvas:changed` 清该库，`canvas:saved` 仅清被保存的文档。
- `ObjectReferences` 在接近视口时通过 `IntersectionObserver` 触发加载，只有非空画布才由 `React.lazy` 加载 `CanvasEmbedPreview`。空画布显示 `embed.emptyCanvas` 占位。
- 资料库缩略图与白板编辑器共用 `useCanvasLibrary` 持有的解析器。每次先读当前 JSON 和冲突时间戳，仅普通库原文相同、解析成功的文档可复用，最多五份。
- `CanvasEmbedPreview` 是只读 React Flow：不拖动、不连接、不可选、不滚轮缩放；`ConnectionMode.Loose` 与编辑器一致；打开后 `fitView({ padding: 0.08, maxZoom: 1 })`，卡片尺寸变化时用 `ResizeObserver` 120ms 防抖后重新 fit。
- 尺寸：默认宽 600（`EMBED_SIZE_MAX`），高约 0.66 倍，可调 300–600；可编辑时工具栏可改宽度和 caption。
- 点击卡片由 `openTarget` 重新解析 URI 并打开白板。

## 设置与预设

设置键都注册在 `src/shared/settings.ts`：

| 键 | 默认 | 作用 |
|---|---|---|

| `canvas_presets` | `[]` | 卡片预设 JSON 数组，`normalizeCanvasPresets` 限 8 个、名字 32 字符、尺寸/字号夹取 |
| `canvas_show_minimap` | `true` | 导览图固定右下角，详情展开时暂时隐藏 |
| `canvas_background` | `dots` | `dots` / `lines` / `cross` / `none` |
| `canvas_grid_size` | `22` | 背景网格基础间距与吸附步长，10–60。缩小时网格按 2 的幂次抽稀，吸附不变 |
| `canvas_snap_to_grid` | `false` | 拖动/缩放是否吸附到网格 |

详情面板与右键菜单共用样式更新。连线[右键菜单](../guides/context-menus.md)依次列出外观与路径、端点与交换、删除。交换端点仅交换外观，不改变节点关系。`canvas_edge_style` 记住最近一次修改后的样式，供新连线使用，不随文档撤销。连线直接绘制在画布上，虚线间距随线宽调整。拖出连线时用虚线预览，端点提示有效性。左下角的缩放比例跟随实时视口，支持选择百分比和适配全图。

折线与圆角折线可开启自动避障。`lib/canvas/edgeRouting.ts` 按卡片边界建立正交网格，用 A* 搜索并对转弯增加代价。容器不参与避障。每次搜索最多纳入 32 个阻挡卡片，先尝试 16 再尝试 8 个画布单位的间距。找不到通路时保留原折线，选中时显示提示。

`autosave_delay` 也作用于白板。缩放比例旁的 `CanvasGridControls` 提供网格与导览图浮层、独立的磁铁吸附按钮。滑杆拖动时只预览当前画布背景，释放后写入全局间距。隐藏背景仍可吸附，切换时保留已有卡片坐标。白板根路径显示在 `VaultsSection.tsx`。

- 顶栏保留文档和窗格操作。画布聚焦时，左侧工具依次为选择 V、平移 H、文字 T、对象 O、图片 I、容器 F。Esc 回到选择。单选在右上角展开详情，多选沿用排列工具。
- 左侧预设按钮向右展开 `PresetBar`，点击插入视口中心，预设为空时不渲染；拖动用 `application/x-canvas-preset`，`BoardFlow` 的 `onDrop` 解析后按落点插入卡片。
- 预设只存样式与尺寸（`presetFromNode`）；保存入口是卡片右键「存为预设卡片」，达到 `MAX_CANVAS_PRESETS`（8 个）上限时弹错误 toast；右键预设可重命名/删除（`RenameModal`/`ConfirmDialog`），删除不可撤销。
- 预设名称默认取卡片首行前 24 字符，最多 32；拖入的卡片是普通 `CanvasNode`，之后独立编辑。

## 不变量与坑

1. **JSON 是唯一持久化**：白板不进 SQLite，列表靠目录扫描；不要给白板加数据库索引或假设有 `id` 主键。`listCanvasFiles` 的非递归扫描意味着更深层子目录里的 JSON 不会被发现。
2. **路径一律 vault-relative + 正斜杠**：写入 `library_memberships` 的成员路径必须是 `foo.json` 这种形式，不能是绝对路径；比较/去重先 `normalizePath`（小写）或 `toLowerCase`，否则 Windows 大小写会产生重复成员。
3. **两个 `CanvasGroup` 不能混用**：资料库白板分组是 `CatalogNode`（`library_collections` / `library_memberships`），画布内部容器 `CanvasGroup` 有坐标/锁定、存在白板 JSON。在不经过类型检查的边界（JSON、props 透传）用错会静默错。
4. **分组不变式**：归属由 `library_memberships` 单归属维护；未分组是「全部文件 − 所有组引用」的推导结果，不是独立存储。删除分组时成员回到父收藏集根（未分组）。
5. **容器是几何关系，不是父子关系**：卡片不记录所属容器；拖动时只在拖拽开始按「完全包含」计算跟随者。容器不能嵌套，`locked` 只锁容器自身，`moveContents` 只影响拖动。
6. **mtime 是唯一冲突令牌**：`expectedModifiedAt` 比较有 0.5ms 容差；强制覆盖传 `null`。外部工具保留 mtime 的写入无法被检测。冲突时没有「合并」，只有重载或覆盖。
7. **React Flow 与 `visibility:hidden` 不兼容**：节点会写内联 `visibility: visible`，工作区隐藏白板分支必须用 `hidden`（`display:none`），见 `DocumentPane.tsx` 的 canvas 分支；否则 minimap/节点会漏到其他模块。
8. **文件绑定会失效**：按对象身份校验文件，不能使用标题快照或同名文件代替。
9. **懒加载边界**：`CanvasEditor` 和 `CanvasEmbedPreview` 都静态 import `@xyflow/react`，二者必须保持 `React.lazy`；从 App 或资料库同步 import 会把 React Flow 拖进首屏 chunk。
10. **视口也会写盘**：`onMoveEnd` 更新 `doc.viewport` 并置 dirty，纯平移/缩放也会自动保存，且不进撤销历史；`BoardFlow` 只在加载时用 `key={viewKey}` 重挂，切标签不会重置视口。
11. **版本与损坏保护**：非 v3 或损坏文件拒绝编辑，不自动重写。
12. **卸载保存与重命名竞态**：标签关闭时用旧 `canvasPath` 和原 mtime 补一次保存，冲突或文件已不在时结果被忽略；重命名打开中的白板会改 `tab.path` 并触发编辑器重新 load，防抖窗口里的改动可能写到旧路径且错误被吞掉（见源码）。
13. **私密边界**：独立白板根存普通 JSON，日记不进入白板库。锁定或切换私密状态时 `clearVaultEmbedCache` 使相关缓存失效。

## 改动地图

| 要改什么 | 先看哪个文件 |
|---|---|
| 白板 JSON 字段/版本/迁移 | `src/lib/canvas/model.ts`、`electron/main.ts`（`canvas:*`） |
| 读取/保存/冲突/自动保存 | `CanvasEditor.tsx`（`doSave`）、`electron/main.ts`（`canvas:save`）、`src/lib/useAutosave.ts` |
| 卡片渲染/就地编辑/Handle | `nodes/BoardNode.tsx`、`BoardFlow.tsx`（`nodeTypes`） |
| 容器渲染/拖动/锁定/跟随 | `nodes/GroupNode.tsx`、`BoardFlow.tsx`（`handleDragStart`）、`FrameDetailPanel.tsx` |
| 连线/箭头/标签 | `edges/ArrowEdge.tsx`、`EdgeDetailPanel.tsx`、`CanvasEdge` 模型 |
| 对齐/分布/复制/删除 | `src/lib/canvas/geometry.ts`、`src/lib/canvas/graph.ts`、`src/lib/canvas/clipboard.ts`、`SelectionToolbar.tsx`、`CanvasEditor.tsx` |
| 撤销/重做 | `src/lib/canvas/history.ts`、`CanvasEditor.tsx`（`applyDoc`/`applyHistoryDoc`） |
| 白板收藏集/事件 | `useCanvasGroups.ts`、`CanvasLibraryContent.tsx`、`LibrarySidebar.tsx`（`LibraryBranch`）、`events.ts` |
| 嵌入预览 | `src/components/embeds/loader.ts`、`EmbedCard.tsx`、`CanvasEmbedPreview.tsx` |
| 设置/预设/标签与分屏 | `src/shared/settings.ts`、`CanvasGridControls.tsx`、`PresetBar.tsx`、`workspace/types.ts`、`DocumentPane.tsx` |

## 验证

自动：`npm run verify`（= `npm run lint` + `npm run docs:check`）。`docs:check` 会校验本文的路径、链接、`npm run` 脚本与行数（手写文档 ≤300 行）；只改代码时仍以 `npm run lint` 为底线。按项目约定，不跑 Playwright/CDP/截图自动化，UI 由人工验收。

UI 手测清单：

- 新建白板 → 打开标签 → 重命名 → 分组里的路径与标签标题同步；删除 → 文件进回收站、标签关闭、分组引用消失。
- 新建白板 → 文件落在 Whiteboards → 白板库列表可见、可打开/保存/重命名。
- 打开白板改内容，等自动保存；用外部编辑器改同一文件后再改一次，应弹冲突；分别试「重新加载」和「覆盖保存」。
- 收藏集：新建、改名、换图标、移入和移出，删除收藏集保留文件。核对最近编辑只在全部白板显示。
- 卡片/连线：双击新建、双击编辑、拖拽/缩放、右键复制、对齐/分布、围绕所选建容器；连线两端/标签拖动/线型/粗细；删除节点后相关连线消失。
- 容器：拖动带卡片、关闭 `moveContents` 后卡片留在原地、锁定后不可拖动/缩放、删除容器不删卡片。
- 嵌入：在笔记里 `![[URI]]` 显示只读预览；空白白板显示占位；点击打开正确标签；保存白板后预览刷新。
- 分屏：白板与笔记/PDF 左右分屏；切换模块后白板不穿透（minimap/节点不残留）；左下角「适配视图」、右上角「详情面板」与顶栏「分屏」按钮可用。
- 工具栏：切换背景/网格/吸附/导览图，检查分屏溢出菜单与重启保留；保存预设、拖入画布、重命名/删除，达到 8 个上限时报错。

连线必须有 sourceHandle 和 targetHandle。无法完整读取连线时标记文件损坏，禁止覆盖原文。
