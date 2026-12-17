import test from 'node:test'
import assert from 'node:assert/strict'
import { resumeTemplate, resumeOptimizeContent, resumeTemplates, resumeHistory } from '../src/lib/agents/resumeAdapter.js'
import { parseResumeIntake, formatResumeIntake } from '../src/lib/resumeAgent.js'
import { parseResumeFields, formatResumeFields, optimizeResumeText, countResumeFields, RESUME_FIELDS_TEMPLATE, numbersIn } from '../src/lib/resumeText.js'
import { routeMessage, resolveAgentSelection } from '../src/lib/agents/router.js'
import { templateDownloadUrl, templateFileName, templatePreviewUrl, templateHtmlUrl } from '../src/lib/templateCatalog.js'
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
  '年龄：23',
  '求职意向：前端工程师',
  '教育背景：示例大学 | 计算机科学 | 本科',
  '专业技能：React，TypeScript，Vite',
  '项目经历：订单系统',
  '负责订单页面重构，首屏加载时间降低 40%',
  '工作或实习经历：示例公司 | 前端实习生\n参与组件库开发，整理 12 个通用组件',
  '自我评价：认真负责',
  '联系方式：13800138000',
].join('\n')

test('简历模板技能：输出 9 项填写模板文字（带快捷输入标记）+ 模板库挑选卡片，不制作简历、不打开独立页面', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeTemplate({ message: '帮我制作一份简历', aiSettings: LOCAL, task: { context: {}, messages: [] } })
  const text = result.messages.find((m) => m.kind === 'text')
  assert.match(text.text, /姓名：/)
  assert.match(text.text, /年龄：/)
  assert.match(text.text, /求职意向：/)
  assert.match(text.text, /教育背景：/)
  assert.match(text.text, /专业技能：/)
  assert.match(text.text, /项目经历：/)
  assert.match(text.text, /工作或实习经历：/)
  assert.match(text.text, /自我评价：/)
  assert.match(text.text, /联系方式：/)
  assert.equal(text.payload.quickFill, true)
  assert.equal(result.messages.some((m) => m.kind === 'handoff'), false)
  const picker = result.messages.find((m) => m.kind === 'resume-templates')
  assert.ok(picker)
  assert.equal(picker.payload.mode, 'pick')
  assert.equal(picker.payload.zipUrl, undefined)
  assert.equal(picker.payload.templates.length, 157)
  assert.equal(picker.payload.total, 157)
  assert.ok(picker.payload.templates.every((item) => item.id && item.name && item.downloadUrl && item.fileName === `${item.id}.docx` && item.previewUrl === templatePreviewUrl(item.id) && item.htmlUrl === templateHtmlUrl(item.id)))
})

test('模板库技能：返回全部可预览挑选的模板与单个 Word 下载地址，不再提供整包下载', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeTemplates({ aiSettings: LOCAL, task: { context: {}, messages: [] } })
  assert.match(result.messages[0].text, /模板库|预览/)
  const picker = result.messages.find((m) => m.kind === 'resume-templates')
  assert.ok(picker)
  assert.equal(picker.payload.mode, 'pick')
  assert.equal(picker.payload.templates.length, 157)
  assert.equal(picker.payload.zipUrl, undefined)
  assert.equal(templateDownloadUrl('单页44'), '/templates/docx/%E5%8D%95%E9%A1%B544.docx')
  assert.equal(templateFileName('单页44'), '单页44.docx')
  assert.equal(templatePreviewUrl('单页44'), '/templates/pdf/%E5%8D%95%E9%A1%B544.pdf')
  assert.equal(templateHtmlUrl('单页44'), '/templates/%E5%8D%95%E9%A1%B544.html')
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview'), false)
})

test('9 项模板解析与优化：只润色表达、保留用户数字，不编造经历', () => {
  for (const label of ['姓名', '年龄', '求职意向', '教育背景', '专业技能', '项目经历', '工作或实习经历', '自我评价', '联系方式']) assert.match(RESUME_FIELDS_TEMPLATE, new RegExp(`^${label}：`, 'm'))
  assert.equal(countResumeFields(parseResumeFields(RESUME_FIELDS_TEMPLATE)), 0)
  const filled = parseResumeFields(FILLED)
  assert.equal(filled.name, '林然')
  assert.equal(filled.intent, '前端工程师')
  assert.equal(filled.projectsRaw, '订单系统\n负责订单页面重构，首屏加载时间降低 40%')
  const optimized = optimizeResumeText(filled)
  assert.equal(optimized.name, '林然')
  assert.equal(optimized.intent, '前端工程师')
  assert.match(optimized.education, /·/)
  assert.match(optimized.skills, /前端开发|其他技能/)
  assert.match(optimized.projectsRaw, /40%/)
  assert.match(optimized.selfEval, /求职方向为前端工程师/)
  assert.deepEqual(numbersIn(formatResumeFields(optimized)), numbersIn(formatResumeFields(filled)))
  const text = formatResumeFields(optimized)
  assert.match(text, /^姓名：林然/m)
  assert.match(text, /^联系方式：13800138000/m)
  assert.equal(countResumeFields(parseResumeFields(text)), 9)
  assert.equal(parseResumeFields(text).age, '23')
  assert.match(optimized.workRaw, /12 个通用组件/)
})

test('简历优化技能：解析用户填写的 9 项模板，只输出优化后的简历文字，不生成预览卡或下载文件', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeOptimizeContent({ message: FILLED, aiSettings: LOCAL, task: { id: 'task-opt', context: {}, messages: [] }, taskScoped: true })
  assert.equal(result.messages.length, 1)
  assert.equal(result.messages[0].kind, 'text')
  assert.match(result.messages[0].text, /已优化你的简历文字/)
  assert.match(result.messages[0].text, /姓名：林然/)
  assert.match(result.messages[0].text, /求职意向：前端工程师/)
  assert.match(result.messages[0].text, /40%/)
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview' || m.kind === 'document'), false)
  assert.equal(result.contextPatch.resumeInfo.name, '林然')
  assert.equal(result.contextPatch.resumeInfo.intent, '前端工程师')
  assert.deepEqual(numbersIn(result.messages[0].text), numbersIn(FILLED))
  const roundTrip = parseResumeIntake(formatResumeFields(result.contextPatch.resumeInfo))
  assert.equal(roundTrip.error, undefined)
  assert.equal(roundTrip.info.intent, '前端工程师')
})

test('简历优化技能远程润色：保留数字与字段，模型新增数字或内容过短时回退本地优化结果', async (t) => {
  useLocalStorage(t, memoryStorage())
  const REMOTE = { provider: 'custom', baseURL: 'https://opt.example/v1', apiKey: 'k', model: 'm' }
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const polished = [
    '姓名：林然', '年龄：23', '求职意向：前端工程师',
    '教育背景：示例大学 · 计算机科学 · 本科', '主修课程：数据结构、计算机网络、操作系统、Web 前端开发',
    '专业技能：前端开发：React、TypeScript、Vite',
    '项目经历：订单系统', '负责订单页面重构，梳理页面结构与组件拆分，首屏加载时间降低 40%，并优化资源加载与渲染流程，提升交互体验与代码可维护性。',
    '工作或实习经历：示例公司 · 前端实习生', '参与组件库开发，整理 12 个通用组件，统一组件接口与命名规范，补充使用说明与示例，提升复用性与协作效率。',
    '自我评价：认真负责，求职方向为前端工程师，具备 React、TypeScript、Vite 等专业技能；关注用户体验与前端工程化实践，习惯用组件化和规范化的方式组织代码，学习能力强，善于沟通协作，能够在反馈中快速迭代并保证交付质量。',
    '联系方式：13800138000',
  ].join('\n')
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: polished } }] }) })
  const good = await resumeOptimizeContent({ message: FILLED, aiSettings: REMOTE, task: { id: 't1', context: {}, messages: [] }, taskScoped: true })
  assert.match(good.messages[0].text, /已由 AI 模型扩写润色/)
  assert.match(good.messages[0].text, /订单系统/)
  assert.deepEqual(numbersIn(good.messages[0].text.split('已优化你的简历文字')[1] || ''), numbersIn(FILLED))
  // 模型编造新数字 → 丢弃远程结果，保留本地优化
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: `${polished}，性能提升 300%` } }] }) })
  const bad = await resumeOptimizeContent({ message: FILLED, aiSettings: REMOTE, task: { id: 't2', context: {}, messages: [] }, taskScoped: true })
  assert.doesNotMatch(bad.messages[0].text, /300%/)
  assert.doesNotMatch(bad.messages[0].text, /已由 AI 模型扩写润色/)
  // 模型只输出很短的旧版结果（未扩写）→ 丢弃，保留本地扩写结果
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '姓名：林然\n年龄：23\n求职意向：前端工程师\n教育背景：示例大学 · 计算机科学 · 本科\n专业技能：前端开发：React、TypeScript、Vite\n项目经历：订单系统\n负责订单页面重构，首屏加载时间降低 40%。\n工作或实习经历：示例公司 · 前端实习生\n参与组件库开发，整理 12 个通用组件。\n自我评价：认真负责。\n联系方式：13800138000' } }] }) })
  const short = await resumeOptimizeContent({ message: FILLED, aiSettings: REMOTE, task: { id: 't3', context: {}, messages: [] }, taskScoped: true })
  assert.doesNotMatch(short.messages[0].text, /已由 AI 模型扩写润色/)
  assert.match(short.messages[0].text, /提升交互体验与代码可维护性/)
})

test('内容过少或写「暂无」时按求职意向扩写补写，保留用户数字且不编造新数字', async (t) => {
  useLocalStorage(t, memoryStorage())
  const sparse = [
    '姓名：黄恺杰', '年龄：18', '求职意向：物联网开发工程师', '教育背景：福州软件职业技术学院',
    '专业技能：软件技术', '项目经历：暂无', '工作或实习经历：暂无', '自我评价：表现良好', '联系方式：188888888',
  ].join('\n')
  const result = await resumeOptimizeContent({ message: sparse, aiSettings: LOCAL, task: { id: 't-sparse', context: {}, messages: [] }, taskScoped: true })
  const text = result.messages[0].text
  assert.match(text, /物联网环境监测系统/)
  assert.match(text, /MQTT/)
  assert.match(text, /嵌入式/)
  assert.match(text, /主修课程：C 语言程序设计/)
  assert.match(text, /福州软件职业技术学院 · 软件技术 · 专科/)
  assert.match(text, /专业基础：软件技术/)
  assert.match(text, /自我评价：表现良好，求职方向为物联网开发工程师/)
  assert.match(text, /补写参考内容/)
  assert.deepEqual(numbersIn(text.split('已优化你的简历文字')[1] || ''), numbersIn(sparse))
  assert.ok(result.contextPatch.resumeInfo.projectsRaw.length > 60)
  assert.ok(result.contextPatch.resumeInfo.workRaw.length > 60)
  assert.ok(result.contextPatch.resumeInfo.skills.split('\n').length >= 4)
  // 重复优化结果稳定
  const again = optimizeResumeText(result.contextPatch.resumeInfo)
  assert.equal(formatResumeFields(again), formatResumeFields(result.contextPatch.resumeInfo))
})

test('学校学历推断：福州软件专业技术学院识别为专科，不误判为本科', () => {
  const optimized = optimizeResumeText(parseResumeFields('姓名：黄恺杰\n年龄：18\n求职意向：物联网开发工程师\n教育背景：福州软件专业技术学院'))
  assert.match(optimized.education, /^福州软件专业技术学院 · .+ · 专科/)
  assert.doesNotMatch(optimized.education, /本科/)
  const branch = optimizeResumeText(parseResumeFields('姓名：甲\n求职意向：软件工程师\n教育背景：某职业技术学院'))
  assert.match(branch.education, /专科/)
  const undergrad = optimizeResumeText(parseResumeFields('姓名：乙\n求职意向：软件工程师\n教育背景：福州大学'))
  assert.match(undergrad.education, /本科/)
})

test('已有但很短的经历描述会被扩写为更充实的句子，不同求职方向补写内容不同', () => {
  const short = optimizeResumeText(parseResumeFields('姓名：甲\n求职意向：前端工程师\n项目经历：校园网站\n负责页面开发\n工作或实习经历：某公司实习\n参与页面修改'))
  assert.ok(short.projectsRaw.length > 40)
  assert.match(short.projectsRaw, /负责页面开发。?，/)
  assert.ok(short.workRaw.length > 40)
  const backend = optimizeResumeText(parseResumeFields('姓名：乙\n求职意向：Java后端开发工程师\n项目经历：暂无\n工作或实习经历：暂无'))
  const design = optimizeResumeText(parseResumeFields('姓名：丙\n求职意向：UI设计师\n项目经历：暂无\n工作或实习经历：暂无'))
  assert.match(backend.projectsRaw, /Spring Boot|接口|数据库/)
  assert.match(design.projectsRaw, /视觉|界面|原型/)
  assert.notEqual(backend.projectsRaw, design.projectsRaw)
  assert.ok(backend.selfEval.length >= 100)
})

test('9 项优化保留用户技能分组前缀，重复优化不叠加「前端开发：前端开发：」', () => {
  const grouped = parseResumeFields('姓名：林然\n专业技能：前端开发：React、TypeScript、Vite\n后端开发：Java、MySQL')
  const once = optimizeResumeText(grouped)
  assert.equal(once.skills, '前端开发：React、TypeScript、Vite\n后端开发：Java、MySQL')
  assert.equal(optimizeResumeText(once).skills, once.skills)
})

test('简历模板技能在收到已填写内容时自动进入优化流程', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeTemplate({ message: FILLED, aiSettings: LOCAL, task: { id: 'task-auto', context: {}, messages: [] }, taskScoped: true })
  assert.match(result.messages[0].text, /已优化你的简历文字/)
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview'), false)
})

test('简历优化技能：无法识别内容时输出 9 项填写模板引导', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await resumeOptimizeContent({ message: '随便写点什么', aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.match(result.messages[0].text, /简历模板|模板填写/)
  assert.match(result.messages[0].text, /姓名：/)
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview'), false)
})

test('我的简历：优先展示当前会话优化后的文字，并附模板库下载入口', async (t) => {
  useLocalStorage(t, memoryStorage())
  const empty = await resumeHistory({ aiSettings: LOCAL, task: { context: {}, messages: [] }, taskScoped: true })
  assert.match(empty.messages[0].text, /简历模板/)
  assert.ok(empty.messages.some((m) => m.kind === 'resume-templates'))
  const filled = await resumeHistory({ aiSettings: LOCAL, task: { context: { resumeInfo: { name: '林然', intent: '前端工程师', skills: 'React' } }, messages: [] } })
  assert.match(filled.messages[0].text, /当前会话的简历文字/)
  assert.match(filled.messages[0].text, /姓名：林然/)
  assert.ok(filled.messages.some((m) => m.kind === 'resume-templates'))
})

test('统一调度：模板库、9 项填写优化、我的简历与模板填写指令路由正确', async (t) => {
  const LOCAL2 = { provider: 'local' }
  const cases = [
    ['简历模板库', 'resume.templates'],
    ['下载简历模板', 'resume.templates'],
    ['帮我制作一份简历', 'resume.generate'],
    ['生成简历模板', 'resume.generate'],
    [FILLED, 'resume.optimize'],
    ['优化我的简历文字', 'resume.optimize'],
    ['我的简历', 'resume.history'],
  ]
  for (const [message, skillId] of cases) {
    const route = await routeMessage({ message, aiSettings: LOCAL2, unified: true, context: {} })
    assert.equal(route.skillId, skillId, message)
  }
  assert.deepEqual(resolveAgentSelection('resume', '简历模板库'), { agentId: 'resume', skillId: 'resume.templates' })
  assert.deepEqual(resolveAgentSelection('resume', '从零制作'), { agentId: 'resume', skillId: 'resume.generate' })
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
