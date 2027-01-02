package com.island.companion

import androidx.annotation.StringRes
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.text.DateFormat
import java.util.Date

internal enum class TaskDisplayRange(@param:StringRes val label: Int) {
    ALL(R.string.task_scope_all),
    TODAY(R.string.task_scope_today),
    UPCOMING(R.string.task_scope_upcoming),
    UNDATED(R.string.undated);

    fun matches(task: TaskRow, today: String): Boolean {
        if (this == ALL) return true
        val group = if (task.completed) task.activeGroup(today) else task.group
        return when (this) {
            ALL -> true
            TODAY -> group == "today" || group == "overdue"
            UPCOMING -> group == "soon" || group == "later"
            UNDATED -> group == "undated"
        }
    }
}

internal fun localTimestamp(millis: Long): String =
    DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(millis))

@Composable
internal fun TaskDetails(task: TaskRow, editing: Boolean = false) {
    fun time(value: String) = runCatching {
        val utc = value.replace(' ', 'T').removeSuffix("Z") + "Z"
        localTimestamp(Instant.parse(utc).toEpochMilli())
    }.getOrDefault(value)
    val details = listOfNotNull(
        task.start?.takeUnless { editing }?.let { stringResource(R.string.task_scheduled, it) },
        task.end?.takeUnless { editing }?.let { stringResource(R.string.task_due, it) },
        // Growth renders linked parents as navigable rows. Preserve labels on older snapshots without IDs.
        task.capability?.takeIf { !editing && task.capabilityId == null }?.let { stringResource(R.string.task_capability, it) },
        task.challenge?.takeIf { !editing && task.challengeId == null }?.let { stringResource(R.string.task_challenge, it) },
        task.createdAt?.let { stringResource(R.string.task_created, time(it)) },
        task.firstCompletedAt?.takeIf { !task.completed || it != task.completedAt }
            ?.let { stringResource(R.string.task_first_completed, time(it)) },
        task.completedAt?.takeIf { task.completed }?.let { stringResource(R.string.task_completed, time(it)) }
    )
    if (details.isNotEmpty()) Text(details.joinToString("\n"), style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (!editing && task.notes.isNotBlank()) SelectionContainer { Text(task.notes, style = MaterialTheme.typography.bodyMedium) }
}

private enum class TaskDateField(@param:StringRes val label: Int) {
    START(R.string.choose_task_date),
    END(R.string.choose_due_date)
}

@Composable
private fun TaskPropertyPair(paired: Boolean, fields: @Composable (Modifier) -> Unit) {
    val gap = Arrangement.spacedBy(8.dp)
    if (paired) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = gap) {
            fields(Modifier.weight(1f).fillMaxHeight())
        }
    } else {
        Column(verticalArrangement = gap) { fields(Modifier.fillMaxWidth()) }
    }
}

@Composable
private fun TaskProperty(
    label: String, value: String?, placeholder: String, icon: ImageVector?, onClick: () -> Unit,
    onClear: (() -> Unit)? = null, expanded: Boolean = false, modifier: Modifier = Modifier
) {
    val ink = LocalInk.current
    val focus = LocalFocusManager.current
    IslandFieldFrame(
        label, icon, focused = expanded,
        modifier = modifier.clip(MaterialTheme.shapes.small).clickable(role = Role.Button) {
            focus.clearFocus()
            onClick()
        },
        trailing = {
            if (onClear != null && value != null) {
                IconButton(onClick = onClear) {
                    Icon(IslandIcons.X, stringResource(R.string.clear_task_dates), Modifier.size(16.dp), tint = ink.secondary)
                }
            } else if (onClear != null && icon == null) {
                Icon(IslandIcons.CalendarDays, null, Modifier.padding(start = 4.dp, end = 12.dp).size(16.dp),
                    tint = ink.primaryText)
            } else {
                Icon(IslandIcons.ChevronDown, null, Modifier.padding(start = 4.dp, end = 12.dp).size(16.dp)
                    .islandDisclosure(expanded), tint = ink.tertiary)
            }
        }
    ) {
        Text(value ?: placeholder, color = if (value == null) ink.tertiary else ink.primary,
            style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun TaskLinkField(
    label: String, icon: ImageVector?, selected: TaskOption?, choices: List<TaskOption>,
    modifier: Modifier, menuWidth: Dp,
    onSelect: (TaskOption?) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val none = stringResource(R.string.task_no_link)
    fun choose(next: TaskOption?) {
        expanded = false
        onSelect(next)
    }
    Box(modifier, propagateMinConstraints = true) {
        TaskProperty(label, selected?.label, none, icon, onClick = { expanded = true }, expanded = expanded)
        IslandMenu(expanded, { expanded = false }, Modifier.width(menuWidth).selectableGroup()) {
            IslandMenuItem(none, checked = selected == null) { choose(null) }
            if (selected != null && choices.none { it.id == selected.id }) {
                IslandMenuItem(selected.label, checked = true) { expanded = false }
            }
            if (choices.isEmpty()) {
                Text(stringResource(R.string.task_no_choices, label),
                    Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.bodySmall, color = LocalInk.current.tertiary)
            }
            for ((group, options) in choices.groupBy { it.group }) {
                if (group.isNotBlank()) Text(group, Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelMedium, color = LocalInk.current.tertiary)
                for (option in options) {
                    IslandMenuItem(option.label, checked = option.id == selected?.id) { choose(option) }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun TaskDialog(
    today: String,
    task: TaskRow?,
    options: TaskOptions,
    onDismiss: () -> Unit,
    onSave: (TaskInput) -> Unit
) {
    var title by rememberSaveable(task?.key) { mutableStateOf(task?.title.orEmpty()) }
    var start by rememberSaveable(task?.key) { mutableStateOf(task?.start) }
    var end by rememberSaveable(task?.key) { mutableStateOf(task?.end) }
    var capabilityId by rememberSaveable(task?.key) { mutableStateOf(task?.capabilityId) }
    var challengeId by rememberSaveable(task?.key) { mutableStateOf(task?.challengeId) }
    // An existing link outside the current season must survive an unrelated edit.
    val capability = options.capabilities.find { it.id == capabilityId }
        ?: task?.capabilityId?.takeIf { it == capabilityId }?.let { TaskOption(it, task?.capability.orEmpty()) }
    val challenge = options.challenges.find { it.id == challengeId }
        ?: task?.challengeId?.takeIf { it == challengeId }?.let {
            TaskOption(it, task?.challenge.orEmpty(), capabilityId = task?.capabilityId)
        }
    val available = options.challenges.filter {
        capabilityId == null || it.capabilityId == null || it.capabilityId == capabilityId
    }
    // Store only a changed note in saved state, never copy a large PC original into a Bundle.
    var changedNotes by rememberSaveable(task?.key) { mutableStateOf<String?>(null) }
    var oversized by remember(task?.key) { mutableStateOf<String?>(null) }
    val notes = oversized ?: changedNotes ?: task?.notes.orEmpty()
    var picking by rememberSaveable { mutableStateOf<TaskDateField?>(null) }
    var discarding by rememberSaveable { mutableStateOf(false) }
    val tooLong = notes.length > 100_000 && notes != task?.notes
    val missing = capabilityId != capability?.id || challengeId != challenge?.id ||
        challenge?.capabilityId != null && challenge.capabilityId != capabilityId
    val dirty = title.trim() != task?.title.orEmpty() || notes != task?.notes.orEmpty() ||
        start != task?.start || end != task?.end || capabilityId != task?.capabilityId || challengeId != task?.challengeId
    val valid = dirty && title.trim().length in 1..500 && !tooLong && !missing
    fun dismiss() {
        if (dirty) discarding = true else onDismiss()
    }
    fun clearDates() {
        start = null
        end = null
    }
    val ink = LocalInk.current
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { value ->
            if (value == SheetValue.Hidden && dirty) {
                discarding = true
                false
            } else {
                true
            }
        }
    )
    ModalBottomSheet(
        onDismissRequest = ::dismiss,
        sheetState = sheetState,
        // Keep the bottom anchor at the window edge even when the form reaches its height limit.
        modifier = Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top)).padding(top = 12.dp),
        contentWindowInsets = { WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom) },
        containerColor = ink.surface,
        contentColor = ink.primary,
        dragHandle = { BottomSheetDefaults.DragHandle(color = MaterialTheme.colorScheme.outline) }
    ) {
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Text(
                        stringResource(if (task == null) R.string.add_task else R.string.edit_task),
                        style = MaterialTheme.typography.titleLarge
                    )
                    if (task != null) {
                        IslandBadge(stringResource(if (task.completed) R.string.completed_tasks else R.string.task_open))
                    }
                }
                IconButton(onClick = ::dismiss) {
                    Icon(IslandIcons.X, stringResource(android.R.string.cancel), Modifier.size(20.dp))
                }
            }
            Column(
                // Reserve the header and actions first. Short forms use only their natural height.
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                IslandField(
                    value = title,
                    onValueChange = { if (it.length <= 500 || it.length < title.length) title = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = stringResource(R.string.new_task),
                    singleLine = true, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next)
                )
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val measurer = rememberTextMeasurer()
                    val style = MaterialTheme.typography.bodyMedium
                    val undated = stringResource(R.string.undated)
                    // Keep both rows aligned. Allow for the 48dp clear target even before choosing a date.
                    val minimum = with(LocalDensity.current) {
                        maxOf(
                            measurer.measure("0000-00-00", style, softWrap = false).size.width.toDp() + 62.dp,
                            measurer.measure(undated, style, softWrap = false).size.width.toDp() + 46.dp
                        )
                    }
                    val paired = maxWidth >= minimum * 2 + 8.dp
                    val icons = (if (paired) (maxWidth - 8.dp) / 2 else maxWidth) >= minimum + 28.dp
                    val menuWidth = minOf(maxWidth, 320.dp)
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        TaskPropertyPair(paired) { cell ->
                            for (field in TaskDateField.entries) {
                                TaskProperty(
                                    stringResource(field.label), if (field == TaskDateField.START) start else end,
                                    undated, if (icons) IslandIcons.CalendarDays else null,
                                    onClick = { picking = field }, onClear = ::clearDates,
                                    expanded = picking == field, modifier = cell
                                )
                            }
                        }
                        TaskPropertyPair(paired) { cell ->
                            TaskLinkField(stringResource(R.string.task_capability_label), if (icons) IslandIcons.Radar else null,
                                capability, options.capabilities, cell, menuWidth) { next ->
                                capabilityId = next?.id
                                if (next == null || challenge?.capabilityId != null && challenge.capabilityId != next.id) {
                                    challengeId = null
                                }
                            }
                            TaskLinkField(stringResource(R.string.task_challenge_label), if (icons) IslandIcons.Flag else null,
                                challenge, available, cell, menuWidth) { next ->
                                challengeId = next?.id
                                next?.capabilityId?.let { capabilityId = it }
                            }
                        }
                    }
                }
                if (missing) Text(stringResource(R.string.task_link_changed), color = MaterialTheme.colorScheme.error)
                val notesError = if (tooLong) stringResource(R.string.notes_too_long) else null
                IslandField(
                    value = notes,
                    onValueChange = { value ->
                        oversized = value.takeIf { it.length > 100_000 }
                        if (oversized == null) changedNotes = value
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = stringResource(R.string.task_notes), icon = IslandIcons.NotebookPen,
                    minLines = 3, maxLines = 6, errorMessage = notesError
                )
                if (notesError != null) Text(notesError, color = MaterialTheme.colorScheme.error)
                if (task != null) TaskDetails(task, editing = true)
            }
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton(onClick = ::dismiss, modifier = Modifier.weight(1f)) {
                    Text(stringResource(android.R.string.cancel))
                }
                IslandButton(
                    onClick = { onSave(TaskInput(title.trim(), start, end, notes, capability, challenge)) },
                    enabled = valid, modifier = Modifier.weight(1.5f)
                ) { Text(stringResource(if (task == null) R.string.add_task else R.string.save)) }
            }
        }
    }
    if (discarding) IslandDialog(
        onDismissRequest = { discarding = false },
        text = { Text(stringResource(R.string.task_discard_prompt)) },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.task_discard)) } },
        dismissButton = { TextButton(onClick = { discarding = false }) { Text(stringResource(R.string.keep_editing)) } }
    )
    picking?.let { field ->
        val date = if (field == TaskDateField.START) start else end
        TaskDatePicker(field, date, start ?: end ?: today, today, onDismiss = { picking = null }) { next ->
            if (field == TaskDateField.START) {
                start = next
                end = maxOf(next, end ?: next)
            } else {
                end = next
                start = minOf(next, start ?: next)
            }
            picking = null
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TaskDatePicker(
    field: TaskDateField, date: String?, fallback: String, today: String,
    onDismiss: () -> Unit, onConfirm: (String) -> Unit
) {
    val ink = LocalInk.current
    val selection = rememberDatePickerState(
        initialSelectedDateMillis = date?.let(::pickerMillis),
        initialDisplayedMonthMillis = pickerMillis(date ?: fallback),
        yearRange = 100..9999
    )
    val formatter = remember { DatePickerDefaults.dateFormatter() }
    val colors = DatePickerDefaults.colors(
        containerColor = ink.surface, dividerColor = MaterialTheme.colorScheme.outline,
        navigationContentColor = ink.primaryText, weekdayContentColor = ink.secondary,
        todayContentColor = ink.primaryText, todayDateBorderColor = ink.primaryText,
        selectedDayContainerColor = ink.primaryText, selectedDayContentColor = ink.surface,
        selectedYearContainerColor = ink.primaryText, selectedYearContentColor = ink.surface
    )
    DatePickerDialog(
        onDismissRequest = onDismiss, colors = colors, shape = MaterialTheme.shapes.medium, tonalElevation = 0.dp,
        confirmButton = {
            IslandButton(enabled = selection.selectedDateMillis != null, onClick = {
                selection.selectedDateMillis?.let {
                    onConfirm(Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString())
                }
            }) { Text(stringResource(android.R.string.ok)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) } }
    ) {
        DatePicker(selection, modifier = Modifier.verticalScroll(rememberScrollState()),
            colors = colors, dateFormatter = formatter, showModeToggle = false, title = null,
            headline = {
                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(field.label), color = ink.tertiary, style = MaterialTheme.typography.labelMedium)
                        val selected = formatter.formatDate(selection.selectedDateMillis, LocalConfiguration.current.locales[0])
                        Text(selected ?: stringResource(R.string.undated), color = ink.primary,
                            style = MaterialTheme.typography.titleLarge)
                    }
                    TextButton(onClick = {
                        val millis = pickerMillis(today)
                        selection.displayedMonthMillis = millis
                        selection.selectedDateMillis = millis
                    }) { Text(stringResource(R.string.today)) }
                }
            })
    }
}

// Material's selected date is encoded as midnight UTC, regardless of the phone's time zone.
private fun pickerMillis(date: String): Long = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
