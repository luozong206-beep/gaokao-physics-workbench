package com.qingcheng.physics.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.data.model.QuestionEntity
import com.qingcheng.physics.domain.engine.MathTextFormatter
import com.qingcheng.physics.domain.engine.PdfPreflightReport
import com.qingcheng.physics.domain.engine.QuestionQualityGuard
import com.qingcheng.physics.domain.engine.QuestionQueueEngine
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.PracticeSessionCoordinator
import com.qingcheng.physics.ui.PracticeSessionState
import com.qingcheng.physics.ui.QuestionAnswerRecord
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SessionScreen(
    vm: AppViewModel,
    state: UiState,
    onExit: () -> Unit,
    onOpenStage: (mode: String, qid: String) -> Unit,
    onOpenKpDetail: (kpId: String) -> Unit,
    onOpenAiQuestion: (qid: String) -> Unit
) {
    val p = LocalPaperColors.current
    val haptic = LocalHapticFeedback.current
    val isTablet = LocalConfiguration.current.screenWidthDp >= 720
    // Masks out 1-second timer updates so question cards, WebViews, and ink canvas NEVER recompose every second
    val sess by remember {
        vm.sessionState.map { s ->
            if (s.remainingSeconds != null) s.copy(remainingSeconds = 0) else s
        }.distinctUntilChanged()
    }.collectAsStateWithLifecycle(initialValue = PracticeSessionState())

    BackHandler {
        vm.exitSession()
        onExit()
    }

    if (!sess.active || sess.questions.isEmpty()) {
        Column(modifier = Modifier.fillMaxSize().background(p.paper)) {
            PaperTopBar("作答工作台", onBack = onExit)
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("当前无进行中的练习会话")
            }
        }
        return
    }

    if (sess.finished) {
        SessionSummaryView(
            vm = vm,
            state = state,
            onExit = onExit,
            onRetryMistakes = { mistakes ->
                vm.startSession("本卷错题重刷 (${mistakes.size}题)", mistakes, mode = "normal")
            }
        )
        return
    }

    val q = sess.currentQuestion ?: return
    val rec = sess.records[q.id] ?: QuestionAnswerRecord()
    val opts = remember(q.id) { vm.parseQuestionOptions(q) }
    val subs = remember(q.id) { vm.parseQuestionSubs(q) }
    val autoSpecs = remember(q.id) { vm.parseAutoAns(q) }
    val kpIds = remember(q.id) { q.kpsCsv.split(",").filter { it.isNotBlank() } }
    val isBookmarked = state.progressA.bookmarkIds.contains(q.id)
    val savedNote = remember(q.id, state.progressA.notes) {
        state.progressA.notes.find { it.questionId == q.id }?.content.orEmpty()
    }
    val similarQs = remember(q.id, state.questions.size) {
        QuestionQueueEngine.similarQuestions(q, state.questions, limit = 5)
    }

    val isMockExam = sess.mode == "mock"
    val hintsLocked = sess.lockedHintQids.contains(q.id)
    val transferSourceQid = sess.transferSourceByQid[q.id]
    val quarantineReason = remember(q.id) { QuestionQualityGuard.quarantineReason(q.id) }
    val showFeedbackNow = rec.submitted && !isMockExam
    val safeHints = remember(q.id, kpIds, state.curriculum.formulas.size) {
        val firstFormula = state.curriculum.formulas.firstOrNull { kpIds.contains(it.kpId) }
        QuestionQualityGuard.buildHints(q, state.kpNameMap, firstFormula)
    }
    val recLab = remember(q.id) { QuestionQualityGuard.recommendedLabFor(q) }
    val labDoneEntry = remember(q.id, recLab?.mode, state.progressB.labProgress) {
        recLab?.let { lab -> state.progressB.labProgress.find { it.key == "lab_done:${lab.mode}:${q.id}" } }
    }

    var multiPicked by remember(q.id, rec.picked) {
        mutableStateOf(rec.picked.toCharArray().map { it.toString() }.toSet())
    }
    var showDraftPad by remember(q.id) { mutableStateOf(false) }
    var noteDraft by remember(q.id, savedNote) { mutableStateOf(savedNote) }
    var showInlineTransferRubric by remember(q.id) { mutableStateOf(false) }
    var showShareDialog by remember { mutableStateOf(false) }
    var showExitGuard by remember { mutableStateOf(false) }
    var showFinishGuard by remember { mutableStateOf(false) }
    var showNumericConflictDialog by remember { mutableStateOf(false) }
    var preflightDialog by remember { mutableStateOf<PdfPreflightReport?>(null) }

    val unansweredCount = sess.questions.count { !(sess.records[it.id]?.submitted ?: false) }

    BackHandler {
        if (transferSourceQid != null && !sess.finished) {
            if (!vm.exitSession()) onExit()
        } else if (sess.records.isNotEmpty() && !sess.finished) {
            showExitGuard = true
        } else {
            if (!vm.exitSession()) onExit()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = "${sess.title} (${sess.currentIndex + 1}/${sess.questions.size})",
            subtitle = "${q.id} · ${q.source.ifBlank { "精选" }}${if (transferSourceQid != null) " · 迁移自 $transferSourceQid" else ""}",
            onBack = {
                if (transferSourceQid != null && !sess.finished) {
                    if (!vm.exitSession()) onExit()
                } else if (sess.records.isNotEmpty() && !sess.finished) {
                    showExitGuard = true
                } else {
                    if (!vm.exitSession()) onExit()
                }
            },
            actions = {
                SessionTimerChip(vm = vm)
                IconButton(onClick = { vm.toggleBookmark(q.id) }) {
                    Icon(
                        imageVector = if (isBookmarked) Icons.Outlined.Bookmark else Icons.Outlined.BookmarkBorder,
                        contentDescription = "收藏",
                        tint = if (isBookmarked) p.penAmber else p.inkMuted
                    )
                }
                IconButton(onClick = { showShareDialog = true }) {
                    Icon(Icons.Outlined.Share, contentDescription = "导出PDF或口令", tint = p.inkMuted)
                }
            }
        )

        LinearProgressIndicator(
            progress = { (sess.currentIndex + 1f) / sess.questions.size.coerceAtLeast(1) },
            modifier = Modifier
                .fillMaxWidth()
                .height(3.dp),
            color = p.penBlue,
            trackColor = p.hairlineBorder.copy(alpha = 0.45f)
        )

        val primaryPane: LazyListScope.() -> Unit = {
            if (quarantineReason != null) {
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        color = p.penAmberSoft,
                        border = BorderStroke(0.9.dp, p.penAmber.copy(alpha = 0.6f))
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text("教研暂缓争议题 · 不计入自动评分", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = p.penAmber)
                            Text(quarantineReason, style = MaterialTheme.typography.bodySmall, color = p.inkPrimary)
                            HairlineChip("标记历史判分为作废", selected = true, accentColor = p.penAmber) {
                                vm.voidQuestionHistory(q.id)
                            }
                        }
                    }
                }
            }

            // Question Stem & Embedded Figure
            item {
                PaperCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        val tName = when (q.type) {
                            "multi" -> "不定项多选"
                            "experiment" -> "实验探究"
                            "calculation" -> "解答计算"
                            else -> "单项选择题"
                        }
                        HairlineChip("$tName · 难度 Lv.${q.difficulty.coerceIn(1, 5)}", selected = true)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HairlineChip(if (recLab != null) recLab.title.take(6) else "物理动画/图解") {
                                onOpenStage(recLab?.mode ?: "anim", q.id)
                            }
                            HairlineChip("画草稿") { showDraftPad = !showDraftPad }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    key(q.id) {
                        MathFormulaView(text = q.stem, mode = "math")
                        if (!q.figAsset.isNullOrBlank() || !q.figSvg.isNullOrBlank()) {
                            Spacer(Modifier.height(10.dp))
                            QuestionFigureBox(figAsset = q.figAsset, figSvg = q.figSvg)
                        }
                    }
                }
            }

            // Confidence & 3-Step Progressive Hint (hidden during timed mock training until submission!)
            item {
                PaperCard(padding = 10.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("sure" to "秒会", "normal" to "稳做", "guess" to "蒙猜").forEach { (id, label) ->
                                HairlineChip(label, selected = rec.confidence == id) {
                                    vm.selectConfidence(q.id, id)
                                }
                            }
                        }
                        if (isMockExam) {
                            HairlineChip("交卷后揭晓提示与答案", accentColor = p.inkMuted)
                        } else if (hintsLocked) {
                            HairlineChip("独立复测中 · 禁用提示", selected = true, accentColor = p.penIndigo)
                        } else {
                            HairlineChip(
                                text = if (rec.hintLevel == 0) "提示 (0/3)" else "提示 (${rec.hintLevel}/3)",
                                selected = rec.hintLevel > 0,
                                accentColor = p.penAmber,
                                onClick = { vm.unlockHint(q.id) }
                            )
                        }
                    }

                    if (!isMockExam && !hintsLocked && rec.hintLevel > 0) {
                        Spacer(Modifier.height(8.dp))
                        ReferencePaperBox(title = "三级物理思路阶梯提示（不剧透答案）") {
                            Text("L1：${safeHints.l1}", style = MaterialTheme.typography.bodySmall)
                            if (rec.hintLevel >= 2) {
                                Spacer(Modifier.height(4.dp))
                                Text("L2：${safeHints.l2}", style = MaterialTheme.typography.bodySmall)
                            }
                            if (rec.hintLevel >= 3) {
                                Spacer(Modifier.height(4.dp))
                                Text("L3：${safeHints.l3}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }

        val secondaryPane: LazyListScope.() -> Unit = {
            // Native Ink Draft Canvas + AI Vision Grading
            if (showDraftPad || isTablet) {
                item {
                    InkDraftCanvas(
                        height = if (isTablet) 280.dp else 240.dp,
                        onExportForAi = { bmp ->
                            vm.gradeHandwrittenDraft(q, bmp)
                        }
                    )
                    val aiGrade = rec.aiGrade
                    if (aiGrade != null) {
                        Spacer(Modifier.height(8.dp))
                        ReferencePaperBox(title = "AI 参考建议（仅辅助，不覆盖自评）· ${aiGrade.score.toInt()}/${aiGrade.maxScore.toInt()} 分") {
                            Text(aiGrade.summary, style = MaterialTheme.typography.bodyMedium)
                            aiGrade.steps.forEach { step ->
                                Text("• $step", style = MaterialTheme.typography.bodySmall)
                            }
                            if (aiGrade.firstErrorStep.isNotBlank()) {
                                Text("首发失误环节：${aiGrade.firstErrorStep}", style = MaterialTheme.typography.labelMedium, color = p.penRed)
                            }
                        }
                    }
                }
            }

            // Options or Sub-Questions + Numeric Grader
            if (opts.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val letters = "ABCDEFG"
                        opts.forEachIndexed { oi, optText ->
                            val letter = letters.getOrNull(oi)?.toString() ?: return@forEachIndexed
                            val isChosen = if (q.type == "multi") multiPicked.contains(letter) else rec.picked == letter
                            val isAns = q.answer.contains(letter)
                            val targetBorder = when {
                                showFeedbackNow && isAns -> p.penGreen
                                showFeedbackNow && isChosen && !isAns -> p.penRed
                                isChosen -> p.penBlue
                                else -> p.hairlineBorder
                            }
                            val targetBg = when {
                                showFeedbackNow && isAns -> p.penGreenSoft
                                showFeedbackNow && isChosen && !isAns -> p.penRedSoft
                                isChosen -> p.penBlueSoft
                                else -> p.surface
                            }
                            val borderColor by animateColorAsState(targetBorder, tween(160), label = "optBorder")
                            val bg by animateColorAsState(targetBg, tween(160), label = "optBg")
                            val badgeActive = isChosen || (showFeedbackNow && isAns)

                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .clickable(enabled = isMockExam || !rec.submitted) {
                if (q.type == "multi") {
                    val nextSet = if (multiPicked.contains(letter)) multiPicked - letter else multiPicked + letter
                    multiPicked = nextSet
                    if (isMockExam) {
                        val userAns = nextSet.sorted().joinToString("")
                        val correctAns = q.answer.trim().uppercase()
                        val rate = when {
                            userAns == correctAns -> 1.0
                            userAns.isNotEmpty() && userAns.all { correctAns.contains(it) } -> 0.5
                            else -> 0.0
                        }
                        vm.selectMockDraftAnswer(q, userAns, rate)
                    }
                } else {
                                            val ok = letter.equals(q.answer.trim(), ignoreCase = true)
                                            haptic.performHapticFeedback(
                                                if (ok || isMockExam) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove
                                            )
                                            if (isMockExam) {
                                                vm.selectMockDraftAnswer(q, letter, if (ok) 1.0 else 0.0)
                                            } else {
                                                vm.submitQuestionAnswer(q, letter, if (ok) 1.0 else 0.0)
                                            }
                                        }
                                    },
                                shape = RoundedCornerShape(16.dp),
                                color = bg,
                                border = BorderStroke(if (badgeActive) 1.3.dp else 0.8.dp, borderColor),
                                shadowElevation = 0.dp
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 13.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(30.dp)
                                            .clip(CircleShape)
                                            .background(if (badgeActive) borderColor else p.surfaceSubtle)
                                            .border(1.dp, if (badgeActive) borderColor else p.hairlineBorder, CircleShape),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = letter,
                                            style = MaterialTheme.typography.labelLarge,
                                            color = if (badgeActive) Color.White else p.inkPrimary,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Box(modifier = Modifier.weight(1f)) {
                                        MathFormulaView(text = optText, mode = "math")
                                    }
                                }
                            }
                        }

                        if (q.type == "multi" && !rec.submitted && !isMockExam) {
                            Button(
                                onClick = {
                                    val userAns = multiPicked.sorted().joinToString("")
                                    val correctAns = q.answer.trim().uppercase()
                                    val rate = when {
                                        userAns == correctAns -> 1.0
                                        userAns.isNotEmpty() && userAns.all { correctAns.contains(it) } -> 0.5
                                        else -> 0.0
                                    }
                                    haptic.performHapticFeedback(
                                        if (rate >= 0.8) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove
                                    )
                                    vm.submitQuestionAnswer(q, userAns, rate)
                                },
                                enabled = multiPicked.isNotEmpty(),
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = p.penBlue)
                            ) {
                                Text("提交多选答案 (${multiPicked.sorted().joinToString("")})")
                            }
                        }
                    }
                }
            } else {
                // T04 + T10: Separate numeric verification zone, step self-rating zone, and single sub-question numbering
                item {
                    PaperCard {
                        Text("分步设问与数值验算（验算一问）", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(8.dp))
                        subs.forEachIndexed { sIdx, sub ->
                            MathFormulaView(text = MathTextFormatter.formatSubQuestion(sIdx, sub.text), mode = "math")
                            Spacer(Modifier.height(6.dp))
                        }

                        if (!isMockExam) {
                            autoSpecs.forEachIndexed { aIdx, spec ->
                                val valStr = rec.numericInputs[aIdx].orEmpty()
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    OutlinedTextField(
                                        value = valStr,
                                        onValueChange = { vm.updateNumericInput(q.id, aIdx, it) },
                                        label = { Text("${spec.label.ifBlank { "数值 ${aIdx + 1}" }} (${spec.unit})") },
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                    HairlineChip("验算", selected = true) {
                                        vm.gradeNumericSub(q.id, aIdx, spec)
                                    }
                                }
                                if (spec.sigfig != null && spec.sigfig > 0) {
                                    Text("舍入提示：本题要求保留 ${spec.sigfig} 位有效数字", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                }
                                rec.numericFeedback[aIdx]?.let { fb ->
                                    Text(
                                        text = fb.reason,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (fb.ok) p.penGreen else p.penRed
                                    )
                                }
                            }
                        } else {
                            Text("限时训练模式下交卷后统一核对答案与数值验算", style = MaterialTheme.typography.bodySmall, color = p.inkMuted)
                        }
                    }
                }

                if (!rec.submitted) {
                    item {
                        PaperCard {
                            Text("完成整题 · 步骤自评区", style = MaterialTheme.typography.titleMedium)
                            Spacer(Modifier.height(4.dp))
                            Text(
                                "与上方单问验算及 AI 建议分开记录。自评结果将直接触发间隔复习安排。",
                                style = MaterialTheme.typography.bodySmall,
                                color = p.inkMuted
                            )
                            Spacer(Modifier.height(8.dp))
                            val anyNumericFailed = rec.numericFeedback.values.any { !it.ok }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = {
                                        if (anyNumericFailed) {
                                            showNumericConflictDialog = true
                                        } else {
                                            vm.submitQuestionAnswer(q, "100%", 1.0)
                                        }
                                    },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = CompactButtonPadding,
                                    colors = ButtonDefaults.buttonColors(containerColor = p.penGreen)
                                ) { SingleLineButtonText("全对 100%", color = Color.White) }
                                OutlinedButton(
                                    onClick = {
                                        if (isMockExam) vm.selectMockDraftAnswer(q, "50%", 0.5)
                                        else vm.submitQuestionAnswer(q, "50%", 0.5, "步骤残缺")
                                    },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = CompactButtonPadding
                                ) { SingleLineButtonText("半对 50%", color = p.penBlue) }
                                OutlinedButton(
                                    onClick = {
                                        if (isMockExam) vm.selectMockDraftAnswer(q, "0%", 0.0)
                                        else vm.submitQuestionAnswer(q, "0%", 0.0, SpacedRepetitionEngine.DEFAULT_CAUSE)
                                    },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = CompactButtonPadding
                                ) { SingleLineButtonText("不会 0%", color = p.penBlue) }
                            }
                        }
                    }
                }
            }

            // Explanation, Cause Tagging, Note & Similar Questions after Submission (hidden during timed mock!)
            if (showFeedbackNow) {
                item {
                    val ok = rec.scoreRate >= 0.8
                    val assistedOrGuessed = ok && (rec.hintLevel > 0 || rec.confidence == "guess")
                    val revRecord = state.progressA.reviews.find { it.questionId == q.id && !it.mastered }
                    val nextReviewText = revRecord?.let {
                        val fmt = SimpleDateFormat("MM-dd HH:mm", Locale.US)
                        "明天再试 · 预计 ${fmt.format(Date(it.dueAt))} 复测"
                    }
                    val specificWrongFeedback = if (!ok) safeHints.wrongOptionFeedback[rec.picked.uppercase()] else null

                    ReferencePaperBox(
                        title = when {
                            assistedOrGuessed -> "本次答对（${if (rec.hintLevel > 0) "借助提示" else "猜对"}，不计为独立掌握）· 参考答案 ${q.answer}"
                            ok -> "独立作答正确 · 参考答案 ${q.answer}"
                            else -> "需订正（得分 ${(rec.scoreRate * 100).toInt()}%）· 参考答案 ${q.answer}"
                        }
                    ) {
                        if (!ok || assistedOrGuessed) {
                            if (nextReviewText != null) {
                                Text(nextReviewText, style = MaterialTheme.typography.labelMedium, color = p.penAmber)
                                Spacer(Modifier.height(6.dp))
                            }
                        }
                        if (!specificWrongFeedback.isNullOrBlank()) {
                            Text("针对错选 ${rec.picked} 的诊断：$specificWrongFeedback", style = MaterialTheme.typography.bodySmall, color = p.penRed, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(6.dp))
                        }
                        if (!ok) {
                            Text("标记错因（当前：${rec.cause.ifBlank { SpacedRepetitionEngine.DEFAULT_CAUSE }}，可随时修改）：", style = MaterialTheme.typography.labelMedium, color = p.penRed)
                            Spacer(Modifier.height(4.dp))
                            val causeOptions = remember(vm.container.assets.causes) {
                                (listOf(SpacedRepetitionEngine.DEFAULT_CAUSE) + vm.container.assets.causes.ifEmpty {
                                    listOf("概念不清", "公式记错", "审题失误", "计算错误", "方法不会", "条件遗漏", "单位/方向", "表述不规范")
                                }).distinct()
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                causeOptions.forEach { c ->
                                    val selectedCause = rec.cause.ifBlank { SpacedRepetitionEngine.DEFAULT_CAUSE } == c
                                    HairlineChip(c, selected = selectedCause, accentColor = p.penRed) {
                                        vm.updateCauseForQuestion(q, c)
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                        }

                        if (safeHints.transferPrompt.isNotBlank()) {
                            Text(safeHints.transferPrompt, style = MaterialTheme.typography.bodySmall, color = p.penBlue)
                            if (safeHints.transferQid != null) {
                                // T10: Do NOT spoil M0228's rubric on S013 before the student attempts M0228!
                                Spacer(Modifier.height(4.dp))
                                HairlineChip("立即独立试做迁移题 ${safeHints.transferQid}", selected = true) {
                                    vm.openVariantOrTransferQuestion(safeHints.transferQid, lockHints = true, sourceQid = q.id)
                                }
                            } else if (safeHints.transferRubric.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                HairlineChip(
                                    if (showInlineTransferRubric) "收起参考要点" else "先独立思考，再展开参考要点",
                                    accentColor = p.penIndigo
                                ) { showInlineTransferRubric = !showInlineTransferRubric }
                                if (showInlineTransferRubric) {
                                    Spacer(Modifier.height(4.dp))
                                    Text(safeHints.transferRubric, style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                        } else if (safeHints.transferRubric.isNotBlank()) {
                            // E.g. on M0228 AFTER M0228 is submitted
                            Text(safeHints.transferRubric, style = MaterialTheme.typography.bodySmall, color = p.penGreen)
                            Spacer(Modifier.height(8.dp))
                        }

                        if (recLab != null) {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                                color = if (labDoneEntry != null) p.penGreenSoft else p.surfaceSubtle,
                                border = BorderStroke(0.8.dp, if (labDoneEntry != null) p.penGreen.copy(alpha = 0.5f) else p.hairlineBorder)
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        if (labDoneEntry != null) "已通过「${recLab.title}」记录理解" else "推荐交互实验：${recLab.title}",
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = if (labDoneEntry != null) p.penGreen else p.penIndigo
                                    )
                                    Text(recLab.guide, style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        HairlineChip(if (labDoneEntry != null) "再次进入实验" else "进入指定实验", selected = labDoneEntry == null, accentColor = p.penIndigo) {
                                            onOpenStage(recLab.mode, q.id)
                                        }
                                        if (labDoneEntry != null) {
                                            HairlineChip("试做一道未见新题", selected = true, accentColor = p.penGreen) {
                                                vm.openUnseenTransferFor(q)
                                            }
                                        }
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                        }

                        if (subs.isNotEmpty() && subs.any { it.ans.isNotBlank() }) {
                            subs.forEachIndexed { i, sub ->
                                if (sub.ans.isNotBlank()) {
                                    Text("第(${i + 1})问参考答案：", style = MaterialTheme.typography.labelMedium)
                                    MathFormulaView(text = sub.ans, mode = "math")
                                }
                            }
                        }

                        Text("解析精讲：", style = MaterialTheme.typography.labelMedium, color = p.penBlue)
                        MathFormulaView(text = q.explanation.ifBlank { "暂无文字解析，可点击下方唤起 AI 导师深度拆解。" }, mode = "math")

                        Spacer(Modifier.height(8.dp))
                        KnowledgeBadgeRow(kpIds, state.kpNameMap, onOpenKpDetail)

                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            HairlineChip("问 AI 深入拆解 / 变式", selected = true) { onOpenAiQuestion(q.id) }
                            HairlineChip("动态演示") { onOpenStage("anim", q.id) }
                        }
                    }
                }

                // Personal Note
                item {
                    PaperCard {
                        Text("本题复盘笔记", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(
                            value = noteDraft,
                            onValueChange = { noteDraft = it },
                            placeholder = { Text("写下易错细节、二级结论或模型口诀…") },
                            minLines = 2,
                            maxLines = 4,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(onClick = {
                                vm.saveNote(q.id, noteDraft)
                                vm.showToast("已保存本题笔记")
                            }) {
                                Text("保存笔记")
                            }
                        }
                    }
                }

                if (similarQs.isNotEmpty()) {
                    item {
                        PaperCard {
                            Text("同考点举一反三（${similarQs.size} 题）", style = MaterialTheme.typography.titleMedium)
                            Spacer(Modifier.height(8.dp))
                            similarQs.forEach { sq ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { vm.startSingleQuestion(sq.id) }
                                        .padding(vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        "[${sq.id}] ${stripInlineLatexForSummary(sq.stem).take(64)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = p.penBlue
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        if (isTablet) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {
                LazyColumn(
                    modifier = Modifier.weight(1.05f),
                    contentPadding = PaddingValues(start = 16.dp, top = 16.dp, bottom = 16.dp, end = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = primaryPane
                )
                LazyColumn(
                    modifier = Modifier.weight(0.95f),
                    contentPadding = PaddingValues(start = 8.dp, top = 16.dp, bottom = 16.dp, end = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = secondaryPane
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                primaryPane()
                secondaryPane()
            }
        }

        // Bottom Bar Prev / Next / Finish
        Surface(
            color = p.surface,
            tonalElevation = 0.dp,
            shadowElevation = if (p.isDark) 0.dp else 8.dp
        ) {
            Column {
                HorizontalDivider(thickness = 0.7.dp, color = p.hairlineBorder.copy(alpha = 0.7f))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = { vm.goQuestion(sess.currentIndex - 1) },
                        enabled = sess.currentIndex > 0,
                        modifier = Modifier
                            .weight(0.75f)
                            .heightIn(min = 44.dp),
                        shape = RoundedCornerShape(13.dp),
                        contentPadding = CompactButtonPadding,
                        border = BorderStroke(0.9.dp, if (sess.currentIndex > 0) p.hairlineBorder else p.hairlineBorder.copy(alpha = 0.4f))
                    ) {
                        SingleLineButtonText("上一题", color = if (sess.currentIndex > 0) p.inkPrimary else p.inkMuted)
                    }
                    if (sess.currentIndex < sess.questions.lastIndex) {
                        GradientPrimaryButton(
                            text = "下一题",
                            icon = Icons.AutoMirrored.Rounded.ArrowForward,
                            modifier = Modifier.weight(1.25f),
                            onClick = { vm.goQuestion(sess.currentIndex + 1) }
                        )
                    } else {
                        GradientPrimaryButton(
                            text = "交卷看总结",
                            icon = Icons.Rounded.CheckCircle,
                            colors = listOf(Color(0xFF047857), p.penGreen),
                            modifier = Modifier.weight(1.25f),
                            onClick = {
                                if (unansweredCount > 0) showFinishGuard = true
                                else vm.finishSession()
                            }
                        )
                    }
                }
            }
        }
    }

    if (showFinishGuard) {
        AlertDialog(
            onDismissRequest = { showFinishGuard = false },
            containerColor = p.surface,
            title = { Text("仍有题目未作答") },
            text = { Text("还有 $unansweredCount 题未作答，请选择继续作答、保存进度稍后再续练，或按当前进度查看总结。") },
            confirmButton = {
                TextButton(onClick = { showFinishGuard = false }) { Text("继续作答", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = {
                        showFinishGuard = false
                        vm.saveUnfinishedAndExit()
                        onExit()
                    }) { Text("保存退出") }
                    TextButton(onClick = {
                        showFinishGuard = false
                        vm.finishSession()
                    }) { Text("仍看总结", color = p.inkMuted) }
                }
            }
        )
    }

    if (showExitGuard) {
        AlertDialog(
            onDismissRequest = { showExitGuard = false },
            containerColor = p.surface,
            title = { Text("保存本次练习进度？") },
            text = { Text("当前已完成 ${sess.answeredCount}/${sess.questions.size} 题，保存后可从首页一键回到本题并保留输入。") },
            confirmButton = {
                TextButton(onClick = {
                    showExitGuard = false
                    vm.saveUnfinishedAndExit()
                    onExit()
                }) { Text("保存退出", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = { showExitGuard = false }) { Text("继续练习") }
                    TextButton(onClick = {
                        showExitGuard = false
                        if (!vm.exitSession()) onExit()
                    }) { Text("直接离开", color = p.penRed) }
                }
            }
        )
    }

    if (showNumericConflictDialog) {
        AlertDialog(
            onDismissRequest = { showNumericConflictDialog = false },
            containerColor = p.surface,
            title = { Text("验算结果与自评不一致") },
            text = { Text("有小问的自动数值验算未通过。你可以返回检查单位与符号，或仍按步骤思路保留自评（记录为半对/全对并附注提醒）。") },
            confirmButton = {
                TextButton(onClick = { showNumericConflictDialog = false }) {
                    Text("返回核对", color = p.penBlue, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    showNumericConflictDialog = false
                    vm.submitQuestionAnswer(q, "100%（与验算有差异）", 1.0, "自评复核")
                }) {
                    Text("保留自评", color = p.penAmber)
                }
            }
        )
    }

    if (showShareDialog) {
        val code = remember(sess.questions) {
            QuestionQueueEngine.encodeShareCode(sess.title, sess.questions.map { it.id })
        }
        ShareCodeDialog(
            initialCode = code,
            onDismiss = { showShareDialog = false },
            onImportCode = { vm.importShareCode(it) }
        )
    }

    preflightDialog?.let { report ->
        AlertDialog(
            onDismissRequest = { preflightDialog = null },
            containerColor = p.surface,
            title = { Text("导出前发现 ${report.issues.size} 题待处理") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    report.issues.take(8).forEach { iss ->
                        Text("${iss.qid}：${iss.reason}", style = MaterialTheme.typography.bodySmall, color = p.penRed)
                    }
                }
            },
            confirmButton = {
                if (report.cleanQuestions.isNotEmpty()) {
                    TextButton(onClick = {
                        val clean = report.cleanQuestions
                        preflightDialog = null
                        vm.exportSessionPdfAndShare(sess.title, clean)
                    }) { Text("移除异常题并导出 (${report.cleanQuestions.size}题)", color = p.penBlue, fontWeight = FontWeight.Bold) }
                }
            },
            dismissButton = {
                TextButton(onClick = { preflightDialog = null }) { Text("返回调整") }
            }
        )
    }
}

@Composable
private fun SessionTimerChip(vm: AppViewModel) {
    val p = LocalPaperColors.current
    val remainingSec by remember {
        vm.sessionState.map { it.remainingSeconds }.distinctUntilChanged()
    }.collectAsStateWithLifecycle(initialValue = null)

    remainingSec?.let { sec ->
        val m = sec / 60
        val s = sec % 60
        HairlineChip(
            text = "%02d:%02d".format(m, s),
            selected = true,
            accentColor = if (sec <= 120) p.penRed else p.penBlue
        )
    }
}

@Composable
private fun SessionSummaryView(
    vm: AppViewModel,
    state: UiState,
    onExit: () -> Unit,
    onRetryMistakes: (List<QuestionEntity>) -> Unit
) {
    val p = LocalPaperColors.current
    val haptic = LocalHapticFeedback.current
    val isTablet = LocalConfiguration.current.screenWidthDp >= 720
    // Masks out 1-second timer updates so question cards, WebViews, and ink canvas NEVER recompose every second
    val sess by remember {
        vm.sessionState.map { s ->
            if (s.remainingSeconds != null) s.copy(remainingSeconds = 0) else s
        }.distinctUntilChanged()
    }.collectAsStateWithLifecycle(initialValue = PracticeSessionState())

    BackHandler {
        if (!vm.exitSession()) onExit()
    }
    val summary = remember(sess.questions, sess.records) {
        PracticeSessionCoordinator.computeScoreSummary(sess)
    }
    val answered = sess.questions.mapNotNull { q ->
        val r = sess.records[q.id]
        if (r != null && r.submitted) q to r else null
    }
    val wrongItems = answered.filter { it.second.scoreRate < 0.8 }.map { it.first }
    val isMock = sess.mode == "mock"
    val gaugePct: Int? = if (isMock) summary.paperScorePct else summary.answeredAccuracyPct
    val statusLine = when {
        sess.timedOut -> "计时已到，系统已按全卷自动交卷并存档"
        summary.answeredCount == 0 -> "尚未作答，暂无正确率统计"
        summary.trueZeroMistake -> "全部独立答对且无提示无蒙猜"
        summary.unansweredCount > 0 && summary.wrongCount == 0 -> "还有 ${summary.unansweredCount} 题未作答，可稍后补齐"
        summary.assistedCorrectCount > 0 || summary.guessedCorrectCount > 0 ->
            "含借助提示 ${summary.assistedCorrectCount} 题、蒙猜 ${summary.guessedCorrectCount} 题，已排入无提示复测"
        else -> "共 ${summary.wrongCount} 题需订正，已排入复习计划"
    }
    var preflightReport by remember { mutableStateOf<PdfPreflightReport?>(null) }

    Column(modifier = Modifier.fillMaxSize().background(p.paper)) {
        PaperTopBar(title = "练习总结 · ${sess.title}", onBack = { if (!vm.exitSession()) onExit() })

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                GradientHeroCard(padding = 18.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        RadialScoreGauge(
                            progress = (gaugePct ?: 0) / 100f,
                            centerText = gaugePct?.let { "$it%" } ?: "—",
                            subLabel = if (isMock) "卷面得分" else if (gaugePct == null) "未作答" else "已答正确率",
                            size = 86.dp,
                            strokeWidth = 7.5.dp,
                            trackColor = Color.White.copy(alpha = 0.18f),
                            activeColors = listOf(p.accentCyan, p.accentGold)
                        )
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(if (isMock) "限时训练成绩单" else "本次练习总结", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Color.White)
                            Text(
                                if (isMock) {
                                    "卷面 ${"%.1f".format(summary.totalScorePoints)}/${summary.totalCount}（${summary.paperScorePct}%）· 已答 ${summary.answeredCount}/${summary.totalCount} · 答对 ${summary.correctCount} · 未答 ${summary.unansweredCount}"
                                } else {
                                    "已答 ${summary.answeredCount}/${summary.totalCount} · 答对 ${summary.correctCount}（独立 ${summary.independentCorrectCount}）· 需订正 ${summary.wrongCount} · 未答 ${summary.unansweredCount}"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.90f)
                            )
                            Text(
                                if (summary.answeredCount == 0) statusLine else "$statusLine · 平均 ${summary.avgSec} 秒/题",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White.copy(alpha = 0.80f)
                            )
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (wrongItems.isNotEmpty()) {
                            Surface(
                                modifier = Modifier
                                    .weight(1.1f)
                                    .heightIn(min = 42.dp)
                                    .bounceClick(scaleDown = 0.97f) { onRetryMistakes(wrongItems) },
                                shape = RoundedCornerShape(12.dp),
                                color = Color.White
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.Center
                                ) {
                                    Icon(Icons.Rounded.Replay, contentDescription = null, tint = p.penRed, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    SingleLineButtonText("重刷错题 (${wrongItems.size})", color = p.penRed)
                                }
                            }
                        }
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 42.dp)
                                .bounceClick(scaleDown = 0.97f) {
                                    vm.exportSessionPdfWithPreflight(sess.title, sess.questions) { rep ->
                                        preflightReport = rep
                                    }
                                },
                            shape = RoundedCornerShape(12.dp),
                            color = Color.White.copy(alpha = 0.16f),
                            border = BorderStroke(0.8.dp, Color.White.copy(alpha = 0.34f))
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                                SingleLineButtonText("导出 A4 PDF", color = Color.White)
                            }
                        }
                    }
                }
            }

            // Pace vs Accuracy Scatter Chart (X = seconds, Y = accuracy%)
            if (answered.isNotEmpty()) {
                item {
                    PaperCard {
                        Text("作答节奏 vs 得分率散点复盘", style = MaterialTheme.typography.titleMedium)
                        Text("左下方=秒错/粗心，右下方=耗时久却失分（模型卡点）", style = MaterialTheme.typography.bodySmall)
                        Spacer(Modifier.height(10.dp))
                        val maxSec = (answered.maxOf { it.second.durationMs } / 1000f).coerceAtLeast(30f)
                        Canvas(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(150.dp)
                                .background(p.surface, RoundedCornerShape(8.dp))
                                .border(1.dp, p.hairlineBorder, RoundedCornerShape(8.dp))
                        ) {
                            drawLine(
                                p.hairlineBorder,
                                Offset(16f, size.height - 20f),
                                Offset(size.width - 16f, size.height - 20f),
                                strokeWidth = 2f
                            )
                            answered.forEach { (_, rec) ->
                                val sec = (rec.durationMs / 1000f).coerceIn(0f, maxSec)
                                val x = 24f + (sec / maxSec) * (size.width - 48f)
                                val y = (size.height - 24f) - rec.scoreRate.toFloat() * (size.height - 48f)
                                val dotColor = when {
                                    rec.scoreRate >= 0.8 -> p.penGreen
                                    rec.scoreRate >= 0.4 -> p.penAmber
                                    else -> p.penRed
                                }
                                drawCircle(color = dotColor, radius = 9f, center = Offset(x, y))
                            }
                        }
                    }
                }
            }

            item {
                Button(
                    onClick = { if (!vm.exitSession()) onExit() },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = p.penBlue)
                ) {
                    Text("完成并返回")
                }
            }
        }
    }

    preflightReport?.let { report ->
        AlertDialog(
            onDismissRequest = { preflightReport = null },
            containerColor = p.surface,
            title = { Text("导出前发现 ${report.issues.size} 题待处理") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    report.issues.take(8).forEach { iss ->
                        Text("${iss.qid}：${iss.reason}", style = MaterialTheme.typography.bodySmall, color = p.penRed)
                    }
                }
            },
            confirmButton = {
                if (report.cleanQuestions.isNotEmpty()) {
                    TextButton(onClick = {
                        val clean = report.cleanQuestions
                        preflightReport = null
                        vm.exportSessionPdfAndShare(sess.title, clean)
                    }) { Text("移除异常题并导出 (${report.cleanQuestions.size}题)", color = p.penBlue, fontWeight = FontWeight.Bold) }
                }
            },
            dismissButton = {
                TextButton(onClick = { preflightReport = null }) { Text("返回调整") }
            }
        )
    }
}
