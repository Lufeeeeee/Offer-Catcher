package com.offercatcher.app.agents

/**
 * 简历文本处理（移植自网页端 resumeText.js）：
 * 解析用户按 9 项模板填写的内容、规范化、优化并输出为可复制文本。
 * 原则：只润色表达与整理结构，保留用户提供的真实信息（数字、学校、公司、时间），不编造经历。
 */
object ResumeText {
    private fun clean(value: String?): String = (value ?: "").replace(Regex("\\s+"), " ").trim()

    fun countFields(info: Map<String, String>?): Int =
        ResumeIntake.FIELDS.count { (id, _) -> clean(info?.get(id)).isNotEmpty() }

    fun numbersIn(text: String?): List<String> =
        Regex("\\d+(?:\\.\\d+)?%?").findAll(text ?: "").map { it.value }.sorted().toList()

    private fun normalizeAge(value: String?): String {
        val trimmed = (value ?: "").trim().replace(Regex("\\s*岁$"), "")
        return if (Regex("^\\d{1,3}$").matches(trimmed) && trimmed.toInt() in 1..120) trimmed.toInt().toString() else ""
    }

    private fun polishExperience(raw: String?): String {
        // 按空行或「标题行 + 描述行」分段；只对已有描述做句式规范化，不添加新的事实或数字。
        val blocks = (raw ?: "").split(Regex("\\n[ \\t]*\\n")).map { it.trim() }.filter { it.isNotEmpty() }
        return blocks.map { block ->
            val lines = block.split("\n").map { it.trim() }.filter { it.isNotEmpty() }
            if (lines.isEmpty()) return@map ""
            val title = lines.first()
            val detail = lines.drop(1)
            val polished = detail.flatMap { line -> line.split(Regex("[；;]+")).map { it.trim() }.filter { it.isNotEmpty() } }
            if (polished.isEmpty()) return@map title
            val body = polished.map { line ->
                var text = line.replace(Regex("^[-*•·]\\s*"), "")
                if (!Regex("^(负责|参与|主导|独立|完成|实现|设计|开发|搭建|优化|推进|组织|协助|使用|通过|根据|针对|重构|编写|维护|分析|解决|提升|降低|减少|增长|推动|落地|制定|管理|协调)").containsMatchIn(text)) {
                    text = "负责$text"
                }
                if (!Regex("[。.!！]$").containsMatchIn(text)) text += "。"
                ResumeWriting.enrichLine(text)
            }
            (listOf(title) + body).joinToString("\n")
        }.filter { it.isNotEmpty() }.joinToString("\n\n")
    }

    private val SKILL_GROUPS: List<Pair<String, Regex>> = listOf(
        "前端开发" to Regex("^(React|Vue|Angular|TypeScript|JavaScript|Next\\.js|HTML|CSS|Tailwind|Webpack|Vite|小程序|Flutter|React Native|前端|网页|H5|Less|Sass|jQuery|Bootstrap|Element|Ant Design)", RegexOption.IGNORE_CASE),
        "后端开发" to Regex("^(Java|Spring|SpringBoot|MyBatis|Python|Django|Flask|Go|Golang|C\\+\\+|C#|Rust|Node\\.js|Redis|MySQL|PostgreSQL|MongoDB|Kafka|RabbitMQ|RocketMQ|Elasticsearch|微服务|分布式|高并发|限流|缓存|消息队列|SQL|Lua|gRPC|Dubbo|后端|服务器)", RegexOption.IGNORE_CASE),
        "工具与运维" to Regex("^(Docker|Kubernetes|K8s|Linux|Nginx|Git|CI/CD|Jenkins|Shell|运维|部署|测试|Jest|Selenium)", RegexOption.IGNORE_CASE),
        "设计与办公" to Regex("^(Photoshop|PS|AI|Illustrator|Axure|Sketch|Figma|XD|CAD|PR|AE|Office|Excel|Word|PowerPoint|PPT|WPS|办公软件|设计|剪辑|摄影)", RegexOption.IGNORE_CASE),
    )

    fun splitSkillTokens(raw: String?): List<String> =
        (raw ?: "").split(Regex("[、,，;；/|·\\n]+"))
            .map { it.replace(Regex("^(熟练掌握|熟练|精通|掌握|了解|熟悉|具备|使用|运用|能够|可以)+"), "").trim() }
            .filter { it.isNotEmpty() && it.length <= 24 }

    fun groupSkills(raw: String?): Pair<List<String>, List<String>> {
        val tokens = splitSkillTokens(raw)
        val buckets = LinkedHashMap<String, MutableList<String>>()
        val other = mutableListOf<String>()
        for (tok in tokens) {
            val group = SKILL_GROUPS.firstOrNull { it.second.containsMatchIn(tok) }
            if (group != null) buckets.getOrPut(group.first) { mutableListOf() }.add(tok) else other.add(tok)
        }
        val lines = mutableListOf<String>()
        for ((label, items) in buckets) lines.add("$label：${items.joinToString("、")}")
        if (other.isNotEmpty()) lines.add("其他技能：${other.joinToString("、")}")
        return lines to tokens
    }

    fun normalizeIntent(raw: String?): String =
        clean(raw).replace(Regex("^(求职意向|求职目标|应聘岗位|目标岗位|意向岗位|意向)[:：\\s]*"), "").trim()

    fun normalizeEducation(raw: String?): List<String> {
        val lines = (raw ?: "").split("\n").map { it.trim() }.filter { it.isNotEmpty() }
        return lines.map { line ->
            val parts = line.split(Regex("[·|]")).map { it.trim() }.filter { it.isNotEmpty() }
            if (parts.size >= 2) parts.joinToString(" · ") else line.replace(Regex("\\s{2,}"), " · ")
        }
    }

    /**
     * 优化 9 项简历内容（移植网页端 resumeText.js）：
     * 规范字段、按方向补全技能分组与教育背景、扩写经历与自我评价；内容为「暂无/没写」时补写参考内容，不新增数字。
     * refill 为需要强制重写的字段（projectsRaw / workRaw / skills / selfEval）。
     */
    fun optimizeResumeText(input: Map<String, String>, refill: Set<String> = emptySet()): Map<String, String> {
        val intent = normalizeIntent(input["intent"])
        val rawEducation = (input["education"] ?: "").trim()
        val rawSkills = (input["skills"] ?: "").trim()
        val skillTokens = splitSkillTokens(rawSkills)
        val majorHint = skillTokens.firstOrNull { ResumeWriting.looksLikeMajor(it) } ?: ""
        val domain = ResumeWriting.detectResumeDomain(intent, rawEducation, rawSkills)
        val age = normalizeAge(input["age"])

        // 教育背景：已有内容整理为「学校 · 专业 · 学历」并补充主修课程；只写学校时按方向补专业/学历
        val education = if (ResumeWriting.isEmptyish(rawEducation)) "" else {
            val normalized = normalizeEducation(rawEducation).joinToString("\n")
            ResumeWriting.expandEducationText(normalized, domain, majorHint, age)
        }

        // 专业技能：用户已按「分类：技能」写法时保留并去重；过少或只写专业名时按方向补全分组
        var skills = ""
        if (refill.contains("skills") || ResumeWriting.isEmptyish(rawSkills)) {
            skills = ResumeWriting.expandSkillsText("", domain, majorHint) ?: ""
        } else {
            val groupedLines = rawSkills.split("\n").map { it.trim() }.filter { Regex("^[^：:\n]{1,12}[：:]\\s*\\S").containsMatchIn(it) }
            if (groupedLines.isNotEmpty()) {
                val seen = LinkedHashMap<String, MutableList<String>>()
                for (line in groupedLines) {
                    val idx = line.indexOfFirst { it == '：' || it == ':' }
                    if (idx < 0) continue
                    val label = line.substring(0, idx).trim()
                    val items = ResumeWriting.splitGroupedSkillItems(line.substring(idx + 1))
                    if (items.isEmpty()) continue
                    val bucket = seen.getOrPut(label) { mutableListOf() }
                    items.forEach { if (it !in bucket) bucket.add(it) }
                }
                skills = seen.entries.joinToString("\n") { "${it.key}：${it.value.joinToString("、")}" }
            } else {
                val expanded = ResumeWriting.expandSkillsText(rawSkills, domain, majorHint)
                if (expanded != null) {
                    skills = expanded
                } else {
                    val (skillLines, tokens) = groupSkills(rawSkills)
                    skills = if (tokens.size >= 3) skillLines.joinToString("\n") else (splitSkillTokens(rawSkills).joinToString("、").ifEmpty { rawSkills })
                }
            }
        }
        // 技能标签行里的技能项（供自我评价引用），跳过「专业基础」与分类前缀
        val skillItemTokens = skills.split("\n").filter { !Regex("^专业基础[：:]").containsMatchIn(it) }
            .flatMap { it.replace(Regex("^[^：:\n]{1,12}[：:]\\s*"), "").split(Regex("[、,，;；]+")) }
            .map { it.trim() }.filter { it.isNotEmpty() && !ResumeWriting.looksLikeMajor(it) }

        // 项目/工作经历：暂无或只有标题时按方向补写参考段落；已有描述做润色扩写；要求重写时按方向重新生成
        val projectsRaw = ResumeWriting.expandExperienceText(polishExperience(if (refill.contains("projectsRaw")) "" else input["projectsRaw"]), "project", domain)
        val workRaw = ResumeWriting.expandExperienceText(polishExperience(if (refill.contains("workRaw")) "" else input["workRaw"]), "work", domain)

        // 自我评价：融合原话、意向与技能，扩写成完整段落；要求重写时按方向生成完整参考段落
        var selfEval = ResumeWriting.expandSelfEvalText(if (refill.contains("selfEval")) "" else input["selfEval"], domain, intent, skillItemTokens)
        if (selfEval.isNotEmpty() && intent.isNotEmpty() && !selfEval.contains(intent)) {
            selfEval = selfEval.replace(Regex("[。.!！]$"), "") + "，求职方向为$intent。"
        }
        val out = linkedMapOf(
            "name" to clean(input["name"]),
            "age" to age,
            "intent" to intent,
            "education" to education,
            "skills" to skills,
            "projectsRaw" to projectsRaw,
            "workRaw" to workRaw,
            "selfEval" to selfEval,
            "contactRaw" to clean(input["contactRaw"]),
        )
        return out.filterValues { it.isNotEmpty() }
    }

    fun formatFields(info: Map<String, String>): String =
        ResumeIntake.FIELDS.joinToString("\n") { (id, label) ->
            val value = (info[id] ?: "").trim()
            "$label：${if (value.contains("\n")) "\n$value" else value}"
        }

    val FIELDS_TEMPLATE: String get() = formatFields(emptyMap())
}
