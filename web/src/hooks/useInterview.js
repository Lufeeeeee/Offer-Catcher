// 面试会话状态机：简历解析、面试问答、语音通道、自动调档、复盘报告的全部状态与副作用
// 远程模型为主路径（含输出校验与会话级熔断），本地规则引擎兜底；会话 ID 校验保证重置后旧请求不污染新会话。
import { useEffect, useRef, useState } from 'react'
// pdf.js（pdfjs-dist，约数 MB）按需动态加载，避免拖慢首屏；仅在上传/示例解析时 import
import {
  DEMO_ANSWERS,
  DEMO_QUESTIONS,
  SATISFACTION_START,
  answerQuality,
  autoAdjust,
  autoTierRange,
  difficultyById,
  firstQuestion,
  followUp,
  interviewerReaction,
  nextSatisfaction,
  resolveRole,
  scoreSession,
} from '../lib/engine'
import {
  isRemoteBlocked,
  isRemoteReady,
  loadAISettings,
  remoteAssessment,
  remoteCoachNarrative,
  remoteQuestion,
  researchRole,
  resetRemoteBreaker,
  saveAISettings,
} from '../lib/ai'
import { fetchCloudConfig, loadCachedCloudConfig } from '../lib/cloudConfig'
import { matchRoleKnowledge } from '../lib/roleKnowledge'
import { clearSession, loadSession, saveSession } from '../lib/session'
import { asrSupported, cancelSpeech, createRecognizer, speak } from '../lib/speech'
import { uid, wait } from '../lib/utils'

export default function useInterview() {
  const savedRef = useRef(loadSession())
  const saved = savedRef.current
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
  const [lockedSettings, setLockedSettings] = useState(saved?.lockedSettings || null)
  const [messages, setMessages] = useState(saved?.messages || [])
  const [interaction, setInteraction] = useState('waiting')
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [interim, setInterim] = useState('')
  const [streamingText, setStreamingText] = useState('')
  const [draft, setDraft] = useState('')
  const [tier, setTier] = useState(saved?.tier ?? 2)
  const [answerCount, setAnswerCount] = useState(saved?.answerCount || 0)
  const [soundOn, setSoundOn] = useState(true)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiSettings, setAiSettings] = useState(() => loadAISettings())
  const [cloudConfig, setCloudConfig] = useState(() => loadCachedCloudConfig())
  const [report, setReport] = useState(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportEnhancing, setReportEnhancing] = useState(false)
  const [reportError, setReportError] = useState('')
  const [satisfaction, setSatisfaction] = useState(saved?.satisfaction ?? SATISFACTION_START)
  const [celebration, setCelebration] = useState(false)
  const [demoRunning, setDemoRunning] = useState(false)

  const sessionRef = useRef(0)
  const roundsRef = useRef(saved?.rounds || [])
  const askedRef = useRef(new Set(saved?.asked || []))
  const currentQRef = useRef(saved?.currentQ || '')
  const tierRef = useRef(saved?.tier ?? 2)
  const closingPendingRef = useRef(saved?.closingPending || false)
  const upStreakRef = useRef(saved?.upStreak || 0)
  const downStreakRef = useRef(saved?.downStreak || 0)
  const lockedRef = useRef(saved?.lockedSettings || null)
  const summaryRef = useRef(saved?.summary || null)
  const roleBriefRef = useRef(saved?.roleBrief || null)
  const recognizerRef = useRef(null)
  const recordingRef = useRef(false)
  const interactionRef = useRef('waiting')
  const soundOnRef = useRef(true)
  const aiSettingsRef = useRef(aiSettings)
  const satisfactionRef = useRef(saved?.satisfaction ?? SATISFACTION_START)
  const demoBusyRef = useRef(false)
  const chatRef = useRef(null)

  useEffect(() => { soundOnRef.current = soundOn; if (!soundOn) cancelSpeech() }, [soundOn])
  // 本地未配置密钥时自动启用管理员共享配置（只进内存，不写 localStorage，本地配置优先）
  const cloudActive = !aiSettings.apiKey?.trim() && !!cloudConfig?.apiKey
  const effectiveSettings = cloudActive
    ? { ...aiSettings, provider: 'remote', baseURL: cloudConfig.baseURL, apiKey: cloudConfig.apiKey, model: cloudConfig.model }
    : aiSettings

  useEffect(() => { aiSettingsRef.current = effectiveSettings }, [effectiveSettings])
  useEffect(() => {
    let alive = true
    fetchCloudConfig().then((cfg) => { if (alive) setCloudConfig(cfg) })
    return () => { alive = false }
  }, [])

  const changeInteraction = (value) => { interactionRef.current = value; setInteraction(value) }

  useEffect(() => {
    if (interaction !== 'recording') return undefined
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [interaction])

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, interaction, interim, stage])

  // 会话持久化：刷新可断点续练。面试仅在「等待回答」边界写入，避免恢复到出题中途造成重复轮次
  useEffect(() => {
    if (lockedSettings?.demo || !summary || !['configure', 'interview', 'report'].includes(stage)) {
      clearSession()
      return
    }
    if (stage === 'interview' && interaction !== 'waiting') return
    saveSession({
      v: 1,
      stage: satisfaction >= 100 ? 'report' : stage,
      summary, fileName, mode, company, role, difficulty,
      lockedSettings, messages, tier, answerCount, satisfaction,
      rounds: roundsRef.current,
      asked: [...askedRef.current],
      currentQ: currentQRef.current,
      roleBrief: roleBriefRef.current,
      closingPending: closingPendingRef.current,
      upStreak: upStreakRef.current,
      downStreak: downStreakRef.current,
    })
  }, [stage, summary, fileName, mode, company, role, difficulty, lockedSettings, messages, tier, answerCount, satisfaction, interaction])

  // 恢复：报告页需重新生成（报告本身不持久化）；StrictMode 下用 ref 守卫只执行一次
  const didRestoreRef = useRef(false)
  useEffect(() => {
    if (didRestoreRef.current) return
    didRestoreRef.current = true
    if (saved?.stage === 'report') generateReport()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySummary = (parsed, id) => {
    if (id !== sessionRef.current) return
    summaryRef.current = parsed
    setSummary(parsed)
    setParsing(false)
    setParseInfo('')
    setStage('configure')
  }

  const handleFile = async (file) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('仅支持 PDF 文件，请重新选择。')
      return
    }
    const id = ++sessionRef.current
    setFileName(file.name)
    setParsing(true)
    setError('')
    setParseInfo('')
    setStage('upload')
    try {
      const { extractPdfText, parseResume } = await import('../lib/pdf')
      const text = await extractPdfText(file, (page, total) => {
        if (id === sessionRef.current) setParseInfo(`正在读取第 ${page} / ${total} 页`)
      })
      if (id !== sessionRef.current) return
      if (!text.trim()) throw new Error('未提取到文本，可能是扫描件或图片型 PDF，请换用文字版 PDF。')
      applySummary(parseResume(text), id)
    } catch (err) {
      if (id !== sessionRef.current) return
      setParsing(false)
      setParseInfo('')
      setError(err.message || '解析失败，请重试或换用其他 PDF。')
    }
  }

  const handleSample = async () => {
    const id = ++sessionRef.current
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

  // 简历 Agent 生成的纯文本：无需 pdfjs，直接解析进入面试配置
  const handleAgentResume = async (text, name) => {
    const id = ++sessionRef.current
    setParsing(true)
    setError('')
    setParseInfo('简历 Agent 生成')
    setStage('upload')
    const { parseResume } = await import('../lib/resumeParse')
    setFileName(name)
    await wait(450)
    if (id !== sessionRef.current) return
    applySummary(parseResume(text), id)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    handleFile(event.dataTransfer.files?.[0])
  }

  const startInterview = async (override) => {
    const settings = override || { companyMode: mode, company: company.trim(), role: role.trim(), difficulty }
    resetRemoteBreaker()
    lockedRef.current = settings
    setLockedSettings(settings)
    const id = ++sessionRef.current
    roundsRef.current = []
    askedRef.current = new Set()
    closingPendingRef.current = false
    upStreakRef.current = 0
    downStreakRef.current = 0
    setAnswerCount(0)
    satisfactionRef.current = SATISFACTION_START
    setSatisfaction(SATISFACTION_START)
    setCelebration(false)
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

    // 出题前先研究岗位真实职责：联网检索优先，不可用时回退本地岗位知识库，绝不无头绪提问
    // 演示模式走固定问答脚本：不联网研究、不走远程随机出题，保证每次播放完全一致
    const researchRoleName = resolveRole(summaryRef.current, settings)
    let roleBrief = null
    if (settings.demo) {
      roleBrief = matchRoleKnowledge(researchRoleName)
    } else {
      roleBrief = await researchRole(researchRoleName, aiSettingsRef.current)
      if (id !== sessionRef.current) return
      if (!roleBrief) roleBrief = matchRoleKnowledge(researchRoleName)
    }
    roleBriefRef.current = roleBrief

    let question = null
    if (settings.demo) {
      question = DEMO_QUESTIONS[0]
    } else {
      const firstResult = await remoteQuestion({ aiSettings: aiSettingsRef.current, summary: summaryRef.current, settings, tier: startTier, history: [], asked: askedRef.current, roleBrief, onStream: (text) => { if (id === sessionRef.current) setStreamingText(text) } })
      if (id !== sessionRef.current) return
      question = firstResult?.question || null
      if (!question) {
        question = firstQuestion(summaryRef.current, settings, startTier, roleBrief)
      }
    }
    currentQRef.current = question
    askedRef.current.add(question)
    setStreamingText('')
    setMessages([{ id: uid(), role: 'ai', text: question, tier: startTier }])
    changeInteraction('asking')
    await speak(question, { role: 'interviewer', tier: startTier, enabled: soundOnRef.current })
    if (id !== sessionRef.current) return
    changeInteraction('waiting')
  }

  const submitAnswer = async (text) => {
    const answer = text.trim()
    if (!answer) return
    if (!['waiting', 'transcribing'].includes(interactionRef.current)) return
    const id = sessionRef.current
    const settings = lockedRef.current
    const quality = answerQuality(answer, resolveRole(summaryRef.current, settings))
    const roundTier = tierRef.current
    roundsRef.current.push({ q: currentQRef.current, a: answer, tier: roundTier, quality })
    setAnswerCount(roundsRef.current.length)
    setMessages((current) => [...current, { id: uid(), role: 'user', text: answer }])
    setDraft('')
    setInterim('')

    changeInteraction('thinking')
    const remoteActive = !settings.demo && isRemoteReady(aiSettingsRef.current) && !isRemoteBlocked()

    let next = null
    let nextTopic = null
    let remoteScore = null
    if (remoteActive && !closingPendingRef.current) {
      const result = await remoteQuestion({ aiSettings: aiSettingsRef.current, summary: summaryRef.current, settings, tier: tierRef.current, history: roundsRef.current, asked: askedRef.current, roleBrief: roleBriefRef.current, onStream: (text) => { if (id === sessionRef.current) setStreamingText(text) } })
      if (id !== sessionRef.current) return
      if (result) {
        next = result.question
        remoteScore = result.score
        nextTopic = roundsRef.current.length >= 8 ? 'closing' : null
      }
    } else if (!remoteActive) {
      await wait(550)
      if (id !== sessionRef.current) return
    }
    setStreamingText('')

    // 满意度：大模型评分优先（简洁但正确的回答不再被本地关键词分误伤），无远程分时回退本地；满 100 自动结束并庆祝
    const effectiveQuality = remoteScore != null ? { ...quality, score: remoteScore } : quality
    const nextSat = nextSatisfaction(satisfactionRef.current, effectiveQuality, roundTier)
    satisfactionRef.current = nextSat
    setSatisfaction(nextSat)
    if (nextSat >= 100) {
      hireFinish()
      return
    }

    // 收尾问题已回答：自动弹出结束确认，不再生成下一问
    if (closingPendingRef.current) {
      closingPendingRef.current = false
      changeInteraction('waiting')
      setConfirmOpen(true)
      return
    }
    let localStream = false
    if (!next) {
      // 演示模式：下一问取固定脚本（与已答轮数一一对应），取不到才回退本地追问
      const scripted = settings.demo ? DEMO_QUESTIONS[roundsRef.current.length] : null
      if (scripted) {
        next = scripted
      } else {
        const fu = followUp({ summary: summaryRef.current, settings, tier: tierRef.current, answer, quality, asked: askedRef.current })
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

    // 逐轮人格化点评前缀（演示保持固定脚本，不加注）；地狱档不满意说「对不起，下一位」后继续追问，不结束面试
    const reaction = settings.demo ? '' : interviewerReaction(roundTier, effectiveQuality, roundsRef.current.length)
    const fullText = reaction + next
    // 本地兜底流式：逐字 typewriter 写入 thinking 气泡再落消息；远程路径已由 onStream 流式出问题
    if (localStream) {
      for (let i = 1; i <= fullText.length; i += 1) {
        if (id !== sessionRef.current) return
        setStreamingText(fullText.slice(0, i))
        await wait(16)
      }
      if (id !== sessionRef.current) return
    }
    setStreamingText('')
    closingPendingRef.current = nextTopic === 'closing'
    currentQRef.current = next
    askedRef.current.add(next)
    setMessages((current) => [...current, { id: uid(), role: 'ai', text: fullText, tier: tierRef.current }])
    changeInteraction('asking')
    await speak(fullText, { role: 'interviewer', tier: tierRef.current, enabled: soundOnRef.current })
    if (id !== sessionRef.current) return
    changeInteraction('waiting')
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
      for (let round = 0; round < 6; round++) {
        const deadline = Date.now() + 30000
        while (interactionRef.current !== 'waiting') {
          if (id !== sessionRef.current || satisfactionRef.current >= 100) return
          if (Date.now() > deadline) return
          await wait(200)
        }
        if (id !== sessionRef.current || satisfactionRef.current >= 100) return
        await wait(600)
        const answer = DEMO_ANSWERS[round % DEMO_ANSWERS.length]
        for (let i = 1; i <= answer.length; i++) {
          if (id !== sessionRef.current) return
          setDraft(answer.slice(0, i))
          await wait(24)
        }
        await wait(350)
        if (id !== sessionRef.current) return
        await submitAnswer(answer)
        if (id !== sessionRef.current || satisfactionRef.current >= 100) return
      }
    } finally {
      demoBusyRef.current = false
      setDemoRunning(false)
    }
  }

  const toggleMic = () => {
    if (interactionRef.current === 'recording') {
      recordingRef.current = false
      recognizerRef.current?.stop()
      return
    }
    if (interactionRef.current !== 'waiting') return
    if (!asrSupported) {
      return
    }
    const id = sessionRef.current
    changeInteraction('recording')
    recordingRef.current = true
    setRecording(true)
    setSeconds(0)
    setInterim('')
    recognizerRef.current = createRecognizer({
      onResult: (finalText, interimText) => setInterim(finalText + interimText),
      onEnd: (finalText) => {
        recordingRef.current = false
        recognizerRef.current = null
        setRecording(false)
        if (id !== sessionRef.current) return
        const textValue = finalText.trim()
        if (!textValue) {
          setInterim('')
          changeInteraction('waiting')
          return
        }
        changeInteraction('transcribing')
        submitAnswer(textValue)
      },
      onError: (err) => {
        recordingRef.current = false
        recognizerRef.current = null
        setRecording(false)
        setInterim('')
        if (id !== sessionRef.current) return
        changeInteraction('waiting')
      },
      shouldContinue: () => recordingRef.current,
    })
    try {
      recognizerRef.current.start()
    } catch {
      recordingRef.current = false
      recognizerRef.current = null
      setRecording(false)
      changeInteraction('waiting')
    }
  }

  const generateReport = async () => {
    const rounds = roundsRef.current
    const settings = lockedRef.current
    const id = sessionRef.current
    if (!rounds.length) {
      setReport({ insufficient: true })
      return
    }
    setReportError('')
    // 本地优先：立即给出本地证据报告，避免远程评估/叙述串行等待造成数十秒空白
    const localReport = scoreSession(rounds, settings, tierRef.current, summaryRef.current, null)
    setReport(localReport)
    setReportLoading(false)
    if (!isRemoteReady(aiSettingsRef.current) || isRemoteBlocked()) return
    // 远程异步增强：先融合语义评分，再叠加教练叙述；失败保留本地报告，不打断用户
    setReportEnhancing(true)
    try {
      const assessments = await remoteAssessment({ aiSettings: aiSettingsRef.current, summary: summaryRef.current, settings, rounds })
      if (id !== sessionRef.current) return
      const scored = scoreSession(rounds, settings, tierRef.current, summaryRef.current, assessments)
      setReport(scored)
      const remote = await remoteCoachNarrative({ aiSettings: aiSettingsRef.current, summary: summaryRef.current, settings, rounds, localReport: scored })
      if (id !== sessionRef.current) return
      if (remote) {
        setReport({
          ...scored,
          highlights: remote.highlights,
          improvements: remote.improvements,
          suggestions: remote.suggestions?.length ? remote.suggestions : scored.suggestions,
          star: { ...scored.star, ...remote.star },
        })
      }
    } catch {
      // 远程增强失败：本地报告已可用，静默保留
    } finally {
      if (id === sessionRef.current) setReportEnhancing(false)
    }
  }

  // 满意度满 100：自动结束面试（无需确认），先弹烟花庆祝「恭喜你被入职了」，再进入复盘
  const hireFinish = () => {
    ++sessionRef.current
    recognizerRef.current?.abort()
    recordingRef.current = false
    recognizerRef.current = null
    cancelSpeech()
    setConfirmOpen(false)
    setRecording(false)
    setInterim('')
    changeInteraction('waiting')
    setCelebration(true)
    speak('恭喜你，满意度达到满分，你被录用了！接下来我会为你做一次复盘。', { role: 'coach', enabled: soundOnRef.current })
  }

  const proceedFromCelebration = () => {
    setCelebration(false)
    setStage('report')
    setReport(null)
    setReportError('')
    generateReport()
  }

  const confirmEnd = () => {
    ++sessionRef.current
    recognizerRef.current?.abort()
    recordingRef.current = false
    recognizerRef.current = null
    cancelSpeech()
    setConfirmOpen(false)
    setRecording(false)
    setInterim('')
    changeInteraction('waiting')
    setStage('report')
    setReport(null)
    setReportError('')
    speak('好的，今天的面试就到这里。接下来我会根据刚才的回答，为你做一次复盘。', { role: 'coach', enabled: soundOnRef.current })
    generateReport()
  }

  const reset = () => {
    ++sessionRef.current
    resetRemoteBreaker()
    clearSession()
    recognizerRef.current?.abort()
    recordingRef.current = false
    recognizerRef.current = null
    cancelSpeech()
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
    setCelebration(false)
    setDemoRunning(false)
    setConfirmOpen(false)
    setReport(null)
    setReportLoading(false)
    setReportEnhancing(false)
    setReportError('')
    changeInteraction('waiting')
  }

  const handleSaveSettings = (next) => {
    saveAISettings(next)
    setAiSettings(next)
    setSettingsOpen(false)
  }

  const replayQuestion = (message) => {
    speak(message.text, { role: 'interviewer', tier: message.tier || tierRef.current, enabled: true })
  }

  return {
    stage, parsing, parseInfo, fileName, error, summary,
    mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty,
    lockedSettings, messages, interaction, recording, seconds, interim, streamingText, draft, setDraft,
    tier, answerCount, soundOn, toggleSound: () => setSoundOn((value) => !value),
    confirmOpen, setConfirmOpen, settingsOpen, setSettingsOpen, aiSettings, effectiveSettings, cloudActive,
    report, reportLoading, reportEnhancing, reportError,
    satisfaction, celebration, proceedFromCelebration, demoRunning,
    roundsRef, chatRef,
    handleFile, handleSample, handleAgentResume, handleDrop, startInterview, startAutoDemo, submitAnswer, toggleMic,
    confirmEnd, reset, handleSaveSettings, replayQuestion, generateReport,
  }
}
