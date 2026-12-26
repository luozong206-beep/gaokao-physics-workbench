package com.qingcheng.physics.domain.engine

import com.qingcheng.physics.data.model.KnowledgePointEntity
import com.qingcheng.physics.data.model.PlanDayEntity
import com.qingcheng.physics.data.model.QuestionEntity
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

data class OnboardingStageOption(
    val id: String,
    val title: String,
    val subtitle: String,
    val recommendedGoal: Int
)

/**
 * Pure-Kotlin builder powering the 30-second first-launch onboarding flow:
 * converts selected grade stage + weak textbook modules into a concrete 7-day sprint
 * and a focused 5-question lightning diagnostic queue (zero cold empty state).
 */
object OnboardingPlanBuilder {

    val STAGE_OPTIONS = listOf(
        OnboardingStageOption("g1", "高一同步打底", "必修一/必修二核心力学与能量", 15),
        OnboardingStageOption("g2", "高二选修突破", "电磁场、感应、光学与波动", 20),
        OnboardingStageOption("g3", "高三总复习冲刺", "高考真题高频模型全链路提分", 30)
    )

    val MODULE_OPTIONS = listOf(
        "B1" to "运动与力学",
        "B2" to "抛体圆周功",
        "B3" to "电场与电路",
        "X1" to "动量与波光",
        "X2" to "磁场与感应",
        "X3" to "热学与原子"
    )

    fun buildInitialPlan(
        stageId: String,
        focusBookIds: Set<String>,
        allKps: List<KnowledgePointEntity>,
        nowMs: Long = System.currentTimeMillis()
    ): List<PlanDayEntity> {
        if (allKps.isEmpty()) return emptyList()
        val chosenBooks = focusBookIds.ifEmpty {
            when (stageId) {
                "g1" -> setOf("B1", "B2")
                "g2" -> setOf("B3", "X2")
                else -> setOf("B1", "B2", "B3", "X1", "X2", "X3")
            }
        }
        val prioritized = allKps
            .filter { chosenBooks.contains(it.bookId) }
            .sortedByDescending { it.frequency }
            .ifEmpty { allKps.sortedByDescending { it.frequency } }
            .take(7)

        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
        val dailyTarget = STAGE_OPTIONS.find { it.id == stageId }?.recommendedGoal?.coerceAtLeast(8) ?: 12

        return prioritized.mapIndexed { idx, kp ->
            val date = fmt.format(cal.time)
            cal.add(Calendar.DAY_OF_YEAR, 1)
            PlanDayEntity(
                id = "plan_d$idx",
                date = date,
                title = "攻克「${kp.title}」",
                note = "${kp.bookShort} · 高频权重 ${kp.frequency} · 建议完成 ${(dailyTarget / 2).coerceIn(5, 12)} 题 + 复盘图解",
                targetCount = (dailyTarget / 2).coerceIn(5, 12),
                mode = "kp",
                kpId = kp.id,
                done = false
            )
        }
    }

    fun buildLightningDiagnostic(
        focusBookIds: Set<String>,
        questions: List<QuestionEntity>,
        bookOfKp: Map<String, String>,
        limit: Int = 5
    ): List<QuestionEntity> {
        return QuestionQueueEngine.buildStarterQueue(
            limit = limit,
            allQuestions = questions,
            focusBookIds = focusBookIds,
            bookOfKp = bookOfKp
        )
    }
}
