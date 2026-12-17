import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, Sparkles } from 'lucide-react'
import { MessageCard } from './MessageCards.jsx'
import TaskStart from './TaskStart.jsx'
import ThinkingPanel from './ThinkingPanel.jsx'
import WorkflowStrip from './WorkflowStrip.jsx'

const MODE_SUGGESTIONS = {
  qa: ['再详细解释一下', '给一个实际例子', '帮我总结要点'],
  resume: ['分析我的简历', '优化我的简历文字', '帮我补写项目经历', '按目标岗位定制简历'],
  interviewer: ['开始完整模拟面试', '给我出一道新题', '要一点提示'],
  coach: ['复盘最近练习', '根据上次面试给我改进建议', '查看完整报告'],
  job: ['岗位匹配分析', '模拟招聘官筛选', '能力差距分析'],
}

function suggestionsFor(messages, busy, mode) {
  if (busy) return []
  const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.kind !== 'context')
  if (!last) return []
  if (!mode || mode === 'qa') {
    if (last.agentId === 'qa' || !last.agentId) return ['再详细解释一下', '给一个实际例子', '帮我总结要点']
  } else if (MODE_SUGGESTIONS[mode]) return MODE_SUGGESTIONS[mode]
  if (last.kind === 'resume-preview' || last.kind === 'document' || last.kind === 'file-change') {
    return ['帮我模拟面试', '我适合什么岗位', '分析我的简历', '简历质量体检']
  }
  if (last.kind === 'resume-templates') return ['生成简历模板', '优化我的简历文字', '帮我补写项目经历', '我的简历']
  if (last.kind === 'job-match') return ['根据差距修改简历', '开始模拟面试', '模拟招聘官筛选']
  if (last.kind === 'recruiter-screen') return ['根据面试结果修改简历', '开始模拟面试']
  if (last.kind === 'coach-summary') return ['根据面试结果修改简历', '再来一场模拟面试', '复盘最近练习']
  if (last.kind === 'question') return ['开始完整模拟面试', '深度追问', '要一点提示']
  if (last.agentId === 'interviewer') return ['开始完整模拟面试', '给我出一道新题']
  if (last.kind === 'handoff') return ['分析我的简历', '开始模拟面试']
  return ['分析我的简历', '生成简历模板', '简历模板库', '开始模拟面试']
}

// 每个会话独立挂载。初次显示直接定位到末尾；读旧消息时只提示，不改变阅读位置。
export default function ChatFlow({ messages, workflow, thinking, mode = null, onWelcomeAction, onHandoff, onRetry, onFocusInput, onSkill, onSettings, busy, onEdit, onRegenerate, onSuggestion, onQuickFill }) {
  const scroll = useRef(null)
  const following = useRef(true)
  const history = useRef(new Set(messages.map((m) => m.id)))
  const last = messages.at(-1)
  const lastId = useRef(last?.id)
  const lastText = useRef(last?.text)
  const [unread, setUnread] = useState(false)
  const streaming = !!last?.streaming
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el) return
    if (!last && !workflow && !thinking) { el.scrollTop = 0; return }
    if (following.current) el.scrollTop = el.scrollHeight
    else if (last?.id !== lastId.current && last) setUnread(true)
    lastId.current = last?.id
  }, [last, workflow, thinking])
  // 流式文本增长时跟随滚动，但不触发“有新消息”提示。
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el || !streaming || lastText.current === last?.text) return
    lastText.current = last?.text
    if (following.current) el.scrollTop = el.scrollHeight
  }, [last?.text, streaming])
  const scrollEnd = () => { const el = scroll.current; following.current = true; el.scrollTop = el.scrollHeight; setUnread(false) }
  const running = workflow?.steps.find((s) => s.status === 'running')
  const suggestions = busy || thinking ? [] : suggestionsFor(messages, busy, mode)
  return <div className={`relative flex min-h-0 flex-1 flex-col ${messages.length === 0 ? 'is-welcome' : ''}`}>
    <div className="desk-feed chat-scroll" ref={scroll} onScroll={() => {
      const el = scroll.current
      following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72
      if (following.current) setUnread(false)
    }}>
      <div className="desk-reading">
        {messages.length === 0 && <TaskStart mode={mode} onAction={onWelcomeAction} />}
        <div className="space-y-4" aria-label="任务对话">
          {messages.map((m) => <div key={m.id} className={history.current.has(m.id) ? undefined : 'desk-new-message'}>
            <MessageCard message={m} onHandoff={onHandoff} onRetry={m.id === last?.id && !busy ? onRetry : null} onSettings={onSettings} onSkill={onSkill} onFocusInput={onFocusInput}
              onEdit={onEdit} onRegenerate={m.id === last?.id ? onRegenerate : undefined} onSend={onSuggestion} onQuickFill={onQuickFill} busy={busy} />
          </div>)}
        </div>
        {thinking && <ThinkingPanel thinking={thinking} />}
        {workflow?.steps.length > 0 && <div className="mt-4"><WorkflowStrip workflow={workflow} /></div>}
        {suggestions.length > 0 && <div className="desk-suggestions" aria-label="下一步建议">
          <span><Sparkles size={13} />下一步</span>
          {suggestions.map((text) => <button type="button" key={text} onClick={() => onSuggestion?.(text)} disabled={busy}>{text}</button>)}
        </div>}
      </div>
    </div>
    <span className="sr-only" role="status">{thinking ? `${thinking.title}，思考中` : running ? `${running.label}进行中` : streaming ? '正在生成回答' : workflow?.steps.some((s) => s.status === 'error') ? '这一步未完成，请查看回复。' : workflow?.finished ? '本次处理结束' : ''}</span>
    {unread && <button type="button" onClick={scrollEnd} className="desk-unread"><ArrowDown size={14} />有新消息</button>}
  </div>
}
