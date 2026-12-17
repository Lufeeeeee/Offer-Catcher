package com.offercatcher.app.agents

object ResumeIntake {
    val FIELDS: List<Pair<String, String>> = listOf(
        "name" to "姓名",
        "age" to "年龄",
        "intent" to "求职意向",
        "education" to "教育背景",
        "skills" to "专业技能",
        "projectsRaw" to "项目经历",
        "workRaw" to "工作或实习经历",
        "selfEval" to "自我评价",
        "contactRaw" to "联系方式",
    )

    val LABELS: Map<String, String> = mapOf(
        "name" to "姓名", "age" to "年龄", "intent" to "求职意向", "education" to "教育背景",
        "skills" to "专业技能", "projectsRaw" to "项目经历", "workRaw" to "工作或实习经历",
        "selfEval" to "自我评价", "contactRaw" to "联系方式", "templateId" to "模板",
    )

    private val labelToKey: Map<String, String> = FIELDS.associate { (k, v) -> v to k } + mapOf(
        "目标岗位" to "intent", "技能" to "skills", "工作经历" to "workRaw", "实习经历" to "workRaw",
    )

    private val fieldRegex = Regex("^\\s*([^：:\\n]{1,20}?)(?:[（(](?:可选|选填|必填)[）)])?\\s*[：:]\\s*(.*)$")

    fun formatTemplate(info: Map<String, String> = emptyMap()): String =
        FIELDS.joinToString("\n") { (key, label) ->
            val value = info[key] ?: ""
            "$label：${if (value.contains("\n")) "\n$value" else value}"
        }

    fun parseLine(line: String): Pair<String, String>? {
        val m = fieldRegex.find(line) ?: return null
        val key = labelToKey[m.groupValues[1].trim()] ?: return null
        return key to m.groupValues[2]
    }

    fun looksLikeIntake(text: String): Boolean {
        val keys = text.split(Regex("\\r?\\n")).mapNotNull { parseLine(it)?.first }.toSet()
        return keys.size >= 3 || (keys.contains("name") && keys.contains("intent"))
    }

    fun parse(text: String): Map<String, String>? {
        val map = linkedMapOf<String, MutableList<String>>()
        var key: String? = null
        for (line in text.split(Regex("\\r?\\n"))) {
            val f = parseLine(line)
            if (f != null) {
                key = f.first
                map.getOrPut(key) { mutableListOf() }.add(f.second)
            } else if (key != null) {
                map.getValue(key).add(line)
            }
        }
        val info = FIELDS.associate { (id, _) -> id to (map[id]?.joinToString("\n")?.trim() ?: "") }
        if (info["name"].isNullOrBlank()) return null
        return info
    }

    fun buildResumeText(info: Map<String, String>): String {
        val parts = mutableListOf<String>()
        parts.add(info["name"]?.trim()?.ifEmpty { "候选人" } ?: "候选人")
        parts.add("求职意向：${info["intent"]?.trim()?.ifEmpty { "未提及" } ?: "未提及"}")
        parts.add("")
        parts.add("教育背景")
        parts.add(info["education"]?.trim()?.ifEmpty { "未提及" } ?: "未提及")
        parts.add("")
        parts.add("专业技能")
        parts.add(info["skills"]?.trim()?.ifEmpty { "未提及" } ?: "未提及")
        val projects = info["projectsRaw"]?.trim().orEmpty()
        if (projects.isNotEmpty()) { parts.add(""); parts.add("项目经历"); parts.add(projects) }
        val work = info["workRaw"]?.trim().orEmpty()
        if (work.isNotEmpty()) { parts.add(""); parts.add("实习经历"); parts.add(work) }
        val eval = info["selfEval"]?.trim().orEmpty()
        if (eval.isNotEmpty()) { parts.add(""); parts.add("自我评价"); parts.add(eval) }
        return parts.joinToString("\n")
    }

    fun missingFields(info: Map<String, String>): List<String> {
        val missing = mutableListOf<String>()
        if (info["name"].isNullOrBlank()) missing.add("姓名")
        if (info["intent"].isNullOrBlank()) missing.add("求职意向")
        return missing
    }
}
