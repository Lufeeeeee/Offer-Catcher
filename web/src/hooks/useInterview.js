// 面试会话状态机：简历解析、面试问答、语音通道、自动调档、复盘报告的全部状态与副作用
// 远程模型为主路径（含输出校验与会话级熔断），本地规则引擎兜底；会话 ID 校验保证重置后旧请求不污染新会话。
import { useCallback, useEffect, useRef, useState } from 'react'
// pdf.js（pdfjs-dist，约数 MB）按需动态加载，避免拖慢首屏；仅在上传/示例解析时 import
import {
  CLOSING_QUESTION,
  DEMO_ANSWERS,
  DEMO_QUESTIONS,
  SATISFACTION_START,
  SATISFACTION_MAX,
  answerQuality,
  autoAdjust,
  autoTierRange,
  difficultyById,
  firstQuestion,
  followUp,
  interviewFeedback,
  interviewerReaction,
  isHellRejected,
  resolveRole,
  scoreSession,
} from '../lib/engine'
import {
  isRemoteBlocked,
  isRemoteReady,
  loadAISettings,
  normalizeAISettings,
  remoteAssessment,
  remoteCandidateAnswer,
  remoteCoachNarrative,
  remoteHint,
  remoteQuestion,
  researchRole,
  resetRemoteBreaker,
  saveAISettings,
} from '../lib/ai'
import { clearLegacyCloudConfig, fetchSharedStatus } from '../lib/cloudConfig'
import { buildJdCoverage, buildJdQuestion, isExactResumeExcerpt, MAX_JD_REQUIREMENTS } from '../lib/jobRequirements'
import { practiceFeedback } from '../lib/practiceFeedback'
import { PRACTICE_RUBRIC_VERSION, assessPracticeAnswer } from '../lib/practiceRubric'
import { readPracticeHistory, upsertPracticeHistory, deletePracticeHistory } from '../lib/practiceHistory'
import { rememberPractice } from '../lib/agentMemory'
import { matchRoleKnowledge } from '../lib/roleKnowledge'
import { clearSession, loadSession, saveSession } from '../lib/session'
import { asrSupported, cancelSpeech, createRecognizer, mergeSpeechDraft, speechErrorMessage, speak } from '../lib/speech'
import { loadVoicePreferences, normalizeVoicePreferences, saveVoicePreferences } from '../lib/voicePreferences'
import { uid, wait } from '../lib/utils'
import { readResumeFile } from '../lib/readResumeFile'
import { parseResume } from '../lib/resumeParse'

export default function useInterview() {
  const [saved] = useState(loadSession)
  const [workspaceLink, setWorkspaceLink] = useState(saved?.workspaceLink || null)
  // 仅本次明确载入材料时产生；恢复旧面试快照不覆盖任务中较新的修改稿。
  const [intakeSourceId, setIntakeSourceId] = useState(null)
  const [stage, setStage] = useState(saved?.stage || 'upload')
  const [parsing, setParsing] = useState(false)
  const [parseInfo, setParseInfo] = useState('')
  const [fileName, setFileName] = useState(saved?.fileName || '')
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(saved?.summary || null)
  const [mode, setMode] = useState(saved?.mode || 'general')
  const [company, setCompany] = useState(saved?.company || '')
  const [role, setRole] = useState(saved?.role || '')
  const [difficulty, setDifficulty] = useState(saved?.difficulty || 'auto')
  const [directTopic, setDirectTopic] = useState(saved?.directTopic || '')
  const [jdText, setJdText] = useState(saved?.jdText || '')
  const [jdRequirements, setJdRequirements] = useState(Array.isArray(saved?.jdRequirements) ? saved.jdRequirements : [])
  const [resumeOrigin, setResumeOrigin] = useState(saved?.resumeOrigin || null)
  const [lockedSettings, setLockedSettings] = useState(saved?.lockedSettings || null)
  const [messages, setMessages] = useState(saved?.messages || [])
  const [interaction, setInteraction] = useState(saved?.closingAnswered ? 'closing' : 'waiting')
  const [recording, setRecording] = useState(false)
  const [micActivity, setMicActivity] = useState('idle')
  const [seconds, setSeconds] = useState(0)
  const [interim, setInterim] = useState('')
  const [streamingText, setStreamingText] = useState('')
  const [draft, setDraft] = useState(saved?.draft || '')
  const [speechNotice, setSpeechNotice] = useState('')
  const [tier, setTier] = useState(saved?.tier ?? 2)
  const [answerCount, setAnswerCount] = useState(saved?.answerCount || 0)
  const [voicePreferences, setVoicePreferences] = useState(loadVoicePreferences)
  const [voiceActivity, setVoiceActivity] = useState('idle')
  const [gender, setGenderState] = useState('female')
  const genderRef = useRef('female')
  const setGender = (value) => { genderRef.current = value; setGenderState(value) }
  const [spokenChars, setSpokenChars] = useState(0)
  const spokenTimerRef = useRef(null)
  const [voiceNotice, setVoiceNotice] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiSettings, setAiSettings] = useState(() => loadAISettings())
  const [sharedStatus, setSharedStatus] = useState('idle')
  const sharedCheck = useRef(0)
  const [report, setReport] = useState(saved?.report || null)
  const [redos, setRedos] = useState(saved?.redos || {})
  const [history, setHistory] = useState(() => readPracticeHistory())
  const [historyError, setHistoryError] = useState('')
  const [reportLoading, setReportLoading] = useState(false)
  const [reportEnhancing, setReportEnhancing] = useState(false)
  const [reportError, setReportError] = useState('')
  const [satisfaction, setSatisfaction] = useState(saved?.satisfaction ?? SATISFACTION_START)
  const [roundFeedback, setRoundFeedback] = useState(null)
  const [celebration, setCelebration] = useState(false)
  const [demoRunning, setDemoRunning] = useState(false)
  const [aiTakeover, setAiTakeover] = useState(false)
  const [robotHint, setRobotHint] = useState('')
  const [hintLoading, setHintLoading] = useState(false)

  const sessionRef = useRef(0)
  const roundsRef = useRef(saved?.rounds || [])
  const askedRef = useRef(new Set(saved?.asked || []))
  const currentQRef = useRef(saved?.currentQ || '')
  const questionTierRef = useRef(saved?.questionTier ?? saved?.tier ?? 2)
  const currentTargetRef = useRef(saved?.currentTarget || null)
  const practiceIdRef = useRef(String(saved?.practiceId || uid()))
  const startedAtRef = useRef(saved?.startedAt || Date.now())
  const completedAtRef = useRef(saved?.completedAt || null)
  const deletedReportsRef = useRef(new Set())
  const reportRevisionRef = useRef(0)
  const redosRef = useRef(saved?.redos || {})
  const tierRef = useRef(saved?.tier ?? 2)
  const closingPendingRef = useRef(saved?.closingPending || false)
  const upStreakRef = useRef(saved?.upStreak || 0)
  const downStreakRef = useRef(saved?.downStreak || 0)
  const lockedRef = useRef(saved?.lockedSettings || null)
  const summaryRef = useRef(saved?.summary || null)
  const roleBriefRef = useRef(saved?.roleBrief || null)
  const issuedRequirementsRef = useRef(new Set(saved?.issuedRequirements || []))
  const recognizerRef = useRef(null)
  const speechTokenRef = useRef(0)
  const recordingRef = useRef(false)
  const recordingSinceRef = useRef(null)
  const interactionRef = useRef(saved?.closingAnswered ? 'closing' : 'waiting')
  const voicePreferencesRef = useRef(voicePreferences)
  const voiceAttemptRef = useRef(0)
  const aiSettingsRef = useRef(aiSettings)
  const satisfactionRef = useRef(saved?.satisfaction ?? SATISFACTION_START)
  const demoBusyRef = useRef(false)
  const aiTakeoverRef = useRef(false)
  const aiTakeoverBusyRef = useRef(false)

  const setAiTakeoverMode = (value) => { aiTakeoverRef.current = value; setAiTakeover(value) }

  const stopVoice = () => {
    ++voiceAttemptRef.current
    cancelSpeech()
    setVoiceActivity('idle')
  }
  const updateVoicePreferences = (changes) => {
    const before = voicePreferencesRef.current
    const next = normalizeVoicePreferences({ ...before, ...changes })
    voicePreferencesRef.current = next
    setVoicePreferences(next)
    saveVoicePreferences(next)
    if ((before.autoRead && !next.autoRead) || (before.volume > 0 && next.volume === 0)) stopVoice()
  }
  const playVoice = async (text, { manual = false, ...options } = {}) => {
    const { autoRead, rate, volume } = voicePreferencesRef.current
    if ((!autoRead && !manual) || volume === 0) return
    const session = sessionRef.current
    const attempt = ++voiceAttemptRef.current
    const isCurrent = () => session === sessionRef.current && attempt === voiceAttemptRef.current
    setVoiceNotice('')
    setSpokenChars(0)
    clearInterval(spokenTimerRef.current)
    const startedAt = Date.now()
    const msPerChar = 45 / (rate || 1)
    spokenTimerRef.current = setInterval(() => {
      if (isCurrent()) setSpokenChars((c) => Math.max(c, Math.floor((Date.now() - startedAt) / msPerChar)))
    }, 120)
    const result = await speak(text, {
      ...options, rate, volume,
      gender: genderRef.current,
      onActivity: (value) => { if (isCurrent()) setVoiceActivity(value) },
      onBoundary: (index) => { if (isCurrent()) setSpokenChars((c) => Math.max(c, index)) },
    })
    clearInterval(spokenTimerRef.current)
    if (isCurrent() && result === 'unavailable') setVoiceNotice('当前设备无法朗读，题目文字仍可正常阅读和作答。')
  }
  const effectiveSettings = aiSettings
  const cloudActive = sharedStatus === 'ready'
  const refreshSharedStatus = useCallback(async () => {
    const check = ++sharedCheck.current
    setSharedStatus('checking')
    const status = await fetchSharedStatus()
    if (sharedCheck.current === check) setSharedStatus(status)
  }, [])
  useEffect(() => { clearLegacyCloudConfig(); return () => { ++sharedCheck.current } }, [])
  useEffect(() => {
    // 本机模式首次加载不联网。打开设置并选中共享后，面板会主动查一次状态。
    if (aiSettings.provider === 'shared' && !settingsOpen) void refreshSharedStatus()
  }, [aiSettings.provider, settingsOpen, refreshSharedStatus])
  useEffect(() => {
    // 进入网站时若后端已保存共享模型配置，自动启用共享远程模型，无需手动配置。
    if (aiSettingsRef.current.provider !== 'local') return
    let cancelled = false
    void (async () => {
      const status = await fetchSharedStatus()
      if (cancelled || status !== 'ready' || aiSettingsRef.current.provider !== 'local') return
      const next = normalizeAISettings({ provider: 'shared' })
      aiSettingsRef.current = next
      saveAISettings(next)
      setAiSettings(next)
      ++sharedCheck.current
      setSharedStatus('ready')
    })()
    return () => { cancelled = true }
  }, [])

  const stopRecognizer = () => {
    ++speechTokenRef.current
    recordingRef.current = false
    recordingSinceRef.current = null
    recognizerRef.current?.abort()
    recognizerRef.current = null
  }

  useEffect(() => () => {
    ++sessionRef.current
    stopRecognizer()
    cancelSpeech()
  }, [])

  const changeInteraction = (value) => { interactionRef.current = value; setInteraction(value) }

  useEffect(() => {
    if (interaction !== 'recording' || micActivity === 'transcribing') return undefined
    const tick = () => {
      if (recordingSinceRef.current !== null) setSeconds(Math.floor((Date.now() - recordingSinceRef.current) / 1000))
    }
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [interaction, micActivity])

  // 会话持久化：刷新可断点续练。面试仅在「等待回答」边界写入，避免恢复到出题中途造成重复轮次
  useEffect(() => {
    if (lockedSettings?.demo || deletedReportsRef.current.has(practiceIdRef.current) || !summary || !['configure', 'interview', 'report'].includes(stage)) {
      clearSession()
      return
    }
    if (stage === 'interview' && !['waiting', 'closing'].includes(interaction)) return
    saveSession({
      v: 1, workspaceLink,
      stage, summary, fileName, mode, company, role, difficulty, directTopic, jdText, jdRequirements,
      resumeOrigin: resumeOrigin?.resumeId ? { resumeId: resumeOrigin.resumeId, templateId: resumeOrigin.templateId } : null,
      lockedSettings, messages, tier, answerCount, satisfaction, draft, report, redos,
      practiceId: practiceIdRef.current,
      startedAt: startedAtRef.current,
      completedAt: completedAtRef.current,
      rounds: roundsRef.current,
      asked: [...askedRef.current],
      currentQ: currentQRef.current,
      questionTier: questionTierRef.current,
      currentTarget: currentTargetRef.current,
      issuedRequirements: [...issuedRequirementsRef.current],
      roleBrief: roleBriefRef.current,
      closingPending: closingPendingRef.current,
      closingAnswered: interaction === 'closing',
      upStreak: upStreakRef.current,
      downStreak: downStreakRef.current,
    })
  }, [workspaceLink, stage, summary, fileName, mode, company, role, difficulty, directTopic, jdText, jdRequirements, resumeOrigin,
    lockedSettings, messages, tier, answerCount, satisfaction, interaction, draft, report, redos])

  const didRestoreRef = useRef(false)
  useEffect(() => {
    if (didRestoreRef.current) return
    didRestoreRef.current = true
    if (saved?.stage === 'report' && !saved.report) generateReport({ localOnly: true, archive: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 旧标签页持有已删除的哈希 chunk 时动态导入会失败，提示刷新而非误报简历问题
  const staleBundle = (err) => /dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(err?.message || '')

  const applySummary = (parsed, id, { fromWorkspace = false, sourceId = String(uid()) } = {}) => {
    if (id !== sessionRef.current) return
    if (!fromWorkspace) {
      setWorkspaceLink((link) => link && ({ ...link, sourceId }))
      setIntakeSourceId(sourceId)
    }
    summaryRef.current = parsed
    setSummary(parsed)
    setParsing(false)
    setParseInfo('')
    setStage('configure')
  }

  const handleFile = async (file, { isCurrent } = {}) => {
    if (!file) return { error: '请选择简历文件。' }
    const id = ++sessionRef.current
    const current = () => id === sessionRef.current && (!isCurrent || isCurrent())
    const cancelled = { error: '本次解析已取消。' }
    if (!isCurrent) {
      setResumeOrigin(null)
      setFileName(file.name)
      setParsing(true)
      setError('')
      setParseInfo('')
      setStage('upload')
    }
    try {
      const summary = await readResumeFile(file, (page, total) => {
        if (!isCurrent && current()) setParseInfo(`正在读取第 ${page} / ${total} 页`)
      })
      if (!current()) return cancelled
      setResumeOrigin(null)
      setFileName(file.name)
      setError('')
      applySummary(summary, id)
      return { summary }
    } catch (err) {
      if (!current()) return cancelled
      const error = staleBundle(err) ? '页面资源已更新，请刷新页面后重试。' : err.message || '解析失败，请重试或换用其他文件。'
      if (!isCurrent) {
        setParsing(false)
        setParseInfo('')
        setError(error)
      }
      return { error }
    }
  }

  const handleSample = async () => {
    const id = ++sessionRef.current
    setResumeOrigin(null)
    setParsing(true)
    setError('')
    setParseInfo('内置示例文本')
    setStage('upload')
    const { SAMPLE_FILE, SAMPLE_RESUME_TEXT, parseResume } = await import('../lib/pdf')
    setFileName(SAMPLE_FILE)
    await wait(450)
    if (id !== sessionRef.current) return
    applySummary(parseResume(SAMPLE_RESUME_TEXT), id)
  }

  const intakeText = async (text, name, origin, message, sourceId) => {
    const trimmed = typeof text === 'string' ? text.trim() : ''
    if (!trimmed) {
      setError('请先输入简历文字。')
      return
    }
    const id = ++sessionRef.current
    setParsing(true)
    setError('')
    setParseInfo(message)
    setStage('upload')
    try {
      if (id !== sessionRef.current) return
      setFileName(name)
      setResumeOrigin(origin || null)
      applySummary(parseResume(trimmed), id, { sourceId })
    } catch (err) {
      if (id !== sessionRef.current) return
      setParsing(false)
      setParseInfo('')
      setError(staleBundle(err) ? '页面资源已更新，请刷新页面后重试。' : '暂时无法读取简历文字，请重试。')
    }
  }

  const handleAgentResume = (text, name, origin, sourceId) => intakeText(text, name, origin, '正在读取可编辑简历', sourceId)
  const handlePasteResume = (text) => intakeText(text, '粘贴的简历', null, '正在解析简历文字')

  const handleEditResume = (text) => {
    if (stage !== 'configure' || !text.trim()) return
    const parsed = parseResume(text)
    if (parsed.rawText === summaryRef.current?.rawText) return
    setFileName('编辑后的简历')
    setResumeOrigin(null)
    applySummary(parsed, ++sessionRef.current)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    handleFile(event.dataTransfer.files?.[0])
  }

  const startInterview = async (override) => {
    if (!summaryRef.current) return
    const sourceText = summaryRef.current.rawText || ''
    const requirements = jdRequirements.filter((item) => item.text.trim()).slice(0, MAX_JD_REQUIREMENTS).map((item) => ({
      ...item,
      text: item.text.trim(),
      excerpt: isExactResumeExcerpt(item.excerpt, sourceText) ? item.excerpt.trim() : '',
    }))
    const settings = override || { companyMode: mode, company: company.trim(), role: role.trim(), difficulty, requirements, ...(directTopic.trim() ? { directTopic: directTopic.trim() } : directTopic !== '' ? { directTopic: true } : {}) }
    resetRemoteBreaker()
    lockedRef.current = settings
    setLockedSettings(settings)
    const id = ++sessionRef.current
    stopVoice()
    setVoiceNotice('')
    practiceIdRef.current = String(uid())
    startedAtRef.current = Date.now()
    completedAtRef.current = null
    redosRef.current = {}
    setRedos({})
    setSpeechNotice('')
    currentTargetRef.current = null
    issuedRequirementsRef.current = new Set()
    roundsRef.current = []
    askedRef.current = new Set()
    closingPendingRef.current = false
    upStreakRef.current = 0
    downStreakRef.current = 0
    setAnswerCount(0)
    satisfactionRef.current = SATISFACTION_START
    setSatisfaction(SATISFACTION_START)
    setRoundFeedback(null)
    setCelebration(false)
    setAiTakeoverMode(false)
    const startTier = settings.difficulty === 'auto' ? autoTierRange(summaryRef.current).start : difficultyById(settings.difficulty).tier
    tierRef.current = startTier
    setTier(startTier)
    setMessages([])
    setDraft('')
    setInterim('')
    setStreamingText('')
    setReport(null)
    setReportError('')
    setReportEnhancing(false)
    changeInteraction('thinking')
    setStage('interview')

    const researchRoleName = resolveRole(summaryRef.current, settings)
    const target = settings.requirements?.[0] ? buildJdQuestion(settings.requirements[0]) : null
    let roleBrief = matchRoleKnowledge(researchRoleName)
    if (!settings.demo && !target && isRemoteReady(aiSettingsRef.current)) {
      const researched = await researchRole(researchRoleName, aiSettingsRef.current)
      if (id !== sessionRef.current) return
      roleBrief = researched || roleBrief
    }
    roleBriefRef.current = roleBrief

    let question = target?.text || null
    if (target) {
      currentTargetRef.current = target
      issuedRequirementsRef.current.add(target.requirementId)
    } else if (settings.demo && !isRemoteReady(aiSettingsRef.current)) {
      question = DEMO_QUESTIONS[0]
    } else if (isRemoteReady(aiSettingsRef.current)) {
      const ai = aiSettingsRef.current
      const firstResult = await remoteQuestion({
        aiSettings: ai, summary: summaryRef.current, settings, tier: startTier, history: [], asked: askedRef.current, roleBrief,
        allowed: () => id === sessionRef.current && ai === aiSettingsRef.current, onStream: setStreamingText,
      })
      if (id !== sessionRef.current) return
      question = firstResult?.question || null
    }
    if (!question) question = firstQuestion(summaryRef.current, settings, startTier, roleBrief)
    currentQRef.current = question
    questionTierRef.current = startTier
    askedRef.current.add(question)
    setRobotHint('')
    setHintLoading(false)
    setStreamingText('')
    setMessages([{ id: uid(), role: 'ai', text: question, tier: startTier }])
    changeInteraction('asking')
    await playVoice(question, { role: 'interviewer', tier: startTier })
    if (id !== sessionRef.current) return
    changeInteraction('waiting')
  }

  const submitAnswer = async (text, assisted = false) => {
    const answer = text.trim()
    if (!answer) return
    if (interactionRef.current !== 'waiting' || !currentQRef.current || !lockedRef.current) return
    stopVoice()
    setVoiceNotice('')
    const id = sessionRef.current
    const settings = lockedRef.current
    const question = currentQRef.current
    const target = currentTargetRef.current
    const quality = answerQuality(answer, resolveRole(summaryRef.current, settings), question)
    const roundTier = questionTierRef.current
    const nextQuestionTier = tierRef.current
    const assessment = assessPracticeAnswer({ question, answer, round: roundsRef.current.length + 1, type: target ? 'project' : undefined })
    roundsRef.current.push({
      id: String(uid()), q: question, a: answer, tier: roundTier, quality,
      practice: { type: assessment.type, rubricVersion: PRACTICE_RUBRIC_VERSION },
      ...(assisted || settings.demo ? { assisted: true } : {}),
      ...(target ? { requirementId: target.requirementId, excerpt: target.excerpt } : {}),
    })
    setAnswerCount(roundsRef.current.length)
    setRoundFeedback(null)
    setMessages((current) => [...current, { id: uid(), role: 'user', text: answer }])
    setDraft('')
    setInterim('')
    setSpeechNotice('')

    changeInteraction('thinking')
    const remaining = settings.requirements?.find((item) => !issuedRequirementsRef.current.has(item.id))
    const nextTarget = !closingPendingRef.current && remaining ? buildJdQuestion(remaining) : null
    const readyToClose = !settings.demo && !nextTarget && !closingPendingRef.current && roundsRef.current.length >= 8
    const remoteActive = !nextTarget && !readyToClose && isRemoteReady(aiSettingsRef.current) && !isRemoteBlocked()

    let next = nextTarget?.text || (readyToClose ? CLOSING_QUESTION : null)
    let nextTopic = readyToClose ? 'closing' : null
    let remoteScore = null
    if (remoteActive && !closingPendingRef.current) {
      const ai = aiSettingsRef.current
      const result = await remoteQuestion({
        aiSettings: ai, summary: summaryRef.current, settings, tier: nextQuestionTier, history: roundsRef.current,
        asked: askedRef.current, roleBrief: roleBriefRef.current,
        allowed: () => id === sessionRef.current && ai === aiSettingsRef.current, onStream: setStreamingText,
      })
      if (id !== sessionRef.current) return
      if (result) {
        next = result.question
        remoteScore = result.score
      }
    } else if (!remoteActive) {
      await wait(1200)
      if (id !== sessionRef.current) return
    }
    setStreamingText('')

    const effectiveQuality = remoteScore != null ? { ...quality, score: remoteScore } : quality
    const feedback = interviewFeedback(satisfactionRef.current, quality, { tier: roundTier, remoteScore, demo: settings.demo, assisted })
    satisfactionRef.current = feedback.value
    setSatisfaction(feedback.value)
    setRoundFeedback(feedback)
    if (feedback.celebrate) {
      finishDemo()
      return
    }

    if (closingPendingRef.current) {
      closingPendingRef.current = false
      changeInteraction('closing')
      setConfirmOpen(true)
      return
    }
    let localStream = false
    if (!next) {
      // 演示模式：下一问取固定脚本（与已答轮数一一对应），取不到才回退本地追问
      const scripted = settings.demo && !isRemoteReady(aiSettingsRef.current) ? DEMO_QUESTIONS[roundsRef.current.length] : null
      if (scripted) {
        next = scripted
      } else {
        const fu = followUp({ summary: summaryRef.current, settings, tier: nextQuestionTier, answer, quality, asked: askedRef.current })
        next = fu.text
        nextTopic = fu.topic
        localStream = !settings.demo
      }
    }

    // 自动调档：优先用远程本轮评分，无远程分时回退本地关键词分；连续两轮达阈值才升降档
    if (settings.difficulty === 'auto') {
      const scoreForAdjust = remoteScore ?? quality.score
      if (scoreForAdjust >= 72) { upStreakRef.current += 1; downStreakRef.current = 0 }
      else if (scoreForAdjust < 40) { downStreakRef.current += 1; upStreakRef.current = 0 }
      else { upStreakRef.current = 0; downStreakRef.current = 0 }
      if (upStreakRef.current >= 2 && tierRef.current < autoTierRange(summaryRef.current).cap) {
        upStreakRef.current = 0
        const adj = autoAdjust(tierRef.current, scoreForAdjust)
        tierRef.current = adj.tier
        setTier(adj.tier)
      } else if (downStreakRef.current >= 2 && tierRef.current > 1) {
        downStreakRef.current = 0
        const adj = autoAdjust(tierRef.current, scoreForAdjust)
        tierRef.current = adj.tier
        setTier(adj.tier)
      }
    }

    const reaction = settings.demo || nextTarget ? '' : interviewerReaction(roundTier, effectiveQuality, roundsRef.current.length)
    // 地狱模式：不满意即坚定淘汰，不再给第二次机会，直接结束本场进入复盘。
    if (!settings.demo && !nextTarget && roundTier === 4 && isHellRejected(effectiveQuality, 4)) {
      const endText = `${reaction}面试到此结束。`
      setStreamingText('')
      closingPendingRef.current = false
      currentQRef.current = ''
      completedAtRef.current = Date.now()
      setMessages((current) => [...current, { id: uid(), role: 'ai', text: endText, tier: roundTier }])
      changeInteraction('closing')
      setStage('report')
      setReport(null)
      setReportError('')
      void playVoice(endText, { role: 'interviewer', tier: roundTier })
      generateReport()
      return
    }
    const fullText = reaction + next
    // 本地兜底流式：逐字 typewriter 写入 thinking 气泡再落消息；远程路径已由 onStream 流式出问题
    if (localStream) {
      for (let i = 1; i <= fullText.length; i += 1) {
        if (id !== sessionRef.current) return
        setStreamingText(fullText.slice(0, i))
        await wait(8)
      }
      if (id !== sessionRef.current) return
    }
    setStreamingText('')
    closingPendingRef.current = nextTopic === 'closing'
    currentTargetRef.current = nextTarget
    if (nextTarget) issuedRequirementsRef.current.add(nextTarget.requirementId)
    currentQRef.current = next
    questionTierRef.current = nextQuestionTier
    askedRef.current.add(next)
    setRobotHint('')
    setMessages((current) => [...current, { id: uid(), role: 'ai', text: fullText, tier: nextQuestionTier }])
    changeInteraction('asking')
    await playVoice(fullText, { role: 'interviewer', tier: nextQuestionTier })
    if (id !== sessionRef.current) return
    changeInteraction('waiting')
  }

  // AI 回答接管：开启后由已配置大模型以候选人身份自动作答，与面试官逐轮 solo，直到收尾确认。
  // 关闭即切回手动输入；模型不可用/生成失败时自动关闭并提示。每步校验会话 ID 与开关状态。
  const runAiTakeover = async () => {
    if (aiTakeoverBusyRef.current) return
    aiTakeoverBusyRef.current = true
    const id = sessionRef.current
    try {
      while (aiTakeoverRef.current && id === sessionRef.current && !lockedRef.current?.demo) {
        // 等待「等待回答」边界：面试官思考+朗读可能超过 60s（TTS 看门狗最长 45s），
        // 旧 60s 上限会静默退出导致接管开着却不再作答；改为 180s 且超时显式切回手动并提示
        const deadline = Date.now() + 180000
        while (interactionRef.current !== 'waiting') {
          if (!aiTakeoverRef.current || id !== sessionRef.current || interactionRef.current === 'closing') return
          if (Date.now() > deadline) {
            setAiTakeoverMode(false)
            setSpeechNotice('AI 接管等待面试官超时，已切回手动输入；可再次点击 AI回答 继续。')
            return
          }
          await wait(200)
        }
        if (!aiTakeoverRef.current || id !== sessionRef.current) return
        await wait(900)
        if (!aiTakeoverRef.current || id !== sessionRef.current || interactionRef.current !== 'waiting') continue
        const candidateArgs = {
          aiSettings: aiSettingsRef.current, summary: summaryRef.current,
          question: currentQRef.current, history: roundsRef.current,
          allowed: () => id === sessionRef.current && aiTakeoverRef.current,
        }
        let answer = await remoteCandidateAnswer(candidateArgs)
        // 单次抖动（限流/瞬时超时）不立即放弃接管：稍候重试一次，仍失败才切回手动
        if (!answer && aiTakeoverRef.current && id === sessionRef.current) {
          await wait(2500)
          if (aiTakeoverRef.current && id === sessionRef.current) answer = await remoteCandidateAnswer(candidateArgs)
        }
        if (!aiTakeoverRef.current || id !== sessionRef.current) return
        if (!answer) {
          setAiTakeoverMode(false)
          setSpeechNotice('AI 回答生成失败（模型不可用），已切回手动输入。')
          return
        }
        for (let i = 1; i <= answer.length; i += 1) {
          if (!aiTakeoverRef.current || id !== sessionRef.current) return
          setDraft(answer.slice(0, i))
          await wait(24)
        }
        await wait(350)
        if (!aiTakeoverRef.current || id !== sessionRef.current || interactionRef.current !== 'waiting') continue
        await submitAnswer(answer, true)
      }
    } finally {
      aiTakeoverBusyRef.current = false
    }
  }

  const toggleAiTakeover = () => {
    if (aiTakeoverRef.current) {
      setAiTakeoverMode(false)
      return
    }
    if (lockedRef.current?.demo) {
      // 演示进行中按钮已禁用；演示结束/中止后点击 AI回答 即把会话转为正常面试，接管可用
      if (demoBusyRef.current) return
      const converted = { ...lockedRef.current, demo: false }
      lockedRef.current = converted
      setLockedSettings(converted)
    }
    if (!isRemoteReady(aiSettingsRef.current) || isRemoteBlocked()) {
      setSpeechNotice('AI 回答需要先配置可用的大模型：请在「模型设置」中选择共享或自定义模型。')
      return
    }
    setSpeechNotice('')
    setRobotHint('')
    setAiTakeoverMode(true)
    void runAiTakeover()
  }

  // 小机器人「提示」：针对当前问题生成作答思路气泡，不代答、不发送
  const requestHint = async () => {
    if (hintLoading || aiTakeoverRef.current || lockedRef.current?.demo) return
    if (interactionRef.current !== 'waiting' || !currentQRef.current) return
    if (!isRemoteReady(aiSettingsRef.current) || isRemoteBlocked()) {
      setSpeechNotice('提示需要先配置可用的大模型：请在「模型设置」中选择共享或自定义模型。')
      return
    }
    const id = sessionRef.current
    setHintLoading(true)
    setRobotHint('')
    const hint = await remoteHint({
      aiSettings: aiSettingsRef.current, summary: summaryRef.current,
      question: currentQRef.current, history: roundsRef.current,
      allowed: () => id === sessionRef.current,
    })
    if (id !== sessionRef.current) return
    setHintLoading(false)
    if (hint) setRobotHint(hint)
    else setSpeechNotice('提示生成失败，请稍后再试，或直接手动作答。')
  }

  // 自动演示：像播放视频一样自动走完全流程——解析演示简历 → 配置页短暂停留 → 自动开始面试 →
  // 打字机逐字填入高质量回答 → 满意度满 100 弹出入职庆祝。每步校验会话 ID，中途重置立即中止。
  const startAutoDemo = async () => {
    if (demoBusyRef.current) return
    demoBusyRef.current = true
    setDemoRunning(true)
    try {
      await handleSample()
      const sampleId = sessionRef.current
      await wait(1200)
      if (sampleId !== sessionRef.current) return
      await startInterview({ companyMode: 'general', company: '', role: '', difficulty: 'auto', demo: true })
      const id = sessionRef.current
      for (let round = 0; round < 14; round++) {
        const deadline = Date.now() + 30000
        while (interactionRef.current !== 'waiting') {
          if (id !== sessionRef.current || satisfactionRef.current >= SATISFACTION_MAX) return
          if (Date.now() > deadline) return
          await wait(200)
        }
        if (id !== sessionRef.current || satisfactionRef.current >= SATISFACTION_MAX) return
        await wait(600)
        let answer = await remoteCandidateAnswer({
          aiSettings: aiSettingsRef.current, summary: summaryRef.current,
          question: currentQRef.current, history: roundsRef.current,
          allowed: () => id === sessionRef.current,
        })
        if (id !== sessionRef.current) return
        if (!answer) answer = DEMO_ANSWERS[round % DEMO_ANSWERS.length]
        for (let i = 1; i <= answer.length; i++) {
          if (id !== sessionRef.current) return
          setDraft(answer.slice(0, i))
          await wait(24)
        }
        await wait(350)
        if (id !== sessionRef.current) return
        await submitAnswer(answer)
        if (id !== sessionRef.current || satisfactionRef.current >= SATISFACTION_MAX) return
      }
    } finally {
      demoBusyRef.current = false
      setDemoRunning(false)
    }
  }

  const toggleMic = () => {
    if (interactionRef.current === 'recording') {
      if (recordingRef.current && recordingSinceRef.current === null) {
        stopRecognizer()
        setRecording(false)
        setMicActivity('idle')
        changeInteraction('waiting')
        setSpeechNotice('已取消录音，可以重新开启麦克风或继续输入文字。')
      } else {
        recordingRef.current = false
        recognizerRef.current?.stop()
      }
      return
    }
    if (interactionRef.current !== 'waiting') return
    if (!asrSupported) {
      setSpeechNotice(speechErrorMessage('unsupported'))
      return
    }
    stopVoice()
    setVoiceNotice('')
    const token = ++speechTokenRef.current
    const id = sessionRef.current
    const isCurrent = () => token === speechTokenRef.current && id === sessionRef.current
    let latestText = ''
    const settle = (finalText, error) => {
      if (!isCurrent()) return
      stopRecognizer()
      setRecording(false)
      setMicActivity('idle')
      setInterim('')
      changeInteraction('waiting')
      const transcript = error ? (latestText.trim() || finalText.trim()) : (finalText.trim() || latestText.trim())
      if (transcript) setDraft((prior) => mergeSpeechDraft(prior, transcript))
      setSpeechNotice(error
        ? `${speechErrorMessage(error)}${transcript ? ' 已保留识别到的文字。' : ''}`
        : transcript ? '转写已放入草稿。核对后点击发送。' : speechErrorMessage('no-speech'))
    }

    changeInteraction('recording')
    recordingRef.current = true
    recordingSinceRef.current = null
    setRecording(true)
    setMicActivity('connecting')
    setSeconds(0)
    setInterim('')
    setSpeechNotice('')
    try {
      recognizerRef.current = createRecognizer({
        onActivity: (activity) => {
          if (!isCurrent()) return
          if (['listening', 'sound', 'speech'].includes(activity) && recordingSinceRef.current === null) recordingSinceRef.current = Date.now()
          setMicActivity(activity)
        },
        onResult: (finalText, interimText) => {
          if (!isCurrent()) return
          latestText = finalText + interimText
          setInterim(latestText)
        },
        onEnd: (finalText) => settle(finalText),
        onError: (error, finalText) => settle(finalText, error),
        shouldContinue: () => isCurrent() && recordingRef.current,
      })
      recognizerRef.current.start()
    } catch (error) {
      settle('', error?.name === 'NotAllowedError' ? 'not-allowed' : 'unknown')
    }
  }

  const coverageFor = (settings, rounds) => buildJdCoverage(settings?.requirements || [], rounds, issuedRequirementsRef.current)

  const updateHistory = (result, errorText) => {
    setHistory(result.entries)
    if (result.ok) setHistoryError('')
    else if (result.reason !== 'ineligible') setHistoryError(errorText)
  }

  const archiveReport = (value, nextRedos = redosRef.current) => {
    const id = practiceIdRef.current
    const settings = lockedRef.current
    if (!completedAtRef.current || settings?.demo || deletedReportsRef.current.has(id) || !value || value.insufficient) return
    const rounds = roundsRef.current
    const saved = upsertPracticeHistory({
      id, eligible: true, createdAt: startedAtRef.current, completedAt: completedAtRef.current,
      report: value, rounds, settings, requirementCoverage: coverageFor(settings, rounds), redos: nextRedos,
    })
    updateHistory(saved, '设备存储空间不足或不可用，未能保存这次练习。')
    if (saved.ok) rememberPractice({ id, settings, rounds, createdAt: startedAtRef.current, completedAt: completedAtRef.current }, value)
  }

  const saveRedo = (attempt, historyEntry = null) => {
    if (historyEntry) {
      const latest = readPracticeHistory().find((item) => item.id === historyEntry.id)
      if (!latest) return
      const next = { ...latest.redos, [attempt.round]: attempt }
      const result = upsertPracticeHistory({ ...latest, redos: next })
      if (result.ok && latest.id === practiceIdRef.current) {
        redosRef.current = next
        setRedos(next)
      }
      updateHistory(result, '未能保存这次重练。')
      return
    }
    const next = { ...redosRef.current, [attempt.round]: attempt }
    redosRef.current = next
    setRedos(next)
    archiveReport(report, next)
  }

  const removeHistory = (id) => {
    const result = deletePracticeHistory(id)
    if (result.ok) {
      deletedReportsRef.current.add(id)
      if (practiceIdRef.current === id) {
        completedAtRef.current = null
        clearSession()
      }
    }
    updateHistory(result, '未能删除这条练习记录，请重试。')
    return result.ok
  }

  const generateReport = async ({ localOnly = false, archive = true } = {}) => {
    const rounds = roundsRef.current
    const settings = lockedRef.current
    const id = sessionRef.current
    const revision = ++reportRevisionRef.current
    setReportError('')
    setReportEnhancing(false)
    setReportLoading(false)
    if (!rounds.length || !settings) {
      setReport({ insufficient: true })
      return
    }
    const publish = (value) => {
      setReport(value)
      if (archive) archiveReport(value)
    }
    const localReport = scoreSession(rounds, settings, tierRef.current, summaryRef.current, null)
    publish(practiceFeedback(localReport, rounds, { demo: settings.demo }))
    const ai = aiSettingsRef.current
    if (localOnly || settings.demo || !isRemoteReady(ai) || isRemoteBlocked()) return
    const isCurrent = () => id === sessionRef.current && revision === reportRevisionRef.current && ai === aiSettingsRef.current
    setReportEnhancing(true)
    try {
      const assessments = await remoteAssessment({ aiSettings: ai, summary: summaryRef.current, settings, rounds })
      if (!isCurrent()) return
      const scored = scoreSession(rounds, settings, tierRef.current, summaryRef.current, assessments)
      const feedback = practiceFeedback(scored, rounds, { assessments })
      const remote = await remoteCoachNarrative({ aiSettings: ai, summary: summaryRef.current, settings, rounds, localReport: scored })
      if (!isCurrent()) return
      publish(remote ? {
        ...feedback,
        highlights: [...feedback.highlights, ...remote.highlights],
        improvements: [...feedback.improvements, ...remote.improvements],
      } : feedback)
    } catch {
      // The local report stays visible if enhancement fails.
    } finally {
      if (id === sessionRef.current && revision === reportRevisionRef.current) setReportEnhancing(false)
    }
  }

  const finishDemo = () => {
    ++sessionRef.current
    stopRecognizer()
    stopVoice()
    completedAtRef.current = Date.now()
    setConfirmOpen(false)
    setRecording(false)
    setInterim('')
    setAiTakeoverMode(false)
    setDemoRunning(false)
    changeInteraction('closing')
    setCelebration(true)
    void playVoice('演示练习完成，接下来一起看看示例复盘。', { role: 'coach' })
  }

  const proceedFromCelebration = () => {
    setCelebration(false)
    setStage('report')
    setReport(null)
    setReportError('')
    generateReport({ localOnly: true, archive: !lockedRef.current?.demo })
  }

  const confirmEnd = () => {
    ++sessionRef.current
    stopRecognizer()
    completedAtRef.current = Date.now()
    stopVoice()
    setConfirmOpen(false)
    setRecording(false)
    setInterim('')
    changeInteraction('waiting')
    setStage('report')
    setReport(null)
    setReportError('')
    void playVoice('好的，今天的面试就到这里。接下来我会根据刚才的回答，为你做一次复盘。', { role: 'coach' })
    generateReport()
  }

  const reset = () => {
    ++sessionRef.current
    resetRemoteBreaker()
    clearSession()
    stopRecognizer()
    stopVoice()
    setVoiceNotice('')
    currentTargetRef.current = null
    issuedRequirementsRef.current = new Set()
    practiceIdRef.current = String(uid())
    completedAtRef.current = null
    redosRef.current = {}
    setRedos({})
    setSpeechNotice('')
    setJdText('')
    setJdRequirements([])
    setResumeOrigin(null)
    roundsRef.current = []
    askedRef.current = new Set()
    currentQRef.current = ''
    roleBriefRef.current = null
    lockedRef.current = null
    summaryRef.current = null
    setStage('upload')
    setParsing(false)
    setParseInfo('')
    setFileName('')
    setError('')
    setSummary(null)
    setMode('general')
    setCompany('')
    setRole('')
    setDifficulty('auto')
    setDirectTopic('')
    setLockedSettings(null)
    setMessages([])
    setRecording(false)
    setInterim('')
    setDraft('')
    setStreamingText('')
    setTier(2)
    tierRef.current = 2
    closingPendingRef.current = false
    upStreakRef.current = 0
    downStreakRef.current = 0
    setAnswerCount(0)
    satisfactionRef.current = SATISFACTION_START
    setSatisfaction(SATISFACTION_START)
    setRoundFeedback(null)
    setCelebration(false)
    setDemoRunning(false)
    setAiTakeoverMode(false)
    setConfirmOpen(false)
    setReport(null)
    setReportLoading(false)
    setReportEnhancing(false)
    setReportError('')
    changeInteraction('waiting')
  }

  const prepareWorkspaceFlow = (material, link) => {
    reset()
    setWorkspaceLink(link)
    if (material?.summary) {
      setFileName(material.fileName)
      setResumeOrigin(material.origin || null)
      applySummary(material.summary, sessionRef.current, { fromWorkspace: true })
    }
  }

  const handleSaveSettings = (next, { sharedConfigured = false } = {}) => {
    aiSettingsRef.current = next
    setReportEnhancing(false)
    saveAISettings(next)
    setAiSettings(next)
    if (sharedConfigured) {
      ++sharedCheck.current // 避免较早的状态查询覆盖刚收到的写入确认。
      setSharedStatus('ready')
    } else setSettingsOpen(false)
  }

  const replayQuestion = (message) => {
    if (!['waiting', 'closing'].includes(interactionRef.current)) return
    void playVoice(message.text, { role: 'interviewer', tier: message.tier || tierRef.current, manual: true })
  }

  return {
    workspaceLink, setWorkspaceLink, intakeSourceId, prepareWorkspaceFlow, practiceId: practiceIdRef.current,
    stage, parsing, parseInfo, fileName, error, summary, resumeOrigin,
    mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty, directTopic, setDirectTopic, jdText, setJdText, jdRequirements, setJdRequirements,
    lockedSettings, messages, interaction, recording, micActivity, seconds, interim, streamingText, draft, setDraft, speechNotice,
    tier, answerCount, voicePreferences, voiceActivity, voiceNotice, updateVoicePreferences, stopVoice, gender, setGender, spokenChars,
    soundOn: voicePreferences.autoRead, toggleSound: () => updateVoicePreferences({ autoRead: !voicePreferencesRef.current.autoRead }),
    confirmOpen, setConfirmOpen, settingsOpen, setSettingsOpen, aiSettings, effectiveSettings, cloudActive, sharedStatus, refreshSharedStatus,
    report, reportLoading, reportEnhancing, reportError, redos, saveRedo, history, historyError, removeHistory,
    requirementCoverage: stage === 'report' ? coverageFor(lockedSettings, roundsRef.current) : [],
    satisfaction, roundFeedback, celebration, proceedFromCelebration, demoRunning, aiTakeover, toggleAiTakeover,
    robotHint, hintLoading, requestHint,
    robotState: hintLoading ? 'think' : aiTakeover ? 'talk' : robotHint ? 'hint' : 'idle',
    roundsRef,
    handleFile, handleSample, handleAgentResume, handlePasteResume, handleEditResume, handleDrop, startInterview, startAutoDemo, submitAnswer, toggleMic,
    confirmEnd, reset, handleSaveSettings, replayQuestion, generateReport,
  }
}
