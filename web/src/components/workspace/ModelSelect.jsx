import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box, Check, ChevronDown, Globe, Settings } from 'lucide-react'
import { normalizeAISettings } from '../../lib/ai.js'
import { readModels } from '../../lib/modelCatalog.js'
import { modelLabel } from '../../lib/workspaceModes.js'
import AddModelModal from './AddModelModal.jsx'

const EDGE = 12
const GAP = 8

// 计算浮层位置：挂到 body 并用 fixed 定位，宽度按视口取值（不随触发器宽度收缩），
// 避免手机端触发器很窄时弹层被挤成一条竖排文字，同时保证左右不超出屏幕。
function popoverPlacement(triggerEl) {
  const rect = triggerEl.getBoundingClientRect()
  const vw = window.innerWidth || document.documentElement.clientWidth
  const vh = window.innerHeight || document.documentElement.clientHeight
  const width = Math.max(200, Math.min(300, vw - EDGE * 2))
  const left = Math.max(EDGE, Math.min(rect.left, vw - width - EDGE))
  const maxHeight = Math.max(160, Math.min(380, Math.round(vh * 0.46)))
  const above = rect.top > vh * 0.55 && rect.top - GAP - 120 > EDGE
  return above
    ? { left, width, maxHeight, bottom: Math.max(EDGE, vh - rect.top + GAP), top: 'auto' }
    : { left, width, maxHeight, top: Math.min(Math.max(EDGE, rect.bottom + GAP), Math.max(EDGE, vh - maxHeight - EDGE)), bottom: 'auto' }
}

// 共享的模型选择菜单：输入框和顶栏复用同一套选项与切换逻辑。
export default function ModelSelect({ effectiveSettings, aiSettings, cloudActive, onSaveSettings, onOpenSettings, className = 'desk-model', compact = false, label }) {
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState([])
  const [addOpen, setAddOpen] = useState(false)
  const [place, setPlace] = useState(null)
  const wrap = useRef(null)
  const trigger = useRef(null)
  const popover = useRef(null)
  const text = label || modelLabel(effectiveSettings, aiSettings)

  useLayoutEffect(() => {
    if (!open) { setPlace(null); return undefined }
    const update = () => { if (trigger.current) setPlace(popoverPlacement(trigger.current)) }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [open, cloudActive, models.length])

  useEffect(() => {
    if (!open || !place) return undefined
    popover.current?.querySelector('button')?.focus()
    const inside = (target) => !!wrap.current?.contains(target) || !!popover.current?.contains(target)
    const outside = (e) => { if (!inside(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation()
      setOpen(false); trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', onKey) }
  }, [open, place])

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

  return <div ref={wrap} className="desk-model-wrap">
    <button type="button" ref={trigger} className={className} aria-label={`切换模型：${text}`} title={text} aria-expanded={open} onClick={toggle}>
      <Box size={15} /><span className="truncate">{compact ? (effectiveSettings?.provider === 'shared' ? '共享模型' : aiSettings?.provider === 'custom' && aiSettings.model ? aiSettings.model : '本地模式') : text}</span><ChevronDown size={12} />
    </button>
    {open && createPortal(<div ref={popover} className="desk-popover desk-model-popover" style={place || { left: 0, top: 0, visibility: 'hidden' }} role="region" aria-label="选择模型">
      <p className="desk-menu-title">选择模型</p>
      <button type="button" className="desk-menu-row" onClick={() => { close(false); onSaveSettings(normalizeAISettings({ provider: 'local' })) }}><Box size={15} /><span className="flex-1 truncate">本地模式</span>{effectiveSettings?.provider === 'local' && <Check size={14} className="shrink-0 text-accent" />}</button>
      {cloudActive && <button type="button" className="desk-menu-row" onClick={() => { close(false); onSaveSettings(normalizeAISettings({ provider: 'shared' })) }}><Globe size={15} /><span className="flex-1 truncate">共享远程模型</span>{effectiveSettings?.provider === 'shared' && <Check size={14} className="shrink-0 text-accent" />}</button>}
      {models.map((m) => <button type="button" key={m.id} className="desk-menu-row" onClick={() => selectModel(m)}><Box size={15} /><span className="min-w-0 flex-1 truncate">{m.name}</span><small className="shrink-0">{m.rate}</small>{aiSettings?.provider === 'custom' && aiSettings.model === (m.model || m.name) && <Check size={14} className="shrink-0 text-accent" />}</button>)}
      {!models.length && !cloudActive && <p className="px-3 py-2 text-xs text-text-subtle">还没有可选模型，可以添加自己的接口。</p>}
      <button type="button" className="desk-menu-row border-t border-line" onClick={() => { close(false); setAddOpen(true) }}><Settings size={15} /><span className="flex-1 truncate">添加模型</span></button>
    </div>, document.body)}
    <AddModelModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={selectModel} />
  </div>
}
