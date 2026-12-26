package com.qingcheng.physics.core.diagnostics

import android.content.Context
import android.os.Build
import android.util.Log
import com.qingcheng.physics.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList

data class DiagnosticEntry(
    val timestampMs: Long,
    val level: String, // "FATAL" | "NON_FATAL"
    val tag: String,
    val message: String,
    val stackTrace: String,
    val threadName: String = "",
    val deviceInfo: String = ""
)

/**
 * Pluggable crash reporting sink interface so external cloud SDKs
 * (Sentry / Bugly / Firebase Crashlytics) can be attached without modifying call sites.
 */
interface DiagnosticsSink {
    fun onRecord(entry: DiagnosticEntry)
}

/**
 * Zero-bloat offline-first crash & non-fatal diagnostics ring buffer:
 * - Chains cleanly onto the previous Thread.UncaughtExceptionHandler (never swallows fatal crashes)
 * - Persists fatal crashes and non-fatal vision/WebView errors atomically to `filesDir/diagnostics/crash_log.json`
 * - Captures recent navigation/action breadcrumbs for precise root-cause reproduction
 */
object CrashReporter {
    private const val TAG = "CrashReporter"
    private const val DIR_NAME = "diagnostics"
    private const val FILE_NAME = "crash_log.json"
    const val MAX_ENTRIES = 20
    const val MAX_BREADCRUMBS = 30

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var installed = false

    @Volatile
    private var previousHandler: Thread.UncaughtExceptionHandler? = null

    @Volatile
    private var externalSink: DiagnosticsSink? = null

    private val breadcrumbs = CopyOnWriteArrayList<String>()
    private val fileLock = Any()

    fun setExternalSink(sink: DiagnosticsSink?) {
        externalSink = sink
    }

    fun install(context: Context) {
        appContext = context.applicationContext
        if (installed) return
        synchronized(this) {
            if (installed) return
            installed = true
            previousHandler = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
                runCatching {
                    persistEntry(
                        DiagnosticEntry(
                            timestampMs = System.currentTimeMillis(),
                            level = "FATAL",
                            tag = "UncaughtException",
                            message = "${throwable.javaClass.simpleName}: ${throwable.message.orEmpty()}",
                            stackTrace = Log.getStackTraceString(throwable).take(6000),
                            threadName = thread.name,
                            deviceInfo = buildDeviceSummary()
                        )
                    )
                }
                previousHandler?.uncaughtException(thread, throwable)
            }
            recordBreadcrumb("App", "Started v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        }
    }

    fun recordBreadcrumb(tag: String, message: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        breadcrumbs.add("[$ts][$tag] ${message.take(160)}")
        while (breadcrumbs.size > MAX_BREADCRUMBS) {
            breadcrumbs.removeAt(0)
        }
    }

    fun recordNonFatal(tag: String, message: String, throwable: Throwable? = null) {
        val trace = throwable?.let { Log.getStackTraceString(it).take(3000) }.orEmpty()
        Log.e(tag, message, throwable)
        val entry = DiagnosticEntry(
            timestampMs = System.currentTimeMillis(),
            level = "NON_FATAL",
            tag = tag,
            message = message.take(500),
            stackTrace = trace,
            threadName = Thread.currentThread().name,
            deviceInfo = buildDeviceSummary()
        )
        runCatching { persistEntry(entry) }
        runCatching { externalSink?.onRecord(entry) }
    }

    fun readEntries(): List<DiagnosticEntry> {
        val file = logFile() ?: return emptyList()
        if (!file.exists()) return emptyList()
        return synchronized(fileLock) {
            runCatching {
                decodeEntriesJson(file.readText(Charsets.UTF_8))
            }.getOrDefault(emptyList())
        }
    }

    fun clearLogs() {
        val file = logFile() ?: return
        synchronized(fileLock) {
            runCatching { if (file.exists()) file.delete() }
        }
        breadcrumbs.clear()
    }

    fun exportReportText(): String {
        val entries = readEntries()
        val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US)
        return buildString {
            appendLine("=== 物理工作台 诊断报告 ===")
            appendLine("设备: ${buildDeviceSummary()}")
            appendLine("异常记录数: ${entries.size}")
            if (breadcrumbs.isNotEmpty()) {
                appendLine("\n--- 最近操作轨迹 ---")
                breadcrumbs.takeLast(15).forEach { appendLine(it) }
            }
            if (entries.isEmpty()) {
                appendLine("\n暂无崩溃或异常记录。")
            } else {
                entries.forEachIndexed { idx, e ->
                    appendLine("\n#${idx + 1} [${e.level}] ${fmt.format(Date(e.timestampMs))} (${e.threadName})")
                    appendLine("Tag: ${e.tag}")
                    appendLine("Msg: ${e.message}")
                    if (e.stackTrace.isNotBlank()) {
                        appendLine(e.stackTrace.take(1600))
                    }
                }
            }
        }
    }

    private fun persistEntry(entry: DiagnosticEntry) {
        val file = logFile() ?: return
        synchronized(fileLock) {
            val current = if (file.exists()) {
                runCatching { decodeEntriesJson(file.readText(Charsets.UTF_8)) }.getOrDefault(emptyList())
            } else {
                emptyList()
            }
            val next = appendWithCap(current, entry, MAX_ENTRIES)
            val tmp = File(file.parentFile, "$FILE_NAME.tmp")
            tmp.writeText(encodeEntriesJson(next), Charsets.UTF_8)
            if (file.exists()) file.delete()
            tmp.renameTo(file)
        }
        runCatching { externalSink?.onRecord(entry) }
    }

    private fun logFile(): File? {
        val ctx = appContext ?: return null
        val dir = File(ctx.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }
        return File(dir, FILE_NAME)
    }

    private fun buildDeviceSummary(): String = runCatching {
        "App=${BuildConfig.VERSION_NAME}(${BuildConfig.VERSION_CODE}) | " +
            "${Build.MANUFACTURER} ${Build.MODEL} | Android ${Build.VERSION.RELEASE}(SDK ${Build.VERSION.SDK_INT}) | " +
            "ABI=${Build.SUPPORTED_ABIS.firstOrNull().orEmpty()}"
    }.getOrDefault("unknown")

    /** Pure-Kotlin ring-buffer append helper (unit-testable on JVM). */
    fun appendWithCap(
        existing: List<DiagnosticEntry>,
        entry: DiagnosticEntry,
        cap: Int = MAX_ENTRIES
    ): List<DiagnosticEntry> = (listOf(entry) + existing).take(cap.coerceAtLeast(1))

    /** Pure-Kotlin JSON serializer (unit-testable on JVM). */
    fun encodeEntriesJson(entries: List<DiagnosticEntry>): String {
        val arr = JSONArray()
        for (e in entries) {
            arr.put(
                JSONObject()
                    .put("ts", e.timestampMs)
                    .put("level", e.level)
                    .put("tag", e.tag)
                    .put("msg", e.message)
                    .put("trace", e.stackTrace)
                    .put("thread", e.threadName)
                    .put("device", e.deviceInfo)
            )
        }
        return arr.toString()
    }

    /** Pure-Kotlin JSON parser (unit-testable on JVM). */
    fun decodeEntriesJson(raw: String): List<DiagnosticEntry> {
        val arr = JSONArray(raw)
        val out = ArrayList<DiagnosticEntry>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            out += DiagnosticEntry(
                timestampMs = o.optLong("ts", 0L),
                level = o.optString("level", "NON_FATAL"),
                tag = o.optString("tag", ""),
                message = o.optString("msg", ""),
                stackTrace = o.optString("trace", ""),
                threadName = o.optString("thread", ""),
                deviceInfo = o.optString("device", "")
            )
        }
        return out
    }
}
