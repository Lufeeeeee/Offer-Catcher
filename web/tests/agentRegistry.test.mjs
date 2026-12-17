import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENTS, HANDOFF_TARGETS, defaultSkillFor, getAgent, getSkill, registryPromptFragment } from '../src/lib/agents/registry.js'

test('注册表包含三个专业 Agent、岗位分析 Agent、基础识别及仅自动运行的调度，id 唯一', () => {
  const ids = AGENTS.map((agent) => agent.id)
  assert.deepEqual(ids, ['resume', 'interviewer', 'coach', 'job', 'basic', 'router'])
  assert.equal(new Set(ids).size, ids.length)
  for (const agent of AGENTS) {
    assert.ok(agent.name && agent.icon && agent.accent)
    assert.equal(agent.skills.length > 0, agent.id !== 'router')
  }
})

test('每个技能 mode 合法：handoff 必有合法 target，inline 必有 exec', () => {
  const skillIds = new Set()
  for (const agent of AGENTS) {
    for (const skill of agent.skills) {
      assert.ok(['inline', 'handoff'].includes(skill.mode), `非法 mode: ${skill.id}`)
      assert.ok(skill.id && skill.label)
      assert.equal(skillIds.has(skill.id), false, `技能 id 重复: ${skill.id}`)
      skillIds.add(skill.id)
      if (skill.mode === 'handoff') {
        assert.ok(HANDOFF_TARGETS.includes(skill.target), `非法 target: ${skill.target}`)
      } else {
        assert.ok(typeof skill.exec === 'string' && skill.exec, `inline 缺 exec: ${skill.id}`)
      }
    }
  }
})

test('getSkill 校验归属，跨 agent 组合被拒绝', () => {
  assert.equal(getSkill('resume', 'resume.modify').exec, 'resumeModify')
  assert.equal(getSkill('resume', 'resume.analyze').exec, 'resumeAnalyze')
  assert.equal(getSkill('resume', 'resume.analyze').mode, 'inline')
  assert.equal(getSkill('resume', 'coach.review'), null)
  assert.equal(getSkill('interviewer', 'resume.modify'), null)
  assert.equal(getSkill('coach', 'interview.quick'), null)
  assert.equal(getSkill('unknown', 'resume.modify'), null)
  assert.equal(getAgent('unknown'), null)
  assert.equal(getAgent('coach').name, '复盘教练Agent')
})

test('只有可手选的 Agent 有默认 inline 技能', () => {
  for (const agent of AGENTS.filter((item) => item.skills.length)) {
    const skill = defaultSkillFor(agent.id)
    assert.ok(skill, `${agent.id} 无默认技能`)
    assert.equal(skill.mode, 'inline')
    assert.equal(getSkill(agent.id, skill.id), skill)
  }
  assert.equal(defaultSkillFor('unknown'), null)
  assert.equal(defaultSkillFor('router'), null)
})

test('提示词仅列出允许的技能，不可调用调度自身', () => {
  const fragment = JSON.parse(registryPromptFragment(['basic.reply', 'interview.full']))
  assert.deepEqual(fragment.flatMap((agent) => agent.skills.map((skill) => skill.id)), ['interview.full', 'basic.reply'])
  assert.equal(fragment.some((agent) => agent.id === 'router'), false)
})
