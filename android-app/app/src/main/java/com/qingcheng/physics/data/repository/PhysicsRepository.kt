package com.qingcheng.physics.data.repository

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.runtime.Immutable
import com.qingcheng.physics.data.local.AppDatabase
import com.qingcheng.physics.data.local.AssetRepository
import com.qingcheng.physics.data.local.UserPreferencesRepository
import com.qingcheng.physics.data.model.*
import com.qingcheng.physics.domain.engine.KpMasteryStat
import com.qingcheng.physics.domain.engine.MasteryEngine
import com.qingcheng.physics.domain.engine.MasteryReport
import com.qingcheng.physics.domain.engine.ReviewSummary
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import com.qingcheng.physics.system.PhysWidgetProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.UUID

@Immutable
data class CatalogIndex(
    val ready: Boolean = false,
    val books: List<BookEntity> = emptyList(),
    val kps: List<KnowledgePointEntity> = emptyList(),
    val kpMap: Map<String, KnowledgePointEntity> = emptyMap(),
    val kpNameMap: Map<String, String> = emptyMap(),
    val bookOfKp: Map<String, String> = emptyMap(),
    val questions: List<QuestionEntity> = emptyList(),
    val questionMap: Map<String, QuestionEntity> = emptyMap(),
    val questionKpSets: Map<String, Set<String>> = emptyMap(),
    val formulas: List<FormulaEntity> = emptyList(),
    val experiments: List<ExperimentEntity> = emptyList(),
    val handbooks: List<HandbookEntity> = emptyList()
)

@Immutable
data class ProgressSnapshotA(
    val attempts: List<AttemptEntity> = emptyList(),
    val reviews: List<ReviewEntity> = emptyList(),
    val notes: List<NoteEntity> = emptyList(),
    val bookmarkIds: Set<String> = emptySet(),
    val weakKpIds: Set<String> = emptySet()
)

@Immutable
data class ProgressSnapshotB(
    val planDays: List<PlanDayEntity> = emptyList(),
    val photoMistakes: List<PhotoMistakeEntity> = emptyList(),
    val aiThreads: List<AiThreadEntity> = emptyList(),
    val aiReports: List<AiReportEntity> = emptyList(),
    val labProgress: List<LabProgressEntity> = emptyList()
)

@Immutable
data class DashboardAnalytics(
    val mastery: MasteryReport = MasteryReport(0, 0, 0, 0, emptyList(), emptyMap(), emptyMap(), null, null),
    val reviewSummary: ReviewSummary = ReviewSummary(emptyList(), emptyList(), emptyList(), 0, 0, 0, 0, emptyList())
)

@Immutable
data class SearchResultBundle(
    val query: String = "",
    val kps: List<KnowledgePointEntity> = emptyList(),
    val formulas: List<FormulaEntity> = emptyList(),
    val experiments: List<ExperimentEntity> = emptyList(),
    val questions: List<QuestionEntity> = emptyList()
)

private data class WidgetSyncSignature(
    val dueCount: Int,
    val todayCount: Int,
    val dailyGoal: Int,
    val streakDays: Int,
    val firstDueQid: String
)

/**
 * Single Source of Truth repository separating Room + Asset indexing + background analytics
 * computation (`Dispatchers.Default`) from Compose UI presentation logic.
 */
class PhysicsRepository(
    private val appContext: Context,
    private val db: AppDatabase,
    private val prefs: UserPreferencesRepository,
    val assets: AssetRepository
) {
    private val curriculumDao = db.curriculumDao()
    private val progressDao = db.progressDao()

    private val _catalog = MutableStateFlow(CatalogIndex())
    val catalogFlow: StateFlow<CatalogIndex> = _catalog.asStateFlow()

    val progressAFlow: Flow<ProgressSnapshotA> = combine(
        progressDao.observeAttempts(),
        progressDao.observeReviews(),
        progressDao.observeNotes(),
        progressDao.observeBookmarkIds(),
        progressDao.observeWeakKpIds()
    ) { a, r, n, bk, wk ->
        ProgressSnapshotA(a, r, n, bk.toSet(), wk.toSet())
    }.distinctUntilChanged()

    val progressBFlow: Flow<ProgressSnapshotB> = combine(
        progressDao.observePlanDays(),
        progressDao.observePhotoMistakes(),
        progressDao.observeAiThreads(),
        progressDao.observeAiReports(),
        progressDao.observeLabProgress()
    ) { pd, pm, at, ar, lp ->
        ProgressSnapshotB(pd, pm, at, ar, lp)
    }.distinctUntilChanged()

    /**
     * Heavy analytical calculations run strictly off Main Thread via `Dispatchers.Default`,
     * and only re-run when curriculum KPs, attempts, reviews, or weak KPs genuinely change.
     */
    val analyticsFlow: Flow<DashboardAnalytics> = combine(
        catalogFlow.map { it.kps }.distinctUntilChanged(),
        progressAFlow
    ) { kps, pA ->
        val mastery = MasteryEngine.compute(kps, pA.attempts, pA.weakKpIds)
        val revSum = SpacedRepetitionEngine.summarize(pA.attempts, pA.reviews)
        DashboardAnalytics(mastery, revSum)
    }
        .distinctUntilChanged()
        .flowOn(Dispatchers.Default)

    @Volatile
    private var lastWidgetSignature: WidgetSyncSignature? = null

    suspend fun initializeCatalog() = withContext(Dispatchers.IO) {
        assets.ensureSeeded()
        val books = curriculumDao.getAllBooks()
        val kps = curriculumDao.getAllKps()
        val questions = curriculumDao.getAllQuestions()
        val formulas = curriculumDao.getAllFormulas()
        val experiments = curriculumDao.getAllExperiments()
        val handbooks = curriculumDao.getAllHandbooks()

        val kpMap = kps.associateBy { it.id }
        val kpNameMap = kps.associate { it.id to it.title }
        val bookOfKp = kps.associate { it.id to it.bookId }
        val qMap = questions.associateBy { it.id }
        val qKpSets = questions.associate { q ->
            q.id to q.kpsCsv.split(",").asSequence().filter { it.isNotBlank() }.toSet()
        }

        flushNotificationQuickAnswers(qMap)

        _catalog.value = CatalogIndex(
            ready = true,
            books = books,
            kps = kps,
            kpMap = kpMap,
            kpNameMap = kpNameMap,
            bookOfKp = bookOfKp,
            questions = questions,
            questionMap = qMap,
            questionKpSets = qKpSets,
            formulas = formulas,
            experiments = experiments,
            handbooks = handbooks
        )
    }

    fun syncWidgetIfChanged(
        dueCount: Int,
        todayCount: Int,
        dailyGoal: Int,
        streakDays: Int,
        firstDueQuestion: QuestionEntity?
    ) {
        val sig = WidgetSyncSignature(
            dueCount = dueCount,
            todayCount = todayCount,
            dailyGoal = dailyGoal,
            streakDays = streakDays,
            firstDueQid = firstDueQuestion?.id.orEmpty()
        )
        if (sig == lastWidgetSignature) return
        lastWidgetSignature = sig

        prefs.syncWidgetMeta(
            due = dueCount,
            today = todayCount,
            goal = dailyGoal,
            streak = streakDays
        )
        val sp = appContext.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
        val dueJson = if (firstDueQuestion != null) {
            JSONObject().put("id", firstDueQuestion.id).put("stem", firstDueQuestion.stem.take(120)).toString()
        } else ""
        sp.edit().putString("dueQuestionJson", dueJson).apply()
        PhysWidgetProvider.updateAll(appContext)
    }

    private suspend fun flushNotificationQuickAnswers(allQ: Map<String, QuestionEntity>) {
        val sp = appContext.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
        val raw = sp.getString("quickAnswersJson", "[]") ?: "[]"
        val arr = runCatching { JSONArray(raw) }.getOrNull() ?: return
        if (arr.length() == 0) return

        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val qid = obj.optString("qid", "")
            val text = obj.optString("text", "")
            val ts = obj.optLong("ts", System.currentTimeMillis())
            if (qid.isBlank()) continue
            val existingNote = progressDao.getAllNotes().find { it.questionId == qid }?.content.orEmpty()
            val mergedNote = if (existingNote.isBlank()) "【通知快记】$text" else "$existingNote\n【通知快记】$text"
            progressDao.upsertNote(NoteEntity(qid, mergedNote.take(1000), ts))
            val existingRev = progressDao.getReview("$qid::0")
            val updated = SpacedRepetitionEngine.nextReview(
                existing = existingRev,
                questionId = qid,
                correct = true,
                cause = "",
                confidence = "normal",
                hintLevel = 0,
                intervals = assets.intervals,
                now = ts
            )
            if (updated != null) progressDao.upsertReview(updated)
            val q = allQ[qid]
            if (q != null) {
                progressDao.upsertAttempt(
                    AttemptEntity(
                        id = "noti_${ts}_$i",
                        questionId = qid,
                        kpsCsv = q.kpsCsv,
                        scoreRate = 1.0,
                        durationMs = 15_000L,
                        confidence = "normal",
                        picked = text.take(48),
                        timestamp = ts
                    )
                )
            }
        }
        sp.edit().putString("quickAnswersJson", "[]").apply()
    }

    suspend fun searchCatalogAndQuestions(rawQuery: String): SearchResultBundle = withContext(Dispatchers.Default) {
        val q = rawQuery.trim()
        if (q.isEmpty()) return@withContext SearchResultBundle()
        val idx = _catalog.value

        val kps = idx.kps.asSequence().filter {
            it.title.contains(q, ignoreCase = true) ||
                it.searchText.contains(q, ignoreCase = true) ||
                it.id.equals(q, ignoreCase = true)
        }.take(16).toList()

        val formulas = idx.formulas.asSequence().filter {
            it.name.contains(q, ignoreCase = true) ||
                it.expression.contains(q, ignoreCase = true) ||
                it.condition.contains(q, ignoreCase = true)
        }.take(12).toList()

        val exps = idx.experiments.asSequence().filter {
            it.title.contains(q, ignoreCase = true) ||
                it.payloadJson.contains(q, ignoreCase = true)
        }.take(10).toList()

        val qs = withContext(Dispatchers.IO) {
            val safeFts = q.replace(Regex("[^\\p{L}\\p{N}\\s]"), " ").trim()
            val ftsHits = if (safeFts.length >= 2 && safeFts.none { it.code > 127 }) {
                runCatching { curriculumDao.searchQuestionsFts("$safeFts*", 40) }.getOrDefault(emptyList())
            } else emptyList()
            if (ftsHits.isNotEmpty()) {
                ftsHits.filter { !it.needsFig }
            } else {
                curriculumDao.searchQuestionsLike(q, 40).filter { !it.needsFig }
            }
        }
        SearchResultBundle(q, kps, formulas, exps, qs)
    }

    suspend fun recordAttemptAndReview(
        question: QuestionEntity,
        picked: String,
        scoreRate: Double,
        durationMs: Long,
        confidence: String,
        hintLevel: Int,
        cause: String,
        timestamp: Long = System.currentTimeMillis()
    ) = withContext(Dispatchers.IO) {
        progressDao.upsertAttempt(
            AttemptEntity(
                id = "att_${timestamp}_${UUID.randomUUID().toString().take(6)}",
                questionId = question.id,
                kpsCsv = question.kpsCsv,
                scoreRate = scoreRate,
                durationMs = durationMs,
                confidence = confidence,
                hintLevel = hintLevel,
                cause = cause,
                picked = picked.take(64),
                timestamp = timestamp
            )
        )
        val existingRev = progressDao.getReview("${question.id}::0")
        val nextRev = SpacedRepetitionEngine.nextReview(
            existing = existingRev,
            questionId = question.id,
            correct = scoreRate >= 0.8,
            cause = cause,
            confidence = confidence,
            hintLevel = hintLevel,
            intervals = assets.intervals,
            now = timestamp
        )
        if (nextRev != null) progressDao.upsertReview(nextRev)
        // Automatically mark linked 7-day plan day as completed based on real submission
        val qKps = question.kpsCsv.split(",").filter { it.isNotBlank() }.toSet()
        if (qKps.isNotEmpty()) {
            val planDays = progressDao.getAllPlanDays()
            val matching = planDays.filter { !it.done && it.kpId in qKps }
            matching.forEach { d ->
                val cleanNote = if (d.note.contains("已实际完成")) d.note else "${d.note} · 已实际完成"
                progressDao.upsertPlanDay(d.copy(done = true, note = cleanNote.take(200)))
            }
        }
    }

    /**
     * Historical misgrade correction entry (T01): preserves original attempt & notes,
     * marks the attempt as voided and removes the question from active due reviews.
     */
    suspend fun voidQuestionHistory(questionId: String) = withContext(Dispatchers.IO) {
        val attempts = progressDao.getAllAttempts().filter { it.questionId == questionId }
        if (attempts.isNotEmpty()) {
            progressDao.upsertAttempts(
                attempts.map {
                    it.copy(
                        confidence = MasteryEngine.VOIDED_CONFIDENCE,
                        cause = MasteryEngine.VOIDED_CAUSE
                    )
                }
            )
        }
        val rev = progressDao.getReview("$questionId::0")
        if (rev != null) {
            progressDao.upsertReview(
                rev.copy(
                    cause = MasteryEngine.VOIDED_CAUSE,
                    mastered = true
                )
            )
        }
    }

    suspend fun updateReviewCause(questionId: String, cause: String) = withContext(Dispatchers.IO) {
        val rev = progressDao.getReview("$questionId::0")
        if (rev != null) progressDao.upsertReview(rev.copy(cause = cause.ifBlank { SpacedRepetitionEngine.DEFAULT_CAUSE }))
    }

    suspend fun setBookmark(qid: String, bookmarked: Boolean) = withContext(Dispatchers.IO) {
        if (bookmarked) progressDao.insertBookmark(BookmarkEntity(qid, System.currentTimeMillis()))
        else progressDao.deleteBookmark(qid)
    }

    suspend fun saveNote(qid: String, content: String) = withContext(Dispatchers.IO) {
        val clean = content.trim()
        if (clean.isEmpty()) progressDao.deleteNote(qid)
        else progressDao.upsertNote(NoteEntity(qid, clean.take(1000), System.currentTimeMillis()))
    }

    suspend fun setWeakKp(kpId: String, weak: Boolean) = withContext(Dispatchers.IO) {
        if (weak) progressDao.insertWeakKp(WeakKpEntity(kpId, System.currentTimeMillis()))
        else progressDao.deleteWeakKp(kpId)
    }

    suspend fun recordLabProgress(kind: String, id: String, score: Double, payloadJson: String) =
        withContext(Dispatchers.IO) {
            progressDao.upsertLabProgress(
                LabProgressEntity(
                    key = "$kind:$id",
                    kind = kind,
                    score = score,
                    payloadJson = payloadJson,
                    updatedAt = System.currentTimeMillis()
                )
            )
            if (kind == "note" && id.isNotBlank()) {
                val obj = runCatching { JSONObject(payloadJson) }.getOrNull()
                val text = obj?.optString("text", "") ?: payloadJson
                if (text.isNotBlank()) {
                    progressDao.upsertNote(NoteEntity(id, text.take(1000), System.currentTimeMillis()))
                }
            }
        }

    suspend fun generateAdaptive7DayPlan(mastery: MasteryReport, kps: List<KnowledgePointEntity>) =
        withContext(Dispatchers.IO) {
            val gaps = mastery.gapList.take(7)
            val fallbackKps = kps.sortedByDescending { it.frequency }.take(7)
            val targets = if (gaps.isNotEmpty()) gaps else fallbackKps.map {
                KpMasteryStat(it.id, it.title, it.bookId, it.bookShort, it.frequency, 50, 0, "new")
            }
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            val cal = Calendar.getInstance()
            val days = targets.mapIndexed { idx, stat ->
                val date = fmt.format(cal.time)
                cal.add(Calendar.DAY_OF_YEAR, 1)
                PlanDayEntity(
                    id = "plan_d$idx",
                    date = date,
                    title = "攻克「${stat.title}」",
                    note = "${stat.bookShort} · 高频 ${stat.frequency} · 目标精练 8 题 + 错题复盘",
                    targetCount = 8,
                    mode = "kp",
                    kpId = stat.kpId,
                    done = false
                )
            }
            progressDao.clearPlanDays()
            progressDao.upsertPlanDays(days)
        }

    suspend fun replacePlanDays(days: List<PlanDayEntity>) = withContext(Dispatchers.IO) {
        progressDao.clearPlanDays()
        if (days.isNotEmpty()) {
            progressDao.upsertPlanDays(days)
        }
    }

    suspend fun togglePlanDay(day: PlanDayEntity) = withContext(Dispatchers.IO) {
        val nextDone = !day.done
        val baseNote = day.note
            .replace(" · 已线下学过", "")
            .replace(" · 已实际完成", "")
        val nextNote = if (nextDone) "$baseNote · 已线下学过" else baseNote
        progressDao.upsertPlanDay(day.copy(done = nextDone, note = nextNote.take(200)))
    }

    suspend fun archivePhotoMistake(
        title: String,
        bitmap: Bitmap,
        ocrText: String,
        aiAnalysis: String,
        kpId: String,
        addToReview: Boolean = false,
        reviewDueAt: Long? = null,
        existingId: String? = null
    ): String = withContext(Dispatchers.IO) {
        val dir = File(appContext.filesDir, "photo_mistakes").apply { if (!exists()) mkdirs() }
        val ts = System.currentTimeMillis()
        val id = existingId?.takeIf { it.isNotBlank() } ?: "pm_$ts"
        val file = File(dir, "scan_$ts.jpg")
        FileOutputStream(file).use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out)
        }
        progressDao.upsertPhotoMistake(
            PhotoMistakeEntity(
                id = id,
                title = title.ifBlank { "拍照错题归档" }.take(60),
                imagePath = file.absolutePath,
                ocrText = ocrText.take(2000),
                aiAnalysis = aiAnalysis.take(6000),
                kpId = kpId,
                createdAt = ts
            )
        )
        if (addToReview) {
            val due = reviewDueAt ?: (ts + SpacedRepetitionEngine.DAY_MS)
            prefs.setPhotoReviewSchedule(id, dueAt = due, stage = 0)
        } else if (existingId == null) {
            prefs.removePhotoReviewSchedule(id)
        }
        id
    }

    suspend fun setPhotoMistakeQueued(id: String, queued: Boolean, dueAt: Long? = null) = withContext(Dispatchers.IO) {
        if (queued) {
            val due = dueAt ?: (System.currentTimeMillis() + SpacedRepetitionEngine.DAY_MS)
            prefs.setPhotoReviewSchedule(id, dueAt = due, stage = 0)
        } else {
            prefs.removePhotoReviewSchedule(id)
        }
    }

    suspend fun schedulePhotoMistakeReview(id: String, dueAt: Long, stage: Int = 0) = withContext(Dispatchers.IO) {
        prefs.setPhotoReviewSchedule(id, dueAt = dueAt, stage = stage)
    }

    suspend fun advancePhotoMistakeReview(id: String) = withContext(Dispatchers.IO) {
        val curMap = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
            .parseReviewSchedule(prefs.getPhotoReviewStateJson())
        val next = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
            .advanceSchedule(curMap[id], intervals = assets.intervals)
        prefs.setPhotoReviewSchedule(id, dueAt = next.dueAt, stage = next.stage)
    }

    suspend fun deletePhotoMistake(item: PhotoMistakeEntity) = withContext(Dispatchers.IO) {
        runCatching { File(item.imagePath).delete() }
        prefs.removePhotoReviewSchedule(item.id)
        progressDao.deletePhotoMistake(item.id)
    }

    suspend fun getAiThread(threadKey: String): AiThreadEntity? = withContext(Dispatchers.IO) {
        progressDao.getAiThread(threadKey)
    }

    suspend fun upsertAiThread(item: AiThreadEntity) = withContext(Dispatchers.IO) {
        progressDao.upsertAiThread(item)
    }

    suspend fun deleteAiThread(threadKey: String) = withContext(Dispatchers.IO) {
        progressDao.deleteAiThread(threadKey)
    }

    suspend fun insertAiReport(item: AiReportEntity) = withContext(Dispatchers.IO) {
        progressDao.insertAiReport(item)
    }

    suspend fun deleteAiReport(id: String) = withContext(Dispatchers.IO) {
        progressDao.deleteAiReport(id)
    }
}
