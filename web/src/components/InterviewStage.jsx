import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'framer-motion'
import { Brain, Briefcase, Ear, FileText, Headphones, Lightbulb, MessageSquare, Mic, Play, Send, Square, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import VoiceControls from './VoiceControls'
import { formatRecordingTime } from '../lib/voicePreferences'
import { difficultyById, tierLabel } from '../lib/engine'
import { asrSupported, ttsSupported } from '../lib/speech'
import { cx } from '../lib/utils'

const STATUS = {
  asking: { icon: MessageSquare, text: '面试官正在提问', tone: 'bg-[#f0f0ff] text-accent' },
  waiting: { icon: Ear, text: '等待你的回答', tone: 'bg-[#eef7f0] text-coach' },
  recording: { icon: Mic, text: '语音回答', tone: 'bg-[#f9eeee] text-[#a74e4e]' },
  thinking: { icon: Brain, text: '面试官正在准备下一问', tone: 'bg-[#f0f0ff] text-accent' },
  closing: { icon: FileText, text: '本轮问答已完成', tone: 'bg-[#eef7f0] text-coach' },
}

function StatusIndicator({ interaction, demoRunning }) {
  const reduce = useReducedMotion()
  const item = STATUS[interaction] || STATUS.waiting
  const Icon = item.icon
  return (
    <div className="mt-3 flex min-h-[28px] items-center justify-center">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={interaction}
          initial={reduce ? false : { opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : 0.16 }}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium ${item.tone}`}
        >
          <Icon size={12} /> {demoRunning ? '自动演示进行中 · 无需操作' : item.text}
        </motion.span>
      </AnimatePresence>
    </div>
  )
}

const MIC_LABELS = {
  connecting: ['等待麦克风连接', '如浏览器弹出权限提示，请允许麦克风访问。'],
  listening: ['麦克风已接通', '请开始说话。'],
  sound: ['检测到声音', '请继续说话。'],
  speech: ['正在识别讲话', '识别结果会先进入草稿。'],
  transcribing: ['正在整理转写', '结束后可核对文字再发送。'],
}

export default function InterviewStage({
  messages, settings, tier, interaction, recording, micActivity, seconds, interim, streamingText, draft, setDraft,
  onMic, onSend, onEnd, onSpeak, chatRef, demoRunning, speechNotice, answerCount,
  voicePreferences, voiceActivity, voiceNotice, onVoicePreferencesChange, onStopVoice,
  gender, onGenderChange, spokenChars, aiTakeover, onAiTakeover,
  robotHint, robotState, hintLoading, onRequestHint, satisfaction, satEffect,
}) {
  const reduce = useReducedMotion()
  const waiting = interaction === 'waiting'
  const walking = !reduce && robotState === 'idle' && waiting && !demoRunning
  // 扣血抖动：用 controls 显式启动，避免相同关键帧目标被 framer 判定为无变化而不重播
  const satControls = useAnimationControls()
  useEffect(() => {
    if (!satEffect) return
    if (satEffect.delta < 0) satControls.start({ x: [0, -3, 3, -2, 2, 0], transition: { duration: 0.7 } })
    else satControls.start({ x: 0, transition: { duration: 0.2 } })
  }, [satEffect, satControls])
  const [thinkSec, setThinkSec] = useState(0)
  useEffect(() => {
    if (interaction !== 'thinking') { setThinkSec(0); return }
    const t0 = Date.now()
    const id = setInterval(() => setThinkSec((Date.now() - t0) / 1000), 100)
    return () => clearInterval(id)
  }, [interaction])
  const busy = interaction === 'thinking' || interaction === 'asking'
  const voiceActive = voiceActivity !== 'idle'
  const micReceivesSound = micActivity === 'sound' || micActivity === 'speech'
  const micLabel = MIC_LABELS[micActivity] || MIC_LABELS.connecting
  const canReplay = !demoRunning && (waiting || interaction === 'closing') && voicePreferences.volume > 0
  const avatarState = voiceActivity === 'playing' ? 'speaking' : {
    asking: 'idle', waiting: 'listening', recording: micReceivesSound ? 'recording' : 'idle', thinking: 'thinking',
  }[interaction] || 'idle'
  const liveMessageId = voiceActivity === 'playing' ? messages[messages.length - 1]?.id : null
  // 屏幕阅读器播报：只播报面试官已生成完的问题，避免流式输出时逐字打断
  const lastSettledQuestion = [...messages].reverse().find((m) => m.role === 'ai' && m.id !== liveMessageId)
  const liveAnnouncement = interaction === 'thinking' && !streamingText
    ? '面试官正在准备下一问'
    : lastSettledQuestion?.text || ''
  const pose = voiceActivity === 'playing' ? 'speaking'
    : interaction === 'thinking' ? 'reading'
      : interaction === 'closing' ? 'writing'
        : (interaction === 'waiting' || interaction === 'recording') ? 'listening' : 'idle'
  const avatarSrc = pose === 'idle' ? `/avatars/interviewer-${gender}.jpg` : `/avatars/interviewer-${gender}-${pose}.jpg`
  const diff = difficultyById(settings.difficulty)

  return (
    <motion.section
      key="interview"
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, y: -8 }}
      className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]"
    >
      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card">
        <div className="relative mx-auto w-full max-w-[200px]">
          {avatarState === 'speaking' && <div className="avatar-rgb-ring" aria-hidden="true" />}
          <motion.img
            key={`${gender}-${pose}`}
            src={avatarSrc}
            alt={gender === 'female' ? '女面试官' : '男面试官'}
            style={{ objectPosition: '50% 22%' }}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25 }}
            className={cx(
              'relative aspect-square w-full rounded-full object-cover',
              avatarState !== 'speaking' && 'ring-4',
              avatarState === 'recording' ? 'ring-[#c25b5b]' : 'ring-[#e8e9f0]',
            )}
          />
        </div>
        <div className="mt-3 flex justify-center">
          <div className="inline-flex rounded-full border border-line bg-paper p-0.5" role="group" aria-label="切换面试官性别">
            {[['female', '女'], ['male', '男']].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onGenderChange(value)}
                aria-pressed={gender === value}
                className={cx(
                  'min-h-[32px] rounded-full px-4 text-xs font-medium transition-colors',
                  gender === value ? 'bg-accent text-white' : 'text-muted hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 text-center">
          <div className="flex items-center justify-center gap-2">
            <h2 className="text-sm font-semibold">面试官agent</h2>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            <span className="rounded-full bg-[#f9eeee] px-2.5 py-1 text-[11px] font-medium text-[#a74e4e]">{diff.label}</span>
            {settings.difficulty === 'auto' && (
              <span className="rounded-full bg-[#f6f6fd] px-2.5 py-1 text-[11px] font-medium text-accent">当前强度 · {tierLabel(tier)}</span>
            )}
          </div>
          <div className="mt-4 text-left">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-muted">面试官满意度</span>
              <span className="text-sm font-semibold tabular-nums">{satisfaction}/100</span>
            </div>
            <motion.div className="relative mt-1.5" animate={satControls}>
              <div className="h-3 overflow-hidden rounded-full bg-[#eceef2]">
                <div className="rgb-bar h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${satisfaction}%` }} />
              </div>
              {satEffect && satEffect.delta > 0 && (
                <motion.div
                  key={satEffect.key}
                  className="pointer-events-none absolute inset-0 rounded-full"
                  initial={{ boxShadow: '0 0 0 0 rgba(71,229,188,0)' }}
                  animate={{ boxShadow: ['0 0 0 0 rgba(71,229,188,0)', '0 0 16px 5px rgba(71,229,188,0.55)', '0 0 0 0 rgba(71,229,188,0)'] }}
                  transition={{ duration: 1.2 }}
                />
              )}
              {satEffect && satEffect.delta < 0 && (
                <motion.div
                  key={satEffect.key}
                  className="pointer-events-none absolute inset-0 rounded-full"
                  initial={{ boxShadow: '0 0 12px 4px rgba(208,102,102,0.65)' }}
                  animate={{ boxShadow: '0 0 0 0 rgba(208,102,102,0)' }}
                  transition={{ duration: 1 }}
                />
              )}
              {satEffect && (
                <motion.span
                  key={`num-${satEffect.key}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: [0, 1, 0], y: -16 }}
                  transition={{ duration: 1.3, times: [0, 0.25, 1] }}
                  className={cx('pointer-events-none absolute -top-5 right-0 text-xs font-bold', satEffect.delta > 0 ? 'text-coach' : 'text-[#d06666]')}
                >
                  {satEffect.delta > 0 ? `+${satEffect.delta}` : satEffect.delta}
                </motion.span>
              )}
            </motion.div>
          </div>
          <StatusIndicator interaction={interaction} demoRunning={demoRunning} />
          <div className="mt-5 flex items-baseline justify-between border-t border-line pt-4 text-left">
            <span className="text-xs font-medium text-muted">本场已答</span>
            <span className="text-sm font-semibold tabular-nums">{answerCount} 轮</span>
          </div>
          {ttsSupported && <div className="mt-4"><VoiceControls preferences={voicePreferences} onChange={onVoicePreferencesChange} /></div>}
        </div>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-line bg-white shadow-card">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-white">
              <Briefcase size={17} />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#d06666]" />
            </span>
            <div>
              <h1 className="text-sm font-semibold">模拟面试进行中</h1>
              <p className="mt-1 max-w-[220px] truncate text-[12px] text-muted sm:max-w-[360px]">
                {settings.companyMode === 'company' ? `${settings.company} · ${settings.role}` : '通用面试'}
                {settings.requirements?.length ? ' · 按职位要求定向提问' : ' · 基于简历定向追问'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnd}
            className="rounded-lg border border-line px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-[#d5aaaa] hover:bg-[#fffafa] hover:text-[#a74e4e] sm:px-4 sm:text-xs"
          >
            {interaction === 'closing' ? '查看复盘' : '结束面试'}
          </button>
        </div>

        <p className="sr-only" role="status">{liveAnnouncement}</p>

        <div ref={chatRef} className="chat-scroll h-[420px] overflow-y-auto px-5 py-6 sm:px-7 sm:py-7">
          <div className="mb-7 flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8a8e97]">面试进行中</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-6">
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={cx('flex gap-3', message.role === 'user' && 'flex-row-reverse')}
              >
                <span className={cx(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]',
                  message.role === 'ai' ? 'bg-ink text-white' : 'bg-[#ececfa] text-accent',
                )}>
                  {message.role === 'ai' ? <Briefcase size={14} /> : <User size={14} />}
                </span>
                <div className={cx('max-w-[82%]', message.role === 'user' && 'flex flex-col items-end')}>
                  <div className={cx(
                    'rounded-[4px_16px_16px_16px] px-4 py-3.5 text-[13px] leading-7',
                    message.role === 'ai' ? 'bg-paper text-ink' : 'rounded-[16px_4px_16px_16px] bg-accent text-white',
                  )}>
                    {message.id === liveMessageId && message.role === 'ai' ? (
                      <>
                        {message.text.slice(0, spokenChars)}
                        {spokenChars < message.text.length && (
                          <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-accent align-middle" />
                        )}
                      </>
                    ) : message.text}
                  </div>
                  {message.role === 'ai' && ttsSupported && (
                    <button type="button" onClick={() => onSpeak(message)} disabled={!canReplay}
                      title={voicePreferences.volume === 0 ? '请先调高朗读音量' : undefined}
                      className="mt-1 inline-flex min-h-[36px] items-center gap-1.5 rounded text-[11px] font-medium text-muted hover:text-accent focus-visible:outline-accent disabled:opacity-50">
                      <Play size={11} fill="currentColor" /> 重播题目
                    </button>
                  )}
                </div>
              </motion.div>
            ))}

            {interaction === 'thinking' && (
              streamingText ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-ink text-white"><Briefcase size={14} /></span>
                  <div className="max-w-[82%] rounded-[4px_16px_16px_16px] bg-paper px-4 py-3.5 text-[13px] leading-7 text-ink">
                    {streamingText}
                    <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-accent align-middle" />
                  </div>
                </motion.div>
              ) : (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-ink text-white"><Briefcase size={14} /></span>
                  <div className="flex h-11 items-center gap-1 rounded-[4px_16px_16px_16px] bg-paper px-4">
                    {[0, 1, 2].map((dot) => (
                      <motion.span
                        key={dot}
                        animate={{ opacity: [0.25, 1, 0.25] }}
                        transition={{ repeat: Infinity, duration: 1.2, delay: dot * 0.18 }}
                        className="h-1.5 w-1.5 rounded-full bg-[#8d9099]"
                      />
                    ))}
                  </div>
                </motion.div>
              )
            )}
            {interaction === 'thinking' && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 pl-11 text-[12px] text-muted">
                <span className="flex items-center gap-1">
                  {[0, 1, 2].map((dot) => (
                    <motion.span
                      key={dot}
                      animate={{ opacity: [0.25, 1, 0.25] }}
                      transition={{ repeat: Infinity, duration: 1.2, delay: dot * 0.18 }}
                      className="h-1.5 w-1.5 rounded-full bg-accent"
                    />
                  ))}
                </span>
                <span>思考中 · 已思考 {thinkSec.toFixed(1)}s · 面试官正在认真分析你的回答</span>
              </motion.div>
            )}
          </div>
        </div>

        {/* 威威与气泡并入聊天栏同一白色连续区域，中间不再隔分割线 */}
        <div className="px-5 pb-3 pt-1 sm:px-7">
          <div className="relative h-20 sm:h-24">
            <motion.button
              type="button"
              onClick={onAiTakeover}
              disabled={demoRunning}
              aria-pressed={aiTakeover}
              title={aiTakeover ? '点击停止 AI 代答，切回手动输入' : '点击让威威代答（AI 接管面试）'}
              className="absolute bottom-0 left-0 rounded-2xl focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
              animate={walking ? { left: ['0%', '82%', '0%'] } : { left: '0%' }}
              transition={walking ? { duration: 16, repeat: Infinity, ease: 'linear' } : { duration: 0.4 }}
            >
              <motion.img
                key={`${robotState}-${walking ? 'walk' : 'stand'}`}
                src={`/robot/robot-${walking ? 'walk' : robotState}.webp`}
                alt="威威"
                initial={reduce ? false : { scale: 0.85, opacity: 0 }}
                animate={reduce ? { opacity: 1 } : {
                  scale: 1,
                  opacity: 1,
                  scaleX: walking ? [1, 1, -1, -1, 1] : 1,
                  y: walking ? [0, -2, 0] : robotState === 'think' || robotState === 'talk' ? [0, -4, 0] : 0,
                }}
                transition={reduce ? { duration: 0 } : {
                  duration: 0.25,
                  scaleX: { duration: 16, repeat: Infinity, times: [0, 0.49, 0.5, 0.99, 1], ease: 'linear' },
                  y: { repeat: Infinity, duration: walking ? 0.5 : 1.1 },
                }}
                className="h-20 w-20 object-contain sm:h-24 sm:w-24"
              />
              {aiTakeover && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-coach" aria-hidden="true" />}
            </motion.button>
          </div>
          <div className="mt-1 flex items-end gap-3">
            <div className="min-w-0 flex-1 rounded-[4px_16px_16px_16px] border border-[#e2e3f7] bg-[#f6f6fd] px-3.5 py-2.5 text-xs leading-5 text-ink" role="status">
              {robotState === 'think'
                ? '威威正在思考提示…'
                : robotHint
                  ? robotHint
                  : aiTakeover
                    ? 'AI 代答已开启：我会替你逐轮作答，再点我一下切回手动输入。'
                    : '我是威威：点我代答，或点右侧「提示」获取作答思路。'}
            </div>
            <button
              type="button"
              onClick={onRequestHint}
              disabled={demoRunning || aiTakeover || hintLoading || !waiting}
              title="针对当前问题给作答思路提示"
              className="flex h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lightbulb size={14} /> 提示
            </button>
          </div>
        </div>

        <div className="border-t border-line bg-[#fafafb] px-5 py-4 sm:px-7">
          {voiceActive && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2e3f7] bg-[#f6f6fd] px-3 py-1.5">
              <span className="text-xs font-medium text-ink" role="status">{voiceActivity === 'playing' ? '正在朗读题目' : '正在准备朗读'}</span>
              <button type="button" onClick={onStopVoice} className="min-h-[36px] rounded-md px-2 text-xs font-medium text-accent hover:bg-white focus-visible:outline-accent">
                {interaction === 'asking' && !demoRunning ? '跳过朗读，立即作答' : '停止朗读'}
              </button>
            </div>
          )}
          {voiceNotice && <p role="status" className="mb-3 text-xs leading-5 text-muted">{voiceNotice}</p>}
          {recording ? (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onMic}
                disabled={micActivity === 'transcribing'}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#a74e4e] text-white focus-visible:outline-accent disabled:opacity-50"
                aria-label={micActivity === 'connecting' && !seconds && !interim ? '取消录音' : '结束录音'}
              >
                <Square size={16} fill="currentColor" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-xs font-medium text-ink" role="status">
                    <span aria-hidden="true" className={cx('h-2 w-2 shrink-0 rounded-full', micReceivesSound ? 'bg-coach' : 'bg-[#9c7777]')} /> {micLabel[0]}
                  </p>
                  <span className="font-display text-[12px] tabular-nums text-[#a74e4e]" aria-label="录音时间">{formatRecordingTime(seconds)}</span>
                </div>
                <p className="mt-1.5 max-h-24 overflow-y-auto break-words text-xs leading-5 text-muted">{interim || micLabel[1]}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-end gap-3">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault()
                    onSend()
                  }
                }}
                rows={2}
                aria-label="回答草稿"
                disabled={!waiting || demoRunning || aiTakeover}
                placeholder={aiTakeover ? 'AI 正在接管回答，与面试官自动对练…' : demoRunning ? '自动演示中，正在输入回答…' : waiting ? '输入你的回答，Enter 发送…' : busy ? '面试官正在处理，请稍候…' : '本轮已结束'}
                className="max-h-32 min-h-[52px] min-w-0 flex-1 resize-none rounded-xl border border-line bg-white px-3.5 py-3 text-[13px] leading-6 placeholder:text-[#8a8e97] focus:border-accent disabled:cursor-not-allowed disabled:bg-[#f3f4f6]"
              />
              <button
                type="button"
                onClick={onMic}
                disabled={!waiting || !asrSupported || demoRunning || aiTakeover}
                title={asrSupported ? '语音回答' : '当前浏览器不支持语音识别'}
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm transition-all hover:scale-[1.03] disabled:cursor-not-allowed disabled:bg-[#b7bac3]"
                aria-label="语音回答"
              >
                <Mic size={20} />
              </button>
              <button
                type="button"
                onClick={onSend}
                disabled={!waiting || !draft.trim() || demoRunning || aiTakeover}
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-ink text-white shadow-sm transition-all hover:bg-[#303239] disabled:cursor-not-allowed disabled:bg-[#d9dbe0]"
                aria-label="发送回答"
              >
                <Send size={18} />
              </button>
            </div>
          )}
          {speechNotice && <p role="status" className="mt-2.5 rounded-lg border border-[#e3e5f4] bg-[#f8f8fd] px-3 py-2 text-xs leading-5 text-ink">{speechNotice}</p>}
          <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-4 text-muted">
            <Headphones size={12} className="mt-0.5 shrink-0" />
            {asrSupported ? '语音转写先进入草稿，由你核对后发送。语音识别服务可能需要联网。' : '此浏览器不支持语音识别，可以用文字完成全部练习。'}
          </p>
        </div>
      </div>
    </motion.section>
  )
}
