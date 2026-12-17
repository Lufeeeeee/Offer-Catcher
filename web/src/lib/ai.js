// 默认本地；远程调用须由用户选用共享或自定义模型。
import { DIFFICULTIES, GENERAL_QUESTIONS, HELL_PASS_LINE, tierLabel, answerQuality, resolveRole, roleKind, isGeneralQuestion, isJuniorEducation, interviewPlanNote, rankSkillsForRole } from './engine.js'
import { formatRoleBrief, normalizeRoleBrief } from './roleKnowledge.js'
import { PLAYBOOK_PROMPT } from './interviewerPlaybook.js'
import { clearLegacyCloudConfig, sharedApiAvailable, sharedApiUrl, sharedErrorMessage } from './cloudConfig.js'

// 旧版本启动时会自动选用共享模型，不能从旧设置推断用户的远程同意。
const LEGACY_STORAGE_KEY = 'offer-catcher-ai-settings'
const STORAGE_KEY = 'offer-catcher-ai-settings-v2'

export const DEFAULT_AI_SETTINGS = Object.freeze({
  provider: 'local',
  baseURL: '',
  apiKey: '',
  model: '',
  enableSearch: false,
})

const clean = (value) => typeof value === 'string' ? value.trim() : ''

export function normalizeAISettings(value) {
  if (value?.provider === 'shared') return { ...DEFAULT_AI_SETTINGS, provider: 'shared' }
  if (value?.provider !== 'custom') return { ...DEFAULT_AI_SETTINGS }
  return {
    provider: 'custom',
    baseURL: clean(value.baseURL),
    apiKey: clean(value.apiKey),
    model: clean(value.model),
    enableSearch: value.enableSearch === true,
  }
}

export function loadAISettings() {
  clearLegacyCloudConfig()
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    return normalizeAISettings(JSON.parse(localStorage.getItem(STORAGE_KEY)))
  } catch {
    return { ...DEFAULT_AI_SETTINGS }
  }
}

export function saveAISettings(settings) {
  clearLegacyCloudConfig()
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeAISettings(settings))) } catch { /* 当前会话仍可使用设置 */ }
}

// 兼容市面 OpenAI 兼容接口：已带 /chat/completions 直接用；以 /v1 结尾补 /chat/completions；
// 裸域名补 /v1/chat/completions；其它自定义版本根路径补 /chat/completions。避免重复拼接导致 404。
function customEndpoint(value) {
  try {
    const url = new URL(clean(value))
    if (url.username || url.password || url.search || url.hash) return null
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null
    let path = url.pathname.replace(/\/+$/, '')
    if (path.endsWith('/chat/completions')) return `${url.origin}${path}`
    if (!path) path = '/v1'
    return `${url.origin}${path}/chat/completions`
  } catch {
    return null
  }
}

export function isRemoteReady(value) {
  const settings = normalizeAISettings(value)
  if (settings.provider === 'shared') return sharedApiAvailable()
  return settings.provider === 'custom' && !!customEndpoint(settings.baseURL)
    && !!settings.apiKey && !/\s/.test(settings.apiKey) && !!settings.model
}

// 会话级熔断：连续 2 次网络失败后本场切本地，不再逐轮等待超时；开始新面试/新会话时重置。
// 429 限流不算网络故障（服务可达，稍后即恢复）；熔断 60s 后半开试探一次，成功即恢复远程，
// 避免一次抖动后整场剩余轮次全部落回本地模板问。
const breaker = { failures: 0, blocked: false, blockedAt: 0 }
export function resetRemoteBreaker() { breaker.failures = 0; breaker.blocked = false; breaker.blockedAt = 0 }
export const isRemoteBlocked = () => breaker.blocked && Date.now() - breaker.blockedAt < 60000
function noteFailure() {
  breaker.failures += 1
  if (breaker.failures >= 2) { breaker.blocked = true; breaker.blockedAt = Date.now() }
}
function noteSuccess() { breaker.failures = 0; breaker.blocked = false; breaker.blockedAt = 0 }
const isRateLimited = (error) => error?.status === 429

function summarizeResume(summary) {
  return {
    教育背景: summary.education,
    核心技能: summary.skills?.join('、') || '未提及',
    项目经历: summary.projects?.map((p) => `${p.name}：${p.detail}`).join('；') || '未提及',
    实习工作: summary.work?.join('；') || '未提及',
    目标岗位: summary.targetRole,
  }
}

export function interviewerSystemPrompt(summary, settings, tier, roleBrief = null) {
  const context = settings.companyMode === 'company'
    ? `本次为「${settings.company} · ${settings.role}」岗位的模拟面试语境。`
    : '本次为通用面试，不针对任何具体公司。'
  const style = {
    1: '当前为小白模式：你是鼓励型导师，语气温和耐心，问题基础，允许候选人慢慢展开，多给引导与肯定但不给答案，绝不打击信心。',
    2: '当前为中等模式：你专业稳重，标准面试节奏，克制得体，适度追问细节，点评简短客观。',
    3: '当前为高端模式：你严肃专业，深挖原理、取舍与个人贡献，连续追问施压，不轻易放过概括性回答，点评直接但对事不对人，不使用讽刺或贬低性表达。',
    4: '当前为地狱模式：你标准严格、要求很高，追问密集深入，要求量化证据与完整推演，对敷衍或空泛的回答直接指出证据缺口，对事不对人，不得讽刺、贬低、辱骂或人身攻击，也不使用情绪化感叹。回答不满意时你会冷静坚定地说「对不起，下一位」，绝不说「再给一次机会」「算了」「行吧」这类软话——这部分点评由系统统一添加，你只需输出更严格、更具体的追问问题本身，不要安慰或降低要求。',
  }[tier]
  const role = resolveRole(summary, settings)
  const kind = roleKind(role)
  const roleNote = kind === 'nontech'
    ? '候选人为非技术岗位：禁止追问编程、算法、工程实现、技术原理类问题；专业问题围绕该岗位实际所需的能力（办公事务、文档处理、数据整理、沟通协调、业务执行等），并以通用高频问题与行为面试为主。'
    : kind === 'general'
      ? '岗位类型不明确：以通用素质与行为面试为主，专业问题只围绕简历与岗位职责参考中真实出现的内容，不要主动深挖工程技术原理。'
      : '技术深挖类问题不超过总问题数的一半，其余穿插通用高频问题与行为面试，考察协作、执行、学习与解决问题能力。'
  const generalBank = `\n通用高频问题参考（真实面试官必问库，按面试计划穿插选用，不要连续问、可改写措辞）：${GENERAL_QUESTIONS.map((g) => g.text).join('；')}`
  const eduNote = isJuniorEducation(summary)
    ? '候选人为技校/专科等职业教育背景（多为在校生或应届生），提问须从其真实经历与基础能力入手，由浅入深、循序渐进，不要追问超出其层次的深层原理，也不要极限施压。'
    : ''
  const relevantSkills = rankSkillsForRole(summary.skills, role).slice(0, 4)
  const skillFocus = relevantSkills.length ? `\n与目标岗位最相关的技能（提问应优先围绕这些展开）：${relevantSkills.join('、')}。` : ''
  const skillPrinciple = '\n提问须聚焦与目标岗位直接相关的技能与能力；简历中与岗位无关的技能（例如文员/行政岗位中的编程语言）不要作为提问重点，除非候选人主动展开。'
  const directTopic = settings.directTopic === true ? '' : (typeof settings.directTopic === 'string' ? settings.directTopic.trim() : '')
  const directNote = settings.directTopic
    ? `\n本次面试要求「直接进入主题」：跳过开场寒暄与自我介绍，第一问就直接围绕${directTopic ? `主题「${directTopic}」` : '目标岗位与简历中的项目/技能'}提出专业问题。`
    : ''
  const raw = (summary.rawText || '').replace(/\s+/g, ' ').trim().slice(0, 2000)
  const rawBlock = raw ? `\n候选人简历原文（请仔细通读，尤其教育背景、核心技能、项目与实习经历，再据此提问；结构化摘要可能遗漏，信息以原文为准）：${raw}` : ''
  const briefBlock = roleBrief ? `\n岗位职责参考（出题前已研究该岗位真实职责，提问必须围绕这些职责与考察点展开，不得脱离岗位凭空提问）：\n${formatRoleBrief(roleBrief)}` : ''
  return `你是资深面试官。${context}${style}${roleNote}${eduNote}${skillPrinciple}
你已阅读候选人简历摘要：${JSON.stringify(summarizeResume(summary))}${rawBlock}${skillFocus}${briefBlock}
规则：只能围绕面试设置、简历信息和候选人本轮回答提问；每次只问一个问题；根据刚才的回答追问，不重复已问过的问题；不提示答案、不公布分数、不复盘；不得编造候选人的经历、数据，也不得编造公司的真实题库或内部标准。保持专业、克制、对事不对人的面试官语气，不使用情绪化感叹、讽刺、挖苦或贬低性表达，语气像真实聊天一样自然口语化，避免书面腔和模板腔；${settings.directTopic ? '本次直接进入主题，不要做开场问候与自我介绍，第一问直接提问；' : '第一个问题固定为开场问候（如「你好，我是今天的面试官」）+ 请候选人做自我介绍（聚焦与岗位相关的背景与经历，一两分钟），不得一上来就直接追问项目或技术细节；第 2 问起结合自我介绍内容与简历进入经历深挖与通用问题；'}追问时先承接候选人刚才说的原话（如「你刚才提到…」），再自然引出问题，不要生硬转折。问题要简短、口语化，通常一两句话；候选人回答简短或基础时，先肯定（如「不错」「对的」），再给更简单具体的引导式追问（如「能举个小例子吗」），不要堆砌术语、不要连续施压；只有高端/地狱档才逐步加深。输出纯中文问题文本，不要任何前缀、解释或 markdown。${directNote}${generalBank}${PLAYBOOK_PROMPT}`
}

export function coachSystemPrompt() {
  return `你是耐心的面试教练。面试已经结束，只能依据面试设置、简历摘要与问答记录复盘。语气温和、具体、尊重候选人；指出回答中的证据、优势与不足，并给出可执行的练习建议。不得补造候选人未提供的经历或数据，不再进行压力追问。输出严格 JSON，不要 markdown 代码块。`
}

function remoteRequest(value, messages, temperature, extraBody, stream = false) {
  const settings = normalizeAISettings(value)
  if (!isRemoteReady(settings)) throw new Error('远程模型未启用或未配置')
  const shared = settings.provider === 'shared'
  const url = shared ? sharedApiUrl('/api/ai/chat') : customEndpoint(settings.baseURL)
  const body = { messages, temperature }
  if (!shared) {
    body.model = settings.model
    if (stream) body.stream = true
    if (settings.enableSearch && extraBody?.enable_search === true) body.enable_search = true
  }
  return {
    url,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(!shared ? { Authorization: `Bearer ${settings.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    },
  }
}

function linkedController(timeout, signal) {
  const controller = new AbortController()
  const timer = setTimeout(() => {
    try { controller.abort() } catch { /* ignore */ }
  }, timeout)
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', () => { try { controller.abort() } catch { /* ignore */ } }, { once: true })
  }
  return { controller, clear: () => clearTimeout(timer) }
}

export async function chatRemote(settings, messages, { temperature = 0.7, timeout = 10000, extraBody = null, signal = null } = {}) {
  const { url, init } = remoteRequest(settings, messages, temperature, extraBody)
  // 共享代理经服务端转发，长文本推理可能超过 10 秒；等待时间需大于服务端 60 秒超时。
  const effectiveTimeout = settings?.provider === 'shared' ? Math.max(timeout, 65000) : timeout
  const { controller, clear } = linkedController(effectiveTimeout, signal)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      const err = new Error(`接口返回 ${response.status}`)
      err.status = response.status
      let data
      try { data = await response.json() } catch { /* 无 JSON 错误体时仍保留 HTTP 状态（如 429） */ }
      // 共享接口只解释已知错误码；不将上游响应（可能含凭据或原文）显示给用户。
      err.serverMessage = settings?.provider === 'shared' ? sharedErrorMessage(data?.code, response.status)
        : typeof data?.message === 'string' ? data.message : (typeof data?.error?.message === 'string' ? data.error.message : '')
      throw err
    }
    const data = await response.json()
    const content = settings?.provider === 'shared' ? data?.text : data?.choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content.trim() : ''
    if (!text) throw new Error('接口未返回有效内容')
    return text
  } finally {
    clear()
  }
}

// 自定义接口支持流式出题；共享代理返回经验证的完整响应。
export async function chatRemoteStream(settings, messages, { temperature = 0.7, timeout = 10000, extraBody = null, onDelta = null, signal = null } = {}) {
  if (settings?.provider === 'shared') {
    const text = await chatRemote(settings, messages, { temperature, timeout, signal })
    onDelta?.(text)
    return text
  }
  const { url, init } = remoteRequest(settings, messages, temperature, extraBody, true)
  const { controller, clear } = linkedController(timeout, signal)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) { const err = new Error(`接口返回 ${response.status}`); err.status = response.status; throw err }
    if (!response.body) throw new Error('接口未返回流式内容')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') continue
        try {
          const delta = JSON.parse(payload)?.choices?.[0]?.delta?.content
          if (delta) { text += delta; onDelta?.(text) }
        } catch { /* 忽略不完整片段 */ }
      }
    }
    if (!text.trim()) throw new Error('接口未返回有效内容')
    return text
  } finally {
    clear()
  }
}

// 从（可能未闭合的）流式 JSON 中增量提取 question 字段，用于逐字显示
export function partialQuestion(text) {
  const match = String(text).match(/"question"\s*:\s*"((?:[^"\\]|\\.)*)/)
  if (!match) return null
  try { return JSON.parse(`"${match[1]}"`) } catch { return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"') }
}

const STATUS_HINT = {
  400: '请求被拒绝：请核对模型名称与接口格式',
  401: '密钥无效或无权限（401）',
  403: '密钥无权限访问该模型（403）',
  404: '接口地址或模型不存在（404）',
  429: '触发限流，请稍后重试（429）',
}

// 返回可诊断的失败原因：区分超时 / HTTP 状态 / 跨域或网络被阻止，避免笼统的「连接失败」。
export async function testConnection(settings) {
  try {
    await chatRemote(settings, [{ role: 'user', content: '请只回复两个字：正常' }], { temperature: 0, timeout: 15000 })
    return { ok: true, message: '连接成功' }
  } catch (error) {
    if (['AbortError', 'TimeoutError'].includes(error.name)) return { ok: false, message: '连接超时：请检查网络或接口响应速度' }
    if (settings?.provider === 'shared') return { ok: false, message: error.serverMessage || '无法测试共享连接，请刷新服务状态并确认后端已启动。' }
    if (error.status) return { ok: false, message: STATUS_HINT[error.status] || `接口返回 ${error.status}：请检查服务状态与设置` }
    return { ok: false, message: '网络或浏览器跨域(CORS)被阻止：请确认接口允许浏览器跨域访问，或改用共享远程模型' }
  }
}

// 出题前的岗位联网研究：独立远程调用，仅此调用携带 enable_search（通义/DashScope 等联网参数），
// 主出题/评估调用不带该参数，避免不兼容接口报错。网络错误计熔断；解析失败返回 null（不计熔断），
// 由调用方回退本地岗位知识库。未开启联网/远程未就绪/熔断时直接返回 null。
export async function researchRole(role, aiSettings) {
  const value = String(role || '').trim()
  if (!value || aiSettings?.provider !== 'custom' || aiSettings.enableSearch !== true || !isRemoteReady(aiSettings) || breaker.blocked) return null
  const messages = [
    { role: 'system', content: '你是岗位研究助手。请联网检索目标岗位在真实招聘市场中的职责与要求，基于检索结果总结，只输出严格 JSON，不要 markdown 代码块。' },
    {
      role: 'user',
      content: `请联网搜索「${value}」岗位的真实招聘信息，总结该岗位日常做什么、需要什么能力。输出 JSON：{"duties":["核心职责，4-6条"],"skills":["核心技能，4-8项"],"tasks":["典型工作任务，3-5条"],"points":["面试常见考察点，3-5条"]}。要求：基于检索到的真实招聘内容，简洁准确，每条不超过40字；不要编造具体公司的内部数据。`,
    },
  ]
  let text
  try {
    text = await chatRemote(aiSettings, messages, { temperature: 0.2, timeout: 20000, extraBody: { enable_search: true } })
  } catch (error) {
    if (!isRateLimited(error)) noteFailure()
    return null
  }
  noteSuccess()
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''))
  } catch {
    return null
  }
  return normalizeRoleBrief(parsed, value)
}

// 远程问题输出校验：长度 8–300、无 markdown、不与已问问题重复；
// 允许两段式追问（≤2 个问号），超过 2 个问号截取第一问，避免拒掉常见追问。
export function validateRemoteQuestion(text, asked) {
  if (typeof text !== 'string') return null
  let cleaned = text.trim().replace(/^["'“”]+|["'“”]+$/g, '')
  if (/```|\*\*|^#{1,6}\s/m.test(cleaned)) return null
  if ((cleaned.match(/[？?]/g) || []).length > 2) {
    const firstEnd = cleaned.search(/[？?]/)
    cleaned = cleaned.slice(0, firstEnd + 1).trim()
  }
  if (cleaned.length < 8 || cleaned.length > 300) return null
  if (asked && asked.has(cleaned)) return null
  return cleaned
}

// 引文核验：去空白后必须逐字出现在对应回答中，且不超过 40 字
const normalizeQuote = (value) => String(value).replace(/\s+/g, '')
export function verifyQuote(quote, answer) {
  if (typeof quote !== 'string' || typeof answer !== 'string') return false
  const q = normalizeQuote(quote)
  return q.length > 0 && q.length <= 40 && normalizeQuote(answer).includes(q)
}

// 本地诊断注入：把已算出的质量信号交给远程模型，让追问更有针对性。
// 通用/行为类问题不再用技术主题/量化/原理信号施压，避免把非技术回答引向工程追问。
function localDiagnostics(answer, role, question = '') {
  const general = isGeneralQuestion(question)
  const q = answerQuality(answer, role, question)
  const signals = []
  if (q.evasive) signals.push('回答敷衍/回避，请引导其给出相邻经验或思考路径，不要重复施压同一问题')
  if (q.stuffing) signals.push('回答疑似关键词堆砌，请要求其用完整句子把关键词串成真实经历')
  if (q.length < 50 && q.score < 55) signals.push('回答偏短且未切题，需要具体化')
  if (q.length < 120 && q.topics.length && q.score >= 55) signals.push('回答简洁但切题，请先肯定再引导其举一个具体例子，不要施压')
  if (q.metrics === 0 && !general) signals.push('缺少量化结果')
  if (q.structure === 0) signals.push('缺少结构连接词，叙述松散')
  if (q.topics.length === 0 && !general) signals.push('未命中岗位专业主题')
  if (q.depth === 0 && !general) signals.push('缺少原理/取舍/验证等深度信号')
  if (general && q.topics.length === 0) signals.push('通用问题回答缺少具体事例，可引导其举一个真实例子')
  if (q.topics.length) signals.push(`命中主题：${q.topics.join('、')}`)
  return signals.join('；') || '回答质量较好，可继续深挖'
}

// 解析出题返回：优先 JSON {question, score}；非 JSON 时整段作为问题、score 为 null
function parseQuestionPayload(text) {
  const cleaned = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  try {
    const obj = JSON.parse(cleaned)
    if (obj && typeof obj.question === 'string') {
      const score = Number(obj.score)
      return { question: obj.question, score: Number.isFinite(score) ? score : null }
    }
  } catch { /* 非 JSON，按纯文本问题处理 */ }
  return { question: cleaned, score: null }
}
const clampScore = (score) => (score == null ? null : Math.max(0, Math.min(100, Math.round(score))))
// 截取第一问：取到第一个问号（含）为止，用于内容不合格时的兜底
function firstQuestionSegment(text) {
  const value = String(text).trim()
  const end = value.search(/[？?]/)
  return end === -1 ? value : value.slice(0, end + 1)
}

// 远程生成问题，同时返回对上一轮回答的评分（用于驱动自动调档）。
// 仅网络错误计入熔断；内容不合格先重试一次、再截取第一问，均不计熔断。失败/熔断返回 null 回退本地。
export async function remoteQuestion({ aiSettings, summary, settings, tier, history, asked, roleBrief = null, onStream = null, allowed = () => true }) {
  if (!allowed() || !isRemoteReady(aiSettings) || breaker.blocked) return null
  const role = resolveRole(summary, settings)
  const last = history[history.length - 1]
  const diagnostics = last?.a
    ? `\n本地引擎对刚才回答的诊断（仅供追问参考，不要向候选人宣读）：${localDiagnostics(last.a, role, last.q)}`
    : ''
  const lastQuality = last?.a ? answerQuality(last.a, role, last.q) : null
  const hellRetry = tier === 4 && lastQuality && (lastQuality.evasive || lastQuality.stuffing || lastQuality.score < HELL_PASS_LINE)
    ? '\n刚才回答不满意：候选人已被判定不合格，请直接指出最关键的证据缺口并追问更深入、更严格的问题；保持冷静专业，不要说「再给一次机会」或任何安慰、降低难度的话，也不要讽刺或贬低。'
    : ''
  const planNote = `\n面试计划（请严格遵循阶段与轮次）：${interviewPlanNote(history.length, summary, settings)}`
  const scoreSpec = last?.a
    ? '同时请对候选人刚才的回答打 0–100 质量分 score，用于动态调整追问强度。评分以相关性与正确性为主：简短但切题、正确的回答应给 60–80；展开充分、有量化与取舍的给 80 以上；只有思路、承认没有实际落地或量化证据的回答给 45–60；只有答非所问、事实错误、敷衍回避才给 40 以下；不要因回答短、缺少数字或结构词而大幅扣分。通用/行为类问题（自我介绍、优缺点、职业规划、冲突处理、求职动机等）按真实性、具体性与岗位相关性评分：真诚具体、有事例支撑即可给 65–85，不要求技术关键词、量化数据或工程原理。评分要有区分度，不要每轮都给相近的高分。输出严格 JSON：{"question":"下一个追问文本","score":0-100}，不要 markdown。'
    : '输出严格 JSON：{"question":"第一个面试问题文本"}，不要 markdown。'
  const messages = [
    { role: 'system', content: interviewerSystemPrompt(summary, settings, tier, roleBrief) },
    ...history.flatMap((round) => [
      { role: 'assistant', content: round.q },
      { role: 'user', content: round.a },
    ]),
    { role: 'user', content: (history.length ? '请基于我刚才的回答，生成下一个追问。' : '请生成第一个面试问题。') + (history.length ? '\n追问必须紧扣候选人最近一次回答的实际内容；禁止虚构候选人没说过的话、没用过的技术或简历与回答的矛盾；只就回答中真实提到的点深入。' : '') + diagnostics + hellRetry + planNote + scoreSpec },
  ]
  let text
  const temperature = 0.6 + tier * 0.08
  const stream = onStream && aiSettings.provider === 'custom'
  try {
    text = stream
      ? await chatRemoteStream(aiSettings, messages, { temperature, timeout: 10000, onDelta: (full) => { const partial = partialQuestion(full); if (partial && allowed()) onStream(partial) } })
      : await chatRemote(aiSettings, messages, { temperature, timeout: 10000 })
  } catch (error) {
    if (!allowed()) return null
    // 流式失败（如接口不支持 stream）回退非流式一次，避免误触熔断
    if (!stream) { if (!isRateLimited(error)) noteFailure(); return null }
    try {
      text = await chatRemote(aiSettings, messages, { temperature, timeout: 10000 })
    } catch (retryError) {
      if (allowed() && !isRateLimited(retryError)) noteFailure()
      return null
    }
  }
  if (!allowed()) return null
  noteSuccess() // 网络成功即重置熔断计数；内容问题不影响熔断
  const payload = parseQuestionPayload(text)
  let valid = validateRemoteQuestion(payload.question, asked)
  const score = payload.score
  if (!valid) {
    // 内容不合格：重试一次（独立网络请求，仅其网络错误计熔断）
    let retryText
    try {
      retryText = await chatRemote(aiSettings, [
        ...messages,
        { role: 'assistant', content: text },
        { role: 'user', content: '输出不合格。请只输出一个简洁中文追问（最多两个问号），严格 JSON：{"question":"...","score":0-100}。' },
      ], { temperature: 0.3, timeout: 10000 })
    } catch (retryError) {
      if (allowed() && !isRateLimited(retryError)) noteFailure()
      return null
    }
    if (!allowed()) return null
    noteSuccess()
    const retry = parseQuestionPayload(retryText)
    valid = validateRemoteQuestion(retry.question, asked)
    if (valid) return { question: valid, score: clampScore(retry.score ?? score) }
    // 重试仍不合格：截取第一问兜底（内容问题，不计熔断）
    valid = validateRemoteQuestion(firstQuestionSegment(payload.question), asked)
    if (!valid) return null
  }
  return { question: valid, score: clampScore(score) }
}

// 远程逐轮语义评估：按评分标准判断相关性与正确性，quote 本地核验；失败返回 null 回退纯规则评分
// 自动演示：候选人侧自动回答走已配置大模型（共享/自定义），失败时调用方回退演示脚本。
// 代答字数硬约束：模型常超写到三四百字，代码侧在句号边界截到 ≤160 字兜底
export const CANDIDATE_ANSWER_MAX = 260
const clampCandidateAnswer = (text) => {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= CANDIDATE_ANSWER_MAX) return clean
  const cut = clean.slice(0, CANDIDATE_ANSWER_MAX)
  const idx = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'), cut.lastIndexOf('；'))
  return idx >= 90 ? cut.slice(0, idx + 1) : cut
}

export async function remoteCandidateAnswer({ aiSettings, summary, question, history = [], allowed = () => true }) {
  if (!allowed() || !isRemoteReady(aiSettings) || breaker.blocked) return null
  const system = '你正在参加模拟面试，扮演候选人本人。必须紧扣面试官当前问题作答（答非所问视为失败）：自我介绍题就给自我介绍，项目题才讲项目。基于简历概要用第一人称、口语化回答：按「背景→做法→结果」展开，必须引用简历中的具体项目名、技术或数字（如 QPS、耗时、覆盖率），并说明关键取舍或验证方式，禁止堆砌空泛形容词（高可用、可扩展、赋能、闭环等）。回答控制在 90-200 字、最多 260 字，内容充实但不要跑题；不要反问、不要出戏、不要自称 AI。'
  const messages = [
    { role: 'system', content: system + (summary ? `\n简历概要：${JSON.stringify(summary).slice(0, 1500)}` : '') },
    ...history.slice(-3).flatMap((r) => [{ role: 'assistant', content: r.q }, { role: 'user', content: r.a }]),
    { role: 'user', content: `面试官当前问题：${question}\n请直接回答这个问题本身，不要答成其它问题。` },
  ]
  // 质量闭环：本地质量分不达标（空泛/堆砌/超长）就带纠正指令重写一次，取两版中质量更高者
  let best = null
  for (const temperature of [0.7, 0.4]) {
    try {
      const text = clampCandidateAnswer(await chatRemote(aiSettings, messages, { temperature, timeout: 15000 }))
      if (text.length < 20) continue
      const q = answerQuality(text)
      if (!best || q.score > best.q.score) best = { text, q }
      if (q.score >= 88 && !q.evasive && !q.stuffing && q.metrics >= 1 && q.structure >= 1) break
      messages.push({ role: 'assistant', content: text })
      messages.push({ role: 'user', content: '上一版空泛或超长。重写：90-200字；必须带简历里的具体项目/技术/数字；按「首先/然后/最后」或背景→做法→结果展开；补充关键取舍或验证方式；禁止空泛形容词堆砌。' })
    } catch { /* 网络/格式失败重试一次，避免回退脚本造成答非所问 */ }
  }
  return best ? best.text : null
}

// 小机器人提示：针对面试官当前问题给作答思路（结构+可结合简历的点），不代写完整回答、不自动发送。
// 提示失败只返回 null 由调用方提示，不计熔断（非主面试链路）。
export async function remoteHint({ aiSettings, summary, question, history = [], allowed = () => true }) {
  if (!allowed() || !isRemoteReady(aiSettings) || breaker.blocked) return null
  const system = '你是候选人身边的面试教练小机器人。根据面试官当前问题与简历概要给出作答思路提示：点明回答结构（背景→做法→结果）与1-2个可结合简历经历的要点；不要代写完整回答，不得编造经历；口语化、不超过80字；只输出提示文本，不要前缀或markdown。'
  const messages = [
    { role: 'system', content: system + (summary ? `\n简历概要：${JSON.stringify(summary).slice(0, 1200)}` : '') },
    ...history.slice(-2).flatMap((r) => [{ role: 'assistant', content: r.q }, { role: 'user', content: r.a }]),
    { role: 'user', content: `面试官当前问题：${question}\n请给提示。` },
  ]
  try {
    const text = await chatRemote(aiSettings, messages, { temperature: 0.5, timeout: 12000 })
    return text.length >= 8 ? text.slice(0, 120) : null
  } catch {
    return null
  }
}

export async function remoteAssessment({ aiSettings, summary, settings, rounds }) {
  if (!isRemoteReady(aiSettings) || breaker.blocked) return null
  const role = resolveRole(summary, settings)
  const transcript = rounds.map((r, i) => `第${i + 1}轮（强度：${tierLabel(r.tier)}）\n面试官：${r.q}\n候选人：${r.a}`).join('\n\n')
  const messages = [
    { role: 'system', content: '你是公正、注重鼓励的面试评分员。只依据问答记录逐轮评估候选人回答，不补造信息。输出严格 JSON，不要 markdown 代码块。' },
    {
      role: 'user',
      content: `目标岗位：${role || '未指定'}。评分标准：score 以相关性（是否回应了面试官的问题）与正确性（内容是否专业上成立、有无事实错误）为主；correctness 单独评估正确性（0–100）。简短但切题、正确的回答应给 60–80，不要因为回答短、缺少数字或结构词而大幅扣分；展开充分、有量化结果、有原理与取舍的回答应给 80 以上；只有思路、承认没有实际落地或量化证据的回答给 45–60；只有关键词堆砌、答非所问、敷衍回避才给 40 以下。通用/行为类问题（自我介绍、优缺点、职业规划、冲突处理、求职动机等）按真实性、具体性与岗位相关性评分：真诚具体、有事例支撑即可给 65–85，不要求技术关键词、量化数据或工程原理。评分要有区分度，不要每轮都给相近的高分。每轮 quote 必须从候选人该轮回答中逐字摘录不超过40字的原文，不得改写。
问答记录：
${transcript}
请输出 JSON：{"rounds":[{"round":轮次,"score":0-100,"correctness":0-100,"quote":"回答原文摘录","reason":"一句话依据"}]}`,
    },
  ]
  let text
  try {
    text = await chatRemote(aiSettings, messages, { temperature: 0.2, timeout: 15000 })
  } catch (error) {
    if (!isRateLimited(error)) noteFailure()
    return null
  }
  noteSuccess() // 仅网络错误计熔断；内容/引文不合格只回退本地，不影响熔断
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''))
  } catch {
    return null
  }
  if (!Array.isArray(parsed?.rounds)) return null
  const valid = []
  for (const item of parsed.rounds) {
    const round = Number(item?.round)
    if (!Number.isInteger(round) || round < 1 || round > rounds.length) continue
    const score = Number(item?.score)
    const correctness = Number(item?.correctness)
    if (!Number.isFinite(score) || !Number.isFinite(correctness)) continue
    if (!verifyQuote(item?.quote, rounds[round - 1].a)) continue
    valid.push({
      round,
      score: Math.max(0, Math.min(100, Math.round(score))),
      correctness: Math.max(0, Math.min(100, Math.round(correctness))),
      quote: String(item.quote).trim(),
      reason: typeof item?.reason === 'string' ? item.reason.slice(0, 120) : '',
    })
  }
  if (!valid.length) return null
  return valid
}

// 远程教练叙述：每条亮点/改进必须附逐字引文，本地核验失败的条目丢弃；全部非法时回退本地叙述
export async function remoteCoachNarrative({ aiSettings, summary, settings, rounds, localReport }) {
  if (!isRemoteReady(aiSettings) || breaker.blocked) return null
  const transcript = rounds.map((r, i) => `第${i + 1}轮（强度：${tierLabel(r.tier)}）\n面试官：${r.q}\n候选人：${r.a}`).join('\n\n')
  const messages = [
    { role: 'system', content: coachSystemPrompt() },
    {
      role: 'user',
      content: `面试设置：${settings.companyMode === 'company' ? `${settings.company} · ${settings.role}` : '通用面试'}
简历摘要：${JSON.stringify(summarizeResume(summary))}
问答记录：
${transcript}

本地引擎已给出评分与证据：${JSON.stringify({ scores: localReport.scores, evidence: localReport.evidence })}
请输出 JSON：{"highlights":[{"text":"...","round":轮次,"quote":"该轮回答原文摘录≤40字"}],"improvements":[{"text":"...","round":轮次,"quote":"该轮回答原文摘录≤40字"}],"suggestions":["..."],"star":{"S":"...","T":"...","A":"...","R":"..."}}
要求：highlights/improvements 每条必须附 quote，且 quote 逐字出现在对应轮次候选人回答中（本地会校验，失败条目将被丢弃）；star 基于第 ${localReport.star.round} 轮回答重组，缺失信息写“请补充：…”；不得虚构数据。`,
    },
  ]
  let text
  try {
    text = await chatRemote(aiSettings, messages, { temperature: 0.4, timeout: 15000 })
  } catch (error) {
    if (!isRateLimited(error)) noteFailure()
    return null
  }
  noteSuccess() // 仅网络错误计熔断；引文核验失败只丢弃条目/回退本地
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''))
  } catch {
    return null
  }
  const clampRound = (value) => Math.min(rounds.length, Math.max(1, Number(value) || 1))
  const validItems = (list) => (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item.text === 'string' && item.text.trim() && verifyQuote(item.quote, rounds[clampRound(item.round) - 1]?.a))
    .map((item) => ({ text: item.text.trim(), round: clampRound(item.round), quote: String(item.quote).trim() }))
  const highlights = validItems(parsed.highlights)
  const improvements = validItems(parsed.improvements)
  if (!highlights.length || !improvements.length || !parsed.star || typeof parsed.star !== 'object') return null
  const star = {}
  for (const key of ['S', 'T', 'A', 'R']) {
    if (typeof parsed.star[key] === 'string' && parsed.star[key].trim()) star[key] = parsed.star[key]
  }
  return {
    highlights,
    improvements,
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.filter((s) => typeof s === 'string' && s.trim()) : [],
    star,
  }
}

export function engineLabel(settings) {
  if (!isRemoteReady(settings)) return '未配置远程模型'
  return settings.provider === 'shared' ? '共享远程模型' : `自定义远程模型 · ${settings.model}`
}
export { DIFFICULTIES }
