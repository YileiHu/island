package com.island.companion

import android.net.Uri
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp

private fun TextFieldValue.insert(value: String, start: Int = value.length, end: Int = start): TextFieldValue {
    val from = selection.min
    return TextFieldValue(text.replaceRange(from, selection.max, value), TextRange(from + start, from + end))
}

private fun TextFieldValue.wrap(marker: String): TextFieldValue {
    val from = selection.min
    val to = selection.max
    val selected = text.substring(from, to)
    if (from >= marker.length && text.startsWith(marker, from - marker.length) && text.startsWith(marker, to)) {
        return copy(selection = TextRange(from - marker.length, to + marker.length)).insert(selected, 0, selected.length)
    }
    return insert(marker + selected + marker, marker.length, marker.length + selected.length)
}

// Operate on full selected lines. A selection ending at column zero does not
// include the line below it. A second tap removes a matching prefix.
private fun TextFieldValue.linesWith(prefix: String): TextFieldValue {
    val from = text.lastIndexOf('\n', selection.min - 1) + 1
    val last = if (selection.collapsed) selection.max else selection.max - 1
    val to = text.indexOf('\n', last).let { if (it < 0) text.length else it }
    val lines = text.substring(from, to).split('\n')
    val numbered = prefix == "1. "
    val items = lines.mapIndexed { index, _ -> if (numbered) "${index + 1}. " else prefix }
    val remove = lines.indices.all { lines[it].startsWith(items[it]) }
    val next = lines.indices.joinToString("\n") { i ->
        if (remove) lines[i].removePrefix(items[i]) else items[i] + lines[i]
    }
    val cursor = (selection.min - from + if (remove) -prefix.length else prefix.length).coerceIn(0, next.length)
    val range = if (selection.collapsed) TextRange(from + cursor) else TextRange(from, from + next.length)
    return TextFieldValue(text.replaceRange(from, to, next), range)
}

private val backticks = Regex("`+")

private fun TextFieldValue.insertBlock(callout: Boolean): TextFieldValue {
    val selected = text.substring(selection.min, selection.max)
    // A quote can absorb the next unmarked line as a lazy continuation.
    fun gap(at: Int, step: Int): String = when {
        at !in text.indices -> ""
        text[at] != '\n' -> "\n\n"
        text.getOrNull(at + step) == '\n' -> ""
        else -> "\n"
    }
    val fence = if (callout) "" else "`".repeat(maxOf(3, (backticks.findAll(selected)
        .maxOfOrNull { it.value.length } ?: 0) + 1))
    val prefix = gap(selection.min - 1, -1) + if (callout) "> [!tip]\n> " else "$fence\n"
    val body = if (callout) selected.replace("\n", "\n> ") else selected
    val suffix = (if (callout) "" else "\n$fence") + gap(selection.max, 1)
    return insert(prefix + body + suffix, prefix.length, prefix.length + body.length)
}

@Composable
internal fun DiaryToolbar(applyEdit: (TextFieldValue.() -> TextFieldValue) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    val records = LocalMarkdownNavigation.current.catalog?.records.orEmpty()
    Surface(color = LocalInk.current.surface) {
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 4.dp)) {
            @Composable
            fun action(icon: ImageVector, label: Int, edit: TextFieldValue.() -> TextFieldValue) {
                IconButton(onClick = { applyEdit(edit) }) {
                    Icon(icon, stringResource(label), Modifier.size(20.dp), tint = LocalInk.current.secondary)
                }
            }
            action(IslandIcons.Heading2, R.string.md_heading) { linesWith("## ") }
            action(IslandIcons.Bold, R.string.md_bold) { wrap("**") }
            action(IslandIcons.Italic, R.string.md_italic) { wrap("*") }
            action(IslandIcons.Highlighter, R.string.md_mark) { wrap("==") }
            action(IslandIcons.ListTodo, R.string.md_task) { linesWith("- [ ] ") }
            action(IslandIcons.Lightbulb, R.string.md_callout) { insertBlock(true) }
            IconButton(enabled = records.isNotEmpty(), onClick = { picking = true }) {
                Icon(IslandIcons.AtSign, stringResource(R.string.md_reference), Modifier.size(20.dp))
            }
            action(IslandIcons.List, R.string.md_bullets) { linesWith("- ") }
            action(IslandIcons.ListOrdered, R.string.md_ordered) { linesWith("1. ") }
            action(IslandIcons.Quote, R.string.md_quote) { linesWith("> ") }
            action(IslandIcons.Link, R.string.md_link) {
                val label = text.substring(selection.min, selection.max)
                val link = "[$label](https://)"
                if (label.isEmpty()) insert(link, 1) else insert(link, label.length + 3, link.length - 1)
            }
            action(IslandIcons.Strikethrough, R.string.md_strike) { wrap("~~") }
            action(IslandIcons.Code, R.string.md_inline_code) { wrap("`") }
            action(IslandIcons.SquareCode, R.string.md_code_block) { insertBlock(false) }
        }
    }
    if (picking) {
        var query by remember { mutableStateOf("") }
        val matches = remember(records, query) {
            val term = query.trim()
            records.entries.filter { it.value.title.contains(term, ignoreCase = true) }
        }
        IslandDialog(
            onDismissRequest = { picking = false },
            title = { Text(stringResource(R.string.md_reference)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    IslandField(query, { query = it }, icon = IslandIcons.Search,
                        placeholder = stringResource(R.string.md_search), singleLine = true)
                    if (matches.isEmpty()) Text(stringResource(R.string.md_no_record))
                    val list = key(query) { rememberLazyListState() }
                    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 320.dp), state = list) {
                        items(matches, key = { it.key.first + ":" + it.key.second }) { (key, record) ->
                            IslandMenuItem(record.title, record.section.icon) {
                                picking = false
                                applyEdit {
                                    val alias = text.substring(selection.min, selection.max)
                                        .takeIf { it.isNotBlank() }?.let { "|" + Uri.encode(it) }.orEmpty()
                                    insert("[[island://${key.first}/${key.second}?v=1$alias]]")
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picking = false }) { Text(stringResource(android.R.string.cancel)) } }
        )
    }
}
