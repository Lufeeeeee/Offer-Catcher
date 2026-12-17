package com.offercatcher.app

import com.offercatcher.app.agents.Prompts
import com.offercatcher.app.agents.ResumeIntake
import com.offercatcher.app.agents.Router
import com.offercatcher.app.agents.ResumeText
import com.offercatcher.app.agents.ResumeWriting
import com.offercatcher.app.agents.InterviewEngine
import com.offercatcher.app.data.TemplateLibrary
import com.offercatcher.app.agents.RouteContext
import com.offercatcher.app.agents.StreamReveal
import com.offercatcher.app.agents.parseBlocks
import com.offercatcher.app.agents.parseInline
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LogicTest {
    private fun route(msg: String) = Router.route(msg, RouteContext(), null)

    @Test
    fun markdownParsesCodeTableAndList() {
        val md = "# 标题\n\n- 第一项\n- 第二项\n\n```kotlin\nval a = 1\n```\n\n| 列1 | 列2 |\n| --- | --- |\n| a | b |\n\n> 引用"
        val blocks = parseBlocks(md)
        assertTrue(blocks.any { it.type == "heading" && it.level == 1 && it.text == "标题" })
        assertTrue(blocks.any { it.type == "list" && it.items.size == 2 })
        assertTrue(blocks.any { it.type == "code" && it.lang == "kotlin" && it.text == "val a = 1" })
        assertTrue(blocks.any { it.type == "table" && it.headers == listOf("列1", "列2") && it.rows == listOf(listOf("a", "b")) })
        assertTrue(blocks.any { it.type == "quote" && it.text == "引用" })
    }

    @Test
    fun markdownInlineFormats() {
        val tokens = parseInline("这是 **粗体** 和 `code` 以及 [链接](https://example.com)")
        assertTrue(tokens.any { it.type == "strong" && it.text == "粗体" })
        assertTrue(tokens.any { it.type == "code" && it.text == "code" })
        assertTrue(tokens.any { it.type == "link" && it.href == "https://example.com" })
    }

    @Test
    fun resumeIntakeRoundTrip() {
        val template = ResumeIntake.formatTemplate()
        assertTrue(template.contains("姓名："))
        val info = ResumeIntake.parse("姓名：张三\n求职意向：Android 开发\n教育背景：本科\n专业技能：Kotlin\n项目经历：\n项目A · 开发\n负责模块开发")
        assertNotNull(info)
        assertEquals("张三", info!!["name"])
        assertEquals("Android 开发", info["intent"])
        assertTrue(info["projectsRaw"]!!.contains("项目A"))
        assertTrue(ResumeIntake.looksLikeIntake("姓名：张三\n求职意向：后端\n技能：Java"))
        assertTrue(ResumeIntake.buildResumeText(info).contains("求职意向：Android 开发"))
    }

    @Test
    fun routerClassifiesCommonIntents() {
        assertEquals("resume.generate", route("帮我生成简历模板").skillId)
        assertEquals("interviewer", route("请出一道面试题").agentId)
        assertEquals("job", route("帮我分析岗位匹配度").agentId)
        assertEquals("coach", route("复盘最近练习").agentId)
        assertEquals("qa", route("解释一下闭包").agentId)
        assertEquals("basic", route("你好").agentId)
        assertEquals("resume.templates", route("简历模板库").skillId)
        assertEquals("resume.templates", route("下载简历模板").skillId)
        assertEquals("interviewer", route("开始地狱模式面试").agentId)
        assertEquals("interview.full", route("开始地狱模式面试").skillId)
        assertEquals("1", route("开始地狱模式面试").args["hell"])
        assertEquals("interview.full", route("我要面试").skillId)
        assertEquals("interview.full", route("开始模拟面试").skillId)
        assertEquals("interview.direct", route("直接进入主题：Redis 缓存").skillId)
        assertEquals("resume.expand", route("帮我补写项目经历").skillId)
        assertEquals("resume.expand", route("字数太少了，帮我扩写").skillId)
        assertEquals("resume.tailor", route("按 Java 开发工程师岗位定制我的简历").skillId)
        assertEquals("resume.history", route("我的简历").skillId)
        assertEquals("resume.optimize", route("优化我的简历文字").skillId)
        assertEquals("resume.optimize", route("姓名：张三\n求职意向：前端\n专业技能：React").skillId)
        assertEquals("resume.analyze", route("检查一下我的简历").skillId)
        assertEquals("resume.modify", route("把求职意向改为前端工程师").skillId)
    }

    @Test
    fun resumeOptimizeKeepsUserNumbers() {
        val filled = listOf(
            "姓名：林然", "年龄：23", "求职意向：前端工程师", "教育背景：示例大学 | 计算机科学 | 本科",
            "专业技能：React，TypeScript，Vite", "项目经历：订单系统", "负责订单页面重构，首屏加载时间降低 40%",
            "工作或实习经历：示例公司 | 前端实习生", "参与组件库开发，整理 12 个通用组件", "自我评价：认真负责", "联系方式：13800138000",
        ).joinToString("\n")
        val info = ResumeIntake.parse(filled)!!
        assertEquals(9, ResumeText.countFields(info))
        val optimized = ResumeText.optimizeResumeText(info)
        assertTrue(optimized["education"]!!.contains("·"))
        assertTrue(optimized["skills"]!!.contains("前端开发"))
        assertTrue(optimized["projectsRaw"]!!.contains("40%"))
        assertTrue(optimized["selfEval"]!!.contains("求职方向为前端工程师"))
        assertTrue(optimized["workRaw"]!!.contains("12 个通用组件"))
        val outText = ResumeText.formatFields(optimized)
        assertEquals(ResumeText.numbersIn(filled), ResumeText.numbersIn(outText))
        assertEquals(9, ResumeText.countFields(ResumeIntake.parse(outText)))
        assertEquals("23", ResumeIntake.parse(outText)!!["age"])
        // 9 项空模板解析不出字段
        assertEquals(0, ResumeText.countFields(ResumeIntake.parse(ResumeText.FIELDS_TEMPLATE)))
        // 模板下载地址编码
        assertEquals("/templates/docx/%E5%8D%95%E9%A1%B544.docx", TemplateLibrary.downloadUrl("单页44"))
        assertEquals("单页44.docx", TemplateLibrary.fileName("单页44"))
        assertEquals("/templates/pdf/%E5%8D%95%E9%A1%B544.pdf", TemplateLibrary.previewUrl("单页44"))
        assertEquals("/templates/%E5%8D%95%E9%A1%B544.html", TemplateLibrary.htmlUrl("单页44"))
    }

    @Test
    fun resumeExpansionFillsPlaceholdersAndKeepsNumbers() {
        val sparse = listOf(
            "姓名：黄恺杰", "年龄：18", "求职意向：物联网开发工程师", "教育背景：福州软件专业技术学院",
            "专业技能：软件技术", "项目经历：暂无", "工作或实习经历：暂无", "自我评价：表现良好", "联系方式：188888888",
        ).joinToString("\n")
        val info = ResumeIntake.parse(sparse)!!
        val opt = ResumeText.optimizeResumeText(info)
        assertTrue(opt["education"]!!.contains("福州软件专业技术学院"))
        assertTrue(opt["education"]!!.contains("专科"))
        assertTrue(opt["education"]!!.contains("主修课程"))
        assertTrue(opt["skills"]!!.contains("专业基础：软件技术"))
        assertTrue(opt["skills"]!!.contains("MQTT"))
        assertTrue(opt["projectsRaw"]!!.contains("物联网环境监测系统"))
        assertTrue(opt["workRaw"]!!.contains("校内软件技术实训"))
        assertTrue(opt["selfEval"]!!.contains("求职方向为物联网开发工程师"))
        assertTrue(opt["selfEval"]!!.length >= 100)
        val outText = ResumeText.formatFields(opt)
        assertEquals(ResumeText.numbersIn(sparse), ResumeText.numbersIn(outText))
        // 幂等：重复优化不叠加
        assertEquals(ResumeText.formatFields(ResumeText.optimizeResumeText(opt)), outText)
        // refill 指定重写自我评价
        val refilled = ResumeText.optimizeResumeText(info, setOf("selfEval"))
        assertTrue(!refilled["selfEval"]!!.contains("表现良好"))
        assertTrue(refilled["selfEval"]!!.length >= 100)
        // 方向识别
        assertEquals("frontend", ResumeWriting.detectResumeDomain("前端工程师"))
        assertEquals("backend", ResumeWriting.detectResumeDomain("Java 后端开发工程师"))
        assertEquals("design", ResumeWriting.detectResumeDomain("UI 设计师"))
    }

    @Test
    fun interviewSatisfactionAndDirectTopic() {
        assertEquals(15, InterviewEngine.satisfactionDelta(90))
        assertEquals(12, InterviewEngine.satisfactionDelta(70))
        assertEquals(7, InterviewEngine.satisfactionDelta(60))
        assertEquals(-12, InterviewEngine.satisfactionDelta(20, evasive = true))
        assertEquals(16, InterviewEngine.satisfactionDelta(90, tier = 1))
        var sat = 0
        for (i in 0 until 7) sat = InterviewEngine.nextSatisfaction(sat, 90)
        assertEquals(100, sat)
        // AI 代答取较高分
        assertEquals(90, InterviewEngine.feedbackScore(90, 70, assisted = true))
        assertEquals(70, InterviewEngine.feedbackScore(90, 70, assisted = false))
        // 直接进入主题
        assertEquals("Redis 缓存", InterviewEngine.topicFromMessage("直接进入主题：Redis 缓存"))
        assertEquals("", InterviewEngine.topicFromMessage("直接进入主题，开始面试"))
        val q = InterviewEngine.directTopicQuestion("项目经历：订单系统\n负责限流", listOf("Redis"), "后端工程师", 2, "Redis 缓存")
        assertTrue(q.contains("Redis 缓存"))
        assertTrue(!q.contains("自我介绍"))
        val q2 = InterviewEngine.directTopicQuestion("项目经历：订单系统\n负责限流", listOf("Redis"), "后端工程师", 2, "")
        assertTrue(q2.contains("订单系统"))
    }

    @Test
    fun streamRevealCoversWholeText() {
        val text = "你好".repeat(500)
        var shown = ""
        var guard = 0
        while (shown.length < text.length && guard < 10000) {
            shown = StreamReveal.nextRevealedText(text, shown.length)
            guard++
        }
        assertEquals(text, shown)
        assertTrue(guard > 10)
    }

    @Test
    fun parseQuestionPayloadHandlesJsonAndPlain() {
        val (q1, s1) = Prompts.parseQuestionPayload("```json\n{\"question\":\"请介绍一下你自己？\",\"score\":82}\n```")
        assertEquals("请介绍一下你自己？", q1)
        assertEquals(82, s1)
        val (q2, s2) = Prompts.parseQuestionPayload("你最大的优势是什么？")
        assertEquals("你最大的优势是什么？", q2)
        assertNull(s2)
    }

    @Test
    fun hellModeRejectsUnsatisfactoryAnswersWithoutSecondChance() {
        val evasive = InterviewEngine.answerQuality("不知道，没做过", "介绍一下你的项目")
        assertTrue(evasive.evasive)
        assertTrue(InterviewEngine.isHellRejected(evasive, 4))
        val short = InterviewEngine.answerQuality("我做过一个项目", "介绍一下你的项目")
        assertTrue(InterviewEngine.isHellRejected(short, 4))
        val good = InterviewEngine.answerQuality(
            "当时项目目标是提升订单页首屏速度。我负责前端性能优化：首先通过懒加载拆分组件，然后用 Lighthouse 对比优化前后数据，最终首屏加载时间从 3.2 秒降低到 1.1 秒，提升 65%。",
            "介绍一下你的项目")
        assertTrue(good.score >= InterviewEngine.HELL_PASS_LINE)
        assertTrue(!InterviewEngine.isHellRejected(good, 4))
        assertTrue(!InterviewEngine.isHellRejected(short, 2))
        val reaction = InterviewEngine.hellReaction(evasive, 0)
        assertTrue(reaction.contains("对不起，下一位"))
        assertTrue(!reaction.contains("再给") && !reaction.contains("再给你"))
        assertTrue(InterviewEngine.HELL_OPENING.contains("不会再给第二次机会"))
        assertTrue(!InterviewEngine.HELL_SYSTEM.contains("再给一次机会，"))
    }

    @Test
    fun reportChartsDataMatchesScoresAndGaps() {
        val practice = listOf(
            com.offercatcher.app.data.PracticeRecord(id = "1", question = "介绍一下你的项目", answer = "我负责订单页面重构，首先梳理了性能瓶颈，然后通过懒加载优化，首屏加载时间从 3.2 秒降低到 1.1 秒。"),
            com.offercatcher.app.data.PracticeRecord(id = "2", question = "你的优点是什么", answer = "不知道"),
        )
        val report = InterviewEngine.buildReport(practice)
        assertEquals(5, report.scores.size)
        assertTrue(report.overall in 1..100)
        assertEquals(2, report.roundScores.size)
        assertTrue(report.gapTotal == 2)
        assertTrue(report.gaps.any { it.id == "evasive" && it.missing == 1 })
        assertTrue(report.improvements.isNotEmpty())
        val radar = InterviewEngine.radarPoints(listOf(100, 100, 100, 100, 100))
        assertEquals(5, radar.size)
        val trend = InterviewEngine.trendPoints(listOf(40, 80))
        assertEquals(2, trend.size)
        assertTrue(trend[0].y > trend[1].y)
    }
}
