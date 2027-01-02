# 当前有效的关键决策索引

> 按 D-id 查本页或[归档](decisions-archive.md)。

## 编辑器 / 文档体系

- D-400 笔记与 PDF 共用页边大纲，PDF 窄时可展开浮层。
- D-398 整理排版一次撤销。
- **D-392** 图片共用调宽和混合翻页。
- **D-391** 正文和白板共用纸质引用卡与尺寸提示。
- **D-386** [表格](../architecture/editor.md)原位编辑，拖动排序，Shift 拖动交换，双击适配列宽。
- **D-385** [提示块](../architecture/editor.md)卡内建改、逐层提交、保留列宽、禁止新嵌套。与养成共用选区浮栏和斜杠插入。
- **D-383** 共用浮栏、折叠和插入。
- **D-382** [笔记](../architecture/editor.md)按源码块对齐读写视图，纸面固定。
- **D-289** [白板](../architecture/canvas.md) 资料库内容缩略图按可见范围加载，限制缓存、附件和摘要读取。
- **D-288** [白板](../architecture/canvas.md) 剪贴板限同库，私密内容不写系统剪贴板，锁库清快照。
- **D-287** 白板对象仅独立放置，文字不关联对象，对象节点不可换绑。
- **D-286** 白板对象仅显示预览，React Flow 实测卡片尺寸。
- **D-285** 白板左侧创建，左下视图，右下导览图可隐藏。
- **D-284** 白板仅 v3，文字、对象、附件图片各为独立节点。
- **D-283** 白板仅引用 Island 对象，移除网址绑定。笔记保留外链。
- **D-282** [白板工具栏](../architecture/canvas.md) 集中调整背景、网格和导览图，磁铁独立切换吸附，移除白板设置分类。
- **D-281** [白板卡片](../architecture/canvas.md) 默认适应内容，旧卡片与预设保留尺寸，右键可恢复自适应。
- **D-280** [白板路径](../architecture/canvas.md) 支持弧高、手动拐点与卡片避障。
- **D-279** [白板连线](../architecture/canvas.md) 路径、端点与线型独立，交换端点不改变节点关系。
- **D-249** [文件引用](../architecture/editor.md) 统一用对象 URI，移除旧路径嵌入、反链解析和白板绑定迁移，保留图片、外链与标准相对链接。
- **D-248** [私密来源单向引用](../architecture/editor.md) 复用公共对象解析。来源不登记、不参与公共关系，日记同步按富文本保护引用。

- **D-243** 对象引用仅保留行内链接与预览，旧摘要按预览读取。
- **D-242** 普通笔记独立对象引用复用[编辑器块协议](../architecture/editor.md)，保留原 Markdown 语法。
- **D-241** [文件预览](../architecture/editor.md)共用嵌入卡片。
- **D-240** 工作区迁至 workspace_v2，白板文件绑定迁至对象 URI。
- **D-239** 统一对象收尾。选择弹窗、文件导航与保存刷新共用，见[验收指南](../guides/unified-objects-acceptance.md)。
- **D-238** [视图查询](../architecture/renderer.md)与分区解耦。应用层接入记录及文件来源，工作区按 UID 恢复赛季。大事、年度总结和日记不签发公共 URI。
- **D-237** 手动关联以排序 URI 对存 SQLite，独立合并备份；[引用索引](../architecture/main-process.md)按已保存的公开来源增量构建。相关任务和来源同事务写入。
- **D-236** 普通笔记、作品、挑战共用 [正文引用](../architecture/editor.md)，白板 v2 用 object 目标绑定养成 UID。私密宿主暂不参与。
- D-001 Markdown 源码是唯一持久化；markdown-it 阅读 + CM6 decoration 编辑，不引入第二份文档状态。
- D-002 只保留一个主 EditorView / 一个活动块会话；块编辑必须走 BlockSession。
- D-170 顶层 GFM 表格列宽随文件保存，仍读取旧 `island-table` 注释，现行写入见 D-172。
- D-171 阅读和未激活编辑态共用正文与块样式；列表和混排嵌入只在视图投影中调整，保留 Markdown 源码。
- D-172 编辑态容器共用浮栏；块对齐、题注与列宽共用相邻 `island-block` 注释，Wiki 图片沿用引用内字段。
- D-173 正文右键与顶栏共用插入清单，支持剪贴板操作。
- D-174 日记、笔记和白板在标题旁重命名。日记写展示名，普通笔记和白板先保存草稿再改文件名。
- D-175 列表 marker 改为 CSS 形状，阅读与编辑共用 `--md-list-*`；无序取副色圆点，有序为正文同号等宽数字，todo 只换 `<input>` 外观。
- D-176 笔记 H1–H3 与加粗跟主题走（`shared/mdPalettes.ts` → `--theme-md-*`），`md_colors_fixed` 默认关，开了才用设置页固定色。
- D-177 正文色并入主题配色（`body` 缺省 = `--c-primary`）；标题三色避开加粗与正文；色板双色改由 `duotone` 显式开启。
- D-179 笔记大纲用主题色标记当前位置，留白不足时禁止展开，阅读与编辑均以中线平滑跳转。
- D-008 机械事实（IPC / 设置 / 表 / 代码地图）自动生成；手写文档只写流程、不变量和坑。
- D-009 技能只在 `skills` 维护一份，不再维护副本。

## 主进程 / 数据

- **D-344** [v7 合并升级](../architecture/data-model.md#合并升级安排)完成。公开库共用登记和刷新状态，媒体库独立。比对新建库完整 DDL 和实库摘要，启动错误见 profile 的 startup.log。

- **D-343** [运行期布局](../architecture/data-model.md#合并升级安排)与通用设置分离。库导航用 ID，笔记和白板读写校验资源地址，密码会话仅限日记。D-344 升至 v7。

- **D-342** [资源管理](../architecture/data-model.md#合并升级安排)共用 Catalog 扫描、派生索引和文件操作回执。阶段实施时暂保持 v6，随后由 D-344 集中升级到 v7。

- **D-337** [资料库异常检查](../architecture/main-process.md#资料库异常检查) 解析反馈（`library:feedback`）记录 PDF/白板不可解析与版本不支持，读取戳校验、成功读取清除；四库共用 `IssueFilePlaceholder` 与归一化类别显示，解析类异常详情给专用提示。
- **D-335** [UI 规范](../guides/ui-kit.md#行为约定) 页面级空态统一 `EmptyState size="module" fill`：32px `text-faint` 图标（错误态语义色）、20px 标题、14px 说明、单个 `primary sm` 主操作；移除 `GrowthEmptyGuide`；空态按钮文案对齐工具栏主按钮，共享「前往设置」。
- **D-334** [资料库 v5](../architecture/data-model.md#合并升级安排) 移除旧组织兼容层（旧收藏集/白板分组 IPC、`organization.ts` 投影、`organizationEditor`、旁车检查与去重函数），渲染层统一经 `library:summary/list/command`；DDL 删除 `library_pins`、`legacy_id` 与 `library_legacy`，v4→v5 仅由一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 完成。
- **D-332** [资料库共用层](../architecture/renderer.md#资料库共用层) 四库菜单与视觉一致性（M5/M6）：菜单顺序统一、文件定位只走属性面板、回收站/归属文案统一；`SectionHeading` 对齐 `SectionCard` 44px 标题基线，卡片标题与元信息、内边距节奏统一。
- **D-331** [异步与交互模式](../architecture/renderer.md#异步与交互模式) 四库交互一致性（M3/M4）：空搜索统一、搜索刷新保留旧结果、排序偏好按库与收藏集记忆、筛选期禁拖、Enter/Space 去重与焦点高亮常量复用。
- **D-330** [异步列表](../architecture/renderer.md#异步与交互模式) 统一 `useCachedQuery` 缓存：按范围保留旧值后台刷新，筛选变化不重挂载视图，仅首载显示骨架。
- **D-329** [异常文件页](../architecture/features.md#异常展示与处理) ObjectPicker 式来源分栏与总览下钻，详情弹窗以文件为中心，媒体库并入同一页面，原因筛选多选下拉，多选限当前来源。
- **D-328** [资料库-PDF](../architecture/features.md#资源浏览) 收藏集分组对齐白板：整行折叠与空态、整段拖放高亮、改名保留图标颜色、分组与未分组 ＋ 导入 PDF；折叠重查保留旧数据。
- **D-327** [资料库工具栏](../architecture/renderer.md#资料库数据) 四库主入口统一 trailing `ToolbarCreateButton`，分组管理统一 `LibraryGroupActions`，收藏集内隐藏搜索，空态禁用多选，白板补父级面包屑。
- **D-326** [资料库侧栏](../architecture/renderer.md#资料库数据) 白板收藏集并入 LibraryBranch：展开/全部白板、拖动排序（catalog reorder）、右键新建白板、统一重命名/删除弹窗。
- **D-325** [资料库异常检查](../architecture/main-process.md#资料库异常检查) 统一使用 Catalog 异常页和命令，移除旧收藏关系检查 IPC 与设置入口，v3 旁车只作转换输入。
- **D-324** [开发根原地升级](../architecture/data-model.md#合并升级安排) 统一正常与续跑校验。启动按物理身份复用绑定，保留异常。取代 D-321 中开发根仅转换副本的约定。
- **D-323** [资料库 v4](../architecture/data-model.md#合并升级安排) 主库回收凭据按项复验，旧请求不得作用于重用路径。

- **D-306** [文件属性](../architecture/features.md#文件属性) 四库统一。媒体库 v3 保留真实文件名和媒体 ID。
- **D-305** [媒体库工具栏](../architecture/features.md#外置媒体库浏览) 底栏分页与分档缩放，表头排序，按收藏集保存偏好。
- **D-304** [媒体库布局](../architecture/features.md#外置媒体库浏览) 按库与收藏集记忆，排序在分页前完成。
- **D-303** [媒体库 v2](../architecture/data-model.md#媒体库数据库) 移除收藏集封面，保留 v1 精确校验，空 v2 库升级见 D-306。
- **D-302** [媒体切换](../architecture/features.md#外置媒体库浏览) GalleryViewer 持有弹窗和全屏，切项保留上一画面至新内容就绪。
- **D-301** [媒体查看器](../architecture/features.md#外置媒体库浏览) 图视频共用悬浮栏，视频快捷键限查看器内。
- **D-300** [媒体库入口](../architecture/features.md#外置媒体库浏览) 在媒体库导入和编辑，设置负责连接、核验、备份说明。换库保留原连接至新登记成功。
- **D-299** [媒体库正式 v1](../architecture/data-model.md#媒体库数据库) 仅 ISGL，替代 D-294–298 中的媒体库格式与升级流程。原件一对一，导入时间独立，按需核验。
- **D-298** [媒体库 v4](../architecture/data-model.md#媒体库数据库) 取消二级分组，显式备份升级，保留父收藏集。导航与 PDF 共用，全部媒体为固定子项。
- **D-297** [媒体引用](../design/object-media-plan.md#5-附件与媒体引用) 跳过 M1。v2 URI 只存媒体库与媒体 ID，显式检索，按会话临时授权，断开保留引用。普通附件独立。
- **D-296** [媒体库浏览](../architecture/renderer.md#资料库数据)独立资料库入口，v3 时间索引、分页虚拟网格与页面令牌。资源按媒体 ID 即时授权，退出时释放。
- **D-295** [媒体库 v2](../architecture/data-model.md#媒体库数据库)显式备份升级，独立会话锁与短事务。复制前估算、按摘要验证、逐项发布，旧分组规则由 D-298 取代。
- **D-294** [外置媒体库](../architecture/main-process.md#外置媒体库)是单主根专属例外。独立 SQLite 持有唯一身份，本机仅登记一个活动库，换机整库复制、显式打开。
- **D-293** [O3 实测](../design/object-media-plan.md)保留目录，按可见范围合并在途预览，建图与返回前分别枚举根，逐文件复核权限。
- **D-291** [公开文件身份](../architecture/main-process.md#公开文件身份)按本机解析与 v1 链接分型，路径只辅助定位，失败不跨域回退。
- **D-278** 移除全局快速记录小窗，托盘「新建任务」沿用主窗口任务表单。
- **D-277** [托盘菜单](../architecture/main-process.md)按需创建，复用右键菜单和按日任务统计，工作区恢复后执行跳转。
- **D-276** 数据管理按需统计目录，日记锁定时排除，附件引用单独扫描。
- **D-275** 主进程读取启动配色，主窗口与托盘菜单共用首屏初始化。
- **D-274** 数据目录 v3，复盘统一 Markdown，心得只存正文，段位键与名称一致。
- **D-273** 两套库已转换旧表格和收藏集颜色，移除旧读取分支。
- **D-272** 整根备份取代养成及关联 JSON，取消白板 v1 转换。
- **D-271** 移除内置搬迁，通用设置显示当前路径，失联时按数据集 ID 重新定位。
- **D-270** 收敛单根路径、建库与日记初始化，开发脚本校验数据集和会话锁。
- **D-269** 3.0.1 只搬迁已有单根，保留日记加密和备份恢复。附件回收经确认重扫，限定笔记图片。
- **D-268** 单根成为唯一启动路径，发行版与开发版迁移目标分开，换机手验前附件仅预览。
- **D-267** [单根审查](../design/single-data-root.md)加强目录身份、日记会话与迁移摘要校验，仍待副本手验。
- **D-266** 单根阶段 4 仅开发副本，先预览、暂存核对，再提交指针。
- **D-265** [单根阶段 3](../design/single-data-root.md)试验根升至 v2，索引相对化，workspace_v3 按对象 URI 与库 ID 恢复。跨盘手验待做。
- **D-264** [单根阶段 2](../architecture/main-process.md#单根开发试验)固定模块目录，设备设置留本机，仅日记加密，附件清理只预览。旧模式保留。

- **D-263** [单根开发试验](../architecture/main-process.md#单根开发试验)仅显式开启，先校验再启动，退出关库后释放根锁。默认仍读旧库。

- D-003 搜索用参数化 `LIKE`，不用 FTS5。
- D-004 收藏集 / 分组 / PDF 收藏集用 `.vault-meta/*.json` sidecar，临时文件 + rename。
- D-005、D-395 [设置注册表、分区重置与检索](../architecture/features.md#6-设置)。
- D-006 工作区用 `workspace_v1` 持久化，hydrate 合并旧标签并丢弃缺失文件。
- D-007 私密仓库：PVD1、scrypt + AES-256-GCM、会话仅内存，私密库不进 SQLite 索引。
- D-022 / D-023 关闭行为、托盘、开机启动；新增全局 `showMain` 快捷键。
- D-050 养成数据通过单个 `growth-backup` 文件导出 / 导入（当前备份 v4）。
- D-093 养成图片统一存 `growth_media`，文件在 `growth-covers`，经 `growth-cover://` 读取。
- D-103 开发版与打包版使用不同 userData 目录（`island-dev` / `island`），开发数据不污染日常数据。
- D-160 品牌改名 Island：只改展示层，`appId` / package name 保留。
- D-161 内部契约中性化：`window.desktop`、协议 / 事件 / CSS / MIME / 字体去品牌；appId 保留。
- D-162 库内元数据只使用 `.vault-meta/`；2.0.0 起不再读取 `.prism`。
- D-163 应用数据固定 `island` / `island-dev`、`app.db`、`ISLAND_*`、`growth-backup`；2.0.0 起不迁移旧 profile/旧键。
- D-164 内部身份：package name / `app.setName` → `island`；Windows 登录项键为 `island`。
- D-165 安装身份：`appId` → `com.island.knowledge`，2.0.0；旧 Prism 不自动覆盖，需手动卸载；`latest.yml` 随新包重建。
- D-166 2.0.0 基线清理：删除 Prism 兼容层与 SQL schema 迁移；删除 AI 白板 MCP 集成与 DSH bundle，技能移至 `skills/`；保留旧 changelog。
- D-137 / D-139 / D-146 日记是独立私密仓库里的纯 Markdown，无 frontmatter，不进资料库 / 索引 / 养成 JSON。
- D-142 / D-145 / D-149 日记归档缓存、锁定态活动索引、星标侧车。

## 渲染层 / UI

- D-399、D-402 双端[环岛手记](../design/theme-authoring.md)保留 ID，日景选纸。D-380 灯塔滤光匣。
- D-397 [更新记录](../architecture/features.md#7-更新记录--启动屏)按日分组，按月/里程碑/关键词查找。D-404 安卓独立，D-406 共用养成侧栏。
- **D-378、D-384** 全局搜索、对象及图标选择共用电台。
- **D-379** 属性信封先查手动关联。
- **D-377** 笔记共用考察簿页签。
- **D-376** [动效](../guides/motion.md)按材质区分，文档原位淡入。
- **D-375** [侧栏](../architecture/renderer.md#全局侧栏)用风琴折地图索引。
- **D-374** 笔记库独立折叠。段名菜单控制本段，底部菜单控制全树。
- **D-373** [外壳与仓库](../guides/workspace-appearance.md)采用测绘图匣与各库独立底面。移除主题壁纸和纹理生成器，原三档设置调节材质强度。
- **D-372** [外壳](../architecture/renderer.md)沿用书案材质，设置、更新记录、异常文件共用 IndexedPage。
- **D-358** [手帐](../architecture/growth-diary.md)锁定卸载内页，仍显示封面名。
- **D-357** 任务月历按周排，拖动保留抓取日偏移。
- **D-356** 抽屉收至工具栏，取代 D-355。

- **D-354** [双色主题](../design/theme-authoring.md)主色交互，副色标结构与目标，重点色独立。
- **D-353** [背景装饰](../design/theme-authoring.md)保留关闭、柔和、标准三档，绘制方式见 D-373。
- **D-352** [主题](../design/theme-authoring.md)与模式由设置统一保存，失败独立回滚，实色前景随主色派生并校验。
- **D-350** [异常文件总览](../architecture/features.md#异常展示与处理)共用表头，来源随行显示，不可用来源集中提示。
- **D-347** [完整性核验](../architecture/main-process.md#资料库完整性核验)支持进度、停止及本机历史，停止不覆盖上次完整记录。
- **D-346** [资料库完整性核验](../architecture/main-process.md#资料库完整性核验)分库运行，结果汇入异常文件。
- **D-345** [切库](../architecture/renderer.md#资料库数据)保留笔记侧栏，正文就绪后单层入场。

- **D-339** [资料库 v5](../architecture/features.md#资料库-v8) 异常文件页来源状态：不可用/未核验来源改为左栏条目 + 单来源状态卡（原因 + 建议 + 单操作），移除顶部汇总横幅与通用 `RetryNotice`；私有笔记库不参与检查。
- **D-338** [异常文件](../architecture/features.md#资料库-v8) 按来源下钻，单来源隐藏行内归属、标题下显示路径。按处理方向筛选，详情先给建议，重查结果在操作区短暂显示。
- **D-389** 异常来源窄窗用工具栏下拉，[积分动态](../architecture/growth.md)折叠。
- **D-336** [媒体库命名](../architecture/features.md#外置媒体库浏览) 原「图库」更名「媒体库」（英文 Media Library）：媒体库同时收纳图片、视频和音频；仅改界面文案、更新公告与文档，代码、格式和通道沿用 gallery / ISGL。

- **D-322** 各编辑会话保有独立组织版本。回收与退役统一由主进程完成，旧组织旁车禁写。
- **D-321** [资料库 v4](../architecture/features.md#资料库-v8) 主库统一登记、分库核对和异常处理。
- **D-320** [异常交互](../architecture/features.md#异常展示与处理) 来源状态和文件异常分开，复查后按来源处理。

- **D-319** [数据维护](../architecture/features.md#数据维护) 外部缺失保留归属，确认后重链或移除，旁车异常禁止覆盖。

- **D-318** [原件维护](../architecture/main-process.md#外置媒体库) 媒体库按项复查、处理异常，设置手动全量核验，已知异常与历史摘要分开保存。
- **D-316** [音视频播放](../architecture/features.md#外置媒体库浏览) 顺序播放跳过图片，单项循环，音频封面按需读取。
- **D-317** [媒体库选择](../architecture/main-process.md#外置媒体库) 按容器分页，按当前搜索结果跳转月份。
- **D-315** [媒体库异常管理](../architecture/data-model.md#媒体库数据库) 同内容补回缺失原件，系统回收成功才移除记录。
- **D-314** [媒体库音频](../architecture/features.md#外置媒体库浏览) v3 按格式区分音视频，共用播放器。
- **D-313** [资源浏览](../architecture/features.md#资源浏览) PDF 与媒体库共享视图、缩放、导入与选择范围。
- **D-312** [侧栏菜单](../architecture/renderer.md#全局侧栏) 跨库操作绑定导航与目标。
- **D-394** 笔记、PDF、媒体按导入位置归组。
- **D-311** [对象关系](../architecture/renderer.md#对象关系) 文件与任务内嵌，其他养成对象独立。挑战另列参考资料。
- **D-310** [透明材质](../design/surface-materials.md) 浮层模糊，卡片与笔记块叠色，固定外壳独立。
- **D-308** [媒体库缩放](../architecture/features.md#外置媒体库浏览) 网格与等高各四档，网格按双列变化。可见图片按显示像素升级预览。
- **D-307** [媒体库年月导航](../architecture/features.md#外置媒体库浏览) 复用月份统计定位目标页和首项，保留每页 120 项。

- **D-292** [对象导航](../architecture/renderer.md#全局搜索) 与查找分离，按最新快照打开，私密入口不记任务与赛季最近记录。
- **D-290** [右键菜单](../guides/context-menus.md)共用 `menuGroups`，对象导航与链接分开，移出与移入回收站区分图标。
- **D-256** [二级菜单](../architecture/renderer.md#异步与交互模式) 右键菜单与养成级联选择共用 MenuRows。
- **D-254** 共用首载延迟，峰高与积分按对象更新。后台停循环与插值。
- **D-253** 任务按 ID 跨组重排，虚拟列表只淡化视口，拖拽归 dnd-kit。
- **D-252** 启动、CSS、JS 共用[动效偏好](../guides/motion.md)，浮层关闭即停交互。
- **D-251** [动效基础](../architecture/renderer.md) 共用时长、折叠与短列表重排。
- **D-250** [跨库导航](../architecture/features.md) 按路径复用仓库快照，收藏集直接定位，搜索结果与全量笔记分离。

- **D-247** [全局侧栏](../architecture/renderer.md)常驻，设置用响应式页内目录，系统页不占侧栏。
- **D-246** [侧栏](../architecture/renderer.md) 养成、仓库共用树形滚动区。各库独立展开，箭头折叠，名称导航。文档定位到最近可见祖先，非当前笔记库按需只读收藏集。

- **D-235** 共用 ObjectPicker 与对象操作。文件链接使用随库迁移的 `.vault-meta/object-links.json`，工作区持久化已由 D-265 改用 URI。见[统一对象方案](../design/unified-objects.md)。
- **D-234** 分区只组织视图。八类对象现按 D-292 分离查找和导航，文件身份与数据库 UID 分开解析。见[统一对象方案](../design/unified-objects.md)。
- **D-233** 标题与面包屑以侧栏入口为根。分窗格历史细化到笔记/PDF 收藏集和赛季，异步恢复原位更新且不截断前进记录。见 renderer.md。

- **D-232** 养成与仓库共用常驻侧栏，分区独立折叠。保留模块路由，收藏集拖拽共用一个上下文。

- **D-231** 移除网页资源库。独立 Whiteboards 目录改用单页分区，保留归属、置顶与折叠。


- D-031 笔记与 PDF 共用 `LibraryGroup`、`GroupNavRow`、`SectionCard`、`CollectionDialogs`、`useLibraryDnd` 等抽象。
- D-045 禁止原生 `type="number"`；数值字段用 `NumberInput` / `NumericInput`。
- D-051 / D-052 Modal 对话框栈；默认居中；Esc / 焦点行为统一。
- D-053 / D-061 / D-075 复用优先；共享控件新增 variant / size 先审核；控件映射有机械闸门。
- D-055 / D-056 Button 固定 5 个 variant × 4 个 size。
- D-072 / D-078 `ItemRow` 行尾不放操作；内容 modal 内不放删除入口。
- D-085 列表多选统一 `useMultiSelect` + `SelectModeButton` + `BatchActionBar`。
- D-086 / D-087 笔记与 PDF 的收藏集单一归属。
- D-090 `ScrollFade` 只用于整个 modal 正文区。
- D-097 主题作者模型：主题数据在 `src/shared/themes.ts`，组件不写主题特例。
- D-106 虚线占位统一 `DashedCard`。
- D-109 / D-112 / D-114 等级字母使用 `GrowthGradeMark`；C–SS 配色整体下移一档，SSS 黑底 + 彩虹；text / hero 是裸字。
- D-221 详情仅领域徽章用领域色，侧栏逐条翻阅心得，校准用月桂对照。
- D-220 界面与 Markdown 共用 Sans，代码 Mono，养成展示字统一为 Cinzel + 思源宋体，等级与雷达共用 700 字重、0.02em 字距。
- D-123 / D-127 / D-128 图片槽统一原生滚动条 / `.image-tile`；底板用 `SectionCard`（2026-12 起，`.surface-inset` 已删除）。
- D-148 图片控件不在图片上叠按钮；更换 / 移除放在图片下方控制栏。
- D-191 资料库创建入口常驻；侧栏折叠与分屏焦点见 [渲染层](../architecture/renderer.md)。
- D-192 [手帐](../architecture/growth-diary.md)锁定日记仍可处理任务。
- D-193 书架沿用 [PDF 阅读器](../architecture/features.md) 当前会话内的页码。
- D-194 [单模式主题](../design/theme-authoring.md)保留用户色彩偏好。[外壳](../architecture/renderer.md)的灯塔插画与动态效果跟随主题和系统设置。
- D-195 [卡片与容器](../guides/ui-kit.md)保留交互、滚动和重点摘要边界。其余分组使用标题与留白，后续见 [UI 分组清单](../design/ui-polish.md)。
- D-196 [导航与工具栏](../architecture/renderer.md)固定模式与主操作，父级只强调图标。
- D-198 [仓库侧栏](../architecture/renderer.md)统一库入口与库内导航，私密库保留独立锁定操作。
- D-201 [能力心得](../architecture/data-model.md) 替代旧能力备注，随养成备份保存。
- D-202 [能力简化](../architecture/growth.md) 移除三项属性及派生筛选，心得可常看。
- D-203 积分按来源筛选、按计分日分页，旧数据仅补录可核对的来源。
- D-204 [工作区导航](../architecture/renderer.md) 侧栏切模块，顶栏切文档，关闭标签按分屏和最近访问顺序回退。
- D-206 [工作区会话](../architecture/renderer.md) 类型注册、按 ID 保留会话、关闭前统一保存检查。
- D-207 [养成详情](../architecture/growth.md) 能力、挑战、作品共用全局工作区和养成数据，替代 D-200 的模块内导航。
- D-208 [工具栏面包屑](../architecture/renderer.md#工具栏)保留标签，替代 D-205。D-396 上一级按焦点窗格定位，白板也回所属收藏集。
- D-209 [工作区交互](../architecture/renderer.md) 窗格导航和关闭记录限当前窗口，分屏比例跨启动保留。
- D-210 [顶栏](../architecture/renderer.md)打开设置、更新记录，单例可分屏，冷启不恢复。
- D-211 外壳继承主区色板。
- D-212 [文档加载](../architecture/renderer.md) 按标签恢复、普通库索引先行、悬停预读，阅读模式按需初始化编辑器。
- D-213 [PDF 虚拟化](../architecture/features.md) 按单页或双页行测量和跳转。[笔记图片](../architecture/editor.md) 近屏加载，普通库静态图按显示尺寸生成预览。
- D-214、D-381 [启动海图](../architecture/renderer.md) 预渲染，工作区恢复后移除。
- D-387 [场景加载](../architecture/renderer.md) 沿用 D-215 时序。
- D-388 [Showcase](../guides/ui-kit.md#控件预览页) 独立预览与检索。
- D-216、D-217 [全局搜索](../architecture/renderer.md#全局搜索)分阶段查标题和正文，普通库按需启用只读 Worker。库内筛选可折叠，Ctrl+F 归 CodeMirror。
- D-218 赛季时间线仅展示晋级，按完整流水逐日推算，与筛选和分页无关。
- D-219 Genesis 600 分零星，700 分首星并登顶，此后每 100 分加一星。

## 养成 / 日记

- 安卓 D-412 引用/高亮/日记 v2，D-411 Markdown，D-410 选图，D-409 同步。
- D-408 导航，D-407 印章，D-405 今日日记，D-401 双向任务。
- **D-390** [测绘图](../architecture/growth.md)点峰进领域，点标题返回。领域只设名称和颜色。
- D-351 [日记恢复](../architecture/growth-diary.md#日记密码与恢复)可选离线密钥，找回时轮换，确认保存生效。

- **D-260** [养成字段](../architecture/growth.md)共用搜索和引用定义，复盘按格式解析，心得和任务备注仅纯文本，旧文本显式转换。
- **D-259** [挑战](../architecture/growth.md)新建与编辑共用弹窗，创建后进详情填概述。结算后可改能力和难度，不能换赛季。
- **D-258** [挑战](../architecture/data-model.md)移除通过标准，旧库删列，旧备份忽略该字段。
- **D-257** [养成详情](../architecture/growth.md)按字段保存作品和挑战正文，属性表单只更新变动属性，标签统一保护草稿。

- D-033 养成是独立顶级模块，不把事务模块改造成养成。
- D-034 挑战过关只记结果与赛季分。能力等级仅由校准调整，无过关数要求（D-223）。
- D-047 删除日程（GTD），任务并入养成。
- D-077 / D-095 挑战拆成定义 / 过程 / 结算三段，内容与展示分离。
- D-088 任务可挂挑战、预测可挂能力 / 挑战 / 任务（预测本身已被 D-100 删除）。
- D-098 默认领域为 8 个（6 官能 + 生活 / 专业），旧库启动时补建。
- D-099 等级是唯一手动声明；置信系统（C0–C5）已整体移除。
- D-100 / D-102 预测、自知度、说明书、他评（元认知分组）已整体删除。
- D-104 删除能力前置树，能力只保留一个层级。
- D-371 [四库](../architecture/features.md)与养成共用 `Desk.module.css` 的材质，库内分别采用装订索引簿、书架、制图台和冲印室。
- D-370 [养成详情](../architecture/growth.md)书案共用，含测绘档案、远征记录板和作品相册。
- D-393 作品批量加图，限 30 张。
- D-369 纸签控制任务板开合与切换。
- D-368 [手帐与赛季](../architecture/growth-diary.md)共用固定书案，切页只动内容。编辑器后台提交，锁定卸载。
- D-367 [印章匣](../architecture/growth.md)按开季年份收纳段位。D-403 双端移除编年史，v8 删表。
- D-366 [赛季公告板](../architecture/growth.md)整合能力，替代 D-199、D-203 与 D-221 的旧布局。
- D-365 月历按年预读。
- D-364 定宽裁切。
- D-363 按钮开合。
- D-362 任务右栏常驻。
- D-361 材质预生成。
- D-360 [月历](../architecture/growth-diary.md)盖印与补写。
- **D-359** 手帐合并今天与日记，取代 D-140 / D-141 / D-150。
- D-185 将赛季海报替换为段位卡：结算冻结 final_tier，挑战必挂赛季。D-186 赛季=自然季度（一年四季）：自动建当前季度，结算方式见 D-228，无主题色/封面；赛季不提供删除（`growth:delete-season` 已移除）。
- D-147 赛季「相关日记」入口与 `diary:related` IPC 已删除。
- D-149 日记星标日期存仓库 `.vault-meta/diary-marks.json`，解锁时读写。
- D-167 作品与笔记共用 `ImageViewer`（`Modal variant="media"` + `useImageZoom`），点笔记图不进入块编辑。
- D-168 单图排版三项：对齐与题注写进 `![[target|label|align|size]]`（默认居中不写字段），宽度改用卡片左右拖动手柄（居中 ×2，左/右对齐只留能动那侧），图片移除尺寸滑杆、白板保留。
- D-182 分组工具栏按内容 / 结构分两段。
- D-189 挑战按难度 C/B/A/S/SS/SSS 计 25/40/50/75/100/150 分；取消高难度分类、普通/高难标签与标题强调；难度提示综合当前能力、工作量与意义。
- D-223 能力等级只由校准手动调整：去掉挑战过关自动升级与挑战数门槛；编辑弹窗不再显示等级选择器；B/C 不标「待验证」、无证据也计入实时雷达。
- D-224 普通悬浮提示每窗口一个 `TooltipLayer`，复用 `FloatingTooltip`，空闲无计算，verify 检查原生提示回归。
- D-225 [新增入口](../guides/ui-kit.md) 页面级放工具栏，区块级放标题末尾，空态引导共用新增回调。
- D-226 [工具栏](../architecture/renderer.md#工具栏) 按 4 / 8 / 12px 留白分组，无竖线，同操作同图标，主操作居右。
- D-227 [工作区](../architecture/renderer.md) 写作时沿用侧栏折叠偏好和分屏布局，手帐保留任务区。
- D-228 [赛季](../architecture/growth.md) 自然季度自动结束、冻结成绩，独立保存总结，未完成挑战可续建。
- D-229 [分隔条](../architecture/renderer.md) 侧栏和分屏共用 ResizeHandle，保留各自宽度单位。
- D-244 [编辑器](../architecture/editor.md) 移除旧 `[[笔记]]` 行内链接（`wikilinkRule`、实时预览装饰与点击）；对象引用统一 `[[island://...]]`，`[[` 只触发快速引用，相对 `.md` 链接走 `openNoteLink`，`![[...]]` 仍服务图片、对象预览与外链卡片。
