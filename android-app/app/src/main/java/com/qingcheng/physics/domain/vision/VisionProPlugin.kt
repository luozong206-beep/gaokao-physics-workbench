package com.qingcheng.physics.domain.vision

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.runtime.Immutable
import com.qingcheng.physics.domain.hardware.DetectedQuestionRegion
import com.qingcheng.physics.domain.hardware.NormalizedPoint
import java.io.File

@Immutable
data class VisionPipelineStatus(
    val moduleInstalled: Boolean = false,
    val isDownloading: Boolean = false,
    val progressPct: Int = 0,
    val engineName: String = "原生轻量引擎 (Skia + 积分图 + ML Kit)",
    val hasOnnxQuadModel: Boolean = false,
    val hasOnnxLayoutModel: Boolean = false,
    val hasOnnxDetModel: Boolean = false,
    val hasOnnxOcrModel: Boolean = false,
    val errorMsg: String? = null
)

/**
 * Service Provider Interface (SPI) decoupling the heavy `:feature_vision` module
 * (OpenCV 4.10 + Microsoft ONNX Runtime) from the lean `:app` base APK via Play Feature Delivery.
 */
interface VisionProPlugin {
    val engineName: String

    fun init(context: Context): Boolean

    /** Stage 2: Target + 4-corner quad detection (ONNX quad model or OpenCV Canny+Contour). */
    fun detectQuadAdvanced(bitmap: Bitmap, modelDir: File): List<NormalizedPoint>?

    /** Stage 2b: Multi-question bounding boxes (ONNX layout model or OpenCV morph projection). */
    fun detectQuestionsAdvanced(bitmap: Bitmap, modelDir: File): List<DetectedQuestionRegion>

    /** Stage 5: Learned ONNX OCR line/character output when ONNX OCR models exist; null falls back cleanly to ML Kit. */
    fun recognizeTextWithOnnx(bitmap: Bitmap, modelDir: File): String?
}
