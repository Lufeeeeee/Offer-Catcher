import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useResumeDraft } from '../hooks/useResumeDraft'
import { isResumeDraftPhase } from '../lib/resumeDraft'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Bot, Camera, Check, Download, Eye, FileText, History, Hourglass, LockKeyhole, MessageSquare, Plus, Search, Send, Sparkles, Star, Trash2, Wand2, X } from 'lucide-react'
import ResumeDocumentPages from './ResumeDocumentPages'
import ResumeSelect from './ResumeSelect'
import { agentFileName, buildResumeText, formatResumeIntake, parseResumeIntake, RESUME_INTAKE_TEMPLATE } from '../lib/resumeAgent'
import { canPolishResume, polishResumeIntake } from '../lib/agentChatLocal'
import { organizeResumeIntake } from '../lib/resumeOptimize'
import { applyConfirmedResumeSuggestion, confirmedResumeTargets, confirmedSuggestionQuote, interviewResumeOrigin, prefillConfirmedResume } from '../lib/confirmedResume'
import { fillTemplate } from '../lib/templateFill'
import { fillDocx } from '../lib/docxFill'
import { ApiError, agentChat as sendAgentChat, deleteResume as deleteResumeApi, downloadResume, generateDocx, getResumeMeta, getTemplate, listResumes, listTemplates } from '../lib/api'
import { saveLocalResume } from '../lib/localResumes'
import { canRequestResumeLayout, currentResumeLayout, requestResumeLayout } from '../lib/resumeLayout'
import { catalogTemplates, markTemplateRecent, normalizeTemplatePreferences, TEMPLATE_PREF_KEY, toggleTemplateFavorite } from '../lib/templateCatalog'
import { decodePhotoData, fileToPngData } from '../lib/photo'
import { isNative, saveAndShareDocx } from '../lib/native'
import { checkResumeQuality } from '../lib/resumeQuality'
import { cx } from '../lib/utils'

const INTAKE_PHASES = new Set(['chat', 'photo-choice', 'photo-file', 'polish'])
const LEGACY_DRAFT_FIELDS = ['name', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw']

// 从联系方式输入中提取手机号/邮箱（buildSections 读取 info.phone / info.email）
function withContact(info) {
  const raw = String(info.contactRaw ?? [info.phone, info.email].filter(Boolean).join(' · '))
  const phone = (raw.match(/1[3-9]\d{9}/) || [''])[0]
  const email = (raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [''])[0]
  return { ...info, phone, email, sourceFaithful: true }
}

async function saveResumeFile(bytes, filename) {
  if (isNative()) return saveAndShareDocx(bytes, filename)
  const type = filename.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const blob = new Blob([bytes], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

function AgentBubble({ children }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-ink text-white">
        <Bot size={14} />
      </span>
      <div className="max-w-[85%] rounded-[14px] rounded-tl-[4px] bg-paper px-4 py-3 text-[14px] leading-6 text-ink">{children}</div>
    </div>
  )
}

function ScaledPage({ html, scale, w, h, title }) {
  return (
    <div style={{ width: w * scale, height: h * scale }}>
      <iframe
        title={title}
        srcDoc={html}
        className="pointer-events-none border-0"
        style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: '0 0' }}
      />
    </div>
  )
}

// 缩略图最多同时渲染 3 个，避免 PDF 解析与光栅化挤占滚动和输入的主线程。
let activeThumbnailRenders = 0
const thumbnailRenderQueue = []
function acquireThumbnailRender() {
  if (activeThumbnailRenders < 3) {
    activeThumbnailRenders += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => thumbnailRenderQueue.push(resolve))
}
function releaseThumbnailRender() {
  const next = thumbnailRenderQueue.shift()
  if (next) next()
  else activeThumbnailRenders -= 1
}

function PdfCanvas({ template, src, data, width, title, onLoad, onError, className = '', thumbnail = false }) {
  const canvasRef = useRef(null)
  const callbacks = useRef({ onLoad, onError })
  callbacks.current = { onLoad, onError }
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let loadingTask
    let renderTask
    let destroyed = false
    let hasThumbnailSlot = false
    const destroy = () => {
      if (loadingTask && !destroyed) {
        destroyed = true
        void loadingTask.destroy()
      }
    }
    setFailed(false)
    const run = async () => {
      try {
        if (thumbnail) {
          await acquireThumbnailRender()
          hasThumbnailSlot = true
          if (!alive) return
        }
        const { loadPdfDocument } = await import('../lib/pdf')
        if (!alive) return
        loadingTask = loadPdfDocument(src ? { url: src } : { data })
        const doc = await loadingTask.promise
        const page = await doc.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: width / base.width })
        const canvas = canvasRef.current
        if (!alive || !canvas) return
        const outputScale = Math.min(window.devicePixelRatio || 1, thumbnail ? 1.25 : 2)
        canvas.width = Math.ceil(viewport.width * outputScale)
        canvas.height = Math.ceil(viewport.height * outputScale)
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`
        renderTask = page.render({
          canvasContext: canvas.getContext('2d', { alpha: false }),
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        })
        await renderTask.promise
        if (alive) callbacks.current.onLoad?.({ width: viewport.width, height: viewport.height })
      } catch (e) {
        if (alive && e?.name !== 'RenderingCancelledException') {
          setFailed(true)
          callbacks.current.onError?.(e)
        }
      } finally {
        if (hasThumbnailSlot) releaseThumbnailRender()
        destroy()
      }
    }
    void run()
    return () => {
      alive = false
      renderTask?.cancel()
      destroy()
    }
  }, [src, data, width, thumbnail])

  if (failed && template) return <TemplateFallback template={template} width={width} />
  if (failed) return <div style={{ width }} className="flex min-h-[80px] items-center justify-center text-[11px] text-muted">PDF 预览加载失败</div>
  return <canvas ref={canvasRef} role="img" aria-label={title} className={`pointer-events-none block bg-white ${className}`} />
}

function useElementWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = ref.current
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
  return [ref, width]
}

function ResponsivePage({ template, children }) {
  const [ref, measured] = useElementWidth()
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState(1)
  const maxWidth = Math.round(template.pageW * (expanded ? 1 : 0.72))
  const width = Math.round(Math.min(maxWidth, measured || maxWidth) * zoom)
  const scale = width / template.pageW
  return (
    <div className={cx('oc-document flex min-h-0 min-w-0 flex-1 flex-col bg-white', expanded && 'oc-document-expanded')}
      onKeyDown={(event) => {
        if (expanded && event.key === 'Escape') {
          event.stopPropagation()
          setExpanded(false)
          setZoom(1)
        }
      }}>
      <div className="flex shrink-0 items-center justify-between gap-1 pb-1 text-xs font-medium">
        <button type="button" className="flex min-h-10 items-center gap-1 px-2 text-accent"
          aria-expanded={expanded} onClick={() => { setExpanded(!expanded); setZoom(1) }}>
          {expanded ? <ArrowLeft size={16} /> : <Eye size={16} />}
          {expanded ? '退出全屏' : '全屏预览'}
        </button>
        <div className="flex items-center rounded-lg bg-paper">
          <button type="button" aria-label="缩小预览" disabled={zoom <= 1} className="h-10 w-10 text-lg disabled:opacity-30" onClick={() => setZoom(zoom - 0.5)}>−</button>
          <button type="button" className="h-10 w-14" onClick={() => setZoom(1)}>{zoom === 1 ? '适宽' : Math.round(zoom * 100) + '%'}</button>
          <button type="button" aria-label="放大预览" disabled={zoom >= 3} className="h-10 w-10 text-lg disabled:opacity-30" onClick={() => setZoom(zoom + 0.5)}>+</button>
        </div>
      </div>
      <div ref={ref} className="oc-page-scroll chat-scroll min-h-0 w-full flex-1 overflow-auto rounded-xl border border-line bg-paper shadow-sm">
        <div className="mx-auto overflow-hidden bg-white" style={{ width }}>
          {children({ width, scale, height: Math.round(template.pageH * scale) })}
        </div>
      </div>
    </div>
  )
}

function PreviewPane({ template, loading, error, layout, html }) {
  return (
    <ResponsivePage template={template}>
      {({ width, scale, height }) => (
        <div key={layout ? 'file' : loading ? 'loading' : error ? 'error' : 'content'} className="oc-resume-preview-reveal">
            {layout ? <ResumeDocumentPages data={layout.pdf} width={width} /> : loading ? (
              <div className="flex items-center justify-center gap-2 text-xs text-muted" style={{ height }} role="status">
                <Hourglass size={15} aria-hidden="true" /> 正在整理简历内容…
              </div>
            ) : error ? (
              <div className="flex items-center justify-center px-6 text-center text-xs text-[#c0504d]" style={{ height: Math.max(220, Math.round(height * 0.6)) }} role="alert">
                {error}
              </div>
            ) : <ScaledPage html={html} scale={scale} w={template.pageW} h={template.pageH} title="本机内容预览（非最终版式）" />}
        </div>
      )}
    </ResponsivePage>
  )
}

const DRAFT_STATUS = {
  idle: '编辑时会在此浏览器自动保存，不会上传。',
  saved: '本机草稿已保存',
  'text-only': '已保存文字和进度，但存储空间不足或头像无效。刷新后需重新添加头像。',
  unavailable: '无法自动保存到本机。请先保留此页面，完成后导出简历。',
  invalid: '此前的本机草稿无法读取，可以重新填写。',
  'clear-failed': '无法清除本机草稿。当前内容未被清除。',
}

const FLOW_PHASES = [
  ['chat', '填写信息'],
  ['template', '选择模板'],
  ['original', '原版预览'],
  ['preview', '生成简历'],
]
function PhaseIndicator({ phase }) {
  if (phase === 'history') return <div className="shrink-0 border-b border-line bg-[#fafafb] px-4 py-2 text-[12px] text-muted sm:px-6">保存在本机的简历</div>
  if (phase === 'review') return <div className="shrink-0 border-b border-line bg-[#fafafb] px-4 py-2 text-[12px] text-muted sm:px-6">确认复盘原文 · 不自动修改或保存</div>
  const active = phase === 'edit' ? 3 : Math.max(0, FLOW_PHASES.findIndex(([key]) => key === phase))
  return (
    <div className="shrink-0 border-b border-line bg-[#fafafb] px-4 py-2 sm:px-6">
      <div className="hidden grid-cols-4 gap-2 sm:grid">
        {FLOW_PHASES.map(([key, label], index) => (
          <div key={key} className={cx('flex items-center gap-2 text-[12px]', index === active ? 'font-medium text-ink' : 'text-muted')}>
            <span className={cx('flex h-4 w-4 items-center justify-center rounded-full text-[10px]', index === active ? 'bg-ink text-white' : 'bg-line/70 text-muted')}>{index + 1}</span>
            {label}
          </div>
        ))}
      </div>
      <p className="text-[12px] text-muted sm:hidden">当前 {active + 1}/4 · {FLOW_PHASES[active][1]}</p>
    </div>
  )
}

// Older mobile WebViews may not be able to start the PDF worker.
function TemplateFallback({ template, width }) {
  const scale = width / template.pageW
  return (
    <div className="relative overflow-hidden" style={{ width, height: template.pageH * scale }}>
      <iframe title={template.id + ' 模板示意图'} tabIndex={-1} sandbox=""
        className="pointer-events-none border-0" src={`/templates/${template.id}.html`}
        style={{ width: template.pageW, height: template.pageH, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
      <span className="absolute bottom-1 right-1 rounded bg-white/95 px-2 py-1 text-[11px] text-muted">模板示意图</span>
    </div>
  )
}

// 迷你模板预览：首次接近视口时加载，之后保留结果，来回滚动不再重复解析 PDF。
const MiniPreview = memo(function MiniPreview({ t }) {
  const [ref, cardWidth] = useElementWidth()
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return undefined
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return
        setVisible(true)
        io.disconnect()
      },
      { rootMargin: '160px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [])
  const width = cardWidth || 175
  const height = Math.round(width * t.pageH / t.pageW)
  return (
    <div ref={ref} className="relative flex justify-center overflow-hidden border-b border-line bg-[#f7f8fa]" style={{ height }}>
      {visible && !failed && (
        <PdfCanvas
          thumbnail
          title={`${t.id} 原版模板预览`}
          src={`/templates/pdf/${t.id}.pdf`}
          width={width}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {failed ? <TemplateFallback template={t} width={width} /> : !loaded && (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-[#a2a6af]">
          <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">
            {visible ? '原版加载中…' : '滚动到此处加载预览'}
          </span>
        </div>
      )}
    </div>
  )
})

function loadTemplatePreferences() {
  try {
    return normalizeTemplatePreferences(JSON.parse(localStorage.getItem(TEMPLATE_PREF_KEY) || '{}'))
  } catch {
    return { favorites: [], recent: [] }
  }
}

export default function ResumeAgent({ open, onClose, onComplete, aiSettings, initialPhase = 'chat', initialTemplateId = null, pendingSuggestion, initialInfo = null, intakeText = '' }) {
  const [phase, setPhase] = useState('entry')
  const [recovery, setRecovery] = useState(null)
  const [info, setInfo] = useState({})
  const [input, setInput] = useState('')
  const [intakeError, setIntakeError] = useState('')
  const [polishing, setPolishing] = useState(false)
  const [polishNotice, setPolishNotice] = useState('')
  const [templateId, setTemplateId] = useState(null)
  const [templates, setTemplates] = useState([])
  const [templateDetail, setTemplateDetail] = useState(null)
  const [query, setQuery] = useState('')
  const [localLayout, setLocalLayout] = useState(null)
  const [layout, setLayout] = useState(null)
  const [layoutBusy, setLayoutBusy] = useState(false)
  const [layoutError, setLayoutError] = useState('')
  const layoutRequestRef = useRef(null)
  const reduceMotion = useReducedMotion()
  const [previewError, setPreviewError] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [downloadNotice, setDownloadNotice] = useState(null)
  const [saveReceipt, setSaveReceipt] = useState(null)
  const [reviewDraft, setReviewDraft] = useState(null)
  const [groundedDraft, setGroundedDraft] = useState(false)
  const [resumes, setResumes] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyBusy, setHistoryBusy] = useState('')
  const [editMessages, setEditMessages] = useState([])
  const [editInput, setEditInput] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState('')
  const [editView, setEditView] = useState('chat')
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const intakeInputRef = useRef(null)
  const [templatePreferences, setTemplatePreferences] = useState(loadTemplatePreferences)
  const [libraryView, setLibraryView] = useState('all')
  const [colorFilter, setColorFilter] = useState('all')
  const [densityFilter, setDensityFilter] = useState('all')
  const bodyRef = useRef(null)
  const panelRef = useRef(null)
  const editBodyRef = useRef(null)
  const followEdit = useRef(true)
  const [unreadEdit, setUnreadEdit] = useState(false)
  const sessionRef = useRef(0)
  const draftSnapshot = useMemo(() => ({ info, phase, input, editInput, templateId, groundedDraft }),
    [info, phase, input, editInput, templateId, groundedDraft])
  const { status: draftStatus, read: readDraft, flush: flushDraft, discard: discardDraft } = useResumeDraft(open, draftSnapshot)
  const openDraftEntry = useCallback(() => {
    const { draft } = readDraft()
    setRecovery(draft)
    const incoming = !draft && intakeText ? parseResumeIntake(intakeText) : null
    if (!draft) {
      setInfo(incoming?.info || {})
      setInput(incoming?.info ? '' : intakeText)
      setTemplateId(null)
      setGroundedDraft(false)
    }
    setIntakeError(incoming?.error || '')
    setPolishNotice('')
    setPhase(draft ? 'recover' : incoming?.info ? 'photo-choice' : 'chat')
  }, [readDraft, intakeText])

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    const frame = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }))
    return () => {
      cancelAnimationFrame(frame)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [open])

  // 全局桌面最小宽度在全屏窄屏弹窗中会产生横向滚动，打开期间按视口修正并恢复。
  useEffect(() => {
    if (!open) return undefined
    const body = document.body
    const previous = body.style.minWidth
    const update = () => { body.style.minWidth = window.innerWidth <= 340 ? '0' : previous }
    update()
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      body.style.minWidth = previous
    }
  }, [open])

  // 列表只加载后端摘要；后端不可用时才动态加载完整本地配方。
  useEffect(() => {
    if (!open || templates.length) return
    let alive = true
    listTemplates()
      .then((list) => { if (alive) setTemplates(list) })
      .catch(() => import('../templates/index.json').then((m) => {
        if (alive) setTemplates(catalogTemplates(m.default))
      }))
      .catch(() => {})
    return () => { alive = false }
  }, [open, templates.length])

  // 选中后加载完整配方，供后端不可用时的本地下载回退使用。
  useEffect(() => {
    let alive = true
    setTemplateDetail(null)
    if (!templateId) return () => { alive = false }
    getTemplate(templateId)
      .then((t) => { if (alive) setTemplateDetail(t) })
      .catch(() => import('../templates/index.json').then((m) => {
        const t = catalogTemplates(m.default).find((x) => x.id === templateId)
        if (alive) setTemplateDetail(t || null)
      }))
      .catch(() => {})
    return () => { alive = false }
  }, [templateId])

  useEffect(() => {
    if (!templates.length) return
    const validIds = new Set(templates.map((t) => t.id))
    setTemplatePreferences((prev) => normalizeTemplatePreferences(prev, validIds))
  }, [templates])
  useEffect(() => {
    try {
      localStorage.setItem(TEMPLATE_PREF_KEY, JSON.stringify(templatePreferences))
    } catch {}
  }, [templatePreferences])
  useEffect(() => {
    if (!open || phase !== 'edit') {
      followEdit.current = true
      setUnreadEdit(false)
      return
    }
    const body = editBodyRef.current
    if (!body?.clientHeight) return
    if (followEdit.current) body.scrollTop = body.scrollHeight
    else if (editMessages.at(-1)?.role === 'assistant' || editError) setUnreadEdit(true)
  }, [editMessages, editError, editView, phase, open])

  useEffect(() => {
    const body = bodyRef.current
    if (body) {
      body.scrollTop = 0
      if (phase === 'template') body.parentElement.scrollTop = 0
    }
  }, [phase, open])

  useEffect(() => {
    if (!open) return undefined
    if (!pendingSuggestion) {
      setReviewDraft(null)
      if (initialInfo) {
        // 工作台「在简历Agent中打开」：跳过问卷，直达 AI 对话修改或预览。
        setRecovery(null)
        setInfo(initialInfo)
        setEditMessages([])
        if (initialTemplateId) setTemplateId(initialTemplateId)
        setPhase(initialPhase === 'preview' ? 'preview' : 'edit')
      } else if (initialPhase === 'history') {
        setPhase('history')
        void loadHistory()
      } else {
        openDraftEntry()
      }
      return undefined
    }
    setRecovery(null)
    let active = true
    const { origin, summary } = pendingSuggestion
    setPhase('review')
    setReviewDraft(null)
    const prepare = async () => {
      let saved
      if (origin?.resumeId) {
        try { saved = await getResumeMeta(origin.resumeId) } catch { /* the current draft can still be used */ }
      }
      if (!active) return
      const base = origin?.info || saved?.sourceInfo || prefillConfirmedResume(summary)
      const savedPhoto = saved?.sourceInfo?.photoData ? { photoData: saved.sourceInfo.photoData, photoMime: saved.sourceInfo.photoMime } : {}
      const nextBase = { ...savedPhoto, ...base }
      const targets = confirmedResumeTargets(nextBase)
      setReviewDraft({
        base: nextBase,
        targets,
        target: targets.length === 1 ? targets[0].id : '',
        existing: !!(origin?.info || saved?.sourceInfo),
        templateId: origin?.templateId || saved?.templateId || null,
        quote: confirmedSuggestionQuote(pendingSuggestion),
      })
    }
    void prepare()
    return () => { active = false }
  }, [open, initialPhase, initialTemplateId, pendingSuggestion, openDraftEntry, initialInfo])

  // initialInfo 直达 edit 时补一个默认模板，保证右侧预览可用（正常流程已有 templateId，不受影响）。
  useEffect(() => {
    if (!open || !initialInfo || templateId || !templates.length) return
    setTemplateId(templates[0].id)
  }, [open, initialInfo, templateId, templates])

  useEffect(() => {
    if (!open || !isResumeDraftPhase(phase) || !templates.length || !templateId
      || templates.some((item) => item.id === templateId && (phase !== 'template' || !info.photoData || item.hasPhotoSlot))) return
    setTemplateId(null)
    if (!INTAKE_PHASES.has(phase)) setPhase('template')
  }, [open, phase, templates, templateId, info.photoData])

  const submitMaterials = () => {
    const result = parseResumeIntake(input, { requireIntent: !groundedDraft })
    if (result.error) { setIntakeError(result.error); return }
    setInfo((previous) => ({ ...previous, ...result.info }))
    setInput('')
    setIntakeError('')
    setPhotoError('')
    setPhase('photo-choice')
  }
  const editMaterials = () => {
    setInput(formatResumeIntake(info))
    setIntakeError('')
    setPhase('chat')
  }
  const withoutPhoto = () => {
    setInfo((previous) => ({ ...previous, photoData: '', photoMime: '' }))
    setPhotoError('')
    setPhase('polish')
  }
  const finishMaterials = async (remote) => {
    if (polishing) return
    const session = sessionRef.current
    setPolishing(true)
    try {
      const result = remote ? await polishResumeIntake(info, aiSettings)
        : { info: groundedDraft ? info : organizeResumeIntake(info), source: 'local' }
      if (session !== sessionRef.current) return
      setInfo(result.info)
      setInput('')
      setPolishNotice(result.source === 'remote' ? 'AI 已润色文字。请核对修改后是否仍符合真实经历。'
        : remote ? '远程未返回可用的润色结果，已保留本机整理稿。' : '文字已在本机整理，可以挑选简历版式了。')
      resetLibrary()
      setPhase('template')
    } finally {
      if (session === sessionRef.current) setPolishing(false)
    }
  }

  const fullInfo = useMemo(() => withContact(info), [info])
  const templateSummary = templates.find((t) => t.id === templateId) || null
  const resumeQuality = useMemo(() => checkResumeQuality(fullInfo, {
    templateId: templateId || undefined,
    density: templateSummary?.density,
  }), [fullInfo, templateId, templateSummary?.density])
  const template = templateDetail?.id === templateId ? templateDetail : templateSummary
  const exactLayout = currentResumeLayout(layout, template?.id, fullInfo)
  const localPreview = currentResumeLayout(localLayout, template?.id, fullInfo)
  const layoutAvailable = !fullInfo.photoData && canRequestResumeLayout()
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const recentIds = templatePreferences.recent.map((item) => item.id)
    const list = templates.filter((t) => {
      const matchesQuery = !q || `${t.id} ${t.name} ${t.originalName || ''} ${t.catalogNo || ''}`.toLowerCase().includes(q)
      const matchesView = libraryView === 'all'
        || (libraryView === 'favorites' && templatePreferences.favorites.includes(t.id))
        || (libraryView === 'recent' && recentIds.includes(t.id))
      const matchesColor = colorFilter === 'all' || t.colorFamily === colorFilter
      const matchesDensity = densityFilter === 'all' || t.density === densityFilter
      return matchesQuery && matchesView && matchesColor && matchesDensity && (!info.photoData || t.hasPhotoSlot)
    })
    if (libraryView === 'recent') list.sort((a, b) => recentIds.indexOf(a.id) - recentIds.indexOf(b.id))
    return list
  }, [templates, query, libraryView, colorFilter, densityFilter, templatePreferences, info.photoData])
  const colorOptions = useMemo(() => [...new Set(templates.map((t) => t.colorFamily).filter(Boolean))], [templates])

  useEffect(() => {
    if (!open || !['preview', 'edit'].includes(phase) || !template || exactLayout) return undefined
    let alive = true
    setPreviewLoading(true)
    setPreviewError('')
    const run = async () => {
      try {
        const recipe = template.slots ? template : await getTemplate(template.id)
        const html = await fillTemplate(recipe, fullInfo)
        if (alive) setLocalLayout({ html, info: fullInfo, templateId: template.id })
      } catch {
        if (alive) setPreviewError('本机内容预览生成失败。仍可试用同源预览或导出 Word。')
      } finally {
        if (alive) setPreviewLoading(false)
      }
    }
    const timer = setTimeout(run, phase === 'edit' ? 300 : 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [open, phase, template?.id, fullInfo, exactLayout])

  useEffect(() => {
    setLayoutBusy(false)
    setLayoutError('')
    if (!open || !exactLayout) setLayout(null)
    return () => {
      layoutRequestRef.current?.abort()
      layoutRequestRef.current = null
    }
  }, [open, templateId, fullInfo])

  const renderExactLayout = async () => {
    if (!template || layoutRequestRef.current || !layoutAvailable) return
    const session = sessionRef.current
    const request = new AbortController()
    layoutRequestRef.current = request
    setLayoutBusy(true)
    setLayoutError('')
    const isCurrent = () => session === sessionRef.current && layoutRequestRef.current === request
    const timer = window.setTimeout(() => request.abort(), 90_000)
    try {
      const packet = await requestResumeLayout(template.id, fullInfo, { signal: request.signal })
      if (isCurrent()) setLayout({ ...packet, info: fullInfo, templateId: template.id })
    } catch (error) {
      if (isCurrent()) setLayoutError(request.signal.aborted ? '排版转换超时。请稍后重试。' : error.message)
    } finally {
      clearTimeout(timer)
      if (isCurrent()) {
        layoutRequestRef.current = null
        setLayoutBusy(false)
        setPreviewLoading(false)
      }
    }
  }

  const generatePreview = () => {
    setPhase('preview')
    // 服务端已启用同源排版时自动生成精确预览，避免网页预览与最终 Word 版式不一致。
    if (!exactLayout && layoutAvailable) void renderExactLayout()
  }

  const exportExactPdf = async () => {
    if (!exactLayout) return
    setDownloadError('')
    try { await saveResumeFile(exactLayout.pdf, agentFileName(fullInfo).replace(/\.docx$/i, '.pdf')) }
    catch { setDownloadError('PDF 导出失败，请重试。') }
  }

  // 文件导出和保存可编辑历史是两件事：本地空间不可用时仍可导出。
  const download = async () => {
    if (!template || downloading) return
    const session = sessionRef.current
    const native = isNative()
    let resumeId = null
    let generated = false
    let exported = false
    setDownloading(true)
    setDownloadError('')
    setDownloadNotice(null)
    try {
      let bytes
      try {
        if (exactLayout) {
          bytes = exactLayout.docx
          if (saveReceipt?.layout === exactLayout) resumeId = saveReceipt.resumeId
          else {
            try {
              resumeId = saveLocalResume(bytes, {
                name: fullInfo.name.trim(), intent: fullInfo.intent || '', templateId: template.id, sourceInfo: fullInfo,
              }).id
            } catch { /* A full local store must not prevent export of the rendered file. */ }
          }
        } else {
          const result = await generateDocx(template.id, fullInfo)
          bytes = result.bytes
          resumeId = result.resumeId || null
        }
      } catch (error) {
        if (error instanceof ApiError && error.structured) throw error
        let fallback = template
        if (!fallback.slots) {
          try {
            fallback = await getTemplate(template.id)
          } catch {
            const m = await import('../templates/index.json')
            fallback = catalogTemplates(m.default).find((x) => x.id === template.id)
          }
        }
        if (!fallback) throw new Error('模板不可用，请换一个模板重试')
        bytes = await fillDocx(fallback, fullInfo, decodePhotoData(fullInfo.photoData, fullInfo.photoMime) || undefined)
      }
      generated = true
      if (session !== sessionRef.current) return
      setSaveReceipt(resumeId ? { resumeId, info: fullInfo, templateId: template.id, layout: exactLayout } : null)
      await saveResumeFile(bytes, agentFileName(fullInfo))
      exported = true
      if (session === sessionRef.current) setTemplatePreferences((prev) => markTemplateRecent(prev, template.id))
    } catch (error) {
      if (session === sessionRef.current) setDownloadError(error?.message || 'Word 导出失败，请重试')
    } finally {
      if (session === sessionRef.current) {
        if (generated) setDownloadNotice({ saved: !!resumeId, exported, native, info: fullInfo, templateId: template.id })
        setDownloading(false)
      }
    }
  }

  const completeInterview = (sourceInfo, origin) => {
    if (!sourceInfo || !['name', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'intent'].some((key) => String(sourceInfo[key] || '').trim())) {
      throw new Error('这份简历没有可用于面试的内容，请先填写简历。')
    }
    flushDraft()
    setPhase('entry')
    onComplete(buildResumeText(sourceInfo), agentFileName(sourceInfo), interviewResumeOrigin(sourceInfo, origin))
  }
  const startInterview = () => {
    setDownloadError('')
    try {
      completeInterview(fullInfo, {
        templateId: template?.id,
        resumeId: saveReceipt?.info === fullInfo && saveReceipt.templateId === template?.id ? saveReceipt.resumeId : null,
      })
    } catch (error) {
      setDownloadError(error?.message || '简历读取失败，请重试')
    }
  }

  const loadHistory = async () => {
    setHistoryLoading(true)
    setHistoryError('')
    try {
      setResumes(await listResumes())
    } catch (error) {
      setHistoryError(error?.message || '历史记录加载失败')
    } finally {
      setHistoryLoading(false)
    }
  }
  const openHistory = () => {
    flushDraft()
    setPhase('history')
    loadHistory()
  }
  const historyDownload = async (rec) => {
    setHistoryBusy(`download:${rec.id}`)
    setHistoryError('')
    try {
      await saveResumeFile(await downloadResume(rec.id), agentFileName(rec))
    } catch (error) {
      setHistoryError(error?.message || '下载失败，请重试')
    } finally {
      setHistoryBusy('')
    }
  }
  const openEditableDraft = (sourceInfo, selectedTemplate, fromReport = false) => {
    sessionRef.current += 1
    setEditMessages([])
    setEditInput('')
    setEditBusy(false)
    setEditError('')
    setEditView('chat')
    setPhotoError('')
    setDownloadError('')
    setDownloadNotice(null)
    setSaveReceipt(null)
    setDownloading(false)
    setGroundedDraft(fromReport)
    setInfo(sourceInfo)
    setTemplateId(selectedTemplate || null)
    setInput(formatResumeIntake(sourceInfo))
    setIntakeError('')
    setPolishNotice('')
    setPhotoBusy(false)
    setPolishing(false)
    setPhase('chat')
  }
  const restoreDraft = () => {
    if (!recovery) return
    openEditableDraft(recovery.info, recovery.templateId, recovery.groundedDraft)
    const unfinishedField = recovery.phase === 'chat' && LEGACY_DRAFT_FIELDS[recovery.step]
    if (unfinishedField && recovery.input.trim()) setInput(formatResumeIntake({ ...recovery.info, [unfinishedField]: recovery.input }))
    else if (recovery.input) setInput(recovery.input)
    setEditInput(recovery.editInput)
    setPhase(recovery.phase)
    setRecovery(null)
  }
  const confirmDraftReplacement = () => !readDraft().draft || window.confirm('打开这份简历会替换当前本机草稿。已导出的历史简历不会改变。继续吗？')
  const applyReview = () => {
    if (!reviewDraft?.quote || !reviewDraft.target || !confirmDraftReplacement()) return
    const next = applyConfirmedResumeSuggestion(reviewDraft.base, pendingSuggestion, reviewDraft.target)
    openEditableDraft(next, reviewDraft.templateId, true)
    setReviewDraft(null)
  }
  const historyEdit = async (rec, useForInterview = false) => {
    const session = sessionRef.current
    setHistoryBusy(`${useForInterview ? 'interview' : 'edit'}:${rec.id}`)
    setHistoryError('')
    try {
      const detail = await getResumeMeta(rec.id)
      if (session !== sessionRef.current) return
      if (!detail.sourceInfo) throw new Error('这条历史记录没有可编辑内容，只能导出 Word。')
      if (useForInterview) completeInterview(detail.sourceInfo, { resumeId: rec.id, templateId: detail.templateId })
      else if (confirmDraftReplacement()) openEditableDraft(detail.sourceInfo, detail.templateId)
    } catch (error) {
      if (session === sessionRef.current) setHistoryError(error?.message || '简历信息读取失败')
    } finally {
      setHistoryBusy('')
    }
  }
  const historyDelete = async (rec) => {
    if (!window.confirm(`确定删除「${rec.name || '这份简历'}」吗？此操作不可撤销。`)) return
    setHistoryBusy(`delete:${rec.id}`)
    setHistoryError('')
    try {
      await deleteResumeApi(rec.id)
      setResumes((items) => items.filter((item) => item.id !== rec.id))
    } catch (error) {
      setHistoryError(error?.message || '删除失败，请重试')
    } finally {
      setHistoryBusy('')
    }
  }

  const resetConversation = (prefill = '') => {
    if ((recovery || readDraft().draft || Object.keys(info).length || editMessages.length)
      && !window.confirm('清除当前本机草稿并新建对话？历史简历和模板收藏会保留。')) return
    if (!discardDraft()) return
    setRecovery(null)
    sessionRef.current += 1
    setPhase('chat')
    setInfo({})
    setInput(prefill)
    setIntakeError('')
    setPolishing(false)
    setPolishNotice('')
    setTemplateId(null)
    setTemplateDetail(null)
    setQuery('')
    setLocalLayout(null)
    setLayout(null)
    setLayoutError('')
    setPreviewError('')
    setPreviewLoading(false)
    setDownloading(false)
    setDownloadError('')
    setDownloadNotice(null)
    setSaveReceipt(null)
    setReviewDraft(null)
    setGroundedDraft(false)
    setEditMessages([])
    setEditInput('')
    setEditBusy(false)
    setEditError('')
    setEditView('chat')
    setPhotoError('')
    setPhotoBusy(false)
    setHistoryError('')
    setHistoryBusy('')
  }
  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || photoBusy) return
    const session = sessionRef.current
    setPhotoError('')
    setPhotoBusy(true)
    try {
      const photo = await fileToPngData(file)
      if (session === sessionRef.current) setInfo((previous) => ({ ...previous, ...photo }))
    } catch (error) {
      if (session === sessionRef.current) setPhotoError(error?.message || '照片读取失败')
    } finally {
      if (session === sessionRef.current) setPhotoBusy(false)
    }
  }
  const removePhoto = () => {
    setPhotoError('')
    setInfo((previous) => ({ ...previous, photoData: '', photoMime: '' }))
  }
  const submitEdit = async () => {
    const message = editInput.trim()
    if (!message || editBusy) return
    const session = sessionRef.current
    const history = editMessages.slice(-12)
    followEdit.current = true
    setUnreadEdit(false)
    setEditMessages((items) => [...items, { role: 'user', content: message }].slice(-12))
    setEditInput('')
    setEditBusy(true)
    setEditError('')
    try {
      const result = await sendAgentChat(fullInfo, message, history, aiSettings)
      if (session !== sessionRef.current) return
      setInfo(result.info)
      setEditMessages((items) => [...items, { role: 'assistant', content: result.reply }].slice(-12))
    } catch (error) {
      if (session === sessionRef.current) setEditError(error?.message || 'AI 修改失败，请重试')
    } finally {
      if (session === sessionRef.current) setEditBusy(false)
    }
  }
  const resetLibrary = () => {
    setQuery('')
    setLibraryView('all')
    setColorFilter('all')
    setDensityFilter('all')
  }
  const toggleFavorite = (id) => setTemplatePreferences((prev) => toggleTemplateFavorite(prev, id))
  const close = () => {
    flushDraft()
    setPhase('entry')
    sessionRef.current += 1
    setDownloading(false)
    setHistoryBusy('')
    setEditBusy(false)
    setPhotoBusy(false)
    setPolishing(false)
    onClose()
  }
  const currentNotice = downloadNotice?.info === fullInfo && downloadNotice.templateId === template?.id ? downloadNotice : null

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: reduceMotion ? 1 : 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-0 backdrop-blur-sm sm:p-4"
          onClick={close}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="oc-resume-dialog-title"
            tabIndex={-1}
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 8 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.target.tagName !== 'SELECT') { event.preventDefault(); close(); return }
              if (event.key !== 'Tab') return
              const focusable = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]')].filter((item) => item.getClientRects().length && item.tabIndex >= 0)
              const first = focusable[0]
              const last = focusable.at(-1)
              if (event.shiftKey && (event.target === first || event.target === event.currentTarget)) { event.preventDefault(); last?.focus() }
              else if (!event.shiftKey && event.target === last) { event.preventDefault(); first?.focus() }
            }}
            className="flex h-[100dvh] w-full max-w-[1120px] flex-col overflow-hidden rounded-none bg-white font-sans antialiased shadow-float sm:h-[92vh] sm:max-h-[920px] sm:rounded-[24px]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white">
                  <Bot size={17} />
                </span>
                <div>
                  <h2 id="oc-resume-dialog-title" className="text-[17px] font-semibold tracking-[-0.02em]">简历 Agent</h2>
                  <p className="mt-0.5 hidden text-[12px] text-muted sm:block">
                    {phase === 'recover' ? '恢复保存在此浏览器的编辑进度'
                      : INTAKE_PHASES.has(phase)
                        ? '填写文字、选择照片，再整理内容'
                      : phase === 'template'
                        ? '「单页简历326款」157 款真实版式 · 搜索编号挑选'
                        : phase === 'original'
                          ? '模板预览'
                          : phase === 'history'
                            ? '查看本机副本，用于面试或编辑新版本'
                            : phase === 'review'
                              ? '只使用复盘中可核对的原话'
                              : '预览、导出 Word 或使用当前内容练习'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => resetConversation()}
                  title="新建对话"
                  className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted transition-colors hover:bg-paper hover:text-ink"
                >
                  <Plus size={15} /> <span className="hidden sm:inline">新建对话</span>
                </button>
                <button
                  type="button"
                  onClick={openHistory}
                  disabled={polishing || photoBusy}
                  title="历史简历"
                  className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted transition-colors hover:bg-paper hover:text-ink"
                >
                  <History size={15} /> <span className="hidden sm:inline">历史简历</span>
                </button>
                <button
                  type="button"
                  onClick={close}
                  aria-label="关闭"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            {isResumeDraftPhase(phase) || ['review', 'history'].includes(phase) ? <PhaseIndicator phase={phase} /> : null}
            {(isResumeDraftPhase(phase) || draftStatus === 'clear-failed') && (
              <p role="status" className={cx('shrink-0 border-b border-line px-4 py-1.5 text-[11px] leading-4 sm:px-6',
                ['idle', 'saved'].includes(draftStatus) ? 'text-muted' : 'bg-[#fffcf6] text-[#72491b]')}>
                {DRAFT_STATUS[draftStatus]}
              </p>
            )}

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {phase === 'recover' && recovery && (
                <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
                  <section className="mx-auto max-w-[570px] border-l-2 border-accent bg-[#f8f8fd] px-5 py-6 sm:px-7" aria-labelledby="resume-draft-title">
                    <h3 id="resume-draft-title" className="text-lg font-semibold">继续上次草稿</h3>
                    <p className="mt-2 break-words text-sm leading-6 text-ink">
                      {recovery.info.name?.trim() || '未命名简历'}{recovery.templateId ? ` · ${recovery.templateId}` : ''}
                    </p>
                    {recovery.savedAt && <p className="mt-1 text-xs text-muted">上次保存：{new Date(recovery.savedAt).toLocaleString('zh-CN')}</p>}
                    <p className="mt-3 text-sm leading-6 text-muted">草稿只保存在此浏览器，不是已导出的历史版本。</p>
                    {recovery.photoOmitted && <p className="mt-2 text-xs leading-5 text-[#72491b]">上次未能保存头像，恢复后可重新添加。</p>}
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button type="button" onClick={restoreDraft} className="min-h-[42px] rounded-lg bg-ink px-4 text-sm font-medium text-white hover:opacity-85 focus-visible:outline-accent">恢复草稿</button>
                      {intakeText && <button type="button" onClick={() => resetConversation(intakeText)} className="oc-btn oc-btn-ghost">使用刚发送的材料</button>}
                      <button type="button" onClick={() => resetConversation()} className="min-h-[42px] rounded-lg border border-line bg-white px-4 text-sm font-medium text-ink hover:border-accent focus-visible:outline-accent">清除草稿</button>
                    </div>
                  </section>
                </div>
              )}
              {phase === 'review' && (
                <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
                  <section className="mx-auto max-w-[680px] rounded-[16px] border border-line bg-white p-4 sm:p-6" aria-labelledby="resume-review-title">
                    <h3 id="resume-review-title" className="text-base font-semibold">把复盘原话加入简历</h3>
                    {!reviewDraft ? (
                      <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted" role="status"><Hourglass size={14} aria-hidden="true" /> 正在读取简历草稿…</p>
                    ) : reviewDraft.quote ? (
                      <>
                        <p className="mt-2 text-sm leading-6 text-muted">
                          {reviewDraft.existing ? '在本次练习使用的可编辑信息上创建草稿。' : '从本次简历原文中预填可识别的信息，未识别的项目可手动补充。'}
                          仅添加下列原话，不会推断职责、成果或数字。
                        </p>
                        <blockquote className="chat-scroll mt-4 max-h-[38dvh] overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-accent bg-[#f8f8fd] px-4 py-3 text-sm leading-6">{reviewDraft.quote}</blockquote>
                        <ResumeSelect className="mt-4" label="添加到哪个位置？" value={reviewDraft.target}
                          onChange={(target) => setReviewDraft((current) => ({ ...current, target }))}
                          placeholder="请选择对应经历或自我评价" options={reviewDraft.targets} />
                        <p className="mt-3 text-xs leading-5 text-muted">确认后可手动修改草稿。只有点击「保存并导出」才尝试保存可编辑副本；原版本不会被覆盖。</p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button type="button" onClick={applyReview} disabled={!reviewDraft.target} className="min-h-[42px] rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:opacity-85 disabled:opacity-40">原样加入草稿</button>
                          <button type="button" onClick={close} className="min-h-[42px] rounded-lg border border-line px-4 py-2 text-sm font-medium text-muted hover:text-ink">不采用</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="mt-3 text-sm leading-6 text-muted">无法在来源文本中核对这段原话，未修改简历。</p>
                        <button type="button" onClick={close} className="mt-3 min-h-[42px] rounded-lg border border-line px-4 py-2 text-sm font-medium">返回复盘</button>
                      </>
                    )}
                  </section>
                </div>
              )}
              {INTAKE_PHASES.has(phase) && (
                <div ref={bodyRef} className="chat-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
                  <div className="mx-auto w-full max-w-[760px] space-y-4">
                    {phase === 'chat' && (
                      <>
                        <AgentBubble>
                          {groundedDraft ? '已把你确认的复盘原话放进填写框。请核对内容，再发送。' : '请按下面的格式填写后一次发给我。姓名和求职意向必填，其余可留空。'}
                          {!input.trim() && (
                            <div className="mt-3 border-l-2 border-accent bg-white px-3 py-2.5">
                              <div className="whitespace-pre-line text-sm leading-6">{RESUME_INTAKE_TEMPLATE}</div>
                              <button type="button" className="oc-btn oc-btn-ghost mt-2" onClick={() => { setInput(RESUME_INTAKE_TEMPLATE); setIntakeError(''); intakeInputRef.current?.focus() }}>将模板填入输入框</button>
                            </div>
                          )}
                        </AgentBubble>
                        <form onSubmit={(event) => { event.preventDefault(); submitMaterials() }} className="rounded-inset border border-line bg-white p-3 sm:p-4">
                          <label htmlFor="resume-intake-input" className="text-sm font-semibold">简历填写内容</label>
                          <textarea id="resume-intake-input" ref={intakeInputRef} rows={input.trim() ? 10 : 4} value={input}
                            onChange={(event) => { setInput(event.target.value); setIntakeError('') }}
                            placeholder="粘贴或按模板逐行填写；回车换行"
                            aria-invalid={!!intakeError} aria-describedby="resume-intake-hint"
                            className="oc-field mt-2 resize-y py-2.5 leading-6" />
                          <p id="resume-intake-hint" className="mt-1 text-xs leading-5 text-muted">项目和实习经历可写多行：先写名称或岗位，下一行写你实际做过的事。多段之间用空行分隔。</p>
                          {intakeError && <p role="alert" className="mt-2 text-xs text-danger">{intakeError}</p>}
                          <div className="mt-3 flex justify-end"><button type="submit" className="oc-btn oc-btn-primary" disabled={!input.trim()}><Send size={14} />发送填写内容</button></div>
                        </form>
                      </>
                    )}
                    {phase === 'photo-choice' && (
                      <>
                        <AgentBubble>已收到文字材料。需要在简历上加一张照片吗？照片是可选的。</AgentBubble>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className="oc-btn oc-btn-primary" onClick={() => setPhase('photo-file')}><Camera size={14} />需要照片</button>
                          <button type="button" className="oc-btn oc-btn-ghost" onClick={withoutPhoto}>不加照片</button>
                          <button type="button" className="oc-btn text-muted" onClick={editMaterials}>返回修改文字</button>
                        </div>
                      </>
                    )}
                    {phase === 'photo-file' && (
                      <>
                        <AgentBubble>请选择一张 PNG 或 JPG。照片会在本机裁剪成 3:4，加入导出的简历。</AgentBubble>
                        <section className="rounded-inset border border-line bg-white p-4" aria-label="简历照片">
                          <p className="flex items-start gap-2 text-sm leading-6 text-coach-ink"><LockKeyhole size={16} className="mt-1 shrink-0" aria-hidden="true" /><span>照片只在本机处理和保存，不会发给模型或排版服务器。</span></p>
                          {info.photoData && <img src={info.photoData} alt="已选择的简历照片" className="mt-3 h-24 w-[72px] rounded-control border border-line object-cover" />}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <label className={cx('oc-btn oc-btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-accent', photoBusy && 'opacity-50')}>
                              <Camera size={14} aria-hidden="true" />{photoBusy ? '正在处理照片…' : info.photoData ? '更换本机照片' : '选择本机照片'}
                              <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={photoBusy} onChange={uploadPhoto} />
                            </label>
                            {info.photoData && <button type="button" className="oc-btn text-muted" disabled={photoBusy} onClick={removePhoto}>移除照片</button>}
                            <button type="button" className="oc-btn oc-btn-primary" disabled={!info.photoData || photoBusy} onClick={() => setPhase('polish')}>使用照片并继续</button>
                            <button type="button" className="oc-btn text-muted" disabled={photoBusy} onClick={withoutPhoto}>不加照片</button>
                          </div>
                          {photoError && <p role="alert" className="mt-2 text-xs text-danger">{photoError}</p>}
                        </section>
                      </>
                    )}
                    {phase === 'polish' && (
                      <>
                        <AgentBubble>材料已齐。{info.photoData ? '照片已就绪。' : '本份简历不加照片。'}接下来整理文字，再挑选一款简历版式。</AgentBubble>
                        <div className="flex flex-wrap gap-2" aria-busy={polishing}>
                          {!groundedDraft && canPolishResume(info, aiSettings) && <button type="button" className="oc-btn oc-btn-primary" disabled={polishing} onClick={() => finishMaterials(true)}><Sparkles size={14} />AI 润色并选模板</button>}
                          <button type="button" className={cx('oc-btn', !groundedDraft && canPolishResume(info, aiSettings) ? 'oc-btn-ghost' : 'oc-btn-primary')} disabled={polishing} onClick={() => finishMaterials(false)}><Wand2 size={14} />{groundedDraft ? '保留原文并选模板' : '本机整理并选模板'}</button>
                          <button type="button" className="oc-btn text-muted" disabled={polishing} onClick={() => setPhase('photo-choice')}>修改照片选择</button>
                        </div>
                        {polishing ? <p role="status" className="text-xs text-muted">正在整理文字…</p>
                          : !groundedDraft && canPolishResume(info, aiSettings) && <p className="text-xs leading-5 text-muted">AI 润色仅发送你填写的经历和自我评价，不发送姓名、年龄、联系方式或照片字段。</p>}
                      </>
                    )}
                  </div>
                </div>
              )}

              {phase === 'history' && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="shrink-0 border-b border-line bg-white px-3 py-3 sm:px-6 sm:py-4">
                    <div className="mx-auto w-full max-w-[840px]">
                      <div className="flex items-center justify-between gap-3">
                        <button type="button" onClick={openDraftEntry} className="inline-flex min-h-[36px] items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink">
                          <ArrowLeft size={13} /> 返回制作简历
                        </button>
                        <button
                          type="button"
                          onClick={loadHistory}
                          disabled={historyLoading}
                          className="min-h-[36px] rounded-lg border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:text-ink disabled:opacity-50"
                        >
                          刷新
                        </button>
                      </div>
                      <h3 className="mt-2 text-sm font-semibold">历史简历</h3>
                      <p className="mt-1 text-[12px] leading-5 text-muted">仅在本浏览器或 App 中可见。编辑后保存会创建新版本，不会覆盖原稿。</p>
                    </div>
                  </div>
                  <div ref={bodyRef} className="chat-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-5">
                    <div className="mx-auto w-full max-w-[840px]">
                      {historyLoading ? (
                        <div className="flex items-center justify-center gap-2 py-20 text-xs text-muted">
                          <Hourglass size={15} aria-hidden="true" /> 正在读取历史记录…
                        </div>
                      ) : (
                        <>
                          {historyError && <p className="mb-3 rounded-lg bg-[#fff4f2] px-3 py-2 text-xs text-[#c0504d]">{historyError}</p>}
                          {!resumes.length && !historyError ? (
                            <div className="flex flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-line px-4 py-20 text-center text-xs text-muted">
                              <FileText size={22} /> 还没有保存的简历。生成预览后，点击「保存并导出」创建可编辑副本。
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {resumes.map((rec) => (
                                <div key={rec.id} className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-4 md:flex-row md:items-center md:justify-between">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-semibold">{rec.name || '候选人'}</span>
                                      <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] text-muted">{rec.intent || '未填写岗位'}</span>
                                      {typeof rec.editable === 'boolean' && <span className="text-[11px] text-muted">{rec.editable ? '可编辑副本' : '仅 Word 文件'}</span>}
                                    </div>
                                    <p className="mt-1.5 break-words text-[12px] leading-5 text-muted">
                                      {rec.templateId} · {new Date(rec.createdAt).toLocaleString('zh-CN')} · {Math.max(1, Math.round((rec.size || 0) / 1024))} KB
                                    </p>
                                  </div>
                                  <div className="grid shrink-0 grid-cols-2 gap-2 md:flex md:items-center">
                                    {rec.editable !== false && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => historyEdit(rec, true)}
                                          disabled={!!historyBusy}
                                          className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg bg-ink px-3 py-1.5 text-[12px] text-white disabled:opacity-40"
                                        >
                                          {historyBusy === `interview:${rec.id}` ? <Hourglass size={12} aria-hidden="true" /> : <Sparkles size={12} />} 用于面试
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => historyEdit(rec)}
                                          disabled={!!historyBusy}
                                          className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink disabled:opacity-40"
                                        >
                                          {historyBusy === `edit:${rec.id}` ? <Hourglass size={12} aria-hidden="true" /> : <Wand2 size={12} />} 编辑副本
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => historyDownload(rec)}
                                      disabled={!!historyBusy}
                                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink disabled:opacity-40"
                                    >
                                      {historyBusy === `download:${rec.id}` ? <Hourglass size={12} aria-hidden="true" /> : <Download size={12} />} 导出 Word
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => historyDelete(rec)}
                                      disabled={!!historyBusy}
                                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-[12px] text-[#c0504d] transition-colors hover:bg-[#fff4f2] disabled:opacity-40"
                                    >
                                      <Trash2 size={12} /> 删除
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {phase === 'template' && (
                <div className="oc-template-browser flex min-h-0 flex-1 flex-col">
                  <div className="shrink-0 border-b border-line bg-white px-3 py-3 sm:px-6 sm:py-4">
                    <h3 className="text-sm font-semibold">简历模板库</h3>
                    {(polishNotice || info.photoData) && <p className="mb-3 mt-1 text-xs leading-5 text-muted" role="status">{polishNotice}{info.photoData && ' 已筛选带照片位置的版式。'}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="relative min-w-0 flex-1">
                        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#80848d]" />
                        <input
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="搜索风格名称或原编号，如：商务蓝 / 单页44"
                          className="min-h-[40px] w-full rounded-[10px] border border-line bg-white py-2 pl-8 pr-3 text-xs outline-none transition-colors focus:border-accent/60"
                        />
                      </div>
                      <span className="shrink-0 text-[12px] text-muted">
                        {templates.length ? `共 ${filtered.length} / ${templates.length} 款` : '模板加载中…'}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {[['all', '全部'], ['favorites', `收藏 ${templatePreferences.favorites.length}`], ['recent', '最近使用']].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setLibraryView(key)}
                          aria-pressed={libraryView === key}
                          className={cx('min-h-[30px] rounded-full px-3 text-[12px]', libraryView === key ? 'bg-ink text-white' : 'bg-paper text-muted hover:text-ink')}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,145px)_minmax(0,145px)_auto_1fr]">
                      <ResumeSelect label="色系" value={colorFilter} onChange={setColorFilter}
                        options={[{ id: 'all', label: '全部色系' }, ...colorOptions.map((color) => ({ id: color, label: color }))]} />
                      <ResumeSelect label="版式密度" value={densityFilter} onChange={setDensityFilter}
                        options={[{ id: 'all', label: '全部版式' }, ...['简约', '经典', '专业'].map((mode) => ({ id: mode, label: mode }))]} />
                      {(query || libraryView !== 'all' || colorFilter !== 'all' || densityFilter !== 'all') && (
                        <button type="button" onClick={resetLibrary} className="oc-resume-control">清除筛选</button>
                      )}
                      <p role="status" className="self-center text-right text-xs text-muted sm:col-start-4">{filtered.length} 个模板</p>
                    </div>
                  </div>
                  <div ref={bodyRef} className="chat-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-5">
                    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
                      {filtered.map((t) => {
                        const favorite = templatePreferences.favorites.includes(t.id)
                        return (
                          <article
                            key={t.id}
                            className={cx(
                              'relative overflow-hidden rounded-[14px] border bg-white transition-colors',
                              templateId === t.id ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:border-accent/50',
                            )}
                            style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 360px' }}
                          >
                            <button
                              type="button"
                              onClick={() => toggleFavorite(t.id)}
                              aria-label={favorite ? `取消收藏 ${t.name}` : `收藏 ${t.name}`}
                              aria-pressed={favorite}
                              className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-muted shadow-sm transition-colors hover:text-accent"
                            >
                              <Star size={14} fill={favorite ? 'currentColor' : 'none'} className={favorite ? 'text-accent' : ''} />
                            </button>
                            <button type="button" onClick={() => setTemplateId(t.id)} className="block w-full text-left">
                              <div className="relative">
                                <MiniPreview t={t} />
                                {templateId === t.id && (
                                  <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white">
                                    <Check size={12} />
                                  </span>
                                )}
                              </div>
                              <div className="p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-xs font-semibold" title={t.name}>{t.name}</span>
                                  <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-line" style={{ background: t.color }} title={`主色 ${t.color}`} />
                                </div>
                                <p className="mt-1 text-[11px] text-muted">原始编号 {t.originalName || t.id}</p>
                              </div>
                            </button>
                          </article>
                        )
                      })}
                    </div>
                    {templates.length > 0 && !filtered.length && (
                      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                        <Search size={22} className="text-muted" />
                        <p className="mt-3 text-sm font-medium text-ink">没有符合当前条件的模板</p>
                        <p className="mt-1 text-xs text-muted">可更换关键词、色系或版式，也可以查看全部模板。</p>
                        <button type="button" onClick={resetLibrary} className="mt-4 min-h-[40px] rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-white">
                          清除筛选
                        </button>
                      </div>
                    )}
                    {!templates.length && (
                      <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted">
                        <Hourglass size={14} aria-hidden="true" /> 正在加载 157 款模板…
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 border-t border-line bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-4 sm:pt-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <button type="button" onClick={editMaterials} className="inline-flex min-h-[32px] items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink">
                          <ArrowLeft size={13} /> 修改信息
                        </button>
                        <p className="truncate text-[11px] text-muted">{template ? `已选：${template.name}` : '请选择一个模板'}</p>
                      </div>
                      <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
                        <button
                          type="button"
                          disabled={!templateId}
                          onClick={() => setPhase('original')}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2.5 text-[13px] font-medium text-ink transition-colors hover:border-accent/60 disabled:opacity-40"
                        >
                          <Eye size={13} /> 预览模板
                        </button>
                        <button
                          type="button"
                          disabled={!templateId}
                          onClick={generatePreview}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-ink px-3.5 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-85 disabled:opacity-40"
                        >
                          生成简历 <FileText size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {phase === 'original' && template && (
                <div className="oc-document-stage flex min-h-0 flex-1 flex-col px-3 pt-3 sm:px-6 sm:pt-4">
                  <div className="mb-3 shrink-0 rounded-lg bg-paper px-3 py-2 text-center text-[12px] leading-5 text-muted">
                    {template.name} · 原始编号 {template.originalName || template.id}
                  </div>
                  <ResponsivePage template={template}>
                    {({ width }) => (
                      <PdfCanvas
                        template={template}
                        title={`${template.id} 原版模板大图`}
                        src={`/templates/pdf/${template.id}.pdf`}
                        width={width}
                      />
                    )}
                  </ResponsivePage>
                  <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border-t border-line pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:pb-4 sm:pt-4">
                    <button
                      type="button"
                      onClick={() => setPhase('template')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-muted transition-colors hover:text-ink"
                    >
                      <ArrowLeft size={13} /> 返回模板列表
                    </button>
                    <button
                      type="button"
                      onClick={generatePreview}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-85"
                    >
                      <Wand2 size={13} /> 使用此模板生成
                    </button>
                  </div>
                </div>
              )}

              {phase === 'edit' && template && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="grid shrink-0 grid-cols-2 border-b border-line lg:hidden">
                    <button type="button" onClick={() => setEditView('chat')} className={cx('min-h-[42px] text-xs', editView === 'chat' ? 'bg-ink text-white' : 'bg-white text-muted')}>对话修改</button>
                    <button type="button" onClick={() => setEditView('preview')} className={cx('min-h-[42px] text-xs', editView === 'preview' ? 'bg-ink text-white' : 'bg-white text-muted')}>当前预览</button>
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]">
                    <section className={cx('min-h-0 flex-1 flex-col', editView === 'chat' ? 'flex' : 'hidden lg:flex')}>
                      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-3 py-3 sm:px-5">
                        <div>
                          <h3 className="text-sm font-semibold">AI 对话修改</h3>
                          <p className="mt-1 text-[11px] text-muted">请核对修改后是否仍符合真实经历</p>
                          <p className="mt-1 text-[11px] text-coach-ink">质量自检：{resumeQuality.level} · {resumeQuality.score} 分 · {resumeQuality.onePage ? '单页' : `约 ${resumeQuality.pageEstimate} 页`}{resumeQuality.issues?.[0] ? ` · ${resumeQuality.issues[0].label}` : ''}</p>
                        </div>
                        <button type="button" onClick={generatePreview} className="text-[12px] text-muted transition-colors hover:text-ink">返回生成预览</button>
                      </div>
                      <div ref={editBodyRef} tabIndex={0} role="region" aria-label="简历修改对话" className="chat-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
                        onScroll={({ currentTarget }) => {
                          followEdit.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 48
                          if (followEdit.current) setUnreadEdit(false)
                        }}>
                        <div className="space-y-4">
                          <AgentBubble>你可以继续说修改要求，例如“把项目经历写得专业一点，换成蓝色模板，控制在一页”“把求职意向改为后端开发”或“清空自我评价”。每次修改都会同步刷新右侧预览。</AgentBubble>
                          {editMessages.map((message, index) => message.role === 'assistant' ? (
                            <AgentBubble key={index}>{message.content}</AgentBubble>
                          ) : (
                            <div key={index} className="flex justify-end">
                              <div className="max-w-[85%] whitespace-pre-line rounded-[14px] rounded-tr-[4px] bg-ink px-4 py-3 text-[14px] leading-6 text-white">{message.content}</div>
                            </div>
                          ))}
                          {editBusy && <AgentBubble><span className="inline-flex items-center gap-2" role="status"><FileText size={13} aria-hidden="true" /> 正在修改简历…</span></AgentBubble>}
                          {editError && <p className="rounded-lg bg-[#fff4f2] px-3 py-2 text-xs text-[#c0504d]">{editError}</p>}
                        </div>
                      </div>
                      <div className="shrink-0 border-t border-line bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
                        {unreadEdit && <button type="button" className="oc-btn oc-btn-ghost mb-2" onClick={() => {
                          const body = editBodyRef.current
                          if (body) { body.scrollTop = body.scrollHeight; body.focus({ preventScroll: true }) }
                          followEdit.current = true
                          setUnreadEdit(false)
                        }}>{editError ? '查看失败原因' : '查看最新回复'}</button>}
                        <textarea
                          rows={2}
                          value={editInput}
                          onChange={(event) => setEditInput(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                              event.preventDefault()
                              submitEdit()
                            }
                          }}
                          placeholder="输入修改要求，Enter 发送，Shift+Enter 换行"
                          className="w-full resize-none rounded-[12px] border border-line bg-[#fafafb] px-3 py-2.5 text-[14px] leading-6 outline-none transition-colors focus:border-accent/60"
                        />
                        <div className="mt-2 flex items-center justify-between gap-3">
                          <span className="text-[11px] text-muted">修改只在草稿中生效，保存并导出时才创建新版本</span>
                          <button
                            type="button"
                            onClick={submitEdit}
                            disabled={editBusy || !editInput.trim()}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-white disabled:opacity-40"
                          >
                            <Send size={12} /> 发送
                          </button>
                        </div>
                      </div>
                    </section>
                    <section className={cx('min-h-0 flex-1 flex-col border-line p-3 lg:flex lg:border-l', editView === 'preview' ? 'flex' : 'hidden lg:flex')}>
                      <div className="mb-3 shrink-0 text-center text-[12px] text-muted">当前简历预览 · 修改后自动刷新</div>
                      <PreviewPane
                        template={template}
                        loading={previewLoading || layoutBusy}
                        error={previewError}
                        layout={exactLayout}
                        html={localPreview?.html || ''}
                      />
                    </section>
                  </div>
                </div>
              )}

              {phase === 'preview' && template && (
                <div className="oc-document-stage flex min-h-0 flex-1 flex-col px-3 pt-3 sm:px-6 sm:pt-4">
                  <div className="mb-3 shrink-0 rounded-xl border border-line bg-[#fafbfc] px-3 py-2.5 sm:flex sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className={cx('text-[13px] font-semibold', exactLayout ? 'text-coach' : 'text-ink')}>
                        {exactLayout ? `${exactLayout.renderer} 同源排版` : layoutBusy ? '正在生成 Word 排版预览…' : '本机内容预览（非最终版式）'}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-muted">
                        {exactLayout ? 'Word 下载复用这份源文件。要固定版式，请导出预览用的 PDF。'
                          : layoutBusy ? '正在将生成的 Word 转换为 PDF，下载时将使用同一份 Word。' : fullInfo.photoData ? '字体和分页以 Word 为准。含照片的简历只在本机预览和导出 Word，不会发送给排版服务器。'
                            : layoutAvailable ? '以下仅供核对文字。生成同源预览会把本版内容发送给当前网站排版，不写入服务器历史。'
                              : '浏览器显示的字体和分页可能有差异。需要核对最终版式时，请在支持排版服务的 HTTPS 或本机网页中生成同源预览。'}
                      </p>
                      {layoutError && <p role="alert" className="mt-1 text-xs text-[#933d39]">{layoutError}</p>}
                    </div>
                    {exactLayout ? (
                      <button type="button" onClick={exportExactPdf} className="oc-resume-control mt-2 shrink-0 sm:mt-0">
                        <Download size={14} /> 导出固定版式 PDF
                      </button>
                    ) : layoutAvailable && (
                      <button type="button" onClick={renderExactLayout} disabled={layoutBusy} className="oc-resume-control mt-2 shrink-0 sm:mt-0" aria-busy={layoutBusy}>
                        {layoutBusy ? <Hourglass size={14} aria-hidden="true" /> : <Eye size={14} />}
                        {layoutBusy ? '正在渲染最终文件…' : layoutError ? '重试同源预览' : '生成同源预览'}
                      </button>
                    )}
                  </div>
                  <PreviewPane
                    template={template}
                    loading={previewLoading || layoutBusy}
                    error={previewError}
                    layout={exactLayout}
                    html={localPreview?.html || ''}
                  />
                  {downloadError && <p role="alert" className="mt-2 shrink-0 text-center text-[12px] text-[#c0504d]">{downloadError}</p>}
                  {currentNotice && (
                    <div role="status" className="mt-2 shrink-0 rounded-lg bg-paper px-3 py-2 text-xs leading-5 text-muted">
                      <p><strong className="font-medium text-ink">可编辑副本：</strong>{currentNotice.saved ? '已保存到本机，可从历史简历打开。' : '本次未能保存到历史简历，Word 文件不等于可编辑副本。'}</p>
                      <p><strong className="font-medium text-ink">Word 文件：</strong>{currentNotice.exported ? (currentNotice.native ? '已调用系统分享，可选择保存位置或应用。' : '已发起浏览器下载，请查看下载列表。') : '尚未导出，可重试。'}</p>
                    </div>
                  )}
                  <div className="mt-3 grid shrink-0 grid-cols-2 gap-2 border-t border-line pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:flex sm:items-center sm:justify-between sm:pb-4 sm:pt-4">
                    <button
                      type="button"
                      onClick={() => setPhase('template')}
                      className="col-span-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink sm:col-span-1"
                    >
                      <ArrowLeft size={13} /> 返回修改
                    </button>
                    <div className="col-span-2 grid grid-cols-3 gap-2 sm:col-span-1 sm:flex sm:items-center">
                      <button
                        type="button"
                        onClick={() => {
                          if (groundedDraft) editMaterials()
                          else { setEditError(''); setEditView('chat'); setPhase('edit') }
                        }}
                        disabled={previewLoading || downloading}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-white px-2 py-2 text-[12px] font-medium text-accent transition-colors hover:bg-[#f4f4fa] disabled:opacity-50 sm:px-3 sm:text-[13px]"
                      >
                        <MessageSquare size={13} className="shrink-0" /> {groundedDraft ? '手动修改' : 'AI 修改'}
                      </button>
                      <button
                        type="button"
                        onClick={download}
                        disabled={downloading || layoutBusy || previewLoading}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[12px] font-medium text-ink shadow-sm ring-1 ring-line transition-colors hover:text-accent disabled:opacity-50 sm:px-3 sm:text-[13px]"
                      >
                        {downloading ? <Hourglass size={13} aria-hidden="true" className="shrink-0" /> : <Download size={13} className="shrink-0" />}
                        {downloading ? '正在导出…' : '保存并导出 Word'}
                      </button>
                      <button
                        type="button"
                        disabled={downloading}
                        onClick={startInterview}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-ink px-2 py-2 text-[12px] font-semibold text-white transition-opacity hover:opacity-85 disabled:opacity-50 sm:px-3 sm:text-[13px]"
                      >
                        <Sparkles size={13} className="shrink-0" /> 用于面试
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}