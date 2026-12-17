import { BarChart3, Briefcase, Code2, Compass, FilePlus2, FileSearch, FileText, Flame, History, Lightbulb, MessageSquareText, NotebookPen, ShieldCheck, Sparkles, Target, Upload, Wand2, Zap } from 'lucide-react'
import { HOME_CARDS, modeConfig, welcomeActions } from '../../lib/workspaceModes.js'

const ICONS = { FileText, Briefcase, BarChart3, Target, Zap, Code2, Compass, FilePlus2, Upload, FileSearch, Wand2, MessageSquareText, Flame, ShieldCheck, NotebookPen, Lightbulb, History, Sparkles }

function WelcomeEmblem({ mode }) {
  if (!mode) {
    return <div className="desk-welcome-emblem" aria-hidden="true">
      <span className="desk-welcome-glow" />
      <Sparkles size={26} strokeWidth={1.8} />
    </div>
  }
  const Icon = ICONS[modeConfig(mode).icon] || Sparkles
  return <div className={`desk-welcome-emblem desk-welcome-tone-${mode}`} aria-hidden="true">
    <Icon size={26} strokeWidth={1.8} />
  </div>
}

// 首页与统一 AI 问答欢迎界面：AI 问答中的专业卡片均由调度器按意图分派。
export default function TaskStart({ mode = null, onAction }) {
  const config = modeConfig(mode)
  const cards = mode ? welcomeActions(mode) : HOME_CARDS
  return <section className="desk-welcome" aria-labelledby="task-start-title">
    <div className="desk-welcome-head">
      <WelcomeEmblem mode={mode} />
      <h2 id="task-start-title">{config.title}</h2>
      <p>{config.subtitle}</p>
    </div>
    <div className={`desk-welcome-grid ${cards.length <= 2 ? 'is-single' : ''}`} aria-label={mode ? '推荐操作' : '选择要开始的任务'}>
      {cards.map((card) => {
        const Icon = ICONS[card.icon] || Sparkles
        return <button type="button" key={card.id || card.mode} className={`desk-welcome-card ${mode ? '' : 'is-home'}`} onClick={() => onAction?.(card)}>
          <span className={`desk-welcome-card-icon tone-${card.tone || mode || card.mode}`} aria-hidden="true"><Icon size={19} /></span>
          <span className="min-w-0">
            <strong>{card.label}</strong>
            <small>{card.description}</small>
          </span>
        </button>
      })}
    </div>
  </section>
}
