import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, Briefcase, Check, FileText, FolderOpen, MessageCircle, MessageSquare, MoreHorizontal, PanelRightClose, Pencil, Pin, PinOff, Plus, Search, Target, Trash2, X } from 'lucide-react'
import { taskProgress } from '../../lib/agents/workspaceFlow.js'
import { HISTORY_FILTERS, filterAndGroupTasks, taskCategory } from '../../lib/agents/sessionHistory.js'

const CATEGORY_ICONS = { qa: MessageCircle, resume: FileText, interview: Briefcase, coach: BarChart3, job: Target, other: MessageSquare }

function relativeTime(value) {
  const time = typeof value === 'string' ? Date.parse(value) : value
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

// 右侧历史会话：搜索、按 Agent 类型筛选、置顶、重命名、删除与时间分组。
export default function HistoryPanel({ tasks, activeId, workflows, onSelect, onCreate, onDelete, onRename, onPin, onCollapse, now }) {
  const [pending, setPending] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [menuId, setMenuId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [editValue, setEditValue] = useState('')
  const panel = useRef(null)

  useEffect(() => {
    if (!menuId) return undefined
    const outside = (e) => { if (!panel.current?.contains(e.target)) setMenuId(null) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [menuId])

  const saved = useMemo(() => (tasks || []).filter((task) => (task.messages || []).length > 0), [tasks])
  const grouped = useMemo(() => filterAndGroupTasks(saved, { query, filter, now }), [saved, query, filter, now])
  const startRename = (task) => { setMenuId(null); setEditing(task.id); setEditValue(task.title || '') }
  const submitRename = (task) => {
    const next = editValue.trim()
    if (next && next !== task.title) onRename?.(task.id, next)
    setEditing(null)
  }
  const hasAny = saved.length > 0

  const renderRow = (task) => {
    const category = taskCategory(task)
    const Icon = CATEGORY_ICONS[category] || MessageSquare
    const running = workflows?.[task.id]?.steps?.some((s) => s.status === 'running')
    const isCurrent = activeId === task.id
    return <li key={task.id}>
      <div className={`desk-history-row ${isCurrent ? 'is-current' : ''} ${task.pinned ? 'is-pinned' : ''}`}>
        {editing === task.id ? <form className="desk-rename" onSubmit={(e) => { e.preventDefault(); submitRename(task) }}>
          <input autoFocus value={editValue} maxLength={60} onChange={(e) => setEditValue(e.target.value)} aria-label="重命名会话" onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null) }} />
          <button type="submit" aria-label="保存名称"><Check size={14} /></button>
        </form> : <button type="button" className="desk-history-main" aria-current={isCurrent ? 'true' : undefined} onClick={() => { setPending(null); setMenuId(null); onSelect(task.id) }}>
          <span className={`desk-history-icon tone-${category}`} aria-hidden="true">{task.pinned ? <Pin size={13} /> : <Icon size={14} />}</span>
          <span className="min-w-0 flex-1">
            <strong className="truncate">{task.title || '新建对话'}</strong>
            <small className="truncate">{running ? '处理中…' : `${taskProgress(task)} · ${relativeTime(task.updatedAt || task.createdAt)}`}</small>
          </span>
        </button>}
        {editing !== task.id && <>
          <button type="button" className="desk-history-more" aria-label={`会话操作：${task.title}`} aria-haspopup="menu" aria-expanded={menuId === task.id} onClick={() => setMenuId(menuId === task.id ? null : task.id)}><MoreHorizontal size={15} /></button>
          {menuId === task.id && <div className="desk-history-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { onPin?.(task.id); setMenuId(null) }}>{task.pinned ? <PinOff size={14} /> : <Pin size={14} />}{task.pinned ? '取消置顶' : '置顶'}</button>
            <button type="button" role="menuitem" onClick={() => startRename(task)}><Pencil size={14} />重命名</button>
            <button type="button" role="menuitem" className="is-danger" onClick={() => { setPending(task.id); setMenuId(null) }}><Trash2 size={14} />删除</button>
          </div>}
        </>}
      </div>
      {pending === task.id && <div className="desk-history-confirm">
        <p>删除这项会话和它的对话？</p>
        <div><button type="button" onClick={() => setPending(null)}>保留</button><button type="button" className="is-danger" onClick={() => { setPending(null); onDelete(task.id) }}>确认删除</button></div>
      </div>}
    </li>
  }

  return <aside className="desk-history chat-scroll" aria-label="历史会话" ref={panel}>
    <div className="desk-history-head">
      <h2>历史会话</h2>
      {onCollapse && <button type="button" className="desk-icon" onClick={onCollapse} aria-label="折叠历史会话" title="折叠历史会话"><PanelRightClose size={16} /></button>}
    </div>
    <button type="button" className="desk-new-task" onClick={() => { setPending(null); onCreate?.() }}><Plus size={17} />新建对话</button>
    <label className="desk-search">
      <Search size={14} aria-hidden="true" />
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索历史会话" aria-label="搜索历史会话" />
      {query && <button type="button" aria-label="清除搜索" onClick={() => setQuery('')}><X size={13} /></button>}
    </label>
    <div className="desk-history-filters" role="tablist" aria-label="按类型筛选会话">
      {HISTORY_FILTERS.map((entry) => <button type="button" key={entry.id} role="tab" aria-selected={filter === entry.id} className={filter === entry.id ? 'is-active' : ''} onClick={() => setFilter(entry.id)}>{entry.label}</button>)}
    </div>
    {!hasAny ? <div className="desk-shelf-empty"><FolderOpen size={22} strokeWidth={1.5} /><p>还没有历史会话</p><small>第一次发送后，对话会保存在这里。</small></div>
      : grouped.total === 0 ? <div className="desk-shelf-empty"><p>没有匹配的会话</p><small>换个关键词或类型试试。</small></div>
      : <div className="desk-history-list chat-scroll">
        {grouped.pinned.length > 0 && <section aria-label="已置顶">
          <h3>已置顶</h3>
          <ul>{grouped.pinned.map(renderRow)}</ul>
        </section>}
        {grouped.groups.map((group) => <section key={group.id} aria-label={group.label}>
          <h3>{group.label}</h3>
          <ul>{group.tasks.map(renderRow)}</ul>
        </section>)}
      </div>}
  </aside>
}
