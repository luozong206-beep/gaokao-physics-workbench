package com.qingcheng.physics.vision

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Log
import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.qingcheng.physics.domain.hardware.DetectedQuestionRegion
import com.qingcheng.physics.domain.hardware.NormalizedPoint
import com.qingcheng.physics.domain.vision.VisionMath
import com.qingcheng.physics.domain.vision.VisionPluginManager
import com.qingcheng.physics.domain.vision.VisionProPlugin
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import org.opencv.android.OpenCVLoader
import org.opencv.android.Utils
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import java.io.File
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Dynamic Feature implementation for `:feature_vision`:
 * - Stage 2 (Learned / CV): `DocAligner` (`quad_detect.onnx`, 4-channel corner heatmap + OpenCV
 *   contour centroid decoder) paired with OpenCV 4.10 Canny + approxPolyDP & morph layout fallback.
 * - Stage 5 (Learned OCR): `RapidOCR PP-OCRv4` (`ocr_det.onnx` DBNet line detector + OpenCV unclip
 *   post-processing -> `ocr_rec.onnx` CTC sequence recognizer + `ppocr_keys.txt`), returning `null`
 *   when models are cleared/absent so `:app` falls back seamlessly to ML Kit.
 */
class OpenCvOnnxVisionPlugin : VisionProPlugin {

    @Volatile
    private var initialized = false
    private var ortEnv: OrtEnvironment? = null
    private val sessionLock = Any()
    private val inferenceLock = Any()
    private val sessionCache = ConcurrentHashMap<String, OrtSession>()
    private val failedModelKeys = ConcurrentHashMap.newKeySet<String>()
    private val dictCache = ConcurrentHashMap<String, List<String>>()

    override val engineName: String = "OpenCV 4.10 + ONNX Runtime (DocAligner + PP-OCRv4)"

    override fun init(context: Context): Boolean {
        if (initialized) return true
        return runCatching {
            val cvOk = OpenCVLoader.initLocal()
            ortEnv = OrtEnvironment.getEnvironment()
            initialized = cvOk && ortEnv != null
            initialized
        }.onFailure { err ->
            CrashReporter.recordNonFatal(TAG, "OpenCV/ONNX init failed", err)
        }.getOrDefault(false)
    }

    private fun ensureSoftwareArgb(src: Bitmap): Bitmap {
        if (!src.isRecycled && src.config == Bitmap.Config.ARGB_8888) return src
        src.copy(Bitmap.Config.ARGB_8888, false)?.let { return it }
        val out = Bitmap.createBitmap(max(1, src.width), max(1, src.height), Bitmap.Config.ARGB_8888)
        Canvas(out).drawBitmap(src, 0f, 0f, null)
        return out
    }

    private fun getOrLoadSession(file: File): OrtSession? {
        if (!file.exists() || file.length() < 1024L) return null
        val env = ortEnv ?: return null
        val key = "${file.absolutePath}:${file.lastModified()}"
        sessionCache[key]?.let { return it }
        if (failedModelKeys.contains(key)) return null

        return synchronized(sessionLock) {
            sessionCache[key]?.let { return@synchronized it }
            if (failedModelKeys.contains(key)) return@synchronized null
            try {
                OrtSession.SessionOptions().use { opts ->
                    opts.setIntraOpNumThreads(2)
                    val created = env.createSession(file.absolutePath, opts)
                    sessionCache[key] = created
                    created
                }
            } catch (t: Throwable) {
                failedModelKeys.add(key)
                CrashReporter.recordNonFatal(TAG, "Failed to create ONNX session for ${file.name}", t)
                null
            }
        }
    }

    private fun getOrLoadDict(file: File): List<String> {
        if (!file.exists() || file.length() < 64L) return emptyList()
        val key = "${file.absolutePath}:${file.lastModified()}"
        return dictCache.getOrPut(key) {
            runCatching {
                VisionMath.buildPpocrDict(file.readLines(Charsets.UTF_8))
            }.getOrDefault(emptyList())
        }
    }

    override fun detectQuadAdvanced(bitmap: Bitmap, modelDir: File): List<NormalizedPoint>? {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        return try {
            val onnxFile = File(modelDir, VisionPluginManager.FILE_QUAD_ONNX)
            getOrLoadSession(onnxFile)?.let { session ->
                runOnnxQuadInference(bitmap, session)?.let { return it }
            }
            detectQuadWithOpenCv(bitmap)
        } catch (t: Throwable) {
            Log.e(TAG, "detectQuadAdvanced crashed", t)
            null
        }
    }

    override fun detectQuestionsAdvanced(bitmap: Bitmap, modelDir: File): List<DetectedQuestionRegion> {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return emptyList()
        return try {
            val onnxFile = File(modelDir, VisionPluginManager.FILE_LAYOUT_ONNX)
            getOrLoadSession(onnxFile)?.let { session ->
                val onnxBoxes = runOnnxLayoutInference(bitmap, session)
                if (onnxBoxes.isNotEmpty()) return onnxBoxes
            }
            detectQuestionsWithOpenCvMorph(bitmap)
        } catch (t: Throwable) {
            Log.e(TAG, "detectQuestionsAdvanced crashed", t)
            emptyList()
        }
    }

    override fun recognizeTextWithOnnx(bitmap: Bitmap, modelDir: File): String? {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        return try {
            val recFile = File(modelDir, VisionPluginManager.FILE_OCR_REC_ONNX)
            val dictFile = File(modelDir, VisionPluginManager.FILE_OCR_DICT)
            val recSession = getOrLoadSession(recFile) ?: return null
            val dict = getOrLoadDict(dictFile)
            if (dict.isEmpty()) return null

            val detFile = File(modelDir, VisionPluginManager.FILE_OCR_DET_ONNX)
            val detSession = getOrLoadSession(detFile)
            runPpOcrV4Pipeline(bitmap, detSession, recSession, dict)
        } catch (t: Throwable) {
            Log.e(TAG, "recognizeTextWithOnnx crashed", t)
            null
        }
    }

    // -------------------------------------------------------------------------
    // Stage 2: OpenCV Canny + Polygon Contour Document Quad Detector
    // -------------------------------------------------------------------------
    private fun detectQuadWithOpenCv(src: Bitmap): List<NormalizedPoint>? {
        val maxSide = 480f
        val scale = min(1f, maxSide / max(src.width, src.height))
        val w = max(48, (src.width * scale).roundToInt())
        val h = max(48, (src.height * scale).roundToInt())

        var safeSrc: Bitmap? = null
        var small: Bitmap? = null
        var rgba: Mat? = null
        var gray: Mat? = null
        var edges: Mat? = null
        var kernel: Mat? = null
        var hierarchy: Mat? = null
        val contours = ArrayList<MatOfPoint>()

        try {
            val argb = ensureSoftwareArgb(src)
            safeSrc = argb
            val scaled = Bitmap.createScaledBitmap(argb, w, h, true)
            small = scaled
            rgba = Mat()
            gray = Mat()
            edges = Mat()
            kernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, Size(3.0, 3.0))
            hierarchy = Mat()

            Utils.bitmapToMat(scaled, rgba)
            Imgproc.cvtColor(rgba, gray, Imgproc.COLOR_RGBA2GRAY)
            Imgproc.GaussianBlur(gray, gray, Size(5.0, 5.0), 0.0)
            Imgproc.Canny(gray, edges, 55.0, 155.0)
            Imgproc.dilate(edges, edges, kernel)
            Imgproc.findContours(edges, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE)

            val imgArea = (w * h).toDouble()
            contours.sortByDescending { Imgproc.contourArea(it) }

            for (c in contours.take(6)) {
                val area = Imgproc.contourArea(c)
                if (area < imgArea * 0.14) break
                val c2f = MatOfPoint2f(*c.toArray())
                val approx = MatOfPoint2f()
                val peri = Imgproc.arcLength(c2f, true)
                Imgproc.approxPolyDP(c2f, approx, 0.022 * peri, true)
                val pts = approx.toArray()
                c2f.release()
                approx.release()
                if (pts.size == 4) {
                    return orderQuadNormalized(pts, w.toFloat(), h.toFloat())
                }
            }
            return null
        } catch (t: Throwable) {
            Log.e(TAG, "detectQuadWithOpenCv failed", t)
            return null
        } finally {
            rgba?.release()
            gray?.release()
            edges?.release()
            kernel?.release()
            hierarchy?.release()
            contours.forEach { it.release() }
            if (small != null && small !== src && small !== safeSrc) small.recycle()
            if (safeSrc != null && safeSrc !== src) safeSrc.recycle()
        }
    }

    private fun orderQuadNormalized(pts: Array<Point>, w: Float, h: Float): List<NormalizedPoint> {
        val sortedBySum = pts.sortedBy { it.x + it.y }
        val tl = sortedBySum.first()
        val br = sortedBySum.last()
        val sortedByDiff = pts.sortedBy { it.y - it.x }
        val tr = sortedByDiff.first()
        val bl = sortedByDiff.last()
        return listOf(tl, tr, br, bl).map { pt ->
            NormalizedPoint(
                x = (pt.x.toFloat() / w).coerceIn(0.01f, 0.99f),
                y = (pt.y.toFloat() / h).coerceIn(0.01f, 0.99f)
            )
        }
    }

    // -------------------------------------------------------------------------
    // Stage 2b: OpenCV Morphological Projection Block Slicer
    // -------------------------------------------------------------------------
    private fun detectQuestionsWithOpenCvMorph(src: Bitmap): List<DetectedQuestionRegion> {
        val maxSide = 720f
        val scale = min(1f, maxSide / max(src.width, src.height))
        val w = max(64, (src.width * scale).roundToInt())
        val h = max(64, (src.height * scale).roundToInt())

        var safeSrc: Bitmap? = null
        var small: Bitmap? = null
        var rgba: Mat? = null
        var gray: Mat? = null
        var bin: Mat? = null
        var morphed: Mat? = null
        var kernel: Mat? = null
        var hierarchy: Mat? = null
        val contours = ArrayList<MatOfPoint>()

        try {
            val argb = ensureSoftwareArgb(src)
            safeSrc = argb
            val scaled = Bitmap.createScaledBitmap(argb, w, h, true)
            small = scaled
            rgba = Mat()
            gray = Mat()
            bin = Mat()
            morphed = Mat()
            kernel = Imgproc.getStructuringElement(
                Imgproc.MORPH_RECT,
                Size(max(12.0, w / 22.0), max(8.0, h / 52.0))
            )
            hierarchy = Mat()

            Utils.bitmapToMat(scaled, rgba)
            Imgproc.cvtColor(rgba, gray, Imgproc.COLOR_RGBA2GRAY)
            Imgproc.GaussianBlur(gray, gray, Size(3.0, 3.0), 0.0)
            Imgproc.threshold(gray, bin, 0.0, 255.0, Imgproc.THRESH_BINARY_INV or Imgproc.THRESH_OTSU)
            Imgproc.dilate(bin, morphed, kernel)
            Imgproc.findContours(morphed, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE)

            val imgArea = (w * h).toDouble()
            val rects = contours.map { Imgproc.boundingRect(it) }
                .filter { r ->
                    val area = r.width.toDouble() * r.height.toDouble()
                    area >= imgArea * 0.018 && area <= imgArea * 0.85 && r.height >= h * 0.04
                }

            val midX = w * 0.5f
            val cross = rects.count { it.x < midX * 0.9f && (it.x + it.width) > midX * 1.1f }
            val ordered = if (rects.size >= 3 && cross <= rects.size * 0.2) {
                val left = rects.filter { (it.x + it.width * 0.5f) <= midX }.sortedBy { it.y }
                val right = rects.filter { (it.x + it.width * 0.5f) > midX }.sortedBy { it.y }
                left + right
            } else {
                rects.sortedBy { it.y }
            }

            return ordered.take(12).mapIndexed { idx, r ->
                val l = (r.x.toFloat() / w).coerceIn(0.01f, 0.96f)
                val t = (r.y.toFloat() / h).coerceIn(0.01f, 0.96f)
                val rEdge = ((r.x + r.width).toFloat() / w).coerceIn(l + 0.06f, 0.99f)
                val bEdge = ((r.y + r.height).toFloat() / h).coerceIn(t + 0.05f, 0.99f)
                DetectedQuestionRegion(
                    index = idx + 1,
                    label = "CV 区域 ${idx + 1}",
                    previewText = "OpenCV 视觉块定位 (${r.width}×${r.height})",
                    quad = listOf(
                        NormalizedPoint(l, t),
                        NormalizedPoint(rEdge, t),
                        NormalizedPoint(rEdge, bEdge),
                        NormalizedPoint(l, bEdge)
                    )
                )
            }
        } catch (t: Throwable) {
            Log.e(TAG, "detectQuestionsWithOpenCvMorph failed", t)
            return emptyList()
        } finally {
            rgba?.release(); gray?.release(); bin?.release(); morphed?.release()
            kernel?.release(); hierarchy?.release()
            contours.forEach { it.release() }
            if (small != null && small !== src && small !== safeSrc) small.recycle()
            if (safeSrc != null && safeSrc !== src) safeSrc.recycle()
        }
    }

    // -------------------------------------------------------------------------
    // ONNX Runtime Inference Helpers (DocAligner / Layout / PP-OCRv4 Det + Rec)
    // -------------------------------------------------------------------------
    private fun runOnnxQuadInference(bitmap: Bitmap, session: OrtSession): List<NormalizedPoint>? {
        val env = ortEnv ?: return null
        var tensor: OnnxTensor? = null
        return try {
            val inputName = session.inputNames.firstOrNull() ?: return null
            val info = session.inputInfo[inputName]?.info as? TensorInfo ?: return null
            val shape = info.shape
            val h = shape.getOrNull(2)?.toInt()?.takeIf { it > 0 } ?: 256
            val w = shape.getOrNull(3)?.toInt()?.takeIf { it > 0 } ?: 256

            // DocAligner LCNet100 expects NCHW float32 BGR normalized to [0..1]
            val t = bitmapToNchwFloatTensor(env, bitmap, w, h, normMode = NormMode.UNIT_01)
            tensor = t
            val raw = synchronized(inferenceLock) {
                session.run(mapOf(inputName to t)).use { result ->
                    result.firstOrNull()?.value
                }
            } ?: return null

            extractDocAlignerHeatmaps(raw)?.let { heatmaps ->
                decodeHeatmapsWithOpenCv(heatmaps)
                    ?: VisionMath.decodeHeatmapCentroids(heatmaps, threshold = 0.3f)
            }?.let { return it }

            // Fallback for 8-float point-regression quad models
            val flat = extractFirstFloatVector(raw) ?: return null
            when {
                flat.size >= 8 && flat.size <= 32 -> VisionMath.validateQuad((0 until 4).map { i ->
                    val x = flat[i * 2].let { if (it > 1.5f) it / w else it }.coerceIn(0.01f, 0.99f)
                    val y = flat[i * 2 + 1].let { if (it > 1.5f) it / h else it }.coerceIn(0.01f, 0.99f)
                    NormalizedPoint(x, y)
                })
                flat.size == 4 -> {
                    val l = flat[0].let { if (it > 1.5f) it / w else it }.coerceIn(0.01f, 0.95f)
                    val tVal = flat[1].let { if (it > 1.5f) it / h else it }.coerceIn(0.01f, 0.95f)
                    val r = flat[2].let { if (it > 1.5f) it / w else it }.coerceIn(l + 0.05f, 0.99f)
                    val b = flat[3].let { if (it > 1.5f) it / h else it }.coerceIn(tVal + 0.05f, 0.99f)
                    VisionMath.validateQuad(
                        listOf(
                            NormalizedPoint(l, tVal), NormalizedPoint(r, tVal),
                            NormalizedPoint(r, b), NormalizedPoint(l, b)
                        )
                    )
                }
                else -> null
            }
        } catch (t: Throwable) {
            Log.e(TAG, "runOnnxQuadInference failed", t)
            null
        } finally {
            runCatching { tensor?.close() }
        }
    }

    private fun extractDocAlignerHeatmaps(raw: Any?): Array<Array<FloatArray>>? {
        val batch = raw as? Array<*> ?: return null
        val channels = batch.firstOrNull() as? Array<*> ?: return null
        if (channels.size < 4) return null
        val out = Array(4) { chIdx ->
            val rows = channels[chIdx] as? Array<*> ?: return null
            Array(rows.size) { rIdx ->
                rows[rIdx] as? FloatArray ?: return null
            }
        }
        return out
    }

    /** Matches DocAligner `infer.py`: threshold >= 0.3 -> largest contour centroid per corner channel. */
    private fun decodeHeatmapsWithOpenCv(heatmaps: Array<Array<FloatArray>>): List<NormalizedPoint>? {
        val points = ArrayList<NormalizedPoint>(4)
        for (ch in 0 until 4) {
            val map = heatmaps[ch]
            val hmH = map.size
            val hmW = map.firstOrNull()?.size ?: return null
            if (hmH <= 0 || hmW <= 0) return null

            val maskData = ByteArray(hmH * hmW)
            var hasForeground = false
            for (y in 0 until hmH) {
                val row = map[y]
                val off = y * hmW
                for (x in 0 until hmW) {
                    if (row[x] >= 0.3f) {
                        maskData[off + x] = 255.toByte()
                        hasForeground = true
                    }
                }
            }
            if (!hasForeground) return null

            val mask = Mat(hmH, hmW, CvType.CV_8UC1)
            val hierarchy = Mat()
            val contours = ArrayList<MatOfPoint>()
            try {
                mask.put(0, 0, maskData)
                Imgproc.findContours(mask, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE)
                val best = contours.maxByOrNull { Imgproc.contourArea(it) } ?: return null
                if (Imgproc.contourArea(best) < 1.0) return null
                val m = Imgproc.moments(best)
                if (m._m00 <= 0.0) return null
                val cx = ((m._m10 / m._m00) / hmW).toFloat().coerceIn(0.01f, 0.99f)
                val cy = ((m._m01 / m._m00) / hmH).toFloat().coerceIn(0.01f, 0.99f)
                points += NormalizedPoint(cx, cy)
            } finally {
                mask.release()
                hierarchy.release()
                contours.forEach { it.release() }
            }
        }
        return VisionMath.validateQuad(points)
    }

    private fun runOnnxLayoutInference(bitmap: Bitmap, session: OrtSession): List<DetectedQuestionRegion> {
        val env = ortEnv ?: return emptyList()
        var tensor: OnnxTensor? = null
        return try {
            val inputName = session.inputNames.firstOrNull() ?: return emptyList()
            val info = session.inputInfo[inputName]?.info as? TensorInfo ?: return emptyList()
            val h = info.shape.getOrNull(2)?.toInt()?.takeIf { it > 0 } ?: 640
            val w = info.shape.getOrNull(3)?.toInt()?.takeIf { it > 0 } ?: 640

            val t = bitmapToNchwFloatTensor(env, bitmap, w, h, normMode = NormMode.UNIT_01)
            tensor = t
            val raw = synchronized(inferenceLock) {
                session.run(mapOf(inputName to t)).use { result -> result.firstOrNull()?.value }
            } ?: return emptyList()
            val dets = parseDetBoxes(raw, w.toFloat(), h.toFloat())
            dets.take(15).mapIndexed { idx, box ->
                DetectedQuestionRegion(
                    index = idx + 1,
                    label = "ONNX 题区 ${idx + 1}",
                    previewText = "ONNX 置信 ${(box.score * 100).toInt()}%",
                    quad = listOf(
                        NormalizedPoint(box.l, box.t),
                        NormalizedPoint(box.r, box.t),
                        NormalizedPoint(box.r, box.b),
                        NormalizedPoint(box.l, box.b)
                    )
                )
            }
        } catch (t: Throwable) {
            Log.e(TAG, "runOnnxLayoutInference failed", t)
            emptyList()
        } finally {
            runCatching { tensor?.close() }
        }
    }

    private fun runPpOcrV4Pipeline(
        bitmap: Bitmap,
        detSession: OrtSession?,
        recSession: OrtSession,
        dict: List<String>
    ): String? {
        val env = ortEnv ?: return null
        val recInputName = recSession.inputNames.firstOrNull() ?: return null
        val recInfo = recSession.inputInfo[recInputName]?.info as? TensorInfo ?: return null
        val targetH = recInfo.shape.getOrNull(2)?.toInt()?.takeIf { it > 0 } ?: 48
        val staticRecW = recInfo.shape.getOrNull(3)?.toInt()?.takeIf { it > 0 }

        val detectedBoxes = detSession?.let { detectDbNetTextBoxes(bitmap, it) }
            ?.takeIf { it.isNotEmpty() }
            ?: detectFallbackRowBoxes(bitmap)

        val rows = VisionMath.sortReadingOrder(detectedBoxes)
        val outLines = mutableListOf<String>()
        var processedCount = 0

        try {
            for (row in rows) {
                val fragments = mutableListOf<String>()
                for (box in row) {
                    if (processedCount >= 48) break
                    val x0 = box.left.roundToInt().coerceIn(0, bitmap.width - 1)
                    val y0 = box.top.roundToInt().coerceIn(0, bitmap.height - 1)
                    val x1 = box.right.roundToInt().coerceIn(x0 + 1, bitmap.width)
                    val y1 = box.bottom.roundToInt().coerceIn(y0 + 1, bitmap.height)
                    val cw = x1 - x0
                    val ch = y1 - y0
                    if (cw < 8 || ch < 6) continue

                    val crop = Bitmap.createBitmap(bitmap, x0, y0, cw, ch)
                    val wOut = ceil(targetH * (cw.toFloat() / ch.toFloat())).toInt()
                        .coerceIn(32, staticRecW ?: 960)
                    val tensor = bitmapToNchwFloatTensor(env, crop, wOut, targetH, normMode = NormMode.SIGNED_HALF)
                    try {
                        synchronized(inferenceLock) {
                            recSession.run(mapOf(recInputName to tensor)).use { res ->
                                val steps = extractCtcSteps(res.firstOrNull()?.value) ?: return@use
                                val (decoded, avgConf) = VisionMath.decodeCtcGreedy(steps, dict)
                                if (decoded.isNotBlank() && avgConf >= 0.25f) {
                                    fragments += decoded
                                }
                            }
                        }
                    } finally {
                        runCatching { tensor.close() }
                        if (crop !== bitmap) crop.recycle()
                    }
                    processedCount++
                }
                if (fragments.isNotEmpty()) {
                    outLines += fragments.joinToString(" ")
                }
                if (processedCount >= 48) break
            }
        } catch (_: Throwable) {
            return null
        }
        return if (outLines.isEmpty()) null else outLines.joinToString("\n")
    }

    /**
     * PP-OCRv4 DBNet detector (`ocr_det.onnx`):
     * resizes max side <= 960 to multiples of 32, applies BGR ImageNet normalization,
     * thresholds probability map > 0.3, dilates 2x2, extracts contours & unclip-expands by 1.6x.
     */
    private fun detectDbNetTextBoxes(src: Bitmap, session: OrtSession): List<VisionMath.TextBox2D> {
        val env = ortEnv ?: return emptyList()
        var tensor: OnnxTensor? = null
        return try {
            val inputName = session.inputNames.firstOrNull() ?: return emptyList()

            val maxSide = 960f
            val scale = min(1f, maxSide / max(src.width, src.height))
            val detW = (((src.width * scale) / 32f).roundToInt() * 32).coerceAtLeast(32)
            val detH = (((src.height * scale) / 32f).roundToInt() * 32).coerceAtLeast(32)

            val t = bitmapToNchwFloatTensor(env, src, detW, detH, normMode = NormMode.IMAGENET_BGR)
            tensor = t
            synchronized(inferenceLock) {
                session.run(mapOf(inputName to t)).use { res ->
                    val batch = res.firstOrNull()?.value as? Array<*> ?: return emptyList()
                    val channels = batch.firstOrNull() as? Array<*> ?: return emptyList()
                    val probRows = channels.firstOrNull() as? Array<*> ?: return emptyList()
                    val outH = probRows.size
                    if (outH <= 0) return emptyList()
                    val firstRow = probRows.firstOrNull() as? FloatArray ?: return emptyList()
                    val outW = firstRow.size
                    if (outW <= 0) return emptyList()

                    val probMap = Array(outH) { y ->
                        (probRows[y] as? FloatArray) ?: return emptyList()
                    }
                    dbPostProcess(probMap, outW, outH, src.width, src.height)
                }
            }
        } catch (t: Throwable) {
            Log.e(TAG, "detectDbNetTextBoxes failed", t)
            emptyList()
        } finally {
            runCatching { tensor?.close() }
        }
    }

    private fun dbPostProcess(
        probMap: Array<FloatArray>,
        mapW: Int,
        mapH: Int,
        srcW: Int,
        srcH: Int
    ): List<VisionMath.TextBox2D> {
        val maskBytes = ByteArray(mapW * mapH)
        var anyFg = false
        for (y in 0 until mapH) {
            val row = probMap[y]
            val off = y * mapW
            for (x in 0 until mapW) {
                if (row[x] > 0.3f) {
                    maskBytes[off + x] = 255.toByte()
                    anyFg = true
                }
            }
        }
        if (!anyFg) return emptyList()

        val binMat = Mat(mapH, mapW, CvType.CV_8UC1)
        val dilated = Mat()
        val kernel = Mat.ones(2, 2, CvType.CV_8UC1)
        val hierarchy = Mat()
        val contours = ArrayList<MatOfPoint>()
        val results = ArrayList<VisionMath.TextBox2D>()

        try {
            binMat.put(0, 0, maskBytes)
            Imgproc.dilate(binMat, dilated, kernel)
            Imgproc.findContours(dilated, contours, hierarchy, Imgproc.RETR_LIST, Imgproc.CHAIN_APPROX_SIMPLE)

            val scaleX = srcW.toFloat() / mapW.toFloat()
            val scaleY = srcH.toFloat() / mapH.toFloat()

            for (c in contours.take(1000)) {
                val rect = Imgproc.boundingRect(c)
                if (min(rect.width, rect.height) < 3) continue

                // Fast mean confidence score inside contour bbox
                var probSum = 0.0
                var cnt = 0
                val rx0 = rect.x.coerceIn(0, mapW - 1)
                val ry0 = rect.y.coerceIn(0, mapH - 1)
                val rx1 = (rect.x + rect.width).coerceIn(rx0 + 1, mapW)
                val ry1 = (rect.y + rect.height).coerceIn(ry0 + 1, mapH)
                for (yy in ry0 until ry1) {
                    val pRow = probMap[yy]
                    for (xx in rx0 until rx1) {
                        probSum += pRow[xx]
                        cnt++
                    }
                }
                val boxScore = if (cnt > 0) (probSum / cnt).toFloat() else 0f
                if (boxScore < 0.45f) continue

                val c2f = MatOfPoint2f(*c.toArray())
                val minRect = Imgproc.minAreaRect(c2f)
                c2f.release()
                val rw = minRect.size.width.toFloat()
                val rh = minRect.size.height.toFloat()
                if (min(rw, rh) < 3f) continue

                val (expW, expH) = VisionMath.unclipExpandSize(rw, rh, unclipRatio = 1.6f)
                minRect.size = Size(expW.toDouble(), expH.toDouble())
                val aabb = minRect.boundingRect()
                val left = (aabb.x * scaleX).coerceIn(0f, (srcW - 4).toFloat())
                val top = (aabb.y * scaleY).coerceIn(0f, (srcH - 4).toFloat())
                val right = ((aabb.x + aabb.width) * scaleX).coerceIn(left + 4f, srcW.toFloat())
                val bottom = ((aabb.y + aabb.height) * scaleY).coerceIn(top + 4f, srcH.toFloat())
                if (right - left >= 8f && bottom - top >= 6f) {
                    results += VisionMath.TextBox2D(left, top, right, bottom, boxScore)
                }
            }
            return results
        } finally {
            binMat.release()
            dilated.release()
            kernel.release()
            hierarchy.release()
            contours.forEach { it.release() }
        }
    }

    private fun detectFallbackRowBoxes(bitmap: Bitmap): List<VisionMath.TextBox2D> {
        val maxSide = 960f
        val sc = min(1f, maxSide / max(bitmap.width, bitmap.height))
        val bw = max(32, (bitmap.width * sc).roundToInt())
        val bh = max(32, (bitmap.height * sc).roundToInt())
        val scaled = Bitmap.createScaledBitmap(bitmap, bw, bh, true)
        val px = IntArray(bw * bh)
        scaled.getPixels(px, 0, bw, 0, 0, bw, bh)
        if (scaled !== bitmap) scaled.recycle()

        val rowInk = IntArray(bh)
        for (y in 0 until bh) {
            var count = 0
            val off = y * bw
            for (x in 0 until bw step 2) {
                val c = px[off + x]
                val lum = ((c shr 16 and 0xff) * 30 + (c shr 8 and 0xff) * 59 + (c and 0xff) * 11) / 100
                if (lum < 175) count++
            }
            rowInk[y] = count
        }

        val boxes = mutableListOf<VisionMath.TextBox2D>()
        var start = -1
        for (y in 0 until bh) {
            val active = rowInk[y] >= 2
            if (active && start < 0) start = y
            else if (!active && start >= 0) {
                if (y - start >= 8) {
                    boxes += VisionMath.TextBox2D(
                        0f,
                        max(0, start - 2) / sc,
                        bitmap.width.toFloat(),
                        min(bh, y + 2) / sc
                    )
                }
                start = -1
            }
        }
        if (start >= 0 && bh - start >= 8) {
            boxes += VisionMath.TextBox2D(0f, max(0, start - 2) / sc, bitmap.width.toFloat(), bitmap.height.toFloat())
        }
        if (boxes.isEmpty()) {
            boxes += VisionMath.TextBox2D(0f, 0f, bitmap.width.toFloat(), bitmap.height.toFloat())
        }
        return boxes
    }

    private fun extractCtcSteps(value: Any?): Array<FloatArray>? {
        val outer = (value as? Array<*>)?.firstOrNull() as? Array<*> ?: return null
        return Array(outer.size) { i ->
            (outer[i] as? FloatArray) ?: FloatArray(0)
        }
    }

    private enum class NormMode {
        UNIT_01,       // BGR [0, 1] for DocAligner / layout
        SIGNED_HALF,   // BGR [-1, 1] for PP-OCRv4 Rec
        IMAGENET_BGR   // BGR ImageNet mean=[0.485,0.456,0.406], std=[0.229,0.224,0.225] for PP-OCRv4 Det
    }

    private fun bitmapToNchwFloatTensor(
        env: OrtEnvironment,
        bitmap: Bitmap,
        w: Int,
        h: Int,
        normMode: NormMode
    ): OnnxTensor {
        val safe = ensureSoftwareArgb(bitmap)
        val resized = if (safe.width == w && safe.height == h) safe else Bitmap.createScaledBitmap(safe, w, h, true)
        val px = IntArray(w * h)
        try {
            resized.getPixels(px, 0, w, 0, 0, w, h)
        } finally {
            if (resized !== bitmap && resized !== safe) resized.recycle()
            if (safe !== bitmap) safe.recycle()
        }

        val plane = w * h
        val buf = FloatBuffer.allocate(3 * plane)
        val arr = buf.array()
        for (i in 0 until plane) {
            val c = px[i]
            // Channel order: BGR (`cv2.imread` convention used by DocAligner & PaddleOCR/RapidOCR)
            val b = (c and 0xff) / 255f
            val g = (c shr 8 and 0xff) / 255f
            val r = (c shr 16 and 0xff) / 255f
            when (normMode) {
                NormMode.UNIT_01 -> {
                    arr[i] = b
                    arr[plane + i] = g
                    arr[plane * 2 + i] = r
                }
                NormMode.SIGNED_HALF -> {
                    arr[i] = b * 2f - 1f
                    arr[plane + i] = g * 2f - 1f
                    arr[plane * 2 + i] = r * 2f - 1f
                }
                NormMode.IMAGENET_BGR -> {
                    arr[i] = (b - 0.485f) / 0.229f
                    arr[plane + i] = (g - 0.456f) / 0.224f
                    arr[plane * 2 + i] = (r - 0.406f) / 0.225f
                }
            }
        }
        return OnnxTensor.createTensor(env, buf, longArrayOf(1L, 3L, h.toLong(), w.toLong()))
    }

    private fun extractFirstFloatVector(value: Any?): FloatArray? {
        return when (value) {
            is FloatArray -> value
            is Array<*> -> extractFirstFloatVector(value.firstOrNull())
            else -> null
        }
    }

    private data class DetBox(val l: Float, val t: Float, val r: Float, val b: Float, val score: Float)

    private fun parseDetBoxes(value: Any?, w: Float, h: Float): List<DetBox> {
        val rows = (value as? Array<*>)?.firstOrNull() as? Array<*> ?: return emptyList()
        val list = mutableListOf<DetBox>()
        for (rowObj in rows) {
            val row = rowObj as? FloatArray ?: continue
            if (row.size < 5) continue
            val score = row[4]
            if (score < 0.35f) continue
            val x0 = row[0].let { if (it > 1.5f) it / w else it }.coerceIn(0.01f, 0.96f)
            val y0 = row[1].let { if (it > 1.5f) it / h else it }.coerceIn(0.01f, 0.96f)
            val x1 = row[2].let { if (it > 1.5f) it / w else it }.coerceIn(x0 + 0.04f, 0.99f)
            val y1 = row[3].let { if (it > 1.5f) it / h else it }.coerceIn(y0 + 0.04f, 0.99f)
            list += DetBox(x0, y0, x1, y1, score)
        }
        list.sortByDescending { it.score }
        val kept = mutableListOf<DetBox>()
        for (cand in list) {
            val overlaps = kept.any { k ->
                val ix = max(0f, min(cand.r, k.r) - max(cand.l, k.l))
                val iy = max(0f, min(cand.b, k.b) - max(cand.t, k.t))
                val inter = ix * iy
                val u = (cand.r - cand.l) * (cand.b - cand.t) + (k.r - k.l) * (k.b - k.t) - inter
                u > 0f && inter / u > 0.45f
            }
            if (!overlaps) kept += cand
        }
        return kept.sortedBy { it.t }
    }

    companion object {
        private const val TAG = "OpenCvOnnxVision"
    }
}
