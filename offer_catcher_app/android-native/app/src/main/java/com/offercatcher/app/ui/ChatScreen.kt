package com.offercatcher.app.ui

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.KeyboardHide
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicNone
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.Warning
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.focus.focusRequester
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.ExperimentalComposeUiApi
import com.offercatcher.app.agents.Registry
import com.offercatcher.app.agents.ResumeText
import com.offercatcher.app.data.TemplateLibrary
import com.offercatcher.app.data.ReportSummary
import com.offercatcher.app.data.RoundSummary
import com.offercatcher.app.data.Attachment
import com.offercatcher.app.data.ChatMessage
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.data.Conversation
import com.offercatcher.app.data.TemplateDto
import com.offercatcher.app.data.ThinkingState
import com.offercatcher.app.data.UiState
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.Coach
import com.offercatcher.app.ui.theme.CoachSoft
import com.offercatcher.app.ui.theme.Danger
import com.offercatcher.app.ui.theme.DangerLine
import com.offercatcher.app.ui.theme.DangerSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Ink2
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle
import kotlinx.coroutines.delay

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun ChatScreen(
    vm: ChatViewModel,
    state: UiState,
    onOpenLeft: () -> Unit,
    onOpenRight: () -> Unit,
    onRequestVoice: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenProfile: () -> Unit,
    onShareFile: (String, String, String) -> Unit,
) {
    val conv = state.conversations.firstOrNull { it.id == state.activeId }
    val listState = rememberLazyListState()
    val messages = conv?.messages ?: emptyList()
    val lastId = messages.lastOrNull()?.id
    val lastLen = messages.lastOrNull()?.text?.length ?: 0
    LaunchedEffect(conv?.id, messages.size, lastId, lastLen, state.thinking != null) {
        if (messages.isNotEmpty()) {
            runCatching { listState.scrollToItem(messages.size) }
        }
    }
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val density = LocalDensity.current
    val imeVisible = WindowInsets.ime.getBottom(density) > 0
    // 键盘弹出时按返回键先收起键盘，而不是退出应用
    BackHandler(enabled = imeVisible) {
        focusManager.clearFocus()
        keyboard?.hide()
    }
    // 发送消息 / 开始生成时自动收起键盘
    LaunchedEffect(state.busy) {
        if (state.busy) {
            focusManager.clearFocus()
            keyboard?.hide()
        }
    }
    // 分享生成的文件
    LaunchedEffect(state.fileShare) {
        val share = state.fileShare
        if (share != null) {
            onShareFile(share.path, share.mime, share.title)
            vm.consumeFileShare()
        }
    }

    val dismissKeyboard = {
        focusManager.clearFocus()
        keyboard?.hide()
    }
    Column(Modifier.fillMaxSize().background(Paper).statusBarsPadding().imePadding().navigationBarsPadding()) {
        TopBar(
            title = conv?.title ?: "新建对话",
            modelLabel = modelLabel(state),
            onOpenLeft = { dismissKeyboard(); onOpenLeft() },
            onOpenRight = { dismissKeyboard(); onOpenRight() },
            onOpenProfile = { dismissKeyboard(); onOpenProfile() },
            onOpenSettings = { dismissKeyboard(); onOpenSettings() },
        )
        Box(Modifier.weight(1f).fillMaxWidth().pointerInput(Unit) {
            detectTapGestures(onTap = { dismissKeyboard() })
        }) {
            if (messages.isEmpty() && state.thinking == null) {
                WelcomeView(vm, state, onOpenSettings)
            } else {
                LazyColumn(
                    state = listState,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items(messages, key = { it.id }) { m ->
                        MessageItem(
                            vm = vm,
                            state = state,
                            message = m,
                            isLast = m.id == lastId,
                            onShareFile = onShareFile,
                        )
                    }
                    if (state.thinking != null) {
                        item(key = "thinking") { ThinkingPanel(state.thinking) }
                    }
                    if (!state.busy && messages.isNotEmpty() && messages.last().role == "assistant") {
                        item(key = "suggestions") { SuggestionRow(vm, state) }
                    }
                    item(key = "bottom-space") { Spacer(Modifier.height(4.dp)) }
                }
            }
        }
        VoiceBanner(state)
        InputBar(vm, state, onRequestVoice)
    }
}

@Composable
private fun TopBar(
    title: String,
    modelLabel: String,
    onOpenLeft: () -> Unit,
    onOpenRight: () -> Unit,
    onOpenProfile: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onOpenLeft) {
            Icon(Icons.Default.Menu, contentDescription = "打开功能导航", tint = Ink)
        }
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(modelLabel, fontSize = 11.sp, color = TextSubtle, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconButton(onClick = onOpenSettings) {
            Icon(Icons.Default.FlashOn, contentDescription = "系统设置", tint = TextMuted)
        }
        IconButton(onClick = onOpenRight) {
            Icon(Icons.Default.History, contentDescription = "历史会话", tint = TextMuted)
        }
        IconButton(onClick = onOpenProfile) {
            Icon(Icons.Default.Person, contentDescription = "个人中心", tint = TextMuted)
        }
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
}

private fun modelLabel(state: UiState): String {
    val s = state.settings
    return when {
        s.provider == "custom" -> state.models.firstOrNull { it.id == s.selectedModelId }?.name ?: state.models.firstOrNull()?.name ?: "自定义模型（未配置）"
        state.aiAvailable -> "共享远程模型"
        state.aiConfigLoaded -> "共享模型未配置 · 本地模式"
        else -> "正在连接共享模型…"
    }
}

@Composable
private fun WelcomeView(vm: ChatViewModel, state: UiState, onOpenSettings: () -> Unit) {
    val cards = listOf(
        Triple("简历助手", "下载模板、优化简历文字", "生成简历模板"),
        Triple("模拟面试", "进入独立面试页逐轮作答", "开始模拟面试"),
        Triple("直接进入主题", "跳过自我介绍，直接问项目与岗位", "直接进入主题，开始面试"),
        Triple("岗位分析", "分析岗位要求与匹配度", "帮我分析岗位匹配度"),
        Triple("面试复盘", "找出提升方向", "复盘最近练习"),
        Triple("编程与技术", "解释概念、排查代码问题", "请用通俗的语言解释闭包，并给一个 JavaScript 示例。"),
    )
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier.size(52.dp).clip(RoundedCornerShape(16.dp)).background(AccentSoft),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Default.FlashOn, contentDescription = null, tint = Accent, modifier = Modifier.size(28.dp))
        }
        Text("AI 问答", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Ink)
        Text("简历、面试、复盘、岗位分析与通用问答，由 AI 自动识别意图并分派给专业 Agent。", fontSize = 13.sp, color = TextMuted, lineHeight = 20.sp)
        if (!state.aiConfigLoaded) {
            Text("正在检测共享远程模型状态…", fontSize = 12.sp, color = TextSubtle)
        } else if (state.settings.provider == "shared" && !state.aiAvailable) {
            Surface(shape = RoundedCornerShape(12.dp), color = Color(0xFFFFF7E6)) {
                Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("后端共享模型尚未配置，本地模式仍可使用简历、面试与岗位工具。", fontSize = 12.sp, color = Color(0xFF8A5A00), modifier = Modifier.weight(1f))
                    TextButton(onClick = onOpenSettings) { Text("去设置", fontSize = 12.sp, color = Accent) }
                }
            }
        }
        Spacer(Modifier.height(4.dp))
        Text("试试这些", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = TextSubtle)
        for (i in cards.indices step 2) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for (j in i until minOf(i + 2, cards.size)) {
                    val c = cards[j]
                    Column(
                        modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(14.dp))
                            .clickable { vm.send(c.third) }.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        AgentAvatar(when (c.first) { "简历助手" -> "resume"; "模拟面试", "直接进入主题" -> "interviewer"; "岗位分析" -> "job"; "面试复盘" -> "coach"; else -> "qa" }, 28)
                        Text(c.first, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                        Text(c.second, fontSize = 11.sp, color = TextMuted, lineHeight = 15.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun VoiceBanner(state: UiState) {
    val notice = state.voice.notice
    if (notice.isNotBlank()) {
        Row(
            modifier = Modifier.fillMaxWidth().background(if (state.voice.listening) AccentSoft else Surface2).padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(if (state.voice.listening) Icons.Default.Mic else Icons.Default.MicNone, contentDescription = null, tint = if (state.voice.listening) Accent else TextSubtle, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
            Text(notice, fontSize = 12.sp, color = if (state.voice.listening) Accent else TextMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---------- 消息 ----------
@Composable
fun MessageItem(vm: ChatViewModel, state: UiState, message: ChatMessage, isLast: Boolean, onShareFile: (String, String, String) -> Unit) {
    if (message.role == "user") {
        UserBubble(vm, state, message)
        return
    }
    when (message.kind) {
        "context" -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 4.dp)) {
            Icon(Icons.Default.Lightbulb, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
            Text(message.text, fontSize = 12.sp, color = TextSubtle)
        }
        "error" -> Column(Modifier.fillMaxWidth()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AgentAvatar(message.agentId ?: "router", 30)
                Spacer(Modifier.width(8.dp))
                AgentLabel(message.agentId ?: "router")
            }
            Spacer(Modifier.height(6.dp))
            Column(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(DangerSoft).border(1.dp, DangerLine, RoundedCornerShape(14.dp)).padding(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Warning, contentDescription = null, tint = Danger, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("这一步没有完成", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Danger)
                }
                Spacer(Modifier.height(6.dp))
                Text(message.text.ifBlank { "暂时无法执行这条请求。" }, fontSize = 13.sp, color = Ink, lineHeight = 20.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 6.dp)) {
                    if (message.reason == "not-configured") TextButton(onClick = { vm.notify("请打开左侧抽屉 → 系统设置") }, contentPadding = PaddingValues(0.dp)) { Text("配置模型", fontSize = 12.sp, color = Accent) }
                    if (isLast && !state.busy) TextButton(onClick = { vm.regenerate() }, contentPadding = PaddingValues(0.dp)) { Text("重试此请求", fontSize = 12.sp, color = Accent) }
                }
            }
        }
        "question" -> QuestionCard(vm, state, message)
        "handoff" -> {
            Column(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AgentAvatar(message.agentId ?: "resume", 30)
                    Spacer(Modifier.width(8.dp))
                    AgentLabel(message.agentId ?: "resume")
                }
                Spacer(Modifier.height(6.dp))
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(14.dp)).padding(14.dp)) {
                    Text(message.label ?: "填写简历模板", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    if (!message.description.isNullOrBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(message.description ?: "", fontSize = 13.sp, color = TextMuted, lineHeight = 20.sp)
                    }
                    if (!message.text.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Row(Modifier.fillMaxWidth()) {
                            Box(Modifier.width(3.dp).height(200.dp).background(Accent))
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                message.text.split("\n").forEach { line -> Text(line.ifBlank { " " }, fontSize = 13.sp, color = Ink, lineHeight = 22.sp) }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryButton("快捷输入", onClick = { vm.quickFill(message.text ?: ResumeText.FIELDS_TEMPLATE) })
                            GhostButton("浏览简历模板库", onClick = { vm.sendWithSkill("resume", "resume.templates") })
                        }
                    }
                }
            }
        }
        "templates" -> TemplatesCard(vm, state, message)
        "resume-preview" -> PlainResumeCard(message)
        "document" -> DocumentCard(vm, message, onShareFile)
        "job-match" -> JobMatchCard(vm, message)
        "coach-summary" -> CoachSummaryCard(message)
        else -> AssistantText(vm, state, message, isLast)
    }
}

@Composable
private fun UserBubble(vm: ChatViewModel, state: UiState, message: ChatMessage) {
    var editing by remember(message.id) { mutableStateOf(false) }
    var value by remember(message.id) { mutableStateOf(message.text) }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
        if (editing) {
            Column(
                modifier = Modifier.fillMaxWidth(0.92f).clip(RoundedCornerShape(14.dp)).background(Accent).padding(10.dp),
            ) {
                OutlinedTextField(
                    value = value, onValueChange = { value = it }, modifier = Modifier.fillMaxWidth(),
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = Color.White),
                    minLines = 2, maxLines = 6,
                    colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Color.White.copy(alpha = 0.7f), unfocusedBorderColor = Color.White.copy(alpha = 0.4f),
                        cursorColor = Color.White, focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                    ),
                )
                Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = { value = message.text; editing = false }) { Text("取消", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp) }
                    Surface(shape = RoundedCornerShape(8.dp), color = Color.White) {
                        Box(Modifier.clickable(enabled = !state.busy && value.isNotBlank()) {
                            editing = false
                            vm.editUserMessage(message.id, value)
                        }.padding(horizontal = 10.dp, vertical = 6.dp)) {
                            Text("保存并重新发送", color = Accent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        } else {
            Box(
                modifier = Modifier.widthIn(max = 310.dp).clip(RoundedCornerShape(16.dp, 16.dp, 4.dp, 16.dp)).background(Accent).padding(horizontal = 13.dp, vertical = 10.dp),
            ) {
                Column {
                    if (message.text.isNotBlank()) Text(message.text, color = Color.White, fontSize = 15.sp, lineHeight = 23.sp)
                    if (!message.attachmentName.isNullOrBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Description, contentDescription = null, tint = Color.White.copy(alpha = 0.85f), modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("已读取：${message.attachmentName}", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 2.dp)) {
            if (message.text.isNotBlank()) CopyButton(message.text)
            if (message.text.isNotBlank() && !state.busy) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { value = message.text; editing = true }.padding(horizontal = 6.dp, vertical = 4.dp),
                ) {
                    Icon(Icons.Default.Edit, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(13.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("编辑", fontSize = 12.sp, color = TextSubtle)
                }
            }
        }
    }
}

@Composable
private fun AssistantText(vm: ChatViewModel, state: UiState, message: ChatMessage, isLast: Boolean) {
    val speaking = state.speakingMessageId == message.id
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar(message.agentId ?: "qa", 30)
            Spacer(Modifier.width(8.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AgentLabel(message.agentId ?: "qa")
                    if (message.streaming) {
                        Spacer(Modifier.width(6.dp))
                        SoftChip("生成中", AccentSoft, Accent)
                    }
                }
            }
            if (!message.streaming && message.text.isNotBlank()) {
                IconButton(onClick = { vm.speak(message.text, message.id) }, modifier = Modifier.size(34.dp)) {
                    Icon(if (speaking) Icons.Default.VolumeUp else Icons.Default.VolumeOff, contentDescription = if (speaking) "停止朗读" else "朗读", tint = if (speaking) Accent else TextSubtle, modifier = Modifier.size(18.dp))
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(horizontal = 13.dp, vertical = 11.dp),
        ) {
            Column {
                MarkdownView(message.text)
                if (message.streaming) {
                    Spacer(Modifier.height(4.dp))
                    Text("▍", color = Accent, fontSize = 14.sp)
                }
                if (message.quickFill && !message.streaming) {
                    Spacer(Modifier.height(8.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(AccentSoft).clickable { vm.quickFill(ResumeText.FIELDS_TEMPLATE) }.padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        Icon(Icons.Default.EditNote, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("快捷输入", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Accent)
                        Spacer(Modifier.width(6.dp))
                        Text("把 9 项模板填入输入框", fontSize = 11.sp, color = TextMuted)
                    }
                }
                if (message.needsInput && !message.streaming) {
                    Spacer(Modifier.height(6.dp))
                    TextButton(onClick = { vm.notify("请在下方输入框继续输入") }, contentPadding = PaddingValues(0.dp)) { Text("回到输入区", fontSize = 12.sp, color = Accent) }
                }
            }
        }
        if (!message.streaming && message.text.isNotBlank()) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                CopyButton(message.text)
                if (isLast && !state.busy) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { vm.regenerate() }.padding(horizontal = 6.dp, vertical = 4.dp),
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("重新生成", fontSize = 12.sp, color = TextSubtle)
                    }
                }
            }
        }
    }
}

@Composable
private fun QuestionCard(vm: ChatViewModel, state: UiState, message: ChatMessage) {
    val speaking = state.speakingMessageId == message.id
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("interviewer", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("interviewer")
            Spacer(Modifier.weight(1f))
            if (!message.streaming) {
                IconButton(onClick = { vm.speak(message.question ?: message.text, message.id) }, modifier = Modifier.size(34.dp)) {
                    Icon(if (speaking) Icons.Default.VolumeUp else Icons.Default.VolumeOff, contentDescription = if (speaking) "停止朗读题目" else "朗读题目", tint = if (speaking) Accent else TextSubtle, modifier = Modifier.size(18.dp))
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                SoftChip(if (message.questionSource == "remote") "模型出题" else "本地出题", AccentSoft, Accent)
                if (message.replyTo != null) SoftChip("追问", Surface2, TextMuted)
            }
            Spacer(Modifier.height(8.dp))
            Text(message.question ?: message.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink, lineHeight = 26.sp)
            if (message.streaming) {
                Text("▍", color = Accent, fontSize = 14.sp)
            }
            if (!message.streaming) {
                Spacer(Modifier.height(10.dp))
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton("回答并追问", onClick = { vm.notify("在下方输入框输入你的回答并发送，即可继续追问") })
                    GhostButton("深度追问", onClick = { vm.sendWithSkill("interviewer", "interview.deep", "请针对我的回答做真实性深度追问", questionId = message.id) })
                    GhostButton("要一点提示", onClick = { vm.sendWithSkill("interviewer", "interview.hint", "提示", questionId = message.id) })
                    GhostButton("即时点评", onClick = { vm.sendWithSkill("interviewer", "interview.evaluate", "请点评我的回答") })
                }
            }
        }
    }
}

@Composable
private fun TemplatesCard(vm: ChatViewModel, state: UiState, message: ChatMessage) {
    val templates = (message.templates ?: state.templates).take(6)
    val total = message.total ?: state.templates.size
    var browserOpen by remember { mutableStateOf(false) }
    var previewTemplate by remember { mutableStateOf<TemplateDto?>(null) }
    val dl = state.download
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("resume", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("resume")
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Download, contentDescription = null, tint = Accent, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(message.text.ifBlank { "简历模板库 · 预览挑选" }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.weight(1f))
            }
            Spacer(Modifier.height(4.dp))
            Text("共 $total 款 Word 模板。进入模板库逐款预览，挑选喜欢的版式后单独下载；简历由你自己填写，把 9 项内容发给我可以优化文字。", fontSize = 12.sp, color = TextMuted, lineHeight = 18.sp)
            Spacer(Modifier.height(10.dp))
            PrimaryButton("打开模板库预览挑选", onClick = { browserOpen = true })
            if (dl.message != null && (dl.active != null || dl.error)) {
                Spacer(Modifier.height(6.dp))
                Text(dl.message ?: "", fontSize = 12.sp, color = if (dl.error) Danger else TextMuted)
                if (dl.active != null) {
                    Spacer(Modifier.height(4.dp))
                    androidx.compose.material3.LinearProgressIndicator(progress = { dl.progress / 100f }, modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Surface2)
                }
            }
            Spacer(Modifier.height(10.dp))
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                templates.forEach { t ->
                    val name = t.fileName.ifBlank { TemplateLibrary.fileName(t.id) }
                    val downloading = dl.active == name
                    Row(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (downloading) AccentSoft else Color.White)
                            .border(1.dp, if (downloading) Accent else Line, RoundedCornerShape(12.dp)).padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.clip(RoundedCornerShape(10.dp)).clickable { previewTemplate = t }) { TemplatePreviewImage(vm, t, width = 46.dp) }
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f).clickable { previewTemplate = t }) {
                            Text(t.name.ifBlank { t.id }, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${t.id} · ${t.colorFamily.ifBlank { "通用" }}${if (t.density.isNotBlank()) " · ${t.density}" else ""}", fontSize = 11.sp, color = TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (downloading) {
                            Text("${dl.progress}%", fontSize = 12.sp, color = Accent, fontWeight = FontWeight.SemiBold)
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clip(RoundedCornerShape(50)).background(Surface2).clickable { previewTemplate = t }.padding(horizontal = 8.dp, vertical = 4.dp)) {
                                    Icon(Icons.Default.Visibility, contentDescription = null, tint = TextMuted, modifier = Modifier.size(13.dp))
                                    Spacer(Modifier.width(3.dp))
                                    Text("预览", fontSize = 11.sp, color = TextMuted)
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clip(RoundedCornerShape(50)).background(AccentSoft).clickable(enabled = dl.active == null) { vm.downloadTemplate(t) }.padding(horizontal = 8.dp, vertical = 4.dp)) {
                                    Icon(Icons.Default.Download, contentDescription = null, tint = Accent, modifier = Modifier.size(13.dp))
                                    Spacer(Modifier.width(3.dp))
                                    Text("下载", fontSize = 11.sp, color = Accent, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    }
                }
            }
            if (total > templates.size) {
                Spacer(Modifier.height(6.dp))
                Text("以上为推荐版式，共 $total 款模板可在模板库中浏览预览并单独下载。", fontSize = 11.sp, color = TextSubtle)
            }
        }
    }
    if (browserOpen) TemplateBrowserDialog(vm, state, initialId = templates.firstOrNull()?.id, onDismiss = { browserOpen = false })
    previewTemplate?.let { t -> TemplatePreviewDialog(vm, state, t, onDismiss = { previewTemplate = null }) }
}

@Composable
private fun PlainResumeCard(message: ChatMessage) {
    val fields = message.fields ?: emptyMap()
    val text = ResumeText.formatFields(fields).lines().filter { it.substringAfter("：").isNotBlank() }.joinToString("\n")
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("resume", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("resume")
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Description, contentDescription = null, tint = Accent, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(message.text.ifBlank { "简历文字" }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.weight(1f))
            }
            Spacer(Modifier.height(6.dp))
            Text(text, fontSize = 13.sp, color = Ink, lineHeight = 21.sp)
            Spacer(Modifier.height(4.dp))
            CopyButton(text)
        }
    }
}

@Composable
private fun DocumentCard(vm: ChatViewModel, message: ChatMessage, onShareFile: (String, String, String) -> Unit) {
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("resume", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("resume")
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Description, contentDescription = null, tint = Accent, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(message.fileName ?: "简历文档", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text("已保存到 App 专属目录，可点击分享保存到文件/网盘/微信。", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 6.dp), lineHeight = 18.sp)
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton("分享 / 保存文件", onClick = {
                    val path = message.filePath
                    if (path != null) onShareFile(path, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", message.fileName ?: "简历.docx")
                    else vm.notify("文件路径不可用，请重新导出", error = true)
                })
            }
        }
    }
}

@Composable
private fun JobMatchCard(vm: ChatViewModel, message: ChatMessage) {
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("job", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("job")
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(message.text.ifBlank { "岗位匹配分析" }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.weight(1f))
                SoftChip("${message.score ?: 0} 分 · ${message.level ?: ""}", AccentSoft, Accent)
            }
            Spacer(Modifier.height(10.dp))
            val matched = message.matched ?: emptyList()
            val missing = message.missing ?: emptyList()
            Text("已匹配 ${matched.size} 项", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Coach)
            if (matched.isEmpty()) Text("暂未识别到直接匹配项", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
            matched.forEach { item ->
                Row(Modifier.padding(top = 4.dp)) {
                    Icon(Icons.Default.Check, contentDescription = null, tint = Coach, modifier = Modifier.size(13.dp).padding(top = 2.dp))
                    Spacer(Modifier.width(5.dp))
                    Text(item, fontSize = 12.sp, color = Ink, lineHeight = 18.sp)
                }
            }
            Spacer(Modifier.height(8.dp))
            Text("待补齐 ${missing.size} 项", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF933D39))
            if (missing.isEmpty()) Text("暂未识别到明显缺口", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
            missing.forEach { item ->
                Row(Modifier.padding(top = 4.dp)) {
                    Icon(Icons.Default.Warning, contentDescription = null, tint = Color(0xFF933D39), modifier = Modifier.size(13.dp).padding(top = 2.dp))
                    Spacer(Modifier.width(5.dp))
                    Text(item, fontSize = 12.sp, color = Ink, lineHeight = 18.sp)
                }
            }
            val suggestions = message.suggestions ?: emptyList()
            if (suggestions.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(Paper).padding(10.dp)) {
                    Text("建议：", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    suggestions.take(3).forEach { s -> Text("· $s", fontSize = 12.sp, color = Ink2, lineHeight = 19.sp) }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton("按差距修改简历", onClick = { vm.sendWithSkill("resume", "resume.modify", "请根据岗位匹配差距帮我修改简历") })
                GhostButton("开始模拟面试", onClick = { vm.sendWithSkill("interviewer", "interview.full", "开始模拟面试") })
            }
        }
    }
}

@Composable
private fun CoachSummaryCard(message: ChatMessage) {
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AgentAvatar("coach", 30)
            Spacer(Modifier.width(8.dp))
            AgentLabel("coach")
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(CoachSoft).border(1.dp, Color(0xFFCBE7D8), RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(message.text.ifBlank { "本次练习复盘" }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.weight(1f))
                SoftChip("${message.score ?: 0} 分 · ${message.level ?: ""}", Color.White, Coach)
            }
            message.notes?.forEach { note ->
                Text("· $note", fontSize = 13.sp, color = Ink, lineHeight = 21.sp, modifier = Modifier.padding(top = 6.dp))
            }
            val rounds: List<RoundSummary> = message.rounds ?: emptyList()
            val report: ReportSummary? = message.report
            val scores = report?.scores ?: emptyMap()
            if (scores.isNotEmpty() || rounds.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                MiniReportCharts(scores = scores, rounds = rounds)
            }
            if (report != null && (report.improvements.isNotEmpty() || report.suggestions.isNotEmpty())) {
                Spacer(Modifier.height(8.dp))
                report.improvements.take(2).forEach { t -> Text("· $t", fontSize = 12.sp, color = Ink, lineHeight = 19.sp) }
                report.suggestions.firstOrNull()?.let { t -> Text("下一步：$t", fontSize = 12.sp, color = Coach, lineHeight = 19.sp, modifier = Modifier.padding(top = 4.dp)) }
            }
            if (report != null && report.endedByHell) {
                Spacer(Modifier.height(6.dp))
                Text("地狱模式：不满意即坚定淘汰，不再给第二次机会。", fontSize = 11.sp, color = Danger)
            }
        }
    }
}

@Composable
private fun ThinkingPanel(thinking: ThinkingState) {
    val phaseLabel = when (thinking.phase) {
        "understand" -> "理解需求"
        "router" -> "AI 调度"
        "agent" -> "Agent 思考"
        "writing" -> "生成回答"
        else -> "思考中"
    }
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(14.dp)).padding(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(26.dp).clip(CircleShape).background(AccentSoft), contentAlignment = Alignment.Center) {
                Icon(Icons.Default.FlashOn, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
            }
            Spacer(Modifier.width(8.dp))
            Column {
                Text(thinking.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Text("$phaseLabel · ${if (thinking.phase == "writing") "正在逐字输出" else "思考中"}", fontSize = 11.sp, color = TextSubtle)
            }
        }
        thinking.lines.takeLast(5).forEachIndexed { index, line ->
            val last = index == thinking.lines.takeLast(5).size - 1
            Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.Top) {
                Icon(if (last) Icons.Default.Refresh else Icons.Default.Check, contentDescription = null, tint = if (last) Accent else Coach, modifier = Modifier.size(12.dp).padding(top = 3.dp))
                Spacer(Modifier.width(6.dp))
                Text(line, fontSize = 12.sp, color = if (last) Ink else TextMuted, lineHeight = 18.sp)
            }
        }
    }
}

@Composable
private fun SuggestionRow(vm: ChatViewModel, state: UiState) {
    val conv = state.conversations.firstOrNull { it.id == state.activeId }
    val lastAgent = conv?.messages?.lastOrNull { it.role == "assistant" && it.kind != "context" }?.agentId
    val suggestions = when (lastAgent) {
        "resume" -> listOf("分析我的简历", "优化我的简历文字", "帮我补写项目经历", "按目标岗位定制简历")
        "interviewer" -> listOf("直接进入主题", "开始完整模拟面试", "给我出一道新题")
        "coach" -> listOf("薄弱项专项训练", "根据上次面试给我改进建议")
        "job" -> listOf("岗位匹配分析", "模拟招聘官筛选", "开始模拟面试")
        else -> listOf("再详细解释一下", "给一个实际例子", "帮我总结要点")
    }
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("下一步", fontSize = 11.sp, color = TextSubtle)
        suggestions.forEach { s -> PillButton(s, onClick = { vm.send(s) }) }
    }
}

// ---------- 输入栏 ----------
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun InputBar(vm: ChatViewModel, state: UiState, onRequestVoice: () -> Unit) {
    var showSkillMenu by remember { mutableStateOf(false) }
    var showModeMenu by remember { mutableStateOf(false) }
    var showModelMenu by remember { mutableStateOf(false) }
    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) vm.attachFile(uri)
    }
    val focusRequester = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val density = LocalDensity.current
    val imeVisible = WindowInsets.ime.getBottom(density) > 0
    LaunchedEffect(state.focusInputTick) {
        if (state.focusInputTick > 0) {
            runCatching { focusRequester.requestFocus() }
            delay(120)
            keyboard?.show()
        }
    }
    Column(Modifier.fillMaxWidth().background(Color.White)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
        // 附件 / 模板 token
        if (state.pendingAttachment != null) {
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                state.pendingAttachment?.let { att: Attachment ->
                    Row(Modifier.clip(RoundedCornerShape(50)).background(Surface2).padding(horizontal = 10.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Description, contentDescription = null, tint = Accent, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("${att.name} · 待发送", fontSize = 12.sp, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.width(4.dp))
                        Icon(Icons.Default.Close, contentDescription = "移除附件", tint = TextMuted, modifier = Modifier.size(14.dp).clickable { vm.clearPendingAttachment() })
                    }
                }
            }
        }
        OutlinedTextField(
            value = state.draft,
            onValueChange = { vm.updateDraft(it) },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp).focusRequester(focusRequester),
            placeholder = { Text(placeholderFor(state), color = TextSubtle, fontSize = 14.sp) },
            minLines = 1, maxLines = 5,
            shape = RoundedCornerShape(14.dp),
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = Ink, fontSize = 15.sp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Default),
            colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Accent.copy(alpha = 0.5f), unfocusedBorderColor = Line,
                focusedContainerColor = Color(0xFFFBFCFE), unfocusedContainerColor = Color(0xFFFBFCFE), cursorColor = Accent,
            ),
        )
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 6.dp, end = 8.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { focusManager.clearFocus(); keyboard?.hide(); filePicker.launch(arrayOf("application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "text/markdown", "*/*")) }, modifier = Modifier.size(38.dp)) {
                Icon(Icons.Default.AttachFile, contentDescription = "添加附件", tint = TextMuted, modifier = Modifier.size(20.dp))
            }
            Box {
                IconButton(onClick = { focusManager.clearFocus(); keyboard?.hide(); showSkillMenu = true }, modifier = Modifier.size(38.dp)) {
                    Icon(Icons.Default.Add, contentDescription = "指定 Agent 或技能", tint = TextMuted, modifier = Modifier.size(20.dp))
                }
                SkillMenu(vm, state, expanded = showSkillMenu, onDismiss = { showSkillMenu = false })
            }
            Box {
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(Surface2).clickable { focusManager.clearFocus(); keyboard?.hide(); showModeMenu = true }.padding(horizontal = 9.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Default.FlashOn, contentDescription = null, tint = Accent, modifier = Modifier.size(13.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(modeLabelFor(state), fontSize = 12.sp, color = Ink, maxLines = 1)
                }
                ModeMenu(vm, state, expanded = showModeMenu, onDismiss = { showModeMenu = false })
            }
            Spacer(Modifier.width(6.dp))
            Box {
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(Surface2).clickable { focusManager.clearFocus(); keyboard?.hide(); showModelMenu = true }.padding(horizontal = 9.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(shortModelLabel(state), fontSize = 12.sp, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 84.dp))
                }
                ModelMenu(vm, state, expanded = showModelMenu, onDismiss = { showModelMenu = false })
            }
            Spacer(Modifier.weight(1f))
            if (imeVisible) {
                IconButton(onClick = { focusManager.clearFocus(); keyboard?.hide() }, modifier = Modifier.size(38.dp)) {
                    Icon(Icons.Default.KeyboardHide, contentDescription = "收起键盘", tint = TextMuted, modifier = Modifier.size(20.dp))
                }
            }
            IconButton(onClick = { focusManager.clearFocus(); keyboard?.hide(); onRequestVoice() }, modifier = Modifier.size(38.dp)) {
                Icon(if (state.voice.listening) Icons.Default.Stop else Icons.Default.Mic, contentDescription = if (state.voice.listening) "停止录音" else "语音输入", tint = if (state.voice.listening) Accent else TextMuted, modifier = Modifier.size(20.dp))
            }
            if (state.busy) {
                Box(
                    modifier = Modifier.size(38.dp).clip(CircleShape).background(Ink).clickable { vm.stop() },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.Stop, contentDescription = "停止生成", tint = Color.White, modifier = Modifier.size(18.dp)) }
            } else {
                val canSend = state.draft.isNotBlank() || state.pendingAttachment != null
                Box(
                    modifier = Modifier.size(38.dp).clip(CircleShape).background(if (canSend) Accent else Color(0xFFCBD0DE)).clickable(enabled = canSend) {
                        focusManager.clearFocus()
                        keyboard?.hide()
                        vm.send()
                    },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.ArrowUpward, contentDescription = "发送", tint = Color.White, modifier = Modifier.size(19.dp)) }
            }
        }
    }
}

private fun placeholderFor(state: UiState): String {
    if (state.voice.listening) return "正在聆听，停止后文字会进入草稿…"
    val mode = state.conversations.firstOrNull { it.id == state.activeId }?.mode
    return when (mode) {
        "resume" -> "把 9 项简历内容发给我，我帮你优化文字…"
        "job" -> "粘贴岗位 JD，或告诉我你想分析的岗位…"
        "coach" -> "告诉我你想复盘哪一场练习，或直接提问…"
        "interviewer" -> "输入你的回答，林悦会针对回答追问…"
        else -> "输入问题，或告诉我你的求职目标…"
    }
}

private fun modeLabelFor(state: UiState): String {
    val mode = state.conversations.firstOrNull { it.id == state.activeId }?.mode
    return Registry.MODES.firstOrNull { it.first == (mode ?: "auto") }?.second ?: "自动调度"
}

private fun shortModelLabel(state: UiState): String {
    val s = state.settings
    return when {
        s.provider == "custom" -> state.models.firstOrNull { it.id == s.selectedModelId }?.name ?: state.models.firstOrNull()?.name ?: "自定义模型"
        state.aiAvailable -> "共享模型"
        else -> "本地模式"
    }
}

@Composable
private fun SkillMenu(vm: ChatViewModel, state: UiState, expanded: Boolean, onDismiss: () -> Unit) {
    var agentId by remember { mutableStateOf<String?>(null) }
    DropdownMenu(expanded = expanded, onDismissRequest = { agentId = null; onDismiss() }, modifier = Modifier.heightIn(max = 420.dp)) {
        val current = agentId
        if (current == null) {
            val agents = listOf(Registry.QA) + Registry.AGENTS.filter { it.id != "qa" }
            agents.forEach { a ->
                DropdownMenuItem(
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AgentAvatar(a.id, 26)
                            Spacer(Modifier.width(10.dp))
                            Text(a.name, fontSize = 14.sp, color = Ink)
                        }
                    },
                    onClick = { agentId = a.id },
                )
            }
            Text("添加上下文", fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp))
            listOf("当前简历" to "（结合当前简历）", "最近练习" to "（结合最近一次练习）").forEach { (name, cue) ->
                DropdownMenuItem(text = { Text(name, fontSize = 14.sp, color = Ink) }, onClick = {
                    vm.updateDraft(state.draft + cue)
                    onDismiss()
                })
            }
        } else {
            DropdownMenuItem(
                text = { Text("← ${Registry.displayName(current)}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink) },
                onClick = { agentId = null },
            )
            Registry.agent(current)?.skills?.forEach { s ->
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(s.label, fontSize = 14.sp, color = Ink)
                            Text(s.description, fontSize = 11.sp, color = TextSubtle, maxLines = 2)
                        }
                    },
                    onClick = {
                        if (s.needsText) {
                            vm.notify("已选择：${Registry.displayName(current)} · ${s.label}，请在输入框输入内容后发送")
                        } else {
                            vm.sendWithSkill(current, s.id)
                        }
                        onDismiss()
                    },
                )
            }
        }
    }
}

@Composable
private fun ModeMenu(vm: ChatViewModel, state: UiState, expanded: Boolean, onDismiss: () -> Unit) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        Text("选择模式", fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp))
        Registry.MODES.forEach { (id, label) ->
            val conv = state.conversations.firstOrNull { it.id == state.activeId }
            val selected = (conv?.mode ?: "auto") == id
            DropdownMenuItem(
                text = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(label, fontSize = 14.sp, color = Ink, modifier = Modifier.weight(1f))
                        if (selected) Icon(Icons.Default.Check, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
                    }
                },
                onClick = {
                    val convId = state.activeId
                    if (convId != null) {
                        vm.setConversationMode(convId, if (id == "auto") null else id)
                    } else {
                        vm.newConversation(if (id == "auto") null else id)
                    }
                    onDismiss()
                },
            )
        }
        val conv = state.conversations.firstOrNull { it.id == state.activeId }
        if (conv != null && conv.mode == "interviewer") {
            val hellOn = conv.difficulty == "hell"
            DropdownMenuItem(
                text = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.LocalFireDepartment, contentDescription = null, tint = if (hellOn) Danger else TextMuted, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text("地狱模式（直接淘汰）", fontSize = 14.sp, color = Ink)
                            Text(if (hellOn) "已开启：不满意即「对不起，下一位」并结束进入复盘" else "开启后回答低于 70 分或敷衍将直接结束", fontSize = 10.sp, color = TextSubtle, maxLines = 2)
                        }
                        if (hellOn) Icon(Icons.Default.Check, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
                    }
                },
                onClick = {
                    vm.setConversationDifficulty(conv.id, if (hellOn) null else "hell")
                    onDismiss()
                },
            )
        }
    }
}

@Composable
private fun ModelMenu(vm: ChatViewModel, state: UiState, expanded: Boolean, onDismiss: () -> Unit) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        Text("选择模型", fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp))
        val s = state.settings
        DropdownMenuItem(
            text = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("共享远程模型", fontSize = 14.sp, color = if (state.aiAvailable) Ink else TextSubtle, modifier = Modifier.weight(1f))
                    if (state.aiAvailable) Text("可用", fontSize = 11.sp, color = Coach)
                    if (s.provider == "shared") Icon(Icons.Default.Check, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
                }
            },
            onClick = {
                vm.updateSettings { it.copy(provider = "shared") }
                onDismiss()
            },
        )
        state.models.forEach { m ->
            DropdownMenuItem(
                text = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(m.name, fontSize = 14.sp, color = Ink)
                            Text(m.model.ifBlank { m.baseURL }, fontSize = 11.sp, color = TextSubtle, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (s.provider == "custom" && (s.selectedModelId == m.id || (s.selectedModelId == null && state.models.firstOrNull()?.id == m.id))) {
                            Icon(Icons.Default.Check, contentDescription = null, tint = Accent, modifier = Modifier.size(15.dp))
                        }
                    }
                },
                onClick = {
                    vm.updateSettings { it.copy(provider = "custom", selectedModelId = m.id) }
                    onDismiss()
                },
            )
        }
        if (state.models.isEmpty()) {
            Text("还没有自定义模型，可在「系统设置」中添加。", fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp))
        }
    }
}
