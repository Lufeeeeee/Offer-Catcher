package com.offercatcher.app.agents

data class Route(
    val agentId: String,
    val skillId: String,
    val reason: String,
    val args: Map<String, String> = emptyMap(),
)

data class RouteContext(
    val hasResume: Boolean = false,
    val hasQuestion: Boolean = false,
    val hasAttachment: Boolean = false,
    val hasPractice: Boolean = false,
)

object Router {
    private val negation = Regex("(?:不要|不用|别|不需要|不想|放弃|取消).{0,6}(?:复盘|审阅|分析|检查|修改|改写|生成|出题|追问|模拟面试|导出)")
    private val resumeGenerateIntent = Regex("(?:生成|制作|新建|起草|写一份|做一份|从头写).{0,12}简历|简历.{0,6}(?:生成|制作|从头写)|^(?:从零制作|开始制作|新建简历|制作简历|生成简历模板)[。！!？?\\s]*$|(?:要|需要|给我|发我|提供|输出).{0,6}简历模板|简历填写模板|(?:怎么|如何)制作简历")
    private val resumeOptimizeIntent = Regex("(?:优化|润色|改写|完善|整理).{0,12}(?:简历内容|简历文字|简历|这段经历|我的经历|项目经历|工作经历|实习经历|教育背景|自我评价|技能)|(?:帮我|请).{0,4}优化(?:一下)?(?:我的)?(?:简历|经历|内容)|(?:优化|润色)这段")
    private val resumeTemplatesIntent = Regex("(?:简历)?模板库|下载.{0,6}(?:简历)?模板|(?:选择|挑选|看看|推荐|查看|有哪些|换个|换一个|换|选择).{0,6}简历模板|简历模板(?:库|推荐|选择|列表|下载)|选.{0,4}模板|换模板|换个模板|模板推荐")
    private val resumeHistoryIntent = Regex("(?:历史简历|以前的简历|简历库|我的简历记录|简历记录|已保存的简历)|^(?:我的简历|查看我的简历|打开我的简历)[。！!？?\\s]*$")
    private val resumeExpandIntent = Regex("(?:字数|内容|经历|自我评价|技能).{0,4}(?:太少|太短|太简单|太简略|不够|不丰富)|(?:写得太?少|写得不够|多写一点|多写点|写详细一点|写长一点|扩充一下|扩写|丰富一下|充实一下)|(?:帮我)?(?:补写|补充|补全|重写|重新写|写一段|写一份).{0,10}(?:项目经历|项目经验|工作经历|工作或实习经历|实习经历|专业技能|技能|自我评价|个人评价|经历|内容)|(?:项目经历|项目经验|工作经历|实习经历|专业技能|自我评价).{0,6}(?:没写|没有写|空着|空白|暂无|不会写|不知道怎么写|帮我写|帮我补|帮我重写)|(?:没有|没写|暂无|空着)(?:项目|实习|工作)?经历.{0,8}(?:帮我|怎么|不会|不知道)|帮我.{0,4}(?:补写|补充|补全|重写)(?:一下)?(?:我的)?简历")
    private val resumeTailorIntent = Regex("(?:(?:按|针对|面向|按照|根据)\\s*[「“\"]?[^「」“”\"，,。；;\\n]{2,24}?[」”\"]?\\s*(?:岗位|职位|方向)?\\s*(?:来)?(?:定制|优化|调整|改写|修改|重写|润色).{0,6}简历|(?:定制|优化|改写|重写|润色).{0,8}简历.{0,8}(?:成|为|到|针对|面向)\\s*[「“\"]?[^「」“”\"，,。；;\\n]{2,24}?[」”\"]?\\s*(?:岗位|职位|方向)|简历.{0,6}按.{0,16}(?:岗位|职位).{0,4}(?:定制|优化|调整)|按岗位(?:定制|优化)简历|岗位定制简历|定制.{0,4}简历.{0,10}(?:目标岗位|岗位|职位)|(?:定制|优化|改写|重写|润色).{0,6}简历.{0,6}(?:岗位|职位)\\s*[：:]\\s*[^，,。；;\\n]{2,24})")
    private val resumeFromInterviewIntent = Regex("(?:根据|结合).{0,12}(?:面试|复盘|练习).{0,12}(?:结果|表现|反馈)?(?:[，,\\s]{0,3})?(?:修改|优化|更新|改写|调整|改).{0,4}简历|(?:面试|复盘).{0,10}(?:结果|反馈)?.{0,8}(?:改|优化|更新).{0,4}简历")
    val hellModeIntent = Regex("地狱模式|高压模式|毒舌面试|毒舌模式")
    private val resumeAnalyzeIntent = Regex("(?:分析|审阅|检查|评估|诊断).{0,12}简历|(?:看一下|看看|检查).{0,5}(?:我的?|当前|这份|这个)简历|简历.{0,12}(?:分析|诊断|检查|审阅|评估)")
    private val resumeModifyIntent = Regex("(?:修改|润色|改一改|改一下|改改).{0,12}(?:简历|项目经历|实习经历|工作经历)|(?:把|将).{0,4}(?:求职意向|姓名|教育背景|联系方式|技能|项目经历|工作经历).{0,20}(?:改为|改成|更新为|修改为)")
    private val jobPrepare = Regex("(?:我要|我想|我准备|打算).{0,4}应聘|应聘.{0,24}(?:帮我)?准备|帮我准备.{0,8}(?:应聘|求职)|一键求职准备|求职材料准备")
    private val jobScreen = Regex("(?:模拟|扮演|作为).{0,6}(?:招聘官|HR|面试官).{0,6}(?:筛选|视角|看)|招聘官.{0,6}(?:筛选|视角|怎么看)|HR.{0,6}(?:筛选|视角|怎么看)|(?:会不会|能否|能)被筛掉|简历筛选")
    private val jobMatch = Regex("(?:我)?(?:适合|匹配|符合).{0,8}(?:这个|该|这份|岗位|职位)|(?:岗位|职位).{0,6}(?:匹配|分析)|匹配度|(?:分析|看看|评估).{0,6}(?:这个|该|这份)?(?:岗位|职位)")
    private val jobParseJd = Regex("(?:解析|分析|拆解).{0,6}(?:JD|岗位描述|职位描述|招聘要求)|JD.{0,4}(?:解析|拆解)|岗位解析")
    private val jobGap = Regex("(?:能力)?差距.{0,6}(?:分析|提升|计划)|提升计划|差距分析|补短板")
    private val jobGreeting = Regex("(?:求职)?打招呼(?:语|话)?|打招呼消息|开场白.{0,4}(?:求职|应聘)")
    private val deepFollow = Regex("深度追问|真实性(?:追问|核实|深度)|追问.{0,4}(?:细节|真实性)|再深入问|深入追问")
    private val interviewPressure = Regex("压力面试|高压面试|地狱模式|毒舌面试|压力追问")
    private val interviewEvaluate = Regex("(?:点评|评价|评估|打分|批改).{0,6}(?:我的)?(?:回答|答案)|(?:我的)?回答.{0,6}(?:点评|评价|怎么样|打几分)")
    private val interviewPlan = Regex("(?:面试)?准备计划|备考计划|面试规划|怎么准备.{0,8}(?:面试|岗位)|面试.{0,6}(?:准备清单|准备步骤)")
    private val interviewHint = Regex("(?:这|那|当前|刚才这|上)一?题.{0,8}(?:怎么答|如何答|怎么回答|怎么思考|给点提示)|(?:给|要|来).{0,6}(?:作答思路|回答思路|提示)|^提示[。！!？?\\s]*$")
    private val interviewFull = Regex("(?:开始|继续|进入|来一场|安排一场|模拟一次).{0,14}(?:面试|面试练习)|(?:完整|一场).{0,4}模拟面试|(?:准备|开始)模拟面试|(?:根据|照着|按).{0,10}简历.{0,6}(?:面试|提问|考我)|(?:面试我|考考我)")
    private val interviewQuick = Regex("(?:出|问|来|给|练).{0,4}(?:一|几|1)?道.{0,4}(?:面试题|题(?:[。！!？?\\s]|$))|(?:快速提问|出题练习)")
    private val interviewDirect = Regex("(?:直接进入主题|直接开始(?:面试|提问|问)|跳过自我介绍|不用自我介绍|免自我介绍|直接(?:问|聊|考)我(?:项目|技术|专业|岗位)|直接(?:问|聊|考)\\s*[：:]?\\s*[^\\n，,。；;]{2,30})")
    private val interviewStart = Regex("^(?:我)?(?:要|想|准备|开始|进入|来一场|安排一场|模拟一次)?\\s*(?:面试|模拟面试|面试练习|完整面试|完整模拟面试)[。！!？?\\s]*$|(?:我要|我想|帮我|请)(?:开始|进行|来一场|安排)?(?:面试|模拟面试)[。！!？?\\s]*$|开始(?:完整)?模拟面试|完整模拟面试")
    private val coachReview = Regex("(?:复盘|总结|点评).{0,14}(?:面试|练习|表现|回答)|(?:面试|练习|回答).{0,10}(?:复盘|点评)|^(?:请|帮我)?复盘(?:一下|吧)?[。！!？?\\s]*$")
    private val coachAdvice = Regex("(?:结合|根据|针对|基于).{0,16}(?:练习|面试|回答).{0,18}(?:建议|怎么改进|如何改进|怎么提升)|(?:这次|上次|最近一次).{0,8}(?:练习|面试).{0,15}(?:改进建议|怎么改进|如何改进)")
    private val coachStarIntent = Regex("STAR.{0,8}(?:优化|改写|重写|润色|整理)|(?:用|按).{0,4}STAR.{0,4}(?:优化|改写|重写|组织)|(?:优化|改写|重写).{0,6}STAR", RegexOption.IGNORE_CASE)
    private val coachWeaknessIntent = Regex("薄弱项|弱项|短板.{0,6}(?:训练|练习|提升)|专项训练")
    private val qaCodeIntent = Regex("(?:解释|讲解|分析|帮我写|写一个|写段|排查|调试|修复).{0,10}(?:代码|函数|报错|bug|算法)|代码(?:报错|错误|问题)|(?:闭包|递归|排序算法|数据结构|时间复杂度)", RegexOption.IGNORE_CASE)
    private val qaCareerIntent = Regex("职业规划|职业发展|职业路径|未来.{0,4}(?:三到五年|3-5年|几年).{0,4}(?:规划|方向)|转行|要不要跳槽|职业选择")
    private val qaSummarizeIntent = Regex("(?:总结|摘要|概括|提炼).{0,6}(?:附件|文件|文档|这份|PDF|Word)|(?:附件|文件|文档).{0,6}(?:总结|摘要|要点)", RegexOption.IGNORE_CASE)
    private val attachmentPrompt = Regex("^(?:请阅读并总结(?:这份)?附件内容[。.]?|请总结(?:这份)?附件|总结附件内容?)[。！!？?\\s]*$")

    private val basicTopics: List<Pair<String, Regex>> = listOf(
        "greeting" to Regex("^(?:你好(?:呀|啊|哇|哦|吗)?|您好|哈喽|嗨|嘿|在吗|早上好|下午好|晚上好|hi|hello|hey)(?:[\\s,.!?，。！？～~、]+(?:你好|hello|hi))*[\\s,.!?，。！？～~、]*$", RegexOption.IGNORE_CASE),
        "thanks" to Regex("^(?:谢啦|(?:谢谢|感谢)(?:你|您)?|多谢|thanks?|thank you)[\\s.!！。]*$", RegexOption.IGNORE_CASE),
        "upload" to Regex("(?:如何|怎么|哪里|在哪|能不能|可以).{0,10}(?:上传|添加|粘贴|上传格式|导入).{0,8}(?:简历|PDF)|(?:简历|PDF).{0,8}(?:怎么|如何|在哪).{0,6}(?:传|添加|导入)|(?:简历|附件).{0,12}(?:支持什么格式|什么格式|必须.?PDF)", RegexOption.IGNORE_CASE),
        "models" to Regex("(?:如何|怎么|在哪|哪里).{0,8}(?:配置|设置|切换|打开).{0,6}(?:模型|设置)|(?:模型|远程接口).{0,8}(?:怎么|如何)(?:配|选|设|切换)|(?:不用|没有|不配置|离线).{0,6}(?:模型|网络).{0,6}(?:能|可以)"),
        "usage" to Regex("怎么用(?:啊|呀|呢)?[？?。！!\\s]*$|(?:怎么|如何).{0,6}(?:使用|上手|创建任务|新建任务)|你们?(?:是谁|能做什么|可以做什么|能帮我什么|有什么功能)|(?:工作台|Offer Catcher).{0,6}(?:用法|功能|做什么)", RegexOption.IGNORE_CASE),
        "intro" to Regex("(?:怎么|如何|怎样|有什么技巧|有什么建议).{0,12}自我介绍|自我介绍.{0,12}(?:怎么|如何|怎样|技巧|建议)"),
        "star" to Regex("\\bSTAR\\b.{0,10}(?:是|怎么|如何|法)|(?:什么是|怎么用|如何用)\\s*STAR\\b|行为面试.{0,10}(?:怎么答|怎么准备)", RegexOption.IGNORE_CASE),
        "resume-tips" to Regex("(?:怎么|如何|怎样).{0,8}(?:写|制作|准备|优化).{0,5}(?:简历|项目经历)|简历.{0,10}(?:怎么写|如何写|写作建议|写作技巧|应该写什么)"),
        "practice" to Regex("(?:怎么|如何|怎样).{0,12}(?:准备|练习|应对).{0,8}(?:面试|笔试)|(?:面试|求职).{0,10}(?:怎么准备|如何准备|怎样准备|如何练习|怎么练习|太紧张)|(?:没有|没什么).{0,4}(?:工作|实习|项目)经历"),
    )

    val basicAnswers: Map<String, String> = mapOf(
        "greeting" to "你好！我可以帮你预览挑选简历模板、优化简历文字、模拟面试、复盘练习和分析岗位，也能回答通用问题。你想从哪一步开始？",
        "thanks" to "不客气！如果还想练一道题或弄清某个步骤，直接告诉我就好。",
        "upload" to "点输入框左侧的回形针，选择 PDF、Word(.docx)、TXT 或 Markdown 附件，再点发送。也可以在「我的简历」里直接编辑简历草稿。",
        "models" to "点左侧抽屉的「系统设置」，可切换共享远程模型或配置自定义模型。共享模型由后端提供，无需填写密钥。",
        "usage" to "直接在输入框描述目标，比如「帮我生成简历」「开始模拟面试」「出一道面试题」；也可以点输入框的「＋」自己选择 Agent 和技能。",
        "intro" to "把自我介绍控制在 1 分钟左右：先说你要应聘的岗位，再用一段真实经历说明你做过什么、结果如何，最后说这段经历与岗位有什么关系。没有可核实的数字，就用具体结果描述。",
        "star" to "STAR 是情境、任务、行动、结果。用一两句交代背景和目标，多说你本人采取了哪些行动，最后给出真实结果或学到的东西。",
        "resume-tips" to "先选目标岗位，只保留能证明岗位所需能力的经历。每条经历写清你做了什么、用了什么方法、产生什么真实结果；没有能核实的数字，不必硬加。",
        "practice" to "先对照岗位要求选两段真实经历，再各练一遍 1 分钟自我介绍和 2 分钟经历回答。录下来检查有没有说清自己的行动和结果，每次只改一个地方。",
        "clarify" to "我还不确定你想做哪一步。你想准备简历、练一道面试题、复盘练习，还是分析目标岗位？",
    )

    fun recognizeBasicTopic(message: String): String? {
        val trimmed = message.trim()
        return basicTopics.firstOrNull { it.second.containsMatchIn(trimmed) }?.first
    }

    fun isResumeFields(message: String): Boolean {
        val value = message.trim()
        if (value.isEmpty()) return false
        if (ResumeIntake.looksLikeIntake(value)) return true
        if (ResumeText.countFields(ResumeIntake.parse(value)) >= 3) return true
        return value.length > 30 && Regex("(?:姓名|求职意向|教育背景|专业技能|项目经历)[：:]").containsMatchIn(value)
    }

    fun classify(message: String, ctx: RouteContext): Route? {
        val text = message.trim()
        if (text.isEmpty()) return null
        if (isResumeFields(text)) return Route("resume", "resume.optimize", "识别到用户填写的简历模板内容")
        val topic = recognizeBasicTopic(text)
        if (topic != null && !ctx.hasAttachment) return Route("basic", "basic.reply", "基础识别", mapOf("topic" to topic))
        if (negation.containsMatchIn(text)) return Route("basic", "basic.reply", "否定请求", mapOf("topic" to "clarify"))

        if (resumeFromInterviewIntent.containsMatchIn(text)) return Route("resume", "resume.fromInterview", "识别到结合复盘优化简历")
        if (resumeTailorIntent.containsMatchIn(text) && !resumeTemplatesIntent.containsMatchIn(text)) return Route("resume", "resume.tailor", "识别到按岗位定制简历")
        if (resumeExpandIntent.containsMatchIn(text) && !text.contains("模板") && !isResumeFields(text) && !(resumeOptimizeIntent.containsMatchIn(text) && !Regex("(?:补写|补充|补全|重写|重新写|没写|暂无|空着|太少|太短|扩写|写详细|多写)").containsMatchIn(text))) return Route("resume", "resume.expand", "识别到扩写补写简历内容")
        if (jobPrepare.containsMatchIn(text)) return Route("job", "job.prepare", "识别到一键求职准备")
        if (jobScreen.containsMatchIn(text)) return Route("job", "job.screen", "识别到模拟招聘官筛选")

        // 简历 Agent：模板 / 优化填写内容 / 模板库下载 / 我的简历。
        val resumeHits = listOfNotNull(
            "resume.templates".takeIf { resumeTemplatesIntent.containsMatchIn(text) },
            "resume.history".takeIf { resumeHistoryIntent.containsMatchIn(text) },
            "resume.optimize".takeIf { resumeOptimizeIntent.containsMatchIn(text) },
            "resume.generate".takeIf { resumeGenerateIntent.containsMatchIn(text) },
        )
        if (resumeHits.isNotEmpty()) {
            if (resumeHits.size > 1 || (Regex("(?:面试|复盘|岗位)").containsMatchIn(text) && Regex("(?:再|然后|并且|同时|以及)").containsMatchIn(text))) {
                return Route("basic", "basic.reply", "存在多个简历相关意图", mapOf("topic" to "clarify"))
            }
            val skillId = resumeHits.first()
            val reason = when (skillId) {
                "resume.templates" -> "识别到简历模板库下载"
                "resume.history" -> "识别到我的简历"
                "resume.optimize" -> "识别到优化简历文字"
                else -> "识别到简历填写模板"
            }
            return Route("resume", skillId, reason)
        }

        if (coachStarIntent.containsMatchIn(text)) return Route("coach", "coach.star", "识别到 STAR 回答优化")
        if (coachWeaknessIntent.containsMatchIn(text)) return Route("coach", "coach.weakness", "识别到薄弱项专项训练")
        if (interviewPressure.containsMatchIn(text)) return Route("interviewer", "interview.pressure", "识别到压力面试追问")
        if (interviewEvaluate.containsMatchIn(text) && !text.contains("复盘")) return Route("interviewer", "interview.evaluate", "识别到回答即时点评")
        if (interviewPlan.containsMatchIn(text) && !text.contains("复盘")) return Route("interviewer", "interview.plan", "识别到面试准备计划")
        if (deepFollow.containsMatchIn(text)) return Route("interviewer", "interview.deep", "识别到真实性深度追问")
        if (jobParseJd.containsMatchIn(text)) return Route("job", "job.jd", "识别到 JD 岗位解析")
        if (jobGap.containsMatchIn(text)) return Route("job", "job.gap", "识别到能力差距与提升计划")
        if (jobGreeting.containsMatchIn(text)) return Route("job", "job.greeting", "识别到求职打招呼语")
        if (jobMatch.containsMatchIn(text) && !text.contains("简历模板")) return Route("job", "job.match", "识别到岗位匹配分析")
        if (interviewHint.containsMatchIn(text)) return Route("interviewer", "interview.hint", "识别到作答思路提示")
        if (coachAdvice.containsMatchIn(text)) return Route("coach", "coach.advice", "识别到针对性建议")
        if (coachReview.containsMatchIn(text)) return Route("coach", "coach.review", "识别到复盘练习")
        if (resumeAnalyzeIntent.containsMatchIn(text)) return Route("resume", "resume.analyze", "识别到简历分析")
        if (resumeModifyIntent.containsMatchIn(text)) return Route("resume", "resume.modify", "识别到修改简历文字")
        if (interviewDirect.containsMatchIn(text)) return Route("interviewer", "interview.direct", "识别到直接进入主题")
        if (interviewStart.containsMatchIn(text) || interviewFull.containsMatchIn(text)) return Route("interviewer", "interview.full", "开始完整模拟面试")
        if (interviewQuick.containsMatchIn(text)) return Route("interviewer", "interview.quick", "识别到出题练习")
        if (qaCodeIntent.containsMatchIn(text)) return Route("qa", "qa.code", "识别到编程与技术解答")
        if (qaCareerIntent.containsMatchIn(text)) return Route("qa", "qa.career", "识别到职业规划咨询")
        if (qaSummarizeIntent.containsMatchIn(text) || (ctx.hasAttachment && attachmentPrompt.containsMatchIn(text))) return Route("qa", "qa.summarize", "识别到附件内容总结")
        return null
    }

    /** 在指定 Agent 模式内，根据消息选择技能。 */
    fun resolveWithinAgent(agentId: String, message: String, ctx: RouteContext): Route {
        val text = message.trim()
        fun r(skillId: String, reason: String = "手动指定 Agent", args: Map<String, String> = emptyMap()) = Route(agentId, skillId, reason, args)
        when (agentId) {
            "qa" -> return r(if (qaSummarizeIntent.containsMatchIn(text) || (ctx.hasAttachment && attachmentPrompt.containsMatchIn(text))) "qa.summarize" else "qa.chat")
            "resume" -> {
                if (resumeFromInterviewIntent.containsMatchIn(text)) return r("resume.fromInterview")
                if (resumeTailorIntent.containsMatchIn(text) && !resumeTemplatesIntent.containsMatchIn(text)) return r("resume.tailor")
                if (isResumeFields(text)) return r("resume.optimize")
                if (resumeExpandIntent.containsMatchIn(text) && !text.contains("模板")) return r("resume.expand")
                if (resumeTemplatesIntent.containsMatchIn(text)) return r("resume.templates")
                if (resumeHistoryIntent.containsMatchIn(text)) return r("resume.history")
                if (resumeOptimizeIntent.containsMatchIn(text)) return r("resume.optimize")
                if (resumeGenerateIntent.containsMatchIn(text)) return r("resume.generate")
                if (resumeAnalyzeIntent.containsMatchIn(text)) return r("resume.analyze")
                if (resumeModifyIntent.containsMatchIn(text) || text.length > 20) return r("resume.modify")
                return r("resume.modify")
            }
            "interviewer" -> {
                if (deepFollow.containsMatchIn(text)) return r("interview.deep")
                if (interviewPressure.containsMatchIn(text)) return r("interview.pressure")
                if (interviewEvaluate.containsMatchIn(text)) return r("interview.evaluate")
                if (interviewPlan.containsMatchIn(text)) return r("interview.plan")
                if (interviewHint.containsMatchIn(text)) return r("interview.hint")
                if (interviewDirect.containsMatchIn(text)) return r("interview.direct")
                if (interviewStart.containsMatchIn(text) || interviewFull.containsMatchIn(text)) return r("interview.full")
                return r("interview.quick")
            }
            "coach" -> {
                if (coachStarIntent.containsMatchIn(text)) return r("coach.star")
                if (coachWeaknessIntent.containsMatchIn(text)) return r("coach.weakness")
                if (coachAdvice.containsMatchIn(text)) return r("coach.advice")
                return r("coach.review")
            }
            "job" -> {
                if (jobScreen.containsMatchIn(text)) return r("job.screen")
                if (jobPrepare.containsMatchIn(text)) return r("job.prepare")
                if (jobParseJd.containsMatchIn(text)) return r("job.jd")
                if (jobGap.containsMatchIn(text)) return r("job.gap")
                if (jobGreeting.containsMatchIn(text)) return r("job.greeting")
                return r("job.match")
            }
        }
        return Route("qa", "qa.chat", "默认问答")
    }

    fun route(message: String, ctx: RouteContext, forcedAgent: String?): Route {
        if (forcedAgent != null && forcedAgent != "auto" && Registry.agent(forcedAgent) != null) {
            // 强制 Agent 下，输入可能直接是简历填写内容
            if (forcedAgent == "resume" && isResumeFields(message)) return Route("resume", "resume.optimize", "识别到用户填写的简历模板内容")
            return resolveWithinAgent(forcedAgent, message, ctx)
        }
        if (ctx.hasAttachment && attachmentPrompt.containsMatchIn(message.trim())) return Route("qa", "qa.summarize", "识别到附件内容总结")
        if (hellModeIntent.containsMatchIn(message)) return Route("interviewer", "interview.full", "识别到地狱模式模拟面试", mapOf("hell" to "1"))
        val local = classify(message, ctx)
        if (local != null) return local
        if (ctx.hasResume && Regex("^(?:帮我|请)?(?:看看|看一下|分析一下|检查一下|读一下)(?:吧)?[。！!？?\\s]*$").matches(message.trim())) {
            return Route("resume", "resume.analyze", "分析当前简历")
        }
        return Route("qa", "qa.chat", "交由 AI 问答")
    }
}
