import { BarChart3, Briefcase, Code2, Compass, FastForward, FilePlus2, FileSearch, FileText, Flame, History, LayoutTemplate, Lightbulb, MessageSquareText, NotebookPen, PenLine, ShieldCheck, Sparkles, Target, Upload, Wand2, Zap } from 'lucide-react'
import { modeConfig, welcomeActions } from '../../lib/workspaceModes.js'

const ICONS = { FileText, Briefcase, BarChart3, Target, Zap, Code2, Compass, FilePlus2, Upload, FileSearch, Wand2, MessageSquareText, Flame, ShieldCheck, NotebookPen, Lightbulb, History, Sparkles, LayoutTemplate, PenLine, FastForward }

function WelcomeEmblem({ mode }) {
  const Icon = ICONS[modeConfig(mode).icon] || Sparkles
  return <div className={`desk-welcome-emblem desk-welcome-tone-${mode || 'qa'}`} aria-hidden="true">
    <Icon size={26} strokeWidth={1.8} />
  </div>
}

// 统一 AI 问答欢迎界面：专业卡片与通用问答均由调度器按意图分派。
export default function TaskStart({ mode = null, onAction }) {
  const active = mode || 'qa'
  const config = modeConfig(active)
  const cards = welcomeActions(active)
  return <section className="desk-welcome" aria-labelledby="task-start-title">
    <div className="desk-welcome-head">
      <WelcomeEmblem mode={active} />
      <h2 id="task-start-title">{config.title}</h2>
      <p>{config.subtitle}</p>
    </div>
    <div className={`desk-welcome-grid ${cards.length <= 2 ? 'is-single' : ''}`} aria-label="推荐操作">
      {cards.map((card) => {
        const Icon = ICONS[card.icon] || Sparkles
        return <button type="button" key={card.id || card.mode} className="desk-welcome-card" onClick={() => onAction?.(card)}>
          <span className={`desk-welcome-card-icon tone-${card.tone || active || card.mode}`} aria-hidden="true"><Icon size={19} /></span>
          <span className="min-w-0">
            <strong>{card.label}</strong>
            <small>{card.description}</small>
          </span>
        </button>
      })}
    </div>
  </section>
}
