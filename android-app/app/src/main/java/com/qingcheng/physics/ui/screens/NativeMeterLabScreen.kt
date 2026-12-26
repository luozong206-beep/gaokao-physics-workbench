package com.qingcheng.physics.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.components.CompactButtonPadding
import com.qingcheng.physics.ui.components.GradientPrimaryButton
import com.qingcheng.physics.ui.components.HairlineChip
import com.qingcheng.physics.ui.components.PaperCard
import com.qingcheng.physics.ui.components.PaperTopBar
import com.qingcheng.physics.ui.components.ReferencePaperBox
import com.qingcheng.physics.ui.components.SegmentedPillBar
import com.qingcheng.physics.ui.components.SingleLineButtonText
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.random.Random

/**
 * Pure-Kotlin reading math for Vernier Caliper (10/20/50 div) and Micrometer Screw Gauge.
 * Unit-tested directly on plain JVM.
 */
object VernierMath {
    fun formatCaliperMm(mainMm: Int, vernierIdx: Int, divisions: Int): Double {
        val resolution = 1.0 / divisions.toDouble()
        return mainMm + vernierIdx * resolution
    }

    fun decomposeCaliper(valueMm: Double, divisions: Int): Pair<Int, Int> {
        val clamped = valueMm.coerceIn(0.0, 45.0)
        val step = 1.0 / divisions
        val quantized = (clamped / step).roundToInt() * step
        val main = floor(quantized + 1e-9).toInt()
        val fracIdx = ((quantized - main) / step).roundToInt().coerceIn(0, divisions - 1)
        return main to fracIdx
    }

    fun decomposeMicrometer(valueMm: Double): Pair<Double, Double> {
        val clamped = valueMm.coerceIn(0.0, 20.0)
        val mainHalfMm = floor(clamped * 2.0 + 1e-9) * 0.5
        val drumMm = ((clamped - mainHalfMm) * 100.0).coerceIn(0.0, 50.0)
        return mainHalfMm to drumMm
    }

    fun gradeReading(userInput: String, targetMm: Double, tolMm: Double): Boolean {
        val clean = userInput.trim()
            .replace("mm", "", ignoreCase = true)
            .replace("毫米", "")
            .replace(" ", "")
        val parsed = clean.toDoubleOrNull() ?: return false
        return abs(parsed - targetMm) <= tolMm
    }
}

/**
 * Flagship P2 Native 120Hz Jetpack Compose Canvas Lab:
 * Vernier Caliper (10/20/50 divisions) & Micrometer Screw Gauge interactive trainer.
 * Zero WebView overhead, instant launch, haptic feedback, drag-to-slide & quiz grading.
 */
@Composable
fun NativeMeterLabScreen(
    vm: AppViewModel,
    onBack: () -> Unit,
    onOpenWebLab: () -> Unit
) {
    val p = LocalPaperColors.current
    val haptic = LocalHapticFeedback.current

    var tool by remember { mutableStateOf("caliper") } // "caliper" | "micro"
    var divisions by remember { mutableIntStateOf(20) } // 10 | 20 | 50
    var readingMm by remember { mutableDoubleStateOf(12.35) }
    var quizMode by remember { mutableStateOf(false) }
    var answerDraft by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var streak by remember { mutableIntStateOf(0) }

    fun randomizeTarget() {
        feedback = null
        answerDraft = ""
        readingMm = if (tool == "caliper") {
            val m = Random.nextInt(3, 38)
            val idx = Random.nextInt(1, divisions)
            VernierMath.formatCaliperMm(m, idx, divisions)
        } else {
            val half = Random.nextInt(1, 28) * 0.5
            val sub = Random.nextInt(0, 50) * 0.01 + Random.nextInt(0, 10) * 0.001
            (half + sub).coerceIn(0.5, 18.0)
        }
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = "游标卡尺 & 螺旋测微器精读",
            subtitle = "原生 120Hz 交互仪器 · 零延迟缩放实操",
            onBack = onBack,
            actions = {
                HairlineChip("经典版", onClick = onOpenWebLab)
            }
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                SegmentedPillBar(
                    items = listOf("caliper" to "游标卡尺", "micro" to "螺旋测微器"),
                    selectedId = tool,
                    onSelect = { next ->
                        tool = next
                        feedback = null
                        answerDraft = ""
                        readingMm = if (next == "caliper") 12.35 else 4.732
                    }
                )
            }

            if (tool == "caliper") {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("分度值:", style = MaterialTheme.typography.labelMedium, color = p.inkMuted)
                        listOf(10 to "10分度 (0.1mm)", 20 to "20分度 (0.05mm)", 50 to "50分度 (0.02mm)").forEach { (d, lbl) ->
                            HairlineChip(lbl, selected = divisions == d) {
                                divisions = d
                                val (m, idx) = VernierMath.decomposeCaliper(readingMm, d)
                                readingMm = VernierMath.formatCaliperMm(m, idx, d)
                                feedback = null
                            }
                        }
                    }
                }
            }

            item {
                PaperCard(padding = 14.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        HairlineChip(
                            text = if (quizMode) "盲读考核模式" else "演示探索模式",
                            selected = quizMode,
                            accentColor = if (quizMode) p.penAmber else p.penBlue,
                            onClick = {
                                quizMode = !quizMode
                                feedback = null
                                if (quizMode) randomizeTarget()
                            }
                        )
                        Text(
                            text = if (streak > 0) "连对 $streak 题" else "拖动标尺微调",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (streak > 0) p.penGreen else p.inkMuted
                        )
                    }
                    Spacer(Modifier.height(12.dp))

                    if (tool == "caliper") {
                        VernierCaliperCanvas(
                            valueMm = readingMm,
                            divisions = divisions,
                            isDark = p.isDark,
                            accentBlue = p.penBlue,
                            accentGreen = p.penGreen,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(168.dp)
                                .pointerInput(divisions) {
                                    detectHorizontalDragGestures { change, dragAmount ->
                                        change.consume()
                                        val next = (readingMm + dragAmount * 0.03).coerceIn(0.0, 42.0)
                                        val (m, idx) = VernierMath.decomposeCaliper(next, divisions)
                                        readingMm = VernierMath.formatCaliperMm(m, idx, divisions)
                                    }
                                }
                        )
                    } else {
                        MicrometerCanvas(
                            valueMm = readingMm,
                            isDark = p.isDark,
                            accentBlue = p.penBlue,
                            accentAmber = p.penAmber,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(180.dp)
                                .pointerInput(Unit) {
                                    detectHorizontalDragGestures { change, dragAmount ->
                                        change.consume()
                                        readingMm = (readingMm + dragAmount * 0.008).coerceIn(0.0, 18.0)
                                    }
                                }
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    val maxRange = if (tool == "caliper") 42f else 18f
                    Slider(
                        value = readingMm.toFloat().coerceIn(0f, maxRange),
                        onValueChange = { v ->
                            readingMm = if (tool == "caliper") {
                                val (m, idx) = VernierMath.decomposeCaliper(v.toDouble(), divisions)
                                VernierMath.formatCaliperMm(m, idx, divisions)
                            } else {
                                (v * 1000.0).roundToInt() / 1000.0
                            }
                            feedback = null
                        },
                        valueRange = 0f..maxRange
                    )

                    if (!quizMode) {
                        Spacer(Modifier.height(6.dp))
                        ReferencePaperBox(title = "实时读数拆解") {
                            if (tool == "caliper") {
                                val (mainMm, idx) = VernierMath.decomposeCaliper(readingMm, divisions)
                                val prec = 1.0 / divisions
                                val precStr = String.format(Locale.US, if (divisions == 10) "%.1f" else "%.2f", prec)
                                val totalStr = String.format(Locale.US, if (divisions == 10) "%.1f" else "%.2f", readingMm)
                                Text(
                                    text = "读数 = 主尺 ${mainMm} mm + 游标第 ${idx} 格 × ${precStr} mm = ${totalStr} mm",
                                    style = MaterialTheme.typography.titleSmall.copy(fontFamily = FontFamily.Monospace),
                                    fontWeight = FontWeight.Bold,
                                    color = p.penBlue
                                )
                                Text(
                                    text = "口诀：先读游标零刻线左侧主尺整毫米，再找唯一对齐刻线乘以精度（不估读）。",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = p.inkMuted
                                )
                            } else {
                                val (mainHalf, drumDiv) = VernierMath.decomposeMicrometer(readingMm)
                                val drumVal = drumDiv * 0.01
                                Text(
                                    text = String.format(
                                        Locale.US,
                                        "读数 = 固定刻度 %.1f mm + 可动刻度 %.1f × 0.01 mm = %.3f mm",
                                        mainHalf,
                                        drumDiv,
                                        mainHalf + drumVal
                                    ),
                                    style = MaterialTheme.typography.titleSmall.copy(fontFamily = FontFamily.Monospace),
                                    fontWeight = FontWeight.Bold,
                                    color = p.penBlue
                                )
                                Text(
                                    text = "口诀：注意半毫米刻线是否露出！可动刻度必须估读到千分之一毫米（0.001 mm）。",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = p.inkMuted
                                )
                            }
                        }
                    }
                }
            }

            item {
                PaperCard(padding = 14.dp) {
                    Text(
                        if (quizMode) "请输入你的盲读结果 (mm)" else "切换自测验证",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(8.dp))
                    if (quizMode) {
                        OutlinedTextField(
                            value = answerDraft,
                            onValueChange = { answerDraft = it },
                            label = { Text(if (tool == "caliper") "例如 12.35" else "例如 4.732") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(modifier = Modifier.weight(1.2f)) {
                                GradientPrimaryButton(
                                    text = "判定读数",
                                    onClick = {
                                        val tol = if (tool == "caliper") 0.005 else 0.003
                                        val ok = VernierMath.gradeReading(answerDraft, readingMm, tol)
                                        val expected = if (tool == "caliper") {
                                            String.format(Locale.US, if (divisions == 10) "%.1f" else "%.2f", readingMm)
                                        } else {
                                            String.format(Locale.US, "%.3f", readingMm)
                                        }
                                        if (ok) {
                                            streak++
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            feedback = true to "读数精准！标准值 $expected mm"
                                            vm.recordLabProgress("native_meter", tool, 1.0, "{\"streak\":$streak}")
                                        } else {
                                            streak = 0
                                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            feedback = false to "偏差偏大，正确读数应为 $expected mm（核对对齐刻线与半毫米线）"
                                        }
                                    }
                                )
                            }
                            OutlinedButton(
                                onClick = { randomizeTarget() },
                                modifier = Modifier.weight(0.8f).heightIn(min = 46.dp),
                                shape = RoundedCornerShape(14.dp),
                                contentPadding = CompactButtonPadding
                            ) { SingleLineButtonText("换一题", color = p.penBlue) }
                        }
                    } else {
                        OutlinedButton(
                            onClick = {
                                quizMode = true
                                randomizeTarget()
                            },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(0.9.dp, p.penBlue.copy(alpha = 0.5f)),
                            contentPadding = CompactButtonPadding
                        ) { SingleLineButtonText("随机出一道盲读考题", color = p.penBlue) }
                    }

                    feedback?.let { (ok, msg) ->
                        Spacer(Modifier.height(10.dp))
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (ok) p.penGreenSoft else p.penRedSoft,
                            border = BorderStroke(0.8.dp, if (ok) p.penGreen else p.penRed),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = msg,
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold,
                                color = if (ok) p.penGreen else p.penRed,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun VernierCaliperCanvas(
    valueMm: Double,
    divisions: Int,
    isDark: Boolean,
    accentBlue: Color,
    accentGreen: Color,
    modifier: Modifier = Modifier
) {
    val textMeasurer = rememberTextMeasurer()
    val bg = if (isDark) Color(0xFF162033) else Color(0xFFF3F6FB)
    val ink = if (isDark) Color(0xFFE2E8F0) else Color(0xFF1E293B)
    val plate = if (isDark) Color(0xFF23304A) else Color(0xFFFFFFFF)
    val (mainMm, matchIdx) = VernierMath.decomposeCaliper(valueMm, divisions)

    Canvas(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
    ) {
        val pad = 16.dp.toPx()
        val pxPerMm = (size.width - pad * 2f) / 52f
        val startMm = (mainMm - 6).coerceAtLeast(0)
        val mainTop = size.height * 0.18f
        val mainH = size.height * 0.34f
        val vernierTop = mainTop + mainH
        val vernierH = size.height * 0.34f

        // Main scale bar
        drawRect(plate, Offset(0f, mainTop), Size(size.width, mainH))
        drawLine(ink.copy(alpha = 0.35f), Offset(0f, vernierTop), Offset(size.width, vernierTop), 1.4.dp.toPx())

        val labelStyle = TextStyle(color = ink, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
        for (mm in startMm..(startMm + 54)) {
            val x = pad + (mm - startMm) * pxPerMm
            if (x < 0f || x > size.width) continue
            val isCm = mm % 10 == 0
            val isHalf = mm % 5 == 0
            val tickH = when {
                isCm -> mainH * 0.56f
                isHalf -> mainH * 0.40f
                else -> mainH * 0.25f
            }
            drawLine(
                color = ink,
                start = Offset(x, vernierTop),
                end = Offset(x, vernierTop - tickH),
                strokeWidth = if (isCm) 1.8.dp.toPx() else 1.dp.toPx()
            )
            if (isCm) {
                val res = textMeasurer.measure("${mm / 10}", labelStyle)
                drawText(res, topLeft = Offset(x - res.size.width / 2f, mainTop + 4.dp.toPx()))
            }
        }

        // Vernier sliding jaw
        val vZeroX = pad + (valueMm.toFloat() - startMm) * pxPerMm
        val vStepMm = when (divisions) {
            10 -> 0.9f
            20 -> 0.95f
            else -> 0.98f
        }
        val vWidth = vStepMm * divisions * pxPerMm

        drawRect(
            color = accentBlue.copy(alpha = if (isDark) 0.24f else 0.14f),
            topLeft = Offset(vZeroX - 8.dp.toPx(), vernierTop),
            size = Size(vWidth + 16.dp.toPx(), vernierH)
        )
        drawRect(
            color = accentBlue.copy(alpha = 0.7f),
            topLeft = Offset(vZeroX - 8.dp.toPx(), vernierTop),
            size = Size(vWidth + 16.dp.toPx(), vernierH),
            style = Stroke(width = 1.dp.toPx())
        )

        val vStepPx = vStepMm * pxPerMm
        val labelStep = if (divisions == 10) 5 else if (divisions == 20) 5 else 10
        for (i in 0..divisions) {
            val x = vZeroX + i * vStepPx
            if (x < 0f || x > size.width) continue
            val isAligned = i == matchIdx
            val isMajor = i % labelStep == 0
            val tickH = if (isAligned) vernierH * 0.65f else if (isMajor) vernierH * 0.48f else vernierH * 0.30f
            drawLine(
                color = if (isAligned) accentGreen else accentBlue,
                start = Offset(x, vernierTop),
                end = Offset(x, vernierTop + tickH),
                strokeWidth = if (isAligned) 2.4.dp.toPx() else if (i == 0) 2.dp.toPx() else 1.dp.toPx()
            )
            if (isMajor && i <= divisions) {
                val res = textMeasurer.measure(
                    "$i",
                    TextStyle(
                        color = if (isAligned) accentGreen else accentBlue,
                        fontSize = 9.sp,
                        fontWeight = if (isAligned) FontWeight.Bold else FontWeight.Normal,
                        fontFamily = FontFamily.Monospace
                    )
                )
                drawText(res, topLeft = Offset(x - res.size.width / 2f, vernierTop + vernierH - res.size.height - 3.dp.toPx()))
            }
        }
    }
}

@Composable
private fun MicrometerCanvas(
    valueMm: Double,
    isDark: Boolean,
    accentBlue: Color,
    accentAmber: Color,
    modifier: Modifier = Modifier
) {
    val textMeasurer = rememberTextMeasurer()
    val bg = if (isDark) Color(0xFF162033) else Color(0xFFF3F6FB)
    val ink = if (isDark) Color(0xFFE2E8F0) else Color(0xFF1E293B)
    val sleeveColor = if (isDark) Color(0xFF23304A) else Color(0xFFFFFFFF)
    val (_, drumDiv) = VernierMath.decomposeMicrometer(valueMm)

    Canvas(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
    ) {
        val midY = size.height * 0.5f
        val leftX = 24.dp.toPx()
        val sleeveW = size.width * 0.62f
        val pxPerMm = (sleeveW - 24.dp.toPx()) / 18f

        // Fixed sleeve body
        drawRect(sleeveColor, Offset(leftX, midY - 40.dp.toPx()), Size(sleeveW, 80.dp.toPx()))
        drawRect(ink.copy(alpha = 0.35f), Offset(leftX, midY - 40.dp.toPx()), Size(sleeveW, 80.dp.toPx()), style = Stroke(1.2.dp.toPx()))
        drawLine(ink, Offset(leftX, midY), Offset(leftX + sleeveW, midY), 1.6.dp.toPx())

        // Fixed sleeve ticks (whole mm above, half mm below)
        val lblStyle = TextStyle(color = ink, fontSize = 9.sp, fontFamily = FontFamily.Monospace)
        for (i in 0..36) {
            val mm = i * 0.5f
            val x = leftX + 12.dp.toPx() + mm * pxPerMm
            if (x > leftX + sleeveW) break
            if (i % 2 == 0) {
                drawLine(ink, Offset(x, midY), Offset(x, midY - 22.dp.toPx()), 1.4.dp.toPx())
                if ((i / 2) % 5 == 0) {
                    val m = textMeasurer.measure("${i / 2}", lblStyle)
                    drawText(m, topLeft = Offset(x - m.size.width / 2f, midY - 38.dp.toPx()))
                }
            } else {
                drawLine(accentAmber, Offset(x, midY), Offset(x, midY + 18.dp.toPx()), 1.2.dp.toPx())
            }
        }

        // Sliding thimble drum
        val thimbleX = leftX + 12.dp.toPx() + valueMm.toFloat() * pxPerMm
        val drumW = size.width - thimbleX - 12.dp.toPx()
        if (drumW > 12f) {
            drawRect(
                color = accentBlue.copy(alpha = if (isDark) 0.25f else 0.14f),
                topLeft = Offset(thimbleX, midY - 56.dp.toPx()),
                size = Size(drumW, 112.dp.toPx())
            )
            drawRect(
                color = accentBlue,
                topLeft = Offset(thimbleX, midY - 56.dp.toPx()),
                size = Size(drumW, 112.dp.toPx()),
                style = Stroke(1.3.dp.toPx())
            )

            // Rotating drum ticks around midY
            val pxPerDiv = 5.5.dp.toPx()
            for (k in -9..9) {
                val rawDiv = (drumDiv.roundToInt() + k + 50) % 50
                val offsetY = midY - ((drumDiv.roundToInt() + k) - drumDiv.toFloat()) * pxPerDiv
                if (offsetY < midY - 52.dp.toPx() || offsetY > midY + 52.dp.toPx()) continue
                val isFive = rawDiv % 5 == 0
                val len = if (isFive) 24.dp.toPx() else 14.dp.toPx()
                drawLine(
                    color = if (isFive) accentBlue else ink.copy(alpha = 0.7f),
                    start = Offset(thimbleX, offsetY),
                    end = Offset(thimbleX + len, offsetY),
                    strokeWidth = if (isFive) 1.6.dp.toPx() else 1.dp.toPx()
                )
                if (isFive) {
                    val dm = textMeasurer.measure(
                        "$rawDiv",
                        TextStyle(color = accentBlue, fontSize = 9.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
                    )
                    drawText(dm, topLeft = Offset(thimbleX + len + 4.dp.toPx(), offsetY - dm.size.height / 2f))
                }
            }
        }
    }
}
