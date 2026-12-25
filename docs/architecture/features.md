# 功能域导览

本文件按功能域回答「从哪里进、主流程怎么走、哪些不变量不能破、改这里要动哪些文件、怎么验收」。路径均为仓库内真实文件；行为细节以源码为准，标「见源码」处表示本文未给出结论。

**速览**：资料库（笔记 / PDF / 白板）→ 任务 → 设置 → 变更日志；按任务只读对应小节。
**目录**：资料库-笔记 · PDF · 白板库 · 任务 · 养成 · 设置 · 变更日志 / 启动屏 · 跨域不变量 · 验证

## 1. 资料库-笔记

完全退出后可移动整个数据目录，再启动并重新定位同一数据集。设置中可按目录名新建、登记或复制导入文件夹。素材复制不继承对象 ID，收藏集跟随库 ID。只登记 Notes 直接子目录，支持改显示名、图标和顺序。PDF 和媒体库从侧栏、工具栏与空态共用 ImportMenu 的文件及文件夹操作，目标固定为发起时的收藏集，库级入口默认未分组。PDF 递归收集并确认数量及目标，复制到 PDFs，仅成功路径移入目标，封面分自定义与自动缓存。

**入口**
- `src/components/library/LibraryView.tsx`：按 `workspace.library.kind`（`note` / `pdf` / `canvas`）渲染内容区。`AppSidebar` 直接挂载 `LibrarySidebar`，两列共用 `LibraryDragScope`。
- `src/components/library/LibraryDataProvider.tsx`：一次装配 `useNoteLibrary`、`usePdfDocuments`、`usePdfCollections`、`useCanvasLibrary`、`useCanvasGroups`，组件用 `useLibraryData()` 取。
- 笔记内容 `NoteLibraryContent`；收藏集状态 `src/components/useCollections.ts`；收藏集详情与分组拖拽 `src/components/CollectionDetail.tsx`；共享类型 `src/components/collectionTypes.ts`。

**主流程**
1. 切库：`useNoteLibrary` 按规范路径维护最近访问的 5 份仓库快照，包含完整笔记摘要、选中项与独立搜索结果。私密库及未完成扫描的快照在切离时清除，锁定或移除也清除。侧栏与正文共读快照，显式点击子项优先于上次选择。收藏集树与成员由 catalog 的 `library:summary` / `library:list` 派生，不进入快照。
2. 未命中用 `getVaultLibrarySummary` 取笔记摘要与扫描状态；首载用 `TideLoader`，有旧普通库时保留只读内容，150ms 后才提示切换。命中直接展示，停留 450ms 后静默校验摘要，切离取消校验，保留请求期间的本地修改。
3. 扫描：主进程 watcher 800ms 防抖 → `scanVaultIncremental` 按 mtime 差量 → `vault:updated` 推 `NoteListChanges`；`mergeNoteChanges` 按所属库更新已缓存列表，保留未变行对象身份。无差量时刷新当前库或失效对应非当前快照。搜索单独查询，禁止用筛选结果自愈收藏集。
4. 笔记库漏斗按标题筛选（`searchNotes` / `vault:search`），上限来自 `search_result_limit`。收藏集和私密库不显示该控件。正文检索统一进入全局搜索的笔记分类，可按库、标题或正文缩小范围。
5. 收藏集：由 `useCatalogOrganization` 从 catalog 摘要与成员投影成 `NoteCollectionData[]`；`useCollections` 提供 CRUD、分组、跨收藏集**移动**、批量移动/移出/删除，全部经 `library:command` 写入（含 `position` 排序）。删除收藏集可用 toast 撤销，撤销按快照经命令重建。唯一归属由 `library_memberships` 主键与「移动」语义保证。
6. 拖拽：`LibraryView` 和常驻侧栏共用的 `DndContext` 处理「笔记 → 侧栏收藏集」与收藏集排序；`CollectionDetail` 内是组卡片排序、笔记在「未分组/组」之间移动与组内排序，id 约定 `group-<id>` / `note-<relPath>` / `coll-<id>`。树形侧栏仓库父行不参与拖拽。
7. 多选：所有资料库列表共用 `useMultiSelect`（`src/lib/useMultiSelect.ts`）+ `SelectModeButton` + `BatchActionBar`；`scopeKey` 管换库/换收藏集/搜索/集合时的自动退出（筛选即时生效），`keys` 管剪枝、全选与 `Shift` 区间。各来源批量动作：笔记 = 移动到收藏集 / 移出收藏集 / 回收站（`trashFiles` 后对成功项补 `deleteNotes`，再 `removeDocs` 只关成功项的标签）；白板库 = 移动到分类 / 移出分类 / 回收站；PDF = 移动到收藏集 / 移出 / `deletePdfDocuments`（`pdf:delete-documents`）。
8. 重命名/回收站：`renameNote` 改名时由主进程同步 catalog 路径。成功后 `updateNotePaths` 触发组织数据刷新、`updateDoc` 同步标签路径和标题。单条删除先 `trashFile` 再 `deleteNotes`。

**不变量**
- 单个收藏集内：一条笔记要么在根 `notePaths`，要么在恰好一个分组；**跨收藏集唯一**——一条笔记最多属于一个收藏集，否则视为未分类。归属由 `library_memberships` 主键与 `move` 命令保证。
- 路径是库内相对路径 + 正斜杠；比较统一走 `noteKey`（大小写不敏感）。
- 收藏集只存路径，不存内容；应用内改名同步路径，外部移动后保留失效成员，唯一同名仅供确认。
- 收藏集写入被 `dataVaultPath === vaultPath` 把关：暖切换期间宁可丢弃也不写错库。
- `last_coll_<vaultPath>` 经设置键映射记住选中收藏集（值为 `collection_id`）。
- 仓库顺序固定为 `vault_paths` 数组顺序，在设置笔记库列表中拖动调整；各库共用顶部单击入口。切库时恢复上次笔记收藏集，数据未就绪时不展示其他库收藏集。

**常见改动点**
- 新增收藏集操作 → `useCollections` 加 handler，再接到 `LibrarySidebar` 库名右侧的 ＋（笔记/PDF 共用 `SidebarSectionHeading`）；工具栏无「新建收藏集」。XOR 由 `handleMoveNote` / `handleMoveNoteDirect` 维护。
- 多选/批量动作 → 复用 `useMultiSelect` + `BatchActionBar`（动作写成 `BatchAction[]`），不要在页面里重写选择状态；约定见 [ui-kit](../guides/ui-kit.md) 的「多选」。
- 笔记平铺列表用 `ItemRow`，行高与虚拟列表估值同为 44px。标题旁显示相对目录，窄栏依次收起标签、收藏集与修改时间。收藏集用 `Badge`，按相对路径取所属收藏集。标题与正文检索复用 `SearchHighlight`。
- 笔记与 PDF 收藏集在侧栏右键菜单选色，保存到各自收藏集的可选 `color` 字段；恢复默认清除此字段。侧栏、拖拽预览、笔记徽章与 PDF 卡片统一经 `collectionColor(color)` 取色，默认靛青，改名不变色。
- 搜索语义 → 本库经 catalog 列表查询匹配标题、路径与分组名，跨库见 `electron/searchWorker.ts`；筛选结果禁拖拽，卡片与行统一 Enter / Space 打开。

**验证**
- 两个 vault 来回切，无残留笔记、无错库写入；外部改名后收藏集不出现「缺失」；跨组/跨收藏集拖拽与批量回收站后重开仍在原位（被删的除外）。

## 2. 资料库-PDF

**入口**
- 库页 `src/components/library/PdfLibraryContent.tsx`（注意在 `library/` 下，不在 `pdf/` 下）；阅读器 `src/components/pdf/PdfReader.tsx` 由工作区分屏挂载。
- 扫描与文档列表：`src/components/pdf/PdfDocumentsProvider.tsx` → `usePdfLibrary`，在 `src/main.tsx` 根部提供，全应用共享一次扫描。
- 收藏集 `src/components/pdf/usePdfCollections.ts`；类型与 URL 工具 `src/components/pdf/types.ts`；网格与卡片 `PdfGridView` / `PdfCard` / `PdfCover`。

**主流程**
1. 数据目录下的 PDFs 是固定库根。经 getPdfState 与 listPdfs() 读取状态和列表，rescanPdfs 重扫；目录不可用时检查磁盘和权限后重试。
2. 扫描（主进程 `electron/pdfRepo.ts`）：切库、手动重扫、watcher 与窗口聚焦共用扫描入口。递归收 `.pdf`、跳过点目录，按 `modified_at` 差量 upsert；遍历不完整时**不**推断删除。只有属于当前库本轮激活的扫描能更新索引、清理封面和推送 `pdf:updated`。
3. 封面：`PdfCover` 进入可视附近后（`IntersectionObserver` + 2 并发队列）用 pdf.js 渲染首页 JPEG（宽 360），`savePdfCover` 落到 `userData/pdf-covers/<datasetId>/<id>-<version>.jpg` 并递增 `coverVersion`；`coverDirty` 待重建；自定义封面走 `choosePdfCover` / `resetPdfCover`。
4. 阅读：`PdfReader` 用 `pdfDocumentUrl`（`pdf-doc://doc/<id>`）流式加载，`setPdfPageCount` 回写页数。页码、缩放与双页模式按文档 id 暂存 `src/lib/pdfReaderState.ts`，书架订阅本次会话进度。页码就地编辑，回车或失焦跳转，Esc 取消。书签由 `pdfOutline.ts` 后台解析，不阻塞首页。
   - [文档视口](renderer.md#文档视口) 按行虚拟化，跳转用 `scrollToIndex`。
5. 排序/搜索：catalog 列表查询支持 title/added/modified/pages/bytes 与升降序（title 升，其余降）；排序由 `useSortPreference` 按库与收藏集记忆，未记忆回落设置 `pdf_default_sort`。搜索仅全库显示，进收藏集清空；筛选期间禁拖。
6. 收藏集：`usePdfCollections` 经 `useCatalogOrganization` 从 catalog 投影，选中项记 `last_pdf_coll_<repoPath>`（`collection_id`）；一条 PDF 最多属一个收藏集（`library_memberships` 主键 + `move` 语义）；读取按当前库根匹配来源；索引刷新保留缺失成员；拖到侧栏收藏集由 `LibraryView` 的 `DndContext` 处理，拖放即移动。
7. 对象预览：`ObjectReferences` 通过对象 URI 解析 PDF，按根和绝对路径匹配当前库文档，`EmbedCard` 用 `pdfCoverUrl` 显示封面。目标缺失时不按标题查找替代。
8. 删除：卡片菜单 → `deletePdfDocuments`（回收站 + 删行 + 删封面），成功后 `removeDocs` 关标签。

**不变量**
- `pdf-doc://` 只服务 `pdf_documents` 中、且路径落在当前库根内的行（`PdfRepo.resolveDocument` 把关）；带 Range，禁止整文件读进内存。
- `pdf-cover://cover?id=…&v=…` 按文档 ID 读取设备缓存或 PDFs/covers 下的自定义 JPEG，`v` 参与缓存失效；渲染层永远不直接读磁盘。
- 封面生成失败按 `(id, modifiedAt)` 记住，同一文件本会话不重复重试。
- `acquirePdf` 按版本共享封面、预读和阅读器的加载任务，空闲限两份、25 秒，库更新淘汰。超过 64 MiB 不预读、不留空闲实例。
- 收藏集只存库内相对路径（正斜杠），比较用 `relKey`（大小写不敏感）；一条 PDF 最多属于一个收藏集；外部改名后保留失效成员。

**常见改动点**
- 排序字段/方向 → `src/components/pdf/types.ts` 的 `PdfSort` / `PDF_SORT_DIRECTION` + `src/lib/librarySort.ts` 的 `useSortPreference`。
- 封面尺寸、并发、触发距离 → `PdfCover.tsx` + `src/components/pdf/pdfjs.ts`；落盘在 `electron/main.ts` 的 `pdf:save-cover`。
- 协议与路径校验 → `electron/main.ts` 的 `registerPdfProtocol` / `registerCoverProtocol`，不要绕过 `PdfRepo.resolveDocument`。
- pdf.js 字体/CMap/wasm 资源走 `pdf-asset://`，映射见 `registerPdfjsAssetProtocol`。

**验证**
- 换库根后旧列表不残留；外部增删 PDF 后网格自动更新且封面按需重建；大文件能翻页（Range 生效）；外部删除后仍能检查收藏记录。

## 3. 白板库（资料库侧）

白板库按收藏集/分组展示；跨库卡片只显收藏集徽章（PDF 同，无 `origin` 文本）。工具栏提供排序（标题 / 修改时间 / 添加时间，自然方向，按收藏集记忆）；筛选时禁拖，分组整块接收拖放。详见 [白板](canvas.md)。

## 文件属性

笔记、PDF、白板、图片、视频从列表或引用右键打开「属性」，前三类也可从标签菜单、工具栏或 Alt+Enter 打开。日记和养成表单独立。ResourceProperties 归属先选收藏集，有子分组才显分组下拉（空即集根），不拼名。PropertyDialog 用 ObjectInfoDialog，固定头尾，扩展名不可编辑。公共资源有信息/关系两页签，私密资源仅信息页。切换页签保留草稿，离开前确认放弃修改。手动关系立即生效，取消表单不撤销关系。非媒体库文件按已授权根读取属性，笔记标签只读。改名前先保存当前编辑内容，再同步标签、历史和分屏。归属/封面保存失败可重试。PDF 选封面先暂存主进程，保存时写入。媒体库只按会话和媒体 ID 操作，磁盘改名不改导入名和链接。

## 资源浏览

PDF 与媒体库共用 LibraryViewControls、LibraryScale、CoverSelection、collectionBatchActions 和拖放入口。按库、收藏集和布局记忆选项与尺寸。PDF 保持纵向封面，列表复用 ItemRow，两种布局按行虚拟化。普通浏览不限条数，搜索仅在全库显示，进收藏集清空；空搜索统一「无匹配结果」+「清除搜索」，刷新保留旧结果，仅首载显示骨架；换排序字段取自然方向并回顶。库内搜索沿用媒体检索多词条件，月份统计与分页用相同过滤。全选只覆盖当前显示结果或当前页，切换范围退出多选，排序保留仍可见选择。PDF 收藏集分组同白板：标题整行折叠（保留空分组提示与列表头），可重命名/换图标/删除并保留图标颜色，拖放覆盖整组（含未分组），标题 ＋ 直接导入 PDF。

两库导入都锁定发起时的目标，复制中可转后台，从工具栏查看进度或结果。PDF 按处理文件数报告进度，同一批拖入的重叠路径去重，同名文件仍自动编号。媒体库沿用内容去重与字节进度。

## 外置媒体库浏览

音频支持 MP3、WAV、FLAC、M4A、Ogg Vorbis 和 Ogg Opus（.ogg / .opus）。音频和视频共用「音视频」筛选项。音频按文件修改时间归档，媒体库、引用和播放器优先用内嵌专辑封面，无可用时显示音符。视频保留海报和进度条预览帧。导入时尽量读取时长，缺少帧数的 MP3 按码率估算，播放以解码器为准。

MediaPlayer 默认顺序播放，自然播完后按当前筛选及排序跨页查找下一项音视频，引用按传入顺序，均跳过图片，到末项停止。单项循环用原生 loop。手动切换仍可浏览图片。播放模式、音量、静音和常规倍速仅本次弹窗内共享，临时加速不带到下一项。

网格与等高各四档目标尺寸，旧值取最近档，列表三档。网格每次至少变两列，能放四个最小格时至少四列，窄窗按容量布局。GalleryPreview 先显示缓存或小图，稳定 150ms 后按可见框、裁切与像素比选长边 256–1536 缩略图。返回像素不足或解码失败时，仅媒体库对尺寸已知、≤3200 万像素且 ≤32 MiB 的图片串行读取授权原件缩放。新图成功前保留上一张可用预览。列表、视频与正文引用不读原件补图。

媒体库和对象引用经 GalleryViewer 打开 ImageViewer 或 MediaPlayer，共用 MediaViewerStage 导航与悬浮工具栏。音视频沿用 gallery-media 协议和原生解码，视频播放时闲置 2.5 秒隐藏控件。单击或空格播放暂停，双击或 F 切换全屏，Esc 先退出全屏。左右方向键跳转 5 秒，上下调整音量，M 静音，PageUp / PageDown 切换媒体。滑杆聚焦时优先调节它。GalleryViewer 持有固定的弹窗和全屏容器。切换时暂停旧媒体并保留上一画面，新舞台就绪后释放旧内容；授权最多等 900ms，超时显示加载态。关闭时释放媒体源。

媒体库、PDF 与白板共用 LibraryBranch、GroupNavRow、CollectionSection、CollectionDialogs、LibraryTitle 和工作区收藏集导航。箭头仅展开，库名恢复上次选择，固定「全部」子项与面包屑可回全库。白板顶层收藏集同分支：折叠、排序、接收白板拖放，右键新建白板；二级分组只在内容区显示。useGalleryCollections 按 galleryId 本机记忆选择，展开或进入时按会话加载摘要。收藏集可拖动排序，媒体沿用 objectLinks 令牌，校验媒体库 ID 后移动。新建后进入，删除只解除归属。媒体最多属一个收藏集，无二级分组。

媒体库只挂载当前页，离页释放令牌。全库和收藏集均可按类型、星标筛选。全库卡片用 CollectionLabel 标明归属。工具栏、空态用 ImportMenu，支持拖放。GalleryTask 确认导入，后台进度与结果从工具栏查看。重复项保留归属。离线可重连、重新定位或打开 settings-gallery。属性用 GalleryAssetEditor。全局搜索和对象选择器仅在选定媒体库或输入媒体 URI 时查询。

设置 → 数据管理 → 数据维护的「原件完整性核验」弹窗手动核验全库，离页继续。历史与当前异常分开显示。已知异常在网格和列表标记，侧栏按需显示「异常原件」。单击查看建议，右键或多选复查。仅缺失项可匹配备份或确认移除记录。见[原件维护](main-process.md#外置媒体库)。

GalleryGrid 每页最多 120 项。galleryLayout 计算网格、等高和列表可见范围，按纵向边界虚拟化。布局、排序、分组、列表列与各视图显示选项按媒体库和收藏集存本机。换排序字段取自然方向（标题升，日期与大小降）；切到名称、大小或分辨率排序时取消时间分组，可重新指定；筛选或搜索期间禁拖。列表固定表头与行共用列宽，窄窗暂时隐藏次要列。工具栏提供排序、分组、视图、显示选项（含仅看星标）、多选与导入；分页与挡位缩放为底部悬浮栏（左分页、右缩放），多选时批量栏接管。网格按目标宽度合并列数档位。切换布局保留本页选区，调大小尽量保留可见项。滚动不换页，仅页码、跳月和查看器跨页请求另一页。排序、分组或筛选变化从第一页开始。多选、Shift 范围和全选限当前页。图片复用 ImageViewer，sequence 将当前图片映射到全局序号。跨页只请求目标页，关闭或重选当前页项目时丢弃迟到响应。视频切换时停止并释放来源。退出媒体库撤销页面令牌。

图片和视频共用全屏舞台，闲置时隐藏控件。右键菜单按来源授权，网格与查看器共用管理操作，普通附件不继承媒体库权限。图片 1 键按原始尺寸显示，0 适应窗口，R / Shift+R 临时旋转，换图复位。视频悬停进度条按需创建静音预览，离开即释放。播放时短按左右键跳转 5 秒，按住 350ms 临时 3× 播放，松开、暂停或失焦恢复。

左下角 MonthJump 使用当前筛选范围的拍摄月份统计。按拍摄日期排序或按月、日分组时，按升降序累计目标月之前的数量，日期未知始终排末尾。选择年月只定位到该月首项，不改变筛选。面板按年显示 12 个月的数量和相对热度。页内滚动同步顶部月份，页尾无法置顶时保留跳转月份直到再次滚动。

## 4. 任务（养成模块内）

**入口**
- 养成 · 今天页的任务列表（`GrowthTasksCard`，由 `GrowthTodayView` 渲染）：逾期 / 今天 / 未来 7 天 / 更晚 / 未安排，底部可展开「已完成」；侧栏不再有单独的任务页。
- 任务属性 `GrowthTaskModal`；卡片顶部只有一个快速输入（回车保存），日期与能力在属性里排；没有再放第二个「新建」入口。
- 托盘「新建任务」唤起主窗口，打开已有的任务表单。

**主流程**
1. 任务卡片顶部输入框调用 `addGrowthTask`，起始和截止默认为今天。保存后通过 `onChanged` 刷新列表。
2. 分组：`src/lib/taskDates.ts` 的 `bucketGrowthTasks` 按本地日期分为 逾期 / 今天 / 未来 7 天 / 更晚 / 未安排；区间内任务只出现一次，`逾期` 只看截止。
3. 完成：`completeGrowthTask` 写 `completed_at`，任务离开未完成分组、进入底部「已完成」（最近 50 条，可撤销/删除），并弹一条完成提示。
4. 能力关联：任务可选关联一个能力（`growth_tasks.capability_id`，删除能力时 `SET NULL`）；能力详情「相关任务」按能力过滤，新建任务可直接预填能力。
5. 页面布局：应用默认落在「今天」页；任务卡只在今天页右栏，覆盖今天与逾期、支持快速输入和完成分组；旧日记在独立的「日记」页按年/月浏览。能力页「总览」左栏是领域分布雷达卡（撑满左栏高度，雷达 + 等级提示词作为一组垂直居中，雷达随左栏加宽放大），右栏是全部能力泳道（左侧固定领域标签列，右侧 chips 换行，领域间有分隔线）；单领域页保持领域雷达 + 能力列表。原首页的「今天做什么 / 最近怎么样 / 赛季海报」不再单独存在。

**不变量**
- 任务没有 `status` 枚举：`completedAt` 为空即未完成；完成不写能力分、不改等级、不产生投入记录（首次完成仍计 1 赛季分）。
- 起始/截止是闭区间；单日期等价于起始=截止；只有 `今天 > 截止` 才算逾期，起始过去不标红。
- 设起始且截止为空时自动补同一天；两边都有值后修改一边不移动另一边（只在倒置时夹取）；清除任一日期清空整段区间。
- 任务属于至多一个能力；没有能力也可以存在；能力归档不影响已有任务。
- 任务不产生编年史大事；首次完成计 1 赛季分（重开再勾不重复），不改能力等级；已完成任务只按 `completedAt` 的本地年份计入编年史的「记录」统计。

**常见改动点**
- 任务字段/查询 → `electron/database.ts` 的 `growth_tasks` / `toGrowthTask`，再同步 `src/shared/models.ts`。
- 日期分组/逾期规则 → `src/lib/taskDates.ts`；日期原语 → `src/lib/dates.ts`。
- 任务列表/详情 → `GrowthTasksCard`、`GrowthTaskModal`；能力页总览布局 → `GrowthBoard`、`GrowthDomainDistribution`。
- 新文案 → `src/i18n/zh.ts` 与 `en.ts` 双份。

**验证**
- 设今天/明天/区间后任务落在正确分组；区间任务只出现一次；逾期只看截止。
- 完成/重新打开/删除；已完成列表最近 50 条；完成关联任务只更新任务状态，不产生投入记录。
- 删除能力后任务保留、能力徽标消失；能力详情「相关任务」与能力页总览的任务卡片同步。

## 5. 养成

**入口**：`src/components/growth/GrowthView.tsx`（五个视图：今天 / 日记归档 / 能力 / 赛季 / 编年史，默认「今天」）；派生算法在 `src/lib/growth.ts`。

**要点**：能力量表（等级 + 证据 + 只增快照；只有校准改等级）、挑战/赛季/作品（过关只记录结果与赛季分，不改等级；挑战用概述说明内容，过程在详情页用 Markdown 随时编辑，结算时记录结果与复盘；作品按封面 + 一句话介绍 + Markdown 说明在赛季页卡片墙展示）、编年史（单年年度仪表盘：带年份与主题色描边的年度数据三组表、64px 等级字体年份、雷达、全宽日记热力图、限高滚动的大事 | 作品与当年赛季段位卡；「全部」只保留按开季年份分组的赛季段位卡；日记锁定后热力图仍以只读活动视图显示）。

完整主流程、不变量、文件地图与验证清单见 [养成](growth.md)。

## 6. 设置

**入口**
- `src/components/Settings.tsx`：右侧固定分类 `general` / `vaults`（笔记库、PDF、日记存储都在此页）/ `editor` / `canvas` / `appearance` / `search` / `shortcuts` / `external`；分类记忆在 localStorage `ui_settings_category`。从顶栏打开唯一的设置标签。定向跳转在 `makeSystemTab("settings")` 的结果上附带 `settingsTarget`（分类和可选锚点），例如日记空态直达 `settings-diary`。
- 分区实现都在 `src/components/settings/`，统一用 `controls.tsx` 的 `SettingRow` / `SettingBlock` / `Toggle` / `Select` / `NumberInput` / `Slider` / `SectionHeader`。

**主流程**
1. 启动：`src/lib/settings.tsx` 的 `SettingsProvider` 用一次 `getAllSettings` 批量加载，再按 `decodeSetting` 得到类型化值；业务组件读 `useSettings().values`。
2. 改动：`set(key, value)` → `normalizeSetting` + `serializeSetting` → `setSetting` → 派发 `settings-saved`（`Settings.tsx` 顶栏闪「已保存」2 秒）。
3. 恢复默认设置入口位于「通用」底部。确认后 `reset()` 把 `SETTING_KEYS` 全部写回 `DEFAULT_SETTINGS`，`Settings.tsx` 另外把主题恢复 `graphite`/深色、语言恢复中文。
4. 语言：`useT().setLang`，存 localStorage `ui_lang`（`src/i18n/index.tsx`），**不在**设置注册表里。
5. 窗口与启动（通用分区）：`close_behavior`（`quit` 退出 / `tray` 最小化到托盘）、`auto_launch`、`auto_launch_hidden`；行为都在主进程（见 [主进程](main-process.md) 的「托盘、关闭行为与开机启动」）。设置页用 `app:get-launch-state` 提示「开发模式不写启动项」「平台不支持」。
6. 数据管理沿用 `vaults` 和 `settings-diary`。依次展示数据目录及整根备份说明、空间分布、[外置媒体库](main-process.md#外置媒体库)、笔记库和存储偏好（含 PDF 与日记）。媒体库单独登记，重置设置不清除授权。媒体库区块仅管理位置、连接和备份说明；数据维护两行（附件与封面、媒体库原件完整性）分别打开操作弹窗。更换媒体库先校验目标，断开需确认。收藏集在资料库侧栏管理。附件是主目录总量的子集。移出笔记库只取消登记。编辑显示名和图标不改目录名。
7. DiarySection 显示固定日记根，支持设密、解锁、修改密码和打开文件夹。
8. 附件统计与清理预览复用 AttachmentCleanupModal 和 attachmentGc。AttachmentService 统计笔记、白板、作品、赛季和 PDF 封面，排除日记。跨库、白板及养成记录中的文件名保护同名图片。仅列出距上次修改超过 5 分钟的候选笔记图片，重复内容不合并。用户确认后执行前重扫并比对文件身份和摘要，草稿或扫描异常阻止回收。

**不变量**
- 附件清理只进回收站、不永久删除；锁定库、有笔记读不出来、未过 5 分钟宽限期的文件整体跳过（宁可漏删）。
- 新设置项先在 `src/shared/settings.ts` 的 `AppSettings` + `DEFAULT_SETTINGS` + `SETTING_META` 注册，再写 UI；范围/枚举/颜色校验只在该文件的 `decodeSetting` / `normalizeSetting`，UI 不要重复 clamp。
- 日记根由主进程提供，通用设置不可写。
- 存储是字符串；`json` 类型应提供规范化函数（`JSON_NORMALIZERS`，参考 `shortcuts`、`canvas_presets`），否则原样透传。
- 设置页不手写行布局；视觉与控件约定见 [ui-kit](../guides/ui-kit.md)，逐项键值清单见 [settings](../reference/settings.md)。
- 语言（`ui_lang`）不在注册表，别在分区里伪造；主题 `theme` 已注册为设置项（enum，options 来自 `THEME_IDS`），但外观页仍用自定义色板网格，不走 `SettingRow` 的 `Select`。

**常见改动点**
- 新增分区 → `src/lib/settingsNavigation.ts` 的 `SettingsCategory` / `SETTINGS_CATEGORIES` + `Settings.tsx` 的 `categories`（图标/文案）+ 新 `<X>Section.tsx`。
- 新增设置项后跑 `npm run docs` 重新生成参考，否则 `docs:check` 报 stale。

**验证**
- 任一项改动重启后保留、顶栏出现「已保存」；越界输入被夹回合法区间；重置后全部回默认且语言/主题也回默认。
- 关闭行为：`quit` 关窗退出；`tray` 关窗后托盘仍在、点图标/快捷键能回到应用；开发模式的开机启动提示正确。
- 工作区恢复：冷启动固定养成-能力总览（标签保留、无激活文档）；关到托盘再打开保持当前页面/分屏；`--hidden` 启动后从托盘打开恢复上次现场。
- 快捷键：「呼出主界面」在任何应用/仅托盘驻留时都能把主窗口带到前台；与其他快捷键冲突时录制器报冲突；被其他程序占用时显示注册失败提示；修改后无需重启即重新注册。

## 7. 变更日志 / 启动屏

**入口**
- `src/components/ChangelogView.tsx`：顶栏设置按钮旁的公告按钮打开唯一的系统标签，数据来自 `src/data/changelog.ts`。
- `src/components/SplashScreen.tsx`：`App.tsx` 启动时全屏覆盖，`hydrate()` 完成后 500ms 淡出。

**主流程**
1. changelog 每条含 `version/date/summary`，细节二选一：`highlights`（图标 + `palette` 卡片）或 `changes`（平铺列表）；最新版本在最前，首次挂载默认全部折叠，离开再回来保留滚动位置和展开状态。
2. 工具栏按版本系列选择（如 2.3），2.0 之前的系列归入历史版本。正文倒序显示系列内的补丁版本，切换系列回到页顶。
3. splash 固定展示 logo、`ISLAND`、`splash.tagline` 与三个跳动点。

**不变量**
- `changelog[0].version` 必须等于 `package.json` 的 `version`，版本号严格降序、不可重复；违反会被 `npm run verify` 拒绝。
- `highlights[].palette` 只能是 `TagColorKey`；文案是中文硬编码字符串（历史记录，不进 i18n）。

**常见改动点**
- 发版：加一条 entry（`summary` 必填，大功能用 `highlights`），同步 `package.json` 版本号。
- 公告写法：按重点组织，一个重点只占一张卡片（同一主题不拆成多张，如统一对象体系与其引用、关系合为一张）；其余细节与兼容说明放 `changes`。

**验证**
- `npm run verify` 通过；打开变更日志能看到新版本并展开；工具栏可切换版本，切走再回来保留阅读位置；冷启动看到 splash 且在数据就绪后消失。

## 跨域不变量

1. **DB 只经 IPC**：渲染层不碰 Node，所有 SQL 在 `electron/database.ts`；新通道同时改 `electron/main.ts` + `electron/preload.ts`，否则 `docs:check` 的 IPC 契约检查失败。
2. **路径安全**：读取/保存/附件/协议先过 `findOwningVault`（最长前缀、大小写不敏感），库外路径直接拒绝（`NOTE_OUTSIDE_VAULT` / `CANVAS_OUTSIDE_VAULT` / `VAULT_LOCKED`）；`.vault-meta` 侧车写入还要求 `requireVaultRoot`，只接受精确库根（否则 `OUTSIDE_VAULT`）。
3. **异步列表三态**：首载无数据用 `Skeleton` / `SkeletonRows`，已加载且空用 `EmptyState`，刷新时保留旧数据不闪空。
4. **i18n 双份**：界面文案一律 `useT()` + `src/i18n/zh.ts` / `src/i18n/en.ts` 对齐（`en.ts` 以 zh 为类型源），占位符两端必须一致。
5. **收藏集 XOR**：单个收藏集内一条笔记只在根列表或恰好一个分组；白板的「未分组」由「全部文件 − 组内路径」推导，不单独存储。
6. **暖切换**：切库/切仓库时不立刻清空，旧数据留到新数据提交；写入被目标库/仓库身份校验拦住，宁可丢弃也不写错地方。
7. **事件广播**：跨面板刷新靠 window 事件——`vaults-changed`、`settings-saved`、`canvas:changed`、`workspace:open-note`、`vault:locked`，加上 IPC 推送 `vault:updated`、`pdf:updated`。
8. **侧车文件**：收藏集/分组/PDF 收藏集都写在对应根目录的 `.vault-meta/*.json`；扫描忽略点目录，所以保存侧车不会触发重新索引。

## 验证

自动检查只有一条命令：

```bash
npm run verify   # = npm run lint（tsc --noEmit）+ npm run docs:check
```

`docs:check` 覆盖：生成文档是否过期、IPC 通道与 preload 双向对齐、`window.desktop.*` 调用存在、Markdown 断链与反引号路径、i18n 键与占位符、变更日志版本顺序、文档行数上限。只改源码时 `npm run lint` 足够；动到功能域文档就跑完整 `verify`。

手测清单（UI 一律人工验收，不做自动化）：

- **笔记库**：两个 vault 来回切无残留；外部增删笔记自动更新；拖拽入收藏集/跨组移动；批量回收站；搜索标题与正文都命中。
- **PDF**：换库根、外部增删、封面重建、大文件翻页、失效成员确认、删除到回收站。
- **白板**：新建/改名/删除、分组增删与拖拽、切库后分组保持、打开标签标题同步。
- **任务**：记录后不整理可直接设日期/完成；逾期/今天/未来 7 天/更晚/未安排分组正确；完成进已完成并可撤销；可关联能力。
- **设置**：改项后重启保留、越界夹取、重置（含主题与语言）、`npm run docs` 后 `docs:check` 通过。
- **变更日志**：新版本在顶部且可展开；冷启动 splash 正常淡出。

## 数据维护

设置 → 数据管理 → 数据维护 → 收藏集与白板分组。按已登记笔记库、PDF、白板逐库刷新检查收藏、子组与分组路径；失败库单列，其余继续。检查只刷新索引，不写整理信息，恢复原路径后重查即可。
同库只有一个同名候选且尚未归类时，点击行查看详情，核对路径后确认重新关联。右键移除失效记录须确认，不删文件。应用内重命名、主动删除保留显式流程。媒体库的复查、匹配备份、移除记录按项报告失败，失败选择在当前页保留。
手验用测试副本，覆盖空库、跨页、同名冲突、已归属候选、外部还原、检查后改分组、部分不可读、深浅色与键盘。白板分组读取失败时应能重试且不覆盖原文。PDF 重扫不完整时不得显示成功。

### 异常展示与处理

- `DataIssueKind` 区分缺失、不可读、不安全、变化、结构异常、版本不支持、失效引用和未引用。离线、锁定属于来源状态，检查未完成属于任务结果。`dataIssues.ts` 归一化错误与细分原因，`issue.*` 双语；紧凑表面按 `issueDisplayReason` 显示类别，详情保留细分原因，占位共用 `IssueFilePlaceholder`。
- 解析反馈：PDF 封面/阅读器、白板打开/缩略图解析失败经 `library:feedback` 记 `invalid`/`unsupported`/`unreadable`，成功读取清除（见[异常检查](main-process.md#资料库异常检查)）。媒体库导入跳过不支持格式，预览解码失败不计入。
- 异常文件页仅在已知异常或停留该页时出现。总览每来源 5 条，末尾「查看全部 N 项」（44px `ItemRow`）下钻，来源段标题用设置 `SectionHeader`；单来源无正文标题（面包屑显示来源，重查按钮复查当前来源）。筛选入 `controls`，重查结果在 `subtitle`；条目为 44px `ItemRow`（文件名与目录、收藏集徽章列、分组文本列、原因列；宽 <600px 收收藏集、<820px 收分组，图库分组显 —），详情按收藏集/分组分块，多选勾选替代图标。不可用来源作左栏条目（不显示尾图标或计数）与状态卡；私有库不参与。滚动区 `[scrollbar-gutter:stable]`。
- 笔记收藏内直接标记。PDF 用完整文档索引，白板用完整文件列表比对分组，最多预览两项，可打开所属库报告。禁止用筛选结果判断缺失。读取失败提示重试。只在打开时解析白板，版本不兼容仍禁止覆盖。
- 点击失效成员先重查再打开详情。右键或批量条移除均须确认，详情可确认同名候选。报告按页选择，复查覆盖所选来源，移除限同一来源。媒体库仍按摘要恢复原件。附件未引用仅表示清理候选。日记仅在原有访问范围内展示读取失败。

## 资料库 v5

早期章节旁车仅描述旧版。普通启动只接受完整 v5 根；旧根需完全退出后用一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 升级，见[资料库 v5 数据模型](data-model.md#资料库-v5)。

`electron/library/catalog.ts` 先按目录身份和操作证据恢复未完成写入，再分库扫描。目录、文件身份、大小与时间一致且无变更事件时复用摘要。更换目录按路径和内容核对。同目录同名替换须确认。启动保留已知异常，扫描完成才允许处理。媒体库独立存储，日记独立解锁。

渲染层经 `window.desktop` 查询摘要、列表和异常。`useCatalogRows` 为 PDF 和白板按滚动位置请求分段数据，异常页用 `useCachedQuery` 分页并保留旧值。组织读写统一由 `src/lib/useCatalogOrganization.ts` 驱动（`library:summary` / `library:list` / `library:command`）。旧组织 IPC、`organization.ts` 投影与 `organizationEditor` 已移除。更换原件和重连均须重新核对确认时的文件身份，解析反馈不能授予文件操作权限。
