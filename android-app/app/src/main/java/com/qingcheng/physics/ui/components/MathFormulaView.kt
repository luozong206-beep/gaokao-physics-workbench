package com.qingcheng.physics.ui.components

import android.content.Context
import android.view.ViewGroup
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import com.qingcheng.physics.PhysicsApp
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import org.json.JSONObject
import java.util.UUID

/**
 * Creates a WebViewAssetLoader mapping both `/assets/assets/` (for `../assets/katex` references)
 * and `/assets/` cleanly onto Android's bundled `assets/` directory with zero duplication.
 */
fun createPhysicsAssetLoader(context: Context): WebViewAssetLoader {
    val handler = WebViewAssetLoader.AssetsPathHandler(context.applicationContext)
    return WebViewAssetLoader.Builder()
        .addPathHandler("/assets/assets/", handler)
        .addPathHandler("/assets/", handler)
        .build()
}

/**
 * Hybrid Paper & Ink Formula Renderer:
 * 1. Fast Path: Plain text, Unicode formulas, and simple linear LaTeX render directly via native
 *    Compose `Text` + `NativeMathFormatter` (0 WebView, 120Hz hardware acceleration).
 * 2. Rich Path: Complex 2D LaTeX/Markdown/SVG uses shared pre-warmed `FormulaWebViewPool` + LRU
 *    height cache. Raw `<svg` strings are auto-routed to `"svg"` mode defensively.
 */
@Composable
fun MathFormulaView(
    text: String,
    mode: String = "math", // "math" | "eq" | "md" | "svg"
    fontSizePx: Int = 14,
    modifier: Modifier = Modifier
) {
    val trimmed = remember(text) { text.trim() }
    if (trimmed.isEmpty()) return

    val paper = LocalPaperColors.current
    val resolvedMode = remember(trimmed, mode) { MathContentClassifier.effectiveMode(trimmed, mode) }

    if (MathContentClassifier.canRenderNatively(trimmed, resolvedMode)) {
        val formatted = remember(trimmed, resolvedMode) {
            NativeMathFormatter.format(trimmed, isEquation = resolvedMode == "eq")
        }
        val textStyle = if (resolvedMode == "eq") {
            MaterialTheme.typography.bodyLarge.copy(
                fontFamily = FontFamily.Serif,
                fontSize = (fontSizePx + 2).sp,
                lineHeight = ((fontSizePx + 2) * 1.45f).sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 0.3.sp,
                textAlign = TextAlign.Center,
                color = paper.inkPrimary
            )
        } else {
            MaterialTheme.typography.bodyMedium.copy(
                fontSize = fontSizePx.sp,
                lineHeight = (fontSizePx * 1.48f).sp,
                color = paper.inkPrimary
            )
        }
        Text(
            text = formatted,
            style = textStyle,
            modifier = modifier.fillMaxWidth()
        )
        return
    }

    val ctx = LocalContext.current
    val pool = remember(ctx) {
        (ctx.applicationContext as? PhysicsApp)?.container?.formulaPool
            ?: FormulaWebViewPool(ctx)
    }

    val instanceId = remember { UUID.randomUUID().toString() }
    val cacheKey = remember(trimmed, resolvedMode, paper.isDark, fontSizePx) {
        MathContentClassifier.heightCacheKey(trimmed, resolvedMode, paper.isDark, fontSizePx)
    }
    var cssHeightDp by remember(cacheKey) {
        mutableIntStateOf(
            pool.heightCache.get(cacheKey) ?: if (resolvedMode == "svg") 160 else 28
        )
    }

    val payloadJson = remember(trimmed, resolvedMode, paper.isDark, fontSizePx, instanceId) {
        JSONObject()
            .put("id", instanceId)
            .put("mode", resolvedMode)
            .put("text", if (resolvedMode == "svg") "" else trimmed)
            .put("svg", if (resolvedMode == "svg") trimmed else "")
            .put("dark", paper.isDark)
            .put("fontSizePx", fontSizePx)
            .toString()
    }

    val pooledItem = remember { pool.acquire() }
    var lastRenderedPayload by remember { mutableStateOf("") }

    DisposableEffect(pooledItem) {
        onDispose {
            lastRenderedPayload = ""
            pool.release(pooledItem)
        }
    }

    AndroidView(
        modifier = modifier
            .fillMaxWidth()
            .height((cssHeightDp + 8).dp),
        factory = {
            (pooledItem.webView.parent as? ViewGroup)?.removeView(pooledItem.webView)
            pooledItem.bindBridge(instanceId) { h ->
                val clamped = h.coerceIn(20, 2400)
                pool.heightCache.put(cacheKey, clamped)
                if (clamped != cssHeightDp) {
                    cssHeightDp = clamped
                }
            }
            lastRenderedPayload = payloadJson
            pooledItem.render(payloadJson, horizontalScroll = resolvedMode == "md")
            pooledItem.webView
        },
        update = {
            pooledItem.bindBridge(instanceId) { h ->
                val clamped = h.coerceIn(20, 2400)
                pool.heightCache.put(cacheKey, clamped)
                if (clamped != cssHeightDp) {
                    cssHeightDp = clamped
                }
            }
            if (lastRenderedPayload != payloadJson) {
                lastRenderedPayload = payloadJson
                pooledItem.render(payloadJson, horizontalScroll = resolvedMode == "md")
            }
        }
    )
}
