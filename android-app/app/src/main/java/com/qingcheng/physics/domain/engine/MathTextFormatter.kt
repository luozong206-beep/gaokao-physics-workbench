package com.qingcheng.physics.domain.engine

/**
 * Pure-Kotlin unified plain-text math normalizer shared by:
 * - search / preview summaries
 * - hints & TTS narration
 * - A4 PDF export (student & teacher sheets)
 *
 * Eliminates raw `\(`, `\)`, `\,`, `\mathrm{...}`, `\times` leaks and normalizes
 * multiplication dots, negative exponents, subscripts/superscripts, and sub-question numbers.
 */
object MathTextFormatter {

    private val SUP_MAP = mapOf(
        '0' to '⁰', '1' to '¹', '2' to '²', '3' to '³', '4' to '⁴',
        '5' to '⁵', '6' to '⁶', '7' to '⁷', '8' to '⁸', '9' to '⁹',
        '+' to '⁺', '-' to '⁻', '−' to '⁻', '(' to '⁽', ')' to '⁾',
        'n' to 'ⁿ', 'i' to 'ⁱ'
    )

    private val SUB_MAP = mapOf(
        '0' to '₀', '1' to '₁', '2' to '₂', '3' to '₃', '4' to '₄',
        '5' to '₅', '6' to '₆', '7' to '₇', '8' to '₈', '9' to '₉',
        '+' to '₊', '-' to '₋', '−' to '₋', '(' to '₍', ')' to '₎',
        'k' to 'ₖ', 'p' to 'ₚ', 'm' to 'ₘ', 'a' to 'ₐ', 'e' to 'ₑ',
        'o' to 'ₒ', 'x' to 'ₓ', 'n' to 'ₙ', 's' to 'ₛ', 't' to 'ₜ', 'v' to 'ᵥ'
    )

    private val CMD_MAP = mapOf(
        "Delta" to "Δ", "Phi" to "Φ", "Omega" to "Ω", "Sigma" to "Σ",
        "Pi" to "Π", "Theta" to "Θ", "Lambda" to "Λ", "Gamma" to "Γ",
        "alpha" to "α", "beta" to "β", "gamma" to "γ", "delta" to "δ",
        "epsilon" to "ε", "varepsilon" to "ε", "zeta" to "ζ", "eta" to "η",
        "theta" to "θ", "lambda" to "λ", "mu" to "μ", "nu" to "ν",
        "xi" to "ξ", "pi" to "π", "rho" to "ρ", "sigma" to "σ",
        "tau" to "τ", "phi" to "φ", "varphi" to "φ", "omega" to "ω",
        "sin" to "sin", "cos" to "cos", "tan" to "tan", "cot" to "cot",
        "arcsin" to "arcsin", "arccos" to "arccos", "arctan" to "arctan",
        "max" to "max", "min" to "min",
        "times" to "×", "cdot" to "·", "div" to "÷",
        "le" to "≤", "leq" to "≤", "ge" to "≥", "geq" to "≥",
        "neq" to "≠", "ne" to "≠", "approx" to "≈", "propto" to "∝",
        "Rightarrow" to "⇒", "rightarrow" to "→", "to" to "→", "leftarrow" to "←",
        "pm" to "±", "mp" to "∓", "circ" to "°",
        "ll" to "≪", "gg" to "≫", "perp" to "⊥", "infty" to "∞",
        "sim" to "~", "cdots" to "…", "sum" to "Σ",
        "left" to "", "right" to ""
    )

    private val LEADING_SUB_NUM = Regex("^\\s*[（(]\\s*\\d+\\s*[）)]\\s*|^\\s*\\d+[、．]\\s*|^\\s*\\d+\\.(?!\\d)\\s*")
    private val LEADING_SUB_PAREN_NUM = Regex("^\\s*[（(]\\s*\\d+\\s*[）)]\\s*")

    fun formatSubQuestion(index: Int, rawText: String): String {
        val clean = formatPlain(rawText).replace(LEADING_SUB_NUM, "").trim()
        return "(${index + 1}) $clean"
    }

    /**
     * Separate formatter for sub-question answers: only strips an explicit leading `(1)`/`（1）`
     * label and NEVER truncates decimal values such as `5.4×10⁻²³` or `1.2×10⁻¹¹`.
     */
    fun formatSubAnswer(index: Int, rawAns: String): String {
        val clean = formatPlain(rawAns).replace(LEADING_SUB_PAREN_NUM, "").trim()
        return "(${index + 1}) $clean"
    }

    fun formatPlain(raw: String): String {
        if (raw.isEmpty()) return ""
        var s = raw
            .replace("\\(", "")
            .replace("\\)", "")
            .replace("\\[", "")
            .replace("\\]", "")
            .replace("$$", "")
            .replace("$", "")

        // Iteratively flatten \frac, \sqrt, \mathrm, \text, \bar, \vec
        repeat(4) {
            s = replaceSingleArgCmd(s, "mathrm") { it }
            s = replaceSingleArgCmd(s, "text") { it }
            s = replaceSingleArgCmd(s, "sqrt") { "√($it)" }
            s = replaceSingleArgCmd(s, "bar") { "$it\u0304" }
            s = replaceSingleArgCmd(s, "vec") { "$it\u20D7" }
            s = replaceFracCmd(s)
        }

        val sb = StringBuilder(s.length)
        var i = 0
        while (i < s.length) {
            val ch = s[i]
            if (ch == '\\' && i + 1 < s.length) {
                val next = s[i + 1]
                if (next == ',' || next == ';' || next == ':' || next == ' ') {
                    sb.append(' ')
                    i += 2
                    continue
                }
                if (next.isLetter()) {
                    var j = i + 1
                    while (j < s.length && s[j].isLetter()) j++
                    val cmd = s.substring(i + 1, j)
                    val mapped = CMD_MAP[cmd]
                    if (mapped != null) {
                        sb.append(mapped)
                        i = j
                        // Strip extra space directly after Greek symbols like "\Delta x"
                        if (cmd in setOf("Delta", "alpha", "beta", "gamma", "theta", "lambda", "mu", "nu", "pi", "rho", "omega", "phi", "varphi", "varepsilon")) {
                            if (i < s.length && s[i] == ' ') {
                                val nextCh = s.getOrNull(i + 1)
                                if (nextCh != null && nextCh.isLetterOrDigit() && nextCh != ' ') {
                                    // Keep single space only if next token is unit or word separated deliberately
                                }
                            }
                        }
                        continue
                    }
                    // Unknown command: drop backslash cleanly
                    i = j
                    continue
                }
                i++
                continue
            }

            if (ch == '_' && i + 1 < s.length && s[i + 1] == '_') {
                var j = i
                while (j < s.length && s[j] == '_') j++
                sb.append(s.substring(i, j))
                i = j
                continue
            }

            if ((ch == '^' || ch == '_') && i + 1 < s.length) {
                val table = if (ch == '^') SUP_MAP else SUB_MAP
                val next = s[i + 1]
                if (next == '{') {
                    val end = findMatchingBrace(s, i + 1)
                    if (end > i + 1) {
                        val inner = s.substring(i + 2, end).replace("\\", "").replace("−", "-")
                        val converted = inner.map { table[it] }
                        if (converted.all { it != null }) {
                            converted.forEach { sb.append(it!!) }
                        } else {
                            sb.append(ch).append(inner)
                        }
                        i = end + 1
                        continue
                    }
                } else {
                    val mapped = table[next]
                    if (mapped != null) {
                        sb.append(mapped)
                        i += 2
                        continue
                    }
                }
            }

            if (ch == '{' || ch == '}') {
                i++
                continue
            }
            sb.append(ch)
            i++
        }

        return sb.toString()
            .replace(Regex(" {2,}"), " ")
            .replace(Regex("\\s*×\\s*"), "×")
            .replace(Regex("\\s*·\\s*"), "·")
            .replace(" )", ")")
            .replace("( ", "(")
            .replace(" ，", "，")
            .replace(" 。", "。")
            .trim()
    }

    private fun replaceSingleArgCmd(input: String, cmd: String, transform: (String) -> String): String {
        val needle = "\\$cmd{"
        var idx = input.indexOf(needle)
        if (idx < 0) return input
        val sb = StringBuilder(input.length)
        var pos = 0
        while (idx >= 0) {
            sb.append(input, pos, idx)
            val openBrace = idx + cmd.length + 1
            val closeBrace = findMatchingBrace(input, openBrace)
            if (closeBrace < 0) {
                sb.append(input.substring(idx))
                return sb.toString()
            }
            val inner = input.substring(openBrace + 1, closeBrace)
            sb.append(transform(inner))
            pos = closeBrace + 1
            idx = input.indexOf(needle, pos)
        }
        sb.append(input, pos, input.length)
        return sb.toString()
    }

    private fun replaceFracCmd(input: String): String {
        val needle = "\\frac{"
        var idx = input.indexOf(needle)
        if (idx < 0) return input
        val sb = StringBuilder(input.length)
        var pos = 0
        while (idx >= 0) {
            sb.append(input, pos, idx)
            val open1 = idx + 5
            val close1 = findMatchingBrace(input, open1)
            if (close1 < 0 || close1 + 1 >= input.length || input[close1 + 1] != '{') {
                sb.append(input.substring(idx))
                return sb.toString()
            }
            val open2 = close1 + 1
            val close2 = findMatchingBrace(input, open2)
            if (close2 < 0) {
                sb.append(input.substring(idx))
                return sb.toString()
            }
            val num = input.substring(open1 + 1, close1).trim()
            val den = input.substring(open2 + 1, close2).trim()
            val numFmt = if (num.contains('+') || num.contains('-')) "($num)" else num
            val denFmt = if (den.contains('+') || den.contains('-') || den.contains(' ')) "($den)" else den
            sb.append("$numFmt/$denFmt")
            pos = close2 + 1
            idx = input.indexOf(needle, pos)
        }
        sb.append(input, pos, input.length)
        return sb.toString()
    }

    private fun findMatchingBrace(s: String, openIdx: Int): Int {
        var depth = 0
        for (i in openIdx until s.length) {
            when (s[i]) {
                '{' -> depth++
                '}' -> {
                    depth--
                    if (depth == 0) return i
                }
            }
        }
        return -1
    }
}
