# 单一数据目录 · 阶段 0 基线

基于 v2.4.1 当前工作树。以下是合成旧库的输入清单和预期值，供阶段 2–4 生成副本和比较。未访问真实库，未把个人文件、密文、凭据或本机绝对路径放进仓库。此清单不表示迁移已经执行。

## 旧版入口与归属

以 [设置注册表](../reference/settings.md)、[动态设置键](../architecture/data-model.md#settings-中的非注册表键)、[IPC 全表](../reference/ipc.md)、[表字段](../reference/database.md) 为逐项索引。阶段 0 的旧契约不含新增的 data-root:startup 和 root_identity。

| 域 | 入口与持久化 | 盘点与比较 |
|---|---|---|
| 笔记 | vault:*、note-collections:*、vault-file 协议，notes.vault_path/path，vault_paths[].path/name/icon/private，default_notes_dir、last_vault_path、last_coll_* | 保留库顺序、名称、图标和相对树。attachments_dir、image_path_style 与正文按语法核对。检查 .vault-meta 下 collections.json、private.json 和 object-links.json |
| 日记 | diary:*、vault:* 私密读写、手机，growth_diary_vault，userData/diary-activity.json | 从父库剔除整个子树。核对 private.json、diary-marks.json、mobile-sync/、年份文件和附件密文。锁定时不读正文 |
| 白板 | whiteboards:root、canvas:*、canvas-groups:*，whiteboards-root.txt 或 Documents/Island/Whiteboards，旧 canvas_dir | 检查库内旧 JSON 的 kind、notePath 和对象 URI。保留 whiteboard-collections.json、object-links.json、置顶与折叠 |
| PDF | pdf:*、pdf-collections:*、pdf-doc 和 pdf-cover 协议，pdf_repo_path、last_pdf_coll_*，pdf_documents.repo_path/path/rel_path/cover_path | 比较 id、页数、时间、cover_custom、pdf-covers/、pdf-collections.json 和 object-links.json。pdf-asset 属程序资源 |
| 养成与关系 | growth:*、objects:*、growth-cover 协议，growth-covers/、growth-backups/、growth_media.file | 比较业务表行数、UID 集、整数外键、媒体归属及 object_relations 左右 URI。保留 mobile_task_receipts，独立统计派生边与失效边 |
| 偏好 | settings:*、workspace_v2/v1、note_tabs_*、pdf_tabs_*、localStorage.ui_lang | 动态键后缀也含路径。核对标签 ID、激活项、分屏、LibraryRef。未知键单列。保留主题、快捷键与其他用户偏好 |
| 本机 | window:*、mobile-sync:*、window_bounds、browser_path、auto_launch、auto_launch_hidden、mobile_sync_enabled、mobile_sync_device、mobile-sync-identity | 设备状态与配对权限排除。缓存可重建。旧 userData/app.db 连同已提交 WAL 通过 SQLite 在线备份取一致快照 |

## 样本清单与确定性预期

各行按独立断言核对。N、P、D、B、F、G 可组合，X 单独用于故障注入。路径相对各自样本根，未列入正文数的旁车、未知文件与 Git 文件也必须登记。

| 样本 | 旧位置与文件 | 迁移前基线 |
|---|---|---|
| N 普通库 | School/Net/TCP.md、School/Index.md、School/assets/a.png，attachments_dir=assets | 2 篇可检索，1 张被 TCP 引用的图。收藏集 C1 名为网络，根成员 Index，组 G1 成员 Net/TCP，顺序不变 |
| P 嵌套私密库 | School/Private/Secret.md、attachments/p.png、.vault-meta/private.json | 1 篇密文、1 张密图，父库新增索引 0。拒绝解密或删标记均阻断转换 |
| D 嵌套日记 | School/Diary/2026/2026-01-02.md、attachments/d.jpg、私密标记、星标、1 条手机回执 | 1 篇、1 照片、1 星标、1 回执，活动汇总 12 字。公共索引与关系均为 0，密文逐字节保留 |
| B 两代白板 | School/boards/Map.json 含旧 notePath，旁有 unrelated.json；全局 Map.json 含 PDF 引用 | 2 块同名板，普通 JSON 1 个原样留库。全局板分类 W1，置顶且组折叠。重名须产生显式映射 |
| F 文献 | Papers/A.pdf、Papers/sub/B.pdf，行 ID 7、9，页数 3、8 | 收藏集 F1 顺序 sub/B、A；7 自定义封面 1 张，9 自动封面可丢弃。移除 7 的封面须报错 |
| G 独立 Git | Repo/.git/、.gitignore、ComputerScience/A.md、GameDeveloping/B.md、Life/local.md | 2 个已登记子库各 1 篇，Life 忽略且未获授权，不复制父树。另测整库注册与外置 gitdir 阻断 |
| X 缺盘 | 指向不存在盘符的库与 PDF 行，另保留原索引各 1 条 | 2 个失联根，删除数 0。新根指针失联时不创建 DB、不改指针、不启动清理 |

**关系对照**　N 的 Index 正文指向 TCP，B 的旧板指向 TCP，全局板指向 A.pdf，派生有效边 3 条。作品 11 手动关联 TCP，任务 12 手动关联作品 11，另存一条任务到已删除笔记的旧 URI。手动边总数 3，有效 2，原失效 1。比较两端完整 URI 集与文件 rootId、条目 id、记录 uid，禁止按标题匹配。

**媒体对照**　作品 11 引用 a.webp、b.webp，顺序 0、1，首图封面，第二张有裁剪。作品 13 也引用 b.webp，旧赛季 14 引用 c.webp。growth_media 共 4 行，3 个被引用文件，另留 orphan.webp 和 1 份历史备份。按 owner_type、owner_id、file、sort_order、is_cover、transform 比较。旧初始化会删赛季行，取基线必须在初始化之前。

**真实副本取值**　阶段 4 对每个来源记录规范化路径、类型、大小、mtime 和内容摘要，按最深根计数；另存旁车原文摘要、收藏集图标颜色及顺序、UID 与边集合。只在本机受限目录存明细。对改写项保留前后摘要及转换理由，失败、无法归属和缺盘单列。不得用上述合成数字替代真实测量。
