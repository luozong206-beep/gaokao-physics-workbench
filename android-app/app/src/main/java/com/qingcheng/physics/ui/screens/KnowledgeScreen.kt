package com.qingcheng.physics.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.data.model.BookEntity
import com.qingcheng.physics.data.model.ExperimentDto
import com.qingcheng.physics.data.model.KnowledgePointEntity
import com.qingcheng.physics.domain.engine.MasteryEngine
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*

private fun parseAccentHex(hex: String, fallback: Color): Color = runCatching {
    Color(android.graphics.Color.parseColor(hex))
}.getOrDefault(fallback)

@Composable
fun KnowledgeHubScreen(
    vm: AppViewModel,
    state: UiState,
    initialSection: String = "books",
    onOpenKpDetail: (String) -> Unit
) {
    val p = LocalPaperColors.current
    var section by remember(initialSection) { mutableStateOf(initialSection) }
    var selectedBookId by remember { mutableStateOf(state.curriculum.books.firstOrNull()?.id ?: "B1") }

    LaunchedEffect(state.curriculum.books) {
        if (state.curriculum.books.isNotEmpty() && state.curriculum.books.none { it.id == selectedBookId }) {
            selectedBookId = state.curriculum.books.first().id
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AtmosphericCanvasBackground()
        Column(modifier = Modifier.fillMaxSize()) {
            PaperTopBar(
                title = "知识图谱与辞典",
                subtitle = "人教版 6 册 · ${state.curriculum.kps.size} 考点 · ${state.curriculum.formulas.size} 公式 · ${state.curriculum.experiments.size} 实验"
            )

            SegmentedPillBar(
                items = listOf(
                    "books" to "教材目录",
                    "formulas" to "公式墙",
                    "experiments" to "实验",
                    "handbooks" to "手册"
                ),
                selectedId = section,
                onSelect = { section = it },
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
            )

            when (section) {
                "books" -> BooksTreeView(
                    vm = vm,
                    state = state,
                    selectedBookId = selectedBookId,
                    onSelectBook = { selectedBookId = it },
                    onOpenKpDetail = onOpenKpDetail
                )
                "formulas" -> FormulaWallContent(vm = vm, state = state, onOpenKpDetail = onOpenKpDetail)
                "experiments" -> ExperimentsContent(vm = vm, state = state, onOpenKpDetail = onOpenKpDetail)
                else -> HandbooksContent(vm = vm, state = state)
            }
        }
    }
}

@Composable
private fun BooksTreeView(
    vm: AppViewModel,
    state: UiState,
    selectedBookId: String,
    onSelectBook: (String) -> Unit,
    onOpenKpDetail: (String) -> Unit
) {
    val p = LocalPaperColors.current
    val books = state.curriculum.books
    val book: BookEntity? = remember(books, selectedBookId) {
        books.find { it.id == selectedBookId } ?: books.firstOrNull()
    }
    val units = remember(book?.id, book?.unitsJson) {
        book?.let { vm.parseBookUnits(it) }.orEmpty()
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // 3D-Lit Illustrated Physics Textbook Shelf
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            books.forEachIndexed { bIdx, b ->
                val pct = state.mastery.bookProgressPct[b.id] ?: 0
                val selected = b.id == selectedBookId
                val accent = parseAccentHex(b.accentHex, p.penBlue)
                val coverDark = Color(
                    red = (accent.red * 0.42f).coerceIn(0f, 1f),
                    green = (accent.green * 0.42f).coerceIn(0f, 1f),
                    blue = (accent.blue * 0.48f).coerceIn(0f, 1f),
                    alpha = 1f
                )
                val bookShape = RoundedCornerShape(topStart = 6.dp, bottomStart = 6.dp, topEnd = 16.dp, bottomEnd = 16.dp)
                Surface(
                    modifier = Modifier
                        .width(114.dp)
                        .height(148.dp)
                        .bounceClick(scaleDown = 0.96f) { onSelectBook(b.id) },
                    shape = bookShape,
                    color = Color.Transparent,
                    border = if (selected) BorderStroke(2.dp, p.accentGold) else BorderStroke(0.6.dp, Color.White.copy(alpha = 0.16f)),
                    shadowElevation = if (selected) 8.dp else 4.dp
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Brush.linearGradient(listOf(accent, coverDark)))
                    ) {
                        // Realistic left spine crease highlight
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .width(8.dp)
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(Color.Black.copy(alpha = 0.28f), Color.White.copy(alpha = 0.14f), Color.Transparent)
                                    )
                                )
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(start = 12.dp, end = 10.dp, top = 11.dp, bottom = 10.dp),
                            verticalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = b.shortTitle,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = Color.White,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            PhysicsBookCoverArt(
                                bookIndex = bIdx,
                                accent = accent,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(64.dp)
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text("进度", style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.72f))
                                    Text("$pct%", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = Color.White)
                                }
                                LinearProgressIndicator(
                                    progress = { (pct / 100f).coerceIn(0f, 1f) },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(3.5.dp)
                                        .clip(RoundedCornerShape(999.dp)),
                                    color = if (selected) p.accentGold else Color.White,
                                    trackColor = Color.White.copy(alpha = 0.26f)
                                )
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 104.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (book != null) {
                item {
                    ReferencePaperBox(title = "${book.fullTitle} · 共 ${units.size} 章") {
                        Text(
                            "点击任意考点即可查看矢量模型图解、公式推导、前置依赖链与对应真题专练。",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
            items(units, key = { it.id }, contentType = { "book_unit" }) { unit ->
                PaperCard(padding = 14.dp) {
                    Text(unit.t, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = p.penBlue)
                    Spacer(Modifier.height(8.dp))
                    unit.s.forEachIndexed { sIdx, sec ->
                        if (sIdx > 0) {
                            Spacer(Modifier.height(4.dp))
                            HorizontalDivider(thickness = 0.6.dp, color = p.hairlineBorder.copy(alpha = 0.6f))
                            Spacer(Modifier.height(8.dp))
                        }
                        Text(sec.t, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = p.inkMuted)
                        Spacer(Modifier.height(4.dp))
                        sec.k.forEach { kp ->
                            val st = state.mastery.kpStatus[kp.id]
                            val col = when (st?.status) {
                                "weak" -> p.penRed
                                "ok" -> p.penGreen
                                "mid" -> p.penAmber
                                else -> p.inkMuted
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { onOpenKpDetail(kp.id) }
                                    .padding(vertical = 8.dp, horizontal = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(kp.t, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                                    Text("高频权重 ${kp.f}", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    HairlineChip(
                                        text = if (st == null || st.attemptCount == 0) "待学" else "${st.pct}%",
                                        selected = true,
                                        accentColor = col
                                    )
                                    Icon(
                                        imageVector = Icons.Rounded.ChevronRight,
                                        contentDescription = null,
                                        tint = p.inkMuted,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(20.dp)) }
        }
    }
}

@Composable
fun FormulaWallContent(
    vm: AppViewModel,
    state: UiState,
    onOpenKpDetail: (String) -> Unit
) {
    val p = LocalPaperColors.current
    val formulas = state.curriculum.formulas
    val cats = remember(formulas) { listOf("全部") + formulas.map { it.category }.distinct() }
    var selectedCat by remember { mutableStateOf("全部") }
    var revealedIds by remember { mutableStateOf(setOf<String>()) }
    val maskOn = state.settings.eqMask

    val filtered = remember(formulas, selectedCat) {
        if (selectedCat == "全部") formulas else formulas.filter { it.category == selectedCat }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                cats.forEach { cat ->
                    HairlineChip(cat, selected = cat == selectedCat) { selectedCat = cat }
                }
            }
            Spacer(Modifier.width(8.dp))
            HairlineChip(
                text = if (maskOn) "默写遮罩:开" else "默写遮罩:关",
                selected = maskOn,
                accentColor = p.penAmber,
                icon = Icons.Rounded.VisibilityOff,
                onClick = { vm.saveEqMask(!maskOn) }
            )
        }
        Spacer(Modifier.height(8.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }, contentType = { "formula_card" }) { f ->
                val isShown = !maskOn || revealedIds.contains(f.id)
                PaperCard(padding = 14.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(f.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(p.penIndigo.copy(alpha = 0.12f))
                                        .padding(horizontal = 6.dp, vertical = 1.dp)
                                ) {
                                    Text(f.category, style = MaterialTheme.typography.labelSmall, color = p.penIndigo)
                                }
                            }
                            if (f.condition.isNotBlank()) {
                                Text("适用条件：${f.condition}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        if (f.kpId.isNotBlank()) {
                            Spacer(Modifier.width(8.dp))
                            HairlineChip("查考点", onClick = { onOpenKpDetail(f.kpId) })
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    if (isShown) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(p.surfaceSubtle)
                                .padding(horizontal = 12.dp, vertical = 10.dp)
                        ) {
                            MathFormulaView(text = f.expression, mode = "eq")
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(p.referencePaper)
                                .clickable { revealedIds = revealedIds + f.id }
                                .padding(vertical = 15.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                "点击揭晓公式（先在脑海默写推导）",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = p.penBlue
                            )
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(20.dp)) }
        }
    }
}

@Composable
fun ExperimentsContent(
    vm: AppViewModel,
    state: UiState,
    onOpenKpDetail: (String) -> Unit
) {
    val p = LocalPaperColors.current
    val exps = state.curriculum.experiments
    val cats = remember(exps) { listOf("全部") + exps.map { it.category }.distinct() }
    var selectedCat by remember { mutableStateOf("全部") }
    var expandedId by remember { mutableStateOf<String?>(null) }

    val filtered = remember(exps, selectedCat) {
        if (selectedCat == "全部") exps else exps.filter { it.category == selectedCat }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            cats.forEach { cat ->
                HairlineChip(cat, selected = cat == selectedCat) { selectedCat = cat }
            }
        }
        Spacer(Modifier.height(8.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }, contentType = { "exp_card" }) { entity ->
                val dto: ExperimentDto? = remember(entity.id) { vm.parseExperiment(entity) }
                val expanded = expandedId == entity.id
                PaperCard(
                    padding = 14.dp,
                    onClick = { expandedId = if (expanded) null else entity.id }
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(entity.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text(entity.category, style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                        }
                        HairlineChip(if (expanded) "收起" else "展开详情", selected = expanded)
                    }
                    if (expanded && dto != null) {
                        Spacer(Modifier.height(10.dp))
                        if (dto.purpose.isNotBlank()) {
                            Text("【实验目的】${dto.purpose}", style = MaterialTheme.typography.bodyMedium)
                            Spacer(Modifier.height(6.dp))
                        }
                        if (dto.principle.isNotBlank()) {
                            ReferencePaperBox(title = "实验原理") {
                                MathFormulaView(text = dto.principle, mode = "math")
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                        if (dto.apparatus.isNotEmpty()) {
                            Text("【器材】${dto.apparatus.joinToString("、")}", style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.height(6.dp))
                        }
                        if (dto.steps.isNotEmpty()) {
                            Text("【关键步骤】", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = p.penBlue)
                            dto.steps.forEachIndexed { idx, s ->
                                Text("${idx + 1}. $s", style = MaterialTheme.typography.bodySmall)
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                        if (dto.errors.isNotEmpty()) {
                            Text("【误差分析】", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = p.penRed)
                            dto.errors.forEach { err ->
                                Text("• $err", style = MaterialTheme.typography.bodySmall)
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                        if (dto.conclusion.isNotBlank()) {
                            Text("【结论】${dto.conclusion}", style = MaterialTheme.typography.bodyMedium, color = p.penGreen)
                        }
                        if (dto.k.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            KnowledgeBadgeRow(dto.k, state.kpNameMap, onOpenKpDetail)
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(20.dp)) }
        }
    }
}

@Composable
fun HandbooksContent(vm: AppViewModel, state: UiState) {
    val p = LocalPaperColors.current
    val books = state.curriculum.handbooks
    var selectedId by remember(books) { mutableStateOf(books.firstOrNull()?.id ?: "H1") }
    val active = books.find { it.id == selectedId } ?: books.firstOrNull()
    val itemsList = remember(active?.id) { active?.let { vm.parseHandbookItems(it) }.orEmpty() }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            books.forEach { hb ->
                HairlineChip(hb.title, selected = hb.id == selectedId) { selectedId = hb.id }
            }
        }
        Spacer(Modifier.height(8.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 104.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (active != null && active.description.isNotBlank()) {
                item {
                    ReferencePaperBox(title = active.title) {
                        Text(active.description, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            itemsIndexed(
                itemsList,
                key = { i, _ -> "${active?.id}_$i" },
                contentType = { _, _ -> "handbook_item" }
            ) { _, item ->
                PaperCard(padding = 14.dp) {
                    Text(item.q, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = p.penBlue)
                    Spacer(Modifier.height(6.dp))
                    MathFormulaView(text = item.a, mode = "math")
                }
            }
            item { Spacer(Modifier.height(20.dp)) }
        }
    }
}

@Composable
fun KpDetailScreen(
    kpId: String,
    vm: AppViewModel,
    state: UiState,
    onBack: () -> Unit,
    onOpenKpDetail: (String) -> Unit,
    onStartPracticeQuestions: (String, List<com.qingcheng.physics.data.model.QuestionEntity>) -> Unit
) {
    val p = LocalPaperColors.current
    val kp: KnowledgePointEntity? = state.kpMap[kpId]
    if (kp == null) {
        Column(modifier = Modifier.fillMaxSize().background(p.paper)) {
            PaperTopBar("考点详情", onBack = onBack)
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("未找到考点 $kpId", color = p.inkMuted)
            }
        }
        return
    }

    val points = remember(kp.id) { vm.parseKpPoints(kp) }
    val pfMap = remember(kp.id) { vm.parseKpPf(kp) }
    val pfEntries = remember(pfMap) {
        pfMap.entries.flatMap { (grp, list) ->
            list.mapNotNull { raw ->
                val trimmed = raw.trim()
                if (trimmed.isEmpty()) null
                else Triple(grp, trimmed, MathContentClassifier.isSvgMarkup(trimmed))
            }
        }
    }
    val prereqs = remember(kp.id) { MasteryEngine.tracePrerequisites(kp.id, vm.container.assets.prereqMap) }
    val isWeak = state.progressA.weakKpIds.contains(kp.id)
    val relFormulas = remember(kp.id, state.curriculum.formulas) {
        state.curriculum.formulas.filter { it.kpId == kp.id }
    }
    val relQuestions = remember(kp.id, state.questions) {
        state.questions.filter { !it.needsFig && it.kpsCsv.split(",").contains(kp.id) }
    }
    val st = state.mastery.kpStatus[kp.id]
    val isTablet = LocalConfiguration.current.screenWidthDp >= 720

    val leftContent: LazyListScope.() -> Unit = {
        item {
            GradientHeroCard(padding = 18.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    RadialScoreGauge(
                        progress = if (st == null || st.attemptCount == 0) 0f else st.pct / 100f,
                        centerText = if (st == null || st.attemptCount == 0) "待测" else "${st.pct}%",
                        subLabel = "掌握度",
                        size = 74.dp,
                        strokeWidth = 6.5.dp
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("考纲权重 ${kp.frequency}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = Color.White)
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (isWeak) Color(0xFFF43F5E) else Color.White.copy(alpha = 0.2f))
                                    .clickable { vm.toggleWeakKp(kp.id) }
                                    .padding(horizontal = 10.dp, vertical = 4.dp)
                            ) {
                                Text(
                                    text = if (isWeak) "已标薄弱" else "标为薄弱",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                        Text(
                            text = if (st == null || st.attemptCount == 0) "尚未作答本考点题目" else "已完成 ${st.attemptCount} 题",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White.copy(alpha = 0.85f)
                        )
                    }
                }
                Spacer(Modifier.height(14.dp))
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 42.dp)
                        .bounceClick(enabled = relQuestions.isNotEmpty(), scaleDown = 0.97f) {
                            onStartPracticeQuestions("考点专练 · ${kp.title}", relQuestions)
                        },
                    shape = RoundedCornerShape(12.dp),
                    color = if (relQuestions.isNotEmpty()) Color.White else Color.White.copy(alpha = 0.35f)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color(0xFF1D4ED8), modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        SingleLineButtonText(
                            text = if (relQuestions.isNotEmpty()) "专练本考点真题/模拟 (${relQuestions.size} 题)" else "本考点暂无独立客观题",
                            color = Color(0xFF1D4ED8)
                        )
                    }
                }
            }
        }

        if (points.isNotEmpty()) {
            item(key = "pts_hd", contentType = "header") {
                SectionHeader(title = "核心要点精讲 (${points.size})")
            }
            itemsIndexed(
                points,
                key = { idx, _ -> "pt_${kp.id}_$idx" },
                contentType = { _, _ -> "kp_point" }
            ) { idx, pt ->
                PaperCard(padding = 13.dp) {
                    Text(
                        "要点 ${idx + 1}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = p.penBlue
                    )
                    Spacer(Modifier.height(4.dp))
                    MathFormulaView(text = pt, mode = "math")
                }
            }
        }
    }

    val rightContent: LazyListScope.() -> Unit = {
        if (kp.diagramSvg != null && kp.diagramSvg.isNotBlank()) {
            item {
                PaperCard {
                    Text("物理模型图解", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    QuestionFigureBox(figAsset = null, figSvg = kp.diagramSvg)
                }
            }
        }

        if (pfEntries.isNotEmpty()) {
            item(key = "pf_hd", contentType = "header") {
                SectionHeader(
                    title = if (pfEntries.all { it.third }) "动态物理模型图解" else "图解与常考结论"
                )
            }
            itemsIndexed(
                pfEntries,
                key = { idx, e -> "pf_${kp.id}_${e.first}_$idx" },
                contentType = { _, e -> if (e.third) "pf_svg" else "pf_text" }
            ) { _, (grp, content, isSvg) ->
                PaperCard(padding = 14.dp) {
                    HairlineChip(text = grp, selected = true, accentColor = p.penGreen)
                    Spacer(Modifier.height(8.dp))
                    if (isSvg) {
                        QuestionFigureBox(figAsset = null, figSvg = content)
                    } else {
                        MathFormulaView(text = content, mode = "math")
                    }
                }
            }
        }

        if (relFormulas.isNotEmpty()) {
            item(key = "rf_hd", contentType = "header") {
                SectionHeader(title = "关联必背公式 (${relFormulas.size})")
            }
            items(
                relFormulas,
                key = { "rf_${it.id}" },
                contentType = { "kp_formula" }
            ) { f ->
                PaperCard(padding = 13.dp) {
                    Text(
                        text = if (f.condition.isNotBlank()) "${f.name} · ${f.condition}" else f.name,
                        style = MaterialTheme.typography.bodySmall
                    )
                    Spacer(Modifier.height(6.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(p.surfaceSubtle)
                            .padding(horizontal = 10.dp, vertical = 8.dp)
                    ) {
                        MathFormulaView(text = f.expression, mode = "eq")
                    }
                }
            }
        }

        if (prereqs.isNotEmpty()) {
            item {
                PaperCard {
                    Text("前置关联知识点溯源", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    KnowledgeBadgeRow(prereqs, state.kpNameMap, onOpenKpDetail)
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = kp.title,
            subtitle = "${kp.bookShort} · ${kp.unitTitle} · ${kp.sectionTitle}",
            onBack = onBack,
            actions = {
                IconButton(onClick = {
                    val ttsScript = buildString {
                        append(kp.title).append("。")
                        points.forEach { append(stripInlineLatexForSummary(it)).append("。") }
                    }
                    vm.container.speech.speak(ttsScript)
                }) {
                    Icon(Icons.AutoMirrored.Outlined.VolumeUp, contentDescription = "朗读本考点", tint = p.penBlue)
                }
            }
        )

        if (isTablet) {
            Row(
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(start = 16.dp, top = 16.dp, bottom = 24.dp, end = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = leftContent
                )
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(start = 6.dp, top = 16.dp, bottom = 24.dp, end = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = rightContent
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                leftContent()
                rightContent()
                item { Spacer(Modifier.height(20.dp)) }
            }
        }
    }
}
