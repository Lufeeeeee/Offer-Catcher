import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, ChevronRight, FileText, Loader2, RotateCcw, Sparkles, Target } from 'lucide-react'
import Avatar from './Avatar'
import { hireVerdict, tierLabel } from '../lib/engine'
import { cx } from '../lib/utils'

const SCORE_META = [
  { key: 'technical', label: '专业能力', bar: 'bg-accent', dot: 'bg-accent' },
  { key: 'expression', label: '表达能力', bar: 'bg-[#d09b55]', dot: 'bg-[#d09b55]' },
  { key: 'resilience', label: '抗压能力', bar: 'bg-coach', dot: 'bg-coach' },
]

function RadarChart({ data }) {
  const center = { x: 140, y: 116 }
  const radius = 78
  const angles = [-90, 30, 150]
  const point = (index, ratio = 1) => {
    const angle = (angles[index] * Math.PI) / 180
    return { x: center.x + Math.cos(angle) * radius * ratio, y: center.y + Math.sin(angle) * radius * ratio }
  }
  const polygon = (ratio) => angles.map((_, index) => {
    const p = point(index, ratio)
    return `${p.x},${p.y}`
  }).join(' ')
  const valuePolygon = data.map((item, index) => {
    const p = point(index, item.value / 100)
    return `${p.x},${p.y}`
  }).join(' ')

  return (
    <svg viewBox="0 0 290 235" className="mx-auto w-full max-w-[340px]" role="img" aria-label={data.map((d) => `${d.label}${d.value}分`).join('，')}>
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <polygon key={ratio} points={polygon(ratio)} fill={ratio === 1 ? '#fafafb' : 'none'} stroke="#e3e5e9" strokeWidth="1" />
      ))}
      {angles.map((_, index) => {
        const p = point(index)
        return <line key={index} x1={center.x} y1={center.y} x2={p.x} y2={p.y} stroke="#e3e5e9" />
      })}
      <motion.polygon
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.7 }}
        points={valuePolygon}
        fill="rgba(81, 87, 217, 0.18)"
        stroke="#5157d9"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {data.map((item, index) => {
        const p = point(index, item.value / 100)
        return <circle key={item.label} cx={p.x} cy={p.y} r="3.5" fill="#5157d9" stroke="white" strokeWidth="2" />
      })}
      <text x="140" y="20" textAnchor="middle" fontSize="12" fill="#62666f">专业能力</text>
      <text x="250" y="170" textAnchor="end" fontSize="12" fill="#62666f">表达能力</text>
      <text x="30" y="170" textAnchor="start" fontSize="12" fill="#62666f">抗压能力</text>
    </svg>
  )
}

export default function ReportStage({ report, reportLoading, reportEnhancing, reportError, rounds, settings, onReset, onRetry }) {
  const radarData = report?.scores ? SCORE_META.map((m) => ({ label: m.label, value: report.scores[m.key] })) : []
  const verdict = report && !report.insufficient && report.scores ? hireVerdict(report.scores, settings?.role) : null

  return (
    <motion.div key="report" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <section className="relative overflow-hidden rounded-[24px] border border-[#dcebe3] bg-[#f3f9f6] p-6 sm:p-8">
        <div className="absolute right-0 top-0 h-36 w-36 translate-x-10 -translate-y-10 rounded-full border-[28px] border-[#e5f2eb]" />
        <div className="relative flex items-start gap-4">
          <Avatar role="coach" state={reportLoading ? 'thinking' : 'idle'} className="h-20 w-20 shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-[-0.03em] text-[#1d5e47]">面试结束，接下来我们一起复盘。</h1>
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-coach">复盘教练agent</span>
            </div>
            <p className="mt-2 max-w-[660px] text-xs leading-6 text-[#5e7f70]">
              {report?.overview
                ? `本次共 ${report.overview.rounds} 轮有效回答 · 最终强度 ${tierLabel(report.overview.finalTier)} · 平均回答质量 ${report.overview.avgQuality}。评分与证据均来自真实对话。`
                : '教练正在依据面试设置、简历摘要与问答记录整理复盘。'}
            </p>
          </div>
        </div>
      </section>

      {reportLoading && (
        <section className="flex flex-col items-center justify-center rounded-[24px] border border-line bg-white px-6 py-16 text-center shadow-card">
          <Loader2 size={26} className="animate-spin text-coach" />
          <p className="mt-4 text-sm font-medium">教练正在整理证据与评分…</p>
          <p className="mt-1.5 text-xs text-muted">逐轮核对回答，计算三维能力分并提取证据</p>
        </section>
      )}

      {reportError && !reportLoading && (
        <section className="flex flex-col items-center justify-center rounded-[24px] border border-line bg-white px-6 py-14 text-center shadow-card">
          <AlertTriangle size={24} className="text-[#c18438]" />
          <p className="mt-4 text-sm font-medium">{reportError}</p>
          <button type="button" onClick={onRetry} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-medium text-white hover:bg-[#303239]">
            <RotateCcw size={14} /> 重新生成报告
          </button>
        </section>
      )}

      {report?.insufficient && !reportLoading && (
        <section className="flex flex-col items-center justify-center rounded-[24px] border border-line bg-white px-6 py-14 text-center shadow-card">
          <AlertTriangle size={24} className="text-[#c18438]" />
          <p className="mt-4 text-sm font-medium">有效回答不足，暂时无法评分</p>
          <p className="mt-1.5 max-w-[420px] text-xs leading-6 text-muted">本次面试还没有记录到有效回答。请至少完成一轮问答，教练才能给出有证据的复盘。</p>
          <button type="button" onClick={onReset} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-medium text-white hover:bg-[#303239]">
            <RotateCcw size={14} /> 开始新练习
          </button>
        </section>
      )}

      {report && !report.insufficient && !reportLoading && (
        <>
          {reportEnhancing && (
            <div className="flex items-center gap-2.5 rounded-[16px] border border-[#e2e3f7] bg-[#f6f6fd] px-4 py-3 text-[12px] text-accent">
              <Loader2 size={14} className="animate-spin" />
              已先给出本地证据报告，远程模型正在增强评分与复盘，稍后自动更新…
            </div>
          )}
          {verdict && (
            <motion.section
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5 }}
              className={cx(
                'rounded-[24px] border p-6 sm:p-7',
                verdict.hired ? 'border-[#cfe6da] bg-[#eef8f2]' : 'border-line bg-white shadow-card',
              )}
            >
              <div className="flex items-start gap-4">
                <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-full', verdict.hired ? 'bg-coach text-white' : 'bg-[#faf3e8] text-[#c18438]')}>
                  {verdict.hired ? <CheckCircle2 size={22} /> : <Target size={20} />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className={cx('text-lg font-semibold tracking-[-0.02em]', verdict.hired ? 'text-[#1d5e47]' : 'text-ink')}>{verdict.title}</h2>
                    <span className={cx('rounded-full px-2.5 py-1 text-[11px] font-medium', verdict.hired ? 'bg-white/80 text-coach' : 'bg-paper text-muted')}>
                      录用判定 · 综合 {verdict.overall} / 录用线 {verdict.line}
                    </span>
                  </div>
                  <p className={cx('mt-2 max-w-[660px] text-xs leading-6', verdict.hired ? 'text-[#5e7f70]' : 'text-muted')}>{verdict.message}</p>
                  <p className="mt-2 text-[11px] text-[#8a8e97]">练习判定，仅用于练习反馈，不代表真实招聘结论</p>
                </div>
              </div>
            </motion.section>
          )}

          <section className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <span className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Performance Review</span>
                <h2 className="mt-2 text-xl font-bold tracking-[-0.03em]">本次能力画像</h2>
              </div>
              <div className="text-xs text-muted">
                {settings.companyMode === 'company' ? `${settings.company} · ${settings.role}` : '通用面试'} · {report.overview.rounds} 轮有效回答
              </div>
            </div>

            <div className="mt-7 grid items-center gap-8 lg:grid-cols-[1fr_1.05fr]">
              <div className="rounded-[18px] border border-line bg-[#fafafb] py-3">
                <RadarChart data={radarData} />
              </div>
              <div className="space-y-6">
                {SCORE_META.map((meta, index) => {
                  const value = report.scores[meta.key]
                  const evidence = report.evidence[meta.key]
                  return (
                    <div key={meta.key}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={cx('h-2 w-2 rounded-full', meta.dot)} />
                          <span className="text-sm font-medium">{meta.label}</span>
                        </div>
                        <span className="font-display text-2xl font-semibold tracking-[-0.04em] tabular-nums">{value}<span className="ml-1 text-xs font-normal text-muted">/ 100</span></span>
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${value}%` }}
                          transition={{ duration: 0.8, delay: index * 0.12 }}
                          className={cx('h-full rounded-full', meta.bar)}
                        />
                      </div>
                      {evidence && (
                        <div className="mt-2 rounded-lg bg-paper px-3 py-2">
                          <p className="text-[12px] leading-5 text-muted">{evidence.note}</p>
                          <p className="mt-1 text-[12px] leading-5 text-[#555962]">证据 · 第 {evidence.round} 轮：“{evidence.a}”</p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            <p className="mt-5 text-right text-[11px] text-[#8a8e97]">
              {report.overview.semanticRounds > 0
                ? '评分由本地证据引擎与远程模型语义评估融合计算，仅用于练习反馈'
                : '评分由本地证据引擎计算，仅用于练习反馈'}
            </p>
          </section>

          <section className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
            <div className="flex items-center gap-2">
              <FileText size={17} className="text-accent" />
              <h2 className="text-base font-semibold tracking-[-0.02em]">逐轮问答证据</h2>
            </div>
            <div className="mt-5 space-y-4">
              {rounds.map((round, index) => (
                <div key={index} className="rounded-[16px] border border-line bg-[#fafafb] p-4">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                    <span className="rounded-full bg-ink px-2 py-0.5 text-white">第 {index + 1} 轮</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-muted ring-1 ring-line">强度 · {tierLabel(round.tier)}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-muted ring-1 ring-line">质量 · {report.overview.roundScores?.[index] ?? round.quality.score}</span>
                  </div>
                  <p className="mt-3 text-xs font-medium leading-6 text-ink">问：{round.q}</p>
                  <p className="mt-1.5 text-xs leading-6 text-muted">答：{round.a}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-[20px] border border-line bg-white p-6 shadow-card">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={17} className="text-coach" />
                <h3 className="text-sm font-semibold">表现亮点</h3>
              </div>
              <ul className="mt-4 space-y-3">
                {report.highlights.map((item, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-xs leading-6 text-ink">
                    <span className="mt-0.5 shrink-0 rounded bg-[#eef8f2] px-1.5 py-0.5 text-[10px] font-medium text-coach">第 {item.round} 轮</span>
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[20px] border border-line bg-white p-6 shadow-card">
              <div className="flex items-center gap-2">
                <Target size={17} className="text-[#c18438]" />
                <h3 className="text-sm font-semibold">优先改进点</h3>
              </div>
              <ul className="mt-4 space-y-3">
                {report.improvements.map((item, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-xs leading-6 text-ink">
                    <span className="mt-0.5 shrink-0 rounded bg-[#faf3e8] px-1.5 py-0.5 text-[10px] font-medium text-[#c18438]">第 {item.round} 轮</span>
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Answer Refinement</span>
                <h2 className="mt-2 text-xl font-bold tracking-[-0.03em]">用 STAR，让回答更有力量</h2>
                <p className="mt-2 text-xs leading-6 text-muted">基于第 {report.star.round} 轮问答重组：“{report.star.question}”</p>
              </div>
              <span className="hidden rounded-lg bg-paper px-3 py-2 text-[11px] text-muted sm:block">优化话术</span>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { key: 'S', title: '情境', text: report.star.S },
                { key: 'T', title: '任务', text: report.star.T },
                { key: 'A', title: '行动', text: report.star.A },
                { key: 'R', title: '结果', text: report.star.R },
              ].map((item, index) => (
                <motion.div
                  key={item.key}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.08 }}
                  className="rounded-[16px] border border-line bg-[#fafafb] p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-2xl font-semibold tracking-[-0.04em] tabular-nums text-accent">{item.key}</span>
                    <span className="text-xs font-medium text-muted">{item.title}</span>
                  </div>
                  <p className="mt-4 text-xs leading-6 text-[#555962]">{item.text}</p>
                </motion.div>
              ))}
            </div>
          </section>

          <section className="rounded-[20px] border border-line bg-white p-6 shadow-card">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-accent" />
              <h3 className="text-sm font-semibold">下一步练习建议</h3>
            </div>
            <ul className="mt-4 space-y-2.5">
              {report.suggestions.map((item, index) => (
                <li key={index} className="flex items-start gap-2.5 text-xs leading-6 text-muted">
                  <ChevronRight size={14} className="mt-1 shrink-0 text-accent" /> {item}
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col items-center justify-between gap-4 rounded-[20px] border border-line bg-white px-6 py-5 shadow-card sm:flex-row">
            <div>
              <h3 className="text-sm font-semibold">准备好进入下一轮了吗？</h3>
              <p className="mt-1 text-xs text-muted">尝试用 STAR 结构回答同一个问题，或切换更高难度对比表达差异。</p>
            </div>
            <button type="button" onClick={onReset} className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-medium text-white hover:bg-[#303239]">
              <RotateCcw size={14} /> 开始新练习
            </button>
          </section>
        </>
      )}
    </motion.div>
  )
}
