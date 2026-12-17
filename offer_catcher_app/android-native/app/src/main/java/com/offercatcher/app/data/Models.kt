package com.offercatcher.app.data

import com.google.gson.annotations.SerializedName

const val DEFAULT_BASE_URL = "https://59.110.70.148:8081/"

// ---------- 后端 DTO ----------
data class HealthDto(val ok: Boolean = false, val service: String = "", val templates: Int = 0)

data class AiConfigInner(val available: Boolean = false)
data class AiConfigDto(val config: AiConfigInner? = null)

data class ApiMessage(val role: String, val content: String)
data class ChatRequest(val messages: List<ApiMessage>, val temperature: Double = 0.7)
data class ChatResponse(val text: String = "")

data class TemplateDto(
    val id: String = "",
    val name: String = "",
    val originalName: String = "",
    val catalogNo: Int = 0,
    val colorFamily: String = "",
    val density: String = "",
    val pageW: Int = 0,
    val pageH: Int = 0,
    val color: String = "",
    val downloadUrl: String = "",
    val fileName: String = "",
    val previewUrl: String = "",
    val htmlUrl: String = "",
)

data class GenerateRequest(val templateId: String, val info: Map<String, String>)
data class RenderResumeDto(val docx: String = "", val pdf: String = "", val renderer: String = "")

data class AppVersionDto(
    val ok: Boolean = false,
    val versionCode: Int = 0,
    val versionName: String = "",
    val apkUrl: String = "/OfferCatcher.apk",
    val releaseNotes: List<String> = emptyList(),
    val force: Boolean = false,
    val publishedAt: String? = null,
)

data class ApiErrorBody(val error: String = "", val code: String = "")

// ---------- 会话与消息 ----------
data class ChatMessage(
    val id: String,
    val role: String, // user / assistant / system
    val kind: String = "text", // text / question / handoff / templates / resume-preview / document / job-match / coach-summary / context / error
    val agentId: String? = null,
    val text: String = "",
    val status: String = "done", // pending / done / error
    val streaming: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val question: String? = null,
    val questionSource: String? = null,
    val replyTo: String? = null,
    val templates: List<TemplateDto>? = null,
    val selectedTemplateId: String? = null,
    val fileName: String? = null,
    val label: String? = null,
    val description: String? = null,
    val needsInput: Boolean = false,
    val reason: String? = null,
    val skillId: String? = null,
    val target: String? = null,
    val score: Int? = null,
    val level: String? = null,
    val matched: List<String>? = null,
    val missing: List<String>? = null,
    val suggestions: List<String>? = null,
    val attachmentName: String? = null,
    val attachmentText: String? = null,
    val templateId: String? = null,
    val fields: Map<String, String>? = null,
    val notes: List<String>? = null,
    val templateName: String? = null,
    val version: Int? = null,
    val filePath: String? = null,
    val total: Int? = null,
    val quickFill: Boolean = false,
    val rounds: List<RoundSummary>? = null,
    val report: ReportSummary? = null,
)

data class RoundSummary(
    val round: Int = 0,
    val q: String = "",
    val a: String = "",
    val tier: Int = 2,
    val qualityScore: Int = 0,
    val length: Int = 0,
    val metrics: Int = 0,
    val structure: Int = 0,
    val depth: Int = 0,
    val topics: Int = 0,
    val evasive: Boolean = false,
    val stuffing: Boolean = false,
    val assisted: Boolean = false,
)

data class ReportSummary(
    val scores: Map<String, Int> = emptyMap(),
    val overall: Int = 0,
    val roundScores: List<Int> = emptyList(),
    val finalTier: Int = 2,
    val highlights: List<String> = emptyList(),
    val improvements: List<String> = emptyList(),
    val suggestions: List<String> = emptyList(),
    val gaps: List<GapItem> = emptyList(),
    val gapTotal: Int = 0,
    val endedByHell: Boolean = false,
)

data class GapItem(val id: String = "", val label: String = "", val missing: Int = 0, val total: Int = 0, val pct: Int = 0)

data class Conversation(
    val id: String,
    val title: String = "新建对话",
    val pinned: Boolean = false,
    val mode: String? = null, // null = 自动调度；其余为强制 Agent：qa/resume/interviewer/coach/job
    val messages: List<ChatMessage> = emptyList(),
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val difficulty: String? = null, // interviewer 模式下可选 hell（地狱模式）
)

data class ResumeDraft(
    val id: String,
    val name: String = "",
    val intent: String = "",
    val templateId: String = "单页02",
    val fields: Map<String, String> = emptyMap(),
    val updatedAt: Long = System.currentTimeMillis(),
)

data class PracticeRecord(
    val id: String,
    val conversationId: String = "",
    val question: String = "",
    val answer: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val tier: Int = 2,
    val qualityScore: Int = 0,
    val metrics: Int = 0,
    val structure: Int = 0,
    val depth: Int = 0,
    val topics: Int = 0,
    val evasive: Boolean = false,
    val stuffing: Boolean = false,
    val assisted: Boolean = false,
)

/** 从对话/卡片发起「完整模拟面试」时传给独立面试页的初始配置。 */
data class InterviewLaunch(
    val tick: Long = System.currentTimeMillis(),
    val companyMode: Boolean = false,
    val company: String = "",
    val role: String = "",
    val difficulty: String = "auto",
    val directTopic: String = "",
)

data class MemoryItem(
    val id: String,
    val label: String,
    val value: String,
    val createdAt: Long = System.currentTimeMillis(),
)

data class ModelEntry(
    val id: String,
    val name: String,
    val rate: String = "1x",
    val baseURL: String = "",
    val apiKey: String = "",
    val model: String = "",
    val createdAt: Long = System.currentTimeMillis(),
)

data class Attachment(val name: String, val text: String, val size: Long = 0)

data class ThinkingState(
    val title: String = "正在思考",
    val phase: String = "understand", // understand / router / agent / writing
    val lines: List<String> = emptyList(),
)

data class FileShare(val path: String, val mime: String, val title: String)

data class UiNotice(val id: Long = System.currentTimeMillis(), val text: String, val error: Boolean = false)

data class DownloadUiState(
    val active: String? = null, // 正在下载的文件名
    val progress: Int = 0,
    val message: String? = null,
    val error: Boolean = false,
)

object TemplateLibrary {
    const val DOWNLOAD_DIR = "/templates/docx"
    const val PREVIEW_DIR = "/templates/pdf"
    const val HTML_DIR = "/templates"

    fun encodeComponent(value: String): String {
        val bytes = value.toByteArray(Charsets.UTF_8)
        val sb = StringBuilder()
        for (b in bytes) {
            val c = b.toInt().toChar()
            if (c.isLetterOrDigit() && c.code < 128 || c in "-_.!~*'()") sb.append(c)
            else sb.append('%').append("%02X".format(b.toInt() and 0xFF))
        }
        return sb.toString()
    }

    fun downloadUrl(id: String): String = "$DOWNLOAD_DIR/${encodeComponent(id)}.docx"
    fun fileName(id: String): String = "$id.docx"
    fun previewUrl(id: String): String = "$PREVIEW_DIR/${encodeComponent(id)}.pdf"
    fun htmlUrl(id: String): String = "$HTML_DIR/${encodeComponent(id)}.html"
}
