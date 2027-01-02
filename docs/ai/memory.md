# 项目记忆
> 核对：2027-01-02

## 1. 当前状态
- ROOT_SCHEMA 8。双根已备份升级重开。白板 v3 待验。
- 仅 `window.desktop`。模型 `src/shared/models.ts`，映射 `electron/database.ts`。
- markdown-it 读、CM6 写，frontmatter 卡只读。
- 四库共用 `GroupNavRow`、`LibraryBranch`，收藏集唯一归属。新来源复用分组/弹窗/拖拽。
- 仅能力手评 C–SSS。
- [日记](../architecture/growth-diary.md)按日加密存 Markdown，不进资料库或 SQLite。锁定只读活动摘要。
- 过滤失效文件。分环境整根备份，媒体另备。

## 2. 活约束 / 硬坑
- Electron 升级或重装依赖后 `npm run rebuild`。
- [升级](../guides/troubleshooting.md)核对新旧库 DDL（含索引）。
- Vite 5173 + `strictPort`，换端口白屏。
- 浮层限高取锚定侧余量。
- 路径用 `pathKey`/`normalizePath`，Win/macOS 忽略大小写。
- Catalog 存真实 mtime，正文标签同事务。
- 冷启回手帐，托盘重建传 `?restore-workspace=1`。仅托盘驻留时关菜单不退出。
- 打包版才写 `app.setLoginItemSettings`，托盘用 `public/icon-16.png`。
- React Flow 内联 `visibility`，白板标签用 `display:none`。区分侧栏与画布 `CanvasGroup`。
- 块走 `BlockSession`/container spec，勿直接聚焦子编辑器。
- `LibraryRef` 用库 ID 或固定模块。日记按日定位。
- `npm run docs`。设置元数据禁行注释。
- NSIS 隔离防 asar 占用，写临时文件失败查 Low 标签。
## 3. 最近决策
- D-405 安卓限今日日记，任务可改归属。
- D-404 安卓独立更新记录。D-403 双端移除编年史，v8 删表。
- D-402 安卓共用桌面色板。D-401 养成增量同步。
- D-400 v4.3.7 笔记和 PDF 共用页边大纲，PDF 窄时可展开浮层。
- D-399 环岛手记沿用主题 ID 与 D-380 灯塔滤光匣。D-398 v4.3.6 整理排版一次撤销。
- D-397 v4.3.5 设置重分类，工具栏返回上级，更新记录用石阶串联版本，石膏头像只放页边。
- D-396 工具栏按当前窗格返回上一级，保留标签。
- D-395 设置分区重置保留白板预设。
- **D-394** 笔记与 PDF 共用导入流程。
- **D-393** 作品图集最多 30 张，支持多选、拖入和粘贴。
- **D-392** 笔记与白板按出现位置混合翻看附件和媒体。图片共用调宽，白板手调后保留尺寸。
- **D-391** 笔记和白板共用纸质引用卡，图片按栏调宽，白板题注独立预览。
- **D-390** 测绘图点峰进领域，原位返回总览。领域只设名称和颜色。
- **D-389** 异常来源（D-338）窄窗用工具栏下拉，积分动态用折叠纸页。
- **D-388** Showcase 独立预览。**D-387** 分场景加载。
- **D-386** 表格原位编辑与拖排。**D-385** 提示块、养成正文就地编辑。
- **D-384** 选择器复用 D-378 电台。
- **D-383** 浮栏与折叠。**D-382** 读写定位。
- **D-381** 返航海图。
- **D-379** 属性信封先查手动关联。
- **D-377** 笔记共用考察簿页签。
- **D-376** 材质动效，文档原位淡入。
- **D-375** 侧栏用风琴折页。
- **D-374** 笔记库独立折叠。
- **D-373** 四库独立铺底，移除主题壁纸。
- **D-372** 系统页与异常共用 IndexedPage。
- **D-371** 四库复用书案材质。
- **D-370** 养成详情共用书案。
- **D-369** 纸签开合任务抽屉。
- **D-368** 手帐常驻，共用书案。
- D-367 赛季印章匣。
- **D-366** 能力并入赛季，显示实时等级。
- **D-365** 手帐与月历合并年度预读，锁定丢弃迟到结果。
- **D-364** 固定底板和右缘，清单只排宽窄两版。
- **D-363** 移除边缘拖动，保留月历拖放排期。
- **D-362** 半开与全开共用录入框、任务行和滚动区。日历固定右栏，清单随宽度延展。
- **D-361** 手帐材质离线生成。
- **D-360** [手帐月历](../architecture/growth-diary.md)按日盖印，页脚缩图跳月，点空白日补写。
- **D-359** [手帐](../architecture/growth-diary.md)合并今天和日记入口，书内翻页与补写，任务沿用真实日期。
- **D-358** [今天的日记本](../architecture/growth-diary.md)锁定先卸载内页。封面名是锁定可见的普通设置。
- **D-357** [任务月历](../architecture/growth-diary.md)按周排跨日任务，拖动保留抓取日偏移。
- D-354 主色交互、副色结构。D-353 三档装饰独立。D-352 设置统一保存和回滚。
- **D-351** [日记密码与恢复](../architecture/growth-diary.md#日记密码与恢复)可选离线密钥，找回时同步轮换，确认保存后生效。
- **D-350** [异常文件总览](../architecture/features.md#异常展示与处理)共用表头，来源随行显示，不可用来源集中提示。
- **D-349** 正常与异常属性共享 PropertyShell，异常只读展示并沿用目录与媒体库各自的修复和确认流程。

- **D-348** 数据管理按对象平铺分区（解散存储位置/存储偏好筐），`vault:create-managed` 去掉 `copy`/`register` 模式只收目录名（`Notes/` 下同名合法目录直接采用），设置页「新建笔记库」改用基于 `PromptModal` 的单输入 hook（`src/lib/useNewVaultModal.tsx`）；外部笔记导入后续放笔记资料库内而非设置。

- **D-347** 四库核验分段切换，支持后台进度和停止，本机仅保留上次完整核验摘要。

- **D-346** [资料库完整性核验](../architecture/main-process.md#资料库完整性核验)统一入口与异常页，公开库验证格式，媒体库比对原件。

- **D-345** 切库后正文就绪才入场。笔记侧栏保留摘要，成员就绪后开放编辑。

- **D-344** [v7 合并升级](../architecture/data-model.md#合并升级安排)完成。公开库共用登记和刷新状态，媒体库独立。比对新建库完整 DDL 和实库摘要，启动错误见 profile 的 startup.log。

- **D-343** [运行期布局](../architecture/data-model.md#合并升级安排)与通用设置分离。库导航用 ID，笔记和白板读写校验资源地址，密码会话仅限日记。该决策阶段暂保持 v6，随后由 D-344 统一升级到 v7。

- **D-342** 第二阶段共用 Catalog 扫描和连接级临时视图。该阶段暂保持 v6，后续由 D-344 统一升级到 v7。命令回执保留，只有终态且无重放结果的文件意图按 90 天清理。

- **D-339** 异常文件页来源状态：移除顶部「来源不可用或尚未核验」横幅与区块内通用 `RetryNotice`；不可用/未核验来源（离线、锁定、检查未完成、缺失笔记库、媒体库异常或未核验）改为左栏条目（尾部状态图标）+ 区块状态卡（`EmptyState size="card"` + `DataIssueIndicator` 图标 + 原因与建议），标题操作区给「重新检查此来源」/「前往设置」；私有笔记库不再误报；重查失败的 PDF/白板来源保留状态卡可重试；来源区块标题统一改用共享 `SectionHeading`（展示字体 + 菱形标 + 44px 基线，同养成/PDF/白板/媒体库），不再用与行相似的小字标题。

- **D-340** 资料库命令回执跨重启保留：`library_operations` 不再在启动时删除已完成回执；`library:command` 先按 `datasetId + operationId + input_fingerprint` 回放精确结果，只有新命令才校验当前 `Catalog.session`，避免响应丢失后的重复执行。


- **D-337** 解析异常入异常系统：PDF 封面/阅读器与白板打开/缩略图解析失败经 `library:feedback` 记 `invalid`/`unsupported`/`unreadable`（读取戳校验，成功清除）；异常占位统一 `IssueFilePlaceholder`，紧凑表面按 `issueDisplayReason` 显示，详情保留细分。媒体库导入跳过不支持格式、预览解码失败不计入。

- **D-336** 「图库」更名「媒体库」：界面文案统一为媒体库（英文 Media Library），同步更新公告与文档；代码标识、格式与通道沿用 gallery / ISGL / island://media，不动磁盘格式。

- D-335 今天、未设密码的日记、能力、四库、空收藏集及首次引导共用 `EmptyState size="module" fill`，移除 `GrowthEmptyGuide`。主操作与工具栏同名（导入 PDF、导入媒体、记录大事），PDF 仓库缺失用「重新扫描」，前往设置用 `settings.open`。错误态用语义色图标和重试。规格见[渲染层](../architecture/renderer.md#异步与交互模式)。
- **D-334** 资料库 v5：移除旧组织兼容层（`note-collections:load` / `pdf-collections:load` / `canvas-groups:load` / `library:members` / `library:organize`、`organization.ts` 投影、`organizationEditor`、旁车检查与 `dedupe*`），渲染层统一经 `library:summary/list/command`（`useCatalogOrganization`）；DDL 删除 `library_pins`、`legacy_id`、`library_legacy`；v4→v5 只由本机一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 执行，不写通用升级框架。

- **D-333** v4.0.0 发布：资料库 v5 作为破坏性数据格式升级，公告说明四库统一、异常维护与 v5 数据格式；本机数据根已完成 v4→v5 一次性迁移，旧版兼容接口已清理。

- **D-332** 四库菜单与视觉一致性（M5/M6）：右键菜单统一「导航、组织、属性、危险操作」，媒体库非异常项不再挂维护项，移除媒体库菜单与 PDF 标签工具栏的重复「在文件夹中显示」（属性面板统一提供）；回收站文案统一「移入系统回收站 / 可从回收站恢复」，收藏集、分组、失效记录统一「仅移除归属」；`SectionHeading` 对齐 `SectionCard` 44px 标题基线（展示字体、计数、前置折叠按钮、截断 + tooltip），PDF/白板/媒体库/笔记分组标题与卡片标题、元信息、内边距节奏统一。
- **D-331** 四库交互一致性（M3/M4）：空搜索统一 `global.empty` + `library.clearSearch`，搜索刷新保留旧结果（`useCatalogRows.loading` 仅首载，`refreshing` 表后台刷新）；排序方向取自然序、偏好经 `useSortPreference` 按库 + 收藏集记忆；筛选/搜索期间禁用改归属拖拽；白板文件走统一拖拽浮层，分组整块接收拖放，取消清理浮层；卡片/行统一 Enter/Space 且忽略连按；焦点环与拖放高亮共用 `SelectionCheck.tsx` 常量。
- **D-330** 异步列表缓存统一 `useCachedQuery`：按查询键缓存、按范围保留最后一次结果；筛选 / 分页 / 切来源先显示旧数据后台校验，仅首次加载显示骨架；筛选变化不重挂载视图。
- 四库以收藏集导航，分组与未分组在页内展示。首载骨架、已加载空态、刷新留旧数据，失败可重试。移除置顶入口和写入，启动时清理旧置顶。
- **D-329** 异常文件页含媒体库。左栏选来源，右侧分组，总览每来源前 5 条，按文件修复。原因用 `SelectButton multiple`，IPC reason 为数组。多选限当前来源，有异常才显示入口。
- **D-328** PDF 收藏集分组对齐白板：整行折叠、空分组提示、整段拖放高亮（虚拟行分段命中）、改名保留图标颜色、分组/未分组 ＋ 导入 PDF；折叠重查保留旧数据避免闪烁，列表头与缩放条按总数显示。
- **D-327** 四库共用 trailing `ToolbarCreateButton`（可带菜单）、`LibraryGroupActions` 和面包屑。进收藏集清空并隐藏搜索，空态禁多选。
- **D-326** 白板侧栏收藏集并入 LibraryBranch：展开/全部白板、拖动排序（catalog `reorder`）、右键新建白板、统一重命名/删除弹窗。
- **D-321–325** Catalog 异常统一维护、文件摘要复用、编辑会话版本与回收核对。
- **D-299–320** 媒体库/PDF 共享浏览与播放器、ISGL 单层收藏集、异常标记与浮层分级叠色。
- **D-341** `notes.resource_id` 关联 `library_resources`，PDF 经 `library_pdf_bindings` 暴露同一资源 ID。ROOT_SCHEMA 6→7 备份迁移见 D-344。

## 4. 历史决策
- 查[索引](decisions-index.md)，只搜[归档](decisions-archive.md)。
## 5. 进行中 / 待办
- 待评估编辑器与白板冒烟测试的 esbuild 依赖。
## 6. 更新协议
- 按[矩阵](../index.md#维护矩阵)更新，发布核对日期，新坑入索引。
