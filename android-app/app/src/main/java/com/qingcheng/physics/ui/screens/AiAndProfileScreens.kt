package com.qingcheng.physics.ui.screens

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.data.backup.BackupStatsSummary
import com.qingcheng.physics.domain.vision.VisionPluginManager
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun AiTutorScreen(
    initialMode: String, // "chat" | "feynman" | "alt" | "variant"
    initialQid: String,
    vm: AppViewModel,
    state: UiState,
    onBack: () -> Unit
) {
    val p = LocalPaperColors.current
    val scope = rememberCoroutineScope()
    val aiBusy by vm.aiBusy.collectAsStateWithLifecycle()
    var mode by remember(initialMode) { mutableStateOf(initialMode.ifBlank { "chat" }) }
    var activeThreadKey by remember(initialQid, initialMode) {
        mutableStateOf(
            if (initialQid.isNotBlank()) "q_${initialQid}_$mode"
            else "tutor_${mode}_${SimpleDateFormat("yyyyMMdd", Locale.US).format(Date())}"
        )
    }
    val attachedQ = remember(initialQid, state.questionMap) {
        if (initialQid.isNotBlank()) state.questionMap[initialQid] else null
    }
    var userInput by remember { mutableStateOf("") }

    val activeThread = state.progressB.aiThreads.find { it.threadKey == activeThreadKey }
    val messages = remember(activeThread?.messagesJson) {
        vm.parseAiMessages(activeThread?.messagesJson ?: "[]")
    }

    val sttLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val spoken = res.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) {
                userInput = if (userInput.isBlank()) spoken else "$userInput $spoken"
            }
        }
    }

    fun buildModePrompt(text: String): String {
        val qPrefix = attachedQ?.let {
            "【关联题目 ${it.id}】${it.stem}\n参考答案：${it.answer}\n\n"
        }.orEmpty()
        return when (mode) {
            "feynman" -> """
                $qPrefix【费曼输出 · 学生口述讲题内容】：
                $text
                请你严格按以下三维 Rubric 批改我的费曼讲解：
                1. 物理逻辑完备度（0-10分）；
                2. 模型选择与依据方程准确性；
                3. 遗漏/模糊的关键边界条件（例如方向、临界、参考系），并给出更清晰的一句话示范讲法。
            """.trimIndent()
            "alt" -> """
                $qPrefix【一题多解与思维升维请求】：
                ${text.ifBlank { "请为这道题提供除常规解析外的至少两种解法（如图像法、动量能量法、等效法、微元法）并对比考场效率。" }}
            """.trimIndent()
            "variant" -> """
                $qPrefix【母题变式推演请求】：
                ${text.ifBlank { "请基于该题物理模型，改变约束条件/初速度/磁场边界生成 2 道高质量变式练习题，并附参考答案。" }}
            """.trimIndent()
            else -> "$qPrefix$text"
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = if (attachedQ != null) "AI 导师 · 题目 ${attachedQ.id}" else "AI 物理助教 & 费曼教练",
            subtitle = if (state.settings.hasAiKey()) "模型：${state.settings.aiModel}" else "请先在「我」中配置 API 密钥",
            onBack = onBack
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf(
                "chat" to "深度答疑",
                "feynman" to "费曼语音讲题",
                "alt" to "一题多解",
                "variant" to "变式举一反三"
            ).forEach { (id, label) ->
                HairlineChip(label, selected = mode == id) {
                    mode = id
                    activeThreadKey = if (initialQid.isNotBlank()) "q_${initialQid}_$id" else "tutor_${id}_session"
                }
            }
        }

        if (state.progressB.aiThreads.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                HairlineChip("+ 新建对话", accentColor = p.penGreen) {
                    activeThreadKey = "tutor_${mode}_${System.currentTimeMillis()}"
                }
                state.progressB.aiThreads.take(8).forEach { t ->
                    HairlineChip(
                        text = t.title.take(14),
                        selected = t.threadKey == activeThreadKey
                    ) {
                        activeThreadKey = t.threadKey
                    }
                }
            }
            Spacer(Modifier.height(6.dp))
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (attachedQ != null) {
                item {
                    ReferencePaperBox(title = "当前上下文题目 · ${attachedQ.id}") {
                        MathFormulaView(text = attachedQ.stem, mode = "math")
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (mode == "alt") {
                                HairlineChip("立即生成一题多解", selected = true) {
                                    scope.launch {
                                        vm.chatWithAi(
                                            activeThreadKey,
                                            "多解·${attachedQ.id}",
                                            buildModePrompt("")
                                        ).onFailure { vm.showToast(it.message ?: "请求失败") }
                                    }
                                }
                            } else if (mode == "variant") {
                                HairlineChip("立即生成 2 道变式", selected = true) {
                                    scope.launch {
                                        vm.chatWithAi(
                                            activeThreadKey,
                                            "变式·${attachedQ.id}",
                                            buildModePrompt("")
                                        ).onFailure { vm.showToast(it.message ?: "请求失败") }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (messages.isEmpty()) {
                item {
                    PaperCard {
                        Text(
                            text = when (mode) {
                                "feynman" -> "费曼学习法：用你自己的话讲解为什么选这个模型、列出哪些方程、注意什么临界条件（支持点右下角麦克风口述），AI 会按得分点点评。"
                                "alt" -> "输入题目要求或直接点击一键生成，为你拆解二级结论、图像法、整体法与隔离法等考场快解。"
                                "variant" -> "为你按同一物理母题微调倾斜角、电磁边界或初速度，锻造举一反三迁移能力。"
                                else -> "随时提问任何高中物理概念、实验误差或推导卡点，所有公式均为 KaTeX 高清排版。"
                            },
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }

            items(messages) { msg ->
                val isUser = msg.role == "user"
                val bubbleShape = if (isUser) {
                    RoundedCornerShape(topStart = 18.dp, topEnd = 4.dp, bottomEnd = 18.dp, bottomStart = 18.dp)
                } else {
                    RoundedCornerShape(topStart = 4.dp, topEnd = 18.dp, bottomEnd = 18.dp, bottomStart = 18.dp)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
                ) {
                    Surface(
                        modifier = Modifier.widthIn(max = 316.dp),
                        shape = bubbleShape,
                        color = if (isUser) p.penBlueSoft else p.surface,
                        border = BorderStroke(0.8.dp, if (isUser) p.penBlue.copy(alpha = 0.25f) else p.hairlineBorder),
                        shadowElevation = if (!p.isDark && !isUser) 2.dp else 0.dp
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 13.dp, vertical = 10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    if (isUser) "我的提问 / 讲题" else "AI 生成 · 仅供参考",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isUser) p.penBlue else p.penGreen
                                )
                                if (!isUser) {
                                    IconButton(
                                        onClick = { vm.container.speech.speak(stripInlineLatexForSummary(msg.content)) },
                                        modifier = Modifier.size(26.dp)
                                    ) {
                                        Icon(Icons.AutoMirrored.Outlined.VolumeUp, contentDescription = "朗读", tint = p.penBlue, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                            Spacer(Modifier.height(4.dp))
                            if (isUser) {
                                Text(msg.content, style = MaterialTheme.typography.bodyMedium)
                            } else {
                                MathFormulaView(text = msg.content, mode = "md")
                            }
                        }
                    }
                }
            }
        }

        // Pill Composer Bar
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
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (vm.container.speech.isSttAvailable()) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(p.penGreenSoft)
                                .clickable {
                                    sttLauncher.launch(vm.container.speech.createVoiceInputIntent())
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Outlined.Mic, contentDescription = "语音讲题输入", tint = p.penGreen, modifier = Modifier.size(20.dp))
                        }
                    }
                    OutlinedTextField(
                        value = userInput,
                        onValueChange = { userInput = it },
                        placeholder = {
                            Text(
                                if (mode == "feynman") "口述或输入你的讲题逻辑…" else "输入物理疑问或追问…",
                                style = MaterialTheme.typography.bodySmall
                            )
                        },
                        maxLines = 4,
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.weight(1f)
                    )
                    val sendEnabled = !aiBusy && userInput.isNotBlank()
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(if (sendEnabled) p.penBlue else p.surfaceSubtle)
                            .clickable(enabled = sendEnabled) {
                                val txt = userInput.trim()
                                userInput = ""
                                scope.launch {
                                    val title = attachedQ?.id ?: txt.take(18)
                                    vm.chatWithAi(activeThreadKey, title, buildModePrompt(txt))
                                        .onFailure { vm.showToast(it.message ?: "请求失败") }
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        if (aiBusy) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = p.penBlue)
                        } else {
                            Icon(
                                Icons.AutoMirrored.Outlined.Send,
                                contentDescription = "发送",
                                tint = if (sendEnabled) Color.White else p.inkMuted,
                                modifier = Modifier.size(19.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen(
    vm: AppViewModel,
    state: UiState,
    onOpenKpDetail: (String) -> Unit,
    onOpenAiTutor: () -> Unit,
    onOpenLabs: () -> Unit
) {
    val p = LocalPaperColors.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val aiBusy by vm.aiBusy.collectAsStateWithLifecycle()

    var apiUrl by remember(state.settings.aiUrl) { mutableStateOf(state.settings.aiUrl) }
    var aiModel by remember(state.settings.aiModel) { mutableStateOf(state.settings.aiModel) }
    var visionModel by remember(state.settings.visionModel) { mutableStateOf(state.settings.visionModel) }
    var apiKeyDraft by remember { mutableStateOf("") }
    var showKey by remember { mutableStateOf(false) }
    var expandAiVault by remember(state.settings.hasAiKey()) { mutableStateOf(!state.settings.hasAiKey()) }
    var expandVisionEngine by remember { mutableStateOf(false) }
    var pendingModelRole by remember { mutableStateOf(VisionPluginManager.FILE_QUAD_ONNX) }
    var showDiagnosticsDialog by remember { mutableStateOf(false) }
    var showNoticesDialog by remember { mutableStateOf(false) }
    var pendingBackupRaw by remember { mutableStateOf<String?>(null) }
    var pendingBackupSummary by remember { mutableStateOf<BackupStatsSummary?>(null) }
    val visionStatus by vm.visionStatus.collectAsStateWithLifecycle()

    val modelPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) vm.importOnnxModel(uri, pendingModelRole)
    }

    val backupPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            scope.launch {
                val raw = vm.readBackupRaw(uri)
                if (raw.isNullOrBlank()) {
                    vm.showToast("读取备份文件失败")
                    return@launch
                }
                vm.inspectBackupRaw(raw).onSuccess { sum ->
                    pendingBackupRaw = raw
                    pendingBackupSummary = sum
                }.onFailure { err ->
                    vm.showToast("备份文件解析失败：${err.message}")
                }
            }
        }
    }

    val fmt = remember { SimpleDateFormat("MM-dd HH:mm", Locale.US) }
    val kpsByBook = remember(state.curriculum.kps) {
        state.curriculum.kps.groupBy { it.bookId }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AtmosphericCanvasBackground()
        Column(modifier = Modifier.fillMaxSize()) {
            PaperTopBar(
                title = "学情画像 · 设置与安全中心",
                subtitle = "本周精练 ${state.reviewSummary.weekCount} 题 · ${state.reviewSummary.weekMinutes} 分钟"
            )

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
            // Core Metrics Hero Card
            item {
                GradientHeroCard(padding = 18.dp) {
                    Text(
                        "本周学习实绩 & 考前预测",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White.copy(alpha = 0.85f)
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        StatCol("已测均分", state.mastery.predictedScore?.let { "$it%" } ?: "待测")
                        StatCol("已测考点", "${state.mastery.testedCount}/${state.mastery.totalKps}")
                        StatCol("本周题量", "${state.reviewSummary.weekCount}")
                        StatCol("独立答对", "${state.mastery.independentCorrectCount}")
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Surface(
                            modifier = Modifier
                                .weight(1.25f)
                                .heightIn(min = 42.dp)
                                .bounceClick(enabled = !aiBusy, scaleDown = 0.97f) {
                                    vm.generateAiDiagnosticReport()
                                },
                            shape = RoundedCornerShape(12.dp),
                            color = Color.White
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                                SingleLineButtonText(
                                    text = if (aiBusy) "报告生成中…" else "生成 AI 学情诊断报告",
                                    color = Color(0xFF1D4ED8)
                                )
                            }
                        }
                        Surface(
                            modifier = Modifier
                                .weight(0.85f)
                                .heightIn(min = 42.dp)
                                .bounceClick(scaleDown = 0.97f, onClick = onOpenAiTutor),
                            shape = RoundedCornerShape(12.dp),
                            color = Color.White.copy(alpha = 0.16f),
                            border = BorderStroke(0.8.dp, Color.White.copy(alpha = 0.34f))
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                                SingleLineButtonText("AI 助教", color = Color.White)
                            }
                        }
                    }
                }
            }

            // Saved AI Diagnostic Reports
            if (state.progressB.aiReports.isNotEmpty()) {
                item {
                    val latest = state.progressB.aiReports.first()
                    val prev = state.progressB.aiReports.getOrNull(1)
                    val scoreDiff = remember(latest.id, prev?.id) {
                        val snapCur = runCatching { JSONObject(latest.snapshotJson) }.getOrNull()
                        val snapPrev = prev?.let { runCatching { JSONObject(it.snapshotJson) }.getOrNull() }
                        if (snapCur != null && snapPrev != null) {
                            snapCur.optInt("predictedScore") - snapPrev.optInt("predictedScore")
                        } else null
                    }

                    PaperCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("最新 AI 学情诊断 (${fmt.format(Date(latest.createdAt))})", style = MaterialTheme.typography.titleMedium)
                            if (scoreDiff != null) {
                                HairlineChip(
                                    text = if (scoreDiff >= 0) "较上次 +$scoreDiff 分" else "较上次 $scoreDiff 分",
                                    selected = true,
                                    accentColor = if (scoreDiff >= 0) p.penGreen else p.penRed
                                )
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        MathFormulaView(text = latest.summaryText, mode = "md")
                    }
                }
            }

            // 111-KP Mastery Heatmap Matrix
            item {
                PaperCard {
                    Text("全书 111 考点掌握热力图（点击格点跳转复习）", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf(
                            p.hairlineBorder.copy(alpha = 0.7f) to "待测",
                            p.penRed to "薄弱",
                            p.penAmber to "巩固",
                            p.penGreen to "稳固"
                        ).forEach { (dotCol, label) ->
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Box(modifier = Modifier.size(9.dp).clip(RoundedCornerShape(3.dp)).background(dotCol))
                                Text(label, style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    state.curriculum.books.forEach { b ->
                        val bookKps = kpsByBook[b.id].orEmpty()
                        Text("${b.shortTitle} (${bookKps.size})", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(5.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            bookKps.forEach { kp ->
                                val st = state.mastery.kpStatus[kp.id]
                                val cellColor = when (st?.status) {
                                    "weak" -> p.penRed
                                    "mid" -> p.penAmber
                                    "ok" -> p.penGreen
                                    else -> p.hairlineBorder.copy(alpha = 0.55f)
                                }
                                Box(
                                    modifier = Modifier
                                        .size(18.dp)
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(cellColor)
                                        .clickable { onOpenKpDetail(kp.id) }
                                )
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                    }
                }
            }

            // Interactive Labs shortcut
            item {
                PaperCard(onClick = onOpenLabs, padding = 14.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            IconMedallion(icon = Icons.Rounded.Science, tint = p.penIndigo, size = 40.dp, iconSize = 21.dp)
                            Column {
                                Text("全能物理交互实验台 (27项)", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                Text("手机传感器、声学 FFT、电路连线、受力画板", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            }
                        }
                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = p.inkMuted)
                    }
                }
            }

            // Collapsible API Key Vault (AndroidKeyStore AES-GCM)
            item {
                PaperCard {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { expandAiVault = !expandAiVault },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            IconMedallion(
                                icon = Icons.Rounded.VerifiedUser,
                                tint = if (state.settings.hasAiKey()) p.penGreen else p.penAmber,
                                size = 36.dp,
                                iconSize = 19.dp
                            )
                            Column {
                                Text("AI 密钥安全保险库", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                Text(
                                    if (state.settings.hasAiKey()) "AES-256-GCM 硬件级加密保护 · 已配置"
                                    else "未配置密钥 · 点击填入 DeepSeek / OpenAI Key",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (state.settings.hasAiKey()) p.penGreen else p.penAmber
                                )
                            }
                        }
                        HairlineChip(if (expandAiVault) "收起" else "管理", selected = expandAiVault)
                    }
                    if (expandAiVault) {
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HairlineChip("DeepSeek") {
                                apiUrl = "https://api.deepseek.com/chat/completions"
                                aiModel = "deepseek-chat"
                                visionModel = "deepseek-chat"
                            }
                            HairlineChip("OpenAI 兼容") {
                                apiUrl = "https://api.openai.com/v1/chat/completions"
                                aiModel = "gpt-4o-mini"
                                visionModel = "gpt-4o"
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = apiUrl,
                            onValueChange = { apiUrl = it },
                            label = { Text("HTTPS API URL") },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = aiModel,
                                onValueChange = { aiModel = it },
                                label = { Text("文本模型") },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = visionModel,
                                onValueChange = { visionModel = it },
                                label = { Text("视觉模型") },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(
                            value = apiKeyDraft,
                            onValueChange = { apiKeyDraft = it },
                            label = { Text(if (state.settings.hasAiKey()) "输入新密钥覆盖（留空保留现有）" else "输入 API Key") },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            visualTransformation = if (showKey) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                TextButton(onClick = { showKey = !showKey }) {
                                    Text(if (showKey) "隐藏" else "显示")
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    vm.saveAiConfig(apiUrl, aiModel, visionModel, apiKeyDraft)
                                    apiKeyDraft = ""
                                    expandAiVault = false
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = CompactButtonPadding,
                                colors = ButtonDefaults.buttonColors(containerColor = p.penBlue)
                            ) { SingleLineButtonText("加密保存配置", color = Color.White) }
                            if (state.settings.hasAiKey()) {
                                OutlinedButton(
                                    onClick = { vm.clearAiKey() },
                                    shape = RoundedCornerShape(12.dp),
                                    contentPadding = CompactButtonPadding
                                ) {
                                    SingleLineButtonText("清除密钥", color = p.penRed)
                                }
                            }
                        }
                    }
                }
            }

            item {
                PaperCard {
                    Text("数据与权限说明", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "学习记录默认保存在本机，导出备份后请妥善保管文件。使用 AI 时，题目、输入的内容、相关对话或所选图片可能发送到你配置的服务商，请先检查并移除姓名、考号等个人信息。相机用于拍题，麦克风用于语音，通知权限用于提醒；不启用这些权限仍可使用离线基础学习。",
                        style = MaterialTheme.typography.bodySmall,
                        color = p.inkMuted
                    )
                }
            }

            // Backup & Portability (Compatible with HTML/PWA backup JSON v2)
            item {
                PaperCard {
                    Text("学习记录备份与迁移", style = MaterialTheme.typography.titleMedium)
                    val autoStr = if (state.settings.autoBackupAt > 0) fmt.format(Date(state.settings.autoBackupAt)) else "后台周期备份就绪"
                    Spacer(Modifier.height(4.dp))
                    Text("自动滚动备份：$autoStr", style = MaterialTheme.typography.bodySmall)
                    Text(
                        "随文件带走：作答记录、错题复习、笔记、收藏、7 日计划与拍照识别文字。\n不会带走：原始照片文件、API 密钥（需在新设备重新配置）。",
                        style = MaterialTheme.typography.labelSmall,
                        color = p.inkMuted
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { vm.exportBackupToShare() },
                            modifier = Modifier.weight(1f).heightIn(min = 46.dp),
                            contentPadding = CompactButtonPadding
                        ) { SingleLineButtonText("导出 JSON 备份", color = p.penBlue) }
                        OutlinedButton(
                            onClick = { backupPicker.launch("application/json") },
                            modifier = Modifier.weight(1f).heightIn(min = 46.dp),
                            contentPadding = CompactButtonPadding
                        ) { SingleLineButtonText("从 JSON 导入恢复", color = p.penBlue) }
                    }
                }
            }

            // Notification & Daily Reminder + Battery Optimization
            item {
                PaperCard {
                    Text("每日错题推送 & 桌面小组件设置", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("每日 ${"%02d:%02d".format(state.settings.reminderHour, state.settings.reminderMinute)} 推送提醒", style = MaterialTheme.typography.bodyMedium)
                            Text("支持直接在通知栏快捷回复公式/标记已复盘", style = MaterialTheme.typography.bodySmall)
                        }
                        Switch(
                            checked = state.settings.reminderOn,
                            onCheckedChange = { vm.toggleReminder(it, state.settings.reminderHour, state.settings.reminderMinute) }
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(19 to 30, 20 to 0, 21 to 30).forEach { (h, m) ->
                            HairlineChip(
                                text = "%02d:%02d".format(h, m),
                                selected = state.settings.reminderHour == h && state.settings.reminderMinute == m
                            ) {
                                vm.toggleReminder(true, h, m)
                            }
                        }
                        HairlineChip("立即测试通知", selected = true, accentColor = p.penGreen) {
                            vm.testReminderNow()
                        }
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        Spacer(Modifier.height(8.dp))
                        HairlineChip("ROM 省电白名单设置（确保小米/OPPO/华为按时推送）") {
                            runCatching {
                                val pm = ctx.getSystemService(PowerManager::class.java)
                                val intent = if (pm != null && !pm.isIgnoringBatteryOptimizations(ctx.packageName)) {
                                    Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                                        data = Uri.parse("package:${ctx.packageName}")
                                    }
                                } else {
                                    Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                                }
                                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                ctx.startActivity(intent)
                            }
                        }
                    }
                }
            }

            // Paper Display & Reading Preferences
            item {
                PaperCard {
                    Text("典藏纸墨 · 外观与阅读偏好", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(10.dp))
                    SegmentedPillBar(
                        items = listOf(
                            "auto" to "跟随系统",
                            "light" to "典藏浅纸",
                            "dark" to "深墨观象"
                        ),
                        selectedId = state.settings.themeMode,
                        onSelect = { vm.saveSettingsTheme(it) }
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("首页显示高考倒计时（高一可关闭）", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        Switch(
                            checked = !state.settings.hideCountdown,
                            onCheckedChange = { vm.setHideCountdown(!it) }
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("高对比度锐利墨迹", style = MaterialTheme.typography.bodyMedium)
                        Switch(
                            checked = state.settings.highContrast,
                            onCheckedChange = { vm.saveHighContrast(it) }
                        )
                    }
                    Text("字号缩放 (${"%.2fx".format(state.settings.fontScale)})", style = MaterialTheme.typography.bodySmall)
                    Slider(
                        value = state.settings.fontScale.coerceIn(0.88f, 1.25f),
                        onValueChange = { vm.saveFontScale(it) },
                        valueRange = 0.88f..1.25f
                    )
                    Text("每日目标题数 (${state.settings.dailyGoal} 题)", style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(4.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        listOf(10, 15, 20, 30, 40).forEach { g ->
                            HairlineChip("${g}题", selected = state.settings.dailyGoal == g) { vm.saveDailyGoal(g) }
                        }
                    }
                }
            }

            // Advanced Vision Engine Settings (moved out of CameraScanScreen per T13)
            item {
                PaperCard {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { expandVisionEngine = !expandVisionEngine },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("高级视觉引擎与模型管理", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Text("当前：${visionStatus.engineName}", style = MaterialTheme.typography.bodySmall, color = p.inkMuted)
                        }
                        HairlineChip(if (expandVisionEngine) "收起" else "设置", selected = expandVisionEngine)
                    }
                    if (expandVisionEngine) {
                        Spacer(Modifier.height(8.dp))
                        if (visionStatus.isDownloading) {
                            LinearProgressIndicator(progress = { visionStatus.progressPct / 100f }, modifier = Modifier.fillMaxWidth())
                            Text("正在下载扩展 (${visionStatus.progressPct}%)…", style = MaterialTheme.typography.bodySmall)
                        }
                        visionStatus.errorMsg?.let { err ->
                            Text(err, style = MaterialTheme.typography.bodySmall, color = p.penAmber)
                        }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (!visionStatus.moduleInstalled) {
                                HairlineChip("启用 OpenCV+ONNX 扩展", selected = true) {
                                    vm.requestInstallVisionModule(ctx as? Activity)
                                }
                            } else {
                                HairlineChip("恢复内置模型", selected = true) {
                                    vm.syncBundledVisionModels(ctx as? Activity, overwrite = true)
                                }
                            }
                            HairlineChip(if (visionStatus.hasOnnxQuadModel) "四角模型已就绪" else "载入 quad_detect.onnx", selected = visionStatus.hasOnnxQuadModel, accentColor = p.penGreen) {
                                pendingModelRole = VisionPluginManager.FILE_QUAD_ONNX
                                modelPicker.launch(arrayOf("*/*"))
                            }
                            HairlineChip(if (visionStatus.hasOnnxDetModel) "OCR检测已就绪" else "载入 ocr_det.onnx", selected = visionStatus.hasOnnxDetModel, accentColor = p.penGreen) {
                                pendingModelRole = VisionPluginManager.FILE_OCR_DET_ONNX
                                modelPicker.launch(arrayOf("*/*"))
                            }
                            HairlineChip(if (visionStatus.hasOnnxOcrModel) "OCR识别已就绪" else "载入 ocr_rec.onnx", selected = visionStatus.hasOnnxOcrModel, accentColor = p.penGreen) {
                                pendingModelRole = VisionPluginManager.FILE_OCR_REC_ONNX
                                modelPicker.launch(arrayOf("*/*"))
                            }
                            HairlineChip(if (visionStatus.hasOnnxLayoutModel) "切题模型已就绪" else "载入 layout_detect.onnx", selected = visionStatus.hasOnnxLayoutModel, accentColor = p.penGreen) {
                                pendingModelRole = VisionPluginManager.FILE_LAYOUT_ONNX
                                modelPicker.launch(arrayOf("*/*"))
                            }
                            HairlineChip("词典 ppocr_keys.txt") {
                                pendingModelRole = VisionPluginManager.FILE_OCR_DICT
                                modelPicker.launch(arrayOf("*/*"))
                            }
                            if (visionStatus.hasOnnxQuadModel || visionStatus.hasOnnxLayoutModel ||
                                visionStatus.hasOnnxDetModel || visionStatus.hasOnnxOcrModel
                            ) {
                                HairlineChip("清空模型", accentColor = p.penRed) { vm.clearOnnxModels() }
                            }
                        }
                    }
                }
            }

            item {
                PaperCard {
                    Text("诊断日志 · 开源项目与许可", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(4.dp))
                    Text("本地异常日志仅保存在本机沙盒，不自动上传；本项目为 MIT 开源、全离线零广告。", style = MaterialTheme.typography.bodySmall, color = p.inkMuted)
                    Spacer(Modifier.height(10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        HairlineChip("崩溃与诊断日志", selected = true) { showDiagnosticsDialog = true }
                        HairlineChip("重跑引导定位") { vm.resetOnboarding() }
                        HairlineChip("开源许可") { showNoticesDialog = true }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text("如果觉得好用，欢迎前往开源仓库关注、反馈或分享给同学老师：", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                    Spacer(Modifier.height(6.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        HairlineChip("GitHub 仓库 / Star") {
                            runCatching {
                                ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/luozong206-beep/gaokao-physics-workbench")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }
                        }
                        HairlineChip("在线双栏出卷器") {
                            runCatching {
                                ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://luozong206-beep.github.io/gaokao-physics-workbench/paper-builder/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }
                        }
                        HairlineChip("检查更新 Releases") {
                            runCatching {
                                ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/luozong206-beep/gaokao-physics-workbench/releases/latest")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(12.dp)) }
        }
        }
    }

    if (showDiagnosticsDialog) {
        DiagnosticsLogDialog(onDismiss = { showDiagnosticsDialog = false })
    }
    if (showNoticesDialog) {
        OpenSourceNoticesDialog(onDismiss = { showNoticesDialog = false })
    }
    val bkRaw = pendingBackupRaw
    val bkSum = pendingBackupSummary
    if (bkRaw != null && bkSum != null) {
        AlertDialog(
            onDismissRequest = {
                pendingBackupRaw = null
                pendingBackupSummary = null
            },
            containerColor = p.surface,
            title = { Text("备份导入预览") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        when { !bkSum.checksumValid -> "校验失败：备份内容可能损坏，已禁止导入"; !bkSum.checksumVerified -> "旧版备份：无法可靠校验完整性，请核对内容"; else -> "校验状态：完整性检查通过" },
                        style = MaterialTheme.typography.labelMedium,
                        color = if (bkSum.checksumValid && bkSum.checksumVerified) p.penGreen else p.penAmber
                    )
                    Text("• 作答记录：${bkSum.attemptCount} 条", style = MaterialTheme.typography.bodySmall)
                    Text("• 错题复习：${bkSum.reviewCount} 条", style = MaterialTheme.typography.bodySmall)
                    Text("• 笔记：${bkSum.noteCount} 条 · 收藏：${bkSum.bookmarkCount} 条", style = MaterialTheme.typography.bodySmall)
                    Text("• 7 日计划：${bkSum.planCount} 天", style = MaterialTheme.typography.bodySmall)
                    Text("• 拍照识别文字：${bkSum.photoTextCount} 条 · 拍照复习进度：${bkSum.photoReviewCount} 条", style = MaterialTheme.typography.bodySmall)
                    Text(
                        "注意：备份不含原始照片文件和 API 密钥，导入后需在新设备重新配置密钥。",
                        style = MaterialTheme.typography.labelSmall,
                        color = p.inkMuted
                    )
                }
            },
            confirmButton = {
                TextButton(enabled = bkSum.checksumValid, onClick = {
                    val data = bkRaw
                    pendingBackupRaw = null
                    pendingBackupSummary = null
                    vm.importBackupRaw(data, mergeExisting = true)
                }) { Text("合并导入", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                Row {
                    TextButton(enabled = bkSum.checksumValid, onClick = {
                        val data = bkRaw
                        pendingBackupRaw = null
                        pendingBackupSummary = null
                        vm.importBackupRaw(data, mergeExisting = false)
                    }) { Text("覆盖导入", color = p.penRed) }
                    TextButton(onClick = {
                        pendingBackupRaw = null
                        pendingBackupSummary = null
                    }) { Text("取消") }
                }
            }
        )
    }
}

@Composable
private fun StatCol(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Color.White)
        Text(label, style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.78f))
    }
}
