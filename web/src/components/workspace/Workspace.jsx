import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react'
import { useKeyboardViewport } from '../../hooks/useKeyboardViewport.js'
import { ChevronRight, Clock3, PanelLeft, PanelRight, PanelRightOpen, Upload, UserRound } from 'lucide-react'
import useWorkspaceTasks from '../../hooks/useWorkspaceTasks.js'
import { generateDocx } from '../../lib/api.js'
import { canRequestResumeLayout, requestResumeLayout } from '../../lib/resumeLayout.js'
import { isNative, saveAndShareDocx } from '../../lib/native.js'
import { AUTO_MODE, isForcedAgent, normalizeMode } from '../../lib/workspaceModes.js'
import ChatFlow from './ChatFlow.jsx'
import HistoryPanel from './HistoryPanel.jsx'
import InputBar from './InputBar.jsx'
import LeftNav from './LeftNav.jsx'
import MemoryModal from './MemoryModal.jsx'
import ModelSelect from './ModelSelect.jsx'
import WorkspaceDrawer from './WorkspaceDrawer.jsx'
import './workspace.css'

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

export default forwardRef(function Workspace({ iv, onHome, onOpenSettings, onOpenHistory, onHandoff }, ref) {
  const ws = useWorkspaceTasks(iv)
  const composer = useRef(null)
  const shell = useRef(null)
  useKeyboardViewport(shell)
  const drawerOpener = useRef(null)
  const openDrawer = (side, event) => { drawerOpener.current = event.currentTarget; setDrawer(side) }
  const [drawer, setDrawer] = useState(null)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [modal, setModal] = useState(null)
  const dragDepth = useRef(0)
  const close = useCallback(() => setDrawer(null), [])
  useImperativeHandle(ref, () => ({ appendReturn: ws.appendReturn, focusInput: () => composer.current?.focus() }))

  const mode = normalizeMode(ws.task?.context?.mode)
  const handoff = (target, args = {}, message) => {
    close()
    const title = target === 'resume-modal' ? '简历助手' : target === 'classic-upload' || target === 'classic-configure' || target === 'classic-interview' ? '模拟面试' : '面试练习'
    const task = ws.ensure(title, mode)
    const expected = message?.kind === 'document' ? message.id : message?.payload?.sourceId
    if ((target === 'classic-configure' || target === 'classic-upload') && expected && expected !== ws.material?.sourceId) {
      ws.appendReturn({ kind: 'context', text: '这个入口关联的是旧简历。请用当前材料重新发起面试。' }, { taskId: task.id })
      return
    }
    const intakeId = target === 'resume-modal' && message?.payload?.intakeMessageId
    const intakeText = intakeId && task.messages.find((item) => item.id === intakeId && item.role === 'user')?.text
    onHandoff(target, intakeText ? { ...args, intakeText } : args, { taskId: task.id, ...(message?.kind === 'handoff' ? { messageId: message.id } : {}), sourceId: ws.material?.sourceId }, ws.material)
  }
  const history = () => { close(); onOpenHistory() }
  const downloadResume = async (info, templateId, format) => {
    try {
      const filename = `${(info?.name || '候选人').trim()}_${(info?.intent || '简历').trim()}_Agent简历`
      if (format === 'pdf') {
        if (!canRequestResumeLayout() || info?.photoData) {
          ws.appendReturn({ kind: 'context', status: 'error', text: '当前环境不支持同源 PDF 排版（含照片简历仅支持导出 Word）。请使用「全屏预览」在简历 Agent 中导出，或先下载 Word。' }, { taskId: ws.activeId })
          return
        }
        const packet = await requestResumeLayout(templateId, info)
        await saveResumeFile(packet.pdf, `${filename}.pdf`)
      } else {
        const result = await generateDocx(templateId, info)
        await saveResumeFile(result.bytes, `${filename}.docx`)
      }
    } catch (error) {
      ws.appendReturn({ kind: 'context', status: 'error', text: `导出失败：${error?.message || '请重试'}` }, { taskId: ws.activeId })
    }
  }

  // 首页与 AI 问答都进入统一调度模式；当前会话仍是空白时直接切换，否则新建会话。
  const openMode = (next) => {
    const target = normalizeMode(next)
    if (!ws.task) {
      ws.newConversation(target)
    } else if (ws.task.messages.length === 0) {
      if (target) ws.setMode(ws.activeId, target)
      else if (ws.task.context?.mode) ws.setMode(ws.activeId, null)
    } else {
      ws.newConversation(target)
    }
    close()
    requestAnimationFrame(() => composer.current?.focus())
  }
  const newConversation = () => { ws.newConversation(null); close(); requestAnimationFrame(() => composer.current?.focus()) }

  const ongoing = iv.stage === 'interview'
  const legacy = !iv.workspaceLink && !!iv.summary && iv.stage !== 'upload'
  const resumePractice = (args = {}) => {
    const link = iv.workspaceLink || { taskId: ws.create('恢复的面试练习', { resumeSourceId: iv.practiceId, resumeFileName: iv.fileName }).id, sourceId: iv.practiceId }
    onHandoff('continue-practice', args, link)
  }
  const startInterview = (args = {}) => (ongoing || legacy ? resumePractice() : handoff('classic-configure', args))
  const openResumes = () => { close(); setModal(null); handoff('resume-modal', { initialPhase: 'history' }) }

  const onPersonal = (id) => {
    close()
    if (id === 'resumes') openResumes()
    else if (id === 'practice') history()
    else if (id === 'memory') setModal('memory')
  }
  const onWelcomeAction = (card) => {
    if (card.action === 'ask') { ws.send(card.prompt); return }
    if (card.action === 'pick-file') { composer.current?.pickFile(); return }
    if (card.action === 'resume-generate') { handoff('resume-modal', { initialPhase: 'chat' }); return }
    if (card.action === 'resume-analyze') { ws.send(card.prompt, { selection: { agentId: 'resume', skillId: 'resume.analyze' } }); return }
    if (card.action === 'resume-modify') { ws.send(card.prompt, { selection: { agentId: 'resume', skillId: 'resume.modify' } }); return }
    if (card.action === 'interview-full') { startInterview(); return }
    if (card.action === 'interview-hell') { startInterview({ difficulty: 'hell' }); return }
    if (card.action === 'open-practice-history') { history(); return }
    if (card.action === 'send') { ws.send(card.prompt, { selection: card.selection }); return }
  }

  const attachments = (ws.task?.context?.attachments || [])
  const openAttachment = () => {
    const info = ws.task?.context?.resumeInfo || ws.material?.origin?.info
    if (info) handoff('resume-modal', { initialInfo: info, initialTemplateId: ws.task?.context?.templateId, initialPhase: 'edit' })
    else openResumes()
  }
  const nav = (mobile = false) => <LeftNav
    mode={mode}
    collapsed={!mobile && leftCollapsed}
    onCollapse={mobile ? undefined : () => setLeftCollapsed((v) => !v)}
    onNew={newConversation}
    onHome={() => openMode(null)}
    onQa={() => openMode('qa')}
    onPersonal={onPersonal}
    onSettings={() => { close(); onOpenSettings() }}
    onProfile={() => { close(); setModal('profile') }}
  />
  const historyPanel = (mobile = false) => <HistoryPanel
    tasks={ws.tasks}
    activeId={ws.activeId}
    workflows={ws.workflows}
    onSelect={(id) => { ws.select(id); close() }}
    onCreate={newConversation}
    onDelete={ws.remove}
    onRename={ws.updateTitle}
    onPin={ws.togglePin}
    onCollapse={mobile ? undefined : () => setRightCollapsed(true)}
  />

  return <div ref={shell} className="desk"
    onDragEnter={(e) => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); dragDepth.current += 1; setDragging(true) }}
    onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault() }}
    onDragLeave={(e) => { if (!e.dataTransfer?.types?.includes('Files')) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false) }}
    onDrop={(e) => {
      if (!e.dataTransfer?.files?.length) return
      e.preventDefault(); dragDepth.current = 0; setDragging(false)
      const files = [...e.dataTransfer.files]
      if (files.length > 1) {
        const readable = files.find((item) => /\.(pdf|docx|txt|md|markdown)$/i.test(item.name || ''))
        if (readable) composer.current?.acceptFile(readable)
        else ws.appendReturn({ kind: 'context', status: 'error', text: '一次只能读取一个简历或附件文件。请选择 PDF、Word(.docx)、TXT 或 Markdown 文件。' }, { taskId: ws.activeId })
      } else composer.current?.acceptFile(files[0])
    }}>
    <div className="desk-shell" inert={drawer || modal ? '' : undefined}>
      <header className="desk-header">
        <button className="desk-icon desk-header-menu" type="button" aria-label="打开功能导航" onClick={(e) => openDrawer('left', e)}><PanelLeft size={18} /></button>
        <img className="desk-brand-icon" src="/offer-catcher-icon.svg" alt="" /><span className="desk-brand" lang="en">Offer Catcher</span>
        <span className="desk-header-rule" aria-hidden="true" /><h1 title={ws.task?.title}>{ws.task?.title || '新建对话'}</h1>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <ModelSelect effectiveSettings={iv.effectiveSettings} aiSettings={iv.aiSettings} cloudActive={iv.cloudActive} onSaveSettings={iv.handleSaveSettings} onOpenSettings={onOpenSettings} className="desk-model desk-header-model" compact />
          <button className="desk-icon desk-header-history" type="button" aria-label="打开历史会话" title="历史会话" onClick={(e) => openDrawer('right', e)}><Clock3 size={18} /></button>
          <button className="desk-icon desk-header-avatar" type="button" aria-label="个人中心" title="个人中心" onClick={() => setModal('profile')}><UserRound size={17} /></button>
          {!rightCollapsed && <button className="desk-icon desk-header-collapse-right" type="button" aria-label="收起历史会话" title="收起历史会话" aria-expanded="true" onClick={() => setRightCollapsed(true)}><PanelRight size={18} /></button>}
          {rightCollapsed && <button className="desk-icon desk-header-expand-right" type="button" aria-label="展开历史会话" title="展开历史会话" aria-expanded="false" onClick={() => setRightCollapsed(false)}><PanelRightOpen size={18} /></button>}
        </div>
      </header>
      <div className="desk-body">
        <div className={`desk-col-left ${leftCollapsed ? 'is-collapsed' : ''}`}>{nav(false)}</div>
        <main className="desk-main" aria-label="当前对话">
          {ws.storageNotice && <p role="status" className="bg-warn-soft px-4 py-2 text-xs text-warn">{ws.storageNotice}</p>}
          {(ongoing || legacy) && <button type="button" className="desk-resume-session" onClick={() => resumePractice()}><span>{ongoing ? `有一场面试正在进行 · 已答 ${iv.answerCount} 轮` : '检测到上次保存在本机的练习'}</span>恢复练习 <ChevronRight size={14} /></button>}
          <ChatFlow key={ws.activeId} messages={ws.task?.messages || []} workflow={ws.workflows[ws.activeId]} mode={mode}
            onWelcomeAction={onWelcomeAction}
            onRetry={(errorId) => ws.send('', { errorId })}
            onEdit={(id, text) => ws.editUserMessage(id, text)}
            onRegenerate={() => ws.regenerate()}
            onRestoreVersion={ws.restoreVersion}
            onDownloadResume={downloadResume}
            onSuggestion={(text) => ws.send(text)}
            onHandoff={handoff} onSettings={onOpenSettings} onSkill={(s) => composer.current?.choose(s)} onFocusInput={() => composer.current?.focus()} />
          <InputBar key={`composer-${ws.activeId}`} ref={composer} onSend={ws.send} onStop={ws.stop} busy={ws.busy} recording={iv.recording}
            effectiveSettings={iv.effectiveSettings} aiSettings={iv.aiSettings} cloudActive={iv.cloudActive} onOpenSettings={onOpenSettings} onSaveSettings={iv.handleSaveSettings}
            mode={mode} onModeChange={(next) => ws.setMode(ws.activeId, isForcedAgent(next) ? next : null)}
            attachments={attachments} hasMaterial={!!ws.material} onOpenAttachment={openAttachment} />
        </main>
        {!rightCollapsed && <div className="desk-col-right">{historyPanel(false)}</div>}
      </div>
    </div>
    {dragging && <div className="desk-drop" role="status"><div><Upload size={26} /><p>松开即可上传简历或附件</p><small>支持 PDF / Word(.docx) / TXT / Markdown</small></div></div>}
    {drawer && <WorkspaceDrawer key={drawer} side={drawer} openerRef={drawerOpener} label={drawer === 'left' ? '功能导航' : '历史会话'} close={close}>{drawer === 'left' ? nav(true) : historyPanel(true)}</WorkspaceDrawer>}
    <MemoryModal open={!!modal} variant={modal || 'memory'} onClose={() => setModal(null)}
      onOpenSettings={() => { setModal(null); onOpenSettings() }}
      onOpenPractice={() => { setModal(null); history() }}
      onOpenResumes={() => { setModal(null); openResumes() }} />
  </div>
})
