package com.offercatcher.app.ui

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.KeyboardHide
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.data.InterviewLaunch
import com.offercatcher.app.data.UiState
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.Coach
import com.offercatcher.app.ui.theme.CoachSoft
import com.offercatcher.app.ui.theme.Danger
import com.offercatcher.app.ui.theme.DangerSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle

/** 独立模拟面试页：像网页端一样逐轮作答、显示练习反馈满意度，结束后直接给出复盘与图表。 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun InterviewScreen(vm: ChatViewModel, appState: UiState, launch: InterviewLaunch, onExit: () -> Unit) {
    val state by vm.interview.collectAsState()
    val listState = rememberLazyListState()
    val settings = appState.settings
    val total = state.totalRounds
    val lastRound = state.answers.size
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val density = LocalDensity.current
    val imeVisible = WindowInsets.ime.getBottom(density) > 0
    val fieldFocus = remember { FocusRequester() }
    val dismissKeyboard = {
        focusManager.clearFocus()
        keyboard?.hide()
    }

    LaunchedEffect(launch.tick) {
        vm.startInterviewPage(launch)
    }
    // 键盘弹出时按返回键先收起键盘；键盘收起后再按返回才退出面试页
    BackHandler(enabled = imeVisible) { dismissKeyboard() }
    BackHandler {
        dismissKeyboard()
        vm.exitInterviewPage()
        onExit()
    }
    // 提交回答 / 面试官开始思考时自动收起键盘
    LaunchedEffect(state.thinking, state.finished) {
        if (state.thinking || state.finished) dismissKeyboard()
    }
    LaunchedEffect(state.answers.size, state.question, state.finished) {
        runCatching { listState.scrollToItem(Int.MAX_VALUE) }
    }

    Column(Modifier.fillMaxSize().background(Paper).statusBarsPadding().imePadding().navigationBarsPadding()) {
        // 顶栏
        Row(
            modifier = Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { vm.exitInterviewPage(); onExit() }) {
                Icon(Icons.Default.ArrowBack, contentDescription = "返回对话", tint = Ink)
            }
            Column(Modifier.weight(1f)) {
                Text(if (state.finished) "面试复盘" else "模拟面试进行中", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                val sub = when {
                    state.difficulty == "hell" -> "地狱模式 · 不满意直接淘汰"
                    state.directTopic.isNotBlank() && state.directTopic.trim().isNotEmpty() -> "直接进入主题 · ${state.directTopic.trim()}"
                    state.directTopic.isNotBlank() -> "直接进入主题 · 跳过自我介绍"
                    state.role.isNotBlank() -> "目标岗位：${state.role}"
                    else -> "通用面试 · 依据简历追问"
                }
                Text(sub, fontSize = 11.sp, color = TextSubtle, maxLines = 1)
            }
            // 面试官音色切换（女/男）
            Row(
                modifier = Modifier.clip(RoundedCornerShape(50)).background(Surface2).padding(2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                listOf("female" to "女", "male" to "男").forEach { (value, label) ->
                    val active = settings.interviewerGender == value
                    Box(
                        modifier = Modifier.clip(RoundedCornerShape(50)).background(if (active) Ink else Color.Transparent)
                            .clickable { vm.updateSettings { it.copy(interviewerGender = value) } }
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(label, fontSize = 12.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal, color = if (active) Color.White else TextMuted)
                    }
                }
            }
            IconButton(onClick = { vm.stopInterviewSpeech() }) {
                Icon(Icons.Default.VolumeOff, contentDescription = "停止朗读", tint = if (state.speaking) Accent else TextMuted, modifier = Modifier.size(19.dp))
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Line))

        // 进度与练习反馈
        Column(Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 14.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (state.finished) "已完成 ${state.answers.size} 轮问答" else "第 ${state.roundIndex.coerceAtLeast(1)} / $total 轮",
                    fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Ink, modifier = Modifier.weight(1f),
                )
                Text("练习反馈 ${state.satisfaction}/100", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Coach)
            }
            Spacer(Modifier.height(5.dp))
            LinearProgressIndicator(
                progress = { (state.satisfaction / 100f).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)),
                color = Coach, trackColor = Surface2,
            )
            if (state.roundFeedback.isNotBlank()) {
                Spacer(Modifier.height(5.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(state.roundFeedback, fontSize = 11.sp, color = TextMuted, modifier = Modifier.weight(1f))
                    if (state.lastReaction.isNotBlank() && !state.finished) Text(state.lastReaction.take(28), fontSize = 11.sp, color = TextSubtle, maxLines = 1)
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Line))

        if (state.finished) {
            // ---------- 复盘结果 ----------
            val report = state.report
            val rounds = state.rounds
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CoachSoft).border(1.dp, Color(0xFFCBE7D8), RoundedCornerShape(16.dp)).padding(14.dp),
                ) {
                    Text(
                        if (report?.endedByHell == true) "地狱模式：本场已淘汰" else "完成本次模拟面试",
                        fontSize = 17.sp, fontWeight = FontWeight.Bold, color = Ink,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        if (report?.endedByHell == true) "回答未达到要求，已按规则结束并为你生成复盘。先看图表找出最薄弱的环节，再针对性重练。"
                        else "记录了 ${state.answers.size} 轮回答，练习反馈 ${state.satisfaction}/100。先看下面的不足分析，再挑一道题重练。",
                        fontSize = 12.sp, color = TextMuted, lineHeight = 19.sp,
                    )
                }
                if (report != null) {
                    Text("评分与不足分析", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    ReportVisuals(report, rounds)
                    if (report.highlights.isNotEmpty()) {
                        SectionCard(title = "可保留的做法") {
                            report.highlights.forEach { t -> Text("· $t", fontSize = 13.sp, color = Ink, lineHeight = 21.sp, modifier = Modifier.padding(vertical = 2.dp)) }
                        }
                    }
                    if (report.improvements.isNotEmpty()) {
                        SectionCard(title = "优先改进") {
                            report.improvements.forEach { t -> Text("· $t", fontSize = 13.sp, color = Ink, lineHeight = 21.sp, modifier = Modifier.padding(vertical = 2.dp)) }
                        }
                    }
                    if (report.suggestions.isNotEmpty()) {
                        SectionCard(title = "下一步建议") {
                            report.suggestions.forEach { t -> Text("· $t", fontSize = 13.sp, color = Ink, lineHeight = 21.sp, modifier = Modifier.padding(vertical = 2.dp)) }
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton("返回对话", onClick = { vm.exitInterviewPage(); onExit() }, modifier = Modifier.weight(1f))
                    PrimaryButton("再来一场", onClick = { vm.retryInterviewPage() }, modifier = Modifier.weight(1f))
                }
            }
        } else {
            // ---------- 进行中 ----------
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.weight(1f).fillMaxWidth().pointerInput(Unit) {
                    detectTapGestures(onTap = { dismissKeyboard() })
                },
            ) {
                items(state.answers.size) { index ->
                    // 已完成的历史问答：面试官问题 + 候选人回答
                    val prevQ = state.asked.getOrElse(index) { "" }
                    val prevA = state.answers.getOrElse(index) { "" }
                    Column(Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AgentAvatar("interviewer", 26)
                            Spacer(Modifier.width(6.dp))
                            AgentLabel("interviewer")
                        }
                        Spacer(Modifier.height(4.dp))
                        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 14.dp, 14.dp, 14.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 14.dp, 14.dp, 14.dp)).padding(horizontal = 12.dp, vertical = 9.dp)) {
                            Text(prevQ, fontSize = 14.sp, color = Ink, lineHeight = 22.sp)
                        }
                        Spacer(Modifier.height(6.dp))
                        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
                            Box(Modifier.clip(RoundedCornerShape(14.dp, 14.dp, 4.dp, 14.dp)).background(Accent).padding(horizontal = 12.dp, vertical = 9.dp)) {
                                Text(prevA, color = Color.White, fontSize = 14.sp, lineHeight = 21.sp)
                            }
                        }
                    }
                }
                item(key = "current-question") {
                    // 面试官当前题目
                    Column(Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AgentAvatar("interviewer", 30)
                            Spacer(Modifier.width(8.dp))
                            AgentLabel("interviewer")
                            Spacer(Modifier.weight(1f))
                            if (state.speaking) SoftChip("正在朗读", AccentSoft, Accent)
                        }
                        Spacer(Modifier.height(6.dp))
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp)).padding(14.dp),
                        ) {
                            if (state.initializing) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.Refresh, contentDescription = null, tint = Accent, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("面试官正在准备第一道题…", fontSize = 14.sp, color = TextMuted)
                                }
                            } else {
                                Text(state.question, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink, lineHeight = 26.sp)
                                if (state.thinking) {
                                    Spacer(Modifier.height(8.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Default.Refresh, contentDescription = null, tint = Accent, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("面试官正在思考下一问…", fontSize = 12.sp, color = TextMuted)
                                    }
                                } else {
                                    Spacer(Modifier.height(10.dp))
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        GhostButton("重播题目", onClick = { vm.speak(state.question, "interview-question") })
                                        if (state.speaking) GhostButton("停止朗读", onClick = { vm.stopInterviewSpeech() })
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 输入区
            Column(Modifier.fillMaxWidth().background(Color.White)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                if (state.voiceNotice.isNotBlank()) {
                    Text(state.voiceNotice, fontSize = 12.sp, color = if (state.recording) Accent else TextMuted, modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp))
                }
                val locked = state.initializing || state.thinking
                OutlinedTextField(
                    value = state.draft,
                    onValueChange = { vm.updateInterviewDraft(it) },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp).focusRequester(fieldFocus),
                    placeholder = { Text(if (state.recording) "正在聆听，停止后文字会进入输入框…" else "输入你的回答，或点右侧麦克风语音作答…", color = TextSubtle, fontSize = 14.sp) },
                    minLines = 2, maxLines = 5,
                    enabled = !locked,
                    shape = RoundedCornerShape(14.dp),
                    textStyle = androidx.compose.material3.MaterialTheme.typography.bodyLarge.copy(color = Ink, fontSize = 15.sp),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Default),
                    colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Accent.copy(alpha = 0.5f), unfocusedBorderColor = Line,
                        focusedContainerColor = Color(0xFFFBFCFE), unfocusedContainerColor = Color(0xFFFBFCFE), cursorColor = Accent,
                        disabledContainerColor = Surface2, disabledBorderColor = Line,
                    ),
                )
                Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 10.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (imeVisible) {
                        IconButton(onClick = { dismissKeyboard() }, modifier = Modifier.size(40.dp)) {
                            Icon(Icons.Default.KeyboardHide, contentDescription = "收起键盘", tint = TextMuted, modifier = Modifier.size(21.dp))
                        }
                    }
                    IconButton(onClick = { vm.toggleInterviewMic() }, enabled = !locked, modifier = Modifier.size(40.dp)) {
                        Icon(if (state.recording) Icons.Default.Stop else Icons.Default.Mic, contentDescription = if (state.recording) "结束录音" else "语音回答", tint = if (state.recording) Danger else TextMuted, modifier = Modifier.size(21.dp))
                    }
                    Text(
                        when {
                            state.recording -> "录音中，结束后文字进入输入框"
                            state.thinking -> "等待面试官下一问…"
                            state.initializing -> "准备中…"
                            else -> "Enter 发送 · 可语音输入后核对"
                        },
                        fontSize = 11.sp, color = TextSubtle, modifier = Modifier.weight(1f),
                    )
                    val canSend = state.draft.isNotBlank() && !locked && !state.recording
                    Box(
                        modifier = Modifier.size(40.dp).clip(CircleShape).background(if (canSend) Accent else Color(0xFFCBD0DE)).clickable(enabled = canSend) {
                            dismissKeyboard()
                            vm.submitInterviewAnswer(state.draft)
                            vm.updateInterviewDraft("")
                        },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Icons.Default.ArrowUpward, contentDescription = "发送回答", tint = Color.White, modifier = Modifier.size(19.dp)) }
                }
            }
        }
    }
}
