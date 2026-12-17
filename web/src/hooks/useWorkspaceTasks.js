import { useEffect, useRef, useState } from 'react'
import { getAgent, getSkill } from '../lib/agents/registry.js'
import { applyResumeIntake, applyReturn, interruptedTurn, lastUserMessage, retryTurn, rewindTurn } from '../lib/agents/workspaceFlow.js'
import { deleteWorkspaceTask, readWorkspaceTasks, setActiveTaskId, upsertWorkspaceTask } from '../lib/agents/taskStore.js'
import { basicReply } from '../lib/agents/basicAdapter.js'
import { qaReply, qaCode, qaCareer, qaSummarize } from '../lib/agents/qaAdapter.js'
import { resolveAgentSelection, routeMessage } from '../lib/agents/router.js'
import { resumeAnalyze, resumeModify, resumeFromInterview, resumeQualityCheck, resumeFormat, resumeIntro, resumeVersionDiff, editableInfo } from '../lib/agents/resumeAdapter.js'
import { interviewerDeepFollowUp, interviewerHint, interviewerQuickQuestion, interviewerEvaluate, interviewerPressure, interviewerPlan } from '../lib/agents/interviewerAdapter.js'
import { coachAdvice, coachReview, coachStar, coachWeakness, coachTrend } from '../lib/agents/coachAdapter.js'
import { jobMatch, recruiterScreen, prepareApplication, jobParseJd, jobGap, jobGreeting } from '../lib/agents/jobAdapter.js'
import { readResumeFile } from '../lib/readResumeFile.js'
import { buildResumeText, isResumeIntakeMessage, RESUME_INTAKE_LIMIT } from '../lib/resumeAgent.js'
import { parseResume } from '../lib/resumeParse.js'
import { readAgentMemory, rememberPreferences, rememberResumeInfo } from '../lib/agentMemory.js'
import { checkResumeQuality, qualityNotes } from '../lib/resumeQuality.js'
import { getResumeVersion, saveResumeVersion } from '../lib/resumeVersions.js'
import { AUTO_MODE, agentDisplayName, defaultAttachmentPrompt, isForcedAgent, modeTitle, normalizeMode } from '../lib/workspaceModes.js'

const execute = {
  basicReply, qaReply, qaCode, qaCareer, qaSummarize,
  resumeAnalyze, resumeModify, resumeFromInterview, resumeQualityCheck, resumeFormat, resumeIntro, resumeVersionDiff,
  interviewerQuickQuestion, interviewerHint, interviewerDeepFollowUp, interviewerEvaluate, interviewerPressure, interviewerPlan,
  coachReview, coachAdvice, coachStar, coachWeakness, coachTrend,
  jobMatch, recruiterScreen, prepareApplication, jobParseJd, jobGap, jobGreeting,
}
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
const stamp = (message) => ({ id: uid(), createdAt: Date.now(), ...message })
const blank = (id, title = '新建对话', mode = null) => ({
  id, title, createdAt: Date.now(), updatedAt: Date.now(),
  context: normalizeMode(mode) ? { mode: normalizeMode(mode) } : {},
  messages: [],
})
const step = (key, label, status = 'running') => ({ key, label, status })

export default function useWorkspaceTasks(iv) {
  const [initial] = useState(readWorkspaceTasks)
  const [tasks, setTasks] = useState(() => initial.tasks.map(interruptedTurn))
  const [activeId, setActive] = useState(() => initial.activeTaskId || initial.tasks[0]?.id || uid())
  const [workflows, setWorkflows] = useState({})
  const [storageNotice, setStorageNotice] = useState('')
  const tasksRef = useRef(tasks)
  const active = useRef(activeId)
  const runs = useRef(new Map())
  const sources = useRef(new Map()) // 正文在内存；不把 PDF 或密钥另存进聊天历史。
  const live = useRef(iv)
  live.current = iv
  useEffect(() => () => {
    for (const run of runs.current.values()) { try { run.controller?.abort() } catch { /* ignore */ } }
    runs.current.clear()
  }, [])

  const taskById = (id) => tasksRef.current.find((t) => t.id === id)
  const persist = (task) => {
    const saved = upsertWorkspaceTask(task)
    const next = saved.ok ? saved.tasks.map((t) => runs.current.has(t.id) ? t : interruptedTurn(t)) : [task, ...tasksRef.current.filter((t) => t.id !== task.id)]
    setStorageNotice(saved.ok ? '' : '本机未能保存这次更新；当前页仍可使用，刷新可能丢失。')
    tasksRef.current = next
    setTasks(next)
    return next.find((t) => t.id === task.id) || task
  }
  const mutate = (id, fn) => {
    const task = taskById(id)
    return task && persist({ ...fn(task), updatedAt: Date.now() })
  }
  const select = (id) => { active.current = id; setActive(id); setActiveTaskId(id) }
  const ensure = (title = '新建对话', mode = null) => {
    if (taskById(active.current)) return taskById(active.current)
    const task = persist(blank(active.current, title, mode))
    setActiveTaskId(task.id)
    return task
  }
  const create = (title = '新建对话', context = {}) => {
    const task = persist({ ...blank(uid(), title, context?.mode || null), context })
    select(task.id)
    return task
  }
  // 新建对话：当前会话还是空白时直接复用并切换模式，避免历史里堆积空任务。
  const newConversation = (mode = null) => {
    const current = taskById(active.current)
    const nextMode = normalizeMode(mode)
    if (current && current.messages.length === 0) {
      const updated = mutate(current.id, (task) => ({
        ...task,
        title: '新建对话',
        context: { ...task.context, mode: nextMode || undefined },
      }))
      return updated
    }
    return create('新建对话', nextMode ? { mode: nextMode } : {})
  }
  const setMode = (id, mode) => {
    const nextMode = normalizeMode(mode)
    mutate(id, (task) => ({ ...task, context: { ...task.context, mode: nextMode || undefined } }))
  }
  const remove = (id) => {
    runs.current.delete(id)
    sources.current.delete(id)
    setWorkflows((old) => { const next = { ...old }; delete next[id]; return next })
    deleteWorkspaceTask(id)
    tasksRef.current = tasksRef.current.filter((t) => t.id !== id)
    setTasks(tasksRef.current)
    if (active.current === id) select(tasksRef.current[0]?.id || uid())
  }
  const updateTitle = (id, title) => {
    const next = String(title || '').trim().slice(0, 60)
    if (!next) return
    mutate(id, (task) => ({ ...task, title: next }))
  }
  const togglePin = (id) => {
    mutate(id, (task) => ({ ...task, pinned: !task.pinned }))
  }

  function materialFor(task) {
    if (!task) return null
    const session = live.current
    const cached = sources.current.get(task.id)
    if (cached && cached.sourceId === task.context.resumeSourceId) return cached
    if (session.workspaceLink?.taskId === task.id && session.summary && (!task.context.resumeSourceId || task.context.resumeSourceId === session.workspaceLink.sourceId)) {
      return { summary: session.summary, origin: session.resumeOrigin, fileName: session.fileName, sourceId: session.workspaceLink.sourceId }
    }
    if (task.context.resumeInfo) {
      const material = { summary: parseResume(buildResumeText(task.context.resumeInfo)), origin: { info: task.context.resumeInfo }, fileName: task.context.resumeFileName || '任务中的简历', sourceId: task.context.resumeSourceId }
      sources.current.set(task.id, material)
      return material
    }
    return null
  }

  // 完整面试中载入或修改的简历只回到启动它的任务。
  const handledIntake = useRef(null)
  useEffect(() => {
    const link = iv.workspaceLink
    const task = taskById(link?.taskId)
    if (!task || !link.sourceId || link.sourceId !== iv.intakeSourceId || handledIntake.current === link.sourceId || !iv.summary) return
    handledIntake.current = link.sourceId
    sources.current.set(task.id, { sourceId: link.sourceId, summary: iv.summary, fileName: iv.fileName, origin: iv.resumeOrigin })
    if (task.context.resumeSourceId !== link.sourceId) mutate(task.id, (t) => applyResumeIntake(t, link, iv.fileName, iv.resumeOrigin?.info))
    if (iv.resumeOrigin?.info) rememberResumeInfo(iv.resumeOrigin.info)
    if (iv.resumeOrigin?.templateId) rememberPreferences({ templateId: iv.resumeOrigin.templateId })
  }, [iv.intakeSourceId, iv.workspaceLink?.taskId, iv.workspaceLink?.sourceId, iv.workspaceLink?.messageId, iv.summary, iv.fileName, iv.resumeOrigin])

  function appendReturn(event, link) {
    const id = link?.taskId
    if (!id || !taskById(id)) return // 任务已删除或旧会话无归属时不向当前会话投递。
    let payload = event.payload
    if (event.kind === 'document' && payload?.info) {
      rememberResumeInfo(payload.info)
      if (payload.templateId) rememberPreferences({ templateId: payload.templateId })
      const saved = saveResumeVersion(id, { info: payload.info, templateId: payload.templateId, note: '简历 Agent 导出' })
      if (saved) payload = { ...payload, version: saved.version, versionId: saved.id, previousVersionId: saved.previousVersionId }
    }
    const message = stamp({ ...event, ...(payload ? { payload } : {}), role: event.kind === 'context' ? 'system' : 'assistant', status: 'done' })
    mutate(id, (task) => applyReturn(task, message, link.messageId))
  }

  const send = async (text, { selection, attachment, errorId, onAccepted, replayOf, mode } = {}) => {
    let task = ensure(modeTitle(mode), mode)
    const id = task.id
    if (runs.current.has(id)) return
    let typed = String(text || '').trim()
    let chosen = selection
    let replay = null
    if (replayOf) {
      replay = rewindTurn(task, replayOf, typed || undefined)
      if (!replay) return
      typed = replay.user.text
      chosen = replay.user.payload?.selection || selection
      task = persist(replay.task)
    }
    if (!typed && !attachment && !errorId && !replay) return
    const retried = errorId ? retryTurn(task, errorId) : null
    if (errorId && !retried) return
    const requestedMode = mode ?? replay?.user.payload?.mode ?? retried?.payload?.mode ?? task.context?.mode
    const normalizedMode = normalizeMode(requestedMode)
    // 统一模式（首页自动调度 / AI 问答）不固定 Agent，由调度器识别意图后分派。
    const forcedMode = isForcedAgent(normalizedMode) ? normalizedMode : null
    if (attachment && !typed && !replay && !retried) typed = defaultAttachmentPrompt(normalizedMode)
    const message = replay?.user.text ?? retried?.text ?? typed
    if (replay) chosen = replay.user.payload?.selection || chosen
    else if (retried) chosen = retried?.payload?.selection || chosen
    const token = uid()
    const controller = new AbortController()
    runs.current.set(id, { token, controller })
    const current = () => runs.current.get(id)?.token === token && !!taskById(id)
    let steps = []
    const update = (key, label, status = 'running') => {
      if (!current()) return
      const item = step(key, label, status)
      steps = steps.some((s) => s.key === key) ? steps.map((s) => s.key === key ? item : s) : [...steps, item]
      setWorkflows((prev) => ({ ...prev, [id]: { steps } }))
    }
    let material = materialFor(task)
    let sourceAtStart = task.context.resumeSourceId
    const stillSameSource = () => {
      if (taskById(id)?.context.resumeSourceId === sourceAtStart) return true
      publish([{ role: 'system', kind: 'context', text: '任务已换用其他简历。这条旧请求已停止，新材料没有被修改。' }])
      const last = steps.at(-1)
      if (last) update(last.key, last.label, 'skipped')
      return false
    }
    const userId = replay?.user.id || retried?.id || uid()
    let agentId
    let streamId = null
    const publish = (messages, contextPatch = {}) => mutate(id, (t) => ({
      ...t,
      context: { ...t.context, ...contextPatch },
      messages: [
        ...t.messages.map((m) => m.id === userId && m.status === 'pending' ? { ...m, status: 'done' } : m),
        ...messages.map((m) => stamp(m.kind === 'handoff' && sourceAtStart ? { ...m, payload: { ...m.payload, sourceId: sourceAtStart } } : m)),
      ],
    }))
    const onDelta = (partial) => {
      if (!current() || !partial) return
      if (!streamId) {
        streamId = uid()
        publish([{ id: streamId, role: 'assistant', kind: 'text', agentId: agentId || 'basic', text: partial }])
      } else {
        mutate(id, (t) => ({ ...t, messages: t.messages.map((m) => m.id === streamId ? { ...m, text: partial } : m) }))
      }
    }
    const clearStream = () => {
      if (!streamId) return
      const currentStream = streamId
      streamId = null
      mutate(id, (t) => ({ ...t, messages: t.messages.filter((m) => m.id !== currentStream) }))
    }
    const session = live.current
    let recent = task.messages
    try {
      if (retried?.payload?.sourceId && !material) {
        publish([{ role: 'system', kind: 'context', text: '这条请求所用的简历正文已不在当前会话。请重新添加简历文件，再发起请求。' }])
        return
      }
      if (retried) {
        // 延续原请求所处的任务状态，不把错误卡和重试消息作为上下文。
        recent = recent.slice(0, recent.findIndex((m) => m.id === userId))
        mutate(id, (t) => ({ ...t, messages: t.messages.filter((m) => m.id !== errorId).map((m) => m.id === userId ? { ...m, status: 'pending' } : m) }))
      } else if (replay) {
        recent = replay.task.messages.slice(0, -1)
      }
      if (attachment) {
        update('upload', '读取附件')
        let summary
        try { summary = await readResumeFile(attachment) } catch (err) {
          if (!current()) return
          update('upload', '读取附件', 'error')
          publish([{ role: 'system', kind: 'context', status: 'error', text: `未能读取「${attachment.name}」：${err.message || '请选择其他文件。'}` }])
          return // 不清输入和附件；可直接替换重试。
        }
        if (!current() || !stillSameSource()) return
        material = { summary, fileName: attachment.name, sourceId: userId }
        sourceAtStart = userId
        sources.current.set(id, material)
        const fileMeta = { name: attachment.name, type: attachment.type || '', size: attachment.size || 0 }
        task = mutate(id, (t) => ({
          ...t,
          context: {
            ...t.context,
            resumeFileName: attachment.name,
            resumeSourceId: userId,
            resumeInfo: undefined,
            attachments: [...(t.context.attachments || []).filter((item) => item.name !== attachment.name), fileMeta].slice(-6),
          },
        }))
        const ivNow = live.current
        if (forcedMode === 'resume' || forcedMode === 'interviewer') {
          if (active.current === id && (ivNow.stage === 'upload' || (ivNow.stage === 'configure' && ivNow.workspaceLink?.taskId === id))) ivNow.prepareWorkspaceFlow(material, { taskId: id, sourceId: userId })
        }
        update('upload', '读取附件', 'done')
      }
      if (!retried && !replay) {
        const user = stamp({
          id: userId, role: 'user', kind: 'text', text: message,
          status: message || chosen ? 'pending' : 'done',
          ...(chosen ? { agentId: chosen.agentId } : {}),
          payload: {
            ...(attachment ? { fileName: attachment.name } : {}),
            ...(chosen ? { selection: chosen } : {}),
            ...(normalizedMode ? { mode: normalizedMode } : {}),
            sourceId: material?.sourceId,
          },
        })
        task = mutate(id, (t) => ({
          ...t,
          title: !t.messages.some((m) => m.role === 'user') ? String(message || attachment?.name || '新建对话').trim().slice(0, 30) : t.title,
          messages: [...t.messages, user],
        }))
      }
      onAccepted?.()
      if (!message && !chosen && !(forcedMode && attachment)) return
      const samePractice = session.workspaceLink?.taskId === id && session.workspaceLink.sourceId === material?.sourceId
      const rounds = samePractice ? session.roundsRef.current : []
      const currentQuestion = samePractice ? session.messages.filter((m) => m.role === 'ai').at(-1)?.text : undefined
      const lastQuestion = recent.filter((m) => m.kind === 'question').at(-1)
      const currentPracticeId = samePractice && session.stage === 'report' && session.history.some((entry) => entry.id === session.practiceId) ? session.practiceId : undefined
      const context = {
        hasNewResume: !!(attachment || retried?.payload?.fileName),
        hasQuestion: lastQuestion ? lastQuestion.payload?.resumeSourceId === material?.sourceId : !!(rounds.at(-1)?.q || currentQuestion),
        latestPracticeId: session.history[0]?.id,
        currentPracticeId,
      }
      const router = getAgent('router')
      if (!chosen && !forcedMode) update(router.id, agentDisplayName(router.id))
      let route
      if (!chosen && forcedMode) {
        const picked = resolveAgentSelection(forcedMode, message || '', context)
        route = picked ? { ok: true, agentId: picked.agentId, skillId: picked.skillId, mode: getSkill(picked.agentId, picked.skillId).mode, reason: `指定${modeTitle(forcedMode)}`, args: {}, skill: getSkill(picked.agentId, picked.skillId) } : null
      } else {
        route = await routeMessage({ message, selection: chosen, context, aiSettings: session.effectiveSettings, unified: !forcedMode })
      }
      if (!current() || !stillSameSource()) return
      if (!route) {
        publish([{ role: 'assistant', kind: 'text', agentId: router.id, status: 'error', text: '指定的技能不可用，请重新选择。' }])
        return
      }
      if (!chosen && !forcedMode) update(router.id, agentDisplayName(router.id), 'done')
      agentId = route.agentId
      const label = getAgent(agentId).name
      update(agentId, label)
      if (route.mode === 'handoff') {
        const { skill } = route
        const intakeMessageId = skill.id === 'resume.generate' && message.length <= RESUME_INTAKE_LIMIT && isResumeIntakeMessage(message) ? userId : undefined
        publish([{ role: 'assistant', kind: 'handoff', agentId, payload: { target: skill.target, agentId, skillId: skill.id, label: skill.label, description: skill.description, args: { ...route.args, ...(skill.initialPhase ? { initialPhase: skill.initialPhase } : {}) }, status: 'pending', ...(intakeMessageId ? { intakeMessageId } : {}) } }])
      } else {
        if (route.skillId === 'resume.fromInterview') update('coach', getAgent('coach').name)
        const memory = readAgentMemory()
        const saveVersion = (info, meta = {}) => saveResumeVersion(id, {
          info,
          templateId: meta.templateId || taskById(id)?.context?.templateId || null,
          changedFields: meta.changedFields,
          note: meta.note,
        })
        const ctx = {
          task: taskById(id), taskScoped: true, message, args: route.args, aiSettings: session.effectiveSettings,
          summary: material?.summary, resumeFileName: material?.fileName, resumeSourceId: material?.sourceId, resumeOrigin: material?.origin,
          stage: samePractice ? session.stage : material ? 'configure' : 'upload', lockedSettings: samePractice ? session.lockedSettings : null,
          rounds, currentQuestion, memory, updateStep: update, onDelta, signal: controller.signal, saveVersion,
        }
        const result = await execute[route.skill.exec](ctx)
        if (!current() || !stillSameSource()) return
        if (route.skillId === 'resume.fromInterview') update('coach', getAgent('coach').name, 'done')
        clearStream()
        if (result.preferences) rememberPreferences(result.preferences)
        if (result.contextPatch?.resumeInfo) rememberResumeInfo(result.contextPatch.resumeInfo)
        if (result.contextPatch?.templateId) rememberPreferences({ templateId: result.contextPatch.templateId })
        const changed = result.contextPatch?.resumeInfo
        const patch = changed ? { ...result.contextPatch, resumeSourceId: uid(), resumeFileName: '任务中的修改稿' } : result.contextPatch
        // 适配器未显式保存版本时，为预览卡补一个版本记录，保证可撤销。
        const messages = result.messages.map((m) => {
          if (m.kind !== 'resume-preview' || m.payload?.versionId || !m.payload?.info) return m
          const saved = saveVersion(m.payload.info, { templateId: m.payload.templateId, changedFields: [], note: m.payload.notes?.[0] })
          return saved ? { ...m, payload: { ...m.payload, version: saved.version, versionId: saved.id, previousVersionId: saved.previousVersionId } } : m
        })
        ctx.task = publish(messages.map((m) => m.status === 'error' ? { ...m, payload: { ...m.payload, userMessageId: userId } } : m), patch)
        if (messages.some((m) => m.status === 'error')) { update(agentId, label, 'error'); return }
        if (agentId !== 'basic' && messages[0]?.agentId === 'basic') {
          update(agentId, label, 'skipped')
          agentId = 'basic'
        }
        if (route.skill.exec === 'resumeAnalyze' && result.readyForInterview === true) {
          update(agentId, label, 'done')
          agentId = 'interviewer'
          update(agentId, getAgent(agentId).name)
          const follow = await interviewerQuickQuestion(ctx)
          if (!current() || !stillSameSource()) return
          publish([{ role: 'system', kind: 'context', text: '简历审阅通过，已交给面试官林悦出题。' }, ...follow.messages])
        }
      }
      update(agentId, getAgent(agentId).name, 'done')
    } catch {
      if (!current()) return
      clearStream()
      const key = agentId || 'router'
      update(key, getAgent(key)?.name || '分配任务', 'error')
      publish([{ role: 'assistant', kind: 'text', agentId, status: 'error', text: '这一步没有完成。已保留前面的结果，请检查设置后再试。' }])
    } finally {
      if (runs.current.get(id)?.token === token) {
        runs.current.delete(id)
        setWorkflows((prev) => ({ ...prev, [id]: { steps, finished: true } }))
      }
    }
  }

  const stop = () => {
    const id = active.current
    const run = runs.current.get(id)
    if (!run) return
    try { run.controller?.abort() } catch { /* ignore */ }
    runs.current.delete(id)
    setWorkflows((prev) => {
      const wf = prev[id]
      if (!wf) return prev
      return { ...prev, [id]: { ...wf, finished: true, steps: wf.steps.map((s) => s.status === 'running' ? { ...s, status: 'skipped' } : s) } }
    })
    mutate(id, (t) => ({
      ...t,
      messages: [
        ...t.messages.map((m) => m.status === 'pending' ? { ...m, status: 'done' } : m),
        stamp({ role: 'system', kind: 'context', text: '已停止当前任务。你可以修改消息后重新发送，或点击重试。' }),
      ],
    }))
  }

  const regenerate = (messageId) => {
    const task = taskById(active.current)
    if (!task) return
    const messages = task.messages
    let user = null
    if (messageId) {
      const target = messages.find((m) => m.id === messageId)
      if (target?.role === 'user') user = target
      else {
        const index = messages.findIndex((m) => m.id === messageId)
        if (index >= 0) {
          for (let i = index; i >= 0; i -= 1) if (messages[i].role === 'user') { user = messages[i]; break }
        }
      }
    }
    user = user || lastUserMessage(task)
    if (!user) return
    send(user.text, { replayOf: user.id, selection: user.payload?.selection, mode: user.payload?.mode })
  }

  const editUserMessage = (userId, newText) => {
    const task = taskById(active.current)
    const user = task?.messages.find((m) => m.id === userId && m.role === 'user')
    if (!user) return
    send(newText, { replayOf: userId, selection: user.payload?.selection, mode: user.payload?.mode })
  }

  const restoreVersion = (versionId) => {
    const id = active.current
    const version = getResumeVersion(versionId)
    if (!version) return null
    const memory = readAgentMemory()
    const info = editableInfo(version.info)
    const quality = checkResumeQuality(info, { templateId: version.templateId, onePage: memory?.preferences?.onePage })
    const preview = {
      version: version.version,
      versionId: version.id,
      title: '个人简历',
      fileName: `任务中的修改稿（V${version.version}）`,
      info,
      templateId: version.templateId,
      changedFields: [],
      notes: [`已撤销到 V${version.version}`, ...qualityNotes(quality)],
      quality,
    }
    const sourceId = uid()
    mutate(id, (t) => ({
      ...t,
      context: { ...t.context, resumeInfo: info, resumeTemplateId: version.templateId, templateId: version.templateId, resumeFileName: preview.fileName, resumeSourceId: sourceId },
      messages: [...t.messages, stamp({ role: 'assistant', kind: 'resume-preview', agentId: 'resume', payload: preview })],
    }))
    rememberResumeInfo(info)
    return preview
  }

  const task = taskById(activeId)
  return {
    tasks, activeId, task, ensure, select, create, newConversation, setMode, remove, send, stop, regenerate, editUserMessage,
    updateTitle, togglePin, restoreVersion,
    material: materialFor(task), appendReturn, workflows, storageNotice, busy: runs.current.has(activeId),
  }
}
