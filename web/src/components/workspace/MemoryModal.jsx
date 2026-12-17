import { useEffect, useState } from 'react'
import { Brain, RefreshCw, Settings, Trash2, UserRound, X } from 'lucide-react'
import { AGENT_MEMORY_EVENT, clearAgentMemory, memoryHighlights, readAgentMemory } from '../../lib/agentMemory.js'
import { listLocalResumes } from '../../lib/localResumes.js'
import { readPracticeHistory } from '../../lib/practiceHistory.js'
import { useDialogFocus } from '../../lib/dialogFocus.js'

function useMemory() {
  const [memory, setMemory] = useState(() => readAgentMemory())
  useEffect(() => {
    const refresh = () => setMemory(readAgentMemory())
    window.addEventListener(AGENT_MEMORY_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => { window.removeEventListener(AGENT_MEMORY_EVENT, refresh); window.removeEventListener('storage', refresh) }
  }, [])
  return memory
}

// 长期记忆与个人中心：查看已确认资料、求职偏好、面试薄弱项与练习历史，可清除记忆。
export default function MemoryModal({ open, variant = 'memory', onClose, onOpenSettings, onOpenPractice, onOpenResumes, update }) {
  const memory = useMemory()
  const { panelRef, onKeyDown } = useDialogFocus(open, onClose)
  if (!open) return null
  const highlights = memoryHighlights(memory)
  const isProfile = variant === 'profile'
  const resumeCount = isProfile ? listLocalResumes().length : 0
  const practiceCount = isProfile ? readPracticeHistory().length : 0
  const hasMemory = highlights.length > 0 || memory.weaknesses?.length > 0 || memory.interviewHistory?.length > 0
  return <div className="desk-modal-backdrop">
    <div aria-hidden="true" className="desk-modal-scrim" onClick={onClose} />
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="memory-modal-title" tabIndex={-1} onKeyDown={onKeyDown} className="desk-modal">
      <header className="desk-modal-head">
        <h2 id="memory-modal-title" className="flex items-center gap-2">{isProfile ? <UserRound size={18} className="text-accent" /> : <Brain size={18} className="text-accent" />}{isProfile ? '个人中心' : '长期记忆'}</h2>
        <button type="button" className="desk-icon" onClick={onClose} aria-label="关闭"><X size={18} /></button>
      </header>
      <div className="chat-scroll desk-modal-body">
        {isProfile && <div className="desk-profile-stats">
          <button type="button" onClick={onOpenResumes}><strong>{resumeCount}</strong><small>我的简历</small></button>
          <button type="button" onClick={onOpenPractice}><strong>{practiceCount}</strong><small>练习记录</small></button>
          <div><strong>{memory.interviewHistory?.length || 0}</strong><small>复盘沉淀</small></div>
        </div>}
        <section>
          <h3>已确认的个人资料</h3>
          {highlights.length ? <dl className="desk-memory-list">{highlights.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
            : <p className="desk-modal-empty">还没有保存的记忆。确认简历、修改偏好或完成面试后，各 Agent 会自动记住关键信息，减少重复填写。</p>}
        </section>
        {memory.weaknesses?.length > 0 && <section>
          <h3>面试薄弱项</h3>
          <ul className="desk-weakness-list">{memory.weaknesses.slice(0, 6).map((item, index) => <li key={index}>{item.detail || item.label}</li>)}</ul>
        </section>}
        {memory.interviewHistory?.length > 0 && <section>
          <h3>最近练习沉淀</h3>
          <ul className="desk-memory-history">{memory.interviewHistory.slice(0, 4).map((item) => <li key={item.id}>
            <b>{item.role || '通用面试'}{item.company ? ` · ${item.company}` : ''}</b>
            <small>{item.rounds || 0} 轮{item.summary ? ` · ${item.summary}` : ''}</small>
          </li>)}</ul>
        </section>}
        {isProfile && <div className="desk-profile-actions">
          <button type="button" className="oc-btn oc-btn-ghost" onClick={onOpenSettings}><Settings size={14} />系统设置</button>
          <button type="button" className="oc-btn oc-btn-ghost" onClick={onOpenPractice}>查看练习记录</button>
        </div>}
        {isProfile && update?.supported && <section className="desk-update-section">
          <h3>应用更新</h3>
          <div className="desk-update-row">
            <span>当前版本：{update.current?.versionName ? `v${update.current.versionName}` : '读取中…'}{update.current?.versionCode ? `（${update.current.versionCode}）` : ''}</span>
            <button type="button" className="oc-btn oc-btn-ghost" disabled={update.status === 'checking'} onClick={() => { void update.check({ manual: true }); onClose?.() }}>
              {update.status === 'checking' ? <RefreshCw size={14} className="desk-spin" /> : <RefreshCw size={14} />}
              {update.status === 'checking' ? '检查中…' : '检查更新'}
            </button>
          </div>
          {update.status !== 'idle' && update.status !== 'checking' && update.message && <p role="status" className={`desk-update-status ${update.status === 'error' ? 'is-error' : ''}`}>{update.message}</p>}
        </section>}
      </div>
      {!isProfile && hasMemory && <footer className="desk-modal-foot">
        <button type="button" className="desk-memory-clear" onClick={() => { if (window.confirm('清除长期记忆？历史简历和练习记录不会被删除。')) clearAgentMemory() }}><Trash2 size={13} />清除长期记忆</button>
        <button type="button" className="oc-btn oc-btn-primary" onClick={onClose}>完成</button>
      </footer>}
    </div>
  </div>
}
