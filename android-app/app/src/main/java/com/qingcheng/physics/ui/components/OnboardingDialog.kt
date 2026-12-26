package com.qingcheng.physics.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.BugReport
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.qingcheng.physics.domain.engine.OnboardingPlanBuilder

/**
 * 3-step 30-second onboarding experience eliminating cold empty-state friction:
 * 1) Stage & daily goal  2) Focus weak textbook modules  3) Launch 5-question diagnostic or workspace
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun OnboardingDialog(
    onDismissSkip: () -> Unit,
    onComplete: (stageId: String, focusBookIds: Set<String>, startLightning: Boolean) -> Unit
) {
    val p = LocalPaperColors.current
    var step by remember { mutableIntStateOf(0) }
    var stageId by remember { mutableStateOf("g3") }
    var selectedBooks by remember { mutableStateOf(setOf("B1", "B2", "X2")) }
    val selectedStage = remember(stageId) {
        OnboardingPlanBuilder.STAGE_OPTIONS.find { it.id == stageId }
            ?: OnboardingPlanBuilder.STAGE_OPTIONS.last()
    }

    Dialog(
        onDismissRequest = onDismissSkip,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
            shape = RoundedCornerShape(26.dp),
            color = p.surface,
            border = BorderStroke(0.8.dp, p.hairlineBorder)
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = when (step) {
                                0 -> "定制你的物理提分路径"
                                1 -> "选择当前最想突破的模块"
                                else -> "专属学习起点已就绪"
                            },
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = p.inkPrimary
                        )
                        Text(
                            text = "第 ${step + 1} / 3 步 · 约 20 秒完成",
                            style = MaterialTheme.typography.labelSmall,
                            color = p.inkMuted
                        )
                    }
                    TextButton(onClick = onDismissSkip) {
                        Text("跳过", color = p.inkMuted)
                    }
                }

                LinearProgressIndicator(
                    progress = { (step + 1f) / 3f },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(999.dp)),
                    color = p.penBlue,
                    trackColor = p.surfaceSubtle
                )

                when (step) {
                    0 -> {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OnboardingPlanBuilder.STAGE_OPTIONS.forEach { opt ->
                                val active = opt.id == stageId
                                Surface(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .clickable { stageId = opt.id },
                                    shape = RoundedCornerShape(16.dp),
                                    color = if (active) p.penBlueSoft else p.surfaceSubtle,
                                    border = BorderStroke(
                                        width = if (active) 1.4.dp else 0.7.dp,
                                        color = if (active) p.penBlue else p.hairlineBorder
                                    )
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                opt.title,
                                                style = MaterialTheme.typography.titleSmall,
                                                fontWeight = FontWeight.Bold,
                                                color = if (active) p.penBlue else p.inkPrimary
                                            )
                                            Text(
                                                "${opt.subtitle} · 推荐每日 ${opt.recommendedGoal} 题",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = p.inkMuted
                                            )
                                        }
                                        if (active) {
                                            Icon(
                                                Icons.Rounded.CheckCircle,
                                                contentDescription = "已选",
                                                tint = p.penBlue,
                                                modifier = Modifier.size(20.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    1 -> {
                        Text(
                            "可多选 1–6 个模块，系统会优先将对应高频考点编排到 7 日冲刺计划与首轮摸底题组。",
                            style = MaterialTheme.typography.bodySmall,
                            color = p.inkMuted
                        )
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OnboardingPlanBuilder.MODULE_OPTIONS.forEach { (bookId, label) ->
                                val active = selectedBooks.contains(bookId)
                                HairlineChip(
                                    text = label,
                                    selected = active,
                                    accentColor = if (active) p.penBlue else p.inkMuted,
                                    onClick = {
                                        selectedBooks = if (active) {
                                            if (selectedBooks.size > 1) selectedBooks - bookId else selectedBooks
                                        } else {
                                            selectedBooks + bookId
                                        }
                                    }
                                )
                            }
                        }
                    }

                    else -> {
                        ReferencePaperBox(title = "已为你生成专属方案") {
                            Text(
                                "阶段目标：${selectedStage.title}（每日 ${selectedStage.recommendedGoal} 题）",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            Spacer(Modifier.height(4.dp))
                            val labels = OnboardingPlanBuilder.MODULE_OPTIONS
                                .filter { selectedBooks.contains(it.first) }
                                .joinToString("、") { it.second }
                            Text(
                                "重点攻克：$labels",
                                style = MaterialTheme.typography.bodySmall,
                                color = p.inkMuted
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                "提示：全部 111 考点图解、47 公式、1,174 题与离线拍题扫描均可免联网使用。",
                                style = MaterialTheme.typography.labelSmall,
                                color = p.penGreen
                            )
                        }
                    }
                }

                Spacer(Modifier.height(2.dp))

                if (step < 2) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (step > 0) {
                            OutlinedButton(
                                onClick = { step-- },
                                modifier = Modifier.weight(0.7f).heightIn(min = 44.dp),
                                shape = RoundedCornerShape(14.dp),
                                contentPadding = CompactButtonPadding
                            ) { SingleLineButtonText("上一步", color = p.inkPrimary) }
                        }
                        Box(modifier = Modifier.weight(1.3f)) {
                            GradientPrimaryButton(
                                text = if (step == 0) "下一步：选薄弱模块" else "生成专属计划",
                                onClick = { step++ }
                            )
                        }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        GradientPrimaryButton(
                            text = "开始 5 题闪电定位",
                            icon = Icons.Rounded.Bolt,
                            onClick = { onComplete(stageId, selectedBooks, true) }
                        )
                        OutlinedButton(
                            onClick = { onComplete(stageId, selectedBooks, false) },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 42.dp),
                            shape = RoundedCornerShape(14.dp),
                            contentPadding = CompactButtonPadding
                        ) { SingleLineButtonText("直接进入物理工作台", color = p.penBlue) }
                    }
                }
            }
        }
    }
}

@Composable
fun DiagnosticsLogDialog(onDismiss: () -> Unit) {
    val p = LocalPaperColors.current
    val clipboard = LocalClipboardManager.current
    var reportText by remember { mutableStateOf(CrashReporter.exportReportText()) }
    var copied by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.surface,
        shape = RoundedCornerShape(22.dp),
        icon = { Icon(Icons.Rounded.BugReport, contentDescription = null, tint = p.penBlue) },
        title = { Text("本地诊断与崩溃日志", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "异常日志仅保存在本机沙盒目录，不自动上传。如遇闪退，可复制下方堆栈发给开发者排查。",
                    style = MaterialTheme.typography.bodySmall,
                    color = p.inkMuted
                )
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 120.dp, max = 300.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(p.surfaceSubtle)
                        .border(0.7.dp, p.hairlineBorder, RoundedCornerShape(12.dp))
                        .verticalScroll(rememberScrollState())
                        .padding(10.dp)
                ) {
                    Text(
                        text = reportText,
                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                        color = p.inkPrimary
                    )
                }
                if (copied) {
                    Text("已复制诊断报告到剪贴板", style = MaterialTheme.typography.labelSmall, color = p.penGreen)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                clipboard.setText(AnnotatedString(reportText))
                copied = true
            }) {
                Text("复制报告", color = p.penBlue, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            Row {
                TextButton(onClick = {
                    CrashReporter.clearLogs()
                    reportText = CrashReporter.exportReportText()
                    copied = false
                }) {
                    Text("清空", color = p.penRed)
                }
                Spacer(Modifier.width(4.dp))
                TextButton(onClick = onDismiss) {
                    Text("关闭", color = p.inkMuted)
                }
            }
        }
    )
}

@Composable
fun OpenSourceNoticesDialog(onDismiss: () -> Unit) {
    val p = LocalPaperColors.current
    val notices = remember {
        listOf(
            "DocAligner (quad_detect.onnx)" to "Apache-2.0 · DocsaidLab · 四角热力图检测",
            "RapidOCR / PaddleOCR PP-OCRv4" to "Apache-2.0 · RapidAI / PaddlePaddle · 文字检测与识别",
            "OpenCV Android SDK 4.10.0" to "Apache-2.0 · 图像处理与轮廓分析",
            "ONNX Runtime Android 1.21.0" to "MIT · Microsoft · 端侧模型推理运行时",
            "KaTeX" to "MIT · Khan Academy · 复杂二维公式排版",
            "Google ML Kit Text Recognition" to "Google ML Kit Terms · 中文离线 OCR 回退"
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.surface,
        shape = RoundedCornerShape(22.dp),
        icon = { Icon(Icons.Rounded.Description, contentDescription = null, tint = p.penBlue) },
        title = { Text("关于与开源许可", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 360.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    "物理工作台（离线优先原生 Android 版）遵守各开源组件协议，核心学习数据与照片均默认保存在本机，仅在你主动调用 AI 时发送加密请求。",
                    style = MaterialTheme.typography.bodySmall,
                    color = p.inkMuted
                )
                notices.forEach { (name, desc) ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(p.surfaceSubtle)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Text(name, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = p.inkPrimary)
                        Text(desc, style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("知道了", color = p.penBlue, fontWeight = FontWeight.Bold)
            }
        }
    )
}
