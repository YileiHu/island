package com.island.companion

import android.net.Uri
import androidx.compose.runtime.*
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import org.commonmark.node.AbstractVisitor
import org.commonmark.node.CustomNode
import org.commonmark.node.Image
import org.commonmark.node.Link
import org.commonmark.node.Node
import org.commonmark.node.Text

// Mirrors shared/objectUri.ts and lib/objectMarkdown.ts. Only record IDs in the
// current catalog can be opened. File identifiers never leave the reader.
private const val uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"
private val recordUri = Regex("""island://(task|season|capability|challenge|artifact)/($uuid)\?v=1""")
private val fileUri = Regex("""island://(note|canvas|pdf)/[a-f0-9]{64}/[a-f0-9]{64}\?v=1""")
private val mediaUri = Regex("""island://(media)/$uuid/$uuid\?v=2""")
private val wikiRef = Regex("""(!?)\[\[(island://[^\[\]\r\n|]+)(?:\|([^\[\]\r\n|]*)(?:\|([1-9]\d{0,3}))?)?]]""")

internal class MarkdownReference(val kind: String, val uid: String?, val alias: String) : CustomNode()

internal fun parseReference(uri: String, alias: String = ""): MarkdownReference? {
    val record = recordUri.matchEntire(uri)
    val match = record ?: fileUri.matchEntire(uri) ?: mediaUri.matchEntire(uri) ?: return null
    return MarkdownReference(match.groupValues[1], record?.groupValues?.get(2), alias)
}

// Run before bare-URL autolinking. Only text nodes participate, never code,
// fenced examples, image descriptions or the contents of another link.
internal fun extractReferences(root: Node): Node {
    root.accept(object : AbstractVisitor() {
        override fun visit(link: Link) = Unit
        override fun visit(image: Image) = Unit
        override fun visit(text: Text) {
            val source = text.literal
            if (!source.contains("[[island://")) return
            var offset = 0
            for (match in wikiRef.findAll(source)) {
                val (embed, uri, label, width) = match.destructured
                val ref = parseReference(uri, Uri.decode(label)) ?: continue
                if (width.isNotEmpty() && (embed.isEmpty() || ref.kind !in setOf("canvas", "media"))) continue
                if (offset < match.range.first) text.insertBefore(Text(source.substring(offset, match.range.first)))
                text.insertBefore(ref)
                offset = match.range.last + 1
            }
            if (offset > 0) {
                if (offset == source.length) text.unlink() else text.literal = source.substring(offset)
            }
        }
    })
    return root
}

internal class MarkdownNavigation(
    val catalog: GrowthCatalog?, val open: (LinkedRecord) -> Unit
)

internal val LocalMarkdownNavigation = compositionLocalOf { MarkdownNavigation(null) {} }

@Composable
internal fun MarkdownTargets(catalog: GrowthCatalog?, open: (LinkedRecord) -> Unit, content: @Composable () -> Unit) {
    val currentOpen by rememberUpdatedState(open)
    val navigation = remember(catalog) { MarkdownNavigation(catalog) { currentOpen(it) } }
    CompositionLocalProvider(LocalMarkdownNavigation provides navigation, content = content)
}

@Composable
internal fun referenceLabels() = mapOf(
    "note" to stringResource(R.string.md_note),
    "canvas" to stringResource(R.string.md_canvas),
    "pdf" to stringResource(R.string.md_pdf),
    "media" to stringResource(R.string.md_media),
    "missing" to stringResource(R.string.md_missing)
)

internal fun AnnotatedString.Builder.appendReference(
    ref: MarkdownReference, ink: IslandColors, navigation: MarkdownNavigation, labels: Map<String, String>,
    content: (() -> Unit)? = null
) {
    val record = ref.uid?.let { navigation.catalog?.records?.get(ref.kind to it) }
    val caption = ref.alias.takeIf { it.isNotBlank() } ?: record?.title?.takeIf { it.isNotBlank() }
    if (record == null) {
        withStyle(SpanStyle(color = ink.tertiary)) {
            if (content != null) content() else if (caption != null) append(caption)
            if (content != null || caption != null) append(" · ")
            append(labels[ref.kind] ?: labels.getValue("missing"))
        }
        return
    }
    val style = SpanStyle(color = ink.primaryText, textDecoration = TextDecoration.Underline)
    val link = LinkAnnotation.Clickable(ref.kind + ":" + ref.uid, TextLinkStyles(style = style)) {
        navigation.open(record)
    }
    withLink(link) {
        if (content != null) content() else append(caption ?: labels.getValue("missing"))
    }
}
