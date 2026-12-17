package com.offercatcher.app.data

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.offercatcher.app.BuildConfig
import com.offercatcher.app.agents.InterviewEngine
import com.offercatcher.app.agents.Prompts
import com.offercatcher.app.agents.Registry
import com.offercatcher.app.agents.ResumeIntake
import com.offercatcher.app.agents.ResumeText
import com.offercatcher.app.agents.ResumeWriting
import com.offercatcher.app.agents.Route
import com.offercatcher.app.agents.Router
import com.offercatcher.app.agents.StreamReveal
import com.offercatcher.app.update.ApkInstaller
import com.offercatcher.app.util.AttachmentReader
import com.offercatcher.app.voice.SpeechRecognizerManager
import com.offercatcher.app.voice.TtsController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class UpdateUiState(
    val checking: Boolean = false,
    val downloading: Boolean = false,
    val progress: Int = 0,
    val latest: AppVersionDto? = null,
    val message: String? = null,
    val hasUpdate: Boolean = false,
    val promptOpen: Boolean = false,
    val needPermission: Boolean = false,
    val pendingApkPath: String? = null,
    val error: Boolean = false,
)

data class VoiceUiState(
    val listening: Boolean = false,
    val notice: String = "",
    val partial: String = "",
)

data class UiState(
    val conversations: List<Conversation> = emptyList(),
    val activeId: String? = null,
    val draft: String = "",
    val pendingAttachment: Attachment? = null,
    val busy: Boolean = false,
    val thinking: ThinkingState? = null,
    val streamingMessageId: String? = null,
    val settings: AppSettings = AppSettings(),
    val resumeDraft: ResumeDraft? = null,
    val resumeHistory: List<ResumeDraft> = emptyList(),
    val practice: List<PracticeRecord> = emptyList(),
    val memory: List<MemoryItem> = emptyList(),
    val models: List<ModelEntry> = emptyList(),
    val templates: List<TemplateDto> = emptyList(),
    val aiAvailable: Boolean = false,
    val aiConfigLoaded: Boolean = false,
    val update: UpdateUiState = UpdateUiState(),
    val voice: VoiceUiState = VoiceUiState(),
    val speakingMessageId: String? = null,
    val notice: UiNotice? = null,
    val fileShare: FileShare? = null,
    val download: DownloadUiState = DownloadUiState(),
    val focusInputTick: Long = 0,
    val initialized: Boolean = false,
    val interviewLaunch: InterviewLaunch? = null,
)

class ChatViewModel(app: Application) : AndroidViewModel(app) {
    private val store = LocalStore(app)
    private val repo = Repository(app, store)
    val tts = TtsController(app)
    private val speech = SpeechRecognizerManager(app)

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    private var sendJob: Job? = null
    private var streamingJob: Job? = null
    private var pendingInstallPath: String? = null
    private var updateCheckedOnce = false

    // ---------- 独立面试页状态 ----------
    private val interviewScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var interviewSession = 0
    private var interviewSpeechJob: Job? = null
    private var interviewSpeaking = false
    private var interviewQuestions = mutableListOf<String>()
    private var interviewAnswers = mutableListOf<String>()
    private var interviewIndex = 0

    init {
        viewModelScope.launch {
            var lastBase = ""
            store.settings.collect { s ->
                _state.update { it.copy(settings = s) }
                if (s.baseUrl != lastBase) {
                    lastBase = s.baseUrl
                    refreshAiConfig()
                }
            }
        }
        viewModelScope.launch {
            store.state.collect { p ->
                _state.update {
                    it.copy(
                        conversations = p.conversations,
                        activeId = p.activeId?.takeIf { id -> p.conversations.any { c -> c.id == id } } ?: p.conversations.firstOrNull()?.id,
                        resumeDraft = p.resumeDraft,
                        resumeHistory = p.resumeHistory,
                        practice = p.practice,
                        memory = p.memory,
                        models = p.models,
                        initialized = true,
                    )
                }
            }
        }
        viewModelScope.launch {
            _state.update { it.copy(templates = Repository.BUILTIN_TEMPLATES) }
            runCatching { repo.fetchTemplates(store.currentSettings()) }.onSuccess { list ->
                if (list.isNotEmpty()) _state.update { it.copy(templates = list) }
            }
        }
    }

    // ---------- 设置与基础状态 ----------
    fun refreshAiConfig() {
        viewModelScope.launch {
            val s = _state.value.settings
            val ok = repo.aiAvailable(s)
            _state.update { it.copy(aiAvailable = ok, aiConfigLoaded = true) }
        }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        viewModelScope.launch {
            store.updateSettings(transform)
        }
    }

    fun testConnection() {
        viewModelScope.launch {
            val s = _state.value.settings
            try {
                val health = repo.health(s)
                val ai = repo.aiAvailable(s)
                notify("后端连接正常（${health.service}，模板 ${health.templates} 个）；共享模型${if (ai) "可用" else "未配置"}")
            } catch (t: Throwable) {
                notify("连接失败：${friendlyError(t)}", error = true)
            }
        }
    }

    fun addModel(entry: ModelEntry) {
        viewModelScope.launch {
            val next = _state.value.models.filterNot { it.name == entry.name } + entry
            store.saveModels(next)
            notify("已添加模型：${entry.name}")
        }
    }

    fun removeModel(id: String) {
        viewModelScope.launch {
            store.saveModels(_state.value.models.filterNot { it.id == id })
            if (_state.value.settings.selectedModelId == id) store.updateSettings { it.copy(selectedModelId = null) }
        }
    }

    fun notify(text: String, error: Boolean = false) {
        _state.update { it.copy(notice = UiNotice(text = text, error = error)) }
    }

    fun clearNotice() = _state.update { it.copy(notice = null) }

    // ---------- 会话管理 ----------
    private suspend fun persist(conversations: List<Conversation>, activeId: String?) {
        store.saveConversations(conversations, activeId)
    }

    fun newConversation(mode: String? = null) {
        if (_state.value.busy) { notify("正在生成回答，请先停止或等待完成"); return }
        val conv = Conversation(id = repo.newId(), mode = mode)
        val next = listOf(conv) + _state.value.conversations
        _state.update { it.copy(conversations = next, activeId = conv.id, pendingAttachment = null, draft = "") }
        viewModelScope.launch { persist(next, conv.id) }
    }

    fun selectConversation(id: String) {
        if (_state.value.busy) { notify("正在生成回答，请先停止或等待完成"); return }
        _state.update { it.copy(activeId = id, pendingAttachment = null) }
        viewModelScope.launch { persist(_state.value.conversations, id) }
    }

    fun deleteConversation(id: String) {
        val next = _state.value.conversations.filterNot { it.id == id }
        val active = if (_state.value.activeId == id) next.firstOrNull()?.id else _state.value.activeId
        _state.update { it.copy(conversations = next, activeId = active) }
        viewModelScope.launch { persist(next, active) }
    }

    fun renameConversation(id: String, title: String) {
        val clean = title.trim().take(60)
        if (clean.isEmpty()) return
        updateConversation(id) { it.copy(title = clean, updatedAt = repo.now()) }
    }

    fun togglePin(id: String) = updateConversation(id) { it.copy(pinned = !it.pinned) }

    fun setConversationMode(id: String, mode: String?) = updateConversation(id) { it.copy(mode = mode) }

    fun setConversationDifficulty(id: String, difficulty: String?) = updateConversation(id) { it.copy(difficulty = difficulty) }

    private fun updateConversation(id: String, transform: (Conversation) -> Conversation) {
        val next = _state.value.conversations.map { if (it.id == id) transform(it) else it }
        _state.update { it.copy(conversations = next) }
        viewModelScope.launch { persist(next, _state.value.activeId) }
    }

    private fun currentConversation(): Conversation? = _state.value.conversations.firstOrNull { it.id == _state.value.activeId }

    private fun patchConversation(id: String, transform: (Conversation) -> Conversation) {
        val next = _state.value.conversations.map { if (it.id == id) transform(it) else it }
        _state.update { it.copy(conversations = next) }
        viewModelScope.launch { persist(next, _state.value.activeId) }
    }

    // ---------- 输入与附件 ----------
    fun updateDraft(text: String) = _state.update { it.copy(draft = text) }

    fun clearPendingAttachment() = _state.update { it.copy(pendingAttachment = null) }

    fun attachFile(uri: Uri) {
        viewModelScope.launch {
            AttachmentReader.read(getApplication(), uri).onSuccess { att ->
                _state.update { it.copy(pendingAttachment = att) }
                notify("已读取附件：${att.name}（${att.text.length} 字）")
            }.onFailure { t ->
                notify("读取附件失败：${t.message ?: "未知错误"}", error = true)
            }
        }
    }

    // ---------- 语音 ----------
    fun toggleListening() {
        if (_state.value.voice.listening) {
            speech.stop()
            return
        }
        _state.update { it.copy(voice = VoiceUiState(listening = true, notice = "正在聆听，停止后可核对文字。")) }
        speech.start(
            onPartial = { partial ->
                _state.update { it.copy(voice = it.voice.copy(partial = partial, notice = "聆听中：$partial")) }
            },
            onFinal = { text, code ->
                val notice = when (code) {
                    null -> if (text.isBlank()) "没有听清，请再试一次。" else "已转入草稿，可核对后发送。"
                    "not-allowed" -> "麦克风权限被拒绝，请在系统设置中允许录音权限。"
                    "no-speech" -> "没有听清回答，请再试一次或继续输入文字。"
                    "network" -> "语音识别服务暂时不可用，请检查网络或继续输入文字。"
                    "unsupported" -> "此设备不支持语音识别，请继续输入文字。"
                    "audio-capture" -> "找不到可用的麦克风，或设备正在被占用。"
                    "busy" -> "语音识别正忙，请稍后再试。"
                    else -> "暂时无法完成语音识别，可以继续输入文字。"
                }
                _state.update { st ->
                    val merged = if (text.isNotBlank()) mergeSpeechDraft(st.draft, text) else st.draft
                    st.copy(draft = merged, voice = VoiceUiState(listening = false, notice = notice, partial = ""))
                }
            },
        )
    }

    private fun mergeSpeechDraft(draft: String, transcript: String): String {
        val addition = transcript.trim()
        if (addition.isEmpty()) return draft
        return if (draft.isBlank()) addition else draft.trimEnd() + "\n" + addition
    }

    private fun currentTier(): Int = if (currentConversation()?.difficulty == "hell") 4 else 2

    fun speak(text: String, messageId: String? = null) {
        if (_state.value.speakingMessageId == messageId && tts.speaking.value) {
            stopSpeaking()
            return
        }
        _state.update { it.copy(speakingMessageId = messageId) }
        tts.speak(text, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, currentTier())
    }

    fun stopSpeaking() {
        tts.stop()
        _state.update { it.copy(speakingMessageId = null) }
    }

    // ---------- 发送消息 ----------
    fun send(textOverride: String? = null) {
        if (_state.value.busy) return
        if (_state.value.voice.listening) { notify("请先停止语音输入"); return }
        val st = _state.value
        val rawText = (textOverride ?: st.draft).trim()
        val attachment = st.pendingAttachment
        var conv = currentConversation()
        if (conv == null) {
            conv = Conversation(id = repo.newId())
            _state.update { it.copy(conversations = listOf(conv) + it.conversations, activeId = conv.id) }
        }
        val text = when {
            rawText.isNotEmpty() -> rawText
            attachment != null -> "请阅读并总结这份附件内容。"
            else -> return
        }
        val convId = conv.id
        val userMessage = ChatMessage(
            id = repo.newId(), role = "user", kind = "text", text = text, createdAt = repo.now(),
            attachmentName = attachment?.name, attachmentText = attachment?.text,
        )
        val title = if (conv.messages.isEmpty() || conv.title == "新建对话") text.replace(Regex("\\s+"), " ").take(24) else conv.title
        patchConversation(convId) { c ->
            c.copy(title = title, messages = c.messages + userMessage, updatedAt = repo.now())
        }
        _state.update {
            it.copy(
                draft = "", pendingAttachment = null, busy = true,
                thinking = ThinkingState(title = "正在理解你的需求", phase = "understand", lines = listOf("收到消息，正在理解需求…")),
            )
        }
        val updatedConv = _state.value.conversations.first { it.id == convId }
        sendJob = viewModelScope.launch {
            try {
                processTurn(updatedConv, userMessage, attachment)
            } catch (e: CancellationException) {
                // 用户停止生成
            } catch (t: Throwable) {
                val err = ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = "router", status = "error", text = friendlyError(t), createdAt = repo.now())
                patchConversation(convId) { it.copy(messages = it.messages + err, updatedAt = repo.now()) }
            } finally {
                _state.update { it.copy(busy = false, thinking = null, streamingMessageId = null) }
            }
        }
    }

    fun stop() {
        sendJob?.cancel()
        streamingJob?.cancel()
        val conv = currentConversation()
        if (conv != null) {
            val last = conv.messages.lastOrNull()
            if (last != null && last.role == "assistant" && last.streaming) {
                patchConversation(conv.id) { c ->
                    c.copy(messages = c.messages.map { m ->
                        if (m.id == last.id) m.copy(streaming = false, status = if (m.text.isBlank()) "error" else "done", text = m.text.ifBlank { "已停止生成。" }) else m
                    })
                }
            }
        }
        _state.update { it.copy(busy = false, thinking = null, streamingMessageId = null) }
    }

    fun regenerate() {
        val conv = currentConversation() ?: return
        if (_state.value.busy) return
        val lastUserIndex = conv.messages.indexOfLast { it.role == "user" }
        if (lastUserIndex < 0) return
        val user = conv.messages[lastUserIndex]
        val truncated = conv.messages.take(lastUserIndex + 1)
        patchConversation(conv.id) { it.copy(messages = truncated, updatedAt = repo.now()) }
        val fresh = _state.value.conversations.first { it.id == conv.id }
        _state.update {
            it.copy(busy = true, thinking = ThinkingState(title = "正在重新生成", phase = "understand", lines = listOf("正在重新理解需求…")))
        }
        sendJob = viewModelScope.launch {
            try {
                val attachment = if (user.attachmentText != null) Attachment(user.attachmentName ?: "附件", user.attachmentText) else null
                processTurn(fresh, user, attachment, null)
            } catch (e: CancellationException) {
            } catch (t: Throwable) {
                val err = ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = "router", status = "error", text = friendlyError(t), createdAt = repo.now())
                patchConversation(conv.id) { it.copy(messages = it.messages + err, updatedAt = repo.now()) }
            } finally {
                _state.update { it.copy(busy = false, thinking = null, streamingMessageId = null) }
            }
        }
    }

    fun editUserMessage(messageId: String, newText: String) {
        val conv = currentConversation() ?: return
        if (_state.value.busy) return
        val index = conv.messages.indexOfFirst { it.id == messageId && it.role == "user" }
        if (index < 0) return
        val text = newText.trim()
        if (text.isEmpty()) return
        val edited = conv.messages[index].copy(text = text)
        val truncated = conv.messages.take(index) + edited
        patchConversation(conv.id) { it.copy(messages = truncated, updatedAt = repo.now()) }
        val fresh = _state.value.conversations.first { it.id == conv.id }
        _state.update {
            it.copy(busy = true, thinking = ThinkingState(title = "正在重新理解需求", phase = "understand", lines = listOf("收到修改后的消息…")))
        }
        sendJob = viewModelScope.launch {
            try {
                val attachment = if (edited.attachmentText != null) Attachment(edited.attachmentName ?: "附件", edited.attachmentText) else null
                processTurn(fresh, edited, attachment, null)
            } catch (e: CancellationException) {
            } catch (t: Throwable) {
                val err = ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = "router", status = "error", text = friendlyError(t), createdAt = repo.now())
                patchConversation(conv.id) { it.copy(messages = it.messages + err, updatedAt = repo.now()) }
            } finally {
                _state.update { it.copy(busy = false, thinking = null, streamingMessageId = null) }
            }
        }
    }

    /** 从题卡或按钮触发：发送一条带指定技能的请求。 */
    fun sendWithSkill(agentId: String, skillId: String, text: String = "", questionId: String? = null, templateId: String? = null) {
        if (_state.value.busy) return
        val conv = currentConversation() ?: Conversation(id = repo.newId()).also { c ->
            _state.update { it.copy(conversations = listOf(c) + it.conversations, activeId = c.id) }
        }
        val skill = Registry.skill(agentId, skillId)
        val content = text.trim().ifEmpty { if (skill?.needsText == true) "" else (skill?.label ?: "继续") }
        if (content.isEmpty()) { notify("请先在输入框输入内容"); return }
        val route = Route(agentId, skillId, "手动指定技能", buildMap {
            questionId?.let { put("questionId", it) }
            templateId?.let { put("templateId", it) }
        })
        val userMessage = ChatMessage(id = repo.newId(), role = "user", kind = "text", text = content, createdAt = repo.now(), templateId = templateId)
        val title = if (conv.messages.isEmpty() || conv.title == "新建对话") content.replace(Regex("\\s+"), " ").take(24) else conv.title
        patchConversation(conv.id) { it.copy(title = title, messages = it.messages + userMessage, updatedAt = repo.now()) }
        _state.update {
            it.copy(
                busy = true, draft = "",
                thinking = ThinkingState(title = "正在理解你的需求", phase = "agent", lines = listOf("已指定 ${Registry.displayName(agentId)} · ${skill?.label ?: skillId}")),
            )
        }
        val updatedConv = _state.value.conversations.first { it.id == conv.id }
        sendJob = viewModelScope.launch {
            try {
                processTurn(updatedConv, userMessage, null, forcedRoute = route)
            } catch (e: CancellationException) {
            } catch (t: Throwable) {
                val err = ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = agentId, status = "error", text = friendlyError(t), createdAt = repo.now())
                patchConversation(conv.id) { it.copy(messages = it.messages + err, updatedAt = repo.now()) }
            } finally {
                _state.update { it.copy(busy = false, thinking = null, streamingMessageId = null) }
            }
        }
    }

    // ---------- 核心处理 ----------
    private suspend fun processTurn(
        conv: Conversation,
        userMessage: ChatMessage,
        attachment: Attachment?,
        forcedRoute: Route? = null,
    ) {
        val convId = conv.id
        val st = _state.value
        val settings = st.settings
        val draft = st.resumeDraft
        val ctx = AgentEngine.buildRouteContext(conv, draft, attachment, st.practice)
        val route: Route = forcedRoute ?: Router.route(userMessage.text, ctx, conv.mode)
        setThinking("AI 调度", "router", "意图识别：${Registry.displayName(route.agentId)} · ${Registry.skill(route.agentId, route.skillId)?.label ?: route.skillId}（${route.reason}）")
        delay(160)
        if (forcedRoute == null && (conv.mode == null || conv.mode == "auto") && route.agentId == "basic" && route.skillId == "basic.reply") {
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "basic", text = AgentEngine.localBasic(route.args["topic"]), createdAt = repo.now()))
            return
        }
        if (route.agentId == "resume" && route.skillId == "resume.generate") {
            // 已填写模板内容时直接进入优化流程
            if (Router.isResumeFields(userMessage.text)) {
                runResume(convId, conv, userMessage, route.copy(skillId = "resume.optimize"), draft, settings, selectedModel(settings), canUseModelNow(settings, selectedModel(settings)), isIntake = true)
                return
            }
            val library = buildTemplateLibrary()
            val intro = "请复制下面的 9 项简历模板，把真实信息填写后直接发给我；我会调用优化技能，把你填写的内容润色成更专业的简历文字（经历、教育背景、技能、自我评价等），你再复制到下载好的模板里使用。\n\n${ResumeText.FIELDS_TEMPLATE}"
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = intro, quickFill = true, createdAt = repo.now()))
            if (library.isNotEmpty()) {
                addAssistant(convId, ChatMessage(
                    id = repo.newId(), role = "assistant", kind = "templates", agentId = "resume",
                    text = "简历模板库 · 预览挑选", templates = library,
                    total = _state.value.templates.size, createdAt = repo.now(),
                ))
            }
            return
        }
        if (route.agentId == "resume" && route.skillId == "resume.templates") {
            val library = buildTemplateLibrary()
            val text = if (library.isEmpty()) "模板库暂时不可用，你仍然可以直接填写 9 项简历模板内容发给我优化。"
            else "简历模板库共 ${_state.value.templates.size} 款 Word 模板，可逐款预览，挑选喜欢的版式后单独下载；简历由你自己填写，把 9 项内容发给我可以优化成更专业的简历文字。"
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = text, createdAt = repo.now()))
            if (library.isNotEmpty()) {
                addAssistant(convId, ChatMessage(
                    id = repo.newId(), role = "assistant", kind = "templates", agentId = "resume",
                    text = "简历模板库 · 预览挑选", templates = library,
                    total = _state.value.templates.size, createdAt = repo.now(),
                ))
            }
            return
        }
        if (route.agentId == "resume" && route.skillId == "resume.history") {
            runResumeHistory(convId, draft)
            return
        }
        if (route.agentId == "interviewer" && (route.skillId == "interview.full" || route.skillId == "interview.direct")) {
            launchInterviewFromChat(convId, route, draft)
            return
        }
        val model = selectedModel(settings)
        val canUseModel = (settings.provider == "shared" && _state.value.aiAvailable) || (settings.provider == "custom" && model != null)
        if (route.agentId == "resume" && (route.skillId == "resume.expand" || route.skillId == "resume.tailor")) {
            runResumeWriting(convId, userMessage, route, draft, settings, model, canUseModel)
            return
        }

        if (route.args["hell"] == "1" && conv.difficulty != "hell") {
            updateConversation(convId) { it.copy(difficulty = "hell") }
        }
        val agentId = route.agentId
        setThinking("Agent 思考", "agent", "${Registry.displayName(agentId)} 正在分析你的请求…")
        delay(120)

        val isIntake = agentId == "resume" && (Router.isResumeFields(userMessage.text) || ResumeText.countFields(ResumeIntake.parse(userMessage.text)) >= 2)

        when (agentId) {
            "qa" -> if (!canUseModel) {
                if (route.skillId == "qa.summarize" && attachment != null) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "qa", text = AgentEngine.localSummarize(attachment), createdAt = repo.now()))
                } else {
                    val topic = Router.recognizeBasicTopic(userMessage.text)
                    val text = if (topic != null) AgentEngine.localBasic(topic)
                    else "AI 问答需要远程模型。请到左侧「系统设置」启用共享远程模型或配置自定义模型后重试；本地模式下仍可使用简历、面试和岗位分析工具。"
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "qa", text = text, status = if (topic == null) "error" else "done", reason = if (topic == null) "not-configured" else null, createdAt = repo.now()))
                }
            } else runQa(convId, conv, userMessage, attachment, route, settings, model)
            "resume" -> runResume(convId, conv, userMessage, route, draft, settings, model, canUseModel, isIntake)
            "interviewer" -> runInterviewer(convId, conv, userMessage, route, draft, settings, model, canUseModel)
            "coach" -> runCoach(convId, userMessage, route, settings, model, canUseModel)
            "job" -> runJob(convId, userMessage, route, draft, settings, model, canUseModel)
            else -> addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "basic", text = AgentEngine.localBasic(route.args["topic"]), createdAt = repo.now()))
        }
    }

    // ---------- 完整模拟面试：从对话跳到独立面试页 ----------
    private fun launchInterviewFromChat(convId: String, route: Route, draft: ResumeDraft?) {
        val message = currentConversation()?.messages?.lastOrNull { it.role == "user" }?.text ?: ""
        val hell = route.args["hell"] == "1" || route.skillId == "interview.pressure" || Router.hellModeIntent.containsMatchIn(message)
        val direct = route.skillId == "interview.direct" || Regex("直接进入主题|跳过自我介绍").containsMatchIn(message)
        val topic = InterviewEngine.topicFromMessage(message)
        val role = draft?.intent?.takeIf { it.isNotBlank() } ?: AgentEngine.extractRole(message).orEmpty()
        if (direct) {
            val question = InterviewEngine.directTopicQuestion(
                ResumeIntake.buildResumeText(draft?.fields ?: emptyMap()),
                ResumeText.splitSkillTokens(draft?.fields?.get("skills") ?: ""),
                role, if (hell) 4 else 2, topic,
            )
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "question", agentId = "interviewer", question = question, questionSource = "local", text = question, createdAt = repo.now()))
        }
        val launch = InterviewLaunch(
            tick = System.currentTimeMillis(), companyMode = false, company = "", role = role,
            difficulty = if (hell) "hell" else "auto", directTopic = if (direct) topic.ifBlank { " " } else "",
        )
        _state.update { it.copy(interviewLaunch = launch) }
    }

    fun clearInterviewLaunch() = _state.update { it.copy(interviewLaunch = null) }

    // ---------- 独立面试页 API ----------
    data class InterviewPageState(
        val active: Boolean = false,
        val initializing: Boolean = true,
        val finished: Boolean = false,
        val difficulty: String = "auto",
        val tier: Int = 2,
        val companyMode: Boolean = false,
        val company: String = "",
        val role: String = "",
        val directTopic: String = "",
        val question: String = "",
        val asked: List<String> = emptyList(),
        val answers: List<String> = emptyList(),
        val roundIndex: Int = 0,
        val totalRounds: Int = 5,
        val thinking: Boolean = false,
        val speaking: Boolean = false,
        val lastReaction: String = "",
        val lastDelta: Int = 0,
        val satisfaction: Int = 0,
        val qualityScore: Int = 0,
        val error: String = "",
        val report: ReportSummary? = null,
        val rounds: List<RoundSummary> = emptyList(),
        val roundFeedback: String = "",
        val draft: String = "",
        val recording: Boolean = false,
        val voiceNotice: String = "",
    )

    private val _interview = MutableStateFlow(InterviewPageState())
    val interview: StateFlow<InterviewPageState> = _interview.asStateFlow()

    fun startInterviewPage(launch: InterviewLaunch) {
        val session = ++interviewSession
        interviewSpeechJob?.cancel()
        stopInterviewSpeech()
        interviewQuestions = mutableListOf()
        interviewAnswers = mutableListOf()
        interviewIndex = 0
        val tier = when (launch.difficulty) { "hell" -> 4; "senior" -> 3; "medium" -> 2; "novice" -> 1; else -> 2 }
        _interview.value = InterviewPageState(
            active = true, initializing = true, difficulty = launch.difficulty, tier = tier,
            companyMode = launch.companyMode, company = launch.company, role = launch.role,
            directTopic = launch.directTopic.trim(),
        )
        interviewScope.launch {
            val settings = _state.value.settings
            val model = selectedModel(settings)
            val canUseModel = canUseModelNow(settings, model)
            val draft = _state.value.resumeDraft
            val summaryText = ResumeIntake.buildResumeText(draft?.fields ?: emptyMap())
            val skills = ResumeText.splitSkillTokens(draft?.fields?.get("skills") ?: "")
            var question: String? = null
            if (canUseModel) {
                question = runCatching { callModel(settings, model, interviewSystemPrompt(draft, launch, tier), emptyList(), interviewFirstPrompt(launch, draft), 0.65) }.getOrNull()?.trim()?.takeIf { it.length >= 6 }
            }
            if (session != interviewSession) return@launch
            val first = question ?: when {
                launch.directTopic.isNotBlank() -> InterviewEngine.directTopicQuestion(summaryText, skills, launch.role.ifBlank { draft?.intent.orEmpty() }, tier, launch.directTopic.trim())
                launch.difficulty == "hell" -> InterviewEngine.HELL_OPENING + InterviewEngine.HELL_FIRST_CORE
                else -> AgentEngine.firstQuestion()
            }
            interviewQuestions.add(first)
            _interview.value = _interview.value.copy(active = true, initializing = false, question = first, asked = interviewQuestions.toList(), roundIndex = 1, totalRounds = 5)
            speakInterviewQuestion(first)
        }
    }

    private fun interviewSystemPrompt(draft: ResumeDraft?, launch: InterviewLaunch, tier: Int): String {
        val base = Prompts.interviewSystemWithResume(draft?.fields, mapOf("role" to launch.role))
        val direct = if (launch.directTopic.isNotBlank()) "\n本次要求直接进入主题，跳过开场寒暄与自我介绍，第一问直接围绕${if (launch.directTopic.trim().isNotEmpty() && launch.directTopic.trim() != " ") "主题「${launch.directTopic.trim()}」" else "目标岗位与简历项目/技能"}提问。" else ""
        val hell = if (launch.difficulty == "hell") "\n" + InterviewEngine.HELL_SYSTEM else ""
        return base + direct + hell + "\n请保持专业、克制、对事不对人的面试官语气，不使用情绪化感叹、讽刺或贬低性表达。只输出一个中文问题。"
    }

    private fun interviewFirstPrompt(launch: InterviewLaunch, draft: ResumeDraft?): String {
        val role = launch.role.ifBlank { draft?.intent.orEmpty() }
        val resume = ResumeIntake.buildResumeText(draft?.fields ?: emptyMap()).take(1500)
        return "请生成第一个面试问题。目标岗位：${role.ifBlank { "未指定" }}。${if (launch.directTopic.isNotBlank()) "本次直接进入主题（${launch.directTopic.trim().ifBlank { "自动从项目与岗位出题" }}），不要开场问候与自我介绍。" else "先开场问候并请候选人做自我介绍。"}\n简历概要：$resume"
    }

    private fun speakInterviewQuestion(text: String) {
        if (!_state.value.settings.autoReadQuestion) return
        interviewSpeechJob?.cancel()
        _interview.value = _interview.value.copy(speaking = true)
        tts.speak(text, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, _interview.value.tier)
        interviewSpeechJob = interviewScope.launch {
            // 以 TTS 状态近似朗读结束（最多等待 45 秒）
            val deadline = System.currentTimeMillis() + 45000
            delay(300)
            while (tts.speaking.value && System.currentTimeMillis() < deadline) delay(150)
            if (_interview.value.speaking) _interview.value = _interview.value.copy(speaking = false)
        }
    }

    fun stopInterviewSpeech() {
        interviewSpeechJob?.cancel()
        tts.stop()
        if (_interview.value.speaking) _interview.value = _interview.value.copy(speaking = false)
    }

    fun submitInterviewAnswer(text: String) {
        val answer = text.trim()
        val st = _interview.value
        if (!st.active || st.initializing || st.finished || st.thinking || answer.isEmpty()) return
        stopInterviewSpeech()
        val session = interviewSession
        interviewAnswers.add(answer)
        val question = st.question
        val quality = InterviewEngine.answerQuality(answer, question)
        val tier = st.tier
        val settings = _state.value.settings
        val model = selectedModel(settings)
        val canUseModel = canUseModelNow(settings, model)
        val draft = _state.value.resumeDraft
        val reaction = if (st.difficulty == "hell") InterviewEngine.hellReaction(quality, st.roundIndex) else ""
        val rejected = st.difficulty == "hell" && InterviewEngine.isHellRejected(quality, 4)
        _interview.value = st.copy(thinking = true, answers = interviewAnswers.toList(), asked = interviewQuestions.toList(), speaking = false, error = "")
        interviewScope.launch {
            val questionForPrompt = question
            var remoteQuestion: String? = null
            var remoteScore: Int? = null
            if (canUseModel && !rejected && interviewQuestions.size < 5) {
                runCatching {
                    val launch = InterviewLaunch(companyMode = st.companyMode, company = st.company, role = st.role, difficulty = st.difficulty, directTopic = st.directTopic)
                    val history = interviewQuestions.indices.flatMap { i -> listOf(ApiMessage("assistant", interviewQuestions[i]), ApiMessage("user", interviewAnswers.getOrElse(i) { "" })) }
                    val raw = callModel(settings, model, interviewSystemPrompt(draft, launch, tier), history, "请基于我刚才的回答，生成下一个追问。只问一个问题，先承接原话再自然引出。", if (st.difficulty == "hell") 0.8 else 0.65)
                    val (q, score) = Prompts.parseQuestionPayload(raw)
                    remoteQuestion = q.takeIf { it.isNotBlank() && it.length >= 4 }
                    remoteScore = score
                }
            }
            if (session != interviewSession) return@launch
            val effectiveScore = InterviewEngine.feedbackScore(quality.score, remoteScore, assisted = false)
            val delta = InterviewEngine.satisfactionDelta(effectiveScore, quality.evasive, quality.stuffing, tier)
            val satisfaction = InterviewEngine.nextSatisfaction(st.satisfaction, effectiveScore, quality.evasive, quality.stuffing, tier)
            val feedbackText = "本轮 ${if (delta > 0) "+" else ""}$delta · 回答质量 $effectiveScore/100"
            val willFinish = rejected || interviewAnswers.size >= 5
            if (willFinish) {
                val report = buildInterviewReport(interviewQuestions, interviewAnswers, tier, rejected)
                _interview.value = _interview.value.copy(
                    thinking = false, finished = true, asked = interviewQuestions.toList(), answers = interviewAnswers.toList(), satisfaction = satisfaction, lastDelta = delta,
                    lastReaction = reaction, qualityScore = effectiveScore, roundFeedback = feedbackText,
                    report = report, rounds = reportRounds(interviewQuestions, interviewAnswers, tier),
                )
                persistInterviewPractice(st)
                return@launch
            }
            val next = remoteQuestion ?: when {
                st.difficulty == "hell" -> InterviewEngine.hellPressure(questionForPrompt, answer)
                else -> followUpInterviewQuestion(interviewQuestions.size, draft)
            }
            interviewQuestions.add(next)
            interviewIndex = interviewQuestions.size
            _interview.value = _interview.value.copy(
                thinking = false, question = next, asked = interviewQuestions.toList(), roundIndex = interviewIndex, satisfaction = satisfaction,
                lastDelta = delta, lastReaction = reaction, qualityScore = effectiveScore, roundFeedback = feedbackText,
            )
            speakInterviewQuestion(next)
        }
    }

    private fun followUpInterviewQuestion(round: Int, draft: ResumeDraft?): String {
        val project = draft?.fields?.get("projectsRaw")?.lineSequence()?.firstOrNull()?.trim().orEmpty()
        return when (round) {
            1 -> if (project.isNotBlank() && project != "暂无") "你提到「${project.take(24)}」，请具体说说你个人负责的部分和最关键的一个决定。" else "请结合一个真实项目或实习经历，说说你具体负责了什么、取得了什么结果。"
            2 -> "这件事里你遇到的最大困难是什么？你是怎么定位并解决的？"
            3 -> "如果重来一次，你会推翻哪个决定？为什么？"
            else -> "请用一组真实数据说明这件事的效果，以及你是如何验证的。"
        }
    }

    private fun reportRounds(questions: List<String>, answers: List<String>, tier: Int): List<RoundSummary> =
        questions.indices.mapNotNull { i ->
            val a = answers.getOrNull(i) ?: return@mapNotNull null
            val q = InterviewEngine.answerQuality(a, questions[i])
            RoundSummary(round = i + 1, q = questions[i], a = a, tier = tier, qualityScore = q.score, length = q.length, metrics = q.metrics, structure = q.structure, depth = q.depth, topics = q.topics.size, evasive = q.evasive, stuffing = q.stuffing)
        }

    private fun buildInterviewReport(questions: List<String>, answers: List<String>, tier: Int, rejected: Boolean): ReportSummary {
        val rounds = reportRounds(questions, answers, tier)
        if (rounds.isEmpty()) return ReportSummary()
        val qualities = rounds.map { r -> InterviewEngine.Quality(r.qualityScore, r.length, List(r.topics) { "t" }, r.structure, r.depth, r.metrics, r.evasive, r.stuffing) }
        val scores = InterviewEngine.scoreSession(rounds)
        val (gapTotal, gaps) = InterviewEngine.gapProfile(rounds)
        val highlights = mutableListOf<String>()
        val improvements = mutableListOf<String>()
        val best = rounds.maxByOrNull { it.qualityScore }
        if (best != null && best.qualityScore >= 60) highlights.add("第 ${best.round} 轮回答相对完整（${best.qualityScore} 分），可以把它作为其他题目的回答模板。")
        if (highlights.isEmpty()) highlights.add("完成了本次练习并给出了回应，这是复盘的起点。")
        val counted = qualities.filter { !it.evasive }
        val noMetric = counted.count { it.metrics == 0 }
        if (noMetric > 0) improvements.add("$noMetric 轮回答缺少量化结果。建议为每段经历补一组改进前后的真实数据。")
        val noStructure = counted.count { it.structure == 0 }
        if (noStructure > 0) improvements.add("$noStructure 轮回答没有结构标记。练习用「背景 → 我负责什么 → 我做了什么 → 结果」四步组织语言。")
        val short = counted.count { it.length < 50 }
        if (short > 0) improvements.add("$short 轮回答偏短，追问时容易被动。先把一个环节讲透，再扩展。")
        val evasive = qualities.count { it.evasive }
        if (evasive > 0) improvements.add("$evasive 轮回答以「不知道/不清楚」带过。真实面试中可以先说明了解边界，再给出相邻经验或排查思路。")
        if (improvements.isEmpty()) improvements.add("整体完成度不错。下一步可以在更高强度下练习同一问题，检验表达是否仍然稳定。")
        val suggestions = mutableListOf<String>()
        if (noMetric > 0) suggestions.add("为每段经历准备一组「改进前 → 改进后」的量化数据，并在回答结尾主动给出。")
        suggestions.add("用 STAR 结构重练本次代表性问题，录音回听，检查重点是否在前 20 秒出现。")
        suggestions.add("发送「优化我的简历文字」把简历中的经历描述打磨得更具体，再回来重练。")
        return ReportSummary(scores = scores, overall = InterviewEngine.overall(scores), roundScores = rounds.map { it.qualityScore }, finalTier = if (rejected) 4 else tier, highlights = highlights.take(4), improvements = improvements.take(4), suggestions = suggestions, gaps = gaps, gapTotal = gapTotal, endedByHell = rejected)
    }

    private fun persistInterviewPractice(st: InterviewPageState) {
        val rounds = reportRounds(interviewQuestions, interviewAnswers, st.tier)
        val existingIds = _state.value.practice.map { it.id }.toSet()
        val records = rounds.mapIndexed { i, r ->
            PracticeRecord(
                id = repo.newId(), conversationId = "interview-page", question = r.q, answer = r.a, createdAt = repo.now() + i,
                tier = r.tier, qualityScore = r.qualityScore, metrics = r.metrics, structure = r.structure, depth = r.depth, topics = r.topics, evasive = r.evasive, stuffing = r.stuffing,
            )
        }.filter { it.id !in existingIds }
        viewModelScope.launch { store.savePractice((_state.value.practice + records).takeLast(100)) }
    }

    // 独立面试页的输入与语音
    private val interviewSpeech = SpeechRecognizerManager(getApplication())

    fun updateInterviewDraft(text: String) = _interview.update { it.copy(draft = text) }

    fun toggleInterviewMic() {
        val st = _interview.value
        if (st.recording) { interviewSpeech.stop(); return }
        if (st.initializing || st.finished || st.thinking) return
        _interview.update { it.copy(recording = true, voiceNotice = "正在聆听，停止后文字会进入输入框…") }
        interviewSpeech.start(
            onPartial = { partial -> _interview.update { it.copy(voiceNotice = "聆听中：$partial") } },
            onFinal = { text, code ->
                val notice = when (code) {
                    null -> if (text.isBlank()) "没有听清，请再试一次。" else "已转入输入框，可核对后发送。"
                    "not-allowed" -> "麦克风权限被拒绝，请在系统设置中允许录音权限。"
                    "no-speech" -> "没有听清回答，请再试一次或继续输入文字。"
                    "network" -> "语音识别服务暂时不可用，请检查网络或继续输入文字。"
                    "unsupported" -> "此设备不支持语音识别，请继续输入文字。"
                    "audio-capture" -> "找不到可用的麦克风，或设备正在被占用。"
                    else -> "暂时无法完成语音识别，可以继续输入文字。"
                }
                _interview.update { cur ->
                    val merged = if (text.isNotBlank()) (if (cur.draft.isBlank()) text.trim() else cur.draft.trimEnd() + "\n" + text.trim()) else cur.draft
                    cur.copy(draft = merged, recording = false, voiceNotice = notice)
                }
            },
        )
    }

    fun retryInterviewPage() {
        val st = _interview.value
        startInterviewPage(InterviewLaunch(companyMode = st.companyMode, company = st.company, role = st.role, difficulty = st.difficulty, directTopic = st.directTopic))
    }

    fun exitInterviewPage() {
        interviewSession++
        interviewSpeechJob?.cancel()
        interviewSpeech.cancel()
        stopInterviewSpeech()
        _interview.value = InterviewPageState()
    }

    // ---------- 简历扩写补写 / 按岗位定制（对齐网页 resume.expand / resume.tailor） ----------
    private fun refillFieldsFrom(message: String): List<String> {
        if (!Regex("(?:补写|补充|补全|重写|重写一下|写一段|写一份|帮我写|生成|没有|没写|空白|暂无|空着|不会写|不知道怎么写)").containsMatchIn(message)) return emptyList()
        val list = mutableListOf<String>()
        if (Regex("项目经历|项目经验|项目").containsMatchIn(message)) list.add("projectsRaw")
        if (Regex("工作或实习经历|工作经历|实习经历|实习经验|工作经验").containsMatchIn(message)) list.add("workRaw")
        if (Regex("专业技能|技能").containsMatchIn(message)) list.add("skills")
        if (Regex("自我评价|个人评价").containsMatchIn(message)) list.add("selfEval")
        return list
    }

    private fun roleFromResumeMessage(message: String): String {
        val patterns = listOf(
            Regex("(?:按|针对|面向|按照|根据)\\s*[「“\"]?([^「」“”\"，,。；;\\n]{2,24}?)[」”\"]?\\s*(?:岗位|职位|方向|的岗位)?\\s*(?:来)?(?:定制|优化|调整|改写|修改|重写|润色)"),
            Regex("(?:定制|优化|改写|重写|润色).{0,8}简历.{0,8}(?:成|为|到|针对|面向)\\s*[「“\"]?([^「」“”\"，,。；;\\n]{2,24}?)[」”\"]?\\s*(?:岗位|职位|方向)"),
            Regex("(?:定制|优化|改写|重写|润色).{0,6}简历.{0,6}(?:岗位|职位)\\s*[：:]\\s*([^，,。；;\\n]{2,24})"),
        )
        for (p in patterns) {
            val role = p.find(message)?.groupValues?.get(1)?.trim()?.replace(Regex("^(?:这个|该|一份|我的|简历|求职意向为?)"), "")?.trim()
            if (!role.isNullOrEmpty() && !Regex("^(?:简历|当前|现有|我的|一下)$").matches(role)) return role.take(24)
        }
        return ""
    }

    private suspend fun runResumeWriting(convId: String, userMessage: ChatMessage, route: Route, draft: ResumeDraft?, settings: AppSettings, model: ModelEntry?, canUseModel: Boolean) {
        val info = draft?.fields?.filterValues { it.isNotBlank() } ?: emptyMap()
        val message = userMessage.text.trim()
        if (info.isEmpty()) {
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage("还没有可扩写的简历内容。请先填写下面的 9 项简历模板并发给我，我会把内容扩写得更充实。"), createdAt = repo.now()))
            return
        }
        val refill: List<String>
        val role: String
        if (route.skillId == "resume.tailor") {
            val explicit = roleFromResumeMessage(message)
            role = explicit.ifEmpty { info["intent"].orEmpty() }
            if (role.isBlank()) {
                addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = "请告诉我要定制的目标岗位，例如：「按 Java 开发工程师岗位定制我的简历」或「针对前端工程师优化简历」。", needsInput = true, createdAt = repo.now()))
                return
            }
            val r = mutableListOf<String>()
            if (ResumeWriting.isReferenceContent(info["projectsRaw"])) r.add("projectsRaw")
            if (ResumeWriting.isReferenceContent(info["workRaw"])) r.add("workRaw")
            if (ResumeWriting.isReferenceContent(info["skills"]) || Regex("^专业基础[：:]", RegexOption.MULTILINE).containsMatchIn(info["skills"] ?: "")) r.add("skills")
            if (ResumeWriting.isReferenceContent(info["selfEval"]) || Regex("求职方向为").containsMatchIn(info["selfEval"] ?: "")) r.add("selfEval")
            refill = r
        } else {
            role = ""
            val explicit = refillFieldsFrom(message)
            val sparse = ResumeWriting.generatedResumeParts(info).mapNotNull { label ->
                when (label) {
                    "项目经历" -> "projectsRaw"
                    "工作或实习经历" -> "workRaw"
                    "专业技能" -> "skills"
                    "自我评价" -> "selfEval"
                    else -> null
                }
            }
            refill = explicit.ifEmpty { if (Regex("字数|太少|太短|太简单|太简略|不丰富|不够|详细|丰富|充实|扩充|扩写").containsMatchIn(message)) sparse else emptyList() }
        }
        val originalText = ResumeText.formatFields(info)
        val input = if (role.isNotBlank()) info + ("intent" to role) else info
        val filledParts = ResumeWriting.generatedResumeParts(input)
        var optimized = ResumeText.optimizeResumeText(input, refill.toSet())
        var optimizedText = ResumeText.formatFields(optimized)
        var remoteNote = ""
        if (canUseModel) {
            try {
                val roleNote = if (role.isNotBlank()) "目标岗位为「$role」。请把求职意向改为该岗位，技能按与该岗位的相关度排序并突出岗位关键词，项目与工作经历侧重体现与该岗位相关的能力，自我评价围绕该岗位撰写。" else ""
                val refillLabels = refill.map { label -> ResumeIntake.LABELS[label] ?: label }
                val prompt = listOfNotNull(
                    "你是专业的简历文字优化助手。请把用户填写的 9 项简历内容扩写润色得更充实、更专业：经历描述要展开成 2–4 条完整句子，突出个人行动、方法与可核实的结果；自我评价扩写为 100–160 字的完整段落；教育背景可补充主修课程；技能按类别整理。",
                    "用户写「暂无」「没有」或留空的字段，请结合求职意向与专业方向补写一份合理、通用的参考内容（例如课程设计项目、校内实训、常见技能组合与主修课程），让简历看起来完整，用户可在此基础上修改。",
                    roleNote.takeIf { it.isNotBlank() },
                    if (refillLabels.isNotEmpty()) "用户明确要求重写/补写的字段：${refillLabels.joinToString("、")}，请按求职意向重新撰写这些字段。" else null,
                    "严格要求：保留用户原文中的所有数字并原样输出；补写内容不得出现任何具体数字（如百分比、金额、人数、时间年限），不得编造真实公司名、学校名、奖项或证书；内容必须与求职意向匹配。",
                    "保持「姓名：」「年龄：」「求职意向：」「教育背景：」「专业技能：」「项目经历：」「工作或实习经历：」「自我评价：」「联系方式：」这 9 个标签格式，只输出优化后的简历文字，不要额外解释。",
                    "",
                    optimizedText,
                ).joinToString("\n")
                val polished = callModel(settings, model, "你是简历文字扩写润色助手。把内容写充实、专业，可为空白字段补写通用参考内容，但不得新增任何数字，也不编造真实公司名、学校名或奖项。只输出 9 项标签格式的简历文字。", emptyList(), prompt, 0.45)
                val cleaned = polished.trim()
                val parsed = ResumeIntake.parse(cleaned) ?: emptyMap()
                val allowed = ResumeText.numbersIn(originalText).toSet()
                val newNumbers = ResumeText.numbersIn(cleaned).filter { it !in allowed }
                val longFields = listOf("education", "skills", "projectsRaw", "workRaw", "selfEval").count { (parsed[it] ?: "").trim().length >= 12 }
                if (cleaned.isNotEmpty() && ResumeText.countFields(parsed) >= 6 && longFields >= 5 && newNumbers.isEmpty() && cleaned.length >= optimizedText.length * 0.8) {
                    var fixed = cleaned
                    for ((key, label) in listOf("name" to "姓名", "age" to "年龄", "contactRaw" to "联系方式")) {
                        if (parsed[key].isNullOrBlank() && !optimized[key].isNullOrBlank()) {
                            val line = "$label：${optimized[key]}"
                            val re = Regex("^[ \\t]*$label[：:].*$", RegexOption.MULTILINE)
                            fixed = if (re.containsMatchIn(fixed)) re.replace(fixed, line) else "$fixed\n$line"
                        }
                    }
                    val groupLines: (String?) -> Int = { v -> (v ?: "").split("\n").count { Regex("^[^：:\\n]{1,12}[：:]\\s*\\S").containsMatchIn(it) } }
                    if (groupLines(optimized["skills"]) >= 2 && groupLines(parsed["skills"]) < groupLines(optimized["skills"])) {
                        fixed = Regex("^[ \\t]*专业技能[：:][\\s\\S]*?(?=^[ \\t]*(?:项目经历|工作或实习经历|自我评价|联系方式)[：:]|$)", RegexOption.MULTILINE).replace(fixed, "专业技能：\n${optimized["skills"]}\n")
                    }
                    optimized = ResumeText.optimizeResumeText(optimized + parsed.filterValues { it.isNotBlank() })
                    optimizedText = fixed.take(8000)
                    remoteNote = "已由 AI 模型扩写润色，未新增任何数字；补写的参考内容请按真实情况核对修改。"
                }
            } catch (t: Throwable) {
                if (t is CancellationException) throw t
            }
        }
        val heading = when {
            route.skillId == "resume.tailor" -> "已按「$role」岗位定制你的简历文字（可直接复制到下载好的模板中）："
            refill.isNotEmpty() -> "已为你扩写补写以下内容：${refill.map { ResumeIntake.LABELS[it] ?: it }.joinToString("、")}（可直接复制到下载好的模板中）："
            else -> "已扩写你的简历文字（可直接复制到下载好的模板中）："
        }
        val lines = mutableListOf(heading, "", optimizedText)
        if (remoteNote.isNotEmpty()) {
            lines.add(""); lines.add("优化说明：$remoteNote")
        } else {
            val parts = (refill.map { ResumeIntake.LABELS[it] ?: it } + filledParts).distinct()
            if (parts.isNotEmpty()) { lines.add(""); lines.add("优化说明：${parts.joinToString("、")} 已按求职意向补写参考内容，请按你的真实情况核对修改。") }
        }
        val fullText = lines.joinToString("\n")
        saveDraftFields(optimized)
        streamReply(convId, "resume") { fullText }
    }

    private fun canUseModelNow(settings: AppSettings, model: ModelEntry?): Boolean =
        (settings.provider == "shared" && _state.value.aiAvailable) || (settings.provider == "custom" && model != null)

    private fun selectedModel(settings: AppSettings): ModelEntry? =
        _state.value.models.firstOrNull { it.id == settings.selectedModelId } ?: _state.value.models.firstOrNull()

    private fun setThinking(title: String, phase: String, line: String? = null) {
        _state.update { st ->
            val prev = st.thinking?.lines ?: emptyList()
            val lines = if (line != null) prev + line else prev
            st.copy(thinking = ThinkingState(title = title, phase = phase, lines = lines))
        }
    }

    private fun addAssistant(convId: String, message: ChatMessage) {
        patchConversation(convId) { it.copy(messages = it.messages + message, updatedAt = repo.now()) }
        if (_state.value.settings.autoSpeak && message.kind == "text" && message.role == "assistant" && message.text.isNotBlank() && message.status != "error") {
            tts.speak(message.text, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, currentTier())
        }
    }

    /** 调用远程模型，把一次性返回的文本按节奏逐段揭示为可视化流式输出。 */
    private suspend fun streamReply(convId: String, agentId: String, onFinal: (suspend (ChatMessage) -> Unit)? = null, fullTextPromise: suspend () -> String): String {
        setThinking("生成回答", "writing", "正在组织语言并生成回答…")
        val fullText = fullTextPromise()
        val msgId = repo.newId()
        val placeholder = ChatMessage(id = msgId, role = "assistant", kind = "text", agentId = agentId, text = "", streaming = true, status = "pending", createdAt = repo.now())
        patchConversation(convId) { it.copy(messages = it.messages + placeholder) }
        _state.update { it.copy(streamingMessageId = msgId, thinking = null) }
        var shown = 0
        while (currentCoroutineContext().isActive) {
            val next = StreamReveal.nextRevealedText(fullText, shown)
            if (next.length == shown) break
            shown = next.length
            patchConversation(convId) { c -> c.copy(messages = c.messages.map { if (it.id == msgId) it.copy(text = next) else it }) }
            delay(StreamReveal.INTERVAL_MS)
        }
        val finalMsg = placeholder.copy(text = fullText, streaming = false, status = "done")
        patchConversation(convId) { c -> c.copy(messages = c.messages.map { if (it.id == msgId) finalMsg else it }, updatedAt = repo.now()) }
        _state.update { it.copy(streamingMessageId = null) }
        if (_state.value.settings.autoSpeak && agentId != "interviewer") tts.speak(fullText, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, 2)
        onFinal?.invoke(finalMsg)
        return fullText
    }

    private suspend fun callModel(settings: AppSettings, model: ModelEntry?, system: String, history: List<ApiMessage>, user: String, temperature: Double = settings.temperature): String {
        val messages = mutableListOf(ApiMessage("system", system))
        messages.addAll(history)
        messages.add(ApiMessage("user", user))
        return repo.remoteChat(settings, model, messages, temperature)
    }

    private fun memorySystem(): String {
        if (!_state.value.settings.memoryEnabled) return ""
        return AgentEngine.memoryPrompt(_state.value.memory)
    }

    private fun memorySuffix(): String {
        val p = memorySystem()
        return if (p.isBlank()) "" else "\n\n$p"
    }

    private fun dropLastUser(history: List<ApiMessage>, userText: String): List<ApiMessage> =
        if (history.lastOrNull()?.role == "user" && history.lastOrNull()?.content == userText) history.dropLast(1) else history

    private suspend fun runQa(convId: String, conv: Conversation, userMessage: ChatMessage, attachment: Attachment?, route: Route, settings: AppSettings, model: ModelEntry?) {
        val parts = mutableListOf(Prompts.QA_SYSTEM)
        val mem = memorySystem()
        if (mem.isNotBlank()) parts.add(mem)
        val attBlock = AgentEngine.attachmentBlock(attachment)
        if (attBlock.isNotBlank()) parts.add(attBlock)
        val extra = when (route.skillId) {
            "qa.code" -> "\n\n当前任务为编程与技术解答：请先说明问题原因或思路，再给出完整可运行的代码（带语言标识），必要时补充边界条件、复杂度分析与常见坑。"
            "qa.career" -> "\n\n当前任务为职业规划咨询：请先澄清目标与现状，再给出 3—6 个月与 1—3 年的阶段路径、可执行行动、需要补的能力与风险提示，使用 Markdown 小标题与列表，不编造用户经历。"
            "qa.summarize" -> "\n\n当前任务为附件内容总结：请只依据附件正文，用 Markdown 给出「一句话结论、核心要点、关键信息（表格）、待办/下一步」，不确定的信息明确标注，不编造。"
            else -> ""
        }
        val system = parts.joinToString("\n\n") + extra
        val history = dropLastUser(AgentEngine.qaHistory(conv), userMessage.text)
        val userContent = userMessage.text.ifBlank { if (attachment != null) "请阅读并总结附件内容。" else "你好" }
        val temperature = when (route.skillId) { "qa.code", "qa.summarize" -> 0.3; "qa.career" -> 0.6; else -> settings.temperature }
        try {
            streamReply(convId, "qa") { callModel(settings, model, system, history, userContent, temperature) }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = "qa", status = "error", text = "AI 问答暂时没有完成：${friendlyError(t)}。请检查网络或模型配置后重试。", createdAt = repo.now()))
        }
    }

    private fun buildTemplateLibrary(): List<TemplateDto> {
        val all = _state.value.templates
        if (all.isEmpty()) return emptyList()
        val seen = LinkedHashSet<String>()
        val picked = mutableListOf<TemplateDto>()
        fun add(t: TemplateDto) {
            if (picked.size >= 12 || seen.contains(t.id)) return
            seen.add(t.id)
            picked.add(t.copy(
                downloadUrl = t.downloadUrl.ifBlank { TemplateLibrary.downloadUrl(t.id) },
                fileName = t.fileName.ifBlank { TemplateLibrary.fileName(t.id) },
                previewUrl = t.previewUrl.ifBlank { TemplateLibrary.previewUrl(t.id) },
                htmlUrl = t.htmlUrl.ifBlank { TemplateLibrary.htmlUrl(t.id) },
            ))
        }
        val families = mutableSetOf<String>()
        for (t in all) if (families.add(t.colorFamily)) add(t)
        for (t in all) add(t)
        return picked
    }

    private fun templateMessage(text: String = "请填写下面的简历模板，把真实信息发给我，我会调用优化技能输出优化后的简历文字。"): String =
        "$text\n\n${ResumeText.FIELDS_TEMPLATE}"

    /** 「快捷输入」：把 9 项填写模板预填进输入框（已有内容时追加，已包含模板时不重复），并聚焦输入框。 */
    fun quickFill(text: String = ResumeText.FIELDS_TEMPLATE) {
        _state.update { st ->
            val trimmed = st.draft.trim()
            val next = when {
                trimmed.isEmpty() -> text
                trimmed.contains("姓名：") && trimmed.contains("联系方式：") -> st.draft
                else -> trimmed + "\n" + text
            }
            st.copy(draft = next, focusInputTick = System.currentTimeMillis())
        }
    }

    private suspend fun runResumeHistory(convId: String, draft: ResumeDraft?) {
        val hasContent = draft != null && draft.fields.values.any { it.isNotBlank() }
        if (hasContent) {
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = "当前会话的简历文字如下：\n\n${ResumeText.formatFields(draft!!.fields)}", createdAt = repo.now()))
        } else {
            addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage("还没有已优化的简历文字。请填写下面的 9 项简历模板发给我优化，或先从模板库预览下载喜欢的模板。"), quickFill = true, createdAt = repo.now()))
        }
        val library = buildTemplateLibrary()
        if (library.isNotEmpty()) {
            addAssistant(convId, ChatMessage(
                id = repo.newId(), role = "assistant", kind = "templates", agentId = "resume",
                text = "简历模板库 · 预览挑选", templates = library,
                total = _state.value.templates.size, createdAt = repo.now(),
            ))
        }
    }

    private suspend fun runResume(convId: String, conv: Conversation, userMessage: ChatMessage, route: Route, draft: ResumeDraft?, settings: AppSettings, model: ModelEntry?, canUseModel: Boolean, isIntake: Boolean) {
        when (route.skillId) {
            "resume.analyze" -> {
                val hasDraft = draft != null && draft.fields.values.any { it.isNotBlank() }
                if (!hasDraft || !canUseModel) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = AgentEngine.localResumeChecklist(draft), needsInput = !hasDraft, createdAt = repo.now()))
                    return
                }
                val system = Prompts.RESUME_ANALYZE_SYSTEM + memorySuffix()
                val user = "请审阅以下简历文字：\n${ResumeIntake.buildResumeText(draft!!.fields)}"
                try {
                    streamReply(convId, "resume") { callModel(settings, model, system, emptyList(), user, 0.4) }
                } catch (t: Throwable) {
                    if (t is CancellationException) throw t
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = AgentEngine.localResumeChecklist(draft), createdAt = repo.now()))
                }
            }
            "resume.fromInterview" -> {
                val practice = _state.value.practice.takeLast(5)
                val hasDraft = draft != null && draft.fields.values.any { it.isNotBlank() }
                if (!hasDraft) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage("还没有可优化的简历。请先填写下面的 9 项简历模板并发给我，我再结合复盘反馈优化文字。"), createdAt = repo.now()))
                    return
                }
                if (practice.isEmpty()) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = "本机还没有可用的面试练习记录。先完成几轮模拟面试，我再根据复盘结果帮你优化简历文字。", createdAt = repo.now()))
                    return
                }
                val feedback = practice.flatMap { listOfNotNull(if (it.answer.trim().length < 60) "第 ${it.question.take(30)}… 的回答偏短，建议补充具体行动与结果" else null, if (!Regex("\\d").containsMatchIn(it.answer)) "第 ${it.question.take(30)}… 的回答缺少量化数据" else null) }.distinct().take(5)
                val optimizeRoute = route.copy(skillId = "resume.optimize")
                val req = "结合以下面试复盘反馈优化简历文字（只调整措辞与重点，不编造经历和数字）：${feedback.joinToString("；").ifEmpty { "表达更聚焦岗位要求" }}"
                runResume(convId, conv, userMessage.copy(text = req), optimizeRoute, draft, settings, model, canUseModel, isIntake = false)
            }
            "resume.optimize", "resume.modify" -> {
                val message = userMessage.text.trim()
                if (message.isEmpty()) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage(), createdAt = repo.now()))
                    return
                }
                var info: Map<String, String> = if (route.skillId == "resume.optimize") ResumeIntake.parse(message) ?: parseFieldsLoose(message) else emptyMap()
                if (route.skillId == "resume.optimize" && ResumeText.countFields(info) < 2) {
                    val parsed = ResumeIntake.parse(message) ?: parseFieldsLoose(message)
                    if (parsed.values.any { it.isNotBlank() }) info = parsed
                }
                if (route.skillId == "resume.optimize" && ResumeText.countFields(info) < 2) {
                    val prevFields = draft?.fields ?: emptyMap()
                    if (ResumeText.countFields(prevFields) >= 2 && !isIntake) {
                        info = prevFields
                    } else {
                        addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage("没有识别到可优化的简历内容。请按下面的 9 项模板填写真实信息后再发送。"), needsInput = true, createdAt = repo.now()))
                        return
                    }
                }
                if (route.skillId == "resume.modify") {
                    val prevFields = draft?.fields ?: emptyMap()
                    if (prevFields.values.none { it.isNotBlank() }) {
                        addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = templateMessage("还没有可修改的简历文字。请先填写下面的 9 项简历模板并发给我，我会优化成更专业的简历文字。"), createdAt = repo.now()))
                        return
                    }
                    if (!canUseModel) {
                        addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", status = "error", reason = "not-configured", text = "AI 修改简历文字需要远程模型。请到「系统设置」启用共享远程模型或配置自定义模型；也可以直接重新填写 9 项模板，本地即可优化。", createdAt = repo.now()))
                        return
                    }
                    val system = Prompts.RESUME_MODIFY_SYSTEM + memorySuffix()
                    val history = dropLastUser(AgentEngine.qaHistory(conv), message)
                    val user = "当前简历文字：\n${ResumeText.formatFields(prevFields)}\n\n修改要求：$message"
                    try {
                        val full = callModel(settings, model, system, history, user, 0.4)
                        val parsed = ResumeIntake.parse(full)
                        val merged = if (parsed != null && parsed.values.any { it.isNotBlank() }) prevFields + parsed.filterValues { it.isNotBlank() } else prevFields
                        if (merged != prevFields) saveDraftFields(merged)
                        streamReply(convId, "resume") { full }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "error", agentId = "resume", status = "error", text = "简历修改暂时没有完成：${friendlyError(t)}", createdAt = repo.now()))
                    }
                    return
                }
                // resume.optimize：解析 9 项 → 本地扩写优化 → 可选远程扩写润色（校验不新增数字）→ 只输出优化后的文字
                val originalText = ResumeText.formatFields(info)
                val filledParts = ResumeWriting.generatedResumeParts(info)
                var optimized = ResumeText.optimizeResumeText(info)
                var optimizedText = ResumeText.formatFields(optimized)
                var remoteNote = ""
                if (canUseModel) {
                    try {
                        val prompt = listOf(
                            "你是专业的简历文字优化助手。请把用户填写的 9 项简历内容扩写润色得更充实、更专业：经历描述要展开成 2–4 条完整句子，突出个人行动、方法与可核实的结果；自我评价扩写为 100–160 字的完整段落；教育背景可补充主修课程；技能按类别整理。",
                            "用户写「暂无」「没有」或留空的字段，请结合求职意向与专业方向补写一份合理、通用的参考内容（例如课程设计项目、校内实训、常见技能组合与主修课程），让简历看起来完整，用户可在此基础上修改。",
                            "严格要求：保留用户原文中的所有数字并原样输出；补写内容不得出现任何具体数字（如百分比、金额、人数、时间年限），不得编造真实公司名、学校名、奖项或证书；内容必须与求职意向匹配。",
                            "保持「姓名：」「年龄：」「求职意向：」「教育背景：」「专业技能：」「项目经历：」「工作或实习经历：」「自我评价：」「联系方式：」这 9 个标签格式，只输出优化后的简历文字，不要额外解释。",
                            "",
                            optimizedText,
                        ).joinToString("\n")
                        val polished = callModel(settings, model, "你是简历文字扩写润色助手。把内容写充实、专业，可为空白字段补写通用参考内容，但不得新增任何数字，也不编造真实公司名、学校名或奖项。只输出 9 项标签格式的简历文字。", emptyList(), prompt, 0.45)
                        val cleaned = polished.trim()
                        val parsed = parseFieldsLoose(cleaned)
                        val allowed = ResumeText.numbersIn(originalText).toSet()
                        val newNumbers = ResumeText.numbersIn(cleaned).filter { it !in allowed }
                        val longFields = listOf("education", "skills", "projectsRaw", "workRaw", "selfEval").count { (parsed[it] ?: "").trim().length >= 12 }
                        if (cleaned.isNotEmpty() && ResumeText.countFields(parsed) >= 6 && longFields >= 5 && newNumbers.isEmpty() && cleaned.length >= optimizedText.length * 0.8) {
                            var fixed = cleaned
                            for ((key, label) in listOf("name" to "姓名", "age" to "年龄", "contactRaw" to "联系方式")) {
                                if (parsed[key].isNullOrBlank() && !optimized[key].isNullOrBlank()) {
                                    val line = "$label：${optimized[key]}"
                                    val re = Regex("^[ \\t]*$label[：:].*$", RegexOption.MULTILINE)
                                    fixed = if (re.containsMatchIn(fixed)) re.replace(fixed, line) else "$fixed\n$line"
                                }
                            }
                            val groupLines: (String?) -> Int = { v -> (v ?: "").split("\n").count { Regex("^[^：:\\n]{1,12}[：:]\\s*\\S").containsMatchIn(it) } }
                            if (groupLines(optimized["skills"]) >= 2 && groupLines(parsed["skills"]) < groupLines(optimized["skills"])) {
                                fixed = Regex("^[ \\t]*专业技能[：:][\\s\\S]*?(?=^[ \\t]*(?:项目经历|工作或实习经历|自我评价|联系方式)[：:]|$)", RegexOption.MULTILINE).replace(fixed, "专业技能：\n${optimized["skills"]}\n")
                            }
                            optimized = ResumeText.optimizeResumeText(optimized + parsed.filterValues { it.isNotBlank() })
                            optimizedText = fixed.take(8000)
                            remoteNote = "已由 AI 模型扩写润色，未新增任何数字；补写的参考内容请按真实情况核对修改。"
                        }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        // 远程润色失败时保留本地优化结果
                    }
                }
                val lines = mutableListOf("已优化你的简历文字（可直接复制到下载好的模板中）：", "", optimizedText)
                if (remoteNote.isNotEmpty()) { lines.add(""); lines.add("优化说明：$remoteNote") }
                else if (filledParts.isNotEmpty()) { lines.add(""); lines.add("优化说明：内容偏少的部分（${filledParts.joinToString("、")}）已按求职意向补写参考内容，请按你的真实情况核对修改。") }
                val fullText = lines.joinToString("\n")
                saveDraftFields(optimized)
                streamReply(convId, "resume") { fullText }
            }
            else -> addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "resume", text = "请告诉我你想对简历做什么：获取 9 项填写模板、下载简历模板库、优化我的简历文字。", createdAt = repo.now()))
        }
    }

    /** 宽松解析 9 项标签（不要求姓名），用于用户只填了部分字段时仍能进入优化。 */
    private fun parseFieldsLoose(text: String): Map<String, String> {
        val map = linkedMapOf<String, MutableList<String>>()
        var key: String? = null
        for (line in text.split(Regex("\\r?\\n"))) {
            val f = ResumeIntake.parseLine(line)
            if (f != null) {
                key = f.first
                map.getOrPut(key) { mutableListOf() }.add(f.second)
            } else if (key != null) {
                map.getValue(key).add(line)
            }
        }
        return ResumeIntake.FIELDS.associate { (id, _) -> id to (map[id]?.joinToString("\n")?.trim() ?: "") }
    }

    private suspend fun saveDraftFields(fields: Map<String, String>, templateId: String? = null) {
        val prev = _state.value.resumeDraft
        val merged = fields.filterValues { it.isNotBlank() }
        if (merged.isEmpty()) return
        val draft = ResumeDraft(
            id = prev?.id ?: repo.newId(),
            name = merged["name"].orEmpty(),
            intent = merged["intent"].orEmpty(),
            templateId = templateId ?: prev?.templateId ?: "单页02",
            fields = merged,
            updatedAt = repo.now(),
        )
        store.saveResumeDraft(draft)
        val hist = (_state.value.resumeHistory.filterNot { it.id == draft.id } + draft).takeLast(20)
        store.saveResumeHistory(hist)
        if (_state.value.settings.memoryEnabled) {
            val cur = _state.value.memory.associateBy { it.label }.toMutableMap()
            val pairs = listOf("姓名" to merged["name"], "求职意向" to merged["intent"], "教育背景" to merged["education"], "专业技能" to merged["skills"])
            for ((label, value) in pairs) {
                if (!value.isNullOrBlank()) {
                    val old = cur[label]
                    cur[label] = MemoryItem(id = old?.id ?: repo.newId(), label = label, value = value.take(200), createdAt = old?.createdAt ?: repo.now())
                }
            }
            store.saveMemory(cur.values.sortedBy { it.createdAt })
        }
    }

    private fun formatTime(ts: Long): String = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA).format(Date(ts))

    // ---------- 模板下载 ----------
    fun downloadTemplate(template: TemplateDto) {
        val name = template.fileName.ifBlank { TemplateLibrary.fileName(template.id) }
        val url = template.downloadUrl.ifBlank { TemplateLibrary.downloadUrl(template.id) }
        startTemplateDownload(url, name)
    }

    private fun startTemplateDownload(pathOrUrl: String, fileName: String) {
        if (_state.value.download.active != null) { notify("正在下载其他模板，请稍候"); return }
        viewModelScope.launch {
            _state.update { it.copy(download = DownloadUiState(active = fileName, progress = 0, message = "正在下载 $fileName…")) }
            try {
                val file = repo.downloadTemplate(_state.value.settings, pathOrUrl, fileName, { percent ->
                    _state.update { it.copy(download = it.download.copy(progress = percent)) }
                })
                val mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                _state.update { it.copy(download = DownloadUiState(active = null, progress = 100, message = "已下载：$fileName")) }
                // 优先交给系统应用打开（WPS / 文件管理），没有可用应用时回退到系统分享面板
                if (openWithSystem(file, mime)) {
                    _state.update { it.copy(download = it.download.copy(message = "已下载并用系统应用打开：$fileName")) }
                    return@launch
                }
                _state.update { it.copy(fileShare = FileShare(file.absolutePath, mime, fileName)) }
            } catch (t: Throwable) {
                if (t is CancellationException) throw t
                _state.update { it.copy(download = DownloadUiState(active = null, progress = 0, message = "下载失败：${friendlyError(t)}", error = true)) }
            }
        }
    }

    /** 加载模板第一页预览 PDF 字节（供本地渲染缩略图/大图），带内存缓存。 */
    private val pdfCache = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()

    suspend fun templatePdf(template: TemplateDto): ByteArray? {
        val url = template.previewUrl.ifBlank { TemplateLibrary.previewUrl(template.id) }
        pdfCache[url]?.let { return it }
        return try {
            val bytes = repo.fetchTemplatePdf(_state.value.settings, url)
            pdfCache[url] = bytes
            bytes
        } catch (t: Throwable) {
            null
        }
    }

    fun clearDownloadMessage() = _state.update { it.copy(download = it.download.copy(message = null, error = false)) }

    /** 用系统 ACTION_VIEW 打开已下载的 docx/zip（可交给 WPS、文件管理等应用）；失败返回 false 由调用方回退到分享面板。 */
    private fun openWithSystem(file: File, mime: String): Boolean = try {
        val uri = androidx.core.content.FileProvider.getUriForFile(getApplication(), "${getApplication<Application>().packageName}.fileprovider", file)
        val intent = android.content.Intent(android.content.Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION or android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        getApplication<Application>().startActivity(intent)
        true
    } catch (e: Exception) { false }

    // ---------- 各 Agent ----------
    private suspend fun runInterviewer(convId: String, conv: Conversation, userMessage: ChatMessage, route: Route, draft: ResumeDraft?, settings: AppSettings, model: ModelEntry?, canUseModel: Boolean) {
        val questionCards = conv.messages.filter { it.kind == "question" && !it.question.isNullOrBlank() }
        val lastCard = route.args["questionId"]?.let { id -> questionCards.firstOrNull { it.id == id } } ?: questionCards.lastOrNull()
        when (route.skillId) {
            "interview.hint" -> {
                if (lastCard == null) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = AgentEngine.localBasic("no-question"), createdAt = repo.now()))
                    return
                }
                val hint = if (canUseModel) runCatching {
                    callModel(settings, model,
                        "你是候选人身边的面试教练小机器人。根据面试官当前问题与简历概要给出作答思路提示：点明回答结构（背景→做法→结果）与1-2个可结合简历经历的要点；不要代写完整回答，不得编造经历；口语化、不超过80字；只输出提示文本，不要前缀或markdown。" + (if (draft != null) "\n简历概要：${ResumeIntake.buildResumeText(draft.fields).take(800)}" else ""),
                        emptyList(), "面试官当前问题：${lastCard.question}\n请给提示。", 0.5)
                }.getOrNull()?.takeIf { it.isNotBlank() } else null
                streamReply(convId, "interviewer") { hint ?: AgentEngine.localHint(lastCard.question ?: "") }
            }
            "interview.deep" -> {
                val question = lastCard?.question
                if (question == null) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = "当前还没有可追问的题目。请先让我出一道面试题。", createdAt = repo.now()))
                    return
                }
                val answer = userMessage.text.trim()
                val label = Registry.skill("interviewer", "interview.deep")?.label ?: ""
                if (answer.isEmpty() || answer == label) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = "请先写下你对这道题的回答，我会针对细节和真实性继续追问。", createdAt = repo.now()))
                    return
                }
                val next = if (canUseModel) runCatching {
                    val system = Prompts.interviewSystemWithResume(draft?.fields) + "\n这是真实性深度追问：围绕候选人回答里的细节、个人贡献和可核实结果继续追问，只问一个问题，先指出回答中需要证据的地方，再发问。"
                    val q = callModel(settings, model, system, listOf(ApiMessage("assistant", question), ApiMessage("user", answer)), "请针对我刚才的回答做真实性深度追问。", 0.7)
                    Prompts.parseQuestionPayload(q).first
                }.getOrNull()?.takeIf { it.isNotBlank() } else null
                val qText = next ?: "真实性追问：你刚才的回答里提到了具体做法，请再补充一个可核实的细节——当时的数据、你个人的具体贡献分别是什么？如果没有确切数字，你如何证明这件事确实由你完成？"
                recordPractice(convId, question, answer)
                addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "question", agentId = "interviewer", question = qText, questionSource = if (next != null) "remote" else "local", replyTo = lastCard.id, text = qText, createdAt = repo.now()))
            }
            "interview.evaluate" -> {
                val answer = userMessage.text.trim()
                val question = lastCard?.question ?: ""
                if (answer.isEmpty()) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = "请把你的回答发给我，我会给出点评。", createdAt = repo.now()))
                    return
                }
                if (canUseModel) {
                    try {
                        val system = "你是面试官，请对候选人的回答做即时点评：给出 0-100 分、2 个亮点、2 个缺失要点与 1 条改进方向；不编造经历。使用 Markdown，开头写「得分：X 分」。"
                        val user = (if (question.isNotBlank()) "题目：$question\n\n" else "") + "我的回答：$answer"
                        streamReply(convId, "interviewer") { callModel(settings, model, system, emptyList(), user, 0.4) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "interviewer") { AgentEngine.localEvaluate(answer) }
                    }
                } else {
                    streamReply(convId, "interviewer") { AgentEngine.localEvaluate(answer) }
                }
            }
            "interview.pressure" -> {
                val answer = userMessage.text.trim()
                val question = lastCard?.question ?: ""
                val label = Registry.skill("interviewer", "interview.pressure")?.label ?: ""
                val focusSource = answer.ifBlank { question }
                if (focusSource.isBlank() || answer == label) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = "请先给我一个回答或题目，我才能开始压力追问。", createdAt = repo.now()))
                    return
                }
                val text = if (canUseModel) runCatching {
                    val system = Prompts.interviewSystemWithResume(draft?.fields) + "\n" + InterviewEngine.HELL_SYSTEM
                    val q = callModel(settings, model, system, listOf(ApiMessage("assistant", question.ifBlank { "（当前题目）" }), ApiMessage("user", answer.ifBlank { "（未回答）" })), "请对刚才的内容进行地狱模式压力追问，只输出一个尖锐的追问问题。", 0.9)
                    Prompts.parseQuestionPayload(q).first
                }.getOrNull()?.takeIf { it.isNotBlank() } else null
                val qText = text ?: InterviewEngine.hellPressure(question, answer)
                if (question.isNotBlank() && answer.isNotBlank() && answer != label) recordPractice(convId, question, answer)
                addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "question", agentId = "interviewer", question = qText, questionSource = if (text != null) "remote" else "local", replyTo = lastCard?.id, text = qText, createdAt = repo.now()))
            }
            "interview.plan" -> {
                val role = AgentEngine.extractRole(userMessage.text) ?: draft?.intent?.takeIf { it.isNotBlank() } ?: "目标岗位"
                if (canUseModel) {
                    try {
                        val system = "你是面试准备顾问。按目标岗位生成面试准备计划：核心职责、必备技能、高频问题（6-8 个）与分阶段练习步骤。使用 Markdown，具体可执行。"
                        val user = "目标岗位：$role\n用户补充：${userMessage.text.take(800)}" + (if (draft != null) "\n简历概要：${ResumeIntake.buildResumeText(draft.fields).take(1000)}" else "")
                        streamReply(convId, "interviewer") { callModel(settings, model, system, emptyList(), user, 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "interviewer") { AgentEngine.localPlan(role) }
                    }
                } else streamReply(convId, "interviewer") { AgentEngine.localPlan(role) }
            }
            else -> { // interview.quick
                val answering = lastCard != null && route.args["questionId"] == null
                val label = Registry.skill("interviewer", "interview.quick")?.label ?: ""
                val text = userMessage.text.trim()
                val isAnswer = answering && text.isNotEmpty() && text != label
                val hell = conv.difficulty == "hell"
                val system = Prompts.interviewSystemWithResume(draft?.fields) + (if (hell) "\n" + InterviewEngine.HELL_SYSTEM else "")

                // 地狱模式：对候选人本轮回答做质量判定，不满意即坚定淘汰（不再给第二次机会），直接结束并给出复盘。
                if (hell && answering && isAnswer) {
                    val question = lastCard!!.question ?: ""
                    val quality = InterviewEngine.answerQuality(text, question)
                    recordPractice(convId, question, text)
                    val roundIndex = questionCards.size
                    val reaction = InterviewEngine.hellReaction(quality, roundIndex)
                    if (InterviewEngine.isHellRejected(quality, 4)) {
                        addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "interviewer", text = "${reaction}面试到此结束。", createdAt = repo.now()))
                        val report = InterviewEngine.buildReport(_state.value.practice, endedByHell = true)
                        val rounds = buildRoundSummaries(_state.value.practice.takeLast(5), endedByHell = true)
                        val notes = mutableListOf("已复盘最近 ${rounds.size} 轮问答 · 地狱模式淘汰")
                        notes.addAll(report.improvements.take(2))
                        addAssistant(convId, ChatMessage(
                            id = repo.newId(), role = "assistant", kind = "coach-summary", agentId = "coach",
                            text = "本次练习复盘", score = report.overall, level = "地狱模式 · 已被淘汰",
                            notes = notes, rounds = rounds, report = report, createdAt = repo.now(),
                        ))
                        return
                    }
                    // 通过本轮：给出专业点评 + 下一个更深入的追问
                    var nextQuestion: String? = null
                    if (canUseModel) {
                        nextQuestion = runCatching {
                            val history = listOf(ApiMessage("assistant", question), ApiMessage("user", text))
                            val user = "刚才回答不满意：候选人已被判定不合格，直接指出最关键的证据缺口并追问更深入、更严格的问题；保持冷静专业，不要说「再给一次机会」或任何安慰、降低难度的话，也不要讽刺或贬低。只输出下一个追问问题。"
                            val raw = callModel(settings, model, system, history, user, 0.85)
                            Prompts.parseQuestionPayload(raw).first
                        }.getOrNull()?.takeIf { it.isNotBlank() }
                    }
                    val questionText = reaction + (nextQuestion ?: AgentEngine.followUpQuestion(questionCards.size))
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "question", agentId = "interviewer", question = questionText, questionSource = if (nextQuestion != null) "remote" else "local", replyTo = lastCard.id, text = questionText, createdAt = repo.now()))
                    if (_state.value.settings.autoReadQuestion || _state.value.settings.autoSpeak) {
                        _state.update { it.copy(speakingMessageId = _state.value.conversations.firstOrNull { c -> c.id == convId }?.messages?.lastOrNull()?.id) }
                        tts.speak(questionText, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, currentTier())
                    }
                    return
                }

                var nextQuestion: String? = null
                if (canUseModel) {
                    nextQuestion = runCatching {
                        val history = if (answering) listOf(ApiMessage("assistant", lastCard!!.question ?: ""), ApiMessage("user", if (isAnswer) text else "（请继续出题）")) else emptyList()
                        val user = if (answering) "请基于我刚才的回答，生成下一个追问。追问必须紧扣最近一次回答的实际内容，只问一个问题。" else "请生成第一个面试问题。"
                        val raw = callModel(settings, model, system, history, user, if (hell) 0.8 else 0.65)
                        Prompts.parseQuestionPayload(raw).first
                    }.getOrNull()?.takeIf { it.isNotBlank() }
                }
                if (answering && isAnswer) recordPractice(convId, lastCard!!.question ?: "", text)
                val questionText = nextQuestion ?: if (answering) AgentEngine.followUpQuestion(questionCards.size) else if (hell) AgentEngine.firstQuestionHell() else AgentEngine.firstQuestion()
                if (!canUseModel) setThinking("生成回答", "writing", if (hell) "地狱模式本地题库出题中…" else "本地题库出题中…")
                val msgId = repo.newId()
                val placeholder = ChatMessage(id = msgId, role = "assistant", kind = "question", agentId = "interviewer", question = questionText, questionSource = if (nextQuestion != null) "remote" else "local", replyTo = if (answering) lastCard?.id else null, text = "", streaming = true, status = "pending", createdAt = repo.now())
                patchConversation(convId) { it.copy(messages = it.messages + placeholder) }
                _state.update { it.copy(streamingMessageId = msgId, thinking = null) }
                var shown = 0
                while (true) {
                    val next = StreamReveal.nextRevealedText(questionText, shown)
                    if (next.length == shown) break
                    shown = next.length
                    patchConversation(convId) { c -> c.copy(messages = c.messages.map { if (it.id == msgId) it.copy(text = next) else it }) }
                    delay(StreamReveal.INTERVAL_MS)
                }
                patchConversation(convId) { c -> c.copy(messages = c.messages.map { if (it.id == msgId) it.copy(text = questionText, streaming = false, status = "done") else it }, updatedAt = repo.now()) }
                _state.update { it.copy(streamingMessageId = null) }
                if (_state.value.settings.autoReadQuestion || _state.value.settings.autoSpeak) {
                    _state.update { it.copy(speakingMessageId = msgId) }
                    tts.speak(questionText, _state.value.settings.ttsRate, _state.value.settings.interviewerGender, currentTier())
                }
                if (_state.value.settings.memoryEnabled && questionCards.size >= 1 && !hell) {
                    val list = (_state.value.memory.filterNot { it.label == "薄弱项" } + MemoryItem(repo.newId(), "薄弱项", "已练习 ${questionCards.size + 1} 道面试题，继续用 STAR 结构补充量化结果", repo.now())).takeLast(12)
                    store.saveMemory(list)
                }
            }
        }
    }

    private fun buildRoundSummaries(practice: List<PracticeRecord>, endedByHell: Boolean = false): List<RoundSummary> =
        practice.takeLast(5).mapIndexed { index, rec ->
            val q = InterviewEngine.answerQuality(rec.answer, rec.question)
            RoundSummary(round = index + 1, q = rec.question, a = rec.answer, tier = if (endedByHell) 4 else 2, qualityScore = q.score, length = q.length, metrics = q.metrics, structure = q.structure, depth = q.depth, topics = q.topics.size, evasive = q.evasive, stuffing = q.stuffing)
        }

    private suspend fun recordPractice(convId: String, question: String, answer: String) {
        val q = InterviewEngine.answerQuality(answer, question)
        val record = PracticeRecord(
            id = repo.newId(), conversationId = convId, question = question, answer = answer, createdAt = repo.now(),
            qualityScore = q.score, metrics = q.metrics, structure = q.structure, depth = q.depth, topics = q.topics.size, evasive = q.evasive, stuffing = q.stuffing,
        )
        store.savePractice((_state.value.practice + record).takeLast(100))
    }

    private suspend fun runCoach(convId: String, userMessage: ChatMessage, route: Route, settings: AppSettings, model: ModelEntry?, canUseModel: Boolean) {
        val practice = _state.value.practice
        val memory = _state.value.memory
        when (route.skillId) {
            "coach.star" -> {
                val answer = userMessage.text.trim()
                val label = Registry.skill("coach", "coach.star")?.label ?: ""
                if (answer.isEmpty() || answer == label) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "coach", text = "请把你的回答发给我，我会按 STAR 结构帮你重新组织，并标出还缺少的要点。", createdAt = repo.now()))
                    return
                }
                if (canUseModel) {
                    try {
                        val system = "你是面试教练。请把候选人的回答按 STAR（情境、任务、行动、结果）重新组织，标出缺失的要点，不编造事实。使用 Markdown。"
                        streamReply(convId, "coach") { callModel(settings, model, system, emptyList(), "我的回答：$answer", 0.4) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "coach") { AgentEngine.localStar(answer) }
                    }
                } else streamReply(convId, "coach") { AgentEngine.localStar(answer) }
            }
            "coach.weakness" -> {
                if (canUseModel) {
                    try {
                        val system = Prompts.COACH_SYSTEM + "\n请汇总历史薄弱项与练习记录，给出针对性训练动作与练习题。使用 Markdown。"
                        val data = "薄弱项与练习记录：\n" + AgentEngine.localWeakness(memory, practice) + "\n\n用户请求：${userMessage.text}"
                        streamReply(convId, "coach") { callModel(settings, model, system, emptyList(), data, 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "coach") { AgentEngine.localWeakness(memory, practice) }
                    }
                } else streamReply(convId, "coach") { AgentEngine.localWeakness(memory, practice) }
            }
            "coach.advice" -> {
                val local = localAdvice(practice)
                if (canUseModel) {
                    try {
                        val system = Prompts.COACH_SYSTEM + "\n请针对用户的问题给出面试改进建议。"
                        val data = "最近练习记录：\n" + practice.takeLast(5).joinToString("\n") { "问：${it.question.take(120)}\n答：${it.answer.take(200)}" } + "\n\n用户问题：${userMessage.text}"
                        streamReply(convId, "coach") { callModel(settings, model, system, emptyList(), data, 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "coach") { local }
                    }
                } else streamReply(convId, "coach") { local }
            }
            else -> { // coach.review
                if (practice.isEmpty()) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "coach", text = AgentEngine.localBasic("no-practice") + "\n\n你可以先点输入框的「＋」选择「模拟面试官 林悦 → 快速提问 / 回答并追问」，完成几轮练习后再来复盘。", createdAt = repo.now()))
                    return
                }
                val latest = practice.takeLast(5)
                val transcript = latest.joinToString("\n\n") { "面试官：${it.question.take(200)}\n候选人：${it.answer.take(400)}" }
                val report = InterviewEngine.buildReport(practice)
                val rounds = buildRoundSummaries(practice)
                val localText = buildString {
                    append("本次共复盘最近 ${latest.size} 轮练习问答。\n\n")
                    append("**亮点**：").append(report.highlights.firstOrNull() ?: "你完成了练习，并留下了可复盘的真实回答。").append("\n\n")
                    append("**优先改进**：\n").append(report.improvements.take(3).joinToString("\n") { "- $it" }).append("\n\n")
                    append("**下一步**：").append(report.suggestions.firstOrNull() ?: "选择其中一轮回答，用「STAR 回答优化」重写后再练同一道题。")
                }
                if (canUseModel) {
                    try {
                        val system = Prompts.COACH_SYSTEM + "\n请根据问答记录给出复盘：总评、亮点、优先改进与下一步建议。使用 Markdown。"
                        streamReply(convId, "coach") { callModel(settings, model, system, emptyList(), "最近练习问答记录：\n$transcript\n\n请复盘我的表现。", 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "coach") { localText }
                    }
                } else streamReply(convId, "coach") { localText }
                val score = report.overall
                val level = when { score >= 85 -> "表现优秀"; score >= 72 -> "稳步提升"; else -> "仍有空间" }
                val notes = mutableListOf("已复盘最近 ${rounds.size} 轮问答")
                notes.addAll(report.improvements.take(2))
                addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "coach-summary", agentId = "coach", text = "本次练习复盘", score = score, level = level, notes = notes, rounds = rounds, report = report, createdAt = repo.now()))
            }
        }
    }

    private fun localAdvice(practice: List<PracticeRecord>): String {
        if (practice.isEmpty()) return "还没有练习记录。先完成几轮「出一道面试题」并作答，我会根据你的真实回答给出改进建议。\n\n通用建议：\n- 回答按 STAR 结构展开，先说结论。\n- 多说你本人的行动与取舍，用真实数据量化结果。\n- 控制在一到两分钟，避免空泛。"
        val noNumber = practice.count { !Regex("\\d").containsMatchIn(it.answer) }
        return "## 改进建议\n\n- 最近 ${practice.size} 轮练习中，有 $noNumber 轮缺少量化数据，建议补充真实的规模、效率或结果数字。\n- 每轮回答开头先给结论，再用 STAR 展开。\n- 用「回答即时点评」逐轮检查，并用「STAR 回答优化」重写最薄弱的一轮。"
    }

    private suspend fun runJob(convId: String, userMessage: ChatMessage, route: Route, draft: ResumeDraft?, settings: AppSettings, model: ModelEntry?, canUseModel: Boolean) {
        val role = AgentEngine.extractRole(userMessage.text) ?: draft?.intent?.takeIf { it.isNotBlank() } ?: "目标岗位"
        val resumeText = draft?.fields?.let { ResumeIntake.buildResumeText(it) } ?: ""
        when (route.skillId) {
            "job.jd" -> {
                if (canUseModel) {
                    try {
                        streamReply(convId, "job") { callModel(settings, model, Prompts.JOB_SYSTEM + "\n当前任务为 JD 岗位解析：提取岗位要求、核心职责、技能关键词与面试考察点。", emptyList(), "请解析以下岗位 JD：\n${userMessage.text.take(4000)}", 0.4) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "job") { AgentEngine.localJdParse(userMessage.text) }
                    }
                } else streamReply(convId, "job") { AgentEngine.localJdParse(userMessage.text) }
            }
            "job.gap" -> {
                val (score, matched, missing) = AgentEngine.localJobMatch(draft, userMessage.text)
                val localText = buildString {
                    append("## 能力差距与提升计划\n\n目标岗位：$role｜当前匹配度约 $score 分\n\n")
                    append("### 已具备\n").append(if (matched.isEmpty()) "- 暂未从简历中识别到与 JD 直接对应的关键词，请补充简历技能描述。\n" else matched.joinToString("\n") { "- $it" }).append("\n\n")
                    append("### 待补齐\n").append(if (missing.isEmpty()) "- 暂未识别到明显缺口，建议对照 JD 逐条自检。\n" else missing.joinToString("\n") { "- $it" }).append("\n\n")
                    append("### 四周提升计划\n- 第 1 周：梳理待补齐能力，选择 1–2 项核心技能系统学习并做小练习。\n- 第 2 周：结合真实项目使用该技能，沉淀可讲述的案例。\n- 第 3 周：把新案例写进简历，按 STAR 准备口述版本。\n- 第 4 周：用模拟面试检验，重点追问薄弱项。")
                }
                if (canUseModel) {
                    try {
                        streamReply(convId, "job") { callModel(settings, model, Prompts.JOB_SYSTEM + "\n当前任务为能力差距与提升计划：列出待补齐能力并生成分阶段提升计划。", emptyList(), "简历：\n${resumeText.take(3000)}\n\n岗位/JD：\n${userMessage.text.take(3000)}\n\n本地分析：匹配 $score 分，已具备 $matched，待补齐 $missing", 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "job") { localText }
                    }
                } else streamReply(convId, "job") { localText }
            }
            "job.greeting" -> {
                val localText = AgentEngine.localGreeting(draft, userMessage.text)
                if (canUseModel) {
                    try {
                        streamReply(convId, "job") { callModel(settings, model, "你是求职顾问。根据简历与目标岗位生成简短版和正式版求职打招呼语，不编造经历。使用 Markdown。", emptyList(), "简历：\n${resumeText.take(2500)}\n\n目标/补充：${userMessage.text.take(1000)}", 0.6) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "job") { localText }
                    }
                } else streamReply(convId, "job") { localText }
            }
            "job.screen" -> {
                if (draft == null || draft.fields.values.none { it.isNotBlank() }) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "job", text = "还没有简历，无法模拟招聘官筛选。请先发送「生成简历模板」填写简历，或在「我的简历」中编辑草稿。", createdAt = repo.now()))
                    return
                }
                val (score, matched, missing) = AgentEngine.localJobMatch(draft, userMessage.text)
                val verdict = when { score >= 78 -> "通过初筛"; score >= 60 -> "待定，可优化"; else -> "风险较高" }
                if (canUseModel) {
                    try {
                        streamReply(convId, "job") { callModel(settings, model, Prompts.JOB_SYSTEM + "\n当前任务为模拟招聘官筛选：以 HR 视角给出初筛结论、理由、风险提示与可能的追问。", emptyList(), "简历：\n${resumeText.take(3000)}\n\n岗位：${userMessage.text.take(1000)}", 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                    }
                }
                addAssistant(convId, ChatMessage(
                    id = repo.newId(), role = "assistant", kind = "job-match", agentId = "job", text = "模拟招聘官筛选",
                    score = score, level = verdict, matched = matched, missing = missing,
                    suggestions = listOf("对照待补齐项补充真实经历或技能证据", "把最匹配的一段经历放在简历最前", "准备可能被追问的细节与量化数据"),
                    createdAt = repo.now(),
                ))
            }
            "job.prepare" -> {
                val (score, matched, missing) = AgentEngine.localJobMatch(draft, userMessage.text)
                val local = localPrepare(draft, userMessage.text, score, matched, missing)
                if (canUseModel) {
                    try {
                        val system = Prompts.JOB_SYSTEM + "\n当前任务为一键求职准备：整合岗位匹配分析、简历诊断与文字优化建议、面试准备题。不替用户生成简历文件，只输出诊断、优化后的文字建议与题目。使用 Markdown。"
                        val user = "简历：\n${resumeText.take(3000)}\n\n岗位/JD：\n${userMessage.text.take(2500)}\n\n请输出：1) 岗位匹配结论；2) 简历诊断问题与优化后的文字建议；3) 5 道高概率面试题及作答要点。"
                        streamReply(convId, "job") { callModel(settings, model, system, emptyList(), user, 0.5) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "job") { local }
                    }
                } else streamReply(convId, "job") { local }
            }
            else -> { // job.match
                val jd = userMessage.text
                val skills = AgentEngine.extractSkills(jd)
                if (draft == null && skills.isEmpty() && !Regex("(岗位|职位|JD|匹配)").containsMatchIn(jd)) {
                    addAssistant(convId, ChatMessage(id = repo.newId(), role = "assistant", kind = "text", agentId = "job", text = "请告诉我目标岗位或直接粘贴岗位 JD，我就能逐条对照简历分析匹配度。例如：「我适合这个岗位吗？岗位：Java 开发工程师」。", needsInput = true, createdAt = repo.now()))
                    return
                }
                val (score, matched, missing) = AgentEngine.localJobMatch(draft, jd)
                val level = when { score >= 80 -> "高度匹配"; score >= 65 -> "较为匹配"; score >= 50 -> "部分匹配"; else -> "匹配度偏低" }
                val local = localMatchText(role, score, level, matched, missing)
                if (canUseModel) {
                    try {
                        val system = Prompts.JOB_SYSTEM + "\n当前任务为岗位匹配分析：给出简短解读和 3 条可执行建议，不虚构经历。"
                        val user = "目标岗位：$role\n匹配结果：$score 分（$level），已覆盖：$matched，待补齐：$missing\n简历：\n${resumeText.take(2500)}\nJD：${jd.take(1500)}"
                        streamReply(convId, "job") { callModel(settings, model, system, emptyList(), user, 0.4) }
                    } catch (t: Throwable) {
                        if (t is CancellationException) throw t
                        streamReply(convId, "job") { local }
                    }
                } else streamReply(convId, "job") { local }
                addAssistant(convId, ChatMessage(
                    id = repo.newId(), role = "assistant", kind = "job-match", agentId = "job", text = "岗位匹配分析",
                    score = score, level = level, matched = matched, missing = missing,
                    suggestions = listOf("对照「待补齐」项补充真实经历或技能证据", "把与岗位最相关的经历放在简历前部", "用「开始模拟面试」练习岗位高频题"),
                    createdAt = repo.now(),
                ))
            }
        }
    }

    private fun localMatchText(role: String, score: Int, level: String, matched: List<String>, missing: List<String>): String {
        val sb = StringBuilder("目标岗位：$role｜匹配度 $score 分（$level）\n\n")
        sb.append("**已匹配**：${if (matched.isEmpty()) "暂未识别到直接匹配项" else matched.joinToString("、")}\n\n")
        sb.append("**待补齐**：${if (missing.isEmpty()) "暂未识别到明显缺口" else missing.joinToString("、")}\n\n")
        sb.append("**建议**：\n- 对照待补齐项补充真实经历或技能证据。\n- 把与岗位最相关的经历放在简历前部。\n- 用「开始模拟面试」练习岗位高频题。")
        return sb.toString()
    }

    private fun localPrepare(draft: ResumeDraft?, jd: String, score: Int, matched: List<String>, missing: List<String>): String {
        val role = AgentEngine.extractRole(jd) ?: draft?.intent?.takeIf { it.isNotBlank() } ?: "目标岗位"
        return "## 一键求职准备 · $role\n\n### 1. 岗位匹配结论\n当前匹配度约 $score 分。已具备：${matched.ifEmpty { listOf("待补充") }.joinToString("、")}；待补齐：${missing.ifEmpty { listOf("暂无明显缺口") }.joinToString("、")}。\n\n### 2. 简历针对性优化\n- 把与岗位最相关的 2 段经历放在最前，突出个人行动与量化结果。\n- 补充 JD 中的关键技能关键词，并用真实案例佐证。\n\n### 3. 高概率面试题\n1. 请做 1 分钟自我介绍。\n2. 介绍一个最能代表你能力的项目，你具体负责什么、结果如何？\n3. 你在项目中遇到的最大困难是什么，怎么解决的？\n4. 你为什么适合这个岗位？\n5. 你的职业规划是什么？\n\n### 4. 练习步骤\n在输入框点「＋」选择「模拟面试官 林悦 → 快速提问 / 回答并追问」，逐题练习并复盘。"
    }

    // ---------- 简历草稿与记忆管理 ----------
    fun updateResumeDraft(draft: ResumeDraft) {
        viewModelScope.launch {
            store.saveResumeDraft(draft)
            val hist = (_state.value.resumeHistory.filterNot { it.id == draft.id } + draft).takeLast(20)
            store.saveResumeHistory(hist)
        }
    }

    fun deleteResumeDraft() {
        viewModelScope.launch {
            val cur = _state.value.resumeDraft
            if (cur != null) {
                val hist = (_state.value.resumeHistory.filterNot { it.id == cur.id } + cur).takeLast(20)
                store.saveResumeHistory(hist)
            }
            store.saveResumeDraft(null)
            notify("已清除当前简历草稿（历史版本保留）")
        }
    }

    fun saveMemory(label: String, value: String) {
        if (label.isBlank() || value.isBlank()) return
        viewModelScope.launch {
            val next = _state.value.memory.filterNot { it.label == label } + MemoryItem(repo.newId(), label.trim(), value.trim().take(500), repo.now())
            store.saveMemory(next.sortedBy { it.createdAt })
            notify("已保存到长期记忆")
        }
    }

    fun deleteMemory(id: String) {
        viewModelScope.launch { store.saveMemory(_state.value.memory.filterNot { it.id == id }) }
    }

    fun clearMemory() {
        viewModelScope.launch {
            store.saveMemory(emptyList())
            notify("已清除长期记忆（历史简历和练习记录不受影响）")
        }
    }

    fun deletePractice(id: String) {
        viewModelScope.launch { store.savePractice(_state.value.practice.filterNot { it.id == id }) }
    }

    fun clearPractice() {
        viewModelScope.launch { store.savePractice(emptyList()) }
    }

    fun consumeFileShare() = _state.update { it.copy(fileShare = null) }

    // ---------- 应用更新 ----------
    fun checkUpdate(manual: Boolean = false) {
        viewModelScope.launch {
            if (_state.value.update.checking || _state.value.update.downloading) return@launch
            _state.update { it.copy(update = it.update.copy(checking = true, message = if (manual) "正在检查更新…" else null, error = false)) }
            try {
                val latest = repo.appVersion(_state.value.settings)
                val current = BuildConfig.VERSION_CODE
                val hasUpdate = latest.versionCode > current
                val dismissed = store.dismissedVersion()
                val shouldPrompt = hasUpdate && (manual || latest.force || dismissed != latest.versionCode)
                val message = when {
                    hasUpdate -> "发现新版本 ${latest.versionName}（${latest.versionCode}）"
                    manual -> "当前已是最新版本（v${BuildConfig.VERSION_NAME}）"
                    else -> null
                }
                updateCheckedOnce = true
                _state.update {
                    it.copy(update = it.update.copy(
                        checking = false, latest = latest, hasUpdate = hasUpdate,
                        promptOpen = shouldPrompt,
                        message = message, error = false,
                    ))
                }
            } catch (t: Throwable) {
                _state.update {
                    it.copy(update = it.update.copy(checking = false, message = "检查更新失败：${friendlyError(t)}", error = true))
                }
            }
        }
    }

    fun dismissUpdatePrompt() {
        val latest = _state.value.update.latest
        _state.update { it.copy(update = it.update.copy(promptOpen = false)) }
        if (latest != null && !latest.force) {
            viewModelScope.launch { store.setDismissedVersion(latest.versionCode) }
        }
    }

    fun downloadAndInstallUpdate() {
        val latest = _state.value.update.latest ?: return
        val settings = _state.value.settings
        if (!ApkInstaller.canInstall(getApplication())) {
            pendingInstallPath = _state.value.update.pendingApkPath
            _state.update { it.copy(update = it.update.copy(needPermission = true, message = "请允许「安装未知应用」后返回继续安装")) }
            ApkInstaller.openPermissionSettings(getApplication())
            return
        }
        if (_state.value.update.pendingApkPath != null && File(_state.value.update.pendingApkPath!!).exists()) {
            installPendingApk()
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(update = it.update.copy(downloading = true, progress = 0, message = "正在下载更新包…", error = false)) }
            try {
                val url = resolveApkUrl(latest.apkUrl, settings.baseUrl)
                val dir = File(getApplication<Application>().cacheDir, "updates").apply { mkdirs() }
                val target = File(dir, "OfferCatcher-${latest.versionName.replace(Regex("[^A-Za-z0-9._-]"), "_")}.apk")
                val tmp = File(dir, target.name + ".part")
                repo.downloadApk(settings, url, tmp) { percent ->
                    _state.update { it.copy(update = it.update.copy(progress = percent)) }
                }
                if (target.exists()) target.delete()
                tmp.renameTo(target)
                _state.update { it.copy(update = it.update.copy(downloading = false, progress = 100, pendingApkPath = target.absolutePath, message = "下载完成，准备安装")) }
                if (ApkInstaller.canInstall(getApplication())) installPendingApk()
                else {
                    pendingInstallPath = target.absolutePath
                    _state.update { it.copy(update = it.update.copy(needPermission = true, message = "请允许「安装未知应用」后返回继续安装")) }
                    ApkInstaller.openPermissionSettings(getApplication())
                }
            } catch (t: Throwable) {
                _state.update { it.copy(update = it.update.copy(downloading = false, message = "下载失败：${friendlyError(t)}", error = true)) }
            }
        }
    }

    private fun installPendingApk() {
        val path = _state.value.update.pendingApkPath ?: pendingInstallPath ?: return
        val file = File(path)
        if (!file.exists()) {
            _state.update { it.copy(update = it.update.copy(message = "安装包不存在，请重新下载", error = true, pendingApkPath = null)) }
            return
        }
        val ok = ApkInstaller.install(getApplication(), file)
        if (ok) {
            pendingInstallPath = null
            _state.update { it.copy(update = it.update.copy(needPermission = false, message = "已调起系统安装器")) }
        } else {
            _state.update { it.copy(update = it.update.copy(message = "无法调起安装器，请手动安装", error = true)) }
        }
    }

    fun onResume() {
        if (_state.value.update.needPermission) {
            if (ApkInstaller.canInstall(getApplication())) installPendingApk()
            else _state.update { it.copy(update = it.update.copy(needPermission = false)) }
        }
        if (!_state.value.initialized) return
        if (!_state.value.update.downloading && !_state.value.update.checking) {
            viewModelScope.launch {
                val latest = runCatching { repo.appVersion(_state.value.settings) }.getOrNull() ?: return@launch
                val hasUpdate = latest.versionCode > BuildConfig.VERSION_CODE
                val dismissed = store.dismissedVersion()
                if (hasUpdate) {
                    _state.update { st ->
                        st.copy(update = st.update.copy(latest = latest, hasUpdate = true, promptOpen = latest.force || dismissed != latest.versionCode, message = "发现新版本 ${latest.versionName}（${latest.versionCode}）"))
                    }
                }
            }
        }
    }

    private fun resolveApkUrl(apkUrl: String, origin: String): String {
        val raw = apkUrl.trim().ifEmpty { "/OfferCatcher.apk" }
        return when {
            raw.startsWith("https://", ignoreCase = true) -> raw
            raw.startsWith("/") && !raw.startsWith("//") -> origin.trimEnd('/') + raw
            else -> origin.trimEnd('/') + "/OfferCatcher.apk"
        }
    }

    override fun onCleared() {
        sendJob?.cancel()
        streamingJob?.cancel()
        speech.cancel()
        interviewScope.cancel()
        tts.shutdown()
        super.onCleared()
    }
}
