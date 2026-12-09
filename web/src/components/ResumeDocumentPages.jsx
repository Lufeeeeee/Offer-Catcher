import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

const MAX_PREVIEW_PAGES = 12

export default function ResumeDocumentPages({ data, width }) {
  const surfaceRef = useRef(null)
  const [status, setStatus] = useState({ loading: true, pages: 0, error: false })

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface || !width || !data) return undefined
    let alive = true
    let task
    let pageRender
    let destroyed = false
    const destroy = () => {
      if (!task || destroyed) return
      destroyed = true
      void task.destroy().catch(() => {})
    }
    setStatus({ loading: true, pages: 0, error: false })
    surface.replaceChildren()
    const renderPages = async () => {
      try {
        const { loadPdfDocument } = await import('../lib/pdf')
        if (!alive) return
        // PDF.js transfers its input buffer to the worker. Keep the export bytes intact.
        task = loadPdfDocument({ data: data.slice() })
        const pdf = await task.promise
        const count = Math.min(MAX_PREVIEW_PAGES, pdf.numPages)
        const dpr = Math.min(1.5, window.devicePixelRatio || 1)
        for (let number = 1; number <= count; number += 1) {
          const page = await pdf.getPage(number)
          if (!alive) return
          const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width * dpr)
          canvas.height = Math.ceil(viewport.height * dpr)
          canvas.style.width = `${viewport.width}px`
          canvas.style.height = `${viewport.height}px`
          canvas.className = 'block max-w-full border border-line bg-white shadow-sm'
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', `简历 PDF 第 ${number} 页`)
          pageRender = page.render({
            canvasContext: canvas.getContext('2d', { alpha: false }), viewport,
            transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
          })
          await pageRender.promise
          if (!alive) return
          surface.appendChild(canvas)
          page.cleanup()
        }
        if (alive) setStatus({ loading: false, pages: pdf.numPages, error: false })
      } catch {
        if (alive) setStatus({ loading: false, pages: 0, error: true })
      } finally { destroy() }
    }
    void renderPages()
    return () => {
      alive = false
      pageRender?.cancel()
      destroy()
    }
  }, [data, width])

  return (
    <div className="bg-[#edf0f2]" aria-label="最终文件的排版预览">
      <div ref={surfaceRef} className="flex flex-col gap-3" />
      {status.loading && <p role="status" className="flex min-h-24 items-center justify-center gap-2 text-xs text-muted"><Loader2 className="motion-safe:animate-spin" size={14} /> 正在显示 PDF 页面…</p>}
      {status.error && <p role="alert" className="p-4 text-xs text-[#933d39]">浏览器未能显示完整预览。你仍可导出 PDF，在阅读器中核对版式。</p>}
      {!!status.pages && <p className="px-3 py-2 text-center text-xs text-muted">共 {status.pages} 页{status.pages > MAX_PREVIEW_PAGES ? ` · 此处显示前 ${MAX_PREVIEW_PAGES} 页，请在导出的 PDF 中查看完整文件` : ''}</p>}
    </div>
  )
}
