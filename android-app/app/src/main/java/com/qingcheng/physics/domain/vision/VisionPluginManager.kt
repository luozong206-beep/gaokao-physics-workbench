package com.qingcheng.physics.domain.vision

import android.app.Activity
import android.content.Context
import android.net.Uri
import com.google.android.play.core.splitcompat.SplitCompat
import com.google.android.play.core.splitinstall.SplitInstallManagerFactory
import com.google.android.play.core.splitinstall.SplitInstallRequest
import com.google.android.play.core.splitinstall.SplitInstallStateUpdatedListener
import com.google.android.play.core.splitinstall.model.SplitInstallSessionStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.util.ServiceLoader

/**
 * Orchestrates Play Feature Delivery on-demand loading for `:feature_vision` (OpenCV + ONNX),
 * external/bundled `.onnx` model pack management under `filesDir/vision_models/`, and graceful fallback
 * to `:app`'s zero-dependency Skia + Integral-Image + ML Kit pipeline.
 */
class VisionPluginManager(context: Context) {
    private val appContext = context.applicationContext
    private val splitManager = runCatching { SplitInstallManagerFactory.create(appContext) }.getOrNull()
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val syncMutex = Mutex()

    val modelDir: File = File(appContext.filesDir, "vision_models").apply {
        if (!exists()) mkdirs()
    }

    private val _status = MutableStateFlow(VisionPipelineStatus())
    val status: StateFlow<VisionPipelineStatus> = _status.asStateFlow()

    @Volatile
    private var activePluginInstance: VisionProPlugin? = null

    @Volatile
    private var currentSessionId = 0

    private val installListener = SplitInstallStateUpdatedListener { state ->
        if (currentSessionId != 0 && state.sessionId() != currentSessionId) return@SplitInstallStateUpdatedListener
        when (state.status()) {
            SplitInstallSessionStatus.DOWNLOADING -> {
                val total = state.totalBytesToDownload().coerceAtLeast(1L)
                val pct = ((state.bytesDownloaded() * 100L) / total).toInt().coerceIn(0, 100)
                _status.value = _status.value.copy(
                    isDownloading = true,
                    progressPct = pct,
                    errorMsg = null
                )
            }
            SplitInstallSessionStatus.INSTALLING -> {
                _status.value = _status.value.copy(isDownloading = true, progressPct = 98)
            }
            SplitInstallSessionStatus.INSTALLED -> {
                SplitCompat.install(appContext)
                refreshPluginState()
                ioScope.launch { syncBundledModelsIfPresent() }
            }
            SplitInstallSessionStatus.FAILED,
            SplitInstallSessionStatus.CANCELED -> {
                _status.value = _status.value.copy(
                    isDownloading = false,
                    errorMsg = "按需模块未就绪（错误码 ${state.errorCode()}；仅 Google Play AAB 下发环境支持在线拉取，本地测试全量/ADB调试包已直连内置）"
                )
            }
            else -> Unit
        }
    }

    init {
        splitManager?.registerListener(installListener)
        refreshPluginState()
        if (activePluginInstance != null) {
            ioScope.launch { syncBundledModelsIfPresent() }
        }
    }

    fun refreshPluginState() {
        val plugin = tryLoadSpiPlugin()
        val hasQuad = File(modelDir, FILE_QUAD_ONNX).let { it.exists() && it.length() > 1024L }
        val hasLayout = File(modelDir, FILE_LAYOUT_ONNX).let { it.exists() && it.length() > 1024L }
        val hasDet = File(modelDir, FILE_OCR_DET_ONNX).let { it.exists() && it.length() > 1024L }
        val hasOcr = File(modelDir, FILE_OCR_REC_ONNX).let { it.exists() && it.length() > 1024L } &&
            File(modelDir, FILE_OCR_DICT).let { it.exists() && it.length() > 1024L }
        val installedViaPlay = splitManager?.installedModules?.contains(MODULE_NAME) == true || plugin != null

        _status.value = VisionPipelineStatus(
            moduleInstalled = installedViaPlay && plugin != null,
            isDownloading = false,
            progressPct = if (plugin != null) 100 else 0,
            engineName = plugin?.engineName ?: "原生轻量引擎 (Skia + 积分图 + ML Kit)",
            hasOnnxQuadModel = hasQuad,
            hasOnnxLayoutModel = hasLayout,
            hasOnnxDetModel = hasDet,
            hasOnnxOcrModel = hasOcr,
            errorMsg = null
        )
    }

    fun activePlugin(): VisionProPlugin? {
        if (activePluginInstance == null) {
            tryLoadSpiPlugin()
        }
        return activePluginInstance
    }

    fun requestInstall(activity: Activity? = null) {
        if (activePlugin() != null) {
            refreshPluginState()
            return
        }
        val mgr = splitManager
        if (mgr == null) {
            _status.value = _status.value.copy(
                errorMsg = "当前设备未启用 Google Play Feature Delivery 服务"
            )
            return
        }
        val request = SplitInstallRequest.newBuilder()
            .addModule(MODULE_NAME)
            .build()
        _status.value = _status.value.copy(isDownloading = true, progressPct = 5, errorMsg = null)
        mgr.startInstall(request)
            .addOnSuccessListener { sessionId ->
                currentSessionId = sessionId
                if (activity != null) {
                    SplitCompat.installActivity(activity)
                }
            }
            .addOnFailureListener { err ->
                _status.value = _status.value.copy(
                    isDownloading = false,
                    errorMsg = "下发请求未触发（本地直装 APK 无法调起 Play 商店按需分发；如需验证按需下发请使用 AAB + bundletool）：${err.message}"
                )
            }
    }

    suspend fun importModelFile(uri: Uri, targetFileName: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val allowed = setOf(
                    FILE_QUAD_ONNX,
                    FILE_LAYOUT_ONNX,
                    FILE_OCR_DET_ONNX,
                    FILE_OCR_REC_ONNX,
                    FILE_OCR_DICT
                )
                require(allowed.contains(targetFileName)) { "不支持的模型角色：$targetFileName" }

                val dst = File(modelDir, targetFileName)
                val tmp = File(modelDir, "$targetFileName.tmp")
                appContext.contentResolver.openInputStream(uri)?.use { input ->
                    tmp.outputStream().use { out -> input.copyTo(out) }
                } ?: error("无法读取所选模型文件")

                require(tmp.length() > 1024L) { "文件体积过小，不是有效的 ONNX 模型或词典" }
                if (targetFileName.endsWith(".onnx")) {
                    val bytes = tmp.inputStream().use { s ->
                        ByteArray(minOf(64, tmp.length().toInt())).also { s.read(it) }
                    }
                    check(bytes.isNotEmpty()) { "模型文件为空" }
                }
                if (dst.exists()) dst.delete()
                check(tmp.renameTo(dst)) { "原子写入模型失败" }
                withContext(Dispatchers.Main) { refreshPluginState() }
                "已加载 $targetFileName (${dst.length() / 1024} KB)"
            }
        }

    /**
     * Copies bundled Apache-2.0 open-source models from `:feature_vision/assets/vision_models/`
     * into `filesDir/vision_models/` once `:feature_vision` assets are mounted.
     * Existing valid files are preserved unless [overwrite] is true.
     */
    suspend fun syncBundledModelsIfPresent(
        contextOverride: Context = appContext,
        overwrite: Boolean = false
    ): Int = withContext(Dispatchers.IO) {
        syncMutex.withLock {
            val assetProviders = listOfNotNull(
                runCatching { contextOverride.assets }.getOrNull(),
                runCatching {
                    appContext.createPackageContext(appContext.packageName, 0).assets
                }.getOrNull(),
                appContext.assets
            )
            var copied = 0
            for (name in BUNDLED_FILES) {
                val dst = File(modelDir, name)
                if (!overwrite && dst.exists() && dst.length() > 1024L) continue
                val stream = assetProviders.firstNotNullOfOrNull { mgr ->
                    runCatching { mgr.open("$BUNDLED_ASSET_DIR/$name") }.getOrNull()
                } ?: continue

                val tmp = File(modelDir, "$name.bundled.tmp")
                val ok = runCatching {
                    stream.use { input ->
                        tmp.outputStream().use { out -> input.copyTo(out) }
                    }
                    if (tmp.length() > 1024L) {
                        if (dst.exists()) dst.delete()
                        tmp.renameTo(dst)
                    } else {
                        tmp.delete()
                        false
                    }
                }.getOrDefault(false)
                if (!ok) tmp.delete() else copied++
            }
            if (copied > 0 || overwrite) {
                withContext(Dispatchers.Main) { refreshPluginState() }
            }
            copied
        }
    }

    fun clearOnnxModels() {
        modelDir.listFiles()?.forEach { runCatching { it.delete() } }
        refreshPluginState()
    }

    @Synchronized
    private fun tryLoadSpiPlugin(): VisionProPlugin? {
        activePluginInstance?.let { return it }
        return runCatching {
            val loader = ServiceLoader.load(VisionProPlugin::class.java, javaClass.classLoader)
            val candidate = loader.firstOrNull()
            if (candidate != null && candidate.init(appContext)) {
                activePluginInstance = candidate
                candidate
            } else null
        }.getOrNull()
    }

    companion object {
        const val MODULE_NAME = "feature_vision"
        const val BUNDLED_ASSET_DIR = "vision_models"
        const val FILE_QUAD_ONNX = "quad_detect.onnx"
        const val FILE_LAYOUT_ONNX = "layout_detect.onnx"
        const val FILE_OCR_DET_ONNX = "ocr_det.onnx"
        const val FILE_OCR_REC_ONNX = "ocr_rec.onnx"
        const val FILE_OCR_DICT = "ppocr_keys.txt"

        private val BUNDLED_FILES = listOf(
            FILE_QUAD_ONNX,
            FILE_OCR_DET_ONNX,
            FILE_OCR_REC_ONNX,
            FILE_OCR_DICT
        )
    }
}
