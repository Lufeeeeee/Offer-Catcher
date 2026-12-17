// 本地面试引擎（兜底路径）：难度定义、岗位主题库、面试计划、上下文追问、自动调档、证据化评分与 STAR 复盘
// 远程模型可用时以远程为主路径；本引擎保证无网络/无密钥时流程完整，并内置反作弊与逐轮强度加权。
// 所有输出只使用简历摘要、面试设置与真实对话中出现的信息，不补造经历。
import { EXTRA_PROBES, EXTRA_REACTIONS } from './interviewerPlaybook.js'

export const DIFFICULTIES = [
  { id: 'auto', label: '自动模式', short: '自动', tier: 2, desc: '默认 · 根据回答质量动态升降强度' },
  { id: 'novice', label: '小白模式', short: '小白', tier: 1, desc: '鼓励型导师 · 温和引导 · 建立信心' },
  { id: 'medium', label: '中等模式', short: '中等', tier: 2, desc: '专业稳重 · 标准节奏 · 适度追问' },
  { id: 'senior', label: '高端模式', short: '高端', tier: 3, desc: '严肃犀利 · 深挖原理 · 连续施压' },
  { id: 'hell', label: '地狱模式', short: '地狱', tier: 4, desc: '高标准严要求 · 不满意就「对不起，下一位」· 极限追问' },
]

export const difficultyById = (id) => DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[0]
export const tierLabel = (tier) => ['小白', '中等', '高端', '地狱'][Math.min(4, Math.max(1, tier)) - 1]

// 地狱档满意线：达到此分且非敷衍/堆砌才算「满意」；不满意时冷静坚定地点评并直接淘汰，不再给机会。
export const HELL_PASS_LINE = 70

// 逐轮人格化点评（单气泡前缀）：按档位与回答质量分带，roundIndex 轮换避免连续重复。
// 全程保持专业、克制、对事不对人，不使用情绪化、讽刺或贬低性表达；
// 地狱档不满意时坚定说「对不起，下一位」，不追加「再给一次机会」；小白档永不淘汰话术。
const HELL_REJECT = [
  '这个回答没有达到要求。对不起，下一位。',
  '关键证据不足。对不起，下一位。',
  '回答还停留在表面。对不起，下一位。',
  '没有看到可核实的细节。对不起，下一位。',
  '这个回答无法通过。对不起，下一位。',
]
const REACTIONS = {
  1: {
    good: ['不错，就是这个状态。', '很好，你越来越进入状态了。', '答得不错，继续保持这个节奏。'],
    mid: ['没关系，慢慢来，我们一步一步说。', '思路是对的，再具体一点就更好了。', '别急，试着把一个细节讲清楚。'],
    bad: ['别灰心，换个你熟悉的角度说说看。', '没关系，谁都有卡壳的时候，我们换个简单的聊。', '不要紧，先说说你最有把握的那部分。'],
  },
  2: {
    good: ['嗯，清楚，继续。', '可以，这部分说明白了。', '不错，逻辑是通的。'],
    mid: ['明白了，但细节还不够。', '大方向对，再往下挖一层。', '听到了，不过我想听更具体的做法。'],
    bad: ['这个回答有点空泛。', '太笼统了，我需要具体的信息。', '这样回答说服力不够。'],
  },
  3: {
    good: ['回答到位，继续。', '思路清楚，有依据。', '这部分答得扎实。'],
    mid: ['方向可以，但原理和取舍还没讲透。', '停在表面了，再往下说说为什么。', '细节还不够，说说你的判断依据。'],
    bad: ['回答比较空泛，我需要具体细节。', '这样回答缺少支撑，请给出实际做法。', '内容还不够具体，请补充事实和依据。'],
  },
  4: {
    good: ['这轮回答有依据，可以继续。', '论证清楚，下一问会更深。', '达到了要求，继续保持。'],
    mid: HELL_REJECT,
    bad: HELL_REJECT,
  },
}
// 并入网上面试官方法论扩充的点评话术（按档位与质量分带）
for (const t of [1, 2, 3, 4]) {
  for (const band of ['good', 'mid', 'bad']) {
    REACTIONS[t][band] = REACTIONS[t][band].concat(EXTRA_REACTIONS[t][band])
  }
}
// 地狱档判定：达到满意线且不是敷衍/堆砌才算过关；否则直接淘汰，不靠安慰性话术再给机会。
export function isHellRejected(quality, tier = 4) {
  if (tier !== 4) return false
  if (!quality) return false
  return quality.evasive === true || quality.stuffing === true || quality.score < HELL_PASS_LINE
}

export function interviewerReaction(tier, quality, roundIndex = 1) {
  const t = Math.min(4, Math.max(1, tier))
  if (t === 4) {
    if (!isHellRejected(quality, t)) return REACTIONS[4].good[Math.abs(roundIndex) % REACTIONS[4].good.length]
    return HELL_REJECT[Math.abs(roundIndex) % HELL_REJECT.length]
  }
  const band = quality.evasive || quality.stuffing || quality.score < 50
    ? 'bad'
    : quality.score >= HELL_PASS_LINE
      ? 'good'
      : 'mid'
  const pool = REACTIONS[t][band]
  return pool[Math.abs(roundIndex) % pool.length]
}

// 岗位判定：技术词优先——「芯片设计工程师/供应链算法工程师/产品研发工程师」等含工程信号的岗位判为技术岗；
// 仅当不含技术词且命中非技术词时才加载独立主题库。维度统一称为「专业能力」。
const TECH_ROLE_RE = /(工程师|算法|开发|研发|架构|软件|硬件|芯片|嵌入式|前端|后端|全栈|服务端|客户端|移动端|测试|运维|安全|网络工程|机械|电气|电子|通信|自动化|机器人|人工智能|机器学习|深度学习|程序员|ios|android)/i
const NON_TECH_ROLE_RE = /(产品|运营|市场|营销|设计|销售|商务|人力|人事|财务|法务|行政|文员|文秘|秘书|助理|前台|客服|内容|编辑|传媒|教师|教育|培训|咨询|分析师|策划|品牌|公关|采购|供应链|物流)/
export const isNonTechRole = (role = '') => {
  const value = role || ''
  if (!value) return false
  if (TECH_ROLE_RE.test(value)) return false
  return NON_TECH_ROLE_RE.test(value)
}
// 岗位类型三分：技术词优先；空岗位或未收录岗位归为「通用」，
// 出题以通用素质与行为面试为主，不再默认按纯技术岗深挖工程原理。
export const roleKind = (role = '') => {
  const value = role || ''
  if (TECH_ROLE_RE.test(value)) return 'tech'
  if (NON_TECH_ROLE_RE.test(value)) return 'nontech'
  return 'general'
}
// 通用模式也提供岗位输入，故优先采用面试设置中的岗位，其次简历求职意向
export function resolveRole(summary, settings) {
  return settings?.role || summary?.targetRole || ''
}

// 岗位相关技能优先：提问应聚焦与目标岗位直接相关的技能，而非简历里无关的技能
// （如文员/行政岗位不应以 Python 等编程语言为提问重点）。稳定排序，同组保持简历原顺序。
const OFFICE_SKILL_RE = /(办公|office|excel|word|ppt|powerpoint|wps|文档|表格|演示|排版|邮件|outlook)/i
const PROGRAMMING_SKILL_RE = /(python|java|javascript|typescript|c\+\+|c#|golang|rust|php|ruby|swift|kotlin|scala|lua|shell|bash|sql|html|css|react|vue|angular|node|django|flask|spring|mysql|redis|mongodb|docker|kubernetes|linux|git|webpack|编程|代码|开发|算法)/i
export function rankSkillsForRole(skills = [], role = '') {
  const list = (skills || []).filter(Boolean)
  if (!role || roleKind(role) === 'tech') {
    return [...list].sort((a, b) => Number(PROGRAMMING_SKILL_RE.test(b)) - Number(PROGRAMMING_SKILL_RE.test(a)))
  }
  const score = (s) => (OFFICE_SKILL_RE.test(s) ? 2 : PROGRAMMING_SKILL_RE.test(s) ? 0 : 1)
  return [...list].sort((a, b) => score(b) - score(a))
}

const TECH_TOPICS = [
  {
    id: 'ratelimit', keywords: ['限流', '令牌桶', '漏桶', '熔断', '降级'],
    follow: {
      1: '你提到了限流。能说说你当时为什么需要做限流吗？不限流会发生什么？',
      2: '你的限流阈值是怎么确定的？如果阈值设得不合理，会出现什么问题？',
      3: '你刚才说的限流方案，在分布式多节点下如何保证计数一致？为什么选这个算法而不是别的？',
      4: '限流只是第一道防线。现在流量瞬间涨十倍、限流组件本身也挂了，请按时间顺序说清楚你的系统会发生什么、你如何兜底，哪一步最先成为瓶颈？',
    },
  },
  {
    id: 'redis', keywords: ['redis', '缓存', 'lua'],
    follow: {
      1: '你在项目里用 Redis 做了什么？能举一个具体的使用场景吗？',
      2: 'Redis 和数据库之间的数据一致性，你们是怎么处理的？',
      3: '如果 Redis 节点不可用，你的方案会如何降级？降级期间的数据一致性怎么保证？',
      4: '你说用了 Redis。现在主从切换丢了最近几秒的写入，同时缓存大面积失效，请求全部打到数据库——请逐步推演你的系统行为，并说明你事前做了哪些设计来避免雪崩。',
    },
  },
  {
    id: 'concurrency', keywords: ['并发', '峰值', '高并发', '流量', 'qps', 'tps'],
    follow: {
      1: '你提到流量很大。当时大概是什么量级？你是怎么知道这个量级的？',
      2: '这个并发量级下，你最先担心哪个环节出问题？你做了什么验证？',
      3: '如果流量再扩大十倍，你现在的方案哪里会先撑不住？你会优先优化哪里，为什么？',
      4: '十倍流量只是假设，现在我要你给出容量评估的完整推导：从入口到存储，每一层的瓶颈阈值是多少、依据是什么？说不出数字的部分，请明确告诉我你还没验证过。',
    },
  },
  {
    id: 'database', keywords: ['mysql', '数据库', '索引', 'sql', '事务', '分库', '分表', '乐观锁', '悲观锁'],
    follow: {
      1: '这个项目里数据库主要存什么？你写过最复杂的一条查询是什么样的？',
      2: '你做过哪些索引或查询优化？怎么确认优化真的生效了？',
      3: '这个场景下事务边界是怎么划的？出现并发写入冲突时你们怎么处理？',
      4: '假设这张表现在有一亿行、写入还在持续，你的查询和事务方案还成立吗？请给出你的演进路线，并说明每一步的代价和风险。',
    },
  },
  {
    id: 'mq', keywords: ['kafka', '消息队列', 'rabbitmq', 'rocketmq', '异步', '削峰'],
    follow: {
      1: '你们为什么引入消息队列？不用它会怎样？',
      2: '消息丢失或重复消费的情况，你们是怎么处理的？',
      3: '消费端积压时你的系统会怎样？你如何保证最终一致性？',
      4: '现在上游突发洪峰、下游消费能力只有十分之一，且业务要求不丢单。请给出你的完整处置方案，并指出其中任何一个环节失败时的连锁后果。',
    },
  },
  {
    id: 'frontend', keywords: ['react', 'vue', '前端', '组件', '渲染', '首屏', 'typescript', '页面', '性能优化'],
    follow: {
      1: '这个页面或组件是你独立完成的吗？能说说它的整体结构吗？',
      2: '你提到做了优化。优化前后的指标是怎么测的？用了什么工具？',
      3: '这个优化方案的原理是什么？有没有引入新的代价，比如内存或维护成本？',
      4: '如果让你现在推翻重做这个方案，你会怎么设计？请对比至少两种技术路线的取舍，并说明你在什么条件下会改变选择。',
    },
  },
  {
    id: 'distributed', keywords: ['分布式', '一致性', '微服务', 'rpc', 'grpc', 'dubbo'],
    follow: {
      1: '你们的服务是怎么拆分的？你在其中负责哪一块？',
      2: '服务之间调用失败时，你们怎么处理？',
      3: '跨服务的数据一致性你们用什么方案？为什么接受它的一致性级别？',
      4: '网络分区发生时，你的系统在可用性和一致性之间站在哪一边？请用你项目里的真实链路说明这个选择的后果。',
    },
  },
  {
    id: 'testing', keywords: ['测试', '单元测试', '质量', 'bug', '缺陷'],
    follow: {
      1: '你们平时怎么保证代码质量？你写过测试吗？',
      2: '你负责的部分测试覆盖了哪些场景？有没有漏测出过问题？',
      3: '那次线上问题是怎么被发现和定位的？事后你们改了什么流程？',
      4: '如果明天就要上线一个高风险改动，而测试覆盖不足，你如何决策？请给出你的风险评估和止损设计。',
    },
  },
]

const NON_TECH_TOPICS = [
  {
    id: 'requirement', keywords: ['需求', '调研', '痛点', '访谈', 'prd', '优先级', '用户故事'],
    follow: {
      1: '你提到了解用户需求。能说说你是怎么知道用户想要这个的？举一个具体的例子。',
      2: '这个需求你是怎么判断优先级的？有没有砍掉过别人坚持要做的需求？',
      3: '如果业务方诉求和用户调研结论冲突，你如何决策？请给出你当时的依据和取舍。',
      4: '现在资源只够做一个需求，而三个业务方都声称自己的最紧急。请给出你的完整决策框架：用什么数据、什么标准、如何说服被砍掉的一方，以及你如何验证自己判断对了。',
    },
  },
  {
    id: 'data', keywords: ['数据', '指标', '转化率', '留存', '漏斗', 'dau', 'mau', 'ab测试', '归因', '埋点'],
    follow: {
      1: '你提到看了数据。当时主要看哪个指标？为什么是它？',
      2: '这个指标的变化，你怎么确认是你的动作带来的，而不是自然波动？',
      3: '如果核心指标涨了但另一个关键指标跌了，你如何判断整体是赚是亏？请说出你的权衡。',
      4: '现在给你一个新功能，上线一周数据涨跌互现。请给出你的归因方案：如何拆分人群与渠道、如何设计对照、什么证据才能让你下结论，哪些部分你承认还无法验证。',
    },
  },
  {
    id: 'growth', keywords: ['增长', '拉新', '促活', '激活', '裂变', '渠道', '获客', '投放', 'roi'],
    follow: {
      1: '你做过拉新或促活吗？当时用了什么渠道或方法？',
      2: '这个增长动作的成本和收益大概是什么量级？你怎么算的？',
      3: '如果预算砍半，你会保留哪个渠道、放弃哪个？为什么？',
      4: '假设增长停滞、买量成本翻倍，请给出你接下来一个月的完整方案：先验证什么假设、如何分配资源、止损线设在哪里，并说明每一步的依据。',
    },
  },
  {
    id: 'competition', keywords: ['竞品', '竞争', '差异化', '定位', '行业'],
    follow: {
      1: '你研究过竞品吗？哪一家让你印象最深，为什么？',
      2: '你和竞品的差异化体现在哪里？用户能感知到吗？',
      3: '如果竞品明天上线了你规划中的核心功能，你的方案还成立吗？你会怎么调整？',
      4: '现在竞品降价三成且功能对齐，请推演你的应对：哪些用户会流失、你保什么弃什么、用什么证据支撑，以及你如何避免陷入被动跟随。',
    },
  },
  {
    id: 'collaboration', keywords: ['跨部门', '协作', '沟通', '推进', '排期', '资源', '对齐', '冲突'],
    follow: {
      1: '这件事需要和哪些角色配合？你在其中怎么推进？',
      2: '推进过程中遇到过阻力吗？你是怎么解决的？',
      3: '当对方团队的目标和你冲突时，你如何对齐？请举一个你让步或坚持的具体例子。',
      4: '现在项目延期、上下游互相指责，而你是唯一能推动的人。请给出你未来三天的行动清单：先找谁、谈什么、用什么数据或机制打破僵局，以及你如何防止再次发生。',
    },
  },
  {
    id: 'design', keywords: ['设计', '交互', '体验', '视觉', '原型', 'figma', '可用性'],
    follow: {
      1: '这个设计是你独立完成的吗？能说说你的设计思路吗？',
      2: '你怎么验证这个设计是好的？有没有做过可用性测试或数据对比？',
      3: '美观、易用和开发成本冲突时，你怎么取舍？举一个你妥协过的例子。',
      4: '如果现在推翻重做，你会怎么设计？请对比至少两条路线的体验与成本差异，并说明你在什么条件下会改变选择。',
    },
  },
  {
    id: 'content', keywords: ['内容', '文案', '选题', '传播', '阅读量', '粉丝', '账号', '调性'],
    follow: {
      1: '你负责过哪些内容或账号？当时定位是什么？',
      2: '哪一篇或哪一期效果最好？你复盘过原因吗？',
      3: '流量和内容质量冲突时你怎么选？有没有为了数据牺牲过调性？',
      4: '现在账号增长停滞、选题枯竭，请给出你接下来一个月的内容策略：如何验证新方向、资源怎么排、什么信号出现就止损，并说明依据。',
    },
  },
  {
    id: 'sales', keywords: ['客户', '成交', '业绩', '回款', '商务', '谈判', '续约', '销售'],
    follow: {
      1: '你负责过哪些客户或区域？能说说你的打法吗？',
      2: '印象最深的一单是怎么谈成的？关键转折点是什么？',
      3: '客户要求和公司底线冲突时，你怎么处理？举一个你拒绝或让步的例子。',
      4: '现在季度目标缺口四成、重点客户被竞品撬动，请给出你的补救方案：先保谁、用什么筹码、如何排优先级，并说明每一步的风险与止损。',
    },
  },
]

// 通用素质主题库：未收录岗位与通用高频问题的回答按协作/执行/学习/解决问题/服务/办公/责任心计分，
// 不再用工程技术关键词衡量非技术回答（修复「非技术岗一直过不了」）。
const GENERAL_TOPICS = [
  {
    id: 'teamwork', keywords: ['团队', '协作', '配合', '沟通', '同事', '同学', '跨部门', '分歧', '协调'],
    follow: {
      1: '你提到了和大家一起做事。能说说当时你们是怎么分工的，你负责哪一块吗？',
      2: '这件事里你和别人意见不一致的时候，你是怎么沟通解决的？举个具体例子。',
      3: '请具体说一次你主动协调分歧的经历：你找了谁、怎么谈的、最后怎么达成一致？',
      4: '别只说「多沟通」。给出一次真实冲突的完整过程：各方诉求是什么、你做了什么让步或坚持、结果如何验证？',
    },
  },
  {
    id: 'execution', keywords: ['计划', '安排', '优先级', '执行', '推进', '落实', '目标', '任务', '时间', '进度'],
    follow: {
      1: '你平时是怎么安排自己的任务的？能举一个最近的例子吗？',
      2: '事情多、时间紧的时候，你怎么决定先做哪个？有没有因此出过问题？',
      3: '请说一次你在期限压力下完成任务的经历：你怎么排优先级、砍掉了什么、保住了什么？',
      4: '现在三件事同时到期、资源只够做一件，请给出你的完整决策：依据什么排序、怎么和各方交代、如何补救被延后的事？',
    },
  },
  {
    id: 'learning', keywords: ['学习', '自学', '成长', '进步', '培训', '请教', '复盘', '总结', '改进', '反思'],
    follow: {
      1: '你最近学会了什么新东西？是怎么学的？',
      2: '遇到不会的东西，你一般怎么上手？举一个具体的例子。',
      3: '请说一次你从失败或批评中学到东西的经历：你改变了什么做法，后来验证有效吗？',
      4: '你说你学习能力强。请给出证据：多久学会了什么、用到哪里、产生了什么可验证的结果？',
    },
  },
  {
    id: 'problem', keywords: ['困难', '解决', '处理', '应对', '突发', '紧急', '排查', '办法'],
    follow: {
      1: '你刚才提到的这个困难，最后是怎么解决的？能简单说说吗？',
      2: '解决这个问题时，你第一步做了什么？为什么先做这一步？',
      3: '请还原一次你处理突发问题的过程：你怎么判断严重程度、先做什么、找谁帮忙、结果如何？',
      4: '如果同样的问题再来一次且更严重，你的处理方案哪里会失效？请给出你的应急顺序和止损办法。',
    },
  },
  {
    id: 'service', keywords: ['客户', '服务', '用户', '接待', '投诉', '需求', '满意', '耐心'],
    follow: {
      1: '你接触过客户或服务对象吗？能说说你印象最深的一次吗？',
      2: '对方不满意或者提出额外要求时，你是怎么处理的？',
      3: '请举一次你化解投诉或不满的经历：你先做了什么、怎么安抚、最后怎么解决？',
      4: '现在对方情绪激动且要求超出你的权限，请给出你的处理顺序：先说什么、找谁、底线在哪、如何收尾？',
    },
  },
  {
    id: 'office', keywords: ['表格', 'excel', '文档', '报表', '整理', '核对', '归档', '会议', '纪要', 'word', 'ppt'],
    follow: {
      1: '你平时用表格或文档处理过什么事情？能举一个具体的例子吗？',
      2: '你怎么保证整理出来的数据或文件不出错？有没有核对的习惯？',
      3: '请说一次你发现并纠正数据或文档错误的经历：你怎么发现的、怎么补救、之后怎么防？',
      4: '现在一份要上报的报表发现多处数据对不上、时间只剩一小时，请给出你的处理步骤和核对机制。',
    },
  },
  {
    id: 'ownership', keywords: ['责任', '负责', '认真', '细心', '主动', '坚持', '踏实', '诚信', '守时'],
    follow: {
      1: '能举一个小例子，说明你这一点吗？',
      2: '你说你很有责任心，有没有一件事能证明？当时你做了什么？',
      3: '请给出一个具体事例：你在没人要求的情况下主动多做了什么，结果如何？',
      4: '形容词不算证据。请给出一件可验证的事：时间、你做了什么、别人怎么评价、结果是什么？',
    },
  },
]

export const topicLibrary = (role = '') => {
  const kind = roleKind(role)
  if (kind === 'nontech') return NON_TECH_TOPICS
  if (kind === 'general' && role) return GENERAL_TOPICS
  return TECH_TOPICS
}

// 通用高频问题库（蒸馏自网上真实面试官/HR 高频问题清单：自我介绍、优缺点、职业规划、
// 求职动机、冲突处理、紧急取舍、情景应变、挫折复盘等）。本地引擎按插槽穿插，远程提示词注入参考。
export const GENERAL_QUESTIONS = [
  { id: 'strength', text: '聊聊你自己：你觉得自己最大的优点是什么？能举一个具体的例子说明吗？' },
  { id: 'weakness', text: '你觉得自己最大的缺点是什么？有没有影响过你的学习或工作，你是怎么改进的？' },
  { id: 'career', text: '你对未来三到五年有什么职业规划？为什么这样规划？' },
  { id: 'conflict', text: '如果你和同事或上级意见不一致，甚至发生矛盾，你会怎么处理？最好举一个你经历过的例子。' },
  { id: 'motivation', text: '你为什么选择应聘这个岗位？说说你的理由。', companyText: '你为什么选择我们公司？对这个岗位你有什么了解？' },
  { id: 'pressure', text: '如果手头来了紧急任务，但你已经有其他安排，你会怎么取舍？' },
  { id: 'crisis', text: '假设你负责的事情突然出了重大问题，你会怎么处理？' },
  { id: 'setback', text: '说说你遇到过的一次挫折或失败，你是怎么走出来的？' },
  { id: 'growth', text: '你希望在这个岗位上获得哪些锻炼和成长？' },
  { id: 'onboard', text: '如果录用你，你打算怎么开展前三个月的工作？' },
]
// 识别通用/行为类问题（含远程模型的改写变体），用于评分与诊断切换，避免用技术指标衡量通用回答
const GENERAL_Q_RE = /(自我介绍|优点和缺点|最大的优点|最大的缺点|你的优缺点|职业规划|三到五年|为什么选择(我们|这个岗位|应聘)|为什么应聘|求职动机|和同事|和上级|意见不一致|发生矛盾|团队冲突|紧急任务|突然出了重大问题|挫折或失败|最大的挫折|锻炼和成长|怎么开展工作|如何开展工作|还有什么问题|想问我的|期望的薪资|如何看待加班|应对工作压力)/
export const isGeneralQuestion = (text = '') => {
  const value = String(text || '')
  if (!value) return false
  if (GENERAL_QUESTIONS.some((g) => g.text === value || (g.companyText && g.companyText === value))) return true
  return GENERAL_Q_RE.test(value)
}

const GENERIC_PROBES = {
  duty: {
    1: '这件事里你个人负责的是哪一部分？能具体说说你做了什么吗？',
    2: '这个方案里你个人负责的是哪一部分？哪一步是你独立完成的？',
    3: '请明确区分团队成果和你个人的贡献：哪一个关键决策是你做出的？依据是什么？',
    4: '我要听你个人的专业判断，而不是团队流程。请指出一个由你拍板、且事后被证明正确或错误的决策，并复盘当时的推理。',
  },
  result: {
    1: '最后结果怎么样？有没有什么可以说明效果的变化？',
    2: '这个方案上线后的效果如何？有没有可量化的数据？',
    3: '请给出改进前后的对比数据。如果没有埋点，你如何证明它有效？',
    4: '结果部分你还没有给出可信的数字。请现在给出量化证据；给不出的话，请说明你打算如何补测，而不是用形容词代替。',
  },
  tradeoff: {
    1: '做这件事的时候，有没有遇到什么困难？你是怎么解决的？',
    2: '这个过程中最难的取舍是什么？你为什么这样选？',
    3: '请具体说一次最能体现你专业判断的取舍：你放弃了什么、保住了什么、为什么？',
    4: '你的回答里还没有真正的取舍。请给出一个你明知有代价仍然坚持的决定，说明代价是什么、谁承担、你如何说服他人。',
  },
  clarify: {
    1: '没关系，我们慢慢来。能再具体一点说说刚才那一步是怎么做的吗？',
    2: '你的回答有点概括。请挑一个具体环节，展开说说做法和原因。',
    3: '这个回答还停留在概念层面。请落到你项目里的具体实现：输入是什么、你做了什么、输出是什么。',
    4: '这样的回答在真实面试里会被直接追问到细节。请现在给出具体实现路径，不要再用概括性描述。',
  },
}
// 并入网上面试官方法论扩充的追问角度（原理/边界/复盘）
Object.assign(GENERIC_PROBES, EXTRA_PROBES)

// 兜底问题池：全部经 asked 去重，避免固定难度下重复提问
const FALLBACK_PROBES = [
  '换一个角度：这段经历里，哪一件事是你主动推动、而不是被安排去做的？结果如何？',
  '如果资源减半，你会砍掉哪部分设计、保住哪部分？为什么？',
  '这件事做完后你复盘过吗？如果重来一次，你会改变哪个决定？',
  '过程中有没有和别人意见不一致的时候？你是怎么处理的？',
  '你刚才提到的做法，有没有验证过效果？用什么方式验证的？',
  '这段经历里你最大的成长是什么？有没有一个具体瞬间让你意识到这一点？',
]

export const CLOSING_QUESTION = '好的，今天的面试接近尾声。最后一个问题：回顾刚才聊到的经历，你觉得自己还有哪些没有展示出来的优势，或者有什么想问我的？'

// 纯 ASCII 关键词用词边界匹配，避免 sql⊂sqlite、bug⊂debug、tps⊂https 等子串误命中；含中文的关键词保持子串匹配
const topicKeywordRe = (keyword) => {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return /^[^\u4e00-\u9fa5]+$/.test(keyword)
    ? new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i')
    : new RegExp(escaped, 'i')
}
const detectTopicsIn = (text, library) => library.filter((topic) => topic.keywords.some((keyword) => topicKeywordRe(keyword).test(text))).map((topic) => topic.id)
export function detectTopics(text, role = '') {
  return detectTopicsIn(text, topicLibrary(role))
}

const STRUCTURE_MARKERS = ['首先', '其次', '然后', '接着', '最后', '第一', '第二', '一方面', '另一方面', '总的来说', '综上', '因为', '所以', '因此', '于是', '最终']
const BASE_DEPTH = ['取舍', '权衡', '原理', '为什么', '对比', '相比', '代价', '瓶颈', '验证', '复盘']
const TECH_DEPTH = ['一致性', '降级', '兜底', '压测', '监控', '告警']
const NON_TECH_DEPTH = ['优先级', '调研', '假设', '归因', '迭代', '转化', '留存', 'roi']
const GENERAL_DEPTH = ['优先级', '复盘', '改进', '协作', '沟通', '主动', '责任', '比如', '例如', '有一次', '那次', '当时', '结果', '验证']
const depthMarkers = (role) => BASE_DEPTH.concat(isNonTechRole(role) ? NON_TECH_DEPTH : roleKind(role) === 'general' && role ? GENERAL_DEPTH : TECH_DEPTH)

// 量化指标：排除年份（如「2023年」），避免把时间当成绩
const METRIC_RE = /(\d+(\.\d+)?\s*(%|％|ms|毫秒|秒|s\b|倍|万|亿|qps|tps|条|次|人|天|小时))|(\d{2,}(?!\d)(?!\s*年))/i

// 敷衍判定：整句基本只有回避词才算。先确认出现回避词，再剔除回避词与语气填充词，
// 剩余实质内容极少（≤5 字）才判为敷衍；「用了乐观锁，不会出现超卖问题」「用password加盐哈希存储」
// 「没什么特别的，就是加了联合索引」等含回避词但有实质内容的回答不再被误伤。
const EVASIVE_RE = /(不太清楚|不太了解|不知道|不清楚|不了解|没做过|没接触|没有经验|没经验|不会|忘了|不记得|说不出来|没什么|跳过|pass)/i
const FILLER_RE = /(嗯|啊|哦|呃|唉|这个|那个|就是|其实|真的|确实|可能|大概|应该|吧|呢|嘛|了|我|你|他|她)/g
function detectEvasive(text) {
  const core = text.replace(/[\s，。！？、,.!?…：:；;]/g, '')
  if (!EVASIVE_RE.test(core)) return false
  const remainder = core.replace(new RegExp(EVASIVE_RE.source, 'gi'), '').replace(FILLER_RE, '')
  return remainder.length <= 5
}

// 问候/纯语气词等非回答：整句剔除问候语与填充词后没有任何剩余实质内容，视为敷衍。
// 修复「一直发你好不扣分反而加分」刷满意度漏洞；问候开头但后接实质内容的回答（如演示首答）不受影响。
const GREETING_RE = /(你好|您好|面试官好|老师好|大家好|哈喽|嗨|hello|hi|hey|在吗|在不在|谢谢|感谢|辛苦了|哈哈|呵呵|嘿嘿|嘻嘻|嗯|哦|噢|喔|好的|收到|ok|okay|测试|test|喂|早安|午安|晚安|早上好|下午好|晚上好|拜拜|再见|加油)/gi
function detectNonAnswer(text) {
  const core = text.replace(/[\s，。！？、,.!?…：:；;~～]/g, '')
  if (!core) return true
  const remainder = core.replace(GREETING_RE, '').replace(FILLER_RE, '')
  return remainder.length === 0
}

// 功能词：正常语句中高频出现的虚词/代词/动词，用于衡量回答是否成句（堆砌检测用）
const FUNCTION_RE = /(的|了|我|你|他|她|它|是|在|和|与|及|或|但|而|就|都|也|把|被|让|给|对|从|到|向|按|根据|通过|使用|负责|采用|实现|因为|所以|当时|我们|你们|做|用|去|来|过|着|等|很|更|最)/g
function keywordCoverage(text, topics, library) {
  const lower = text.toLowerCase()
  let covered = 0
  for (const topic of library) {
    if (!topics.includes(topic.id)) continue
    for (const keyword of topic.keywords) {
      let idx = lower.indexOf(keyword)
      while (idx !== -1) {
        covered += keyword.length
        idx = lower.indexOf(keyword, idx + keyword.length)
      }
    }
  }
  const metricMatches = text.match(new RegExp(METRIC_RE.source, 'gi')) || []
  covered += metricMatches.reduce((sum, m) => sum + m.length, 0)
  return Math.min(covered, text.length)
}
// 关键词堆砌：主题词密集，且功能词与句读占比都稀疏（正常语句应有足够功能词和标点）。
// 不再因出现「首先/取舍」等结构词或深度词就短路——堆砌样例加一个结构词仍会被识别。
function detectStuffing(text, topics, library) {
  if (topics.length < 2) return false
  const density = keywordCoverage(text, topics, library) / Math.max(1, text.length)
  if (density < 0.35) return false
  const functionRatio = (text.match(FUNCTION_RE) || []).length / Math.max(1, text.length)
  const punctRatio = (text.match(/[，。！？；、,.!?;]/g) || []).length / Math.max(1, text.length)
  return functionRatio < 0.06 && punctRatio < 0.08
}

// 回答质量 0-100：长度、专业主题、结构、量化、深度；敷衍与堆砌强制压分。
// 传入 question 时按问题类型切换度量：通用/行为类问题用通用素质主题与深度信号，
// 不再要求技术关键词/工程原理，真诚具体的非技术回答也能拿到合理分数。
export function answerQuality(text, role = '', question = '') {
  const trimmed = text.trim()
  const length = trimmed.length
  const general = isGeneralQuestion(question)
  const library = general ? GENERAL_TOPICS : topicLibrary(role)
  const topics = detectTopicsIn(trimmed, library)
  const lower = trimmed.toLowerCase()
  const structure = STRUCTURE_MARKERS.filter((m) => trimmed.includes(m)).length
  const depth = (general ? BASE_DEPTH.concat(GENERAL_DEPTH) : depthMarkers(role)).filter((m) => lower.includes(m)).length
  const metrics = (trimmed.match(new RegExp(METRIC_RE.source, 'gi')) || []).length
  const evasive = detectEvasive(trimmed) || detectNonAnswer(trimmed)
  const stuffing = !evasive && detectStuffing(trimmed, topics, library)
  const lengthScore = length < 20 ? 8 : length < 50 ? 22 : length < 120 ? 34 : length <= 400 ? 40 : 32
  let score = Math.min(100, lengthScore + Math.min(20, topics.length * 7) + Math.min(16, structure * 5) + Math.min(12, metrics * 4) + Math.min(12, depth * 3))
  if (evasive) score = Math.min(score, 8)
  else if (stuffing) score = Math.min(score, 30)
  // 简洁但切题保底：一句话正确答案（如「乐观锁」「用了redis」）不应被长度/关键词计量压到谷底
  else if (length < 120 && topics.length) score = Math.max(score, Math.min(74, 58 + topics.length * 6 + Math.min(4, depth * 2)))
  // 通用问题保底：认真作答的短回答（无技术关键词）不被技术指标压分，敷衍/堆砌仍强制压分
  else if (general && length >= 20 && length < 120) score = Math.max(score, Math.min(74, 55 + topics.length * 6 + Math.min(6, depth * 2)))
  return { score, length, topics, structure, depth, metrics, evasive, stuffing }
}

// 自动模式调档：高质量升档施压，低质量降档引导
export function autoAdjust(tier, qualityScore) {
  if (qualityScore >= 72 && tier < 4) return { tier: tier + 1, reason: '回答质量较高，提升追问强度' }
  if (qualityScore < 40 && tier > 1) return { tier: tier - 1, reason: '回答较概括，降低强度并引导具体化' }
  return { tier, reason: null }
}

// 学历校准：技校/专科/中专等职业教育背景（多为在校生/应届生），自动模式从基础档起步、追问强度封顶中等档，
// 避免对层次尚未到位的候选人极限施压。仅识别教育层次这一有界信号，不堆砌行业词。
const JUNIOR_EDU_RE = /(技工学校|技校|技师学院|高级技工|专科|大专|中专|中职|职业高中|职高|职业技术学院|职业学院|专业技术学院)/
export function isJuniorEducation(summary) {
  const education = summary?.education || ''
  if (JUNIOR_EDU_RE.test(education)) return true
  // 教育区未识别到时回退原文扫描，避免漏判
  return education === '未提及' || !education ? JUNIOR_EDU_RE.test(summary?.rawText || '') : false
}
export function autoTierRange(summary) {
  return isJuniorEducation(summary) ? { start: 1, cap: 2 } : { start: 2, cap: 4 }
}

function contextPrefix(settings) {
  return settings.companyMode === 'company' && settings.company
    ? `我们正在进行${settings.company}「${settings.role}」岗位的模拟面试。`
    : ''
}

// 首个问题：真实面试官开场 = 问候 + 请候选人自我介绍（聚焦岗位相关经历），
// 不一上来就追问项目/技术细节；经历深挖留给自我介绍之后的追问。
// 从「直接进入主题：Redis 缓存」这类消息中提取主题词。
export function topicFromMessage(message = '') {
  const text = String(message || '').trim()
  const labeled = text.match(/(?:主题|话题|方向|领域)\s*[：:]\s*([^\n，,。；;]{1,40})/)
  if (labeled?.[1]?.trim()) return labeled[1].trim()
  const direct = text.match(/直接(?:问|聊|考|进入|开始)\s*([^\n，,。；;]{2,40})/)
  if (direct?.[1]) {
    const value = direct[1].trim().replace(/^(?:主题|话题|面试|一下|吧|的|我)+/, '').replace(/[。！!？?]+$/, '').trim()
    if (value && !/^(?:主题|话题|面试|开始|提问|项目|项目经历|经历|技术|专业|专业问题|岗位|岗位问题|我|我项目|我的项目)$/.test(value)) return value.slice(0, 40)
  }
  return ''
}

// 直接进入主题时的第一问：跳过自我介绍，直接围绕指定主题 / 简历项目 / 岗位技能提问。
export function directTopicQuestion(summary, settings, tier, roleBrief = null, topic = '') {
  const label = String(topic || (typeof settings?.directTopic === 'string' ? settings.directTopic : '') || '').trim()
  const role = resolveRole(summary, settings)
  const lead = tier === 4 ? '我们直接进入主题。' : tier === 3 ? '时间有限，我们直接进入主题。' : tier === 1 ? '好的，我们直接进入主题，慢慢说就好。' : '好的，我们直接进入主题。'
  if (label) {
    return `${lead}请结合你的实际经历，谈谈你对「${label}」的理解，并举一个你亲手处理过的相关案例。`
  }
  const project = validProjects(summary)[0]
  if (project?.name) {
    return `${lead}先聊聊简历里的「${project.name}」：你负责哪一部分，做了哪些关键决定，最后结果如何？`
  }
  const skill = rankSkillsForRole(summary?.skills, role)[0]
  if (skill) {
    return `${lead}你的简历里提到 ${skill}，请结合一个真实场景说说你用它解决过什么问题、遇到过哪些坑。`
  }
  return `${lead}请谈谈你对「${role || '目标岗位'}」日常核心工作的理解，并举一个能体现你能力的实际例子。`
}

export function firstQuestion(summary, settings, tier, roleBrief = null) {
  const prefix = contextPrefix(settings)
  const roleLabel = resolveRole(summary, settings)
  const roleHint = roleLabel ? `你应聘的是「${roleLabel}」岗位。` : ''
  const dutyHint = roleBrief?.duties?.length ? `这个岗位日常涉及${roleBrief.duties[0]}等事务。` : ''
  const opening = tier === 4
    ? '你好，我是今天的面试官。我的标准比较高：回答不达标我会直接说「对不起，下一位」，不会再给第二次机会。我们开始。'
    : tier === 3
      ? '你好，我是今天的面试官。时间有限，我们直接说重点。'
      : tier === 1
        ? '你好，我是今天的面试官。别紧张，我们先随便聊聊。'
        : '你好，我是今天的面试官，简历我已经看过了。'
  // 直接进入主题：跳过自我介绍，直接问项目/技能/指定主题
  if (settings?.directTopic) {
    return `${opening}${prefix}${roleHint}${directTopicQuestion(summary, settings, tier, roleBrief, typeof settings.directTopic === 'string' ? settings.directTopic : '')}`
  }
  const core = tier === 4
    ? '先做个自我介绍。一分钟说清楚你是谁、做过什么、凭什么胜任这个岗位。开始。'
    : tier === 3
      ? '先做个自我介绍。一分钟，挑与岗位相关的经历讲重点，不要复述简历。'
      : tier === 1
        ? '先请你做一个简单的自我介绍，说说你的背景和你最想让我了解的经历，慢慢来没关系。'
        : '先请你做一个简单的自我介绍，重点说说与岗位相关的背景和经历，一两分钟就可以。'
  return `${opening}${prefix}${roleHint}${dutyHint}${core}`
}

function validProjects(summary) {
  return (summary?.projects || []).filter((p) => p.name && p.name !== '未提及')
}

// 面试计划：按 asked 文本推断已覆盖的经历，返回下一个未被问到的项目/实习
function nextExperience(summary, asked) {
  const texts = [...asked]
  for (const project of validProjects(summary)) {
    if (!texts.some((t) => t.includes(project.name))) return { kind: 'project', name: project.name }
  }
  for (const work of summary?.work || []) {
    if (!/(公司|实习|任职|岗位|工程师)/.test(work)) continue
    const label = work.slice(0, 30)
    if (label && !texts.some((t) => t.includes(label))) return { kind: 'work', name: label }
  }
  return null
}

function transitionQuestion(exp, tier, first = false) {
  const lead = first
    ? (tier >= 3 ? '直接进经历环节。' : '好的，接下来聊聊你的经历。')
    : (tier >= 3 ? '直接换个话题。' : '我们换个话题。')
  return exp.kind === 'project'
    ? `${lead}${first ? '简历里的' : '简历里还有'}「${exp.name}」。请说说这个项目解决什么问题、你负责哪部分，以及一个你做出的关键决定。`
    : `${lead}你在「${exp.name}」的经历我也看到了。请说说你在那里具体负责什么、最有代表性的一件事是什么。`
}

function basicsQuestion(summary, asked, role = '') {
  const texts = [...asked]
  const skill = rankSkillsForRole(summary?.skills, role).find((s) => !texts.some((t) => t.includes(s)))
  if (!skill) return null
  return `聊完经历，我想了解你的基础。你的简历列出了 ${skill}，请结合一个真实场景说说你用它解决过什么问题、踩过什么坑。`
}

// 出题配比：按岗位类型限定技术题比例并强制穿插通用高频题，供本地与远程共用。
// 非技术岗禁止工程实现/技术原理类追问；通用岗以行为面试为主；技术岗技术深挖不超过一半。
function compositionNote(role) {
  const kind = roleKind(role)
  const quota = kind === 'tech' ? 2 : 3
  const base = `整场面试须穿插约 ${quota} 个通用高频问题（优缺点、职业规划、冲突处理、求职动机、情景应变等），不要全程只问专业/技术题。`
  if (kind === 'nontech') return `${base}本岗位为非技术岗：禁止追问编程、算法、工程实现、技术原理类问题；专业问题只围绕岗位实际职责（办公事务、文档处理、数据整理、沟通协调、业务执行等）。`
  if (kind === 'general') return `${base}岗位类型不明确：以通用素质与行为面试为主，专业问题只围绕简历与岗位职责参考中真实出现的内容，不要主动深挖工程技术原理。`
  return `${base}技术深挖类问题不超过总问题数的一半，其余用行为/通用问题考察协作、执行、学习与解决问题能力。`
}

// 面试计划阶段：供本地追问与远程提示词共用，保证两条路径节奏一致。
// askedCount = 已生成的问题数；基础问题最多 3 个，已问 ≥8 问后进入收尾。
export function interviewPlanNote(askedCount, summary, settings) {
  const round = askedCount + 1
  if (askedCount >= 8) {
    return `当前是第 ${round} 问，已进入收尾阶段：请只提出最后一个收尾问题（回顾整场面试，询问候选人还有哪些未展示的优势或想问的问题），不要再开启新话题，也不要重复之前的问题。`
  }
  const mix = `\n出题配比：${compositionNote(resolveRole(summary, settings))}`
  const roleLabel = resolveRole(summary, settings) || '目标岗位'
  // 直接进入主题：跳过自我介绍，第一问直接围绕指定主题 / 项目 / 岗位能力提问
  if (askedCount === 0 && settings?.directTopic) {
    const topic = typeof settings.directTopic === 'string' ? settings.directTopic.trim() : ''
    return topic
      ? `当前是第 1 问：本次要求直接进入主题，跳过自我介绍与寒暄，直接围绕主题「${topic}」提出第一个专业问题，考察候选人的理解与实际做法。${mix}`
      : `当前是第 1 问：本次要求直接进入主题，跳过自我介绍与寒暄，直接围绕目标岗位「${roleLabel}」或简历中的项目/技能提出第一个专业问题。${mix}`
  }
  // 第 1 问固定为真实面试官开场：问候 + 自我介绍，不直接追问项目/技术
  if (askedCount === 0) {
    return `当前是第 1 问：开场问候后先请候选人做自我介绍（聚焦与目标岗位「${roleLabel}」相关的背景与经历），不要直接追问项目或技术细节；简历未列出具体项目时，不要强行要求候选人介绍一个代表性项目。${mix}`
  }
  const projects = validProjects(summary)
  // 简历无具体项目：围绕目标岗位与技能提问，不强行要求候选人介绍代表性项目
  if (!projects.length) {
    const skills = rankSkillsForRole(summary?.skills, resolveRole(summary, settings)).slice(0, 3)
    const skillNote = skills.length ? `，可结合与岗位相关的技能（${skills.join('、')}）` : ''
    if (askedCount < 3) {
      return `当前是第 ${round} 问。自我介绍已完成；简历未列出具体项目，请不要强行要求候选人介绍一个代表性项目；请围绕目标岗位「${roleLabel}」所需的核心能力提问${skillNote}，考察其对岗位的理解、相关基础知识与解决问题的思路。${mix}`
    }
    if (askedCount < 5) {
      return `当前是第 ${round} 问。简历无具体项目，请继续围绕目标岗位「${roleLabel}」的专业能力深入追问（做法、取舍、验证），不要切换到不存在的项目经历。${mix}`
    }
    return `当前是第 ${round} 问，处于基础/技能阶段（基础问题最多 3 个）：可考察一项核心技能的基础理解；接近 8 问后请准备收尾。${mix}`
  }
  if (askedCount < 3) {
    return `当前是第 ${round} 问：自我介绍已完成，请进入简历经历深挖（首段经历最多 3 问）：围绕「${projects[0]?.name || '代表性项目'}」追问细节，可结合候选人自我介绍中提到的点。${mix}`
  }
  if (askedCount < 5) {
    return `当前是第 ${round} 问：请过渡到简历中的其他项目或实习/工作经历提问，不要只盯着第一个项目。${mix}`
  }
  return `当前是第 ${round} 问，处于基础/技能阶段（基础问题最多 3 个）：可考察一项核心技能的基础理解；接近 8 问后请准备收尾。${mix}`
}

// 上下文追问 + 面试计划：项目深挖（≤3 问）→ 换项目/实习 → 基础/技能（≤3 问）→ 兜底池 → 收尾（≥8 问）；全程去重，收尾只问一次
export function followUp({ summary, settings, tier, answer, quality, asked }) {
  const role = resolveRole(summary, settings)
  const kind = roleKind(role)
  const library = topicLibrary(role)
  const topics = quality.topics.length ? quality.topics : detectTopics(answer, role)
  const texts = [...asked]

  // 收尾：已问 ≥8 问后进入收尾（收尾问约在第 9 问）；调用方在收尾回答后弹出结束确认，不会重复追问
  if (asked.size >= 8) return { text: CLOSING_QUESTION, topic: 'closing' }

  const candidates = []
  for (const topicId of topics) {
    const topic = library.find((t) => t.id === topicId)
    if (topic) candidates.push({ text: topic.follow[tier], topic: topicId })
  }

  // 非技术/通用岗不追问底层原理与高并发边界等工程向问题，只保留行为/通用追问角度
  const soft = kind !== 'tech'
  const probeOrder = (quality.length < 50
    ? ['clarify', 'duty', 'result', 'tradeoff', 'retro']
    : quality.metrics === 0
      ? ['result', 'duty', 'tradeoff', 'clarify', 'principle', 'boundary', 'retro']
      : ['duty', 'tradeoff', 'result', 'clarify', 'principle', 'boundary', 'retro']
  ).filter((p) => !soft || (p !== 'principle' && p !== 'boundary'))
  for (const probe of probeOrder) {
    candidates.push({ text: GENERIC_PROBES[probe][tier], topic: probe })
  }
  const fresh = candidates.find((c) => !asked.has(c.text))
  const freshTopic = candidates.find((c) => library.some((t) => t.id === c.topic) && !asked.has(c.text))

  // 通用高频问题插槽（第 4/6/7/8 问附近）：技术岗穿插 2 个、非技术/通用岗 3 个，模拟真实面试官节奏。
  // 前段插槽优先承接候选人回答中的专业主题；后段插槽（≥6 问）保证通用题落地，不被专业追问挤掉。
  const hrQuota = kind === 'tech' ? 2 : 3
  const hrAsked = texts.filter((t) => isGeneralQuestion(t)).length
  if ([3, 5, 6, 7].includes(asked.size) && hrAsked < hrQuota && (!freshTopic || asked.size >= 6)) {
    const hrTexts = GENERAL_QUESTIONS.map((g) => (settings.companyMode === 'company' && settings.company && g.companyText ? g.companyText : g.text))
    const hr = hrTexts.find((t) => !asked.has(t))
    if (hr) return { text: hr, topic: 'general' }
  }

  // 经历推进：自我介绍后（第 2 问）优先承接自我介绍中提到的专业点，否则进入首段经历；
  // 之后每 3 问切换下一段未问到的经历；无经历简历聊岗位理解，不强行要求代表性项目
  const exp = nextExperience(summary, asked)
  if (asked.size === 1) {
    if (freshTopic) return freshTopic
    if (exp) {
      const text = transitionQuestion(exp, tier, true)
      if (!asked.has(text)) return { text, topic: 'transition' }
    } else {
      const roleText = `好的，接下来聊聊岗位本身：你认为「${role || '目标岗位'}」日常主要解决什么问题？你为此做过哪些准备？`
      if (!asked.has(roleText)) return { text: roleText, topic: 'role' }
    }
  }
  if (exp && [4, 7].includes(asked.size)) {
    const text = transitionQuestion(exp, tier)
    if (!asked.has(text)) return { text, topic: 'transition' }
  }
  if (fresh) return fresh
  if (exp) {
    const text = transitionQuestion(exp, tier)
    if (!asked.has(text)) return { text, topic: 'transition' }
  }

  // 基础/技能问题最多 3 个，避免收尾前出现一串句式相同、只换技能名的基础问
  const basicsCount = texts.filter((t) => t.includes('我想了解你的基础')).length
  if (basicsCount < 3) {
    const basics = basicsQuestion(summary, asked, role)
    if (basics && !asked.has(basics)) return { text: basics, topic: 'basics' }
  }

  const fallback = FALLBACK_PROBES.find((t) => !asked.has(t))
  if (fallback) return { text: fallback, topic: 'fallback' }
  // 未达收尾轮数（≥8）时不提前结束：轮换通用追问继续深挖
  const rotate = GENERIC_PROBES[probeOrder[asked.size % probeOrder.length]][tier]
  return { text: rotate, topic: 'fallback' }
}

const clamp = (value) => Math.max(0, Math.min(100, Math.round(value)))
const snippet = (text, max = 90) => (text.length > max ? `${text.slice(0, max)}…` : text)

// 逐轮强度权重：高档位答好加分、低档位答差扣分；不再按最终档位全局缩放
export function roundWeight(tier, qualityScore) {
  if (qualityScore >= 72) return 1 + (tier - 2) * 0.05
  if (qualityScore < 40) return 1 - (4 - tier) * 0.05
  return 1
}

// 单轮证据贡献：敷衍归零、堆砌按 0.2 折算，保底分在维度层统一加
function roundContributions(q) {
  if (q.evasive) return { tech: 0, expr: 0, res: 0 }
  const scale = q.stuffing ? 0.2 : 1
  let tech = (Math.min(30, q.topics.length * 10) + Math.min(28, q.depth * 6) + Math.min(22, q.metrics * 7)) * scale
  let expr = (Math.min(30, q.structure * 8) + (q.length >= 60 && q.length <= 400 ? 22 : q.length >= 30 ? 12 : 2) + Math.min(23, q.topics.length * 6)) * scale
  let res = (Math.min(30, q.depth * 6) + (q.length >= 80 ? 24 : q.length >= 40 ? 16 : q.length >= 15 ? 8 : 0) + Math.min(21, q.structure * 5)) * scale
  // 简洁但切题保底：与 answerQuality 的保底一致，报告维度不再把一句话正确答案计成接近 0
  if (!q.stuffing && q.length < 120 && q.topics.length) {
    tech = Math.max(tech, 48 + q.topics.length * 6)
    expr = Math.max(expr, 32)
    res = Math.max(res, 32)
  }
  return { tech, expr, res }
}

// 证据化评分：逐轮强度加权 + 可选远程语义评估融合；每个维度附计算依据与对话证据
export function scoreSession(rounds, settings, finalTier, summary, assessments = null) {
  if (!rounds.length) return { insufficient: true }
  const byRound = new Map()
  if (Array.isArray(assessments)) {
    for (const a of assessments) {
      if (a && Number.isInteger(a.round) && a.round >= 1 && a.round <= rounds.length) byRound.set(a.round, a)
    }
  }
  const effective = rounds.map((r, i) => {
    const assessment = byRound.get(i + 1) || null
    const blended = assessment ? 0.3 * r.quality.score + 0.7 * assessment.score : r.quality.score
    return { ...r, assessment, blended }
  })
  const weights = effective.map((r) => roundWeight(r.tier, r.blended))
  const weightSum = weights.reduce((sum, w) => sum + w, 0)
  const wavg = (vals) => (weightSum ? vals.reduce((sum, v, i) => sum + v * weights[i], 0) / weightSum : 0)
  const avg = (list) => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : 0)

  const contribs = effective.map((r) => {
    const c = roundContributions(r.quality)
    if (!r.assessment || r.quality.evasive) return c
    // 大模型评分为主（70%）、本地证据为辅（30%）：
    // 简洁但正确的回答（本地关键词少、远程分高）由远程语义主导抬升，而非被本地计量压分。
    const correctness = r.assessment.correctness / 100
    return {
      tech: 0.3 * c.tech + 0.7 * r.assessment.score * (0.5 + 0.5 * correctness),
      expr: 0.3 * c.expr + 0.7 * r.assessment.score,
      res: 0.3 * c.res + 0.7 * r.assessment.score,
    }
  })

  const rawTechnical = clamp(20 + wavg(contribs.map((c) => c.tech)))
  const rawExpression = clamp(25 + wavg(contribs.map((c) => c.expr)))
  const rawResilience = clamp(25 + wavg(contribs.map((c) => c.res)) + Math.min(8, Math.max(0, rounds.length - 1) * 2))
  // 五维画像另两维：量化证据与结构条理，按逐轮量化/结构信号均值计量
  const rawQuantification = clamp(15 + avg(effective.map((r) => Math.min(85, r.quality.metrics * 45))))
  const rawStructure = clamp(15 + avg(effective.map((r) => Math.min(85, r.quality.structure * 28))))

  // 档位作为最终分的加成与上限：高档位答好加分、低档位设分数上限，
  // 使同样回答在高档位得分更高，好坏混合时小白档不再反而偏高（权重归一化会抵消档位效应，故在此显式建模）。
  const avgTier = wavg(effective.map((r) => r.tier))
  const tierCap = Math.min(100, 80 + avgTier * 5)
  const tierBonus = (base) => Math.max(0, avgTier - 1) * 3 * (base / 100)
  const applyTier = (base) => clamp(Math.min(tierCap, base + tierBonus(base)))
  const technical = applyTier(rawTechnical)
  const expression = applyTier(rawExpression)
  const resilience = applyTier(rawResilience)
  const quantification = applyTier(rawQuantification)
  const structure = applyTier(rawStructure)

  const role = resolveRole(summary, settings)
  const metricExamples = isNonTechRole(role) ? '人数、份数、差错率、耗时' : '延迟、成功率、转化率'
  const solid = effective.filter((r) => !r.quality.evasive && !r.quality.stuffing)
  const bestTech = solid.reduce((best, r) => (r.quality.topics.length + r.quality.depth > (best?.quality.topics.length || 0) + (best?.quality.depth || 0) ? r : best), null)
  const bestExpr = solid.reduce((best, r) => (r.quality.structure > (best?.quality.structure || 0) ? r : best), null)
  const followRounds = rounds.slice(1)
  const bestRes = followRounds.length ? effective[effective.length - 1] : effective[0]

  const evidence = {
    technical: bestTech ? { round: effective.indexOf(bestTech) + 1, q: bestTech.q, a: snippet(bestTech.a), note: `命中 ${bestTech.quality.topics.length} 个专业主题、${bestTech.quality.depth} 处深度信号、${bestTech.quality.metrics} 处量化信息${bestTech.assessment ? `；远程语义评估 ${bestTech.assessment.score} 分（正确性 ${bestTech.assessment.correctness}）` : ''}` } : null,
    expression: bestExpr ? { round: effective.indexOf(bestExpr) + 1, q: bestExpr.q, a: snippet(bestExpr.a), note: `使用 ${bestExpr.quality.structure} 个结构连接词，长度 ${bestExpr.quality.length} 字` } : null,
    resilience: bestRes ? { round: effective.indexOf(bestRes) + 1, q: bestRes.q, a: snippet(bestRes.a), note: `第 ${effective.indexOf(bestRes) + 1} 轮${bestRes.tier >= 3 ? '追问下仍' : ''}给出 ${bestRes.quality.length} 字的具体回应` } : null,
  }

  const highlights = []
  const improvements = []
  if (bestTech && bestTech.quality.topics.length) highlights.push({ text: `在「${snippet(bestTech.q, 40)}」中给出了具体方案与专业信号（${bestTech.quality.topics.length} 个专业主题），不是空泛概念。`, round: effective.indexOf(bestTech) + 1 })
  if (bestExpr && bestExpr.quality.structure >= 2) highlights.push({ text: '回答有清晰的结构连接词，面试官能跟上你的叙述顺序。', round: effective.indexOf(bestExpr) + 1 })
  if (followRounds.some((r) => r.quality.length >= 50 && !r.quality.evasive)) highlights.push({ text: '面对连续追问没有回避，仍能展开具体细节。', round: rounds.indexOf(followRounds.find((r) => r.quality.length >= 50 && !r.quality.evasive)) + 1 })
  if (!highlights.length) highlights.push({ text: '完成了本轮练习并给出了回应，这是复盘的起点。', round: 1 })

  const evasiveRounds = rounds.filter((r) => r.quality.evasive)
  if (evasiveRounds.length) improvements.push({ text: `${evasiveRounds.length} 轮回答以「不知道/不清楚」带过。真实面试中可以先说明了解边界，再给出相邻经验或排查思路，避免直接放弃。`, round: rounds.indexOf(evasiveRounds[0]) + 1 })
  const stuffingRounds = rounds.filter((r) => r.quality.stuffing)
  if (stuffingRounds.length) improvements.push({ text: `${stuffingRounds.length} 轮回答疑似关键词堆砌：只有名词和数字，没有完整句子与因果。请用「背景 → 做法 → 结果」把关键词串成真实经历。`, round: rounds.indexOf(stuffingRounds[0]) + 1 })

  const counted = rounds.filter((r) => !r.quality.evasive)
  const weakMetric = counted.filter((r) => r.quality.metrics === 0)
  if (weakMetric.length) improvements.push({ text: `${weakMetric.length} 轮回答缺少量化结果。建议为每段经历补一组改进前后的数据（${metricExamples}等）。`, round: rounds.indexOf(weakMetric[0]) + 1 })
  const weakStructure = counted.filter((r) => r.quality.structure === 0)
  if (weakStructure.length) {
    const label = weakStructure.length / counted.length > 0.5 ? '多数回答' : `${weakStructure.length} 轮回答`
    improvements.push({ text: `${label}没有结构标记。练习用「背景 → 我负责什么 → 我做了什么 → 结果」四步组织语言。`, round: rounds.indexOf(weakStructure[0]) + 1 })
  }
  const shortAnswers = counted.filter((r) => r.quality.length < 50)
  if (shortAnswers.length) improvements.push({ text: `${shortAnswers.length} 轮回答偏短，追问时容易被动。先把一个环节讲透，再扩展。`, round: rounds.indexOf(shortAnswers[0]) + 1 })
  if (!improvements.length) improvements.push({ text: '整体完成度不错。下一步可以在高压档位下练习同一问题，检验表达是否仍然稳定。', round: rounds.length })

  // STAR：优先选有量化结果句、叙述完整的一轮（而非仅关键词最多的一轮），用真实回答重组；缺失信息用“请补充”标出
  const RESULT_RE = /提升|降低|减少|缩短|达到|约|QPS|qps|TPS|tps|ms|毫秒|秒|%|％|倍|万|亿|丢包|成功率|转化率|留存/
  const sentencesOf = (r) => {
    const text = r.a
    // 学生口语常无句末标点、一逗到底：无句号等时退化为按逗号分句，便于 S/T/A/R 各取一段
    const parts = /[。！？!?；;]/.test(text) ? text.split(/[。！？!?；;]/) : text.split(/[，,]/)
    return parts.map((s) => s.trim()).filter(Boolean)
  }
  const narrativeScore = (r) => {
    const hasResult = sentencesOf(r).some((s) => /\d/.test(s) && RESULT_RE.test(s))
    return (hasResult ? 3 : 0) + Math.min(2, r.quality.metrics) + Math.min(2, r.quality.structure) + (r.quality.length >= 80 ? 1 : 0) + r.quality.topics.length + r.quality.depth
  }
  const starRound = solid.length ? solid.reduce((best, r) => (narrativeScore(r) > narrativeScore(best) ? r : best), solid[0]) : effective[0]
  const sentences = sentencesOf(starRound)
  const used = new Set()
  // R 优先锁定量化结果句，避免被 S（情境）的「当时/期间」等词抢占后 R 反而显示「请补充」
  const metricSentence = sentences.find((s) => /\d/.test(s) && RESULT_RE.test(s))
  if (metricSentence) used.add(metricSentence)
  const findSentence = (re) => {
    const hit = sentences.find((s) => !used.has(s) && re.test(s))
    if (hit) used.add(hit)
    return hit
  }
  const projectName = summary?.projects?.[0]?.name
  const S = findSentence(/当时|背景|期间|峰值|场景|项目|平时|在学校|在校|实训|课上|比赛|备赛|活动|那次|有一次/) || (projectName ? `在「${projectName}」项目中。（请补充：当时的业务背景与压力来源）` : '请补充：当时的业务背景、规模与压力来源。')
  const T = findSentence(/我负责|我的任务|我主要|目标是|需要|分工|承担|负责/) || '请补充：你在其中承担的具体任务与目标。'
  const A = findSentence(/使用|通过|实现|设计|采用|做了|引入|优化|我先|然后|接着|调试|核对|检查|整理|联系/) || sentences.find((s) => !used.has(s)) || starRound.a.slice(0, 120) || '请补充：你采取的关键行动与专业手段。'
  const R = metricSentence || findSentence(/最终|结果|提升|降低|保证|达到|转化|最后|完成|顺利|做好|交付|交给/) || `请补充：可量化的结果数据（如${metricExamples}的变化）。`
  const star = { question: starRound.q, round: effective.indexOf(starRound) + 1, S, T, A, R }

  const suggestions = []
  if (weakMetric.length) {
    suggestions.push(summary?.projects?.length
      ? `为简历中每个项目准备一组「改进前 → 改进后」的量化数据（${metricExamples}），并在回答结尾主动给出。`
      : `为每段经历准备一组「改进前 → 改进后」的量化数据（${metricExamples}），并在回答结尾主动给出。`)
  }
  if (weakStructure.length) suggestions.push('用 STAR 结构重练本次代表性问题（见下方优化话术），录音回听，检查重点是否在前 20 秒出现。')
  if (finalTier <= 2) {
    suggestions.push(isJuniorEducation(summary)
      ? '本次在基础档位完成练习。下一步可在「中等模式」下把同一段经历讲得更完整，逐步适应细节追问。'
      : '尝试切换到「高端模式」重练同一问题，适应原理与取舍类追问。')
  } else suggestions.push('本次高压档位下完成练习。建议复盘追问中卡壳的环节，补齐对应原理后再练一轮。')
  if (settings.companyMode === 'company') suggestions.push(`围绕「${settings.role}」岗位的核心能力，各准备一个可深入追问的经历案例。`)

  const topicSet = new Set()
  rounds.forEach((r) => r.quality.topics.forEach((t) => topicSet.add(t)))
  const topicNames = {
    ratelimit: '限流', redis: 'Redis/缓存', concurrency: '高并发', database: '数据库', mq: '消息队列', frontend: '前端工程', distributed: '分布式', testing: '质量保障',
    requirement: '需求分析', data: '数据驱动', growth: '用户增长', competition: '竞品分析', collaboration: '跨团队协作', design: '设计体验', content: '内容运营', sales: '客户销售',
  }

  return {
    insufficient: false,
    scores: { technical, expression, resilience, quantification, structure },
    evidence,
    highlights,
    improvements,
    star,
    suggestions,
    overview: {
      rounds: rounds.length,
      topics: [...topicSet].map((t) => topicNames[t] || t),
      avgQuality: clamp(avg(effective.map((r) => r.blended))),
      roundScores: effective.map((r) => clamp(r.blended)),
      finalTier,
      semanticRounds: byRound.size,
    },
  }
}

export const SATISFACTION_START = 0
export const SATISFACTION_MAX = 100
// 每轮满意度加分：高质量回答 +15 / 良好 +12 / 一般 +7，9 轮以内高质量作答可到 100（AI 代答也能满分），但两三轮不会直接爆满。
export function satisfactionDelta(quality, tier = 2) {
  if (tier <= 1) {
    if (quality.evasive) return -3
    if (quality.stuffing) return -2
    if (quality.score >= 80) return 16
    if (quality.score >= 65) return 13
    if (quality.score >= 50) return 9
    if (quality.score >= 40) return 5
    if (quality.score >= 15) return 2
    return 1
  }
  if (quality.evasive) return -12
  if (quality.stuffing) return -7
  if (quality.score >= 80) return 15
  if (quality.score >= 65) return 12
  if (quality.score >= 50) return 7
  if (quality.score >= 40) return -2
  return -6
}

export function nextSatisfaction(current, quality, tier = 2) {
  return clamp(current + satisfactionDelta(quality, tier))
}

// AI 代答的满意度计分：取模型评分与本地质量分中较高者，避免模型偏保守时优质代答也拿不到高分；
// 仍受敷衍/堆砌判定约束，不会凭空满分。
export function feedbackQuality(quality, { remoteScore = null, assisted = false } = {}) {
  if (!remoteScore || quality.evasive || quality.stuffing) return { quality, remoteScore: null }
  const score = assisted ? Math.max(remoteScore, quality.score ?? 0) : remoteScore
  return { quality, remoteScore: score }
}

export function interviewFeedback(current, quality, { tier = 2, remoteScore = null, demo = false, assisted = false } = {}) {
  const feedbackTier = demo ? 1 : tier
  const scored = feedbackQuality(quality, { remoteScore, assisted })
  const useRemote = scored.remoteScore != null && !quality.evasive && !quality.stuffing
  const evaluated = useRemote ? { ...quality, score: scored.remoteScore } : quality
  const value = nextSatisfaction(current, evaluated, feedbackTier)
  const basis = quality.evasive ? '本地规则：未给出实质回答' : quality.stuffing ? '本地规则：疑似关键词堆砌'
    : `${useRemote ? '模型评估' : '本地规则'}：回答质量 ${evaluated.score}/100`
  return { value, delta: value - current, basis, tier: feedbackTier, celebrate: demo && value === SATISFACTION_MAX }
}

// 自动演示脚本：固定面试官提问与演示回答一一对应（不走远程随机出题，保证每次播放完全一致），
// 问答简单口语化：围绕易懂的页面优化、实习、容量话题，短句表达；首条回答先问候「面试官好」，
// 追问先承接候选人原话；本地质量分均 ≥72，连续作答可把满意度从 50 推到 100 触发入职庆祝。
export const DEMO_QUESTIONS = [
  '你好，我是今天的面试官，简历我看过了，别紧张。先聊聊校园活动平台这个项目，你在里面负责什么？',
  '你刚才说首屏从 3.2 秒优化到 1.1 秒，挺不错的。那你是怎么验证这个效果的呢？',
  '嗯，明白了。再说说你实习的时候，主要做了哪些事情？',
  '最后一个问题，如果以后用户量翻十倍，你觉得系统哪里会先出问题？你打算怎么提前发现？',
]

export const DEMO_ANSWERS = [
  '面试官好。我在这个项目里负责前端页面。当时报名页首屏要 3.2s，打开太慢，用户都走了，所以我做了性能优化。首先用 Webpack 分包，把首屏包从 1.8MB 降到 420KB；然后给报名列表做虚拟滚动，组件加 memo 减少重复渲染；最后图片改成懒加载。优化后首屏 1.1s，报名转化率提升 18%。这里的取舍是虚拟滚动让代码复杂了一点，但相比体验提升值得。我也复盘了为什么之前慢：缺性能埋点，后来补上了监控。',
  '我是用数据验证的。首先用 Lighthouse 跑分，优化前后各测 5 次取平均；然后接了线上真实用户监控，对比首屏时间和报错率，告警阈值设成 2s，超了就通知；最后每周复盘一次数据，确认转化率提升 18% 不是偶然。相比只看本地跑分，线上数据更可信，代价是要多维护一套埋点，我们权衡后觉得必须加。',
  '实习的时候我在一家互联网公司做软件开发，主要参与中后台组件库。我独立负责表格和表单组件，长列表是当时的瓶颈，首先把重复渲染去掉，改成虚拟滚动，1000 行数据渲染从 900ms 降到 120ms；然后给组件补了单元测试，覆盖 30 个场景，之后改代码不怕改坏；最后写了使用文档，同事上手更快。这件事让我明白，性能优化要靠压测和验证，不能凭感觉。',
  '我猜最先出问题的会是数据库。因为用户翻十倍，写入量也翻十倍，单机 MySQL 大概只能扛 1200 TPS，而峰值有 5000 QPS，数据库肯定先成为瓶颈。所以我会先压测摸出上限，然后给热点数据加 Redis 缓存，写库改成消息队列异步削峰；最后加监控告警，延迟超过 200ms 就通知，每周复盘。相比直接分库分表，这样改造成本更低，也更容易回滚。',
]
