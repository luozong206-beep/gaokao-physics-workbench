package com.qingcheng.physics.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size as ComposeSize
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
@Composable
fun AtmosphericCanvasBackground(modifier: Modifier = Modifier) {
    val p = LocalPaperColors.current
    Box(
        modifier = modifier
            .fillMaxSize()
            .drawWithCache {
                val topRightCenter = Offset(size.width * 0.92f, size.height * 0.04f)
                val topRightRadius = size.width * 0.85f
                val topRightBrush = Brush.radialGradient(
                    colors = if (p.isDark) {
                        listOf(Color(0xFF1D4ED8).copy(alpha = 0.16f), Color.Transparent)
                    } else {
                        listOf(Color(0xFF38BDF8).copy(alpha = 0.11f), Color.Transparent)
                    },
                    center = topRightCenter,
                    radius = topRightRadius
                )
                val topLeftCenter = Offset(size.width * 0.05f, size.height * 0.14f)
                val topLeftRadius = size.width * 0.72f
                val topLeftBrush = Brush.radialGradient(
                    colors = if (p.isDark) {
                        listOf(Color(0xFF4338CA).copy(alpha = 0.12f), Color.Transparent)
                    } else {
                        listOf(Color(0xFFF59E0B).copy(alpha = 0.09f), Color.Transparent)
                    },
                    center = topLeftCenter,
                    radius = topLeftRadius
                )
                onDrawBehind {
                    drawRect(color = p.paper)
                    drawCircle(brush = topRightBrush, radius = topRightRadius, center = topRightCenter)
                    drawCircle(brush = topLeftBrush, radius = topLeftRadius, center = topLeftCenter)
                }
            }
    )
}

@Composable
fun AnimatedOrbitalCrest(
    modifier: Modifier = Modifier,
    size: Dp = 56.dp
) {
    val p = LocalPaperColors.current
    val inf = rememberInfiniteTransition(label = "orbitalCrest")
    val angleState = inf.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(2600, easing = LinearEasing), RepeatMode.Restart),
        label = "orbitAngle"
    )
    Canvas(modifier = modifier.size(size)) {
        val angle = angleState.value
        val c = Offset(this.size.width / 2f, this.size.height / 2f)
        val rx = this.size.width * 0.44f
        val ry = this.size.height * 0.18f
        listOf(0f, 60f, -60f).forEachIndexed { idx, deg ->
            rotate(degrees = deg, pivot = c) {
                drawOval(
                    color = if (idx == 0) p.accentCyan.copy(alpha = 0.85f) else p.penBlue.copy(alpha = 0.45f),
                    topLeft = Offset(c.x - rx, c.y - ry),
                    size = ComposeSize(rx * 2f, ry * 2f),
                    style = Stroke(width = 2.dp.toPx())
                )
            }
        }
        val rad = angle * (PI / 180.0)
        val dot = Offset(c.x + (cos(rad) * rx).toFloat(), c.y + (sin(rad) * ry).toFloat())
        drawCircle(color = p.accentGold, radius = 3.5.dp.toPx(), center = dot)
        drawCircle(color = p.penBlue, radius = 5.dp.toPx(), center = c)
    }
}

@Composable
fun PhysicsBookCoverArt(
    bookIndex: Int,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val lineCol = Color.White.copy(alpha = 0.90f)
        val softCol = Color.White.copy(alpha = 0.32f)
        val sw = 1.6.dp.toPx()

        when (bookIndex % 6) {
            0 -> {
                // Kinematics parabola + velocity vectors
                drawLine(softCol, Offset(w * 0.12f, h * 0.80f), Offset(w * 0.88f, h * 0.80f), 1.dp.toPx())
                drawLine(softCol, Offset(w * 0.16f, h * 0.84f), Offset(w * 0.16f, h * 0.18f), 1.dp.toPx())
                val path = Path().apply {
                    moveTo(w * 0.16f, h * 0.78f)
                    quadraticTo(w * 0.50f, h * 0.04f, w * 0.86f, h * 0.78f)
                }
                drawPath(path, lineCol, style = Stroke(width = sw, cap = StrokeCap.Round))
                drawCircle(Color(0xFFFBBF24), 3.dp.toPx(), Offset(w * 0.50f, h * 0.41f))
                drawLine(Color(0xFFFBBF24), Offset(w * 0.50f, h * 0.41f), Offset(w * 0.72f, h * 0.41f), 1.4.dp.toPx(), StrokeCap.Round)
            }
            1 -> {
                // Planetary ellipses + satellite
                val c = Offset(w * 0.5f, h * 0.5f)
                rotate(-20f, pivot = c) {
                    drawOval(softCol, Offset(w * 0.12f, h * 0.24f), ComposeSize(w * 0.76f, h * 0.52f), style = Stroke(1.dp.toPx()))
                    drawOval(lineCol, Offset(w * 0.22f, h * 0.32f), ComposeSize(w * 0.56f, h * 0.36f), style = Stroke(sw))
                }
                drawCircle(Color(0xFFFBBF24), 5.dp.toPx(), c)
                drawCircle(Color(0xFF38BDF8), 2.8.dp.toPx(), Offset(w * 0.76f, h * 0.35f))
            }
            2 -> {
                // Electric dipole field lines
                val left = Offset(w * 0.28f, h * 0.50f)
                val right = Offset(w * 0.72f, h * 0.50f)
                listOf(0.14f, 0.30f).forEach { bend ->
                    drawPath(
                        Path().apply {
                            moveTo(left.x, left.y)
                            quadraticTo(w * 0.5f, h * bend, right.x, right.y)
                        },
                        softCol, style = Stroke(1.2.dp.toPx())
                    )
                    drawPath(
                        Path().apply {
                            moveTo(left.x, left.y)
                            quadraticTo(w * 0.5f, h * (1f - bend), right.x, right.y)
                        },
                        softCol, style = Stroke(1.2.dp.toPx())
                    )
                }
                drawLine(softCol, left, right, 1.2.dp.toPx())
                drawCircle(Color(0xFFFB7185), 4.5.dp.toPx(), left)
                drawCircle(Color(0xFF38BDF8), 4.5.dp.toPx(), right)
            }
            3 -> {
                // Standing harmonic wave + nodes
                val midY = h * 0.5f
                drawLine(softCol, Offset(w * 0.1f, midY), Offset(w * 0.9f, midY), 1.dp.toPx())
                val p1 = Path()
                val p2 = Path()
                for (i in 0..36) {
                    val t = i / 36f
                    val x = w * (0.1f + 0.8f * t)
                    val dy = sin(t * 2f * PI.toFloat()) * h * 0.28f
                    if (i == 0) {
                        p1.moveTo(x, midY - dy)
                        p2.moveTo(x, midY + dy)
                    } else {
                        p1.lineTo(x, midY - dy)
                        p2.lineTo(x, midY + dy)
                    }
                }
                drawPath(p1, lineCol, style = Stroke(sw, cap = StrokeCap.Round))
                drawPath(p2, softCol, style = Stroke(1.2.dp.toPx(), cap = StrokeCap.Round))
                listOf(0.1f, 0.5f, 0.9f).forEach { drawCircle(Color(0xFFFBBF24), 2.5.dp.toPx(), Offset(w * it, midY)) }
            }
            4 -> {
                // Lorentz helix / magnetic induction coils
                val path = Path()
                for (i in 0..56) {
                    val t = i / 56f
                    val x = w * (0.14f + 0.72f * t) + cos(t * 6f * PI.toFloat()) * w * 0.06f
                    val y = h * 0.5f + sin(t * 6f * PI.toFloat()) * h * 0.25f
                    if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
                }
                drawPath(path, lineCol, style = Stroke(sw, cap = StrokeCap.Round))
                listOf(0.24f, 0.50f, 0.76f).forEach { fx ->
                    drawCircle(softCol, 2.dp.toPx(), Offset(w * fx, h * 0.2f))
                    drawCircle(softCol, 2.dp.toPx(), Offset(w * fx, h * 0.8f))
                }
            }
            else -> {
                // Bohr atomic orbital rings
                val c = Offset(w * 0.5f, h * 0.5f)
                listOf(0f, 60f, -60f).forEach { deg ->
                    rotate(deg, pivot = c) {
                        drawOval(
                            if (deg == 0f) lineCol else softCol,
                            Offset(w * 0.14f, h * 0.34f),
                            ComposeSize(w * 0.72f, h * 0.32f),
                            style = Stroke(1.3.dp.toPx())
                        )
                    }
                }
                drawCircle(Color(0xFFFBBF24), 4.5.dp.toPx(), c)
                drawCircle(accent.copy(alpha = 0.25f), 9.dp.toPx(), c)
                drawCircle(Color(0xFF38BDF8), 2.5.dp.toPx(), Offset(w * 0.82f, h * 0.5f))
            }
        }
    }
}


@Composable
fun RadialScoreGauge(
    progress: Float,
    centerText: String,
    subLabel: String? = null,
    modifier: Modifier = Modifier,
    size: Dp = 86.dp,
    strokeWidth: Dp = 8.dp,
    trackColor: Color = Color.White.copy(alpha = 0.22f),
    activeColors: List<Color> = listOf(Color(0xFF93C5FD), Color.White),
    textColor: Color = Color.White,
    subTextColor: Color = Color.White.copy(alpha = 0.78f)
) {
    val progressState = animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 650),
        label = "radialGauge"
    )
    val sweepBrush = remember(activeColors) { Brush.sweepGradient(activeColors) }
    Box(
        modifier = modifier.size(size),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val animatedProgress = progressState.value
            val strokePx = strokeWidth.toPx()
            val inset = strokePx / 2f
            val arcSize = ComposeSize(this.size.width - strokePx, this.size.height - strokePx)
            drawArc(
                color = trackColor,
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round)
            )
            if (animatedProgress > 0.005f) {
                drawArc(
                    brush = sweepBrush,
                    startAngle = -90f,
                    sweepAngle = 360f * animatedProgress,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = strokePx, cap = StrokeCap.Round)
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = centerText,
                style = if (size >= 64.dp) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.labelMedium,
                color = textColor,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false
            )
            if (!subLabel.isNullOrBlank()) {
                Text(
                    text = subLabel,
                    style = MaterialTheme.typography.labelSmall,
                    color = subTextColor,
                    maxLines = 1,
                    softWrap = false
                )
            }
        }
    }
}

