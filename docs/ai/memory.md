# 项目记忆

> 核对：2026-12-26

## 1. 当前状态

- ROOT_SCHEMA 为 7。本机正式和默认开发根已备份、升级和重开。白板 v3，UI 待手验。启动不执行旧版迁移。
- 渲染层仅用 `window.desktop`。模型 `src/shared/models.ts`，DB 映射 `electron/database.ts`。
- Markdown 落盘，markdown-it 阅读、CodeMirror 6 编辑、BlockSession 管块，frontmatter 只读。
- 笔记/PDF/媒体库/白板共用 `GroupNavRow`、`LibraryBranch` 收藏集交互，唯一归属。
- 仅能力手评 C–SSS。
- [日记](../architecture/growth-diary.md)独立加密，按日期存 Markdown，不进资料库或 SQLite。锁定只读活动摘要。
- 工作区过滤失效文件。主根分环境整根备份，媒体库另备。

## 2. 活约束 / 硬坑

- Electron 升级或重装依赖后 `npm run rebuild`。
- 升级须比较新建库与实库的完整 DDL，含索引。见[排错](../guides/troubleshooting.md)。
- Vite 5173 + `strictPort`，换端口白屏。
- 浮层 max-height 取锚定侧余量。
- 路径用 `pathKey`/`normalizePath`，Win/macOS 忽略大小写。
- Catalog 保存真实 mtime，正文和标签在绑定事务内更新。
- 冷启回日历，托盘重建传 `?restore-workspace=1`。
- 仅托盘驻留时关菜单不退出。
- 打包版才写 `app.setLoginItemSettings`，托盘用 `public/icon-16.png`。
- React Flow 内联 `visibility`，白板标签用 `display:none`。
- 区分侧栏与画布的 `CanvasGroup`。
- 块编辑走 `BlockSession`/container spec，子编辑器直聚焦破坏选区恢复。
- `LibraryRef` 使用库 ID 或固定模块。日记按日期定位，禁止加入公开库。
- 新来源复用分组/弹窗/拖拽。
- `npm run docs` 生成参考。设置元数据禁行注释。
- 发布核对 `release/latest.yml` 和安装包名。

## 3. 最近决策

- **D-354** [主题](../design/theme-authoring.md)主色交互、副色结构。D-353 背景三档独立于材质。D-352 设置统一保存和回滚。
- **D-351** [日记密码与恢复](../architecture/growth-diary.md#日记密码与恢复)可选离线密钥，找回时同步轮换，确认保存后生效。

- **D-350** [异常文件总览](../architecture/features.md#异常展示与处理)共用表头，来源随行显示，不可用来源集中提示。
- **D-349** 正常与异常属性共享 PropertyShell，异常只读展示并沿用目录与媒体库各自的修复和确认流程。

- **D-348** 数据管理按对象平铺分区（解散存储位置/存储偏好筐），`vault:create-managed` 去掉 `copy`/`register` 模式只收目录名（`Notes/` 下同名合法目录直接采用），设置页「新建笔记库」改用基于 `PromptModal` 的单输入 hook（`src/lib/useNewVaultModal.tsx`）；外部笔记导入后续放笔记资料库内而非设置。

- **D-347** 四库核验分段切换，支持后台进度和停止，本机仅保留上次完整核验摘要。

- **D-346** [资料库完整性核验](../architecture/main-process.md#资料库完整性核验)统一入口与异常页，公开库验证格式，媒体库比对原件。

- **D-345** [资料库切换](../architecture/renderer.md#资料库数据)按已显示的内容播放动效。笔记侧栏保留摘要目录，成员就绪后才开放编辑。

- **D-344** [v7 合并升级](../architecture/data-model.md#合并升级安排)完成。公开库共用登记和刷新状态，媒体库独立。比对新建库完整 DDL 和实库摘要，启动错误见 profile 的 startup.log。

- **D-343** [运行期布局](../architecture/data-model.md#合并升级安排)与通用设置分离。库导航用 ID，笔记和白板读写校验资源地址，密码会话仅限日记。该决策阶段暂保持 v6，随后由 D-344 统一升级到 v7。

- **D-342** 第二阶段共用 Catalog 扫描和连接级临时视图。该阶段暂保持 v6，后续由 D-344 统一升级到 v7。命令回执保留，只有终态且无重放结果的文件意图按 90 天清理。

- **D-339** 异常文件页来源状态：移除顶部「来源不可用或尚未核验」横幅与区块内通用 `RetryNotice`；不可用/未核验来源（离线、锁定、检查未完成、缺失笔记库、媒体库异常或未核验）改为左栏条目（尾部状态图标）+ 区块状态卡（`EmptyState size="card"` + `DataIssueIndicator` 图标 + 原因与建议），标题操作区给「重新检查此来源」/「前往设置」；私有笔记库不再误报；重查失败的 PDF/白板来源保留状态卡可重试；来源区块标题统一改用共享 `SectionHeading`（展示字体 + 菱形标 + 44px 基线，同养成/PDF/白板/媒体库），不再用与行相似的小字标题。

- **D-340** 资料库命令回执跨重启保留：`library_operations` 不再在启动时删除已完成回执；`library:command` 先按 `datasetId + operationId + input_fingerprint` 回放精确结果，只有新命令才校验当前 `Catalog.session`，避免响应丢失后的重复执行。

- **D-338** 异常文件页降噪：顶部仅全局总数，总览区块末尾加「查看该来源全部 N 项」下钻；单来源标题下显示来源根路径、行内省略归属；行改为「文件名 + 主异常原因（其余 +N、附修复提示）」与「相对路径 · 归属」两行；原因筛选按处理方向分组，无匹配显示当前筛选；重查结果移到顶部操作区旁约 8 秒后自动清除；详情按建议（`IssueHint`）、路径、候选、归属、事实排序；窄窗来源栏改为顶部 `ChipTabs`。

- **D-337** 解析异常入异常系统：PDF 封面/阅读器与白板打开/缩略图解析失败经 `library:feedback` 记 `invalid`/`unsupported`/`unreadable`（读取戳校验，成功清除）；异常占位统一 `IssueFilePlaceholder`，紧凑表面按 `issueDisplayReason` 显示，详情保留细分。媒体库导入跳过不支持格式、预览解码失败不计入。

- **D-336** 「图库」更名「媒体库」：界面文案统一为媒体库（英文 Media Library），同步更新公告与文档；代码标识、格式与通道沿用 gallery / ISGL / island://media，不动磁盘格式。

- **D-335** 页面级空态统一：今天/日记未设置密码、能力、白板、媒体库、PDF、笔记库及空收藏集共用 `EmptyState size="module" fill`（32px `text-faint` 图标、`text-xl` 标题、`text-body` 说明、单个 `primary sm` 主操作；错误态用语义色图标与重试）；删除 `GrowthEmptyGuide`，首次引导并入 `EmptyState`；空态主操作文案与工具栏主按钮一致（PDF/媒体库 `ImportMenu` 改用「导入 PDF」「导入媒体」，编年史改「记录大事」，PDF 仓库缺失改「重新扫描」，共享 `settings.open`「前往设置」），同步描述文案。

- **D-334** 资料库 v5：移除旧组织兼容层（`note-collections:load` / `pdf-collections:load` / `canvas-groups:load` / `library:members` / `library:organize`、`organization.ts` 投影、`organizationEditor`、旁车检查与 `dedupe*`），渲染层统一经 `library:summary/list/command`（`useCatalogOrganization`）；DDL 删除 `library_pins`、`legacy_id`、`library_legacy`；v4→v5 只由本机一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 执行，不写通用升级框架。

- **D-333** v4.0.0 发布：资料库 v5 作为破坏性数据格式升级，公告说明四库统一、异常维护与 v5 数据格式；本机数据根已完成 v4→v5 一次性迁移，旧版兼容接口已清理。

- **D-332** 四库菜单与视觉一致性（M5/M6）：右键菜单统一「导航、组织、属性、危险操作」，媒体库非异常项不再挂维护项，移除媒体库菜单与 PDF 标签工具栏的重复「在文件夹中显示」（属性面板统一提供）；回收站文案统一「移入系统回收站 / 可从回收站恢复」，收藏集、分组、失效记录统一「仅移除归属」；`SectionHeading` 对齐 `SectionCard` 44px 标题基线（展示字体、计数、前置折叠按钮、截断 + tooltip），PDF/白板/媒体库/笔记分组标题与卡片标题、元信息、内边距节奏统一。
- **D-331** 四库交互一致性（M3/M4）：空搜索统一 `global.empty` + `library.clearSearch`，搜索刷新保留旧结果（`useCatalogRows.loading` 仅首载，`refreshing` 表后台刷新）；排序方向取自然序、偏好经 `useSortPreference` 按库 + 收藏集记忆；筛选/搜索期间禁用改归属拖拽；白板文件走统一拖拽浮层，分组整块接收拖放，取消清理浮层；卡片/行统一 Enter/Space 且忽略连按；焦点环与拖放高亮共用 `SelectionCheck.tsx` 常量。
- **D-330** 异步列表缓存统一 `useCachedQuery`：按查询键缓存、按范围保留最后一次结果；筛选 / 分页 / 切来源先显示旧数据后台校验，仅首次加载显示骨架；筛选变化不重挂载视图。
- 白板与 PDF 资料库统一为收藏集到内容区分组的两级结构，移除所有资料库置顶入口与写入能力，启动时清理旧资料库置顶记录。
- 四类资料库统一首载骨架、已加载空态、刷新保留旧数据和失败重试语义；收藏集是一级导航，收藏集内分组与未分组是二级内容区。
- **D-329** 异常文件页改版：左来源栏 + 右分组结果（总览每来源前 5 条，靠侧栏下钻），修复弹窗以文件为中心，媒体库异常并入同一页面，原因筛选多选下拉（`SelectButton multiple`，IPC reason 改数组），多选限当前来源；入口仍仅在有异常时出现。
- **D-328** PDF 收藏集分组对齐白板：整行折叠、空分组提示、整段拖放高亮（虚拟行分段命中）、改名保留图标颜色、分组/未分组 ＋ 导入 PDF；折叠重查保留旧数据避免闪烁，列表头与缩放条按总数显示。
- **D-327** 资料库工具栏收口：四库主入口统一 trailing `ToolbarCreateButton`（支持可选菜单），分组管理统一 `LibraryGroupActions`，收藏集内隐藏并清空搜索，多选空态统一禁用，白板收藏集补父级面包屑。
- **D-326** 白板侧栏收藏集并入 LibraryBranch：展开/全部白板、拖动排序（catalog `reorder`）、右键新建白板、统一重命名/删除弹窗。
- **D-325** 异常维护统一 Catalog，移除旧收藏关系检查入口。
- **D-324** 按文件复用摘要，重启保留异常。
- **D-323** 回收核对会话、资源和修订。
- **D-322** 编辑会话独立校验组织版本。
- **D-321** v4 分库核对。

- **D-320** 资料库共用异常标记、详情与复查。
- **D-319** 索引刷新保留归属，数据维护复查后确认处理。
- **D-318** 媒体库按项排障，设置全库核验。
- **D-317** 媒体库选择分页与跳月。
- **D-316** 顺播、单项循环、封面。
- **D-315** 原件回收与缺失清理分开确认。
- **D-314** 音视频共用播放器。
- **D-312–313** PDF/媒体库共享浏览、定向导入。
- **D-311** 资源/任务内嵌关系。
- **D-310** 浮层与内容分级叠色。
- **D-309** 查看器全屏、菜单、旋转、视频预览与加速。
- **D-308** 媒体库四档缩放，按需高清。
- **D-306–307** 文件属性，媒体库 v3 真实文件名、按月跳页。
- **D-301–305** 媒体共享弹窗/悬浮栏，记忆布局。
- **D-299–300** ISGL 单层收藏集，空态直连，右键编辑，设置核验。
- 更早决策见 [有效索引](decisions-index.md) 与 [归档](decisions-archive.md)。

- **D-341** 笔记索引与 Catalog 资源身份统一：`notes.resource_id` 关联 `library_resources`，PDF 通过既有 `library_pdf_bindings` 暴露同一资源 ID；历史上 ROOT_SCHEMA 升至 6，随后由 D-344 完成 v6→v7 本机备份迁移。

## 4. 历史决策
- 查[索引](decisions-index.md)，只搜[归档](decisions-archive.md)。

## 5. 进行中 / 待办
- 待评估编辑器与白板冒烟测试的 esbuild 依赖。

## 6. 更新协议
- 按[矩阵](../index.md#维护矩阵)更新，发布核对日期，新坑留索引。
