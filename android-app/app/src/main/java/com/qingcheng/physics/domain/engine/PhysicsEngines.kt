package com.qingcheng.physics.domain.engine

import com.qingcheng.physics.data.model.*
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.zip.CRC32
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt

data class KpMasteryStat(
    val kpId: String,
    val title: String,
    val bookId: String,
    val bookShort: String,
    val frequency: Int,
    val pct: Int,
    val attemptCount: Int,
    val status: String // "new" | "weak" | "mid" | "ok"
)

data class MasteryReport(
    val overallPct: Int,
    val testedCount: Int,
    val totalKps: Int,
    val gapCount: Int,
    val gapList: List<KpMasteryStat>,
    val kpStatus: Map<String, KpMasteryStat>,
    val bookProgressPct: Map<String, Int>,
    val predictedScore: Int?,
    val projectedScoreAfterTop3: Int? = null,
    val independentCorrectCount: Int = 0,
    val assistedCorrectCount: Int = 0,
    val validAttemptCount: Int = 0
)

data class ReviewSummary(
    val dueReviews: List<ReviewEntity>,
    val activeReviews: List<ReviewEntity>,
    val masteredReviews: List<ReviewEntity>,
    val todayCount: Int,
    val weekCount: Int,
    val weekMinutes: Int,
    val streakDays: Int,
    val topWeakCauses: List<Pair<String, Int>>,
    val totalMissCount: Int = 0,
    val nextDueAt: Long? = null
)

object MasteryEngine {
    const val VOIDED_CONFIDENCE = "voided"
    const val VOIDED_CAUSE = "__VOIDED__"

    private val BOOK_WEIGHTS = mapOf(
        "B1" to 1.25, "B2" to 1.30, "B3" to 1.15,
        "X1" to 0.95, "X2" to 1.20, "X3" to 0.80
    )

    fun compute(
        kps: List<KnowledgePointEntity>,
        attempts: List<AttemptEntity>,
        weakKpIds: Set<String>
    ): MasteryReport {
        val validAttempts = attempts.filter {
            it.confidence != VOIDED_CONFIDENCE && !QuestionQualityGuard.isQuarantined(it.questionId)
        }
        val byKp = HashMap<String, MutableList<AttemptEntity>>()
        var independentCorrect = 0
        var assistedCorrect = 0
        for (a in validAttempts) {
            if (a.scoreRate >= 0.8) {
                if (a.hintLevel == 0 && a.confidence != "guess") independentCorrect++
                else assistedCorrect++
            }
            for (kid in a.kpsCsv.split(",")) {
                if (kid.isNotBlank()) byKp.getOrPut(kid) { mutableListOf() }.add(a)
            }
        }

        val statusMap = LinkedHashMap<String, KpMasteryStat>()
        val gaps = mutableListOf<KpMasteryStat>()
        val bookSums = HashMap<String, MutableList<Int>>()

        var testedWeightedSum = 0.0
        var testedWeight = 0.0
        var testedCount = 0

        for (kp in kps) {
            val list = byKp[kp.id].orEmpty()
            val pct: Int
            val st: String
            if (list.isEmpty()) {
                pct = 0
                st = if (weakKpIds.contains(kp.id)) "weak" else "new"
            } else {
                testedCount++
                val recent = list.takeLast(8)
                val avg = recent.map { it.scoreRate }.average()
                pct = (avg * 100.0).roundToInt().coerceIn(0, 100)
                st = when {
                    weakKpIds.contains(kp.id) || pct < 60 -> "weak"
                    pct < 82 -> "mid"
                    else -> "ok"
                }
                val bw = BOOK_WEIGHTS[kp.bookId] ?: 1.0
                val kpWeight = bw * max(1, kp.frequency)
                testedWeight += kpWeight
                testedWeightedSum += kpWeight * (pct / 100.0)
            }
            val stat = KpMasteryStat(kp.id, kp.title, kp.bookId, kp.bookShort, kp.frequency, pct, list.size, st)
            statusMap[kp.id] = stat
            if (st == "weak") gaps += stat
            bookSums.getOrPut(kp.bookId) { mutableListOf() }.add(pct)
        }

        val overallPct = if (testedCount == 0) 0 else {
            statusMap.values.filter { it.attemptCount > 0 }.map { it.pct }.average().roundToInt()
        }
        // Honest measurement: NEVER impute 45% for untested KPs and NEVER project fake score gains.
        val predicted = if (testedCount == 0 || testedWeight <= 0.0) {
            null
        } else {
            ((testedWeightedSum / testedWeight) * 100.0).roundToInt().coerceIn(0, 100)
        }

        val bookPctMap = bookSums.mapValues { (_, list) ->
            if (list.isEmpty()) 0 else list.average().roundToInt()
        }

        return MasteryReport(
            overallPct = overallPct,
            testedCount = testedCount,
            totalKps = kps.size,
            gapCount = gaps.size,
            gapList = gaps.sortedWith(compareBy<KpMasteryStat> { it.pct }.thenByDescending { it.frequency }),
            kpStatus = statusMap,
            bookProgressPct = bookPctMap,
            predictedScore = predicted,
            projectedScoreAfterTop3 = null,
            independentCorrectCount = independentCorrect,
            assistedCorrectCount = assistedCorrect,
            validAttemptCount = validAttempts.size
        )
    }

    fun tracePrerequisites(kpId: String, prereqMap: Map<String, List<String>>): List<String> {
        val visited = LinkedHashSet<String>()
        val queue = ArrayDeque<String>()
        queue.add(kpId)
        while (queue.isNotEmpty()) {
            val cur = queue.removeFirst()
            for (parent in prereqMap[cur].orEmpty()) {
                if (visited.add(parent)) queue.add(parent)
            }
        }
        return visited.toList()
    }
}

object SpacedRepetitionEngine {
    const val DAY_MS = 86_400_000L
    const val DEFAULT_CAUSE = "待确认"

    fun normalizeCause(raw: String): String =
        raw.trim().takeIf { it.isNotEmpty() && it != MasteryEngine.VOIDED_CAUSE } ?: DEFAULT_CAUSE

    fun nextReview(
        existing: ReviewEntity?,
        questionId: String,
        subId: String = "0",
        correct: Boolean,
        cause: String,
        confidence: String,
        hintLevel: Int,
        intervals: List<Int> = listOf(1, 3, 7, 15, 30),
        now: Long = System.currentTimeMillis()
    ): ReviewEntity? {
        val key = "$questionId::$subId"
        val cleanRecall = confidence != "guess" && hintLevel == 0
        val firstInterval = intervals.firstOrNull() ?: 1

        if (correct) {
            if (existing == null) {
                // Independent first-try correct never pollutes mistake queue.
                // Guessed or hinted correct schedules unhinted verification without leaking answer.
                if (cleanRecall) return null
                val assistTag = if (hintLevel > 0) "借助提示" else "猜对"
                return ReviewEntity(
                    key = key,
                    questionId = questionId,
                    subId = subId,
                    stage = 0,
                    cause = assistTag,
                    dueAt = now + firstInterval * DAY_MS,
                    lastAt = now,
                    mastered = false
                )
            }
            val currentStage = existing.stage
            val nextStage = currentStage + if (cleanRecall) 1 else 0
            if (cleanRecall && nextStage >= intervals.size) {
                return existing.copy(
                    stage = intervals.size,
                    dueAt = now + 365L * DAY_MS,
                    lastAt = now,
                    mastered = true
                )
            }
            val days = intervals[nextStage.coerceIn(0, intervals.lastIndex)]
            val updatedCause = when {
                !cleanRecall && (existing.cause.isBlank() || existing.cause == DEFAULT_CAUSE) ->
                    if (hintLevel > 0) "借助提示" else "猜对"
                else -> existing.cause
            }
            return existing.copy(
                stage = nextStage,
                cause = updatedCause,
                dueAt = now + days * DAY_MS,
                lastAt = now,
                mastered = false
            )
        }

        // Wrong answer resets review to stage 0 (due in 1 day). Default cause is "待确认" (editable).
        val chosenCause = when {
            cause.isNotBlank() && cause != DEFAULT_CAUSE && cause != MasteryEngine.VOIDED_CAUSE -> cause.trim()
            existing != null && existing.cause.isNotBlank() && existing.cause != DEFAULT_CAUSE && existing.cause != MasteryEngine.VOIDED_CAUSE -> existing.cause
            else -> DEFAULT_CAUSE
        }
        return ReviewEntity(
            key = key,
            questionId = questionId,
            subId = subId,
            stage = 0,
            cause = chosenCause,
            dueAt = now + firstInterval * DAY_MS,
            lastAt = now,
            mastered = false
        )
    }

    fun summarize(
        attempts: List<AttemptEntity>,
        reviews: List<ReviewEntity>,
        now: Long = System.currentTimeMillis()
    ): ReviewSummary {
        val active = reviews.filter {
            !it.mastered && it.cause != MasteryEngine.VOIDED_CAUSE && !QuestionQualityGuard.isQuarantined(it.questionId)
        }
        val mastered = reviews.filter { it.mastered }
        val due = active.filter { it.dueAt <= now }.sortedBy { it.dueAt }
        val nextDueAt = active.filter { it.dueAt > now }.minOfOrNull { it.dueAt }

        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }
        val todayStart = cal.timeInMillis
        val weekOffsetDays = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7 // Monday = 0
        val weekStart = todayStart - weekOffsetDays * DAY_MS

        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val activeDates = HashSet<String>()
        var todayCount = 0
        var weekCount = 0
        var weekMs = 0L
        var totalMissCount = 0

        for (a in attempts) {
            if (a.confidence == MasteryEngine.VOIDED_CONFIDENCE) continue
            if (a.scoreRate < 0.8) totalMissCount++
            if (a.timestamp >= todayStart) todayCount++
            if (a.timestamp >= weekStart) {
                weekCount++
                weekMs += a.durationMs
            }
            activeDates += fmt.format(Date(a.timestamp))
        }

        var streak = 0
        val scanCal = Calendar.getInstance()
        if (!activeDates.contains(fmt.format(scanCal.time))) {
            scanCal.add(Calendar.DAY_OF_YEAR, -1)
        }
        while (activeDates.contains(fmt.format(scanCal.time))) {
            streak++
            scanCal.add(Calendar.DAY_OF_YEAR, -1)
        }

        // Single Source of Truth: aggregate cause counts strictly from distinct unmastered active reviews
        // so tag counts ALWAYS match PracticeScreen filtering 100%.
        val causeQids = LinkedHashMap<String, MutableSet<String>>()
        for (r in active) {
            val tag = normalizeCause(r.cause)
            causeQids.getOrPut(tag) { LinkedHashSet() }.add(r.questionId)
        }
        val topCauses = causeQids.entries
            .sortedByDescending { it.value.size }
            .take(8)
            .map { it.key to it.value.size }

        return ReviewSummary(
            dueReviews = due,
            activeReviews = active,
            masteredReviews = mastered,
            todayCount = todayCount,
            weekCount = weekCount,
            weekMinutes = max(0, (weekMs / 60000L).toInt()),
            streakDays = streak,
            topWeakCauses = topCauses,
            totalMissCount = totalMissCount,
            nextDueAt = nextDueAt
        )
    }
}

object QuestionQueueEngine {
    data class DueReviewItem(
        val question: QuestionEntity,
        val isTransfer: Boolean,
        val sourceQid: String?,
        val lockHints: Boolean
    )

    /**
     * T06: Builds a due-review queue where every active mistake item locks hints (`lockHints = true`)
     * for unhinted independent verification, and pairs unseen same-KP transfer questions
     * (e.g., S013 -> M0228) right after the source question when not yet answered independently.
     */
    fun buildDueReviewWithTransfer(
        dueReviews: List<ReviewEntity>,
        questionMap: Map<String, QuestionEntity>,
        allQuestions: List<QuestionEntity>,
        independentlyPassedQids: Set<String>,
        limit: Int? = null
    ): List<DueReviewItem> {
        val result = mutableListOf<DueReviewItem>()
        val usedIds = LinkedHashSet<String>()
        val distinctDueIds = dueReviews.map { it.questionId }.distinct()
        val playablePool = QuestionQualityGuard.filterPlayable(allQuestions)

        for (qid in distinctDueIds) {
            if (limit != null && limit > 0 && result.size >= limit) break
            val q = questionMap[qid] ?: continue
            if (q.needsFig || QuestionQualityGuard.isQuarantined(q.id)) continue
            if (usedIds.add(q.id)) {
                result += DueReviewItem(question = q, isTransfer = false, sourceQid = null, lockHints = true)
            }
            if (limit != null && limit > 0 && result.size >= limit) break

            val curatedTransferId = QuestionQualityGuard.getCuratedHint(q.id)?.transferQid
            val transferQ = when {
                curatedTransferId != null &&
                    !independentlyPassedQids.contains(curatedTransferId) &&
                    !usedIds.contains(curatedTransferId) -> questionMap[curatedTransferId]
                        ?.takeIf { !it.needsFig && !QuestionQualityGuard.isQuarantined(it.id) }
                else -> {
                    val kSet = q.kpsCsv.split(",").filter { it.isNotBlank() }.toSet()
                    playablePool.firstOrNull { cand ->
                        cand.id != q.id &&
                            !usedIds.contains(cand.id) &&
                            !independentlyPassedQids.contains(cand.id) &&
                            cand.kpsCsv.split(",").any { kSet.contains(it) }
                    }
                }
            }
            if (transferQ != null && usedIds.add(transferQ.id)) {
                result += DueReviewItem(
                    question = transferQ,
                    isTransfer = true,
                    sourceQid = q.id,
                    lockHints = true
                )
            }
        }
        return if (limit != null && limit > 0) result.take(limit) else result
    }

    fun buildQueueByIds(ids: List<String>, allQuestions: Map<String, QuestionEntity>): List<QuestionEntity> {
        return ids.mapNotNull { allQuestions[it] }.filter {
            !it.needsFig && !QuestionQualityGuard.isQuarantined(it.id)
        }
    }

    /**
     * Starter 5-question queue for brand-new users (0 attempts):
     * prioritizes basic single-choice questions (difficulty <= 2), never starting with hard multi-choice like R025.
     */
    fun buildStarterQueue(
        limit: Int = 5,
        allQuestions: List<QuestionEntity>,
        focusBookIds: Set<String> = emptySet(),
        bookOfKp: Map<String, String> = emptyMap()
    ): List<QuestionEntity> {
        val pool = QuestionQualityGuard.filterPlayable(allQuestions)
        val scoped = if (focusBookIds.isEmpty()) pool else {
            pool.filter { q ->
                q.kpsCsv.split(",").any { focusBookIds.contains(bookOfKp[it]) }
            }.ifEmpty { pool }
        }
        val singleBasic = scoped.filter { it.type == "single" && it.difficulty <= 2 }
            .sortedWith(compareBy<QuestionEntity> { it.difficulty }.thenByDescending { it.isReal }.thenBy { it.id })
        val fallback = scoped.filter { it.type == "single" }
            .sortedWith(compareBy<QuestionEntity> { it.difficulty }.thenBy { it.id })
        return (singleBasic + fallback + scoped)
            .distinctBy { it.id }
            .take(limit.coerceIn(1, 15))
    }

    fun buildAdaptive(
        targetCount: Int,
        allQuestions: List<QuestionEntity>,
        mastery: MasteryReport
    ): List<QuestionEntity> {
        val want = targetCount.coerceIn(5, 40)
        val pool = QuestionQualityGuard.filterPlayable(allQuestions)
        val scored = pool.map { q ->
            val kpIds = q.kpsCsv.split(",").filter { it.isNotBlank() }
            val hasTested = kpIds.any { (mastery.kpStatus[it]?.attemptCount ?: 0) > 0 }
            val avgPct = if (!hasTested) 55.0 else kpIds.map { mastery.kpStatus[it]?.pct ?: 55 }.average()
            val diffBias = if (mastery.testedCount == 0 && q.difficulty <= 2 && q.type == "single") 25.0 else 0.0
            val priority = (100.0 - avgPct) + (if (q.isReal) 10.0 else 0.0) + diffBias - (if (mastery.testedCount == 0) q.difficulty * 3.0 else 0.0)
            q to priority
        }.sortedByDescending { it.second }

        val picked = mutableListOf<QuestionEntity>()
        val perKpCap = HashMap<String, Int>()
        val maxPerKp = max(2, ceil(want / 6.0).toInt())
        for ((q, _) in scored) {
            if (picked.size >= want) break
            val firstKp = q.kpsCsv.substringBefore(",")
            val cur = perKpCap[firstKp] ?: 0
            if (firstKp.isNotEmpty() && cur >= maxPerKp) continue
            picked += q
            perKpCap[firstKp] = cur + 1
        }
        return picked
    }

    fun buildDiagnostic(total: Int = 30, allQuestions: List<QuestionEntity>, kps: List<KnowledgePointEntity>): List<QuestionEntity> {
        val want = total.coerceIn(10, 60)
        val bookOfKp = kps.associate { it.id to it.bookId }
        val realPool = QuestionQualityGuard.filterPlayable(allQuestions).filter { it.isReal }.shuffled()
        val byBook = realPool.groupBy { bookOfKp[it.kpsCsv.substringBefore(",")] ?: "B1" }
        val picked = LinkedHashSet<QuestionEntity>()
        val perBookTarget = max(2, want / max(1, byBook.size))
        for ((_, list) in byBook) {
            for (q in list.take(perBookTarget)) {
                if (picked.size < want) picked += q
            }
        }
        for (q in realPool) {
            if (picked.size >= want) break
            picked += q
        }
        return picked.toList()
    }

    fun buildMockPaper(total: Int = 14, allQuestions: List<QuestionEntity>): List<QuestionEntity> {
        val pool = QuestionQualityGuard.filterPlayable(allQuestions)
        val multiN = max(1, (total * 0.21).roundToInt())
        val expN = max(1, (total * 0.14).roundToInt())
        val calcN = max(1, (total * 0.15).roundToInt())
        val singleN = max(4, total - multiN - expN - calcN)

        val picked = mutableListOf<QuestionEntity>()
        picked += pool.filter { it.type == "single" }.shuffled().take(singleN)
        picked += pool.filter { it.type == "multi" }.shuffled().take(multiN)
        picked += pool.filter { it.type == "experiment" }.shuffled().take(expN)
        picked += pool.filter { it.type == "calculation" }.shuffled().take(calcN)
        return picked
    }

    fun similarQuestions(target: QuestionEntity, allQuestions: List<QuestionEntity>, limit: Int = 6): List<QuestionEntity> {
        val curatedTransfer = QuestionQualityGuard.getCuratedHint(target.id)?.transferQid
        val kSet = target.kpsCsv.split(",").filter { it.isNotBlank() }.toSet()
        val matches = QuestionQualityGuard.filterPlayable(allQuestions).asSequence()
            .filter { it.id != target.id }
            .map { cand ->
                val ck = cand.kpsCsv.split(",").filter { it.isNotBlank() }
                val overlap = ck.count { kSet.contains(it) }
                val boost = if (cand.id == curatedTransfer) 100 else 0
                cand to (overlap + boost)
            }
            .filter { it.second > 0 }
            .sortedByDescending { it.second }
            .take(limit)
            .map { it.first }
            .toList()
        return matches
    }

    fun encodeShareCode(title: String, qids: List<String>): String {
        val cleanTitle = title.take(36).replace("\"", "")
        val payload = "{\"v\":1,\"t\":\"$cleanTitle\",\"q\":[${qids.take(60).joinToString(",") { "\"$it\"" }}]}"
        val rawBytes = payload.toByteArray(Charsets.UTF_8)
        val b64 = encodeBase64UrlNoPad(rawBytes)
        val crc = CRC32().apply { update(rawBytes) }.value.toString(16).padStart(8, '0')
        return "PHYSQ1:$b64:$crc"
    }

    data class DecodedShareBundle(
        val version: Int,
        val title: String,
        val qids: List<String>,
        val crcValid: Boolean
    )

    data class ShareImportInspection(
        val bundle: DecodedShareBundle,
        val playable: List<QuestionEntity>,
        val missingQids: List<String>,
        val quarantinedQids: List<String>,
        val needsFigQids: List<String>
    )

    fun decodeShareCode(raw: String): DecodedShareBundle? {
        val cleaned = raw.trim()
        if (!cleaned.startsWith("PHYSQ1:")) return null
        val parts = cleaned.split(":")
        if (parts.size < 2) return null
        val payloadBytes = decodeBase64Url(parts[1]) ?: return null
        val payloadStr = String(payloadBytes, Charsets.UTF_8)
        val expectedCrc = CRC32().apply { update(payloadBytes) }.value.toString(16).padStart(8, '0')
        val crcValid = parts.size < 3 || parts[2].equals(expectedCrc, ignoreCase = true)
        val version = Regex("\"v\"\\s*:\\s*(\\d+)").find(payloadStr)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 1
        val titleMatch = Regex("\"t\"\\s*:\\s*\"([^\"]*)\"").find(payloadStr)?.groupValues?.getOrNull(1) ?: "导入练习卷"
        val qBlock = Regex("\"q\"\\s*:\\s*\\[(.*?)\\]").find(payloadStr)?.groupValues?.getOrNull(1).orEmpty()
        val qids = Regex("\"([^\"]+)\"").findAll(qBlock).map { it.groupValues[1] }.toList()
        if (qids.isEmpty()) return null
        return DecodedShareBundle(version = version, title = titleMatch, qids = qids, crcValid = crcValid)
    }

    fun inspectShareImport(bundle: DecodedShareBundle, questionMap: Map<String, QuestionEntity>): ShareImportInspection {
        val playable = mutableListOf<QuestionEntity>()
        val missing = mutableListOf<String>()
        val quarantined = mutableListOf<String>()
        val needsFig = mutableListOf<String>()
        for (id in bundle.qids) {
            val q = questionMap[id]
            when {
                q == null -> missing += id
                QuestionQualityGuard.isQuarantined(id) -> quarantined += id
                q.needsFig -> needsFig += id
                else -> playable += q
            }
        }
        return ShareImportInspection(bundle, playable, missing, quarantined, needsFig)
    }

    private const val B64_URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

    private fun encodeBase64UrlNoPad(data: ByteArray): String {
        val out = StringBuilder((data.size * 4 + 2) / 3)
        var i = 0
        while (i < data.size) {
            val b0 = data[i].toInt() and 0xff
            val hasB1 = i + 1 < data.size
            val hasB2 = i + 2 < data.size
            val b1 = if (hasB1) data[i + 1].toInt() and 0xff else 0
            val b2 = if (hasB2) data[i + 2].toInt() and 0xff else 0
            out.append(B64_URL_ALPHABET[b0 ushr 2])
            out.append(B64_URL_ALPHABET[((b0 and 0x03) shl 4) or (b1 ushr 4)])
            if (hasB1) out.append(B64_URL_ALPHABET[((b1 and 0x0f) shl 2) or (b2 ushr 6)])
            if (hasB2) out.append(B64_URL_ALPHABET[b2 and 0x3f])
            i += 3
        }
        return out.toString()
    }

    private fun decodeBase64Url(input: String): ByteArray? {
        val clean = input.trim().trimEnd('=')
        if (clean.isEmpty()) return null
        val vals = IntArray(clean.length)
        for (idx in clean.indices) {
            val ch = clean[idx]
            val v = when (ch) {
                '+' -> 62
                '/' -> 63
                else -> B64_URL_ALPHABET.indexOf(ch)
            }
            if (v < 0) return null
            vals[idx] = v
        }
        val out = java.io.ByteArrayOutputStream((clean.length * 3) / 4 + 1)
        var i = 0
        while (i + 1 < vals.size) {
            val v0 = vals[i]
            val v1 = vals[i + 1]
            out.write((v0 shl 2) or (v1 ushr 4))
            if (i + 2 < vals.size) {
                val v2 = vals[i + 2]
                out.write(((v1 and 0x0f) shl 4) or (v2 ushr 2))
                if (i + 3 < vals.size) {
                    val v3 = vals[i + 3]
                    out.write(((v2 and 0x03) shl 6) or v3)
                }
            }
            i += 4
        }
        return out.toByteArray()
    }
}

object NumericGrader {
    private data class UnitInfo(val dimension: String, val scale: Double)

    private val SUP_EXP_DIGITS = mapOf(
        '⁰' to '0', '¹' to '1', '²' to '2', '³' to '3', '⁴' to '4',
        '⁵' to '5', '⁶' to '6', '⁷' to '7', '⁸' to '8', '⁹' to '9',
        '⁺' to '+', '⁻' to '-'
    )

    private val UNIT_TABLE = mapOf(
        "m" to UnitInfo("len", 1.0), "cm" to UnitInfo("len", 0.01), "mm" to UnitInfo("len", 0.001),
        "km" to UnitInfo("len", 1000.0), "nm" to UnitInfo("len", 1e-9),
        "s" to UnitInfo("time", 1.0), "ms" to UnitInfo("time", 0.001),
        "min" to UnitInfo("time", 60.0), "h" to UnitInfo("time", 3600.0),
        "m/s" to UnitInfo("vel", 1.0), "km/h" to UnitInfo("vel", 1.0 / 3.6), "cm/s" to UnitInfo("vel", 0.01),
        "m/s^2" to UnitInfo("acc", 1.0), "m*s^-2" to UnitInfo("acc", 1.0),
        "n" to UnitInfo("force", 1.0), "kn" to UnitInfo("force", 1000.0),
        "j" to UnitInfo("energy", 1.0), "kj" to UnitInfo("energy", 1000.0),
        "ev" to UnitInfo("energy", 1.602176634e-19), "mev" to UnitInfo("energy", 1.602176634e-13),
        "w" to UnitInfo("power", 1.0), "kw" to UnitInfo("power", 1000.0),
        "v" to UnitInfo("volt", 1.0), "mv" to UnitInfo("volt", 0.001), "kv" to UnitInfo("volt", 1000.0),
        "a" to UnitInfo("curr", 1.0), "ma" to UnitInfo("curr", 0.001),
        "μa" to UnitInfo("curr", 1e-6), "ua" to UnitInfo("curr", 1e-6),
        "ω" to UnitInfo("res", 1.0), "kω" to UnitInfo("res", 1000.0), "ohm" to UnitInfo("res", 1.0),
        "ω*m" to UnitInfo("resistivity", 1.0), "ohm*m" to UnitInfo("resistivity", 1.0), "ω*cm" to UnitInfo("resistivity", 0.01),
        "t" to UnitInfo("magb", 1.0), "mt" to UnitInfo("magb", 0.001),
        "wb" to UnitInfo("flux", 1.0),
        "hz" to UnitInfo("freq", 1.0), "khz" to UnitInfo("freq", 1000.0), "mhz" to UnitInfo("freq", 1e6),
        "kg" to UnitInfo("mass", 1.0), "g" to UnitInfo("mass", 0.001),
        "kg*m/s" to UnitInfo("momentum", 1.0), "n*s" to UnitInfo("momentum", 1.0),
        "kg/m^3" to UnitInfo("density", 1.0), "g/cm^3" to UnitInfo("density", 1000.0),
        "l" to UnitInfo("vol", 1e-3), "ml" to UnitInfo("vol", 1e-6), "m^3" to UnitInfo("vol", 1.0),
        "rad/s" to UnitInfo("angvel", 1.0),
        "v/m" to UnitInfo("efield", 1.0), "n/c" to UnitInfo("efield", 1.0),
        "pa" to UnitInfo("press", 1.0), "kpa" to UnitInfo("press", 1000.0),
        "c" to UnitInfo("charge", 1.0), "mc" to UnitInfo("charge", 1e-3),
        "μc" to UnitInfo("charge", 1e-6), "uc" to UnitInfo("charge", 1e-6),
        "k" to UnitInfo("temp", 1.0),
        "°" to UnitInfo("deg", 1.0)
    )

    data class ParseResult(val value: Double, val unit: String, val ok: Boolean, val rawUnit: String = "")
    data class GradeFeedback(val ok: Boolean, val reason: String, val unitMismatch: Boolean = false)

    fun normalizeUnit(raw: String): String {
        val sb = StringBuilder(raw.length)
        var i = 0
        val src = raw.trim()
            .replace("×", "*")
            .replace("·", "*")
            .replace("−", "-")
            .replace("（", "(")
            .replace("）", ")")
            .replace(Regex("\\s+"), "")
        while (i < src.length) {
            val ch = src[i]
            val sup = SUP_EXP_DIGITS[ch]
            if (sup != null) {
                sb.append('^')
                var j = i
                while (j < src.length && SUP_EXP_DIGITS[src[j]] != null) {
                    sb.append(SUP_EXP_DIGITS[src[j]])
                    j++
                }
                i = j
            } else {
                sb.append(ch)
                i++
            }
        }
        return sb.toString().lowercase(Locale.US)
    }

    private fun normalizePowerOfTenSuperscripts(raw: String): String {
        // Convert "10⁻²³" -> "10^-23" before parsing mantissa/exponent
        val regex = Regex("10([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)")
        return regex.replace(raw) { m ->
            val expAscii = m.groupValues[1].map { SUP_EXP_DIGITS[it] ?: it }.joinToString("")
            "10^$expAscii"
        }
    }

    fun parse(rawInput: String): ParseResult {
        val pre = normalizePowerOfTenSuperscripts(rawInput.trim())
        val norm = pre
            .replace("×", "*")
            .replace("·", "*")
            .replace("−", "-")
            .replace(Regex("\\s+"), "")
        if (norm.isEmpty()) return ParseResult(0.0, "", false)

        val sciRegex = Regex("^([+-]?\\d+(?:\\.\\d+)?)(?:\\*10\\^([+-]?\\d+)|[eE]([+-]?\\d+))?(.*)$")
        val m = sciRegex.find(norm) ?: return ParseResult(0.0, "", false)
        val mant = m.groupValues[1].toDoubleOrNull() ?: return ParseResult(0.0, "", false)
        val expStr = m.groupValues[2].ifEmpty { m.groupValues[3] }
        val exp = if (expStr.isNotEmpty()) expStr.toIntOrNull() ?: return ParseResult(0.0, "", false) else 0
        val rawUnit = m.groupValues[4].trim()
        val unit = normalizeUnit(rawUnit)
        val value = mant * 10.0.pow(exp)
        if (!value.isFinite()) return ParseResult(0.0, "", false)
        return ParseResult(value, unit, true, rawUnit = rawUnit)
    }

    private fun formatValue(v: Double): String {
        val a = abs(v)
        return when {
            a == 0.0 -> "0"
            a < 0.01 || a >= 1e5 -> String.format(Locale.US, "%.2e", v)
            else -> String.format(Locale.US, "%.4g", v)
        }
    }

    fun grade(userInput: String, spec: AutoAnsSpecDto): GradeFeedback {
        val parsed = parse(userInput)
        if (!parsed.ok) return GradeFeedback(false, "未识别数值格式（示例：14 m/s 或 5.4×10^-23 kg·m/s）")

        val expectedUnitNorm = normalizeUnit(spec.unit)
        val userUnitNorm = parsed.unit
        var factor = 1.0
        // T03: Reject any unit attached to a dimensionless target (e.g., tan θ with "kg")
        if (expectedUnitNorm.isEmpty() && userUnitNorm.isNotEmpty()) {
            return GradeFeedback(
                ok = false,
                reason = "该小问为无量纲数值（无需单位），请去掉单位「${parsed.rawUnit}」",
                unitMismatch = true
            )
        }
        if (expectedUnitNorm.isNotEmpty() && userUnitNorm.isNotEmpty() && userUnitNorm != expectedUnitNorm) {
            val uInfo = UNIT_TABLE[userUnitNorm]
            val eInfo = UNIT_TABLE[expectedUnitNorm]
            if (uInfo != null && eInfo != null && uInfo.dimension == eInfo.dimension) {
                factor = uInfo.scale / eInfo.scale
            } else {
                return GradeFeedback(
                    ok = false,
                    reason = "单位或量纲不匹配（期望 ${spec.unit}，填写了单位「${parsed.rawUnit}」）",
                    unitMismatch = true
                )
            }
        }

        val scaledVal = parsed.value * factor
        val target = spec.valNum ?: spec.`val`
        val diff = abs(scaledVal - target)
        val sigReminder = if (spec.sigfig != null && spec.sigfig > 0) {
            "（本题要求保留 ${spec.sigfig} 位有效数字）"
        } else ""

        // T02: Zero target derives tolerance from spec (or spec.absTol); non-zero target uses pure relative
        // tolerance honoring exact spec.tol with tiny IEEE-754 rounding slack (NO 1e-9 floor!).
        val passed = if (target == 0.0) {
            val zeroTol = spec.absTol ?: ((if (spec.tol > 0.0) spec.tol else 0.01).coerceIn(1e-6, 0.05) * 1e-4)
            diff <= zeroTol
        } else {
            val relTol = if (spec.tol > 0.0) spec.tol else 0.03
            val tolAbs = abs(target) * relTol * (1.0 + 1e-9)
            diff <= tolAbs
        }

        val dispScaled = formatValue(scaledVal)
        val dispTarget = formatValue(target)
        val unitLabel = if (spec.unit.isNotBlank()) " ${spec.unit}" else ""
        return if (passed) {
            GradeFeedback(true, "数值匹配正确（换算后 $dispScaled$unitLabel）$sigReminder")
        } else {
            GradeFeedback(false, "数值不匹配（换算后 $dispScaled$unitLabel，参考 $dispTarget$unitLabel）$sigReminder")
        }
    }
}
