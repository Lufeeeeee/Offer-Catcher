// 面试复盘可视化数据：把五维评分、逐轮质量与回答缺口整理成可直接绘图的纯数据。
// 只基于真实问答与已有评分，不编造数据；可在 node --test 中直接验证。
import { answerQuality } from './engine.js'
import { assessPracticeAnswer } from './practiceRubric.js'

export const REPORT_DIMENSIONS = [
  ['technical', '专业能力'],
  ['expression', '表达逻辑'],
  ['resilience', '抗压韧性'],
  ['quantification', '量化证据'],
  ['structure', '结构条理'],
]

export function overallScore(scores) {
  if (!scores) return null
  const values = REPORT_DIMENSIONS.map(([key]) => Number(scores[key])).filter(Number.isFinite)
  if (!values.length) return null
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

// 五维强弱：找出最需要改进的 2 个维度与最稳的维度。
export function dimensionProfile(scores) {
  if (!scores) return { bars: [], weakest: [], strongest: null }
  const bars = REPORT_DIMENSIONS.map(([key, label]) => {
    const value = Math.max(0, Math.min(100, Math.round(Number(scores[key]) || 0)))
    const tone = value >= 75 ? 'strong' : value >= 60 ? 'mid' : 'weak'
    return { key, label, value, tone }
  })
  const sorted = [...bars].sort((a, b) => a.value - b.value)
  return {
    bars,
    weakest: sorted.filter((item) => item.value < 75).slice(0, 2),
    strongest: sorted[sorted.length - 1] || null,
  }
}

// 逐轮回答质量曲线：优先使用已保存的逐轮融合分，没有则按回答重新计算。
export function roundQualitySeries(rounds, report) {
  const list = Array.isArray(rounds) ? rounds : []
  const saved = Array.isArray(report?.overview?.roundScores) ? report.overview.roundScores : []
  return list.flatMap((round, index) => {
    if (!String(round?.a || '').trim()) return []
    const fromSaved = Number(saved[index])
    const quality = Number.isFinite(fromSaved)
      ? fromSaved
      : Number.isFinite(round?.quality?.score)
        ? round.quality.score
        : answerQuality(String(round.a || ''), report?.settings?.role || '', String(round?.q || '')).score
    return [{ round: index + 1, score: Math.max(0, Math.min(100, Math.round(quality))), tier: round?.tier || null, assisted: round?.assisted === true }]
  })
}

// 回答缺口分布：按练习标准逐轮核对哪些要素没有被回答覆盖（量化/结构按质量信号统计）。
export function gapProfile(rounds) {
  const list = (Array.isArray(rounds) ? rounds : []).filter((round) => String(round?.a || '').trim())
  const total = list.length
  if (!total) return { total: 0, items: [] }
  const labels = new Map()
  const missing = new Map()
  let noMetric = 0
  let noStructure = 0
  let short = 0
  let evasive = 0
  let unassisted = 0
  for (const round of list) {
    const answer = String(round.a || '')
    const question = String(round.q || '')
    const quality = round.quality || answerQuality(answer, '', question)
    if (quality.evasive) evasive += 1
    if (!quality.evasive) {
      unassisted += 1
      if (!quality.metrics) noMetric += 1
      if (!quality.structure) noStructure += 1
      if (quality.length < 50) short += 1
    }
    const assessed = assessPracticeAnswer({ question, answer, round: round?.practice?.round, type: round?.practice?.type, rubricVersion: round?.practice?.rubricVersion })
    for (const item of assessed.items || []) {
      labels.set(item.id, item.label)
      if (item.status !== 'quoted') missing.set(item.id, (missing.get(item.id) || 0) + 1)
    }
  }
  const items = []
  for (const [id, label] of labels) {
    items.push({ id, label, missing: missing.get(id) || 0, total, pct: Math.round(((missing.get(id) || 0) / total) * 100) })
  }
  if (unassisted) {
    items.push({ id: 'metrics', label: '缺少量化数据', missing: noMetric, total: unassisted, pct: Math.round((noMetric / unassisted) * 100) })
    items.push({ id: 'structure', label: '缺少结构条理', missing: noStructure, total: unassisted, pct: Math.round((noStructure / unassisted) * 100) })
    items.push({ id: 'short', label: '回答偏短', missing: short, total: unassisted, pct: Math.round((short / unassisted) * 100) })
  }
  if (evasive) items.push({ id: 'evasive', label: '回避/敷衍回答', missing: evasive, total, pct: Math.round((evasive / total) * 100) })
  return {
    total,
    items: items.filter((item) => item.missing > 0).sort((a, b) => b.pct - a.pct),
  }
}

// 雷达图坐标：中心 (120,120)，满分半径 80。
export function radarPoints(values, radius = 80, center = 120) {
  const list = Array.isArray(values) && values.length ? values : [0, 0, 0, 0, 0]
  return list.map((value, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / list.length
    const r = (Math.max(0, Math.min(100, Number(value) || 0)) / 100) * radius
    return [center + r * Math.cos(angle), center + r * Math.sin(angle)]
  })
}

export function pointsAttr(points) {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
}

// 逐轮趋势折线坐标：viewBox 宽 340 高 150，x 从 42 到 312（给左侧刻度留出空间），y 从 118（0 分）到 18（100 分）。
export function trendPoints(series) {
  const list = Array.isArray(series) ? series : []
  if (!list.length) return []
  const x0 = 42
  const x1 = 312
  const width = x1 - x0
  const step = list.length > 1 ? width / (list.length - 1) : 0
  return list.map((item, index) => {
    const x = list.length > 1 ? x0 + index * step : x0 + width / 2
    const y = 118 - (Math.max(0, Math.min(100, item.score)) / 100) * 100
    return { ...item, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  })
}

// 不足分布环形图：按占比从高到低取前 4 项。
export function gapSegments(gaps) {
  const items = (gaps?.items || []).slice(0, 4)
  return items.map((item, index) => ({ ...item, color: ['#D97757', '#E0A458', '#6F8FC9', '#8C7BC6'][index] || '#8C7BC6' }))
}
