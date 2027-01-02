package com.island.companion

import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.commonmark.ext.gfm.strikethrough.Strikethrough
import org.commonmark.ext.gfm.tables.TableBlock
import org.commonmark.ext.gfm.tables.TableCell
import org.commonmark.ext.task.list.items.TaskListItemMarker
import org.commonmark.node.*
import org.commonmark.node.Text as MdText

// Only the visible screen owns this parse. Never put source or ASTs in saved instance state.
@Composable
internal fun rememberMarkdown(source: String) = rememberReading(source) { parseMarkdown(source) }

@Composable
internal fun rememberReading(input: Any, parse: () -> List<Node>): List<Node>? {
    if (LocalInspectionMode.current) return remember(input) { parse() }
    return key(input) {
        produceState<List<Node>?>(null) {
            value = withContext(Dispatchers.Default) { parse() }
        }.value
    }
}

@Composable
internal fun MarkdownModeButton(sourceVisible: Boolean, toggle: () -> Unit) {
    TextButton(onClick = toggle) {
        Text(stringResource(if (sourceVisible) R.string.md_read else R.string.md_source))
    }
}

@Composable
internal fun MarkdownSource(source: String) {
    SelectionContainer { Text(source, style = MaterialTheme.typography.bodyLarge) }
}

@Composable
internal fun IslandMarkdown(nodes: List<Node>, photo: @Composable (String) -> Unit = {}) {
    SelectionContainer {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (node in nodes) MarkdownBlock(node, photo)
        }
    }
}

@Composable
private fun MarkdownBlock(node: Node, photo: @Composable (String) -> Unit) {
    val type = MaterialTheme.typography
    val ink = LocalInk.current
    when (node) {
        is Paragraph -> InlineText(node, type.bodyLarge)
        is Heading -> {
            val style = when (node.level) {
                1 -> type.headlineSmall
                2 -> type.titleLarge
                3 -> type.bodyLarge.copy(fontWeight = FontWeight.SemiBold)
                4 -> type.titleMedium
                5 -> type.titleSmall
                else -> type.labelLarge
            }
            InlineText(node, style, Modifier.padding(top = 4.dp).semantics { heading() },
                color = if (node.level <= 2) ink.primaryText else ink.primary)
        }
        is ListBlock -> MarkdownList(node, photo)
        is MarkdownCallout -> Callout(node, photo)
        is BlockQuote -> Column(
            Modifier.fillMaxWidth().drawBehind {
                drawRect(ink.primaryBorder, size = Size(3.dp.toPx(), size.height))
            }.padding(start = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            for (child in node.children()) MarkdownBlock(child, photo)
        }
        is ThematicBreak -> IslandRule()
        is FencedCodeBlock -> CodeBlock(node.literal, node.info.orEmpty().takeWhile { !it.isWhitespace() })
        is IndentedCodeBlock -> CodeBlock(node.literal)
        is TableBlock -> MarkdownTable(node)
        is MarkdownPhoto -> photo(node.id)
        is HtmlBlock -> Text(node.literal.trimEnd(), style = type.bodyLarge)
    }
}

@Composable
private fun MarkdownList(list: ListBlock, photo: @Composable (String) -> Unit) {
    val ink = LocalInk.current
    val start = (list as? OrderedList)?.markerStartNumber ?: 1
    Column(verticalArrangement = Arrangement.spacedBy(if (list.isTight) 4.dp else 8.dp)) {
        for ((index, item) in list.children().withIndex()) {
            val task = item.firstChild as? TaskListItemMarker
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (task != null) {
                    Box(Modifier.padding(top = 3.dp).semantics {
                        role = Role.Checkbox
                        toggleableState = ToggleableState(task.isChecked)
                        disabled()
                    }) { IslandCheckMark(task.isChecked) }
                } else {
                    Text(if (list is OrderedList) (start + index).toString() + "." else "•",
                        Modifier.widthIn(min = 14.dp), textAlign = TextAlign.End,
                        color = ink.accent2Text, style = MaterialTheme.typography.bodyLarge)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (part in item.children()) {
                        if (part is Paragraph && task?.isChecked == true) {
                            InlineText(part, MaterialTheme.typography.bodyLarge, color = ink.tertiary)
                        } else if (part !is TaskListItemMarker) MarkdownBlock(part, photo)
                    }
                }
            }
        }
    }
}

@Composable
private fun Callout(node: MarkdownCallout, photo: @Composable (String) -> Unit) {
    val ink = LocalInk.current
    val (icon, tint) = when (node.kind) {
        CalloutKind.NOTE -> IslandIcons.Pencil to ink.primaryText
        CalloutKind.ABSTRACT -> IslandIcons.ListChecks to ink.accent2Text
        CalloutKind.INFO -> IslandIcons.Info to ink.info
        CalloutKind.TODO -> IslandIcons.CircleCheck to ink.info
        CalloutKind.TIP -> IslandIcons.Lightbulb to ink.success
        CalloutKind.SUCCESS -> IslandIcons.Check to ink.success
        CalloutKind.QUESTION -> IslandIcons.CircleQuestionMark to ink.attention
        CalloutKind.WARNING -> IslandIcons.TriangleAlert to ink.warning
        CalloutKind.FAILURE -> IslandIcons.CircleX to ink.danger
        CalloutKind.DANGER -> IslandIcons.Zap to ink.danger
        CalloutKind.ERROR -> IslandIcons.OctagonAlert to ink.danger
        CalloutKind.BUG -> IslandIcons.Bug to ink.danger
        CalloutKind.EXAMPLE -> IslandIcons.List to ink.accent2Text
        CalloutKind.QUOTE -> IslandIcons.Quote to ink.tertiary
    }
    val title = node.firstChild
    val foldable = node.fold.isNotEmpty() && title.next != null
    var expanded by rememberSaveable(node.kind, node.fold) { mutableStateOf(node.fold != "-") }
    Surface(
        Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.small,
        color = tint.copy(alpha = .08f), border = BorderStroke(1.dp, tint.copy(alpha = .3f))
    ) {
        Column {
            val action = if (foldable) Modifier.clickable(
                role = Role.Button,
                onClickLabel = stringResource(if (expanded) R.string.md_collapse else R.string.md_expand)
            ) { expanded = !expanded } else Modifier
            Row(
                Modifier.fillMaxWidth().then(action).heightIn(min = if (foldable) 48.dp else 40.dp)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(icon, null, Modifier.size(18.dp), tint = tint)
                InlineText(title, MaterialTheme.typography.titleMedium, Modifier.weight(1f))
                if (foldable) Icon(IslandIcons.ChevronDown, null, Modifier.size(16.dp).islandDisclosure(expanded),
                    tint = ink.tertiary)
            }
            if (title.next != null && expanded) {
                Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (child in node.children().drop(1)) MarkdownBlock(child, photo)
                }
            }
        }
    }
}

@Composable
private fun CodeBlock(code: String, language: String = "") {
    val ink = LocalInk.current
    Surface(Modifier.fillMaxWidth(), color = ink.hover, shape = MaterialTheme.shapes.small) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (language.isNotBlank()) Text(language, color = ink.tertiary, style = MaterialTheme.typography.labelMedium)
            Text(rememberHighlightedCode(code.removeSuffix("\n"), language),
                Modifier.horizontalScroll(rememberScrollState()).widthIn(max = 4096.dp),
                color = ink.primary, style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace))
        }
    }
}

@Composable
private fun MarkdownTable(table: TableBlock) {
    val ink = LocalInk.current
    val rows = remember(table) { table.children().flatMap { it.children() }.toList() }
    val columns = rows.firstOrNull()?.children()?.count() ?: return
    if (columns == 0) return
    Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.small, color = ink.surface,
        border = BorderStroke(1.dp, ink.line)) {
        BoxWithConstraints {
            val width = (maxWidth / columns).coerceAtLeast(104.dp)
            Column(Modifier.horizontalScroll(rememberScrollState())) {
                for ((index, row) in rows.withIndex()) {
                    Row(if (index % 2 == 0) Modifier.background(ink.hover) else Modifier) {
                        for (cell in row.children().filterIsInstance<TableCell>()) {
                            val align = when (cell.alignment) {
                                TableCell.Alignment.CENTER -> TextAlign.Center
                                TableCell.Alignment.RIGHT -> TextAlign.End
                                else -> TextAlign.Start
                            }
                            val style = if (cell.isHeader) MaterialTheme.typography.titleSmall
                                else MaterialTheme.typography.bodyMedium
                            InlineText(cell, style.copy(textAlign = align),
                                Modifier.width(width).padding(horizontal = 10.dp, vertical = 8.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InlineText(
    node: Node, style: TextStyle, modifier: Modifier = Modifier, color: Color = LocalInk.current.primary
) {
    val ink = LocalInk.current
    val highlight = LocalPalette.current.emphasis.copy(alpha = .24f)
    val image = stringResource(R.string.md_image)
    val navigation = LocalMarkdownNavigation.current
    val labels = referenceLabels()
    val text = remember(node, ink, highlight, image, navigation, labels) {
        buildAnnotatedString { appendInline(node, ink, highlight, image, navigation, labels) }
    }
    if (text.isNotEmpty() || node is TableCell) Text(text, modifier, color = color, style = style)
}

private val lineBreakTag = Regex("""<br\s*/?>""", RegexOption.IGNORE_CASE)

private fun AnnotatedString.Builder.appendInline(
    parent: Node, ink: IslandColors, highlight: Color, image: String,
    navigation: MarkdownNavigation, labels: Map<String, String>
) {
    for (child in parent.children()) {
        fun content() = appendInline(child, ink, highlight, image, navigation, labels)
        when (child) {
            is MdText -> append(child.literal)
            is SoftLineBreak, is HardLineBreak -> append('\n')
            is StrongEmphasis -> withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { content() }
            is Emphasis -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { content() }
            is Strikethrough -> withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) { content() }
            is Highlight -> withStyle(SpanStyle(background = highlight)) { content() }
            is Code -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = ink.hover)) {
                append(child.literal)
            }
            is MarkdownReference -> appendReference(child, ink, navigation, labels)
            is Link -> {
                val ref = parseReference(child.destination)
                val uri = Uri.parse(child.destination)
                if (ref != null) {
                    appendReference(ref, ink, navigation, labels) { content() }
                } else if (uri.scheme?.lowercase() in setOf("http", "https") && !uri.host.isNullOrBlank()) {
                    val link = SpanStyle(color = ink.primaryText, textDecoration = TextDecoration.Underline)
                    withLink(LinkAnnotation.Url(child.destination, TextLinkStyles(style = link))) { content() }
                } else content()
            }
            is Image -> withStyle(SpanStyle(color = ink.tertiary)) {
                if (child.firstChild == null) append(image) else content()
            }
            is HtmlInline -> append(if (lineBreakTag.matches(child.literal)) "\n" else child.literal)
            else -> content()
        }
    }
}
