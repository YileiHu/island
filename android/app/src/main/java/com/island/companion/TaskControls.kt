package com.island.companion

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DateRange
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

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

@Composable
internal fun TaskDisplayMenu(
    range: TaskDisplayRange,
    showCompleted: Boolean,
    onRange: (TaskDisplayRange) -> Unit,
    onShowCompleted: (Boolean) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val active = showCompleted || range != TaskDisplayRange.ALL
    Box {
        IconButton(
            onClick = { expanded = true },
            colors = IconButtonDefaults.iconButtonColors(contentColor = if (active) colors.primary else colors.onSurfaceVariant)
        ) {
            Icon(Icons.Outlined.MoreVert, contentDescription = stringResource(R.string.task_display))
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            for (item in TaskDisplayRange.entries) {
                val isCurrent = item == range
                DropdownMenuItem(
                    text = { Text(stringResource(item.label)) },
                    leadingIcon = { RadioButton(selected = isCurrent, onClick = null) },
                    modifier = Modifier.semantics {
                        role = Role.RadioButton
                        selected = isCurrent
                    },
                    onClick = {
                        onRange(item)
                        expanded = false
                    }
                )
            }
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text(stringResource(R.string.show_completed_tasks)) },
                leadingIcon = { Checkbox(checked = showCompleted, onCheckedChange = null) },
                modifier = Modifier.semantics {
                    role = Role.Checkbox
                    toggleableState = ToggleableState(showCompleted)
                },
                onClick = {
                    onShowCompleted(!showCompleted)
                    expanded = false
                }
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CreateTaskDialog(today: String, onDismiss: () -> Unit, onCreate: (String, String?) -> Unit) {
    var title by rememberSaveable { mutableStateOf("") }
    var date by rememberSaveable { mutableStateOf<String?>(null) }
    var pickingDate by rememberSaveable { mutableStateOf(false) }

    if (pickingDate) {
        val selection = rememberDatePickerState(
            initialSelectedDateMillis = date?.let(::pickerMillis),
            initialDisplayedMonthMillis = pickerMillis(date ?: today)
        )
        DatePickerDialog(
            onDismissRequest = { pickingDate = false },
            confirmButton = {
                TextButton(enabled = selection.selectedDateMillis != null, onClick = {
                    date = selection.selectedDateMillis?.let {
                        Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString()
                    }
                    pickingDate = false
                }) { Text(stringResource(android.R.string.ok)) }
            },
            dismissButton = {
                TextButton(onClick = { pickingDate = false }) { Text(stringResource(android.R.string.cancel)) }
            }
        ) { DatePicker(selection, showModeToggle = false) }
    } else {
        fun submit() {
            if (title.isNotBlank()) onCreate(title.trim(), date)
        }
        AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text(stringResource(R.string.add_task)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it.take(500) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text(stringResource(R.string.new_task)) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { submit() })
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { pickingDate = true }) {
                            Icon(Icons.Outlined.DateRange, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text(date ?: stringResource(R.string.choose_task_date))
                        }
                        if (date != null) IconButton(onClick = { date = null }) {
                            Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.clear_task_date))
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = ::submit, enabled = title.isNotBlank()) { Text(stringResource(R.string.add_task)) }
            },
            dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
}

// Material's selected date is encoded as midnight UTC, regardless of the phone's time zone.
private fun pickerMillis(date: String): Long = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
