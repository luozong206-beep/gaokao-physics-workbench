package com.qingcheng.physics.domain.engine

import com.qingcheng.physics.data.model.FormulaEntity
import com.qingcheng.physics.data.model.QuestionEntity

/**
 * Pure-Kotlin question quality gate and anti-leak pedagogical hint catalog.
 * - Quarantines the 15 disputed questions (10 equivalent-option single choice + 5 contradictory items)
 *   out of automatic scoring and recommendation queues while preserving original data, notes & history.
 * - Audits weak choice explanations separately from answer errors.
 * - Provides structured guiding hints & transfer prompts without leaking answers before submission.
 */
object QuestionQualityGuard {

    val QUARANTINED_REASONS: Map<String, String> = mapOf(
        // 10 single-choice questions with equivalent options (draft distractors submitted, kept quarantined until blind review)
        "M0176" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0181" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0182" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0189" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0200" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0201" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0203" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0267" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0452" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0549" to "原选项含等值重复项（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        // 5 high-risk contradiction questions (draft revisions submitted, kept quarantined until blind review)
        "M0309" to "原答案与运动学方程矛盾（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "S044" to "原答案误写 3.1 mm 且缺负号说明（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0356" to "原选项缺直线运动前提（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0388" to "原题干与选项关于自转矛盾（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）",
        "M0478" to "原题干混淆桌面与地面受力对象（已提交修订稿，仍维持隔离待第二位教师盲解复核后释放）"
    )

    data class LabRecommendation(
        val mode: String,
        val title: String,
        val guide: String,
        val predictionOptions: List<String>
    )

    data class PedagogicalHint(
        val l1: String,
        val l2: String,
        val l3: String,
        val wrongOptionFeedback: Map<String, String> = emptyMap(),
        val transferPrompt: String = "",
        val transferQid: String? = null,
        val transferRubric: String = ""
    )

    data class ExplanationAuditResult(
        val totalChoice: Int,
        val restatementOnly: List<String>,
        val restatementWithGeneric: List<String>,
        val overlapWithQuarantine: List<String>
    )

    private val CURATED_HINTS: Map<String, PedagogicalHint> = mapOf(
        "M0473" to PedagogicalHint(
            l1 = "第一步：纵轴表示什么物理量？横轴表示什么物理量？",
            l2 = "第二步：在时间轴下方任取一点，此时速度的符号是什么？",
            l3 = "第三步：把三角形分成很窄的时间片，每片的速度乘以时长表示什么？",
            wrongOptionFeedback = mapOf(
                "C" to "你可能把斜率和面积混在了一起。斜率表示加速度，带符号的面积表示位移。把同一段图线向下平移，斜率不变，位移会怎样变？"
            ),
            transferPrompt = "次日新题：前一段 v-t 图线全在轴上方，面积为 6 m；后一段全在轴下方，几何面积为 2 m。求总位移与路程并说明理由。",
            transferRubric = "参考要点：位移为带符号面积相加（正向 4 m）；路程为几何面积相加（8 m）。"
        ),
        "S013" to PedagogicalHint(
            l1 = "第一步：圈出题干状态词——物块处于“保持静止”状态。",
            l2 = "第二步：画出水平方向受力，向右拉力为 4 N，要平衡还需哪个方向的力？",
            l3 = "第三步：检查题目给的是动摩擦因数还是最大静摩擦因数，静止时能否直接用 μmg？",
            wrongOptionFeedback = mapOf(
                "B" to "先问物块有没有滑动。物块保持静止，向右拉力是 4 N，水平方向合力应为零，所以静摩擦力向左、大小为 4 N。只给动摩擦因数，不能据此确定最大静摩擦力。"
            ),
            transferPrompt = "次日迁移题 M0228：手握静止的水杯，握得更紧，摩擦力怎样变？先回答再核对解释。",
            transferQid = "M0228",
            transferRubric = "合格要点：静摩擦力仍平衡重力、大小不变；握得更紧只提高了最大静摩擦力上限。"
        ),
        "M0228" to PedagogicalHint(
            l1 = "第一步：水杯竖直方向处于什么运动状态？",
            l2 = "第二步：竖直方向受重力与静摩擦力平衡，握力属于哪个方向的力？",
            l3 = "第三步：区分“实际静摩擦力大小”与“最大静摩擦力上限”。",
            wrongOptionFeedback = mapOf(
                "A" to "握力增大确实增大了正压力，但增大的是最大静摩擦力的上限；水杯保持静止时，实际静摩擦力仍需平衡重力。"
            ),
            transferRubric = "合格要点：静摩擦力仍平衡重力、大小不变；握得更紧只提高了最大静摩擦力上限。"
        )
    )

    fun recommendedLabFor(q: QuestionEntity): LabRecommendation? {
        val kps = q.kpsCsv.split(",").filter { it.isNotBlank() }.toSet()
        return when {
            q.id == "M0473" || kps.contains("B1U1S2K3") -> LabRecommendation(
                mode = "graph",
                title = "物理图像斜率与面积侦探",
                guide = "先猜时间轴下方速度与位移符号，再拖动图线观察面积变化，最后写下一句解释。",
                predictionOptions = listOf(
                    "轴下方速度为负，带符号面积表示负方向位移",
                    "斜率表示位移，面积表示加速度",
                    "图线在轴下方表示物体静止"
                )
            )
            q.id == "S013" || q.id == "M0228" || kps.contains("B1U3SX3K3") -> LabRecommendation(
                mode = "fbd",
                title = "动态受力分析矢量画板",
                guide = "先判断物体是否滑动，再在画板画出受力并核对静摩擦力平衡方向。",
                predictionOptions = listOf(
                    "静止时静摩擦力平衡外力（与拉力/重力等大反向）",
                    "静摩擦力总是等于 μN",
                    "增大正压力会成倍增大实际静摩擦力"
                )
            )
            else -> null
        }
    }

    fun isQuarantined(qid: String): Boolean = QUARANTINED_REASONS.containsKey(qid)

    fun quarantineReason(qid: String): String? = QUARANTINED_REASONS[qid]

    fun filterPlayable(questions: List<QuestionEntity>): List<QuestionEntity> =
        questions.filter { !it.needsFig && !isQuarantined(it.id) }

    fun getCuratedHint(qid: String): PedagogicalHint? = CURATED_HINTS[qid]

    /**
     * Generates a 3-level progressive hint strictly guaranteed NOT to leak exact answer letters
     * or matching option text prior to submission.
     */
    fun buildHints(
        q: QuestionEntity,
        kpNames: Map<String, String>,
        firstFormula: FormulaEntity?
    ): PedagogicalHint {
        CURATED_HINTS[q.id]?.let { return it }

        val kpIds = q.kpsCsv.split(",").filter { it.isNotBlank() }
        val kpText = kpIds.mapNotNull { kpNames[it] }.joinToString("、")
            .ifBlank { "受力、运动或能量状态建模" }

        val l1 = "第一步：识别研究对象与核心考点（$kpText），圈出“静止/匀速/恰好/忽略”等关键条件。"
        val l2 = if (firstFormula != null) {
            "第二步：检查是否满足适用条件，回忆关联公式：${firstFormula.name}（${MathTextFormatter.formatPlain(firstFormula.expression)}）。"
        } else {
            "第二步：先画状态/受力示意图并统一国际单位，再列出对应的平衡、动力学或守恒关系式。"
        }

        val l3 = when (q.type) {
            "single", "multi" -> "第三步：先排除量纲、符号方向或极限情况明显不符的选项，再逐项代回题设条件核对唯一性。"
            "experiment" -> "第三步：明确实验原理与误差来源，核对仪器最小分度、估读位以及坐标轴斜率/截距的物理含义。"
            else -> "第三步：拆解各小问的先后关联与过程转折点，代入数值前先做符号化简，并核查单位与有效数字。"
        }
        return PedagogicalHint(l1 = l1, l2 = l2, l3 = l3)
    }

    /**
     * Separate audit for weak choice-question explanations (does NOT mark answers wrong).
     */
    fun auditWeakChoiceExplanations(
        questions: List<QuestionEntity>,
        optionsProvider: (QuestionEntity) -> List<String>
    ): ExplanationAuditResult {
        val choiceQs = questions.filter { it.type == "single" || it.type == "multi" }
        val restatementOnly = mutableListOf<String>()
        val restatementGeneric = mutableListOf<String>()
        val leadRegex = Regex("^(正确选项[：:]|正确答案[：:]|正确解答[：:]|答案[：:]|故选[：:A-G，,、\\s]*|选[A-G][：:，,\\s]*)")
        val trailPunct = Regex("[。！；，,.!\\s]+$")
        val genericSentence = "依据对应物理公式及边界条件直接推算即可甄别其余干扰项"

        for (q in choiceQs) {
            val opts = optionsProvider(q)
            val ansText = q.answer.filter { it in 'A'..'G' }.mapNotNull { ch ->
                opts.getOrNull(ch - 'A')
            }.joinToString("；")
            if (ansText.isBlank()) continue
            val stripped = q.explanation.trim().replace(leadRegex, "").trim()
            val cleanedNoTail = stripped.replace(trailPunct, "")
            val ansClean = ansText.replace(trailPunct, "")
            if (cleanedNoTail == ansClean) {
                restatementOnly += q.id
            } else if (cleanedNoTail.startsWith(ansClean) && cleanedNoTail.contains(genericSentence)) {
                restatementGeneric += q.id
            }
        }
        val overlap = (restatementOnly + restatementGeneric).filter { isQuarantined(it) }.distinct()
        return ExplanationAuditResult(
            totalChoice = choiceQs.size,
            restatementOnly = restatementOnly,
            restatementWithGeneric = restatementGeneric,
            overlapWithQuarantine = overlap
        )
    }
}
