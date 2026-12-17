import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEMO_ANSWERS,
  DEMO_QUESTIONS,
  HELL_PASS_LINE,
  SATISFACTION_START,
  answerQuality,
  autoAdjust,
  autoTierRange,
  detectTopics,
  firstQuestion,
  followUp,
  interviewFeedback,
  feedbackQuality,
  interviewerReaction,
  isHellRejected,
  interviewPlanNote,
  isGeneralQuestion,
  isJuniorEducation,
  isNonTechRole,
  nextSatisfaction,
  rankSkillsForRole,
  resolveRole,
  roleKind,
  roundWeight,
  satisfactionDelta,
  scoreSession,
} from '../src/lib/engine.js'
import { extractSkills } from '../src/lib/skills.js'
import { interviewerSystemPrompt } from '../src/lib/ai.js'

const STUFFING = '限流 redis 并发 缓存 高并发 100% 200ms'
const GOOD_TECH = '大促峰值期间，我负责订单接口的稳定性设计。首先通过 Redis + Lua 脚本实现分布式限流，然后设计了本地令牌桶降级链路，并配合监控告警。压测验证后，峰值 QPS 从 800 提升到 5000，接口延迟从 200ms 降到 80ms，成功率保持在 99.9%。'
const GOOD_PRODUCT = '首先我通过用户调研和竞品分析明确了需求优先级，然后设计了新的注册流程，并通过AB测试验证方案，最终注册转化率从12%提升到19%，次日留存提升了5个百分点。'
const NEUTRAL_SHORT = '主要是配合团队完成既定方案。'

const summary = {
  name: '林然',
  education: '浙江大学 · 本科',
  skills: ['React', 'TypeScript', 'Redis'],
  projects: [
    { name: '高并发订单系统', detail: '限流与降级设计' },
    { name: '校园活动平台', detail: '前端重构' },
  ],
  work: ['某互联网公司 · 前端开发实习生', '参与中后台组件库建设，独立负责表格与表单组件的性能优化与单元测试。'],
  targetRole: '前端开发工程师',
}
const settings = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }

const makeRounds = (answers, tier = 2, role = '') =>
  answers.map((a, i) => ({ q: `问题${i + 1}`, a, tier, quality: answerQuality(a, role) }))

test('关键词堆砌被识别并压到 40 分以下', () => {
  const q = answerQuality(STUFFING)
  assert.equal(q.stuffing, true)
  assert.ok(q.score <= 40, `堆砌得分 ${q.score} 应 ≤ 40`)
})

test('真实高质量技术回答不低于 72 分且不被误判', () => {
  const q = answerQuality(GOOD_TECH)
  assert.ok(q.score >= 72, `高质量回答得分 ${q.score} 应 ≥ 72`)
  assert.equal(q.stuffing, false)
  assert.equal(q.evasive, false)
})

test('敷衍回答压到 10 分以下，连答 5 次不知道三维大幅降低', () => {
  assert.ok(answerQuality('不知道').score <= 10)
  assert.equal(answerQuality('不知道').evasive, true)
  const report = scoreSession(makeRounds(Array(5).fill('不知道')), settings, 2, summary)
  assert.ok(report.scores.technical <= 25, `技术 ${report.scores.technical}`)
  assert.ok(report.scores.expression <= 30, `表达 ${report.scores.expression}`)
  assert.ok(report.scores.resilience <= 40, `抗压 ${report.scores.resilience}`)
})

test('属性：年份不是量化结果，另加一条真实指标时只计该指标', () => {
  for (let year = 1990; year <= 2035; year++) {
    for (const space of ['', ' ', '\t', '　']) {
      const context = `我在${year}${space}年参与了这个项目`
      assert.equal(answerQuality(context).metrics, 0, context)
      assert.equal(answerQuality(`${context}，延迟降到 ${year % 80 + 10}ms。`).metrics, 1, context)
    }
  }
})

test('逐轮强度权重：高档答好加分、低档答差扣分', () => {
  assert.ok(roundWeight(4, 80) > roundWeight(2, 80))
  assert.ok(roundWeight(2, 80) > roundWeight(1, 80))
  assert.ok(roundWeight(1, 20) < roundWeight(4, 20))
})

test('严格度悖论修复：高压档答好加分，地狱档不低于中等档不低于小白档', () => {
  const excellent = '首先，我负责整体稳定性方案。其次，通过 Redis + Lua 实现分布式限流与令牌桶降级。然后，引入消息队列削峰，并做分库分表与索引优化。最后，配合监控告警与压测验证，反复复盘取舍。峰值 QPS 从 800 提升到 5000，延迟从 200ms 降到 80ms，成功率 99.9%，错误率下降 90%，容量提升 6 倍。'
  const answers = [NEUTRAL_SHORT, NEUTRAL_SHORT, excellent, excellent]
  const withTiers = (tiers) => makeRounds(answers).map((r, i) => ({ ...r, tier: tiers[i] }))
  const hell = scoreSession(withTiers([2, 2, 4, 4]), settings, 4, summary)
  const medium = scoreSession(withTiers([2, 2, 2, 2]), settings, 2, summary)
  const novice = scoreSession(withTiers([2, 1, 1, 1]), settings, 1, summary)
  assert.ok(hell.scores.technical >= medium.scores.technical)
  assert.ok(medium.scores.technical >= novice.scores.technical)
  assert.ok(hell.scores.expression > medium.scores.expression, `地狱表达 ${hell.scores.expression} 应 > 中等 ${medium.scores.expression}`)
  assert.ok(medium.scores.expression >= novice.scores.expression)
})

test('证据与 STAR 轮次编号从 1 开始且可追溯', () => {
  const report = scoreSession(makeRounds([GOOD_TECH, GOOD_TECH, GOOD_TECH]), settings, 3, summary)
  for (const key of ['technical', 'expression', 'resilience']) {
    const ev = report.evidence[key]
    assert.ok(ev.round >= 1 && ev.round <= 3, `${key} 证据轮次 ${ev.round} 应在 1–3`)
  }
  assert.ok(report.star.round >= 1 && report.star.round <= 3, `STAR 轮次 ${report.star.round}`)
  for (const item of [...report.highlights, ...report.improvements]) {
    assert.ok(item.round >= 1 && item.round <= 3, `亮点/改进轮次 ${item.round} 越界`)
  }
})

test('面试计划：基础问≤3、8–10 问进入收尾、收尾前无重复且覆盖第二项目与实习', () => {
  const asked = new Set()
  const questions = []
  const first = firstQuestion(summary, settings, 2)
  asked.add(first)
  questions.push(first)
  let closingIndex = -1
  for (let i = 0; i < 12; i += 1) {
    const quality = answerQuality(NEUTRAL_SHORT)
    const next = followUp({ summary, settings, tier: 2, answer: NEUTRAL_SHORT, quality, asked })
    if (next.topic === 'closing') { closingIndex = questions.length; break }
    assert.ok(!asked.has(next.text), `第 ${i + 2} 问重复：${next.text}`)
    asked.add(next.text)
    questions.push(next.text)
  }
  assert.ok(closingIndex >= 7 && closingIndex <= 9, `收尾应在第 8–10 问（索引 7–9），实际索引 ${closingIndex}`)
  assert.equal(new Set(questions).size, questions.length, '收尾前不应重复')
  const basicsCount = questions.filter((t) => t.includes('我想了解你的基础')).length
  assert.ok(basicsCount <= 3, `基础问 ${basicsCount} 应 ≤ 3`)
  assert.ok(questions.some((t) => t.includes('校园活动平台')), '应问到第二个项目')
  assert.ok(questions.some((t) => t.includes('某互联网公司')), '应问到实习经历')
})

test('非技术岗位：主题库切换、质量分达标、专业能力评分可用', () => {
  assert.equal(isNonTechRole('产品经理'), true)
  assert.equal(isNonTechRole('前端开发工程师'), false)
  const q = answerQuality(GOOD_PRODUCT, '产品经理')
  assert.ok(q.score >= 72, `产品回答得分 ${q.score} 应 ≥ 72`)
  assert.ok(q.topics.length >= 2)
  assert.ok(detectTopics(GOOD_PRODUCT, '产品经理').includes('requirement'))
  assert.ok(detectTopics(GOOD_PRODUCT, '产品经理').includes('data'))

  const productSettings = { companyMode: 'company', company: '某公司', role: '产品经理', difficulty: 'auto' }
  const productSummary = { ...summary, targetRole: '产品经理' }
  const report = scoreSession(makeRounds(Array(4).fill(GOOD_PRODUCT), 2, '产品经理'), productSettings, 2, productSummary)
  assert.ok(report.scores.technical >= 70, `产品岗专业能力 ${report.scores.technical} 应 ≥ 70`)

  const asked = new Set([firstQuestion(productSummary, productSettings, 2)])
  const fu = followUp({ summary: productSummary, settings: productSettings, tier: 2, answer: GOOD_PRODUCT, quality: q, asked })
  assert.ok(['requirement', 'data', 'competition', 'growth', 'collaboration'].includes(fu.topic), `应触发非技术主题追问，实际 ${fu.topic}`)
})

test('自动调档锚点不变', () => {
  assert.equal(autoAdjust(2, 72).tier, 3)
  assert.equal(autoAdjust(2, 71).tier, 2)
  assert.equal(autoAdjust(2, 39).tier, 1)
  assert.equal(autoAdjust(4, 80).tier, 4)
  assert.equal(autoAdjust(1, 20).tier, 1)
})

test('学历校准：技校/专科自动模式小白起步、封顶中等；本科仍中等起步、可升地狱', () => {
  const junior = { education: '2022.09-2025.06 福建省第二高级技工学校 高级工' }
  const college = { education: '福州软件职业技术学院 · 软件技术 · 专科' }
  const bachelor = { education: '浙江大学 · 计算机科学与技术 · 本科' }
  assert.equal(isJuniorEducation(junior), true)
  assert.equal(isJuniorEducation(college), true)
  assert.equal(isJuniorEducation(bachelor), false)
  assert.deepEqual(autoTierRange(junior), { start: 1, cap: 2 })
  assert.deepEqual(autoTierRange(college), { start: 1, cap: 2 })
  assert.deepEqual(autoTierRange(bachelor), { start: 2, cap: 4 })
  // 教育区未识别时回退原文扫描；职业技术大学（本科）不误判
  assert.equal(isJuniorEducation({ education: '未提及', rawText: '曾在某中专学校就读' }), true)
  assert.equal(isJuniorEducation({ education: '未提及', rawText: '某大学本科毕业' }), false)
  assert.equal(isJuniorEducation({ education: '某某职业技术大学 · 本科' }), false)
})

test('远程语义评估融合：正确性低的流畅回答专业分显著下降', () => {
  const rounds = makeRounds([GOOD_TECH])
  const local = scoreSession(rounds, settings, 2, summary)
  const wrong = scoreSession(rounds, settings, 2, summary, [
    { round: 1, score: 20, correctness: 10, quote: '我负责订单接口的稳定性设计', reason: '事实错误' },
  ])
  assert.ok(wrong.scores.technical < local.scores.technical - 20, `融合后 ${wrong.scores.technical} 应比本地 ${local.scores.technical} 低 20 分以上`)
  assert.equal(wrong.overview.semanticRounds, 1)
  assert.equal(local.overview.semanticRounds, 0)
})

test('敷衍误伤修复：含回避词但有实质内容的回答不再被判敷衍', () => {
  for (const text of ['用了乐观锁，不会出现超卖问题', '用password加盐哈希存储', '没什么特别的，就是加了联合索引']) {
    assert.equal(answerQuality(text).evasive, false, `「${text}」不应被判敷衍`)
  }
  assert.ok(answerQuality('没什么特别的，就是加了联合索引').score > answerQuality('不知道').score)
})

test('敷衍仍识别整句回避：不知道/pass/跳过/嗯不知道/不太清楚', () => {
  for (const text of ['不知道', 'pass', '跳过吧', '嗯，不知道', '这个我不太清楚']) {
    assert.equal(answerQuality(text).evasive, true, `「${text}」应被判敷衍`)
  }
})

test('属性：只给关键词堆砌加结构或深度词，仍会识别并压分', () => {
  for (const marker of ['首先', '其次', '最后', '取舍', '验证']) {
    for (const decorated of [`${marker} ${STUFFING}`, `${STUFFING} ${marker}`]) {
      const q = answerQuality(decorated)
      assert.equal(q.stuffing, true, decorated)
      assert.ok(q.score <= 40)
    }
  }
})

test('档位作为最终分加成/上限：同样回答地狱>高端>中等>小白，好坏混合小白不再偏高', () => {
  const excellent = '首先，我负责整体稳定性方案。其次，通过 Redis + Lua 实现分布式限流与令牌桶降级。然后，引入消息队列削峰，并做分库分表与索引优化。最后，配合监控告警与压测验证，反复复盘取舍。峰值 QPS 从 800 提升到 5000，延迟从 200ms 降到 80ms，成功率 99.9%，错误率下降 90%，容量提升 6 倍。'
  const s = (tier) => scoreSession(makeRounds(Array(4).fill(excellent), tier), { ...settings, difficulty: 'auto' }, tier, summary).scores
  const novice = s(1); const medium = s(2); const senior = s(3); const hell = s(4)
  assert.ok(hell.technical > senior.technical && senior.technical > medium.technical && medium.technical > novice.technical,
    `技术分应随档位递增：${novice.technical}/${medium.technical}/${senior.technical}/${hell.technical}`)
  assert.ok(novice.technical <= 85, `小白档应设上限，实际 ${novice.technical}`)
  const m = (tier) => scoreSession(makeRounds([NEUTRAL_SHORT, NEUTRAL_SHORT, excellent, excellent], tier), { ...settings, difficulty: 'auto' }, tier, summary).scores
  assert.ok(m(4).technical >= m(1).technical, `混合时地狱 ${m(4).technical} 应 ≥ 小白 ${m(1).technical}`)
  assert.ok(m(4).expression >= m(1).expression)
})

test('属性：同一岗位混有业务词与工程词时，技术信号优先', () => {
  for (const business of ['设计', '供应链', '产品', '财务', '人力资源', '运营']) {
    assert.equal(isNonTechRole(business), true, business)
    for (const technical of ['芯片', '算法', '研发', '开发', '测试', '工程师']) {
      for (const role of [`${technical}${business}`, `${business}${technical}`]) {
        assert.equal(roleKind(role), 'tech', role)
        assert.equal(isNonTechRole(role), false, role)
      }
    }
  }
})

test('加法融合：简洁但正确的回答（本地关键词少、远程高分）专业分显著抬升', () => {
  const concise = '用了乐观锁，不会出现超卖问题。'
  const rounds = makeRounds([concise])
  const local = scoreSession(rounds, settings, 2, summary)
  const fused = scoreSession(rounds, settings, 2, summary, [
    { round: 1, score: 85, correctness: 95, quote: '用了乐观锁', reason: '简洁正确' },
  ])
  assert.ok(fused.scores.technical > local.scores.technical + 10,
    `融合 ${fused.scores.technical} 应比本地 ${local.scores.technical} 高 10 分以上`)
})

test('无项目简历：首问与面试计划围绕目标岗位，不强行要求代表性项目', () => {
  const noProject = { name: '候选人', education: '未提及', skills: ['React'], projects: [], work: [], targetRole: '前端开发工程师' }
  const general = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  const q = firstQuestion(noProject, general, 2)
  assert.ok(q.includes('前端开发工程师'), `首问应引用目标岗位：${q}`)
  assert.ok(!q.includes('代表性项目') && !q.includes('最有代表性'), `无项目时不应要求代表性项目：${q}`)
  const note = interviewPlanNote(0, noProject, general)
  assert.ok(note.includes('不要强行要求') && note.includes('前端开发工程师'), `计划应引导岗位提问：${note}`)
  // 通用模式岗位输入优先于简历求职意向
  assert.ok(firstQuestion(noProject, { ...general, role: '供应链算法工程师' }, 2).includes('供应链算法工程师'))
  // 有项目时开场仍为自我介绍，第 2 问起进入项目深挖
  const withProject = { ...noProject, projects: [{ name: '订单系统', detail: '限流' }] }
  assert.ok(firstQuestion(withProject, general, 2).includes('自我介绍'))
  assert.ok(interviewPlanNote(1, withProject, general).includes('订单系统'))
})

test('岗位相关技能优先：文员问办公软件而非 Python，技术岗问编程技能', () => {
  assert.equal(isNonTechRole('文员'), true)
  assert.equal(isNonTechRole('行政助理'), true)
  assert.equal(isNonTechRole('前端开发工程师'), false)
  assert.equal(rankSkillsForRole(['Python', '办公软件'], '文员')[0], '办公软件')
  assert.equal(rankSkillsForRole(['办公软件', 'Python'], '前端开发工程师')[0], 'Python')
  const clerk = { name: '候选人', education: '未提及', skills: ['Python', '办公软件'], projects: [], work: [], targetRole: '文员' }
  const general = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  const q = firstQuestion(clerk, general, 2)
  assert.ok(q.includes('自我介绍') && q.includes('文员'), `文员开场应为问候+自我介绍并点明岗位：${q}`)
  assert.ok(!q.includes('Python'), `文员开场不应以 Python 为重点：${q}`)
})

test('五维评分：量化证据与结构条理维度存在、有界且随回答信号变化', () => {
  const report = scoreSession(makeRounds([GOOD_TECH, NEUTRAL_SHORT]), settings, 2, summary)
  for (const key of ['technical', 'expression', 'resilience', 'quantification', 'structure']) {
    assert.ok(Number.isFinite(report.scores[key]) && report.scores[key] >= 0 && report.scores[key] <= 100, `${key}=${report.scores[key]}`)
  }
  const weak = scoreSession(makeRounds([NEUTRAL_SHORT, NEUTRAL_SHORT]), settings, 2, summary)
  assert.ok(report.scores.quantification > weak.scores.quantification, '有量化回答的量化维应更高')
  assert.ok(report.scores.structure > weak.scores.structure, '有结构回答的结构维应更高')
})

test('属性：空会话忽略档位、简历和脱离会话的评分，不给出录用结论', () => {
  for (const difficulty of ['auto', 'novice', 'medium', 'senior', 'hell']) {
    for (const tier of [1, 2, 3, 4]) {
      for (const candidate of [summary, { projects: [], work: [] }, undefined]) {
        assert.deepEqual(scoreSession([], { ...settings, difficulty }, tier, candidate, [{ round: 1, score: 100 }]), { insufficient: true })
      }
    }
  }
})

test('简洁但切题保底：一句话正确答案不再被压到谷底，满意度与报告维度公平', () => {
  const redis = answerQuality('用了redis')
  const lock = answerQuality('乐观锁')
  assert.ok(redis.score >= 55, `用了redis 得分 ${redis.score}`)
  assert.ok(lock.score >= 55, `乐观锁 得分 ${lock.score}`)
  assert.equal(satisfactionDelta(redis), 7)
  const report = scoreSession(makeRounds(['用了redis', '乐观锁']), settings, 2, summary)
  assert.ok(report.scores.technical >= 60, `技术 ${report.scores.technical}`)
})

test('属性：逐轮只显示实际加扣分，仅演示满格才触发庆祝', () => {
  for (const tier of [1, 2, 3, 4]) {
    const quality = { score: 85 }
    for (const current of [0, 50, 96, 99, 100]) {
      for (const demo of [false, true]) {
        const result = interviewFeedback(current, quality, { tier, demo })
        assert.equal(result.delta, result.value - current)
        assert.equal(result.celebrate, demo && result.value === 100)
        if (current === 100) assert.equal(result.delta, 0)
      }
    }
    const remote = interviewFeedback(50, { score: 50 }, { tier, remoteScore: 80 })
    assert.match(remote.basis, /模型评估.*80/)
    const atFloor = interviewFeedback(0, { score: 20, evasive: true }, { tier, remoteScore: 100 })
    assert.match(atFloor.basis, /本地规则.*实质回答/)
    assert.equal(atFloor.delta, 0)
    const stuff = interviewFeedback(50, { score: 30, stuffing: true }, { tier, remoteScore: 100 })
    assert.ok(stuff.delta < 0)
    assert.match(stuff.basis, /本地规则.*堆砌/)
  }
})

test('满意度：高质量回答加分，敷衍与堆砌扣分，中间档按分数分级', () => {
  assert.equal(SATISFACTION_START, 0)
  assert.equal(satisfactionDelta(answerQuality(GOOD_TECH)), 15)
  assert.equal(satisfactionDelta(answerQuality('不知道')), -12)
  assert.equal(satisfactionDelta(answerQuality(STUFFING)), -7)
  assert.equal(satisfactionDelta({ evasive: false, stuffing: false, score: 85 }), 15)
  assert.equal(satisfactionDelta({ evasive: false, stuffing: false, score: 70 }), 12)
  assert.equal(satisfactionDelta({ evasive: false, stuffing: false, score: 60 }), 7)
  assert.equal(satisfactionDelta({ evasive: false, stuffing: false, score: 45 }), -2)
  assert.equal(satisfactionDelta({ evasive: false, stuffing: false, score: 30 }), -6)
})

test('满意度钳制在 0–100，节奏适中：7 轮高质量回答从 0 涨到 100，两轮不会爆满', () => {
  const good = answerQuality(GOOD_TECH)
  assert.equal(nextSatisfaction(95, good), 100)
  assert.equal(nextSatisfaction(100, good), 100)
  assert.equal(nextSatisfaction(5, answerQuality('不知道')), 0)
  assert.equal(nextSatisfaction(0, answerQuality('不知道')), 0)
  let sat = SATISFACTION_START
  for (let i = 0; i < 2; i += 1) sat = nextSatisfaction(sat, good)
  assert.ok(sat <= 35, `两轮高质量不应爆满：${sat}`)
  for (let i = 0; i < 5; i += 1) sat = nextSatisfaction(sat, good)
  assert.equal(sat, 100)
})

test('满意度小白档更宽松：认真短答不扣分，敷衍/堆砌轻扣，高质量加分更多', () => {
  const short = answerQuality(NEUTRAL_SHORT)
  assert.equal(satisfactionDelta(short, 1), 1)
  assert.equal(satisfactionDelta(short, 2), -6)
  assert.equal(satisfactionDelta(answerQuality('不知道'), 1), -3)
  assert.equal(satisfactionDelta(answerQuality(STUFFING), 1), -2)
  assert.equal(satisfactionDelta(answerQuality(GOOD_TECH), 1), 16)
  assert.equal(nextSatisfaction(50, short, 1), 51)
  assert.equal(nextSatisfaction(95, answerQuality(GOOD_TECH), 1), 100)
})

test('小白档鼓励但节奏适中：良好回答 8 轮、简短切题 12 轮内从 0 到 100，两轮不满', () => {
  const good = { evasive: false, stuffing: false, score: 70 }
  const brief = { evasive: false, stuffing: false, score: 55 }
  let satGood = SATISFACTION_START
  for (let i = 0; i < 2; i += 1) satGood = nextSatisfaction(satGood, good, 1)
  assert.ok(satGood <= 30, `小白档两轮不应爆满：${satGood}`)
  for (let i = 0; i < 6; i += 1) satGood = nextSatisfaction(satGood, good, 1)
  assert.equal(satGood, 100, `良好 8 轮应满：${satGood}`)
  let satBrief = SATISFACTION_START
  for (let i = 0; i < 12; i += 1) satBrief = nextSatisfaction(satBrief, brief, 1)
  assert.equal(satBrief, 100, `简短切题 12 轮内应满：${satBrief}`)
})

test('自动演示脚本：固定问答一一对应、首答先问候，四条回答本地质量均 ≥72，连续作答满意度从 0 涨到 100', () => {
  assert.ok(DEMO_ANSWERS.length >= 4)
  assert.equal(DEMO_QUESTIONS.length, DEMO_ANSWERS.length)
  assert.ok(DEMO_ANSWERS[0].startsWith('面试官好'))
  let sat = SATISFACTION_START
  // 演示沿用鼓励档（tier 1）节奏：10 轮内可满并触发自动录用庆祝
  for (let i = 0; i < 10; i += 1) {
    const q = answerQuality(DEMO_ANSWERS[i % DEMO_ANSWERS.length], '软件开发')
    assert.ok(q.score >= 72, `演示回答得分 ${q.score} 应 ≥ 72：${DEMO_ANSWERS[i % DEMO_ANSWERS.length].slice(0, 24)}…`)
    assert.equal(q.evasive, false)
    assert.equal(q.stuffing, false)
    sat = nextSatisfaction(sat, q, 1)
  }
  assert.equal(sat, 100)
})

test('属性：ASCII 技能与主题只匹配独立词，中文仍匹配子串', () => {
  for (const [word, topic] of [['sql', 'database'], ['bug', 'testing'], ['tps', 'concurrency']]) {
    for (const affix of ['a', 'DBG', '2', 'Lite']) {
      assert.ok(!detectTopics(`${affix}${word}`).includes(topic))
      assert.ok(!detectTopics(`${word}${affix}`).includes(topic))
    }
    for (const boundary of [' ', '_', '-', '中', '。']) {
      assert.ok(detectTopics(`${boundary}${word.toUpperCase()}${boundary}`).includes(topic))
    }
  }
  for (const skill of ['Java', 'Go', 'SQL', 'C++', 'Node.js']) {
    for (const affix of ['a', 'DBG', '2', 'Lite']) {
      assert.ok(!extractSkills([], `${affix}${skill}`).includes(skill))
      assert.ok(!extractSkills([], `${skill}${affix}`).includes(skill))
    }
    assert.ok(extractSkills([], `我使用${skill.toLowerCase()}完成了任务`).includes(skill))
  }
  assert.ok(detectTopics('通过消息队列削峰').includes('mq'))
  assert.ok(extractSkills([], '我使用消息队列处理任务').includes('消息队列'))
})

test('STAR 结果句优先锁定：含「当时/期间」的量化结果句不再被情境抢占', () => {
  const answer = '当时课程设计做了个环境监测的小项目，我负责把传感器数据传上去。用单片机采集温湿度，通过 MQTT 上报到服务器。当时测过上报间隔 2 秒，连续跑了一晚上没丢包。'
  const iotSummary = { name: '候选人', education: '技工学校', skills: ['物联网'], projects: [{ name: '环境监测', detail: '数据上报' }], work: [], targetRole: '物联网开发' }
  const report = scoreSession(makeRounds([answer]), settings, 2, iotSummary)
  assert.ok(report.star.R.includes('2 秒') && report.star.R.includes('丢包'), `R 应锁定量化结果句：${report.star.R}`)
  assert.ok(!report.star.R.includes('请补充'), `R 不应再显示请补充：${report.star.R}`)
  assert.ok(report.star.S.includes('环境监测'), `S 应为情境句：${report.star.S}`)
})

test('报告改进文案按实际轮数：仅少数无结构时不再以偏概全称「多数」', () => {
  const structured = '首先我调研了需求，然后设计方案，最后通过压测验证，QPS 从 800 提升到 5000。'
  const plain = '配合团队完成既定方案。'
  const report = scoreSession(makeRounds([structured, structured, structured, plain]), settings, 2, summary)
  const structureItem = report.improvements.find((i) => i.text.includes('结构标记'))
  if (structureItem) assert.ok(!structureItem.text.startsWith('多数'), `1/4 无结构不应称多数：${structureItem.text}`)
})

test('量化示例随岗位切换：文员用人数/份数/差错率，技术岗用延迟/成功率', () => {
  const clerkSettings = { companyMode: 'general', company: '', role: '文员', difficulty: 'auto' }
  const clerkSummary = { name: '候选人', education: '技工学校', skills: ['办公软件'], projects: [], work: [], targetRole: '文员' }
  const clerkAnswer = '平时在学校帮忙整理表格，核对同学信息，交给老师。'
  const clerk = scoreSession(makeRounds([clerkAnswer], 1, '文员'), clerkSettings, 1, clerkSummary)
  const metricItem = clerk.improvements.find((i) => i.text.includes('量化结果'))
  assert.ok(metricItem && metricItem.text.includes('人数') && !metricItem.text.includes('延迟'), `文员量化示例：${metricItem?.text}`)
  assert.ok(clerk.star.R.includes('人数') && !clerk.star.R.includes('延迟'), `文员 R 兜底：${clerk.star.R}`)

  const techSettings = { companyMode: 'general', company: '', role: '前端开发', difficulty: 'medium' }
  const tech = scoreSession(makeRounds([NEUTRAL_SHORT], 2, '前端开发'), techSettings, 2, summary)
  const techItem = tech.improvements.find((i) => i.text.includes('量化结果'))
  assert.ok(techItem && techItem.text.includes('延迟'), `技术岗量化示例：${techItem?.text}`)
})

test('无项目简历：量化建议用「每段经历」而非「每个项目」', () => {
  const noProject = { ...summary, projects: [] }
  const report = scoreSession(makeRounds([NEUTRAL_SHORT]), settings, 2, noProject)
  assert.ok(report.suggestions.some((s) => s.includes('每段经历')), `应含每段经历：${report.suggestions}`)
  assert.ok(!report.suggestions.some((s) => s.includes('每个项目')), `不应含每个项目：${report.suggestions}`)
})

test('技校基础档进阶建议指向中等模式，不推高端模式', () => {
  const junior = { ...summary, education: '福建省第二高级技工学校 · 高级工' }
  const report = scoreSession(makeRounds([GOOD_TECH]), settings, 1, junior)
  assert.ok(report.suggestions.some((s) => s.includes('中等模式')), `应含中等模式：${report.suggestions}`)
  assert.ok(!report.suggestions.some((s) => s.includes('高端模式')), `不应推高端模式：${report.suggestions}`)
})

test('STAR 选材优先量化叙述轮，而非仅关键词最多的短轮', () => {
  const keywordShort = '我用过 Redis。'
  const narrative = '当时课程设计做了个环境监测的小项目，我负责把传感器数据传上去。用单片机采集温湿度，通过 MQTT 上报到服务器。当时测过上报间隔 2 秒，连续跑了一晚上没丢包。'
  const iotSummary = { name: '候选人', education: '技工学校', skills: ['物联网'], projects: [{ name: '环境监测', detail: '数据上报' }], work: [], targetRole: '物联网开发' }
  const iotSettings = { companyMode: 'general', company: '', role: '物联网开发', difficulty: 'medium' }
  const report = scoreSession(makeRounds([keywordShort, narrative], 2, '物联网开发'), iotSettings, 2, iotSummary)
  assert.equal(report.star.round, 2, `STAR 应选量化叙述轮：${report.star.round}`)
  assert.ok(report.star.R.includes('丢包'), `R 应来自叙述轮：${report.star.R}`)
})

test('overview.roundScores 逐轮融合分存在且本地无评估时等于本地质量分', () => {
  const rounds = makeRounds([GOOD_TECH, NEUTRAL_SHORT])
  const report = scoreSession(rounds, settings, 2, summary)
  assert.ok(Array.isArray(report.overview.roundScores) && report.overview.roundScores.length === 2)
  assert.equal(report.overview.roundScores[0], rounds[0].quality.score)
  assert.equal(report.overview.roundScores[1], rounds[1].quality.score)
})

test('抗压证据措辞随强度：基础档不再称「追问下仍」', () => {
  const low = scoreSession(makeRounds([GOOD_TECH, GOOD_TECH], 1), settings, 1, summary)
  assert.ok(!low.evidence.resilience.note.includes('追问下仍'), `基础档措辞：${low.evidence.resilience.note}`)
  const high = scoreSession(makeRounds([GOOD_TECH, GOOD_TECH], 3), settings, 3, summary)
  assert.ok(high.evidence.resilience.note.includes('追问下仍'), `高压档措辞：${high.evidence.resilience.note}`)
})

test('面试官人格点评：各档区分、地狱档不满意坚定说「对不起，下一位」绝不再给机会、满意不说、小白档永不淘汰', () => {
  const good = answerQuality(GOOD_TECH)
  const mid = { evasive: false, stuffing: false, score: 60 }
  const bad = answerQuality('不知道')
  assert.ok(good.score >= HELL_PASS_LINE)
  assert.equal(isHellRejected(mid, 4), true)
  assert.equal(isHellRejected(good, 4), false)
  assert.equal(isHellRejected(bad, 4), true)
  assert.ok(interviewerReaction(4, mid, 1).includes('对不起，下一位'))
  assert.ok(interviewerReaction(4, bad, 1).includes('对不起，下一位'))
  for (let i = 1; i <= 6; i += 1) {
    const rejected = interviewerReaction(4, mid, i)
    assert.ok(rejected.includes('对不起，下一位'))
    assert.ok(!/再给.{0,2}一次机会|算了|行吧/.test(rejected), `地狱档不应再给机会：${rejected}`)
  }
  assert.ok(!interviewerReaction(4, good, 1).includes('对不起，下一位'))
  for (const q of [good, mid, bad]) {
    for (let i = 1; i <= 6; i += 1) assert.ok(!interviewerReaction(1, q, i).includes('对不起，下一位'), '小白档永不淘汰')
  }
  const distinct = new Set([1, 2, 3, 4].map((t) => interviewerReaction(t, good, 1)))
  assert.equal(distinct.size, 4, '四档满意点评应各有区分')
  for (const tier of [1, 2, 3, 4]) {
    for (const q of [good, mid, bad]) {
      assert.notEqual(interviewerReaction(tier, q, 1), interviewerReaction(tier, q, 2), '轮换不应连续重复')
      assert.notEqual(interviewerReaction(tier, q, 2), interviewerReaction(tier, q, 3), '轮换不应连续重复')
    }
  }
})

test('地狱档开场声明严格标准但语气克制，小白档保持温和开场', () => {
  const hell = firstQuestion(summary, settings, 4)
  assert.ok(hell.includes('对不起，下一位'), `地狱档开场应声明淘汰话术：${hell}`)
  assert.ok(hell.includes('标准比较高'))
  assert.ok(!/说话难听|毒舌|刻薄|讽刺/.test(hell), `地狱档开场不应情绪化：${hell}`)
  assert.ok(!hell.includes('但我会再给你机会'), '地狱档开场不应承诺再给机会')
  assert.match(hell, /不会再给第二次机会/)
  const novice = firstQuestion(summary, settings, 1)
  assert.ok(novice.includes('别紧张'))
  assert.ok(!novice.includes('对不起，下一位'))
})

test('直接进入主题：跳过自我介绍，围绕指定主题/项目/技能直接出题', () => {
  const summary = { name: '林然', education: '本科', skills: ['React', 'Redis'], projects: [{ name: '订单系统', detail: '限流' }], work: [], targetRole: '后端工程师' }
  const settings = { companyMode: 'general', company: '', role: '后端工程师', difficulty: 'medium' }
  const byTopic = firstQuestion(summary, { ...settings, directTopic: 'Redis 缓存' }, 2)
  assert.ok(byTopic.includes('Redis 缓存'))
  assert.ok(!byTopic.includes('自我介绍'))
  const byProject = firstQuestion(summary, { ...settings, directTopic: true }, 2)
  assert.ok(byProject.includes('订单系统'))
  assert.ok(!byProject.includes('自我介绍'))
  const plan = interviewPlanNote(0, summary, { ...settings, directTopic: 'Redis 缓存' })
  assert.match(plan, /直接进入主题/)
  assert.match(plan, /Redis 缓存/)
  assert.ok(!plan.includes('先请候选人做自我介绍'))
  const prompt = interviewerSystemPrompt(summary, { ...settings, directTopic: 'Redis 缓存' }, 2)
  assert.match(prompt, /直接进入主题/)
  assert.match(prompt, /Redis 缓存/)
  assert.ok(!prompt.includes('第一个问题固定为开场问候'))
})

test('真实面试官开场：首问问候+自我介绍，第二问进入简历经历，无经历聊岗位', () => {
  for (const t of [1, 2, 3, 4]) {
    const q = firstQuestion(summary, settings, t)
    assert.ok(q.includes('自我介绍'), `档位 ${t} 开场应请自我介绍：${q}`)
    assert.ok(!q.includes('高并发订单系统'), `开场不应直接追问项目：${q}`)
  }
  const intro = '面试官好，我叫林然，本科在读，做过两个项目，也有一段实习经历。'
  const asked = new Set([firstQuestion(summary, settings, 2)])
  const quality = answerQuality(intro, '前端开发工程师', [...asked][0])
  const next = followUp({ summary, settings, tier: 2, answer: intro, quality, asked })
  assert.ok(next.text.includes('高并发订单系统'), `第二问应进入首段经历：${next.text}`)
  const noExp = { ...summary, projects: [], work: [] }
  const asked2 = new Set([firstQuestion(noExp, settings, 2)])
  const q2 = answerQuality(intro, '前端开发工程师', [...asked2][0])
  const next2 = followUp({ summary: noExp, settings, tier: 2, answer: intro, quality: q2, asked: asked2 })
  assert.ok(next2.text.includes('岗位'), `无经历简历第二问应聊岗位理解：${next2.text}`)
})

test('出题配比：技术岗穿插通用高频题，非技术岗通用题落地且无工程向追问', () => {
  const run = (sum, set, answer) => {
    const asked = new Set()
    const questions = []
    const first = firstQuestion(sum, set, 2)
    asked.add(first)
    questions.push(first)
    for (let i = 0; i < 12; i += 1) {
      const quality = answerQuality(answer, resolveRole(sum, set))
      const next = followUp({ summary: sum, settings: set, tier: 2, answer, quality, asked })
      if (next.topic === 'closing') break
      assert.ok(!asked.has(next.text), `重复提问：${next.text}`)
      asked.add(next.text)
      questions.push(next.text)
    }
    return questions
  }
  const techQuestions = run(summary, settings, NEUTRAL_SHORT)
  const techHr = techQuestions.filter((t) => isGeneralQuestion(t)).length
  assert.ok(techHr >= 2, `技术岗应穿插 ≥2 个通用高频题，实际 ${techHr}`)

  const clerkSummary = { name: '候选人', education: '技工学校', skills: ['办公软件', 'Python'], projects: [], work: ['某公司 · 行政实习，负责文档整理与会务'], targetRole: '行政助理' }
  const clerkSettings = { companyMode: 'general', company: '', role: '行政助理', difficulty: 'medium' }
  const clerkQuestions = run(clerkSummary, clerkSettings, '我主要是负责文档整理和同事沟通协作。')
  const clerkHr = clerkQuestions.filter((t) => isGeneralQuestion(t)).length
  assert.ok(clerkHr >= 2, `非技术岗通用题应 ≥2，实际 ${clerkHr}`)
  assert.ok(!clerkQuestions.some((t) => /底层原理|高并发|脏数据|限流|缓存|分布式/.test(t)), `非技术岗不应出现工程向追问：${clerkQuestions.join(' | ')}`)
})

test('通用问题评分：真诚行为回答不再被技术指标压分，敷衍仍压分', () => {
  const question = '你觉得自己最大的优点是什么？能举一个具体的例子说明吗？'
  const answer = '我的优点是责任心强。有一次比赛前设备出问题，我主动留下来排查到晚上，最后顺利参赛拿了奖。'
  const withQ = answerQuality(answer, '前端开发工程师', question)
  const withoutQ = answerQuality(answer, '前端开发工程师')
  assert.ok(withQ.score >= 55, `通用问题回答得分 ${withQ.score} 应 ≥55`)
  assert.ok(withQ.score > withoutQ.score, `按问题类型评分 ${withQ.score} 应高于纯技术度量 ${withoutQ.score}`)
  assert.equal(withQ.evasive, false)
  assert.ok(answerQuality('不知道', '前端开发工程师', question).score <= 8, '敷衍回答仍应压分')
  assert.ok(satisfactionDelta(withQ, 1) > 0, '小白档认真回答通用题应加分')
})

test('未收录岗位归为通用：主题库与出题配比不再默认纯技术', () => {
  assert.equal(roleKind('管培生'), 'general')
  assert.equal(roleKind('前端开发工程师'), 'tech')
  assert.equal(roleKind('文员'), 'nontech')
  assert.equal(roleKind(''), 'general')
  assert.ok(detectTopics('我负责协调团队沟通，按计划推进任务', '管培生').length >= 2, '通用岗位行为回答应命中通用主题')
  const note = interviewPlanNote(3, summary, { ...settings, role: '产品经理' })
  assert.ok(note.includes('出题配比') && note.includes('禁止追问编程'), `非技术岗计划应禁止技术追问：${note}`)
  const techNote = interviewPlanNote(3, summary, settings)
  assert.ok(techNote.includes('不超过总问题数的一半'), `技术岗计划应限定技术题比例：${techNote}`)
})

test('属性：纯回避和问候不得加分，前置问候不抹掉后续实质回答', () => {
  for (const greeting of ['你好', '您好', 'hello', '嗯嗯', '面试官好']) {
    for (const separator of [' ', '，', '！', '。']) {
      for (const count of [1, 2, 5]) {
        const q = answerQuality(Array(count).fill(greeting).join(separator))
        assert.equal(q.evasive, true)
        assert.ok(q.score <= 8)
        for (const tier of [1, 2, 3, 4]) {
          for (const start of [0, 1, 25, 50, 99, 100]) {
            const score = nextSatisfaction(start, q, tier)
            assert.equal(score, 0 < start ? Math.max(0, start + satisfactionDelta(q, tier)) : 0)
            assert.ok(start === 0 || score < start)
          }
        }
      }
      for (const response of ['我负责前端页面，做了性能优化。', '我用了乐观锁，不会出现超卖问题。', '没什么特别的，就是加了联合索引。']) {
        assert.equal(answerQuality(`${greeting}${separator}${response}`).evasive, false)
      }
    }
  }
  for (const filler of ['', '嗯，', '其实我', '这个我']) {
    for (const excuse of ['不知道', '不太清楚', '没做过', 'pass']) {
      assert.equal(answerQuality(`${filler}${excuse}。`).evasive, true)
    }
  }
  assert.equal(answerQuality('用password加盐哈希存储').evasive, false)
})

test('属性：高质量回答的报告分数不会随档位升高而下降', () => {
  for (const answer of [GOOD_TECH, GOOD_PRODUCT, ...DEMO_ANSWERS]) {
    for (const count of [1, 3, 8]) {
      const reports = [1, 2, 3, 4].map((tier) => scoreSession(makeRounds(Array(count).fill(answer), tier), settings, tier, summary))
      for (const key of Object.keys(reports[0].scores)) {
        const scores = reports.map((report) => report.scores[key])
        assert.ok(scores[0] <= 85)
        assert.ok(scores.every((score, i) => score >= 0 && score <= 100 && (!i || score >= scores[i - 1])), `${key}: ${scores}`)
      }
    }
  }
})

test('属性：STAR 结果句与上下文标记共存时仍保留为结果', () => {
  for (const opener of ['当时', '期间', '在这个项目中']) {
    for (const seconds of [2, 10, 23, 180]) {
      const result = `${opener}测过上报间隔 ${seconds} 秒，连续运行没丢包`
      const answer = `当时课程设计做了一个环境监测项目。我负责把传感器数据传上去。使用 MQTT 上报到服务器。${result}。`
      for (const roundFirst of [true, false]) {
        const answers = roundFirst ? [answer, '我用过 Redis。'] : ['我用过 Redis。', answer]
        const report = scoreSession(makeRounds(answers), settings, 2, summary)
        assert.equal(report.star.round, roundFirst ? 1 : 2)
        assert.equal(report.star.R, result)
        assert.match(report.star.S, /环境监测/)
      }
    }
  }
})

test('属性：报告只有在可评估回答中超过一半缺结构时才称多数', () => {
  const structured = '首先我调研了需求，然后设计方案，最后通过压测验证，QPS 从 800 提升到 5000。'
  for (let total = 1; total <= 12; total++) {
    for (let weak = 1; weak <= total; weak++) {
      const answers = [...Array(total - weak).fill(structured), ...Array(weak).fill(NEUTRAL_SHORT), '不知道']
      const report = scoreSession(makeRounds(answers), settings, 2, summary)
      const item = report.improvements.find(({ text }) => text.includes('结构标记'))
      assert.ok(item)
      assert.equal(item.round, total - weak + 1)
      assert.equal(item.text.startsWith('多数'), weak * 2 > total)
    }
  }
})

test('属性：未识别岗位不触发工程题，行为题仍奖励具体回答', () => {
  const question = '你觉得自己最大的优点是什么？能举一个具体的例子说明吗？'
  for (const role of ['', '管培生', '讲解员', '插画师', '花艺师', '造型师']) {
    assert.equal(roleKind(role), 'general', role)
    assert.ok(!detectTopics('Redis SQL', role || '管培生').includes('database'))
  }
  for (const event of ['比赛前设备出问题', '校庆前话筒坏了', '演出前灯光突然故障']) {
    const answer = `我的优点是责任心强。有一次${event}，我主动留下来处理到晚上，最后顺利完成了活动。`
    for (const role of ['前端开发工程师', '文员', '管培生']) {
      assert.ok(answerQuality(answer, role, question).score >= 55)
      assert.ok(answerQuality('不知道', role, question).score <= 8)
    }
  }
})

test('问候刷分漏洞修复：你好等非回答判敷衍，各档扣分；含实质内容的问候开头不受影响', () => {
  for (const t of ['你好', '您好', 'hello', '嗯嗯', '你好你好', '你好，你好！']) {
    const q = answerQuality(t)
    assert.equal(q.evasive, true, `${t} 应判敷衍`)
    assert.ok(q.score <= 8, `${t} 得分应被压到 8 以下`)
    assert.ok(satisfactionDelta(q, 1) < 0, `小白档发 ${t} 应扣分`)
    assert.ok(satisfactionDelta(q, 2) < 0, `中等档发 ${t} 应扣分`)
    assert.ok(satisfactionDelta(q, 4) < 0, `地狱档发 ${t} 应扣分`)
  }
  let sat = 50
  for (let i = 0; i < 5; i += 1) sat = nextSatisfaction(sat, answerQuality('你好'), 1)
  assert.ok(sat < 50, `连续刷你好满意度应下降而非上升：${sat}`)
  const real = answerQuality('面试官好。我在这个项目里负责前端页面，做了性能优化。')
  assert.equal(real.evasive, false, '问候开头但含实质内容不应判敷衍')
  assert.ok(real.score >= 50)
  assert.equal(satisfactionDelta(answerQuality(NEUTRAL_SHORT), 1), 1, '认真短答小白档仍不扣分')
})

test('AI 代答满意度：取模型分与本地质量分较高者，优质代答 7 轮内可到 100，且敷衍/堆砌不享受加成', () => {
  const good = { evasive: false, stuffing: false, score: 90 }
  // 模型保守给 70 分时，本地 90 分的代答仍按 90 计分
  assert.equal(feedbackQuality(good, { remoteScore: 70, assisted: true }).remoteScore, 90)
  assert.equal(feedbackQuality(good, { remoteScore: 70, assisted: false }).remoteScore, 70)
  assert.equal(feedbackQuality({ ...good, evasive: true }, { remoteScore: 95, assisted: true }).remoteScore, null)
  let sat = 0
  for (let i = 0; i < 7; i += 1) sat = interviewFeedback(sat, good, { tier: 2, remoteScore: 70, assisted: true }).value
  assert.equal(sat, 100, `AI 代答 7 轮应能到 100：${sat}`)
  // 连续优秀人工回答 7 轮也能满，但两轮不会爆满
  let manual = 0
  manual = interviewFeedback(manual, { evasive: false, stuffing: false, score: 85 }, { tier: 2 }).value
  manual = interviewFeedback(manual, { evasive: false, stuffing: false, score: 85 }, { tier: 2 }).value
  assert.ok(manual <= 35, `两轮高分不应爆满：${manual}`)
})
