# 项目记忆

> 核对：2026-12-25

## 1. 当前状态

- 资料库 v5 代码已完成，旧组织兼容层已移除；DDL 删除 `library_pins` / `legacy_id` / `library_legacy`。v4→v5 仅由本机一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 升级（需完全退出应用后按数据根执行），运行版不含迁移器。

- v4.0.0（数据格式 v5），白板 v3，本机数据根已完成 v4→v5 迁移，UI 待手验。
- 渲染层仅用 `window.desktop`。模型 `src/shared/models.ts`，DB 映射 `electron/database.ts`。
- Markdown 落盘，markdown-it 阅读、CodeMirror 6 编辑、BlockSession 管块，frontmatter 只读。
- 笔记/PDF/图库/白板共用 `GroupNavRow`、`LibraryBranch` 收藏集交互，唯一归属。
- 仅能力手评 C–SSS。
- [日记](../architecture/growth-diary.md)独立加密，按日期存 Markdown，不进资料库或 SQLite。锁定只读活动摘要。
- 工作区过滤失效文件。主根分环境整根备份，图库另备。

## 2. 活约束 / 硬坑

- Electron 升级或重装依赖后 `npm run rebuild`。
- Vite 5173 + `strictPort`，换端口白屏。
- 浮层 max-height 取锚定侧余量。
- 路径用 `pathKey`/`normalizePath`，Win/macOS 忽略大小写。
- 笔记存真实 mtime 防重扫。
- 冷启回日历，托盘重建传 `?restore-workspace=1`。
- 仅托盘驻留时关菜单不退出。
- 打包版才写 `app.setLoginItemSettings`，托盘用 `public/icon-16.png`。
- React Flow 内联 `visibility`，白板标签用 `display:none`。
- 区分侧栏与画布的 `CanvasGroup`。
- 块编辑走 `BlockSession`/container spec，子编辑器直聚焦破坏选区恢复。
- `LibraryRef` 仅 `note`/`canvas` 可读 `vaultPath`。
- 新来源复用分组/弹窗/拖拽。
- `npm run docs` 生成参考。设置元数据禁行注释。
- 发布核对 `release/latest.yml` 和安装包名。

## 3. 最近决策

- **D-334** 资料库 v5：移除旧组织兼容层（`note-collections:load` / `pdf-collections:load` / `canvas-groups:load` / `library:members` / `library:organize`、`organization.ts` 投影、`organizationEditor`、旁车检查与 `dedupe*`），渲染层统一经 `library:summary/list/command`（`useCatalogOrganization`）；DDL 删除 `library_pins`、`legacy_id`、`library_legacy`；v4→v5 只由本机一次性脚本 `scripts/dev/migrate-v4-v5.mjs` 执行，不写通用升级框架。

- **D-333** v4.0.0 发布：资料库 v5 作为破坏性数据格式升级，公告说明四库统一、异常维护与 v5 数据格式；本机数据根已完成 v4→v5 一次性迁移，旧版兼容接口已清理。

- **D-332** 四库菜单与视觉一致性（M5/M6）：右键菜单统一「导航、组织、属性、危险操作」，图库非异常项不再挂维护项，移除图库菜单与 PDF 标签工具栏的重复「在文件夹中显示」（属性面板统一提供）；回收站文案统一「移入系统回收站 / 可从回收站恢复」，收藏集、分组、失效记录统一「仅移除归属」；`SectionHeading` 对齐 `SectionCard` 44px 标题基线（展示字体、计数、前置折叠按钮、截断 + tooltip），PDF/白板/图库/笔记分组标题与卡片标题、元信息、内边距节奏统一。
- **D-331** 四库交互一致性（M3/M4）：空搜索统一 `global.empty` + `library.clearSearch`，搜索刷新保留旧结果（`useCatalogRows.loading` 仅首载，`refreshing` 表后台刷新）；排序方向取自然序、偏好经 `useSortPreference` 按库 + 收藏集记忆；筛选/搜索期间禁用改归属拖拽；白板文件走统一拖拽浮层，分组整块接收拖放，取消清理浮层；卡片/行统一 Enter/Space 且忽略连按；焦点环与拖放高亮共用 `SelectionCheck.tsx` 常量。
- **D-330** 异步列表缓存统一 `useCachedQuery`：按查询键缓存、按范围保留最后一次结果；筛选 / 分页 / 切来源先显示旧数据后台校验，仅首次加载显示骨架；筛选变化不重挂载视图。
- 白板与 PDF 资料库统一为收藏集到内容区分组的两级结构，移除所有资料库置顶入口与写入能力，启动时清理旧资料库置顶记录。
- 四类资料库统一首载骨架、已加载空态、刷新保留旧数据和失败重试语义；收藏集是一级导航，收藏集内分组与未分组是二级内容区。
- **D-329** 异常文件页改版：左来源栏 + 右分组结果（总览每来源前 5 条，靠侧栏下钻），修复弹窗以文件为中心，图库异常并入同一页面，原因筛选多选下拉（`SelectButton multiple`，IPC reason 改数组），多选限当前来源；入口仍仅在有异常时出现。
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
- **D-318** 图库按项排障，设置全库核验。
- **D-317** 图库选择分页与跳月。
- **D-316** 顺播、单项循环、封面。
- **D-315** 原件回收与缺失清理分开确认。
- **D-314** 音视频共用播放器。
- **D-312–313** PDF/图库共享浏览、定向导入。
- **D-311** 资源/任务内嵌关系。
- **D-310** 浮层与内容分级叠色。
- **D-309** 查看器全屏、菜单、旋转、视频预览与加速。
- **D-308** 图库四档缩放，按需高清。
- **D-306–307** 文件属性，图库 v3 真实文件名、按月跳页。
- **D-301–305** 媒体共享弹窗/悬浮栏，记忆布局。
- **D-299–300** ISGL 单层收藏集，空态直连，右键编辑，设置核验。
- 更早决策见 [有效索引](decisions-index.md) 与 [归档](decisions-archive.md)。

## 4. 历史决策
- 查[索引](decisions-index.md)，只搜[归档](decisions-archive.md)。

## 5. 进行中 / 待办
- 待评估编辑器与白板冒烟测试的 esbuild 依赖。

## 6. 更新协议
- 按[矩阵](../index.md#维护矩阵)更新，发布核对日期，新坑留索引。
