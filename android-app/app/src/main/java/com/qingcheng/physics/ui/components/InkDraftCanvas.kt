package com.qingcheng.physics.ui.components

import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Path as AndroidPath
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.qingcheng.physics.core.designsystem.LocalPaperColors

data class InkStroke(
    val colorArgb: Int,
    val widthPx: Float,
    val isEraser: Boolean,
    val points: List<Offset>
)

/**
 * Native Compose Physics Ink Scratchpad & FBD Annotation Canvas:
 * Supports pen colors (Obsidian, PenBlue, PenRed, PenGreen), eraser, undo, clear,
 * subtle ruling paper grid, and bitmap snapshot export for Vision AI grading.
 */
@Composable
fun InkDraftCanvas(
    modifier: Modifier = Modifier,
    height: Dp = 220.dp,
    onExportForAi: ((Bitmap) -> Unit)? = null
) {
    val p = LocalPaperColors.current
    val strokes = remember { mutableStateListOf<InkStroke>() }
    var activePoints by remember { mutableStateOf<List<Offset>>(emptyList()) }
    var selectedColor by remember(p.isDark) { mutableIntStateOf(p.inkPrimary.toArgb()) }
    var strokeWidth by remember { mutableFloatStateOf(5f) }
    var eraserMode by remember { mutableStateOf(false) }
    var canvasSize by remember { mutableStateOf(IntSize(720, 440)) }

    val palette = listOf(
        p.inkPrimary.toArgb() to "墨黑",
        p.penBlue.toArgb() to "批注蓝",
        p.penRed.toArgb() to "错因红",
        p.penGreen.toArgb() to "验算绿"
    )

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = p.paper,
        border = BorderStroke(1.dp, p.hairlineBorder)
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(p.surface)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                palette.forEach { (argb, _) ->
                    val chosen = !eraserMode && selectedColor == argb
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .clip(CircleShape)
                            .background(Color(argb))
                            .border(
                                width = if (chosen) 2.5.dp else 1.dp,
                                color = if (chosen) p.penBlue else p.hairlineBorder,
                                shape = CircleShape
                            )
                            .clickable {
                                eraserMode = false
                                selectedColor = argb
                            }
                    )
                }

                HairlineChip(
                    text = if (strokeWidth > 6f) "粗笔" else "细笔",
                    selected = !eraserMode && strokeWidth > 6f,
                    onClick = {
                        eraserMode = false
                        strokeWidth = if (strokeWidth > 6f) 4.5f else 8.5f
                    }
                )
                HairlineChip(
                    text = "橡皮",
                    selected = eraserMode,
                    accentColor = p.penAmber,
                    onClick = { eraserMode = !eraserMode }
                )
                HairlineChip(
                    text = "撤销",
                    onClick = {
                        if (strokes.isNotEmpty()) strokes.removeAt(strokes.lastIndex)
                    }
                )
                HairlineChip(
                    text = "清空",
                    accentColor = p.penRed,
                    onClick = { strokes.clear() }
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(height)
                    .background(p.paper)
                    .onSizeChanged { canvasSize = it }
            ) {
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(selectedColor, strokeWidth, eraserMode) {
                            detectDragGestures(
                                onDragStart = { start ->
                                    activePoints = listOf(start)
                                },
                                onDrag = { change, _ ->
                                    change.consume()
                                    activePoints = activePoints + change.position
                                },
                                onDragEnd = {
                                    if (activePoints.isNotEmpty()) {
                                        strokes += InkStroke(
                                            colorArgb = if (eraserMode) p.paper.toArgb() else selectedColor,
                                            widthPx = if (eraserMode) 28f else strokeWidth,
                                            isEraser = eraserMode,
                                            points = activePoints
                                        )
                                        activePoints = emptyList()
                                    }
                                },
                                onDragCancel = {
                                    activePoints = emptyList()
                                }
                            )
                        }
                ) {
                    val gridColor = p.hairlineBorder.copy(alpha = 0.25f)
                    val step = 48f
                    var gx = step
                    while (gx < size.width) {
                        drawLine(gridColor, Offset(gx, 0f), Offset(gx, size.height), strokeWidth = 1f)
                        gx += step
                    }
                    var gy = step
                    while (gy < size.height) {
                        drawLine(gridColor, Offset(0f, gy), Offset(size.width, gy), strokeWidth = 1f)
                        gy += step
                    }

                    fun drawInk(st: InkStroke) {
                        if (st.points.isEmpty()) return
                        val col = if (st.isEraser) p.paper else Color(st.colorArgb)
                        if (st.points.size == 1) {
                            drawCircle(col, radius = st.widthPx / 2f, center = st.points.first())
                            return
                        }
                        val path = Path().apply {
                            moveTo(st.points.first().x, st.points.first().y)
                            for (i in 1 until st.points.size) {
                                lineTo(st.points[i].x, st.points[i].y)
                            }
                        }
                        drawPath(
                            path = path,
                            color = col,
                            style = Stroke(width = st.widthPx, cap = StrokeCap.Round, join = StrokeJoin.Round)
                        )
                    }

                    strokes.forEach { drawInk(it) }
                    if (activePoints.isNotEmpty()) {
                        drawInk(
                            InkStroke(
                                colorArgb = if (eraserMode) p.paper.toArgb() else selectedColor,
                                widthPx = if (eraserMode) 28f else strokeWidth,
                                isEraser = eraserMode,
                                points = activePoints
                            )
                        )
                    }
                }

                if (strokes.isEmpty() && activePoints.isEmpty()) {
                    Text(
                        text = "手写演算 / 画受力分析草图区（支持直接送 AI 批改）",
                        color = p.inkMuted.copy(alpha = 0.65f),
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(10.dp)
                    )
                }
            }

            if (onExportForAi != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(p.surface)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.End
                ) {
                    HairlineChip(
                        text = "AI 批改此手写草稿 (${strokes.size} 笔)",
                        selected = strokes.isNotEmpty(),
                        accentColor = p.penBlue,
                        onClick = {
                            if (strokes.isNotEmpty()) {
                                val bmp = exportStrokesToBitmap(
                                    strokes = strokes.toList(),
                                    w = canvasSize.width.coerceAtLeast(600),
                                    h = canvasSize.height.coerceAtLeast(360)
                                )
                                onExportForAi(bmp)
                            }
                        }
                    )
                }
            }
        }
    }
}

private fun exportStrokesToBitmap(strokes: List<InkStroke>, w: Int, h: Int): Bitmap {
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = AndroidCanvas(bmp)
    c.drawColor(android.graphics.Color.WHITE)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    for (st in strokes) {
        if (st.points.isEmpty()) continue
        paint.color = if (st.isEraser) android.graphics.Color.WHITE else st.colorArgb
        paint.strokeWidth = st.widthPx
        if (st.points.size == 1) {
            c.drawPoint(st.points[0].x, st.points[0].y, paint)
        } else {
            val path = AndroidPath()
            path.moveTo(st.points[0].x, st.points[0].y)
            for (i in 1 until st.points.size) {
                path.lineTo(st.points[i].x, st.points[i].y)
            }
            c.drawPath(path, paint)
        }
    }
    return bmp
}
