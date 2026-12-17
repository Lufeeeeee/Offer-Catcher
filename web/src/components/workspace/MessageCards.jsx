import { useState } from 'react'
import { AlertTriangle, ArrowRight, BarChart3, Bot, Briefcase, Check, ChevronDown, ChevronUp, Copy, Download, Eye, FileText, Info, LayoutTemplate, Lightbulb, MessageCircle, Paperclip, Pencil, PenLine, RotateCw, ShieldCheck, Sparkles, Target, Undo2, Wand2, Workflow, Zap } from 'lucide-react'
import { getAgent } from '../../lib/agents/registry.js'
import { readinessTitle } from '../../lib/practiceFeedback.js'
import { RESUME_FIELDS_TEMPLATE } from '../../lib/resumeText.js'
import { templateDownloadUrl, templateFileName } from '../../lib/templateCatalog.js'
import { isMarkdown } from '../../lib/markdownLite.js'
import { agentDisplayName } from '../../lib/workspaceModes.js'
import MarkdownLite from './MarkdownLite.jsx'
import TemplateBrowserModal from './TemplateBrowserModal.jsx'
import { MiniReportCharts } from './ReportCharts.jsx'

const icons = { FileText, Briefcase, Sparkles, MessageCircle, Workflow, Target, BarChart3, Zap }
const tones = { resume: 'bg-accent-soft text-accent', interviewer: 'desk-interview-tone', coach: 'bg-coach-soft text-coach-ink', job: 'bg-[#eef3f8] text-[#29465e]', qa: 'bg-accent-soft text-accent' }
export function AgentAvatar({ agentId, size = 30 }) {
  const Icon = icons[getAgent(agentId)?.icon] || Bot
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-control ${tones[agentId] || 'bg-paper text-muted'}`} style={{ width: size, height: size }}><Icon size={Math.round(size * .54)} /></span>
}
const formatResumePreview = (info = {}) => ['姓名', '年龄', '求职意向', '教育背景', '专业技能', '项目经历', '工作或实习经历', '自我评价', '联系方式']
  .map((label, index) => { const key = ['name', 'age', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw'][index]; return info[key] ? `${label}：${info[key]}` : '' })
  .filter(Boolean).join('\n')
const errors = {
  'not-configured': '这条旧请求可以用本地分配重试，也可以在输入区用「＋」自选技能或配置模型。',
  network: '上次尝试时没有连上模型服务。可以重试，或在「系统设置」检查模型配置。',
  'invalid-output': '模型没有返回可执行的技能。可以重试，或用输入区的「＋」自选技能。',
}
const scores = { technical: '专业能力', expression: '表达逻辑', resilience: '抗压韧性', quantification: '量化证据', structure: '结构条理' }

function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
    return Promise.resolve()
  } catch {
    return Promise.resolve()
  }
}

function MessageActions({ text, onRegenerate, busy }) {
  const [copied, setCopied] = useState(false)
  if (!text) return null
  return <div className="desk-msg-actions">
    <button type="button" onClick={() => { copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1200) }} aria-label="复制这条消息">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? '已复制' : '复制'}</button>
    {onRegenerate && !busy && <button type="button" onClick={onRegenerate} aria-label="重新生成这条回复"><RotateCw size={13} />重新生成</button>}
  </div>
}

function ResumeTemplatesCard({ payload: p }) {
  const templates = p.templates || []
  const [open, setOpen] = useState(false)
  const [initialId, setInitialId] = useState(null)
  const openAt = (id = null) => { setInitialId(id || templates[0]?.id || null); setOpen(true) }
  return <div className="desk-result desk-resume-card">
    <div className="desk-resume-card-head">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2"><LayoutTemplate size={18} className="shrink-0 text-accent" />简历模板库 · 预览挑选</h3>
        <p className="mt-1 text-xs leading-5 text-text-subtle">共 {p.total || templates.length} 款 Word 模板。进入模板库逐款预览，挑选喜欢的版式后单独下载；简历由你自己填写，把 9 项内容发给我可以优化文字。</p>
      </div>
      <button type="button" className="desk-card-btn primary shrink-0" onClick={() => openAt()}><Eye size={14} />打开模板库</button>
    </div>
    <div className="desk-template-grid">
      {templates.slice(0, 6).map((item) => {
        const url = item.downloadUrl || templateDownloadUrl(item.id)
        return <div key={item.id} className="desk-template-item">
          <button type="button" className="desk-template-preview" onClick={() => openAt(item.id)} title={`预览模板：${item.name}`} aria-label={`预览模板：${item.name}`}>
            <span className="desk-template-swatch" style={{ background: item.color || '#5158F6' }} aria-hidden="true"><i /><i /><i /></span>
            <span className="min-w-0 flex-1 text-left">
              <strong className="block truncate">{item.name}</strong>
              <small className="block truncate">{item.colorFamily || '通用'}{item.density ? ` · ${item.density}` : ''}{item.hasPhotoSlot ? ' · 可放照片' : ''}</small>
            </span>
            <Eye size={14} className="shrink-0 text-accent" aria-hidden="true" />
          </button>
          <a className="desk-template-dl" href={url} download={item.fileName || templateFileName(item.id)} target="_blank" rel="noreferrer" title={`下载模板：${item.name}`} aria-label={`下载模板：${item.name}`}><Download size={14} /></a>
        </div>
      })}
    </div>
    <div className="desk-card-actions">
      <button type="button" className="desk-text-action" onClick={() => openAt()}>浏览全部 {p.total || templates.length} 款模板 <ArrowRight size={14} /></button>
    </div>
    {open && <TemplateBrowserModal open={open} templates={templates} initialId={initialId} onClose={() => setOpen(false)} />}
  </div>
}

function JobMatchCard({ payload: p, open, onSkill }) {
  return <div className="desk-result desk-job-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2"><Target size={17} className="shrink-0" />岗位匹配分析</h3>
      <span className="desk-score-pill">{p.score} 分 · {p.level}</span>
    </div>
    <p className="mt-1 text-xs text-text-subtle">目标岗位：{p.role}{p.hasJd ? ' · 已对照 JD' : ' · 按岗位通用要求'}</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div>
        <p className="text-xs font-semibold text-coach-ink">已匹配 {p.matched?.length || 0} 项</p>
        <ul className="mt-1.5 space-y-1 text-xs leading-5">{(p.matched || []).slice(0, 5).map((item) => <li key={item.id} className="flex gap-1.5"><Check size={13} className="mt-0.5 shrink-0 text-coach" /><span>{item.text}</span></li>)}</ul>
      </div>
      <div>
        <p className="text-xs font-semibold text-[#933d39]">待补齐 {p.missing?.length || 0} 项</p>
        <ul className="mt-1.5 space-y-1 text-xs leading-5">{(p.missing || []).slice(0, 5).map((item) => <li key={item.id} className="flex gap-1.5"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#933d39]" /><span>{item.text}</span></li>)}</ul>
      </div>
    </div>
    {p.suggestions?.length > 0 && <div className="mt-3 border-l-2 border-accent bg-paper px-3 py-2 text-xs leading-5"><strong>建议：</strong>{p.suggestions.slice(0, 3).map((item, i) => <p key={i}>· {item}</p>)}</div>}
    <div className="desk-card-actions">
      <button type="button" className="desk-card-btn primary" onClick={() => onSkill?.({ agentId: 'resume', skillId: 'resume.modify' })}><Wand2 size={14} />按差距修改简历</button>
      <button type="button" className="desk-card-btn" onClick={() => open('classic-configure', { role: p.role })}><ArrowRight size={14} />开始模拟面试</button>
    </div>
  </div>
}

function RecruiterCard({ payload: p, open }) {
  const tone = p.verdict === 'pass' ? 'is-good' : p.verdict === 'hold' ? 'is-ok' : 'is-warn'
  return <div className="desk-result desk-job-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2"><ShieldCheck size={17} className="shrink-0" />模拟招聘官筛选</h3>
      <span className={`desk-quality-badge ${tone}`}>{p.verdictLabel}</span>
    </div>
    <p className="mt-1 text-xs text-text-subtle">岗位：{p.role} · 匹配度 {p.score} 分</p>
    {p.reasons?.length > 0 && <ul className="mt-3 space-y-1 text-xs leading-5">{p.reasons.map((item, i) => <li key={i}>· {item}</li>)}</ul>}
    {p.risks?.length > 0 && <div className="mt-3 border-l-2 border-[#e8cfcf] bg-[#fff7f6] px-3 py-2 text-xs leading-5"><strong className="text-[#933d39]">风险提示：</strong>{p.risks.map((item, i) => <p key={i}>· {item}</p>)}</div>}
    {p.questions?.length > 0 && <div className="mt-3"><p className="text-xs font-semibold">可能被追问：</p><ul className="mt-1 space-y-1 text-xs leading-5">{p.questions.slice(0, 3).map((item, i) => <li key={i}>· {item}</li>)}</ul></div>}
    <div className="desk-card-actions">
      <button type="button" className="desk-card-btn primary" onClick={() => open('classic-configure', { role: p.role })}><ArrowRight size={14} />开始模拟面试</button>
    </div>
  </div>
}

function CoachSummary({ payload: p, open }) {
  const improvement = p.improvements?.find((x) => x?.text)
  const first = improvement || p.highlights?.find((x) => x?.text)
  const rounds = p.rounds || []
  return <div className="desk-result desk-coach-result">
    <h3>本次练习复盘</h3>
    {p.overview?.rounds > 0 && <p className="text-xs text-text-subtle">已记录 {p.overview.rounds} 轮问答</p>}
    {p.readiness && <div className="mt-3 border-l-2 border-coach-line pl-3 text-sm leading-6">
      <strong>{readinessTitle(p.readiness)}</strong>
      <p>{p.readiness.round ? `第 ${p.readiness.round} 轮：` : ''}{p.readiness.reason}</p>
    </div>}
    {first && p.readiness?.status !== 'repeat' && <p className="mt-3 text-sm leading-6"><strong>{improvement ? '优先练习' : '保留这个做法'}{first.round ? ` · 第 ${first.round} 轮` : ''}：</strong>{first.text}</p>}
    {(p.scores || rounds.length > 0) && <MiniReportCharts scores={p.scores} rounds={rounds} />}
    {p.scores && <details className="mt-3 border-t border-coach-line"><summary className="desk-summary">查看五维评分明细 <ChevronDown size={14} /></summary>
      <dl className="grid gap-1.5 pb-2">{Object.entries(scores).map(([key, name]) => Number.isFinite(p.scores[key]) && <div key={key} className="flex justify-between gap-2 text-xs"><dt>{name}</dt><dd className="font-semibold tabular-nums">{Math.round(p.scores[key])} / 100</dd></div>)}</dl>
    </details>}
    <button className="desk-text-action" type="button" onClick={() => open(p.entryId ? 'history-report' : 'classic-report', { entryId: p.entryId, practiceId: p.practiceId })}>打开完整复盘 <ArrowRight size={14} /></button>
  </div>
}

function UserBubble({ m, onEdit, busy }) {
  const p = m.payload || {}
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(m.text || '')
  const [copied, setCopied] = useState(false)
  const submit = () => {
    const next = value.trim()
    if (!next || next === m.text) { setEditing(false); return }
    onEdit?.(m.id, next)
    setEditing(false)
  }
  if (editing) return <div className="flex justify-end"><div className="desk-user-bubble w-full max-w-[85%]">
    <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} className="desk-edit-area" aria-label="编辑消息" />
    <div className="mt-2 flex justify-end gap-2">
      <button type="button" className="desk-msg-mini" onClick={() => { setValue(m.text || ''); setEditing(false) }}>取消</button>
      <button type="button" className="desk-msg-mini primary" disabled={busy || !value.trim()} onClick={submit}>保存并重新发送</button>
    </div>
  </div></div>
  return <div className="desk-user-wrap">
    <div className="desk-user-bubble">
      {m.text && <p>{m.text}</p>}{p.fileName && <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs"><Paperclip size={13} className="shrink-0" />已读取：<span className="min-w-0 truncate" title={p.fileName}>{p.fileName}</span></p>}
    </div>
    <div className="desk-msg-actions desk-user-actions">
      {m.text && <button type="button" onClick={() => { copyText(m.text); setCopied(true); setTimeout(() => setCopied(false), 1200) }}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? '已复制' : '复制'}</button>}
      {onEdit && m.text && !busy && <button type="button" onClick={() => { setValue(m.text || ''); setEditing(true) }}><Pencil size={13} />编辑</button>}
    </div>
  </div>
}

export function MessageCard({ message: m, onHandoff, onRetry, onSkill, onSettings, onFocusInput, onEdit, onRegenerate, onSend, onQuickFill, busy }) {
  const p = m.payload || {}
  const [expanded, setExpanded] = useState(false)
  const open = (target, args = {}) => onHandoff(target, args, m)
  if (m.role === 'user') return <UserBubble m={m} onEdit={onEdit} busy={busy} />
  if (m.kind === 'context') return <p className={`desk-context-line ${m.status === 'error' ? 'text-danger' : 'text-text-subtle'}`}><Info size={14} /><span>{m.text || p.text}</span></p>
  const failed = m.kind === 'router-error' || m.status === 'error'
  const skill = (skillId) => onSkill({ agentId: 'interviewer', skillId, questionId: m.id })
  const longText = typeof m.text === 'string' && m.text.length > 520 && m.agentId !== 'qa'
  const shownText = longText && !expanded ? `${m.text.slice(0, 380)}…` : m.text
  const rich = typeof m.text === 'string' && (m.agentId === 'qa' || isMarkdown(m.text))
  let content
  if (failed) content = <div className="desk-result border-danger-line bg-danger-soft">
    <h3 className="flex items-center gap-2 text-danger-strong"><AlertTriangle size={16} />{m.kind === 'router-error' ? '任务尚未分配' : '这一步没有完成'}</h3>
    <p className="mt-1.5 text-sm leading-6">{m.text || errors[p.reason] || '暂时无法执行这条请求。'}</p>
    {p.detail && p.reason !== 'not-configured' && <p className="mt-2 text-xs text-text-subtle">{p.detail}</p>}
    <div className="flex flex-wrap gap-3">{p.reason === 'not-configured' && <button type="button" className="desk-text-action" onClick={onSettings}>配置模型</button>}
      {onRetry && p.userMessageId && <button type="button" className="desk-text-action" onClick={() => onRetry(m.id)}><RotateCw size={13} />重试此请求</button>}</div>
  </div>
  else if (m.kind === 'resume-preview') content = <div className="desk-result desk-resume-card"><h3 className="flex items-center gap-2"><FileText size={18} className="shrink-0 text-accent" />{p.title || '简历文字'}</h3>{p.info && <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-6">{formatResumePreview(p.info)}</pre>}
    <div className="desk-card-actions"><button type="button" className="desk-text-action" onClick={onQuickFill}><PenLine size={14} />快捷输入</button></div>
  </div>
  else if (m.kind === 'resume-templates') content = <ResumeTemplatesCard payload={p} />
  else if (m.kind === 'job-match') content = <JobMatchCard payload={p} open={open} onSkill={onSkill} />
  else if (m.kind === 'recruiter-screen') content = <RecruiterCard payload={p} open={open} />
  else if (m.kind === 'handoff' && p.skillId === 'resume.generate' && p.status !== 'returned') content = <div className="desk-result">
    <h3>填写简历模板</h3>
    <p className="mt-2 text-sm leading-6">请按下面的 9 项模板填写真实信息，直接发送到对话里，简历助手会调用优化技能输出优化后的简历文字。</p>
    <div className="my-3 whitespace-pre-line border-l-2 border-accent bg-paper px-3 py-2 text-sm leading-6">{RESUME_FIELDS_TEMPLATE}</div>
    <div className="flex flex-wrap gap-x-4"><button type="button" className="desk-text-action" onClick={onQuickFill}><PenLine size={14} />快捷输入</button>
      <button type="button" className="desk-text-action" onClick={() => onSend?.('简历模板库')}>浏览简历模板库<ArrowRight size={14} /></button></div>
  </div>
  else if (m.kind === 'handoff') content = <div className="desk-handoff">
    <div className="min-w-0"><h3>{p.label || '转交任务'}</h3><p>{p.status === 'returned' ? '已完成，结果已回到本任务。' : p.description}</p></div>
    <button type="button" className="oc-btn oc-btn-ghost shrink-0" onClick={() => open(p.target, p.args)}>{p.status === 'returned' ? '再次打开' : '打开'}<ArrowRight size={14} /></button>
  </div>
  else if (m.kind === 'question') content = <div className="desk-result desk-question">
    <p className="flex flex-wrap gap-x-2 text-xs text-text-subtle"><span>{p.source === 'remote' ? '模型出题' : '本地出题'}</span>{p.deep && <span>真实性深度追问</span>}{p.resumeFileName && <span className="min-w-0 truncate" title={p.resumeFileName}>依据：{p.resumeFileName}</span>}</p>
    <p className="mt-2 whitespace-pre-line text-base font-semibold leading-7">{p.question}</p>
    <div className="mt-1 flex flex-wrap gap-x-4"><button type="button" className="desk-text-action" onClick={() => skill('interview.quick')}><MessageCircle size={15} />回答并追问</button>
      <button type="button" className="desk-text-action" onClick={() => skill('interview.deep')}><ShieldCheck size={15} />深度追问</button>
      <button type="button" className="desk-text-action" onClick={() => skill('interview.hint')}><Lightbulb size={15} />要一点提示</button></div>
  </div>
  else if (m.kind === 'document') content = <div className="desk-result"><h3 className="flex items-center gap-2"><FileText size={18} className="shrink-0 text-accent" />{p.fileName || '简历文档'}</h3>
    {p.intent && <p className="mt-1 text-xs text-text-subtle">目标岗位：{p.intent}</p>}
    <div className="flex flex-wrap gap-x-4"><button className="desk-text-action" type="button" onClick={() => open('classic-configure')}>面试准备 <ArrowRight size={14} /></button>
      {p.info && <button className="desk-text-action" type="button" onClick={() => onSkill({ agentId: 'resume', skillId: 'resume.modify' })}><Wand2 size={14} />继续修改文字</button>}</div>
  </div>
  else if (m.kind === 'file-change') content = <div className="desk-result"><h3 className="flex items-center gap-2"><Check size={16} className="text-coach" />简历优化内容</h3><p className="mt-2 text-sm">已优化：{p.changedFields?.map((f) => f.label).join('、')}</p>
    <div className="flex flex-wrap gap-x-4"><button type="button" className="desk-text-action" onClick={() => onSkill({ agentId: 'resume', skillId: 'resume.modify' })}>继续修改文字</button>
      <button type="button" className="desk-text-action" onClick={() => onSkill({ agentId: 'resume', skillId: 'resume.templates' })}>下载简历模板</button></div>
  </div>
  else if (m.kind === 'coach-summary') content = <CoachSummary payload={p} open={open} />
  else if (rich) content = <div className="desk-reply is-rich"><MarkdownLite text={m.text} />{m.streaming && <span className="desk-stream-caret" aria-hidden="true" />}</div>
  else content = <div className="desk-reply">
    <p className={longText && !expanded ? 'desk-reply-clamped' : undefined}>{shownText}{m.streaming && <span className="desk-stream-caret" aria-hidden="true" />}</p>
    {longText && <button type="button" className="desk-text-action desk-expand" onClick={() => setExpanded((v) => !v)}>{expanded ? <><ChevronUp size={14} />收起</> : <><ChevronDown size={14} />展开全文</>}</button>}
    {p.needsInput && <button type="button" className="desk-text-action block" onClick={onFocusInput}>回到输入区</button>}
    {p.quickFill && !m.streaming && <button type="button" className="desk-quick-fill" onClick={onQuickFill}><PenLine size={14} />快捷输入<small>把 9 项模板填入输入框</small></button>}
  </div>
  return <article className="flex min-w-0 items-start gap-2.5">
    <AgentAvatar agentId={m.agentId} />
    <div className="min-w-0 flex-1">
      <p className="mb-1.5 text-xs font-semibold text-text-subtle">{agentDisplayName(m.agentId)}{m.streaming && <span className="desk-streaming-tag">生成中</span>}</p>
      {content}
      {!failed && m.kind === 'text' && !m.streaming && <MessageActions text={m.text} onRegenerate={onRegenerate} busy={busy} />}
    </div>
  </article>
}
