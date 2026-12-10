package com.island.companion

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.List
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Done
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

internal enum class IslandPage(val title: Int, val icon: ImageVector) {
    TASKS(R.string.tasks, Icons.AutoMirrored.Outlined.List),
    DIARY(R.string.diary, Icons.Outlined.Edit),
    SETTINGS(R.string.settings, Icons.Outlined.Settings)
}

internal data class IslandUiState(
    val today: String,
    val loaded: Boolean = true,
    val desktopAddress: String? = null,
    val taskEditing: Boolean? = null,
    val taskScheduling: Boolean? = null,
    val taskRows: List<TaskRow> = emptyList(),
    val taskConflicts: Map<String, String> = emptyMap(),
    val pendingTaskDeletes: Int = 0,
    val drafts: List<Draft> = emptyList(),
    val sync: SyncStatus = SyncStatus.IDLE,
    val pairing: PairingStatus = PairingStatus.IDLE,
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val operationFailed: Boolean = false
) {
    val datesWaitingForDesktopUpdate: Boolean
        get() = taskScheduling == false && taskRows.any { it.id == null && it.start != null }
}

internal data class IslandActions(
    val setThemeMode: (ThemeMode) -> Unit = {},
    val sync: () -> Unit = {},
    val pair: (String) -> Unit = {},
    val clearPairing: () -> Unit = {},
    val updateAddress: (String) -> Unit = {},
    val addTask: (String, String?) -> Unit = { _, _ -> },
    val changeTask: (TaskRow, TaskAction, String?) -> Unit = { _, _, _ -> },
    val acknowledgeTaskConflict: (String) -> Unit = {},
    val persistDiary: (Draft, Boolean) -> Unit = { _, _ -> },
    val resolveDiary: (Draft, Resolution) -> Unit = { _, _ -> },
    val dismissFailure: () -> Unit = {}
)

@Composable
internal fun IslandScreen(
    state: IslandUiState,
    actions: IslandActions = IslandActions(),
    initialPage: IslandPage = IslandPage.TASKS,
    scanner: @Composable ((String) -> Unit) -> (() -> Unit) = { {} },
    photoPicker: @Composable ((DiaryBlock) -> Unit) -> (() -> Unit) = { {} },
    photo: @Composable (String) -> Unit = {}
) {
    var page by rememberSaveable { mutableStateOf(initialPage) }
    val pageState = rememberSaveableStateHolder()
    var invitation by remember { mutableStateOf("") }
    val scan = scanner { payload ->
        invitation = payload
        page = IslandPage.SETTINGS
        actions.pair(payload)
    }
    LaunchedEffect(state.pairing) {
        if (state.pairing == PairingStatus.COMPLETE) invitation = ""
    }

    val colors = MaterialTheme.colorScheme
    Scaffold(
        modifier = Modifier.fillMaxSize().background(colors.surfaceContainerLowest).imePadding(),
        containerColor = if (page == IslandPage.DIARY) colors.surfaceContainerLowest else colors.background,
        bottomBar = { IslandNavigation(page, onPage = { page = it }) }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
            if (!state.loaded) {
                IslandHeader(if (page == IslandPage.DIARY) state.today else stringResource(page.title))
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 2.dp)
                }
            } else {
                pageState.SaveableStateProvider(page.name) {
                    when (page) {
                        IslandPage.TASKS -> TaskScreen(state, actions)
                        IslandPage.DIARY -> DiaryScreen(state, actions, photoPicker, photo)
                        IslandPage.SETTINGS -> {
                            IslandHeader(stringResource(R.string.settings))
                            SettingsScreen(
                                state = state,
                                actions = actions,
                                invitation = invitation,
                                onInvitationChange = {
                                    invitation = it
                                    actions.clearPairing()
                                },
                                scan = scan
                            )
                        }
                    }
                }
            }
        }
    }
    if (state.operationFailed) {
        AlertDialog(
            onDismissRequest = actions.dismissFailure,
            text = { Text(stringResource(R.string.operation_failed)) },
            confirmButton = {
                TextButton(onClick = actions.dismissFailure) { Text(stringResource(android.R.string.ok)) }
            }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun IslandHeader(title: String, actions: @Composable RowScope.() -> Unit = {}) {
    CenterAlignedTopAppBar(
        title = { Text(title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        actions = actions,
        expandedHeight = 52.dp,
        windowInsets = WindowInsets(0, 0, 0, 0),
        colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent)
    )
}

@Composable
private fun IslandNavigation(page: IslandPage, onPage: (IslandPage) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column {
        HorizontalDivider(color = colors.outlineVariant)
        NavigationBar(containerColor = colors.surfaceContainerLowest, tonalElevation = 0.dp) {
            val itemColors = NavigationBarItemDefaults.colors(
                selectedIconColor = colors.onPrimaryContainer,
                selectedTextColor = colors.primary,
                indicatorColor = colors.primaryContainer,
                unselectedIconColor = colors.onSurfaceVariant,
                unselectedTextColor = colors.onSurfaceVariant
            )
            IslandPage.entries.forEach { item ->
                NavigationBarItem(
                    selected = item == page,
                    onClick = { onPage(item) },
                    icon = { Icon(item.icon, contentDescription = null) },
                    label = { Text(stringResource(item.title), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    colors = itemColors
                )
            }
        }
    }
}

@Composable
private fun IslandBadge(label: String) {
    val colors = MaterialTheme.colorScheme
    Surface(
        shape = MaterialTheme.shapes.small,
        color = colors.secondaryContainer,
        contentColor = colors.onSecondaryContainer
    ) {
        Text(label, Modifier.padding(horizontal = 8.dp, vertical = 4.dp), style = MaterialTheme.typography.labelMedium)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TaskScreen(state: IslandUiState, actions: IslandActions) {
    var creating by rememberSaveable { mutableStateOf(false) }
    var showCompleted by rememberSaveable { mutableStateOf(false) }
    var range by rememberSaveable { mutableStateOf(TaskDisplayRange.ALL) }
    var renaming by remember { mutableStateOf<TaskRow?>(null) }
    var deleting by remember { mutableStateOf<TaskRow?>(null) }
    val currentServer = state.taskEditing
    val colors = MaterialTheme.colorScheme
    val groups = listOf(
        "overdue" to R.string.overdue, "today" to R.string.today, "soon" to R.string.soon,
        "later" to R.string.later, "undated" to R.string.undated, "completed" to R.string.completed_tasks
    )
    fun change(task: TaskRow, action: TaskAction, title: String? = null) {
        actions.changeTask(task, action, title)
    }
    val visibleRows = state.taskRows.filter { row ->
        (showCompleted || !row.completed) && range.matches(row, state.today)
    }
    IslandHeader(stringResource(R.string.tasks)) {
        TaskDisplayMenu(range, showCompleted, onRange = { range = it }, onShowCompleted = { showCompleted = it })
        IconButton(onClick = { creating = true }, colors = IconButtonDefaults.iconButtonColors(contentColor = colors.primary)) {
            Icon(Icons.Outlined.Add, contentDescription = stringResource(R.string.add_task))
        }
    }
    LazyColumn(contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 24.dp)) {
        if (visibleRows.isEmpty()) {
            item { TaskNotice(stringResource(when {
                state.taskRows.isNotEmpty() -> R.string.no_matching_tasks
                state.taskEditing == null -> R.string.no_task_snapshot
                else -> R.string.empty_tasks
            })) }
        }
        if (currentServer == false) item { TaskNotice(stringResource(R.string.task_update_pc)) }
        if (state.datesWaitingForDesktopUpdate) {
            item { TaskNotice(stringResource(R.string.task_schedule_update_pc)) }
        }
        if (state.pendingTaskDeletes > 0) item {
            TaskNotice(stringResource(R.string.pending_task_deletes, state.pendingTaskDeletes))
        }
        items(state.taskConflicts.entries.toList(), key = { it.key }) { (id, change) ->
            ListItem(
                headlineContent = { Text(stringResource(R.string.task_conflict_item, change)) },
                supportingContent = { Text(stringResource(R.string.task_conflict_review)) },
                trailingContent = {
                    TextButton(onClick = { actions.acknowledgeTaskConflict(id) }) {
                        Text(stringResource(R.string.acknowledge))
                    }
                }
            )
        }
        for ((group, label) in groups) {
            val rows = visibleRows.filter { it.group == group }
            if (rows.isEmpty()) continue
            item {
                Row(
                    Modifier.fillMaxWidth().padding(start = 3.dp, end = 3.dp, top = 10.dp, bottom = 7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    val ink = if (group == "overdue") colors.error else colors.onSurface
                    Text(stringResource(label), Modifier.weight(1f), color = ink,
                        style = MaterialTheme.typography.titleMedium)
                    Text(rows.size.toString(), color = colors.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
                }
            }
            itemsIndexed(rows, key = { _, row -> row.key }) { index, row ->
                var menu by remember { mutableStateOf(false) }
                val canEdit = currentServer != false && (row.id == null || row.revision != null)
                val date = listOfNotNull(row.start, row.end).distinct().joinToString(" – ")
                Box {
                    Row(
                        modifier = Modifier.fillMaxWidth()
                            .clip(JoinedShape(index == 0, index == rows.lastIndex))
                            .background(colors.surface)
                            .combinedClickable(
                                enabled = canEdit, onClickLabel = stringResource(R.string.rename_task),
                                onLongClickLabel = stringResource(R.string.task_actions),
                                onClick = { renaming = row }, onLongClick = { menu = true }
                            ).padding(start = 4.dp, end = 12.dp, top = 5.dp, bottom = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        val label = stringResource(if (row.completed) R.string.reopen_task else R.string.complete_task)
                        Checkbox(
                            checked = row.completed, enabled = canEdit,
                            onCheckedChange = { change(row, TaskAction.COMPLETE) },
                            modifier = Modifier.semantics { contentDescription = label }
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(row.title,
                                color = if (row.completed) colors.onSurfaceVariant else colors.onSurface,
                                textDecoration = if (row.completed) TextDecoration.LineThrough else null,
                                style = MaterialTheme.typography.bodyMedium)
                            if (date.isNotEmpty()) Text(date, color = colors.onSurfaceVariant,
                                style = MaterialTheme.typography.bodySmall)
                        }
                        if (row.pending) {
                            Spacer(Modifier.width(8.dp))
                            IslandBadge(stringResource(R.string.pending))
                        }
                    }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text(stringResource(R.string.rename_task)) }, onClick = {
                            menu = false
                            renaming = row
                        })
                        DropdownMenuItem(text = { Text(stringResource(R.string.delete_task), color = MaterialTheme.colorScheme.error) }, onClick = {
                            menu = false
                            deleting = row
                        })
                    }
                }
            }
            item { Spacer(Modifier.height(7.dp)) }
        }
    }
    if (creating) {
        CreateTaskDialog(
            today = state.today,
            onDismiss = { creating = false },
            onCreate = { title, date ->
                actions.addTask(title, date)
                creating = false
            }
        )
    }
    renaming?.let { task ->
        var value by remember(task.key) { mutableStateOf(TextFieldValue(task.title, TextRange(0, task.title.length))) }
        val focus = remember { FocusRequester() }
        fun submit() {
            if (value.text.trim().isEmpty()) return
            if (value.text.trim() != task.title) change(task, TaskAction.RENAME, value.text)
            renaming = null
        }
        AlertDialog(
            onDismissRequest = { renaming = null }, title = { Text(stringResource(R.string.rename_task)) },
            text = {
                OutlinedTextField(value, { if (it.text.length <= 500) value = it }, singleLine = true,
                    modifier = Modifier.focusRequester(focus),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submit() }))
                LaunchedEffect(task.key) { focus.requestFocus() }
            },
            confirmButton = {
                TextButton(onClick = ::submit, enabled = value.text.isNotBlank()) { Text(stringResource(R.string.save)) }
            },
            dismissButton = { TextButton(onClick = { renaming = null }) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
    deleting?.let { task ->
        AlertDialog(
            onDismissRequest = { deleting = null }, title = { Text(stringResource(R.string.delete_task)) },
            text = { Text(stringResource(R.string.confirm_delete_task, task.title)) },
            confirmButton = { TextButton(onClick = { change(task, TaskAction.DELETE); deleting = null }) {
                Text(stringResource(R.string.delete_task), color = MaterialTheme.colorScheme.error)
            } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
}

private fun JoinedShape(first: Boolean, last: Boolean) = RoundedCornerShape(
    topStart = if (first) 12.dp else 0.dp, topEnd = if (first) 12.dp else 0.dp,
    bottomStart = if (last) 12.dp else 0.dp, bottomEnd = if (last) 12.dp else 0.dp
)

@Composable
private fun TaskNotice(label: String) {
    Text(label, Modifier.fillMaxWidth().padding(horizontal = 3.dp, vertical = 10.dp),
        color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
}

private data class DiarySegment(val from: Int, val until: Int, val text: String = "", val media: DiaryBlock? = null)

private fun diarySegments(blocks: List<DiaryBlock>): List<DiarySegment> = buildList {
    var start = 0
    blocks.forEachIndexed { index, block ->
        if (block.kind == "text") return@forEachIndexed
        add(DiarySegment(start, index, blocks.subList(start, index).joinToString("\n\n") { it.text }))
        add(DiarySegment(index, index + 1, media = block))
        start = index + 1
    }
    add(DiarySegment(start, blocks.size, blocks.subList(start, blocks.size).joinToString("\n\n") { it.text }))
}

@Composable
private fun ColumnScope.DiaryScreen(
    state: IslandUiState,
    actions: IslandActions,
    photoPicker: @Composable ((DiaryBlock) -> Unit) -> (() -> Unit),
    photo: @Composable (String) -> Unit
) {
    val colors = MaterialTheme.colorScheme
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    val today = state.today
    val date = chosen ?: today
    val saved = state.drafts.firstOrNull { it.date == date } ?: Draft.empty(date)
    val older = state.drafts.filter { it.date != today && (it.pending || it.edited || it.remote != null) }
    var draft by remember(saved.date, saved.revision, saved.vault, saved.remote?.revision, saved.remote?.vault) {
        mutableStateOf(saved.copy(blocks = saved.blocks.ifEmpty { listOf(DiaryBlock("text")) }))
    }
    val segments = diarySegments(draft.blocks)
    val focus = LocalFocusManager.current
    var selectedSection by rememberSaveable(date) { mutableIntStateOf(-1) }
    var selectedOffset by rememberSaveable(date) { mutableIntStateOf(0) }
    var insertionSection by rememberSaveable(date) { mutableIntStateOf(-1) }
    var insertionOffset by rememberSaveable(date) { mutableIntStateOf(0) }
    LaunchedEffect(saved.pending, saved.edited, saved.revision) {
        if (draft.pending && !saved.pending && !saved.edited) {
            draft = saved.copy(blocks = saved.blocks.ifEmpty { listOf(DiaryBlock("text")) })
        }
    }
    fun edit(blocks: List<DiaryBlock>) {
        chosen = date
        draft = draft.copy(blocks = blocks.ifEmpty { listOf(DiaryBlock("text")) }, edited = true, pending = false)
        val captured = draft
        actions.persistDiary(captured, true)
    }
    val picker = photoPicker { picked ->
        val section = diarySegments(draft.blocks).getOrNull(insertionSection)?.takeIf { it.media == null }
        val updated = draft.blocks.toMutableList()
        if (section == null) {
            updated.add(picked)
        } else {
            val offset = insertionOffset.coerceIn(0, section.text.length)
            val source = draft.blocks.getOrNull(section.from)?.takeIf { section.from < section.until }?.source
            val before = section.text.substring(0, offset)
            val after = section.text.substring(offset)
            updated.subList(section.from, section.until).clear()
            updated.addAll(section.from, buildList {
                if (before.isNotEmpty()) add(DiaryBlock("text", text = before, source = source))
                add(picked)
                if (after.isNotEmpty()) add(DiaryBlock("text", text = after, source = source.takeIf { before.isEmpty() }))
            })
            selectedSection = insertionSection + 2
            selectedOffset = 0
        }
        edit(updated)
    }
    val status = when {
        saved.remote != null -> Icons.Outlined.Warning to R.string.conflict
        state.sync == SyncStatus.LOCKED -> Icons.Outlined.Lock to R.string.locked
        draft.pending || saved.pending -> Icons.Outlined.Refresh to R.string.pending
        draft.edited -> Icons.Outlined.Edit to R.string.diary_saved_locally
        saved.revision != null -> Icons.Outlined.CheckCircle to R.string.synced
        state.desktopAddress == null -> Icons.Outlined.Info to R.string.not_paired
        else -> Icons.Outlined.Info to R.string.diary_no_changes
    }
    IslandHeader(date) {
        DiaryStatusIcon(status.first, stringResource(status.second), isConflict = saved.remote != null)
        IconButton(onClick = {
            chosen = date
            insertionSection = selectedSection
            insertionOffset = selectedOffset
            picker()
        }) {
            Icon(painterResource(R.drawable.ic_add_photo), contentDescription = stringResource(R.string.insert_photo))
        }
        IconButton(
            onClick = {
                focus.clearFocus()
                val captured = draft
                draft = draft.copy(pending = true)
                actions.persistDiary(captured, false)
            },
            enabled = draft.edited && !draft.pending && saved.remote == null,
            colors = IconButtonDefaults.iconButtonColors(contentColor = colors.primary)
        ) {
            Icon(Icons.Outlined.Done, contentDescription = stringResource(R.string.diary_done))
        }
    }
    LazyColumn(
        Modifier.weight(1f).fillMaxWidth().background(colors.surfaceContainerLowest),
        contentPadding = PaddingValues(start = 24.dp, end = 24.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (date != today) item {
            TextButton(onClick = { chosen = null }) {
                Text(stringResource(R.string.back_today))
            }
        }
        if (saved.remote != null) {
            item {
                var confirm by remember { mutableStateOf(false) }
                Surface(
                    Modifier.fillMaxWidth().padding(top = 12.dp),
                    shape = MaterialTheme.shapes.medium, color = colors.surfaceContainer
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(stringResource(R.string.conflict_help), style = MaterialTheme.typography.titleMedium)
                        saved.remote.blocks.forEach { block ->
                            if (block.kind == "photo") block.photo?.let { photo(it) }
                            else Text(block.text)
                        }
                        TextButton(onClick = { confirm = true }) { Text(stringResource(R.string.use_desktop)) }
                        TextButton(onClick = {
                            actions.resolveDiary(saved, Resolution.MERGE)
                        }) { Text(stringResource(R.string.append_local)) }
                    }
                }
                if (confirm) AlertDialog(onDismissRequest = { confirm = false },
                    text = { Text(stringResource(R.string.confirm_desktop)) },
                    confirmButton = { TextButton(onClick = {
                        actions.resolveDiary(saved, Resolution.DESKTOP)
                        confirm = false
                    }) { Text(stringResource(R.string.use_desktop)) } },
                    dismissButton = { TextButton(onClick = { confirm = false }) {
                        Text(stringResource(android.R.string.cancel))
                    } })
            }
        }
        items(segments.size, key = { index -> "section-" + index }) { index ->
            val section = segments[index]
            val block = section.media
            when (block?.kind) {
                "photo" -> {
                    Column(Modifier.fillMaxWidth()) {
                        Box(Modifier.clip(MaterialTheme.shapes.medium)) { block.photo?.let { photo(it) } }
                        TextButton(modifier = Modifier.align(Alignment.End), onClick = {
                            selectedSection = -1
                            edit(draft.blocks.toMutableList().apply { removeAt(section.from) })
                        }) { Text(stringResource(R.string.remove_photo)) }
                    }
                }
                "rich" -> {
                    Surface(shape = MaterialTheme.shapes.small, color = colors.surfaceContainer) {
                        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(stringResource(R.string.readonly), color = colors.onSurfaceVariant,
                                style = MaterialTheme.typography.labelMedium)
                            Text(block.text)
                        }
                    }
                }
                else -> {
                    var input by remember(date, saved.revision, saved.vault, saved.remote?.revision) {
                        mutableStateOf(TextFieldValue(section.text))
                    }
                    val current = if (input.text == section.text) input else TextFieldValue(
                        section.text, TextRange(input.selection.end.coerceIn(0, section.text.length))
                    )
                    val label = stringResource(R.string.text)
                    BasicTextField(
                        value = current,
                        onValueChange = { next ->
                            input = next
                            selectedSection = index
                            selectedOffset = next.selection.end
                            if (next.text != section.text) {
                                val updated = draft.blocks.toMutableList()
                                val source = updated.getOrNull(section.from)
                                    ?.takeIf { section.from < section.until }?.source
                                updated.subList(section.from, section.until).clear()
                                updated.add(section.from, DiaryBlock("text", text = next.text, source = source))
                                edit(updated)
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                            .onFocusChanged {
                                if (it.isFocused) {
                                    selectedSection = index
                                    selectedOffset = current.selection.end
                                }
                            }
                            .semantics { contentDescription = label },
                        minLines = if (segments.size == 1) 7 else 1,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                                if (current.text.isEmpty() && (segments.size == 1 || selectedSection == index)) Text(
                                    stringResource(R.string.diary_placeholder), color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                inner()
                            }
                        }
                    )
                }
            }
        }
        if (older.isNotEmpty()) {
            item { Text(stringResource(R.string.other_drafts), style = MaterialTheme.typography.titleMedium) }
            items(older, key = { it.date }) { entry ->
                TextButton(onClick = { chosen = entry.date }) { Text(entry.date) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DiaryStatusIcon(icon: ImageVector, label: String, isConflict: Boolean) {
    val tooltip = rememberTooltipState()
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    TooltipBox(
        positionProvider = TooltipDefaults.rememberPlainTooltipPositionProvider(),
        tooltip = { PlainTooltip { Text(label) } },
        state = tooltip
    ) {
        IconButton(onClick = { scope.launch { tooltip.show() } }) {
            Icon(icon, contentDescription = label, tint = if (isConflict) colors.error else colors.onSurfaceVariant)
        }
    }
}
