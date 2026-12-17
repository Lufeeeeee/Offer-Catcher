import { useMemo } from 'react'
import { AlertTriangle, BarChart3, CheckCircle2, PieChart, TrendingUp } from 'lucide-react'
import {
  REPORT_DIMENSIONS, dimensionProfile, gapProfile, gapSegments, overallScore, pointsAttr, radarPoints, roundQualitySeries, trendPoints,
} from '../../lib/reportCharts.js'

function RadarChart({ scores }) {
  const values = REPORT_DIMENSIONS.map(([key]) => Math.max(0, Math.min(100, Math.round(Number(scores?.[key]) || 0))))
  return <svg viewBox="0 0 240 240" className="rep-chart-svg" role="img" aria-label={`五维能力雷达图：${REPORT_DIMENSIONS.map(([, label], i) => `${label}${values[i]}`).join('，')}`}>
    {[20, 40, 60, 80, 100].map((ring) => <polygon key={ring} points={pointsAttr(radarPoints([ring, ring, ring, ring, ring]))} fill="none" stroke="#E3E6F0" strokeWidth="1" />)}
    {radarPoints([100, 100, 100, 100, 100]).map(([x, y], i) => <line key={i} x1="120" y1="120" x2={x} y2={y} stroke="#E3E6F0" strokeWidth="1" />)}
    <polygon points={pointsAttr(radarPoints(values))} fill="rgba(81,87,217,0.18)" stroke="#5158F6" strokeWidth="2" strokeLinejoin="round" />
    {radarPoints(values).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill="#5158F6" />)}
    {radarPoints([100, 100, 100, 100, 100], 104).map(([x, y], i) => <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="11" fill="#5D6478">{REPORT_DIMENSIONS[i][1]}</text>)}
  </svg>
}

function DimensionBars({ scores }) {
  const profile = dimensionProfile(scores)
  return <div className="rep-bars">
    {profile.bars.map((item) => <div key={item.key} className="rep-bar-row">
      <span className="rep-bar-label">{item.label}</span>
      <span className="rep-bar-track"><i className={`is-${item.tone}`} style={{ width: `${item.value}%` }} /></span>
      <span className="rep-bar-value">{item.value}</span>
    </div>)}
  </div>
}

function TrendChart({ series }) {
  const points = trendPoints(series)
  if (!points.length) return null
  const line = points.map((p) => `${p.x},${p.y}`).join(' ')
  const area = `${points[0].x},118 ${line} ${points[points.length - 1].x},118`
  return <svg viewBox="0 0 340 150" className="rep-chart-svg" role="img" aria-label={`逐轮回答质量趋势：${points.map((p) => `第${p.round}轮${p.score}分`).join('，')}`}>
    {[0, 25, 50, 75, 100].map((v) => {
      const y = 118 - (v / 100) * 100
      return <g key={v}><line x1="42" y1={y} x2="312" y2={y} stroke="#EDEFF5" strokeWidth="1" /><text x="34" y={y + 3} textAnchor="end" fontSize="9" fill="#9AA0AE">{v}</text></g>
    })}
    <polygon points={area} fill="rgba(81,88,246,0.10)" />
    <polyline points={line} fill="none" stroke="#5158F6" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    {points.map((p) => <g key={p.round}>
      <circle cx={p.x} cy={p.y} r="4" fill="#fff" stroke={p.assisted ? '#9AA0AE' : '#5158F6'} strokeWidth="2" />
      <text x={p.x} y={Math.max(10, p.y - 9)} textAnchor="middle" fontSize="10" fontWeight="600" fill="#2B2F4A">{p.score}</text>
      <text x={p.x} y="136" textAnchor="middle" fontSize="10" fill="#717784">第{p.round}轮</text>
    </g>)}
  </svg>
}

function GapDonut({ gaps }) {
  const segments = gapSegments(gaps)
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const totalMissing = segments.reduce((sum, item) => sum + item.missing, 0)
  let offset = 0
  return <div className="rep-donut-wrap">
    <svg viewBox="0 0 120 120" className="rep-donut" role="img" aria-label={`不足分布：${segments.map((s) => `${s.label}${s.pct}%`).join('，')}`}>
      <circle cx="60" cy="60" r={radius} fill="none" stroke="#EEF0F6" strokeWidth="14" />
      {segments.map((item) => {
        const share = Math.max(0, Math.min(1, item.missing / Math.max(1, gaps.items.reduce((sum, g) => sum + g.missing, 0))))
        const length = share * circumference
        const el = <circle key={item.id} cx="60" cy="60" r={radius} fill="none" stroke={item.color} strokeWidth="14"
          strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" strokeLinecap="butt" />
        offset += length
        return el
      })}
    </svg>
    <div className="rep-donut-center"><strong>{totalMissing}</strong><small>处缺口</small></div>
  </div>
}

function GapsList({ gaps }) {
  const segments = gapSegments(gaps)
  return <ul className="rep-gap-list">
    {segments.map((item) => <li key={item.id}>
      <span className="rep-gap-dot" style={{ background: item.color }} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <span className="tabular-nums text-text-subtle">{item.missing}/{item.total} 轮</span>
      <strong className="tabular-nums">{item.pct}%</strong>
    </li>)}
  </ul>
}

// 复盘可视化：五维雷达 + 能力条、逐轮质量趋势、回答不足分布。
export function ReportVisuals({ report, rounds }) {
  const scores = report?.scores
  const series = useMemo(() => roundQualitySeries(rounds, report), [rounds, report])
  const gaps = useMemo(() => gapProfile(rounds), [rounds])
  const profile = useMemo(() => dimensionProfile(scores), [scores])
  const overall = overallScore(scores)
  if (!scores && !series.length) return null
  return <section className="rep-visuals" aria-label="复盘可视化图表">
    {scores && <div className="rep-visual-grid">
      <article className="rep-visual-card">
        <h3><BarChart3 size={16} />能力画像雷达</h3>
        <div className="rep-radar-layout">
          <RadarChart scores={scores} />
          <div className="min-w-0 flex-1">
            <div className="rep-overall"><strong>{overall}</strong><span>综合 / 100</span></div>
            <DimensionBars scores={scores} />
            <div className="rep-insights">
              {profile.strongest && <p className="is-good"><CheckCircle2 size={13} />最强项：{profile.strongest.label} {profile.strongest.value} 分</p>}
              {profile.weakest.map((item) => <p key={item.key} className="is-weak"><AlertTriangle size={13} />优先改进：{item.label} {item.value} 分</p>)}
            </div>
          </div>
        </div>
      </article>
      <article className="rep-visual-card">
        <h3><TrendingUp size={16} />逐轮回答质量</h3>
        {series.length
          ? <><TrendChart series={series} /><p className="rep-visual-note">{series.length > 1 ? `最高 ${Math.max(...series.map((p) => p.score))} 分 · 最低 ${Math.min(...series.map((p) => p.score))} 分` : '本场只记录了 1 轮有效回答'}；灰点表示 AI 代答轮次。</p></>
          : <p className="rep-visual-empty">还没有可绘制的逐轮回答。</p>}
      </article>
    </div>}
    {gaps.total > 0 && <article className="rep-visual-card">
      <h3><PieChart size={16} />回答不足分布</h3>
      {gaps.items.length
        ? <div className="rep-gap-layout">
          <GapDonut gaps={gaps} />
          <GapsList gaps={gaps} />
          <p className="rep-visual-note">按 {gaps.total} 轮回答逐项核对「未体现」的比例。优先补占比最高的缺口，再重练对应轮次。</p>
        </div>
        : <p className="rep-visual-empty">各轮回答都覆盖了练习标准中的关键要素，继续保持。</p>}
    </article>}
  </section>
}

// 会话内的精简版：五维雷达 + 逐轮趋势，无需打开完整报告也能看到不足。
export function MiniReportCharts({ scores, rounds }) {
  const series = useMemo(() => roundQualitySeries(rounds || [], { scores }), [rounds, scores])
  const gaps = useMemo(() => gapProfile(rounds || []), [rounds])
  const profile = useMemo(() => dimensionProfile(scores), [scores])
  if (!scores && !series.length) return null
  return <div className="rep-mini">
    {scores && <div className="rep-mini-block">
      <p className="rep-mini-title"><BarChart3 size={14} />五维能力</p>
      <div className="rep-radar-layout">
        <RadarChart scores={scores} />
        <DimensionBars scores={scores} />
      </div>
      {profile.weakest.length > 0 && <p className="rep-mini-hint"><AlertTriangle size={13} />优先改进：{profile.weakest.map((item) => `${item.label}（${item.value}）`).join('、')}</p>}
    </div>}
    {series.length > 1 && <div className="rep-mini-block">
      <p className="rep-mini-title"><TrendingUp size={14} />逐轮质量趋势</p>
      <TrendChart series={series} />
    </div>}
    {gaps.items.length > 0 && <div className="rep-mini-block">
      <p className="rep-mini-title"><PieChart size={14} />主要不足</p>
      <GapsList gaps={gaps} />
    </div>}
  </div>
}
