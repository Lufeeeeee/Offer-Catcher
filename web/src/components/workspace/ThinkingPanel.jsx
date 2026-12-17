import { useEffect, useState } from 'react'
import { Brain, Check, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'

const PHASE_LABEL = { understand: '理解需求', router: 'AI 调度', agent: 'Agent 思考', writing: '生成回答' }

// 可视化思考过程：展示当前阶段、正在执行的步骤与滚动出现的思考要点，生成完成后自动收起。
export default function ThinkingPanel({ thinking }) {
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    if (thinking?.phase === 'writing' || thinking?.status === 'writing') setCollapsed(true)
    else setCollapsed(false)
  }, [thinking?.phase, thinking?.status])

  if (!thinking) return null
  const writing = thinking.phase === 'writing' || thinking.status === 'writing'
  const lines = Array.isArray(thinking.lines) ? thinking.lines : []
  const visible = writing || collapsed ? lines.slice(-1) : lines
  return <section className={`desk-think ${writing ? 'is-writing' : ''}`} aria-live="polite" aria-label="思考过程">
    <div className="desk-think-head">
      <span className="desk-think-orb" aria-hidden="true"><Brain size={15} /></span>
      <div className="min-w-0 flex-1">
        <p className="desk-think-title">
          {thinking.title}
          <span className="desk-think-dots" aria-hidden="true"><i /><i /><i /></span>
        </p>
        <p className="desk-think-phase">{PHASE_LABEL[thinking.phase] || '思考中'}{writing ? ' · 正在逐字输出' : ' · 思考中'}</p>
      </div>
      <button type="button" className="desk-think-toggle" aria-label={collapsed ? '展开思考过程' : '收起思考过程'} aria-expanded={!collapsed} onClick={() => setCollapsed((v) => !v)}>
        {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </button>
    </div>
    {!collapsed && visible.length > 0 && <ol className="desk-think-lines">
      {visible.map((line, index) => {
        const last = index === visible.length - 1
        return <li key={index} className={last && !writing ? 'is-active' : ''}>
          {last && !writing ? <Loader2 size={12} className="desk-spin" aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
          <span>{line}</span>
        </li>
      })}
    </ol>}
  </section>
}
