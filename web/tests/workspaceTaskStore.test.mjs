import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WORKSPACE_TASKS_KEY, WORKSPACE_TASK_LIMIT,
  deleteWorkspaceTask, normalizeTask, readWorkspaceTasks, setActiveTaskId, upsertWorkspaceTask,
} from '../src/lib/agents/taskStore.js'

function memoryStorage({ limit = Infinity } = {}) {
  const values = new Map()
  return {
    get limit() { return limit },
    set limit(value) { limit = value },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) {
      if (value.length > limit) throw new DOMException('mock quota', 'QuotaExceededError')
      values.set(key, value)
    },
  }
}

function task(id, updatedAt, more = {}) {
  return {
    id, title: `任务${id}`, createdAt: 100, updatedAt,
    context: {},
    messages: [{ id: `${id}-m1`, role: 'user', kind: 'text', text: '你好', createdAt: updatedAt }],
    ...more,
  }
}

test('缺失/损坏/版本不符→空且不覆盖原值；存储被禁→unavailable', () => {
  const store = memoryStorage()
  assert.deepEqual(readWorkspaceTasks(store), { tasks: [], activeTaskId: null })
  store.setItem(WORKSPACE_TASKS_KEY, '{broken')
  assert.deepEqual(readWorkspaceTasks(store).tasks, [])
  assert.equal(upsertWorkspaceTask(task('real', 200), store).ok, true)
  const future = JSON.stringify({ version: 99, activeTaskId: null, tasks: [] })
  store.setItem(WORKSPACE_TASKS_KEY, future)
  assert.deepEqual(readWorkspaceTasks(store).tasks, [])
  assert.equal(upsertWorkspaceTask(task('real', 200), store).reason, 'unsupported-version')
  assert.equal(store.getItem(WORKSPACE_TASKS_KEY), future)

  const blocked = { getItem() { throw new DOMException('blocked', 'SecurityError') } }
  assert.deepEqual(readWorkspaceTasks(blocked).tasks, [])
  assert.equal(upsertWorkspaceTask(task('real', 200), blocked).reason, 'unavailable')
  assert.equal(deleteWorkspaceTask('real', blocked).reason, 'unavailable')
  assert.equal(setActiveTaskId('real', blocked).reason, 'unavailable')
})

test('normalize 保留会话模式与附件元数据，非法模式不阻塞加载', () => {
  const normalized = normalizeTask({
    id: 't-mode', title: 'AI 问答', createdAt: 100, updatedAt: 200,
    context: { mode: 'qa', attachments: [{ name: 'jd.pdf', type: 'application/pdf', size: 2048 }, { name: '' }, 'bad'] },
    messages: [],
  })
  assert.equal(normalized.context.mode, 'qa')
  assert.deepEqual(normalized.context.attachments, [{ name: 'jd.pdf', type: 'application/pdf', size: 2048 }])
  assert.equal(normalized.pinned, undefined)
})

test('normalize 截断标题/文本/消息上限，丢弃未知 kind，resumeInfo 仅 8 可编辑字段', () => {
  const long = 'x'.repeat(9000)
  const normalized = normalizeTask({
    id: 't', title: 'T'.repeat(120), createdAt: 100, updatedAt: 200,
    context: { resumeInfo: { name: '林然', intent: '前端', photoData: '私密照片', internalNote: '不保存', education: 'y'.repeat(20000) } },
    messages: [
      { id: 'm2', role: 'assistant', kind: 'unknown-kind', text: '丢弃', createdAt: 100 },
      { id: 'm3', role: 'robot', kind: 'text', text: '非法角色', createdAt: 100 },
      ...Array.from({ length: 250 }, (_, i) => ({ id: `x${i}`, role: 'user', kind: 'text', text: 'hi', createdAt: 100 })),
      { id: 'latest', role: 'user', kind: 'text', text: long, createdAt: 101 },
    ],
  })
  assert.equal(normalized.title.length, 60)
  assert.equal(normalized.messages.length, 200)
  assert.ok(normalized.messages.every((m) => m.kind !== 'unknown-kind' && m.role !== 'robot'))
  assert.equal(normalized.messages[0].id, 'x51')
  assert.equal(normalized.messages.at(-1).id, 'latest')
  assert.equal(normalized.messages.at(-1).text.length, 4000)
  assert.deepEqual(Object.keys(normalized.context.resumeInfo).sort(), ['education', 'intent', 'name'])
  assert.equal(normalized.context.resumeInfo.education.length, 16000)
  assert.equal(normalizeTask({ id: '', createdAt: 1 }), null)
  assert.equal(normalizeTask({ id: 't', createdAt: 'not-a-date' }), null)
})

test('upsert 按 updatedAt 降序、保留 createdAt；delete 幂等并清理 activeTaskId', () => {
  const store = memoryStorage()
  upsertWorkspaceTask(task('same', 100), store)
  upsertWorkspaceTask(task('newer', 300), store)
  const result = upsertWorkspaceTask(task('same', 500, { title: '更新标题' }), store)
  assert.deepEqual(result.tasks.map((t) => t.id), ['same', 'newer'])
  assert.equal(result.tasks[0].createdAt, 100)
  assert.equal(result.tasks[0].title, '更新标题')

  assert.equal(setActiveTaskId('same', store).activeTaskId, 'same')
  assert.equal(readWorkspaceTasks(store).activeTaskId, 'same')
  assert.equal(setActiveTaskId('不存在', store).activeTaskId, null)
  setActiveTaskId('same', store)
  assert.equal(deleteWorkspaceTask('same', store).activeTaskId, null)
  assert.deepEqual(readWorkspaceTasks(store).tasks.map((t) => t.id), ['newer'])
  assert.equal(deleteWorkspaceTask('same', store).ok, true)
})

test('任务数上限；quota 裁剪最旧非活跃任务但保护活跃任务；不可能写入保留上次良好数据', () => {
  const store = memoryStorage()
  for (let i = 0; i <= WORKSPACE_TASK_LIMIT; i += 1) {
    assert.equal(upsertWorkspaceTask(task(`t-${i}`, i + 1), store).ok, true)
  }
  const all = readWorkspaceTasks(store).tasks
  assert.equal(all.length, WORKSPACE_TASK_LIMIT)
  assert.equal(all.at(-1).id, 't-1')

  // 设活跃任务为最旧之一，quota 压力下它不应被裁剪
  setActiveTaskId('t-1', store)
  const previousLength = store.getItem(WORKSPACE_TASKS_KEY).length
  store.limit = previousLength / 2
  const evicted = upsertWorkspaceTask(task('newest', 1000), store)
  assert.equal(evicted.ok, true)
  assert.ok(evicted.tasks.length < WORKSPACE_TASK_LIMIT)
  assert.equal(evicted.tasks[0].id, 'newest')
  assert.ok(evicted.tasks.some((t) => t.id === 't-1'), '活跃任务被错误裁剪')

  const lastGood = store.getItem(WORKSPACE_TASKS_KEY)
  store.limit = 10
  const impossible = upsertWorkspaceTask(task('too-large', 2000), store)
  assert.equal(impossible.ok, false)
  assert.equal(impossible.reason, 'quota')
  assert.equal(store.getItem(WORKSPACE_TASKS_KEY), lastGood)
})
