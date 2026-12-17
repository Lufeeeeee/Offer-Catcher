import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { ArrowDown, Brain, Briefcase, Ear, FileText, Lightbulb, MessageSquare, Mic, Play, Send, SlidersHorizontal, Square, User, X } from 'lucide-react'
import VoiceControls from './VoiceControls'
import { formatRecordingTime } from '../lib/voicePreferences'
import { difficultyById, tierLabel } from '../lib/engine'
import { asrSupported, ttsSupported } from '../lib/speech'
import { cx } from '../lib/utils'
import { useKeyboardViewport } from '../hooks/useKeyboardViewport'
import './practiceStages.css'

const STATUS = {
  asking: { icon: MessageSquare, text: '面试官正在提问' },
  waiting: { icon: Ear, text: '等待你的回答' },
  recording: { icon: Mic, text: '语音回答' },
  thinking: { icon: Brain, text: '面试官正在准备下一问' },
  closing: { icon: FileText, text: '本轮问答已完成' },
}
const MIC_LABELS = {
  connecting: ['等待麦克风连接', '如浏览器弹出权限提示，请允许麦克风访问。'],
  listening: ['麦克风已接通', '请开始说话。'],
  sound: ['检测到声音', '请继续说话。'],
  speech: ['正在识别讲话', '识别结果会先进入草稿。'],
  transcribing: ['正在整理转写', '结束后可核对文字再发送。'],
}
const VOICE_HELP = asrSupported ? '语音转写先进入草稿，由你核对后发送。语音识别服务可能需要联网。' : '此浏览器不支持语音识别，可以用文字完成全部练习。'
const toolButton = 'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-control px-2.5 text-xs font-medium text-muted hover:bg-paper hover:text-ink disabled:cursor-not-allowed disabled:opacity-50'

function InterviewerProfile({ avatarSrc, gender, onGenderChange, tier, settings, voicePreferences, onVoicePreferencesChange }) {
  return (
    <div className="space-y-4">
      <div className="text-center">
        <img src={avatarSrc} loading="lazy" alt={gender === 'female' ? '女面试官' : '男面试官'} className="mx-auto aspect-square w-28 rounded-full object-cover object-[50%_22%] ring-4 ring-paper lg:w-40" />
        <div className="mt-4 inline-flex rounded-full border border-line bg-paper p-0.5" role="group" aria-label="切换面试官性别">
          {[['female', '女'], ['male', '男']].map(([value, label]) => (
            <button key={value} type="button" onClick={() => onGenderChange(value)} aria-pressed={gender === value}
              className={cx('min-h-11 rounded-full px-5 text-xs font-medium transition-colors', gender === value ? 'bg-[#29465e] text-white' : 'text-muted hover:text-ink')}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <dl className="space-y-2 border-y border-line py-3 text-xs leading-5">
        <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">面试难度</dt><dd className="font-medium">{difficultyById(settings.difficulty).label}</dd></div>
        {settings.difficulty === 'auto' && <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">当前强度</dt><dd className="font-medium">{tierLabel(tier)}</dd></div>}
      </dl>
      <VoiceControls preferences={voicePreferences} onChange={onVoicePreferencesChange} />
      <p className="text-xs leading-5 text-muted">{VOICE_HELP}</p>
    </div>
  )
}

// Only scroll this transcript, never its page. A long question starts at its first line.
function useTranscript(latestKey) {
  const viewport = useRef(null)
  const list = useRef(null)
  const following = useRef(true)
  const previousKey = useRef(null)
  const [unread, setUnread] = useState(false)
  const track = useCallback(() => {
    const node = viewport.current
    if (!node) return
    following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
    if (following.current) setUnread(false)
  }, [])
  const jump = useCallback(() => {
    const node = viewport.current
    const last = list.current?.lastElementChild
    if (!node || !last) return
    node.scrollTop = Math.min(last.offsetTop, node.scrollHeight - node.clientHeight)
    track()
    setUnread(false)
  }, [track])
  useLayoutEffect(() => {
    if (following.current) jump()
    else if (latestKey && previousKey.current !== latestKey) setUnread(true)
    previousKey.current = latestKey
  }, [latestKey, jump])
  useEffect(() => {
    const node = viewport.current
    if (!node || typeof ResizeObserver === 'undefined') return
    // Follow actual line/viewport resizing, not every streamed character.
    const observer = new ResizeObserver(() => { if (following.current) jump() })
    observer.observe(node)
    if (list.current) observer.observe(list.current)
    return () => observer.disconnect()
  }, [jump])
  return { viewport, list, track, jump, unread, following }
}

export default function InterviewStage({
  messages, settings, tier, interaction, recording, micActivity, seconds, interim, streamingText, draft, setDraft,
  onMic, onSend, onEnd, onSpeak, demoRunning, speechNotice, answerCount,
  voicePreferences, voiceActivity, voiceNotice, onVoicePreferencesChange, onStopVoice,
  gender, onGenderChange, spokenChars, aiTakeover, onAiTakeover,
  robotHint, robotState, hintLoading, onRequestHint, satisfaction, roundFeedback,
}) {
  const reduce = useReducedMotion()
  const room = useRef(null)
  const settingsDialog = useRef(null)
  const initialCount = useRef(messages.length)
  const waiting = interaction === 'waiting'
  const voiceActive = voiceActivity === 'playing' || voiceActivity === 'starting'
  const canReplay = !demoRunning && (waiting || interaction === 'closing') && voicePreferences.volume > 0
  const micLabel = MIC_LABELS[micActivity] || MIC_LABELS.connecting
  const micReceivesSound = micActivity === 'sound' || micActivity === 'speech'
  const pose = voiceActivity === 'playing' ? 'speaking' : interaction === 'thinking' ? 'reading'
    : interaction === 'closing' ? 'writing' : waiting || recording ? 'listening' : ''
  const avatarSrc = `/avatars/interviewer-${gender}${pose ? `-${pose}` : ''}.webp`
  const context = [settings.companyMode === 'company' ? settings.company : '通用面试', settings.role,
    settings.requirements?.length ? '按岗位要求提问' : '基于简历追问'].filter(Boolean).join(' · ')
  const status = STATUS[interaction] || STATUS.waiting
  const StatusIcon = status.icon
  const statusText = interaction === 'thinking' && !messages.length ? '正在准备第一道题'
    : voiceActive ? (voiceActivity === 'playing' ? '正在朗读题目' : '正在准备朗读')
      : waiting && aiTakeover ? '威威正在代答' : waiting && demoRunning ? '自动演示作答中' : status.text

  const last = messages.at(-1)
  const stream = !reduce && interaction === 'thinking' ? streamingText : ''
  const hint = (waiting || recording) && (hintLoading ? '威威正在整理作答思路…' : robotHint)
  const latestKey = hint ? `${last?.id}-${hintLoading ? 'pending' : 'hint'}` : stream ? `${last?.id}-stream` : last?.id
  const transcript = useTranscript(latestKey)
  const sendDraft = () => {
    if (!waiting || !draft.trim() || demoRunning || aiTakeover) return
    transcript.following.current = true
    onSend()
  }

  useKeyboardViewport(room)

  const profile = <InterviewerProfile {...{ avatarSrc, gender, onGenderChange, tier, settings, voicePreferences, onVoicePreferencesChange }} />
  return (
    <section ref={room} className="practice-room practice-stage-enter">
      <aside className="oc-panel chat-scroll hidden min-h-0 self-start overflow-y-auto p-5 lg:block lg:max-h-full">
        <h2 className="mb-4 text-sm font-semibold">面试官</h2>
        {profile}
      </aside>
      <div className="practice-conversation bg-white lg:rounded-panel lg:border lg:border-line lg:shadow-card">
        <header className="border-b border-line px-3 py-2 sm:px-5 lg:px-6 lg:py-3">
          <div className="flex min-w-0 items-center gap-2">
            <img src={avatarSrc} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover object-[50%_22%] lg:hidden" />
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-semibold tracking-tight">模拟面试进行中</h1>
              <p title={context} className="truncate text-xs leading-5 text-muted">{context}</p>
            </div>
            <button type="button" onClick={() => settingsDialog.current?.showModal()} aria-label="面试官与语音设置" aria-haspopup="dialog" className="oc-btn oc-btn-ghost shrink-0 px-2.5 lg:hidden">
              <SlidersHorizontal size={15} /> 设置
            </button>
            <button type="button" onClick={onEnd} className="oc-btn shrink-0 border border-line px-2.5 text-muted hover:border-danger-line hover:bg-danger-soft hover:text-danger">
              {interaction === 'closing' ? '查看复盘' : '结束面试'}
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 tabular-nums">
            <span role="status" className={cx('mr-auto inline-flex items-center gap-1.5 font-medium', recording ? 'text-danger' : waiting ? 'text-coach' : 'text-[#29465e]')}>
              <StatusIcon size={13} aria-hidden="true" /> {demoRunning && !waiting ? `演示：${statusText}` : statusText}
            </span>
            <span className="text-muted">已答 {answerCount} 轮</span>
            <div role="meter" aria-label="练习反馈（不是面试成绩）" aria-valuemin={0} aria-valuemax={100} aria-valuenow={satisfaction} className="flex items-center gap-1.5">
              <span className="text-muted">练习反馈</span>
              <span aria-hidden="true" className="inline-flex h-1.5 w-6 overflow-hidden rounded-full bg-track sm:w-12">
                <span className="h-full rounded-full bg-coach motion-safe:transition-[width] motion-safe:duration-150" style={{ width: `${satisfaction}%` }} />
              </span>
              <strong className="font-semibold">{satisfaction}/100</strong>
            </div>
            {roundFeedback && <p role="status" className="basis-full text-muted">
              <strong className={roundFeedback.delta > 0 ? 'text-coach' : 'text-ink'}>本轮 {roundFeedback.delta > 0 ? '+' : ''}{roundFeedback.delta}</strong>
              <span> · {tierLabel(roundFeedback.tier)}档 · {roundFeedback.basis}</span>
            </p>}
          </div>
        </header>

        <div className="relative min-h-0 min-w-0">
          <div ref={transcript.viewport} onScroll={transcript.track} tabIndex={0} role="region" aria-label="面试对话记录" className="chat-scroll h-full overflow-y-auto px-3 py-4 sm:px-5 lg:p-6">
            <div ref={transcript.list} className="relative mx-auto max-w-[760px] space-y-4">
              {messages.map((message, index) => {
                const interviewer = message.role === 'ai'
                const reading = !reduce && interviewer && interaction === 'asking' && voiceActivity === 'playing' && message.id === last?.id
                return (
                  <div key={message.id} className={cx('flex items-start gap-2', !interviewer && 'flex-row-reverse', index >= initialCount.current && 'practice-new-message')}>
                    <span aria-hidden="true" className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8', interviewer ? 'bg-[#29465e] text-white' : 'bg-accent-soft text-accent')}>
                      {interviewer ? <Briefcase size={14} /> : <User size={14} />}
                    </span>
                    <div className={cx('min-w-0 max-w-[88%]', !interviewer && 'flex flex-col items-end')}>
                      <div className={cx('whitespace-pre-wrap rounded-inset px-3.5 py-2.5 text-sm leading-6 [overflow-wrap:anywhere]', interviewer ? 'rounded-tl-[4px] bg-paper text-ink' : 'rounded-tr-[4px] bg-accent text-white')}>
                        <span className="sr-only">{interviewer ? '面试官：' : '你的回答：'}</span>
                        {reading ? <><span className="text-[#29465e] underline decoration-[#b6c8d7] underline-offset-4">{message.text.slice(0, spokenChars)}</span>{message.text.slice(spokenChars)}</> : message.text}
                      </div>
                      {interviewer && ttsSupported && <button type="button" onClick={() => onSpeak(message)} disabled={!canReplay}
                        title={voicePreferences.volume === 0 ? '请先调高朗读音量' : undefined} className="inline-flex min-h-11 items-center gap-1.5 rounded px-1 text-xs text-muted hover:text-accent disabled:opacity-50">
                        <Play size={11} aria-hidden="true" /> 重播题目
                      </button>}
                    </div>
                  </div>
                )
              })}
              {stream && <div className="mr-5 w-fit whitespace-pre-wrap rounded-inset rounded-tl-[4px] bg-paper px-3.5 py-2.5 text-sm leading-6 [overflow-wrap:anywhere]" aria-label="正在写入的题目">{stream}</div>}
              {hint && <aside aria-label="威威的作答提示" role="status" className="ml-9 border-l-2 border-accent bg-accent-soft px-3 py-2 text-sm leading-6 [overflow-wrap:anywhere]">
                <strong className="block text-xs text-accent">威威的作答提示</strong>{hint}
              </aside>}
            </div>
          </div>
          <p className="sr-only" aria-live={voiceActive ? 'off' : 'polite'}>{last?.role === 'ai' ? last.text : ''}</p>
          {transcript.unread && <button type="button" onClick={() => { transcript.jump(); transcript.viewport.current?.focus({ preventScroll: true }) }} className="oc-btn oc-btn-ghost absolute bottom-2 right-3 shadow-sm"><ArrowDown size={14} /> 查看新消息</button>}
        </div>

        <footer className="practice-composer border-t border-line bg-surface-2 px-3 pt-2 sm:px-5 lg:px-6">
          {(voiceActive || voiceNotice || speechNotice) && <div className="chat-scroll mb-2 max-h-24 space-y-1 overflow-y-auto text-xs leading-5 text-muted [overflow-wrap:anywhere]">
            {voiceActive && <button type="button" onClick={onStopVoice} className="inline-flex min-h-11 items-center gap-2 rounded-control bg-accent-soft px-3 font-medium text-accent"><Square size={12} />{interaction === 'asking' && !demoRunning ? '跳过朗读，立即作答' : '停止朗读'}</button>}
            {voiceNotice && <p role="status">{voiceNotice}</p>}
            {speechNotice && <p role="status">{speechNotice}</p>}
          </div>}
          {recording ? (
            <div className="flex items-center gap-3 py-1">
              <button type="button" onClick={onMic} disabled={micActivity === 'transcribing'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger text-white disabled:opacity-50"
                aria-label={micActivity === 'connecting' && !seconds && !interim ? '取消录音' : '结束录音'}><Square size={16} fill="currentColor" /></button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p role="status" className="flex items-center gap-2 text-xs font-medium"><span aria-hidden="true" className={cx('h-2 w-2 rounded-full', micReceivesSound ? 'bg-coach' : 'bg-danger/50')} />{micLabel[0]}</p>
                  <span className="text-xs tabular-nums text-danger" aria-label="录音时间">{formatRecordingTime(seconds)}</span>
                </div>
                <p className="mt-1 max-h-16 overflow-y-auto text-xs leading-5 text-muted [overflow-wrap:anywhere]">{interim || micLabel[1]}</p>
              </div>
            </div>
          ) : (
            <textarea value={reduce && (aiTakeover || demoRunning) ? '' : draft} onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); sendDraft() }
              }}
              rows={2} aria-label="回答草稿" disabled={!waiting || demoRunning || aiTakeover}
              placeholder={aiTakeover || demoRunning ? '自动回答将出现在面试记录中' : waiting ? '输入你的回答，Enter 发送…' : '回答草稿'}
              className="practice-answer block w-full resize-none rounded-control border border-line bg-white px-3 py-2 text-base leading-5 placeholder:text-text-subtle focus:border-accent disabled:bg-paper sm:text-sm" />
          )}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
            <div className="flex flex-wrap items-center gap-0.5">
              <button type="button" onClick={onAiTakeover} disabled={demoRunning} aria-pressed={aiTakeover} title={aiTakeover ? '停止 AI 代答，切回手动输入' : '让威威代替你逐轮回答'} className={`${toolButton} !pl-0`}>
                <img src={`/robot/robot-${robotState || 'idle'}.webp`} alt="" className="h-8 w-8 object-contain" /> {aiTakeover ? '停止代答' : '威威代答'}
              </button>
              <button type="button" onClick={onRequestHint} disabled={demoRunning || aiTakeover || hintLoading || !waiting} title="针对当前问题给作答思路" className={toolButton}><Lightbulb size={15} /> 提示</button>
            </div>
            {!recording && <div className="flex items-center gap-1.5">
              <button type="button" onClick={onMic} disabled={!waiting || !asrSupported || demoRunning || aiTakeover} aria-label="语音回答" aria-describedby="practice-voice-help" title={VOICE_HELP} className={`${toolButton} min-w-11 border border-line bg-white`}><Mic size={17} /><span className="hidden sm:inline">语音回答</span></button>
              <button type="button" onClick={sendDraft} disabled={!waiting || !draft.trim() || demoRunning || aiTakeover} aria-label="发送回答" className="oc-btn oc-btn-primary shrink-0 disabled:cursor-not-allowed"><Send size={15} /> 发送</button>
            </div>}
          </div>
          <p id="practice-voice-help" className="mt-0.5 text-xs leading-4 text-muted">{asrSupported ? '语音转写可能联网，先核对草稿再发送。' : '此设备不支持语音转写，可用文字作答。'}</p>
        </footer>
      </div>
      <dialog ref={settingsDialog} aria-label="面试官与语音设置" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
        className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-card bg-white p-0 text-ink shadow-float backdrop:bg-ink/40">
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">面试官与语音设置</h2>
            <button type="button" onClick={() => settingsDialog.current?.close()} className={`${toolButton} min-w-11`} aria-label="关闭面试设置"><X size={17} /></button>
          </div>
          {profile}
        </div>
      </dialog>
    </section>
  )
}
