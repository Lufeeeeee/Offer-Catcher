package com.offercatcher.app.agents

import com.offercatcher.app.data.GapItem
import com.offercatcher.app.data.PracticeRecord
import com.offercatcher.app.data.ReportSummary
import com.offercatcher.app.data.RoundSummary
import kotlin.math.roundToInt

/**
 * 本地面试引擎（移植自网页 engine.js / practiceRubric.js / reportCharts.js 的核心部分）：
 * 回答质量评估、地狱模式判定（HELL_PASS_LINE=70，不满意直接淘汰）、五维评分与复盘图表数据。
 */
object InterviewEngine {
    const val HELL_PASS_LINE = 70

    data class Quality(
        val score: Int,
        val length: Int,
        val topics: List<String>,
        val structure: Int,
        val depth: Int,
        val metrics: Int,
        val evasive: Boolean,
        val stuffing: Boolean,
    )

    private val TOPIC_LIBRARY: List<Pair<String, List<String>>> = listOf(
        "ratelimit" to listOf("限流", "令牌桶", "漏桶", "熔断", "降级"),
        "redis" to listOf("redis", "缓存", "lua"),
        "concurrency" to listOf("并发", "峰值", "高并发", "流量", "qps", "tps"),
        "database" to listOf("mysql", "数据库", "索引", "sql", "事务", "分库", "分表", "乐观锁", "悲观锁"),
        "mq" to listOf("kafka", "消息队列", "rabbitmq", "rocketmq", "异步", "削峰"),
        "frontend" to listOf("react", "vue", "前端", "组件", "渲染", "首屏", "typescript", "页面", "性能优化"),
        "distributed" to listOf("分布式", "一致性", "微服务", "rpc", "grpc", "dubbo"),
        "testing" to listOf("测试", "单元测试", "质量", "bug", "缺陷"),
        "requirement" to listOf("需求", "调研", "痛点", "访谈", "prd", "优先级", "用户故事"),
        "data" to listOf("数据", "指标", "转化率", "留存", "漏斗", "dau", "mau", "ab测试", "归因", "埋点"),
        "growth" to listOf("增长", "拉新", "促活", "激活", "裂变", "渠道", "获客", "投放", "roi"),
        "competition" to listOf("竞品", "竞争", "差异化", "定位", "行业"),
        "collaboration" to listOf("跨部门", "协作", "沟通", "推进", "排期", "资源", "对齐", "冲突"),
        "design" to listOf("设计", "交互", "体验", "视觉", "原型", "figma", "可用性"),
        "content" to listOf("内容", "文案", "选题", "传播", "阅读量", "粉丝", "账号", "调性"),
        "sales" to listOf("客户", "成交", "业绩", "回款", "商务", "谈判", "续约", "销售"),
        "teamwork" to listOf("团队", "协作", "配合", "沟通", "同事", "同学", "跨部门", "分歧", "协调"),
        "execution" to listOf("计划", "安排", "优先级", "执行", "推进", "落实", "目标", "任务", "时间", "进度"),
        "learning" to listOf("学习", "自学", "成长", "进步", "培训", "请教", "复盘", "总结", "改进", "反思"),
        "problem" to listOf("困难", "解决", "处理", "应对", "突发", "紧急", "排查", "办法"),
        "service" to listOf("客户", "服务", "用户", "接待", "投诉", "需求", "满意", "耐心"),
        "office" to listOf("表格", "excel", "文档", "报表", "整理", "核对", "归档", "会议", "纪要", "word", "ppt"),
        "ownership" to listOf("责任", "负责", "认真", "细心", "主动", "坚持", "踏实", "诚信", "守时"),
    )
    private val GENERAL_TOPIC_IDS = setOf("teamwork", "execution", "learning", "problem", "service", "office", "ownership")
    private val STRUCTURE_MARKERS = listOf("首先", "其次", "然后", "接着", "最后", "第一", "第二", "一方面", "另一方面", "总的来说", "综上", "因为", "所以", "因此", "于是", "最终")
    private val BASE_DEPTH = listOf("取舍", "权衡", "原理", "为什么", "对比", "相比", "代价", "瓶颈", "验证", "复盘")
    private val GENERAL_DEPTH = listOf("优先级", "复盘", "改进", "协作", "沟通", "主动", "责任", "比如", "例如", "有一次", "那次", "当时", "结果", "验证")
    private val METRIC_RE = Regex("(\\d+(\\.\\d+)?\\s*(%|％|ms|毫秒|秒|s\\b|倍|万|亿|qps|tps|条|次|人|天|小时))|(\\d{2,}(?!\\d)(?!\\s*年))", RegexOption.IGNORE_CASE)
    private val EVASIVE_RE = Regex("(不太清楚|不太了解|不知道|不清楚|不了解|没做过|没接触|没有经验|没经验|不会|忘了|不记得|说不出来|没什么|跳过|pass)", RegexOption.IGNORE_CASE)
    private val FILLER_RE = Regex("(嗯|啊|哦|呃|唉|这个|那个|就是|其实|真的|确实|可能|大概|应该|吧|呢|嘛|了|我|你|他|她)")
    private val GREETING_RE = Regex("(你好|您好|面试官好|老师好|大家好|哈喽|嗨|hello|hi|hey|在吗|在不在|谢谢|感谢|辛苦了|哈哈|呵呵|嘿嘿|嘻嘻|嗯|哦|噢|喔|好的|收到|ok|okay|测试|test|喂|早安|午安|晚安|早上好|下午好|晚上好|拜拜|再见|加油)", RegexOption.IGNORE_CASE)
    private val FUNCTION_RE = Regex("(的|了|我|你|他|她|它|是|在|和|与|及|或|但|而|就|都|也|把|被|让|给|对|从|到|向|按|根据|通过|使用|负责|采用|实现|因为|所以|当时|我们|你们|做|用|去|来|过|着|等|很|更|最)")
    private val GENERAL_Q_RE = Regex("(自我介绍|优点和缺点|最大的优点|最大的缺点|你的优缺点|职业规划|三到五年|为什么选择(我们|这个岗位|应聘)|为什么应聘|求职动机|和同事|和上级|意见不一致|发生矛盾|团队冲突|紧急任务|突然出了重大问题|挫折或失败|最大的挫折|锻炼和成长|怎么开展工作|如何开展工作|还有什么问题|想问我的|期望的薪资|如何看待加班|应对工作压力)")

    fun isHellRejected(quality: Quality, tier: Int = 4): Boolean {
        if (tier != 4) return false
        return quality.evasive || quality.stuffing || quality.score < HELL_PASS_LINE
    }

    private fun detectTopics(text: String, general: Boolean): List<String> {
        val lower = text.lowercase()
        return TOPIC_LIBRARY.filter { (id, keywords) ->
            (!general || id in GENERAL_TOPIC_IDS) && keywords.any { lower.contains(it.lowercase()) }
        }.map { it.first }
    }

    private fun detectEvasive(text: String): Boolean {
        val core = text.replace(Regex("[\\s，。！？、,.!?…：:；;]"), "")
        if (!EVASIVE_RE.containsMatchIn(core)) return false
        val remainder = core.replace(EVASIVE_RE, "").replace(FILLER_RE, "")
        return remainder.length <= 5
    }

    private fun detectNonAnswer(text: String): Boolean {
        val core = text.replace(Regex("[\\s，。！？、,.!?…：:；;~～]"), "")
        if (core.isEmpty()) return true
        val remainder = core.replace(GREETING_RE, "").replace(FILLER_RE, "")
        return remainder.isEmpty()
    }

    private fun keywordCoverage(text: String, topics: List<String>): Int {
        val lower = text.lowercase()
        var covered = 0
        for ((id, keywords) in TOPIC_LIBRARY) {
            if (id !in topics) continue
            for (kw in keywords) {
                var idx = lower.indexOf(kw.lowercase())
                while (idx != -1) {
                    covered += kw.length
                    idx = lower.indexOf(kw.lowercase(), idx + kw.length)
                }
            }
        }
        covered += METRIC_RE.findAll(text).sumOf { it.value.length }
        return minOf(covered, text.length)
    }

    private fun detectStuffing(text: String, topics: List<String>): Boolean {
        if (topics.size < 2) return false
        val density = keywordCoverage(text, topics).toDouble() / maxOf(1, text.length)
        if (density < 0.35) return false
        val functionRatio = FUNCTION_RE.findAll(text).count().toDouble() / maxOf(1, text.length)
        val punctRatio = text.count { it in "，。！？；、,.!?;" }.toDouble() / maxOf(1, text.length)
        return functionRatio < 0.06 && punctRatio < 0.08
    }

    /** 回答质量 0-100：长度、专业主题、结构、量化、深度；敷衍与堆砌强制压分。 */
    fun answerQuality(text: String, question: String = ""): Quality {
        val trimmed = text.trim()
        val length = trimmed.length
        val general = question.isNotEmpty() && GENERAL_Q_RE.containsMatchIn(question)
        val topics = detectTopics(trimmed, general)
        val lower = trimmed.lowercase()
        val structure = STRUCTURE_MARKERS.count { trimmed.contains(it) }
        val depth = (if (general) BASE_DEPTH + GENERAL_DEPTH else BASE_DEPTH).count { lower.contains(it) }
        val metrics = METRIC_RE.findAll(trimmed).count()
        val evasive = detectEvasive(trimmed) || detectNonAnswer(trimmed)
        val stuffing = !evasive && detectStuffing(trimmed, topics)
        val lengthScore = when {
            length < 20 -> 8
            length < 50 -> 22
            length < 120 -> 34
            length <= 400 -> 40
            else -> 32
        }
        var score = minOf(100, lengthScore + minOf(20, topics.size * 7) + minOf(16, structure * 5) + minOf(12, metrics * 4) + minOf(12, depth * 3))
        if (evasive) score = minOf(score, 8)
        else if (stuffing) score = minOf(30, score)
        else if (length < 120 && topics.isNotEmpty()) score = maxOf(score, minOf(74, 58 + topics.size * 6 + minOf(4, depth * 2)))
        else if (general && length in 20 until 120) score = maxOf(score, minOf(74, 55 + topics.size * 6 + minOf(6, depth * 2)))
        return Quality(score, length, topics, structure, depth, metrics, evasive, stuffing)
    }

    // ---------- 复盘可视化（reportCharts.js） ----------
    val DIMENSIONS: List<Pair<String, String>> = listOf(
        "technical" to "专业能力",
        "expression" to "表达逻辑",
        "resilience" to "抗压韧性",
        "quantification" to "量化证据",
        "structure" to "结构条理",
    )

    fun radarPoints(values: List<Int>, radius: Float = 80f, center: Float = 120f): List<Pair<Float, Float>> {
        val list = values.ifEmpty { List(5) { 0 } }
        return list.mapIndexed { index, value ->
            val angle = -Math.PI / 2 + (index * 2 * Math.PI) / list.size
            val r = (value.coerceIn(0, 100) / 100f) * radius
            (center + r * kotlin.math.cos(angle)).toFloat() to (center + r * kotlin.math.sin(angle)).toFloat()
        }
    }

    data class TrendPoint(val round: Int, val score: Int, val x: Float, val y: Float, val assisted: Boolean)

    fun trendPoints(series: List<Int>): List<TrendPoint> {
        if (series.isEmpty()) return emptyList()
        val x0 = 42f
        val x1 = 312f
        val width = x1 - x0
        val step = if (series.size > 1) width / (series.size - 1) else 0f
        return series.mapIndexed { index, score ->
            val x = if (series.size > 1) x0 + index * step else x0 + width / 2
            val y = 118f - (score.coerceIn(0, 100) / 100f) * 100f
            TrendPoint(index + 1, score.coerceIn(0, 100), x, y, false)
        }
    }

    // ---------- 练习标准（practiceRubric.js V1 关键要素） ----------
    private val RUBRIC_PATTERNS: Map<String, List<Pair<String, List<Regex>>>> = mapOf(
        "project" to listOf(
            "情境与目标" to listOf(Regex("(?:当时|那次|项目(?:的目标|是为了|要解决)|背景是)[，,：:\\s]*[^。；;]+(?:需要|遇到|要解决|太慢|导致|存在|来自|目标|不足|为了|不够|只有|就要|[0-9])|(?:目标是|要解决的是)\\s*[^，,。；;：:\\s]")),
            "个人职责" to listOf(Regex("(?:我(?:在[^，,。；;]{1,20})?(?:主要|独立|当时)?(?:负责|维护|主导|承接)|(?:我的任务|我的分工|我负责的部分)(?:是|包括))\\s*[^，,。；;：:\\s]")),
            "关键行动" to listOf(Regex("(?:我(?:们)?(?:会|先|再|随后|当时|主要|实际){0,2}\\s*|(?:首先|然后|接着|再|先|最后)[，,：:\\s]*)(?:排查|查|确认|复现|定位|修复|实施|压测|设计|实现|写|用|引入|采用|整理|统计|核对|检查|联系|协调|部署|切换|调整|修改|增加|加入|补|记录|测量|验证|分析|沟通|跑|回滚|逐步|分批|做了|把|将|给)\\s*[^，,。；;：:\\s]+")),
            "结果或验证" to listOf(
                Regex("(?:从\\s*\\d[^，,。；;]{0,25}(?:降到|降至|升到|升至|到|缩短到|提高到)\\s*\\d|(?:降低|提升|增加|减少|缩短|下降|提高|达到)了?\\s*\\d|(?:最终|结果(?:是)?|上线后|优化后|完成后)[^。；;]*(?:通过|交付|上线|降低|提升|减少|缩短|达到|下降|提高|反馈|复现|恢复|不再|\\d))"),
                Regex("(?:用|通过|跑|做|检查|对比|观察|监控|统计|回查|测试)[^，,。；;：:]+(?:验证|确认|检验|指标|数据|日志|测试|样本|结果|告警|是否|正确|失败|响应|耗时|率)"),
            ),
        ),
        "general" to listOf(
            "回答要点" to listOf(Regex("(?:我的(?:回答|结论|观点|选择|目标)(?:是|为)|我(?:认为|倾向于|负责|选择)|最重要的是)\\s*[^，,。；;：:\\s]")),
            "理由或例子" to listOf(
                Regex("(?:因为|考虑到)\\s*[^，,。；;：:\\s][^。；;]*(?:所以|因此|才|就)|(?:目的是|理由是|原因是|这样可以|是为了)\\s*[^，,。；;：:\\s]"),
                Regex("(?:比如|例如|举例来说|有一次)[，,：:\\s]*[^，,。；;：:\\s]+[\\s\\S]*(?:用了|运行|尝试|发现|处理|返回|发生|出现|做了|负责|假设|会|时)"),
            ),
        ),
        "concept" to listOf(
            "概念或区别" to listOf(Regex("[^，,。；;：:\\s]+(?:指的是|指|本质上是|是一种|是指|区别在于|区别是)\\s*[^，,。；;：:\\s]|(?:定义是|关键区别是)\\s*[^，,。；;：:\\s]")),
            "原理或推理" to listOf(Regex("(?:通过|依靠|利用)[^，,。；;]+(?:来|从而|以便|使得|实现|保证|避免)\\s*[^，,。；;：:\\s]|(?:当|每次)[^，,。；;]+(?:时|后)[，,]?(?:就|会|才|先)\\s*[^，,。；;：:\\s]")),
            "示例或适用边界" to listOf(
                Regex("(?:比如|例如|举例来说|有一次)[，,：:\\s]*[^，,。；;：:\\s]+[\\s\\S]*(?:用了|运行|尝试|发现|处理|返回|发生|出现|做了|负责|假设|会|时)"),
                Regex("(?:不适用|只适用|适用于|前提是|仅当|局限是|无法保证|例外是)\\s*[^，,。；;：:\\s]"),
            ),
        ),
        "scenario" to listOf(
            "处理步骤" to listOf(Regex("(?:我(?:们)?(?:会|先|再|随后|当时|主要|实际){0,2}\\s*|(?:首先|然后|接着|再|先|最后)[，,：:\\s]*)(?:排查|查|确认|复现|定位|修复|实施|压测|设计|实现|写|用|引入|采用|整理|统计|核对|检查|联系|协调|部署|切换|调整|修改|增加|加入|补|记录|测量|验证|分析|沟通|跑|回滚|逐步|分批|做了|把|将|给)\\s*[^，,。；;：:\\s]+")),
            "优先级或取舍" to listOf(Regex("(?:优先|取舍|权衡)[^。；;]*(?:而不是|而非|以免|因为|因此|是为了)\\s*[^，,。；;：:\\s]")),
            "检查方法" to listOf(Regex("(?:用|通过|跑|做|检查|对比|观察|监控|统计|回查|测试)[^，,。；;：:]+(?:验证|确认|检验|指标|数据|日志|测试|样本|结果|告警|是否|正确|失败|响应|耗时|率)")),
            "失败时的备选" to listOf(Regex("(?:如果|一旦|若)[^。；;]*(?:回滚|回退|切换|暂停|降级|转人工|止损|重新评估)[^，,。；;\\s]*")),
        ),
    )
    private val UNKNOWN_RE = Regex("(?:不知道|不清楚|不确定|不太确定|也许|猜测|没(?:有)?(?:做过|测过|验证过|统计过|数据|记录)|未(?:统计|核实|验证|测试))")

    fun questionType(question: String): String {
        return when {
            Regex("(?:^|[。？！\\n])\\s*(?:如果|假设|假如|遇到|面对|设想|在.*?情况下)|你会(?:怎么|如何|先)").containsMatchIn(question) -> "scenario"
            Regex("简历|这个项目|该项目|你做的项目|项目中|项目里|你的项目|负责(?:了|过|的|什么|哪)|你们|当时|举一个.*经历").containsMatchIn(question) -> "project"
            Regex("什么是|指什么|有何区别|区别是什么|有什么区别|有何不同|有什么不同|概念|原理|机制|怎么理解|如何理解").containsMatchIn(question) -> "concept"
            else -> "general"
        }
    }

    /** 统计每轮回答未覆盖的练习要素（与网页 gapProfile 一致的量化/结构/偏短/回避统计）。 */
    fun gapProfile(rounds: List<RoundSummary>): Pair<Int, List<GapItem>> {
        val list = rounds.filter { it.a.isNotBlank() }
        val total = list.size
        if (total == 0) return 0 to emptyList()
        val labels = LinkedHashMap<String, String>()
        val missing = HashMap<String, Int>()
        var noMetric = 0; var noStructure = 0; var short = 0; var evasive = 0; var unassisted = 0
        for (round in list) {
            if (round.evasive) evasive += 1
            if (!round.evasive) {
                unassisted += 1
                if (round.metrics == 0) noMetric += 1
                if (round.structure == 0) noStructure += 1
                if (round.length < 50) short += 1
            }
            val type = questionType(round.q)
            val clauses = round.a.split(Regex("[。！？；!?;\\r\\n]+|(?<=\\d)\\.(?=\\s|$)")).map { it.trim() }.filter { it.isNotEmpty() }
            val usable = round.q.isNotBlank() && clauses.isNotEmpty()
            val uncertain = clauses.any { UNKNOWN_RE.containsMatchIn(it) }
            for ((label, patterns) in RUBRIC_PATTERNS[type].orEmpty()) {
                labels[label] = label
                val quote = if (usable && !uncertain) clauses.any { clause -> patterns.any { it.containsMatchIn(clause) } } else false
                if (!quote) missing[label] = (missing[label] ?: 0) + 1
            }
        }
        val items = mutableListOf<GapItem>()
        for ((label) in labels) {
            val m = missing[label] ?: 0
            items.add(GapItem(id = label, label = label, missing = m, total = total, pct = Math.round(m * 100.0 / total).toInt()))
        }
        if (unassisted > 0) {
            items.add(GapItem("metrics", "缺少量化数据", noMetric, unassisted, Math.round(noMetric * 100.0 / unassisted).toInt()))
            items.add(GapItem("structure", "缺少结构条理", noStructure, unassisted, Math.round(noStructure * 100.0 / unassisted).toInt()))
            items.add(GapItem("short", "回答偏短", short, unassisted, Math.round(short * 100.0 / unassisted).toInt()))
        }
        if (evasive > 0) items.add(GapItem("evasive", "回避/敷衍回答", evasive, total, Math.round(evasive * 100.0 / total).toInt()))
        return total to items.filter { it.missing > 0 }.sortedByDescending { it.pct }
    }

    private fun roundContributions(q: Quality): Triple<Double, Double, Double> {
        if (q.evasive) return Triple(0.0, 0.0, 0.0)
        val scale = if (q.stuffing) 0.2 else 1.0
        var tech = (minOf(30, q.topics.size * 10) + minOf(28, q.depth * 6) + minOf(22, q.metrics * 7)) * scale
        var expr = (minOf(30, q.structure * 8) + (if (q.length in 60..400) 22 else if (q.length >= 30) 12 else 2) + minOf(23, q.topics.size * 6)) * scale
        var res = (minOf(30, q.depth * 6) + (if (q.length >= 80) 24 else if (q.length >= 40) 16 else if (q.length >= 15) 8 else 0) + minOf(21, q.structure * 5)) * scale
        if (!q.stuffing && q.length < 120 && q.topics.isNotEmpty()) {
            tech = maxOf(tech, 48.0 + q.topics.size * 6)
            expr = maxOf(expr, 32.0)
            res = maxOf(res, 32.0)
        }
        return Triple(tech, expr, res)
    }

    private fun roundWeight(tier: Int, qualityScore: Int): Double = when {
        qualityScore >= 72 -> 1 + (tier - 2) * 0.05
        qualityScore < 40 -> 1 - (4 - tier) * 0.05
        else -> 1.0
    }

    private fun clamp(v: Double): Int = maxOf(0, minOf(100, v.roundToInt()))

    /** 五维评分（technical/expression/resilience/quantification/structure），对齐网页 scoreSession 的本地部分。 */
    fun scoreSession(rounds: List<RoundSummary>): Map<String, Int> {
        if (rounds.isEmpty()) return emptyMap()
        val qualities = rounds.map { r ->
            Quality(r.qualityScore, r.length, List(r.topics) { "t" }, r.structure, r.depth, r.metrics, r.evasive, r.stuffing)
        }
        val weights = rounds.mapIndexed { i, r -> roundWeight(r.tier, r.qualityScore) }
        val weightSum = weights.sum()
        fun wavg(vals: List<Double>): Double = if (weightSum > 0) vals.indices.sumOf { vals[it] * weights[it] } / weightSum else 0.0
        fun avg(list: List<Double>): Double = if (list.isEmpty()) 0.0 else list.sum() / list.size
        val contribs = qualities.map { roundContributions(it) }
        val rawTechnical = clamp(20 + wavg(contribs.map { it.first }))
        val rawExpression = clamp(25 + wavg(contribs.map { it.second }))
        val rawResilience = clamp(25 + wavg(contribs.map { it.third }) + minOf(8.0, maxOf(0, rounds.size - 1) * 2.0))
        val rawQuant = clamp(15 + avg(qualities.map { minOf(85.0, it.metrics * 45.0) }))
        val rawStructure = clamp(15 + avg(qualities.map { minOf(85.0, it.structure * 28.0) }))
        val avgTier = wavg(rounds.map { it.tier.toDouble() })
        val tierCap = minOf(100.0, 80 + avgTier * 5)
        fun applyTier(base: Int): Int {
            val bonus = maxOf(0.0, avgTier - 1) * 3 * (base / 100.0)
            return clamp(minOf(tierCap, base + bonus))
        }
        return linkedMapOf(
            "technical" to applyTier(rawTechnical),
            "expression" to applyTier(rawExpression),
            "resilience" to applyTier(rawResilience),
            "quantification" to applyTier(rawQuant),
            "structure" to applyTier(rawStructure),
        )
    }

    fun overall(scores: Map<String, Int>): Int {
        val values = DIMENSIONS.mapNotNull { scores[it.first] }
        return if (values.isEmpty()) 0 else Math.round(values.average()).toInt()
    }

    /** 由练习记录构建复盘摘要（含五维评分、逐轮质量、不足分布与改进建议）。 */
    fun buildReport(practice: List<PracticeRecord>, endedByHell: Boolean = false): ReportSummary {
        val latest = practice.takeLast(5)
        val rounds = latest.mapIndexed { index, rec ->
            val q = answerQuality(rec.answer, rec.question)
            RoundSummary(
                round = index + 1, q = rec.question, a = rec.answer, tier = if (endedByHell) 4 else 2,
                qualityScore = q.score, length = q.length, metrics = q.metrics, structure = q.structure, depth = q.depth,
                topics = q.topics.size, evasive = q.evasive, stuffing = q.stuffing,
            )
        }
        val scores = scoreSession(rounds)
        val (gapTotal, gaps) = gapProfile(rounds)
        val highlights = mutableListOf<String>()
        val improvements = mutableListOf<String>()
        val best = rounds.maxByOrNull { it.qualityScore }
        if (best != null && best.qualityScore >= 60) highlights.add("第 ${best.round} 轮回答相对完整（${best.qualityScore} 分），可以把它作为其他题目的回答模板。")
        val counted = rounds.filter { !it.evasive }
        val noMetric = counted.count { it.metrics == 0 }
        if (noMetric > 0) improvements.add("$noMetric 轮回答缺少量化结果。建议为每段经历补一组改进前后的真实数据。")
        val noStructure = counted.count { it.structure == 0 }
        if (noStructure > 0) improvements.add("$noStructure 轮回答没有结构标记。练习用「背景 → 我负责什么 → 我做了什么 → 结果」四步组织语言。")
        val short = counted.count { it.length < 50 }
        if (short > 0) improvements.add("$short 轮回答偏短，追问时容易被动。先把一个环节讲透，再扩展。")
        val evasive = rounds.count { it.evasive }
        if (evasive > 0) improvements.add("$evasive 轮回答以「不知道/不清楚」带过。真实面试中可以先说明了解边界，再给出相邻经验或排查思路。")
        if (highlights.isEmpty()) highlights.add("完成了本轮练习并给出了回应，这是复盘的起点。")
        if (improvements.isEmpty()) improvements.add("整体完成度不错。下一步可以在更高强度下练习同一问题，检验表达是否仍然稳定。")
        val suggestions = mutableListOf<String>()
        if (noMetric > 0) suggestions.add("为每段经历准备一组「改进前 → 改进后」的量化数据，并在回答结尾主动给出。")
        suggestions.add("用 STAR 结构重练本次代表性问题，录音回听，检查重点是否在前 20 秒出现。")
        suggestions.add("发送「优化我的简历文字」把简历中的经历描述打磨得更具体，再回来重练。")
        return ReportSummary(
            scores = scores, overall = overall(scores), roundScores = rounds.map { it.qualityScore },
            finalTier = if (endedByHell) 4 else 2, highlights = highlights.take(4), improvements = improvements.take(4),
            suggestions = suggestions, gaps = gaps, gapTotal = gapTotal, endedByHell = endedByHell,
        )
    }

    // ---------- 地狱模式话术（不再给第二次机会） ----------
    private val HELL_REJECT = listOf(
        "这个回答没有达到要求。对不起，下一位。",
        "关键证据不足。对不起，下一位。",
        "回答还停留在表面。对不起，下一位。",
        "没有看到可核实的细节。对不起，下一位。",
        "这个回答无法通过。对不起，下一位。",
    )
    private val HELL_GOOD = listOf("这轮回答有依据，可以继续。", "论证清楚，下一问会更深。", "达到了要求，继续保持。")

    fun hellReaction(quality: Quality, roundIndex: Int): String =
        if (isHellRejected(quality, 4)) HELL_REJECT[Math.abs(roundIndex) % HELL_REJECT.size] else HELL_GOOD[Math.abs(roundIndex) % HELL_GOOD.size]

    const val HELL_OPENING = "你好，我是今天的面试官。我的标准比较高：回答不达标我会直接说「对不起，下一位」，不会再给第二次机会。我们开始。"
    const val HELL_FIRST_CORE = "先做个自我介绍。一分钟说清楚你是谁、做过什么、凭什么胜任这个岗位。开始。"
    const val HELL_SYSTEM = "当前为地狱模式：你标准严格、要求很高，追问密集深入，要求量化证据与完整推演，对敷衍或空泛的回答直接指出证据缺口，对事不对人，不得讽刺、贬低、辱骂或人身攻击，也不使用情绪化感叹。回答不满意时你会冷静坚定地说「对不起，下一位」，绝不说「再给一次机会」「算了」「行吧」这类软话——这部分点评由系统统一添加，你只需输出更严格、更具体的追问问题本身，不要安慰或降低要求。"

    // ---------- 满意度（对齐网页 engine.js：高质量 +15 / 良好 +12 / 一般 +7，小白档 +16/+13/+9） ----------
    const val SATISFACTION_START = 0
    const val SATISFACTION_MAX = 100

    fun satisfactionDelta(score: Int, evasive: Boolean = false, stuffing: Boolean = false, tier: Int = 2): Int {
        if (tier <= 1) {
            if (evasive) return -3
            if (stuffing) return -2
            return when {
                score >= 80 -> 16
                score >= 65 -> 13
                score >= 50 -> 9
                score >= 40 -> 5
                score >= 15 -> 2
                else -> 1
            }
        }
        if (evasive) return -12
        if (stuffing) return -7
        return when {
            score >= 80 -> 15
            score >= 65 -> 12
            score >= 50 -> 7
            score >= 40 -> -2
            else -> -6
        }
    }

    /** AI 代答满意度：取模型评分与本地质量分较高者，仍受敷衍/堆砌约束。 */
    fun feedbackScore(localScore: Int, remoteScore: Int?, assisted: Boolean): Int {
        if (remoteScore == null) return localScore
        return if (assisted) maxOf(remoteScore, localScore) else remoteScore
    }

    fun nextSatisfaction(current: Int, score: Int, evasive: Boolean = false, stuffing: Boolean = false, tier: Int = 2): Int =
        (current + satisfactionDelta(score, evasive, stuffing, tier)).coerceIn(0, SATISFACTION_MAX)

    // ---------- 直接进入主题 ----------
    fun topicFromMessage(message: String): String {
        val text = message.trim()
        val labeled = Regex("(?:主题|话题|方向|领域)\\s*[：:]\\s*([^\\n，,。；;]{1,40})").find(text)?.groupValues?.get(1)?.trim()
        if (!labeled.isNullOrBlank()) return labeled
        val direct = Regex("直接(?:问|聊|考|进入|开始)\\s*([^\\n，,。；;]{2,40})").find(text)?.groupValues?.get(1)
        if (direct != null) {
            val value = direct.trim().replace(Regex("^(?:主题|话题|面试|一下|吧|的|我)+"), "").replace(Regex("[。！!？?]+$"), "").trim()
            val generic = Regex("^(?:主题|话题|面试|开始|提问|项目|项目经历|经历|技术|专业|专业问题|岗位|岗位问题)$")
            if (value.isNotEmpty() && !generic.matches(value)) return value.take(40)
        }
        return ""
    }

    /** 直接进入主题的第一问：跳过自我介绍，直接围绕指定主题 / 简历项目 / 岗位技能提问。 */
    fun directTopicQuestion(summaryText: String, skills: List<String>, role: String, tier: Int, topic: String = ""): String {
        val lead = when {
            tier == 4 -> "我们直接进入主题。"
            tier == 3 -> "时间有限，我们直接进入主题。"
            tier == 1 -> "好的，我们直接进入主题，慢慢说就好。"
            else -> "好的，我们直接进入主题。"
        }
        val label = topic.trim()
        if (label.isNotEmpty()) return "${lead}请结合你的实际经历，谈谈你对「$label」的理解，并举一个你亲手处理过的相关案例。"
        val project = Regex("(?:项目经历|项目)\\s*[：:]\\s*\\n?\\s*([^\\n]{2,30})").find(summaryText)?.groupValues?.get(1)?.trim()
        if (!project.isNullOrBlank() && project != "暂无") return "${lead}先聊聊简历里的「$project」：你负责哪一部分，做了哪些关键决定，最后结果如何？"
        val skill = skills.firstOrNull { it.isNotBlank() }
        if (skill != null) return "${lead}你的简历里提到 $skill，请结合一个真实场景说说你用它解决过什么，遇到过哪些问题。"
        return "${lead}请谈谈你对「${role.ifBlank { "目标岗位" }}」日常核心工作的理解，并举一个能体现你能力的实际例子。"
    }

    fun hellPressure(question: String, answer: String): String {
        val focusSource = answer.ifBlank { question }
        val focus = focusSource.replace(Regex("\\s+"), "").take(30)
        val ellipsis = if (focusSource.replace(Regex("\\s+"), "").length > 30) "…" else ""
        return "你刚才说「$focus$ellipsis」。请给出具体数字、你个人的决策依据，以及如果重来一次你会推翻哪一步？"
    }
}
