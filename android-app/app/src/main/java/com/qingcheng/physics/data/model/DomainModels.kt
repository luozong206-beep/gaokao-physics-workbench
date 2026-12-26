package com.qingcheng.physics.data.model

import androidx.compose.runtime.Immutable
import androidx.room.Entity
import androidx.room.Fts4
import androidx.room.Index
import androidx.room.PrimaryKey
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

// =========================================================================
// Asset JSON DTOs (mapped 1:1 from shared-core/db/*.json)
// =========================================================================

@Serializable
data class ManifestDto(
    val extractedAt: String = "",
    val sourceFile: String = "",
    val counts: ManifestCountsDto = ManifestCountsDto()
)

@Serializable
data class ManifestCountsDto(
    val books: Int = 0,
    val knowledgePoints: Int = 0,
    val formulas: Int = 0,
    val experiments: Int = 0,
    val handbooks: Int = 0,
    val questionsTotal: Int = 0
)

@Serializable
data class MetaDto(
    val subject: String = "物理",
    val exam: String = "广东高考",
    val version: String = "人教版",
    val targetYear: Int = 2027,
    val examDate: String = "2027-06-07"
)

@Serializable
data class BookDto(
    val id: String,
    val short: String,
    val title: String,
    val color: String = "#2F6FED",
    val u: List<UnitDto> = emptyList()
)

@Serializable
data class UnitDto(
    val id: String,
    val t: String,
    val s: List<SectionDto> = emptyList()
)

@Serializable
data class SectionDto(
    val id: String,
    val t: String,
    val k: List<KnowledgePointDto> = emptyList()
)

@Serializable
data class KnowledgePointDto(
    val id: String,
    val t: String,
    val f: Int = 1,
    val p: List<String> = emptyList(),
    val pf: Map<String, List<String>> = emptyMap(),
    val diagram: String? = null
)

@Serializable
data class FormulaDto(
    val id: String,
    val cat: String,
    val n: String,
    val e: String,
    val c: String = "",
    val k: String = ""
)

@Serializable
data class ExperimentDto(
    val id: String,
    val t: String,
    val cat: String,
    val k: List<String> = emptyList(),
    val purpose: String = "",
    val principle: String = "",
    val apparatus: List<String> = emptyList(),
    val steps: List<String> = emptyList(),
    val data: List<String> = emptyList(),
    val errors: List<String> = emptyList(),
    val notice: String = "",
    val conclusion: String = ""
)

@Serializable
data class HandbookDto(
    val id: String,
    val t: String,
    val desc: String = "",
    val icon: String = "∑",
    val items: List<HandbookItemDto> = emptyList()
)

@Serializable
data class HandbookItemDto(
    val q: String,
    val a: String
)

@Immutable
@Serializable
data class AutoAnsSpecDto(
    val label: String = "",
    val valNum: Double? = null,
    val `val`: Double = 0.0,
    val unit: String = "",
    val tol: Double = 0.03,
    val sigfig: Int? = null,
    val absTol: Double? = null
)

@Immutable
@Serializable
data class QuestionSubParsed(
    val text: String,
    val ans: String = ""
)

@Serializable
data class QuestionRawDto(
    val id: String,
    val type: String,
    val k: List<String> = emptyList(),
    val d: Int = 2,
    val src: String = "",
    val stem: String = "",
    val opts: List<String> = emptyList(),
    val ans: String = "",
    val exp: String = "",
    val real: Boolean = false,
    val mock: Boolean = false,
    val needsFig: Boolean = false,
    val sourceBucket: String = "real",
    val figAsset: String? = null,
    val figSvg: String? = null,
    val subs: List<JsonElement> = emptyList(),
    val autoAns: List<AutoAnsSpecDto> = emptyList()
) {
    fun parsedSubs(): List<QuestionSubParsed> = subs.mapNotNull { el ->
        when (el) {
            is JsonPrimitive -> el.contentOrNull?.let { QuestionSubParsed(text = it) }
            is JsonObject -> {
                val t = el["t"]?.jsonPrimitive?.contentOrNull ?: ""
                val a = el["ans"]?.jsonPrimitive?.contentOrNull ?: ""
                if (t.isNotEmpty() || a.isNotEmpty()) QuestionSubParsed(t, a) else null
            }
            else -> null
        }
    }
}

@Serializable
data class FlawStepDto(
    val text: String,
    val flawed: Boolean = false,
    val reason: String = "",
    val fix: String = ""
)

@Serializable
data class FlawDto(
    val id: String,
    val kp: String = "",
    val title: String,
    val stem: String,
    val steps: List<FlawStepDto> = emptyList()
)

// =========================================================================
// Room Database Entities
// =========================================================================

@Immutable
@Entity(tableName = "books")
data class BookEntity(
    @PrimaryKey val id: String,
    val sortOrder: Int,
    val shortTitle: String,
    val fullTitle: String,
    val accentHex: String,
    val unitsJson: String
)

@Immutable
@Entity(
    tableName = "knowledge_points",
    indices = [Index("bookId"), Index("unitId")]
)
data class KnowledgePointEntity(
    @PrimaryKey val id: String,
    val bookId: String,
    val bookShort: String,
    val unitId: String,
    val unitTitle: String,
    val sectionId: String,
    val sectionTitle: String,
    val title: String,
    val frequency: Int,
    val pointsJson: String,
    val pfJson: String,
    val diagramSvg: String?,
    val searchText: String
)

@Immutable
@Entity(
    tableName = "questions",
    indices = [Index("type"), Index("sourceBucket"), Index("difficulty")]
)
data class QuestionEntity(
    @PrimaryKey val id: String,
    val type: String,
    val kpsCsv: String,
    val difficulty: Int,
    val source: String,
    val sourceBucket: String,
    val isReal: Boolean,
    val isMock: Boolean,
    val needsFig: Boolean,
    val stem: String,
    val optsJson: String,
    val answer: String,
    val explanation: String,
    val figAsset: String?,
    val figSvg: String?,
    val subsJson: String,
    val autoAnsJson: String,
    val searchText: String
)

@Fts4(contentEntity = QuestionEntity::class)
@Entity(tableName = "questions_fts")
data class QuestionFtsEntity(
    val stem: String,
    val source: String,
    val explanation: String,
    val searchText: String
)

@Immutable
@Entity(tableName = "formulas", indices = [Index("category"), Index("kpId")])
data class FormulaEntity(
    @PrimaryKey val id: String,
    val category: String,
    val name: String,
    val expression: String,
    val condition: String,
    val kpId: String
)

@Immutable
@Entity(tableName = "experiments", indices = [Index("category")])
data class ExperimentEntity(
    @PrimaryKey val id: String,
    val title: String,
    val category: String,
    val kpsCsv: String,
    val payloadJson: String
)

@Immutable
@Entity(tableName = "handbooks")
data class HandbookEntity(
    @PrimaryKey val id: String,
    val title: String,
    val description: String,
    val icon: String,
    val itemsJson: String
)

@Immutable
@Entity(tableName = "attempts", indices = [Index("questionId"), Index("timestamp")])
data class AttemptEntity(
    @PrimaryKey val id: String,
    val questionId: String,
    val kpsCsv: String,
    val scoreRate: Double,
    val durationMs: Long,
    val confidence: String = "",
    val hintLevel: Int = 0,
    val cause: String = "",
    val picked: String = "",
    val timestamp: Long
)

@Immutable
@Entity(tableName = "reviews", indices = [Index("questionId"), Index("dueAt")])
data class ReviewEntity(
    @PrimaryKey val key: String, // "$questionId::$subId"
    val questionId: String,
    val subId: String = "0",
    val stage: Int = 0,
    val cause: String = "",
    val dueAt: Long,
    val lastAt: Long,
    val mastered: Boolean = false
)

@Entity(tableName = "notes")
data class NoteEntity(
    @PrimaryKey val questionId: String,
    val content: String,
    val updatedAt: Long
)

@Entity(tableName = "bookmarks")
data class BookmarkEntity(
    @PrimaryKey val questionId: String,
    val createdAt: Long
)

@Entity(tableName = "weak_kps")
data class WeakKpEntity(
    @PrimaryKey val kpId: String,
    val markedAt: Long
)

@Immutable
@Entity(tableName = "plan_days", indices = [Index("date")])
data class PlanDayEntity(
    @PrimaryKey val id: String,
    val date: String,
    val title: String,
    val note: String,
    val targetCount: Int,
    val mode: String,
    val kpId: String,
    val done: Boolean
)

@Entity(tableName = "photo_mistakes", indices = [Index("createdAt")])
data class PhotoMistakeEntity(
    @PrimaryKey val id: String,
    val title: String,
    val imagePath: String,
    val ocrText: String,
    val aiAnalysis: String,
    val kpId: String,
    val createdAt: Long
)

@Entity(tableName = "ai_threads", indices = [Index("updatedAt")])
data class AiThreadEntity(
    @PrimaryKey val threadKey: String,
    val title: String,
    val messagesJson: String,
    val updatedAt: Long
)

@Entity(tableName = "ai_reports", indices = [Index("createdAt")])
data class AiReportEntity(
    @PrimaryKey val id: String,
    val summaryText: String,
    val snapshotJson: String,
    val createdAt: Long
)

@Entity(tableName = "lab_progress")
data class LabProgressEntity(
    @PrimaryKey val key: String, // e.g. "concept:gm_vt", "circuit:c1", "fbd:f1"
    val kind: String,
    val score: Double,
    val payloadJson: String,
    val updatedAt: Long
)
