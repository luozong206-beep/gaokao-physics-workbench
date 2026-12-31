package com.qingcheng.physics

import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.qingcheng.physics.core.diagnostics.DiagnosticEntry
import com.qingcheng.physics.data.backup.BackupManager
import com.qingcheng.physics.data.model.AttemptEntity
import com.qingcheng.physics.data.model.AutoAnsSpecDto
import com.qingcheng.physics.data.model.KnowledgePointEntity
import com.qingcheng.physics.data.model.QuestionEntity
import com.qingcheng.physics.data.model.ReviewEntity
import com.qingcheng.physics.data.model.QuestionRawDto
import com.qingcheng.physics.domain.engine.ExamPdfExporter
import com.qingcheng.physics.domain.engine.MasteryEngine
import com.qingcheng.physics.domain.engine.MathTextFormatter
import com.qingcheng.physics.domain.engine.NumericGrader
import com.qingcheng.physics.domain.engine.OnboardingPlanBuilder
import com.qingcheng.physics.domain.engine.PhotoMistakeHelper
import com.qingcheng.physics.domain.engine.QuestionQualityGuard
import com.qingcheng.physics.domain.engine.QuestionQueueEngine
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import com.qingcheng.physics.data.model.PhotoMistakeEntity
import com.qingcheng.physics.ui.PracticeSessionCoordinator
import com.qingcheng.physics.ui.PracticeSessionState
import com.qingcheng.physics.ui.QuestionAnswerRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.Json
import java.io.File
import com.qingcheng.physics.domain.hardware.OcrLineBox
import com.qingcheng.physics.domain.hardware.ScanImageProcessor
import com.qingcheng.physics.domain.hardware.ScanInkFilter
import com.qingcheng.physics.domain.vision.VisionMath
import com.qingcheng.physics.ui.components.MathContentClassifier
import com.qingcheng.physics.ui.components.NativeMathFormatter
import com.qingcheng.physics.ui.screens.VernierMath
import org.junit.Assert.*
import org.junit.Test
import org.xml.sax.InputSource
import java.io.StringReader
import javax.xml.parsers.DocumentBuilderFactory
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class EngineUnitTest {

    private fun sampleKps(): List<KnowledgePointEntity> = listOf(
        KnowledgePointEntity("KP1", "B1", "必修一", "U1", "直线运动", "S1", "匀变速", "匀变速直线运动", 5, "[]", "{}", null, ""),
        KnowledgePointEntity("KP2", "B2", "必修二", "U2", "曲线运动", "S2", "抛体", "平抛运动", 4, "[]", "{}", null, ""),
        KnowledgePointEntity("KP3", "X2", "选修二", "U3", "电磁", "S3", "磁场", "洛伦兹力", 5, "[]", "{}", null, "")
    )

    private fun sampleQuestion(
        id: String,
        kps: String,
        type: String = "single",
        real: Boolean = true,
        needsFig: Boolean = false
    ) = QuestionEntity(
        id = id,
        type = type,
        kpsCsv = kps,
        difficulty = 3,
        source = if (real) "广东高考" else "模拟",
        sourceBucket = if (real) "real" else "elite",
        isReal = real,
        isMock = !real,
        needsFig = needsFig,
        stem = "Test $id",
        optsJson = "[\"A\",\"B\"]",
        answer = "A",
        explanation = "Exp $id",
        figAsset = null,
        figSvg = null,
        subsJson = "[]",
        autoAnsJson = "[]",
        searchText = ""
    )

    @Test
    fun masteryEngineIdentifiesWeakGapsAndNeverImputesUntestedScore() {
        val kps = sampleKps()
        // Fresh user with 0 attempts must NEVER receive fake score 45 or projected gain
        val emptyReport = MasteryEngine.compute(kps, emptyList(), weakKpIds = emptySet())
        assertEquals(0, emptyReport.testedCount)
        assertNull(emptyReport.predictedScore)
        assertNull(emptyReport.projectedScoreAfterTop3)
        assertEquals(0, emptyReport.validAttemptCount)

        val attempts = listOf(
            AttemptEntity("a1", "Q1", "KP1", 1.0, 10_000L, confidence = "sure", hintLevel = 0, timestamp = 1000L),
            AttemptEntity("a2", "Q2", "KP2", 0.2, 20_000L, timestamp = 2000L),
            AttemptEntity("a3", "Q3", "KP3", 0.4, 30_000L, cause = "公式记错", timestamp = 3000L),
            AttemptEntity("a4", "Q4", "KP1", 1.0, 15_000L, confidence = "guess", hintLevel = 1, timestamp = 4000L),
            AttemptEntity("a5", "M0181", "KP1", 0.0, 5_000L, timestamp = 5000L), // quarantined ignored
            AttemptEntity("a6", "Q6", "KP1", 0.0, 5_000L, confidence = MasteryEngine.VOIDED_CONFIDENCE, timestamp = 6000L) // voided ignored
        )
        val report = MasteryEngine.compute(kps, attempts, weakKpIds = emptySet())
        assertEquals(3, report.testedCount)
        assertEquals(2, report.gapCount)
        assertEquals("KP2", report.gapList.first().kpId)
        assertNotNull(report.predictedScore)
        assertNull(report.projectedScoreAfterTop3)
        assertEquals(1, report.independentCorrectCount)
        assertEquals(1, report.assistedCorrectCount)
        assertEquals(4, report.validAttemptCount)
        assertEquals("ok", report.kpStatus["KP1"]?.status)
        assertEquals("weak", report.kpStatus["KP2"]?.status)
    }

    @Test
    fun spacedRepetitionHandlesCleanRecallGuessAndMastery() {
        val now = 1_700_000_000_000L
        // First-try correct never adds to mistake queue
        assertNull(
            SpacedRepetitionEngine.nextReview(
                existing = null,
                questionId = "Q1",
                correct = true,
                cause = "",
                confidence = "sure",
                hintLevel = 0,
                now = now
            )
        )
        // Wrong answer enters stage 0 due in 1 day
        val rev0 = SpacedRepetitionEngine.nextReview(
            existing = null,
            questionId = "Q1",
            correct = false,
            cause = "受力漏力",
            confidence = "normal",
            hintLevel = 0,
            now = now
        )!!
        assertEquals(0, rev0.stage)
        assertEquals("受力漏力", rev0.cause)
        assertFalse(rev0.mastered)

        // Guessing stays at stage 0
        val afterGuess = SpacedRepetitionEngine.nextReview(
            existing = rev0,
            questionId = "Q1",
            correct = true,
            cause = "",
            confidence = "guess",
            hintLevel = 0,
            now = now + 86_400_000L
        )!!
        assertEquals(0, afterGuess.stage)

        // Clean recall advances stage 0 -> 1
        val afterClean = SpacedRepetitionEngine.nextReview(
            existing = rev0,
            questionId = "Q1",
            correct = true,
            cause = "",
            confidence = "sure",
            hintLevel = 0,
            now = now + 86_400_000L
        )!!
        assertEquals(1, afterClean.stage)
        assertFalse(afterClean.mastered)

        // Advancing past final interval marks mastered
        val finalStage = ReviewEntity("Q1::0", "Q1", stage = 4, cause = "受力漏力", dueAt = now, lastAt = now)
        val mastered = SpacedRepetitionEngine.nextReview(
            existing = finalStage,
            questionId = "Q1",
            correct = true,
            cause = "",
            confidence = "sure",
            hintLevel = 0,
            now = now + 1000L
        )!!
        assertTrue(mastered.mastered)

        // First-try guessed or hinted correct schedules unhinted verification instead of dropping!
        val guessedFirst = SpacedRepetitionEngine.nextReview(
            existing = null,
            questionId = "Q9",
            correct = true,
            cause = "",
            confidence = "guess",
            hintLevel = 0,
            now = now
        )
        assertNotNull(guessedFirst)
        assertEquals("猜对", guessedFirst!!.cause)

        // T05: Single source of truth cause tag counts match active reviews only (NO ghost attempt tag!)
        val oldAttempt = AttemptEntity("att1", "S013", "KP1", 0.0, 5000L, cause = "概念理解偏差", timestamp = now)
        val updatedReview = ReviewEntity("S013::0", "S013", stage = 0, cause = "概念不清", dueAt = now, lastAt = now)
        val sum = SpacedRepetitionEngine.summarize(listOf(oldAttempt), listOf(updatedReview), now = now)
        assertEquals(listOf("概念不清" to 1), sum.topWeakCauses)
        assertEquals(1, sum.totalMissCount)
    }

    @Test
    fun numericGraderParsesScientificNotationAndConvertsUnits() {
        val spec = AutoAnsSpecDto(label = "速度", valNum = 10.0, unit = "m/s", tol = 0.03)
        assertTrue(NumericGrader.grade("10 m/s", spec).ok)
        assertTrue(NumericGrader.grade("36 km/h", spec).ok)
        assertTrue(NumericGrader.grade("1.0×10^1 m/s", spec).ok)
        assertFalse(NumericGrader.grade("15 m/s", spec).ok)
        assertFalse(NumericGrader.grade("10 N", spec).ok)
    }

    @Test
    fun shareCodeRoundTripValidatesCrcAndFiltersNeedsFig() {
        val qs = listOf(
            sampleQuestion("R001", "KP1", needsFig = false),
            sampleQuestion("R002", "KP2", needsFig = true),
            sampleQuestion("M003", "KP1,KP3", real = false, needsFig = false)
        )
        val code = QuestionQueueEngine.encodeShareCode("动力学专题", listOf("R001", "M003"))
        assertTrue(code.startsWith("PHYSQ1:"))
        val decoded = QuestionQueueEngine.decodeShareCode(code)
        assertNotNull(decoded)
        assertTrue(decoded!!.crcValid)
        assertEquals("动力学专题", decoded.title)
        assertEquals(listOf("R001", "M003"), decoded.qids)

        // Tampered CRC fails validation
        val tampered = code.dropLast(4) + "beef"
        assertFalse(QuestionQueueEngine.decodeShareCode(tampered)!!.crcValid)

        val playable = QuestionQueueEngine.buildQueueByIds(listOf("R001", "R002", "M003"), qs.associateBy { it.id })
        assertEquals(listOf("R001", "M003"), playable.map { it.id })
    }

    @Test
    fun backupChecksumAndSanitizationAreDeterministic() {
        val h1 = BackupManager.fnv1aHex("{\"format\":\"phys-workbench-backup\"}")
        val h2 = BackupManager.fnv1aHex("{\"format\":\"phys-workbench-backup\"}")
        assertEquals(8, h1.length)
        assertEquals(h1, h2)
        assertEquals("R141", BackupManager.sanitizeId("R141"))
        assertEquals("S001", BackupManager.sanitizeId("../evil/path"))
    }

    @Test
    fun mathContentClassifierRoutesNativeVsRichCorrectly() {
        // Pure Chinese & plain physical values render fast in native Compose Text
        assertTrue(MathContentClassifier.canRenderNatively("小车做匀加速直线运动，加速度大小为 2 m/s", "math"))
        assertTrue(MathContentClassifier.canRenderNatively("只有①③正确", "math"))
        assertTrue(MathContentClassifier.canRenderNatively("简明步骤总结文本", "md"))

        // Linear physics equations & simple inline LaTeX now render natively at 120Hz (0 WebView)
        assertTrue(MathContentClassifier.canRenderNatively("v = v_0 + at", "math"))
        assertTrue(MathContentClassifier.canRenderNatively("\\(F = ma\\)", "math"))
        assertTrue(MathContentClassifier.canRenderNatively("F=ma", "eq"))
        assertTrue(MathContentClassifier.canRenderNatively("F_{合} = ma", "eq"))
        assertTrue(MathContentClassifier.canRenderNatively("0<f≤fmax", "math"))
        assertTrue(MathContentClassifier.canRenderNatively("W = Fl\\cos\\alpha", "eq"))
        assertTrue(MathContentClassifier.canRenderNatively("\\Delta x = aT^{2}", "math"))

        // Complex 2D LaTeX, Markdown tables/headings, and SVG strictly route to WebView/KaTeX
        assertFalse(MathContentClassifier.canRenderNatively("\$E_k = \\frac{1}{2}mv^2\$", "math"))
        assertFalse(MathContentClassifier.canRenderNatively("\\sqrt{gR}", "eq"))
        assertFalse(MathContentClassifier.canRenderNatively("\\sum F_{x}=0", "math"))
        assertFalse(MathContentClassifier.canRenderNatively("v_{\\frac{t}{2}}=\\bar v", "eq"))
        assertFalse(MathContentClassifier.canRenderNatively("<svg></svg>", "svg"))
        assertFalse(MathContentClassifier.canRenderNatively("<svg class=\"kpfig\" viewBox=\"0 0 100 100\"></svg>", "eq"))
        assertEquals("svg", MathContentClassifier.effectiveMode("<svg class=\"kpfig\"></svg>", "eq"))
        assertFalse(MathContentClassifier.canRenderNatively("| 项目 | 数据 |\n|---|---|\n| v | 3 |", "md"))
        assertFalse(MathContentClassifier.canRenderNatively("## 核心模型\n- 受力分析", "md"))
    }

    @Test
    fun nativeMathFormatterConvertsSubSupGreekAndStripsDelimiters() {
        val f1 = NativeMathFormatter.format("v = v_0 + at", isEquation = true)
        assertEquals("v = v0 + at", f1.text)
        assertTrue(f1.spanStyles.any { it.item.baselineShift != null && f1.text.substring(it.start, it.end) == "0" })

        val f2 = NativeMathFormatter.format("W = Fl\\cos\\alpha", isEquation = true)
        assertEquals("W = Flcosα", f2.text)

        val f3 = NativeMathFormatter.format("\\Delta x = aT^{2}", isEquation = false)
        assertEquals("Δx = aT2", f3.text)
        assertTrue(f3.spanStyles.any { it.item.baselineShift != null && f3.text.substring(it.start, it.end) == "2" })

        val f4 = NativeMathFormatter.format("F_{合}=ma", isEquation = false)
        assertEquals("F合=ma", f4.text)
        assertTrue(f4.spanStyles.any { it.item.baselineShift != null && f4.text.substring(it.start, it.end) == "合" })

        val f5 = NativeMathFormatter.format("\\(F = ma\\)", isEquation = false)
        assertEquals("F = ma", f5.text)

        val f6 = NativeMathFormatter.format("F合 = ma", isEquation = true)
        assertEquals("F合 = ma", f6.text)
        assertTrue(f6.spanStyles.any { it.item.baselineShift != null && f6.text.substring(it.start, it.end) == "合" })
    }

    @Test
    fun questionRegionSlicerSplitsNumberedAndDualColumnExamPages() {
        val singleColLines = listOf(
            OcrLineBox("1. 如图所示，一物块沿斜面下滑", 60, 80, 920, 120),
            OcrLineBox("A. 2 m/s  B. 4 m/s", 60, 130, 620, 170),
            OcrLineBox("2. 带电粒子在匀强磁场中做圆周运动", 60, 260, 940, 300),
            OcrLineBox("求粒子的比荷 q/m。", 60, 310, 540, 350)
        )
        val regionsSingle = ScanImageProcessor.clusterLinesToQuestionRegions(singleColLines, 1000, 1400)
        assertEquals(2, regionsSingle.size)
        assertTrue(regionsSingle[0].quad[0].y < regionsSingle[1].quad[0].y)

        // Dual-column A4 page: 2 columns x 2 questions = 4 distinct regions ordered Left-top -> Right-bottom
        val dualColLines = listOf(
            OcrLineBox("1. 左栏第一题题干", 40, 100, 460, 140),
            OcrLineBox("A. 选项一  B. 选项二", 40, 150, 440, 185),
            OcrLineBox("2. 左栏第二题题干", 40, 420, 460, 460),
            OcrLineBox("3. 右栏第三题题干", 540, 100, 950, 140),
            OcrLineBox("4. 右栏第四题题干", 540, 420, 960, 460)
        )
        val regionsDual = ScanImageProcessor.clusterLinesToQuestionRegions(dualColLines, 1000, 1400)
        assertEquals(4, regionsDual.size)
        assertTrue(regionsDual[0].quad[1].x < 0.55f)
        assertTrue(regionsDual[2].quad[0].x > 0.45f)
    }

    @Test
    fun visionMathDecodesDocAlignerHeatmapsAndCtcSequences() {
        // 4 corner heatmaps (8x8): TL@(1,1), TR@(6,1), BR@(6,6), BL@(1,6)
        val hm = Array(4) { Array(8) { FloatArray(8) { 0.02f } } }
        hm[0][1][1] = 0.92f; hm[0][1][2] = 0.45f
        hm[1][1][6] = 0.90f
        hm[2][6][6] = 0.88f
        hm[3][6][1] = 0.91f
        val quad = VisionMath.decodeHeatmapCentroids(hm, threshold = 0.3f)
        assertNotNull(quad)
        assertEquals(4, quad!!.size)
        assertTrue(quad[0].x < 0.35f && quad[0].y < 0.30f) // TL
        assertTrue(quad[1].x > 0.70f && quad[1].y < 0.30f) // TR
        assertTrue(quad[2].x > 0.70f && quad[2].y > 0.70f) // BR
        assertTrue(quad[3].x < 0.30f && quad[3].y > 0.70f) // BL

        // Collapsed tiny quad (< 4% area) must be rejected so OpenCV fallback activates cleanly
        val collapsed = Array(4) { Array(8) { FloatArray(8) } }
        for (ch in 0 until 4) collapsed[ch][4][4] = 0.95f
        assertNull(VisionMath.decodeHeatmapCentroids(collapsed, threshold = 0.3f))

        // PP-OCRv4 dictionary: blank=0, keys=1..N, trailing space=N+1
        val dict = VisionMath.buildPpocrDict(listOf("物", "理", "公式"))
        assertEquals(4, dict.size) // 3 keys + trailing " "
        val logits = Array(7) { FloatArray(5) { 0.01f } }
        // Sequence indices: [1("物"), 1("物"), 0(blank), 2("理"), 4(" "), 3("公式"), 0(blank)] -> "物理 公式"
        logits[0][1] = 0.95f
        logits[1][1] = 0.90f
        logits[2][0] = 0.99f
        logits[3][2] = 0.93f
        logits[4][4] = 0.88f
        logits[5][3] = 0.94f
        logits[6][0] = 0.99f
        val (text, conf) = VisionMath.decodeCtcGreedy(logits, dict)
        assertEquals("物理 公式", text)
        assertTrue(conf > 0.85f)
    }

    @Test
    fun visionMathSortsTextBoxesAndUnclipsDbBoxes() {
        val (ew, eh) = VisionMath.unclipExpandSize(width = 100f, height = 20f, unclipRatio = 1.6f)
        assertTrue(ew > 100f && eh > 20f)

        val scattered = listOf(
            VisionMath.TextBox2D(220f, 102f, 320f, 124f),
            VisionMath.TextBox2D(20f, 100f, 180f, 122f),
            VisionMath.TextBox2D(30f, 160f, 260f, 184f)
        )
        val rows = VisionMath.sortReadingOrder(scattered)
        assertEquals(2, rows.size)
        assertEquals(2, rows[0].size)
        assertTrue(rows[0][0].left < rows[0][1].left)
        assertTrue(rows[1][0].top > rows[0][0].bottom)
    }

    @Test
    fun scanInkFilterDetectsRedAndBluePenWhileKeepingPrintedBlackAndShadows() {
        assertTrue(ScanInkFilter.isRedOrBlueInk(210, 35, 35))   // Red grading pen
        assertTrue(ScanInkFilter.isRedOrBlueInk(235, 80, 110))  // Pink highlighter
        assertTrue(ScanInkFilter.isRedOrBlueInk(30, 80, 210))   // Blue ballpoint/gel pen
        assertTrue(ScanInkFilter.isRedOrBlueInk(25, 160, 220))  // Cyan annotation ink

        assertFalse(ScanInkFilter.isRedOrBlueInk(20, 20, 22))   // Black printed text
        assertFalse(ScanInkFilter.isRedOrBlueInk(90, 92, 95))   // Dark gray printed diagram
        assertFalse(ScanInkFilter.isRedOrBlueInk(248, 246, 240)) // Warm white paper
        assertFalse(ScanInkFilter.isRedOrBlueInk(185, 182, 178)) // Neutral paper shadow
    }

    @Test
    fun crashReporterRingBufferCapsEntriesDeterministically() {
        val sample = (1..25).map { i ->
            DiagnosticEntry(
                timestampMs = i * 1000L,
                level = if (i % 5 == 0) "FATAL" else "NON_FATAL",
                tag = "Tag$i",
                message = "Msg $i",
                stackTrace = "Trace $i"
            )
        }
        var buf = emptyList<DiagnosticEntry>()
        for (e in sample) {
            buf = CrashReporter.appendWithCap(buf, e, cap = 20)
        }
        assertEquals(20, buf.size)
        assertEquals("Tag25", buf.first().tag)
        assertEquals("Tag6", buf.last().tag)
    }

    @Test
    fun onboardingPlanBuilderAndVernierMathWorkAccurately() {
        val kps = sampleKps()
        val plan = OnboardingPlanBuilder.buildInitialPlan("g3", setOf("B1", "X2"), kps, nowMs = 1_700_000_000_000L)
        assertEquals(2, plan.size)
        assertTrue(plan.all { it.kpId == "KP1" || it.kpId == "KP3" })

        val qs = listOf(
            sampleQuestion("R001", "KP1", real = true),
            sampleQuestion("M002", "KP2", real = false),
            sampleQuestion("R003", "KP3", real = true)
        )
        val diag = OnboardingPlanBuilder.buildLightningDiagnostic(
            focusBookIds = setOf("B1", "X2"),
            questions = qs,
            bookOfKp = mapOf("KP1" to "B1", "KP2" to "B2", "KP3" to "X2"),
            limit = 5
        )
        assertEquals(listOf("R001", "R003"), diag.map { it.id })

        // Vernier caliper 20-div: 12.35 mm -> main=12, idx=7
        assertEquals(12 to 7, VernierMath.decomposeCaliper(12.35, 20))
        assertEquals(12.35, VernierMath.formatCaliperMm(12, 7, 20), 1e-6)
        assertTrue(VernierMath.gradeReading("12.35 mm", 12.35, 0.005))
        assertFalse(VernierMath.gradeReading("12.40", 12.35, 0.005))

        // Micrometer: 4.732 mm -> mainHalf=4.5, drum=23.2
        val (mh, drum) = VernierMath.decomposeMicrometer(4.732)
        assertEquals(4.5, mh, 1e-6)
        assertEquals(23.2, drum, 1e-4)
        assertTrue(VernierMath.gradeReading("4.732", 4.732, 0.003))
    }

    @Test
    fun numericGraderPassesAll519SubQuestionsAndRejectsCounterexamples() {
        val dbFile = listOf(
            File("src/main/assets/db/questions.json"),
            File("app/src/main/assets/db/questions.json")
        ).firstOrNull { it.exists() } ?: error("questions.json not found for batch test")
        val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }
        val rawQs = json.decodeFromString<List<QuestionRawDto>>(dbFile.readText(Charsets.UTF_8))

        var subCount = 0
        var unitCount = 0
        var counterRejected = 0
        var counterTotal = 0
        val failures = mutableListOf<String>()

        for (q in rawQs) {
            for (spec in q.autoAns) {
                subCount++
                val target = spec.valNum ?: spec.`val`
                // (a) Direct standard numeric input must pass
                val direct = NumericGrader.grade(target.toString(), spec)
                if (!direct.ok) failures += "${q.id}/${spec.label} direct '$target' failed: ${direct.reason}"

                // (b) Standard numeric input WITH bank's own unit must pass (fixing all 14 prior rejections!)
                if (spec.unit.isNotBlank()) {
                    unitCount++
                    val withUnit = NumericGrader.grade("$target ${spec.unit}", spec)
                    if (!withUnit.ok) failures += "${q.id}/${spec.label} unit '$target ${spec.unit}' failed: ${withUnit.reason}"
                }

                // (c) Non-zero counterexamples: 0, 10x, and -target must ALL be rejected (fixing all 21 prior false positives!)
                if (target != 0.0) {
                    for ((label, bad) in listOf("zero" to 0.0, "10x" to target * 10.0, "neg" to -target)) {
                        counterTotal++
                        val res = NumericGrader.grade("$bad ${spec.unit}".trim(), spec)
                        if (res.ok) failures += "${q.id}/${spec.label} FALSE POSITIVE ($label=$bad) accepted!"
                        else counterRejected++
                    }
                }
            }
        }
        assertEquals("Expected all 519 sub-questions", 519, subCount)
        assertEquals("Expected all 514 unit sub-questions", 514, unitCount)
        assertEquals("All counterexamples must be rejected", counterTotal, counterRejected)
        assertTrue("Batch grading failures:\n${failures.joinToString("\n")}", failures.isEmpty())

        // Also explicitly check M1059 Unicode superscript scientific notation
        val m1059P = rawQs.first { it.id == "M1059" }.autoAns.first()
        assertTrue(NumericGrader.grade("5.4×10⁻²³ kg·m/s", m1059P).ok)
        assertFalse(NumericGrader.grade("0", m1059P).ok)

        // T02: Exact IEEE-754 upper/lower tolerance bounds MUST pass; out-of-bounds MUST fail
        var nonZeroBounds = 0
        var dimlessCount = 0
        val boundFailures = mutableListOf<String>()
        for (q in rawQs) {
            for (spec in q.autoAns) {
                val target = spec.valNum ?: spec.`val`
                if (target != 0.0) {
                    nonZeroBounds++
                    val relTol = if (spec.tol > 0.0) spec.tol else 0.03
                    val hi = target * (1.0 + relTol)
                    val lo = target * (1.0 - relTol)
                    val tooHi = target * (1.0 + relTol + 0.005)
                    if (!NumericGrader.grade(hi.toString(), spec).ok) boundFailures += "${q.id}/${spec.label} hi=$hi rejected"
                    if (!NumericGrader.grade(lo.toString(), spec).ok) boundFailures += "${q.id}/${spec.label} lo=$lo rejected"
                    if (NumericGrader.grade(tooHi.toString(), spec).ok) boundFailures += "${q.id}/${spec.label} tooHi=$tooHi accepted"
                } else {
                    assertTrue("${q.id} zero accepts 0", NumericGrader.grade("0", spec).ok)
                    assertTrue("${q.id} zero accepts 0.0 ${spec.unit}", NumericGrader.grade("0.0 ${spec.unit}".trim(), spec).ok)
                    assertFalse("${q.id} zero rejects 0.01", NumericGrader.grade("0.01", spec).ok)
                    assertFalse("${q.id} zero rejects 0.001", NumericGrader.grade("0.001", spec).ok)
                }
                // T03: Dimensionless sub-questions must reject arbitrary units like kg/m
                if (spec.unit.isBlank()) {
                    dimlessCount++
                    val badKg = NumericGrader.grade("$target kg", spec)
                    assertFalse("${q.id}/${spec.label} dimensionless must reject kg", badKg.ok)
                    assertTrue("${q.id}/${spec.label} should flag unitMismatch", badKg.unitMismatch)
                }
            }
        }
        assertEquals(517, nonZeroBounds)
        assertEquals(5, dimlessCount)
        assertTrue("Boundary failures:\n${boundFailures.joinToString("\n")}", boundFailures.isEmpty())

        // Zero-target custom absTol override
        val customZero = AutoAnsSpecDto(label = "零偏置", valNum = 0.0, unit = "N", tol = 0.01, absTol = 0.05)
        assertTrue(NumericGrader.grade("0.04 N", customZero).ok)
        assertFalse(NumericGrader.grade("0.06 N", customZero).ok)
    }

    @Test
    fun mathAndPdfFormattingPreservesAll191DecimalSubAnswersAndStripsNestedBackslashes() {
        val dbFile = listOf(
            File("src/main/assets/db/questions.json"),
            File("app/src/main/assets/db/questions.json")
        ).firstOrNull { it.exists() } ?: error("questions.json not found")
        val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }
        val rawQs = json.decodeFromString<List<QuestionRawDto>>(dbFile.readText(Charsets.UTF_8))

        // T11: M1059 exact sub-answers must NOT be truncated to 4 / 2!
        assertEquals("(1) 5.4×10⁻²³ kg·m/s", MathTextFormatter.formatSubAnswer(0, "5.4×10⁻²³ kg·m/s"))
        assertEquals("(2) 1.2×10⁻¹¹ m", MathTextFormatter.formatSubAnswer(1, "1.2×10⁻¹¹ m"))

        // Verify ALL decimal sub-answers across the entire bank retain leading integer+dot
        val decRegex = Regex("^\\s*(\\d+\\.\\d)")
        var decCount = 0
        for (q in rawQs) {
            q.parsedSubs().forEachIndexed { idx, sub ->
                val m = decRegex.find(sub.ans)
                if (m != null) {
                    decCount++
                    val formatted = MathTextFormatter.formatSubAnswer(idx, sub.ans)
                    assertTrue(
                        "${q.id} sub($idx) decimal truncated: '${sub.ans}' -> '$formatted'",
                        formatted.startsWith("(${idx + 1}) ${m.groupValues[1]}")
                    )
                }
            }
        }
        assertEquals(191, decCount)

        // Verify S041 subscripts convert cleanly without raw underscore
        assertEquals("ΔEₖ≈0.90 J，ΔEₚ≈0.98 J", MathTextFormatter.formatPlain("ΔE_k≈0.90 J，ΔE_p≈0.98 J"))

        // Verify NativeMathFormatter strips ALL nested commands & superscripts inside \mathrm{...}
        val m1059Stem = rawQs.first { it.id == "M1059" }.stem
        val m1059Formatted = NativeMathFormatter.format(m1059Stem).text
        assertFalse("M1059 stem still contains backslash: $m1059Formatted", m1059Formatted.contains('\\'))
        assertFalse("M1059 stem still contains raw caret: $m1059Formatted", m1059Formatted.contains('^'))
        assertTrue(m1059Formatted.contains("J·s"))

        val nestedSamples = listOf(
            "\\mathrm{J\\cdot s}",
            "\\mathrm{k\\Omega}",
            "\\mathrm{kg\\cdot s^2/m^3}",
            "\\mathrm{N\\cdot m^2/C^2}"
        )
        for (sample in nestedSamples) {
            val out = NativeMathFormatter.format(sample).text
            assertFalse("Raw backslash in $sample -> $out", out.contains('\\'))
            assertFalse("Raw caret in $sample -> $out", out.contains('^'))
        }

        // Verify ExamPdfExporter.preflightStructure catches partial missing sub-question, blank sub, and missing fig
        val partialSubQ = sampleQuestion("T901", "KP1", type = "calculation").copy(
            stem = "某计算题，求：",
            subsJson = "[{\"text\":\"(1) 第一问\",\"ans\":\"1 m\"}]",
            answer = "(1) 1 m；(2) 2 m",
            autoAnsJson = "[{\"label\":\"(1)\",\"val\":1,\"unit\":\"m\"},{\"label\":\"(2)\",\"val\":2,\"unit\":\"m\"}]"
        )
        val figMissingQ = sampleQuestion("T902", "KP1", type = "single").copy(stem = "如图所示，物块静止")
        val blankSubQ = sampleQuestion("T903", "KP1", type = "calculation").copy(
            stem = "某题：",
            subsJson = "[{\"text\":\"\",\"ans\":\"1 m\"}]"
        )
        val rep = ExamPdfExporter.preflightStructure(listOf(partialSubQ, figMissingQ, blankSubQ))
        assertEquals(0, rep.cleanQuestions.size)
        assertEquals(3, rep.issues.size)
        assertTrue(rep.issues.first { it.qid == "T901" }.reason.contains("小问残缺"))
        assertTrue(rep.issues.first { it.qid == "T902" }.reason.contains("缺少配图"))
        assertTrue(rep.issues.first { it.qid == "T903" }.reason.contains("空白小问"))
    }

    @Test
    fun timedSessionScoringAndTimeoutPersistenceAreUnifiedAndIdempotent() {
        val qs = (1..14).map { i -> sampleQuestion("Q$i", "KP1", type = "single") }

        // 0/14 answered -> 0%
        val emptyMock = PracticeSessionState(active = true, mode = "mock", questions = qs, records = emptyMap())
        val emptySum = PracticeSessionCoordinator.computeScoreSummary(emptyMock)
        assertEquals(0, emptySum.paperScorePct)
        assertNull(emptySum.answeredAccuracyPct)
        assertFalse(emptySum.trueZeroMistake)

        // 1/14 right -> 7% paperScorePct (NOT 100%!), 100% answeredAccuracyPct
        val oneRight = emptyMock.copy(
            records = mapOf("Q1" to QuestionAnswerRecord(picked = "A", scoreRate = 1.0, submitted = true, durationMs = 20_000L))
        )
        val oneSum = PracticeSessionCoordinator.computeScoreSummary(oneRight)
        assertEquals(7, oneSum.paperScorePct)
        assertEquals(100, oneSum.answeredAccuracyPct)
        assertEquals(13, oneSum.unansweredCount)
        assertFalse(oneSum.trueZeroMistake)

        // 1/14 right + 1/14 partial (0.5) -> 1.5/14 = 11%
        val partial = oneRight.copy(
            records = oneRight.records + ("Q2" to QuestionAnswerRecord(picked = "B", scoreRate = 0.5, submitted = true, durationMs = 15_000L))
        )
        assertEquals(11, PracticeSessionCoordinator.computeScoreSummary(partial).paperScorePct)

        // 14/14 right -> 100%
        val allRight = emptyMock.copy(
            records = qs.associate { it.id to QuestionAnswerRecord(picked = "A", scoreRate = 1.0, submitted = true, durationMs = 10_000L) }
        )
        val fullSum = PracticeSessionCoordinator.computeScoreSummary(allRight)
        assertEquals(100, fullSum.paperScorePct)
        assertTrue(fullSum.trueZeroMistake)

        // Atomic idempotent finish + parent/child session stack
        val testScope = CoroutineScope(SupervisorJob())
        try {
            val coord = PracticeSessionCoordinator(testScope, onTimerExpired = {})
            coord.start("原卷", qs.take(3), mode = "mock", timedMinutes = 60)
            coord.goQuestion(1)
            coord.updateNumericInput("Q2", 0, "5.4")
            coord.selectDraftAnswer("Q1", "A", 1.0)

            // Push child transfer question, verify exit pops exact parent state
            coord.pushChildSession("迁移验证", listOf(qs[5]), mode = "due", lockedHintQids = setOf("Q6"))
            assertEquals("Q6", coord.sessionState.value.currentQuestion?.id)
            assertTrue(coord.sessionState.value.lockedHintQids.contains("Q6"))

            val popped = coord.exitOrPopParent()
            assertNotNull(popped)
            assertEquals(1, popped!!.currentIndex)
            assertEquals("5.4", popped.records["Q2"]?.numericInputs?.get(0))
            assertEquals("A", popped.records["Q1"]?.picked)

            // Double finish only yields snapshot once (prevents double attempt write on timeout + manual tap)
            val snap1 = coord.finishAndTakeSnapshotToPersist(timedOut = true)
            val snap2 = coord.finishAndTakeSnapshotToPersist(timedOut = false)
            assertNotNull(snap1)
            assertTrue(snap1!!.timedOut)
            assertNull(snap2)
        } finally {
            testScope.cancel()
        }
    }

    @Test
    fun dueReviewLocksHintsPairsUnseenTransferAndPhotoDeduplicatorWorks() {
        val now = 1_700_000_000_000L
        val s013 = sampleQuestion("S013", "B1U3SX3K3")
        val m0228 = sampleQuestion("M0228", "B1U3SX3K3")
        val dueRev = ReviewEntity("S013::0", "S013", stage = 0, cause = "概念不清", dueAt = now - 1000L, lastAt = now - 86_400_000L)
        val paired = QuestionQueueEngine.buildDueReviewWithTransfer(
            dueReviews = listOf(dueRev),
            questionMap = mapOf("S013" to s013, "M0228" to m0228),
            allQuestions = listOf(s013, m0228),
            independentlyPassedQids = emptySet()
        )
        assertEquals(listOf("S013", "M0228"), paired.map { it.question.id })
        assertTrue(paired.all { it.lockHints })
        assertFalse(paired[0].isTransfer)
        assertTrue(paired[1].isTransfer)
        assertEquals("S013", paired[1].sourceQid)

        // Photo KP suggestion, duplicate detection, and schedule advancement
        val kps = listOf(
            KnowledgePointEntity("B1U3SX3K3", "B1", "必修一", "U3", "相互作用", "S3", "摩擦力", "静摩擦力", 5, "[]", "{}", null, ""),
            KnowledgePointEntity("KPX", "B2", "必修二", "U1", "抛体", "S1", "平抛", "平抛运动", 4, "[]", "{}", null, "")
        )
        assertEquals("B1U3SX3K3", PhotoMistakeHelper.suggestKps("质量 2kg 物块保持静止，求静摩擦力大小", kps).first().id)

        val existing = listOf(
            PhotoMistakeEntity("pm_1", "静摩擦例题", "", "质量2kg的物块放在水平桌面上用4N拉力向右拉保持静止", "", "B1U3SX3K3", now)
        )
        val dup = PhotoMistakeHelper.findDuplicate("质量2kg的物块放在水平桌面上用4N拉力向右拉物块保持静止", existing)
        assertNotNull(dup)
        assertEquals("pm_1", dup!!.id)

        val s0 = PhotoMistakeHelper.advanceSchedule(null, now = now)
        assertEquals(0, s0.stage)
        val s1 = PhotoMistakeHelper.advanceSchedule(s0, now = now)
        assertEquals(1, s1.stage)
        assertEquals(now + 3L * 86_400_000L, s1.dueAt)
        val raw = PhotoMistakeHelper.serializeReviewSchedule(mapOf("pm_1" to s1))
        assertEquals(s1, PhotoMistakeHelper.parseReviewSchedule(raw)["pm_1"])

        // Starter queues for g1/g2 stay basic single-choice
        val dbFile = listOf(
            File("src/main/assets/db/questions.json"),
            File("app/src/main/assets/db/questions.json")
        ).firstOrNull { it.exists() } ?: error("questions.json not found")
        val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }
        val allEntities = json.decodeFromString<List<QuestionRawDto>>(dbFile.readText(Charsets.UTF_8)).map { q ->
            QuestionEntity(
                id = q.id, type = q.type, kpsCsv = q.k.joinToString(","), difficulty = q.d,
                source = q.src, sourceBucket = q.sourceBucket, isReal = q.real, isMock = q.mock,
                needsFig = q.needsFig, stem = q.stem, optsJson = "[]", answer = q.ans, explanation = q.exp,
                figAsset = q.figAsset, figSvg = q.figSvg, subsJson = "[]", autoAnsJson = "[]", searchText = ""
            )
        }
        val starterAll = QuestionQueueEngine.buildStarterQueue(5, allEntities)
        assertEquals(5, starterAll.size)
        assertTrue(starterAll.all { it.type == "single" && it.difficulty <= 2 && !QuestionQualityGuard.isQuarantined(it.id) })
    }

    @Test
    fun qualityGuardQuarantines15ItemsPreventsHintLeaksAndFormatsMathCleanly() {
        assertEquals(15, QuestionQualityGuard.QUARANTINED_REASONS.size)
        listOf("M0176","M0181","M0182","M0189","M0200","M0201","M0203","M0267","M0452","M0549","M0309","S044","M0356","M0388","M0478")
            .forEach { assertTrue("$it must be quarantined", QuestionQualityGuard.isQuarantined(it)) }

        // M0473 hint MUST NOT leak "沿负方向发生的位移" or "正确选项"
        val m0473 = sampleQuestion("M0473", "B1U1S2K3").copy(
            optsJson = "[\"静止\",\"沿负方向发生的位移\",\"加速度为零\",\"沿正方向加速\"]",
            answer = "B",
            explanation = "正确选项：沿负方向发生的位移。"
        )
        val hint = QuestionQualityGuard.buildHints(m0473, mapOf("B1U1S2K3" to "v-t 图像"), null)
        assertFalse(hint.l3.contains("沿负方向发生的位移"))
        assertFalse(hint.l3.contains("正确选项"))
        assertTrue(hint.wrongOptionFeedback["C"]?.contains("斜率") == true)

        // Generic choice question hint must never leak option/answer text
        val genericChoice = sampleQuestion("M9999", "KP1").copy(
            answer = "B",
            explanation = "正确选项：动能守恒。"
        )
        val gHint = QuestionQualityGuard.buildHints(genericChoice, mapOf("KP1" to "机械能"), null)
        assertFalse(gHint.l3.contains("动能守恒"))
        assertFalse(gHint.l3.contains("正确选项"))

        // Unified MathTextFormatter eliminates raw \(, \), \mathrm, and duplicate (1) (1) numbering
        val cleaned = MathTextFormatter.formatPlain("电子被 \\(U = 1.0\\times 10^4\\,\\mathrm{V}\\) 加速，质量 \\(m = 9.0\\times 10^{-31}\\,\\mathrm{kg}\\)")
        assertFalse(cleaned.contains("\\("))
        assertFalse(cleaned.contains("\\)"))
        assertFalse(cleaned.contains("\\mathrm"))
        assertTrue(cleaned.contains("1.0×10⁴"))
        assertTrue(cleaned.contains("9.0×10⁻³¹"))

        assertEquals("(1) 此时电子的动量大小 p；", MathTextFormatter.formatSubQuestion(0, "(1) 此时电子的动量大小 \\(p\\)；"))

        // Starter queue avoids hard multi-choice items like R025
        val qHard = sampleQuestion("R025", "KP1", type = "multi", real = true).copy(difficulty = 6)
        val qEasy = sampleQuestion("M0100", "KP1", type = "single", real = false).copy(difficulty = 1)
        val starter = QuestionQueueEngine.buildStarterQueue(5, listOf(qHard, qEasy))
        assertEquals("M0100", starter.first().id)

        // Share code inspection flags quarantined qids
        val bundle = QuestionQueueEngine.decodeShareCode(QuestionQueueEngine.encodeShareCode("卷", listOf("R001", "M0181", "ZZZ9")))!!
        val insp = QuestionQueueEngine.inspectShareImport(bundle, mapOf("R001" to sampleQuestion("R001", "KP1"), "M0181" to sampleQuestion("M0181", "KP1")))
        assertEquals(listOf("R001"), insp.playable.map { it.id })
        assertEquals(listOf("M0181"), insp.quarantinedQids)
        assertEquals(listOf("ZZZ9"), insp.missingQids)
    }

    @Test
    fun allKnowledgePointSvgsAreValidXmlAndPhysicsAccurate() {
        val booksFile = listOf(
            File("src/main/assets/db/books.json"),
            File("app/src/main/assets/db/books.json")
        ).firstOrNull { it.exists() } ?: error("books.json not found for KP SVG test")

        val json = Json { ignoreUnknownKeys = true; isLenient = true }
        val books = json.parseToJsonElement(booksFile.readText(Charsets.UTF_8)).jsonArray
        val dbf = DocumentBuilderFactory.newInstance().apply {
            isNamespaceAware = false
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
        }
        val latexRe = Regex("""\\(text|mathrm|frac|sqrt|cdot|times|vec|alpha|beta|theta|omega|Delta|Sigma|Omega|mu|lambda|pi|phi)|\\[,;!]""")
        val rawSubRe = Regex("""\b(f_max|I_g|R_g)\b""")
        val durRe = Regex("""dur="([^"]+)"""")
        val idRe = Regex("""\bid="([^"]+)"""")
        val urlRe = Regex("""url\(#([^)]+)\)""")

        val svgs = mutableListOf<Triple<String, String, String>>()
        var kpCount = 0
        var missingKp = 0

        for (b in books) {
            for (u in b.jsonObject["u"]!!.jsonArray) {
                for (s in u.jsonObject["s"]!!.jsonArray) {
                    for (k in s.jsonObject["k"]!!.jsonArray) {
                        kpCount++
                        val ko = k.jsonObject
                        val id = ko["id"]!!.jsonPrimitive.content
                        var c = 0
                        val diag = ko["diagram"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }
                        if (diag != null && diag.contains("<svg")) {
                            svgs += Triple(id, "diagram", diag)
                            c++
                        }
                        ko["pf"]?.jsonObject?.forEach { (grp, arr) ->
                            arr.jsonArray.forEachIndexed { idx, el ->
                                val str = el.jsonPrimitive.content
                                if (str.contains("<svg")) {
                                    svgs += Triple(id, "pf.$grp[$idx]", str)
                                    c++
                                }
                            }
                        }
                        if (c == 0) missingKp++
                    }
                }
            }
        }

        assertEquals("Expected 111 knowledge points", 111, kpCount)
        assertEquals("Every KP must have >= 1 SVG", 0, missingKp)
        assertTrue("Expected >= 130 KP SVGs, got ${svgs.size}", svgs.size >= 130)

        val globalIds = mutableSetOf<String>()
        for ((id, loc, svg) in svgs) {
            // Strict XML parse validates all tags, escaping, attributes, quotes
            dbf.newDocumentBuilder().parse(InputSource(StringReader(svg)))
            assertFalse("Raw LaTeX in $id/$loc", latexRe.containsMatchIn(svg))
            assertFalse("Raw underscore subscript in $id/$loc", rawSubRe.containsMatchIn(svg))
            for (m in durRe.findAll(svg)) {
                assertTrue("Invalid dur='${m.groupValues[1]}' in $id/$loc", Regex("""^\d+(\.\d+)?(s|ms)$""").matches(m.groupValues[1]))
            }
            val localIds = idRe.findAll(svg).map { it.groupValues[1] }.toList()
            val localSet = localIds.toSet()
            assertEquals("Duplicate local id in $id/$loc", localIds.size, localSet.size)
            for (m in urlRe.findAll(svg)) {
                assertTrue("Unresolved url(#${m.groupValues[1]}) in $id/$loc", localSet.contains(m.groupValues[1]))
            }
            for (gid in localIds) {
                assertTrue("Global SVG id collision '$gid' in $id/$loc", globalIds.add(gid))
            }
        }

        fun svgOf(kpId: String, loc: String? = null) =
            svgs.first { it.first == kpId && (loc == null || it.second == loc) }.third

        // Key physics regression assertions:
        // 1. Incline gravity G in B1U3SX3K1 must be strictly vertical (x1 == x2)
        val incSvg = svgOf("B1U3SX3K1")
        val gArrow = Regex("""<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="var\(--err\)"""").find(incSvg)
        assertNotNull("B1U3SX3K1 must contain red gravity vector", gArrow)
        assertEquals(gArrow!!.groupValues[1].toDouble(), gArrow.groupValues[3].toDouble(), 0.01)
        assertTrue(gArrow.groupValues[4].toDouble() > gArrow.groupValues[2].toDouble())

        // 2. Left-Hand Rule in X2U1S1K1: F=BIL must point UPWARD (y2 < y1)
        val ampSvg = svgOf("X2U1S1K1")
        val fArrow = Regex("""<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="var\(--err\)"""").find(ampSvg)
        assertNotNull("X2U1S1K1 must contain red Ampere force vector", fArrow)
        assertTrue("F=BIL must point upward", fArrow!!.groupValues[4].toDouble() < fArrow.groupValues[2].toDouble())

        // 3. Bohr Hydrogen levels in X3U2SX2K1: gap(n=1->n=2) > 3 * gap(n=2->n=3)
        val bohrSvg = svgOf("X3U2SX2K1")
        val levelYs = Regex("""<line x1="72" y1="([\d.]+)" x2="262" y2="[\d.]+" stroke="var\(--primary\)"""").findAll(bohrSvg)
            .map { it.groupValues[1].toDouble() }.sorted().toList()
        assertEquals("Expected 5 Bohr levels (inf,4,3,2,1)", 5, levelYs.size)
        val gap12 = levelYs[4] - levelYs[3]
        val gap23 = levelYs[3] - levelYs[2]
        assertTrue("Bohr gap(1->2)=$gap12 must exceed 3 * gap(2->3)=$gap23", gap12 > 3.0 * gap23)

        // 4. Dipole equipotentials, prism polygon, uncertainty wave-packet, Brownian motion
        assertFalse(svgOf("B3U1SX3K1").contains("<ellipse cx=\"180\""))
        assertTrue(svgOf("X1U4SX2K2").contains("<polygon"))
        assertFalse(svgOf("X3U3SX2K3").contains(">1</text>"))
        assertFalse(svgOf("X3U1S1K1").contains("活塞"))
        assertTrue(svgOf("B3U1SX3K2").contains("E内 = 0"))
    }

    @Test
    fun allQuestionBankFiguresAndPreflightAreValidAndPhysicsAccurate() {
        val dbDir = listOf(
            File("src/main/assets/db"),
            File("app/src/main/assets/db")
        ).firstOrNull { it.exists() } ?: error("assets/db not found")

        val json = Json { ignoreUnknownKeys = true; isLenient = true }
        val books = json.parseToJsonElement(File(dbDir, "books.json").readText(Charsets.UTF_8)).jsonArray
        val questionsArr = json.parseToJsonElement(File(dbDir, "questions.json").readText(Charsets.UTF_8)).jsonArray

        val dbf = DocumentBuilderFactory.newInstance().apply {
            isNamespaceAware = false
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
        }
        val idDeclRe = Regex("""\bid="([^"]+)"""")
        val urlRe = Regex("""url\(#([^)]+)\)""")
        val markerStartRe = Regex("""marker-start="url\(#([^)]+)\)"""")
        val markerEndRe = Regex("""marker-end="url\(#([^)]+)\)"""")
        val latexRe = Regex("""\\(text|mathrm|frac|sqrt|cdot|times|vec|alpha|beta|theta|omega|Delta|Sigma|Omega|mu|lambda|pi|phi)|\\[,;!]""")
        val rawSubRe = Regex("""\b(v_A|v_B|v_0|f_max|I_g|R_g|R_L|E_k|E_p)\b""")

        val globalIds = mutableSetOf<String>()
        for (b in books) {
            for (u in b.jsonObject["u"]!!.jsonArray) {
                for (s in u.jsonObject["s"]!!.jsonArray) {
                    for (k in s.jsonObject["k"]!!.jsonArray) {
                        val ko = k.jsonObject
                        val diag = ko["diagram"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }
                        if (diag != null && diag.contains("<svg")) {
                            idDeclRe.findAll(diag).forEach { globalIds += it.groupValues[1] }
                        }
                        ko["pf"]?.jsonObject?.values?.forEach { arr ->
                            arr.jsonArray.forEach { el ->
                                val str = el.jsonPrimitive.content
                                if (str.contains("<svg")) idDeclRe.findAll(str).forEach { globalIds += it.groupValues[1] }
                            }
                        }
                    }
                }
            }
        }

        var figSvgCount = 0
        var figAssetCount = 0
        val entities = mutableListOf<QuestionEntity>()
        val svgById = mutableMapOf<String, String>()
        val ansById = mutableMapOf<String, String>()
        val stemById = mutableMapOf<String, String>()

        for (el in questionsArr) {
            val o = el.jsonObject
            val id = o["id"]!!.jsonPrimitive.content
            val stem = o["stem"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }.orEmpty()
            val ans = o["ans"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }.orEmpty()
            val figAsset = o["figAsset"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }?.takeIf { it.isNotBlank() }
            val figSvg = o["figSvg"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }?.takeIf { it.isNotBlank() }
            val needsFig = o["needsFig"]?.let { runCatching { it.jsonPrimitive.content.toBoolean() }.getOrNull() } ?: false
            val type = o["type"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }.orEmpty()
            val optsJson = o["opts"]?.toString() ?: "[]"
            val subsJson = o["subs"]?.toString() ?: "[]"
            val autoAnsJson = o["autoAns"]?.toString() ?: "[]"

            assertFalse("Question $id must not carry both figAsset and figSvg", figAsset != null && figSvg != null)
            if (figAsset != null) {
                figAssetCount++
                val bin = File(dbDir, figAsset)
                assertTrue("Missing figAsset file for $id: $figAsset", bin.exists() && bin.length() > 100)
            }
            if (figSvg != null) {
                figSvgCount++
                svgById[id] = figSvg
                dbf.newDocumentBuilder().parse(InputSource(StringReader(figSvg)))
                assertTrue("Invalid viewBox in $id", Regex("""viewBox="0 0 360 \d+"""").containsMatchIn(figSvg))
                assertFalse("Raw LaTeX leak in $id", latexRe.containsMatchIn(figSvg))
                assertFalse("Raw underscore subscript in $id", rawSubRe.containsMatchIn(figSvg))

                val localIds = idDeclRe.findAll(figSvg).map { it.groupValues[1] }.toList()
                val localSet = localIds.toSet()
                assertEquals("Duplicate local id in $id", localIds.size, localSet.size)
                for (m in urlRe.findAll(figSvg)) {
                    assertTrue("Unresolved url(#${m.groupValues[1]}) in $id", localSet.contains(m.groupValues[1]))
                }
                for (gid in localIds) {
                    assertTrue("Cross-DB global SVG id collision '$gid' in $id", globalIds.add(gid))
                }
                val startIds = markerStartRe.findAll(figSvg).map { it.groupValues[1] }.toSet()
                val endIds = markerEndRe.findAll(figSvg).map { it.groupValues[1] }.toSet()
                assertTrue("Marker reused on both start & end in $id", startIds.intersect(endIds).isEmpty())
            }
            ansById[id] = ans
            stemById[id] = stem

            entities += QuestionEntity(
                id = id,
                type = type,
                kpsCsv = "",
                difficulty = 3,
                source = "",
                sourceBucket = o["sourceBucket"]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }.orEmpty(),
                isReal = false,
                isMock = false,
                needsFig = needsFig,
                stem = stem,
                optsJson = optsJson,
                answer = ans,
                explanation = "",
                figAsset = figAsset,
                figSvg = figSvg,
                subsJson = subsJson,
                autoAnsJson = autoAnsJson,
                searchText = ""
            )
        }

        assertTrue("Expected >= 69 figSvg items, got $figSvgCount", figSvgCount >= 69)
        assertTrue("Expected >= 36 figAsset items, got $figAssetCount", figAssetCount >= 36)
        assertTrue("Expected >= 105 figured questions, got ${figSvgCount + figAssetCount}", figSvgCount + figAssetCount >= 105)

        // Zero playable questions may fail PDF preflight for missing figure
        val playable = entities.filter { !QuestionQualityGuard.isQuarantined(it.id) }
        val preflight = ExamPdfExporter.preflightStructure(playable)
        val figIssues = preflight.issues.filter { it.reason.contains("配图") }
        assertTrue("Missing-figure PDF preflight issues: $figIssues", figIssues.isEmpty())

        // Physics & data regression guards
        val s028 = svgById.getValue("S028")
        val iArrow = Regex("""<line x1="176" y1="([\d.]+)" x2="176" y2="([\d.]+)" stroke="var\(--accent\)"""").find(s028)
        assertNotNull("S028 must draw current vector I", iArrow)
        assertTrue("S028 Left-Hand Rule: B(x) + F(right) requires I downward", iArrow!!.groupValues[2].toDouble() > iArrow.groupValues[1].toDouble())

        val s035 = svgById.getValue("S035")
        val airY = Regex("""<text[^>]*y="([\d.]+)"[^>]*>空气""").find(s035)!!.groupValues[1].toDouble()
        val glassY = Regex("""<text[^>]*y="([\d.]+)"[^>]*>玻璃""").find(s035)!!.groupValues[1].toDouble()
        assertTrue("S035 must place air above glass (airY=$airY, glassY=$glassY)", airY < glassY)
        assertFalse("S037 must not spoil rebound direction", svgById.getValue("S037").contains("仍沿原方向"))
        assertTrue("R101 answer must include part (4)", ansById.getValue("R101").contains("U/(I₂−I₁)"))
        assertTrue("R102 stem must specify coin mass", stemById.getValue("R102").contains("6.0"))
        assertTrue("R106 answer must have (1+\\lambda)h numerator", ansById.getValue("R106").contains("(1+\\lambda)h"))
    }
}
