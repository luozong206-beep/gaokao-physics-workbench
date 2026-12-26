package com.qingcheng.physics.ui.components

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.BaselineShift
import androidx.compose.ui.unit.em

/**
 * Pure-Kotlin native typography formatter for linear physics expressions and inline LaTeX.
 * Produces rich `AnnotatedString` spans (subscripts, superscripts, Greek symbols, upright units)
 * so ~75%+ of formulas and knowledge points render at 120Hz in native Compose `Text` with 0 WebViews.
 * Safe to execute in plain JVM unit tests (zero Android framework dependencies).
 */
object NativeMathFormatter {

    private val SUP_STYLE = SpanStyle(
        baselineShift = BaselineShift.Superscript,
        fontSize = 0.72.em
    )

    private val SUB_STYLE = SpanStyle(
        baselineShift = BaselineShift.Subscript,
        fontSize = 0.72.em
    )

    private val UPRIGHT_STYLE = SpanStyle(fontStyle = FontStyle.Normal)

    private val COMMAND_MAP = mapOf(
        "Delta" to "Δ",
        "Phi" to "Φ",
        "Omega" to "Ω",
        "Sigma" to "Σ",
        "Pi" to "Π",
        "Theta" to "Θ",
        "Lambda" to "Λ",
        "Gamma" to "Γ",
        "alpha" to "α",
        "beta" to "β",
        "gamma" to "γ",
        "delta" to "δ",
        "epsilon" to "ε",
        "varepsilon" to "ε",
        "zeta" to "ζ",
        "eta" to "η",
        "theta" to "θ",
        "lambda" to "λ",
        "mu" to "μ",
        "nu" to "ν",
        "xi" to "ξ",
        "pi" to "π",
        "rho" to "ρ",
        "sigma" to "σ",
        "tau" to "τ",
        "phi" to "φ",
        "varphi" to "φ",
        "omega" to "ω",
        "sin" to "sin",
        "cos" to "cos",
        "tan" to "tan",
        "cot" to "cot",
        "arcsin" to "arcsin",
        "arccos" to "arccos",
        "arctan" to "arctan",
        "max" to "max",
        "min" to "min",
        "times" to "×",
        "cdot" to "·",
        "le" to "≤",
        "leq" to "≤",
        "ge" to "≥",
        "geq" to "≥",
        "neq" to "≠",
        "ne" to "≠",
        "approx" to "≈",
        "propto" to "∝",
        "to" to "→",
        "rightarrow" to "→",
        "leftarrow" to "←",
        "pm" to "±",
        "mp" to "∓",
        "circ" to "°"
    )

    private val GREEK_COMMANDS = setOf(
        "Delta", "Phi", "Omega", "Sigma", "Pi", "Theta", "Lambda", "Gamma",
        "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta",
        "theta", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau",
        "phi", "varphi", "omega"
    )

    private val CN_SUB_WORDS = listOf(
        "相对", "其他", "合", "外", "内", "出", "入", "损", "机", "总",
        "拉", "浮", "压", "船", "水", "气", "甲", "乙", "丙", "丁",
        "行", "地", "带", "停", "牵", "阻", "安", "热", "光"
    )

    fun isSupportedCommand(cmd: String): Boolean =
        cmd == "text" || cmd == "mathrm" || COMMAND_MAP.containsKey(cmd)

    fun format(raw: String, isEquation: Boolean = false): AnnotatedString {
        val src = raw.trim()
        if (src.isEmpty()) return AnnotatedString("")

        return buildAnnotatedString {
            var i = 0
            while (i < src.length) {
                val ch = src[i]

                // Strip inline $ delimiters
                if (ch == '$') {
                    i++
                    continue
                }

                // Backslash commands and spacing escapes
                if (ch == '\\' && i + 1 < src.length) {
                    val next = src[i + 1]
                    if (next == '(' || next == ')') {
                        i += 2
                        continue
                    }
                    if (next == ' ' || next == ',' || next == ';' || next == ':') {
                        append(' ')
                        i += 2
                        continue
                    }
                    if (next.isLetter()) {
                        var j = i + 1
                        while (j < src.length && src[j].isLetter()) j++
                        val cmd = src.substring(i + 1, j)
                        if ((cmd == "text" || cmd == "mathrm") && j < src.length && src[j] == '{') {
                            val endBrace = findMatchingBrace(src, j)
                            if (endBrace > j) {
                                val inner = src.substring(j + 1, endBrace)
                                pushStyle(UPRIGHT_STYLE)
                                appendFormattedSegment(inner)
                                pop()
                                i = endBrace + 1
                                continue
                            }
                        }
                        val mapped = COMMAND_MAP[cmd]
                        if (mapped != null) {
                            append(mapped)
                            i = j
                            if (cmd in GREEK_COMMANDS || cmd == "times" || cmd == "cdot") {
                                while (i < src.length && src[i] == ' ') i++
                            }
                            continue
                        }
                    }
                    append(ch)
                    i++
                    continue
                }

                // Keep consecutive underscores (___ blanks) verbatim
                if (ch == '_' && i + 1 < src.length && src[i + 1] == '_') {
                    var j = i
                    while (j < src.length && src[j] == '_') j++
                    append(src.substring(i, j))
                    i = j
                    continue
                }

                // Explicit superscript / subscript: ^{...}, _{...}, ^x, _x
                if ((ch == '^' || ch == '_') && i + 1 < src.length) {
                    val style = if (ch == '^') SUP_STYLE else SUB_STYLE
                    val next = src[i + 1]
                    if (next == '{') {
                        val endBrace = findMatchingBrace(src, i + 1)
                        if (endBrace > i + 1) {
                            val inner = src.substring(i + 2, endBrace)
                            pushStyle(style)
                            appendLinearText(inner)
                            pop()
                            i = endBrace + 1
                            continue
                        }
                    } else if (next.isLetterOrDigit() || isCjk(next) || next == '+' || next == '-') {
                        pushStyle(style)
                        append(next)
                        pop()
                        i += 2
                        continue
                    }
                }

                // Standalone braces stripped cleanly
                if (ch == '{' || ch == '}') {
                    i++
                    continue
                }

                // Physics equation shorthand subscripts: F合, P出, U外, Ek, Ep, Em
                if (isEquation && ch.isLetter() && isAsciiLetter(ch)) {
                    val prevIsLetter = i > 0 && isAsciiLetter(src[i - 1])
                    if (!prevIsLetter) {
                        val matchedCn = CN_SUB_WORDS.firstOrNull { w ->
                            src.startsWith(w, startIndex = i + 1) && !isNextAsciiOrCjkAfter(src, i + 1 + w.length)
                        }
                        if (matchedCn != null) {
                            append(ch)
                            pushStyle(SUB_STYLE)
                            append(matchedCn)
                            pop()
                            i += 1 + matchedCn.length
                            continue
                        }
                        if (ch == 'E' && i + 1 < src.length) {
                            val sub = src[i + 1]
                            if ((sub == 'k' || sub == 'p' || sub == 'm') &&
                                (i + 2 >= src.length || !isAsciiLetter(src[i + 2]))
                            ) {
                                append('E')
                                pushStyle(SUB_STYLE)
                                append(sub)
                                pop()
                                i += 2
                                continue
                            }
                        }
                    }
                }

                append(ch)
                i++
            }
        }
    }

    private fun AnnotatedString.Builder.appendFormattedSegment(s: String) {
        var i = 0
        while (i < s.length) {
            val ch = s[i]
            if (ch == '\\' && i + 1 < s.length) {
                val next = s[i + 1]
                if (next == '(' || next == ')') {
                    i += 2
                    continue
                }
                if (next == ' ' || next == ',' || next == ';' || next == ':') {
                    append(' ')
                    i += 2
                    continue
                }
                if (next.isLetter()) {
                    var j = i + 1
                    while (j < s.length && s[j].isLetter()) j++
                    val cmd = s.substring(i + 1, j)
                    if ((cmd == "text" || cmd == "mathrm") && j < s.length && s[j] == '{') {
                        val endBrace = findMatchingBrace(s, j)
                        if (endBrace > j) {
                            appendFormattedSegment(s.substring(j + 1, endBrace))
                            i = endBrace + 1
                            continue
                        }
                    }
                    val mapped = COMMAND_MAP[cmd]
                    if (mapped != null) {
                        append(mapped)
                        i = j
                        if (cmd in GREEK_COMMANDS || cmd == "times" || cmd == "cdot") {
                            while (i < s.length && s[i] == ' ') i++
                        }
                        continue
                    }
                }
            }

            if (ch == '_' && i + 1 < s.length && s[i + 1] == '_') {
                var j = i
                while (j < s.length && s[j] == '_') j++
                append(s.substring(i, j))
                i = j
                continue
            }

            if ((ch == '^' || ch == '_') && i + 1 < s.length) {
                val style = if (ch == '^') SUP_STYLE else SUB_STYLE
                val next = s[i + 1]
                if (next == '{') {
                    val endBrace = findMatchingBrace(s, i + 1)
                    if (endBrace > i + 1) {
                        pushStyle(style)
                        appendLinearText(s.substring(i + 2, endBrace))
                        pop()
                        i = endBrace + 1
                        continue
                    }
                } else if (next.isLetterOrDigit() || isCjk(next) || next == '+' || next == '-') {
                    pushStyle(style)
                    append(next)
                    pop()
                    i += 2
                    continue
                }
            }

            if (ch != '{' && ch != '}') {
                append(ch)
            }
            i++
        }
    }

    private fun AnnotatedString.Builder.appendLinearText(s: String) {
        var i = 0
        while (i < s.length) {
            val ch = s[i]
            if (ch == '\\' && i + 1 < s.length) {
                val next = s[i + 1]
                if (next == ' ' || next == ',' || next == ';' || next == ':') {
                    append(' ')
                    i += 2
                    continue
                }
                if (next.isLetter()) {
                    var j = i + 1
                    while (j < s.length && s[j].isLetter()) j++
                    val cmd = s.substring(i + 1, j)
                    if ((cmd == "text" || cmd == "mathrm") && j < s.length && s[j] == '{') {
                        val endBrace = findMatchingBrace(s, j)
                        if (endBrace > j) {
                            append(s.substring(j + 1, endBrace))
                            i = endBrace + 1
                            continue
                        }
                    }
                    val mapped = COMMAND_MAP[cmd]
                    if (mapped != null) {
                        append(mapped)
                        i = j
                        if (cmd in GREEK_COMMANDS) {
                            while (i < s.length && s[i] == ' ') i++
                        }
                        continue
                    }
                }
            }
            if (ch != '{' && ch != '}') {
                append(ch)
            }
            i++
        }
    }

    private fun findMatchingBrace(s: String, openIdx: Int): Int {
        var depth = 0
        var i = openIdx
        while (i < s.length) {
            when (s[i]) {
                '{' -> depth++
                '}' -> {
                    depth--
                    if (depth == 0) return i
                }
            }
            i++
        }
        return -1
    }

    private fun isAsciiLetter(c: Char): Boolean = c in 'a'..'z' || c in 'A'..'Z'

    private fun isCjk(c: Char): Boolean = c in '\u4e00'..'\u9fa5'

    private fun isNextAsciiOrCjkAfter(s: String, idx: Int): Boolean {
        if (idx >= s.length) return false
        val c = s[idx]
        return isAsciiLetter(c) || isCjk(c)
    }
}
