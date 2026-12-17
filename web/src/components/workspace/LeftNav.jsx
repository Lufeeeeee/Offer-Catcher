import { Brain, Clock3, FolderOpen, Home, MessageCircle, PanelLeftClose, PanelLeftOpen, Plus, Settings, UserRound } from 'lucide-react'
import { PERSONAL_ITEMS } from '../../lib/workspaceModes.js'

const PERSONAL_ICONS = { resumes: FolderOpen, practice: Clock3, memory: Brain }

// 左侧功能导航中心：首页、AI 问答（统一调度全部 Agent）、个人空间与系统设置；支持折叠为纯图标导航栏。
export default function LeftNav({ mode, collapsed = false, onCollapse, onNew, onHome, onQa, onPersonal, onSettings, onProfile }) {
  const item = (active) => `desk-nav-item ${active ? 'is-active' : ''}`
  const qaActive = mode === 'qa'
  const homeActive = !mode || (!qaActive && mode !== 'resume' && mode !== 'interviewer' && mode !== 'coach' && mode !== 'job')
  return <aside className={`desk-nav ${collapsed ? 'is-collapsed' : ''}`} aria-label="功能导航">
    <div className="desk-nav-brand">
      {!collapsed && <img className="desk-brand-icon" src="/offer-catcher-icon.svg" alt="" />}
      {!collapsed && <span className="desk-brand" lang="en">Offer Catcher</span>}
      {onCollapse && <button type="button" className="desk-nav-collapse" onClick={onCollapse} aria-label={collapsed ? '展开导航栏' : '折叠导航栏'} title={collapsed ? '展开导航栏' : '折叠导航栏'}>
        {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={16} />}
      </button>}
    </div>
    <button type="button" className="desk-nav-new" onClick={() => onNew?.()} title="新建对话" aria-label="新建对话">
      <Plus size={17} /><span>新建对话</span>
    </button>
    <nav className="desk-nav-scroll chat-scroll" aria-label="功能入口">
      <div className="desk-nav-group">
        <button type="button" className={item(homeActive)} onClick={() => onHome?.()} title="首页" aria-label="首页" aria-current={homeActive ? 'page' : undefined}>
          <Home size={17} /><span>首页</span>
        </button>
        <button type="button" className={item(qaActive)} onClick={() => onQa?.()} title="AI 问答" aria-label="AI 问答" aria-current={qaActive ? 'page' : undefined}>
          <MessageCircle size={17} /><span>AI 问答</span>
        </button>
      </div>
      <div className="desk-nav-divider" aria-hidden="true" />
      <div className="desk-nav-group">
        {!collapsed && <p className="desk-nav-title">个人空间</p>}
        {PERSONAL_ITEMS.map((entry) => {
          const Icon = PERSONAL_ICONS[entry.id]
          return <button type="button" key={entry.id} className={item(false)} onClick={() => onPersonal?.(entry.id)} title={entry.label} aria-label={entry.label}>
            <Icon size={17} /><span>{entry.label}</span>
          </button>
        })}
      </div>
    </nav>
    <div className="desk-nav-footer">
      <div className="desk-nav-divider" aria-hidden="true" />
      <button type="button" className={item(false)} onClick={() => onSettings?.()} title="系统设置" aria-label="系统设置"><Settings size={17} /><span>系统设置</span></button>
      <button type="button" className={item(false)} onClick={() => onProfile?.()} title="个人中心" aria-label="个人中心"><UserRound size={17} /><span>个人中心</span></button>
    </div>
  </aside>
}
