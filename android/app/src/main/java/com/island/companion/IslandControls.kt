package com.island.companion

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.zIndex
import kotlin.math.roundToInt

@Composable
internal fun IslandSectionHeading(label: String, count: Int? = null, modifier: Modifier = Modifier) {
    val ink = LocalInk.current
    Row(
        modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 12.dp, bottom = 8.dp)
            .semantics(mergeDescendants = true) { heading() },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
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
internal fun IslandCheckMark(checked: Boolean) {
    val ink = LocalInk.current
    val shape = MaterialTheme.shapes.extraSmall
    val fill by animateColorAsState(if (checked) ink.primaryMuted else ink.primaryMuted.copy(alpha = 0f),
        islandFeedback(), label = "task fill")
    val edge by animateColorAsState(if (checked) ink.primaryText else ink.muted,
        islandFeedback(), label = "task edge")
    Box(
        Modifier.size(20.dp).background(fill, shape).border(1.dp, edge, shape),
        contentAlignment = Alignment.Center
    ) {
        Icon(IslandIcons.Check, null, Modifier.size(15.dp).islandCheck(checked), tint = ink.primaryText)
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
    val fill by animateColorAsState(if (active) ink.primaryMuted else ink.primaryMuted.copy(alpha = 0f),
        islandFeedback(), label = "selection")
    val edge by animateColorAsState(if (active) ink.primaryBorder else ink.primaryBorder.copy(alpha = 0f),
        islandFeedback(), label = "edge")
    return background(fill, shape).border(1.dp, edge, shape)
}

// Keep the touch targets at least 48dp high, independent of the visible track.
@Composable
internal fun <T> IslandFilterRow(
    options: List<T>, current: T, label: String, title: @Composable (T) -> String, onSelect: (T) -> Unit
) {
    val ink = LocalInk.current
    val palette = LocalPalette.current
    val density = LocalDensity.current
    val selected = options.indexOf(current)
    if (selected < 0) return
    val labels = options.map { title(it) }
    val style = MaterialTheme.typography.labelMedium.copy(
        letterSpacing = .01f.em, lineHeight = MaterialTheme.typography.bodySmall.lineHeight,
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
    )
    val measurer = rememberTextMeasurer()
    // Measure the selected type once for every column, even when the shortest label is active.
    val widest = remember(labels, style, measurer, density) {
        labels.maxOf { measurer.measure(it, style, softWrap = false).size.width }
    }
    val height = with(density) { maxOf(34.dp, style.lineHeight.toDp() + 16.dp) }
    val gap = 2.dp
    val dark = ink === palette.dark
    val rail = if (dark) ink.elevated else ink.secondary.copy(alpha = .045f).compositeOver(ink.elevated)
    val raised = if (dark) ink.primaryText.copy(alpha = .14f).compositeOver(ink.elevated)
        else palette.accent.copy(alpha = .09f).compositeOver(ink.elevated)
    val highlight = palette.light.elevated.copy(alpha = if (dark) .06f else .38f)
    val position = animateFloatAsState(selected.toFloat(), islandMovement(), label = "selected segment")
    val scroll = rememberScrollState()
    BoxWithConstraints(
        Modifier.fillMaxWidth().zIndex(1f).background(ink.base)
            .padding(horizontal = 16.dp).clipToBounds(),
        contentAlignment = Alignment.Center
    ) {
        // Compress the side padding first. At large font scales let the whole row scroll.
        val gapPx = with(density) { gap.roundToPx() }
        val available = (constraints.maxWidth - (options.size + 1) * gapPx) / options.size
        val widthPx = with(density) {
            minOf(available, widest + 28.dp.roundToPx()).coerceAtLeast(maxOf(48.dp.roundToPx(), widest + 16.dp.roundToPx()))
        }
        val width = with(density) { widthPx.toDp() }
        val stride = widthPx + gapPx
        val viewport = scroll.viewportSize
        LaunchedEffect(selected, stride, viewport) {
            if (viewport <= 0) return@LaunchedEffect
            val start = selected * stride
            val end = start + stride + gapPx
            val target = when {
                start < scroll.value -> start
                end > scroll.value + viewport -> end - viewport
                else -> return@LaunchedEffect
            }
            scroll.animateScrollTo(target, islandMovement())
        }
        Box(contentAlignment = Alignment.Center) {
            Spacer(Modifier.matchParentSize().padding(horizontal = 3.dp).wrapContentHeight().height(height - 2.dp)
                .background(rail, CircleShape).background(Brush.verticalGradient(
                    listOf(ink.overlay.copy(alpha = .05f), ink.overlay.copy(alpha = 0f)),
                    endY = with(density) { 2.dp.toPx() }
                ), CircleShape).border(1.dp, if (dark) ink.strong else ink.line, CircleShape))
            Box(
                Modifier.horizontalScroll(scroll).selectableGroup().semantics { contentDescription = label },
                contentAlignment = Alignment.CenterStart
            ) {
                Spacer(Modifier.offset { IntOffset(1.dp.roundToPx() + (position.value * stride).roundToInt(), 0) }
                    .width(width + gap).height(height + 2.dp).shadow(1.dp, CircleShape)
                    .background(raised).background(Brush.verticalGradient(listOf(highlight, highlight.copy(alpha = 0f))))
                    .border(1.dp, ink.primaryText.copy(alpha = .32f), CircleShape))
                Row(Modifier.padding(horizontal = gap).height(maxOf(48.dp, height + 4.dp)),
                    horizontalArrangement = Arrangement.spacedBy(gap)) {
                    options.forEachIndexed { index, item ->
                        FilterOption(labels[index], selected == index, style, height, Modifier.width(width)) {
                            if (index != selected) onSelect(item)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterOption(
    title: String, active: Boolean, style: TextStyle, height: Dp, modifier: Modifier, onSelect: () -> Unit
) {
    val ink = LocalInk.current
    val interaction = remember(title) { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val focused by interaction.collectIsFocusedAsState()
    val color by animateColorAsState(if (active) ink.primaryText else ink.secondary, islandFeedback(), label = "label")
    val feedback by animateColorAsState(
        if (pressed || focused) ink.primaryMuted else ink.primaryMuted.copy(alpha = 0f),
        islandFeedback(pressed), label = "segment press"
    )
    Box(
        modifier.fillMaxHeight().selectable(
            selected = active, role = Role.RadioButton, interactionSource = interaction,
            indication = null, onClick = onSelect
        ),
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier.fillMaxWidth().height(height).background(feedback, CircleShape)
                .then(if (focused) Modifier.border(1.dp, ink.primaryText, CircleShape) else Modifier),
            contentAlignment = Alignment.Center
        ) {
            // A small optical offset balances the recessed upper edge.
            Text(title, Modifier.offset(y = .5.dp), color = color, maxLines = 1, style = style,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
        }
    }
}

@Composable
internal fun IslandMenu(
    expanded: Boolean, dismiss: () -> Unit, modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    val ink = LocalInk.current
    DropdownMenu(
        expanded = expanded, onDismissRequest = dismiss,
        modifier = modifier.widthIn(min = 168.dp, max = 320.dp).heightIn(max = 320.dp),
        shape = MaterialTheme.shapes.medium, containerColor = ink.elevated,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline), tonalElevation = 0.dp, shadowElevation = 8.dp,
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
    if (danger) HorizontalDivider(Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
        color = MaterialTheme.colorScheme.outline)
    val action = if (checked == null) Modifier.clickable(role = Role.Button, onClick = onClick)
        else Modifier.selectable(selected = checked, role = Role.RadioButton, onClick = onClick)
    // Let long choices and enlarged type grow beyond the single-line menu height.
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 4.dp).clip(shape)
            .then(if (checked == true) Modifier.islandSelection(true, shape) else Modifier)
            .then(action).heightIn(min = 44.dp).padding(horizontal = 12.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(18.dp), tint = if (danger || checked == true) color else ink.secondary)
        Text(label, Modifier.weight(1f), color = color, style = MaterialTheme.typography.bodyMedium)
        if (checked == true) Icon(IslandIcons.Check, null, Modifier.size(16.dp), tint = color)
    }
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

// A fixed label and a single text column keep editable and selectable values on the same grid.
@Composable
internal fun IslandFieldFrame(
    label: String?, icon: ImageVector?, modifier: Modifier = Modifier,
    focused: Boolean = false, invalid: Boolean = false, enabled: Boolean = true,
    trailing: @Composable (() -> Unit)? = null, content: @Composable () -> Unit
) {
    val ink = LocalInk.current
    val shape = MaterialTheme.shapes.small
    val edge by animateColorAsState(when {
        invalid -> ink.danger
        focused -> ink.primaryText
        else -> MaterialTheme.colorScheme.outline
    }, islandFeedback(), label = "field focus")
    Row(
        modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape)
            .background(if (enabled) ink.elevated else ink.hover)
            .border(if (focused || invalid) 2.dp else 1.dp, edge, shape)
            .padding(start = 12.dp, end = if (trailing == null) 12.dp else 0.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Box(Modifier.align(Alignment.Top).heightIn(min = 48.dp), contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(18.dp), tint = if (enabled) ink.primaryText else ink.muted)
            }
            Spacer(Modifier.width(10.dp))
        }
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            if (label != null) Text(label, style = MaterialTheme.typography.labelMedium,
                color = if (focused || invalid) edge else ink.tertiary)
            content()
        }
        trailing?.invoke()
    }
}

@Composable
internal fun IslandField(
    value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier,
    label: String? = null, placeholder: String? = null, icon: ImageVector? = null, enabled: Boolean = true,
    singleLine: Boolean = false, minLines: Int = 1, maxLines: Int = if (singleLine) 1 else Int.MAX_VALUE,
    errorMessage: String? = null, trailing: @Composable (() -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default, keyboardActions: KeyboardActions = KeyboardActions.Default
) {
    val ink = LocalInk.current
    val interactions = remember { MutableInteractionSource() }
    val focused by interactions.collectIsFocusedAsState()
    val style = MaterialTheme.typography.bodyMedium
    BasicTextField(
        value = value, onValueChange = onValueChange, enabled = enabled,
        modifier = modifier.semantics {
            if (errorMessage != null) error(errorMessage)
            if (label == null && placeholder != null && value.isNotEmpty()) contentDescription = placeholder
        },
        singleLine = singleLine, minLines = minLines, maxLines = maxLines,
        keyboardOptions = keyboardOptions, keyboardActions = keyboardActions,
        textStyle = style.copy(color = if (enabled) ink.primary else ink.muted),
        cursorBrush = SolidColor(if (errorMessage != null) ink.danger else ink.primaryText),
        interactionSource = interactions,
        decorationBox = { input ->
            IslandFieldFrame(label, icon, focused = focused, invalid = errorMessage != null, enabled = enabled,
                trailing = trailing) {
                Box(Modifier.fillMaxWidth()) {
                    if (value.isEmpty() && placeholder != null) Text(placeholder, color = ink.tertiary, style = style,
                        maxLines = maxLines, overflow = TextOverflow.Ellipsis)
                    input()
                }
            }
        }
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
