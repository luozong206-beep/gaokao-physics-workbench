package com.qingcheng.physics.domain.vision

import com.qingcheng.physics.domain.hardware.NormalizedPoint
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Pure-Kotlin vision post-processing shared by `:feature_vision` (OpenCV + ONNX Runtime)
 * and unit-tested directly on the JVM without requiring native Android `.so` binaries.
 */
object VisionMath {

    data class TextBox2D(
        val left: Float,
        val top: Float,
        val right: Float,
        val bottom: Float,
        val score: Float = 1f
    ) {
        val width: Float get() = right - left
        val height: Float get() = bottom - top
        val centerY: Float get() = (top + bottom) * 0.5f
    }

    /**
     * Builds the exact PaddleOCR PP-OCRv4 character lookup table for `CTCLabelDecode`:
     * `idx 0` is CTC blank (skipped by decoder), `1..lines.size` map to `ppocr_keys.txt`,
     * and the final slot (`lines.size + 1`) maps to the space token `" "`.
     */
    fun buildPpocrDict(rawLines: List<String>): List<String> {
        val cleaned = rawLines
            .map { it.trimEnd('\r', '\n') }
            .toMutableList()
        if (cleaned.isNotEmpty()) {
            cleaned.add(" ")
        }
        return cleaned
    }

    /**
     * Greedy CTC sequence decoder matching `RapidOCR` `CTCLabelDecode`:
     * skips index `0` (CTC blank) and collapses consecutive duplicate non-blank indices.
     */
    fun decodeCtcGreedy(
        timeSteps: Array<FloatArray>,
        dict: List<String>,
        minStepProb: Float = 0.0f
    ): Pair<String, Float> {
        if (timeSteps.isEmpty() || dict.isEmpty()) return "" to 0f
        val sb = StringBuilder()
        var lastIdx = -1
        var confSum = 0f
        var confCount = 0

        for (probs in timeSteps) {
            if (probs.isEmpty()) continue
            var bestIdx = 0
            var bestVal = Float.NEGATIVE_INFINITY
            for (i in probs.indices) {
                if (probs[i] > bestVal) {
                    bestVal = probs[i]
                    bestIdx = i
                }
            }
            if (bestIdx > 0 && bestIdx != lastIdx && bestIdx - 1 < dict.size && bestVal >= minStepProb) {
                sb.append(dict[bestIdx - 1])
                confSum += bestVal
                confCount++
            }
            lastIdx = bestIdx
        }
        val avgConf = if (confCount > 0) confSum / confCount else 0f
        return sb.toString().trim() to avgConf
    }

    /**
     * Fallback / pure-JVM centroid extraction from `[4][H][W]` corner probability heatmaps
     * (`DocAligner` channels: `0=TL, 1=TR, 2=BR, 3=BL`). Returns null if the resulting quad
     * is degenerate or covers < 4% of the normalized frame.
     */
    fun decodeHeatmapCentroids(
        heatmaps: Array<Array<FloatArray>>,
        threshold: Float = 0.3f
    ): List<NormalizedPoint>? {
        if (heatmaps.size < 4) return null
        val points = ArrayList<NormalizedPoint>(4)

        for (ch in 0 until 4) {
            val map = heatmaps[ch]
            val h = map.size
            if (h <= 0) return null
            val w = map[0].size
            if (w <= 0) return null

            var weightSum = 0.0
            var wx = 0.0
            var wy = 0.0
            var bestProb = -1f
            var bestX = 0
            var bestY = 0

            for (y in 0 until h) {
                val row = map[y]
                for (x in 0 until w) {
                    val p = row[x]
                    if (p > bestProb) {
                        bestProb = p
                        bestX = x
                        bestY = y
                    }
                    if (p >= threshold) {
                        val wt = p.toDouble()
                        weightSum += wt
                        wx += x * wt
                        wy += y * wt
                    }
                }
            }

            if (bestProb < 0.15f) return null
            val cx = if (weightSum > 0.0) (wx / weightSum + 0.5) / w else (bestX + 0.5) / w
            val cy = if (weightSum > 0.0) (wy / weightSum + 0.5) / h else (bestY + 0.5) / h
            points += NormalizedPoint(
                cx.toFloat().coerceIn(0.01f, 0.99f),
                cy.toFloat().coerceIn(0.01f, 0.99f)
            )
        }
        return validateQuad(points)
    }

    /** Ensures 4 corners form a non-degenerate document quad covering >= 4% frame area. */
    fun validateQuad(points: List<NormalizedPoint>): List<NormalizedPoint>? {
        if (points.size != 4) return null
        // Shoelace area on normalized [0,1]^2 coordinates
        var area2 = 0f
        for (i in 0 until 4) {
            val a = points[i]
            val b = points[(i + 1) % 4]
            area2 += a.x * b.y - b.x * a.y
        }
        val area = abs(area2) * 0.5f
        if (area < 0.04f) return null
        return points
    }

    /**
     * DBNet unclip expansion helper for axis/rotated bounding boxes:
     * `offset = (w * h * unclipRatio) / (2 * (w + h))`
     */
    fun unclipExpandSize(width: Float, height: Float, unclipRatio: Float = 1.6f): Pair<Float, Float> {
        if (width <= 0f || height <= 0f) return 0f to 0f
        val area = width * height
        val perim = 2f * (width + height)
        val distance = area * unclipRatio / perim
        return (width + 2f * distance) to (height + 2f * distance)
    }

    /**
     * Groups detected DBNet text boxes into visual reading lines (`top -> bottom`),
     * sorting left-to-right within each line. Matches RapidOCR `sorted_boxes`.
     */
    fun sortReadingOrder(boxes: List<TextBox2D>, lineSnapRatio: Float = 0.55f): List<List<TextBox2D>> {
        if (boxes.isEmpty()) return emptyList()
        val ySorted = boxes.sortedWith(compareBy<TextBox2D> { it.centerY }.thenBy { it.left })
        val lines = mutableListOf<MutableList<TextBox2D>>()
        var lineAnchorY = ySorted.first().centerY
        var lineHeight = max(8f, ySorted.first().height)

        for (box in ySorted) {
            val tol = max(10f, min(lineHeight, box.height) * lineSnapRatio)
            if (lines.isEmpty() || abs(box.centerY - lineAnchorY) > tol) {
                lines += mutableListOf(box)
                lineAnchorY = box.centerY
                lineHeight = max(8f, box.height)
            } else {
                val cur = lines.last()
                cur += box
                lineAnchorY = cur.map { it.centerY }.average().toFloat()
            }
        }
        return lines.map { row -> row.sortedBy { it.left } }
    }
}
