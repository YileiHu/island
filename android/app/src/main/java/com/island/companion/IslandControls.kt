package com.island.companion

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.zIndex
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun IslandSectionHeading(label: String, count: Int? = null, modifier: Modifier = Modifier) {
    val ink = LocalInk.current
    Row(
        modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 16.dp, bottom = 8.dp)
            .semantics(mergeDescendants = true) { heading() },
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Spacer(Modifier.size(6.dp).rotate(45f).background(LocalPalette.current.accent2))
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium.copy(
            fontFamily = MaterialTheme.typography.titleLarge.fontFamily
        ))
        if (count != null) Text(count.toString(), style = MaterialTheme.typography.labelMedium, color = ink.tertiary)
    }
}

@Composable
internal fun IslandBadge(label: String) {
    val ink = LocalInk.current
    Surface(
        shape = MaterialTheme.shapes.extraSmall,
        color = ink.primaryMuted, contentColor = ink.primaryText,
        border = BorderStroke(1.dp, ink.primaryBorder)
    ) {
        Text(label, Modifier.padding(horizontal = 6.dp, vertical = 2.dp), maxLines = 1,
            overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
internal fun IslandEmptyState(
    icon: ImageVector, label: String, modifier: Modifier = Modifier, action: @Composable () -> Unit = {}
) {
    Column(
        modifier.padding(horizontal = 16.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically)
    ) {
        Icon(icon, contentDescription = null, tint = LocalInk.current.muted, modifier = Modifier.size(32.dp))
        Text(label, color = LocalInk.current.tertiary, textAlign = TextAlign.Center,
            style = MaterialTheme.typography.bodyMedium)
        action()
    }
}

@Composable
internal fun IslandNotice(label: String) {
    Text(label, Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 10.dp),
        color = LocalInk.current.tertiary, style = MaterialTheme.typography.bodySmall)
}

@Composable
internal fun JoinedShape(first: Boolean, last: Boolean): RoundedCornerShape {
    val radius = LocalPalette.current.radius.card
    return RoundedCornerShape(
        topStart = if (first) radius else 0.dp, topEnd = if (first) radius else 0.dp,
        bottomStart = if (last) radius else 0.dp, bottomEnd = if (last) radius else 0.dp
    )
}

// Mirror the desktop's theme-active fill and inset edge without shifting adjacent controls.
@Composable
internal fun Modifier.islandSelection(active: Boolean, shape: Shape): Modifier {
    val ink = LocalInk.current
    val fill by animateColorAsState(if (active) ink.primaryMuted else ink.primaryMuted.copy(alpha = 0f), label = "selection")
    val edge by animateColorAsState(if (active) ink.primaryBorder else ink.primaryBorder.copy(alpha = 0f), label = "edge")
    return background(fill, shape).border(1.dp, edge, shape)
}

// Preserve the single-choice semantics and scroll position for long, translated section names.
@Composable
internal fun <T> IslandFilterRow(
    options: List<T>, current: T, label: String, title: @Composable (T) -> String, onSelect: (T) -> Unit
) {
    val ink = LocalInk.current
    Box(
        Modifier.fillMaxWidth().zIndex(1f).background(ink.base)
            .padding(horizontal = 16.dp, vertical = 8.dp).clipToBounds(),
        contentAlignment = Alignment.Center
    ) {
        Row(
            Modifier.clip(CircleShape).background(ink.surface).border(1.dp, ink.line, CircleShape)
                .padding(horizontal = 4.dp).horizontalScroll(rememberScrollState())
                .selectableGroup().semantics { contentDescription = label },
            verticalAlignment = Alignment.CenterVertically
        ) {
            for (item in options) {
                val active = current == item
                Box(
                    // The ripple and selection share one clipped surface inside the touch target.
                    Modifier.widthIn(min = 52.dp).heightIn(min = 48.dp).padding(vertical = 4.dp)
                        .clip(CircleShape).islandSelection(active, CircleShape)
                        .selectable(selected = active, role = Role.RadioButton) { onSelect(item) }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(title(item), color = if (active) ink.primaryText else ink.tertiary,
                        maxLines = 1, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
internal fun IslandMenu(expanded: Boolean, dismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val ink = LocalInk.current
    DropdownMenu(
        expanded = expanded, onDismissRequest = dismiss,
        modifier = Modifier.widthIn(min = 176.dp, max = 320.dp),
        shape = MaterialTheme.shapes.medium, containerColor = ink.elevated,
        border = BorderStroke(1.dp, ink.line), tonalElevation = 0.dp, shadowElevation = 8.dp,
        content = content
    )
}

@Composable
internal fun IslandMenuItem(
    label: String, icon: ImageVector? = null, danger: Boolean = false, checked: Boolean? = null,
    onClick: () -> Unit
) {
    val ink = LocalInk.current
    val color = when {
        danger -> ink.danger
        checked == true -> ink.primaryText
        else -> ink.primary
    }
    val shape = MaterialTheme.shapes.small
    if (danger) HorizontalDivider(Modifier.padding(horizontal = 12.dp, vertical = 4.dp), color = ink.line)
    DropdownMenuItem(
        text = { Text(label, style = MaterialTheme.typography.bodyMedium) },
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 6.dp).clip(shape)
            .semantics { if (checked != null) this.selected = checked }
            .then(if (checked == true) Modifier.islandSelection(true, shape) else Modifier),
        leadingIcon = if (icon == null) null else {
            { Icon(icon, null, Modifier.size(18.dp)) }
        },
        trailingIcon = if (checked == true) {
            { Icon(IslandIcons.Check, null, Modifier.size(16.dp)) }
        } else null,
        colors = MenuDefaults.itemColors(
            textColor = color, leadingIconColor = if (danger) color else ink.secondary, trailingIconColor = color
        ),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
    )
}

@Composable
internal fun IslandButton(
    onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit
) {
    val ink = LocalInk.current
    Button(
        onClick = onClick, modifier = modifier, enabled = enabled, content = content,
        shape = MaterialTheme.shapes.small, border = BorderStroke(1.dp, if (enabled) ink.primaryBorder else ink.line),
        colors = ButtonDefaults.buttonColors(containerColor = ink.primaryMuted, contentColor = ink.primaryText),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp)
    )
}

@Composable
internal fun IslandField(
    value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier,
    label: @Composable () -> Unit, enabled: Boolean = true,
    singleLine: Boolean = false, minLines: Int = 1, maxLines: Int = if (singleLine) 1 else Int.MAX_VALUE,
    isError: Boolean = false, leadingIcon: @Composable (() -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default, keyboardActions: KeyboardActions = KeyboardActions.Default
) {
    val ink = LocalInk.current
    OutlinedTextField(
        value = value, onValueChange = onValueChange, modifier = modifier, label = label, enabled = enabled,
        singleLine = singleLine, minLines = minLines, maxLines = maxLines, isError = isError, leadingIcon = leadingIcon,
        keyboardOptions = keyboardOptions, keyboardActions = keyboardActions,
        shape = MaterialTheme.shapes.small, textStyle = MaterialTheme.typography.bodyMedium,
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = ink.elevated, unfocusedContainerColor = ink.elevated,
            focusedBorderColor = ink.primaryText, unfocusedBorderColor = ink.strong,
            unfocusedLabelColor = ink.tertiary, focusedLabelColor = ink.primaryText
        )
    )
}

@Composable
internal fun IslandDialog(
    onDismissRequest: () -> Unit, confirmButton: @Composable () -> Unit,
    dismissButton: @Composable (() -> Unit)? = null, title: @Composable (() -> Unit)? = null,
    text: @Composable () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismissRequest, confirmButton = confirmButton, dismissButton = dismissButton,
        title = title, text = text, shape = MaterialTheme.shapes.medium, tonalElevation = 0.dp,
        containerColor = LocalInk.current.surface, titleContentColor = LocalInk.current.primary,
        textContentColor = LocalInk.current.secondary
    )
}
