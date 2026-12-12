# 项目记忆

> 最后核对：v2.2.2（2026-12-12）。历史按需搜 [决策归档](decisions-archive.md)。

## 1. 当前状态

- 版本 `2.2.2`：Electron 43 + React 19 + TS + Vite + Tailwind + better-sqlite3；安卓同步任务、日记和照片。UI 手动验收。
- 进程边界：渲染层没有 Node 权限，所有 DB / 文件操作经 `window.desktop` IPC；跨进程模型只在 `src/shared/models.ts`，DB 行在 `electron/database.ts` 边界映射成 camelCase + boolean。
- 文档分层见 `docs/index.md`「信息分层」；历史决策只在 `docs/ai/decisions-archive.md`。
- 编辑器：Markdown 源码是唯一持久化；阅读 markdown-it、编辑 CodeMirror 6 decoration；块编辑走 `BlockSession` / container spec。frontmatter 在阅读与编辑视图都是只读卡片。
- 资料库：笔记库 / PDF 库 / 白板库 / 网页资源共用 `LibraryGroup`、`GroupNavRow`、`SectionCard`、`CollectionDialogs`、`useLibraryDnd`；收藏集单一归属（未分组 = 不属于任何收藏集）。
- 养成：能力是唯一评分锚点；等级 C–SSS 是唯一手动声明。挑战 / 赛季 / 作品 / 任务构成主流程；预测、自知度、说明书、他评、能力前置树、置信系统均已删除。
- 日记：独立私密仓库（`growth_diary_vault`），普通 Markdown `<vault>/<YYYY>/<YYYY-MM-DD>.md`，无 frontmatter、不进资料库 / SQLite / 养成备份；今天 / 归档两个侧栏页；编年史读取当年热力图。
- 日记元数据：`diary-activity.json`（userData，日期 + 字数，锁定可读）；`<vault>/.vault-meta` 下的 `diary-marks.json`（星标日期）与 `diary-names.json`（展示名，用于日记工具栏、归档列表和热力图提示）；侧车仅解锁态读写。
- UI 体系：颜色 / 圆角 / 主题用语义 token；Button 固定 5 variant × 4 size；Modal 三档（sm/md、lg、document）+ `variant="media"` 媒体舞台（仅 `ImageViewer`）；`ItemRow` 行尾不放操作、内容 modal 不放删除；控件映射与复用登记由 `docs:check` 强制。
- 工作区：`workspace_v1` 保存现场，hydrate 合并旧标签并丢弃缺失文件；关闭行为 / 托盘 / 开机启动可配置；全局「呼出主界面」快捷键。
- 数据：SQLite 只做索引与事务数据；收藏集 / 白板分组 / 日记星标用 `.vault-meta` sidecar；养成备份 `growth-backup` 当前 v5。
- 外部仓库：`D:\MyDocuments\MyNotes` 是独立 git 仓库，收录 `ComputerScience/`、`GameDeveloping/`；`Life/` 被忽略，永不 `git add -f`。

## 2. 活约束 / 硬坑

- `better-sqlite3` 是原生模块，升级 Electron/重装依赖后必须 `npm run rebuild`。
- Vite 固定 5173 且 `strictPort`；换端口会让 Electron 白屏。
- 下拉/浮层定位要按**锚点几何**封顶（下方 `top`、上方 `bottom`，`max-height` = 该侧剩余空间），菜单自身高度只用来选方向；用测量高度反推 `max-height` 会在 border-box 下差 1–2px，表现为每次打开都有细滚动条。
- 路径比较必须走 `pathKey`/`normalizePath`；Windows/macOS 大小写不敏感。
- 笔记保存要把真实 mtime 写进 DB，否则 watcher 会重复扫描。
- 冷启动回日历只在 `WorkspaceProvider.hydrate` 里做；不要监听窗口 `focus`/托盘显示去切模块，否则托盘恢复会丢现场；托盘重建窗口必须走 `createWindow(true)`，否则 `?restore-workspace=1` 丢失、现场无法恢复。
- 托盘驻留/`--hidden` 启动时没有主窗口：`window-all-closed` 必须放行，否则关掉快速记录小窗会把应用一起退出。
- `app.setLoginItemSettings` 只在打包版写（开发模式注册的是 electron.exe）；托盘图标依赖 `public/icon-16.png` 被打包。
- 私密库锁定后标签会关闭、索引不可用；不要把它当 bug。
- 白板标签用 `display:none` 隐藏；React Flow 会写内联 `visibility`，祖先 visibility 方案无效。
- 资料库 `CanvasGroup`（侧栏分组）与画布 `CanvasGroup`（内部容器）是两个类型，不要混用。
- 编辑器块编辑必须走 `BlockSession`/container spec；直接 focus 子编辑器会破坏选区恢复。
- `LibraryRef` 增加 `resources` 后，所有读取 `library.vaultPath` 的分支必须先窄化（`note`/`canvas`）；网页资源不是 `vault_paths` 仓库，不要给它路径、扫描、watcher 或私密逻辑。
- 资料库分组统一走 `LibraryGroup` + `GroupNavRow` / `SectionCard` / `CollectionDialogs`；新增来源不要复制侧栏行、对话框或 `useLibraryDnd` 的状态机。
- `docs/reference/*` 是生成物；改源码后跑 `npm run docs`，不要手改。`DEFAULT_SETTINGS` / `SETTING_META` 里不能写行注释（生成器按逗号切分，会把注释并进键名）。
- 发布前核对 `release/latest.yml` 与实际安装包文件名（历史上出现过不一致）。

更多见 [排错](../guides/troubleshooting.md)。

## 3. 最近决策

> 窗口：D-151 起；更早见归档与索引。

- **D-151** `PdfRepo` 独占 PDF 库运行态；扫描与监听绑定激活实例，过期任务不写索引、不清封面、不发事件。
- **D-152** 养成替换前必须生成可恢复的备份：与导入共用格式、媒体与体积规则，内存库试恢复并确认发布成功后才替换。
- **D-153** 实时预览装饰合并改用 `RangeSet.update`：只替换受影响窗口，复用未变化的装饰块。
- **D-154** 阅读→编辑交接先定位后显形：渲染标题写 `data-source-line`，阅读画面保留到 CodeMirror 测量/定位就绪；跨模式定位按源码行号映射。
- **D-155** 日记名称：右键「重命名」复用 `RenameModal`（有名称时多「取消命名」），存 `.vault-meta/diary-names.json`，仅影响列表 / 热力图与提示。
- **D-156** 解锁统一：资料库 / 日记锁定页共用 `VaultLockedEmptyState`，密码只在 `UnlockVaultModal` 输入；名称取注册显示名。加密后仍锁定并关标签。
- **D-157** 日记改日期：右键「修改日期」移文件，拒绝覆盖已有日期；星标 / 名称随日期迁移。
- **D-158** 日记标签工具栏：上一篇 / 下一篇用 `diary:adjacent` 跨年找最近非空条目并切换标签。
- **D-159** 日记工具栏补充日记（`diary:dates` 禁用已有日期）；标签页日期后显示名称并加重命名；取消命名移入重命名弹窗。
- **D-160** 品牌改名 Island（A 档）：只改展示名；`appId`、package name 保留。
- **D-161** 内部契约中性化（B 档）：`window.desktop`、按功能命名的协议（`vault-file` / `pdf-cover` / `pdf-doc` / `pdf-asset` / `growth-cover`）、按模块命名的 DOM 事件、`.canvas-*` / `data-*` / markdown rule / 字体名去品牌；appId 保留。
- **D-162** 库内元数据只使用 `.vault-meta/`；2.0.0 起不再读取 `.prism`。
- **D-163** 应用数据固定 userData `%APPDATA%\island`（开发版 `island-dev`），DB `app.db`，环境变量 `ISLAND_*`，备份 format `growth-backup`；2.0.0 起不迁移旧 profile/旧键。
- **D-164** 内部身份：package name / `app.setName` → `island`；Windows 登录项键为 `island`；不再清理旧 `prism` 项。
- **D-165** 安装身份：`appId` → `com.island.knowledge`；旧 Prism 安装不算升级，需手动卸载；`release/latest.yml` 随新包重建。
- **D-166** 2.0.0 基线清理：删 Prism 兼容层与 SQL schema 迁移，技能移至 `skills/`；旧 changelog 保留并在侧栏分隔。
- **D-167** 通用图片查看器：`Modal variant="media"` + `ImageViewer` + `useImageZoom`；作品详情 / 阅读 / 编辑共用；`isActionTarget` 排除笔记图片。
- **D-168** 单图排版：对齐 / 题注写进 `![[target|label|align|size]]`，默认居中且不写字段；宽度用卡片左右拖动手柄，图片去掉尺寸滑杆、白板保留；`clampImageSize`（≥80）与 `clampEmbedSize`（300–600）分开。
- **D-169** 表格用一份 DOM 和一个跟随选区的输入框，单元格保留 Markdown 转义、换行与原有排版；右键结构操作先提交草稿，再改结构并重开目标格。
- **D-170** 顶层表格表头右缘拖列宽，松手用独立撤销事务写入表格后隔一空行的 `island-table` 注释；编辑与阅读共用像素值并保留自动布局兜底，结构操作同步调宽。Callout 阅读 / 编辑共享便利贴样式。
- **D-171** 阅读与未激活编辑共用正文 / 块样式，编辑操作按焦点显示；混排嵌入原位预览，触及语法恢复源码；列表编号按结构生成，源码保留原数字。
- **D-172** 编辑态容器共用浮栏与块命令；块对齐、题注和表格列宽存到相邻 `island-block` 注释，兼容旧表格列宽与 Wiki 图片布局语法。
- **D-173** 正文右键与顶栏共用插入清单，支持剪贴板操作。
- **D-174** 今天与过往日记、普通笔记、白板均从标题旁铅笔打开重命名弹窗。日记写展示名侧车，笔记和白板在草稿保存成功后改文件名并迁移分组路径。
- **D-175** 列表样式统一：marker 用 CSS 手绘，阅读与实时预览共用 `--md-list-*`；无序取 `--accent-2`，有序为正文同号等宽数字（无底块、右对齐），todo 保留原生 `<input>` 只换外观。
- **D-176** 笔记标题/加粗跟主题走：`mdPalettes.ts` 按主题给 dark/light 配色，`applyAppearance` 写 `--theme-md-*`；`md_colors_fixed` 默认关，关时 `--md-*` 跟随主题，开时用手选固定色。
- **D-177** 正文色并入主题配色：`mdPalette.body` 缺省 = `--c-primary`，加「正文」行与 `md_body_dark/light`；标题三色避开 `bold` 与正文；双色板由 `ThemeDef.duotone` 显式开启。
- **D-179** 笔记大纲用主题色标记当前位置，留白不足时禁止展开。阅读与编辑统一按中线跳转和跟踪。
- **D-180** 提示块弹窗，禁止新增嵌套。
- **D-181** 作品说明与挑战过程共用编辑区。
- **D-182** 新建收藏集入口移到侧栏收藏集段头 ＋；分组工具栏分两段。
- **D-183** 设置 → 仓库可清理未引用图片（仅一小时前、删前重扫、进回收站、排除日记）。
- **D-184** 安卓经配对 HTTPS 同步任务（含安排日期）与日记。日记须解锁，任务按字段防冲突。

- **D-185** 赛季段位取代海报，最高 Genesis 600 分；结算冻结 `final_tier`；挑战必挂赛季。
- **D-186** 赛季=自然季度：当前季度由 `getGrowthState` 自动建，只能改名不能新建；编辑弹窗内置结算；无主题色与封面；编年史固定四槽，空缺放空盾牌；不可删除。
- **D-189** 挑战按难度 C–SSS 计 25/40/50/75/100/150 分；取消高难度概念与标题强调；难度提示综合能力/工作量/意义。
- **D-190** 段位徽章 = 统一底板 + 各档浮雕；段位色进 `SEASON_RANK_COLORS`。

## 4. 历史决策

- 完整记录：[decisions-archive.md](decisions-archive.md)；仍影响当前实现的速查：[decisions-index.md](decisions-index.md)。
- 查具体决策：`grep -n "D-137\|关键词" docs/ai/decisions-archive.md`，只读命中的行；**不要整篇读**这两个文件。
- 本文件不扩写历史：新决策先加一行到「最近决策」；被取代或不再关键的结论进索引 / 归档。

## 5. 进行中 / 待办

- 无已知进行中重构。
- 可选后续（未排期）：为编辑器/白板补最小自动化冒烟；评估是否把 md smoke test 的 esbuild 固定为 devDependency。

## 6. 更新协议

- **小改**（调色、局部布局、单组件行为、普通 bugfix）：只改代码，不动文档。
- **契约变化**（IPC/DB/设置/快捷键/主题/i18n）：`npm run docs` + `npm run docs:check`。
- **整块功能/重构**：更新对应 `docs/architecture/*`；在本文件「最近决策」加一行；被取代的旧结论从索引移除（历史原文留在 archive），不要把详情粘回本文件。
- **发布**：更新 changelog 与版本；刷新「最后核对」；`npm run release:win`。
- **发现新坑**：在 [排错](../guides/troubleshooting.md) 补条目，这里只留一句索引。
- **预算**：本文件 ≤10 KB；不写每日流水、不复制 API / 表结构 / 决策原文。
