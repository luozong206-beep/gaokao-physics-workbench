package com.qingcheng.physics.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.CompareArrows
import androidx.compose.material.icons.automirrored.rounded.ShowChart
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.domain.engine.QuestionQualityGuard
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.*
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

data class LabEntryItem(
    val mode: String,
    val title: String,
    val subtitle: String,
    val badge: String
)

private val LAB_CATALOG = listOf(
    "硬件实测实验室" to listOf(
        LabEntryItem("sensor", "手机实测物理实验室", "加速度超失重 · 单摆角速度 · 16kHz FFT 声学多普勒", "Sensor + Mic")
    ),
    "经典实验 & 仪器读数" to listOf(
        LabEntryItem("expsim", "力学打点纸带 & 实验虚拟操作", "Δx = aT² 逐差法与图像拟合误差溯源", "核心必考"),
        LabEntryItem("meter", "游标卡尺 & 螺旋测微器精读训练", "10/20/50分度卡尺与千分尺估读实操", "防丢分"),
        LabEntryItem("circuit", "电学实物连线与内外接判别", "伏安法测电阻、分压/限流、闭合电路误差分析", "互动连线"),
        LabEntryItem("apparatus", "器材选型匹配台", "根据量程、内阻与待测功率科学配表", "选材决策"),
        LabEntryItem("eqcir", "电路等效化简画布", "电势标记法快速化简桥式与混联电路", "模型")
    ),
    "物理模型与思维建模" to listOf(
        LabEntryItem("fbd", "动态受力分析矢量画板 (FBD)", "多体平衡/斜面/圆周受力分解实时校验", "高频互动"),
        LabEntryItem("bfield", "带电粒子在电磁场中临界轨迹", "弦长、偏转角、动态圆边界与比荷计算", "压轴利器"),
        LabEntryItem("waveopt", "机械波波形与几何光学双模拟", "同侧法判质点振动方向 · 全反射光路追踪", "波动光学"),
        LabEntryItem("sandbox", "动力学/动量能量沙盒实验室", "弹簧、传送带、板块模型参数实时调节", "动力学"),
        LabEntryItem("boundary", "临界与极值条件侦探", "弹力突变为零、刚好脱离、刚好共速", "临界分析"),
        LabEntryItem("refframe", "惯性系 vs 非惯性系视角切换", "电梯与车厢中的等效重力场直观体验", "思维升级"),
        LabEntryItem("timeline", "多过程物理事件时间轴", "拆解多阶段运动状态与转折速度", "大题拆解"),
        LabEntryItem("domino", "因果连锁推演训练", "由一个变化量逆推全链路电压电流/力加速度", "选择速解"),
        LabEntryItem("method", "物理思维方法工坊", "等效法、微元法、图像法、逆向思维专题", "解题技法"),
        LabEntryItem("graph", "物理图像斜率与面积侦探", "v-t / a-t / E-x / φ-x / U-I 图像解码", "图像秒杀"),
        LabEntryItem("mathbridge", "数理结合微积分几何桥", "求极值、三角形相似、小角近似", "数学工具")
    ),
    "错因诊所 & 刻意练习" to listOf(
        LabEntryItem("flaw", "高考答题踩坑找茬诊所", "逐行排查常见漏单位、符号反向、错用公式", "找茬"),
        LabEntryItem("modelflash", "3秒物理模型闪电识别", "瞬间识别板块/传送带/类平抛/单双棒模型", "速度训练"),
        LabEntryItem("infoext", "题干隐含条件高亮提纯", "从文字中划出“光滑/恰好/缓慢/忽略不计”", "审题训练"),
        LabEntryItem("eqbuild", "核心方程组装拼接器", "快速挑选并拼出解题依据原始公式", "规范列式"),
        LabEntryItem("microdrill", "微专题 3 分钟极限突破", "极短颗粒度单一变式连续过关", "碎片冲刺"),
        LabEntryItem("fault", "实验故障电路盲盒排查", "根据电表示数异常判断断路/短路位置", "实验高频"),
        LabEntryItem("vardial", "变量控制与正反比例盘", "动态改变质量/电阻/磁感应观察指标联变", "控制变量"),
        LabEntryItem("trapsetter", "出题人陷阱反向设计台", "体验命题人是如何设置迷惑选项的", "高阶视角"),
        LabEntryItem("triage", "考场限时题型分诊", "精准取舍、稳拿基础、切分压轴步骤分", "考场策略"),
        LabEntryItem("fermi", "物理估算与数量级直觉挑战", "估算常见物理量数量级防荒谬解", "物理直觉")
    )
)

@Composable
fun LabsHubScreen(
    vm: AppViewModel,
    state: UiState,
    onOpenStage: (mode: String, qid: String) -> Unit
) {
    val p = LocalPaperColors.current

    val labGroups = remember {
        LAB_CATALOG.filter { it.first != "硬件实测实验室" }.map { (title, list) ->
            title to list.chunked(2)
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AtmosphericCanvasBackground()
        Column(modifier = Modifier.fillMaxSize()) {
            PaperTopBar(
                title = "全能交互物理实验室",
                subtitle = "27 大全矢量仿真 · 硬件传感 · 刻意练习工坊"
            )

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Live Dual-Trace Glowing Oscilloscope Hero Card
                item(key = "labs_hero", contentType = "hero") {
                    GradientHeroCard(padding = 18.dp) {
                        Box(modifier = Modifier.fillMaxWidth()) {
                            LabsOscilloscopeCanvas(
                                accentCyan = p.accentCyan,
                                accentGold = p.accentGold,
                                modifier = Modifier.matchParentSize()
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color.White.copy(alpha = 0.2f))
                                        .padding(horizontal = 9.dp, vertical = 3.dp)
                                ) {
                                    Text(
                                        "Sensor + 16kHz FFT",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color.White
                                    )
                                }
                                Text(
                                    run {
                                        val doneCnt = state.progressB.labProgress.count { it.kind == "lab_done" || it.score >= 1.0 }
                                        val openCnt = state.progressB.labProgress.count { it.kind == "lab_open" }
                                        "已理解 $doneCnt · 已打开 $openCnt"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White.copy(alpha = 0.85f)
                                )
                            }
                            Text(
                                "手机实测物理实验室",
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                            Text(
                                "调用真机加速度计、陀螺仪与麦克风实时频谱分析，实测超失重与声学多普勒效应。",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.86f)
                            )
                            Surface(
                                modifier = Modifier
                                    .bounceClick(scaleDown = 0.96f) { onOpenStage("sensor", "") },
                                shape = RoundedCornerShape(999.dp),
                                color = Color.White
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color(0xFF1D4ED8), modifier = Modifier.size(16.dp))
                                    SingleLineButtonText("立即进入实测", color = Color(0xFF1D4ED8))
                                }
                            }
                        }
                    }
                }
            }

            labGroups.forEach { (groupTitle, entryPairs) ->
                val groupAccent = when {
                    groupTitle.contains("经典实验") -> p.penGreen
                    groupTitle.contains("模型") -> p.penIndigo
                    else -> p.penAmber
                }
                val groupIcon: ImageVector = when {
                    groupTitle.contains("经典实验") -> Icons.Rounded.Science
                    groupTitle.contains("模型") -> Icons.Rounded.Hub
                    else -> Icons.Rounded.Build
                }
                item(key = "hdr_$groupTitle", contentType = "header") {
                    SectionHeader(title = groupTitle)
                }
                items(
                    entryPairs,
                    key = { pair -> pair.first().mode },
                    contentType = { "lab_pair" }
                ) { pair ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        pair.forEach { entry ->
                            Surface(
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 128.dp)
                                    .clip(RoundedCornerShape(20.dp))
                                    .clickable { onOpenStage(entry.mode, "") },
                                shape = RoundedCornerShape(20.dp),
                                color = p.surface,
                                border = BorderStroke(0.8.dp, p.hairlineBorder.copy(alpha = if (p.isDark) 0.9f else 0.78f)),
                                shadowElevation = 0.dp
                            ) {
                                Column(
                                    modifier = Modifier.padding(13.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.Top
                                    ) {
                                        IconMedallion(
                                            icon = labIconFor(entry.mode, groupIcon),
                                            tint = groupAccent,
                                            size = 34.dp,
                                            iconSize = 18.dp
                                        )
                                        val labDone = state.progressB.labProgress.any { it.key == "lab_done:${entry.mode}" || (it.kind == "concept" && it.score >= 1.0 && it.key.contains(entry.mode)) }
                                        val labOpened = state.progressB.labProgress.any { it.key == "lab_open:${entry.mode}" }
                                        val chipLabel = when {
                                            labDone -> "已理解"
                                            labOpened -> "已打开"
                                            else -> entry.badge
                                        }
                                        val chipColor = when {
                                            labDone -> p.penGreen
                                            labOpened -> p.penAmber
                                            else -> groupAccent
                                        }
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(chipColor.copy(alpha = 0.12f))
                                                .padding(horizontal = 6.dp, vertical = 2.dp)
                                        ) {
                                            Text(
                                                chipLabel,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = chipColor,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                    }
                                    Text(
                                        entry.title,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        entry.subtitle,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = p.inkMuted,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                        if (pair.size == 1) {
                            Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(12.dp)) }
        }
        }
    }
}

private fun labIconFor(mode: String, fallback: ImageVector): ImageVector = when (mode) {
    "expsim" -> Icons.Rounded.Timeline
    "meter" -> Icons.Rounded.Straighten
    "circuit", "eqcir", "fault" -> Icons.Rounded.ElectricalServices
    "apparatus" -> Icons.Rounded.Tune
    "fbd" -> Icons.Rounded.OpenWith
    "bfield" -> Icons.Rounded.TrackChanges
    "waveopt" -> Icons.Rounded.Waves
    "sandbox" -> Icons.Rounded.Science
    "boundary" -> Icons.Rounded.Speed
    "refframe" -> Icons.AutoMirrored.Rounded.CompareArrows
    "timeline" -> Icons.Rounded.Schedule
    "domino" -> Icons.Rounded.AccountTree
    "method" -> Icons.Rounded.Psychology
    "graph" -> Icons.AutoMirrored.Rounded.ShowChart
    "mathbridge" -> Icons.Rounded.Functions
    "flaw" -> Icons.Rounded.BugReport
    "modelflash" -> Icons.Rounded.Bolt
    "infoext" -> Icons.Rounded.Highlight
    "eqbuild" -> Icons.Rounded.Extension
    "microdrill" -> Icons.Rounded.Timer
    "vardial" -> Icons.Rounded.Dialpad
    "trapsetter" -> Icons.Rounded.WarningAmber
    "triage" -> Icons.Rounded.Checklist
    "fermi" -> Icons.Rounded.Calculate
    else -> fallback
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun StageHostScreen(
    mode: String,
    qid: String,
    vm: AppViewModel,
    state: UiState,
    onBack: () -> Unit,
    onOpenSingleQuestion: (String) -> Unit,
    onStartCustomSet: (String, List<com.qingcheng.physics.data.model.QuestionEntity>) -> Unit
) {
    val p = LocalPaperColors.current
    val scope = rememberCoroutineScope()
    val latestState by rememberUpdatedState(state)
    val webViewHolder = remember { mutableStateOf<WebView?>(null) }
    var micPermPendingStart by remember { mutableStateOf(false) }

    val micPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        webViewHolder.value?.evaluateJavascript("window.__audioPerm && window.__audioPerm($granted);", null)
        if (granted && micPermPendingStart) {
            micPermPendingStart = false
            vm.container.acoustic.start { sample ->
                val bins = JSONArray(sample.bins).toString()
                val wave = JSONArray(sample.wave).toString()
                webViewHolder.value?.evaluateJavascript(
                    "window.__audioSample && window.__audioSample(${sample.db}, ${sample.hz}, ${JSONObject.quote(bins)}, ${JSONObject.quote(wave)});",
                    null
                )
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            vm.container.sensors.stop()
            vm.container.acoustic.stop()
            vm.container.speech.stopSpeak()
            webViewHolder.value?.let { wv ->
                wv.stopLoading()
                wv.removeJavascriptInterface("PhysStageBridge")
                wv.loadUrl("about:blank")
                wv.removeAllViews()
                wv.destroy()
            }
            webViewHolder.value = null
        }
    }

    LaunchedEffect(state.settings.themeMode, p.isDark) {
        webViewHolder.value?.evaluateJavascript("window.StageHost && window.StageHost.setDark(${p.isDark});", null)
    }

    LaunchedEffect(mode) {
        vm.recordLabProgress("lab_open", mode, 0.0)
    }
    val labDoneKey = if (qid.isNotBlank()) "lab_done:$mode:$qid" else "lab_done:$mode"
    val labIsUnderstood = state.progressB.labProgress.any { it.key == labDoneKey && it.score >= 1.0 }
    val sourceQuestion = remember(qid, state.questionMap) { if (qid.isNotBlank()) state.questionMap[qid] else null }
    val recLab = remember(sourceQuestion?.id) { sourceQuestion?.let { QuestionQualityGuard.recommendedLabFor(it) } }
    var showReflectCard by remember(qid) { mutableStateOf(qid.isNotBlank()) }
    var selectedPrediction by remember(qid) { mutableStateOf("") }
    var explanationDraft by remember(qid) { mutableStateOf("") }

    val title = remember(mode, qid) {
        when (mode) {
            "anim" -> "动态物理过程演播 · $qid"
            "diag" -> "交互几何/电路矢量图 · $qid"
            else -> LAB_CATALOG.flatMap { it.second }.find { it.mode == mode }?.title ?: "物理交互实验台"
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = title,
            subtitle = if (qid.isNotBlank()) "返回后自动保留原卷答案与草稿" else "离线全矢量交互仿真引擎",
            onBack = onBack,
            actions = {
                HairlineChip(
                    text = if (labIsUnderstood) "已理解" else "我已理解",
                    selected = labIsUnderstood,
                    accentColor = p.penGreen
                ) {
                    if (qid.isNotBlank()) {
                        showReflectCard = !showReflectCard
                    } else {
                        vm.recordLabProgress("lab_done", mode, 1.0)
                        vm.showToast("已记录「已理解」（与「已打开」分开统计）")
                    }
                }
            }
        )

        if (qid.isNotBlank() && showReflectCard) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                shape = RoundedCornerShape(14.dp),
                color = p.surface,
                border = BorderStroke(0.8.dp, p.penIndigo.copy(alpha = 0.45f))
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("探究记录（预测 → 解释 → 回原卷 $qid）", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = p.penIndigo)
                        TextButton(onClick = { showReflectCard = false }) { Text("收起", color = p.inkMuted) }
                    }
                    if (recLab != null && recLab.predictionOptions.isNotEmpty()) {
                        Text("1. 先猜结论：", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            recLab.predictionOptions.forEach { opt ->
                                HairlineChip(opt, selected = selectedPrediction == opt, accentColor = p.penBlue) {
                                    selectedPrediction = opt
                                }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = explanationDraft,
                        onValueChange = { explanationDraft = it },
                        label = { Text("2. 观察实验后，我的解释是…") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = {
                            val payload = JSONObject()
                                .put("qid", qid)
                                .put("mode", mode)
                                .put("prediction", selectedPrediction)
                                .put("explanation", explanationDraft.trim())
                                .toString()
                            vm.recordLabProgress("lab_done", "$mode:$qid", 1.0, payload)
                            vm.recordLabProgress("lab_done", mode, 1.0, payload)
                            if (explanationDraft.isNotBlank() || selectedPrediction.isNotBlank()) {
                                val noteLine = buildString {
                                    append("【实验记录·$title】")
                                    if (selectedPrediction.isNotBlank()) append(" 预测：").append(selectedPrediction)
                                    if (explanationDraft.isNotBlank()) append(" 解释：").append(explanationDraft.trim())
                                }
                                vm.saveNote(qid, noteLine)
                            }
                            vm.showToast("已保存实验理解记录，返回原卷")
                            onBack()
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = p.penGreen)
                    ) { SingleLineButtonText("保存理解并返回原卷", color = Color.White) }
                }
            }
        }

        AndroidView(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            factory = { ctx ->
                val assetLoader = createPhysicsAssetLoader(ctx)
                val mainHandler = Handler(Looper.getMainLooper())
                WebView(ctx).apply {
                    setBackgroundColor(android.graphics.Color.TRANSPARENT)
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        textZoom = 100
                        allowFileAccess = false
                        allowContentAccess = false
                        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    }
                    webViewHolder.value = this

                    val bridge = NativeStageBridge(
                        scope = scope,
                        mainHandler = mainHandler,
                        webViewProvider = { webViewHolder.value },
                        vm = vm,
                        stateProvider = { latestState },
                        onBack = { mainHandler.post(onBack) },
                        onOpenSingleQuestion = { targetQid ->
                            mainHandler.post { onOpenSingleQuestion(targetQid) }
                        },
                        onStartCustomSet = { idsJson, titleStr ->
                            mainHandler.post {
                                val arr = runCatching { JSONArray(idsJson) }.getOrNull()
                                val ids = if (arr != null) (0 until arr.length()).map { arr.optString(it) } else emptyList()
                                val qs = ids.mapNotNull { state.questionMap[it] }
                                if (qs.isNotEmpty()) onStartCustomSet(titleStr, qs)
                            }
                        },
                        onRequestMicPerm = {
                            micPermPendingStart = true
                            micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                        }
                    )
                    addJavascriptInterface(bridge, "PhysStageBridge")

                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): WebResourceResponse? {
                            val uri = request?.url ?: return null
                            return assetLoader.shouldInterceptRequest(uri)
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            val initObj = JSONObject()
                                .put("mode", mode)
                                .put("qid", qid)
                                .put("dark", p.isDark)
                                .put("dbBaseUrl", "https://appassets.androidplatform.net/assets/db")
                                .put("state", buildHostStateJson(state))
                            view?.evaluateJavascript(
                                "window.StageHost && window.StageHost.init($initObj);",
                                null
                            )
                        }
                    }
                    loadUrl("https://appassets.androidplatform.net/assets/physics-stage/stage-host.html")
                }
            }
        )
    }
}

private fun buildHostStateJson(state: UiState): JSONObject {
    val concept = JSONObject()
    val circuit = JSONObject()
    val method = JSONObject()
    val fbd = JSONObject()
    val flaw = JSONObject()
    val modelStats = JSONObject()
    state.progressB.labProgress.forEach { lp ->
        val rawId = lp.key.substringAfter(":")
        when (lp.kind) {
            "concept" -> concept.put(rawId, lp.score > 0.0)
            "circuit" -> circuit.put(rawId, lp.score)
            "method" -> method.put(rawId, lp.score > 0.0)
            "fbd" -> fbd.put(rawId, lp.score > 0.0)
            "flaw" -> flaw.put(rawId, lp.score > 0.0)
            "modelstat" -> modelStats.put(rawId, JSONObject().put("seen", 1).put("ok", if (lp.score > 0) 1 else 0))
        }
    }
    return JSONObject()
        .put("conceptDone", concept)
        .put("circuitDone", circuit)
        .put("methodDone", method)
        .put("fbdDone", fbd)
        .put("flawDone", flaw)
        .put("modelStats", modelStats)
}

private class NativeStageBridge(
    private val scope: CoroutineScope,
    private val mainHandler: Handler,
    private val webViewProvider: () -> WebView?,
    private val vm: AppViewModel,
    private val stateProvider: () -> UiState,
    private val onBack: () -> Unit,
    private val onOpenSingleQuestion: (String) -> Unit,
    private val onStartCustomSet: (String, String) -> Unit,
    private val onRequestMicPerm: () -> Unit
) {
    @JavascriptInterface
    fun showToast(msg: String) {
        mainHandler.post { vm.showToast(msg) }
    }

    @JavascriptInterface
    fun onLabProgress(kind: String, id: String, score: Double) {
        vm.recordLabProgress(kind, id, score)
    }

    @JavascriptInterface
    fun navigateBack() = onBack()

    @JavascriptInterface
    fun startSingleQuestion(qid: String) = onOpenSingleQuestion(qid)

    @JavascriptInterface
    fun startCustomSet(qidsJson: String, title: String) = onStartCustomSet(qidsJson, title)

    @JavascriptInterface
    fun isAiReady(): Boolean = stateProvider().settings.hasAiKey()

    @JavascriptInterface
    fun requestAiChat(cid: String, messagesJson: String) {
        scope.launch {
            val st = stateProvider()
            val arr = runCatching { JSONArray(messagesJson) }.getOrNull()
            val prompt = buildString {
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        append(obj.optString("content", "")).append("\n")
                    }
                }
            }.ifBlank { messagesJson }

            val res = vm.chatWithAi(
                threadKey = "stage_$cid",
                threadTitle = "实验台 AI 问答",
                userPrompt = prompt
            )
            mainHandler.post {
                val ok = res.isSuccess
                val txt = res.getOrElse { it.message ?: "请求失败" }
                webViewProvider()?.evaluateJavascript(
                    "window.__stageAiCb && window.__stageAiCb[${JSONObject.quote(cid)}] && window.__stageAiCb[${JSONObject.quote(cid)}]($ok, ${JSONObject.quote(txt)});",
                    null
                )
            }
        }
    }

    @JavascriptInterface
    fun speakText(text: String, rate: Double) {
        mainHandler.post { vm.container.speech.speak(text, rate.toFloat()) }
    }

    @JavascriptInterface
    fun stopSpeak() {
        mainHandler.post { vm.container.speech.stopSpeak() }
    }

    @JavascriptInterface
    fun startSensor(mode: String, periodMs: Int) {
        mainHandler.post {
            val started = vm.container.sensors.start(mode, periodMs.toLong()) { s ->
                webViewProvider()?.evaluateJavascript(
                    "window.__sensorSample && window.__sensorSample(${s.timestampMs},${s.ax},${s.ay},${s.az},${s.gx},${s.gy},${s.gz},${s.linZ});",
                    null
                )
            }
            if (!started) {
                vm.showToast("当前设备未检测到运动传感器，可切换下方模拟波形")
            }
        }
    }

    @JavascriptInterface
    fun stopSensor() {
        mainHandler.post { vm.container.sensors.stop() }
    }

    @JavascriptInterface
    fun startAudioMonitor(): Boolean {
        if (!vm.container.acoustic.hasRecordPermission()) {
            mainHandler.post(onRequestMicPerm)
            return false
        }
        return vm.container.acoustic.start { sample ->
            val bins = JSONArray(sample.bins).toString()
            val wave = JSONArray(sample.wave).toString()
            webViewProvider()?.evaluateJavascript(
                "window.__audioSample && window.__audioSample(${sample.db},${sample.hz},${JSONObject.quote(bins)},${JSONObject.quote(wave)});",
                null
            )
        }
    }

    @JavascriptInterface
    fun stopAudioMonitor() {
        mainHandler.post { vm.container.acoustic.stop() }
    }
}

@Composable
private fun LabsOscilloscopeCanvas(
    accentCyan: Color,
    accentGold: Color,
    modifier: Modifier = Modifier
) {
    val inf = rememberInfiniteTransition(label = "oscilloscope")
    val oscPhaseState = inf.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(tween(2600, easing = LinearEasing), RepeatMode.Restart),
        label = "oscPhase"
    )
    val p1 = remember { Path() }
    val p2 = remember { Path() }
    val c1 = remember(accentCyan) { accentCyan.copy(alpha = 0.24f) }
    val c2 = remember(accentGold) { accentGold.copy(alpha = 0.22f) }

    Canvas(modifier = modifier) {
        val oscPhase = oscPhaseState.value
        val cy = size.height * 0.56f
        val amp1 = 17.dp.toPx()
        val amp2 = 11.dp.toPx()
        val steps = 72
        p1.reset()
        p2.reset()
        for (i in 0..steps) {
            val t = i.toFloat() / steps
            val x = size.width * t
            val y1 = cy + sin(t * 4.0 * PI + oscPhase).toFloat() * amp1
            val y2 = cy + sin(t * 3.0 * PI - oscPhase * 1.3 + 1.1).toFloat() * amp2
            if (i == 0) {
                p1.moveTo(x, y1)
                p2.moveTo(x, y2)
            } else {
                p1.lineTo(x, y1)
                p2.lineTo(x, y2)
            }
        }
        drawPath(p1, c1, style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round))
        drawPath(p2, c2, style = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round))
    }
}
