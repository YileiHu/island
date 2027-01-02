# 主进程

> 入口：`electron/main.ts`。相关：`electron/preload.ts`、`electron/database.ts`、`electron/privateVault.ts`、`electron/sidecar.ts`、`electron/paths.ts`。
>
> **目录**：main.ts 分区 · 数据目录与开发隔离 · IPC 约定 · Vault 索引与 watcher · 路径安全 · 日记私密访问 · 日记存储 · PDF 库 · 自定义协议 · 窗口与原生状态 · 托盘 / 关闭 / 开机启动 · 改动地图 · 验证

## `main.ts` 分区

| 区域 | 职责 |
|---|---|
| 顶部 import / 协议注册 | 五个 privileged scheme 必须在 app ready 前注册 |
| Window state | 读写 `window_bounds`、多显示器可见性校验、失焦/移动去抖保存、最大化事件 |
| 原生颜色 | `applyNativeColorMode` 同步 `nativeTheme` 与窗口背景色 |
| Vault scanning | 递归找 `.md`、mtime diff、批量读、标签提取、写索引 |
| Vault watchers | 每个库一组 `fs.watch`；防抖扫描；失败重建；focus 安全网 |
| 路径解析 | `findOwningVault`、`registeredVaultPaths`、`requireVaultRoot` |
| DiaryAccess | 固定日记根的密码、会话和闲置锁定 |
| PDF library | PDF IPC、封面文件及协议；扫描和 watcher 由 `electron/pdfRepo.ts` 管理 |
| IPC handlers | 所有 `ipcMain.handle`，按域分组 |
| App lifecycle | `whenReady`、协议注册、清理、锁屏/休眠锁定 |

## 数据目录与开发隔离

resource:stat 按类型验证文件归属。PDF 改名保留 ID，更新绑定、对象线索和索引，作废旧扫描。

笔记和 PDF 的 `library:prepare-import` 仅接受原生选择或 preload 从 File 提取的路径。主进程保留来源快照、库身份与目标分组，返回一次性令牌和数量。`library:import-managed` 消费或取消计划，`library:import-progress` 按令牌报告进度。三库共用 sourceStat 检查来源。复制期间暂停目标库扫描，完成后统一更新索引，仅身份匹配的副本经 move 命令归组。

### 外置媒体库

`gallery:media` 的 trash、repair、forget、recheck 与导入及核验互斥。trash 核对摘要和身份后调用 shell.trashItem，复核路径已空再事务删除记录。repair 按选定文件摘要匹配，原路径空缺才重新关联或复制并读回校验。forget 提交前复查路径仍空。recheck 只核验本次选定的 ID。以上均按当前会话查表，不依赖核验任务。成功后清除相应异常、撤销对应引用授权并广播变化。

引用定位与浏览共用排序，默认倒序用索引计数。媒体库浏览和媒体检索共用 gallerySearch，绑定查询参数，月统计缓存键包含检索词。

混合列表跨页续播通过 gallery:media 的 nextPlayable 操作复用浏览范围，按完整排序编号后查找后续可播放项。音频缩略图在 GalleryPreviews 内按需用 music-metadata 解析内嵌图片，单个元数据载荷上限 16 MiB，沿用原件身份复核、取消信号和内存缩略图缓存。无封面或解析失败仅影响预览。

媒体库空态和设置 → 数据管理 → 媒体库通过 `useGalleryConnection` 调用 `gallery:manage`。媒体库 IPC 仅接受主窗口顶层与指定 URL，选择器返回时复核。导航、渲染进程退出或主根失效撤权。首次展开、管理、检索或解析引用按登记连接，可见时聚焦和定时复核。关闭设置保留锁，完全退出释放。离线保留登记，重连与定位须匹配原 ID，原库仍在时拒绝定位到副本。

换库（switchOpen / switchCreate）拒绝根交叠及同 ID 副本。新库校验、加锁、原子登记后才撤销旧授权并释放旧锁。取消返回 cancelled，失败返回 actionIssue，均保留原连接。扫描、待确认、复制和核验时禁止换库与断开。断开只清本机登记。

`electron/gallery.ts` 复用 RootPaths 逐段检查固定路径，拒绝根链接、元数据或原件目录链接、数据库和日志链接、文件硬链接，以及与主根和 profile 的交叠。日记、笔记、白板和 PDF 均在主根内。选择主根与递归复制笔记库也检查媒体库标记。媒体库不进入 findOwningVault、普通文件协议、附件服务、存储统计或公共索引。连接时不遍历 Originals。gallery:media 按每次连接的随机会话令牌授权，换库、断开或身份变化后拒绝旧请求。来源限系统选择器或 preload 经 webUtils.getPathForFile 解析的拖入文件。

- electron/galleryImport.ts 仅遍历明确选择的来源，跳过链接与隐藏子项，拒绝主根、媒体库、私密目录和受保护路径。候选和异常留在主进程，进度仅传统计与状态。确认后逐项检查来源身份、摘要和剩余空间，重复项复核库内原件。每次只复制一个文件。
- verify 每批取 100 条，检查原件路径、身份、大小与 SHA-256。仅全量完成才更新历史摘要，停止时保留已查结果。读取和属性查询发现的原件异常也交给 GalleryHealth，预览解码失败不计入。`gallery:health` 通知刷新，issues 每页返回 50 个 ID、相对路径和原因。failures 只供当次导入使用。
- 复制时锁定目标收藏集的删除操作。重复项复核成功后保留原归属。磁盘空间不足或数据库写入失败停止本批，已提交项保留。取消或失败时仅清理身份匹配且尚未发布的临时文件及对应暂存记录。
- 目标使用 Originals 下年月或 Unknown 及源文件名，同目录重名加序号，已登记的缺失文件和未完成导入仍占用路径。先登记暂存身份，再复制、刷盘、读回核验、同目录改名，最后事务发布媒体和资源记录。取消保留已提交项。重选同内容时只清理身份相符的暂存文件，已发布未入表的原件须匹配摘要才补记。异常退出可能留下无法确认归属的 .part，禁止全盘自动清理。
- electron/galleryMetadata.ts 有界读取格式头、JPEG EXIF、MP4/MOV 的 mvhd 与 tkhd、WebM 的 Info 与 Tracks，日期缺失用文件修改时间，再回退 Unknown。容器时间及修改时间按 UTC 归档，EXIF 保留拍摄地墙钟日期。尺寸、时长可空，解析失败不拒收。只做格式初筛，不保证完整解码。用户修正日期不移动原件。连接库时后台为缺少尺寸或时长的视频补读头部，有更新才通知刷新。

- electron/galleryPreviews.ts 的 gallery-media 协议校验页面或单项令牌、媒体 ID、路径、链接、大小和格式。仅缩略图允许指定白名单尺寸。系统缩略图最多三项并发，同档请求合并，按授权和文件身份复用大图，编码缓存上限 240 张和 48 MiB，撤权即清。原件与 PDF 各自授权，复用 rangedFile 单段范围读取。媒体库原件按设备、文件 ID、链接数、大小与纳秒修改时间复核已打开的句柄并从中流式读取。离页中止排队请求和流，丢弃系统迟到结果。仅明确点击才按授权路径调用系统音视频播放器。复制图片与另存原件仅接受媒体库页面令牌，复用原件句柄校验。另存通过系统对话框在媒体库外新建同格式文件，禁止覆盖。

`gallery:media` 的 catalog 返回一级收藏集和计数，不签发页面令牌。asset 按 ID 返回已校验的原件路径及文件时间，缺失时仍可编辑元数据。新建、改名、样式、排序、删除和移动在会话内事务提交。

`gallery:resolve` 按双 ID 解析。`gallery:search` 按拍摄时间、ID 降序分页（每页 1–60 项），返回匹配总数和月份统计，复用媒体库浏览的连接级缓存，写入后失效。`gallery:acquire` 签发绑定会话和单项的随机令牌，正文只取缩略图，打开查看器才读原件。`gallery:release`、主窗口重载、断开或换库撤销相应授权并中止流。`gallery:changed` 通知更新预览和关系。换库废弃在途查询，保留宿主语法缓存。关系建图仅解析活动库中被引用的媒体，不主动连接，不索引媒体库目录。日记不生成公开反链。

仅支持可信本地磁盘。系统锁只约束同一物理库，不能协调不同电脑的副本。不得边运行边复制、同步或替换目录。备份与异常恢复见[数据模型](data-model.md#媒体库数据库)。

### 单根启动与重新定位

在业务 IPC 注册前绑定 ManagedSettings、AttachmentService 和旁车检查。vault:create-managed 只接收目录名，在 Notes 下创建直接子目录，同名目录已存在且非链接/Junction、非 Git 仓库、非媒体库时直接采用，由渲染层随后追加 vault_paths 完成登记。拒绝私密标记与重复登记。拒绝旧选根、改路径、普通库加解密和私密列表操作，日记图片走 diary-file，普通 vault-file 即使已解锁也拒绝日记。

`data-root:usage` 仅扫描当前根，按需异步读取文件元信息，每批最多 4 项。跳过链接及不可访问项并标记不完整。结果在主进程缓存 5 分钟，导入、清理后失效，可手动刷新。锁定时排除 Diary，解锁后仅展示汇总。附件引用和重复内容分析只在附件管理流程执行。

测试用独立空 `ISLAND_USER_DATA`。启动窗仅接收配色和 `data-root:startup`，仅主框架可取状态及已校验的登记路径（无则 null）。系统选目录，临时托盘唤起隐藏窗口。未登记可创建空根或打开已有根。失联仅可重试、同 ID 重新定位或退出，异 ID 返回 mismatch，保留原登记。

`electron/dataRoot.ts` 校验路径，单独的 .island/session.lock 由 SQLite 独占事务持有，进程结束后残留文件不代表占用。业务库与搜索 Worker 共用注入路径。成功初始化后才原子写指针。白板目录为 Whiteboards，禁用启动媒体清理。运行中定期及业务 IPC、索引提交前复核锁文件、业务库及模块目录身份。带非空 WAL 或回滚日志的副本仅允许本机原指针路径和 ID 恢复，失联停止服务，恢复需重启。

「设置 → 数据管理」通过 app:get-launch-state 取 dataRoot，shell:show-item-in-folder 显示位置。从托盘退出后手动移动完整目录，重启时重新定位。原路径仍可用时优先打开原目录。

退出沿用工作区保存确认，在 will-quit 停止定时器、监听和手机服务，等待请求、扫描、搜索线程与私密锁，执行 WAL checkpoint、关闭连接、最后释放根锁。清理成功后清空活动根和设置引用，下一轮事件循环用 app.exit(0) 结束进程。退出清理期间收到的前台启动请求合并为一次重新启动，不再创建旧窗口。失败可重试或异常退出，异常退出不能作为复制依据。

- 正式版使用 %APPDATA%\island 保存指针、设备配置、手机凭据和缓存。数据库在根内 .island/app.db。
- 开发版（`app.isPackaged === false`）用 `%APPDATA%\island-dev`；两套数据互不影响，可同时运行（按 profile 申请单实例锁）。
- 3.0.1 不再读取 2.x profile 中的业务库。
- `ISLAND_USER_DATA=<绝对路径>` 可覆盖任意模式的 profile，用于并行多套测试数据；目录不存在会自动创建。

## IPC 约定

- `data-root:layout` 返回运行期根与库 ID。笔记、白板读写及改名用 `DocumentAddress`，主进程复核数据集、库类型、相对路径、归属及所带资源 ID。日记只按日期定位。
- 通道命名 `域:动作`：`vault:*`、`pdf:*`、`growth:*`、`library:*`、`settings:*`、`window:*`。
- 新通道必须同时改两处：`electron/main.ts` 的 `registerIpcHandlers()` + `electron/preload.ts` 的 `api`；渲染层只经 `window.desktop`。
- 参数在边界收窄：字符串 `String(...)`、数字校验、数组判空；路径必须先过 `findOwningVault` / `requireVaultRoot`。
- 返回值使用 `src/shared/models.ts` 的领域模型；不要让 DB 行结构漏到渲染层。
- main → renderer 的推送用 `mainWindow?.webContents.send(channel, payload)`；preload 暴露 `onXxx(cb)` 并返回取消订阅函数。
- 错误用稳定的字符串错误码跨 IPC：`VAULT_LOCKED`、`OUTSIDE_VAULT`、`BAD_PASSWORD`、`PDF_NOT_FOUND`、`PDF_REPO_NOT_SET`。

完整通道表见 [IPC 参考](../reference/ipc.md)（生成物）。

## 资料库完整性核验

`library:recheck` 按任务令牌推送进度和停止，独立于监听扫描。重算摘要，查笔记 UTF-8、空字节和白板 parseCanvas。PDF.js 逐页核验，按读取戳反馈。问题入 library_issues。媒体库按导入摘要核对，沿用 GalleryHealth。

## Vault 索引与 watcher

### 笔记图片预览

`vault:read-image-preview-source` 和 `vault-file` 共用 `resolveAssetRequest`，校验请求库和最终文件归属。预览通道只交付普通库中不超过 16 MiB 的 PNG/JPEG 源字节。日记走原协议解锁检查与 `no-store`。缩略图在渲染层生成，不写磁盘。

### 扫描

`vault:library-summary` 返回当前可读摘要。若 scanPending，渲染层通过 `vault:list-brief` 等待共享扫描。手动复查统一使用 `library:recheck`。

`electron/documentCache.ts` 合并普通笔记和白板的同版本读取。每次访问先核对文件身份、大小、修改与状态变化时间。原文按最近使用顺序淘汰，最多 35 项、估算 32 MiB。移除库时清空。日记解密读取绕过该缓存，悬停预读不返回文件正文。

公开库共用 Catalog。登记与激活状态同事务提交，仅新增库启动扫描。改显示名或排序保留原对象和在途请求，移除时注销监听并丢弃旧结果。PDF 由 PdfRepo 首扫，其余由 Catalog.all(false) 调度。waitFor 复用在途扫描。离线、占用或失败保留来源，refreshing 与可用性独立。媒体库仅共用 `electron/sourceAccess.ts` 的异常分类和会话匹配，授权、数据库和操作恢复独立。

启动失败写入 profile 下的 startup.log，记录阶段、系统错误码或具体校验条件。参见[排错](../guides/troubleshooting.md)。

1. `library/files.ts` 单次遍历，跳过点目录、附件与封面，拒绝私密标记及链接。根和文件身份、大小、mtime 匹配且未标脏时复用摘要。
2. 算摘要时取变化或缺索引的 Markdown 正文。`library/noteIndex.ts` 提取 frontmatter 和非代码区标签。绑定、异常、正文标签和 PDF 属性同事务更新。
3. `Catalog.intent` 处理文件写入。新建与保存复用写入内容，改名保留正文。重新关联、接受替换、恢复共用绑定逻辑。提交后通知 `library:changed` 和相应的 `vault:updated` 或 `pdf:updated`。事件使用稳定来源 ID，改名同时发送旧路径删除和新摘要。

### watcher

- `watchVault` 优先递归 `fs.watch`；Linux/递归不可用时退化为逐目录 watcher。
- 过滤点目录和附件，保留目录改名事件。逐目录监听把文件名转成库内相对路径。事件缺文件名时强制复核摘要。
- 800ms 防抖后 `rescanAndNotify`；只有索引实际变化才推送。
- watcher 出错：关闭并 2s 后重建；目录不存在（拔盘）时保持 unwatched，等 focus 安全网重新挂载。
- `App` 在窗口 focus 时触发同步；按库采用未监听 30 秒、已监听 5 分钟两档节流，PDF 由 PdfRepo 负责，不再追加全库扫描。

### 一致性

- `saveNote` 写入**真实文件 mtime** 到 DB，watcher 随后的扫描不会误判为变化。
- 点目录写入（如 `.vault-meta/object-links.json`）不会触发笔记索引更新。
- 扫描失败按「尽力而为」处理，不推断删除；PDF 扫描用 `complete` 标记避免不完整遍历导致误删。

## 路径安全

### 对象关系

`objects:relations` 在 [relationIndex.ts](../../electron/relationIndex.ts) 分两路查询，返回前都重新枚举根、核对范围、文件身份、归属和私密标记。锁定、私密切换和换根清空缓存并丢弃旧请求。

- `manual` 只查当前对象两侧的手动关系。文件从旁车反查已有候选 URI，再经 `followLink` 核实本机身份和迁移一致性。养成按 UID 取标题。无需扫描笔记或构建引用图。
- `indexed` 以业务外键、对象 URI、普通笔记相对 `.md` 链接、白板对象节点和 recordFields 引用建双向图。按文件修改时间和字段摘要增量解析，心得键含来源 URI、字段、条目 ID。删除来源时淘汰缓存。同一公开范围共享在途构建和完整图，逐文件检查当前权限。普通内容变更丢图保留语法缓存。强制重建重扫公开库、读取白板和养成 Markdown。部分失败可重试。

`watchRelationWrites` 在 SQLite 连接上用临时触发器覆盖同步和级联写入。回调只做失效标记并合并 `objects:relations-changed`，事务内不查询。仅手动关系变动时通知带 manualOnly，保留引用图。白板保存、创建、重命名主动失效，另监听白板目录 JSON。监听不可用或时间戳未变时可在窗口重建。

手验前设置 `ISLAND_RELATION_STATS=1`，在测试库冷开、重开、切换对象、增删关联、保存后再开。主进程 `[relations]` 日志按 part 区分 request 总耗时。基本信息页不查询，单纯增删关联只刷新 manual。query 的 reused 含共享在途构建。build 的 sources、reads、parsed 为来源数、直接读取笔记和白板正文次数、重新解析次数。reads 不含身份、旁车、摘要和笔记库扫描 I/O。

`objects:relate` 校验双端后写入或解除一条手动关联。异步解析期间若权限范围变化则停止，关系图失效时重新核实涉及的记录 UID。存储见[数据模型](data-model.md)。浏览反链用本机身份，创建手动关联才签发可迁移链接。

### 公开文件身份

`ObjectRef` 用于运行时查找和比较，包含 `LocalFileObjectRef` 或养成记录。`ObjectLinkRef` 用于 v1 解析和格式化，包含 `PortableFileObjectRef` 或同一种 UID 记录。文件标记仅在编译期生效。主进程按通道核验 ID、授权范围和对应的物理身份或旁车，失败不跨域重试。按位置初查只查指定根，有本机身份时才可忽略过期的根提示。签发和跟随都在全部授权根内检查重复库 ID。

`objects:resolve-file` 仅允许已注册的普通笔记根、独立白板根和当前活动 PDF 根。先检查归属与私密排除，再由 [objectIdentity.ts](../../electron/objectIdentity.ts) 读取文件系统信息。PDF 还需要命中当前索引。私密根、日记、符号链接和多硬链接文件不签发身份。

根和文件分别用设备号、文件编号及创建时间的摘要标识。同一根内改名、同卷整体移动并重新注册可以延续身份。旧路径只作提示，不匹配时在当前允许的根内查找原身份。复制、跨卷移动、外部编辑器替换文件会改变身份，不自动绑定同名文件。读取不改笔记或 PDF。普通白板保存采用原子替换，发布前在 `.vault-meta/whiteboard-identities.json` 记录新文件编号到原身份的映射。备份白板时保留旁车。

| 函数 | 用途 |
|---|---|
| `pathKey` / `isPathInside` | 统一正斜杠、去尾斜杠、大小写折叠；判断包含关系 |
| `registeredVaultPaths()` | **只返回 `vault_paths` 笔记库**；防御性剔除当前日记根及其子树 |
| `findOwningVault(filePath)` | 在「笔记库 ∪ 日记根」中找最长前缀的拥有者；不在任何根内返回 `null` |
| `findOwningNoteVault(filePath)` | 先按 union 解析，再要求 owner 在笔记库注册表中 |
| `requireNoteVaultRoot(vaultPath)` | 笔记收藏集与库级 IPC 必须精确指向笔记库根 |
| `whiteboardsRoot()` | `whiteboards:root` 返回独立白板根。列表、创建和收藏集校验根，文件访问由 `findOwningVault(file, true)` 和 `assertCanvasFile` 限制。 |
| `requireDiaryVaultRoot` / `requireDiaryReady` | 日记 IPC 统一使用当前数据根布局中的 Diary，并检查私密状态 |
| `requireDiaryReady(vaultPath)` | 在上一行基础上再要求已解锁（读写/附件/回收站） |
| `exclusionRoots(excludeSelf?)` | 扫描和监听排除日记根 |
| `normalizeVaultPath` | 日记路径比较的规范化 |

规则：

- 读取、保存、附件、协议访问、白板读写都必须先解析拥有者；笔记库级操作再用 `findOwningNoteVault` / `requireNoteVaultRoot` 排除日记根。
- Windows/macOS 大小写不敏感；只改大小写的重命名不能走「已存在」后缀逻辑。
- 普通库禁止私密标记，遍历仍跳过含标记的子目录。
- 日记根即使 marker 瞬时缺失也加入扫描排除；`vault-file` 按解析后的 `target` 反推 owner，禁止父库请求越过排除根读取嵌套日记附件。

## 日记私密访问

`electron/diaryAccess.ts` 固定操作 Diary，密码 IPC 不接收根。加密实现见 `electron/privateVault.ts`；状态 UI：`src/lib/vaultLock.tsx`、`src/components/vault/*`。

- **标记文件**：仅 Diary/.vault-meta/private.json 记录日记加密信息。
- **文件格式**：`PVD1 | version | nonce | tag | ciphertext`；AES-256-GCM；文件名保持明文。
- **密钥**：密码经 scrypt 包裹 DEK，可选[恢复密钥](growth-diary.md#日记密码与恢复)。
- **会话**：解锁后 DEK 只在主进程内存；空闲计时器到期、锁屏、休眠、退出都会清零；密文图片禁止进入 Chromium 磁盘缓存（`cache-control: no-store`）。
- **初始化**：仅空 Diary 允许设置密码。修改密码只重新包裹 DEK，不改写日记文件。
- 日记不进 Catalog、笔记索引或公共搜索。
- IPC 事件为 `diary:privacy-changed`、`diary:locked`、`diary:unlocked`。锁定关闭日记标签。

## 日记存储（专用私密根）

日记仓库不是笔记库：它不在 `vault_paths`，不建 SQLite 索引，不出现在资料库/工作区仓库列表。主进程只在路径根层面把它并入 union。

- **配置**：Diary 由当前数据根定位，禁止修改路径。
- **守卫**：仅日记根可初始化密码，对“目录非空但无 marker”的日记根抛 `DIARY_KEY_MISSING`；`vault:create-note` / `rename-note` / 库级列表/搜索拒绝日记根；`read-note`/`save-note`/附件/删除/回收站对日记 owner 先 `requireDiaryReady`。
- **状态 IPC**：`diary:vault-state` 返回 `DiaryVaultState` 并按需懒启动 watcher；`looksEncrypted` 在缺少标记时检查目录是否非空，用于避免对丢失 marker 的密文目录重新建密钥。
- **watcher**：日记 watcher 不加入 `watchedVaults` 的 focus 重扫循环；`rescanAndNotify` 对日记根只发日记刷新事件，绝不扫描。递归 watcher 事件按解析路径过滤排除根；Linux 逐目录 fallback 跳过排除根与私有目录。
- **索引清理**：`purgeNotesInsidePath(root)` 用归一化路径前缀删除所有归属行，弥补 `purgeVaultNotes` 只按 `vault_path` 删除、父库 `ON CONFLICT(path)` 改写归属的漏洞。

- `growth:create-domain` 接收名称和可选颜色，`growth:update-domain` 接收 ID 和 `GrowthDomainPatch`，只允许修改名称和颜色。
- `growth:update-challenge` 和 `growth:update-artifact` 的补丁可携带 `expected`。详情保存传入该段开始编辑时的文本，SQLite 同步写入前按 LF 对比，冲突返回 `GROWTH_TEXT_CONFLICT`，不修改记录。
- **积分动态**：`growth:rank-activity` 校验赛季、来源、页码与明细日期，由 SQLite 聚合日期与任务，分页后再取标题。返回的 `timeline` 按整季每日总分计算晋级日期，流水总分与赛季不符时为空。日记分只查已计分日期，日志不随 `growth:state` 全量返回。
- **赛季积分**：启动、本地零点、恢复、读取 `growth:state` 时同步，跨日和恢复经 `growth:calendar-changed` 通知刷新。锁库只用活动元数据计当季分，断开或锁定时推迟历史冻结。解锁后按日期和文件修改时间核对未入账日记，过季补写不加分。

## 安卓同步

`electron/mobileSync.ts` 默认关闭。HTTPS 46437 允许同子网和可选的跨私网 IPv4 连接。手机校验证书指纹，兑换一次性邀请才替换单机授权。关窗按序号作废邀请。私钥用 `safeStorage`，令牌摘要绑定数据集。见[配套应用](../../android/README.md)。

- `GET /v1/sync` 校验数据集。内存只记最近一轮的时间、本机 IP 和异常类别。`electron/mobileGrowth.ts` 分组分页传养成与全部任务，按摘要补拉。作品图范围参与缓存键，仅提供清单内的受管 ID。日记独立传输。
- 任务复用桌面事务和操作回执。编辑检查改动字段，能力与挑战成对校验，失效或冲突返回 409。删除检查整条版本。成功后通知 `GrowthView`。
- 解锁后 `GET /v2/diary` 只返回电脑当天的 Markdown 源码、独立照片、块摘要、图片映射、星标和名称。支持条件请求，轮询不续期。图片只允许读取当天引用。带日期的 PUT 支持跨日补交，跨日回执不含正文。冲突确认后仅追加改动的块和新照片。
- 日记入口沿用路径拥有者与解锁检查。手机提交和桌面编辑器保存共用按文件排序的写入队列及正文版本检查。手机回执与冲突时的 PC 草稿加密存于 `.vault-meta/mobile-sync/`，正文只在照片全部落盘后更新。重新打开日记时可从提示中复制 PC 草稿。

## PDF 库

- `PdfRepo`（`electron/pdfRepo.ts`）管理 布局中的固定 PDF 库、watcher 和定时器；`main.ts` 负责 IPC、窗口事件和协议。仅首次创建主窗口后启用扫描。
- 监听与扫描绑定激活会话。切库或退出取消旧请求，过期结果不得清封面、发通知或重挂监听。每次激活只跑一轮，变化合并补扫，手动重扫刷新监听覆盖。
- 仅扫描非隐藏 `.pdf`，失败保留旧索引。应用内删除使旧快照失效。`pdf:updated` 有差量则合并，否则重读。`pdf:rescan` 返回 complete，不清收藏集。
- `pdf_index` 从 Catalog 读取路径、标题、大小和时间，按数字 ID 关联页数与封面。主进程通过数据根解析运行期路径。
- 封面文件在 `userData/pdf-covers/<datasetId>/<id>-<version>.jpg`；自定义封面存入 PDFs/covers，用 `nativeImage` 缩放后写 JPEG；重置只改 DB 标记。
- 删除 PDF 时先 `shell.trashItem`，成功后删行与封面文件；逐项返回结果，不因单个失败中断整批。
- PDF 预览先经 `objects:follow-link` 核验身份，再匹配当前库文档。

## 自定义协议

| 协议 | 用途 | 安全 |
|---|---|---|
| `vault-file` | Markdown 图片/媒体 | 只服务 union 根；媒体扩展名白名单；解析顺序 note-relative → vault 根 → basename 扫描；按最终 `target` 反推 owner 并要求与请求 vault 一致；日记需解锁且 `no-store` |
| `pdf-doc` | PDF 流式读取 | 只服务 `pdf_index` 中且位于当前库内的行；支持 HTTP Range；CORS |
| `pdf-cover` | PDF 封面 | 只服务 `pdf_index` 行与 `userData/pdf-covers` 下的文件 和 PDFs/covers；no-store |
| `pdf-asset` | pdf.js 的 cmaps / standard fonts / wasm | 从打包的 `pdfjs-dist` 读取；kind 白名单 + `basename` 校验防穿越 |
| `growth-cover` | 养成封面 / 作品画廊 | 只服务 `Growth/attachments` 下由主进程生成的文件名；`basename` 白名单 + 禁止 `..`；仅图片 MIME |

## 窗口与原生状态

- 窗口位置/大小/最大化写入 settings `window_bounds`；启动时若保存坐标已不在任何显示器可见区域则忽略坐标。
- `app:set-color-mode` 同步 `nativeTheme.themeSource` 与窗口背景色，避免启动/重绘闪白。
- Windows 使用无边框窗口；渲染层自绘标题栏与窗口按钮。
- 隐藏到托盘的主窗口保留渲染进程，靠 Chromium 的 `backgroundThrottling` 节流；应用没有自建轮询定时器。

## 托盘、关闭行为与开机启动

- 设置 `close_behavior`：`quit`（默认）关窗即退出；`tray` 关窗只隐藏主窗口（`close` 处理器 `preventDefault` + `hide()`），渲染进程保留换取秒开。托盘创建失败时 `close` 不拦截，退化为退出。
- 真正关闭窗口时，待保存的工作区标签通过 `beforeunload` 暂停关闭。主进程收到 `will-prevent-unload` 后用 `window:prepare-close` 请求保存，只有原主窗口发回 `window:finish-close` 且同意才继续原关窗或退出操作。取消退出不关闭移动同步；隐藏到托盘不触发保存确认。
- 托盘按需创建（`syncTray`）：`close_behavior === "tray"`、本次以 `--hidden` 启动、或开启了 `auto_launch` + `auto_launch_hidden` 时存在；`will-quit` 销毁。Windows/Linux 左键切换主窗口，macOS 点击弹菜单。
- Windows 右键和 macOS 点击按需创建透明托盘窗（tray.html / src/tray.tsx），复用右键菜单样式、MenuRows、应用主题和语言。按点击位置所在屏幕的工作区定位，失焦、Esc 或执行操作后销毁。今日任务进度沿用日记的 tasksOnDate，只向托盘传已完成数与总数。
- 显示主窗口和退出直接由主进程处理。新建任务、今日日记（养成「手帐」）、设置等工作区恢复并订阅后再发送 tray:destination。Linux 和自定义菜单加载失败时用原生五项菜单，数据目录初始化前仅提供显示和退出。原生文案按系统语言选择。
- 全局快捷键由 `applyGlobalShortcuts` 统一注册（`GLOBAL_SHORTCUT_ACTIONS`）：`showMain` 调 `revealMainWindow()`（无主窗口时按需创建）。注册结果经 `shortcuts:get-global-status` 给设置页做「注册失败」提示；`shortcuts` 设置变化时整体重新注册。
- 开机启动：`applyAutoLaunch` 调 `app.setLoginItemSettings`；只在 `app.isPackaged` 时写系统启动项（开发模式会注册 electron.exe），每次启动自愈路径/参数。`auto_launch_hidden` 仅在 Windows 生效，通过登录项 `args: ["--hidden"]` 传入。应用名是 `island`，Windows 登录项键名随之是 `island`。
- `--hidden` 启动不创建主窗口。主进程按登记同步笔记 watcher，PDF 在主窗口创建后扫描。
- `window-all-closed` 只在「没有托盘且不是隐藏启动」时退出：关闭托盘菜单不影响后台驻留。
- 「关闭即退出」优先于托盘存在：主窗口 `closed` 且 `close_behavior === "quit"` 时直接 `app.quit()`（macOS 保持关窗不退出）。`powerMonitor` 的 `shutdown`、窗口 `query-session-end` / `session-end` 会先置 `isQuitting`，避免关机被托盘逻辑拦住。
- 单实例：仅打包版 `app.requestSingleInstanceLock()`；第二实例带 `--hidden` 忽略，否则 `revealMainWindow()`。开发模式跳过，避免 `electron:dev` 与已安装版抢锁。
- 渲染层用 `app:get-launch-state` 拿 `packaged` / `loginItemSupported` / `hiddenStartSupported`，据此禁用设置行并提示。

## 改动地图

| 要改什么 | 先看 |
|---|---|
| 新增 IPC 通道 / handler | [recipes](../guides/recipes.md) 的「新增 IPC」；`registerIpcHandlers` |
| 改扫描/标签提取 | `Catalog.scan`、`library/files.ts`、`library/noteIndex.ts` |
| watcher 行为/节流 | `watchVault`、`scheduleVaultScan`、`rescanAndNotify` |
| 路径权限 | `findOwningVault`、`findOwningNoteVault`、`requireNoteVaultRoot`、`electron/paths.ts` |
| 日记权限 | `electron/diaryAccess.ts`、`privateVault.ts`、`src/lib/vaultLock.tsx` |
| 日记存储 | `configuredDiaryVaultPath`、`exclusionRoots`、`applyDiaryVaultSetting`、`reconcileDiaryVaultRegistry`、`diary:vault-state` |
| PDF 索引/封面 | `electron/pdfRepo.ts`、`registerCoverProtocol` |
| 协议/媒体 | `registerAssetProtocol`、`registerPdfProtocol`、`registerPdfjsAssetProtocol` |
| 窗口状态/主题 | `createWindow`、`applyNativeColorMode` |
| 托盘/关闭行为/开机启动 | `syncTray`、`applyAutoLaunch`、`revealMainWindow`、`pdfRepo.restore()`；[设置参考](../reference/settings.md) |

## 验证

- 自动：`npm run verify`（类型 + 文档契约）。
- 手测：新增/移除笔记库后列表与 watcher 是否更新；重命名/外部修改笔记；日记解锁/锁定/重启；PDF 扫描、封面、嵌入；图片在阅读/编辑模式的显示；窗口关闭重启后的位置与分屏恢复。
- 日记锁定、标记缺失和跨库访问都应阻止读取正文与图片。

## 可迁移对象链接

`objects:copy-link` 先根据当前公开范围解析本机身份，再按需写入根目录 `.vault-meta/object-links.json` v1。随机根 ID 与文件 ID 只用于可迁移 URI。每项保存本机引用、相对路径及 SHA-256，保留原始文件格式。`workspace_v3` 首次持久化公开文件标签时复用 `objectUri` 签发链接，恢复时跟随链接并缓存 URI，普通索引不计算摘要。素材导入跳过对象旁车，整根复制保留。单根笔记和白板均在同目录写临时文件并原子替换，分别用 note-identities.json 和 whiteboard-identities.json 延续本机身份。应用内新建、改名、保存或签发时，若路径被新对象占用，旧条目标记 displaced，禁止在另一设备按原位置重绑。旧旁车有多条同类、同路径、同摘要的有效候选时，跨根跟随拒绝猜测。多个已登记根携带同一 ID 时拒绝解析。生成新链接需可写，计算摘要会读取整个目标文件。

`objects:follow-link` 只接受当前允许的根，路径仍经过对象解析器校验。同根按物理身份寻找，原地替换不按同名回退。整根迁移时要求相对路径与内容摘要一致，成功后重新绑定。已链接笔记、白板在应用内改名或保存前检查是否首次迁入，完成后更新映射。旁车失效不阻塞原文件保存，迁移前应重新复制链接确认可用。换机复制库时务必包含元数据目录，原机与新机并行编辑的映射不自动合并。

## 全局搜索

`vault:search-files` 接收搜索词、正文开关、仅标题开关和可选的笔记库 ID。指定 ID 只能缩小已注册普通库的查询范围。主进程从已注册普通笔记库生成范围，排除日记，返回前再次检查。`electron/fileSearch.ts` 按需启动独立入口 `searchWorker.js`，串行处理查询，合并过期排队请求，空闲 15 秒释放。Worker 只读打开现有 SQLite，标题阶段读取笔记标题、路径与白板目录文件名，正文阶段复用 LIKE 转义和摘要逻辑。无新增索引，不解析白板 JSON。

## 资料库异常检查
### 资料库命令回执回归

在开发数据根上完成以下手测，确认命令已经提交后 renderer 丢失响应的场景不会重复执行。

1. 打开一个已完成扫描的笔记库，创建一个收藏集或移动一篇笔记。
2. 在 `library:command` 返回前关闭主窗口，保留应用进程完全退出。
3. 重新启动并重复发送原来的 `operationId`、`datasetId`、`input_fingerprint` 和旧 `session`。
4. 预期结果是返回原始 `CatalogResult`，收藏集或成员只改变一次。
5. 使用同一个 `operationId` 修改任意参数，预期返回 `conflict`。
6. 使用没有回执的新 `operationId` 搭配旧 `session`，预期返回 `denied`。

`library:recheck` 重新扫描指定资料库并刷新摘要，异常页按来源分页读取 `library:inspect` 和 `library:list`。`library:command` 统一处理移除缺失资源、重新关联和组织移动，命令带数据集、会话、组织修订、资源修订与 operationId。已完成 operation 的回执跨重启保留，精确匹配的重试先回放回执，未命中的新命令仍要求当前会话。`Catalog.recover` 在启动扫描前处理 prepared，歧义结果保存为 needsReview 并限制目标。目录核对与业务写入通过世代隔离。笔记、白板及 PDF 派生结果按会话、身份、内容修订和文件时间校验，媒体库独立复查。

`library:feedback` 接收渲染层读取时取得的读取戳与 `invalid` / `unsupported` / `unreadable` / `null`，读取戳须匹配当前会话、资源修订、根身份与文件时间，否则忽略。反馈只改写这三类异常，读取成功传 `null` 清除；不改变资源可用性，也不授予文件操作权限。扫描只清除 `unreadable`，`invalid` 与 `unsupported` 保留到实际读取确认恢复。
