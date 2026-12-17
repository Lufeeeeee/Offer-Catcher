import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, LayoutTemplate, Search, X } from 'lucide-react'
import { useDialogFocus } from '../../lib/dialogFocus.js'
import { templateDownloadUrl, templateFileName } from '../../lib/templateCatalog.js'
import { PdfPageCanvas, TemplateThumb } from './TemplatePreview.jsx'

const DENSITIES = ['全部', '简约', '经典', '专业']
const COLOR_ORDER = ['全部', '商务蓝', '活力红', '清新绿', '优雅紫', '暖阳金', '曜石黑', '高级灰', '大地棕', '珍珠白', '莫兰迪']

function BigPreview({ template, width }) {
  return <div className="tpl-big-page" style={{ width }}>
    <PdfPageCanvas key={template.id} template={template} width={width} title={`${template.name} 模板大图预览`} />
  </div>
}

// 模板库：浏览、搜索、按色系/版式筛选，点击模板放大预览，满意后只下载这一款 Word 模板。
export default function TemplateBrowserModal({ open, templates = [], initialId, onClose }) {
  const { panelRef, onKeyDown } = useDialogFocus(open, onClose)
  const [query, setQuery] = useState('')
  const [color, setColor] = useState('全部')
  const [density, setDensity] = useState('全部')
  const [previewId, setPreviewId] = useState(null)
  const [bigWidth, setBigWidth] = useState(420)
  const bigBox = useRef(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setColor('全部')
    setDensity('全部')
    setPreviewId(initialId || templates[0]?.id || null)
  }, [open, initialId, templates])

  useEffect(() => {
    if (!open || !previewId) return undefined
    const node = bigBox.current
    if (!node) return undefined
    const update = () => {
      const next = Math.max(220, Math.min(520, Math.floor(node.clientWidth) - 32))
      setBigWidth((prev) => (prev === next ? prev : next))
    }
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [open, previewId])

  const colors = useMemo(() => {
    const present = new Set(templates.map((t) => t.colorFamily).filter(Boolean))
    return COLOR_ORDER.filter((name) => name === '全部' || present.has(name)).concat([...present].filter((name) => !COLOR_ORDER.includes(name)))
  }, [templates])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return templates.filter((t) => {
      if (color !== '全部' && t.colorFamily !== color) return false
      if (density !== '全部' && t.density !== density) return false
      if (!q) return true
      return [t.name, t.id, t.originalName, t.colorFamily, t.density].filter(Boolean).join(' ').toLowerCase().includes(q)
    })
  }, [templates, query, color, density])

  if (!open) return null
  const selected = templates.find((t) => t.id === previewId) || filtered[0] || templates[0] || null
  const download = (template) => <a className="desk-card-btn primary" href={template.downloadUrl || templateDownloadUrl(template.id)}
    download={template.fileName || templateFileName(template.id)} target="_blank" rel="noreferrer" title={`下载 ${template.name} Word 模板`}>
    <Download size={14} />下载此模板
  </a>

  const modal = <div className="desk-modal-backdrop tpl-modal-backdrop">
    <div aria-hidden="true" className="desk-modal-scrim" onClick={onClose} />
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="tpl-browser-title" tabIndex={-1} onKeyDown={onKeyDown}
      className="tpl-modal">
      <header className="tpl-modal-head">
        <div className="min-w-0">
          <h2 id="tpl-browser-title" className="flex items-center gap-2"><LayoutTemplate size={18} className="shrink-0 text-accent" />简历模板库</h2>
          <p className="mt-0.5 text-xs text-text-subtle">共 {templates.length} 款 Word 模板 · 点击模板放大预览，挑选喜欢的版式后单独下载</p>
        </div>
        <button type="button" className="desk-icon shrink-0" onClick={onClose} aria-label="关闭模板库"><X size={18} /></button>
      </header>

      <div className="tpl-filters">
        <label className="desk-search tpl-search">
          <Search size={14} aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索模板名称、色系或编号" aria-label="搜索模板" />
          {query && <button type="button" aria-label="清除搜索" onClick={() => setQuery('')}><X size={13} /></button>}
        </label>
        <div className="tpl-filter-row" role="group" aria-label="按色系筛选">
          <span className="tpl-filter-label">色系</span>
          {colors.map((name) => <button type="button" key={name} className={`tpl-chip ${color === name ? 'is-active' : ''}`} aria-pressed={color === name} onClick={() => setColor(name)}>{name}</button>)}
        </div>
        <div className="tpl-filter-row" role="group" aria-label="按版式密度筛选">
          <span className="tpl-filter-label">版式</span>
          {DENSITIES.map((name) => <button type="button" key={name} className={`tpl-chip ${density === name ? 'is-active' : ''}`} aria-pressed={density === name} onClick={() => setDensity(name)}>{name}</button>)}
        </div>
      </div>

      <div className="tpl-modal-body">
        <div className="tpl-grid chat-scroll" role="listbox" aria-label="模板列表">
          {filtered.length === 0 && <p className="tpl-empty">没有符合筛选条件的模板，换个关键词或清空筛选试试。</p>}
          {filtered.map((t) => <div key={t.id} role="option" aria-selected={selected?.id === t.id} className={`tpl-card ${selected?.id === t.id ? 'is-selected' : ''}`}>
            <TemplateThumb template={t} onPreview={(item) => setPreviewId(item.id)} />
            <div className="tpl-card-meta">
              <strong className="truncate" title={t.name}>{t.name}</strong>
              <small className="truncate">{t.colorFamily || '通用'}{t.density ? ` · ${t.density}` : ''}{t.hasPhotoSlot ? ' · 可放照片' : ''}</small>
            </div>
          </div>)}
        </div>

        <div className="tpl-preview-pane" ref={bigBox} aria-label="模板大图预览">
          {selected ? <>
            <div className="tpl-preview-head">
              <div className="min-w-0">
                <strong className="block truncate text-sm">{selected.name}</strong>
                <small className="block truncate text-xs text-text-subtle">{selected.colorFamily || '通用'}{selected.density ? ` · ${selected.density}` : ''} · 编号 {selected.catalogNo || selected.id}</small>
              </div>
              {download(selected)}
            </div>
            <div className="tpl-big-scroll chat-scroll">
              <BigPreview template={selected} width={bigWidth} />
            </div>
            <p className="tpl-preview-note">预览为模板原版第一页。下载后请在 Word / WPS 中填写自己的真实信息；把 9 项内容发给我，我可以帮你优化文字。</p>
          </> : <p className="tpl-empty">模板库暂时不可用，你仍然可以直接填写 9 项简历模板内容发给我优化。</p>}
        </div>
      </div>
    </div>
  </div>
  return typeof document === 'undefined' ? modal : createPortal(modal, document.body)
}
