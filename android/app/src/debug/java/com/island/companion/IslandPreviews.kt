package com.island.companion

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Edit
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

private val SampleTasks = listOf(
    TaskRow("pc:1", "整理项目笔记", false, "overdue", "preview", end = "2026-12-09"),
    TaskRow("pc:2", "确认手机端首页的布局", false, "today", "preview", start = "2026-12-10"),
    TaskRow("pc:3", "给今天的日记选一张照片", false, "today", "preview", start = "2026-12-10"),
    TaskRow("pc:4", "约周末去看展", false, "undated", "preview", pending = true),
    TaskRow("pc:5", "更新阅读清单", true, "completed", "preview")
)

private val SampleDiary = Draft(
    date = "2026-12-10", vault = null, revision = null,
    blocks = listOf(
        DiaryBlock("text", "上午把这周零散的想法整理了一遍，留出了两个可以先做的小改动。\n\n放学路上绕去了湖边，坐了一会儿。"),
        DiaryBlock("photo", photo = "preview"),
        DiaryBlock("text", "明天再把还没写完的那一页补上。")
    ),
    edited = true
)

@Composable
private fun SampleIsland(
    dark: Boolean,
    page: IslandPage = IslandPage.TASKS,
    desktopAddress: String? = "192.168.1.24",
    empty: Boolean = false
) {
    var rows by remember { mutableStateOf(if (empty) emptyList() else SampleTasks) }
    var drafts by remember { mutableStateOf(if (empty) emptyList() else listOf(SampleDiary)) }
    var nextTask by remember { mutableIntStateOf(0) }
    var themeMode by remember { mutableStateOf(if (dark) ThemeMode.DARK else ThemeMode.LIGHT) }
    IslandTheme(dark = themeMode.isDark(dark)) {
        IslandScreen(
            state = IslandUiState(
                today = SampleDiary.date,
                desktopAddress = desktopAddress,
                taskEditing = true,
                taskScheduling = true,
                taskRows = rows,
                drafts = drafts,
                themeMode = themeMode,
                sync = when {
                    desktopAddress == null -> SyncStatus.IDLE
                    empty -> SyncStatus.WAITING
                    else -> SyncStatus.DONE
                }
            ),
            actions = IslandActions(
                setThemeMode = { themeMode = it },
                addTask = { title, date ->
                    val row = TaskRow("preview:${nextTask++}", title, false, "undated", start = date, pending = true)
                    rows = rows + row.copy(group = row.activeGroup(SampleDiary.date))
                },
                changeTask = { target, action, title ->
                    rows = rows.mapNotNull { row ->
                        if (row.key != target.key) row else when (action) {
                            TaskAction.RENAME -> row.copy(title = title ?: row.title)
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
            photo = { SamplePhoto() },
            initialPage = page
        )
    }
}

@Composable
private fun SamplePhoto() {
    Surface(
        Modifier.fillMaxWidth().height(144.dp),
        shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.surfaceContainer
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(Icons.Outlined.Edit, stringResource(R.string.photo), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Preview(name = "任务 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun TasksLight() = SampleIsland(dark = false)

@Preview(name = "任务 · 深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun TasksDark() = SampleIsland(dark = true)

@Preview(name = "日记 · 浅色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun DiaryLight() = SampleIsland(dark = false, page = IslandPage.DIARY)

@Preview(name = "日记 · 深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun DiaryDark() = SampleIsland(dark = true, page = IslandPage.DIARY)

@Preview(name = "设置 · 未配对窄屏", widthDp = 340, heightDp = 720, locale = "zh-rCN", showBackground = true)
@Composable
private fun UnpairedSettings() = SampleIsland(dark = false, page = IslandPage.SETTINGS, desktopAddress = null)

@Preview(name = "设置 · 已配对深色", widthDp = 390, heightDp = 780, locale = "zh-rCN", showBackground = true)
@Composable
private fun PairedSettingsDark() = SampleIsland(dark = true, page = IslandPage.SETTINGS)

@Preview(name = "任务 · 离线空态", widthDp = 340, heightDp = 720, locale = "zh-rCN", showBackground = true)
@Composable
private fun OfflineTasks() = SampleIsland(dark = false, empty = true)
