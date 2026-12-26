package com.qingcheng.physics.ui.screens

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.PracticeSessionCoordinator
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.sin

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(
    vm: AppViewModel,
    state: UiState,
    onOpenDueReview: () -> Unit,
    onOpenDiagnostic: () -> Unit,
    onOpenAdaptive: () -> Unit,
    onOpenCameraScan: () -> Unit,
    onOpenAiTutor: (mode: String) -> Unit,
    onOpenKpDetail: (kpId: String) -> Unit,
    onOpenFormulaWall: () -> Unit,
    onOpenExperiments: () -> Unit,
    onOpenSingleQuestion: (qid: String) -> Unit,
    onOpenPracticeTab: () -> Unit = {}
) {
    val p = LocalPaperColors.current
    var showSearch by remember { mutableStateOf(false) }
    var expandAllPlanDays by remember { mutableStateOf(false) }

    val unfinishedMeta = remember(state.settings.unfinishedSessionJson) {
        PracticeSessionCoordinator.inspectUnfinished(state.settings.unfinishedSessionJson)
    }

    val examDays = remember(vm.container.assets.meta.examDate) {
        runCatching {
            val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            val target = sdf.parse(vm.container.assets.meta.examDate)?.time ?: return@runCatching 180L
            max(0L, (target - System.currentTimeMillis()) / 86_400_000L)
        }.getOrDefault(180L)
    }

    val roiList = remember(state.mastery) {
        if (state.mastery.gapList.isNotEmpty()) {
            state.mastery.gapList.take(5)
        } else {
            state.mastery.kpStatus.values.sortedByDescending { it.frequency }.take(5)
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AtmosphericCanvasBackground()
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 104.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
        // Editorial Masthead
        item {
            Spacer(Modifier.statusBarsPadding())
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = "物理工作台",
                        style = MaterialTheme.typography.headlineMedium,
                        color = p.inkPrimary
                    )
                    Text(
                        text = "${state.curriculum.kps.size} 考点 · ${state.curriculum.formulas.size} 公式 · ${state.questions.size} 题",
                        style = MaterialTheme.typography.bodySmall,
                        color = p.inkMuted
                    )
                }
                if (!state.settings.hideCountdown) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = p.penBlueSoft,
                        border = BorderStroke(0.8.dp, p.penBlue.copy(alpha = 0.30f))
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.CalendarToday,
                                contentDescription = null,
                                tint = p.penBlue,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = "高考 $examDays 天",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = p.penBlue,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                }
            }
        }

        // Floating Capsule Search Trigger
        item {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .bounceClick(scaleDown = 0.985f) { showSearch = true },
                shape = RoundedCornerShape(999.dp),
                color = p.surface,
                border = BorderStroke(0.8.dp, p.hairlineBorder),
                shadowElevation = if (p.isDark) 0.dp else 2.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 15.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Search,
                        contentDescription = null,
                        tint = p.penBlue,
                        modifier = Modifier.size(19.dp)
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = "全库秒查：考点 / 47 公式 / 16 实验 / 1174 题号…",
                        style = MaterialTheme.typography.bodySmall,
                        color = p.inkMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        // T07: Honest Observatory Hero Dashboard — 1 primary CTA matching 4 real states, NO fake 45 score!
        item {
            val dueN = state.reviewSummary.dueReviews.size
            val today = state.reviewSummary.todayCount
            val goal = state.settings.dailyGoal.coerceAtLeast(1)
            val pct = (today.toFloat() / goal).coerceIn(0f, 1f)
            val measuredScore = state.mastery.predictedScore
            val hasAttempts = state.mastery.validAttemptCount > 0
            val firstDue = state.reviewSummary.dueReviews.firstOrNull()
            val firstDueTopic = firstDue?.let { rev ->
                val q = state.questionMap[rev.questionId]
                val kpTitle = q?.kpsCsv?.split(",")?.firstOrNull()?.let { state.kpNameMap[it] }
                kpTitle ?: rev.questionId
            }
            val nextDueFmt = remember(state.reviewSummary.nextDueAt) {
                state.reviewSummary.nextDueAt?.let {
                    SimpleDateFormat("MM-dd HH:mm", Locale.US).format(Date(it))
                }
            }

            // 4-state single-CTA machine
            val heroTitle: String
            val heroSub: String
            val heroFacts: String
            val primaryLabel: String
            val primaryAction: () -> Unit

            when {
                unfinishedMeta != null -> {
                    heroTitle = "上次练习尚未完成"
                    heroSub = "${unfinishedMeta.title} · 已完成 ${unfinishedMeta.answeredCount}/${unfinishedMeta.totalCount} 题"
                    heroFacts = if (dueN > 0) "另有 $dueN 道到期错题待复习（可先完成当前进度）" else "点击直接回到第 ${unfinishedMeta.currentIndex + 1} 题并保留输入"
                    primaryLabel = "继续练习（${unfinishedMeta.answeredCount}/${unfinishedMeta.totalCount}）"
                    primaryAction = { vm.resumeUnfinishedSession() }
                }
                !hasAttempts -> {
                    heroTitle = "今天从 5 道基础题开始"
                    heroSub = "尚未答题 · 暂不估算分数，先定位薄弱考点"
                    heroFacts = "预计用时 5–8 分钟，优先单选基础题，可随时跳过或改章节"
                    primaryLabel = "先做 5 道基础题"
                    primaryAction = { vm.startStarterSession(5) }
                }
                dueN > 0 -> {
                    heroTitle = "今天复习 $dueN 题"
                    heroSub = "先看 ${firstDueTopic ?: "待复习错题"}（${firstDue?.cause?.ifBlank { "待确认" } ?: "错题复测"}）"
                    heroFacts = "已练 ${state.mastery.testedCount} 个考点 · ${state.mastery.independentCorrectCount} 题独立完成 · ${state.mastery.assistedCorrectCount} 题借助提示/猜对"
                    primaryLabel = "开始复习 ($dueN 题)"
                    primaryAction = onOpenDueReview
                }
                else -> {
                    heroTitle = "今天已完成"
                    heroSub = if (nextDueFmt != null) "下一次复习安排：$nextDueFmt" else "当前无到期错题 · 今日已练 $today/$goal 题"
                    heroFacts = "已练 ${state.mastery.testedCount} 个考点 · ${state.mastery.independentCorrectCount} 题独立完成 · ${state.mastery.assistedCorrectCount} 题借助提示/猜对"
                    primaryLabel = "自主选练"
                    primaryAction = onOpenPracticeTab
                }
            }

            GradientHeroCard(padding = 18.dp) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    HomeHeroWaveCanvas(
                        accentCyan = p.accentCyan,
                        accentGold = p.accentGold,
                        modifier = Modifier.matchParentSize()
                    )
                    Column {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(16.dp)
                        ) {
                            RadialScoreGauge(
                                progress = (measuredScore ?: 0) / 100f,
                                centerText = measuredScore?.let { "$it%" } ?: "待测",
                                subLabel = if (measuredScore == null) "尚未测评" else "已测均分",
                                size = 86.dp,
                                strokeWidth = 7.5.dp,
                                trackColor = Color.White.copy(alpha = 0.18f),
                                activeColors = listOf(p.accentCyan, p.accentGold)
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = heroTitle,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    if (state.reviewSummary.streakDays > 0) {
                                        Spacer(Modifier.width(6.dp))
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(p.accentGold.copy(alpha = 0.22f))
                                                .border(0.6.dp, p.accentGold.copy(alpha = 0.55f), RoundedCornerShape(999.dp))
                                                .padding(horizontal = 8.dp, vertical = 3.dp)
                                        ) {
                                            Text(
                                                text = "连胜 ${state.reviewSummary.streakDays} 天",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = p.accentGold,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                }
                                Text(
                                    text = heroSub,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color.White.copy(alpha = 0.90f),
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (hasAttempts) {
                                    LinearProgressIndicator(
                                        progress = { pct },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(6.dp)
                                            .clip(RoundedCornerShape(999.dp)),
                                        color = p.accentCyan,
                                        trackColor = Color.White.copy(alpha = 0.18f)
                                    )
                                }
                                Text(
                                    text = heroFacts,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White.copy(alpha = 0.74f),
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        Spacer(Modifier.height(14.dp))
                        // Single primary action on the hero card
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .bounceClick(scaleDown = 0.97f, onClick = primaryAction),
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                                SingleLineButtonText(text = primaryLabel, color = Color(0xFF0E1525))
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            if (unfinishedMeta != null) {
                                Text(
                                    "放弃未完成进度",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White.copy(alpha = 0.75f),
                                    modifier = Modifier.clickable { vm.discardUnfinishedSession() }.padding(vertical = 4.dp)
                                )
                            }
                            if (dueN > 5 && unfinishedMeta == null) {
                                Text(
                                    "题多？先分段复习 5 题",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = p.accentCyan,
                                    modifier = Modifier.clickable { vm.startDueReviewSession(limit = 5) }.padding(vertical = 4.dp)
                                )
                            }
                            if (!hasAttempts && unfinishedMeta == null) {
                                Text(
                                    "改选章节",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = p.accentCyan,
                                    modifier = Modifier.clickable { vm.resetOnboarding() }.padding(vertical = 4.dp)
                                )
                            }
                            Text(
                                "自主去题库选题",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White.copy(alpha = 0.80f),
                                modifier = Modifier.clickable(onClick = onOpenPracticeTab).padding(vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }

        // Asymmetric Bento Studio Grid
        item {
            SectionHeader(title = "纸笔协同 & AI 工具台")
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // Dark Optical Scanner Preview Tile with Live Scan Beam & L-Reticles
                Surface(
                    modifier = Modifier
                        .weight(1.06f)
                        .height(160.dp)
                        .bounceClick(scaleDown = 0.97f, onClick = onOpenCameraScan),
                    shape = RoundedCornerShape(22.dp),
                    color = Color(0xFF10192B),
                    border = BorderStroke(0.8.dp, p.accentCyan.copy(alpha = 0.35f)),
                    shadowElevation = if (p.isDark) 0.dp else 5.dp
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(listOf(Color(0xFF15223B), Color(0xFF0B1220)))
                            )
                    ) {
                        HomeScannerBeamCanvas(
                            accentCyan = p.accentCyan,
                            modifier = Modifier.matchParentSize()
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(14.dp),
                            verticalArrangement = Arrangement.SpaceBetween
                        ) {
                            IconMedallion(
                                icon = Icons.Rounded.PhotoCamera,
                                tint = p.accentCyan,
                                size = 44.dp,
                                iconSize = 23.dp,
                                containerColor = p.accentCyan.copy(alpha = 0.16f)
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(p.accentCyan.copy(alpha = 0.18f))
                                        .padding(horizontal = 7.dp, vertical = 2.dp)
                                ) {
                                    Text(
                                        text = "DocAligner + OCR",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = p.accentCyan,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                                Text(
                                    text = "拍题 / 扫描",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White
                                )
                                Text(
                                    text = "透视矫正与分题精析",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White.copy(alpha = 0.68f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }

                // Right stacked 2 Bento Tiles
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    CompactHorizontalBento(
                        title = "费曼讲题",
                        sub = "语音逻辑评分",
                        icon = Icons.Rounded.RecordVoiceOver,
                        tint = p.penGreen,
                        modifier = Modifier.height(76.dp),
                        onClick = { onOpenAiTutor("feynman") }
                    )
                    CompactHorizontalBento(
                        title = "AI 深度精讲",
                        sub = "一题多解 / 变式",
                        icon = Icons.Rounded.AutoAwesome,
                        tint = p.penAmber,
                        modifier = Modifier.height(76.dp),
                        onClick = { onOpenAiTutor("chat") }
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                CompactHorizontalBento(
                    title = "公式背诵墙",
                    sub = "${state.curriculum.formulas.size} 个核心公式",
                    icon = Icons.Rounded.Functions,
                    tint = p.penIndigo,
                    modifier = Modifier.weight(1f).height(64.dp),
                    onClick = onOpenFormulaWall
                )
                CompactHorizontalBento(
                    title = "高考高频实验",
                    sub = "${state.curriculum.experiments.size} 个必考实验",
                    icon = Icons.Rounded.Science,
                    tint = p.penGreen,
                    modifier = Modifier.weight(1f).height(64.dp),
                    onClick = onOpenExperiments
                )
            }
        }

        // 7-Day Sprint Plan Card
        item {
            PaperCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("能力画像 & 7 日冲刺计划", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "基于掌握度与考纲频次自动编排每日任务",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    HairlineChip(
                        text = "生成计划",
                        selected = true,
                        icon = Icons.Rounded.AutoFixHigh,
                        onClick = { vm.generateAdaptive7DayPlan() }
                    )
                }
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = onOpenDiagnostic,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 40.dp),
                    shape = RoundedCornerShape(12.dp),
                    contentPadding = CompactButtonPadding,
                    border = BorderStroke(0.9.dp, p.penBlue.copy(alpha = 0.45f))
                ) {
                    Icon(Icons.Rounded.Analytics, contentDescription = null, tint = p.penBlue, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    SingleLineButtonText("开启 30 题全书诊断摸底", color = p.penBlue)
                }

                if (state.progressB.planDays.isNotEmpty()) {
                    Spacer(Modifier.height(10.dp))
                    HorizontalDivider(thickness = 0.6.dp, color = p.hairlineBorder.copy(alpha = 0.7f))
                    Spacer(Modifier.height(6.dp))
                    val displayedDays = if (expandAllPlanDays) state.progressB.planDays else state.progressB.planDays.take(4)
                    displayedDays.forEach { day ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { vm.startPlanDaySession(day) }
                                .padding(vertical = 8.dp, horizontal = 4.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "${day.date.takeLast(5)} · ${day.title}${if (day.done) "（已完成）" else ""}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Medium,
                                        color = if (day.done) p.penGreen else p.inkPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        day.note,
                                        style = MaterialTheme.typography.bodySmall,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Spacer(Modifier.width(6.dp))
                                HairlineChip(if (day.done) "再练" else "开练", selected = !day.done) {
                                    vm.startPlanDaySession(day)
                                }
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                HairlineChip(
                                    text = if (day.done) "撤销完成" else "已线下学过",
                                    accentColor = if (day.done) p.inkMuted else p.penGreen,
                                    onClick = { vm.togglePlanDayDone(day) }
                                )
                                if (day.kpId.isNotBlank()) {
                                    HairlineChip("看考点详情") { onOpenKpDetail(day.kpId) }
                                }
                            }
                        }
                        HorizontalDivider(thickness = 0.5.dp, color = p.hairlineBorder.copy(alpha = 0.5f))
                    }
                    if (state.progressB.planDays.size > 4) {
                        TextButton(
                            onClick = { expandAllPlanDays = !expandAllPlanDays },
                            modifier = Modifier.align(Alignment.CenterHorizontally)
                        ) {
                            Text(
                                if (expandAllPlanDays) "收起部分日程" else "展开全部 ${state.progressB.planDays.size} 天计划",
                                color = p.penBlue
                            )
                        }
                    }
                }
            }
        }

        // Weak KP ROI Top List with Mini Radial Gauges
        item {
            SectionHeader(
                title = "高性价比提分靶点（ROI 排行）",
                actionLabel = if (state.mastery.gapList.isNotEmpty()) "一键刷弱项" else null,
                onAction = onOpenAdaptive
            )
        }

        items(roiList, key = { it.kpId }, contentType = { "roi_item" }) { kpStat ->
            val statusColor = when (kpStat.status) {
                "weak" -> p.penRed
                "ok" -> p.penGreen
                "mid" -> p.penAmber
                else -> p.inkMuted
            }
            val gaugeVal = if (kpStat.attemptCount == 0) 0f else (kpStat.pct / 100f).coerceIn(0f, 1f)
            PaperCard(onClick = { onOpenKpDetail(kpStat.kpId) }, padding = 13.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    RadialScoreGauge(
                        progress = gaugeVal,
                        centerText = if (kpStat.attemptCount == 0) "待测" else "${kpStat.pct}%",
                        size = 44.dp,
                        strokeWidth = 4.dp,
                        trackColor = statusColor.copy(alpha = 0.16f),
                        activeColors = listOf(statusColor, statusColor),
                        textColor = statusColor
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            kpStat.title,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${kpStat.bookShort} · 高频权重 ${kpStat.frequency} · 已做 ${kpStat.attemptCount} 题",
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Icon(
                        imageVector = Icons.Rounded.ChevronRight,
                        contentDescription = null,
                        tint = p.inkMuted,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
        }

        item { Spacer(Modifier.height(12.dp)) }
    }
    }

    if (showSearch) {
        SearchSheetDialog(
            vm = vm,
            state = state,
            onDismiss = { showSearch = false },
            onOpenKp = {
                showSearch = false
                onOpenKpDetail(it)
            },
            onOpenQuestion = {
                showSearch = false
                onOpenSingleQuestion(it)
            },
            onOpenFormulaWall = {
                showSearch = false
                onOpenFormulaWall()
            },
            onOpenExperiments = {
                showSearch = false
                onOpenExperiments()
            }
        )
    }
}

@Composable
private fun HomeHeroWaveCanvas(
    accentCyan: Color,
    accentGold: Color,
    modifier: Modifier = Modifier
) {
    val inf = rememberInfiniteTransition(label = "homeHeroWave")
    val wavePhaseState = inf.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(tween(4200, easing = LinearEasing), RepeatMode.Restart),
        label = "heroWavePhase"
    )
    val path = remember { Path() }
    val waveColor = remember(accentCyan) { accentCyan.copy(alpha = 0.14f) }
    val dotColor = remember(accentGold) { accentGold.copy(alpha = 0.65f) }

    Canvas(modifier = modifier) {
        val wavePhase = wavePhaseState.value
        val w = size.width
        val h = size.height
        val amp = 14.dp.toPx()
        path.reset()
        for (i in 0..48) {
            val t = i / 48f
            val x = w * t
            val y = h * 0.48f + sin(t * 2.5 * PI + wavePhase).toFloat() * amp
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(
            path = path,
            color = waveColor,
            style = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round)
        )
        val ptT = (wavePhase / (2.0 * PI)).toFloat()
        val px = w * ptT
        val py = h * 0.48f + sin(ptT * 2.5 * PI + wavePhase).toFloat() * amp
        drawCircle(color = dotColor, radius = 3.dp.toPx(), center = Offset(px, py))
    }
}

@Composable
private fun HomeScannerBeamCanvas(
    accentCyan: Color,
    modifier: Modifier = Modifier
) {
    val inf = rememberInfiniteTransition(label = "homeScanBeam")
    val scanPosState = inf.animateFloat(
        initialValue = 0.14f,
        targetValue = 0.86f,
        animationSpec = infiniteRepeatable(tween(2100, easing = LinearEasing), RepeatMode.Reverse),
        label = "scanBeam"
    )
    val reticleColor = remember(accentCyan) { accentCyan.copy(alpha = 0.72f) }
    val beamBrush = remember(accentCyan) {
        Brush.horizontalGradient(
            listOf(Color.Transparent, accentCyan.copy(alpha = 0.55f), Color.Transparent)
        )
    }

    Canvas(modifier = modifier) {
        val sw = 2.dp.toPx()
        val len = 14.dp.toPx()
        val right = size.width - 14.dp.toPx()
        val top = 14.dp.toPx()
        drawLine(reticleColor, Offset(right - len, top), Offset(right, top), sw, StrokeCap.Round)
        drawLine(reticleColor, Offset(right, top), Offset(right, top + len), sw, StrokeCap.Round)
        val bot = size.height - 14.dp.toPx()
        drawLine(reticleColor, Offset(right - len, bot), Offset(right, bot), sw, StrokeCap.Round)
        drawLine(reticleColor, Offset(right, bot - len), Offset(right, bot), sw, StrokeCap.Round)

        val beamY = size.height * scanPosState.value
        drawLine(
            brush = beamBrush,
            start = Offset(10.dp.toPx(), beamY),
            end = Offset(size.width - 10.dp.toPx(), beamY),
            strokeWidth = 1.6.dp.toPx()
        )
    }
}

@Composable
private fun CompactHorizontalBento(
    title: String,
    sub: String,
    icon: ImageVector,
    tint: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val p = LocalPaperColors.current
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .bounceClick(scaleDown = 0.97f, onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        color = p.surface,
        border = BorderStroke(0.8.dp, p.hairlineBorder.copy(alpha = if (p.isDark) 0.9f else 0.78f)),
        shadowElevation = if (p.isDark) 0.dp else 2.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            IconMedallion(icon = icon, tint = tint, size = 36.dp, iconSize = 19.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = p.inkPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = sub,
                    style = MaterialTheme.typography.labelSmall,
                    color = p.inkMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}

@Composable
private fun SearchSheetDialog(
    vm: AppViewModel,
    state: UiState,
    onDismiss: () -> Unit,
    onOpenKp: (String) -> Unit,
    onOpenQuestion: (String) -> Unit,
    onOpenFormulaWall: () -> Unit,
    onOpenExperiments: () -> Unit
) {
    val p = LocalPaperColors.current
    val res by vm.searchResults.collectAsStateWithLifecycle()
    var q by remember { mutableStateOf(res.query) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.surface,
        shape = RoundedCornerShape(22.dp),
        title = { Text("全库秒查", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(modifier = Modifier.heightIn(max = 440.dp)) {
                PillSearchBar(
                    value = q,
                    onValueChange = {
                        q = it
                        vm.performSearch(it)
                    },
                    placeholder = "如：牛顿第二定律、洛伦兹力、R141…"
                )
                Spacer(Modifier.height(10.dp))
                LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (res.kps.isNotEmpty()) {
                        item { Text("知识点 (${res.kps.size})", style = MaterialTheme.typography.labelMedium, color = p.penBlue, fontWeight = FontWeight.Bold) }
                        items(res.kps) { kp ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(p.surfaceSubtle)
                                    .clickable { onOpenKp(kp.id) }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("${kp.title} (${kp.bookShort})", style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                    if (res.formulas.isNotEmpty()) {
                        item { Text("公式 (${res.formulas.size})", style = MaterialTheme.typography.labelMedium, color = p.penGreen, fontWeight = FontWeight.Bold) }
                        items(res.formulas) { f ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(p.surfaceSubtle)
                                    .clickable { onOpenFormulaWall() }
                                    .padding(10.dp)
                            ) {
                                Text("${f.name}: ${stripInlineLatexForSummary(f.expression)}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    if (res.experiments.isNotEmpty()) {
                        item { Text("实验 (${res.experiments.size})", style = MaterialTheme.typography.labelMedium, color = p.penAmber, fontWeight = FontWeight.Bold) }
                        items(res.experiments) { e ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(p.surfaceSubtle)
                                    .clickable { onOpenExperiments() }
                                    .padding(10.dp)
                            ) {
                                Text(e.title, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                    if (res.questions.isNotEmpty()) {
                        item { Text("题目 (${res.questions.size})", style = MaterialTheme.typography.labelMedium, color = p.penRed, fontWeight = FontWeight.Bold) }
                        items(res.questions.take(20)) { question ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(p.surfaceSubtle)
                                    .clickable { onOpenQuestion(question.id) }
                                    .padding(10.dp)
                            ) {
                                Text(
                                    "[${question.id}] ${stripInlineLatexForSummary(question.stem).take(72)}",
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                    if (q.isNotBlank() && res.kps.isEmpty() && res.formulas.isEmpty() && res.experiments.isEmpty() && res.questions.isEmpty()) {
                        item {
                            Text("未匹配到结果，请换个关键词试试", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("完成", color = p.penBlue, fontWeight = FontWeight.Bold) }
        }
    )
}
