package com.qingcheng.physics.domain.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.text.StaticLayout
import android.text.TextPaint
import com.qingcheng.physics.data.model.AutoAnsSpecDto
import com.qingcheng.physics.data.model.QuestionEntity
import com.qingcheng.physics.data.model.QuestionSubParsed
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.File
import java.io.FileOutputStream
import java.io.StringReader
import kotlin.math.max
import kotlin.math.min

data class PdfPreflightIssue(
    val qid: String,
    val reason: String
)

data class PdfPreflightReport(
    val cleanQuestions: List<QuestionEntity>,
    val issues: List<PdfPreflightIssue>
) {
    val hasIssues: Boolean get() = issues.isNotEmpty()
}

/**
 * Production-grade A4 Paper Exporter (T08, T10, T11):
 * - Runs preflight checks across all selected questions (verifies figure files, SVG syntax,
 *   stem/sub completeness, and quarantine status) so broken sheets are never silently exported.
 * - Student pages: full qid, full copyable PHYSQ1 share code, unified math formatting,
 *   complete sub-questions (single numbering), inline bitmap & vector SVG figures kept with stem,
 *   blank calculation workspace, ZERO answers leaked.
 * - Separate trailing Teacher Answer & Rubric page(s).
 */
object ExamPdfExporter {

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    private fun parseSubs(q: QuestionEntity): List<QuestionSubParsed> =
        runCatching { json.decodeFromString<List<QuestionSubParsed>>(q.subsJson) }.getOrDefault(emptyList())

    private fun parseAutoAns(q: QuestionEntity): List<AutoAnsSpecDto> =
        runCatching { json.decodeFromString<List<AutoAnsSpecDto>>(q.autoAnsJson) }.getOrDefault(emptyList())

    private fun parseOpts(q: QuestionEntity): List<String> =
        runCatching { json.decodeFromString<List<String>>(q.optsJson) }.getOrDefault(emptyList())

    private val FIG_MENTION_REGEX = Regex("如图|如图所示|图中")
    private val PAREN_NUM_REGEX = Regex("[（(]\\s*(\\d+)\\s*[）)]")
    private val LEADING_PAREN_NUM_REGEX = Regex("^\\s*[（(]\\s*(\\d+)\\s*[）)]")

    /**
     * Pure-Kotlin structural preflight check (safe to run in JVM unit tests without Android Context).
     * Detects quarantined items, blank stems, missing choice options/answers, missing figures,
     * empty sub-questions, partial missing sub-questions, and sub-question numbering gaps.
     */
    fun preflightStructure(questions: List<QuestionEntity>): PdfPreflightReport {
        val clean = mutableListOf<QuestionEntity>()
        val issues = mutableListOf<PdfPreflightIssue>()
        for (q in questions) {
            val qIssues = checkQuestionStructure(q)
            if (qIssues.isEmpty()) clean += q
            else issues += PdfPreflightIssue(q.id, qIssues.joinToString("；"))
        }
        return PdfPreflightReport(clean, issues)
    }

    private fun checkQuestionStructure(q: QuestionEntity): MutableList<String> {
        val qIssues = mutableListOf<String>()
        if (QuestionQualityGuard.isQuarantined(q.id)) {
            qIssues += "争议题暂缓出卷（${QuestionQualityGuard.quarantineReason(q.id).orEmpty()}）"
        }
        if (q.stem.isBlank()) {
            qIssues += "题干为空"
        }
        if (q.type == "single" || q.type == "multi") {
            val opts = parseOpts(q)
            if (opts.size < 2) qIssues += "选择题选项不足（仅 ${opts.size} 项）"
            if (q.answer.isBlank()) qIssues += "选择题缺少答案"
        }
        if ((q.needsFig || FIG_MENTION_REGEX.containsMatchIn(q.stem)) &&
            q.figAsset.isNullOrBlank() && q.figSvg.isNullOrBlank()
        ) {
            qIssues += "题干含图示引用但缺少配图"
        }
        val subs = parseSubs(q)
        val autoSpecs = parseAutoAns(q)
        if (subs.any { it.text.isBlank() }) {
            qIssues += "存在空白小问文本"
        }
        val ansSubNums = PAREN_NUM_REGEX.findAll(q.answer)
            .mapNotNull { it.groupValues[1].toIntOrNull() }
            .filter { it in 1..12 }
            .toSet()
        val maxAnsSubNum = ansSubNums.maxOrNull() ?: 0
        if (subs.isNotEmpty()) {
            val expectedN = max(autoSpecs.size, maxAnsSubNum)
            if (subs.size < expectedN) {
                qIssues += "小问残缺：仅有 ${subs.size} 问，答案/验算包含 $expectedN 问"
            }
            val explicitNums = subs.mapNotNull { s ->
                LEADING_PAREN_NUM_REGEX.find(s.text)?.groupValues?.getOrNull(1)?.toIntOrNull()
            }
            if (explicitNums.size >= 2) {
                val expectedSet = (1..subs.size).toSet()
                if (explicitNums.toSet() != expectedSet) {
                    qIssues += "小问编号不连续（检测到 ${explicitNums.joinToString(",")}）"
                }
            }
        } else if (q.type == "calculation" || q.type == "experiment") {
            if (autoSpecs.isNotEmpty()) {
                qIssues += "有 ${autoSpecs.size} 项数值验算但缺少小问文本"
            } else if (q.stem.trimEnd().endsWith("求：")) {
                qIssues += "题干以“求：”结尾但缺少小问内容"
            }
        }
        return qIssues
    }

    fun preflight(context: Context, questions: List<QuestionEntity>): PdfPreflightReport {
        val clean = mutableListOf<QuestionEntity>()
        val issues = mutableListOf<PdfPreflightIssue>()
        for (q in questions) {
            val qIssues = checkQuestionStructure(q)
            if (!q.figAsset.isNullOrBlank()) {
                val ok = runCatching {
                    context.assets.open("db/${q.figAsset}").use { s ->
                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeStream(s, null, opts)
                        opts.outWidth > 0 && opts.outHeight > 0
                    }
                }.getOrDefault(false)
                if (!ok) qIssues += "配图文件无法读取（${q.figAsset}）"
            }
            if (!q.figSvg.isNullOrBlank()) {
                val svgOk = SimpleSvgPdfRenderer.canParse(q.figSvg)
                if (!svgOk) qIssues += "矢量图 SVG 解析异常"
            }
            if (qIssues.isEmpty()) {
                clean += q
            } else {
                issues += PdfPreflightIssue(q.id, qIssues.joinToString("；"))
            }
        }
        return PdfPreflightReport(clean, issues)
    }

    fun exportA4WarmPaperPdf(
        context: Context,
        title: String,
        questions: List<QuestionEntity>,
        shareCode: String
    ): File {
        val doc = PdfDocument()
        val pageWidth = 595 // A4 @ 72dpi
        val pageHeight = 842
        val margin = 30
        val colGap = 18
        val colWidth = (pageWidth - margin * 2 - colGap) / 2
        val fullWidth = pageWidth - margin * 2

        val bgPaint = Paint().apply { color = Color.parseColor("#FAF6E8") }
        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#1F1A14")
            textSize = 14.5f
            isFakeBoldText = true
        }
        val sectionPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#1E3A8A")
            textSize = 11.5f
            isFakeBoldText = true
        }
        val metaPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#574E45")
            textSize = 8.4f
        }
        val bodyPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#1F1A14")
            textSize = 9.4f
        }
        val workspacePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#9A8F82")
            textSize = 7.6f
        }
        val linePaint = Paint().apply {
            color = Color.parseColor("#D5CCBD")
            strokeWidth = 0.75f
        }
        val dashPaint = Paint().apply {
            color = Color.parseColor("#CFC5B4")
            strokeWidth = 0.7f
            style = Paint.Style.STROKE
            pathEffect = DashPathEffect(floatArrayOf(3f, 3f), 0f)
        }

        var pageNum = 1
        var page = doc.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create())
        var canvas: Canvas = page.canvas

        fun drawPageChrome(label: String) {
            canvas.drawRect(0f, 0f, pageWidth.toFloat(), pageHeight.toFloat(), bgPaint)
            canvas.drawText(
                "$label · 第 $pageNum 页",
                margin.toFloat(),
                (pageHeight - 13).toFloat(),
                metaPaint
            )
        }

        drawPageChrome("学生卷（不含答案）")
        canvas.drawText(title, margin.toFloat(), 40f, titlePaint)
        val headerMeta = "物理工作台 · 护眼双栏学生卷（共 ${questions.size} 题，答案另附末页）\n姓名：__________   班级：__________   得分：__________\n导入口令（完整可回查）：$shareCode"
        val headerLayout = StaticLayout.Builder.obtain(headerMeta, 0, headerMeta.length, metaPaint, fullWidth)
            .setLineSpacing(1.5f, 1.08f)
            .build()
        canvas.save()
        canvas.translate(margin.toFloat(), 48f)
        headerLayout.draw(canvas)
        canvas.restore()
        val headerBottom = 48f + headerLayout.height + 6f
        canvas.drawLine(margin.toFloat(), headerBottom, (pageWidth - margin).toFloat(), headerBottom, linePaint)

        var col = 0
        var colTopStart = headerBottom + 10f
        var y = colTopStart

        fun startFreshPage(chromeLabel: String) {
            doc.finishPage(page)
            pageNum++
            page = doc.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create())
            canvas = page.canvas
            drawPageChrome(chromeLabel)
            col = 0
            colTopStart = 34f
            y = colTopStart
        }

        fun newColumnOrPage(chromeLabel: String) {
            if (col == 0) {
                col = 1
                y = colTopStart
                canvas.drawLine(
                    (pageWidth / 2).toFloat(),
                    colTopStart,
                    (pageWidth / 2).toFloat(),
                    (pageHeight - margin).toFloat(),
                    linePaint
                )
            } else {
                startFreshPage(chromeLabel)
            }
        }

        fun measureTextHeight(text: String, paint: TextPaint, width: Int): StaticLayout =
            StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
                .setLineSpacing(2f, 1.16f)
                .build()

        // =========================================================================
        // 1. STUDENT SHEET (Zero answers anywhere!)
        // =========================================================================
        questions.forEachIndexed { idx, q ->
            val opts = parseOpts(q)
            val subs = parseSubs(q)
            val qText = buildString {
                val srcLabel = q.source.ifBlank { "精选" }
                append("${idx + 1}. [${q.id} · $srcLabel] ")
                append(MathTextFormatter.formatPlain(q.stem))
                if (opts.isNotEmpty()) {
                    val letters = "ABCDEFG"
                    opts.forEachIndexed { oi, opt ->
                        if (oi < letters.length) {
                            append("\n  ${letters[oi]}. ${MathTextFormatter.formatPlain(opt)}")
                        }
                    }
                }
                if (subs.isNotEmpty()) {
                    subs.forEachIndexed { sIdx, sub ->
                        append("\n  ${MathTextFormatter.formatSubQuestion(sIdx, sub.text)}")
                    }
                }
            }
            val layout = measureTextHeight(qText, bodyPaint, colWidth)

            val bitmapFig: Bitmap? = if (!q.figAsset.isNullOrBlank()) {
                runCatching {
                    context.assets.open("db/${q.figAsset}").use { BitmapFactory.decodeStream(it) }
                }.getOrNull()
            } else null

            val figAssetH = if (bitmapFig != null && bitmapFig.width > 0) {
                val targetW = min(colWidth.toFloat() - 8f, bitmapFig.width.toFloat())
                (bitmapFig.height * (targetW / bitmapFig.width)).coerceIn(48f, 165f)
            } else 0f

            val hasSvg = !q.figSvg.isNullOrBlank() && SimpleSvgPdfRenderer.canParse(q.figSvg)
            val svgDrawH = if (hasSvg) {
                SimpleSvgPdfRenderer.computeDrawHeight(q.figSvg!!, colWidth.toFloat() - 8f, maxH = 148f)
            } else 0f

            val workspaceH = if (q.type == "calculation" || q.type == "experiment") 88f else 0f
            val totalBlockH = layout.height +
                (if (figAssetH > 0f) figAssetH + 8f else 0f) +
                (if (svgDrawH > 0f) svgDrawH + 8f else 0f) +
                (if (workspaceH > 0f) workspaceH + 8f else 0f) + 12f

            // Keep stem + figure together on same column/page
            if (y + totalBlockH > pageHeight - margin && y > colTopStart + 4f) {
                newColumnOrPage("学生卷（不含答案）")
            }

            val x = if (col == 0) margin.toFloat() else (margin + colWidth + colGap).toFloat()
            canvas.save()
            canvas.translate(x, y)
            layout.draw(canvas)
            canvas.restore()
            y += layout.height + 6f

            if (bitmapFig != null && figAssetH > 0f) {
                val drawW = min(colWidth.toFloat() - 8f, bitmapFig.width * (figAssetH / bitmapFig.height))
                val dest = RectF(x + 4f, y, x + 4f + drawW, y + figAssetH)
                canvas.drawBitmap(bitmapFig, null, dest, null)
                bitmapFig.recycle()
                y += figAssetH + 8f
            } else {
                bitmapFig?.recycle()
            }

            if (hasSvg && svgDrawH > 0f) {
                SimpleSvgPdfRenderer.renderToCanvas(
                    svgRaw = q.figSvg!!,
                    canvas = canvas,
                    left = x + 4f,
                    top = y,
                    drawWidth = colWidth.toFloat() - 8f,
                    drawHeight = svgDrawH
                )
                y += svgDrawH + 8f
            }

            if (workspaceH > 0f) {
                val rect = RectF(x, y, x + colWidth.toFloat(), y + workspaceH)
                canvas.drawRoundRect(rect, 4f, 4f, dashPaint)
                canvas.drawText("演算 / 作答区", x + 6f, y + 11f, workspacePaint)
                y += workspaceH + 8f
            } else {
                y += 6f
            }
        }

        // =========================================================================
        // 2. SEPARATE TRAILING TEACHER ANSWER & RUBRIC SHEET
        // =========================================================================
        startFreshPage("教师答案页（仅供讲评核对）")
        canvas.drawText("教师参考答案与评分要点", margin.toFloat(), 40f, titlePaint)
        canvas.drawText(
            "对应试卷：$title（共 ${questions.size} 题）",
            margin.toFloat(),
            55f,
            metaPaint
        )
        canvas.drawLine(margin.toFloat(), 63f, (pageWidth - margin).toFloat(), 63f, linePaint)
        colTopStart = 76f
        y = colTopStart

        questions.forEachIndexed { idx, q ->
            val subs = parseSubs(q)
            val ansText = buildString {
                append("${idx + 1}. [${q.id}] 参考答案：")
                append(MathTextFormatter.formatPlain(q.answer.ifBlank { "见下方分步要点" }))
                if (subs.any { it.ans.isNotBlank() }) {
                    subs.forEachIndexed { sIdx, sub ->
                        if (sub.ans.isNotBlank()) {
                            append("\n  ${MathTextFormatter.formatSubAnswer(sIdx, sub.ans)}")
                        }
                    }
                }
                if (q.explanation.isNotBlank()) {
                    append("\n  解析要点：${MathTextFormatter.formatPlain(q.explanation)}")
                }
            }
            val layout = measureTextHeight(ansText, bodyPaint, colWidth)
            if (y + layout.height + 14f > pageHeight - margin && y > colTopStart + 4f) {
                newColumnOrPage("教师答案页（仅供讲评核对）")
            }
            val x = if (col == 0) margin.toFloat() else (margin + colWidth + colGap).toFloat()
            canvas.save()
            canvas.translate(x, y)
            layout.draw(canvas)
            canvas.restore()
            y += layout.height + 12f
        }

        // Full quick-check index at end of teacher sheet (no truncation!)
        if (y + 36f > pageHeight - margin) newColumnOrPage("教师答案页（仅供讲评核对）")
        val xIdx = if (col == 0) margin.toFloat() else (margin + colWidth + colGap).toFloat()
        canvas.drawText("—— 速查卡 ——", xIdx, y + 8f, sectionPaint)
        y += 18f
        val quick = questions.mapIndexed { idx, q ->
            val fullAns = MathTextFormatter.formatPlain(q.answer.ifBlank { "见解析" })
            "${idx + 1}.${q.id}: $fullAns"
        }.joinToString("\n")
        val quickLayout = measureTextHeight(quick, metaPaint, colWidth)
        if (y + quickLayout.height > pageHeight - margin) newColumnOrPage("教师答案页（仅供讲评核对）")
        val xQ = if (col == 0) margin.toFloat() else (margin + colWidth + colGap).toFloat()
        canvas.save()
        canvas.translate(xQ, y)
        quickLayout.draw(canvas)
        canvas.restore()

        doc.finishPage(page)
        val outDir = File(context.filesDir, "print").apply { if (!exists()) mkdirs() }
        val outFile = File(outDir, "phys_paper_${System.currentTimeMillis()}.pdf")
        FileOutputStream(outFile).use { doc.writeTo(it) }
        doc.close()
        return outFile
    }
}

/**
 * Lightweight, synchronous pure-Android vector SVG renderer supporting the full subset
 * emitted across all DB `figSvg` & KP diagrams (svg, g+transform, line+marker-start/end,
 * rect, circle, ellipse, polyline, polygon, path+arcs, text/tspan, defs/marker).
 */
internal object SimpleSvgPdfRenderer {

    private val CSS_VAR_LIGHT = mapOf(
        "var(--primary)" to "#2F5AF6",
        "var(--primary-soft)" to "#E0E7FF",
        "var(--accent)" to "#7048E8",
        "var(--accent-soft)" to "#EDE9FE",
        "var(--muted)" to "#6B7280",
        "var(--err)" to "#DC2626",
        "var(--err-soft)" to "#FEE2E2",
        "var(--ok)" to "#059669",
        "var(--ok-soft)" to "#DCFCE7",
        "var(--warn)" to "#D97706",
        "var(--warn-soft)" to "#FEF3C7",
        "var(--fg)" to "#1F1A14",
        "var(--bg)" to "#FFFFFF",
        "var(--surface)" to "#F8FAFC",
        "var(--card)" to "#FFFFFF",
        "var(--card-alt)" to "#F1F5F9",
        "var(--border)" to "#CBD5E1"
    )

    private fun parseViewBox(svgRaw: String): FloatArray {
        val m = Regex("viewBox\\s*=\\s*[\"']([^\"']+)[\"']").find(svgRaw)
        val nums = m?.groupValues?.getOrNull(1)?.trim()?.split(Regex("[\\s,]+"))?.mapNotNull { it.toFloatOrNull() }
        return if (nums != null && nums.size == 4 && nums[2] > 0f && nums[3] > 0f) {
            floatArrayOf(nums[0], nums[1], nums[2], nums[3])
        } else floatArrayOf(0f, 0f, 360f, 180f)
    }

    fun canParse(svgRaw: String): Boolean = runCatching {
        val trimmed = svgRaw.trim()
        if (!trimmed.contains("<svg")) return false
        val factory = XmlPullParserFactory.newInstance()
        val parser = factory.newPullParser()
        parser.setInput(StringReader(trimmed))
        var ev = parser.eventType
        while (ev != XmlPullParser.END_DOCUMENT) ev = parser.next()
        true
    }.getOrDefault(false)

    fun computeDrawHeight(svgRaw: String, drawWidth: Float, maxH: Float = 150f): Float {
        val vb = parseViewBox(svgRaw)
        val ratio = vb[3] / max(1f, vb[2])
        return (drawWidth * ratio).coerceIn(52f, maxH)
    }

    private fun resolveColor(raw: String?, fallback: Int): Int {
        if (raw.isNullOrBlank() || raw == "none" || raw == "transparent") return fallback
        val mapped = CSS_VAR_LIGHT[raw.trim()] ?: raw.trim()
        return runCatching { Color.parseColor(mapped) }.getOrDefault(fallback)
    }

    private fun extractStyleColor(style: String?, prop: String): String? {
        if (style.isNullOrBlank()) return null
        val m = Regex("$prop\\s*:\\s*([^;]+)").find(style)
        return m?.groupValues?.getOrNull(1)?.trim()
    }

    fun renderToCanvas(
        svgRaw: String,
        canvas: Canvas,
        left: Float,
        top: Float,
        drawWidth: Float,
        drawHeight: Float
    ) {
        val vb = parseViewBox(svgRaw)
        val scale = min(drawWidth / max(1f, vb[2]), drawHeight / max(1f, vb[3]))
        val offsetX = left + (drawWidth - vb[2] * scale) / 2f - vb[0] * scale
        val offsetY = top + (drawHeight - vb[3] * scale) / 2f - vb[1] * scale

        val bgBox = RectF(left, top, left + drawWidth, top + drawHeight)
        val cardFill = Paint().apply { color = Color.WHITE; style = Paint.Style.FILL }
        val cardBorder = Paint().apply { color = Color.parseColor("#E5DDD0"); style = Paint.Style.STROKE; strokeWidth = 0.7f }
        canvas.drawRoundRect(bgBox, 4f, 4f, cardFill)
        canvas.drawRoundRect(bgBox, 4f, 4f, cardBorder)

        canvas.save()
        canvas.clipRect(bgBox)
        canvas.translate(offsetX, offsetY)
        canvas.scale(scale, scale)

        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val factory = XmlPullParserFactory.newInstance()
        val parser = factory.newPullParser()
        parser.setInput(StringReader(svgRaw.trim()))

        var inDefs = false
        val gTransformStack = ArrayDeque<Boolean>()
        var textActive = false
        var textX = 0f
        var textY = 0f
        var textAnchor = "start"
        var textColor = Color.parseColor("#1F1A14")
        var textSize = 11.5f
        var textTransform: String? = null
        val textBuf = StringBuilder()

        fun applyAlpha(baseColor: Int, op: Float): Int {
            val clamped = op.coerceIn(0f, 1f)
            val a = (Color.alpha(baseColor) * clamped).toInt().coerceIn(0, 255)
            return Color.argb(a, Color.red(baseColor), Color.green(baseColor), Color.blue(baseColor))
        }

        var ev = parser.eventType
        while (ev != XmlPullParser.END_DOCUMENT) {
            when (ev) {
                XmlPullParser.START_TAG -> {
                    val tag = parser.name
                    if (tag == "defs" || tag == "marker") {
                        inDefs = true
                    } else if (!inDefs) {
                        if (tag == "g") {
                            val pushed = applySvgTransform(canvas, parser.getAttributeValue(null, "transform"))
                            gTransformStack.addLast(pushed)
                        } else {
                            val style = parser.getAttributeValue(null, "style")
                            val strokeRaw = parser.getAttributeValue(null, "stroke") ?: extractStyleColor(style, "stroke")
                            val fillRaw = parser.getAttributeValue(null, "fill") ?: extractStyleColor(style, "fill")
                            val sw = parser.getAttributeValue(null, "stroke-width")?.toFloatOrNull() ?: 1.5f
                            val elemOp = parser.getAttributeValue(null, "opacity")?.toFloatOrNull() ?: 1f
                            val fillOp = (parser.getAttributeValue(null, "fill-opacity")?.toFloatOrNull() ?: 1f) * elemOp
                            val strokeOp = (parser.getAttributeValue(null, "stroke-opacity")?.toFloatOrNull() ?: 1f) * elemOp
                            val dashRaw = parser.getAttributeValue(null, "stroke-dasharray")
                            val dash = dashRaw?.split(Regex("[\\s,]+"))?.mapNotNull { it.toFloatOrNull() }?.toFloatArray()
                            val elemTr = parser.getAttributeValue(null, "transform")

                            when (tag) {
                                "line" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val x1 = parser.getAttributeValue(null, "x1")?.toFloatOrNull() ?: 0f
                                    val y1 = parser.getAttributeValue(null, "y1")?.toFloatOrNull() ?: 0f
                                    val x2 = parser.getAttributeValue(null, "x2")?.toFloatOrNull() ?: 0f
                                    val y2 = parser.getAttributeValue(null, "y2")?.toFloatOrNull() ?: 0f
                                    val c = applyAlpha(resolveColor(strokeRaw, Color.DKGRAY), strokeOp)
                                    paint.reset(); paint.isAntiAlias = true
                                    paint.style = Paint.Style.STROKE
                                    paint.color = c
                                    paint.strokeWidth = sw
                                    paint.strokeCap = Paint.Cap.ROUND
                                    if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                    canvas.drawLine(x1, y1, x2, y2, paint)

                                    if (!parser.getAttributeValue(null, "marker-end").isNullOrBlank()) {
                                        drawArrowHead(canvas, x1, y1, x2, y2, c, max(5.6f, sw * 3.2f))
                                    }
                                    if (!parser.getAttributeValue(null, "marker-start").isNullOrBlank()) {
                                        drawArrowHead(canvas, x2, y2, x1, y1, c, max(5.6f, sw * 3.2f))
                                    }
                                    if (saved) canvas.restore()
                                }
                                "rect" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val x = parser.getAttributeValue(null, "x")?.toFloatOrNull() ?: 0f
                                    val y = parser.getAttributeValue(null, "y")?.toFloatOrNull() ?: 0f
                                    val w = parser.getAttributeValue(null, "width")?.toFloatOrNull() ?: 0f
                                    val h = parser.getAttributeValue(null, "height")?.toFloatOrNull() ?: 0f
                                    val rx = parser.getAttributeValue(null, "rx")?.toFloatOrNull() ?: 0f
                                    val r = RectF(x, y, x + w, y + h)
                                    if (fillRaw != "none" && !fillRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.FILL
                                        paint.color = applyAlpha(resolveColor(fillRaw, Color.LTGRAY), fillOp)
                                        canvas.drawRoundRect(r, rx, rx, paint)
                                    }
                                    if (strokeRaw != "none" && !strokeRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.STROKE
                                        paint.color = applyAlpha(resolveColor(strokeRaw, Color.DKGRAY), strokeOp)
                                        paint.strokeWidth = sw
                                        if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                        canvas.drawRoundRect(r, rx, rx, paint)
                                    }
                                    if (saved) canvas.restore()
                                }
                                "circle" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val cx = parser.getAttributeValue(null, "cx")?.toFloatOrNull() ?: 0f
                                    val cy = parser.getAttributeValue(null, "cy")?.toFloatOrNull() ?: 0f
                                    val rad = parser.getAttributeValue(null, "r")?.toFloatOrNull() ?: 3f
                                    if (fillRaw != "none") {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.FILL
                                        paint.color = applyAlpha(resolveColor(fillRaw, Color.parseColor("#2F5AF6")), fillOp)
                                        canvas.drawCircle(cx, cy, rad, paint)
                                    }
                                    if (strokeRaw != "none" && !strokeRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.STROKE
                                        paint.color = applyAlpha(resolveColor(strokeRaw, Color.DKGRAY), strokeOp)
                                        paint.strokeWidth = sw
                                        if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                        canvas.drawCircle(cx, cy, rad, paint)
                                    }
                                    if (saved) canvas.restore()
                                }
                                "ellipse" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val cx = parser.getAttributeValue(null, "cx")?.toFloatOrNull() ?: 0f
                                    val cy = parser.getAttributeValue(null, "cy")?.toFloatOrNull() ?: 0f
                                    val rx = parser.getAttributeValue(null, "rx")?.toFloatOrNull() ?: 0f
                                    val ry = parser.getAttributeValue(null, "ry")?.toFloatOrNull() ?: 0f
                                    val oval = RectF(cx - rx, cy - ry, cx + rx, cy + ry)
                                    if (fillRaw != "none" && !fillRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.FILL
                                        paint.color = applyAlpha(resolveColor(fillRaw, Color.LTGRAY), fillOp)
                                        canvas.drawOval(oval, paint)
                                    }
                                    if (strokeRaw != "none" && !strokeRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.STROKE
                                        paint.color = applyAlpha(resolveColor(strokeRaw, Color.DKGRAY), strokeOp)
                                        paint.strokeWidth = sw
                                        if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                        canvas.drawOval(oval, paint)
                                    }
                                    if (saved) canvas.restore()
                                }
                                "polyline", "polygon" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val ptsRaw = parser.getAttributeValue(null, "points").orEmpty()
                                    val nums = ptsRaw.trim().split(Regex("[\\s,]+")).mapNotNull { it.toFloatOrNull() }
                                    if (nums.size >= 4) {
                                        val path = Path()
                                        path.moveTo(nums[0], nums[1])
                                        var i = 2
                                        while (i + 1 < nums.size) {
                                            path.lineTo(nums[i], nums[i + 1])
                                            i += 2
                                        }
                                        if (tag == "polygon") path.close()
                                        if (fillRaw != "none" && !fillRaw.isNullOrBlank()) {
                                            paint.reset(); paint.isAntiAlias = true
                                            paint.style = Paint.Style.FILL
                                            paint.color = applyAlpha(resolveColor(fillRaw, Color.LTGRAY), fillOp)
                                            canvas.drawPath(path, paint)
                                        }
                                        if (strokeRaw != "none" && !strokeRaw.isNullOrBlank()) {
                                            paint.reset(); paint.isAntiAlias = true
                                            paint.style = Paint.Style.STROKE
                                            paint.color = applyAlpha(resolveColor(strokeRaw, Color.DKGRAY), strokeOp)
                                            paint.strokeWidth = sw
                                            if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                            canvas.drawPath(path, paint)
                                        }
                                    }
                                    if (saved) canvas.restore()
                                }
                                "path" -> {
                                    val saved = applySvgTransform(canvas, elemTr)
                                    val d = parser.getAttributeValue(null, "d").orEmpty()
                                    val path = parseSvgPath(d)
                                    if (fillRaw != "none" && !fillRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.FILL
                                        paint.color = applyAlpha(resolveColor(fillRaw, Color.LTGRAY), fillOp)
                                        canvas.drawPath(path, paint)
                                    }
                                    if (strokeRaw != "none" && !strokeRaw.isNullOrBlank()) {
                                        paint.reset(); paint.isAntiAlias = true
                                        paint.style = Paint.Style.STROKE
                                        paint.color = applyAlpha(resolveColor(strokeRaw, Color.parseColor("#2F5AF6")), strokeOp)
                                        paint.strokeWidth = sw
                                        if (dash != null && dash.size >= 2) paint.pathEffect = DashPathEffect(dash, 0f)
                                        canvas.drawPath(path, paint)
                                    }
                                    if (saved) canvas.restore()
                                }
                                "text" -> {
                                    textActive = true
                                    textBuf.clear()
                                    textX = parser.getAttributeValue(null, "x")?.toFloatOrNull() ?: 0f
                                    textY = parser.getAttributeValue(null, "y")?.toFloatOrNull() ?: 0f
                                    textAnchor = parser.getAttributeValue(null, "text-anchor") ?: "start"
                                    textColor = applyAlpha(resolveColor(fillRaw, Color.parseColor("#1F1A14")), fillOp)
                                    textSize = parser.getAttributeValue(null, "font-size")?.replace("px", "")?.toFloatOrNull() ?: 11.5f
                                    textTransform = elemTr
                                }
                            }
                        }
                    }
                }
                XmlPullParser.TEXT -> {
                    if (textActive && !inDefs) textBuf.append(parser.text)
                }
                XmlPullParser.END_TAG -> {
                    val tag = parser.name
                    if (tag == "defs" || tag == "marker") {
                        inDefs = false
                    } else if (!inDefs && tag == "g") {
                        if (gTransformStack.isNotEmpty() && gTransformStack.removeLast()) {
                            canvas.restore()
                        }
                    } else if (tag == "text" && textActive) {
                        textActive = false
                        val txt = MathTextFormatter.formatPlain(textBuf.toString())
                        if (txt.isNotBlank()) {
                            val saved = applySvgTransform(canvas, textTransform)
                            paint.reset(); paint.isAntiAlias = true
                            paint.color = textColor
                            paint.textSize = textSize
                            paint.textAlign = when (textAnchor) {
                                "middle" -> Paint.Align.CENTER
                                "end" -> Paint.Align.RIGHT
                                else -> Paint.Align.LEFT
                            }
                            canvas.drawText(txt, textX, textY, paint)
                            if (saved) canvas.restore()
                        }
                        textTransform = null
                    }
                }
            }
            ev = parser.next()
        }
        while (gTransformStack.isNotEmpty()) {
            if (gTransformStack.removeLast()) canvas.restore()
        }
        canvas.restore()
    }

    private fun applySvgTransform(canvas: Canvas, transformRaw: String?): Boolean {
        if (transformRaw.isNullOrBlank()) return false
        val ops = Regex("(translate|rotate|scale)\\s*\\(([^)]*)\\)").findAll(transformRaw).toList()
        if (ops.isEmpty()) return false
        canvas.save()
        for (op in ops) {
            val kind = op.groupValues[1]
            val nums = op.groupValues[2].trim().split(Regex("[\\s,]+")).mapNotNull { it.toFloatOrNull() }
            if (nums.isEmpty()) continue
            when (kind) {
                "translate" -> canvas.translate(nums[0], nums.getOrElse(1) { 0f })
                "rotate" -> {
                    if (nums.size >= 3) canvas.rotate(nums[0], nums[1], nums[2])
                    else canvas.rotate(nums[0])
                }
                "scale" -> {
                    val sx = nums[0]
                    val sy = nums.getOrElse(1) { sx }
                    canvas.scale(sx, sy)
                }
            }
        }
        return true
    }

    private fun drawArrowHead(canvas: Canvas, x1: Float, y1: Float, x2: Float, y2: Float, color: Int, size: Float) {
        val dx = x2 - x1
        val dy = y2 - y1
        val len = kotlin.math.hypot(dx.toDouble(), dy.toDouble()).toFloat()
        if (len < 1f) return
        val ux = dx / len
        val uy = dy / len
        val px = -uy
        val py = ux
        val path = Path().apply {
            moveTo(x2, y2)
            lineTo(x2 - ux * size + px * (size * 0.45f), y2 - uy * size + py * (size * 0.45f))
            lineTo(x2 - ux * size - px * (size * 0.45f), y2 - uy * size - py * (size * 0.45f))
            close()
        }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; this.color = color }
        canvas.drawPath(path, fill)
    }

    internal fun parseSvgPath(d: String): Path {
        val path = Path()
        val tokens = Regex("[MmLlQqTtCcSsAaZzHhVv]|-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?").findAll(d).map { it.value }.toList()
        var i = 0
        var cmd = ""
        var prevCmd = ""
        var cx = 0f
        var cy = 0f
        var lastCtrlX = 0f
        var lastCtrlY = 0f
        var startX = 0f
        var startY = 0f
        while (i < tokens.size) {
            val t = tokens[i]
            if (t.length == 1 && t[0].isLetter()) {
                cmd = t
                i++
                if (cmd == "Z" || cmd == "z") {
                    path.close()
                    cx = startX
                    cy = startY
                    prevCmd = cmd
                }
                continue
            }
            fun nextF(): Float = tokens.getOrNull(i++)?.toFloatOrNull() ?: 0f
            when (cmd) {
                "M" -> { cx = nextF(); cy = nextF(); startX = cx; startY = cy; path.moveTo(cx, cy); prevCmd = cmd; cmd = "L" }
                "m" -> { cx += nextF(); cy += nextF(); startX = cx; startY = cy; path.moveTo(cx, cy); prevCmd = cmd; cmd = "l" }
                "L" -> { cx = nextF(); cy = nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "l" -> { cx += nextF(); cy += nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "H" -> { cx = nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "h" -> { cx += nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "V" -> { cy = nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "v" -> { cy += nextF(); path.lineTo(cx, cy); prevCmd = cmd }
                "Q" -> {
                    val x1 = nextF(); val y1 = nextF(); val x2 = nextF(); val y2 = nextF()
                    path.quadTo(x1, y1, x2, y2); lastCtrlX = x1; lastCtrlY = y1; cx = x2; cy = y2; prevCmd = cmd
                }
                "q" -> {
                    val x1 = cx + nextF(); val y1 = cy + nextF(); val x2 = cx + nextF(); val y2 = cy + nextF()
                    path.quadTo(x1, y1, x2, y2); lastCtrlX = x1; lastCtrlY = y1; cx = x2; cy = y2; prevCmd = cmd
                }
                "T", "t" -> {
                    val x1 = if (prevCmd in listOf("Q", "q", "T", "t")) 2f * cx - lastCtrlX else cx
                    val y1 = if (prevCmd in listOf("Q", "q", "T", "t")) 2f * cy - lastCtrlY else cy
                    val x2 = if (cmd == "t") cx + nextF() else nextF()
                    val y2 = if (cmd == "t") cy + nextF() else nextF()
                    path.quadTo(x1, y1, x2, y2); lastCtrlX = x1; lastCtrlY = y1; cx = x2; cy = y2; prevCmd = cmd
                }
                "C" -> {
                    val x1 = nextF(); val y1 = nextF(); val x2 = nextF(); val y2 = nextF(); val x3 = nextF(); val y3 = nextF()
                    path.cubicTo(x1, y1, x2, y2, x3, y3); lastCtrlX = x2; lastCtrlY = y2; cx = x3; cy = y3; prevCmd = cmd
                }
                "c" -> {
                    val x1 = cx + nextF(); val y1 = cy + nextF(); val x2 = cx + nextF(); val y2 = cy + nextF(); val x3 = cx + nextF(); val y3 = cy + nextF()
                    path.cubicTo(x1, y1, x2, y2, x3, y3); lastCtrlX = x2; lastCtrlY = y2; cx = x3; cy = y3; prevCmd = cmd
                }
                "S", "s" -> {
                    val x1 = if (prevCmd in listOf("C", "c", "S", "s")) 2f * cx - lastCtrlX else cx
                    val y1 = if (prevCmd in listOf("C", "c", "S", "s")) 2f * cy - lastCtrlY else cy
                    val x2 = if (cmd == "s") cx + nextF() else nextF()
                    val y2 = if (cmd == "s") cy + nextF() else nextF()
                    val x3 = if (cmd == "s") cx + nextF() else nextF()
                    val y3 = if (cmd == "s") cy + nextF() else nextF()
                    path.cubicTo(x1, y1, x2, y2, x3, y3); lastCtrlX = x2; lastCtrlY = y2; cx = x3; cy = y3; prevCmd = cmd
                }
                "A", "a" -> {
                    val rx = nextF(); val ry = nextF(); val rot = nextF()
                    val largeArc = nextF() != 0f; val sweep = nextF() != 0f
                    val nx = if (cmd == "a") cx + nextF() else nextF()
                    val ny = if (cmd == "a") cy + nextF() else nextF()
                    appendSvgArc(path, cx, cy, rx, ry, rot, largeArc, sweep, nx, ny)
                    cx = nx; cy = ny; prevCmd = cmd
                }
                else -> i++
            }
        }
        return path
    }

    private fun appendSvgArc(
        path: Path,
        x1: Float,
        y1: Float,
        rxIn: Float,
        ryIn: Float,
        phiDeg: Float,
        largeArc: Boolean,
        sweep: Boolean,
        x2: Float,
        y2: Float
    ) {
        if ((x1 == x2 && y1 == y2) || rxIn == 0f || ryIn == 0f) {
            path.lineTo(x2, y2)
            return
        }
        var rx = kotlin.math.abs(rxIn.toDouble())
        var ry = kotlin.math.abs(ryIn.toDouble())
        val phi = Math.toRadians((phiDeg % 360f).toDouble())
        val cosPhi = kotlin.math.cos(phi)
        val sinPhi = kotlin.math.sin(phi)

        val dx2 = (x1 - x2) / 2.0
        val dy2 = (y1 - y2) / 2.0
        val x1p = cosPhi * dx2 + sinPhi * dy2
        val y1p = -sinPhi * dx2 + cosPhi * dy2

        val rxSq = rx * rx
        val rySq = ry * ry
        val x1pSq = x1p * x1p
        val y1pSq = y1p * y1p
        val radiiCheck = x1pSq / rxSq + y1pSq / rySq
        if (radiiCheck > 1.0) {
            val s = kotlin.math.sqrt(radiiCheck)
            rx *= s
            ry *= s
        }
        val rx2 = rx * rx
        val ry2 = ry * ry
        val num = max(0.0, rx2 * ry2 - rx2 * y1pSq - ry2 * x1pSq)
        val den = rx2 * y1pSq + ry2 * x1pSq
        val coef = (if (largeArc == sweep) -1.0 else 1.0) * kotlin.math.sqrt(if (den > 0.0) num / den else 0.0)
        val cxp = coef * (rx * y1p / ry)
        val cyp = coef * (-ry * x1p / rx)

        val cxCenter = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2.0
        val cyCenter = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2.0

        fun vecAngle(ux: Double, uy: Double, vx: Double, vy: Double): Double {
            val dot = ux * vx + uy * vy
            val len = kotlin.math.hypot(ux, uy) * kotlin.math.hypot(vx, vy)
            val ang = kotlin.math.acos((if (len > 0.0) dot / len else 1.0).coerceIn(-1.0, 1.0))
            return if (ux * vy - uy * vx < 0.0) -ang else ang
        }

        val theta1 = vecAngle(1.0, 0.0, (x1p - cxp) / rx, (y1p - cyp) / ry)
        var dTheta = vecAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
        if (!sweep && dTheta > 0.0) dTheta -= 2.0 * Math.PI
        else if (sweep && dTheta < 0.0) dTheta += 2.0 * Math.PI

        val segs = max(1, kotlin.math.ceil(kotlin.math.abs(dTheta) / (Math.PI / 2.0)).toInt())
        val delta = dTheta / segs
        val alpha = (4.0 / 3.0) * kotlin.math.tan(delta / 4.0)

        var t = theta1
        for (sIdx in 0 until segs) {
            val tNext = t + delta
            val cos1 = kotlin.math.cos(t); val sin1 = kotlin.math.sin(t)
            val cos2 = kotlin.math.cos(tNext); val sin2 = kotlin.math.sin(tNext)

            val ep1x = rx * (cos1 - alpha * sin1); val ep1y = ry * (sin1 + alpha * cos1)
            val ep2x = rx * (cos2 + alpha * sin2); val ep2y = ry * (sin2 - alpha * cos2)
            val epx = rx * cos2; val epy = ry * sin2

            val c1x = (cxCenter + cosPhi * ep1x - sinPhi * ep1y).toFloat()
            val c1y = (cyCenter + sinPhi * ep1x + cosPhi * ep1y).toFloat()
            val c2x = (cxCenter + cosPhi * ep2x - sinPhi * ep2y).toFloat()
            val c2y = (cyCenter + sinPhi * ep2x + cosPhi * ep2y).toFloat()
            val ex = (cxCenter + cosPhi * epx - sinPhi * epy).toFloat()
            val ey = (cyCenter + sinPhi * epx + cosPhi * epy).toFloat()

            path.cubicTo(c1x, c1y, c2x, c2y, ex, ey)
            t = tNext
        }
    }
}
