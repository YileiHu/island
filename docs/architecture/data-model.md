# 数据模型

> 两类持久化：SQLite（索引与事务数据）与文件/sidecar（用户内容）。列级定义见生成的 [数据库参考](../reference/database.md)。
>
> **目录**：SQLite · settings 非注册表键 · 文件与 sidecar · 路径约定 · 事件与跨窗口同步 · localStorage · 改动地图 · 验证

## 媒体库数据库

媒体库的已知异常和上次完整核验摘要保存在本机 profile 中，文件名由环境登记文件名、媒体库 UUID 与 .health.json 组成。只缓存异常媒体 ID、原因、核验时间和统计，按物理身份校验，缓存缺失或不匹配时重新积累。迁移或换机后应重新核验。缓存不属于媒体库业务数据，也不能授权修改文件。

缺失项按内容匹配，外部备份复制回原路径，媒体库归档目录内未登记的同格式原件就地关联，v3 标题跟随文件名。重新导入相同内容也会补回缺失原件，保留 ID、收藏集、星标与引用，导入结果单列修复数量。已有文件异常时保留现场，不覆盖。

媒体库网格、列表及查看器右键可将原件移入系统回收站，多选只处理本页。确认后移除成功项的记录，已有引用失效。回收站只能还原文件，无法恢复整理信息。异常原件的移除操作只清理仍缺失的记录，不动磁盘文件。

媒体库 v3 的 assets.kind 用 video 存放可播放媒体。音视频筛选、分页和月统计按该字段合并查询。主进程按 resources.format 和 audioTypes 白名单区分 audio 与 video，列表项、详情、引用与原件授权保留具体类型。无需迁移。

媒体库自选磁盘，原件归 Originals，数据库归 .vault-meta/gallery.sqlite。gallery_identity 唯一行保存 gallery_id。profile 的 gallery.json（开发版 gallery-dev.json）原子记录路径、ID 及本机文件身份，换机不需要这些记录。主库不保存媒体库业务数据。

- 新建仅限空目录。正式格式由 `electron/galleryCatalog.ts` 一次定义。SQLite 文件头与打开后的 PRAGMA 均须匹配 `application_id = 0x4953474c`（ISGL）。新库使用 `user_version = 3`。v1、v2 沿用各自结构读取，不批量改名。无媒体记录和待导入记录的 v2 在首次确认导入时更新为 v3，保留收藏集。其他旧库不支持导入和原件改名。连接时按版本校验固定 DDL、完整性、外键与媒体库 UUID。其他格式拒绝打开，不迁移、不覆盖。
- `assets` 使用随机 UUID，保存标题、说明、类型、星标、单一收藏集、拍摄日期及来源。独立的 `imported_at` 保存首次写入的 UTC 时间。修改日期、重试或遇到重复项均不改已有导入时间。
- v3 用真实文件名，扩展名保留，assets.title 含扩展名，resources.original 始终为导入时名称。原件仅在同目录改名。pending_rename 在改名前记录目标和磁盘身份，更新路径、属性及删除意图同事务提交。中断后按登记身份回退，冲突时停止。媒体 URI 的版本和双 ID 保持不变。
- `resources` 以 `asset_id` 为主键，每项一份原件，记录唯一相对路径、原名、格式、大小、可选尺寸与时长、全库唯一 SHA-256。`pending_imports` 以摘要登记目标路径、暂存标识和文件身份。
- `collections` 仅一级，记录名称、顺序、图标、颜色。移动替换归属，移出或删除收藏集只清归属。时间线默认按拍摄日期和稳定 ID 倒序，浏览时联查资源尺寸、格式和字节数。可按拍摄年、月、日分组或不分组，组内按拍摄时间、导入时间、标题、字节数或像素总数排序后分页，空值排末尾，另建类型、星标、收藏集前缀索引。收藏集和月份统计按连接缓存，写入失效。
- 空文件 `.vault-meta/gallery.lock` 通过 SQLite 独占事务做会话互斥，仅该锁连接使用内存回滚日志。业务库 `gallery.sqlite` 仍用磁盘日志和短事务。仅已登记的同路径、同物理身份重连允许 SQLite 处理回滚日志。已有的 `gallery.lock-journal` 还要求锁文件存在且为空，日志是普通文件，均通过路径与链接校验。其它带日志的副本、未知版本、损坏和缺库均拒绝，勿自行删除日志。复核时发现外部 SQLite 提交（data_version 改变）即断开。打开时拒绝缺少原件记录或暂存与已提交资源路径、摘要冲突的数据库。磁盘原件缺失仍保留分类。中断重试沿用已登记扩展名并重验格式与内容。

完全退出所有实例（含托盘），单独复制含隐藏目录的完整媒体库，在新机打开已有媒体库。主目录备份不含媒体库。只复制 Originals 或只保留数据库都不能恢复最新整理成果。中断创建时保留现场，必要时恢复干净整库备份。

## SQLite

现存 PDF 即便没有旧索引，也在转换事务内分配数字 ID 并绑定。只有旁车且实体缺失时延后绑定。主库列表返回与会话、资源 ID 和修订关联的 trashStamp，回收前逐项核对，缺失或存疑登记使旧确认失效。日记仍独立授权。

- 正式与开发根各有独立的 `.island/app.db`。单行 `root_identity` 保存数据集 UUID、版本 7 和持久 DDL 的 SHA-256。打开前要求清单、数据集、实际与新建库摘要、完整性、外键及 WAL 模式一致。
- `.island/manifest.json` 含 format=island、version=7、id、createdBy 和 status。创建时先写 incomplete，关库重开核对后原子替换为 ready。本机 data-root.json 只存 root 和 id。旧数据盘点见[阶段 0 基线](../design/single-data-root-baseline.md)。

- 文件：数据根下的 `.island/app.db`（打包版；开发版 profile 见[主进程 · 数据目录与开发隔离](main-process.md#数据目录与开发隔离)）；`journal_mode = WAL`，`foreign_keys = ON`。
- 初始化：`electron/database.ts` 的 `initDatabase()` 仅在创建新根时建立当前 schema 和 UID 唯一索引；不包含增量迁移。
- 行结构保持 snake_case + 0/1；所有 CRUD 在 `database.ts` 内映射成 `src/shared/models.ts` 的 camelCase + boolean 领域模型，渲染层看不到行结构。
- 2.0.0 起不维护 schema 迁移：新库直接建终态表；改表结构需要单独设计重建/手动迁移，不能再依赖启动时的 `ALTER TABLE`。v4→v5 仅通过一次性脚本执行，脚本校验 v4 摘要、备份 `.island/app.db` 与清单、在单事务内改写并更新 `root_identity` 与 `manifest.json`。

### 资料库与派生索引（v7）

- `library_repositories` 保存库键、登记状态及组织与查询版本。`library_resources` 保存资源身份、业务与内容修订、退役事实。`library_local_files` 只绑定活动资源的库内路径、物理身份和有效版本摘要。`library_issues` 按资源与原因去重。
- `library_collections` 以父键表示一层子组。`library_memberships` 用资源主键保证唯一归属。v5 删除历史 `library_pins` 表及 `library_collections.legacy_id` / `library_legacy` 索引；`library_pdf_bindings` 连接原数字 ID，缺失保留关联。
- `library_operations` 保存命令回执和文件意图，未判明的结果留待复查。新建与转换共用 [DDL](../../electron/library/schema.ts)。
- `library_operations` 的 `completed` 回执跨应用重启保留。重试请求先按 `datasetId + operationId + input_fingerprint` 回放精确匹配的结果，只有没有回执时才要求当前 `Catalog.session`。未知 session 不能借此执行新命令。
- 本机 v4→v5 一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 需在完全退出应用后按数据根执行：验证 v4 摘要与 `library_pins` 为空，转换 `last_coll_*` / `last_pdf_coll_*` 设置值（旧 `legacy_id` 映射为 `collection_id`，失效值删除），删除旧表/列/索引并记录 `library_migrations`。运行版不包含迁移器。
- `library_migrations.mapping_digest` 记录一次性转换的映射与计数摘要，仅供核对，不参与运行时校验；已有 ready 根不重复转换或改写旧回执。
- 资料库模块使用主进程同一连接，查询与映射见 `electron/library/operations.ts`。失去主库且无整根备份时，目录不能还原最新归属或退役记录。

主进程和搜索 Worker 在各自 SQLite 连接安装 `note_index`、`pdf_index`、`canvas_index` 临时视图。只读活动库内已确认存在的活动资源。库内路径取 `library_local_files.relative_path`，标题、大小、修改时间取 `library_resources`。运行时读取仍需核验归属、会话和物理身份。临时视图不进入主库 DDL 摘要。

文件意图记录资源修订，新建完成后目标更新为实际资源 ID。组织命令记录组织修订。启动仅清理创建已超过 90 天、无恢复数据且无重放结果的已完成或已取消文件意图。命令结果、prepared 和 needsReview 均不按时间清理。

### 合并升级安排

本机正式和默认开发根已由 `scripts/dev/migrate-v6-v7.mjs` 一次性升级。脚本只针对已登记的两个 v6 根，不参与应用启动。新建库与升级共用 `createRootSchema`。v7 摘要为 `200559dbcbb7ad9ae4038f3fe5bab36a29e2347ad4bb2e23aa7060a4eabaa58d`。

1. 两个根都取得独占锁，核对 profile、清单、数据集 ID、v6 实际和记录摘要、完整性与绑定。在各自同级目录备份整根。
2. 新建 v7 暂存库，按目标列复制保留字段，逐表双向比对，保留原 ID、自增序列、收藏集、命令回执和手机同步数据。删除重复文件元数据、冗余索引、未使用的扫描字段和废弃路径设置。运行期世代、离线与刷新状态不落库。
3. 对比完整 sqlite_schema（含自动索引）和摘要，检查外键、完整性并重开。两份暂存库均通过后先切换开发根，再切换正式根。原件路径和文件身份不变。回退须完全退出并还原对应版本的整根和程序。

### 当前旧路径迁移矩阵

本机一次性迁移已经完成，运行版不承担旧安装导入。当前代码只负责已进入单根数据目录后的运行期归一化。

| 来源 | 当前处理 | 备注 |
|---|---|---|
| v4 资料库表、`legacy_id`、收藏集选择 | `scripts/dev/migrate-v4-v5.mjs` | 一次性离线脚本，当前数据已完成迁移 |
| `vault_paths` 运行期绝对路径 | `ManagedSettings.serialize()` 写为 `Notes/<directory>` 和稳定库 ID | 仅适用于当前单根注册表 |
| `last_coll_*`、`last_pdf_coll_PDFs` | 直接使用库 ID / 固定 PDFs 后缀 | 不保存绝对根路径 |
| `workspace_v3` | 笔记库 ID、固定模块，文件用对象 URI，日记用日期 | 直接读写可移植快照 |
| 日记根、PDF 根和附件目录 | 已退出通用设置 | 统一由 `data-root:layout` 与附件服务提供 |
| 旧 `appData/app.db`、`canvas_dir`、`whiteboards-root.txt`、旧旁车收藏集 | 不在运行版导入 | 仅保留原始备份，当前实现不再读取 |
| `gallery.json` / `gallery-dev.json` | profile 本机指针，媒体库自行维护 | 不属于主数据根迁移，媒体库需单独复制 |

### 其他业务表

| 表 | 用途 | 关键约束 |
|---|---|---|
| `object_relations` | 通用手动关联 | `left_uri < right_uri`，联合主键。只存两个 URI（媒体 v2，其余 v1），不存路径、正文和标题。无业务级联，重建索引不清空。 |
| `notes` | 笔记索引（可重建） | `resource_id` 关联 Catalog 资源；正文与空格分隔标签按资源更新，外键必填且唯一 |
| `settings` | 键值设置 | `key` 主键；值一律字符串 |
| `mobile_task_receipts` | 手机任务操作回执 | 操作 ID 主键；与任务同一事务写入，保存任务 ID 与版本，不保存任务正文 |
| `pdf_documents` | PDF 索引 | 数字 ID、页数和封面字段（`cover_path`/`cover_version`/`cover_custom`/`cover_dirty`） |
| `growth_domains` | 养成领域（注意力分配容器） | `name` UNIQUE；`weight` 是预算意图，不参与能力分；`theme` 是领域专属色（标签调色板键，默认 `violet`）；能力存在时禁止删除（`ON DELETE RESTRICT`） |
| `growth_capabilities` | 养成能力（等级 + 证据） | `level` 1–6 为 CHECK；移除半衰期、可携带性与能力状态；`target_level` 可空；`last_evidence_at` / `last_reviewed_at` 是 UTC 时间戳 |
| `growth_evidence` | 能力证据 | `kind` = `artifact`/`feedback`/`metric`/`usage`；`happened_on` 本地日期；能力删除级联 |
| `growth_snapshots` | 校准快照（只增不改） | 每次 `reviewGrowthCapability` 或过期挑战通过时写一条；能力删除级联 |
| `growth_seasons` | 养成赛季（一个自然季度） | `start_date`/`end_date` 必须是整季区间（1/1–3/31 … 10/1–12/31），当前季度的行由 `ensureCurrentGrowthSeason()` 自动创建，不能手动新建；`end_date` 决定结束，`closed_at` 表示实际冻结时间，`outcome` 独立保存总结；没有主题色与封面列；赛季只能改名和编辑总结，界面上不提供删除（`growth:delete-season` 已移除），需要清理由改数据完成 |
| `growth_rank_events` | 赛季加分事件 | 挑战通过、校验上调、任务首次完成与累计分在同一事务写入。按赛季、日期、来源索引，保留得分时标题和校验等级变化，源对象删除后仍可回顾，随赛季级联删除。日记沿用计分日期。 |
| `growth_season_rank` | 赛季分源累计与冻结段位 | 与赛季一对一，结算写入 `final_tier`。启动只校验结构。500 分与 600 分段位分别存为 radium、genesis。挑战、校验、首次任务完成在各自事务内累计。 |
| `growth_season_diary_days` | 已计分日记日期 | 本地日期主键，归属赛季，同一天最多一笔。 |
| `growth_challenges` | 挑战（Boss 战） | `status` = `open`/`passed`/`failed`/`abandoned`；`difficulty_level` 1–6（C–SSS，结算时按难度计分）；`sort_order` 是赛季内手动顺序（列表拖拽写回，0 起）；`description` 保存概述；`body` 是随时可编辑的 Markdown「过程」；`reflection` 是结算后的复盘（结算弹窗不写，详情页编辑）；过季 open 行在实时模型中派生为 expired，数据库仍保留 open；能力与难度可随时修改（已入账赛季分不回溯），跨赛季迁移仍被 `GROWTH_CHALLENGE_LOCKED` 拒绝；过程 / 复盘仍可更新；能力删除级联，存在挑战时禁止删除赛季 |
| `growth_artifacts` | 作品（可携带证明） | `kind` = `demo`（游戏 Demo）/`doc`/`software`/`release`（大版本更新）/`other`；`note` 是一句话介绍，`body` 是 Markdown 作品说明；`created_on` / `ended_on` 是本地日历起止日期（结束可空）；封面与多图画廊的事实源是 `growth_media`（不提供自由裁剪）；能力删除级联；挑战删除后 `challenge_id` 置空 |
| `growth_tasks` | 任务（唯一有日期的行动） | `scheduled_date` / `due_date` 本地日期闭区间；`completed_at` 为空即未完成；`first_completed_at` 记录首次完成，重新打开任务时保留；`capability_id` / `challenge_id` 可空（能力 / 挑战删除时 `SET NULL`），挂挑战时能力必须与挑战一致（挑战补齐空能力）；任务完成不改能力分 |
| `growth_annual_notes` | 年度总结 | `year` UNIQUE（按年 upsert）；`summary`（一段文字） |
| `growth_chronicle_entries` | 编年史大事 | `entry_month`（`YYYY-MM`，只到月）+ `text`（一句话纯文字）；按 `entry_month DESC, created_at DESC` 读取 |
| `growth_media` | 养成模块图片附件 | `owner_type` + `owner_id` 现在只有作品（赛季封面已删除）；`file` 是主进程生成的文件名；`sort_order` 是画廊顺序；`is_cover` 标卡片封面（每个 owner 最多一行）；`transform` 是历史封面的 `{x,y,scale}` 选区 JSON。文件位于 Growth/attachments 下的 works 和 seasons，经 growth-cover 协议提供。

### 语义要点

- 手动关系随数据根内的 SQLite 一起保存。任一端缺失时隐藏关系，恢复同一 UID 或文件身份后重新显示。
- 任务保存后可通过「对象关系」手动关联其他对象。编辑任务保留这些关联，能力和挑战归属独立保存。

- **笔记索引不是真实数据**：文件被删/改名后由扫描同步；丢失可重建。正文永远以 `.md` 为准。
- **搜索**：`LIKE` 参数化查询标题/正文，不用 FTS5（对 CJK 更稳）；结果上限来自 `search_result_limit`。
- **标签**：正文 `#tag` 与 frontmatter `tags` 合并；写库时用空格连接，读取时按空白拆分。
- **收藏集唯一归属**：笔记 / PDF在任意时刻最多属于一个收藏集，否则视为未分组。唯一性由 `library_memberships.resource_id` 主键与 `library:command` 的「移动」语义保证，渲染层只读取 catalog 投影。
- **任务模型**：`growth_tasks` 是应用里唯一有日期的行动，没有状态枚举——`completed_at` 为空即未完成；`first_completed_at` 记录首次完成，重新打开任务时保留；`scheduled_date` / `due_date` 是起始/截止闭区间（只一边时视为同一天），任务在区间内只出现一次；只有超过截止日期才算逾期，起始日过去只是进行中。任务可选关联一个能力（`capability_id`）和一个挑战（`challenge_id`），后者的能力会补齐前者、冲突拒绝；挑战属于赛季，所以任务经挑战归属赛季，未挂挑战的任务不属于任何赛季。能力 / 挑战删除时任务保留、链接置空；完成不改能力分。没有项目/资料实体：文件关联由能力证据承担。
- **养成（成长量表）**：领域只有权重，能力挂在唯一归属领域下（`domain_id`），不存 0–100 分——`level`（1–6 行为锚点）是唯一手动声明，展示分由等级在渲染层派生，界面把 1–6 显示为 C/B/A/S/SS/SSS。`reviewGrowthCapability` 是唯一改等级的地方：上调等级必须有 `last_evidence_at > last_reviewed_at` 的新证据，一次最多升一级；下调随时允许。`resolveGrowthChallenge` 只结算结果与赛季分，不改等级、不写快照或证据。`growth_snapshots` 只增不改，只记等级与备注；A 及以上超过 90 天没有新证据只派生「待验证」标记，B/C 不标；实时雷达计入 B/C（即使无证据），A 及以上无证据不计入。能力删除级联删证据/快照/挑战/作品；领域在能力存在时不可删。模块尚未随版本发布，schema 只保留终态，不再维护 5→6 档等历史迁移。
- **养成（P2 已移除的每日状态与投入）**：`growth_state_entries` 与 `growth_effort` 已从 schema 与开发库中删除；主线改由赛季、挑战与任务表达，不再记录工时或每周预算。
- **养成（内容与展示）**：挑战的 `description` / `reflection` / `body` 与作品的 `note` / `body` 都只是记录，不进入评分、校准或闸门；`body` 由模块私有的精简 Markdown 渲染，不执行原始 HTML。赛季封面与作品画廊统一存 `growth_media`：`owner_type` + `owner_id` 表达归属，`file` 是主进程生成的文件名，`sort_order` 保留画廊顺序，`is_cover` 选卡片/海报封面，`transform` 只用于赛季封面的裁剪。文件位于 Growth/attachments 下的 works 和 seasons，经 growth-cover 协议提供。
- **养成（P4 编年史）**：`growth_annual_notes` 一年一条可选总结（`year` UNIQUE，重存覆盖，只有 `summary`）；大事记在 `growth_chronicle_entries`（`entry_month` 存 `YYYY-MM`，年份由月份推导，不重复存 year；`text` 是纯文字一句话），按月份倒序读取。2.0.0 schema 不包含旧的 `milestones` / `kept` / `dropped` / `next_focus` 列。`growth:timeline` 返回全部 `growth_snapshots`（升序），供编年史冻结往年雷达、统计升级次数与推导年份列表。单年编年史的年度数据表由 `growth_tasks`、`growth_challenges` 与 `diary:list` 现算（不落表）；日记热力图只读日记文件，不建表。单年仪表盘的领域雷达同样不落表：当前年份直接用当前能力，往年由 `capabilitiesAtYearEnd` 取该年 12/31 前的最新快照等级后交给 `domainRadarAxes` 聚合。随身资产比同样在渲染层由能力等级与「长半衰期 × 高可携带」推导，不存储。
- **养成日记**：日记不是 SQLite 实体，也不是 `vault_paths` 里的笔记库；数据目录中的 Diary 是一个**独立的专用私密存储**，路径 `Diary/<YYYY>/<YYYY-MM-DD>.md`。它只从养成模块进入，主进程从数据根布局解析实际位置并用于路径安全、私密锁和附件协议，但资料库、工作区仓库列表和 SQLite 索引永远看不到它；`diary:*` IPC 不接收根路径参数，只使用当前布局中的日记根且必须私密。日期只由文件名决定；日记文件不带 YAML frontmatter，也没有能力/挑战/作品关联字段。空正文不进归档；`diary:*` IPC 按需读年份目录，锁定时不读内容；`diary:activity` 只返回 `Diary/.vault-meta/diary-activity.json` 旁车里缓存的日期 + 字数（没有索引时仅按文件名判断存在；旁车不加密），不读正文。星标写在仓库自己的 `.vault-meta/diary-marks.json`（`{version, dates}`，只有日期，不加密；`diary:marks` / `diary:set-mark` 要求已解锁），随仓库备份。
- **PDF 封面**：自定义封面在 `PDFs/covers/<id>.jpg`，自动封面在 `userData/pdf-covers/<datasetId>/<id>-<version>.jpg`；DB 只存路径/版本/自定义标记；版本号用于缓存破坏。
- **主页表**：2.0.0 schema 不包含 `favorite_notes` / `recent_notes`；笔记文件不受影响。
- **窗口/工作区**：也是 `settings` 行，见下文。

## `settings` 中的非注册表键

`mobile_sync_device` 保存当前配对手机的令牌摘要，由同步服务更新。

`src/shared/settings.ts` 只管理 `AppSettings` 的 38 个键；以下键由功能代码直接读写：

| 键 | 值 | 用途 |
|---|---|---|
| `vault_paths` | 有序的 id、directory、name 和可选 icon | 只登记公开笔记库，读出时由主进程还原路径 |
| `window_bounds` | JSON `{x,y,width,height,maximized}` | 窗口位置/大小恢复 |
| `workspace_v3` | 笔记库 ID、固定模块，文件用对象 URI，日记用日期 | 直接读写可移植快照 |
| `last_coll_<repoId>` | 笔记收藏集 id | 每个笔记库上次选中的视图 |
| `last_pdf_coll_PDFs` | 收藏集 id | PDF 库上次选中的收藏集 |
| `image_path_style` | `note` / `vault` / `name` | 粘贴/插入附件的引用风格；`VaultsSection` 直接读写 |
| `default_notes_dir` | 路径字符串 | 新建笔记的默认目录 |
| `browser_path` | 可执行文件路径 | 外部程序设置；`ExternalSection` 直接读写 |
| `last_coll_*`、`last_pdf_coll_*` | 直接使用库 ID / 固定 PDFs 后缀 | 不保留旧路径键 |

## 文件与 sidecar

单根模式下，vault_paths 保存按序的 id、directory、name、icon，读出时在 Notes 下还原路径，移除登记保留目录。日记根、PDF 根和附件目录统一由布局接口与附件服务提供，不进入普通设置。settings:get-all 仅返回注册项，单键 IPC 校验白名单与值。窗口位置、浏览器、启动选项、手机同步开关与配对摘要保存在本机 device-settings.json，证书仍在 mobile-sync-identity。ui_lang 使用业务 settings 与本机首屏镜像。PDF 自动封面用 auto 标记和按数据集、文档、版本隔离的本机缓存，自定义封面记根相对路径。

库内相对路径使用正斜杠，PDF 以 PDFs 为基准。主进程与搜索线程共用 RootPaths，返回运行期绝对路径。last_coll_ 后缀使用笔记库 ID，last_pdf_coll_ 后缀固定为 PDFs，default_notes_dir 保留库内相对目录。workspace_v3 按库 ID 或模块恢复资料库。旧版本不在启动时原地转换。设备键留在 profile，手机凭据与开关不继承。手机配对绑定 datasetId。本机指针仅在数据根校验和初始化成功后提交。

写入统一走 `electron/sidecar.ts`：先写 `.tmp` 再 `rename`，崩溃不会截断旧文件；读取失败时把坏文件复制为 `.bak` 并按「不存在」处理。2.0.0 起只读写 `<root>/.vault-meta`，不读取旧 `.prism`。

| 路径 | 内容 | 不变量 |
|---|---|---|
| `<vault>/**/*.md` | 笔记正文 | 唯一真实来源；保存时保留 CRLF 风格 |
| `<diary vault>/<YYYY>/<YYYY-MM-DD>.md` | 养成日记正文 | 普通 Markdown，一天最多一个；仓库固定为数据目录中的 Diary，独立于 `vault_paths`；不进 SQLite、不进资料库、不进养成 JSON；PVD1 加密正文，必须私密 |
| `<diary vault>/.vault-meta/diary-marks.json` | 日记星标日期 | `{version, dates}`，只含 `YYYY-MM-DD`；明文、随仓库备份；不存正文；删除日记时移除对应日期 |
| `<vault>/attachments/` | 图片/附件 | 默认 `attachments`；粘贴图片由 `saveAttachment` 落盘 |
| `<Whiteboards>/*.json` | 白板 | 当前配置的独立目录，`CanvasDoc` v3，不进 SQLite |
| `<vault>/.vault-meta/collections.json` | 历史笔记收藏集旁车 | v4 起不再读写，仅作旧版数据留存；现行归属在 `library_collections` / `library_memberships` |
| `<Whiteboards>/.vault-meta/whiteboard-collections.json` | 历史白板分类旁车 | v4 起不再读写，仅作旧版数据留存 |
| `Diary/.vault-meta/private.json` | 日记元数据 | 只存包裹后的 DEK；不含明文 |
| `<pdf repo>/.vault-meta/pdf-collections.json` | 历史 PDF 收藏集旁车 | v4 起不再读写，仅作旧版数据留存 |
| `userData/pdf-covers/<datasetId>/*.jpg` | PDF 封面缓存 | 只由主进程维护 |
| `Growth/attachments/*` | 养成媒体图（赛季封面 / 作品画廊） | 只由主进程写入；文件名由主进程生成；`growth_media` 记录归属与顺序；导出时以 data URL 嵌入 JSON；启动时回收无引用文件 |

### 能力心得

`growth_capabilities.insights_json` 保存按日期倒序的心得数组（id、date、纯文本 body、可选 pinned），通过能力更新通道写入并检查旧值。原能力 notes 列移除，不转成心得。任务备注为纯文本。挑战复盘统一为 Markdown。挑战必须绑定赛季且不可换季。移动端任务回执 result 必填，删除结果写 JSON null。

挑战概述、过程和作品正文新写入时统一为 LF，纯空白清空，非空源码保留缩进、行尾空格和末尾换行。仅更新封面或图片数组时同步作品媒体，单独重排保留仍在画廊中的封面。

### 整根备份

退出应用后复制完整数据根，包括 .island、各模块和隐藏旁车。养成、任务、赛季流水和手动关联随数据库保存。能力、挑战、作品、赛季和任务使用唯一 UID，整数主键用于外键和安卓同步。

### 白板 JSON

`src/lib/canvas/model.ts` 定义 `CanvasDoc` v3：

```
{ version: 3, kind: "canvas", viewport: {x,y,zoom},
  nodes: CanvasNode[], groups: CanvasGroup[], edges: CanvasEdge[], ink: [] }
```

- 仅读取 v3，遇到不支持的版本或损坏的连线时禁止覆盖；保存时带 `expectedModifiedAt` 做 mtime 冲突检测。
- 注意：这里的 `CanvasGroup` 是画布内部容器；资料库侧栏分组是 `CatalogNode`（`library_collections`），两者不要混用。
- 详细字段与冲突语义见 [白板](canvas.md)。

## 路径约定

| 参数 | 含义 |
|---|---|
| `repoId` / `sourceId` | 稳定库身份，用于导航和刷新事件 |
| `vaultPath` / `repoPath` | 主进程解析后的运行时根路径 |
| `notePath` / `notePaths` | 主进程解析后的运行时文件路径 |
| `filePath` / `filePaths` | 主进程解析后的运行时文件路径 |
| `relPath` | 库内相对路径，正斜杠（不用 `relativePath`） |
| `canvasPath` | 主进程解析后的运行时白板路径 |

工作区快照、对象 URI 和刷新事件不保存绝对根路径。比较统一用 `pathKey`/`normalizePath`：正斜杠、去尾斜杠、大小写折叠。只改大小写的重命名在 Windows/macOS 上是同一文件。

## 事件与跨窗口同步

PDF 的 `pdf:get-state` 额外返回 `indexReady`，区分可展示的缓存列表与已完整扫描的索引；收藏集成员与缺失判断统一来自 catalog 摘要与列表查询。

| 通道 | 方向 | 载荷 |
|---|---|---|
| `vault:updated` | main → renderer | `{ sourceId, changes?: { upserted, deleted } }`，笔记使用库 ID，日记固定为 `diary` |
| `pdf:updated` | main → renderer | `(sourceId, changes?)`，使用 PDF 库 ID；`changes` 为 `{ upserted, deleted }` 时增量更新，省略时重新读取库状态和列表 |
| `diary:locked` / `diary:unlocked` | main → renderer | `sourceId: "diary"` |
| `diary:privacy-changed` | main → renderer | 隐私状态 |
| `window:frame-change` | main → renderer | WindowFrameState（最大化、全屏） |

渲染层内部还使用 CustomEvent：

- `workspace:open-note`（深链打开笔记）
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
| 收藏集/分组格式 | `electron/library/operations.ts`、`src/lib/useCatalogOrganization.ts`、`src/components/useCollections.ts` |
| 白板格式/冲突 | `src/lib/canvas/model.ts`、`electron/main.ts` 的 `canvas:*` |
| 工作区持久化 | `src/lib/workspace/WorkspaceProvider.tsx`、`src/lib/workspace/types.ts` |
| 日记标记/加密 | `electron/privateVault.ts`；[主进程](main-process.md) |

## 验证

- 自动：`npm run verify`（schema 表名会与本文档交叉检查）。
- 手测：新库初始化；笔记增删改后索引与搜索；收藏集拖拽后重启；白板保存冲突；日记锁定/解锁；PDF 重新扫描与封面。

### 收藏与分组的损坏保护

三种组织 JSON 已是历史 v3 旁车，现行 v4/v5 主库不读取、也不改写。对象别名和日记旁车仍按各自契约维护。
