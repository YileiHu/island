package com.island.companion

import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontWeight
import io.noties.prism4j.Prism4j
import io.noties.prism4j.annotations.PrismBundle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.regex.Pattern

@PrismBundle(
    include = ["clike", "c", "cpp", "csharp", "java", "kotlin", "go", "javascript", "json", "css",
        "markup", "markdown", "python", "sql", "swift", "yaml", "dart", "latex"],
    grammarLocatorClassName = ".IslandGrammars"
)
private object CodeHighlight {
    private val names = mapOf(
        "js" to "javascript", "jsx" to "javascript", "ts" to "javascript", "tsx" to "javascript",
        "typescript" to "javascript", "kt" to "kotlin", "kts" to "kotlin", "py" to "python",
        "html" to "markup", "xml" to "markup", "md" to "markdown", "c++" to "cpp", "c#" to "csharp",
        "cs" to "csharp", "yml" to "yaml", "sh" to "shell", "zsh" to "shell", "bash" to "shell"
    )
    private fun token(name: String, regex: String) =
        Prism4j.token(name, Prism4j.pattern(Pattern.compile(regex, Pattern.MULTILINE)))

    private val shell by lazy {
        Prism4j.grammar("shell",
            token("string", """'(?:[^'\n]*)'|"(?:\\.|[^"\\\n])*"""".trim()),
            token("comment", """(?:^|\s)#.*"""),
            token("keyword", """\b(if|then|else|elif|fi|for|in|do|done|case|esac|while|until|function|export|local|return|exit)\b"""),
            token("variable", """\$(?:\w+|\{[^}\n]+})"""),
            token("function", """^\s*[\w./-]+"""))
    }

    private fun style(type: String, ink: IslandColors): SpanStyle? = when (type) {
        "comment", "prolog", "doctype", "cdata" -> SpanStyle(ink.tertiary)
        "keyword", "tag", "important", "atrule" -> SpanStyle(ink.primaryText, fontWeight = FontWeight.Bold)
        "string", "char", "attr-value", "regex", "inserted" -> SpanStyle(ink.success)
        "number", "constant", "boolean", "symbol", "variable" -> SpanStyle(ink.accent2Text)
        "function", "class-name", "builtin", "selector" -> SpanStyle(ink.info, fontWeight = FontWeight.Medium)
        "property", "attr-name", "annotation", "deleted" -> SpanStyle(ink.attention)
        "operator", "punctuation" -> SpanStyle(ink.secondary)
        else -> null
    }

    fun highlight(code: String, language: String, ink: IslandColors): AnnotatedString {
        val plain = AnnotatedString(code)
        // Some grammars backtrack on large minified files. Keep them readable and selectable.
        if (language.isBlank() || code.length > 32_768 || code.lineSequence().any { it.length > 2048 }) return plain
        return try {
            // The generated locator lazily modifies grammars. Each job owns its own instance.
            val prism = Prism4j(IslandGrammars())
            val name = language.lowercase().let { names[it] ?: it }
            val grammar = if (name == "shell") shell else prism.grammar(name) ?: return plain
            val result = AnnotatedString.Builder(code)
            var offset = 0
            fun visit(nodes: List<Prism4j.Node>, depth: Int) {
                for (node in nodes) {
                    val end = offset + node.textLength()
                    if (node is Prism4j.Syntax && depth < 12) {
                        style(node.type(), ink)?.let { if (end > offset) result.addStyle(it, offset, end) }
                        visit(node.children(), depth + 1)
                    }
                    offset = end
                }
            }
            visit(prism.tokenize(code, grammar), 0)
            result.toAnnotatedString()
        } catch (_: RuntimeException) {
            plain
        } catch (_: StackOverflowError) {
            plain
        }
    }
}

@Composable
internal fun rememberHighlightedCode(code: String, language: String): AnnotatedString {
    val ink = LocalInk.current
    if (LocalInspectionMode.current) return remember(code, language, ink) { CodeHighlight.highlight(code, language, ink) }
    return key(code, language, ink) {
        val plain = remember { AnnotatedString(code) }
        produceState(plain) {
            value = withContext(Dispatchers.Default) { CodeHighlight.highlight(code, language, ink) }
        }.value
    }
}
