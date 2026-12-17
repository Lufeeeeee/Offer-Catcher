import { useEffect, useRef, useState } from 'react'
import { Eye } from 'lucide-react'
import { loadPdfDocument } from '../../lib/pdf.js'
import { templatePreviewUrl, templateHtmlUrl } from '../../lib/templateCatalog.js'

// 模板预览：把模板第一页 PDF 渲染到 canvas；同时最多渲染 3 个，避免滚动时一次解码过多文件。
let activeRenders = 0
const waiting = []
function acquireSlot() {
  return new Promise((resolve) => {
    if (activeRenders < 3) { activeRenders += 1; resolve() }
    else waiting.push(resolve)
  })
}
function releaseSlot() {
  const next = waiting.shift()
  if (next) next()
  else activeRenders = Math.max(0, activeRenders - 1)
}

export function HtmlTemplateFallback({ template, width }) {
  const pageW = template.pageW || 794
  const pageH = template.pageH || 1123
  const scale = width / pageW
  return <div className="relative overflow-hidden bg-white" style={{ width, height: Math.round(pageH * scale) }}>
    <iframe title={`${template.name || template.id} 模板预览`} tabIndex={-1} sandbox=""
      src={template.htmlUrl || templateHtmlUrl(template.id)}
      className="pointer-events-none border-0"
      style={{ width: pageW, height: pageH, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
  </div>
}

export function PdfPageCanvas({ template, width, title }) {
  const canvasRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const src = template.previewUrl || templatePreviewUrl(template.id)
  useEffect(() => {
    if (!width) return undefined
    let alive = true
    let loadingTask
    let renderTask
    let slot = false
    setFailed(false)
    const run = async () => {
      try {
        await acquireSlot()
        slot = true
        if (!alive) return
        loadingTask = loadPdfDocument({ url: src })
        const doc = await loadingTask.promise
        if (!alive) return
        const page = await doc.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: width / base.width })
        const canvas = canvasRef.current
        if (!alive || !canvas) return
        const ratio = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.ceil(viewport.width * ratio)
        canvas.height = Math.ceil(viewport.height * ratio)
        canvas.style.width = `${Math.round(viewport.width)}px`
        canvas.style.height = `${Math.round(viewport.height)}px`
        renderTask = page.render({
          canvasContext: canvas.getContext('2d', { alpha: false }),
          viewport,
          transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        })
        await renderTask.promise
      } catch (error) {
        if (alive && error?.name !== 'RenderingCancelledException') setFailed(true)
      } finally {
        if (slot) releaseSlot()
        try { await loadingTask?.destroy?.() } catch { /* ignore */ }
      }
    }
    void run()
    return () => {
      alive = false
      try { renderTask?.cancel() } catch { /* ignore */ }
      try { loadingTask?.destroy?.() } catch { /* ignore */ }
    }
  }, [src, width])
  if (failed) return <HtmlTemplateFallback template={template} width={width} />
  return <canvas ref={canvasRef} role="img" aria-label={title || `${template.name || template.id} 模板预览`} className="block bg-white" />
}

// 懒加载缩略图：接近视口才渲染 PDF 第一页，点击打开大图预览。
export function TemplateThumb({ template, onPreview, className = '' }) {
  const boxRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node = boxRef.current
    if (!node) return undefined
    const update = () => {
      const next = Math.floor(node.clientWidth)
      if (next > 0) setWidth((prev) => (prev === next ? prev : next))
    }
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const node = boxRef.current
    if (!node) return undefined
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '260px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const pageW = template.pageW || 794
  const pageH = template.pageH || 1123
  return <button type="button" ref={boxRef} className={`tpl-thumb ${className}`}
    onClick={() => onPreview?.(template)} aria-label={`预览模板：${template.name || template.id}`} title="点击放大预览">
    <span className="tpl-thumb-ratio" style={{ paddingTop: `${((pageH / pageW) * 100).toFixed(2)}%` }} aria-hidden="true" />
    <span className="tpl-thumb-canvas">
      {visible && width > 0
        ? <PdfPageCanvas template={template} width={width} />
        : <span className="tpl-thumb-placeholder">{visible ? '正在渲染预览…' : '滚动到此处加载预览'}</span>}
    </span>
    <span className="tpl-thumb-overlay" aria-hidden="true"><Eye size={14} />预览</span>
  </button>
}
