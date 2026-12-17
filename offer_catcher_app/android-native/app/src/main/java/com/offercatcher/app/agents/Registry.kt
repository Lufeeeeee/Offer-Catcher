package com.offercatcher.app.agents

data class Skill(
    val id: String,
    val label: String,
    val description: String,
    val needsText: Boolean = false,
)

data class AgentInfo(
    val id: String,
    val name: String,
    val description: String,
    val skills: List<Skill>,
)

object Registry {
    val AGENTS: List<AgentInfo> = listOf(
        AgentInfo(
            id = "qa", name = "AI 问答", description = "通用问答、求职咨询、编程技术、职业发展与附件总结",
            skills = listOf(
                Skill("qa.chat", "自由问答", "基于多轮上下文自由问答，支持 Markdown、代码块与表格", needsText = true),
                Skill("qa.code", "编程与技术解答", "解释代码、排查报错、给出实现方案与复杂度分析", needsText = true),
                Skill("qa.career", "职业规划咨询", "结合求职目标给出职业发展路径、阶段计划与选择建议", needsText = true),
                Skill("qa.summarize", "附件内容总结", "总结上传的 PDF / Word / TXT 附件，提取要点、关键信息与待办"),
            ),
        ),
        AgentInfo(
            id = "resume", name = "简历助手", description = "提供可预览挑选的简历模板库，并分析简历问题、把你填写的 9 项信息优化为更专业的简历文字",
            skills = listOf(
                Skill("resume.generate", "简历填写模板", "输出 9 项简历填写模板（姓名、年龄、求职意向、教育背景、专业技能、项目经历、工作或实习经历、自我评价、联系方式），你填写后直接优化"),
                Skill("resume.optimize", "优化我的简历文字", "把你填写的 9 项信息优化为更专业的简历文字并输出，可复制到已下载的模板中", needsText = true),
                Skill("resume.templates", "简历模板库", "进入模板库浏览预览 157 款简历模板（Word），挑选喜欢的版式后单独下载，简历由用户自己填写"),
                Skill("resume.analyze", "分析当前简历", "只读审阅当前简历文字，指出阻碍面试的问题及改进建议"),
                Skill("resume.modify", "润色提升简历文字", "按你的要求润色、改写当前简历文字，提升表达与专业度（不替用户制作简历）", needsText = true),
                Skill("resume.history", "我的简历", "查看当前会话已优化的简历文字与模板库下载入口"),
            ),
        ),
        AgentInfo(
            id = "interviewer", name = "模拟面试官 林悦", description = "模拟面试出题、追问、即时点评与作答思路提示",
            skills = listOf(
                Skill("interview.full", "完整模拟面试", "进入独立面试页：选择语境与难度，语音/文字逐轮作答，结束后查看复盘"),
                Skill("interview.quick", "快速提问 / 回答并追问", "出一道面试题，或针对当前题目的回答继续追问"),
                Skill("interview.deep", "真实性深度追问", "针对回答中的细节和真实性做深度追问"),
                Skill("interview.evaluate", "回答即时点评", "点评你的回答，给出亮点、缺失要点与改进方向", needsText = true),
                Skill("interview.pressure", "压力面试追问", "高压追问检验回答的细节、取舍与量化证据", needsText = true),
                Skill("interview.direct", "直接进入主题", "跳过自我介绍，直接围绕项目/技能/指定主题提问"),
                Skill("interview.plan", "面试准备计划", "按目标岗位生成面试准备计划", needsText = true),
                Skill("interview.hint", "作答思路提示", "针对当前面试问题给出作答思路"),
            ),
        ),
        AgentInfo(
            id = "coach", name = "面试复盘教练", description = "复盘练习表现、改进建议、STAR 优化与薄弱项训练",
            skills = listOf(
                Skill("coach.review", "复盘最近练习", "复盘最近一次练习的表现"),
                Skill("coach.advice", "针对性建议问答", "回答面试改进建议类问题", needsText = true),
                Skill("coach.star", "STAR 回答优化", "把回答按情境、任务、行动、结果重新组织", needsText = true),
                Skill("coach.weakness", "薄弱项专项训练", "汇总历史薄弱项，给出针对性训练动作与练习题"),
            ),
        ),
        AgentInfo(
            id = "job", name = "岗位分析助手", description = "JD 解析、岗位匹配、能力差距与招聘官筛选",
            skills = listOf(
                Skill("job.match", "岗位匹配分析", "对照 JD 或岗位要求分析简历匹配度与差距", needsText = true),
                Skill("job.jd", "JD 岗位解析", "解析岗位 JD，提取岗位要求、核心职责与面试考察点", needsText = true),
                Skill("job.gap", "能力差距与提升计划", "对照目标岗位列出待补齐能力，并生成提升计划", needsText = true),
                Skill("job.greeting", "求职打招呼语", "根据简历与目标岗位生成简短版和正式版打招呼语", needsText = true),
                Skill("job.screen", "模拟招聘官筛选", "以招聘官视角给出初筛结论、风险与追问"),
                Skill("job.prepare", "一键求职准备", "多 Agent 协作：读取经历、分析岗位匹配度、诊断简历问题并输出优化后的文字、准备面试题"),
            ),
        ),
        AgentInfo(
            id = "basic", name = "Offer Catcher", description = "回答常见问题，澄清不明确的请求",
            skills = listOf(Skill("basic.reply", "基础问答", "使用指引、求职常识和通用练习建议", needsText = true)),
        ),
    )

    val QA: AgentInfo = AGENTS.first { it.id == "qa" }
    private val map = AGENTS.associateBy { it.id }

    fun agent(id: String?): AgentInfo? = map[id]
    fun skill(agentId: String?, skillId: String?): Skill? = map[agentId]?.skills?.firstOrNull { it.id == skillId }

    fun displayName(agentId: String?): String = when (agentId) {
        "resume" -> "简历助手"
        "interviewer" -> "模拟面试官 林悦"
        "coach" -> "面试复盘教练"
        "job" -> "岗位分析助手"
        "basic" -> "Offer Catcher"
        "router" -> "AI 调度"
        "qa" -> "AI 问答"
        else -> "Offer Catcher"
    }

    fun displayNameWithSuffix(agentId: String?): String = displayName(agentId)

    val MODES: List<Pair<String, String>> = listOf(
        "auto" to "自动调度",
        "qa" to "AI 问答",
        "resume" to "简历助手",
        "interviewer" to "模拟面试",
        "coach" to "面试复盘",
        "job" to "岗位分析",
    )
}
