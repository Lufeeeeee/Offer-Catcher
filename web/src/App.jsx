import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig } from 'framer-motion'
import { useDialogFocus } from './lib/dialogFocus'
import { RotateCcw, Settings2, Volume2, VolumeX, X } from 'lucide-react'
import Workspace from './components/workspace/Workspace'
import SettingsModal from './components/SettingsModal'
import ResumeAgent from './components/ResumeAgent'
import UploadStage from './components/UploadStage'
import ConfigureStage from './components/ConfigureStage'
import InterviewStage from './components/InterviewStage'
import ReportStage from './components/ReportStage'
import PracticeHistory from './components/PracticeHistory'
import { buildResumeSuggestions } from './lib/resumeSuggestions'
import { reportForHistoryEntry } from './lib/practiceFeedback'
import ConfirmDialog from './components/ConfirmDialog'
import HireCelebration from './components/HireCelebration'
import useInterview from './hooks/useInterview'

const FLOW_TITLE = { upload: '上传简历', configure: '面试准备', interview: '模拟面试', report: '教练复盘' }

export default function App() {
  const iv = useInterview()
  const {
    stage, parsing, parseInfo, fileName, error, summary, resumeOrigin,
    mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty, jdText, setJdText, jdRequirements, setJdRequirements,
    lockedSettings, messages, interaction, recording, micActivity, seconds, interim, streamingText, draft, setDraft, speechNotice,
    voicePreferences, voiceActivity, voiceNotice, updateVoicePreferences, stopVoice, gender, setGender, spokenChars,
    tier, answerCount, soundOn, toggleSound, confirmOpen, setConfirmOpen,
    settingsOpen, setSettingsOpen, aiSettings, effectiveSettings, sharedStatus, refreshSharedStatus, report, reportLoading, reportEnhancing, reportError,
    redos, saveRedo, history, historyError, removeHistory, requirementCoverage,
    satisfaction, roundFeedback, celebration, proceedFromCelebration, demoRunning, aiTakeover, toggleAiTakeover,
    robotHint, hintLoading, requestHint, robotState,
    roundsRef,
    handleFile, handleSample, handleAgentResume, handlePasteResume, handleEditResume, handleDrop, startInterview, startAutoDemo, submitAnswer, toggleMic,
    confirmEnd, reset, handleSaveSettings, replayQuestion, generateReport,
  } = iv
  // 深度流程（上传/配置/面试/复盘）以全屏弹层承载，工作台为唯一页面；flowOpen 仅由转交卡开启。
  const [flowOpen, setFlowOpen] = useState(false)
  const workspaceRef = useRef(null)
  const [agentInitialInfo, setAgentInitialInfo] = useState(null)
  const [agentInitialTemplateId, setAgentInitialTemplateId] = useState(null)
  const [agentIntakeText, setAgentIntakeText] = useState('')
  const [agentPhase, setAgentPhase] = useState(null)
  const [pendingSuggestion, setPendingSuggestion] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyId, setHistoryId] = useState(null)
  const archived = history.find((item) => item.id === historyId)
  const visibleStage = archived ? 'report' : stage
  const resumeSuggestions = !lockedSettings?.demo && stage === 'report'
    ? buildResumeSuggestions(roundsRef.current, redos, summary?.rawText) : []

  const resumeLink = useRef(null)
  const closeFlow = () => {
    if (recording) toggleMic()
    stopVoice()
    setFlowOpen(false)
    setHistoryId(null)
    requestAnimationFrame(() => { if (document.activeElement === document.body) workspaceRef.current?.focusInput() })
  }
  const { panelRef: flowPanel, onKeyDown: flowKeys } = useDialogFocus(flowOpen, closeFlow)
  useEffect(() => { if (flowPanel.current) flowPanel.current.scrollTop = 0 }, [visibleStage, historyId, flowPanel])
  const openHistory = () => setHistoryOpen(true)
  const closeAgent = () => {
    setAgentPhase(null)
    setPendingSuggestion(null)
    setAgentInitialInfo(null)
    setAgentInitialTemplateId(null)
    setAgentIntakeText('')
  }

  // 唯一交接入口：工作台转交卡 → 开深度流程弹层 / 开简历Agent模态（状态机不重建）。
  const launchHandoff = (target, args = {}, link, material) => {
    if (target === 'resume-modal') {
      resumeLink.current = link
      setPendingSuggestion(null)
      setAgentInitialInfo(args.initialInfo || null)
      setAgentInitialTemplateId(args.initialTemplateId || null)
      setAgentIntakeText(args.intakeText || '')
      setAgentPhase(args.initialPhase || 'chat')
      return
    }
    if (target === 'continue-practice') {
      if (!iv.workspaceLink) iv.setWorkspaceLink(link)
      setHistoryId(null)
      setFlowOpen(true)
      return
    }
    if (target === 'history-report' || target === 'classic-report') {
      const entryId = args.entryId || args.id
      const currentReport = stage === 'report' && iv.workspaceLink?.taskId === link?.taskId && (args.practiceId || entryId || iv.practiceId) === iv.practiceId
      if (currentReport) setHistoryId(null)
      else if (entryId && history.some((item) => item.id === entryId)) setHistoryId(entryId)
      else { openHistory(); return }
      setFlowOpen(true)
      return
    }
    setHistoryId(null)
    // 本任务的转交不能静默打开其他材料的面试；跨任务继续只通过单独的「继续练习」。
    if ((stage === 'interview' && (iv.workspaceLink?.taskId !== link.taskId || iv.workspaceLink?.sourceId !== link.sourceId)) || (!iv.workspaceLink && summary && stage !== 'upload')) {
      workspaceRef.current?.appendReturn({ kind: 'context', text: '已有一场其他材料的练习。可从上方恢复这场练习；本任务的材料没有替换。' }, link)
      return
    }
    if (stage === 'interview') { setFlowOpen(true); return }
    const resuming = stage === 'configure' && iv.workspaceLink?.taskId === link.taskId && iv.workspaceLink?.sourceId === material?.sourceId
    if (resuming) iv.setWorkspaceLink({ ...iv.workspaceLink, ...link })
    else iv.prepareWorkspaceFlow(material, link)
    if (!resuming || link.messageId !== iv.workspaceLink?.messageId) {
      if (args.company) setCompany(args.company)
      if (args.role) setRole(args.role)
      if (args.difficulty) setDifficulty(args.difficulty)
      if (args.company || args.role) setMode('company')
    }
    setFlowOpen(true)
  }

  // 面试/复盘回流：报告就绪（含远程增强更新）时向工作台 upsert 同一张教练摘要卡。
  const returnedReportRef = useRef(null)
  useEffect(() => {
    if (stage !== 'report' || !report || report.insufficient || !iv.workspaceLink || lockedSettings?.demo) return
    if (returnedReportRef.current === report) return
    returnedReportRef.current = report
    workspaceRef.current?.appendReturn({
      id: `coach-summary-${iv.practiceId}`, kind: 'coach-summary', agentId: 'coach',
      payload: {
        practiceId: iv.practiceId, entryId: iv.history.some((e) => e.id === iv.practiceId) ? iv.practiceId : undefined,
        scores: report.scores, overview: report.overview, readiness: report.readiness,
        highlights: report.highlights, improvements: report.improvements,
        suggestions: report.suggestions, star: report.star, settings: lockedSettings,
      },
    }, iv.workspaceLink)
  }, [stage, report, lockedSettings, iv.workspaceLink, iv.practiceId, iv.history])

  const openResumeSuggestion = (suggestion) => {
    const row = roundsRef.current[suggestion.round - 1]
    const sourceText = suggestion.source === 'redo' ? redos[suggestion.round]?.answer : row?.a
    if (!sourceText?.includes(suggestion.quote)) return
    resumeLink.current = iv.workspaceLink?.taskId ? { taskId: iv.workspaceLink.taskId } : null
    setPendingSuggestion({ ...suggestion, sourceText, summary, origin: resumeOrigin })
    setAgentPhase('chat')
  }
  const resetFlow = () => {
    if (archived) setHistoryId(null)
    else reset()
  }

  const openNestedResume = (phase) => {
    resumeLink.current = iv.workspaceLink?.taskId ? { taskId: iv.workspaceLink.taskId } : null
    setAgentPhase(phase)
  }
  const modalOpen = !!(confirmOpen || settingsOpen || historyOpen || agentPhase || celebration)
  return (
    <MotionConfig reducedMotion="user"><div className="bg-paper text-ink">
      <div inert={flowOpen || modalOpen ? '' : undefined}><Workspace
        ref={workspaceRef}
        iv={iv}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHistory={openHistory}
        onHome={() => { window.location.hash = '#/' }}
        onHandoff={launchHandoff}
      /></div>

      {flowOpen && (
        <div ref={flowPanel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={archived ? '历史复盘' : FLOW_TITLE[stage]} onKeyDown={flowKeys} inert={modalOpen ? '' : undefined} className="practice-flow fixed inset-0 z-40 overflow-y-auto bg-paper text-ink outline-none">
          <header className="sticky top-0 z-10 border-b border-line/80 bg-white/90 backdrop-blur-xl">
            <div className="mx-auto flex h-14 max-w-app items-center justify-between gap-2 px-4 sm:px-5 lg:px-8">
              <p className="truncate text-sm font-semibold">{archived ? '历史复盘' : FLOW_TITLE[stage] || '面试流程'}</p>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={toggleSound} className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink" aria-label={soundOn ? '关闭自动朗读' : '开启自动朗读'} title={soundOn ? '关闭自动朗读' : '开启自动朗读'}>
                  {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
                </button>
                <button type="button" onClick={() => setSettingsOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink" aria-label="AI 引擎设置">
                  <Settings2 size={17} />
                </button>
                <button type="button" onClick={resetFlow} className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink" aria-label="重新开始" title="重新开始">
                  <RotateCcw size={16} />
                </button>
                <button type="button" onClick={closeFlow} className="flex h-11 w-11 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-accent/50 hover:text-accent" aria-label="返回工作台" title="返回工作台">
                  <X size={18} />
                </button>
              </div>
            </div>
          </header>

          <main className={visibleStage === 'interview' ? 'practice-room-shell mx-auto max-w-app lg:px-8 lg:py-6' : 'mx-auto max-w-[1080px] px-4 py-5 sm:px-6 lg:py-8'}>
            {historyError && (
              <p role="status" className="mb-4 rounded-lg border border-warn-line bg-warn-soft px-4 py-2.5 text-sm text-warn">{historyError}</p>
            )}
            <AnimatePresence mode="wait">
              {archived && (
                <div key={archived.id} className="min-w-0 space-y-4">
                  <button type="button" onClick={() => setHistoryId(null)} className="oc-btn oc-btn-ghost px-4 text-sm focus-visible:outline-accent">
                    返回当前练习
                  </button>
                  <ReportStage
                    key={archived.id}
                    report={reportForHistoryEntry(archived)}
                    rounds={archived.rounds}
                    settings={archived.settings}
                    historyMode
                    redos={archived.redos}
                    requirementCoverage={archived.requirementCoverage}
                    onSaveRedo={(attempt) => saveRedo(attempt, archived)}
                    onOpenHistory={openHistory}
                    onReset={() => setHistoryId(null)}
                  />
                </div>
              )}
              {!archived && stage === 'upload' && (
                <UploadStage
                  key="upload"
                  parsing={parsing}
                  parseInfo={parseInfo}
                  fileName={fileName}
                  error={error}
                  onSample={startAutoDemo}
                  onLoadSample={handleSample}
                  onAgent={() => openNestedResume('chat')}
                  onHistory={() => openNestedResume('history')}
                  onPasteResume={handlePasteResume}
                  onFile={handleFile}
                  onDrop={handleDrop}
                />
              )}
              {!archived && stage === 'configure' && (
                <ConfigureStage
                  key="configure"
                  summary={summary}
                  fileName={fileName}
                  mode={mode}
                  setMode={setMode}
                  company={company}
                  setCompany={setCompany}
                  role={role}
                  setRole={setRole}
                  difficulty={difficulty}
                  setDifficulty={setDifficulty}
                  jdText={jdText}
                  setJdText={setJdText}
                  jdRequirements={jdRequirements}
                  setJdRequirements={setJdRequirements}
                  voicePreferences={voicePreferences}
                  onVoicePreferencesChange={updateVoicePreferences}
                  onEditResume={handleEditResume}
                  onStart={() => startInterview()}
                />
              )}
              {!archived && stage === 'interview' && lockedSettings && (
                <InterviewStage
                  key="interview"
                  messages={messages}
                  settings={lockedSettings}
                  tier={tier}
                  interaction={interaction}
                  recording={recording}
                  micActivity={micActivity}
                  seconds={seconds}
                  interim={interim}
                  streamingText={streamingText}
                  draft={draft}
                  setDraft={setDraft}
                  speechNotice={speechNotice}
                  voicePreferences={voicePreferences}
                  voiceActivity={voiceActivity}
                  gender={gender}
                  onGenderChange={setGender}
                  spokenChars={spokenChars}
                  voiceNotice={voiceNotice}
                  onVoicePreferencesChange={updateVoicePreferences}
                  onStopVoice={stopVoice}
                  answerCount={answerCount}
                  onMic={toggleMic}
                  onSend={() => submitAnswer(draft)}
                  onEnd={() => setConfirmOpen(true)}
                  onSpeak={replayQuestion}
                  satisfaction={satisfaction}
                  roundFeedback={roundFeedback}
                  demoRunning={demoRunning}
                  aiTakeover={aiTakeover}
                  onAiTakeover={toggleAiTakeover}
                  robotHint={robotHint}
                  robotState={robotState}
                  hintLoading={hintLoading}
                  onRequestHint={requestHint}
                />
              )}
              {!archived && stage === 'report' && lockedSettings && (
                <ReportStage
                  key="report"
                  report={report}
                  reportLoading={reportLoading}
                  reportEnhancing={reportEnhancing}
                  reportError={reportError}
                  rounds={roundsRef.current}
                  settings={lockedSettings}
                  redos={redos}
                  onSaveRedo={(attempt) => saveRedo(attempt)}
                  requirementCoverage={requirementCoverage}
                  resumeSuggestions={resumeSuggestions}
                  onRecallSuggestion={openResumeSuggestion}
                  onOpenHistory={openHistory}
                  onReset={reset}
                  onRetry={() => generateReport()}
                />
              )}
            </AnimatePresence>
          </main>
        </div>
      )}

      <AnimatePresence>
        {celebration && <HireCelebration key="celebration" onProceed={proceedFromCelebration} />}
      </AnimatePresence>
      <ConfirmDialog open={confirmOpen} onCancel={() => setConfirmOpen(false)} onConfirm={confirmEnd} settings={lockedSettings} />
      <SettingsModal open={settingsOpen} settings={aiSettings} sharedStatus={sharedStatus} onRefreshShared={refreshSharedStatus} onSave={handleSaveSettings} onClose={() => setSettingsOpen(false)} />
      <PracticeHistory
        open={historyOpen}
        entries={history}
        storageError={historyError}
        onOpen={(entry) => { setHistoryId(entry.id); setHistoryOpen(false); setFlowOpen(true) }}
        onDelete={(id) => { if (removeHistory(id) && id === historyId) setHistoryId(null) }}
        onClose={() => setHistoryOpen(false)}
      />
      <ResumeAgent
        open={!!agentPhase}
        initialPhase={agentPhase || 'chat'}
        initialTemplateId={agentInitialTemplateId}
        pendingSuggestion={pendingSuggestion}
        initialInfo={agentInitialInfo}
        intakeText={agentIntakeText}
        aiSettings={effectiveSettings}
        onClose={closeAgent}
        onComplete={(text, name, origin) => {
          closeAgent()
          const sourceId = `resume-${globalThis.crypto?.randomUUID?.() || Date.now()}`
          if (flowOpen && iv.workspaceLink?.taskId === resumeLink.current?.taskId) handleAgentResume(text, name, origin, sourceId)
          workspaceRef.current?.appendReturn({
            id: sourceId, kind: 'document', agentId: 'resume',
            payload: {
              fileName: name, fileType: 'docx', name: origin?.info?.name, intent: origin?.info?.intent,
              resumeId: origin?.resumeId, templateId: origin?.templateId, info: origin?.info, origin: 'agent',
            },
          }, resumeLink.current)
        }}
      />
    </div></MotionConfig>
  )
}
