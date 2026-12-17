import { useEffect, useRef, useState } from 'react'
import { Box, Check, ChevronDown, Globe, Settings } from 'lucide-react'
import { normalizeAISettings } from '../../lib/ai.js'
import { readModels } from '../../lib/modelCatalog.js'
import { modelLabel } from '../../lib/workspaceModes.js'
import AddModelModal from './AddModelModal.jsx'

// 共享的模型选择菜单：输入框和顶栏复用同一套选项与切换逻辑。
export default function ModelSelect({ effectiveSettings, aiSettings, cloudActive, onSaveSettings, onOpenSettings, className = 'desk-model', compact = false, label }) {
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState([])
  const [addOpen, setAddOpen] = useState(false)
  const wrap = useRef(null)
  const trigger = useRef(null)
  const popover = useRef(null)
  const text = label || modelLabel(effectiveSettings, aiSettings)

  useEffect(() => {
    if (!open) return undefined
    popover.current?.querySelector('button')?.focus()
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside) }
  }, [open])

  const toggle = () => {
    if (!open) setModels(readModels())
    setOpen((v) => !v)
  }
  const close = (restore = true) => { setOpen(false); if (restore) trigger.current?.focus() }
  const selectModel = (entry) => {
    close(false)
    if (entry?.baseURL && entry.apiKey && entry.model) {
      onSaveSettings(normalizeAISettings({ provider: 'custom', baseURL: entry.baseURL, apiKey: entry.apiKey, model: entry.model, enableSearch: aiSettings?.enableSearch === true }))
    } else if (aiSettings?.provider === 'custom' && aiSettings.baseURL && aiSettings.apiKey && (entry.model || entry.name)) {
      onSaveSettings(normalizeAISettings({ ...aiSettings, model: entry.model || entry.name }))
    } else onOpenSettings()
  }

  return <div ref={wrap} className="desk-model-wrap" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }}>
    <button type="button" ref={trigger} className={className} aria-label={`切换模型：${text}`} title={text} aria-expanded={open} onClick={toggle}>
      <Box size={15} /><span className="truncate">{compact ? (effectiveSettings?.provider === 'shared' ? '共享模型' : aiSettings?.provider === 'custom' && aiSettings.model ? aiSettings.model : '本地模式') : text}</span><ChevronDown size={12} />
    </button>
    {open && <div ref={popover} className={`desk-popover ${className.includes('desk-header-model') ? 'desk-popover-right desk-popover-down' : ''}`} role="region" aria-label="选择模型">
      <p className="desk-menu-title">选择模型</p>
      <button type="button" className="desk-menu-row" onClick={() => { close(false); onSaveSettings(normalizeAISettings({ provider: 'local' })) }}><Box size={15} />本地模式{effectiveSettings?.provider === 'local' && <Check size={14} />}</button>
      {cloudActive && <button type="button" className="desk-menu-row" onClick={() => { close(false); onSaveSettings(normalizeAISettings({ provider: 'shared' })) }}><Globe size={15} />共享远程模型{effectiveSettings?.provider === 'shared' && <Check size={14} />}</button>}
      {models.map((m) => <button type="button" key={m.id} className="desk-menu-row" onClick={() => selectModel(m)}><Box size={15} /><span className="min-w-0 flex-1 truncate">{m.name}</span><small>{m.rate}</small>{aiSettings?.provider === 'custom' && aiSettings.model === (m.model || m.name) && <Check size={14} />}</button>)}
      {!models.length && !cloudActive && <p className="px-3 py-2 text-xs text-text-subtle">还没有可选模型，可以添加自己的接口。</p>}
      <button type="button" className="desk-menu-row border-t border-line" onClick={() => { close(false); setAddOpen(true) }}><Settings size={15} />添加模型</button>
    </div>}
    <AddModelModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={selectModel} />
  </div>
}
