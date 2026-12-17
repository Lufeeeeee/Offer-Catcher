import test from 'node:test'
import assert from 'node:assert/strict'
import { applyResumeIntake, applyReturn, interruptedTurn, retryTurn, taskProgress } from '../src/lib/agents/workspaceFlow.js'
import { normalizeTask } from '../src/lib/agents/taskStore.js'
import { interviewerQuickQuestion, interviewerHint } from '../src/lib/agents/interviewerAdapter.js'
import { resumeModify } from '../src/lib/agents/resumeAdapter.js'
import { basicReply } from '../src/lib/agents/basicAdapter.js'
import { routeMessage } from '../src/lib/agents/router.js'

const handoff = (id) => ({ id, kind: 'handoff', role: 'assistant', agentId: 'interviewer', payload: { status: 'pending' } })
const task = { id: 'A', createdAt: 1, messages: [handoff('card-1'), handoff('card-2')], context: { resumeSourceId: 'pdf-1' } }

test('报告按原交接卡回流；增强只更新原报告，不改变其他待办', () => {
  const report = { id: 'coach-practice-1', kind: 'coach-summary', role: 'assistant', agentId: 'coach', payload: { overview: { rounds: 2 } } }
  const first = applyReturn(task, report, 'card-2')
  const again = applyReturn(first, { ...report, payload: { ...report.payload, highlights: [] } }, 'card-2')
  assert.equal(again.messages.length, 3)
  assert.deepEqual(again.messages.slice(0, 2).map((m) => m.payload.status), ['pending', 'returned'])
  assert.equal(task.messages[1].payload.status, 'pending')
  assert.equal(taskProgress(again), '已复盘')
  const hint = applyReturn(task, { id: 'hint', kind: 'context', role: 'system', text: '请添加材料' }, 'card-1')
  assert.equal(hint.messages[0].payload.status, 'pending')
})

test('面试中保存简历后，只有启动它的交接卡改用新版本', () => {
  const prior = {
    ...task,
    context: { ...task.context, resumeFileName: '简历.pdf', resumeInfo: { skills: '旧技能' } },
    messages: task.messages.map((message) => ({ ...message, payload: { ...message.payload, sourceId: 'pdf-1' } })),
  }
  const updated = normalizeTask(applyResumeIntake(prior, { sourceId: 'edited-1', messageId: 'card-2' }, '编辑后的简历'))
  assert.deepEqual(updated.context, { resumeSourceId: 'edited-1', resumeFileName: '编辑后的简历' })
  assert.deepEqual(updated.messages.map((message) => message.payload.sourceId), ['pdf-1', 'edited-1'])
  assert.equal(updated.messages[1].payload.status, 'pending')
  assert.equal(prior.messages[1].payload.sourceId, 'pdf-1')
})

test('重试绑定最后的原请求和简历版本；同名换文件也不能重用旧请求', () => {
  const user = { id: 'ask', kind: 'text', role: 'user', text: '分析简历', payload: { sourceId: 'pdf-1' } }
  const error = { id: 'error', kind: 'router-error', role: 'assistant', payload: { userMessageId: 'ask' } }
  const state = normalizeTask({ ...task, messages: [user, error] })
  assert.equal(retryTurn(state, 'error').id, user.id)
  assert.equal(taskProgress(state), '需要处理')
  assert.equal(retryTurn({ ...state, context: { resumeSourceId: 'pdf-2' } }, 'error'), null)
  assert.equal(retryTurn({ ...state, messages: [...state.messages, handoff('another')] }, 'error'), null)
})

test('出题后附完整面试入口仍为待回答，明确缺材料才显示待补充', () => {
  assert.equal(taskProgress({ messages: [{ kind: 'question' }, handoff('interview')] }), '待回答')
  assert.equal(taskProgress({ messages: [{ kind: 'text', payload: { needsInput: true } }] }), '待补充材料')
  assert.equal(taskProgress(null), '待开始')
})

test('中断请求恢复为可重试的原消息；文件确认和已有结果不重复执行', () => {
  const user = { id: 'request', role: 'user', kind: 'text', text: '提问', status: 'pending', payload: { sourceId: 'pdf-1' } }
  const recovered = interruptedTurn({ ...task, messages: [user] })
  assert.equal(retryTurn(recovered, recovered.messages.at(-1).id).id, 'request')
  assert.equal(interruptedTurn(recovered), recovered)
  assert.equal(interruptedTurn({ ...task, messages: [{ ...user, status: 'done' }] }).messages.length, 1)
})

test('文件同名但版本不同，不能用新简历为旧题追问或提示', async () => {
  const ctx = { args: { questionId: 'q' }, message: '我的回答', resumeSourceId: 'B', task: { messages: [{ id: 'q', kind: 'question', payload: { question: '如何准备？', resumeSourceId: 'A', resumeFileName: '简历.pdf' } }] } }
  for (const exec of [interviewerQuickQuestion, interviewerHint]) {
    const result = await exec(ctx)
    assert.match(result.messages[0].text, /不属于当前版本/)
    assert.equal(result.messages.some((m) => m.kind === 'question'), false)
  }
})

test('新任务的简历修改不可自动选用别的草稿或最近的本机简历', async (t) => {
  const old = globalThis.localStorage
  let reads = 0
  globalThis.localStorage = { getItem: () => { reads++; return null } }
  t.after(() => { globalThis.localStorage = old })
  const result = await resumeModify({ taskScoped: true, task: { context: {}, messages: [] }, message: '修改求职意向', aiSettings: { provider: 'local' } })
  assert.equal(reads, 0)
  assert.equal(result.contextPatch, undefined)
  assert.ok(result.messages.some((m) => m.kind === 'text' && /简历模板/.test(m.text || '')))
})

test('基础识别按普通消息保存并结束请求，不改变已有交接卡或产生虚假报告', async () => {
  const route = await routeMessage({ message: '你好', context: { latestPracticeId: 'other-task' }, aiSettings: { provider: 'local' } })
  const { messages: [reply] } = basicReply({ message: '你好', args: route.args })
  const state = normalizeTask(applyReturn(task, { ...reply, id: 'basic-reply', status: 'done' }, 'card-2'))
  assert.equal(state.messages.at(-1).agentId, 'basic')
  assert.equal(taskProgress(state), '已有回复')
  assert.equal(state.messages[1].payload.status, 'pending')
  assert.ok(!state.messages.some((m) => m.kind === 'coach-summary' || m.kind === 'router-error'))
})
