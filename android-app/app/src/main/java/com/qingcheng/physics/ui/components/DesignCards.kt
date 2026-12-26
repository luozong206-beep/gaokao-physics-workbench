package com.qingcheng.physics.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size as ComposeSize
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
@Composable
fun PaperCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    backgroundColor: Color = LocalPaperColors.current.surface,
    borderColor: Color = LocalPaperColors.current.hairlineBorder,
    padding: Dp = 16.dp,
    elevated: Boolean = false,
    content: @Composable ColumnScope.() -> Unit
) {
    val p = LocalPaperColors.current
    val shape = RoundedCornerShape(22.dp)
    val clickMod = if (onClick != null) {
        Modifier.clip(shape).clickable(onClick = onClick)
    } else {
        Modifier
    }
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .then(clickMod),
        shape = shape,
        color = backgroundColor,
        border = BorderStroke(0.6.dp, borderColor.copy(alpha = if (p.isDark) 0.90f else 0.72f)),
        tonalElevation = 0.dp,
        shadowElevation = if (elevated && !p.isDark) 3.dp else 0.dp
    ) {
        Column(modifier = Modifier.padding(padding), content = content)
    }
}

@Composable
fun GradientHeroCard(
    modifier: Modifier = Modifier,
    padding: Dp = 18.dp,
    colors: List<Color>? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val p = LocalPaperColors.current
    val gradColors = colors ?: listOf(p.obsidianStart, p.obsidianEnd)
    val shape = RoundedCornerShape(24.dp)
    val bgBrush = remember(gradColors) { Brush.linearGradient(gradColors) }
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = shape,
        color = Color.Transparent,
        border = BorderStroke(0.8.dp, Color.White.copy(alpha = 0.12f)),
        tonalElevation = 0.dp,
        shadowElevation = if (p.isDark) 0.dp else 6.dp
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(bgBrush)
                .drawWithCache {
                    val gridCol = Color.White.copy(alpha = 0.045f)
                    val step = 28.dp.toPx()
                    val strokeW = 0.7.dp.toPx()
                    val cyanCenter = Offset(size.width * 0.90f, size.height * 0.12f)
                    val cyanRadius = size.width * 0.60f
                    val cyanBrush = Brush.radialGradient(
                        listOf(p.accentCyan.copy(alpha = 0.19f), Color.Transparent),
                        center = cyanCenter,
                        radius = cyanRadius
                    )
                    val goldCenter = Offset(size.width * 0.08f, size.height * 0.92f)
                    val goldRadius = size.width * 0.50f
                    val goldBrush = Brush.radialGradient(
                        listOf(p.accentGold.copy(alpha = 0.12f), Color.Transparent),
                        center = goldCenter,
                        radius = goldRadius
                    )
                    onDrawBehind {
                        var gx = step
                        while (gx < size.width) {
                            drawLine(gridCol, Offset(gx, 0f), Offset(gx, size.height), strokeW)
                            gx += step
                        }
                        var gy = step
                        while (gy < size.height) {
                            drawLine(gridCol, Offset(0f, gy), Offset(size.width, gy), strokeW)
                            gy += step
                        }
                        drawCircle(brush = cyanBrush, radius = cyanRadius, center = cyanCenter)
                        drawCircle(brush = goldBrush, radius = goldRadius, center = goldCenter)
                    }
                }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(padding),
                content = content
            )
        }
    }
}


@Composable
fun ReferencePaperBox(
    title: String? = null,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    val p = LocalPaperColors.current
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = p.referencePaper,
        border = BorderStroke(0.8.dp, p.penBlue.copy(alpha = if (p.isDark) 0.30f else 0.18f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .drawBehind {
                    drawRoundRect(
                        color = p.penBlue.copy(alpha = 0.85f),
                        topLeft = Offset(0f, 12.dp.toPx()),
                        size = ComposeSize(3.5.dp.toPx(), (size.height - 24.dp.toPx()).coerceAtLeast(8f)),
                        cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx())
                    )
                }
        ) {
            Column(modifier = Modifier.padding(start = 15.dp, end = 14.dp, top = 12.dp, bottom = 12.dp)) {
                if (!title.isNullOrBlank()) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = p.penBlue
                    )
                    Spacer(Modifier.height(6.dp))
                }
                content()
            }
        }
    }
}


@Composable
fun PaperTopBar(
    title: String,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {}
) {
    val p = LocalPaperColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(p.glassTopBar)
            .statusBarsPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (onBack != null) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onBack),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(p.surfaceSubtle)
                            .border(0.7.dp, p.hairlineBorder.copy(alpha = 0.7f), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "返回",
                            tint = p.inkPrimary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
                Spacer(Modifier.width(4.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            actions()
        }
        HorizontalDivider(thickness = 0.6.dp, color = p.hairlineBorder.copy(alpha = 0.65f))
    }
}

@Composable
fun SectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    val p = LocalPaperColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(
                modifier = Modifier
                    .width(3.5.dp)
                    .height(15.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Brush.verticalGradient(listOf(p.penBlue, p.penIndigo)))
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = p.inkPrimary,
                fontWeight = FontWeight.Bold
            )
        }
        if (!actionLabel.isNullOrBlank() && onAction != null) {
            Text(
                text = actionLabel,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = p.penBlue,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(p.penBlueSoft)
                    .clickable(onClick = onAction)
                    .padding(horizontal = 10.dp, vertical = 4.dp)
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KnowledgeBadgeRow(
    kpIds: List<String>,
    kpNames: Map<String, String>,
    onKpClick: (String) -> Unit
) {
    if (kpIds.isEmpty()) return
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        kpIds.forEach { kid ->
            val label = kpNames[kid] ?: kid
            HairlineChip(
                text = label,
                selected = false,
                onClick = { onKpClick(kid) }
            )
        }
    }
}

