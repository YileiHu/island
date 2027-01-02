package com.island.companion

import android.net.Uri
import org.commonmark.ext.autolink.AutolinkExtension
import org.commonmark.ext.gfm.strikethrough.StrikethroughExtension
import org.commonmark.ext.gfm.tables.TablesExtension
import org.commonmark.ext.task.list.items.TaskListItemsExtension
import org.commonmark.node.*
import org.commonmark.parser.Parser
import org.commonmark.parser.delimiter.DelimiterProcessor
import org.commonmark.parser.delimiter.DelimiterRun

internal fun Node.children(): Sequence<Node> = generateSequence(firstChild) { it.next }

internal class Highlight : CustomNode()

// Let CommonMark handle escaping, emphasis nesting and code spans before matching ==…==.
private object HighlightDelimiter : DelimiterProcessor {
    override fun getOpeningCharacter() = '='
    override fun getClosingCharacter() = '='
    override fun getMinLength() = 2

    override fun process(openingRun: DelimiterRun, closingRun: DelimiterRun): Int {
        if (openingRun.length() != 2 || closingRun.length() != 2) return 0
        val mark = Highlight()
        for (node in Nodes.between(openingRun.opener, closingRun.closer)) mark.appendChild(node)
        openingRun.opener.insertAfter(mark)
        return 2
    }
}

private val reader by lazy {
    Parser.builder()
        .postProcessor(::extractReferences)
        .extensions(listOf(
            TablesExtension.builder().maxCells(4096).build(),
            StrikethroughExtension.builder().requireTwoTildes(true).build(),
            TaskListItemsExtension.create(),
            AutolinkExtension.create()
        ))
        .customDelimiterProcessor(HighlightDelimiter)
        .maxOpenBlockParsers(16)
        .build()
}

// Keep aliases and default titles aligned with src/components/editor/callouts.ts.
internal enum class CalloutKind(vararg val aliases: String) {
    NOTE, ABSTRACT("summary", "tldr"), INFO, TODO, TIP("hint", "important"),
    SUCCESS("check", "done"), QUESTION("help", "faq"), WARNING("caution", "attention"),
    FAILURE("fail", "missing"), DANGER, ERROR, BUG, EXAMPLE, QUOTE("cite")
}

internal class MarkdownCallout(val kind: CalloutKind, val fold: String) : CustomBlock()
internal class MarkdownPhoto(val id: String) : CustomBlock()

private val calloutHeader = Regex("""^\[!([\w-]+)]([+-]?)\s*(.*)$""")

// A quote's header and first body line usually belong to the same paragraph. Move
// nodes instead of flattening the title, so inline markup and nested blocks survive.
private fun BlockQuote.asCallout(): MarkdownCallout? {
    val title = firstChild as? Paragraph ?: return null
    val first = title.firstChild as? Text ?: return null
    val match = calloutHeader.matchEntire(first.literal) ?: return null
    val type = match.groupValues[1].lowercase()
    val kind = CalloutKind.entries.firstOrNull { it.name.lowercase() == type || type in it.aliases }
        ?: return null
    val callout = MarkdownCallout(kind, match.groupValues[2])
    val lineBreak = title.children().firstOrNull { it is SoftLineBreak || it is HardLineBreak }
    if (lineBreak != null) {
        val body = Paragraph()
        while (lineBreak.next != null) body.appendChild(lineBreak.next)
        lineBreak.unlink()
        if (body.firstChild != null) title.insertAfter(body)
    }
    first.literal = match.groupValues[3]
    if (first.literal.isBlank() && first.next == null) {
        first.literal = if (type == "tldr") type.uppercase() else type.replaceFirstChar { it.titlecase() }
    }
    while (firstChild != null) callout.appendChild(firstChild)
    insertAfter(callout)
    unlink()
    return callout
}

private val wikiImage = Regex("""!\[\[([^\]|\r\n]+)(?:\|[^\]\r\n]*)?]]""")
// Use the reference-to-ID map captured with the draft. Rearranging a paragraph
// must not show another image simply because it is now in the same position.
internal fun parseMarkdown(source: String, photos: Map<String, String> = emptyMap()): List<Node> {
    return try {
        readBlocks(source, photos)
    } catch (_: RuntimeException) {
        listOf(Paragraph().apply { appendChild(Text(source)) })
    } catch (_: StackOverflowError) {
        listOf(Paragraph().apply { appendChild(Text(source)) })
    }
}

private fun readBlocks(source: String, photos: Map<String, String>): List<Node> {
    val root = reader.parse(source)
    val attachments = mutableListOf<Pair<Block, String>>()
    fun visit(parent: Node, block: Block) {
        var child = parent.firstChild
        while (child != null) {
            val next = child.next
            val node = (child as? BlockQuote)?.asCallout() ?: child
            val owner = node as? Block ?: block
            if (photos.isNotEmpty()) when (node) {
                is Image -> photos[Uri.decode(node.destination).trim()]?.let {
                    attachments.add(owner to it)
                    node.unlink()
                }
                is Text -> if (node.literal.contains("![[")) {
                    node.literal = wikiImage.replace(node.literal) { match ->
                        val id = photos[match.groupValues[1].trim()] ?: return@replace match.value
                        attachments.add(owner to id)
                        ""
                    }
                }
            }
            if (node !is Image && node.firstChild != null) visit(node, owner)
            child = next
        }
    }
    visit(root, root as Document)
    for ((anchor, id) in attachments.asReversed()) anchor.insertAfter(MarkdownPhoto(id))
    return root.children().filterNot { it is LinkReferenceDefinition }.toList()
}
