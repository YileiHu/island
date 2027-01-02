package com.island.companion

import android.content.res.Configuration
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import org.json.JSONObject

private val SampleTasks = listOf(
    TaskRow("pc:1", "整理项目笔记", false, "overdue", "preview", end = "2026-12-09"),
    TaskRow("pc:2", "确认手机端首页的布局", false, "today", "preview", start = "2026-12-10",
        notes = "检查小屏和横屏下的显示", capability = "交互设计", challenge = "完成第一版手机原型",
        uid = "830013d0-2b7d-4e7a-9885-0c8aae6f4435", capabilityId = 1L, challengeId = 1L),
    TaskRow("pc:3", "给今天的日记选一张照片", false, "today", "preview", start = "2026-12-10"),
    TaskRow("pc:4", "约周末去看展", false, "undated", "preview", pending = true),
    TaskRow("pc:5", "更新阅读清单", true, "completed", "preview")
)

private fun TaskRow.withInput(input: TaskInput): TaskRow {
    val row = copy(title = input.title, start = input.scheduledDate, end = input.dueDate, notes = input.notes,
        pending = true, capabilityId = input.capability?.id, capability = input.capability?.label,
        challengeId = input.challenge?.id, challenge = input.challenge?.label)
    return row.copy(group = if (row.completed) "completed" else row.activeGroup(SampleDiary.date))
}

private val SampleDiary = Draft(
    date = "2026-12-10", vault = null, revision = null,
    blocks = listOf(
        DiaryBlock("markdown", "上午改了[[island://artifact/830013d0-2b7d-4e7a-9885-0c8aae6f4434?v=1]]。\n\n" +
            "> [!tip]+ **湖边**的光\n> 日落前的 ==十分钟== 最适合拍照。\n>\n> ![[lake.jpg]]", source = 0),
        DiaryBlock("photo", photo = "preview", source = 1),
        DiaryBlock("markdown", "明天再把还没写完的那一页补上。", source = 2)
    ),
    photos = mapOf("lake.jpg" to "lake"), starred = true, name = "湖边散步"
)

private const val SampleGrowth = """
{
    "seasons": [
        {"id":1,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4430","title":"把想法做成原型","startDate":"2026-10-01","endDate":"2026-12-31",
         "rank":{"tier":"bronze","total":55,"stars":0,"challengePoints":50,"diaryPoints":5,"taskPoints":0,"reviewPoints":0}},
        {"id":2,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4436","title":"观察与记录","startDate":"2026-07-01","endDate":"2026-09-30","outcome":"坚持完成了每周的观察笔记。"}
    ],
    "rankEvents":[{"seasonId":1,"day":"2026-12-03","source":"challenge","title":"完成三次访谈","points":50}],
    "diaryDays":[{"seasonId":1,"day":"2026-12-02","source":"diary","points":5}],
    "domains":[{"id":1,"name":"设计","theme":"blue"}],
    "capabilities":[{"id":1,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4431","name":"交互设计","domainId":1,"level":3,"targetLevel":4,"evidenceCount":1,
        "insights":[{"date":"2026-12-05","body":"先观察用户如何完成任务。"}]}],
    "evidence":[{"capabilityId":1,"title":"原型评审","kind":"feedback","happenedOn":"2026-12-08"}],
    "snapshots":[{"capabilityId":1,"level":3,"takenAt":"2026-12-09 09:12:00"}],
    "challenges":[
        {"id":1,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4432","seasonId":1,"capabilityId":1,"capabilityName":"交互设计","title":"完成第一版手机原型","difficultyLevel":4,"status":"open",
         "description":"## 目标\n用 **一只手** 完成记录。","body":"- [x] 画首页\n- [ ] 找三位同学试用"},
        {"id":2,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4433","seasonId":1,"title":"完成三次访谈","difficultyLevel":3,"status":"passed","resolvedOn":"2026-12-03"}
    ],
    "artifacts":[{"id":1,"uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4434","capabilityId":1,"challengeId":1,"title":"首页草图","kind":"doc",
        "createdOn":"2026-12-01","images":["sketch","cover"],"cover":"cover",
        "note":"第 1 版 * 草图","body":"来自 [[island://challenge/830013d0-2b7d-4e7a-9885-0c8aae6f4432?v=1|试做原型]]。\n\n> [!summary]- 两次调整\n> 1. 合并操作入口\n> 2. 调整标题层级"}],
    "relations":[{"left":{"kind":"task","uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4435"},"right":{"kind":"artifact","uid":"830013d0-2b7d-4e7a-9885-0c8aae6f4434"}}]
}
"""

@Composable
private fun SampleIsland(
    dark: Boolean,
    page: IslandPage = IslandPage.TASKS,
    desktopAddress: String? = "192.168.1.24",
    empty: Boolean = false,
    syncing: Boolean = false,
    initialTheme: String = DEFAULT_THEME_ID
) {
    var rows by remember { mutableStateOf(if (empty) emptyList() else SampleTasks) }
    var drafts by remember { mutableStateOf(if (empty) emptyList() else listOf(SampleDiary)) }
    var nextTask by remember { mutableIntStateOf(0) }
    var themeMode by remember { mutableStateOf(if (dark) ThemeMode.DARK else ThemeMode.LIGHT) }
    var themeId by remember { mutableStateOf(initialTheme) }
    val sample = remember(desktopAddress, empty) {
        if (desktopAddress == null) null else JSONObject(if (empty) "{}" else SampleGrowth)
    }
    IslandTheme(dark = themeMode.isDark(dark), palette = islandPalette(themeId)) {
        IslandScreen(
            state = IslandUiState(
                today = SampleDiary.date,
                desktopAddress = desktopAddress,
                tasksLoaded = desktopAddress != null,
                taskOptions = remember(sample) { TaskOptions.from(sample, SampleDiary.date) },
                growth = sample,
                taskRows = rows,
                diary = drafts.firstOrNull(),
                pendingCount = rows.count { it.pending },
                lastSyncedAt = desktopAddress?.let { 1796889600000L },
                progress = if (syncing) 9 to 16 else null,
                stage = if (syncing) SyncStage.IMAGES else SyncStage.CONNECT,
                themeMode = themeMode,
                themeId = themeId,
                sync = when {
                    desktopAddress == null -> SyncStatus.IDLE
                    syncing -> SyncStatus.WORKING
                    empty -> SyncStatus.WAITING
                    else -> SyncStatus.DONE
                }
            ),
            actions = IslandActions(
                setThemeMode = { themeMode = it },
                setThemeId = { themeId = it },
                addTask = { input ->
                    rows = rows + TaskRow("preview:${nextTask++}", input.title, false, "undated").withInput(input)
                },
                editTask = { target, input ->
                    rows = rows.map { row -> if (row.key == target.key) row.withInput(input) else row }
                },
                changeTask = { target, action ->
                    rows = rows.mapNotNull { row ->
                        if (row.key != target.key) row else when (action) {
                            TaskAction.RENAME -> row
                            TaskAction.COMPLETE -> row.copy(completed = !row.completed,
                                group = if (row.completed) row.activeGroup(SampleDiary.date) else "completed", pending = true)
                            TaskAction.DELETE -> null
                        }
                    }
                },
                persistDiary = { draft, editing ->
                    val updated = if (editing) draft else draft.copy(revision = "preview", edited = false, pending = false)
                    drafts = drafts.filterNot { it.date == draft.date } + updated
                }
            ),
            photoPicker = { onPhoto -> { onPhoto(DiaryBlock("photo", photo = "preview")) } },
            photo = { _, modifier -> Box(modifier) { SamplePhoto() } },
            growthPhoto = { _, description, modifier, _ -> Box(modifier) { SamplePhoto(description) } },
            initialPage = page
        )
    }
}

@Composable
private fun SamplePhoto(description: String = stringResource(R.string.photo)) {
    Surface(
        Modifier.fillMaxWidth().height(144.dp),
        shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.surfaceContainer
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(IslandIcons.ImagePlus, description, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Preview(name = "任务 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun TasksLight() = SampleIsland(dark = false)

@Preview(name = "任务 · 深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun TasksDark() = SampleIsland(dark = true)

@Preview(name = "任务表单 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN")
@Preview(name = "任务表单 · 双列窄屏", widthDp = 360, heightDp = 720, locale = "zh-rCN")
@Preview(name = "任务表单 · 深色窄屏大字", widthDp = 340, heightDp = 720, fontScale = 1.3f,
    locale = "en", uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TaskForm() {
    val today = SampleDiary.date
    IslandTheme(dark = isSystemInDarkTheme()) {
        TaskDialog(
            today, SampleTasks[1].copy(end = "2026-12-18"), remember { TaskOptions.from(JSONObject(SampleGrowth), today) },
            onDismiss = {}, onSave = {}
        )
    }
}

@Preview(name = "日记 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun DiaryLight() = SampleIsland(dark = false, page = IslandPage.DIARY)

@Preview(name = "日记 · 深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun DiaryDark() = SampleIsland(dark = true, page = IslandPage.DIARY)

@Preview(name = "养成 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun GrowthLight() = SampleIsland(dark = false, page = IslandPage.GROWTH)

@Preview(name = "养成 · 深色窄屏", widthDp = 340, heightDp = 720, locale = "en", showBackground = true)
@Composable
private fun GrowthDark() = SampleIsland(dark = true, page = IslandPage.GROWTH)

@Preview(name = "Markdown · 浅色", widthDp = 390, locale = "zh-rCN")
@Preview(name = "Markdown · 深色大字", widthDp = 320, fontScale = 1.3f,
    locale = "en", uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun ReadingSample() {
    val source = """
        ## 湖边观察
        **日落前**的 ==十分钟==，湖面从 *浅蓝* 变成了金色。

        > [!hint]+ 记得带上 **三脚架**
        > - [x] 查日落时间
        > - [ ] 记录曝光参数
        >
        > > [!caution]- 湖畔小路
        > > 天黑后没有路灯。

        | 日期 | 天气 | 焦距 | 快门 |
        | --- | --- | ---: | ---: |
        | 周四 | 晴<br>微风 | 50 mm | 1/125 s |

        ~~~kotlin
        fun seconds(minutes: Int) = minutes * 60
        ~~~

        ~~~text
        > [!tip] Code stays literal, including ==marks==.
        ~~~
    """.trimIndent()
    IslandTheme(dark = isSystemInDarkTheme()) {
        Surface(color = LocalInk.current.surface) {
            Column(Modifier.padding(16.dp)) { IslandMarkdown(rememberMarkdown(source).orEmpty()) }
        }
    }
}

@Preview(name = "印章与分段 · 浅色", widthDp = 390, locale = "zh-rCN")
@Preview(name = "印章与分段 · 英文窄屏", widthDp = 320, fontScale = 1.3f, locale = "en")
@Preview(name = "印章与分段 · 深色大字", widthDp = 340, fontScale = 1.5f,
    locale = "zh-rCN", uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun RankSealsAndFilters() {
    var range by remember { mutableStateOf(TaskDisplayRange.TODAY) }
    var mode by remember { mutableStateOf(ThemeMode.SYSTEM) }
    IslandTheme(dark = mode.isDark(isSystemInDarkTheme())) {
        Surface(color = LocalInk.current.base) {
            Column {
                IslandFilterRow(TaskDisplayRange.entries, range, stringResource(R.string.task_display),
                    { stringResource(it.label) }) { range = it }
                IslandFilterRow(listOf(ThemeMode.LIGHT, ThemeMode.SYSTEM, ThemeMode.DARK), mode,
                    stringResource(R.string.color_mode), { stringResource(it.label) }) { mode = it }
                FlowRow {
                    for (tier in listOf("bronze", "silver", "gold", "emerald", "diamond", "radium", "genesis")) {
                        GrowthRankSeal(tier, Modifier.size(96.dp))
                    }
                }
            }
        }
    }
}

@Preview(name = "设置 · 未配对窄屏", widthDp = 340, heightDp = 720, locale = "zh-rCN", showBackground = true)
@Composable
private fun UnpairedSettings() = SampleIsland(dark = false, page = IslandPage.SETTINGS, desktopAddress = null)

@Preview(name = "设置 · 已配对深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun PairedSettingsDark() = SampleIsland(dark = true, page = IslandPage.SETTINGS)

@Preview(name = "更新记录 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN")
@Preview(name = "更新记录 · 深色窄屏", widthDp = 340, heightDp = 720, fontScale = 1.3f,
    locale = "en", uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun UpdateHistory() {
    IslandTheme(dark = isSystemInDarkTheme()) {
        Surface(color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize()) { ChangelogScreen {} }
        }
    }
}

@Preview(name = "设置 · 同步中", widthDp = 340, heightDp = 720, locale = "en", showBackground = true)
@Composable
private fun SyncProgress() = SampleIsland(dark = false, page = IslandPage.SETTINGS, syncing = true)

@Preview(name = "任务 · 离线空态", widthDp = 340, heightDp = 720, locale = "zh-rCN", showBackground = true)
@Composable
private fun OfflineTasks() = SampleIsland(dark = false, empty = true)

@Preview(name = "日记 · 空白纸页", widthDp = 360, heightDp = 740, locale = "zh-rCN", showBackground = true)
@Composable
private fun BlankDiary() = SampleIsland(false, IslandPage.DIARY, empty = true, initialTheme = "champagne")

@Preview(name = "养成 · 窄屏大字", widthDp = 340, heightDp = 740, fontScale = 1.5f, locale = "zh-rCN")
@Composable
private fun LargeGrowth() = SampleIsland(true, IslandPage.GROWTH, initialTheme = "sage")

@Preview(name = "外观 · 宽屏", widthDp = 720, heightDp = 980, locale = "en", showBackground = true)
@Composable
private fun WideSettings() = SampleIsland(false, IslandPage.SETTINGS, initialTheme = "mist-isle")
