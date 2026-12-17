// 展示和回流都从任务记录推导；不按文案猜测意图，也不按 Agent 名批量完成待办。
export function taskProgress(task) {
  const messages = task?.messages || []
  const last = messages.at(-1)
  if (!last) return '待开始'
  if (last.kind === 'router-error' || last.status === 'error') return '需要处理'
  if (last.payload?.needsInput) return '待补充材料'
  if (last.kind === 'coach-summary') return '已复盘'
  if (last.kind === 'question') return '待回答'
  if (last.kind === 'handoff') {
    if (last.payload?.status === 'returned') return '已完成'
    if (last.payload?.target === 'history-report' || last.payload?.target === 'classic-report') return '可看复盘'
    if (last.payload?.target === 'classic-interview') return '面试进行中'
    if (messages.at(-2)?.kind === 'question') return '待回答'
    return '待打开'
  }
  if (last.kind === 'resume-templates') return '待选模板'
  if (last.kind === 'document' || last.kind === 'file-change' || last.kind === 'resume-preview') return '简历已就绪'
  if (last.kind === 'job-match') return '已分析岗位'
  if (last.kind === 'recruiter-screen') return '已初筛'
  return last.role === 'user' ? '已发送' : '已有回复'
}

// 编辑或重新生成某条用户消息：截断它之后的所有回复，保留原消息 id 与简历版本绑定。
export function rewindTurn(task, userId, newText) {
  const index = task?.messages?.findIndex((m) => m.id === userId && m.role === 'user')
  if (index == null || index < 0) return null
  const original = task.messages[index]
  const text = typeof newText === 'string' && newText.trim() ? newText.trim() : original.text
  if (!text) return null
  const user = { ...original, text, status: 'pending' }
  return {
    task: { ...task, messages: [...task.messages.slice(0, index), user] },
    user,
    index,
  }
}

export function lastUserMessage(task) {
  const list = task?.messages || []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].role === 'user') return list[i]
  }
  return null
}

export function applyReturn(task, message, handoffId) {
  const messages = task.messages.map((m) => {
    if (m.id === message.id) return message
    if (handoffId && m.id === handoffId && m.kind === 'handoff' && ['document', 'coach-summary'].includes(message.kind)) {
      return { ...m, payload: { ...m.payload, status: 'returned' } }
    }
    return m
  })
  if (!messages.some((m) => m.id === message.id)) messages.push(message)
  const context = message.kind === 'document' && message.payload?.info
    ? { ...task.context, resumeInfo: message.payload.info, resumeFileName: message.payload.fileName, resumeSourceId: message.id, ...(message.payload.templateId ? { templateId: message.payload.templateId } : {}) }
    : task.context
  return { ...task, messages, context }
}

export function applyResumeIntake(task, { sourceId, messageId }, fileName, resumeInfo) {
  return {
    ...task,
    context: { ...task.context, resumeSourceId: sourceId, resumeFileName: fileName, resumeInfo },
    messages: messageId ? task.messages.map((message) =>
      message.id === messageId && message.kind === 'handoff'
        ? { ...message, payload: { ...message.payload, sourceId } }
        : message,
    ) : task.messages,
  }
}

// 刷新不自动重放网络请求；给中断的原消息一个可恢复的入口。
export function interruptedTurn(task) {
  const last = task.messages.at(-1)
  if (last?.role !== 'user' || last.status !== 'pending') return task
  return { ...task, messages: [...task.messages, {
    id: `${last.id}-interrupted`, createdAt: last.createdAt, role: 'assistant', kind: 'text', status: 'error',
    text: '页面关闭时这条请求还没有完成。你可以重试，不需要重新发送消息。', payload: { userMessageId: last.id },
  }] }
}

export function retryTurn(task, errorId) {
  const last = task?.messages.at(-1)
  if (!last || last.id !== errorId || !last.payload?.userMessageId) return null
  const user = task.messages.find((m) => m.id === last.payload.userMessageId && m.role === 'user')
  if (!user || (user.payload?.sourceId ?? null) !== (task.context?.resumeSourceId ?? null)) return null
  return user
}
