package com.qingcheng.physics.domain.hardware

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Pure-Kotlin HSV color-space filter used by the exam sheet "擦除红蓝手写笔迹" tool.
 * Preserves black/dark-gray printed text and diagrams while detecting red/pink grading marks
 * and blue/cyan handwritten pen ink so students can reprint clean blank sheets offline.
 * Safe to unit-test directly on plain JVM (zero Android framework dependencies).
 */
object ScanInkFilter {

    /**
     * Returns true if an RGB pixel `(0..255)` looks like colored handwritten red/pink/orange
     * or blue/cyan/indigo pen ink rather than neutral black printed text or gray paper shadow.
     */
    fun isRedOrBlueInk(r: Int, g: Int, b: Int): Boolean {
        val maxC = max(r, max(g, b))
        val minC = min(r, min(g, b))
        val delta = maxC - minC

        // Reject dark/black printed ink and neutral white/gray paper shadows
        if (maxC < 45 || delta < 28) return false

        val sat = delta.toFloat() / maxC.toFloat()
        if (sat < 0.22f) return false

        val hue = when (maxC) {
            r -> ((g - b).toFloat() / delta.toFloat()).let { ((it % 6f) + 6f) % 6f } * 60f
            g -> (((b - r).toFloat() / delta.toFloat()) + 2f) * 60f
            else -> (((r - g).toFloat() / delta.toFloat()) + 4f) * 60f
        }

        // Red / pink / coral grading pen & highlighter: hue in [0..26] or [330..360]
        val isRedPen = (hue <= 26f || hue >= 330f) && sat >= 0.24f && (r - max(g, b)) >= 20
        // Blue / cyan / gel pen ink: hue in [175..268]
        val isBluePen = hue in 175f..268f && sat >= 0.22f && (b - min(r, g)) >= 22

        return isRedPen || isBluePen
    }

    /**
     * Fast chroma-aware paper check for optional faint purple/blue marker halos neighboring ink.
     */
    fun isFaintColoredHalo(r: Int, g: Int, b: Int): Boolean {
        val lum = (r * 30 + g * 59 + b * 11) / 100
        if (lum < 130) return false
        val maxC = max(r, max(g, b))
        val minC = min(r, min(g, b))
        val chroma = maxC - minC
        return chroma >= 22 && abs(r - b) >= 18 && max(r, b) > g + 14
    }
}
