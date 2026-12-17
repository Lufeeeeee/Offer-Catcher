// 思考过程状态更新：纯函数，便于单测且避免把非数组参数误传给 filter。
export function setThinkingStage(prev, id, phase, title, lines, status = 'running') {
  const safeLines = Array.isArray(lines) ? lines.filter(Boolean) : []
  return { ...prev, [id]: { phase, title, lines: safeLines, status } }
}

export function markThinkingWriting(prev, id) {
  const current = prev?.[id]
  if (!current || current.status === 'writing') return prev
  return { ...prev, [id]: { ...current, status: 'writing' } }
}

export function clearThinkingStage(prev, id) {
  if (!prev?.[id]) return prev
  const next = { ...prev }
  delete next[id]
  return next
}
