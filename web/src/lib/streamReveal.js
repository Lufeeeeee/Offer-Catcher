// 可视化流式输出工具：把一次性返回的文本按节奏逐段展示，并支持中止等待。
export const REVEAL_INTERVAL_MS = 20

export function nextChunkSize(remaining) {
  if (!Number.isFinite(remaining) || remaining <= 0) return 0
  if (remaining > 2000) return 48
  if (remaining > 800) return 24
  if (remaining > 300) return 14
  if (remaining > 100) return 8
  return 3
}

// 返回下一帧应显示的文本：已显示部分 + 本帧新增字符。
export function nextRevealedText(target, shownLength) {
  const text = typeof target === 'string' ? target : ''
  const shown = Math.max(0, Math.min(text.length, Number.isFinite(shownLength) ? shownLength : 0))
  const remaining = text.length - shown
  if (remaining <= 0) return text
  return text.slice(0, shown + Math.min(remaining, nextChunkSize(remaining)))
}

// 可中止的等待：停止生成时立即结束，不阻塞后续清理。
export function abortableSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return }
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', done)
      resolve()
    }
    const timer = setTimeout(done, Math.max(0, ms))
    signal?.addEventListener?.('abort', done, { once: true })
  })
}
