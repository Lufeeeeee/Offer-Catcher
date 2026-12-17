package com.offercatcher.app.agents

/** 与网页端一致的可视化流式节奏：后端一次性返回文本，客户端按字符数逐帧揭示。 */
object StreamReveal {
    const val INTERVAL_MS = 20L

    fun nextChunkSize(remaining: Int): Int = when {
        remaining <= 0 -> 0
        remaining > 2000 -> 48
        remaining > 800 -> 24
        remaining > 300 -> 14
        remaining > 100 -> 8
        else -> 3
    }

    fun nextRevealedText(target: String, shownLength: Int): String {
        val shown = shownLength.coerceIn(0, target.length)
        val remaining = target.length - shown
        if (remaining <= 0) return target
        return target.substring(0, shown + minOf(remaining, nextChunkSize(remaining)))
    }

    fun estimateTotalMs(length: Int): Long {
        var remaining = length
        var frames = 0
        while (remaining > 0) {
            remaining -= nextChunkSize(remaining)
            frames++
        }
        return frames * INTERVAL_MS
    }
}
