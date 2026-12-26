package com.qingcheng.physics.ui.components

/**
 * Determines whether a physics text/formula string can render directly in pure Compose `Text`
 * via `NativeMathFormatter` (zero WebView allocation, 120Hz native hardware acceleration) vs
 * needing the pooled KaTeX/SVG/Markdown WebView.
 *
 * Strict allowlist: any SVG, HTML tag, Markdown block, 2D fraction/root/integral/sum,
 * nested braces, or unsupported LaTeX command routes strictly to WebView/KaTeX.
 */
object MathContentClassifier {
    private val HTML_TAG_REGEX = Regex(
        "</?(?:svg|div|span|table|tr|td|th|br|p|b|i|img|pre|code|ul|ol|li|h[1-6])[\\s/>]",
        RegexOption.IGNORE_CASE
    )
    private val MD_HEADING_REGEX = Regex("(^|\\n)#{1,4}\\s+")
    private val MD_LIST_REGEX = Regex("(^|\\n)\\s*[-*]\\s+")
    private val MD_TABLE_REGEX = Regex("\\|.+\\|")
    private val COMPLEX_2D_TOKENS = listOf("$$", "\\[", "\\]", "\\\\", "÷", "√", "∛", "∜")

    fun isSvgMarkup(text: String): Boolean =
        text.trimStart().startsWith("<svg", ignoreCase = true)

    fun effectiveMode(text: String, mode: String): String =
        if (isSvgMarkup(text)) "svg" else mode

    fun canRenderNatively(text: String, mode: String): Boolean {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return true

        val resolved = effectiveMode(trimmed, mode)
        if (resolved == "svg" ||
            trimmed.contains("<svg", ignoreCase = true) ||
            HTML_TAG_REGEX.containsMatchIn(trimmed)
        ) {
            return false
        }

        if (resolved == "md") {
            if (trimmed.contains("**") ||
                trimmed.contains("```") ||
                trimmed.contains('`') ||
                MD_HEADING_REGEX.containsMatchIn(trimmed) ||
                MD_TABLE_REGEX.containsMatchIn(trimmed) ||
                MD_LIST_REGEX.containsMatchIn(trimmed)
            ) {
                return false
            }
        }

        for (tok in COMPLEX_2D_TOKENS) {
            if (trimmed.contains(tok)) return false
        }

        // Validate dollar parity, brace nesting depth <= 1, no nested _/^ inside braces,
        // and strict allowlist for every backslash command/escape.
        var dollarCount = 0
        var braceDepth = 0
        var insideScriptBrace = false
        var i = 0
        while (i < trimmed.length) {
            val ch = trimmed[i]
            when (ch) {
                '$' -> dollarCount++
                '{' -> {
                    braceDepth++
                    if (braceDepth > 1) return false
                    if (i > 0 && (trimmed[i - 1] == '_' || trimmed[i - 1] == '^')) {
                        insideScriptBrace = true
                    }
                }
                '}' -> {
                    braceDepth--
                    if (braceDepth < 0) return false
                    insideScriptBrace = false
                }
                '_', '^' -> {
                    if (insideScriptBrace) return false
                }
                '\\' -> {
                    if (i + 1 >= trimmed.length) return false
                    val next = trimmed[i + 1]
                    if (next.isLetter()) {
                        var j = i + 1
                        while (j < trimmed.length && trimmed[j].isLetter()) j++
                        val cmd = trimmed.substring(i + 1, j)
                        if (!NativeMathFormatter.isSupportedCommand(cmd)) return false
                        i = j
                        continue
                    } else {
                        if (next != '(' && next != ')' && next != ' ' &&
                            next != ',' && next != ';' && next != ':'
                        ) {
                            return false
                        }
                        i += 2
                        continue
                    }
                }
            }
            i++
        }

        if (braceDepth != 0) return false
        if (dollarCount % 2 != 0) return false
        return true
    }

    fun heightCacheKey(
        text: String,
        mode: String,
        dark: Boolean,
        fontSizePx: Int
    ): String = "$mode|$dark|$fontSizePx|${text.hashCode()}|${text.length}"
}
