package com.qingcheng.physics.domain.hardware

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.coroutines.resume
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

enum class ScanMode(val label: String) {
    DOCUMENT("文档增白"),
    ERASE_INK("擦除红蓝笔迹"),
    BINARIZED("积分图二值"),
    GRAYSCALE("高精度灰度"),
    ORIGINAL("原图裁剪")
}

data class NormalizedPoint(val x: Float, val y: Float)

data class OcrLineBox(
    val text: String,
    val left: Int,
    val top: Int,
    val right: Int,
    val bottom: Int
)

data class DetectedQuestionRegion(
    val index: Int,
    val label: String,
    val previewText: String,
    val quad: List<NormalizedPoint>
)

data class ScanClarityReport(
    val focusScore: Double,
    val meanBrightness: Double,
    val isBlurry: Boolean,
    val isTooDark: Boolean,
    val recognizedText: String,
    val recognizedChars: Int,
    val pipelineTrace: String = "原生轻量流水线"
) {
    val summary: String
        get() = buildString {
            when {
                isTooDark -> append("光线偏暗")
                isBlurry -> append("略微模糊")
                else -> append("清晰度良好")
            }
            append(" · OCR 识别 ")
            append(recognizedChars)
            append(" 字")
        }
}

/**
 * Lean pure-Kotlin + Skia + ML Kit Chinese document scanner (~0 MB native CV overhead):
 * - Sobel + projection quad detector with manual 4-corner adjustment support
 * - Skia Matrix.setPolyToPoly projective perspective rectification
 * - Summed-Area-Table (integral image) uneven illumination removal + adaptive paper whitening
 * - Laplacian sharpness metric + on-device Chinese ML Kit text preflight
 */
object ScanImageProcessor {

    private val chineseRecognizer by lazy {
        TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
    }

    fun defaultQuad(): List<NormalizedPoint> = listOf(
        NormalizedPoint(0.06f, 0.06f),
        NormalizedPoint(0.94f, 0.06f),
        NormalizedPoint(0.94f, 0.94f),
        NormalizedPoint(0.06f, 0.94f)
    )

    private const val TAG = "ScanImageProcessor"

    /**
     * Converts any HARDWARE / RGBA_F16 / RGB_565 bitmap into a readable software ARGB_8888 bitmap
     * so `getPixels`, `Canvas`, OpenCV `Utils.bitmapToMat`, and ML Kit never crash on HDR/wide-gamut images.
     */
    fun ensureSoftwareArgb8888(src: Bitmap): Bitmap {
        if (!src.isRecycled && src.config == Bitmap.Config.ARGB_8888) {
            return src
        }
        val copy = src.copy(Bitmap.Config.ARGB_8888, false)
        if (copy != null) return copy
        val out = Bitmap.createBitmap(
            max(1, src.width),
            max(1, src.height),
            Bitmap.Config.ARGB_8888
        )
        Canvas(out).drawBitmap(src, 0f, 0f, null)
        return out
    }

    private fun scaleDownIfNeeded(src: Bitmap, maxDim: Int): Bitmap {
        val longest = max(src.width, src.height)
        if (longest <= maxDim || longest <= 0) return src
        val scale = maxDim.toFloat() / longest.toFloat()
        val w = max(1, (src.width * scale).roundToInt())
        val h = max(1, (src.height * scale).roundToInt())
        val scaled = Bitmap.createScaledBitmap(src, w, h, true)
        if (scaled !== src) src.recycle()
        return scaled
    }

    private fun applyExifOrientation(bmp: Bitmap, orientation: Int): Bitmap {
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.postRotate(90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.postRotate(270f)
                matrix.postScale(-1f, 1f)
            }
            else -> return bmp
        }
        val transformed = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, matrix, true)
        if (transformed !== bmp) bmp.recycle()
        return transformed
    }

    suspend fun decodeSampledBitmap(context: Context, uri: Uri, maxDim: Int = 1800): Bitmap? =
        withContext(Dispatchers.IO) {
            var tmpFile: File? = null
            try {
                // Copy the picked URI once into app cache so one-shot gallery streams never break
                // across EXIF inspection, bounds probing, and full decoding.
                val cache = File(context.cacheDir, "picked_scan_${System.nanoTime()}.tmp")
                tmpFile = cache
                val copiedBytes = context.contentResolver.openInputStream(uri)?.use { input ->
                    cache.outputStream().use { out -> input.copyTo(out) }
                } ?: return@withContext null
                if (copiedBytes <= 0L || !cache.exists() || cache.length() <= 0L) {
                    return@withContext null
                }

                // Prefer ImageDecoder on API 28+ (supports HEIC/HEIF/AVIF/WebP + automatic EXIF),
                // explicitly forcing software ARGB_8888 output to prevent HARDWARE/RGBA_F16 crashes.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    val decodedModern = runCatching {
                        val source = ImageDecoder.createSource(cache)
                        ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                            decoder.memorySizePolicy = ImageDecoder.MEMORY_POLICY_LOW_RAM
                            decoder.isMutableRequired = true
                            val iw = info.size.width
                            val ih = info.size.height
                            val longest = max(iw, ih)
                            if (longest > maxDim && iw > 0 && ih > 0) {
                                val s = maxDim.toFloat() / longest.toFloat()
                                decoder.setTargetSize(
                                    max(1, (iw * s).roundToInt()),
                                    max(1, (ih * s).roundToInt())
                                )
                            }
                        }
                    }.onFailure { err ->
                        Log.w(TAG, "ImageDecoder failed, falling back to BitmapFactory", err)
                    }.getOrNull()

                    if (decodedModern != null) {
                        val soft = ensureSoftwareArgb8888(decodedModern)
                        if (soft !== decodedModern) decodedModern.recycle()
                        return@withContext scaleDownIfNeeded(soft, maxDim)
                    }
                }

                // Reliable API 24+ BitmapFactory fallback with EXIF orientation and OOM sample retry.
                val orientation = runCatching {
                    ExifInterface(cache.absolutePath).getAttributeInt(
                        ExifInterface.TAG_ORIENTATION,
                        ExifInterface.ORIENTATION_NORMAL
                    )
                }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

                val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(cache.absolutePath, boundsOpts)
                if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) return@withContext null

                var sample = 1
                while (max(boundsOpts.outWidth / sample, boundsOpts.outHeight / sample) > maxDim) {
                    sample *= 2
                }

                var decoded: Bitmap? = null
                var attemptSample = sample
                while (decoded == null && attemptSample <= 32) {
                    val decodeOpts = BitmapFactory.Options().apply {
                        inSampleSize = attemptSample
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                    }
                    decoded = try {
                        BitmapFactory.decodeFile(cache.absolutePath, decodeOpts)
                    } catch (oom: OutOfMemoryError) {
                        Log.w(TAG, "OOM decoding sample=$attemptSample, retrying", oom)
                        null
                    }
                    attemptSample *= 2
                }
                val base = decoded ?: return@withContext null
                val soft = ensureSoftwareArgb8888(base)
                if (soft !== base) base.recycle()
                val oriented = applyExifOrientation(soft, orientation)
                scaleDownIfNeeded(oriented, maxDim)
            } catch (t: Throwable) {
                CrashReporter.recordNonFatal(TAG, "decodeSampledBitmap failed for uri=$uri", t)
                null
            } finally {
                runCatching { tmpFile?.delete() }
            }
        }

    suspend fun rotateBitmap90Cw(src: Bitmap): Bitmap = withContext(Dispatchers.Default) {
        val m = Matrix().apply { postRotate(90f) }
        val safeSrc = ensureSoftwareArgb8888(src)
        val out = Bitmap.createBitmap(safeSrc, 0, 0, safeSrc.width, safeSrc.height, m, true)
        if (safeSrc !== src && safeSrc !== out) safeSrc.recycle()
        out
    }

    /**
     * Detects likely document quad using Sobel edge energy and Otsu density envelope,
     * falling back cleanly to a comfortable inner margin quad if edges are soft.
     */
    suspend fun detectDocumentQuad(src: Bitmap): List<NormalizedPoint> = withContext(Dispatchers.Default) {
        if (src.isRecycled || src.width <= 0 || src.height <= 0) return@withContext defaultQuad()
        val safeSrc = try {
            ensureSoftwareArgb8888(src)
        } catch (t: Throwable) {
            Log.e(TAG, "ensureSoftwareArgb8888 failed in detectDocumentQuad", t)
            return@withContext defaultQuad()
        }
        val targetMax = 240
        val scale = min(1f, targetMax.toFloat() / max(safeSrc.width, safeSrc.height))
        val w = max(32, (safeSrc.width * scale).roundToInt())
        val h = max(32, (safeSrc.height * scale).roundToInt())
        val thumb = try {
            Bitmap.createScaledBitmap(safeSrc, w, h, true)
        } catch (t: Throwable) {
            if (safeSrc !== src) safeSrc.recycle()
            Log.e(TAG, "createScaledBitmap failed in detectDocumentQuad", t)
            return@withContext defaultQuad()
        }
        val pixels = IntArray(w * h)
        try {
            thumb.getPixels(pixels, 0, w, 0, 0, w, h)
        } catch (t: Throwable) {
            Log.e(TAG, "getPixels failed in detectDocumentQuad", t)
            return@withContext defaultQuad()
        } finally {
            if (thumb !== src && thumb !== safeSrc) thumb.recycle()
            if (safeSrc !== src) safeSrc.recycle()
        }

        val gray = IntArray(w * h)
        for (i in pixels.indices) {
            val c = pixels[i]
            gray[i] = ((c shr 16 and 0xff) * 30 + (c shr 8 and 0xff) * 59 + (c and 0xff) * 11) / 100
        }

        val colEnergy = DoubleArray(w)
        val rowEnergy = DoubleArray(h)
        for (y in 2 until h - 2) {
            val rowOff = y * w
            for (x in 2 until w - 2) {
                val gx = -gray[rowOff - w + x - 1] + gray[rowOff - w + x + 1] -
                    2 * gray[rowOff + x - 1] + 2 * gray[rowOff + x + 1] -
                    gray[rowOff + w + x - 1] + gray[rowOff + w + x + 1]
                val gy = -gray[rowOff - w + x - 1] - 2 * gray[rowOff - w + x] - gray[rowOff - w + x + 1] +
                    gray[rowOff + w + x - 1] + 2 * gray[rowOff + w + x] + gray[rowOff + w + x + 1]
                val mag = (abs(gx) + abs(gy)).toDouble()
                if (mag > 95.0) {
                    colEnergy[x] += mag
                    rowEnergy[y] += mag
                }
            }
        }

        val totalCol = colEnergy.sum().coerceAtLeast(1.0)
        val totalRow = rowEnergy.sum().coerceAtLeast(1.0)

        var xMin = (w * 0.06f)
        var xMax = (w * 0.94f)
        var acc = 0.0
        for (x in 2 until w - 2) {
            acc += colEnergy[x]
            if (acc >= totalCol * 0.04) {
                xMin = x.toFloat()
                break
            }
        }
        acc = 0.0
        for (x in w - 3 downTo 2) {
            acc += colEnergy[x]
            if (acc >= totalCol * 0.04) {
                xMax = x.toFloat()
                break
            }
        }

        var yMin = (h * 0.06f)
        var yMax = (h * 0.94f)
        acc = 0.0
        for (y in 2 until h - 2) {
            acc += rowEnergy[y]
            if (acc >= totalRow * 0.04) {
                yMin = y.toFloat()
                break
            }
        }
        acc = 0.0
        for (y in h - 3 downTo 2) {
            acc += rowEnergy[y]
            if (acc >= totalRow * 0.04) {
                yMax = y.toFloat()
                break
            }
        }

        val left = (xMin / w).coerceIn(0.02f, 0.35f)
        val right = (xMax / w).coerceIn(0.65f, 0.98f)
        val top = (yMin / h).coerceIn(0.02f, 0.35f)
        val bottom = (yMax / h).coerceIn(0.65f, 0.98f)
        if (right - left < 0.3f || bottom - top < 0.3f) {
            return@withContext defaultQuad()
        }
        listOf(
            NormalizedPoint(left, top),
            NormalizedPoint(right, top),
            NormalizedPoint(right, bottom),
            NormalizedPoint(left, bottom)
        )
    }

    /**
     * Performs true projective perspective warp onto a rectangular output canvas,
     * followed by O(W*H) summed-area-table shadow removal in DOCUMENT mode.
     */
    suspend fun warpAndEnhance(
        src: Bitmap,
        quad: List<NormalizedPoint>,
        mode: ScanMode
    ): Bitmap = withContext(Dispatchers.Default) {
        val safeSrc = ensureSoftwareArgb8888(src)
        try {
            val pts = if (quad.size == 4) quad else defaultQuad()
            val sw = safeSrc.width.toFloat()
            val sh = safeSrc.height.toFloat()

            val x0 = pts[0].x * sw; val y0 = pts[0].y * sh
            val x1 = pts[1].x * sw; val y1 = pts[1].y * sh
            val x2 = pts[2].x * sw; val y2 = pts[2].y * sh
            val x3 = pts[3].x * sw; val y3 = pts[3].y * sh

            val topW = hypot(x1 - x0, y1 - y0)
            val botW = hypot(x2 - x3, y2 - y3)
            val leftH = hypot(x3 - x0, y3 - y0)
            val rightH = hypot(x2 - x1, y2 - y1)

            val rawW = max(topW, botW).coerceAtLeast(64f)
            val rawH = max(leftH, rightH).coerceAtLeast(64f)
            val capScale = min(1f, 1440f / max(rawW, rawH))
            val outW = (rawW * capScale).roundToInt().coerceAtLeast(64)
            val outH = (rawH * capScale).roundToInt().coerceAtLeast(64)

            val srcPoly = floatArrayOf(x0, y0, x1, y1, x2, y2, x3, y3)
            val dstPoly = floatArrayOf(
                0f, 0f,
                outW.toFloat(), 0f,
                outW.toFloat(), outH.toFloat(),
                0f, outH.toFloat()
            )
            val matrix = Matrix()
            val polyOk = matrix.setPolyToPoly(srcPoly, 0, dstPoly, 0, 4)

            val warped = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(warped)
            canvas.drawColor(Color.WHITE)
            if (polyOk) {
                canvas.drawBitmap(safeSrc, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG))
            } else {
                val rect = android.graphics.Rect(0, 0, safeSrc.width, safeSrc.height)
                val dst = android.graphics.Rect(0, 0, outW, outH)
                canvas.drawBitmap(safeSrc, rect, dst, Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG))
            }

            when (mode) {
                ScanMode.ORIGINAL -> warped
                ScanMode.GRAYSCALE -> applyGrayscaleEnhance(warped)
                ScanMode.DOCUMENT -> applyDocumentIlluminationEnhance(warped, binaryOutput = false)
                ScanMode.ERASE_INK -> {
                    val inkCleared = eraseColoredHandwrittenInk(warped)
                    applyDocumentIlluminationEnhance(inkCleared, binaryOutput = false)
                }
                ScanMode.BINARIZED -> applyDocumentIlluminationEnhance(warped, binaryOutput = true)
            }
        } finally {
            if (safeSrc !== src) safeSrc.recycle()
        }
    }

    /**
     * Suppresses red/pink grading pen marks and blue/cyan handwritten ink using HSV chroma
     * detection (`ScanInkFilter`) while keeping neutral black printed physics text & diagrams intact.
     */
    private fun eraseColoredHandwrittenInk(bmp: Bitmap): Bitmap {
        val w = bmp.width
        val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)

        for (i in px.indices) {
            val c = px[i]
            val r = (c shr 16) and 0xff
            val g = (c shr 8) and 0xff
            val b = c and 0xff
            if (ScanInkFilter.isRedOrBlueInk(r, g, b) || ScanInkFilter.isFaintColoredHalo(r, g, b)) {
                px[i] = Color.WHITE
            }
        }
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        out.setPixels(px, 0, w, 0, 0, w, h)
        bmp.recycle()
        return out
    }

    private fun applyGrayscaleEnhance(bmp: Bitmap): Bitmap {
        val w = bmp.width
        val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        for (i in px.indices) {
            val c = px[i]
            val lum = (((c shr 16 and 0xff) * 30 + (c shr 8 and 0xff) * 59 + (c and 0xff) * 11) / 100)
            val stretched = (((lum - 24) * 255) / 210).coerceIn(0, 255)
            px[i] = (0xff shl 24) or (stretched shl 16) or (stretched shl 8) or stretched
        }
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        out.setPixels(px, 0, w, 0, 0, w, h)
        bmp.recycle()
        return out
    }

    private fun applyDocumentIlluminationEnhance(bmp: Bitmap, binaryOutput: Boolean = false): Bitmap {
        val w = bmp.width
        val h = bmp.height
        val n = w * h
        val px = IntArray(n)
        bmp.getPixels(px, 0, w, 0, 0, w, h)

        val lum = IntArray(n)

        // 1D Integral table over rows (LongArray (w+1)*(h+1))
        val stride = w + 1
        val integral = LongArray(stride * (h + 1))
        for (y in 0 until h) {
            var rowSum = 0L
            val yOff = y * w
            val intRow = (y + 1) * stride
            val prevIntRow = y * stride
            for (x in 0 until w) {
                val c = px[yOff + x]
                val l = ((c shr 16 and 0xff) * 30 + (c shr 8 and 0xff) * 59 + (c and 0xff) * 11) / 100
                lum[yOff + x] = l
                rowSum += l
                integral[intRow + x + 1] = integral[prevIntRow + x + 1] + rowSum
            }
        }

        val radius = max(16, min(w, h) / 18)
        for (y in 0 until h) {
            val y0 = max(0, y - radius)
            val y1 = min(h - 1, y + radius)
            val topOff = y0 * stride
            val botOff = (y1 + 1) * stride
            val rowOff = y * w
            for (x in 0 until w) {
                val x0 = max(0, x - radius)
                val x1 = min(w - 1, x + radius)
                val area = (x1 - x0 + 1) * (y1 - y0 + 1)
                val sum = integral[botOff + x1 + 1] - integral[topOff + x1 + 1] -
                    integral[botOff + x0] + integral[topOff + x0]
                val localBg = (sum.toDouble() / area).coerceAtLeast(36.0)
                val ratio = lum[rowOff + x] / localBg
                val enhanced = if (binaryOutput) {
                    // Sauvola/integral-table adaptive binarization: sharp crisp ink on clean paper
                    if (ratio < 0.84) 22 else 255
                } else {
                    // Crisp soft-curve document illumination enhancement
                    when {
                        ratio > 0.90 -> 252
                        ratio < 0.45 -> (ratio * 140.0).roundToInt().coerceIn(8, 70)
                        else -> (((ratio - 0.45) / 0.45) * 182.0 + 70.0).roundToInt().coerceIn(70, 250)
                    }
                }
                px[rowOff + x] = (0xff shl 24) or (enhanced shl 16) or (enhanced shl 8) or enhanced
            }
        }

        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        out.setPixels(px, 0, w, 0, 0, w, h)
        bmp.recycle()
        return out
    }

    suspend fun detectDocumentQuadWithPipeline(
        src: Bitmap,
        visionManager: com.qingcheng.physics.domain.vision.VisionPluginManager?
    ): List<NormalizedPoint> {
        if (src.isRecycled || src.width <= 0 || src.height <= 0) return defaultQuad()
        val plugin = visionManager?.activePlugin()
        if (plugin != null) {
            val proQuad = runCatching {
                withContext(Dispatchers.Default) {
                    val safe = ensureSoftwareArgb8888(src)
                    try {
                        plugin.detectQuadAdvanced(safe, visionManager.modelDir)
                    } finally {
                        if (safe !== src) safe.recycle()
                    }
                }
            }.onFailure { err ->
                CrashReporter.recordNonFatal(TAG, "detectQuadAdvanced failed, falling back to Sobel", err)
            }.getOrNull()
            if (proQuad != null && proQuad.size == 4) return proQuad
        }
        return runCatching { detectDocumentQuad(src) }.getOrDefault(defaultQuad())
    }

    suspend fun detectQuestionRegionsWithPipeline(
        bmp: Bitmap,
        visionManager: com.qingcheng.physics.domain.vision.VisionPluginManager?
    ): List<DetectedQuestionRegion> {
        if (bmp.isRecycled || bmp.width <= 0 || bmp.height <= 0) return emptyList()
        val plugin = visionManager?.activePlugin()
        if (plugin != null) {
            val proRegions = runCatching {
                withContext(Dispatchers.Default) {
                    val safe = ensureSoftwareArgb8888(bmp)
                    try {
                        plugin.detectQuestionsAdvanced(safe, visionManager.modelDir)
                    } finally {
                        if (safe !== bmp) safe.recycle()
                    }
                }
            }.onFailure { err ->
                Log.e(TAG, "detectQuestionsAdvanced failed", err)
            }.getOrDefault(emptyList())
            if (proRegions.isNotEmpty() && java.io.File(visionManager.modelDir, com.qingcheng.physics.domain.vision.VisionPluginManager.FILE_LAYOUT_ONNX).exists()) {
                return proRegions
            }
        }
        val mlRegions = runCatching { detectQuestionRegions(bmp) }.getOrDefault(emptyList())
        if (mlRegions.isNotEmpty()) return mlRegions
        if (plugin != null) {
            return runCatching {
                withContext(Dispatchers.Default) {
                    val safe = ensureSoftwareArgb8888(bmp)
                    try {
                        plugin.detectQuestionsAdvanced(safe, visionManager.modelDir)
                    } finally {
                        if (safe !== bmp) safe.recycle()
                    }
                }
            }.getOrDefault(emptyList())
        }
        return emptyList()
    }

    suspend fun analyzeClarity(
        bmp: Bitmap,
        visionManager: com.qingcheng.physics.domain.vision.VisionPluginManager? = null
    ): ScanClarityReport {
        val metrics = withContext(Dispatchers.Default) {
            val maxSide = 320
            val scale = min(1f, maxSide.toFloat() / max(bmp.width, bmp.height))
            val w = max(24, (bmp.width * scale).roundToInt())
            val h = max(24, (bmp.height * scale).roundToInt())
            val small = Bitmap.createScaledBitmap(bmp, w, h, true)
            val px = IntArray(w * h)
            small.getPixels(px, 0, w, 0, 0, w, h)
            if (small !== bmp) small.recycle()

            val gray = DoubleArray(w * h)
            var sumLum = 0.0
            for (i in px.indices) {
                val c = px[i]
                val l = ((c shr 16 and 0xff) * 0.30 + (c shr 8 and 0xff) * 0.59 + (c and 0xff) * 0.11)
                gray[i] = l
                sumLum += l
            }

            var lapSum = 0.0
            var lapSqSum = 0.0
            var count = 0
            for (y in 1 until h - 1) {
                val row = y * w
                for (x in 1 until w - 1) {
                    val lap = gray[row - w + x] + gray[row + w + x] +
                        gray[row + x - 1] + gray[row + x + 1] - 4.0 * gray[row + x]
                    lapSum += lap
                    lapSqSum += lap * lap
                    count++
                }
            }
            val meanLap = lapSum / max(1, count)
            val variance = (lapSqSum / max(1, count)) - meanLap * meanLap
            val meanBright = sumLum / max(1, px.size)
            variance to meanBright
        }

        val plugin = visionManager?.activePlugin()
        val onnxText = if (plugin != null) {
            runCatching {
                withContext(Dispatchers.Default) {
                    val safe = ensureSoftwareArgb8888(bmp)
                    try {
                        plugin.recognizeTextWithOnnx(safe, visionManager.modelDir)
                    } finally {
                        if (safe !== bmp) safe.recycle()
                    }
                }
            }.onFailure { err ->
                Log.e(TAG, "recognizeTextWithOnnx failed, falling back to ML Kit", err)
            }.getOrNull()
        } else null
        val text = if (!onnxText.isNullOrBlank()) onnxText else runCatching { recognizeChineseText(bmp) }.getOrDefault("")
        val stage2Tag = when {
            plugin != null && java.io.File(visionManager.modelDir, com.qingcheng.physics.domain.vision.VisionPluginManager.FILE_QUAD_ONNX).exists() -> "DocAligner(ONNX)"
            plugin != null -> "OpenCV检测"
            else -> "Sobel检测"
        }
        val hasDet = plugin != null && java.io.File(visionManager.modelDir, com.qingcheng.physics.domain.vision.VisionPluginManager.FILE_OCR_DET_ONNX).exists()
        val stage5Tag = when {
            !onnxText.isNullOrBlank() && hasDet -> "PP-OCRv4(ONNX)"
            !onnxText.isNullOrBlank() -> "ONNX识别"
            else -> "ML Kit识别"
        }
        val cleanText = text.trim()
        return ScanClarityReport(
            focusScore = metrics.first,
            meanBrightness = metrics.second,
            isBlurry = metrics.first < 95.0,
            isTooDark = metrics.second < 62.0,
            recognizedText = cleanText,
            recognizedChars = cleanText.count { !it.isWhitespace() },
            pipelineTrace = "预览流 → $stage2Tag → 原生矩阵 → 积分图 → $stage5Tag"
        )
    }

    suspend fun recognizeChineseText(bmp: Bitmap): String = suspendCancellableCoroutine { cont ->
        if (bmp.isRecycled) {
            if (cont.isActive) cont.resume("")
            return@suspendCancellableCoroutine
        }
        val safe = runCatching { ensureSoftwareArgb8888(bmp) }.getOrNull()
        if (safe == null) {
            if (cont.isActive) cont.resume("")
            return@suspendCancellableCoroutine
        }
        try {
            val input = InputImage.fromBitmap(safe, 0)
            chineseRecognizer.process(input)
                .addOnSuccessListener { result ->
                    if (safe !== bmp) safe.recycle()
                    if (cont.isActive) cont.resume(result.text ?: "")
                }
                .addOnFailureListener {
                    if (safe !== bmp) safe.recycle()
                    if (cont.isActive) cont.resume("")
                }
        } catch (t: Throwable) {
            if (safe !== bmp) safe.recycle()
            Log.e(TAG, "ML Kit recognizeChineseText failed", t)
            if (cont.isActive) cont.resume("")
        }
    }

    /**
     * Zero-bloat local multi-question page slicer backed by ML Kit text line geometry:
     * detects single or dual-column exam layouts, splits on question numbers or clear inter-question gaps,
     * and generates 4-corner normalized crop regions ready for user review or immediate AI solve.
     */
    suspend fun detectQuestionRegions(bmp: Bitmap): List<DetectedQuestionRegion> {
        if (bmp.isRecycled) return emptyList()
        val safe = runCatching { ensureSoftwareArgb8888(bmp) }.getOrNull() ?: return emptyList()
        val lines = suspendCancellableCoroutine<List<OcrLineBox>> { cont ->
            try {
                val input = InputImage.fromBitmap(safe, 0)
                chineseRecognizer.process(input)
                    .addOnSuccessListener { result ->
                        val boxes = mutableListOf<OcrLineBox>()
                        for (block in result.textBlocks) {
                            for (line in block.lines) {
                                val r = line.boundingBox ?: continue
                                if (line.text.isNotBlank()) {
                                    boxes += OcrLineBox(line.text.trim(), r.left, r.top, r.right, r.bottom)
                                }
                            }
                        }
                        if (safe !== bmp) safe.recycle()
                        if (cont.isActive) cont.resume(boxes)
                    }
                    .addOnFailureListener {
                        if (safe !== bmp) safe.recycle()
                        if (cont.isActive) cont.resume(emptyList())
                    }
            } catch (t: Throwable) {
                if (safe !== bmp) safe.recycle()
                Log.e(TAG, "ML Kit detectQuestionRegions failed", t)
                if (cont.isActive) cont.resume(emptyList())
            }
        }
        return withContext(Dispatchers.Default) {
            clusterLinesToQuestionRegions(lines, bmp.width, bmp.height)
        }
    }

    fun clusterLinesToQuestionRegions(
        lines: List<OcrLineBox>,
        imgW: Int,
        imgH: Int
    ): List<DetectedQuestionRegion> {
        if (lines.isEmpty() || imgW <= 0 || imgH <= 0) return emptyList()
        val w = imgW.toFloat()
        val h = imgH.toFloat()
        val midX = w * 0.5f

        val crossingMid = lines.count { it.left < midX * 0.92f && it.right > midX * 1.08f }
        val leftCount = lines.count { it.right <= midX * 1.04f }
        val rightCount = lines.count { it.left >= midX * 0.96f }
        val isDualColumn = lines.size >= 4 && leftCount >= 2 && rightCount >= 2 && crossingMid <= lines.size * 0.15

        val columnGroups = if (isDualColumn) {
            listOf(
                lines.filter { (it.left + it.right) * 0.5f <= midX }.sortedBy { it.top },
                lines.filter { (it.left + it.right) * 0.5f > midX }.sortedBy { it.top }
            )
        } else {
            listOf(lines.sortedBy { it.top })
        }

        val avgLineH = lines.map { max(8, it.bottom - it.top) }.average().toFloat()
        val qStartRegex = Regex("^\\s*(?:第\\s*\\d{1,2}\\s*题|\\d{1,2}\\s*[\\.、．\\)]|[一二三四五六七八九十]{1,2}\\s*[、.．])")

        val rawClusters = mutableListOf<List<OcrLineBox>>()
        for (col in columnGroups) {
            if (col.isEmpty()) continue
            var cur = mutableListOf<OcrLineBox>()
            for (line in col) {
                val gap = if (cur.isEmpty()) 0f else (line.top - cur.maxOf { it.bottom }).toFloat()
                val looksLikeNewNum = qStartRegex.containsMatchIn(line.text) && cur.isNotEmpty()
                val bigGap = gap > max(avgLineH * 2.1f, h * 0.045f) && cur.isNotEmpty()
                if (looksLikeNewNum || bigGap) {
                    rawClusters += cur
                    cur = mutableListOf()
                }
                cur += line
            }
            if (cur.isNotEmpty()) rawClusters += cur
        }

        return rawClusters.mapIndexedNotNull { idx, grp ->
            val joined = grp.joinToString(" ") { it.text }.trim()
            if (joined.length < 3 && rawClusters.size > 1) return@mapIndexedNotNull null
            val minL = grp.minOf { it.left }
            val maxR = grp.maxOf { it.right }
            val minT = grp.minOf { it.top }
            val maxB = grp.maxOf { it.bottom }

            val padX = w * 0.03f
            val padTop = max(avgLineH * 0.45f, h * 0.015f)
            val padBot = max(avgLineH * 0.85f, h * 0.025f)

            val lNorm = ((minL - padX) / w).coerceIn(0.01f, 0.96f)
            val rNorm = ((maxR + padX) / w).coerceIn(lNorm + 0.08f, 0.99f)
            val tNorm = ((minT - padTop) / h).coerceIn(0.01f, 0.96f)
            val bNorm = ((maxB + padBot) / h).coerceIn(tNorm + 0.06f, 0.99f)

            DetectedQuestionRegion(
                index = idx + 1,
                label = "第 ${idx + 1} 题区",
                previewText = joined.take(28),
                quad = listOf(
                    NormalizedPoint(lNorm, tNorm),
                    NormalizedPoint(rNorm, tNorm),
                    NormalizedPoint(rNorm, bNorm),
                    NormalizedPoint(lNorm, bNorm)
                )
            )
        }
    }

    fun toBase64DataUrl(bmp: Bitmap, maxDim: Int = 1280, quality: Int = 82): String {
        val scale = min(1f, maxDim.toFloat() / max(bmp.width, bmp.height))
        val target = if (scale < 0.99f) {
            Bitmap.createScaledBitmap(
                bmp,
                max(1, (bmp.width * scale).roundToInt()),
                max(1, (bmp.height * scale).roundToInt()),
                true
            )
        } else bmp
        val baos = ByteArrayOutputStream()
        target.compress(Bitmap.CompressFormat.JPEG, quality, baos)
        if (target !== bmp) target.recycle()
        val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
        return "data:image/jpeg;base64,$b64"
    }
}
