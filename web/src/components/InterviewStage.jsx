import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Brain, Briefcase, Ear, FileText, Headphones, MessageSquare, Mic, Play, Send, Square, User } from 'lucide-react'
import Avatar from './Avatar'
import { difficultyById, tierLabel } from '../lib/engine'
import { asrSupported, ttsSupported } from '../lib/speech'
import { cx } from '../lib/utils'

const STATUS = {
  asking: { icon: MessageSquare, text: '面试官正在提问', tone: 'bg-[#f0f0ff] text-accent' },
  waiting: { icon: Ear, text: '等待你的回答', tone: 'bg-[#eef7f0] text-coach' },
  recording: { icon: Mic, text: '正在聆听，再次点击结束', tone: 'bg-[#f9eeee] text-[#a74e4e]' },
  transcribing: { icon: FileText, text: '面试官正在整理你的回答', tone: 'bg-[#f0f0ff] text-accent' },
  thinking: { icon: Brain, text: '面试官正在分析你的回答', tone: 'bg-[#f0f0ff] text-accent' },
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

export default function InterviewStage({
  messages, settings, tier, interaction, recording, seconds, interim, streamingText, draft, setDraft,
  onMic, onSend, onEnd, onSpeak, chatRef, satisfaction, demoRunning,
}) {
  const waiting = interaction === 'waiting'
  const busy = interaction === 'thinking' || interaction === 'asking' || interaction === 'transcribing'
  const avatarState = {
    asking: 'speaking', waiting: 'listening', recording: 'recording', transcribing: 'reviewing', thinking: 'thinking',
  }[interaction] || 'idle'
  const diff = difficultyById(settings.difficulty)

  return (
    <motion.section
      key="interview"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]"
    >
      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card">
        <Avatar role="interviewer" state={avatarState} tier={tier} className="mx-auto w-full max-w-[220px]" />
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
          <StatusIndicator interaction={interaction} demoRunning={demoRunning} />
          <div className="mt-5 border-t border-line pt-4 text-left">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium">满意度</span>
              <span className="font-mono text-muted">{satisfaction}/100</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#f0f1f3]">
              <motion.div
                initial={false}
                animate={{ width: `${satisfaction}%` }}
                transition={{ type: 'spring', stiffness: 130, damping: 22 }}
                className={cx('h-full rounded-full', satisfaction < 40 ? 'bg-[#d09b55]' : satisfaction >= 70 ? 'bg-coach' : 'bg-accent')}
              />
            </div>
            <p className="mt-2 text-[11px] leading-4 text-muted">随回答质量涨跌（小白档更宽松），满 100 直接录用</p>
          </div>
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
                {settings.companyMode === 'company' ? `${settings.company} · ${settings.role}` : '通用面试 · 基于简历定向追问'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnd}
            className="rounded-lg border border-line px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-[#d5aaaa] hover:bg-[#fffafa] hover:text-[#a74e4e] sm:px-4 sm:text-xs"
          >
            结束面试
          </button>
        </div>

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
                    {message.text}
                  </div>
                  {message.role === 'ai' && ttsSupported && (
                    <button type="button" onClick={() => onSpeak(message)} className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-accent">
                      <Play size={11} fill="currentColor" /> 播放问题语音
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
          </div>
        </div>

        <div className="border-t border-line bg-[#fafafb] px-5 py-4 sm:px-7">
          {recording ? (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onMic}
                className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#c25b5b] text-white shadow-lg shadow-[#c25b5b]/20"
                aria-label="结束回答"
              >
                <span className="absolute inset-0 animate-ping rounded-full bg-[#c25b5b]/20" />
                <Square size={17} fill="currentColor" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-xs font-medium text-ink">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#c25b5b]" /> 正在聆听
                  </p>
                  <span className="font-display text-[12px] tabular-nums text-[#a74e4e]">00:{String(seconds).padStart(2, '0')}</span>
                </div>
                <p className="mt-1.5 truncate text-xs text-muted">{interim || '请开始说话…'}</p>
                <div className="mt-2 flex h-4 items-center gap-1">
                  {[10, 16, 12, 18, 9].map((height, index) => (
                    <span key={index} className="wave-bar w-[3px] rounded-full bg-[#c25b5b]" style={{ height }} />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-end gap-3">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    onSend()
                  }
                }}
                rows={2}
                disabled={!waiting || demoRunning}
                placeholder={demoRunning ? '自动演示中，正在输入回答…' : waiting ? '输入你的回答，Enter 发送…' : busy ? '面试官正在处理，请稍候…' : '输入你的回答'}
                className="max-h-32 min-h-[52px] flex-1 resize-none rounded-xl border border-line bg-white px-3.5 py-3 text-[13px] leading-6 placeholder:text-[#b1b3ba] focus:border-accent disabled:cursor-not-allowed disabled:bg-[#f3f4f6]"
              />
              <button
                type="button"
                onClick={onMic}
                disabled={!waiting || !asrSupported || demoRunning}
                title={asrSupported ? '语音回答' : '当前浏览器不支持语音识别'}
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm transition-all hover:scale-[1.03] disabled:cursor-not-allowed disabled:bg-[#b7bac3]"
                aria-label="语音回答"
              >
                <Mic size={20} />
              </button>
              <button
                type="button"
                onClick={onSend}
                disabled={!waiting || !draft.trim() || demoRunning}
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-ink text-white shadow-sm transition-all hover:bg-[#303239] disabled:cursor-not-allowed disabled:bg-[#d9dbe0]"
                aria-label="发送回答"
              >
                <Send size={18} />
              </button>
            </div>
          )}
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted">
            <Headphones size={12} />
            Enter 发送 · Shift+Enter 换行 · {asrSupported ? '支持语音回答' : '此浏览器不支持语音识别，请使用文字输入'}
          </p>
        </div>
      </div>
    </motion.section>
  )
}
