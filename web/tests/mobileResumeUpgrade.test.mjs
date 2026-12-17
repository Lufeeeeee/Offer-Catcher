import test from 'node:test'
import assert from 'node:assert/strict'
import { resumeTemplate, resumeOptimizeContent, resumeTemplates, resumeSelectTemplate, resumeExport, resumeHistory } from '../src/lib/agents/resumeAdapter.js'
import { parseResumeIntake, formatResumeIntake } from '../src/lib/resumeAgent.js'
import { createRecognizer, createNativeSpeechPlayer, mergeSpeechDraft } from '../src/lib/speech.js'

const LOCAL = { provider: 'local' }

function memoryStorage() {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) }
}
function useLocalStorage(t, store) {
  const original = globalThis.localStorage
  globalThis.localStorage = store
  t.after(() => { globalThis.localStorage = original })
}

const FILLED = [
  '姓名：林然',
  '求职意向：前端工程师',
  '教育背景：示例大学 | 计算机科学 | 本科',
  '专业技能：React，TypeScript，Vite',
  '项目经历：订单系统',
  '负责订单页面重构，首屏加载时间降低 40%',
  '自我评价：认真负责',
  '联系方式：13800138000',
].join('\n')

test('简历模板技能：输出填写模板文字与可挑选的模板卡片，不打开独立页面', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeTemplate({ message: '帮我制作一份简历', aiSettings: LOCAL, task: { context: {}, messages: [] } })
  const text = result.messages.find((m) => m.kind === 'text')
  assert.match(text.text, /姓名：/)
  assert.match(text.text, /求职意向：/)
  assert.match(text.text, /项目经历：/)
  assert.equal(result.messages.some((m) => m.kind === 'handoff'), false)
  const picker = result.messages.find((m) => m.kind === 'resume-templates')
  assert.ok(picker)
  assert.ok(picker.payload.templates.length >= 2)
  assert.ok(picker.payload.total >= picker.payload.templates.length)
  assert.ok(picker.payload.templates.every((item) => item.id && item.name && item.colorFamily))
})

test('简历优化技能：解析用户填写的模板文字，本地优化并输出优化后的内容与预览卡，不编造数字', async (t) => {
  useLocalStorage(t, memoryStorage())
  const saved = []
  const ctx = {
    message: FILLED, aiSettings: LOCAL, task: { id: 'task-opt', context: {}, messages: [] }, taskScoped: true,
    saveVersion: (info, meta) => { saved.push({ info, meta }); return { version: 1, id: 'rv-1', previousVersionId: null } },
  }
  const result = await resumeOptimizeContent(ctx)
  const text = result.messages.find((m) => m.kind === 'text')
  assert.match(text.text, /已优化你的简历内容/)
  assert.match(text.text, /姓名：林然/)
  assert.match(text.text, /40%/)
  const preview = result.messages.find((m) => m.kind === 'resume-preview')
  assert.ok(preview)
  assert.equal(preview.payload.version, 1)
  assert.equal(preview.payload.info.name, '林然')
  assert.equal(preview.payload.info.intent, '前端工程师')
  assert.equal(saved.length, 1)
  assert.equal(result.contextPatch.resumeInfo.name, '林然')
  // 只保留用户提供的数字，不新增虚构数字
  const numbers = (formatResumeIntake(result.contextPatch.resumeInfo).match(/\d+/g) || []).sort()
  assert.deepEqual(numbers, ['13800138000', '40'].sort())
  // 优化后的文本仍可被模板解析
  const roundTrip = parseResumeIntake(formatResumeIntake(result.contextPatch.resumeInfo))
  assert.equal(roundTrip.error, undefined)
  assert.equal(roundTrip.info.intent, '前端工程师')
})

test('简历模板技能在收到已填写内容时自动进入优化流程', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeTemplate({ message: FILLED, aiSettings: LOCAL, task: { id: 'task-auto', context: {}, messages: [] }, taskScoped: true })
  assert.ok(result.messages.some((m) => m.kind === 'resume-preview'))
  assert.match(result.messages[0].text, /已优化你的简历内容/)
})

test('简历优化技能：无法识别内容时输出填写模板引导', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeOptimizeContent({ message: '随便写点什么', aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.match(result.messages[0].text, /简历模板|模板填写/)
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview'), false)
})

test('选择简历模板：列出模板、应用指定模板并生成预览，支持模板名称或编号', async (t) => {
  useLocalStorage(t, memoryStorage())
  const list = await resumeTemplates({ aiSettings: LOCAL, task: { context: {}, messages: [] } })
  assert.ok(list.messages.some((m) => m.kind === 'resume-templates'))
  const emptySelect = await resumeSelectTemplate({ args: { templateId: '单页44' }, message: '', aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.match(emptySelect.messages[0].text, /已选择模板/)
  assert.equal(emptySelect.contextPatch.templateId, '单页44')
  const withInfo = await resumeSelectTemplate({
    args: { templateId: '单页44' }, message: '', aiSettings: LOCAL,
    task: { id: 'task-tpl', context: { resumeInfo: { name: '林然', intent: '前端工程师', skills: 'React', projectsRaw: '订单系统\n负责页面重构，首屏加载降低 40%' } }, messages: [] },
    saveVersion: (info, meta) => ({ version: 2, id: 'rv-2', meta }),
  })
  assert.ok(withInfo.messages.some((m) => m.kind === 'resume-preview'))
  assert.equal(withInfo.preferences.templateId, '单页44')
  const byMessage = await resumeSelectTemplate({ args: {}, message: '用单页44模板', aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.equal(byMessage.contextPatch.templateId, '单页44')
  const missing = await resumeSelectTemplate({ args: { templateId: '不存在' }, message: '', aiSettings: LOCAL, task: { context: {}, messages: [] } })
  assert.match(missing.messages[0].text, /没有找到模板/)
})

test('导出与我的简历：无内容时输出模板，有内容时输出下载卡片，历史记录在对话内列出', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const emptyExport = await resumeExport({ aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.match(emptyExport.messages[0].text, /简历模板/)
  const exportResult = await resumeExport({
    aiSettings: LOCAL,
    task: { id: 'task-exp', context: { resumeInfo: { name: '林然', intent: '前端工程师', skills: 'React' } }, messages: [] },
    saveVersion: (info, meta) => ({ version: 1, id: 'rv-1', meta }),
  })
  assert.match(exportResult.messages[0].text, /当前简历内容如下/)
  assert.ok(exportResult.messages.some((m) => m.kind === 'resume-preview'))
  const emptyHistory = await resumeHistory({ aiSettings: LOCAL })
  assert.match(emptyHistory.messages[0].text, /简历模板/)
})

test('原生 Speech 插件：朗读走原生 TTS 事件，识别走原生 ASR 事件', async () => {
  const listeners = new Map()
  const spoken = []
  let stopSpeakingCount = 0
  let startListeningCount = 0
  let stopListeningCount = 0
  const emit = (event, data) => { for (const cb of listeners.get(event) || []) cb(data) }
  const plugin = {
    addListener: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(cb)
      return Promise.resolve({ remove: () => { listeners.set(event, (listeners.get(event) || []).filter((fn) => fn !== cb)) } })
    },
    speak: (options) => { spoken.push(options); return Promise.resolve() },
    stopSpeaking: () => { stopSpeakingCount += 1; return Promise.resolve() },
    startListening: () => { startListeningCount += 1; return Promise.resolve() },
    stopListening: () => { stopListeningCount += 1; return Promise.resolve() },
    cancelListening: () => Promise.resolve(),
  }
  // TTS
  const player = createNativeSpeechPlayer(plugin)
  const activities = []
  const playing = player.play('你好，请做自我介绍', { rate: 1.1, volume: 0.8, onActivity: (state) => activities.push(state) })
  assert.equal(spoken.length, 1)
  assert.equal(spoken[0].text, '你好，请做自我介绍')
  assert.equal(spoken[0].rate, 1.1)
  const id = spoken[0].utteranceId
  emit('speakStart', { utteranceId: id })
  emit('speakDone', { utteranceId: id })
  assert.equal(await playing, 'ended')
  assert.deepEqual(activities, ['starting', 'playing', 'idle'])
  const stopped = player.play('第二题')
  player.stop()
  assert.equal(await stopped, 'stopped')
  assert.equal(stopSpeakingCount, 1)
  assert.equal(await player.play('', {}), 'skipped')
  assert.equal(await player.play('静音', { volume: 0 }), 'skipped')

  // ASR
  let draft = '已有内容'
  const states = []
  const controls = createRecognizer({
    onResult: (finalText, interim) => { draft = mergeSpeechDraft('已有内容', finalText + interim) },
    onEnd: (finalText) => { draft = mergeSpeechDraft('已有内容', finalText) },
    onError: () => {},
    shouldContinue: () => false,
    onActivity: (state) => states.push(state),
  }, null, plugin)
  assert.ok(controls)
  controls.start()
  assert.equal(startListeningCount, 1)
  emit('listening', {})
  emit('speech', {})
  emit('partialResult', { text: '我负责' })
  assert.equal(draft, '已有内容\n我负责')
  emit('finalResult', { text: '我负责页面重构' })
  controls.stop()
  assert.equal(stopListeningCount, 1)
  emit('end', {})
  assert.equal(draft, '已有内容\n我负责页面重构')
  assert.ok(states.includes('connecting'))
  assert.ok(states.includes('listening'))
  assert.ok(states.includes('speech'))
})

test('原生 Speech 插件：无浏览器识别实现时 createRecognizer 返回原生识别器，权限错误映射到提示文案', async () => {
  const listeners = new Map()
  const emit = (event, data) => { for (const cb of listeners.get(event) || []) cb(data) }
  const plugin = {
    addListener: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(cb)
      return Promise.resolve({ remove: () => {} })
    },
    startListening: () => Promise.resolve(),
    stopListening: () => Promise.resolve(),
    cancelListening: () => Promise.resolve(),
    speak: () => Promise.resolve(),
  }
  const errors = []
  const controls = createRecognizer({ onError: (code) => errors.push(code), onEnd: () => {}, onResult: () => {} }, null, plugin)
  controls.start()
  emit('error', { code: 'not-allowed' })
  assert.deepEqual(errors, ['not-allowed'])
})

test('键盘跟随：容器高度变量与键盘偏移样式已在样式中声明', async () => {
  const { readFile } = await import('node:fs/promises')
  const css = await readFile(new URL('../src/components/workspace/workspace.css', import.meta.url), 'utf8')
  assert.match(css, /var\(--oc-visible-height, 100dvh\)/)
  assert.match(css, /var\(--oc-keyboard-offset/)
  assert.match(css, /\.desk\.oc-keyboard-open \.desk-composer-pad/)
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /interactive-widget=resizes-content/)
  const hook = await readFile(new URL('../src/hooks/useKeyboardViewport.js', import.meta.url), 'utf8')
  assert.match(hook, /visualViewport/)
  assert.match(hook, /--oc-visible-height/)
  assert.match(hook, /oc-keyboard-open/)
  assert.match(hook, /scrollIntoView/)
})
