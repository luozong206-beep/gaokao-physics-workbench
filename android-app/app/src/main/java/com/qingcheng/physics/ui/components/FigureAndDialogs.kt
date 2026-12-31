package com.qingcheng.physics.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import coil.request.ImageRequest
import coil.size.Size
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.domain.engine.MathTextFormatter
@Composable
fun ShareCodeDialog(
    initialCode: String,
    onDismiss: () -> Unit,
    onImportCode: (String) -> String?
) {
    val p = LocalPaperColors.current
    val clipboard = LocalClipboardManager.current
    var codeInput by remember { mutableStateOf(initialCode) }
    var copied by remember { mutableStateOf(false) }
    var importFeedback by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.surface,
        shape = RoundedCornerShape(22.dp),
        title = { Text("离线试卷口令 · PHYSQ1", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "显示完整口令，可复制发给同学或粘贴他人分享的口令核验后开练（纯离线可用）。",
                    style = MaterialTheme.typography.bodySmall
                )
                OutlinedTextField(
                    value = codeInput,
                    onValueChange = { codeInput = it; copied = false; importFeedback = null },
                    label = { Text("完整 PHYSQ1 口令（${codeInput.length} 字符）") },
                    minLines = 3,
                    maxLines = 6,
                    shape = RoundedCornerShape(12.dp),
                    textStyle = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                    modifier = Modifier.fillMaxWidth()
                )
                if (copied) {
                    Text("已复制完整口令到剪贴板", style = MaterialTheme.typography.labelMedium, color = p.penGreen)
                }
                if (!importFeedback.isNullOrBlank()) {
                    Text(importFeedback!!, style = MaterialTheme.typography.bodySmall, color = p.penRed)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val err = onImportCode(codeInput.trim())
                if (err == null) onDismiss() else importFeedback = err
            }) {
                Text("核验并开练", color = p.penBlue, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            Row {
                if (codeInput.isNotBlank()) {
                    TextButton(onClick = {
                        clipboard.setText(AnnotatedString(codeInput.trim()))
                        copied = true
                    }) {
                        Text("复制全部")
                    }
                }
                TextButton(onClick = onDismiss) {
                    Text("关闭", color = p.inkMuted)
                }
            }
        }
    )
}

@Composable
fun QuestionFigureBox(
    figAsset: String?,
    figSvg: String?,
    modifier: Modifier = Modifier
) {
    if (figAsset.isNullOrBlank() && figSvg.isNullOrBlank()) return
    val p = LocalPaperColors.current
    val ctx = LocalContext.current
    var showZoomDialog by remember(figAsset, figSvg) { mutableStateOf(false) }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        if (!figAsset.isNullOrBlank()) {
            val req = remember(figAsset, ctx) {
                ImageRequest.Builder(ctx)
                    .data("file:///android_asset/db/$figAsset")
                    .size(Size.ORIGINAL)
                    .build()
            }
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .clickable { showZoomDialog = true },
                shape = RoundedCornerShape(14.dp),
                color = if (p.isDark) Color(0xFFF5F4F0) else Color.White,
                border = BorderStroke(0.8.dp, p.hairlineBorder)
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    AsyncImage(
                        model = req,
                        contentDescription = "题目配图",
                        modifier = Modifier
                            .fillMaxWidth()
                            .wrapContentHeight()
                            .heightIn(min = 96.dp, max = 420.dp),
                        contentScale = ContentScale.Fit
                    )
                    Text(
                        text = "点击图片放大查看全图",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF526071),
                        modifier = Modifier
                            .align(Alignment.End)
                            .padding(top = 4.dp)
                    )
                }
            }
        }

        if (!figSvg.isNullOrBlank()) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .clickable { showZoomDialog = true },
                shape = RoundedCornerShape(14.dp),
                color = if (p.isDark) p.surfaceSubtle else Color.White,
                border = BorderStroke(0.8.dp, p.hairlineBorder)
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    key(figSvg) {
                        MathFormulaView(text = figSvg, mode = "svg")
                    }
                    Text(
                        text = "点击放大矢量图",
                        style = MaterialTheme.typography.labelSmall,
                        color = p.penBlue,
                        modifier = Modifier
                            .align(Alignment.End)
                            .padding(top = 2.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(p.penBlueSoft)
                            .padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }
        }
    }

    if (showZoomDialog) {
        Dialog(
            onDismissRequest = { showZoomDialog = false },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.88f))
            ) {
                if (!figAsset.isNullOrBlank()) {
                    var scale by remember { mutableFloatStateOf(1f) }
                    var offset by remember { mutableStateOf(Offset.Zero) }
                    val zoomReq = remember(figAsset, ctx) {
                        ImageRequest.Builder(ctx)
                            .data("file:///android_asset/db/$figAsset")
                            .size(Size.ORIGINAL)
                            .build()
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 12.dp, vertical = 56.dp)
                            .background(Color.White, RoundedCornerShape(16.dp))
                            .clip(RoundedCornerShape(16.dp))
                            .pointerInput(Unit) {
                                detectTapGestures(
                                    onDoubleTap = {
                                        scale = 1f
                                        offset = Offset.Zero
                                    }
                                )
                            }
                            .pointerInput(Unit) {
                                detectTransformGestures { _, pan, zoom, _ ->
                                    val nextScale = (scale * zoom).coerceIn(1f, 4f)
                                    offset = if (nextScale <= 1.01f) {
                                        Offset.Zero
                                    } else {
                                        offset + pan
                                    }
                                    scale = nextScale
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        AsyncImage(
                            model = zoomReq,
                            contentDescription = "放大查看题目配图",
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(12.dp)
                                .graphicsLayer(
                                    scaleX = scale,
                                    scaleY = scale,
                                    translationX = offset.x,
                                    translationY = offset.y
                                ),
                            contentScale = ContentScale.Fit
                        )
                    }
                } else if (!figSvg.isNullOrBlank()) {
                    var scale by remember { mutableFloatStateOf(1f) }
                    var offset by remember { mutableStateOf(Offset.Zero) }
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 56.dp)
                            .align(Alignment.Center),
                        shape = RoundedCornerShape(16.dp),
                        color = if (p.isDark) p.surface else Color.White
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp)
                                    .graphicsLayer(
                                        scaleX = scale,
                                        scaleY = scale,
                                        translationX = offset.x,
                                        translationY = offset.y
                                    )
                            ) {
                                key(figSvg) {
                                    MathFormulaView(text = figSvg, mode = "svg")
                                }
                                Text(
                                    text = "双指缩放 · 双击复位",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = p.inkMuted,
                                    modifier = Modifier
                                        .align(Alignment.End)
                                        .padding(top = 6.dp)
                                )
                            }
                            // Transparent gesture overlay prevents WebView from swallowing pinch/pan/double-tap.
                            Box(
                                modifier = Modifier
                                    .matchParentSize()
                                    .pointerInput(Unit) {
                                        detectTapGestures(
                                            onDoubleTap = {
                                                scale = 1f
                                                offset = Offset.Zero
                                            }
                                        )
                                    }
                                    .pointerInput(Unit) {
                                        detectTransformGestures { _, pan, zoom, _ ->
                                            val nextScale = (scale * zoom).coerceIn(1f, 4f)
                                            offset = if (nextScale <= 1.01f) {
                                                Offset.Zero
                                            } else {
                                                offset + pan
                                            }
                                            scale = nextScale
                                        }
                                    }
                            )
                        }
                    }
                }

                TextButton(
                    onClick = { showZoomDialog = false },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .statusBarsPadding()
                        .padding(12.dp)
                        .background(Color.White.copy(alpha = 0.16f), RoundedCornerShape(999.dp))
                ) {
                    SingleLineButtonText("关闭", color = Color.White)
                }
            }
        }
    }
}

fun stripInlineLatexForSummary(raw: String): String =
    MathTextFormatter.formatPlain(raw)
