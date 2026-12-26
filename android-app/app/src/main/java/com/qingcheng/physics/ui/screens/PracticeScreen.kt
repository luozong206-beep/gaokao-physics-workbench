package com.qingcheng.physics.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size as ComposeSize
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.data.model.QuestionEntity
import com.qingcheng.physics.domain.engine.PdfPreflightReport
import com.qingcheng.physics.domain.engine.PhotoMistakeHelper
import com.qingcheng.physics.domain.engine.QuestionQualityGuard
import com.qingcheng.physics.domain.engine.QuestionQueueEngine
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*

@Composable
fun PracticeHubScreen(
    vm: AppViewModel,
    state: UiState,
    onOpenFlashcards: () -> Unit,
    onOpenDueReview: () -> Unit,
    onOpenDiagnostic: () -> Unit,
    onOpenMockExam: () -> Unit,
    onOpenCameraScan: () -> Unit,
    onStartFilteredSet: (title: String, list: List<QuestionEntity>) -> Unit
) {
    val p = LocalPaperColors.current
    var bucketFilter by remember { mutableStateOf("all") }
    var typeFilter by remember { mutableStateOf("all") }
    var bookFilter by remember { mutableStateOf("all") }
    var causeFilter by remember { mutableStateOf("") }
    var searchText by remember { mutableStateOf("") }
    var shareCodeToShow by remember { mutableStateOf<String?>(null) }
    var showMockChoice by remember { mutableStateOf(false) }
    var preflightReport by remember { mutableStateOf<PdfPreflightReport?>(null) }

    val mistakeQids = remember(state.reviewSummary.activeReviews) {
        state.reviewSummary.activeReviews.map { it.questionId }.toSet()
    }
    val notedQids = remember(state.progressA.notes) {
        state.progressA.notes.map { it.questionId }.toSet()
    }
    val playableQuestions = remember(state.questions) {
        QuestionQualityGuard.filterPlayable(state.questions)
    }
    val quarantinedCount = remember(state.questions) {
        state.questions.count { QuestionQualityGuard.isQuarantined(it.id) }
    }
    val (realN, simN, eliteN) = remember(state.questions) {
        Triple(
            state.questions.count { it.isReal },
            state.questions.count { it.sourceBucket == "sim" },
            state.questions.count { it.sourceBucket == "elite" }
        )
    }

    val duePhotoCount = remember(state.settings.photoReviewStateJson, state.progressB.photoMistakes) {
        val sched = PhotoMistakeHelper.parseReviewSchedule(state.settings.photoReviewStateJson)
        val now = System.currentTimeMillis()
        state.progressB.photoMistakes.count { pm ->
            val meta = sched[pm.id]
            meta != null && meta.dueAt <= now
        }
    }

    // T05: Single Source of Truth — compute baseFiltered BEFORE cause filter so cause tag counts
    // ALWAYS match the filtered list count 100%, even when combined with type/book/bucket/search filters!
    val baseFilteredBeforeCause = remember(
        playableQuestions,
        state.questions,
        state.questionKpSets,
        state.bookOfKp,
        bucketFilter,
        typeFilter,
        bookFilter,
        searchText,
        mistakeQids,
        state.progressA.bookmarkIds,
        notedQids
    ) {
        val basePool = if (bucketFilter == "quarantined") {
            state.questions.filter { QuestionQualityGuard.isQuarantined(it.id) }
        } else playableQuestions
        basePool.filter { q ->
            val okBucket = when (bucketFilter) {
                "real" -> q.sourceBucket == "real" || q.isReal
                "sim" -> q.sourceBucket == "sim"
                "elite" -> q.sourceBucket == "elite"
                "mistakes" -> mistakeQids.contains(q.id)
                "bookmarks" -> state.progressA.bookmarkIds.contains(q.id)
                "notes" -> notedQids.contains(q.id)
                "quarantined" -> true
                else -> true
            }
            if (!okBucket) return@filter false
            if (typeFilter != "all" && q.type != typeFilter) return@filter false
            if (bookFilter != "all") {
                val kpSet = state.questionKpSets[q.id].orEmpty()
                if (kpSet.none { state.bookOfKp[it] == bookFilter }) return@filter false
            }
            if (searchText.isNotBlank()) {
                val key = searchText.trim()
                if (!q.stem.contains(key, ignoreCase = true) &&
                    !q.id.equals(key, ignoreCase = true) &&
                    !q.source.contains(key, ignoreCase = true)
                ) return@filter false
            }
            true
        }
    }

    val scopedCauseCounts = remember(baseFilteredBeforeCause, state.reviewSummary.activeReviews, causeFilter) {
        val visibleIds = baseFilteredBeforeCause.map { it.id }.toSet()
        val counts = LinkedHashMap<String, MutableSet<String>>()
        for (r in state.reviewSummary.activeReviews) {
            if (!visibleIds.contains(r.questionId)) continue
            val tag = SpacedRepetitionEngine.normalizeCause(r.cause)
            counts.getOrPut(tag) { LinkedHashSet() }.add(r.questionId)
        }
        val list = counts.entries
            .sortedByDescending { it.value.size }
            .map { it.key to it.value.size }
            .toMutableList()
        if (causeFilter.isNotBlank() && list.none { it.first == causeFilter }) {
            list.add(0, causeFilter to 0)
        }
        list
    }

    val filtered = remember(baseFilteredBeforeCause, state.reviewSummary.activeReviews, causeFilter) {
        if (causeFilter.isBlank()) {
            baseFilteredBeforeCause
        } else {
            val causeMatchQids = state.reviewSummary.activeReviews
                .filter { SpacedRepetitionEngine.normalizeCause(it.cause) == causeFilter }
                .map { it.questionId }
                .toSet()
            baseFilteredBeforeCause.filter { causeMatchQids.contains(it.id) }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AtmosphericCanvasBackground()
        Column(modifier = Modifier.fillMaxSize()) {
            PaperTopBar(
                title = "题库精练与模拟考场",
                subtitle = "真题 $realN · 原创仿真 $simN · 精选模拟 $eliteN"
            )

            val previewList = remember(filtered) { filtered.take(50) }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Question Bank Composition Bar
                item(key = "comp_bar", contentType = "composition") {
                    val totalN = (realN + simN + eliteN).coerceAtLeast(1).toFloat()
                    PaperCard(padding = 14.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("题库构成一览", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text("共 ${state.questions.size} 题", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                        }
                        Spacer(Modifier.height(9.dp))
                        Canvas(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(RoundedCornerShape(999.dp))
                        ) {
                            val wReal = size.width * (realN / totalN)
                            val wSim = size.width * (simN / totalN)
                            val wElite = (size.width - wReal - wSim).coerceAtLeast(0f)
                            drawRect(p.penGreen, Offset.Zero, ComposeSize(wReal, size.height))
                            drawRect(p.accentGold, Offset(wReal, 0f), ComposeSize(wSim, size.height))
                            drawRect(p.penBlue, Offset(wReal + wSim, 0f), ComposeSize(wElite, size.height))
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            listOf(
                                Triple(p.penGreen, "真题", realN),
                                Triple(p.accentGold, "仿真", simN),
                                Triple(p.penBlue, "精选", eliteN),
                                Triple(p.penRed, "待复盘", mistakeQids.size)
                            ).forEach { (dotCol, label, count) ->
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Box(modifier = Modifier.size(7.dp).clip(RoundedCornerShape(2.dp)).background(dotCol))
                                    Text("$label $count", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                }
                            }
                        }
                    }
                }
            // 2x2 Bento Training Matrix
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BentoActionTile(
                            title = "错题复盘",
                            subtitle = "到期 ${state.reviewSummary.dueReviews.size} 题待巩固",
                            icon = Icons.Rounded.Replay,
                            accentColor = p.penBlue,
                            badge = if (state.reviewSummary.dueReviews.isNotEmpty()) "${state.reviewSummary.dueReviews.size}" else null,
                            featured = true,
                            modifier = Modifier.weight(1f),
                            onClick = onOpenDueReview
                        )
                        BentoActionTile(
                            title = "主动回忆闪卡",
                            subtitle = "艾宾浩斯翻卡记忆",
                            icon = Icons.Rounded.Style,
                            accentColor = p.penGreen,
                            modifier = Modifier.weight(1f),
                            onClick = onOpenFlashcards
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BentoActionTile(
                            title = "14 题限时训练",
                            subtitle = "60 分钟限时 · 可选练习",
                            icon = Icons.Rounded.Timer,
                            accentColor = p.penIndigo,
                            modifier = Modifier.weight(1f),
                            onClick = { showMockChoice = true }
                        )
                        BentoActionTile(
                            title = "30 题全书诊断",
                            subtitle = "全考点摸底画像",
                            icon = Icons.Rounded.Insights,
                            accentColor = p.penAmber,
                            modifier = Modifier.weight(1f),
                            onClick = onOpenDiagnostic
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        HairlineChip(
                            text = "导入口令 (PHYSQ1)",
                            icon = Icons.Rounded.QrCode2,
                            onClick = { shareCodeToShow = "" }
                        )
                        HairlineChip(
                            text = if (duePhotoCount > 0) "拍照错题 (${state.progressB.photoMistakes.size}·到期$duePhotoCount)" else "拍照错题 (${state.progressB.photoMistakes.size})",
                            icon = Icons.Rounded.PhotoCamera,
                            accentColor = if (duePhotoCount > 0) p.penAmber else p.penBlue,
                            onClick = onOpenCameraScan
                        )
                    }
                }
            }

            if (scopedCauseCounts.isNotEmpty()) {
                item {
                    PaperCard(padding = 14.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("错因标签筛选（随当前筛选联动）", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                Text("累计历史失误 ${state.reviewSummary.totalMissCount} 次 · 待复习 ${mistakeQids.size} 题", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            }
                            if (causeFilter.isNotBlank()) {
                                HairlineChip("清除过滤", accentColor = p.penRed) { causeFilter = "" }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            scopedCauseCounts.forEach { (cause, cnt) ->
                                HairlineChip(
                                    text = "$cause ($cnt)",
                                    selected = causeFilter == cause,
                                    accentColor = if (cnt == 0 && causeFilter == cause) p.inkMuted else p.penRed,
                                    onClick = {
                                        causeFilter = if (causeFilter == cause) "" else cause
                                    }
                                )
                            }
                        }
                    }
                }
            }

            // Unified Filter & Launch Dock
            item {
                PaperCard(padding = 15.dp) {
                    PillSearchBar(
                        value = searchText,
                        onValueChange = { searchText = it },
                        placeholder = "搜题号 / 题干关键字…"
                    )
                    Spacer(Modifier.height(12.dp))
                    Text("题库范围", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        listOf(
                            "all" to "全部",
                            "real" to "高考真题",
                            "sim" to "仿真题",
                            "elite" to "精选模拟",
                            "mistakes" to "错题本(${mistakeQids.size})",
                            "bookmarks" to "收藏(${state.progressA.bookmarkIds.size})",
                            "notes" to "有笔记(${notedQids.size})",
                            "quarantined" to "暂缓争议($quarantinedCount)"
                        ).forEach { (id, label) ->
                            HairlineChip(label, selected = bucketFilter == id) { bucketFilter = id }
                        }
                    }

                    Spacer(Modifier.height(10.dp))
                    Text("题型 & 册别", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        listOf(
                            "all" to "全题型",
                            "single" to "单选",
                            "multi" to "多选",
                            "experiment" to "实验",
                            "calculation" to "计算"
                        ).forEach { (id, label) ->
                            HairlineChip(label, selected = typeFilter == id) { typeFilter = id }
                        }
                        Spacer(Modifier.width(4.dp))
                        HairlineChip("全册", selected = bookFilter == "all") { bookFilter = "all" }
                        state.curriculum.books.forEach { b ->
                            HairlineChip(b.shortTitle, selected = bookFilter == b.id) { bookFilter = b.id }
                        }
                    }

                    Spacer(Modifier.height(14.dp))
                    GradientPrimaryButton(
                        text = "开刷当前集 (${filtered.size}题，限30)",
                        enabled = filtered.isNotEmpty(),
                        icon = Icons.Rounded.PlayArrow,
                        onClick = {
                            val sub = filtered.take(30)
                            onStartFilteredSet("精选组卷 (${sub.size}题)", sub)
                        }
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                val sub = filtered.take(25)
                                vm.exportSessionPdfWithPreflight("物理精选试卷 (${sub.size}题)", sub) { rep ->
                                    preflightReport = rep
                                }
                            },
                            enabled = filtered.isNotEmpty(),
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 40.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = CompactButtonPadding,
                            border = BorderStroke(0.8.dp, p.hairlineBorder)
                        ) {
                            Icon(Icons.Rounded.PictureAsPdf, contentDescription = null, tint = p.penBlue, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(5.dp))
                            SingleLineButtonText("导出 A4 PDF", color = p.penBlue)
                        }
                        OutlinedButton(
                            onClick = {
                                shareCodeToShow = QuestionQueueEngine.encodeShareCode(
                                    "自定义精练 (${filtered.size.coerceAtMost(40)}题)",
                                    filtered.take(40).map { it.id }
                                )
                            },
                            enabled = filtered.isNotEmpty(),
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 40.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = CompactButtonPadding,
                            border = BorderStroke(0.8.dp, p.hairlineBorder)
                        ) {
                            Icon(Icons.Rounded.QrCode2, contentDescription = null, tint = p.penBlue, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(5.dp))
                            SingleLineButtonText("生成试卷口令", color = p.penBlue)
                        }
                    }
                }
            }

            item(key = "preview_hdr", contentType = "header") {
                SectionHeader(title = "筛选结果预览 (${previewList.size} / ${filtered.size})")
            }

            items(previewList, key = { it.id }, contentType = { "q_preview" }) { q ->
                val stemSummary = remember(q.id) { stripInlineLatexForSummary(q.stem) }
                val accent = when (q.type) {
                    "multi" -> p.penIndigo
                    "experiment" -> p.penGreen
                    "calculation" -> p.penAmber
                    else -> p.penBlue
                }
                val typeLabel = when (q.type) {
                    "multi" -> "多选"
                    "experiment" -> "实验"
                    "calculation" -> "计算"
                    else -> "单选"
                }
                val hasFig = !q.figAsset.isNullOrBlank() || !q.figSvg.isNullOrBlank()
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .clickable {
                            onStartFilteredSet("题号直练 · ${q.id}", listOf(q))
                        },
                    shape = RoundedCornerShape(18.dp),
                    color = p.surface,
                    border = BorderStroke(0.8.dp, p.hairlineBorder.copy(alpha = if (p.isDark) 0.9f else 0.78f)),
                    shadowElevation = 0.dp
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .drawBehind {
                                drawRoundRect(
                                    color = accent,
                                    topLeft = Offset(0f, 12.dp.toPx()),
                                    size = ComposeSize(3.5.dp.toPx(), (size.height - 24.dp.toPx()).coerceAtLeast(8f)),
                                    cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx())
                                )
                            }
                            .padding(start = 15.dp, end = 14.dp, top = 12.dp, bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        text = q.id,
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = accent
                                    )
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(accent.copy(alpha = 0.12f))
                                            .padding(horizontal = 6.dp, vertical = 1.dp)
                                    ) {
                                        Text(typeLabel, style = MaterialTheme.typography.labelSmall, color = accent, fontWeight = FontWeight.SemiBold)
                                    }
                                    Text(
                                        text = q.source.ifBlank { "精选" },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = p.inkMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (hasFig) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(p.surfaceSubtle)
                                                .padding(horizontal = 5.dp, vertical = 1.dp)
                                        ) {
                                            Text("含图", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                        }
                                    }
                                }
                                if (mistakeQids.contains(q.id)) {
                                    HairlineChip("待复习", selected = true, accentColor = p.penRed)
                                }
                            }
                            Text(
                                text = stemSummary,
                                style = MaterialTheme.typography.bodySmall,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                color = p.inkPrimary
                            )
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(12.dp)) }
        }
        }
    }

    if (shareCodeToShow != null) {
        ShareCodeDialog(
            initialCode = shareCodeToShow.orEmpty(),
            onDismiss = { shareCodeToShow = null },
            onImportCode = { vm.importShareCode(it) }
        )
    }

    if (showMockChoice) {
        AlertDialog(
            onDismissRequest = { showMockChoice = false },
            containerColor = p.surface,
            title = { Text("14 题限时训练") },
            text = { Text("限时模式（60 分钟）在交卷前会隐藏提示、正确选项和即时解析；也可选择不限时练习模式。") },
            confirmButton = {
                TextButton(onClick = {
                    showMockChoice = false
                    vm.startMockExamSession(timed = true)
                }) { Text("开始限时 (60分钟)", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = {
                    showMockChoice = false
                    vm.startMockExamSession(timed = false)
                }) { Text("不限时练习") }
            }
        )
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
                    if (report.issues.size > 8) {
                        Text("…另有 ${report.issues.size - 8} 题存在缺项或争议", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                    }
                }
            },
            confirmButton = {
                if (report.cleanQuestions.isNotEmpty()) {
                    TextButton(onClick = {
                        val clean = report.cleanQuestions
                        preflightReport = null
                        vm.exportSessionPdfAndShare("物理精选试卷 (${clean.size}题)", clean)
                    }) { Text("移除异常题并导出 (${report.cleanQuestions.size}题)", color = p.penBlue, fontWeight = FontWeight.Bold) }
                }
            },
            dismissButton = {
                TextButton(onClick = { preflightReport = null }) { Text("返回调整") }
            }
        )
    }
}

@Composable
fun FlashcardScreen(
    vm: AppViewModel,
    state: UiState,
    onBack: () -> Unit,
    onOpenQuestion: (QuestionEntity) -> Unit
) {
    val p = LocalPaperColors.current
    val deck = remember(state.reviewSummary.activeReviews, state.progressA.bookmarkIds, state.questionMap) {
        val revIds = state.reviewSummary.activeReviews.map { it.questionId }
        val combined = (revIds + state.progressA.bookmarkIds).distinct()
        val qs = combined.mapNotNull { state.questionMap[it] }.filter { !it.needsFig }
        if (qs.isNotEmpty()) qs else state.questions.filter { !it.needsFig && it.isReal }.take(20)
    }

    var idx by remember { mutableIntStateOf(0) }
    var flipped by remember { mutableStateOf(false) }
    val cur = deck.getOrNull(idx.coerceIn(0, (deck.size - 1).coerceAtLeast(0)))

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = "错题主动回忆闪卡",
            subtitle = if (deck.isEmpty()) "暂无卡片" else "第 ${idx + 1} / ${deck.size} 张",
            onBack = onBack,
            actions = {
                if (cur != null) {
                    IconButton(onClick = {
                        vm.container.speech.speak(stripInlineLatexForSummary(cur.stem + " 答案 " + cur.answer))
                    }) {
                        Icon(Icons.AutoMirrored.Outlined.VolumeUp, contentDescription = "朗读", tint = p.penBlue)
                    }
                }
            }
        )

        if (cur == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("暂无可用的闪卡题目", color = p.inkMuted)
            }
            return
        }

        val cardProgress = (idx + 1f) / deck.size.coerceAtLeast(1)
        LinearProgressIndicator(
            progress = { cardProgress },
            modifier = Modifier
                .fillMaxWidth()
                .height(3.dp),
            color = p.penBlue,
            trackColor = p.hairlineBorder.copy(alpha = 0.5f)
        )

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(22.dp),
                    color = p.surface,
                    border = BorderStroke(0.8.dp, p.hairlineBorder),
                    shadowElevation = if (p.isDark) 0.dp else 4.dp
                ) {
                    Column {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(4.dp)
                                .background(Brush.horizontalGradient(listOf(p.penBlueDeep, p.penBlue, p.penIndigo)))
                        )
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                HairlineChip("${cur.id} · ${cur.source.ifBlank { "精选" }}", selected = true)
                                Text("正面题干", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            }
                            Spacer(Modifier.height(10.dp))
                            key(cur.id) {
                                MathFormulaView(text = cur.stem, mode = "math")
                                if (!cur.figAsset.isNullOrBlank() || !cur.figSvg.isNullOrBlank()) {
                                    Spacer(Modifier.height(10.dp))
                                    QuestionFigureBox(figAsset = cur.figAsset, figSvg = cur.figSvg)
                                }
                            }
                        }
                    }
                }
            }

            if (!flipped) {
                item {
                    Box(modifier = Modifier.padding(vertical = 12.dp)) {
                        GradientPrimaryButton(
                            text = "回忆关键方程后，点击翻面核对",
                            icon = Icons.Rounded.Visibility,
                            onClick = { flipped = true }
                        )
                    }
                }
            } else {
                item {
                    ReferencePaperBox(title = "标准答案 & 核心突破") {
                        Text(
                            "参考答案：${cur.answer.ifBlank { "见详细推导" }}",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = p.penGreen
                        )
                        if (cur.explanation.isNotBlank()) {
                            Spacer(Modifier.height(8.dp))
                            MathFormulaView(text = cur.explanation, mode = "math")
                        }
                        Spacer(Modifier.height(10.dp))
                        HairlineChip("进入完整作答页", icon = Icons.AutoMirrored.Rounded.OpenInNew, selected = true) {
                            onOpenQuestion(cur)
                        }
                    }
                }
            }
        }

        Surface(
            color = p.surface,
            tonalElevation = 0.dp,
            shadowElevation = if (p.isDark) 0.dp else 6.dp
        ) {
            Column {
                HorizontalDivider(thickness = 0.7.dp, color = p.hairlineBorder.copy(alpha = 0.7f))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            vm.submitQuestionAnswer(cur, "flash_hard", 0.0, "概念生疏")
                            flipped = false
                            idx = (idx + 1) % deck.size
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 42.dp),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = CompactButtonPadding,
                        border = BorderStroke(0.9.dp, p.penRed.copy(alpha = 0.45f))
                    ) {
                        SingleLineButtonText("重学 (1天后)", color = p.penRed)
                    }
                    OutlinedButton(
                        onClick = {
                            vm.submitQuestionAnswer(cur, "flash_mid", 0.6, "思路不稳")
                            flipped = false
                            idx = (idx + 1) % deck.size
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 42.dp),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = CompactButtonPadding,
                        border = BorderStroke(0.9.dp, p.penAmber.copy(alpha = 0.45f))
                    ) {
                        SingleLineButtonText("模糊", color = p.penAmber)
                    }
                    Button(
                        onClick = {
                            val existing = state.progressA.reviews.find { it.questionId == cur.id }
                            if (existing != null) {
                                val next = SpacedRepetitionEngine.nextReview(
                                    existing = existing,
                                    questionId = cur.id,
                                    correct = true,
                                    cause = "",
                                    confidence = "sure",
                                    hintLevel = 0,
                                    intervals = vm.container.assets.intervals
                                )
                                if (next != null) {
                                    vm.submitQuestionAnswer(cur, "flash_ok", 1.0)
                                }
                            } else {
                                vm.submitQuestionAnswer(cur, "flash_ok", 1.0)
                            }
                            flipped = false
                            idx = (idx + 1) % deck.size
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 42.dp),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = CompactButtonPadding,
                        colors = ButtonDefaults.buttonColors(containerColor = p.penGreen)
                    ) {
                        SingleLineButtonText("掌握过关", color = Color.White)
                    }
                }
            }
        }
    }
}
