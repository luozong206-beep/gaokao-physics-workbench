package com.qingcheng.physics.ui

import androidx.compose.runtime.Immutable
import com.qingcheng.physics.data.model.AutoAnsSpecDto
import com.qingcheng.physics.data.model.QuestionEntity
import com.qingcheng.physics.data.network.GradeStepResult
import com.qingcheng.physics.domain.engine.NumericGrader
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

@Immutable
data class QuestionAnswerRecord(
    val picked: String = "",
    val scoreRate: Double = 0.0,
    val submitted: Boolean = false,
    val durationMs: Long = 0L,
    val confidence: String = "normal",
    val cause: String = "",
    val hintLevel: Int = 0,
    val numericInputs: Map<Int, String> = emptyMap(),
    val numericFeedback: Map<Int, NumericGrader.GradeFeedback> = emptyMap(),
    val aiGrade: GradeStepResult? = null
)

@Immutable
data class UnfinishedSessionMeta(
    val title: String,
    val mode: String,
    val answeredCount: Int,
    val totalCount: Int,
    val currentIndex: Int,
    val currentQid: String
)

@Immutable
data class SessionScoreSummary(
    val totalCount: Int,
    val answeredCount: Int,
    val unansweredCount: Int,
    val correctCount: Int,
    val partialCount: Int,
    val wrongCount: Int,
    val independentCorrectCount: Int,
    val assistedCorrectCount: Int,
    val guessedCorrectCount: Int,
    val totalScorePoints: Double,
    val paperScorePct: Int,
    val answeredAccuracyPct: Int?,
    val avgSec: Int,
    val trueZeroMistake: Boolean
)

@Immutable
data class PracticeSessionState(
    val active: Boolean = false,
    val title: String = "",
    val mode: String = "normal", // "normal" | "due" | "diagnostic" | "mock" | "starter"
    val questions: List<QuestionEntity> = emptyList(),
    val currentIndex: Int = 0,
    val remainingSeconds: Int? = null,
    val questionStartMs: Long = 0L,
    val records: Map<String, QuestionAnswerRecord> = emptyMap(),
    val finished: Boolean = false,
    val persisted: Boolean = false,
    val timedOut: Boolean = false,
    val planDayId: String? = null,
    val lockedHintQids: Set<String> = emptySet(),
    val transferSourceByQid: Map<String, String> = emptyMap()
) {
    val currentQuestion: QuestionEntity? get() = questions.getOrNull(currentIndex)
    val answeredCount: Int get() = records.values.count { it.submitted }
}

/**
 * Isolated session state machine & exam countdown loop.
 * Decoupled from main `UiState` so 1-second timer updates never trigger whole-app recomposition.
 * - T04/T14: Manual submit & timer expiry share ONE atomic finish/persist path (`finishAndTakeSnapshotToPersist`)
 *   and calculate whole-paper `paperScorePct` fairly (e.g., 1/14 right = 7%, NEVER 100%).
 * - T09/T12: Supports parent/child session stack so opening a variant/transfer question returns cleanly
 *   to the exact parent question, drafts, and remaining timer.
 */
class PracticeSessionCoordinator(
    scope: CoroutineScope,
    private val onTimerExpired: () -> Unit,
    private val onAutoPersistDraft: ((String) -> Unit)? = null
) {
    private val _session = MutableStateFlow(PracticeSessionState())
    val sessionState: StateFlow<PracticeSessionState> = _session.asStateFlow()

    private val pausedParentStack = ArrayDeque<PracticeSessionState>()

    init {
        scope.launch {
            while (true) {
                delay(1000L)
                val cur = _session.value
                val rem = cur.remainingSeconds
                if (cur.active && !cur.finished && rem != null) {
                    if (rem <= 1) {
                        _session.value = cur.copy(remainingSeconds = 0)
                        onTimerExpired()
                    } else {
                        _session.value = cur.copy(remainingSeconds = rem - 1)
                    }
                }
            }
        }
    }

    fun start(
        title: String,
        questions: List<QuestionEntity>,
        mode: String = "normal",
        timedMinutes: Int? = null,
        planDayId: String? = null,
        lockedHintQids: Set<String> = emptySet(),
        transferSourceByQid: Map<String, String> = emptyMap()
    ) {
        pausedParentStack.clear()
        _session.value = PracticeSessionState(
            active = true,
            title = title,
            mode = mode,
            questions = questions,
            currentIndex = 0,
            remainingSeconds = timedMinutes?.let { it * 60 },
            questionStartMs = System.currentTimeMillis(),
            records = emptyMap(),
            finished = false,
            persisted = false,
            timedOut = false,
            planDayId = planDayId,
            lockedHintQids = lockedHintQids,
            transferSourceByQid = transferSourceByQid
        )
    }

    /**
     * Pushes current unfinished session onto stack before launching a single variant/transfer question,
     * preserving exact index, records, drafts, and timer.
     */
    fun pushChildSession(
        title: String,
        questions: List<QuestionEntity>,
        mode: String = "normal",
        lockedHintQids: Set<String> = emptySet(),
        transferSourceByQid: Map<String, String> = emptyMap()
    ) {
        val cur = _session.value
        if (cur.active && !cur.finished) {
            pausedParentStack.addLast(cur)
        }
        _session.value = PracticeSessionState(
            active = true,
            title = title,
            mode = mode,
            questions = questions,
            currentIndex = 0,
            remainingSeconds = null,
            questionStartMs = System.currentTimeMillis(),
            records = emptyMap(),
            finished = false,
            persisted = false,
            timedOut = false,
            lockedHintQids = lockedHintQids,
            transferSourceByQid = transferSourceByQid
        )
    }

    fun restore(state: PracticeSessionState) {
        pausedParentStack.clear()
        _session.value = state.copy(
            active = true,
            finished = false,
            persisted = false,
            questionStartMs = System.currentTimeMillis()
        )
    }

    fun hasPausedParent(): Boolean = pausedParentStack.isNotEmpty()

    /**
     * Pops back to the parent session if one exists (returns the restored parent state),
     * or clears the active session completely (returns null).
     */
    fun exitOrPopParent(): PracticeSessionState? {
        return if (pausedParentStack.isNotEmpty()) {
            val parent = pausedParentStack.removeLast()
            val restored = parent.copy(active = true, finished = false, questionStartMs = System.currentTimeMillis())
            _session.value = restored
            restored
        } else {
            _session.value = PracticeSessionState()
            null
        }
    }

    fun selectConfidence(qid: String, confidence: String) {
        val cur = _session.value
        val rec = cur.records[qid] ?: QuestionAnswerRecord()
        _session.value = cur.copy(records = cur.records + (qid to rec.copy(confidence = confidence)))
        emitDraftIfActive()
    }

    fun unlockHint(qid: String) {
        val cur = _session.value
        if (cur.lockedHintQids.contains(qid)) return
        val rec = cur.records[qid] ?: QuestionAnswerRecord()
        _session.value = cur.copy(
            records = cur.records + (qid to rec.copy(hintLevel = (rec.hintLevel + 1).coerceAtMost(3)))
        )
        emitDraftIfActive()
    }

    /**
     * T02: Editing any numeric input immediately clears the stale verification feedback for that sub-question.
     */
    fun updateNumericInput(qid: String, subIndex: Int, text: String) {
        val cur = _session.value
        val rec = cur.records[qid] ?: QuestionAnswerRecord()
        _session.value = cur.copy(
            records = cur.records + (qid to rec.copy(
                numericInputs = rec.numericInputs + (subIndex to text),
                numericFeedback = rec.numericFeedback - subIndex
            ))
        )
        emitDraftIfActive()
    }

    fun gradeNumericSub(qid: String, subIndex: Int, spec: AutoAnsSpecDto) {
        val cur = _session.value
        val rec = cur.records[qid] ?: QuestionAnswerRecord()
        val fb = NumericGrader.grade(rec.numericInputs[subIndex].orEmpty(), spec)
        _session.value = cur.copy(
            records = cur.records + (qid to rec.copy(numericFeedback = rec.numericFeedback + (subIndex to fb)))
        )
    }

    fun markSubmitted(q: QuestionEntity, picked: String, scoreRate: Double, cause: String): QuestionAnswerRecord {
        val cur = _session.value
        val now = System.currentTimeMillis()
        val prev = cur.records[q.id] ?: QuestionAnswerRecord()
        val duration = (now - cur.questionStartMs).coerceIn(1500L, 1_200_000L)
        val cleanCause = if (scoreRate >= 0.8) "" else {
            cause.ifBlank { prev.cause }.ifBlank { SpacedRepetitionEngine.DEFAULT_CAUSE }
        }
        val updated = prev.copy(
            picked = picked,
            scoreRate = scoreRate.coerceIn(0.0, 1.0),
            submitted = true,
            durationMs = duration,
            cause = cleanCause
        )
        _session.value = cur.copy(records = cur.records + (q.id to updated))
        emitDraftIfActive()
        return updated
    }

    /**
     * Used in timed training mode (`mock`): records choice selection without revealing answer or grading until submit.
     */
    fun selectDraftAnswer(qid: String, picked: String, scoreRate: Double) {
        val cur = _session.value
        val now = System.currentTimeMillis()
        val prev = cur.records[qid] ?: QuestionAnswerRecord()
        val duration = (now - cur.questionStartMs).coerceIn(1500L, 1_200_000L)
        val updated = prev.copy(
            picked = picked,
            scoreRate = scoreRate.coerceIn(0.0, 1.0),
            submitted = true,
            durationMs = duration,
            cause = if (scoreRate >= 0.8) "" else SpacedRepetitionEngine.DEFAULT_CAUSE
        )
        _session.value = cur.copy(records = cur.records + (qid to updated))
        emitDraftIfActive()
    }

    fun updateCause(qid: String, cause: String) {
        val cur = _session.value
        val prev = cur.records[qid] ?: QuestionAnswerRecord()
        _session.value = cur.copy(records = cur.records + (qid to prev.copy(cause = cause)))
        emitDraftIfActive()
    }

    fun attachAiGrade(qid: String, grade: GradeStepResult) {
        val cur = _session.value
        val rec = cur.records[qid] ?: QuestionAnswerRecord()
        _session.value = cur.copy(records = cur.records + (qid to rec.copy(aiGrade = grade)))
    }

    fun goQuestion(index: Int) {
        val cur = _session.value
        val safe = index.coerceIn(0, (cur.questions.size - 1).coerceAtLeast(0))
        _session.value = cur.copy(currentIndex = safe, questionStartMs = System.currentTimeMillis())
        emitDraftIfActive()
    }

    /**
     * Single atomic finish/persist gate shared by manual submit and timer expiry.
     * Guarantees every session snapshot is persisted AT MOST ONCE (idempotent).
     */
    fun finishAndTakeSnapshotToPersist(timedOut: Boolean = false): PracticeSessionState? {
        val cur = _session.value
        if (!cur.active) return null
        val shouldPersist = !cur.persisted
        val finishedState = cur.copy(
            finished = true,
            persisted = true,
            timedOut = cur.timedOut || timedOut,
            remainingSeconds = if (timedOut) 0 else cur.remainingSeconds
        )
        _session.value = finishedState
        return if (shouldPersist) finishedState else null
    }

    fun finish() {
        finishAndTakeSnapshotToPersist(timedOut = false)
    }

    fun exit() {
        pausedParentStack.clear()
        _session.value = PracticeSessionState()
    }

    private fun emitDraftIfActive() {
        val cb = onAutoPersistDraft ?: return
        val cur = _session.value
        if (cur.active && !cur.finished && pausedParentStack.isEmpty()) {
            val serialized = serializeUnfinished()
            if (serialized.isNotBlank()) cb(serialized)
        }
    }

    fun serializeUnfinished(): String {
        val rootState = if (pausedParentStack.isNotEmpty()) pausedParentStack.first() else _session.value
        if (!rootState.active || rootState.finished || rootState.questions.isEmpty()) return ""
        return serializeState(rootState)
    }

    companion object {
        fun computeScoreSummary(state: PracticeSessionState): SessionScoreSummary {
            val total = state.questions.size
            val answeredPairs = state.questions.mapNotNull { q ->
                val r = state.records[q.id]
                if (r != null && r.submitted) q to r else null
            }
            val answered = answeredPairs.size
            val unanswered = (total - answered).coerceAtLeast(0)
            val correct = answeredPairs.count { it.second.scoreRate >= 0.8 }
            val partial = answeredPairs.count { it.second.scoreRate > 0.0 && it.second.scoreRate < 0.8 }
            val wrong = answeredPairs.count { it.second.scoreRate < 0.8 }
            val independent = answeredPairs.count { it.second.scoreRate >= 0.8 && it.second.hintLevel == 0 && it.second.confidence != "guess" }
            val assisted = answeredPairs.count { it.second.scoreRate >= 0.8 && it.second.hintLevel > 0 }
            val guessed = answeredPairs.count { it.second.scoreRate >= 0.8 && it.second.hintLevel == 0 && it.second.confidence == "guess" }

            val totalPoints = answeredPairs.sumOf { it.second.scoreRate.coerceIn(0.0, 1.0) }
            val paperPct = if (total == 0) 0 else ((totalPoints / total) * 100.0).roundToInt().coerceIn(0, 100)
            val answeredPct = if (answered == 0) null else ((totalPoints / answered) * 100.0).roundToInt().coerceIn(0, 100)
            val avgSec = if (answered == 0) 0 else (answeredPairs.map { it.second.durationMs }.average() / 1000.0).toInt()
            val trueZero = total > 0 && answered == total && wrong == 0 && assisted == 0 && guessed == 0

            return SessionScoreSummary(
                totalCount = total,
                answeredCount = answered,
                unansweredCount = unanswered,
                correctCount = correct,
                partialCount = partial,
                wrongCount = wrong,
                independentCorrectCount = independent,
                assistedCorrectCount = assisted,
                guessedCorrectCount = guessed,
                totalScorePoints = totalPoints,
                paperScorePct = paperPct,
                answeredAccuracyPct = answeredPct,
                avgSec = avgSec,
                trueZeroMistake = trueZero
            )
        }

        private fun serializeState(cur: PracticeSessionState): String {
            val root = JSONObject()
            root.put("title", cur.title)
            root.put("mode", cur.mode)
            root.put("currentIndex", cur.currentIndex)
            root.put("remainingSeconds", cur.remainingSeconds ?: -1)
            root.put("planDayId", cur.planDayId.orEmpty())
            root.put("savedAt", System.currentTimeMillis())
            root.put("qids", JSONArray(cur.questions.map { it.id }))
            root.put("lockedHintQids", JSONArray(cur.lockedHintQids.toList()))
            val transferObj = JSONObject()
            cur.transferSourceByQid.forEach { (k, v) -> transferObj.put(k, v) }
            root.put("transferSourceByQid", transferObj)
            val recsObj = JSONObject()
            cur.records.forEach { (qid, r) ->
                val inputs = JSONObject()
                r.numericInputs.forEach { (k, v) -> inputs.put(k.toString(), v) }
                recsObj.put(
                    qid,
                    JSONObject()
                        .put("picked", r.picked)
                        .put("scoreRate", r.scoreRate)
                        .put("submitted", r.submitted)
                        .put("durationMs", r.durationMs)
                        .put("confidence", r.confidence)
                        .put("cause", r.cause)
                        .put("hintLevel", r.hintLevel)
                        .put("numericInputs", inputs)
                )
            }
            root.put("records", recsObj)
            return root.toString()
        }

        fun inspectUnfinished(rawJson: String): UnfinishedSessionMeta? {
            if (rawJson.isBlank()) return null
            return runCatching {
                val obj = JSONObject(rawJson)
                val qids = obj.optJSONArray("qids") ?: return null
                if (qids.length() == 0) return null
                val recs = obj.optJSONObject("records")
                var answered = 0
                if (recs != null) {
                    val keys = recs.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        if (recs.optJSONObject(k)?.optBoolean("submitted", false) == true) answered++
                    }
                }
                val idx = obj.optInt("currentIndex", 0).coerceIn(0, qids.length() - 1)
                UnfinishedSessionMeta(
                    title = obj.optString("title", "未完成练习"),
                    mode = obj.optString("mode", "normal"),
                    answeredCount = answered,
                    totalCount = qids.length(),
                    currentIndex = idx,
                    currentQid = qids.optString(idx, "")
                )
            }.getOrNull()
        }

        fun deserializeUnfinished(
            rawJson: String,
            questionMap: Map<String, QuestionEntity>
        ): PracticeSessionState? {
            if (rawJson.isBlank()) return null
            return runCatching {
                val obj = JSONObject(rawJson)
                val arr = obj.optJSONArray("qids") ?: return null
                val qs = (0 until arr.length()).mapNotNull { questionMap[arr.optString(it)] }
                if (qs.isEmpty()) return null
                val recsObj = obj.optJSONObject("records")
                val recs = LinkedHashMap<String, QuestionAnswerRecord>()
                if (recsObj != null) {
                    val keys = recsObj.keys()
                    while (keys.hasNext()) {
                        val qid = keys.next()
                        val r = recsObj.optJSONObject(qid) ?: continue
                        val inpObj = r.optJSONObject("numericInputs")
                        val inputs = LinkedHashMap<Int, String>()
                        if (inpObj != null) {
                            val ik = inpObj.keys()
                            while (ik.hasNext()) {
                                val sk = ik.next()
                                sk.toIntOrNull()?.let { inputs[it] = inpObj.optString(sk, "") }
                            }
                        }
                        recs[qid] = QuestionAnswerRecord(
                            picked = r.optString("picked", ""),
                            scoreRate = r.optDouble("scoreRate", 0.0),
                            submitted = r.optBoolean("submitted", false),
                            durationMs = r.optLong("durationMs", 0L),
                            confidence = r.optString("confidence", "normal"),
                            cause = r.optString("cause", ""),
                            hintLevel = r.optInt("hintLevel", 0),
                            numericInputs = inputs
                        )
                    }
                }
                val lockedArr = obj.optJSONArray("lockedHintQids")
                val locked = if (lockedArr != null) {
                    (0 until lockedArr.length()).map { lockedArr.optString(it) }.filter { it.isNotBlank() }.toSet()
                } else emptySet()
                val trObj = obj.optJSONObject("transferSourceByQid")
                val transferMap = LinkedHashMap<String, String>()
                if (trObj != null) {
                    val tk = trObj.keys()
                    while (tk.hasNext()) {
                        val k = tk.next()
                        transferMap[k] = trObj.optString(k, "")
                    }
                }
                val remRaw = obj.optInt("remainingSeconds", -1)
                PracticeSessionState(
                    active = true,
                    title = obj.optString("title", "继续练习"),
                    mode = obj.optString("mode", "normal"),
                    questions = qs,
                    currentIndex = obj.optInt("currentIndex", 0).coerceIn(0, qs.lastIndex),
                    remainingSeconds = if (remRaw > 0) remRaw else null,
                    questionStartMs = System.currentTimeMillis(),
                    records = recs,
                    finished = false,
                    persisted = false,
                    timedOut = false,
                    planDayId = obj.optString("planDayId", "").takeIf { it.isNotBlank() },
                    lockedHintQids = locked,
                    transferSourceByQid = transferMap
                )
            }.getOrNull()
        }
    }
}
