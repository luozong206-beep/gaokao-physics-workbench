package com.qingcheng.physics.domain.engine

import com.qingcheng.physics.data.model.KnowledgePointEntity
import com.qingcheng.physics.data.model.PhotoMistakeEntity
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class PhotoReviewMeta(
    val dueAt: Long,
    val stage: Int = 0
)

/**
 * Pure-Kotlin helper for photo mistake KP confirmation, duplicate detection,
 * and spaced-repetition scheduling persisted in Preferences/Backup (zero Room schema changes,
 * zero `org.json` dependency so behavior is identical on Android and JVM unit tests).
 */
object PhotoMistakeHelper {
    private const val DAY_MS = 86_400_000L
    private val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }

    private fun normalizeForSim(raw: String): String = raw
        .lowercase()
        .replace(Regex("[\\s\\p{P}\\p{S}]"), "")

    fun suggestKps(
        ocrText: String,
        kps: List<KnowledgePointEntity>,
        limit: Int = 3
    ): List<KnowledgePointEntity> {
        val clean = ocrText.trim()
        if (clean.isEmpty() || kps.isEmpty()) return emptyList()
        val normalized = normalizeForSim(clean)
        return kps.mapNotNull { kp ->
            val titleNorm = normalizeForSim(kp.title)
            var score = 0
            if (titleNorm.length >= 2 && normalized.contains(titleNorm)) score += 10
            val secNorm = normalizeForSim(kp.sectionTitle)
            if (secNorm.length >= 2 && normalized.contains(secNorm)) score += 4
            val unitNorm = normalizeForSim(kp.unitTitle)
            if (unitNorm.length >= 2 && normalized.contains(unitNorm)) score += 2
            val titleTokens = Regex("[\\u4e00-\\u9fa5]{2,4}").findAll(kp.title).map { it.value }.toList()
            for (tok in titleTokens) {
                if (clean.contains(tok)) score += 3
            }
            if (score > 0) kp to score else null
        }
            .sortedWith(compareByDescending<Pair<KnowledgePointEntity, Int>> { it.second }.thenByDescending { it.first.frequency })
            .take(limit)
            .map { it.first }
    }

    fun jaccardBigramSimilarity(a: String, b: String): Double {
        val na = normalizeForSim(a)
        val nb = normalizeForSim(b)
        if (na.isEmpty() || nb.isEmpty()) return 0.0
        if (na == nb) return 1.0
        if (na.length < 2 || nb.length < 2) return 0.0
        val setA = (0 until na.length - 1).map { na.substring(it, it + 2) }.toSet()
        val setB = (0 until nb.length - 1).map { nb.substring(it, it + 2) }.toSet()
        val inter = setA.count { setB.contains(it) }
        val union = setA.size + setB.size - inter
        return if (union == 0) 0.0 else inter.toDouble() / union.toDouble()
    }

    fun findDuplicate(
        ocrText: String,
        existing: List<PhotoMistakeEntity>,
        threshold: Double = 0.70
    ): PhotoMistakeEntity? {
        if (normalizeForSim(ocrText).length < 6) return null
        return existing
            .mapNotNull { pm ->
                val sim = jaccardBigramSimilarity(ocrText, pm.ocrText)
                if (sim >= threshold) pm to sim else null
            }
            .maxByOrNull { it.second }
            ?.first
    }

    fun parseReviewSchedule(rawJson: String): Map<String, PhotoReviewMeta> {
        if (rawJson.isBlank()) return emptyMap()
        return runCatching {
            json.decodeFromString<Map<String, PhotoReviewMeta>>(rawJson)
                .filterValues { it.dueAt > 0L }
                .mapValues { (_, v) -> v.copy(stage = v.stage.coerceIn(0, 10)) }
        }.getOrDefault(emptyMap())
    }

    fun serializeReviewSchedule(map: Map<String, PhotoReviewMeta>): String =
        json.encodeToString(map)

    fun advanceSchedule(
        current: PhotoReviewMeta?,
        intervals: List<Int> = listOf(1, 3, 7, 15, 30),
        now: Long = System.currentTimeMillis()
    ): PhotoReviewMeta {
        val nextStage = ((current?.stage ?: -1) + 1).coerceIn(0, intervals.lastIndex)
        val days = intervals[nextStage]
        return PhotoReviewMeta(dueAt = now + days * DAY_MS, stage = nextStage)
    }
}
