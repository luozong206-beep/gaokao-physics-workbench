package com.qingcheng.physics.ui.components

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.util.ArrayDeque

/**
 * Shared pre-warmed WebView pool + height LRU cache for KaTeX/SVG `MathFormulaView`.
 * Registers the JavascriptInterface once before initial page load so pooled instances
 * reuse Chromium contexts cleanly with zero IPC churn and zero height reflow jumps.
 */
class FormulaWebViewPool(context: Context) {
    private val appContext = context.applicationContext
    private val assetLoader = createPhysicsAssetLoader(appContext)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pool = ArrayDeque<PooledWebView>(MAX_POOL_SIZE)

    val heightCache = LruCache<String, Int>(512)

    @Volatile
    private var prewarmScheduled = false

    fun scheduleIdlePrewarm(targetCount: Int = 4) {
        if (prewarmScheduled) return
        prewarmScheduled = true
        mainHandler.post {
            Looper.myQueue().addIdleHandler {
                if (pool.size < targetCount && pool.size < MAX_POOL_SIZE) {
                    pool.addLast(createLoadedWebView())
                }
                pool.size < targetCount && pool.size < MAX_POOL_SIZE
            }
        }
    }

    fun acquire(): PooledWebView {
        if (pool.isNotEmpty()) {
            val item = pool.removeFirst()
            item.webView.onResume()
            return item
        }
        return createLoadedWebView()
    }

    fun release(item: PooledWebView) {
        item.expectedId = ""
        item.activeCallback = null
        item.pendingPayload = null
        val wv = item.webView
        (wv.parent as? ViewGroup)?.removeView(wv)
        if (item.loaded) {
            wv.evaluateJavascript("window.clearFormulaPayload && window.clearFormulaPayload();", null)
        }
        wv.onPause()
        if (pool.size < MAX_POOL_SIZE) {
            pool.addLast(item)
        } else {
            wv.removeJavascriptInterface("PhysFormulaHost")
            wv.stopLoading()
            wv.destroy()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createLoadedWebView(): PooledWebView {
        val wv = WebView(appContext)
        val holder = PooledWebView(wv)
        wv.apply {
            setBackgroundColor(Color.TRANSPARENT)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                textZoom = 100
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
            addOnLayoutChangeListener { view, left, _, right, _, oldLeft, _, oldRight, _ ->
                val newW = right - left
                val oldW = oldRight - oldLeft
                if (holder.loaded && newW > 0 && newW != oldW) {
                    (view as? WebView)?.evaluateJavascript(
                        "window.remeasureFormulaHeight && window.remeasureFormulaHeight();",
                        null
                    )
                }
            }
            addJavascriptInterface(holder.jsBridge, "PhysFormulaHost")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    return assetLoader.shouldInterceptRequest(uri)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    holder.loaded = true
                    val payload = holder.pendingPayload
                    if (payload != null) {
                        holder.pendingPayload = null
                        view?.evaluateJavascript(
                            "window.renderFormulaPayload(${JSONObject.quote(payload)});",
                            null
                        )
                    }
                }
            }
            loadUrl("https://appassets.androidplatform.net/assets/physics-stage/formula-host.html")
        }
        return holder
    }

    class PooledWebView(val webView: WebView) {
        @Volatile var loaded: Boolean = false
        @Volatile var pendingPayload: String? = null
        @Volatile var expectedId: String = ""
        @Volatile var activeCallback: ((Int) -> Unit)? = null

        private val main = Handler(Looper.getMainLooper())

        val jsBridge: Any = object {
            @JavascriptInterface
            fun onHeightChanged(cbId: String, heightCssPx: Int) {
                if (cbId != expectedId || heightCssPx <= 0) return
                main.post { activeCallback?.invoke(heightCssPx) }
            }
        }

        fun bindBridge(id: String, onHeightPx: (Int) -> Unit) {
            expectedId = id
            activeCallback = onHeightPx
        }

        fun render(payloadJson: String, horizontalScroll: Boolean) {
            webView.isHorizontalScrollBarEnabled = horizontalScroll
            if (loaded) {
                pendingPayload = null
                webView.evaluateJavascript(
                    "window.renderFormulaPayload(${JSONObject.quote(payloadJson)});",
                    null
                )
            } else {
                pendingPayload = payloadJson
            }
        }
    }

    companion object {
        private const val MAX_POOL_SIZE = 8
    }
}
