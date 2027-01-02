package com.island.companion

import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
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
        task.capability?.takeUnless { editing }?.let { stringResource(R.string.task_capability, it) },
        task.challenge?.takeUnless { editing }?.let { stringResource(R.string.task_challenge, it) },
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
private fun TaskProperty(
    label: String, value: String?, placeholder: String, icon: ImageVector, onClick: () -> Unit,
    onClear: (() -> Unit)? = null
) {
    val ink = LocalInk.current
    val focus = LocalFocusManager.current
    Surface(
        onClick = { focus.clearFocus(); onClick() },
        shape = MaterialTheme.shapes.small, color = ink.elevated,
        border = BorderStroke(1.dp, ink.line), modifier = Modifier.fillMaxWidth()
    ) {
        Row(Modifier.heightIn(min = 54.dp).padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, Modifier.size(18.dp), tint = ink.primaryText)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f).padding(vertical = 7.dp)) {
                Text(label, style = MaterialTheme.typography.labelMedium, color = ink.tertiary)
                Text(value ?: placeholder, color = if (value == null) ink.tertiary else ink.primary,
                    style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (onClear != null && value != null) {
                IconButton(onClick = onClear) {
                    Icon(IslandIcons.X, stringResource(R.string.clear_task_dates), Modifier.size(16.dp), tint = ink.secondary)
                }
            } else {
                Icon(IslandIcons.ChevronDown, null, Modifier.padding(horizontal = 16.dp).size(16.dp), tint = ink.tertiary)
            }
        }
    }
}

@Composable
private fun TaskLinkField(
    label: String, icon: ImageVector, selected: TaskOption?, choices: List<TaskOption>,
    onSelect: (TaskOption?) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val none = stringResource(R.string.task_no_link)
    fun choose(next: TaskOption?) {
        expanded = false
        onSelect(next)
    }
    Box {
        TaskProperty(label, selected?.label, none, icon, onClick = { expanded = true })
        IslandMenu(expanded, { expanded = false }) {
            IslandMenuItem(none, checked = selected == null) { choose(null) }
            if (selected != null && choices.none { it.id == selected.id }) {
                IslandMenuItem(selected.label, checked = true) { expanded = false }
            }
            if (choices.isEmpty()) {
                Text(stringResource(R.string.task_no_choices, label),
                    Modifier.padding(horizontal = 18.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.bodySmall, color = LocalInk.current.tertiary)
            }
            for ((group, options) in choices.groupBy { it.group }) {
                Text(group, Modifier.padding(start = 18.dp, end = 12.dp, top = 8.dp, bottom = 2.dp),
                    style = MaterialTheme.typography.labelMedium, color = LocalInk.current.tertiary)
                for (option in options) {
                    IslandMenuItem(option.label, checked = option.id == selected?.id) { choose(option) }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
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
    IslandDialog(
        onDismissRequest = ::dismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(if (task == null) R.string.add_task else R.string.edit_task), Modifier.weight(1f))
                if (task != null) IslandBadge(stringResource(if (task.completed) R.string.completed_tasks else R.string.task_open))
            }
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                IslandField(
                    value = title,
                    onValueChange = { if (it.length <= 500 || it.length < title.length) title = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.new_task)) },
                    singleLine = true, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next)
                )
                for (field in TaskDateField.entries) {
                    TaskProperty(
                        stringResource(field.label), if (field == TaskDateField.START) start else end,
                        stringResource(R.string.undated), IslandIcons.CalendarDays,
                        onClick = { picking = field }, onClear = ::clearDates
                    )
                }
                TaskLinkField(stringResource(R.string.task_capability_label), IslandIcons.Sprout,
                    capability, options.capabilities) { next ->
                    capabilityId = next?.id
                    if (next == null || challenge?.capabilityId != null && challenge.capabilityId != next.id) {
                        challengeId = null
                    }
                }
                TaskLinkField(stringResource(R.string.task_challenge_label), IslandIcons.Flag,
                    challenge, available) { next ->
                    challengeId = next?.id
                    next?.capabilityId?.let { capabilityId = it }
                }
                if (missing) Text(stringResource(R.string.task_link_changed), color = MaterialTheme.colorScheme.error)
                IslandField(
                    value = notes,
                    onValueChange = { value ->
                        oversized = value.takeIf { it.length > 100_000 }
                        if (oversized == null) changedNotes = value
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.task_notes)) },
                    minLines = 3, maxLines = 6, isError = tooLong
                )
                if (tooLong) Text(stringResource(R.string.notes_too_long), color = MaterialTheme.colorScheme.error)
                if (task != null) TaskDetails(task, editing = true)
            }
        },
        confirmButton = {
            IslandButton(onClick = { onSave(TaskInput(title.trim(), start, end, notes, capability, challenge)) },
                enabled = valid) { Text(stringResource(if (task == null) R.string.add_task else R.string.save)) }
        },
        dismissButton = { TextButton(onClick = ::dismiss) { Text(stringResource(android.R.string.cancel)) } }
    )
    if (discarding) IslandDialog(
        onDismissRequest = { discarding = false },
        text = { Text(stringResource(R.string.task_discard_prompt)) },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.task_discard)) } },
        dismissButton = { TextButton(onClick = { discarding = false }) { Text(stringResource(R.string.keep_editing)) } }
    )
    picking?.let { field ->
        val date = if (field == TaskDateField.START) start else end
        val selection = rememberDatePickerState(
            initialSelectedDateMillis = date?.let(::pickerMillis),
            initialDisplayedMonthMillis = pickerMillis(date ?: start ?: end ?: today),
            yearRange = 100..9999
        )
        DatePickerDialog(
            onDismissRequest = { picking = null },
            confirmButton = {
                IslandButton(enabled = selection.selectedDateMillis != null, onClick = {
                    selection.selectedDateMillis?.let {
                        val next = Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString()
                        if (field == TaskDateField.START) {
                            start = next
                            end = maxOf(next, end ?: next)
                        } else {
                            end = next
                            start = minOf(next, start ?: next)
                        }
                    }
                    picking = null
                }) { Text(stringResource(android.R.string.ok)) }
            },
            dismissButton = {
                TextButton(onClick = { picking = null }) { Text(stringResource(android.R.string.cancel)) }
            }
        ) {
            DatePicker(selection, showModeToggle = false, title = {
                Text(stringResource(field.label), Modifier.padding(start = 24.dp, top = 16.dp))
            })
        }
    }
}

// Material's selected date is encoded as midnight UTC, regardless of the phone's time zone.
private fun pickerMillis(date: String): Long = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
