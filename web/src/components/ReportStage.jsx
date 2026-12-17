import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { AlertTriangle, ArrowDownRight, CheckCircle2, Circle, FileText, History, RotateCcw, Target } from 'lucide-react'
import Avatar from './Avatar'
import './practiceStages.css'
import { assessPracticeAnswer, comparePracticeAnswers, PRACTICE_RUBRIC_VERSION } from '../lib/practiceRubric'
import { tierLabel } from '../lib/engine'
import { readinessTitle } from '../lib/practiceFeedback'
import { cx } from '../lib/utils'
import { ReportVisuals } from './workspace/ReportCharts.jsx'

// 三档层级：主卡（带阴影）/ 次级卡（无阴影）/ 状态条（轻量）
const panel = 'oc-panel p-5 sm:p-7'
const subpanel = 'rounded-card border border-line bg-white p-5 sm:p-7'
const statusBar = 'flex flex-wrap items-center gap-2 rounded-control border border-line bg-white px-4 py-3 text-sm text-muted'
const button = 'oc-btn focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const primary = `${button} oc-btn-primary disabled:cursor-not-allowed`
const secondary = `${button} oc-btn-ghost hover:bg-paper`
const label = 'text-xs font-semibold text-ink'
const prose = 'break-words text-sm leading-7 text-muted'
const quote = 'whitespace-pre-wrap break-words text-sm leading-7 text-ink [overflow-wrap:anywhere]'
const list = (value) => Array.isArray(value) ? value : []
const text = (value) => typeof value === 'string' ? value : ''

const typeLabels = { project: '项目经历', concept: '概念与原理', scenario: '情境处理', general: '通用问答' }
const coverageLabels = { answered: '已提问并回答', unanswered: '已提问，未留回答', unasked: '本次未提问' }
const coverageTone = {
  answered: { icon: CheckCircle2, tone: 'border-coach-line bg-coach-soft text-coach-ink' },
  unanswered: { icon: AlertTriangle, tone: 'border-warn-line bg-warn-soft text-warn' },
  unasked: { icon: Circle, tone: 'border-line bg-paper text-muted' },
}

function roundAnchor(round, number) {
  return {
    question: text(round?.q),
    round: number,
    type: round?.practice?.type,
    rubricVersion: round?.practice?.rubricVersion ?? PRACTICE_RUBRIC_VERSION,
  }
}

function verifiedAnswerQuote(answer, excerpt) {
  if (!excerpt?.trim()) return ''
  if (answer.includes(excerpt)) return excerpt
  // The legacy report appended “…” to some snippets. Only quote the actual prefix.
  if (excerpt.endsWith('…') && answer.startsWith(excerpt.slice(0, -1))) return excerpt.slice(0, -1)
  return ''
}

function Comparison({ comparison }) {
  if (!comparison.comparable) {
    return <p className={prose}>原回答或新回答没有可对照的文本，暂不判断变化。</p>
  }
  const { added, missing, redo } = comparison
  const nextPractice = redo.items.find((item) => item.status !== 'quoted' && item.id !== missing?.id)
  return (
    <section aria-label="同题对照结果" className="space-y-3">
      <h4 className="text-sm font-semibold text-ink">这两次回答有什么不同？</h4>
      {!added && !missing && <p className={prose}>没有识别到明确的覆盖变化。这不代表两次回答质量相同。</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {[[added, '这次新增', 'border-coach'], [missing, '这次未再看到', 'border-warn']].map(([item, title, border]) => item && (
          <div key={title} className={`min-w-0 border-l-2 ${border} bg-white py-2 pl-3 pr-2`}>
            <p className={label}>{title}：{item.label}</p>
            <blockquote className={`mt-1 ${quote}`}>{item.quote}</blockquote>
          </div>
        ))}
      </div>
      {nextPractice && <p className={prose}><strong>还可以补：{nextPractice.label}。</strong> {nextPractice.prompt}</p>}
      <p className="text-xs leading-5 text-muted">只比较本题文字中可识别的覆盖项，各列最多提示一项。引句内容未核实，覆盖变化不等于掌握程度变化。</p>
    </section>
  )
}

function RoundPractice({ round, number, open, saved, onSaveRedo, panelId }) {
  const [draft, setDraft] = useState(null)
  const [submitted, setSubmitted] = useState(null)
  const field = useRef(null)
  const editor = useRef(null)
  const answer = text(round.a)
  const question = text(round.q)
  const type = round.practice?.type
  const rubricVersion = round.practice?.rubricVersion ?? PRACTICE_RUBRIC_VERSION
  const reviewed = submitted ?? text(saved?.answer)
  const current = draft ?? reviewed
  const analysis = useMemo(() => assessPracticeAnswer({ question, answer, round: number, type, rubricVersion }), [question, answer, number, type, rubricVersion])
  const comparison = useMemo(() => open && reviewed.trim() && reviewed === current
    ? comparePracticeAnswers({ question, originalAnswer: answer, redoAnswer: reviewed, round: number, type, rubricVersion }) : null,
  [open, reviewed, current, question, answer, number, type, rubricVersion])

  useEffect(() => {
    if (!open) return
    editor.current?.scrollIntoView({ block: 'nearest' })
    field.current?.focus({ preventScroll: true })
  }, [open])

  const compare = () => {
    if (!current.trim() || analysis.status === 'unsupported-rubric') return
    const result = comparePracticeAnswers({ ...roundAnchor(round, number), originalAnswer: answer, redoAnswer: current })
    setSubmitted(current)
    onSaveRedo?.({ round: number, answer: current, comparison: result })
  }

  return (
    <div ref={editor} hidden={!open} id={panelId} className="mt-4 scroll-mt-4 space-y-4 rounded-b-control border-t-2 border-coach bg-coach-soft p-4 sm:p-5">
      <p className="text-xs font-medium leading-5 text-coach">{typeLabels[analysis.type]}练习　／　练习标准 v{analysis.rubricVersion}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <h4 className={label}>原回答 <span className="font-normal text-muted">（不修改）</span></h4>
          <blockquote className={`mt-2 rounded-lg border border-coach-line bg-white p-3 ${quote}`}>
            {answer.trim() ? answer : <span className="text-muted">这一轮没有记录到原回答。</span>}
          </blockquote>
        </div>
        <div className="min-w-0">
          <label htmlFor={`${panelId}-answer`} className={label}>新回答</label>
          <textarea ref={field} id={`${panelId}-answer`} rows={5} value={current} onChange={(event) => setDraft(event.target.value)}
            className={`mt-2 block w-full rounded-lg border border-coach bg-white p-3 ${quote} placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coach`}
            aria-describedby={`${panelId}-help`} placeholder="用你自己的话，再答一次同一个问题。" />
        </div>
      </div>
      {analysis.status === 'unsupported-rubric' ? (
        <p id={`${panelId}-help`} className={prose}>这条记录使用了当前版本无法读取的练习标准；不会换用其他标准作比较。</p>
      ) : (
        <div id={`${panelId}-help`}>
          <p className="text-xs leading-5 text-muted">按同一练习标准读两份回答，只核对原文，不请求 AI。</p>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-ink">
            {analysis.items.map((item) => <li key={item.id}><strong>{item.label}：</strong>{item.prompt}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primary} onClick={compare} disabled={!current.trim() || analysis.status === 'unsupported-rubric'}>对比这次回答</button>
        {reviewed && reviewed !== current && <span className="text-xs text-muted">新稿已修改，重新对比后才会更新结果。</span>}
      </div>
      <div aria-live="polite">{comparison && analysis.status !== 'unsupported-rubric' && <Comparison comparison={comparison} />}</div>
    </div>
  )
}

function RoundLink({ target, children }) {
  const jump = () => {
    // The app routes on hash changes, so move within the report without changing the URL.
    const round = document.getElementById(target)
    round?.focus({ preventScroll: true })
    round?.scrollIntoView({ block: 'start' })
  }
  return <button type="button" onClick={jump} className="text-xs font-medium text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">{children}</button>
}

function RequirementCoverage({ items, rounds, roundId }) {
  if (!items.length) return null
  return (
    <section className={subpanel} aria-label="岗位要求覆盖">
      <h2 className="text-lg font-semibold tracking-tight">岗位要求覆盖</h2>
      <p className={`mt-1 ${prose}`}>记录哪些要求被问到、在哪一轮回答。不代表已达到岗位要求。</p>
      <ol className="mt-4 divide-y divide-line border-y border-line">
        {items.map((item) => {
          const ids = [...new Set(list(item.roundNumbers).filter((n) => Number.isInteger(n) && rounds[n - 1]?.requirementId === item.id))]
          const excerpt = text(item.answerExcerpt)
          const evidence = excerpt.trim() && ids.some((n) => text(rounds[n - 1].a).includes(excerpt)) ? excerpt : ''
          const status = ids.some((n) => text(rounds[n - 1].a).trim()) ? 'answered' : item.status === 'unasked' ? 'unasked' : 'unanswered'
          const StatusIcon = coverageTone[status].icon
          return (
            <li key={item.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <p className="min-w-0 break-words text-sm font-medium text-ink">{item.text}</p>
                <span className={cx('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium', coverageTone[status].tone)}>
                  <StatusIcon size={12} aria-hidden="true" /> {coverageLabels[status]}
                </span>
              </div>
              {ids.length > 0 && <div className="flex flex-wrap gap-3">{ids.map((n) => (
                <RoundLink key={n} target={roundId(n)}>查看第 {n} 轮回答</RoundLink>
              ))}</div>}
              {evidence && <blockquote className={`border-l-2 border-line pl-3 ${quote}`}>{evidence}</blockquote>}
              {(item.source || item.excerpt) && <details className="text-xs leading-6 text-muted">
                <summary className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">查看关联原文</summary>
                {item.source && <p className="whitespace-pre-wrap break-words">岗位描述：{item.source}</p>}
                {item.excerpt && <p className="whitespace-pre-wrap break-words">简历依据：{item.excerpt}</p>}
              </details>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const DIMENSIONS = [
  ['technical', '专业能力'],
  ['expression', '表达逻辑'],
  ['resilience', '抗压韧性'],
  ['quantification', '量化证据'],
  ['structure', '结构条理'],
]
// 五维雷达：中心 (120,120)，满分半径 80，标签半径 104
const radarPoints = (values, radius) => values.map((v, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / values.length
  const r = (Math.max(0, Math.min(100, v)) / 100) * radius
  return [120 + r * Math.cos(angle), 120 + r * Math.sin(angle)]
})
const toPoints = (pts) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')

function ScorePanel({ report }) {
  const values = DIMENSIONS.map(([key]) => Math.round(Number(report.scores?.[key]) || 0))
  const overall = Math.round(values.reduce((sum, v) => sum + v, 0) / values.length)
  const overview = report.overview || {}
  const chip = 'rounded-full border border-line bg-paper px-2.5 py-1'
  return (
    <section className={panel} aria-label="评分与能力画像">
      <h2 className="text-lg font-semibold tracking-tight">评分与能力画像</h2>
      <p className={`mt-1 ${prose}`}>
        {overview.semanticRounds > 0 ? '结合本地规则与已完成的模型语义评估。' : '由本地规则根据回答内容估算，未核实专业正确性。'}
        {overview.assistedRounds > 0 && `含 ${overview.assistedRounds} 轮 AI 代答，不计入升档判断。`}
        分数仅供练习参考，不代表招聘结论。
      </p>
      <div className="mt-4 grid items-center gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
        <svg viewBox="0 0 240 240" className="mx-auto w-full min-w-[200px] max-w-[240px]" role="img" aria-label={`五维能力雷达图：${DIMENSIONS.map(([key, name], i) => `${name}${values[i]}`).join('，')}`}>
          {[20, 40, 60, 80, 100].map((ring) => (
            <polygon key={ring} points={toPoints(radarPoints([ring, ring, ring, ring, ring], 80))} fill="none" stroke="currentColor" strokeWidth="1" className="text-line" />
          ))}
          {radarPoints([100, 100, 100, 100, 100], 80).map((p, i) => (
            <line key={i} x1="120" y1="120" x2={p[0]} y2={p[1]} stroke="currentColor" strokeWidth="1" className="text-line" />
          ))}
          <polygon points={toPoints(radarPoints(values, 80))} fill="rgba(81,87,217,0.18)" stroke="currentColor" strokeWidth="2" className="text-accent" />
          {radarPoints(values, 80).map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="currentColor" className="text-accent" />)}
          {radarPoints([100, 100, 100, 100, 100], 104).map((p, i) => (
            <text key={i} x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="middle" fontSize="11" fill="currentColor" className="text-text-subtle">{DIMENSIONS[i][1]}</text>
          ))}
        </svg>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-ink">{overall}</span>
            <span className="text-xs text-muted">综合评分 / 100</span>
          </div>
          <ul className="mt-3 space-y-2">
            {DIMENSIONS.map(([key, name], i) => (
              <li key={key} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-xs font-medium text-muted">{name}</span>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-track">
                  <div className="h-full rounded-full bg-accent motion-safe:transition-[width] motion-safe:duration-150" style={{ width: `${values[i]}%` }} />
                </div>
                <span className="w-8 shrink-0 text-right text-xs font-semibold tabular-nums text-ink">{values[i]}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2 text-2xs font-medium text-muted">
            <span className={chip}>轮数 {overview.rounds ?? '-'}</span>
            <span className={chip}>平均回答质量 {overview.avgQuality ?? '-'}</span>
            <span className={chip}>最终强度 {tierLabel(overview.finalTier ?? 2)}</span>
            {(overview.semanticRounds ?? 0) > 0 && <span className={chip}>语义评估 {overview.semanticRounds} 轮</span>}
          </div>
        </div>
      </div>
    </section>
  )
}

function ReadinessNote({ readiness, rounds, roundId }) {
  const evidence = rounds[readiness.round - 1]
  const excerpt = evidence && verifiedAnswerQuote(text(evidence.a), text(readiness.quote))
  return <section aria-label="下一档建议" className={cx('border-l-2 pl-4 py-1', readiness.status === 'ready' ? 'border-coach' : 'border-line-2')}>
    <h2 className="text-lg font-semibold tracking-tight text-ink">{readinessTitle(readiness)}</h2>
    <p className={`mt-1 ${prose}`}>{readiness.reason}</p>
    {evidence && <div className="mt-2">
      <p className="text-xs text-muted">判断依据：<RoundLink target={roundId(readiness.round)}>第 {readiness.round} 轮</RoundLink></p>
      {excerpt && <blockquote className={`mt-1 ${quote}`}>{excerpt}</blockquote>}
    </div>}
  </section>
}

function CoachNotes({ report, rounds, roundId }) {
  const evidence = [
    ['technical', '专业相关回应'], ['expression', '表达片段'], ['resilience', '追问片段'],
  ].flatMap(([key, title]) => {
    const item = report.evidence?.[key]
    const round = rounds[item?.round - 1]
    if (!round || (item.q && item.q !== round.q)) return []
    const excerpt = verifiedAnswerQuote(text(round.a), text(item.a))
    return excerpt ? [{ key, title, round: item.round, excerpt }] : []
  })
  const notes = [
    ['可保留的做法', list(report.highlights)], ['教练的改进建议', list(report.improvements)],
    ['后续练习建议', list(report.suggestions).map((item) => ({ text: item }))],
  ].filter(([, items]) => items.length)
  const star = report.star
  return (
    <section className={subpanel} aria-label="证据和教练提示">
      <h2 className="text-lg font-semibold tracking-tight">证据与教练提示</h2>
      <p className={`mt-1 ${prose}`}>以下引句来自原回答。{report.overview?.semanticRounds > 0 ? '模型评估仅供练习参考，不代表事实已核实。' : '本地规则只核对表达证据，不判断专业正确性。'}</p>
      {evidence.length > 0 && <ul className="mt-4 space-y-4">
        {evidence.map((item) => <li key={item.key} className="min-w-0 border-l-2 border-line pl-3">
          <p className="text-xs text-muted">{item.title} · <RoundLink target={roundId(item.round)}>第 {item.round} 轮</RoundLink></p>
          <blockquote className={quote}>{item.excerpt}</blockquote>
        </li>)}
      </ul>}
      {(notes.length > 0 || star) && <details className="mt-4 border-t border-line pt-4">
        <summary className="cursor-pointer text-sm font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">展开教练的练习提示</summary>
        <p className="mt-1 text-xs leading-6 text-muted">这是供你取舍的练习建议，不是能力或招聘结论。只补充你能确认的经历，不必凑字数或编造数据。</p>
        <div className="mt-4 space-y-4">
          {notes.map(([title, items]) => <div key={title}>
            <h3 className={label}>{title}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {items.map((item, i) => <li key={i} className={prose}>{item?.round ? `第 ${item.round} 轮：` : ''}{text(item?.text)}</li>)}
            </ul>
          </div>)}
          {star && rounds[star.round - 1] && <div>
            <h3 className={label}>STAR 重组提示 · 第 {star.round} 轮</h3>
            <dl className="mt-1 space-y-1">
              {[['S', '情境'], ['T', '任务'], ['A', '行动'], ['R', '结果']].map(([key, title]) => text(star[key]) && (
                <div key={key} className="flex gap-2"><dt className="mt-1.5 shrink-0 text-xs font-medium text-ink">{title}</dt><dd className={prose}>{star[key]}</dd></div>
              ))}
            </dl>
          </div>}
        </div>
      </details>}
    </section>
  )
}

export default function ReportStage({
  report, reportLoading, reportEnhancing, reportError, rounds: inputRounds, onReset, onRetry,
  requirementCoverage, resumeSuggestions, onRecallSuggestion, onOpenHistory, historyMode = false,
  redos, onSaveRedo,
}) {
  const rounds = list(inputRounds)
  const [activeRound, setActiveRound] = useState(null)
  const id = useId()
  const roundId = (n) => `${id}-round-${n}`
  const roundEntries = rounds.flatMap((round, index) => text(round?.q).trim() ? [{ round, number: index + 1 }] : [])
  const answered = roundEntries.filter(({ round }) => text(round.a).trim())
  const priorityRound = report?.readiness?.status === 'repeat' ? report.readiness.round : list(report?.improvements)[0]?.round
  const priority = answered.find(({ number }) => number === priorityRound) ?? answered[0]
  const practice = priority && assessPracticeAnswer({ ...roundAnchor(priority.round, priority.number), answer: priority.round.a })
  const editTarget = practice?.items.find((item) => item.status !== 'quoted')
  const canShowReport = report && !reportLoading
  const canPractice = canShowReport && roundEntries.length > 0
  const suggestions = list(resumeSuggestions).filter((item) => item?.quote?.trim() && (
    text(rounds[item.round - 1]?.a).includes(item.quote) || text(redos?.[item.round]?.answer).includes(item.quote)
  ))
  const practiceButton = (number, fromPriority = false) => (
    <button type="button" className={fromPriority ? primary : secondary} aria-expanded={activeRound === number} aria-controls={`${roundId(number)}-practice`}
      onClick={() => {
        if (fromPriority && activeRound === number) {
          document.getElementById(`${roundId(number)}-practice-answer`)?.focus()
          return
        }
        setActiveRound(activeRound === number ? null : number)
      }}>
      <RotateCcw aria-hidden="true" size={14} /> {!fromPriority && activeRound === number ? '收起练习' : '同题再答'}
    </button>
  )

  return (
    <div className="practice-stage-enter mx-auto max-w-[1080px] space-y-5">
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-card border border-coach-line bg-coach-soft p-5 sm:p-7">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <MotionConfig isStatic><Avatar role="coach" className="h-12 w-12 shrink-0 sm:h-16 sm:w-16" /></MotionConfig>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-coach-ink sm:text-2xl">{historyMode ? '回看面试复盘' : answered.length ? '完成本次面试练习' : '本次面试复盘'}</h1>
            <p className="mt-2 text-sm leading-6 text-coach-ink/80">
              {answered.length ? `记录了 ${answered.length} 轮回答${report?.overview?.assistedRounds ? `，其中 ${report.overview.assistedRounds} 轮为 AI 代答` : ''}。先挑一道题，只重练一个要点。` : '没有足够的问答证据，暂不评估能力。'}
            </p>
          </div>
        </div>
        {onOpenHistory && <button type="button" className={secondary} onClick={onOpenHistory}><History aria-hidden="true" size={15} /> 练习历史</button>}
      </section>

      {(reportLoading || (reportEnhancing && !historyMode)) && <p role="status" className={statusBar}>
        <FileText aria-hidden="true" size={16} /> {reportLoading ? '正在整理问答记录…' : '教练提示更新中；同题对照仍只在本机运行。'}
      </p>}
      {reportError && !reportLoading && <section className={statusBar}>
        <p role="alert" className="flex items-center gap-2 text-sm text-ink"><AlertTriangle aria-hidden="true" size={16} />{reportError}</p>
        {onRetry && <button type="button" className={secondary} onClick={onRetry}>重新生成复盘</button>}
      </section>}
      {canShowReport && (report.insufficient || !answered.length) && <section className={statusBar}>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">能力未评估</h2>
          <p className={`mt-1 ${prose}`}>没有记录到可复盘的完整问答。下次练习先完成一轮，就能回到原题做对照。</p>
        </div>
      </section>}

      {canShowReport && !report.insufficient && report.readiness && <ReadinessNote readiness={report.readiness} rounds={rounds} roundId={roundId} />}

      {canPractice && priority && <section className={`${panel} flex flex-wrap items-start justify-between gap-4`}>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight"><Target aria-hidden="true" size={18} className="text-coach" /> 优先练习：第 {priority.number} 轮</h2>
          <blockquote aria-label="本轮原题" className={`mt-3 max-w-[760px] border-l-2 border-coach pl-3 ${quote}`}>{priority.round.q}</blockquote>
          <p className={`mt-2 ${prose}`}>{editTarget ? `${editTarget.label}。${editTarget.prompt}` : '换一种说法，看看原有要点是否还在。'}</p>
        </div>
        {practiceButton(priority.number, true)}
      </section>}

      {canShowReport && !report.insufficient && report.scores && <ScorePanel report={report} />}
      {canShowReport && !report.insufficient && <section className={panel} aria-label="不足分析与可视化图表">
        <h2 className="text-lg font-semibold tracking-tight">不足分析与改进重点</h2>
        <p className={`mt-1 ${prose}`}>用图表看清能力短板、逐轮状态与回答缺口，再针对占比最高的缺口逐项改进。</p>
        <div className="mt-4"><ReportVisuals report={report} rounds={rounds} /></div>
      </section>}
      {canShowReport && <RequirementCoverage items={list(requirementCoverage)} rounds={rounds} roundId={roundId} />}

      {canPractice && <section className={panel} aria-label="逐轮问答">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight"><FileText aria-hidden="true" size={17} className="text-coach" /> 逐轮问答</h2>
        <ol className="mt-4 divide-y divide-line border-y border-line">
          {roundEntries.map(({ round, number }) => (
            <li key={number} id={roundId(number)} tabIndex={-1} className="scroll-mt-4 py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-xs font-medium text-coach">第 {number} 轮{redos?.[number]?.answer ? ' · 已对照' : ''}</p>
                  <h3 className="mt-1 break-words text-sm font-medium leading-6 text-ink">{round.q}</h3>
                </div>
                {practiceButton(number)}
              </div>
              {activeRound !== number && <p className={`mt-2 ${quote}`}><span className="text-muted">原回答：</span>{text(round.a).trim() ? round.a : '未记录'}</p>}
              <RoundPractice round={round} number={number} open={activeRound === number} saved={redos?.[number]} onSaveRedo={onSaveRedo} panelId={`${roundId(number)}-practice`} />
            </li>
          ))}
        </ol>
      </section>}

      {canShowReport && suggestions.length > 0 && onRecallSuggestion && <section className={subpanel}>
        <h2 className="text-lg font-semibold tracking-tight">可回看的简历素材</h2>
        <p className={`mt-1 ${prose}`}>只带回这段原话作为候选素材。核对事实后，再决定是否写到简历里。</p>
        <ul className="mt-4 space-y-4">
          {suggestions.map((item) => <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-line pt-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className={label}>第 {item.round} 轮{item.label ? ` · ${item.label}` : ''}</p>
              <blockquote className={quote}>{item.quote}</blockquote>
            </div>
            <button type="button" className={secondary} onClick={() => onRecallSuggestion(item)}><ArrowDownRight aria-hidden="true" size={15} /> 核对并带回简历</button>
          </li>)}
        </ul>
      </section>}

      {canShowReport && !report.insufficient && <CoachNotes report={report} rounds={rounds} roundId={roundId} />}
      {canShowReport && !historyMode && onReset && <div className="flex justify-end">
        <button type="button" className={secondary} onClick={onReset}>开始新练习</button>
      </div>}
    </div>
  )
}
