# 数据模型

> 两类持久化：SQLite（索引与事务数据）与文件/sidecar（用户内容）。列级定义见生成的 [数据库参考](../reference/database.md)。
>
> **目录**：SQLite · settings 非注册表键 · 文件与 sidecar · 路径约定 · 事件与跨窗口同步 · localStorage · 改动地图 · 验证

## SQLite

- 文件：Electron `userData/app.db`（打包版；开发版 profile 见[主进程 · 数据目录与开发隔离](main-process.md#数据目录与开发隔离)）；`journal_mode = WAL`，`foreign_keys = ON`。
- 初始化：`electron/database.ts` 的 `initDatabase()` 直接创建 2.0.0 终态 schema；不包含增量迁移。
- 行结构保持 snake_case + 0/1；所有 CRUD 在 `database.ts` 内映射成 `src/shared/models.ts` 的 camelCase + boolean 领域模型，渲染层看不到行结构。
- 2.0.0 起不维护 schema 迁移：新库直接建终态表；改表结构需要单独设计重建/手动迁移，不能再依赖启动时的 `ALTER TABLE`。

### 16 张表

| 表 | 用途 | 关键约束 |
|---|---|---|
| `resource_collections` | 网页资源收藏集 | `name` UNIQUE；`icon` 预设图标 id（空 = 默认文件夹）；`sort_order` 控制侧栏顺序 |
| `resources` | 网页资源 | `description` 存网站摘要，`notes` 存个人备注。旧库按列检查补空摘要，保留原备注。`url` UNIQUE；`sort_order` 控制手动排序；`collection_id` 单列归属（`ON DELETE SET NULL` → 未分组） |
| `notes` | 笔记索引（可重建） | `path` UNIQUE（原生分隔符）；`vault_path` 归属；`tags` 空格分隔；`modified_at` ISO |
| `settings` | 键值设置 | `key` 主键；值一律字符串 |
| `mobile_task_receipts` | 手机任务操作回执 | 操作 ID 主键；与任务同一事务写入，保存任务 ID 与版本，不保存任务正文 |
| `pdf_documents` | PDF 索引 | `path` UNIQUE；`repo_path` + `rel_path`；封面字段（`cover_path`/`cover_version`/`cover_custom`/`cover_dirty`） |
| `growth_domains` | 养成领域（注意力分配容器） | `name` UNIQUE；`weight` 是预算意图，不参与能力分；`theme` 是领域专属色（标签调色板键，默认 `violet`）；能力存在时禁止删除（`ON DELETE RESTRICT`） |
| `growth_capabilities` | 养成能力（等级 + 证据） | `level` 1–6 为 CHECK；移除半衰期、可携带性与能力状态；`target_level` 可空；`last_evidence_at` / `last_reviewed_at` 是 UTC 时间戳 |
| `growth_evidence` | 能力证据 | `kind` = `artifact`/`feedback`/`metric`/`usage`；`happened_on` 本地日期；能力删除级联 |
| `growth_snapshots` | 校准快照（只增不改） | 每次 `reviewGrowthCapability` 或过期挑战通过时写一条；能力删除级联 |
| `growth_seasons` | 养成赛季（一个自然季度） | `start_date`/`end_date` 必须是整季区间（1/1–3/31 … 10/1–12/31），当前季度的行由 `ensureCurrentGrowthSeason()` 自动创建，不能手动新建；`closed_at` 为空即进行中，结算写入 `outcome`；没有主题色与封面列；赛季只能改名与结算，界面上不提供删除（`growth:delete-season` 已移除），需要清理由改数据完成 |
| `growth_rank_events` | 赛季加分事件 | 挑战通过、校验上调、任务首次完成与累计分在同一事务写入。按赛季、日期、来源索引，保留得分时标题和校验等级变化，源对象删除后仍可回顾，随赛季级联删除。日记沿用计分日期。v5 备份的可选 `rankEvents` 按赛季导入并校验来源总分上限。 |
| `growth_season_rank` | 赛季分源累计与冻结段位 | 与赛季一对一，结算写入 `final_tier`。启动时在事务内更新旧表约束，保留累计积分和已冻结的段位；旧表或旧 v5 备份缺 `finalTier` 时写 null。挑战、校验、首次任务完成在各自事务内累计。 |
| `growth_season_diary_days` | 已计分日记日期 | 本地日期主键，归属赛季，同一天最多一笔。备份只传日期及赛季归属。 |
| `growth_challenges` | 挑战（Boss 战） | `status` = `open`/`passed`/`failed`/`abandoned`；`difficulty_level` 1–6（C–SSS，结算时按难度计分）；`sort_order` 是赛季内手动顺序（列表拖拽写回，0 起）；定义字段 `description`（概述）/ `criteria`（通过标准）；2.0.0 schema 不含 `goal`；`body` 是随时可编辑的 Markdown「过程」；`reflection` 是结算后的复盘；已结算行锁能力/赛季/难度，过程 / 复盘仍可更新；能力删除级联，赛季删除置空 |
| `growth_artifacts` | 作品（可携带证明） | `kind` = `demo`（游戏 Demo）/`doc`/`software`/`release`（大版本更新）/`other`；`note` 是一句话介绍，`body` 是 Markdown 作品说明；`created_on` / `ended_on` 是本地日历起止日期（结束可空）；`url` 是历史链接列，表单不再编辑但详情仍可打开；封面与多图画廊的事实源是 `growth_media`（不提供自由裁剪）；能力删除级联；挑战删除后 `challenge_id` 置空 |
| `growth_tasks` | 任务（唯一有日期的行动） | `scheduled_date` / `due_date` 本地日期闭区间；`completed_at` 为空即未完成；`first_completed_at` 记录首次完成，重新打开任务时保留；`capability_id` / `challenge_id` 可空（能力 / 挑战删除时 `SET NULL`），挂挑战时能力必须与挑战一致（挑战补齐空能力）；任务完成不改能力分 |
| `growth_annual_notes` | 年度总结 | `year` UNIQUE（按年 upsert）；`summary`（一段文字） |
| `growth_chronicle_entries` | 编年史大事 | `entry_month`（`YYYY-MM`，只到月）+ `text`（一句话纯文字）；按 `entry_month DESC, created_at DESC` 读取 |
| `growth_media` | 养成模块图片附件 | `owner_type` + `owner_id` 现在只有作品（赛季封面已删除）；`file` 是主进程生成的文件名；`sort_order` 是画廊顺序；`is_cover` 标卡片封面（每个 owner 最多一行）；`transform` 是历史封面的 `{x,y,scale}` 选区 JSON。文件在 `%APPDATA%/island/growth-covers/`，行随 owner 删除由触发器清理 |

### 语义要点

- **笔记索引不是真实数据**：文件被删/改名后由扫描同步；丢失可重建。正文永远以 `.md` 为准。
- **搜索**：`LIKE` 参数化查询标题/正文，不用 FTS5（对 CJK 更稳）；结果上限来自 `search_result_limit`。
- **标签**：正文 `#tag` 与 frontmatter `tags` 合并；写库时用空格连接，读取时按空白拆分。（这是笔记正文标签，与网页资源的旧「资源标签」无关。）
- **收藏集唯一归属**：笔记 / PDF / 网页资源在任意时刻最多属于一个收藏集，否则视为未分组。笔记与 PDF 的唯一性由读取归一化（`src/shared/collectionUniqueness.ts`，在 `vault:library-summary`、`note-collections:load`、`pdf-collections:load` 处去重）+ 写入侧「移动」语义共同保证；网页资源由 `resources.collection_id` 单列 + `resource_collections` 外键保证。
- **资源标签表**：2.0.0 schema 只有 `resource_collections` + `resources.collection_id`，不包含旧 `tags` / `resource_tags`。
- **任务模型**：`growth_tasks` 是应用里唯一有日期的行动，没有状态枚举——`completed_at` 为空即未完成；`first_completed_at` 记录首次完成，重新打开任务时保留；`scheduled_date` / `due_date` 是起始/截止闭区间（只一边时视为同一天），任务在区间内只出现一次；只有超过截止日期才算逾期，起始日过去只是进行中。任务可选关联一个能力（`capability_id`）和一个挑战（`challenge_id`），后者的能力会补齐前者、冲突拒绝；挑战属于赛季，所以任务经挑战归属赛季，未挂挑战的任务不属于任何赛季。能力 / 挑战删除时任务保留、链接置空；完成不改能力分。没有项目/资料实体：文件关联由能力证据承担。
- **事务表**：2.0.0 schema 不包含旧 GTD 表（`gtd_projects` / `gtd_tasks` / `gtd_project_links`），也不读写它们。
- **养成（成长量表）**：领域只有权重，能力挂在唯一归属领域下（`domain_id`），不存 0–100 分——`level`（1–6 行为锚点）是唯一手动声明，展示分由等级在渲染层派生，界面把 1–6 显示为 C/B/A/S/SS/SSS。`reviewGrowthCapability` 是唯一手动改分的地方：上调等级必须有 `last_evidence_at > last_reviewed_at` 的新证据，一次最多升一级，且 **A 以上每级需要一个「已通过」的挑战**（`passed 数 >= level - 2`）；下调随时允许。`resolveGrowthChallenge` 是唯一的自动升级路径：过关时等级最多升到挑战难度、写快照、补一条 `usage` 证据。`growth_snapshots` 只增不改，只记等级与备注；超过 90 天没有新证据只派生「待验证」标记，不写库。能力删除级联删证据/快照/挑战/作品；领域在能力存在时不可删。模块尚未随版本发布，schema 只保留终态，不再维护 5→6 档等历史迁移。
- **养成（P2 已移除的每日状态与投入）**：`growth_state_entries` 与 `growth_effort` 已从 schema 与开发库中删除；主线改由赛季、挑战与任务表达，不再记录工时或每周预算。
- **养成（内容与展示）**：挑战的 `description` / `criteria` / `reflection` / `body` 与作品的 `note` / `body` 都只是记录，不进入评分、校准或闸门；`body` 由模块私有的精简 Markdown 渲染，不执行原始 HTML。赛季封面与作品画廊统一存 `growth_media`：`owner_type` + `owner_id` 表达归属，`file` 是主进程生成的文件名，`sort_order` 保留画廊顺序，`is_cover` 选卡片/海报封面，`transform` 只用于赛季封面的裁剪。文件在 `%APPDATA%/island/growth-covers/`，经 `growth-cover://` 提供；备份以 data URL 把所有媒体文件写入 `covers`，导入后重建媒体行。
- **养成（P4 编年史）**：`growth_annual_notes` 一年一条可选总结（`year` UNIQUE，重存覆盖，只有 `summary`）；大事记在 `growth_chronicle_entries`（`entry_month` 存 `YYYY-MM`，年份由月份推导，不重复存 year；`text` 是纯文字一句话），按月份倒序读取。2.0.0 schema 不包含旧的 `milestones` / `kept` / `dropped` / `next_focus` 列。全局成长曲线不落表：`growth:timeline` 返回全部 `growth_snapshots`（升序），渲染层按「每月末每项能力最近一条快照」求平均，只有已有快照的能力计入，新能力不会回溯拉低历史月份。单年编年史的年度数据表由 `growth_tasks`、`growth_challenges` 与 `diary:list` 现算（不落表）；日记热力图只读日记文件，不建表。单年仪表盘的领域雷达同样不落表：当前年份直接用当前能力，往年由 `capabilitiesAtYearEnd` 取该年 12/31 前的最新快照等级后交给 `domainRadarAxes` 聚合。随身资产比同样在渲染层由能力等级与「长半衰期 × 高可携带」推导，不存储。
- **养成日记**：日记不是 SQLite 实体，也不是 `vault_paths` 里的笔记库；设置 `growth_diary_vault` 指向一个**独立的专用私密存储**，路径 `<vault>/<YYYY>/<YYYY-MM-DD>.md`。它只从养成模块进入，主进程把该路径并入路径根注册表用于路径安全/私密锁/附件协议，但资料库、工作区仓库列表和 SQLite 索引永远看不到它；`diary:*` IPC 限定当前配置路径且必须私密。日期只由文件名决定；日记文件不带 YAML frontmatter，也没有能力/挑战/作品关联字段。空正文不进归档；`diary:*` IPC 按需读年份目录，锁定时不读内容；`diary:activity` 只返回 userData `diary-activity.json` 旁车里缓存的日期 + 字数（没有索引时仅按文件名判断存在；旁车不加密），不读正文。星标写在仓库自己的 `.vault-meta/diary-marks.json`（`{version, dates}`，只有日期，不加密；`diary:marks` / `diary:set-mark` 要求已解锁），随仓库备份。日记不进入 `growth-backup` 备份，随仓库备份。
- **PDF 封面**：文件在 `userData/pdf-covers/<id>.jpg`；DB 只存路径/版本/自定义标记；版本号用于缓存破坏。
- **主页表**：2.0.0 schema 不包含 `favorite_notes` / `recent_notes`；笔记文件不受影响。
- **窗口/工作区**：也是 `settings` 行，见下文。

## `settings` 中的非注册表键

`mobile_sync_device` 保存当前配对手机的令牌摘要，由同步服务更新。

`src/shared/settings.ts` 只管理 `AppSettings` 的 38 个键；以下键由功能代码直接读写：

| 键 | 值 | 用途 |
|---|---|---|
| `vault_paths` | JSON `VaultEntry[]`（`path`、`name`、可选图标 ID `icon` 和私密提示 `private`） | 笔记库列表；**不包含日记仓库**；主进程缓存并在写入时失效，读取时防御性剔除日记根 |
| `window_bounds` | JSON `{x,y,width,height,maximized}` | 窗口位置/大小恢复 |
| `workspace_v1` | JSON `PersistedWorkspace` | 完整工作区快照（标签/激活文档/分屏/模块/资料库）；冷启动只取标签与资料库，托盘重建窗口恢复全部 |
| `note_tabs_<vault>` | JSON | 旧版按库保存的标签，hydrate 时迁移并入 `workspace_v1` |
| `pdf_tabs_<repo>` | JSON | 旧版 PDF 标签，同上 |
| `last_coll_<vault>` | 收藏集 id 或 `__canvas__` | 每个笔记库上次选中的视图 |
| `last_pdf_coll_<repoKey>` | 收藏集 id | 每个 PDF 库上次选中的收藏集 |
| `last_resource_coll` | 收藏集 id | 网页资源库上次选中的收藏集（读取时先匹配 id，再按旧 `last_resource_tag` 的标签名回退；不存在时清空） |
| `image_path_style` | `note` / `vault` / `name` | 粘贴/插入附件的引用风格；`VaultsSection` 直接读写 |
| `default_notes_dir` | 路径字符串 | 新建笔记的默认目录 |
| `browser_path` | 可执行文件路径 | 外部程序设置；`ExternalSection` 直接读写 |
| `last_vault_path` | 路径字符串 | 上次使用的笔记库（移除库时清理） |

## 文件与 sidecar

写入统一走 `electron/sidecar.ts`：先写 `.tmp` 再 `rename`，崩溃不会截断旧文件；读取失败时把坏文件复制为 `.bak` 并按「不存在」处理。2.0.0 起只读写 `<root>/.vault-meta`，不读取旧 `.prism`。

| 路径 | 内容 | 不变量 |
|---|---|---|
| `<vault>/**/*.md` | 笔记正文 | 唯一真实来源；保存时保留 CRLF 风格 |
| `<diary vault>/<YYYY>/<YYYY-MM-DD>.md` | 养成日记正文 | 普通 Markdown，一天最多一个；仓库由设置 `growth_diary_vault` 指定，独立于 `vault_paths`；不进 SQLite、不进资料库、不进养成 JSON；PVD1 加密正文，必须私密 |
| `<diary vault>/.vault-meta/diary-marks.json` | 日记星标日期 | `{version, dates}`，只含 `YYYY-MM-DD`；明文、随仓库备份；不存正文；删除日记时移除对应日期 |
| `<vault>/<attachments_dir>/` | 图片/附件 | 默认 `attachments`；粘贴图片由 `saveAttachment` 落盘 |
| `<vault>/<canvas_dir>/*.json` | 白板 | 默认 `canvases`；`CanvasDoc` v2；不进 SQLite |
| `<vault>/.vault-meta/collections.json` | 笔记收藏集与分组 | 一条笔记**最多属于一个收藏集**（跨收藏集唯一）；收藏集内根 `notePaths` 与组路径 XOR；读取时按「先出现者优先」去重，下一次保存落盘 |
| `<vault>/.vault-meta/canvas-groups.json` | 白板库分组 | 路径为库内相对、正斜杠、大小写不敏感去重；未分组 = 全部 − 各组 |
| `<vault>/.vault-meta/private.json` | 私密库元数据 | 只存包裹后的 DEK；不含明文 |
| `<pdf repo>/.vault-meta/pdf-collections.json` | PDF 收藏集 | 路径为 PDF 库相对；一条 PDF **最多属于一个收藏集**（读取时去重）；`version` + `collections` |
| `userData/pdf-covers/*.jpg` | PDF 封面缓存 | 只由主进程维护 |
| `userData/growth-covers/*` | 养成媒体图（赛季封面 / 作品画廊） | 只由主进程写入；文件名由主进程生成；`growth_media` 记录归属与顺序；导出时以 data URL 嵌入 JSON；启动时回收无引用文件 |
| `userData/growth-backups/*.json` | 养成导入前的自动备份 | 用实际导入逻辑在内存 SQLite 校验，通过并完成写盘后才替换；可用同一个导入入口恢复 |

### 能力心得

`growth_capabilities.insights_json` 保存按日期倒序的心得数组（id、date、兼容旧标题 title、纯文本 body、可选 pinned），通过能力更新通道写入并检查旧值。原能力 notes 列移除，不转成心得。养成备份的能力对象包含 insights，旧备份缺失时按空数组处理。任务备注不变。

### 养成备份与替换

手动导出和替换前的自动备份共用校验：引用图片必须完整可读（单图最多 20 MiB），最终 UTF-8 JSON 最多 60 MiB（含 Base64）。用同一导入解析器、图片解码器和恢复逻辑在内存 SQLite 试恢复；通过后才写临时文件并发布。任何备份校验或写盘失败均在写新图片、替换现有行之前中止。旧媒体留到下次启动按引用清理，不误清本次会话未保存的图片草稿。格式 v5 保存段位结果、计分日期和任务首次完成时间，兼容导入 v3/v4。日记正文另行备份。

### 白板 JSON

`src/lib/canvas/model.ts` 定义 `CanvasDoc` v2：

```
{ version: 2, kind: "canvas", viewport: {x,y,zoom},
  nodes: CanvasNode[], groups: CanvasGroup[], edges: CanvasEdge[], ink: [] }
```

- 读取时做版本迁移与损坏兜底；保存时带 `expectedModifiedAt` 做 mtime 冲突检测。
- 注意：这里的 `CanvasGroup` 是画布内部容器；`src/shared/models.ts` 的 `CanvasGroup` 是资料库侧栏分组，两者不要混用。
- 详细字段与冲突语义见 [白板](canvas.md)。

## 路径约定

| 参数 | 含义 |
|---|---|
| `vaultPath` | 笔记库根（或白板库所属库根） |
| `repoPath` | PDF 库根 |
| `notePath` / `notePaths` | 笔记绝对路径 |
| `filePath` / `filePaths` | 通用文件绝对路径 |
| `relPath` | 库内相对路径，正斜杠（不用 `relativePath`） |
| `canvasPath` | 白板 JSON 绝对路径 |

比较统一用 `pathKey`/`normalizePath`：正斜杠、去尾斜杠、大小写折叠。只改大小写的重命名在 Windows/macOS 上是同一文件。

## 事件与跨窗口同步

PDF 的 `pdf:get-state` 额外返回 `indexReady`，区分可展示的缓存列表与已完整扫描的索引；收藏集只在后者确认路径缺失。`pdf-collections:load` 可携带预期库根，切库后拒绝过期读取，已有无参调用仍按活动根读取。

| 通道 | 方向 | 载荷 |
|---|---|---|
| `vault:updated` | main → renderer | `{ vaultPath, changes?: { upserted, deleted } }` |
| `pdf:updated` | main → renderer | `(repoPath, changes?)`；`changes` 为 `{ upserted, deleted }` 时增量更新，省略时重新读取库状态和列表 |
| `vault:locked` / `vault:unlocked` | main → renderer | `vaultPath` |
| `vault:privacy-changed` | main → renderer | 隐私状态 |
| `vault:migration-progress` | main → renderer | `{ vaultPath, done, total }` |
| `window:maximize-change` | main → renderer | boolean |

渲染层内部还使用 CustomEvent：

- `workspace:open-note`（深链打开笔记）
- `growth:open-diary`（日记标签的返回按钮切回养成日记视图）
- `vault:locked` / `vault:unlocked`（App 关闭标签、UI 同步）
- `canvas:changed` / `canvas:saved`（白板库刷新）
- `app:shortcut`（全局快捷键分发）
- `settings-saved`（设置页短暂提示）

## localStorage

纯 UI 状态，允许丢失：语言（`ui_lang`）、主题/模式首屏镜像、设置分类、侧栏折叠、资料库分区折叠、侧栏宽度、每库搜索范围、大纲折叠、阅读模式折叠。键统一用 `ui_` 前缀；2.0.0 起不读取旧 `prism_*` 键。不要往这里放用户内容或需要跨窗口一致的数据。

## 改动地图

| 要改什么 | 先看 |
|---|---|
| 表/列/schema | `electron/database.ts`；[recipes](../guides/recipes.md) 的「新增表/列」 |
| 设置键 | `src/shared/settings.ts`；[设置参考](../reference/settings.md) |
| 收藏集/分组格式 | `src/components/useCollections.ts`、`src/components/collectionTypes.ts` |
| 白板格式/冲突 | `src/lib/canvas/model.ts`、`electron/main.ts` 的 `canvas:*` |
| 工作区持久化 | `src/lib/workspace/WorkspaceProvider.tsx`、`src/lib/workspace/types.ts` |
| 私密库标记/加密 | `electron/privateVault.ts`；[主进程](main-process.md) |

## 验证

- 自动：`npm run verify`（schema 表名会与本文档交叉检查）。
- 手测：新库初始化；笔记增删改后索引与搜索；收藏集拖拽后重启；白板保存冲突；私密库锁定/解锁；PDF 重新扫描与封面。
