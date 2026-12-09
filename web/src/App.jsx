import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import {
  Archive,
  Briefcase,
  Check,
  Clock3,
  FileText,
  Home,
  RotateCcw,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import SettingsModal from './components/SettingsModal'
import ResumeAgent from './components/ResumeAgent'
import UploadStage from './components/UploadStage'
import ConfigureStage from './components/ConfigureStage'
import InterviewStage from './components/InterviewStage'
import ReportStage from './components/ReportStage'
import PracticeHistory from './components/PracticeHistory'
import { buildResumeSuggestions } from './lib/resumeSuggestions'
import ConfirmDialog from './components/ConfirmDialog'
import HireCelebration from './components/HireCelebration'
import useInterview from './hooks/useInterview'
import { engineLabel } from './lib/ai'
import { difficultyById } from './lib/engine'
import { cx } from './lib/utils'

function Header({ stage, engine, onReset, soundOn, onToggleSound, onOpenSettings, onOpenHistory, historyDisabled, onHome }) {
  const activeStep = stage === 'interview' ? 1 : stage === 'report' ? 2 : 0
  const steps = ['简历与设置', '模拟面试', '教练复盘']

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-white/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-4 px-5 lg:px-8">
        <button type="button" onClick={onReset} className="flex items-center gap-3 text-left">
          <img src="/offer-catcher-icon.svg" alt="Offer Catcher" className="h-9 w-9 rounded-[11px] shadow-sm" />
          <span>
            <span className="block font-display text-[16px] font-semibold tracking-[-0.02em]">Offer Catcher</span>
            <span className="hidden font-display text-[10px] font-medium uppercase tracking-[0.2em] text-muted sm:block">AI Interview Studio</span>
          </span>
        </button>

        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center xl:flex">
          {steps.map((step, index) => (
            <div key={step} className="flex items-center">
              <div className="flex items-center gap-2">
                <span className={cx(
                  'flex h-6 w-6 items-center justify-center rounded-full font-display text-[11px] font-semibold tabular-nums transition-colors',
                  index < activeStep && 'bg-[#e7f3ed] text-coach',
                  index === activeStep && 'bg-ink text-white',
                  index > activeStep && 'bg-[#f0f1f3] text-[#80848d]',
                )}>
                  {index < activeStep ? <Check size={12} strokeWidth={2.5} /> : `0${index + 1}`}
                </span>
                <span className={cx('text-xs font-medium', index === activeStep ? 'text-ink' : 'text-[#80848d]')}>{step}</span>
              </div>
              {index < steps.length - 1 && <div className="mx-4 h-px w-9 bg-line" />}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden rounded-full border border-[#e2e3f7] bg-[#f6f6fd] px-3 py-1.5 text-[11px] font-medium text-accent md:inline-flex">
            {engine}
          </span>
          <button
            type="button"
            onClick={onHome}
            className="flex h-9 items-center gap-2 rounded-full border border-line px-3 text-xs font-medium text-muted transition-colors hover:border-[#d4d6db] hover:text-ink"
            aria-label="返回首页"
          >
            <Home size={14} />
            <span className="hidden sm:inline">首页</span>
          </button>
          <button
            type="button"
            onClick={onOpenHistory}
            disabled={historyDisabled}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
            title="练习历史"
            aria-label="练习历史"
          >
            <Archive size={17} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink"
            aria-label="AI 引擎设置"
          >
            <Settings2 size={17} />
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink"
            aria-label={soundOn ? '关闭自动朗读' : '开启自动朗读'}
            title={soundOn ? '关闭自动朗读' : '开启自动朗读'}
          >
            {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="flex h-9 items-center gap-2 rounded-full border border-line px-3 text-xs font-medium text-muted transition-colors hover:border-[#d4d6db] hover:text-ink"
          >
            <RotateCcw size={14} />
            <span className="hidden sm:inline">重新开始</span>
          </button>
        </div>
      </div>
    </header>
  )
}

function Sidebar({ stage, fileName, settings, difficulty, answerCount }) {
  const isCoach = stage === 'report'
  const isInterview = stage === 'interview'
  const title = isCoach ? '复盘教练模式' : isInterview ? '面试官模式' : stage === 'configure' ? '面试准备就绪' : '等待上传简历'
  const subtitle = isCoach ? '温和 · 具体 · 有证据' : isInterview ? '严肃 · 定向 · 连续追问' : stage === 'configure' ? '完成设置后即可开始' : '解析后将自动生成摘要'
  const activeScene = isCoach ? 2 : isInterview ? 1 : 0
  const context = settings
    ? (settings.companyMode === 'company' ? `${settings.company} · ${settings.role}` : '通用面试')
    : stage === 'upload' ? '待设置' : '通用面试'

  return (
    <aside className="space-y-4 self-start xl:sticky xl:top-[96px]">
      <div className="rounded-[20px] border border-line bg-white p-5 shadow-card">
        <div className="flex items-center gap-3">
          <span className={cx(
            'flex h-10 w-10 items-center justify-center rounded-xl',
            isCoach ? 'bg-[#edf7f2] text-coach' : isInterview ? 'bg-[#f9eeee] text-[#a74e4e]' : 'bg-paper text-muted',
          )}>
            {isCoach ? <Sparkles size={18} /> : isInterview ? <Briefcase size={18} /> : <FileText size={18} />}
          </span>
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="mt-1 text-[11px] text-muted">{subtitle}</p>
          </div>
        </div>
        <div className="mt-5 space-y-3 border-t border-line pt-4 text-[12px]">
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted">简历</span>
            <span className="max-w-[155px] truncate font-medium">{fileName || '尚未上传'}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted">面试语境</span>
            <span className="max-w-[160px] truncate font-medium">{context}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted">面试官难度</span>
            <span className="font-medium">{difficultyById(difficulty).label}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted">有效回答</span>
            <span className="font-medium">{answerCount} 轮</span>
          </div>
        </div>
      </div>

      <div className="rounded-[20px] border border-line bg-white p-5 shadow-card">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-xs font-semibold">练习流程</h3>
          <span className="font-display text-[10px] uppercase tracking-[0.12em] text-[#8a8e97]">Flow</span>
        </div>
        <div className="space-y-1">
          {['简历解析与设置', '语音 / 文字对话', '角色切换与复盘'].map((item, index) => (
            <div key={item} className={cx('flex items-center gap-3 rounded-lg px-2 py-2.5', index === activeScene && 'bg-paper')}>
              <span className={cx(
                'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-medium',
                index < activeScene ? 'bg-[#eaf5ef] text-coach' : index === activeScene ? 'bg-ink text-white' : 'bg-paper text-[#8a8e97]',
              )}>
                {index < activeScene ? <Check size={10} /> : index + 1}
              </span>
              <span className={cx('text-[12px]', index === activeScene ? 'font-medium text-ink' : 'text-muted')}>{item}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}

export default function App() {
  const {
    stage, parsing, parseInfo, fileName, error, summary, resumeOrigin,
    mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty, jdText, setJdText, jdRequirements, setJdRequirements,
    lockedSettings, messages, interaction, recording, micActivity, seconds, interim, streamingText, draft, setDraft, speechNotice,
    voicePreferences, voiceActivity, voiceNotice, updateVoicePreferences, stopVoice, gender, setGender, spokenChars,
    tier, answerCount, soundOn, toggleSound, confirmOpen, setConfirmOpen,
    settingsOpen, setSettingsOpen, aiSettings, effectiveSettings, cloudActive, report, reportLoading, reportEnhancing, reportError,
    redos, saveRedo, history, historyError, removeHistory, requirementCoverage,
    satisfaction, satEffect, celebration, proceedFromCelebration, demoRunning, aiTakeover, toggleAiTakeover,
    robotHint, hintLoading, requestHint, robotState,
    roundsRef, chatRef,
    handleFile, handleSample, handleAgentResume, handlePasteResume, handleDrop, startInterview, startAutoDemo, submitAnswer, toggleMic,
    confirmEnd, reset, handleSaveSettings, replayQuestion, generateReport,
  } = useInterview()
  const [agentPhase, setAgentPhase] = useState(null)
  const [pendingSuggestion, setPendingSuggestion] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyId, setHistoryId] = useState(null)
  const archived = history.find((item) => item.id === historyId)
  const visibleStage = archived ? 'report' : stage
  const resumeSuggestions = !lockedSettings?.demo && stage === 'report'
    ? buildResumeSuggestions(roundsRef.current, redos, summary?.rawText) : []

  const openHistory = () => setHistoryOpen(true)
  const closeAgent = () => {
    setAgentPhase(null)
    setPendingSuggestion(null)
  }
  const openResumeSuggestion = (suggestion) => {
    const row = roundsRef.current[suggestion.round - 1]
    const sourceText = suggestion.source === 'redo' ? redos[suggestion.round]?.answer : row?.a
    if (!sourceText?.includes(suggestion.quote)) return
    setPendingSuggestion({ ...suggestion, sourceText, summary, origin: resumeOrigin })
    setAgentPhase('chat')
  }
  const resetFlow = () => {
    if (archived) setHistoryId(null)
    else reset()
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Header
        stage={visibleStage}
        engine={engineLabel(effectiveSettings)}
        onReset={resetFlow}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHistory={openHistory}
        historyDisabled={recording || demoRunning}
        onHome={() => { window.location.hash = '#/' }}
      />

      <main className="mx-auto max-w-[1440px] px-5 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex items-center justify-between rounded-[12px] border border-[#e5e6f5] bg-[#f8f8fd] px-4 py-2.5 text-[11px] text-muted lg:hidden">
          <span className="flex items-center gap-2"><Sparkles size={12} className="text-accent" /> {engineLabel(effectiveSettings)}</span>
          <span>0{visibleStage === 'interview' ? 2 : visibleStage === 'report' ? 3 : 1} / 03</span>
        </div>
        {historyError && (
          <p role="status" className="mb-4 rounded-lg border border-[#ead8bc] bg-[#fffcf6] px-4 py-2.5 text-sm text-[#72491b]">{historyError}</p>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
          <AnimatePresence mode="wait">
            {archived && (
              <div key={archived.id} className="min-w-0 space-y-4">
                <button type="button" onClick={() => setHistoryId(null)} className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:border-accent focus-visible:outline-accent">
                  返回当前练习
                </button>
                <ReportStage
                  key={archived.id}
                  report={archived.report}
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
                onAgent={() => setAgentPhase('chat')}
                onHistory={() => setAgentPhase('history')}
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
                chatRef={chatRef}
                satisfaction={satisfaction}
                satEffect={satEffect}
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

          <Sidebar
            stage={visibleStage}
            fileName={archived ? '' : fileName}
            settings={archived?.settings || lockedSettings}
            difficulty={archived?.settings.difficulty || lockedSettings?.difficulty || difficulty}
            answerCount={archived?.rounds.length ?? answerCount}
          />
        </div>
      </main>

      <footer className="mx-auto flex max-w-[1440px] flex-col gap-2 px-5 pb-8 pt-2 text-[11px] text-[#80848d] sm:flex-row sm:items-center sm:justify-between lg:px-8">
        <span>Offer Catcher · AI Interview Studio</span>
        <span className="flex items-center gap-1.5"><Clock3 size={11} /> {engineLabel(effectiveSettings)} · 语音能力取决于浏览器支持</span>
      </footer>

      <AnimatePresence>
        {celebration && <HireCelebration key="celebration" onProceed={proceedFromCelebration} />}
      </AnimatePresence>
      <ConfirmDialog open={confirmOpen} onCancel={() => setConfirmOpen(false)} onConfirm={confirmEnd} settings={lockedSettings} />
      <SettingsModal open={settingsOpen} settings={aiSettings} cloudActive={cloudActive} onSave={handleSaveSettings} onClose={() => setSettingsOpen(false)} />
      <PracticeHistory
        open={historyOpen}
        entries={history}
        storageError={historyError}
        onOpen={(entry) => { setHistoryId(entry.id); setHistoryOpen(false) }}
        onDelete={(id) => { if (removeHistory(id) && id === historyId) setHistoryId(null) }}
        onClose={() => setHistoryOpen(false)}
      />
      <ResumeAgent
        open={!!agentPhase}
        initialPhase={agentPhase || 'chat'}
        pendingSuggestion={pendingSuggestion}
        aiSettings={effectiveSettings}
        onClose={closeAgent}
        onComplete={(text, name, origin) => {
          closeAgent()
          handleAgentResume(text, name, origin)
        }}
      />
    </div>
  )
}
