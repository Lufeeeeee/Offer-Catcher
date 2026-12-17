package com.offercatcher.app.agents

/**
 * 简历内容扩写与补写（移植自网页端 resumeWriting.js）：
 * 在保留用户真实信息的前提下，把过短表达扩写成完整句子；
 * 当用户把某项写成「暂无/没有/留空」时，按求职意向与专业方向补写可修改的参考内容（不新增数字、不编造真实公司/学校）。
 */
object ResumeWriting {
    private val EMPTY_RE = Regex("^(?:无|暂无|没有|无经验|暂无经验|没有经验|暂无项目|暂无实习|暂无工作|待补充|暂无内容|暂无信息|空|n/?a|none|null|[-—–~～.。、/\\\\]+)?$", RegexOption.IGNORE_CASE)
    private val EMPTY_SENTENCE_RE = Regex("^(?:暂无|没有|无)(?:项目经历|项目|实习经历|工作经历|工作经验|实习经验|经验|技能|内容)?[。.!！]?$")

    fun isEmptyish(value: String?): Boolean {
        val text = (value ?: "").replace(Regex("\\s+"), " ").trim()
        if (text.isEmpty()) return true
        if (EMPTY_RE.matches(text)) return true
        return EMPTY_SENTENCE_RE.matches(text)
    }

    // ---------- 方向模板 ----------
    data class DomainTemplate(
        val major: String,
        val courses: String,
        val skillGroups: List<Pair<String, String>>,
        val projectTitle: String,
        val projectBullets: List<String>,
        val workTitle: String,
        val workBullets: List<String>,
        val traits: String,
    )

    private val DOMAINS: Map<String, DomainTemplate> = mapOf(
        "iot" to DomainTemplate(
            major = "物联网应用技术",
            courses = "C 语言程序设计、数据结构、计算机网络、数据库应用、单片机原理与应用、传感器技术、嵌入式系统基础",
            skillGroups = listOf(
                "编程语言" to "C/C++、Python、Java",
                "嵌入式开发" to "单片机、传感器采集、串口通信、实时操作系统基础",
                "物联网协议" to "MQTT、HTTP、TCP/IP、蓝牙、WiFi",
                "开发工具" to "Linux、Git、Keil、Altium Designer",
            ),
            projectTitle = "物联网环境监测系统（课程设计项目）",
            projectBullets = listOf(
                "负责温湿度等环境数据的采集与串口通信调试，完成传感器驱动编写与数据上报逻辑。",
                "使用 MQTT 协议将采集数据上传至云端平台，实现远程查看、历史记录与阈值提醒功能。",
                "参与硬件接线、程序烧录与系统联调，定位并解决数据丢包与通信异常问题，整理项目文档并完成演示汇报。",
            ),
            workTitle = "校内软件技术实训 · 项目成员",
            workBullets = listOf(
                "参与物联网应用开发实训，按模块完成程序编写、功能联调与问题排查，配合小组推进项目进度。",
                "使用 Git 进行版本管理，参与需求拆分与代码评审，整理实训过程文档并形成可复用的开发笔记。",
                "参与嵌入式与物联网综合实践，完成硬件调试、协议通信与系统联调，在真实任务中提升问题定位与协作能力。",
            ),
            traits = "对物联网与嵌入式开发有浓厚兴趣，动手能力强，愿意从底层原理和硬件调试入手打磨技术；做事踏实细致，遇到问题习惯先定位原因再动手解决，具备良好的学习能力、责任心和团队协作意识，能够快速适应新环境并持续积累项目经验。",
        ),
        "frontend" to DomainTemplate(
            major = "计算机科学与技术",
            courses = "数据结构、计算机网络、操作系统、数据库原理、Web 前端开发",
            skillGroups = listOf(
                "前端开发" to "React、Vue、TypeScript、JavaScript、HTML、CSS、Tailwind CSS",
                "工程化与工具" to "Vite、Webpack、Git、Node.js、ESLint",
                "其他技能" to "响应式布局、组件化开发、接口联调、性能优化",
            ),
            projectTitle = "校园服务 Web 应用（课程设计项目）",
            projectBullets = listOf(
                "负责页面结构搭建与组件拆分，使用 React 与 TypeScript 实现核心交互流程。",
                "对接后端接口并处理加载、异常与空状态，优化首屏资源加载与页面渲染性能。",
                "参与需求评审、联调测试与代码走查，整理组件使用文档并完成项目演示汇报。",
            ),
            workTitle = "前端开发实训 · 项目成员",
            workBullets = listOf(
                "参与前端项目开发实训，按模块完成页面开发、接口联调与样式还原，配合团队推进迭代进度。",
                "使用 Git 进行版本管理与代码评审，整理常见问题与开发笔记，提升协作与交付效率。",
                "关注页面性能与交互体验，结合反馈持续调整实现方案，按时完成阶段成果展示。",
            ),
            traits = "关注用户体验与前端工程化实践，习惯用组件化和规范化的方式组织代码；学习能力强，愿意主动钻研新技术，做事认真负责，善于沟通协作，能够在反馈中快速迭代并保证交付质量。",
        ),
        "backend" to DomainTemplate(
            major = "软件技术",
            courses = "数据结构、计算机网络、操作系统、数据库原理、面向对象程序设计、软件工程",
            skillGroups = listOf(
                "编程语言" to "Java、Python、C/C++、SQL",
                "后端框架与中间件" to "Spring Boot、MyBatis、Redis、消息队列",
                "数据库与工具" to "MySQL、Linux、Git、Docker、接口测试",
            ),
            projectTitle = "信息管理系统后端服务（课程设计项目）",
            projectBullets = listOf(
                "负责业务接口设计与实现，完成参数校验、异常处理与权限控制，保证接口行为清晰可靠。",
                "设计数据库表结构与查询语句，结合缓存与分页策略优化接口响应，处理并发访问下的数据一致性。",
                "参与接口联调与测试，记录并修复问题，整理接口文档与部署说明，保障项目顺利演示交付。",
            ),
            workTitle = "后端开发实训 · 项目成员",
            workBullets = listOf(
                "参与后端服务开发实训，按模块完成接口编写、数据建模与联调测试，配合团队推进项目进度。",
                "使用 Git 进行版本管理，参与代码评审与问题排查，整理开发文档与常见问题记录。",
                "关注代码规范与系统稳定性，结合日志定位异常并持续优化实现，按时完成阶段交付。",
            ),
            traits = "具备扎实的编程基础与良好的逻辑思维能力，习惯先理清业务边界和数据流再动手实现；做事踏实负责，遇到问题愿意主动排查根因，具备较强的学习能力和团队协作意识，能够持续积累工程实践经验。",
        ),
        "test" to DomainTemplate(
            major = "软件技术",
            courses = "软件测试基础、数据结构、数据库原理、计算机网络、软件工程",
            skillGroups = listOf(
                "测试基础" to "功能测试、接口测试、测试用例设计、缺陷管理",
                "工具与平台" to "Postman、Jira、Git、Linux、数据库查询",
                "其他技能" to "需求分析、问题定位、测试报告编写",
            ),
            projectTitle = "校园服务系统功能测试（课程设计项目）",
            projectBullets = listOf(
                "负责核心模块测试用例设计，覆盖正常流程、边界条件与异常场景，明确预期结果与验证步骤。",
                "执行功能测试与接口测试，记录并跟踪缺陷直至关闭，整理测试报告与问题清单。",
                "参与需求评审与回归测试，结合日志和数据核对问题原因，推动问题及时修复并完成验收。",
            ),
            workTitle = "软件测试实训 · 项目成员",
            workBullets = listOf(
                "参与软件测试实训，按模块完成用例编写、测试执行与缺陷跟踪，配合团队推进测试进度。",
                "使用 Git 与缺陷管理工具记录过程和结果，整理测试文档与常见问题总结。",
                "关注细节与用户视角，主动补充遗漏场景，按时完成阶段测试任务与成果汇报。",
            ),
            traits = "做事认真细致，有耐心，习惯从用户视角和边界条件发现问题；具备良好的逻辑思维与沟通能力，能够清晰描述问题并跟进闭环，学习能力强，愿意持续补充测试理论与工具实践。",
        ),
        "data" to DomainTemplate(
            major = "数据科学与大数据技术",
            courses = "数据结构、数据库原理、概率论与数理统计、Python 程序设计、数据分析基础",
            skillGroups = listOf(
                "编程语言" to "Python、SQL、C/C++",
                "数据分析" to "数据清洗、数据可视化、统计基础、报表分析",
                "工具" to "Linux、Git、Excel、Pandas",
            ),
            projectTitle = "校园数据统计分析（课程设计项目）",
            projectBullets = listOf(
                "负责数据采集与清洗，处理缺失值和重复数据，整理为可分析的结构化数据。",
                "使用 Python 与 SQL 完成统计分析和可视化展示，输出结论清晰的分析报告。",
                "参与指标口径讨论与结果核对，整理分析过程文档并完成项目汇报。",
            ),
            workTitle = "数据分析实训 · 项目成员",
            workBullets = listOf(
                "参与数据分析实训，按任务完成数据处理、指标统计与可视化图表制作。",
                "使用 Git 管理分析脚本，整理分析过程与结论，配合团队完成阶段汇报。",
                "关注数据口径与结论可解释性，主动核对异常结果并持续改进分析方法。",
            ),
            traits = "对数据分析和问题拆解有浓厚兴趣，逻辑清晰，习惯用数据说话；学习能力强，愿意持续补充统计与编程基础，做事认真负责，具备良好的沟通表达和团队协作意识。",
        ),
        "design" to DomainTemplate(
            major = "视觉传达设计",
            courses = "设计基础、版式设计、色彩构成、交互设计基础、设计软件应用",
            skillGroups = listOf(
                "设计工具" to "Photoshop、Illustrator、Figma、Axure",
                "设计能力" to "版式设计、色彩搭配、界面设计、交互原型",
                "其他技能" to "需求理解、设计规范、方案汇报",
            ),
            projectTitle = "校园活动视觉与界面设计（课程设计项目）",
            projectBullets = listOf(
                "负责活动主视觉与页面版式设计，明确信息层级与视觉风格，输出完整设计稿。",
                "使用 Figma 完成界面原型与交互流程设计，结合反馈持续调整细节与规范。",
                "整理设计说明与素材文件，配合开发还原效果并完成项目展示汇报。",
            ),
            workTitle = "设计实践实训 · 项目成员",
            workBullets = listOf(
                "参与设计实践项目，按需求完成视觉稿与界面原型，配合团队推进方案落地。",
                "整理设计规范与素材库，记录修改过程与反馈意见，提升协作效率。",
                "关注用户体验与细节表达，主动沟通确认需求，按时完成阶段设计任务。",
            ),
            traits = "具备良好的审美与设计表达能力，关注细节与用户体验；学习能力强，愿意主动了解业务与用户需求，善于沟通协作，能够根据反馈持续打磨方案并保证交付质量。",
        ),
        "business" to DomainTemplate(
            major = "工商管理",
            courses = "管理学基础、市场营销、办公软件应用、沟通与协调、数据整理与分析",
            skillGroups = listOf(
                "办公技能" to "Office、Excel、Word、PowerPoint、文档整理",
                "业务能力" to "沟通协调、需求跟进、流程执行、数据整理",
                "其他技能" to "活动策划、客户沟通、报告撰写",
            ),
            projectTitle = "校园活动策划与执行（课程实践项目）",
            projectBullets = listOf(
                "负责活动方案整理与流程安排，明确分工与时间节点，跟进各环节执行情况。",
                "使用表格整理报名信息与反馈数据，输出活动总结与改进建议。",
                "参与现场组织与沟通协调，及时处理突发问题，保障活动顺利完成。",
            ),
            workTitle = "校内实践实训 · 项目成员",
            workBullets = listOf(
                "参与校内实践项目，按分工完成资料整理、沟通对接与进度跟进。",
                "使用办公软件整理文档与数据，配合团队完成阶段汇报与总结。",
                "关注细节与执行效率，主动沟通确认需求，按时完成各项任务。",
            ),
            traits = "做事踏实认真，沟通表达清晰，具备良好的服务意识和执行力；学习能力强，能够快速熟悉业务流程，善于团队协作，愿意在岗位上持续积累经验并主动承担责任。",
        ),
        "software" to DomainTemplate(
            major = "软件技术",
            courses = "C 语言程序设计、数据结构、计算机网络、数据库原理、软件工程",
            skillGroups = listOf(
                "编程语言" to "C/C++、Python、Java",
                "专业基础" to "数据结构、计算机网络、数据库原理、软件工程",
                "工具" to "Linux、Git、Office、常用开发工具",
            ),
            projectTitle = "软件技术综合实践项目（课程设计）",
            projectBullets = listOf(
                "负责需求梳理与功能模块实现，完成代码编写、调试与问题修复。",
                "参与系统联调与测试，记录并跟踪问题，整理项目文档与使用说明。",
                "配合小组完成进度同步与成果展示，结合反馈持续完善功能与体验。",
            ),
            workTitle = "校内软件技术实训 · 项目成员",
            workBullets = listOf(
                "参与软件技术实训，按模块完成功能开发、联调测试与问题排查。",
                "使用 Git 进行版本管理，整理开发文档与常见问题记录。",
                "关注代码规范与交付质量，主动沟通协作，按时完成阶段任务。",
            ),
            traits = "具备扎实的专业基础与较强的学习能力，做事认真负责，遇到问题愿意主动钻研并定位原因；善于沟通协作，能够快速适应新环境，在实践中有意识积累经验并持续提升专业能力。",
        ),
    )

    fun domainTemplate(domain: String): DomainTemplate = DOMAINS[domain] ?: DOMAINS.getValue("software")

    fun detectResumeDomain(intent: String = "", education: String = "", skills: String = ""): String {
        val intentText = intent
        val text = "$intent $skills $education"
        if (Regex("物联网|嵌入式|单片机|硬件|电子|通信|自动化|智能家居|传感器|芯片|机器人").containsMatchIn(intentText)) return "iot"
        if (Regex("前端|网页|小程序|H5|React|Vue|Web").containsMatchIn(intentText)) return "frontend"
        if (Regex("后端|服务端|Java|Python|Go|Node|PHP|全栈|软件工程师|开发工程师").containsMatchIn(intentText)) return "backend"
        if (Regex("测试|质量保障|QA", RegexOption.IGNORE_CASE).containsMatchIn(intentText)) return "test"
        if (Regex("数据|算法|人工智能|机器学习|大数据|BI|分析").containsMatchIn(intentText)) return "data"
        if (Regex("设计|视觉|UI|UX|平面|交互").containsMatchIn(intentText)) return "design"
        if (Regex("产品|运营|市场|销售|行政|文员|人力|人事|客服|财务|教师|助理").containsMatchIn(intentText)) return "business"
        if (Regex("物联网|嵌入式|单片机|硬件|电子|通信|自动化").containsMatchIn(text)) return "iot"
        if (Regex("前端|React|Vue|TypeScript|JavaScript|HTML|CSS").containsMatchIn(text)) return "frontend"
        if (Regex("Java|Spring|MySQL|Redis|后端|Python|Go\\b|Node").containsMatchIn(text)) return "backend"
        if (Regex("数据|算法|人工智能|大数据").containsMatchIn(text)) return "data"
        if (Regex("设计|视觉|UI|UX").containsMatchIn(text)) return "design"
        return "software"
    }

    // 技能字段只写了专业名（如「软件技术」）时判断为「专业」而不是技能
    private val MAJOR_LIKE_RE = Regex("^(?:软件技术|计算机科学与技术|计算机应用技术|物联网应用技术|物联网工程|软件工程|网络工程|电子信息工程|通信工程|自动化|电子信息|计算机|大数据技术|人工智能|数字媒体技术|视觉传达设计|工商管理|市场营销|电子商务|会计|财务管理|汉语言文学)$")

    fun looksLikeMajor(value: String?): Boolean {
        val text = (value ?: "").trim()
        return MAJOR_LIKE_RE.matches(text) || text.endsWith("专业")
    }

    // 从学校名称推断学历层次（只在用户未填写学历时使用）
    fun inferDegree(education: String?): String {
        val text = education ?: ""
        if (Regex("本科|学士").containsMatchIn(text)) return "本科"
        if (Regex("硕士|研究生").containsMatchIn(text)) return "硕士"
        if (Regex("博士").containsMatchIn(text)) return "博士"
        if (Regex("职业技术学院|职业学院|高等专科|专科学校|技师学院|高级技工|专业技术学院|技术学院").containsMatchIn(text)) return "专科"
        if (Regex("大学|学院").containsMatchIn(text)) return "本科"
        if (Regex("中学|高中|职高|中专|技校").containsMatchIn(text)) return "高中"
        return ""
    }

    // ---------- 短句扩写 ----------
    private val ENRICH_RULES: List<Pair<Regex, String>> = listOf(
        Regex("组件库|组件") to "，统一组件接口与命名规范，补充使用说明与示例，提升复用性与协作效率",
        Regex("重构|页面|前端|样式|交互|渲染") to "，梳理页面结构与组件拆分，优化资源加载与渲染流程，提升交互体验与代码可维护性",
        Regex("接口|后端|服务|数据库|缓存|并发|限流|部署") to "，明确接口边界与异常处理，补充必要的校验与日志，保障服务稳定与数据一致",
        Regex("数据采集|温湿度|传感器|驱动|上报|单片机|嵌入式|硬件|通信|联调") to "，完成硬件接线、程序调试与联调测试，整理过程文档并定位解决常见问题",
        Regex("测试|校验|质量|验收|排查|缺陷|问题") to "，完善测试用例与检查清单，及时发现并跟踪问题闭环，保障交付质量",
        Regex("设计|视觉|版式|原型|界面|色彩") to "，结合需求与使用场景打磨细节，输出规范说明并跟进落地效果",
        Regex("单片机|传感器|硬件|物联网|嵌入式|通信|协议|串口") to "，完成硬件接线、程序调试与联调测试，整理过程文档并定位解决常见问题",
        Regex("整理|文档|规范|组件库|素材|资料|数据") to "，统一命名与使用规范，补充说明文档，便于团队复用与后续维护",
        Regex("活动|运营|推广|策划|市场|客户|沟通|协调") to "，拆解目标与执行节奏，跟进反馈并持续优化方案，推动事项顺利落地",
    )
    private const val DEFAULT_ENRICH = "，明确目标与关键步骤，主动沟通协作并跟进结果，确保任务按时高质量完成"
    private val ENRICHED_HINT = Regex("确保任务按时高质量完成|提升交互体验与代码可维护性|保障服务稳定与数据一致|保障交付质量|跟进落地效果|定位解决常见问题|便于团队复用与后续维护|推动事项顺利落地|提升复用性与协作效率|提升问题定位与协作能力")

    fun enrichLine(line: String?, minLength: Int = 30): String {
        val text = (line ?: "").trim()
        if (text.isEmpty()) return ""
        val hasEnd = Regex("[。.!！]$").containsMatchIn(text)
        val body = if (hasEnd) text.dropLast(1) else text
        if (body.length >= minLength || ENRICHED_HINT.containsMatchIn(body)) return if (hasEnd) text else "$text。"
        val addition = ENRICH_RULES.firstOrNull { it.first.containsMatchIn(body) }?.second ?: DEFAULT_ENRICH
        return "$body$addition。"
    }

    // 技能项用「、」连接，避免 C/C++、TCP/IP 被误拆
    fun normalizeSkillItems(items: List<String>): String = items.map { it.trim() }.filter { it.isNotEmpty() }.joinToString("、")

    // 分类行（如「物联网协议：MQTT、HTTP、TCP/IP」）只按顿号/逗号/分号拆分，保留技能名里的斜杠与加号
    fun splitGroupedSkillItems(text: String?): List<String> =
        (text ?: "").split(Regex("[、,，;；\\n]+"))
            .map { it.replace(Regex("^(熟练掌握|熟练|精通|掌握|了解|熟悉|具备|使用|运用|能够|可以)+"), "").trim() }
            .filter { it.isNotEmpty() }

    // 技能扩写：用户写的技能过少或只写了专业名时，按方向补充技能分组；返回 null 表示保留用户原始分组
    fun expandSkillsText(rawSkills: String?, domain: String, majorHint: String = ""): String? {
        val raw = (rawSkills ?: "").trim()
        val template = domainTemplate(domain)
        val groupedLines = raw.split("\n").map { it.trim() }.filter { Regex("^[^：:\\n]{1,12}[：:]\\s*\\S").containsMatchIn(it) }
        if (groupedLines.isNotEmpty()) return null
        val tokens = ResumeText.splitSkillTokens(raw)
        val majorTokens = tokens.filter { looksLikeMajor(it) }
        val realTokens = tokens.filter { !looksLikeMajor(it) }
        val extraMajor = majorHint.ifBlank { majorTokens.firstOrNull() ?: "" }
        if (realTokens.size >= 3) return null
        if (realTokens.isEmpty()) {
            val head = if (extraMajor.isNotBlank()) listOf("专业基础：$extraMajor") else emptyList()
            return (head + template.skillGroups.map { (label, items) -> "$label：${normalizeSkillItems(splitGroupedSkillItems(items))}" }).joinToString("\n")
        }
        val lines = mutableListOf<String>()
        val placed = mutableSetOf<String>()
        for ((label, items) in template.skillGroups) {
            val domainItems = splitGroupedSkillItems(items)
            val lowerDomain = domainItems.map { it.lowercase() }.toSet()
            val hits = realTokens.filter { lowerDomain.contains(it.lowercase()) }
            hits.forEach { placed.add(it.lowercase()) }
            lines.add("$label：${normalizeSkillItems((hits + domainItems).distinct())}")
        }
        val rest = realTokens.filter { !placed.contains(it.lowercase()) }
        if (rest.isNotEmpty()) lines.add("其他技能：${normalizeSkillItems(rest)}")
        return lines.joinToString("\n")
    }

    // 教育背景扩写：只有学校名时补专业/学历（可推断时）并追加主修课程
    fun expandEducationText(rawEducation: String?, domain: String, majorHint: String = "", age: String = ""): String {
        val template = domainTemplate(domain)
        val lines = (rawEducation ?: "").split("\n").map { it.trim() }.filter { it.isNotEmpty() }
        if (lines.isEmpty()) return ""
        val first = lines.first().split(Regex("[·|]")).map { it.trim() }.filter { it.isNotEmpty() }
        val parts = first.toMutableList()
        val school = parts.firstOrNull() ?: ""
        val hasMajor = parts.size >= 2 && !Regex("^(?:本科|专科|硕士|博士|高中|在读|应届)$").matches(parts[1])
        val hasDegree = parts.any { Regex("^(?:本科|专科|硕士|博士|高中|中专|在读|应届)").containsMatchIn(it) }
        if (!hasMajor && majorHint.isNotBlank()) parts.add(majorHint)
        else if (!hasMajor && domain != "software") parts.add(template.major)
        if (!hasDegree) {
            val degree = inferDegree(school)
            if (degree.isNotEmpty()) parts.add(degree)
        }
        if (!hasDegree && parts.none { Regex("在读|应届").containsMatchIn(it) } && (age.toIntOrNull() ?: 0) in 1..20) parts.add("在读")
        val head = parts.joinToString(" · ")
        val rest = lines.drop(1).filter { !Regex("^主修课程").containsMatchIn(it) }
        val existingCourses = lines.filter { Regex("^主修课程").containsMatchIn(it) }
        val out = mutableListOf(head)
        if (existingCourses.isNotEmpty()) out.addAll(existingCourses) else out.add("主修课程：${template.courses}")
        out.addAll(rest)
        return out.joinToString("\n")
    }

    // 自我评价扩写：融合原话、求职意向、技能与方向特质
    fun expandSelfEvalText(rawSelfEval: String?, domain: String, intent: String = "", skillTokens: List<String> = emptyList()): String {
        val template = domainTemplate(domain)
        var user = (rawSelfEval ?: "").trim()
        if (isEmptyish(user)) user = ""
        user = user.replace(Regex("[。.!！]+$"), "")
        val picked = skillTokens.filter { it.isNotBlank() && !looksLikeMajor(it) }.distinct().take(4)
        if (user.isEmpty() && intent.isBlank()) return ""
        if (user.length >= 110 && Regex("求职方向|求职意向").containsMatchIn(user)) return "$user。"
        val parts = mutableListOf<String>()
        if (user.isNotEmpty()) parts.add(user)
        if (intent.isNotBlank()) parts.add("求职方向为$intent")
        if (picked.isNotEmpty()) parts.add("具备${picked.joinToString("、")}等专业技能")
        val head = if (parts.isNotEmpty()) "${parts.joinToString("，")}。" else ""
        val text = "$head${template.traits}"
        return if (text.length > 220) "${text.take(218)}。" else text
    }

    // 项目/工作经历补写：暂无或只有标题时按方向生成参考段落
    fun expandExperienceText(raw: String?, kind: String, domain: String): String {
        val template = domainTemplate(domain)
        val fallbackTitle = if (kind == "project") template.projectTitle else template.workTitle
        val fallbackBullets = if (kind == "project") template.projectBullets else template.workBullets
        val text = (raw ?: "").trim()
        if (isEmptyish(text)) return (listOf(fallbackTitle) + fallbackBullets).joinToString("\n")
        val blocks = text.split(Regex("\\n[ \\t]*\\n")).map { it.trim() }.filter { it.isNotEmpty() }
        return blocks.joinToString("\n\n") { block ->
            val lines = block.split("\n").map { it.trim() }.filter { it.isNotEmpty() }
            val title = lines.first()
            val detail = lines.drop(1)
            if (detail.isEmpty()) (listOf(title) + fallbackBullets.take(2)).joinToString("\n")
            else (listOf(title) + detail).joinToString("\n")
        }
    }

    // 判断文本是否只是系统按方向补写的参考内容
    private val REFERENCE_TITLES = listOf(
        "物联网环境监测系统", "校园服务 Web 应用", "信息管理系统后端服务", "校园服务系统功能测试", "校园数据统计分析",
        "校园活动视觉与界面设计", "校园活动策划与执行", "软件技术综合实践项目",
        "校内软件技术实训", "前端开发实训", "后端开发实训", "软件测试实训", "数据分析实训", "设计实践实训", "校内实践实训",
    )
    fun isReferenceContent(text: String?): Boolean {
        val value = text ?: ""
        return REFERENCE_TITLES.any { value.contains(it) }
    }

    // 原始填写里被补写/扩写的字段（用于提示「哪些是 AI 补写的参考内容」）
    fun generatedResumeParts(input: Map<String, String>): List<String> {
        val parts = mutableListOf<String>()
        if (isEmptyish(input["projectsRaw"])) parts.add("项目经历")
        if (isEmptyish(input["workRaw"])) parts.add("工作或实习经历")
        val rawSkills = input["skills"] ?: ""
        val skillTokens = ResumeText.splitSkillTokens(rawSkills.replace(Regex("[^\\n：:]+[：:]"), "")).filter { !looksLikeMajor(it) }
        if (isEmptyish(rawSkills) || skillTokens.size < 3) parts.add("专业技能")
        if (isEmptyish(input["selfEval"]) || (input["selfEval"] ?: "").trim().length < 40) parts.add("自我评价")
        return parts
    }
}
