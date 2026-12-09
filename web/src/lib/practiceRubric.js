// Keep old rule sets available: a saved comparison must never switch rubrics on one side.
export const PRACTICE_RUBRIC_VERSION = 1

const reason = /(?:因为|考虑到)\s*[^，,。；;：:\s][^。；;]*(?:所以|因此|才|就)|(?:目的是|理由是|原因是|这样可以|是为了)\s*[^，,。；;：:\s]|\b(?:because|so that|which lets us)\s+\S/i
const concreteExample = /(?:比如|例如|举例来说|有一次)[，,：:\s]*[^，,。；;：:\s]+[\s\S]*(?:用了|运行|尝试|发现|处理|返回|发生|出现|做了|负责|假设|会|时)|\b(?:for example|for instance)[:,]?\s+\S.+\b(?:is|are|was|were|does|can|will|would|used)\s+\S/i
const verification = /(?:用|通过|跑|做|检查|对比|观察|监控|统计|回查|测试)[^，,。；;：:]+(?:验证|确认|检验|指标|数据|日志|测试|样本|结果|告警|是否|正确|失败|响应|耗时|率)|\b(?:check|track|monitor|measure|verify|test|compare)\s+(?:the\s+)?\S.*\b(?:logs?|metrics?|rate|time|latency|whether|tests?|results?)\b/i
const action = /(?:我(?:们)?(?:会|先|再|随后|当时|主要|实际){0,2}\s*|(?:首先|然后|接着|再|先|最后)[，,：:\s]*)(?:排查|查|确认|复现|定位|修复|实施|压测|设计|实现|写|用|引入|采用|整理|统计|核对|检查|联系|协调|部署|切换|调整|修改|增加|加入|补|记录|测量|验证|分析|沟通|跑|回滚|逐步|分批|做了|把|将|给)\s*[^，,。；;：:\s]+|\b(?:I|we)\s+(?:would\s+|will\s+|first\s+)?(?:check|run|added?|wrote|built|implemented|used?|moved?|switch(?:ed)?|rollback|roll back|measure|compare|check|inspect|reduce[ds]?|change[ds]?)\s+\S/i

const V1 = {
  project: [
    ['context', '情境与目标', '先交代当时要解决的问题。', /(?:当时|那次|项目(?:的目标|是为了|要解决)|背景是)[，,：:\s]*[^。；;]+(?:需要|遇到|要解决|太慢|导致|存在|来自|目标|不足|为了|不够|只有|就要|[0-9])|(?:目标是|要解决的是)\s*[^，,。；;：:\s]|\b(?:the goal was to|the problem was|we needed to)\s+\S/i],
    ['ownership', '个人职责', '区分你负责的部分与团队工作。', /(?:我(?:在[^，,。；;]{1,20})?(?:主要|独立|当时)?(?:负责|维护|主导|承接)|(?:我的任务|我的分工|我负责的部分)(?:是|包括))\s*[^，,。；;：:\s]|\b(?:I (?:led|owned|was responsible for)|my role was to)\s+\S/i],
    ['action', '关键行动', '说清你实际做了什么。', action],
    ['result', '结果或验证', '说明发生了什么，以及如何知道；没有数据就如实说明。', /(?:从\s*\d[^，,。；;]{0,25}(?:降到|降至|升到|升至|到|缩短到|提高到)\s*\d|(?:降低|提升|增加|减少|缩短|下降|提高|达到)了?\s*\d|(?:最终|结果(?:是)?|上线后|优化后|完成后)[^。；;]*(?:通过|交付|上线|降低|提升|减少|缩短|达到|下降|提高|反馈|复现|恢复|不再|\d)|\b(?:reduced|increased|improved|dropped|fell)\b[^.?!]*(?:\bfrom\b.+\bto\b|\bby\s+\d)|\b(?:the result was|after rollout)\s+\S)/i, verification],
  ],
  concept: [
    ['definition', '概念或区别', '用一句话说明它是什么，或直接指出区别。', /[^，,。；;：:\s]+(?:指的是|指|本质上是|是一种|是指|区别在于|区别是)\s*[^，,。；;：:\s]|(?:定义是|关键区别是)\s*[^，,。；;：:\s]|\b\S+\s+(?:is (?:an?|the)\b|refers to|differs? from|(?:vs\.?|versus)\s+\S+\s+in)\s+\S/i],
    ['mechanism', '原理或推理', '解释为什么会这样，而不只列术语。', /(?:通过|依靠|利用)[^，,。；;]+(?:来|从而|以便|使得|实现|保证|避免)\s*[^，,。；;：:\s]|(?:当|每次)[^，,。；;]+(?:时|后)[，,]?(?:就|会|才|先)\s*[^，,。；;：:\s]|\b(?:works by|achieves this by|which causes)\s+\S/i, reason],
    ['boundary', '示例或适用边界', '给一个例子，或说清在哪些条件下不适用。', concreteExample, /(?:不适用|只适用|适用于|前提是|仅当|局限是|无法保证|例外是)\s*[^，,。；;：:\s]|\b(?:only (?:if|when)|does not apply (?:if|when)|fails when|except when)\s+\S/i],
  ],
  scenario: [
    ['action', '处理步骤', '明确你会先做哪一步。', action],
    ['reason', '优先级或取舍', '说清选择的依据，以及为什么先做它。', /(?:优先|取舍|权衡)[^。；;]*(?:而不是|而非|以免|因为|因此|是为了)\s*[^，,。；;：:\s]|\b(?:prioritize|instead of)\s+\S.*\b(?:because|to avoid)\s+\S/i, reason],
    ['validation', '检查方法', '给出你会观察的信号或验证办法。', verification],
    ['fallback', '失败时的备选', '说清哪个条件触发回退或替代方案。', /(?:如果|一旦|若)[^。；;]*(?:回滚|回退|切换|暂停|降级|转人工|止损|重新评估)[^，,。；;\s]*|\bif\s+\S.*\b(?:roll back|fall back|switch to|escalate|revert)\b/i],
  ],
  general: [
    ['point', '回答要点', '先说你的结论、选择或职责。', /(?:我的(?:回答|结论|观点|选择|目标)(?:是|为)|我(?:认为|倾向于|负责|选择)|最重要的是)\s*[^，,。；;：:\s]|\bI (?:think|prefer|would choose|was responsible for)\s+\S/i, action],
    ['support', '理由或例子', '用一个细节解释你的判断。', reason, concreteExample],
  ],
}

const RUBRICS = { 1: V1 }
const TYPES = new Set(Object.keys(V1))

// Infer from the question, never from answer length or answer keywords.
export function practiceQuestionType(question) {
  if (typeof question !== 'string') return 'general'
  if (/(?:^|[。？！\n])\s*(?:如果|假设|假如|遇到|面对|设想|在.*?情况下)|你会(?:怎么|如何|先)|\b(?:suppose|imagine|what would you do|how would you)\b/i.test(question)) return 'scenario'
  if (/简历|这个项目|该项目|你做的项目|项目中|项目里|你的项目|负责(?:了|过|的|什么|哪)|你们|当时|举一个.*经历|\b(?:your project|your role|your contribution|your experience|were you responsible for)\b/i.test(question)) return 'project'
  if (/什么是|指什么|有何区别|区别是什么|有什么区别|有何不同|有什么不同|概念|原理|机制|怎么理解|如何理解|\b(?:define|what is|what are|difference between|how does|explain the concept)\b/i.test(question)) return 'concept'
  return 'general'
}

// A match means a relevant claim was expressed, not that it was correct. Avoid quoting
// bare labels, refusals, or tentative guesses as if they establish a covered item.
const unknown = /(?:不知道|不清楚|不确定|不太确定|也许|猜测|没(?:有)?(?:做过|测过|验证过|统计过|数据|记录)|未(?:统计|核实|验证|测试)|\b(?:I (?:don't know|am not sure)|not (?:sure|measured|verified)|maybe|my guess)\b)/i

function answerClauses(answer) {
  // A comma can be part of the claim; keep it. Do not split decimal points like 3.2.
  return answer.split(/[。！？；!?;\r\n]+|\.(?=\s|$)/u).map((part) => part.trim()).filter(Boolean)
}

export function assessPracticeAnswer({ question = '', answer = '', round = null, type, rubricVersion = PRACTICE_RUBRIC_VERSION } = {}) {
  const questionText = typeof question === 'string' ? question : ''
  const answerText = typeof answer === 'string' ? answer : ''
  const resolvedType = TYPES.has(type) ? type : practiceQuestionType(questionText)
  const supported = Number.isInteger(rubricVersion) && Object.prototype.hasOwnProperty.call(RUBRICS, rubricVersion)
  const rules = supported ? RUBRICS[rubricVersion][resolvedType] : []
  const clauses = answerClauses(answerText)
  const usable = Boolean(questionText.trim() && clauses.length)
  const uncertain = clauses.some((clause) => unknown.test(clause))
  return {
    question: questionText,
    round,
    type: resolvedType,
    rubricVersion,
    status: !supported ? 'unsupported-rubric' : !usable ? 'unassessed' : 'coverage-only',
    proficiency: 'unassessed',
    items: rules.map(([id, label, prompt, ...patterns]) => {
      const quote = usable ? clauses.find((clause) => !unknown.test(clause) && patterns.some((pattern) => pattern.test(clause))) : undefined
      return {
        id, label, prompt,
        status: quote ? 'quoted' : !usable || uncertain ? 'unknown' : 'not-observed',
        quote: quote || null,
        correctness: quote ? 'unverified' : 'unassessed',
      }
    }),
  }
}

export function comparePracticeAnswers({ question = '', originalAnswer = '', redoAnswer = '', round = null, type, rubricVersion = PRACTICE_RUBRIC_VERSION } = {}) {
  // One question and one rule version are used for both answers; neither side can override them.
  const anchor = { question, round, type, rubricVersion }
  const original = assessPracticeAnswer({ ...anchor, answer: originalAnswer })
  const redo = assessPracticeAnswer({ ...anchor, answer: redoAnswer })
  const comparable = original.status === 'coverage-only' && redo.status === 'coverage-only'
  const covered = (assessment, id) => assessment.items.some((item) => item.id === id && item.status === 'quoted')
  const changed = (target, baseline) => comparable
    ? target.items.find((item) => item.status === 'quoted' && !covered(baseline, item.id)) || null
    : null
  return {
    comparable,
    question: original.question,
    round,
    type: original.type,
    rubricVersion,
    original,
    redo,
    added: changed(redo, original),
    missing: changed(original, redo),
  }
}
