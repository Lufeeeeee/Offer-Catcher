import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dimensionProfile, gapProfile, gapSegments, overallScore, radarPoints, roundQualitySeries, trendPoints } from '../src/lib/reportCharts.js'
import { answerQuality, firstQuestion, interviewerReaction, isHellRejected, HELL_PASS_LINE } from '../src/lib/engine.js'
import { interviewerSystemPrompt } from '../src/lib/ai.js'

const ROUNDS = [
  { q: '你在这个项目里负责什么？', a: '我负责报名页，用 React 重构表单，转化率提升 20%。', tier: 2, quality: answerQuality('我负责报名页，用 React 重构表单，转化率提升 20%。', '前端', '你在这个项目里负责什么？') },
  { q: '如果流量翻十倍你会怎么处理？', a: '先看监控，然后加缓存。', tier: 2, quality: answerQuality('先看监控，然后加缓存。', '前端', '如果流量翻十倍你会怎么处理？') },
  { q: '说说你最大的缺点。', a: '不知道。', tier: 2, quality: answerQuality('不知道。', '前端', '说说你最大的缺点。') },
]
const SCORES = { technical: 72, expression: 64, resilience: 55, quantification: 48, structure: 66 }

test('复盘图表数据：综合分、五维强弱与雷达坐标正确', () => {
  assert.equal(overallScore(SCORES), Math.round((72 + 64 + 55 + 48 + 66) / 5))
  assert.equal(overallScore(null), null)
  const profile = dimensionProfile(SCORES)
  assert.equal(profile.bars.length, 5)
  assert.equal(profile.bars.find((b) => b.key === 'technical').tone, 'mid')
  assert.equal(profile.bars.find((b) => b.key === 'quantification').tone, 'weak')
  assert.equal(profile.strongest.key, 'technical')
  assert.deepEqual(profile.weakest.map((b) => b.key), ['quantification', 'resilience'])
  const pts = radarPoints([100, 100, 100, 100, 100])
  assert.equal(pts.length, 5)
  assert.ok(Math.abs(pts[0][0] - 120) < 0.01 && Math.abs(pts[0][1] - 40) < 0.01)
  assert.ok(radarPoints([0, 0, 0, 0, 0]).every(([x, y]) => x === 120 && y === 120))
})

test('复盘图表数据：逐轮质量曲线优先使用保存的融合分，缺失时按回答补算', () => {
  const series = roundQualitySeries(ROUNDS, { scores: SCORES, overview: { roundScores: [80, 55, 10] }, settings: { role: '前端' } })
  assert.deepEqual(series.map((s) => [s.round, s.score]), [[1, 80], [2, 55], [3, 10]])
  const computed = roundQualitySeries(ROUNDS, { scores: SCORES, settings: { role: '前端' } })
  assert.equal(computed.length, 3)
  assert.ok(computed[0].score >= 60 && computed[2].score <= 15)
  const points = trendPoints(series)
  assert.equal(points.length, 3)
  assert.ok(points[0].y < points[2].y, '80 分的纵坐标应高于 10 分')
  assert.ok(points[0].x < points[1].x && points[1].x < points[2].x)
  assert.equal(trendPoints([]).length, 0)
})

test('复盘图表数据：回答不足分布统计各轮未体现的要素与缺口占比', () => {
  const gaps = gapProfile(ROUNDS)
  assert.equal(gaps.total, 3)
  const labels = gaps.items.map((item) => item.label)
  assert.ok(labels.includes('回避/敷衍回答'))
  assert.ok(labels.includes('缺少量化数据'))
  assert.ok(labels.includes('缺少结构条理'))
  assert.ok(gaps.items.every((item) => item.missing > 0 && item.pct > 0 && item.pct <= 100))
  assert.ok(gaps.items.every((item, i, list) => i === 0 || list[i - 1].pct >= item.pct), '缺口按占比从高到低排序')
  const segments = gapSegments(gaps)
  assert.ok(segments.length <= 4)
  assert.ok(segments.every((item) => item.color))
  assert.deepEqual(gapProfile([]), { total: 0, items: [] })
})

test('地狱模式：不满意直接淘汰且不再给机会，满意才通过', () => {
  const good = { evasive: false, stuffing: false, score: HELL_PASS_LINE }
  const mid = { evasive: false, stuffing: false, score: HELL_PASS_LINE - 1 }
  assert.equal(isHellRejected(good, 4), false)
  assert.equal(isHellRejected(mid, 4), true)
  assert.equal(isHellRejected({ evasive: true, stuffing: false, score: 95 }, 4), true)
  assert.equal(isHellRejected({ evasive: false, stuffing: true, score: 95 }, 4), true)
  assert.equal(isHellRejected(mid, 2), false, '非地狱档不淘汰')
  for (let i = 1; i <= 8; i += 1) {
    const text = interviewerReaction(4, mid, i)
    assert.ok(text.includes('对不起，下一位'), text)
    assert.doesNotMatch(text, /再给.{0,2}一次机会|算了|行吧|哼，/, `地狱档不能再给机会：${text}`)
  }
  assert.ok(!interviewerReaction(4, good, 1).includes('对不起，下一位'))
})

test('地狱模式提示词与开场都强调不给第二次机会', () => {
  const summary = { education: '本科', skills: ['React'], projects: [{ name: '项目', detail: '限流' }], work: [], targetRole: '前端开发工程师' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'hell' }
  const prompt = interviewerSystemPrompt(summary, settings, 4)
  assert.match(prompt, /绝不说「再给一次机会」/)
  assert.doesNotMatch(prompt, /再给一次机会——这部分点评/)
  const opening = firstQuestion(summary, settings, 4)
  assert.match(opening, /不会再给第二次机会/)
  assert.doesNotMatch(opening, /但我会再给你机会/)
})

test('模板库不再包含整包下载；页面样式包含滚动锁与快捷输入', async () => {
  const catalog = await readFile(new URL('../src/lib/templateCatalog.js', import.meta.url), 'utf8')
  assert.doesNotMatch(catalog, /TEMPLATE_LIBRARY_ZIP|单页简历326款\.zip/)
  assert.match(catalog, /templatePreviewUrl/)
  const css = await readFile(new URL('../src/components/workspace/workspace.css', import.meta.url), 'utf8')
  assert.match(css, /\.desk \{ overflow: hidden; \}/)
  assert.match(css, /\.desk-feed \{ position: relative; \}/)
  assert.match(css, /\.desk-quick-fill/)
  assert.match(css, /\.tpl-modal/)
  assert.match(css, /\.rep-visual-card/)
  const root = await readFile(new URL('../src/Root.jsx', import.meta.url), 'utf8')
  assert.match(root, /oc-app-locked/)
  const cards = await readFile(new URL('../src/components/workspace/MessageCards.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(cards, /下载全部模板/)
  assert.match(cards, /打开模板库/)
  assert.match(cards, /快捷输入/)
  const nav = await readFile(new URL('../src/components/workspace/LeftNav.jsx', import.meta.url), 'utf8')
  assert.match(nav, /返回介绍页/)
  assert.match(nav, /onHome/)
  const workspace = await readFile(new URL('../src/components/workspace/Workspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /onHome=\{isNative\(\) \? undefined : goHome\}/)
  const html = await readFile(new URL('../src/components/workspace/TemplateBrowserModal.jsx', import.meta.url), 'utf8')
  assert.match(html, /下载此模板/)
  assert.match(html, /模板大图预览/)
})
