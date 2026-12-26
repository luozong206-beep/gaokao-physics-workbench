package com.qingcheng.physics.ui

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import com.qingcheng.physics.domain.vision.VisionPipelineStatus
import androidx.compose.runtime.Immutable
import androidx.core.content.FileProvider
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.qingcheng.physics.AppContainer
import com.qingcheng.physics.DeepLinkLaunch
import com.qingcheng.physics.data.backup.BackupStatsSummary
import com.qingcheng.physics.data.local.UserSettings
import com.qingcheng.physics.data.model.*
import com.qingcheng.physics.data.network.AiMessage
import com.qingcheng.physics.data.network.OkHttpAiClient
import com.qingcheng.physics.data.repository.*
import com.qingcheng.physics.domain.engine.*
import com.qingcheng.physics.domain.hardware.ScanImageProcessor
import com.qingcheng.physics.system.ReminderReceiver
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Immutable
data class CurriculumSnapshot(
    val books: List<BookEntity> = emptyList(),
    val kps: List<KnowledgePointEntity> = emptyList(),
    val formulas: List<FormulaEntity> = emptyList(),
    val experiments: List<ExperimentEntity> = emptyList(),
    val handbooks: List<HandbookEntity> = emptyList()
)

@Immutable
data class ThemeVisualConfig(
    val themeMode: String = "auto",
    val highContrast: Boolean = false,
    val fontScale: Float = 1.0f
)

@Immutable
data class UiState(
    val ready: Boolean = false,
    val settings: UserSettings = UserSettings(),
    val curriculum: CurriculumSnapshot = CurriculumSnapshot(),
    val questions: List<QuestionEntity> = emptyList(),
    val questionMap: Map<String, QuestionEntity> = emptyMap(),
    val questionKpSets: Map<String, Set<String>> = emptyMap(),
    val kpMap: Map<String, KnowledgePointEntity> = emptyMap(),
    val kpNameMap: Map<String, String> = emptyMap(),
    val bookOfKp: Map<String, String> = emptyMap(),
    val progressA: ProgressSnapshotA = ProgressSnapshotA(),
    val progressB: ProgressSnapshotB = ProgressSnapshotB(),
    val mastery: MasteryReport = MasteryReport(0, 0, 0, 0, emptyList(), emptyMap(), emptyMap(), null, null),
    val reviewSummary: ReviewSummary = ReviewSummary(emptyList(), emptyList(), emptyList(), 0, 0, 0, 0, emptyList())
)

/**
 * Clean Unidirectional Data Flow (UDF) ViewModel:
 * - Static & analytical state in `uiState` (zero updates on timer ticks, search input, or snackbar events)
 * - Isolated `sessionState` for 1s countdown & active question answers
 * - Debounced `searchResults` via FlowPreview operators
 * - Buffered Channel `toastEvents` for single-shot Snackbar alerts
 */
@OptIn(FlowPreview::class, ExperimentalCoroutinesApi::class)
class AppViewModel(val container: AppContainer) : ViewModel() {

    private val appContext = container.appContext
    private val repo = container.repository
    private val json = container.assets.json

    private val toastChannel = Channel<String>(Channel.BUFFERED)
    val toastEvents: SharedFlow<String> = toastChannel
        .receiveAsFlow()
        .shareIn(viewModelScope, SharingStarted.Eagerly, replay = 0)

    private val sessionCoordinator = PracticeSessionCoordinator(
        scope = viewModelScope,
        onTimerExpired = { finishSession(fromTimeout = true) },
        onAutoPersistDraft = { json ->
            viewModelScope.launch {
                container.preferences.saveUnfinishedSession(json)
            }
        }
    )
    val sessionState: StateFlow<PracticeSessionState> = sessionCoordinator.sessionState

    private val searchQueryFlow = MutableStateFlow("")
    val searchResults: StateFlow<SearchResultBundle> = searchQueryFlow
        .debounce(140L)
        .map { it.trim() }
        .distinctUntilChanged()
        .flatMapLatest { q -> flow { emit(repo.searchCatalogAndQuestions(q)) } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000L), SearchResultBundle())

    private val _aiBusy = MutableStateFlow(false)
    val aiBusy: StateFlow<Boolean> = _aiBusy.asStateFlow()

    val visionStatus: StateFlow<VisionPipelineStatus> = container.visionManager.status

    val themeConfig: StateFlow<ThemeVisualConfig> = container.preferences.settingsFlow
        .map { ThemeVisualConfig(it.themeMode, it.highContrast, it.fontScale) }
        .distinctUntilChanged()
        .stateIn(viewModelScope, SharingStarted.Eagerly, ThemeVisualConfig())

    val uiState: StateFlow<UiState> = combine(
        repo.catalogFlow,
        container.preferences.settingsFlow,
        repo.progressAFlow,
        repo.progressBFlow,
        repo.analyticsFlow
    ) { catalog, settings, pA, pB, analytics ->
        UiState(
            ready = catalog.ready,
            settings = settings,
            curriculum = CurriculumSnapshot(
                books = catalog.books,
                kps = catalog.kps,
                formulas = catalog.formulas,
                experiments = catalog.experiments,
                handbooks = catalog.handbooks
            ),
            questions = catalog.questions,
            questionMap = catalog.questionMap,
            questionKpSets = catalog.questionKpSets,
            kpMap = catalog.kpMap,
            kpNameMap = catalog.kpNameMap,
            bookOfKp = catalog.bookOfKp,
            progressA = pA,
            progressB = pB,
            mastery = analytics.mastery,
            reviewSummary = analytics.reviewSummary
        )
    }.stateIn(viewModelScope, SharingStarted.Eagerly, UiState())

    init {
        viewModelScope.launch {
            repo.initializeCatalog()
        }

        // Only updates widget SharedPrefs + Binder IPC when summary metrics actually change
        viewModelScope.launch {
            uiState.collect { st ->
                if (st.ready) {
                    val firstDueId = st.reviewSummary.dueReviews.firstOrNull()?.questionId
                    repo.syncWidgetIfChanged(
                        dueCount = st.reviewSummary.dueReviews.size,
                        todayCount = st.reviewSummary.todayCount,
                        dailyGoal = st.settings.dailyGoal,
                        streakDays = st.reviewSummary.streakDays,
                        firstDueQuestion = firstDueId?.let { st.questionMap[it] }
                    )
                }
            }
        }
    }

    fun showToast(msg: String) {
        toastChannel.trySend(msg)
    }

    fun performSearch(rawQuery: String) {
        searchQueryFlow.value = rawQuery
    }

    fun handleDeepLink(link: DeepLinkLaunch) {
        val st = uiState.value
        if (link.questionId != null) {
            val q = st.questionMap[link.questionId]
            if (q != null) {
                startSession(title = "通知直达错题 · ${q.id}", questions = listOf(q), mode = "due")
                return
            }
        }
        if (link.startDueReview) {
            startDueReviewSession()
        }
    }

    // -------------------------------------------------------------------------
    // Practice Session Commands (delegated to PracticeSessionCoordinator)
    // -------------------------------------------------------------------------
    fun startSession(
        title: String,
        questions: List<QuestionEntity>,
        mode: String = "normal",
        timedMinutes: Int? = null,
        planDayId: String? = null,
        allowQuarantined: Boolean = false
    ) {
        val playable = if (allowQuarantined) questions.filter { !it.needsFig }
        else QuestionQualityGuard.filterPlayable(questions)
        if (playable.isEmpty()) {
            showToast("暂无匹配的可用题目（已过滤缺图与争议待审题）")
            return
        }
        sessionCoordinator.start(title, playable, mode, timedMinutes, planDayId)
    }

    fun startStarterSession(limit: Int = 5) {
        val st = uiState.value
        val qs = QuestionQueueEngine.buildStarterQueue(
            limit = limit,
            allQuestions = st.questions,
            focusBookIds = st.settings.focusBookIds,
            bookOfKp = st.bookOfKp
        )
        if (qs.isEmpty()) {
            showToast("暂无可用的基础入门题")
            return
        }
        startSession("基础入门定位 (${qs.size}题)", qs, mode = "starter")
    }

    fun startDueReviewSession(limit: Int? = null) {
        val st = uiState.value
        val independentlyPassed = st.progressA.attempts
            .filter { it.confidence != MasteryEngine.VOIDED_CONFIDENCE && it.scoreRate >= 0.8 && it.hintLevel == 0 && it.confidence != "guess" }
            .map { it.questionId }
            .toSet()
        val paired = QuestionQueueEngine.buildDueReviewWithTransfer(
            dueReviews = st.reviewSummary.dueReviews,
            questionMap = st.questionMap,
            allQuestions = st.questions,
            independentlyPassedQids = independentlyPassed,
            limit = limit
        )
        if (paired.isEmpty()) {
            showToast("当前没有到期的待复习错题")
            return
        }
        val lockedQids = paired.filter { it.lockHints }.map { it.question.id }.toSet()
        val transferMap = paired.mapNotNull { item ->
            item.sourceQid?.let { src -> item.question.id to src }
        }.toMap()
        val transferCnt = transferMap.size
        val title = if (transferCnt > 0) "到期独立复测 (${paired.size}题，含${transferCnt}新题)" else "到期独立复测 (${paired.size}题)"
        sessionCoordinator.start(
            title = title,
            questions = paired.map { it.question },
            mode = "due",
            lockedHintQids = lockedQids,
            transferSourceByQid = transferMap
        )
    }

    /**
     * T09/T12: Opens a variant/transfer question as a child session while preserving
     * the parent paper, answers, drafts, and timer on stack.
     */
    fun openVariantOrTransferQuestion(qid: String, lockHints: Boolean = true, sourceQid: String? = null) {
        val st = uiState.value
        val q = st.questionMap[qid]
        if (q == null) {
            showToast("未找到题目 $qid")
            return
        }
        val transferMap = if (sourceQid != null) mapOf(q.id to sourceQid) else emptyMap()
        sessionCoordinator.pushChildSession(
            title = "迁移验证 · ${q.id}",
            questions = listOf(q),
            mode = "due",
            lockedHintQids = if (lockHints) setOf(q.id) else emptySet(),
            transferSourceByQid = transferMap
        )
    }

    fun openUnseenTransferFor(sourceQ: QuestionEntity) {
        val st = uiState.value
        val attempted = st.progressA.attempts
            .filter { it.confidence != MasteryEngine.VOIDED_CONFIDENCE }
            .map { it.questionId }
            .toSet()
        val curatedId = QuestionQualityGuard.getCuratedHint(sourceQ.id)?.transferQid
        val cand = curatedId?.let { st.questionMap[it] }
            ?.takeIf { !it.needsFig && !QuestionQualityGuard.isQuarantined(it.id) }
            ?: QuestionQueueEngine.similarQuestions(sourceQ, st.questions, limit = 10)
                .firstOrNull { !attempted.contains(it.id) }
            ?: QuestionQueueEngine.similarQuestions(sourceQ, st.questions, limit = 1).firstOrNull()
        if (cand == null) {
            showToast("暂未找到同考点新题")
            return
        }
        openVariantOrTransferQuestion(cand.id, lockHints = true, sourceQid = sourceQ.id)
    }

    fun startPlanDaySession(day: PlanDayEntity) {
        val st = uiState.value
        val qs = if (day.kpId.isNotBlank()) {
            QuestionQualityGuard.filterPlayable(st.questions)
                .filter { q -> st.questionKpSets[q.id]?.contains(day.kpId) == true }
                .sortedWith(compareBy<QuestionEntity> { it.difficulty }.thenByDescending { it.isReal })
                .take(day.targetCount.coerceIn(5, 15))
        } else {
            QuestionQueueEngine.buildStarterQueue(day.targetCount.coerceIn(5, 12), st.questions, st.settings.focusBookIds, st.bookOfKp)
        }
        if (qs.isEmpty()) {
            showToast("该计划考点暂无可用题目，请先查看知识点详情")
            return
        }
        startSession("${day.title} (${qs.size}题)", qs, mode = "normal", planDayId = day.id)
    }

    fun startDiagnosticSession() {
        val st = uiState.value
        val qs = QuestionQueueEngine.buildDiagnostic(30, st.questions, st.curriculum.kps)
        startSession("30题全书诊断摸底", qs, mode = "diagnostic", timedMinutes = 45)
    }

    fun startMockExamSession(timed: Boolean = true) {
        val st = uiState.value
        val qs = QuestionQueueEngine.buildMockPaper(14, st.questions)
        if (timed) {
            startSession("14 题限时训练", qs, mode = "mock", timedMinutes = 60)
        } else {
            startSession("14 题不限时练习", qs, mode = "normal", timedMinutes = null)
        }
    }

    fun startAdaptiveSession(count: Int = 10) {
        val st = uiState.value
        val qs = QuestionQueueEngine.buildAdaptive(count, st.questions, st.mastery)
        startSession("薄弱点强化 (${qs.size}题)", qs, mode = "normal")
    }

    fun startSingleQuestion(qid: String) {
        val q = uiState.value.questionMap[qid]
        if (q == null) {
            showToast("未找到题目 $qid")
            return
        }
        if (QuestionQualityGuard.isQuarantined(q.id)) {
            showToast("提示：${q.id} 为教研暂缓争议题，仅作查阅不计入自动评分")
        }
        startSession("专项精练 · ${q.id}", listOf(q), mode = "normal", allowQuarantined = true)
    }

    fun importShareCode(raw: String): String? {
        val decoded = QuestionQueueEngine.decodeShareCode(raw)
            ?: return "口令格式应为有效 PHYSQ1:... 口令"
        if (!decoded.crcValid) {
            return "口令校验和异常，请确认是否完整复制"
        }
        val inspection = QuestionQueueEngine.inspectShareImport(decoded, uiState.value.questionMap)
        if (inspection.playable.isEmpty()) {
            return "未匹配到可用题目（缺题 ${inspection.missingQids.size}，争议暂缓 ${inspection.quarantinedQids.size}）"
        }
        val notes = buildList {
            if (inspection.missingQids.isNotEmpty()) add("缺失 ${inspection.missingQids.joinToString(",")}")
            if (inspection.quarantinedQids.isNotEmpty()) add("暂缓争议 ${inspection.quarantinedQids.joinToString(",")}")
            if (inspection.needsFigQids.isNotEmpty()) add("缺图 ${inspection.needsFigQids.joinToString(",")}")
        }
        val msg = if (notes.isEmpty()) {
            "已核验导入 ${inspection.playable.size} 题（v${decoded.version}，顺序一致）"
        } else {
            "已导入 ${inspection.playable.size} 题（已跳过：${notes.joinToString("；")}）"
        }
        showToast(msg)
        startSession(decoded.title, inspection.playable, mode = "normal")
        return null
    }

    fun selectConfidence(qid: String, confidence: String) = sessionCoordinator.selectConfidence(qid, confidence)
    fun unlockHint(qid: String) = sessionCoordinator.unlockHint(qid)
    fun updateNumericInput(qid: String, subIndex: Int, text: String) = sessionCoordinator.updateNumericInput(qid, subIndex, text)
    fun gradeNumericSub(qid: String, subIndex: Int, spec: AutoAnsSpecDto) = sessionCoordinator.gradeNumericSub(qid, subIndex, spec)
    fun goQuestion(index: Int) = sessionCoordinator.goQuestion(index)

    fun saveUnfinishedAndExit() {
        val serialized = sessionCoordinator.serializeUnfinished()
        viewModelScope.launch {
            if (serialized.isNotBlank()) {
                container.preferences.saveUnfinishedSession(serialized)
                showToast("已保存当前进度，可随时从首页继续")
            }
        }
        sessionCoordinator.exit()
    }

    fun resumeUnfinishedSession(): Boolean {
        val st = uiState.value
        val restored = PracticeSessionCoordinator.deserializeUnfinished(
            st.settings.unfinishedSessionJson,
            st.questionMap
        ) ?: return false
        sessionCoordinator.restore(restored)
        return true
    }

    fun discardUnfinishedSession() {
        viewModelScope.launch { container.preferences.clearUnfinishedSession() }
    }

    fun finishSession(fromTimeout: Boolean = false) {
        val snap = sessionCoordinator.finishAndTakeSnapshotToPersist(timedOut = fromTimeout) ?: return
        if (fromTimeout) {
            showToast("计时结束，已按全卷自动交卷并存档")
        }
        viewModelScope.launch {
            if (!sessionCoordinator.hasPausedParent()) {
                container.preferences.clearUnfinishedSession()
            }
            // Flush timed-training (`mock`) drafted answers atomically ONCE (manual & timeout share this exact path!)
            if (snap.mode == "mock") {
                snap.questions.forEach { q ->
                    val rec = snap.records[q.id]
                    if (rec != null && rec.submitted && !QuestionQualityGuard.isQuarantined(q.id)) {
                        repo.recordAttemptAndReview(
                            question = q,
                            picked = rec.picked,
                            scoreRate = rec.scoreRate,
                            durationMs = rec.durationMs,
                            confidence = rec.confidence,
                            hintLevel = rec.hintLevel,
                            cause = rec.cause
                        )
                    }
                }
            }
        }
    }

    /**
     * Returns true if popped back into a paused parent session (caller must NOT pop NavHost),
     * or false if the whole session closed cleanly.
     */
    fun exitSession(): Boolean {
        val restoredParent = sessionCoordinator.exitOrPopParent()
        return if (restoredParent != null) {
            showToast("已返回原练习卷第 ${restoredParent.currentIndex + 1} 题")
            true
        } else {
            false
        }
    }

    fun selectMockDraftAnswer(q: QuestionEntity, picked: String, scoreRate: Double) {
        sessionCoordinator.selectDraftAnswer(q.id, picked, scoreRate)
    }

    fun voidQuestionHistory(qid: String) {
        viewModelScope.launch {
            repo.voidQuestionHistory(qid)
            showToast("已将 $qid 的历史判分标记为作废并移出待复习队列（保留笔记与记录）")
        }
    }

    fun submitQuestionAnswer(
        q: QuestionEntity,
        picked: String,
        scoreRate: Double,
        cause: String = ""
    ) {
        val updated = sessionCoordinator.markSubmitted(q, picked, scoreRate, cause)
        if (QuestionQualityGuard.isQuarantined(q.id)) {
            showToast("此题为争议暂缓题，不计入自动判分与复习队列")
            return
        }
        viewModelScope.launch {
            repo.recordAttemptAndReview(
                question = q,
                picked = picked,
                scoreRate = updated.scoreRate,
                durationMs = updated.durationMs,
                confidence = updated.confidence,
                hintLevel = updated.hintLevel,
                cause = updated.cause
            )
        }
    }

    fun updateCauseForQuestion(q: QuestionEntity, cause: String) {
        sessionCoordinator.updateCause(q.id, cause)
        viewModelScope.launch { repo.updateReviewCause(q.id, cause) }
    }

    // -------------------------------------------------------------------------
    // Study Progress Mutations
    // -------------------------------------------------------------------------
    fun toggleBookmark(qid: String) {
        viewModelScope.launch {
            val currentlyHas = uiState.value.progressA.bookmarkIds.contains(qid)
            repo.setBookmark(qid, !currentlyHas)
        }
    }

    fun saveNote(qid: String, content: String) {
        viewModelScope.launch { repo.saveNote(qid, content) }
    }

    fun toggleWeakKp(kpId: String) {
        viewModelScope.launch {
            val currentlyWeak = uiState.value.progressA.weakKpIds.contains(kpId)
            repo.setWeakKp(kpId, !currentlyWeak)
        }
    }

    fun recordLabProgress(kind: String, id: String, score: Double, payloadJson: String = "{}") {
        viewModelScope.launch { repo.recordLabProgress(kind, id, score, payloadJson) }
    }

    fun generateAdaptive7DayPlan() {
        val st = uiState.value
        viewModelScope.launch {
            repo.generateAdaptive7DayPlan(st.mastery, st.curriculum.kps)
            showToast("已根据高频薄弱榜生成 7 天冲刺计划")
        }
    }

    fun completeOnboarding(
        stageId: String,
        focusBookIds: Set<String>,
        startLightning: Boolean
    ) {
        val st = uiState.value
        val goal = OnboardingPlanBuilder.STAGE_OPTIONS
            .find { it.id == stageId }?.recommendedGoal ?: st.settings.dailyGoal
        viewModelScope.launch {
            container.preferences.setDailyGoal(goal)
            container.preferences.saveStageAndFocus(stageId, focusBookIds)
            val plan = OnboardingPlanBuilder.buildInitialPlan(stageId, focusBookIds, st.curriculum.kps)
            if (plan.isNotEmpty()) {
                repo.replacePlanDays(plan)
            }
            container.preferences.setOnboardingDone(true)
            if (startLightning) {
                val qs = OnboardingPlanBuilder.buildLightningDiagnostic(
                    focusBookIds = focusBookIds,
                    questions = st.questions,
                    bookOfKp = st.bookOfKp,
                    limit = 5
                )
                if (qs.isNotEmpty()) {
                    startSession("基础入门定位 (${qs.size}题)", qs, mode = "starter")
                } else {
                    showToast("已生成专属 7 日冲刺计划")
                }
            } else {
                showToast("专属学习计划已生成，可随时开始刷题")
            }
        }
    }

    fun skipOnboarding() {
        viewModelScope.launch {
            container.preferences.setOnboardingDone(true)
        }
    }

    fun resetOnboarding() {
        viewModelScope.launch {
            container.preferences.setOnboardingDone(false)
        }
    }

    fun togglePlanDayDone(day: PlanDayEntity) {
        viewModelScope.launch { repo.togglePlanDay(day) }
    }

    // -------------------------------------------------------------------------
    // Export A4 PDF + Backup + Reminder + Preferences
    // -------------------------------------------------------------------------
    fun setHideCountdown(hide: Boolean) = viewModelScope.launch {
        container.preferences.setHideCountdown(hide)
    }

    fun exportSessionPdfWithPreflight(
        title: String,
        questions: List<QuestionEntity>,
        onIssuesFound: (PdfPreflightReport) -> Unit
    ) {
        if (questions.isEmpty()) {
            showToast("没有可导出的题目")
            return
        }
        viewModelScope.launch(Dispatchers.IO) {
            val report = ExamPdfExporter.preflight(appContext, questions)
            if (report.hasIssues) {
                withContext(Dispatchers.Main) { onIssuesFound(report) }
            } else {
                exportSessionPdfAndShare(title, report.cleanQuestions)
            }
        }
    }

    fun exportSessionPdfAndShare(title: String, questions: List<QuestionEntity>) {
        if (questions.isEmpty()) {
            showToast("没有可导出的题目")
            return
        }
        viewModelScope.launch(Dispatchers.IO) {
            val shareCode = QuestionQueueEngine.encodeShareCode(title, questions.map { it.id })
            val file = ExamPdfExporter.exportA4WarmPaperPdf(appContext, title, questions, shareCode)
            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", file)
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "application/pdf"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, title)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                appContext.startActivity(
                    Intent.createChooser(sendIntent, "分享/打印护眼 A4 物理试卷").apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                )
            }
        }
    }

    fun exportBackupToShare() {
        viewModelScope.launch(Dispatchers.IO) {
            val content = container.backup.exportJson(markManual = true)
            val dir = File(appContext.filesDir, "backup").apply { if (!exists()) mkdirs() }
            val file = File(dir, "phys_workbench_backup_${SimpleDateFormat("yyyyMMdd_HHmm", Locale.US).format(Date())}.json")
            file.writeText(content, Charsets.UTF_8)
            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", file)
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "application/json"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                appContext.startActivity(
                    Intent.createChooser(share, "导出全量学习备份 JSON").apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                )
            }
        }
    }

    suspend fun readBackupRaw(uri: Uri): String? = withContext(Dispatchers.IO) {
        runCatching {
            appContext.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
        }.getOrNull()
    }

    fun inspectBackupRaw(raw: String): Result<BackupStatsSummary> = container.backup.inspectBackup(raw)

    fun importBackupRaw(raw: String, mergeExisting: Boolean = true) {
        viewModelScope.launch(Dispatchers.IO) {
            container.backup.importJson(raw, mergeExisting).onSuccess { sum: BackupStatsSummary ->
                showToast(
                    "已还原：作答 ${sum.attemptCount} · 错题 ${sum.reviewCount} · 笔记 ${sum.noteCount} · 收藏 ${sum.bookmarkCount} · 计划 ${sum.planCount} · 拍照文字 ${sum.photoTextCount} · 拍照复习 ${sum.photoReviewCount}（不含原图）"
                )
            }.onFailure { err ->
                showToast("导入失败：${err.message}")
            }
        }
    }

    fun importBackupFromUri(uri: Uri, mergeExisting: Boolean = true) {
        viewModelScope.launch {
            val raw = readBackupRaw(uri)
            if (raw.isNullOrBlank()) {
                showToast("读取备份文件失败")
                return@launch
            }
            importBackupRaw(raw, mergeExisting)
        }
    }

    fun saveSettingsTheme(mode: String) = viewModelScope.launch { container.preferences.setThemeMode(mode) }
    fun saveHighContrast(on: Boolean) = viewModelScope.launch { container.preferences.setHighContrast(on) }
    fun saveFontScale(scale: Float) = viewModelScope.launch { container.preferences.setFontScale(scale) }
    fun saveEqMask(on: Boolean) = viewModelScope.launch { container.preferences.setEqMask(on) }
    fun saveDailyGoal(goal: Int) = viewModelScope.launch { container.preferences.setDailyGoal(goal) }
    fun saveAiConfig(url: String, model: String, visionModel: String, key: String) = viewModelScope.launch {
        container.preferences.saveAiConfig(url, model, visionModel, key)
        showToast("API 配置已通过 Android Keystore 加密保存")
    }
    fun clearAiKey() = viewModelScope.launch {
        container.preferences.clearAiKey()
        showToast("已清除已保存的 API 密钥")
    }
    fun toggleReminder(on: Boolean, hour: Int, minute: Int) = viewModelScope.launch {
        container.preferences.updateReminder(on, hour, minute)
        if (on) {
            ReminderReceiver.schedule(appContext, hour, minute)
            showToast("已开启每日 %02d:%02d 复盘提醒".format(hour, minute))
        } else {
            ReminderReceiver.cancel(appContext)
            showToast("已关闭每日复盘提醒")
        }
    }
    fun testReminderNow() = ReminderReceiver.showDailyReminderNotification(appContext)

    fun requestInstallVisionModule(activity: Activity?) {
        container.visionManager.requestInstall(activity)
    }

    fun syncBundledVisionModels(activity: Activity?, overwrite: Boolean = false) {
        viewModelScope.launch {
            val copied = container.visionManager.syncBundledModelsIfPresent(
                contextOverride = activity ?: appContext,
                overwrite = overwrite
            )
            if (overwrite) {
                showToast(
                    if (copied > 0) "已从内置视觉包激活 $copied 个开源 ONNX 模型"
                    else "当前包未包含内置视觉模型，请先安装视觉扩展或手动导入"
                )
            }
        }
    }

    fun importOnnxModel(uri: Uri, targetRole: String) {
        viewModelScope.launch {
            container.visionManager.importModelFile(uri, targetRole)
                .onSuccess { showToast(it) }
                .onFailure { showToast("模型导入失败：${it.message}") }
        }
    }

    fun clearOnnxModels() {
        container.visionManager.clearOnnxModels()
        showToast("已清理外置 ONNX 模型")
    }

    // -------------------------------------------------------------------------
    // AI Tutor, Handwritten Step Grader & Diagnostic Reports
    // -------------------------------------------------------------------------
    suspend fun chatWithAi(
        threadKey: String,
        threadTitle: String,
        userPrompt: String,
        systemPrompt: String = defaultSystemPrompt(),
        imageBitmap: Bitmap? = null,
        useVisionModel: Boolean = imageBitmap != null
    ): Result<String> {
        val settings = uiState.value.settings
        val apiKey = settings.plainAiKey()
        if (apiKey.isBlank()) {
            return Result.failure(IllegalStateException("请先在「我的 -> API 密钥保险库」填写密钥"))
        }
        _aiBusy.value = true
        return try {
            val existing = repo.getAiThread(threadKey)
            val prevMessages = parseAiMessages(existing?.messagesJson ?: "[]")
            val b64 = imageBitmap?.let { ScanImageProcessor.toBase64DataUrl(it) }

            val reqMsgs = mutableListOf(AiMessage("system", systemPrompt))
            reqMsgs += prevMessages.takeLast(8)
            reqMsgs += AiMessage("user", userPrompt, b64)

            val model = if (useVisionModel) settings.visionModel else settings.aiModel
            val result = container.aiClient.chat(
                apiUrl = settings.aiUrl,
                apiKey = apiKey,
                model = model,
                messages = reqMsgs
            )
            result.onSuccess { reply ->
                val saved = (prevMessages + AiMessage("user", userPrompt) + AiMessage("assistant", reply)).takeLast(24)
                val arr = JSONArray()
                saved.forEach { m -> arr.put(JSONObject().put("role", m.role).put("content", m.content)) }
                repo.upsertAiThread(
                    AiThreadEntity(
                        threadKey = threadKey,
                        title = threadTitle.take(64),
                        messagesJson = arr.toString(),
                        updatedAt = System.currentTimeMillis()
                    )
                )
            }
            result
        } finally {
            _aiBusy.value = false
        }
    }

    fun gradeHandwrittenDraft(q: QuestionEntity, bitmap: Bitmap) {
        val settings = uiState.value.settings
        val key = settings.plainAiKey()
        if (key.isBlank()) {
            showToast("请先配置 API 密钥再使用拍照/手写批改")
            return
        }
        viewModelScope.launch {
            _aiBusy.value = true
            val prompt = """
                你是广东高考物理阅卷老师。请结合下方原题、标准答案与学生手写草稿截图进行逐行步骤诊断批改。
                【原题 ${q.id}】${q.stem}
                【参考答案】${q.answer}
                【详解】${q.explanation.take(400)}
                请严格返回如下 JSON（不要包含 JSON 外的多余文本）：
                {"score": 8, "maxScore": 10, "summary": "...", "steps": ["步骤1...", "步骤2..."], "firstErrorStep": "...", "pathology": "力学分析/公式代入/符号方向/单位换算"}
            """.trimIndent()
            val b64 = withContext(Dispatchers.Default) { ScanImageProcessor.toBase64DataUrl(bitmap) }
            val res = container.aiClient.chat(
                apiUrl = settings.aiUrl,
                apiKey = key,
                model = settings.visionModel.ifBlank { settings.aiModel },
                messages = listOf(
                    AiMessage("system", "物理阅卷批改专家。${OkHttpAiClient.MATH_FORMAT_RULE}"),
                    AiMessage("user", prompt, b64)
                )
            )
            _aiBusy.value = false
            res.onSuccess { raw ->
                val grade = container.aiClient.parseGradeJson(raw)
                sessionCoordinator.attachAiGrade(q.id, grade)
                showToast("AI 步骤批改完成：${grade.score.toInt()}/${grade.maxScore.toInt()} 分")
            }.onFailure { err ->
                showToast("批改失败：${err.message}")
            }
        }
    }

    fun archivePhotoMistake(
        title: String,
        bitmap: Bitmap,
        ocrText: String,
        aiAnalysis: String,
        kpId: String,
        addToReview: Boolean = false,
        reviewDueAt: Long? = null,
        existingId: String? = null
    ) {
        viewModelScope.launch {
            repo.archivePhotoMistake(title, bitmap, ocrText, aiAnalysis, kpId, addToReview, reviewDueAt, existingId)
            showToast(
                when {
                    existingId != null && addToReview -> "已合并更新原记录并排入复习"
                    existingId != null -> "已合并更新本地错题记录"
                    addToReview -> "已保存并加入拍照待复习清单"
                    else -> "已仅保存至本地错题档案"
                }
            )
        }
    }

    fun togglePhotoMistakeQueued(id: String, queued: Boolean, dueAt: Long? = null) {
        viewModelScope.launch {
            repo.setPhotoMistakeQueued(id, queued, dueAt)
            showToast(if (queued) "已加入拍照待复习清单" else "已移出待复习清单（保留档案）")
        }
    }

    fun schedulePhotoMistakeReview(id: String, dueAt: Long) {
        viewModelScope.launch {
            repo.schedulePhotoMistakeReview(id, dueAt, stage = 0)
            showToast("已更新拍照错题复习时间")
        }
    }

    fun advancePhotoMistakeReview(id: String) {
        viewModelScope.launch {
            repo.advancePhotoMistakeReview(id)
            showToast("已记录本次复习，推迟至下一间隔档位")
        }
    }

    fun deletePhotoMistake(item: PhotoMistakeEntity) {
        viewModelScope.launch { repo.deletePhotoMistake(item) }
    }

    fun generateAiDiagnosticReport() {
        val st = uiState.value
        val key = st.settings.plainAiKey()
        if (key.isBlank()) {
            showToast("请先配置 API 密钥再生成 AI 学情报告")
            return
        }
        viewModelScope.launch {
            _aiBusy.value = true
            val scoreText = st.mastery.predictedScore?.let { "当前已测考点加权均分 $it%" } ?: "尚未完成考点测评"
            val snapshotObj = JSONObject()
                .put("overallPct", st.mastery.overallPct)
                .put("predictedScore", st.mastery.predictedScore ?: JSONObject.NULL)
                .put("testedCount", st.mastery.testedCount)
                .put("totalKps", st.mastery.totalKps)
                .put("independentCorrect", st.mastery.independentCorrectCount)
                .put("assistedCorrect", st.mastery.assistedCorrectCount)
                .put("dueCount", st.reviewSummary.dueReviews.size)
                .put("weekCount", st.reviewSummary.weekCount)
                .put("weekMinutes", st.reviewSummary.weekMinutes)
                .put("topGaps", JSONArray(st.mastery.gapList.take(5).map { "${it.title}(${it.pct}%)" }))
                .put("topCauses", JSONArray(st.reviewSummary.topWeakCauses.map { "${it.first}(${it.second}次)" }))

            val prompt = """
                请根据我的物理学习快照生成一份精炼、可落地的《阶段诊断复盘建议》，包含：
                1. 当前真实掌握概况（$scoreText，独立做对 ${st.mastery.independentCorrectCount} 题，借助提示/蒙猜 ${st.mastery.assistedCorrectCount} 题）；
                2. 核心薄弱定位（高频失分知识 & 错因标签）；
                3. 未来7天每天10分钟优先复习策略。
                数据快照：${snapshotObj}
            """.trimIndent()

            val res = container.aiClient.chat(
                apiUrl = st.settings.aiUrl,
                apiKey = key,
                model = st.settings.aiModel,
                messages = listOf(
                    AiMessage("system", defaultSystemPrompt()),
                    AiMessage("user", prompt)
                )
            )
            _aiBusy.value = false
            res.onSuccess { report ->
                repo.insertAiReport(
                    AiReportEntity(
                        id = "rep_${System.currentTimeMillis()}",
                        summaryText = report,
                        snapshotJson = snapshotObj.toString(),
                        createdAt = System.currentTimeMillis()
                    )
                )
                showToast("学情诊断报告已生成并保存")
            }.onFailure { err ->
                showToast("生成失败：${err.message}")
            }
        }
    }

    fun deleteAiThread(threadKey: String) = viewModelScope.launch { repo.deleteAiThread(threadKey) }
    fun deleteAiReport(id: String) = viewModelScope.launch { repo.deleteAiReport(id) }

    fun parseAiMessages(jsonStr: String): List<AiMessage> {
        val arr = runCatching { JSONArray(jsonStr) }.getOrNull() ?: return emptyList()
        return (0 until arr.length()).mapNotNull { i ->
            val obj = arr.optJSONObject(i) ?: return@mapNotNull null
            AiMessage(obj.optString("role", "user"), obj.optString("content", ""))
        }
    }

    fun defaultSystemPrompt(): String =
        "你是经验丰富的广东高考物理特级教研员。解答严谨、直击物理模型（受力分析、能量动量、电磁场等），先列关键依据方程再代入求解。${OkHttpAiClient.MATH_FORMAT_RULE}"

    fun parseQuestionOptions(q: QuestionEntity): List<String> =
        runCatching { json.decodeFromString<List<String>>(q.optsJson) }.getOrDefault(emptyList())

    fun parseQuestionSubs(q: QuestionEntity): List<QuestionSubParsed> =
        runCatching { json.decodeFromString<List<QuestionSubParsed>>(q.subsJson) }.getOrDefault(emptyList())

    fun parseAutoAns(q: QuestionEntity): List<AutoAnsSpecDto> =
        runCatching { json.decodeFromString<List<AutoAnsSpecDto>>(q.autoAnsJson) }.getOrDefault(emptyList())

    fun parseKpPoints(kp: KnowledgePointEntity): List<String> =
        runCatching { json.decodeFromString<List<String>>(kp.pointsJson) }.getOrDefault(emptyList())

    fun parseKpPf(kp: KnowledgePointEntity): Map<String, List<String>> =
        runCatching { json.decodeFromString<Map<String, List<String>>>(kp.pfJson) }.getOrDefault(emptyMap())

    fun parseBookUnits(book: BookEntity): List<UnitDto> =
        runCatching { json.decodeFromString<List<UnitDto>>(book.unitsJson) }.getOrDefault(emptyList())

    fun parseExperiment(exp: ExperimentEntity): ExperimentDto? =
        runCatching { json.decodeFromString<ExperimentDto>(exp.payloadJson) }.getOrNull()

    fun parseHandbookItems(hb: HandbookEntity): List<HandbookItemDto> =
        runCatching { json.decodeFromString<List<HandbookItemDto>>(hb.itemsJson) }.getOrDefault(emptyList())

    companion object {
        fun factory(container: AppContainer): ViewModelProvider.Factory =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T = AppViewModel(container) as T
            }
    }
}
