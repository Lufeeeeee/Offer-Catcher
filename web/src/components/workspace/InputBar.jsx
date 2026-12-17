import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUp, Check, ChevronDown, ChevronRight, FileText, Mic, Paperclip, Plus, Square, X, Zap } from 'lucide-react'
import { AGENTS, QA_AGENT, getAgent, getSkill } from '../../lib/agents/registry.js'
import { RESUME_ACCEPT } from '../../lib/readResumeFile.js'
import { asrSupported, createRecognizer, mergeSpeechDraft, speechErrorMessage } from '../../lib/speech.js'
import { AUTO_MODE, MODE_CONFIG, MODE_ORDER, agentDisplayName, isForcedAgent, modeTitle } from '../../lib/workspaceModes.js'
import { AgentAvatar } from './MessageCards.jsx'
import ModelSelect from './ModelSelect.jsx'

// 工作台的识别器独立于面试；只把转写交回草稿，不自动发送。
function useWorkspaceVoice(onMerge) {
  const [active, setActive] = useState(false)
  const [notice, setNotice] = useState('')
  const recRef = useRef(null)
  useEffect(() => () => { const rec = recRef.current; recRef.current = null; rec?.abort() }, [])
  const toggle = () => {
    if (recRef.current) { recRef.current.stop(); return }
    const settle = (final, code) => {
      if (!rec || rec !== recRef.current) return
      recRef.current = null
      setActive(false)
      setNotice(code ? speechErrorMessage(code) : '')
      if (final) onMerge(final)
      rec.abort()
    }
    const rec = createRecognizer({ onResult: (_, interim) => setNotice(`聆听中：${interim}`), onEnd: (final) => settle(final), onError: (code, final) => settle(final, code), shouldContinue: () => recRef.current === rec })
    if (!rec) { setNotice(speechErrorMessage('unsupported')); return }
    recRef.current = rec
    setActive(true)
    setNotice('正在聆听，停止后可核对文字。')
    try { rec.start() } catch { settle('', 'unknown') }
  }
  return { active, notice, toggle }
}

const CUES = [['当前简历', '（结合当前简历）'], ['最近练习', '（结合最近一次练习）'], ['面试设置', '（结合当前面试设置）']]
// 这些技能需要用户先输入内容（回答、指令或 JD），不能用技能名代替消息。
const needsText = new Set([
  'resume.modify', 'resume.optimize', 'coach.advice', 'basic.reply', 'qa.chat',
  'interview.evaluate', 'interview.pressure', 'coach.star', 'job.jd', 'qa.code', 'qa.career',
])

function placeholderFor({ recording, reply, chosen, mode }) {
  if (recording) return '面试录音中，结束后可以输入'
  if (reply) return '回答这道题，林悦会针对你的回答追问…'
  if (chosen) return `给${agentDisplayName(chosen.agentId)}的说明（可选）…`
  if (mode === 'resume') return '把 9 项简历内容发给我，我帮你优化文字…'
  if (mode === 'job') return '粘贴岗位 JD，或告诉我你想分析的岗位…'
  if (mode === 'coach') return '告诉我你想复盘哪一场练习，或直接提问…'
  if (mode === 'interviewer') return '说说目标岗位，或让我先出一道面试题…'
  return '输入问题，或告诉我你的求职目标…'
}

export default forwardRef(function InputBar({ onSend, onStop, busy, effectiveSettings, aiSettings, cloudActive, onOpenSettings, onSaveSettings, recording, mode = null, onModeChange, attachments = [], hasMaterial = false, onOpenAttachment }, ref) {
  const [draft, setDraft] = useState('')
  const [file, setFile] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [menu, setMenu] = useState(null)
  const [agentId, setAgentId] = useState(null)
  const field = useRef(null)
  const handle = useRef(null)
  const [manualHeight, setManualHeight] = useState(null)
  const fileInput = useRef(null)
  const analyzeOnPick = useRef(false)
  const wrap = useRef(null)
  const popover = useRef(null)
  const trigger = useRef(null)
  const voice = useWorkspaceVoice((text) => setDraft((d) => mergeSpeechDraft(d, text)))
  const skill = getSkill(chosen?.agentId, chosen?.skillId)
  const reply = chosen?.questionId && skill?.id === 'interview.quick'
  const label = reply ? '回答并追问' : chosen?.templateId ? `使用模板 ${chosen.templateId}` : skill?.label
  const defaultText = skill && !needsText.has(skill.id) && !reply ? skill.label : ''
  const effectiveText = draft.trim() || defaultText
  const locked = busy || recording
  const activeMode = chosen ? chosen.agentId : mode
  const canSend = !locked && !voice.active && (effectiveText || (chosen && (chosen.templateId || !needsText.has(chosen.skillId))) || (file && !skill))
  const pickFile = (analyze = false) => { if (!locked) { analyzeOnPick.current = analyze; fileInput.current?.click() } }
  const choose = (selection) => { setChosen(selection); setMenu(null); field.current?.focus() }
  // 输入框高度：默认随内容自动增高（最高约 42% 可视高度），超出后内部滚动；也可拖动顶部横条手动调整。
  const maxFieldHeight = useCallback(() => {
    const viewport = (typeof window !== 'undefined' && (window.visualViewport?.height || window.innerHeight)) || 720
    return Math.max(160, Math.min(340, Math.round(viewport * 0.42)))
  }, [])
  const resizeField = useCallback(() => {
    const el = field.current
    if (!el) return
    if (manualHeight != null) {
      el.style.height = `${manualHeight}px`
      el.style.overflowY = 'auto'
      return
    }
    el.style.height = 'auto'
    const max = maxFieldHeight()
    const next = Math.min(max, Math.max(52, el.scrollHeight))
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > max + 1 ? 'auto' : 'hidden'
  }, [manualHeight, maxFieldHeight])
  useLayoutEffect(() => { resizeField() }, [draft, resizeField])
  useEffect(() => {
    const onResize = () => { if (manualHeight == null) resizeField() }
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize); window.visualViewport?.removeEventListener('resize', onResize) }
  }, [manualHeight, resizeField])
  const startResize = (event) => {
    if (event.button != null && event.button !== 0) return
    event.preventDefault()
    const el = field.current
    if (!el) return
    const startY = event.clientY
    const startHeight = el.offsetHeight
    const max = Math.max(160, Math.min(520, Math.round(((window.visualViewport?.height || window.innerHeight) || 720) * 0.62)))
    let next = null
    const move = (e) => {
      next = Math.max(52, Math.min(max, Math.round(startHeight - (e.clientY - startY))))
      setManualHeight(next)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (next != null) requestAnimationFrame(() => field.current?.focus())
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const resetFieldHeight = () => setManualHeight(null)
  const prefill = (text) => {
    setChosen(null)
    setMenu(null)
    setManualHeight(null)
    setDraft((current) => {
      const trimmed = String(current || '').trim()
      if (!trimmed) return text
      if (trimmed.includes('姓名：') && trimmed.includes('联系方式：')) return trimmed
      return `${trimmed}\n${text}`
    })
    requestAnimationFrame(() => {
      field.current?.focus()
      const end = field.current?.value?.length || 0
      try { field.current?.setSelectionRange(end, end) } catch { /* ignore */ }
    })
  }
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(), pickFile, choose, prefill,
    acceptFile: (next) => { if (next && !locked) { setFile(next); setMenu(null); field.current?.focus() } },
    openSkills: () => menuButton('skills', wrap.current?.querySelector('[data-skills]')),
  }))
  function menuButton(name, button) {
    trigger.current = button
    setAgentId(null)
    setMenu((old) => old === name ? null : name)
  }
  useEffect(() => {
    if (!menu) return undefined
    popover.current?.querySelector('button')?.focus()
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setMenu(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside) }
  }, [menu, agentId])
  const closeMenu = () => { setMenu(null); trigger.current?.focus() }
  const submit = () => {
    if (!canSend) return
    setMenu(null)
    onSend(effectiveText, {
      selection: chosen,
      mode: chosen ? undefined : (mode || AUTO_MODE),
      attachment: file,
      onAccepted: () => { setDraft(''); setFile(null); setChosen(null) },
    })
  }
  const pickMode = (next) => {
    setChosen(null)
    setMenu(null)
    onModeChange?.(next === AUTO_MODE ? null : next)
    field.current?.focus()
  }
  const forced = isForcedAgent(mode)
  const modeText = chosen ? agentDisplayName(chosen.agentId) : forced ? modeTitle(mode) : '自动调度'
  const modeEntries = [AUTO_MODE, ...MODE_ORDER.filter((id) => id !== AUTO_MODE)]

  return <div className="desk-composer-pad">
    <div className="desk-composer" ref={wrap} onKeyDown={(e) => { if (menu && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu() } }}>
      {(attachments.length > 0 || file) && <div className="desk-composer-files">
        {attachments.map((item) => {
          const body = <><FileText size={14} className="shrink-0 text-accent" /><span className="min-w-0 truncate" title={item.name}>{item.name}</span>{hasMaterial && <small className="shrink-0">本任务材料</small>}</>
          return hasMaterial && onOpenAttachment
            ? <button type="button" key={`${item.name}-${item.size}`} className="desk-token is-file" onClick={() => onOpenAttachment(item)} title="查看简历">{body}</button>
            : <span key={`${item.name}-${item.size}`} className="desk-token is-file">{body}</span>
        })}
        {file && <span className="desk-token is-file"><Paperclip size={14} /><span className="min-w-0 truncate" title={file.name}>{file.name}</span><small className="shrink-0">待发送</small><button type="button" aria-label="移除附件" onClick={() => setFile(null)} disabled={locked}><X size={14} /></button></span>}
      </div>}
      {chosen && <div className="desk-composer-files">
        <span className="desk-token"><AgentAvatar agentId={chosen.agentId} size={20} /><span>{label}</span><button type="button" aria-label="取消指定技能" onClick={() => setChosen(null)} disabled={locked}><X size={14} /></button></span>
      </div>}
      {voice.notice && <p role="status" className="px-4 pt-2 text-xs text-text-subtle">{voice.notice}</p>}
      <div
        ref={handle}
        role="separator"
        aria-orientation="horizontal"
        aria-label="拖动调整输入框高度，双击恢复自动高度"
        title="拖动调整输入框高度，双击恢复自动高度"
        className={`desk-resize-handle ${manualHeight != null ? 'is-manual' : ''}`}
        tabIndex={0}
        onPointerDown={startResize}
        onDoubleClick={resetFieldHeight}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          const base = field.current?.offsetHeight || 52
          const delta = e.key === 'ArrowUp' ? 24 : -24
          setManualHeight((prev) => Math.max(52, Math.min(520, (prev ?? base) + delta)))
        }}
      ><i /></div>
      <textarea ref={field} rows={2} aria-label="工作台消息" value={draft} placeholder={placeholderFor({ recording, reply, chosen, mode })} disabled={recording} readOnly={busy}
        title="Enter 发送，Shift+Enter 换行"
        onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); submit() }
        }} className="desk-field" />
      <div className="desk-tools">
        <input ref={fileInput} type="file" accept={RESUME_ACCEPT} multiple hidden onChange={(e) => {
          const next = e.target.files?.[0]; e.target.value = ''
          if (!next) return
          setFile(next)
          if (analyzeOnPick.current) choose({ agentId: 'resume', skillId: 'resume.analyze' })
          field.current?.focus()
        }} />
        <button type="button" disabled={locked} className="desk-tool" aria-label="添加附件" title="添加 PDF / Word / TXT 附件" onClick={() => pickFile()}><Paperclip size={18} /></button>
        <button type="button" data-skills className="desk-tool" aria-label="指定 Agent 或添加上下文" title="指定助手与技能" disabled={locked} aria-expanded={menu === 'skills'} onClick={(e) => menuButton('skills', e.currentTarget)}><Plus size={18} /></button>
        <button type="button" className="desk-mode-btn" aria-label={`切换模式：${modeText}`} title={modeText} aria-expanded={menu === 'mode'} onClick={(e) => menuButton('mode', e.currentTarget)}>
          {forced ? <AgentAvatar agentId={mode} size={18} /> : <Zap size={14} />}<span className="truncate">{modeText}</span><ChevronDown size={12} />
        </button>
        <ModelSelect effectiveSettings={effectiveSettings} aiSettings={aiSettings} cloudActive={cloudActive} onSaveSettings={onSaveSettings} onOpenSettings={onOpenSettings} className="desk-model" />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {asrSupported && <button type="button" className="desk-tool" disabled={locked} aria-pressed={voice.active} aria-label={voice.active ? '停止录音' : '语音输入'} onClick={voice.toggle}>{voice.active ? <Square size={16} /> : <Mic size={17} />}</button>}
          {busy
            ? <button type="button" className="desk-send desk-stop" onClick={onStop} aria-label="停止生成" title="停止生成"><Square size={14} /></button>
            : <button type="button" className="desk-send" onClick={submit} disabled={!canSend} aria-label="发送" title="发送"><ArrowUp size={18} /></button>}
        </div>
      </div>
      {menu && <div ref={popover} className="desk-popover chat-scroll" role="region" aria-label={menu === 'skills' ? '选择助手与技能' : '选择模式'}>
        {menu === 'skills' ? agentId ? <>
          <button type="button" className="desk-menu-row font-semibold" onClick={() => setAgentId(null)}><ArrowLeft size={16} />{agentDisplayName(agentId)}</button>
          {(getAgent(agentId)?.skills || []).map((s) => <button type="button" key={s.id} className="desk-menu-row" onClick={() => choose({ agentId, skillId: s.id })}>{s.label}</button>)}
        </> : <>
          <p className="desk-menu-title">选择接手这条消息的助手</p>
          {[QA_AGENT, ...AGENTS].filter((a) => a.skills.length).map((a) => <button type="button" key={a.id} className="desk-menu-row" onClick={() => setAgentId(a.id)}><AgentAvatar agentId={a.id} size={26} />{agentDisplayName(a.id)}<ChevronRight className="ml-auto" size={14} /></button>)}
          <p className="desk-menu-title border-t border-line">添加上下文</p>
          {CUES.map(([name, cue]) => <button type="button" key={name} className="desk-menu-row" onClick={() => { setDraft((d) => d + cue); setMenu(null); field.current?.focus() }}><FileText size={14} />{name}</button>)}
        </> : <>
          <p className="desk-menu-title">选择模式</p>
          {modeEntries.map((id) => {
            const config = MODE_CONFIG[id]
            const selected = id === AUTO_MODE ? !forced && !chosen : mode === id && !chosen
            return <button type="button" key={id} className="desk-menu-row" onClick={() => pickMode(id)}>
              {id === AUTO_MODE ? <Zap size={15} /> : <AgentAvatar agentId={id} size={22} />}
              <span className="flex-1">{config.label}</span>
              {selected && <Check size={14} className="text-accent" />}
            </button>
          })}
        </>}
      </div>}
    </div>
  </div>
})
