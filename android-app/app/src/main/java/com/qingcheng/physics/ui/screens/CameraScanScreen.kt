package com.qingcheng.physics.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.data.model.PhotoMistakeEntity
import com.qingcheng.physics.domain.engine.PhotoMistakeHelper
import com.qingcheng.physics.domain.engine.SpacedRepetitionEngine
import com.qingcheng.physics.domain.hardware.DetectedQuestionRegion
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import com.qingcheng.physics.domain.hardware.NormalizedPoint
import com.qingcheng.physics.domain.hardware.ScanClarityReport
import com.qingcheng.physics.domain.hardware.ScanImageProcessor
import com.qingcheng.physics.domain.hardware.ScanMode
import com.qingcheng.physics.domain.vision.VisionPluginManager
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.UiState
import com.qingcheng.physics.ui.components.CompactButtonPadding
import com.qingcheng.physics.ui.components.GradientPrimaryButton
import com.qingcheng.physics.ui.components.HairlineChip
import com.qingcheng.physics.ui.components.MathFormulaView
import com.qingcheng.physics.ui.components.PaperCard
import com.qingcheng.physics.ui.components.PaperTopBar
import com.qingcheng.physics.ui.components.ReferencePaperBox
import com.qingcheng.physics.ui.components.SingleLineButtonText
import com.qingcheng.physics.ui.components.bounceClick
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.util.concurrent.Executors
import kotlin.math.hypot
import kotlin.math.max

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CameraScanScreen(
    vm: AppViewModel,
    state: UiState,
    onBack: () -> Unit
) {
    val p = LocalPaperColors.current
    val ctx = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val visionStatus by vm.visionStatus.collectAsStateWithLifecycle()

    var hasCamPerm by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        hasCamPerm = granted
    }

    var rawBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var enhancedBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var quad by remember { mutableStateOf(ScanImageProcessor.defaultQuad()) }
    var livePreviewQuad by remember { mutableStateOf<List<NormalizedPoint>>(emptyList()) }
    var detectedRegions by remember { mutableStateOf<List<DetectedQuestionRegion>>(emptyList()) }
    var selectedRegionIdx by remember { mutableIntStateOf(-1) }
    var scanMode by remember { mutableStateOf(ScanMode.DOCUMENT) }
    var clarity by remember { mutableStateOf<ScanClarityReport?>(null) }
    var editableOcr by remember { mutableStateOf("") }
    var aiReply by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var showAiPrivacyConfirm by remember { mutableStateOf(false) }
    var selectedKpId by remember { mutableStateOf("") }
    var reviewDelayDays by remember { mutableIntStateOf(1) }
    var duplicateCandidate by remember { mutableStateOf<PhotoMistakeEntity?>(null) }
    var pendingSaveAddToReview by remember { mutableStateOf(false) }
    val dateFmt = remember { SimpleDateFormat("MM-dd", Locale.US) }
    val photoScheduleMap = remember(state.settings.photoReviewStateJson) {
        PhotoMistakeHelper.parseReviewSchedule(state.settings.photoReviewStateJson)
    }

    val analyzerExecutor = remember { Executors.newSingleThreadExecutor() }
    var cameraProviderRef by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    val activeAnalyzerEnabled = remember { java.util.concurrent.atomic.AtomicBoolean(true) }
    activeAnalyzerEnabled.set(rawBitmap == null && !busy && hasCamPerm)
    DisposableEffect(Unit) {
        onDispose {
            activeAnalyzerEnabled.set(false)
            runCatching { cameraProviderRef?.unbindAll() }
            analyzerExecutor.shutdownNow()
        }
    }
    DisposableEffect(rawBitmap == null, hasCamPerm) {
        if (rawBitmap != null || !hasCamPerm) {
            runCatching { cameraProviderRef?.unbindAll() }
        }
        onDispose {
            if (rawBitmap != null) {
                runCatching { cameraProviderRef?.unbindAll() }
            }
        }
    }

    LaunchedEffect(visionStatus.moduleInstalled) {
        if (visionStatus.moduleInstalled) {
            vm.syncBundledVisionModels(ctx as? android.app.Activity)
        }
    }

    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            activeAnalyzerEnabled.set(false)
            runCatching { cameraProviderRef?.unbindAll() }
            try {
                val bmp = ScanImageProcessor.decodeSampledBitmap(ctx, uri)
                if (bmp != null && !bmp.isRecycled && bmp.width > 0 && bmp.height > 0) {
                    rawBitmap = bmp
                    enhancedBitmap = null
                    detectedRegions = emptyList()
                    selectedRegionIdx = -1
                    clarity = null
                    aiReply = ""
                    quad = ScanImageProcessor.defaultQuad()
                    quad = runCatching {
                        ScanImageProcessor.detectDocumentQuadWithPipeline(bmp, vm.container.visionManager)
                    }.getOrDefault(ScanImageProcessor.defaultQuad())
                } else {
                    vm.showToast("读取相册图片失败，请换一张常见格式图片重试")
                }
            } catch (t: Throwable) {
                android.util.Log.e("CameraScanScreen", "gallery pick processing failed", t)
                vm.showToast("图片处理失败：${t.message ?: "请重试"}")
            } finally {
                busy = false
            }
        }
    }

    val launchGallery: () -> Unit = {
        runCatching { galleryLauncher.launch("image/*") }
            .onFailure { vm.showToast("无法打开相册：${it.message ?: "请检查权限"}") }
    }

    val imageCapture = remember {
        ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .build()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.paper)
    ) {
        PaperTopBar(
            title = "拍照扫描与错题归档",
            subtitle = "1. 框选题目  →  2. 核对条件  →  3. 存入错题本",
            onBack = onBack,
            actions = {
                HairlineChip("相册导入", selected = true, onClick = launchGallery)
            }
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (rawBitmap == null) {
                // Dark Optical Studio Viewfinder Mode
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(24.dp),
                        color = Color(0xFF0A0F1A),
                        border = BorderStroke(0.9.dp, Color.White.copy(alpha = 0.12f)),
                        shadowElevation = 8.dp
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            if (!hasCamPerm) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 36.dp, horizontal = 12.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Text(
                                        "需要相机权限才能拍摄纸面题目 / 草稿",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = Color.White.copy(alpha = 0.9f)
                                    )
                                    Button(
                                        onClick = { permLauncher.launch(Manifest.permission.CAMERA) },
                                        shape = RoundedCornerShape(12.dp),
                                        contentPadding = CompactButtonPadding,
                                        colors = ButtonDefaults.buttonColors(containerColor = p.accentCyan)
                                    ) {
                                        SingleLineButtonText("授权相机权限", color = Color(0xFF0A0F1A))
                                    }
                                    OutlinedButton(
                                        onClick = launchGallery,
                                        shape = RoundedCornerShape(12.dp),
                                        contentPadding = CompactButtonPadding,
                                        border = BorderStroke(0.9.dp, Color.White.copy(alpha = 0.3f))
                                    ) {
                                        SingleLineButtonText("或从相册选择照片", color = Color.White)
                                    }
                                }
                            } else {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(390.dp)
                                        .clip(RoundedCornerShape(18.dp))
                                ) {
                                    AndroidView(
                                        modifier = Modifier.fillMaxSize(),
                                        factory = { viewCtx ->
                                            val previewView = PreviewView(viewCtx)
                                            val future = ProcessCameraProvider.getInstance(viewCtx)
                                            future.addListener({
                                                val provider = runCatching { future.get() }.getOrNull() ?: return@addListener
                                                cameraProviderRef = provider
                                                if (!activeAnalyzerEnabled.get()) return@addListener
                                                val preview = Preview.Builder().build().also {
                                                    it.setSurfaceProvider(previewView.surfaceProvider)
                                                }
                                                var lastAnalyzeMs = 0L
                                                val analysis = ImageAnalysis.Builder()
                                                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                                                    .build()
                                                    .also { analyzer ->
                                                        analyzer.setAnalyzer(analyzerExecutor) { frame ->
                                                            try {
                                                                val now = System.currentTimeMillis()
                                                                if (activeAnalyzerEnabled.get() && now - lastAnalyzeMs >= 420L) {
                                                                    lastAnalyzeMs = now
                                                                    val bmp = imageProxyToRotatedBitmap(frame, maxDim = 960)
                                                                    if (bmp != null) {
                                                                        val detected = runBlocking {
                                                                            ScanImageProcessor.detectDocumentQuadWithPipeline(
                                                                                bmp,
                                                                                vm.container.visionManager
                                                                            )
                                                                        }
                                                                        bmp.recycle()
                                                                        if (activeAnalyzerEnabled.get()) {
                                                                            livePreviewQuad = detected
                                                                        }
                                                                    }
                                                                }
                                                            } catch (_: Throwable) {
                                                            } finally {
                                                                frame.close()
                                                            }
                                                        }
                                                    }
                                                runCatching {
                                                    provider.unbindAll()
                                                    provider.bindToLifecycle(
                                                        lifecycleOwner,
                                                        CameraSelector.DEFAULT_BACK_CAMERA,
                                                        preview,
                                                        analysis,
                                                        imageCapture
                                                    )
                                                }
                                            }, ContextCompat.getMainExecutor(viewCtx))
                                            previewView
                                        }
                                    )
                                    CameraReticleOverlay(
                                        quad = livePreviewQuad,
                                        accentCyan = p.accentCyan,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    // Floating status pill inside viewfinder
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopStart)
                                            .padding(12.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(Color.Black.copy(alpha = 0.56f))
                                            .border(0.6.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                                            .padding(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(7.dp)
                                                    .clip(CircleShape)
                                                    .background(if (livePreviewQuad.size == 4) Color(0xFF34D399) else p.accentCyan)
                                            )
                                            Text(
                                                text = if (livePreviewQuad.size == 4) "已锁定纸面四角" else "对准试卷或手写题面",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Medium,
                                                color = Color.White
                                            )
                                        }
                                    }
                                }
                                Spacer(Modifier.height(14.dp))
                                // Tactile Double-Ring Optical Shutter Control Dock
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    // Gallery button
                                    Box(
                                        modifier = Modifier
                                            .size(46.dp)
                                            .clip(CircleShape)
                                            .background(Color.White.copy(alpha = 0.12f))
                                            .border(0.8.dp, Color.White.copy(alpha = 0.2f), CircleShape)
                                            .bounceClick(scaleDown = 0.92f, onClick = launchGallery),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.PhotoLibrary, contentDescription = "相册", tint = Color.White, modifier = Modifier.size(21.dp))
                                    }

                                    // Center double-ring tactile shutter button
                                    Box(
                                        modifier = Modifier
                                            .size(66.dp)
                                            .clip(CircleShape)
                                            .border(3.dp, Color.White, CircleShape)
                                            .padding(5.dp)
                                            .clip(CircleShape)
                                            .background(if (busy) p.accentCyan.copy(alpha = 0.55f) else Color.White)
                                            .bounceClick(enabled = !busy, scaleDown = 0.90f) {
                                                busy = true
                                                imageCapture.takePicture(
                                                    ContextCompat.getMainExecutor(ctx),
                                                    object : ImageCapture.OnImageCapturedCallback() {
                                                        override fun onCaptureSuccess(image: ImageProxy) {
                                                            val bmp = try {
                                                                imageProxyToRotatedBitmap(image, maxDim = 1800)
                                                            } finally {
                                                                image.close()
                                                            }
                                                            if (bmp == null) {
                                                                busy = false
                                                                vm.showToast("拍照解码失败，请重试")
                                                                return
                                                            }
                                                            scope.launch {
                                                                try {
                                                                    activeAnalyzerEnabled.set(false)
                                                                    runCatching { cameraProviderRef?.unbindAll() }
                                                                    rawBitmap = bmp
                                                                    detectedRegions = emptyList()
                                                                    selectedRegionIdx = -1
                                                                    quad = ScanImageProcessor.defaultQuad()
                                                                    quad = runCatching {
                                                                        ScanImageProcessor.detectDocumentQuadWithPipeline(
                                                                            bmp,
                                                                            vm.container.visionManager
                                                                        )
                                                                    }.getOrDefault(ScanImageProcessor.defaultQuad())
                                                                } catch (t: Throwable) {
                                                                    vm.showToast("拍照处理失败：${t.message ?: "请重试"}")
                                                                } finally {
                                                                    busy = false
                                                                }
                                                            }
                                                        }

                                                        override fun onError(exception: ImageCaptureException) {
                                                            busy = false
                                                            vm.showToast("拍照失败：${exception.message}")
                                                        }
                                                    }
                                                )
                                            },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        if (busy) {
                                            CircularProgressIndicator(
                                                modifier = Modifier.size(22.dp),
                                                strokeWidth = 2.2.dp,
                                                color = Color(0xFF0A0F1A)
                                            )
                                        }
                                    }

                                    // Balanced spacer (technical vision engine settings live in Profile/Settings)
                                    Box(modifier = Modifier.size(46.dp))
                                }
                            }
                        }
                    }
                }
            } else {
                // Interactive 4-Corner Perspective Crop & Scan Enhance
                val src = rawBitmap
                if (src != null && !src.isRecycled) {
                item {
                    PaperCard(padding = 12.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("1. 拖动蓝点框选 / 自动切片", style = MaterialTheme.typography.titleMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                HairlineChip("旋转 90°") {
                                    if (!busy) {
                                        scope.launch {
                                            busy = true
                                            try {
                                                val rot = ScanImageProcessor.rotateBitmap90Cw(src)
                                                rawBitmap = rot
                                                enhancedBitmap = null
                                                detectedRegions = emptyList()
                                                selectedRegionIdx = -1
                                                clarity = null
                                                quad = runCatching {
                                                    ScanImageProcessor.detectDocumentQuadWithPipeline(
                                                        rot,
                                                        vm.container.visionManager
                                                    )
                                                }.getOrDefault(ScanImageProcessor.defaultQuad())
                                            } catch (t: Throwable) {
                                                vm.showToast("旋转失败：${t.message ?: "请重试"}")
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    }
                                }
                                HairlineChip("自动切多题", selected = detectedRegions.isNotEmpty(), accentColor = p.penGreen) {
                                    if (!busy) {
                                        scope.launch {
                                            busy = true
                                            try {
                                                val regions = ScanImageProcessor.detectQuestionRegionsWithPipeline(
                                                    src,
                                                    vm.container.visionManager
                                                )
                                                detectedRegions = regions
                                                if (regions.isNotEmpty()) {
                                                    selectedRegionIdx = 0
                                                    quad = regions.first().quad
                                                    vm.showToast("已按版面切出 ${regions.size} 道题区，点选即可裁题")
                                                } else {
                                                    vm.showToast("未识别到多题分割，可手动拖动四角微调")
                                                }
                                            } catch (t: Throwable) {
                                                vm.showToast("切题失败：${t.message ?: "请手动框选"}")
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    }
                                }
                                HairlineChip("重拍", accentColor = p.penRed) {
                                    rawBitmap = null
                                    enhancedBitmap = null
                                    detectedRegions = emptyList()
                                    selectedRegionIdx = -1
                                    clarity = null
                                    aiReply = ""
                                }
                            }
                        }

                        if (detectedRegions.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                HairlineChip("整页外框", selected = selectedRegionIdx == -1) {
                                    selectedRegionIdx = -1
                                    scope.launch { quad = ScanImageProcessor.detectDocumentQuad(src) }
                                }
                                detectedRegions.forEachIndexed { rIdx, reg ->
                                    HairlineChip(
                                        text = reg.label,
                                        selected = selectedRegionIdx == rIdx,
                                        accentColor = p.penGreen
                                    ) {
                                        selectedRegionIdx = rIdx
                                        quad = reg.quad
                                    }
                                }
                            }
                            if (selectedRegionIdx in detectedRegions.indices) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    "当前选中：${detectedRegions[selectedRegionIdx].previewText}…",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = p.inkMuted
                                )
                            }
                        }
                        Spacer(Modifier.height(8.dp))

                        var boxSize by remember { mutableStateOf(IntSize(720, 480)) }
                        var draggingIdx by remember { mutableIntStateOf(-1) }
                        val ratio = (src.width.toFloat() / max(1, src.height)).coerceIn(0.45f, 2.2f)
                        val srcImageBitmap = remember(src) { src.asImageBitmap() }

                        BoxWithConstraints(
                            modifier = Modifier.fillMaxWidth(),
                            contentAlignment = Alignment.Center
                        ) {
                            val maxH = 380.dp
                            val targetW = if (ratio >= 1f) maxWidth else minOf(maxWidth, maxH * ratio)
                            val targetH = (targetW / ratio).coerceAtMost(maxH)
                            Box(
                                modifier = Modifier
                                    .size(width = targetW, height = targetH)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(p.surface)
                                    .onSizeChanged { boxSize = it }
                                    .pointerInput(src) {
                                    detectDragGestures(
                                        onDragStart = { start ->
                                            val bw = max(1, boxSize.width).toFloat()
                                            val bh = max(1, boxSize.height).toFloat()
                                            var bestIdx = -1
                                            var bestDist = Float.MAX_VALUE
                                            quad.forEachIndexed { idx, pt ->
                                                val d = hypot(pt.x * bw - start.x, pt.y * bh - start.y)
                                                if (d < bestDist) {
                                                    bestDist = d
                                                    bestIdx = idx
                                                }
                                            }
                                            draggingIdx = if (bestDist < 96f) {
                                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                bestIdx
                                            } else -1
                                        },
                                        onDrag = { change, _ ->
                                            if (draggingIdx in 0..3) {
                                                change.consume()
                                                val bw = max(1, boxSize.width).toFloat()
                                                val bh = max(1, boxSize.height).toFloat()
                                                val nx = (change.position.x / bw).coerceIn(0.01f, 0.99f)
                                                val ny = (change.position.y / bh).coerceIn(0.01f, 0.99f)
                                                val mutable = quad.toMutableList()
                                                mutable[draggingIdx] = NormalizedPoint(nx, ny)
                                                quad = mutable
                                            }
                                        },
                                        onDragEnd = { draggingIdx = -1 }
                                    )
                                }
                        ) {
                            Image(
                                bitmap = srcImageBitmap,
                                contentDescription = "待裁剪原图",
                                contentScale = ContentScale.FillBounds,
                                modifier = Modifier.fillMaxSize()
                            )
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                // Show subtle amber preview outlines of all detected question boxes
                                detectedRegions.forEachIndexed { rIdx, reg ->
                                    if (rIdx != selectedRegionIdx && reg.quad.size == 4) {
                                        val rPts = reg.quad.map { Offset(it.x * size.width, it.y * size.height) }
                                        for (i in 0..3) {
                                            drawLine(
                                                color = p.penAmber.copy(alpha = 0.55f),
                                                start = rPts[i],
                                                end = rPts[(i + 1) % 4],
                                                strokeWidth = 2f
                                            )
                                        }
                                    }
                                }
                                val pts = quad.map { Offset(it.x * size.width, it.y * size.height) }
                                if (pts.size == 4) {
                                    for (i in 0..3) {
                                        drawLine(
                                            color = p.penBlue,
                                            start = pts[i],
                                            end = pts[(i + 1) % 4],
                                            strokeWidth = 4f
                                        )
                                    }
                                    pts.forEach { corner ->
                                        drawCircle(color = androidx.compose.ui.graphics.Color.White, radius = 16f, center = corner)
                                        drawCircle(color = p.penBlue, radius = 12f, center = corner)
                                    }
                                }
                            }
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            ScanMode.entries.forEach { m ->
                                HairlineChip(m.label, selected = scanMode == m) { scanMode = m }
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                        GradientPrimaryButton(
                            text = if (busy) "正在透视矫正与本地 OCR 质检…" else "执行透视增强 + OCR 质检",
                            enabled = !busy,
                            onClick = {
                                scope.launch {
                                    busy = true
                                    try {
                                        val warped = ScanImageProcessor.warpAndEnhance(src, quad, scanMode)
                                        enhancedBitmap = warped
                                        val cl = ScanImageProcessor.analyzeClarity(warped, vm.container.visionManager)
                                        clarity = cl
                                        editableOcr = cl.recognizedText
                                    } catch (t: Throwable) {
                                        vm.showToast("透视矫正或识别失败：${t.message ?: "请重试"}")
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        )
                    }
                }

                val enhanced = enhancedBitmap
                if (enhanced != null && !enhanced.isRecycled) {
                    item {
                        val enhancedImageBitmap = remember(enhanced) { enhanced.asImageBitmap() }
                        val keyTokens = remember(editableOcr) {
                            Regex("[+−-]?\\d+(?:\\.\\d+)?\\s*(?:kg·m/s|m/s²|m/s\\^2|m/s|km/h|cm|mm|kg|m|s|N|J|W|V|A|Ω|T|Hz|μ)?")
                                .findAll(editableOcr)
                                .map { it.value.trim() }
                                .filter { it.isNotEmpty() }
                                .distinct()
                                .take(12)
                                .toList()
                        }
                        PaperCard(padding = 12.dp) {
                            Text("2. 核对条件：原图与识别文本并排比对", style = MaterialTheme.typography.titleMedium)
                            clarity?.let { cl ->
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = cl.summary,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (cl.isBlurry || cl.isTooDark) p.penAmber else p.penGreen
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                                val sideBySide = maxWidth >= 420.dp
                                if (sideBySide) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                                        Image(
                                            bitmap = enhancedImageBitmap,
                                            contentDescription = "裁切原图",
                                            modifier = Modifier
                                                .weight(1f)
                                                .heightIn(max = 220.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .border(1.dp, p.hairlineBorder, RoundedCornerShape(10.dp)),
                                            contentScale = ContentScale.Fit
                                        )
                                        OutlinedTextField(
                                            value = editableOcr,
                                            onValueChange = { editableOcr = it },
                                            label = { Text("识别文本（可修改）") },
                                            minLines = 5,
                                            maxLines = 8,
                                            modifier = Modifier.weight(1f)
                                        )
                                    }
                                } else {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Image(
                                            bitmap = enhancedImageBitmap,
                                            contentDescription = "裁切原图",
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(max = 220.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .border(1.dp, p.hairlineBorder, RoundedCornerShape(10.dp)),
                                            contentScale = ContentScale.Fit
                                        )
                                        OutlinedTextField(
                                            value = editableOcr,
                                            onValueChange = { editableOcr = it },
                                            label = { Text("离线识别文本（请核对数字、单位与正负号）") },
                                            minLines = 3,
                                            maxLines = 6,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                    }
                                }
                            }
                            if (keyTokens.isNotEmpty()) {
                                Spacer(Modifier.height(8.dp))
                                Text("关键数值 / 单位 / 符号速核（请对照原图）：", style = MaterialTheme.typography.labelSmall, color = p.penAmber)
                                Spacer(Modifier.height(4.dp))
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    keyTokens.forEach { tok ->
                                        HairlineChip(tok, selected = true, accentColor = p.penAmber)
                                    }
                                }
                            }
                            val suggestedKps = remember(editableOcr, state.curriculum.kps) {
                                PhotoMistakeHelper.suggestKps(editableOcr, state.curriculum.kps, limit = 3)
                            }
                            Spacer(Modifier.height(10.dp))
                            Text("确认考点（自动推荐，可点击切换）：", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            Spacer(Modifier.height(4.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                HairlineChip("暂不绑定", selected = selectedKpId.isBlank()) { selectedKpId = "" }
                                suggestedKps.forEach { kp ->
                                    HairlineChip(kp.title, selected = selectedKpId == kp.id, accentColor = p.penBlue) {
                                        selectedKpId = kp.id
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text("安排复习日（选「加入复习」时生效）：", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                            Spacer(Modifier.height(4.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                listOf(1 to "明天 (+1天)", 3 to "3 天后", 7 to "7 天后").forEach { (days, lbl) ->
                                    HairlineChip(lbl, selected = reviewDelayDays == days, accentColor = p.penGreen) {
                                        reviewDelayDays = days
                                    }
                                }
                            }
                            Spacer(Modifier.height(10.dp))
                            Text("3. 存入错题本（自行决定是否加入待复习队列）", style = MaterialTheme.typography.labelMedium, color = p.inkMuted)
                            Spacer(Modifier.height(6.dp))
                            val saveAction: (Boolean) -> Unit = { addToReview ->
                                val dup = PhotoMistakeHelper.findDuplicate(editableOcr, state.progressB.photoMistakes)
                                if (dup != null) {
                                    duplicateCandidate = dup
                                    pendingSaveAddToReview = addToReview
                                } else {
                                    vm.archivePhotoMistake(
                                        title = editableOcr.lines().firstOrNull()?.take(24).orEmpty(),
                                        bitmap = enhanced,
                                        ocrText = editableOcr,
                                        aiAnalysis = aiReply,
                                        kpId = selectedKpId,
                                        addToReview = addToReview,
                                        reviewDueAt = System.currentTimeMillis() + reviewDelayDays * SpacedRepetitionEngine.DAY_MS
                                    )
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = { saveAction(false) },
                                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    contentPadding = CompactButtonPadding
                                ) {
                                    SingleLineButtonText("仅保存", color = p.inkPrimary)
                                }
                                GradientPrimaryButton(
                                    text = "加入复习",
                                    enabled = !busy,
                                    modifier = Modifier.weight(1f),
                                    onClick = { saveAction(true) }
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            OutlinedButton(
                                onClick = { showAiPrivacyConfirm = true },
                                enabled = !busy,
                                modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                                shape = RoundedCornerShape(14.dp),
                                contentPadding = CompactButtonPadding,
                                border = BorderStroke(0.9.dp, p.penBlue.copy(alpha = 0.45f))
                            ) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = p.penBlue, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                SingleLineButtonText(if (busy) "AI 识图解题中…" else "联网 AI 深度讲题（可选）", color = p.penBlue)
                            }
                        }
                    }
                }

                if (aiReply.isNotBlank()) {
                    item {
                        ReferencePaperBox(title = "AI 视觉解析") {
                            MathFormulaView(text = aiReply, mode = "md")
                        }
                    }
                }
                }
            }

            if (state.progressB.photoMistakes.isNotEmpty()) {
                val queuedCount = state.progressB.photoMistakes.count { photoScheduleMap.containsKey(it.id) || state.settings.queuedPhotoMistakeIds.contains(it.id) }
                item {
                    Text(
                        "拍照错题档案（共 ${state.progressB.photoMistakes.size} 条 · 待复习 $queuedCount 条）",
                        style = MaterialTheme.typography.titleMedium
                    )
                }
                items(state.progressB.photoMistakes, key = { it.id }) { pm ->
                    val sched = photoScheduleMap[pm.id]
                    val isQueued = sched != null || state.settings.queuedPhotoMistakeIds.contains(pm.id)
                    val isDueNow = sched != null && sched.dueAt <= System.currentTimeMillis()
                    val kpTitle = state.kpNameMap[pm.kpId]
                    PaperCard(padding = 12.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(pm.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Spacer(Modifier.width(6.dp))
                            HairlineChip(
                                text = when {
                                    isDueNow -> "到期复习"
                                    isQueued -> "待复习"
                                    else -> "仅存档"
                                },
                                selected = isQueued,
                                accentColor = if (isDueNow) p.penRed else if (isQueued) p.penBlue else p.inkMuted
                            ) {
                                vm.togglePhotoMistakeQueued(pm.id, !isQueued)
                            }
                            Spacer(Modifier.width(4.dp))
                            HairlineChip("删除", accentColor = p.penRed) { vm.deletePhotoMistake(pm) }
                        }
                        if (!kpTitle.isNullOrBlank() || sched != null) {
                            Spacer(Modifier.height(4.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (!kpTitle.isNullOrBlank()) {
                                    HairlineChip("考点：$kpTitle", accentColor = p.penIndigo)
                                }
                                if (sched != null) {
                                    HairlineChip("复习日：${dateFmt.format(Date(sched.dueAt))}（第${sched.stage + 1}档）", accentColor = p.penAmber)
                                }
                            }
                        }
                        if (isQueued) {
                            Spacer(Modifier.height(6.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                HairlineChip("本次已复习（推迟下档）", selected = true, accentColor = p.penGreen) {
                                    vm.advancePhotoMistakeReview(pm.id)
                                }
                                HairlineChip("改明天") {
                                    vm.schedulePhotoMistakeReview(pm.id, System.currentTimeMillis() + SpacedRepetitionEngine.DAY_MS)
                                }
                                HairlineChip("改3天后") {
                                    vm.schedulePhotoMistakeReview(pm.id, System.currentTimeMillis() + 3L * SpacedRepetitionEngine.DAY_MS)
                                }
                            }
                        }
                        if (pm.imagePath.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            AsyncImage(
                                model = pm.imagePath,
                                contentDescription = pm.title,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(140.dp)
                                    .clip(RoundedCornerShape(8.dp)),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            Spacer(Modifier.height(4.dp))
                            Text("（从备份恢复的文字记录，不含原图文件）", style = MaterialTheme.typography.labelSmall, color = p.inkMuted)
                        }
                        if (pm.ocrText.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(pm.ocrText.take(120), style = MaterialTheme.typography.bodySmall)
                        }
                        if (pm.aiAnalysis.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            MathFormulaView(text = pm.aiAnalysis, mode = "md")
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(24.dp)) }
        }
    }

    val enhancedForAi = enhancedBitmap
    if (showAiPrivacyConfirm && enhancedForAi != null && !enhancedForAi.isRecycled) {
        AlertDialog(
            onDismissRequest = { showAiPrivacyConfirm = false },
            containerColor = p.surface,
            title = { Text("联网发送确认") },
            text = {
                val host = remember(state.settings.aiUrl) {
                    runCatching { java.net.URI(state.settings.aiUrl).host }.getOrNull() ?: state.settings.aiUrl
                }
                Text(
                    "即将把「裁切后的图片」与「识别文本」发送至你配置的 AI 服务商（$host）。\n\n提示：发送前可回到上一步裁掉姓名、考号等个人信息。不配置密钥仍可正常练习、订正与离线归档。"
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showAiPrivacyConfirm = false
                    scope.launch {
                        busy = true
                        val prompt = buildString {
                            append("请识别图片中的高中物理题目或手写步骤。")
                            if (editableOcr.isNotBlank()) {
                                append("\n本地 OCR 识别参考文本：\n").append(editableOcr)
                            }
                            append("\n请输出：1. 核心物理模型与考点定位；2. 关键方程式推导；3. 易错点与答案核对。")
                        }
                        val res = vm.chatWithAi(
                            threadKey = "scan_${System.currentTimeMillis()}",
                            threadTitle = editableOcr.take(22).ifBlank { "拍照讲题精析" },
                            userPrompt = prompt,
                            imageBitmap = enhancedForAi,
                            useVisionModel = true
                        )
                        res.onSuccess { aiReply = it }
                            .onFailure { vm.showToast(it.message ?: "请求失败") }
                        busy = false
                    }
                }) { Text("确认发送", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { showAiPrivacyConfirm = false }) { Text("返回裁剪") }
            }
        )
    }
    val dupItem = duplicateCandidate
    if (dupItem != null && enhancedForAi != null && !enhancedForAi.isRecycled) {
        AlertDialog(
            onDismissRequest = { duplicateCandidate = null },
            containerColor = p.surface,
            title = { Text("检测到相似已归档题目") },
            text = {
                Text("当前识别文字与已保存的「${dupItem.title}」高度相似。你可以合并更新原记录（避免重复错题），或仍存为一条新记录。")
            },
            confirmButton = {
                TextButton(onClick = {
                    duplicateCandidate = null
                    vm.archivePhotoMistake(
                        title = editableOcr.lines().firstOrNull()?.take(24).orEmpty().ifBlank { dupItem.title },
                        bitmap = enhancedForAi,
                        ocrText = editableOcr,
                        aiAnalysis = aiReply.ifBlank { dupItem.aiAnalysis },
                        kpId = selectedKpId.ifBlank { dupItem.kpId },
                        addToReview = pendingSaveAddToReview,
                        reviewDueAt = System.currentTimeMillis() + reviewDelayDays * SpacedRepetitionEngine.DAY_MS,
                        existingId = dupItem.id
                    )
                }) { Text("合并更新原记录", color = p.penBlue, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = {
                    duplicateCandidate = null
                    vm.archivePhotoMistake(
                        title = editableOcr.lines().firstOrNull()?.take(24).orEmpty(),
                        bitmap = enhancedForAi,
                        ocrText = editableOcr,
                        aiAnalysis = aiReply,
                        kpId = selectedKpId,
                        addToReview = pendingSaveAddToReview,
                        reviewDueAt = System.currentTimeMillis() + reviewDelayDays * SpacedRepetitionEngine.DAY_MS
                    )
                }) { Text("仍存为新题") }
            }
        )
    }
}

@Composable
private fun CameraReticleOverlay(
    quad: List<NormalizedPoint>,
    accentCyan: Color,
    modifier: Modifier = Modifier
) {
    if (quad.size == 4) {
        val quadColor = remember { Color(0xFF34D399).copy(alpha = 0.92f) }
        val innerCorner = remember { Color(0xFF10B981) }
        Canvas(modifier = modifier) {
            val pts = quad.map { Offset(it.x * size.width, it.y * size.height) }
            val sw = 3.dp.toPx()
            for (i in 0..3) {
                drawLine(
                    color = quadColor,
                    start = pts[i],
                    end = pts[(i + 1) % 4],
                    strokeWidth = sw,
                    cap = StrokeCap.Round
                )
            }
            val rOuter = 6.dp.toPx()
            val rInner = 4.dp.toPx()
            pts.forEach { corner ->
                drawCircle(color = Color.White, radius = rOuter, center = corner)
                drawCircle(color = innerCorner, radius = rInner, center = corner)
            }
        }
    } else {
        val scanInf = rememberInfiniteTransition(label = "laserScan")
        val beamState = scanInf.animateFloat(
            initialValue = 0.12f,
            targetValue = 0.88f,
            animationSpec = infiniteRepeatable(tween(2200, easing = LinearEasing), RepeatMode.Reverse),
            label = "laserY"
        )
        val reticleColor = remember(accentCyan) { accentCyan.copy(alpha = 0.92f) }
        val beamBrush = remember(accentCyan) {
            Brush.horizontalGradient(
                listOf(Color.Transparent, accentCyan.copy(alpha = 0.85f), Color.Transparent)
            )
        }
        Canvas(modifier = modifier) {
            val padX = size.width * 0.08f
            val padY = size.height * 0.10f
            val len = 26.dp.toPx()
            val sw = 3.dp.toPx()
            val l = padX; val r = size.width - padX
            val t = padY; val b = size.height - padY
            drawLine(reticleColor, Offset(l, t), Offset(l + len, t), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(l, t), Offset(l, t + len), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(r - len, t), Offset(r, t), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(r, t), Offset(r, t + len), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(l, b), Offset(l + len, b), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(l, b - len), Offset(l, b), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(r - len, b), Offset(r, b), sw, StrokeCap.Round)
            drawLine(reticleColor, Offset(r, b - len), Offset(r, b), sw, StrokeCap.Round)

            val yBeam = size.height * beamState.value
            drawLine(
                brush = beamBrush,
                start = Offset(l + 8.dp.toPx(), yBeam),
                end = Offset(r - 8.dp.toPx(), yBeam),
                strokeWidth = 2.dp.toPx()
            )
        }
    }
}

private fun imageProxyToRotatedBitmap(proxy: ImageProxy, maxDim: Int = 1800): Bitmap? =
    try {
        val raw = proxy.toBitmap()
        val soft = ScanImageProcessor.ensureSoftwareArgb8888(raw)
        if (soft !== raw) raw.recycle()
        val rot = proxy.imageInfo.rotationDegrees
        val oriented = if (rot == 0) {
            soft
        } else {
            val m = Matrix().apply { postRotate(rot.toFloat()) }
            val out = Bitmap.createBitmap(soft, 0, 0, soft.width, soft.height, m, true)
            if (out !== soft) soft.recycle()
            out
        }
        val longest = max(oriented.width, oriented.height)
        if (longest > maxDim && longest > 0) {
            val scale = maxDim.toFloat() / longest.toFloat()
            val scaled = Bitmap.createScaledBitmap(
                oriented,
                max(1, (oriented.width * scale).toInt()),
                max(1, (oriented.height * scale).toInt()),
                true
            )
            if (scaled !== oriented) oriented.recycle()
            scaled
        } else {
            oriented
        }
    } catch (t: Throwable) {
        android.util.Log.e("CameraScanScreen", "imageProxyToRotatedBitmap failed", t)
        null
    }
