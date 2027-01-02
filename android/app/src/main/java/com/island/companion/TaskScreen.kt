package com.island.companion

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TaskScreen(state: IslandUiState, actions: IslandActions, syncAction: @Composable () -> Unit) {
    var creating by rememberSaveable { mutableStateOf(false) }
    var showCompleted by rememberSaveable { mutableStateOf(false) }
    var range by rememberSaveable { mutableStateOf(TaskDisplayRange.ALL) }
    var editingKey by rememberSaveable { mutableStateOf<String?>(null) }
    // Keep the opened values as the conflict baseline during background refreshes.
    val editing = remember(editingKey) { editingKey?.let { key -> state.taskRows.find { it.key == key } } }
    var reviewing by remember { mutableStateOf<String?>(null) }
    val editLabel = stringResource(R.string.edit_task)
    var deleting by remember { mutableStateOf<TaskRow?>(null) }
    val colors = MaterialTheme.colorScheme
    val groups = listOf(
        "overdue" to R.string.overdue, "today" to R.string.today, "soon" to R.string.soon,
        "later" to R.string.later, "undated" to R.string.undated, "completed" to R.string.completed_tasks
    )
    val visibleRows = remember(state.taskRows, state.today, showCompleted, range) {
        state.taskRows.filter { row ->
            (showCompleted || !row.completed) && range.matches(row, state.today)
        }.groupBy { it.group }
    }
    IslandHeader(stringResource(R.string.tasks)) {
        syncAction()
        IconToggleButton(
            checked = showCompleted, onCheckedChange = { showCompleted = it },
            colors = IconButtonDefaults.iconToggleButtonColors(
                checkedContainerColor = colors.primaryContainer, checkedContentColor = colors.primary
            )
        ) {
            Icon(IslandIcons.CircleCheck, stringResource(R.string.show_completed_tasks), Modifier.size(20.dp))
        }
        OutlinedIconButton(
            onClick = { creating = true },
            modifier = Modifier.minimumInteractiveComponentSize().size(34.dp),
            shape = MaterialTheme.shapes.small,
            border = BorderStroke(1.dp, LocalInk.current.primaryBorder),
            colors = IconButtonDefaults.outlinedIconButtonColors(
                containerColor = colors.primaryContainer, contentColor = colors.primary
            )
        ) {
            Icon(IslandIcons.Plus, stringResource(R.string.add_task), Modifier.size(22.dp))
        }
    }
    IslandFilterRow(TaskDisplayRange.entries, range, stringResource(R.string.task_display),
        { stringResource(it.label) }) { range = it }
    val list = key(range) { rememberLazyListState() }
    val animateRows = remember(visibleRows) { visibleRows.values.sumOf { it.size } <= 80 }
    LazyColumn(Modifier.fillMaxWidth().clipToBounds().islandPageChange(range), state = list,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
        if (visibleRows.isEmpty()) {
            item {
                IslandEmptyState(
                    IslandPage.TASKS.icon,
                    stringResource(when {
                        state.taskRows.isNotEmpty() -> R.string.no_matching_tasks
                        !state.tasksLoaded -> R.string.no_task_snapshot
                        else -> R.string.empty_tasks
                    }),
                    Modifier.fillMaxWidth()
                ) {
                    if (state.taskRows.isNotEmpty()) {
                        TextButton(onClick = { range = TaskDisplayRange.ALL; showCompleted = true }) {
                            Text(stringResource(R.string.show_all_tasks))
                        }
                    } else {
                        IslandButton(onClick = { creating = true }) { Text(stringResource(R.string.add_task)) }
                    }
                }
            }
        }
        if (state.pendingTaskDeletes > 0) item {
            IslandNotice(stringResource(R.string.pending_task_deletes, state.pendingTaskDeletes))
        }
        items(state.taskConflicts.entries.toList(), key = { "conflict:${it.key}" }) { (id, change) ->
            Surface(
                onClick = { reviewing = id },
                color = colors.errorContainer,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
            ) {
                Column(Modifier.padding(12.dp)) {
                    Text(stringResource(R.string.task_conflict_item, change), maxLines = 2,
                        overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.task_conflict_review), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        for ((group, label) in groups) {
            val rows = visibleRows[group] ?: continue
            item(key = "group:$group") {
                val color = if (group == "overdue") LocalInk.current.attention else colors.onSurface
                CompositionLocalProvider(LocalContentColor provides color) {
                    IslandSectionHeading(stringResource(label), rows.size, taskMotion(animateRows))
                }
            }
            itemsIndexed(rows, key = { _, row -> row.key }) { index, row ->
                var menu by remember { mutableStateOf(false) }
                Box(taskMotion(animateRows)) {
                    Row(
                        modifier = Modifier.fillMaxWidth()
                            .clip(JoinedShape(index == 0, index == rows.lastIndex))
                            .background(colors.surface)
                            .combinedClickable(
                                onClickLabel = editLabel,
                                onLongClickLabel = stringResource(R.string.task_actions),
                                onClick = { editingKey = row.key }, onLongClick = { menu = true }
                            ).padding(start = 2.dp, end = 12.dp, top = 2.dp, bottom = 2.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TaskCheck(row.completed) { actions.changeTask(row, TaskAction.COMPLETE) }
                        TaskSummary(row, overdue = group == "overdue")
                    }
                    IslandMenu(menu, { menu = false }) {
                        IslandMenuItem(editLabel, IslandIcons.Pencil) {
                            menu = false
                            editingKey = row.key
                        }
                        IslandMenuItem(
                            stringResource(if (row.completed) R.string.reopen_task else R.string.complete_task),
                            if (row.completed) IslandIcons.RotateCcw else IslandIcons.Check
                        ) {
                            menu = false
                            actions.changeTask(row, TaskAction.COMPLETE)
                        }
                        IslandMenuItem(stringResource(R.string.delete_task), IslandIcons.Trash2, danger = true) {
                            menu = false
                            deleting = row
                        }
                    }
                }
            }
        }
    }
    if (creating || editing != null) {
        val task = editing
        fun close() {
            creating = false
            editingKey = null
        }
        TaskDialog(state.today, task, state.taskOptions, onDismiss = ::close) { input ->
            if (task == null) actions.addTask(input) else actions.editTask(task, input)
            close()
        }
    }
    reviewing?.let { id ->
        val change = state.taskConflicts[id] ?: return@let
        IslandDialog(
            onDismissRequest = { reviewing = null },
            title = { Text(stringResource(R.string.task_conflict)) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.task_conflict_copy), color = colors.onSurfaceVariant)
                    SelectionContainer { Text(change) }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    actions.acknowledgeTaskConflict(id)
                    reviewing = null
                }) { Text(stringResource(R.string.acknowledge)) }
            },
            dismissButton = { TextButton(onClick = { reviewing = null }) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
    deleting?.let { task ->
        IslandDialog(
            onDismissRequest = { deleting = null }, title = { Text(stringResource(R.string.delete_task)) },
            text = { Text(stringResource(R.string.confirm_delete_task, task.title),
                modifier = Modifier.verticalScroll(rememberScrollState())) },
            confirmButton = { TextButton(onClick = { actions.changeTask(task, TaskAction.DELETE); deleting = null }) {
                Text(stringResource(R.string.delete_task), color = MaterialTheme.colorScheme.error)
            } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
}

private fun LazyItemScope.taskMotion(enabled: Boolean) = if (!enabled) Modifier else Modifier.animateItem(
    fadeInSpec = islandFeedback(), placementSpec = islandMovement(), fadeOutSpec = islandFeedback(pressed = true)
)

// Keep the small inked square independent of its finger-sized target.
@Composable
private fun TaskCheck(checked: Boolean, onToggle: () -> Unit) {
    val ink = LocalInk.current
    val label = stringResource(if (checked) R.string.reopen_task else R.string.complete_task)
    val shape = MaterialTheme.shapes.extraSmall
    val fill by animateColorAsState(if (checked) ink.primaryMuted else ink.primaryMuted.copy(alpha = 0f),
        islandFeedback(), label = "task fill")
    val edge by animateColorAsState(if (checked) ink.primaryText else ink.muted,
        islandFeedback(), label = "task edge")
    Box(
        Modifier.size(48.dp).clip(MaterialTheme.shapes.small)
            .toggleable(checked, role = Role.Checkbox) { onToggle() }
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier.size(20.dp).background(fill, shape).border(1.dp, edge, shape),
            contentAlignment = Alignment.Center
        ) {
            Icon(IslandIcons.Check, null, Modifier.size(15.dp).islandCheck(checked), tint = ink.primaryText)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RowScope.TaskSummary(row: TaskRow, overdue: Boolean) {
    val ink = LocalInk.current
    val date = listOfNotNull(row.start, row.end).distinct().joinToString(" – ")
    Column(Modifier.weight(1f).padding(vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(row.title, color = if (row.completed) ink.tertiary else ink.primary,
            textDecoration = if (row.completed) TextDecoration.LineThrough else null,
            style = MaterialTheme.typography.bodyMedium)
        if (date.isNotEmpty() || row.capability != null || row.challenge != null || row.pending) {
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (date.isNotEmpty()) Text(date, color = if (overdue) ink.attention else ink.tertiary,
                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.align(Alignment.CenterVertically))
                row.capability?.takeIf { it.isNotBlank() }?.let { IslandBadge(it) }
                row.challenge?.takeIf { it.isNotBlank() }?.let { title ->
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.align(Alignment.CenterVertically)) {
                        Icon(IslandIcons.Flag, null, Modifier.size(13.dp), tint = ink.accent2Text)
                        Spacer(Modifier.width(4.dp))
                        Text(title, color = ink.tertiary, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.bodySmall)
                    }
                }
                if (row.pending) IslandBadge(stringResource(R.string.pending))
            }
        }
        if (row.notes.isNotBlank()) Text(row.notes, color = ink.tertiary, maxLines = 1,
            overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
    }
}
