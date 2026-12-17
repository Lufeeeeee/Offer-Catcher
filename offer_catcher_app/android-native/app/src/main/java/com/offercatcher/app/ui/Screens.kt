package com.offercatcher.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.offercatcher.app.BuildConfig
import com.offercatcher.app.agents.ResumeIntake
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.data.ModelEntry
import com.offercatcher.app.data.ResumeDraft
import com.offercatcher.app.data.TemplateDto
import com.offercatcher.app.data.UiState
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.Coach
import com.offercatcher.app.ui.theme.Danger
import com.offercatcher.app.ui.theme.DangerSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

@Composable
fun ScreenScaffold(title: String, icon: ImageVector, onBack: () -> Unit, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().background(Paper).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "返回", tint = Ink) }
            Icon(icon, contentDescription = null, tint = Accent, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text(title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = Ink)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
        Box(Modifier.weight(1f).fillMaxWidth()) { content() }
    }
}

private fun fmt(ts: Long): String = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA).format(Date(ts))

// ---------- 简历模板库 ----------
@Composable
fun TemplateLibraryScreen(vm: ChatViewModel, state: UiState, onBack: () -> Unit) {
    var browserOpen by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var color by remember { mutableStateOf("全部") }
    var density by remember { mutableStateOf("全部") }
    val dl = state.download
    val all = state.templates
    val colors = remember(all) {
        val present = all.map { it.colorFamily }.filter { it.isNotBlank() }.toSet()
        listOf("全部", "商务蓝", "活力红", "清新绿", "优雅紫", "暖阳金", "曜石黑", "高级灰", "大地棕", "珍珠白", "莫兰迪").filter { it == "全部" || it in present } + present.filter { it !in listOf("全部", "商务蓝", "活力红", "清新绿", "优雅紫", "暖阳金", "曜石黑", "高级灰", "大地棕", "珍珠白", "莫兰迪") }
    }
    val filtered = all.filter { t ->
        (color == "全部" || t.colorFamily == color) && (density == "全部" || t.density == density) &&
            (query.isBlank() || listOf(t.name, t.id, t.originalName, t.colorFamily, t.density).joinToString(" ").lowercase().contains(query.trim().lowercase()))
    }
    val draft = state.resumeDraft
    ScreenScaffold("简历模板库", Icons.Default.FolderOpen, onBack) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            SectionCard(title = "简历模板库 · 预览挑选") {
                Text("共 ${all.size} 款 Word 简历模板。逐款预览第一页，挑选喜欢的版式后单独下载；简历由你自己填写，把 9 项内容发到对话里，简历 Agent 会帮你优化成更专业的简历文字。", fontSize = 12.sp, color = TextMuted, lineHeight = 18.sp)
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("浏览全部 ${all.size} 款模板", onClick = { browserOpen = true })
                    GhostButton("生成简历填写模板", onClick = { vm.newConversation(null); vm.sendWithSkill("resume", "resume.generate"); onBack() })
                }
                if (dl.message != null && (dl.active != null || dl.error)) {
                    Spacer(Modifier.height(6.dp))
                    Text(dl.message ?: "", fontSize = 12.sp, color = if (dl.error) Danger else TextMuted)
                    if (dl.active != null) {
                        Spacer(Modifier.height(4.dp))
                        LinearProgressIndicator(progress = { dl.progress / 100f }, modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Surface2)
                    }
                }
            }
            if (draft != null && draft.fields.values.any { it.isNotBlank() }) {
                SectionCard(title = "我优化后的简历文字") {
                    Text("以下是你最近一次优化后的简历文字，可复制到下载好的模板中：", fontSize = 12.sp, color = TextMuted, lineHeight = 18.sp)
                    Spacer(Modifier.height(8.dp))
                    val text = com.offercatcher.app.agents.ResumeText.formatFields(draft.fields)
                    Text(text, fontSize = 13.sp, color = Ink, lineHeight = 21.sp)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CopyButton(text)
                        GhostButton("继续优化", onClick = { vm.newConversation(null); vm.sendWithSkill("resume", "resume.optimize", text); onBack() })
                        GhostButton("清除", onClick = { vm.deleteResumeDraft() }, tint = Danger)
                    }
                }
            }
            SectionCard(title = "浏览与搜索（${filtered.size} / ${all.size}）") {
                OutlinedTextField(
                    value = query, onValueChange = { query = it },
                    placeholder = { Text("搜索模板名称、色系或编号，如 单页44 / 商务蓝", fontSize = 13.sp, color = TextSubtle) },
                    singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp),
                    textStyle = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, color = Ink),
                )
                Spacer(Modifier.height(6.dp))
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("色系", fontSize = 11.sp, color = TextSubtle)
                    colors.forEach { name -> PillButton(name, active = color == name, onClick = { color = name }) }
                }
                Spacer(Modifier.height(4.dp))
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("版式", fontSize = 11.sp, color = TextSubtle)
                    listOf("全部", "简约", "经典", "专业").forEach { name -> PillButton(name, active = density == name, onClick = { density = name }) }
                }
                Spacer(Modifier.height(8.dp))
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    filtered.forEach { t ->
                        TemplatePreviewRow(vm, state, t, onClick = { browserOpen = true })
                    }
                    if (filtered.isEmpty()) EmptyHint("没有符合筛选条件的模板，换个关键词或清空筛选试试。")
                }
            }
            SectionCard(title = "使用步骤") {
                Text("1. 在模板库里逐款预览第一页，挑选喜欢的 Word 模板后单独下载。\n2. 在对话里发送「生成简历模板」，点「快捷输入」把 9 项模板填入输入框。\n3. 填写真实信息后发送，简历 Agent 只润色表达与结构，保留你原文的数字，不编造经历。\n4. 复制优化后的简历文字，粘贴到下载好的模板中保存即可。", fontSize = 13.sp, color = Ink, lineHeight = 22.sp)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("生成简历填写模板", onClick = { vm.newConversation(null); vm.sendWithSkill("resume", "resume.generate"); onBack() })
                    GhostButton("我的简历文字", onClick = { vm.newConversation(null); vm.sendWithSkill("resume", "resume.history"); onBack() })
                }
            }
        }
    }
    if (browserOpen) TemplateBrowserDialog(vm, state, initialId = filtered.firstOrNull()?.id, onDismiss = { browserOpen = false })
}

/** 模板行：点击查看大图预览并下载此模板（无整包下载）。 */
@Composable
fun TemplatePreviewRow(vm: ChatViewModel, state: UiState, t: TemplateDto, onClick: () -> Unit) {
    val dl = state.download
    val name = t.fileName.ifBlank { com.offercatcher.app.data.TemplateLibrary.fileName(t.id) }
    val downloading = dl.active == name
    var previewOpen by remember(t.id) { mutableStateOf(false) }
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (downloading) AccentSoft else Color.White)
            .border(1.dp, if (downloading) Accent else Line, RoundedCornerShape(12.dp)).clickable { previewOpen = true }.padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TemplatePreviewImage(vm, t, width = 46.dp)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(t.name.ifBlank { t.id }, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${t.id} · ${t.colorFamily.ifBlank { "通用" }}${if (t.density.isNotBlank()) " · ${t.density}" else ""}", fontSize = 11.sp, color = TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (downloading) {
            Text("${dl.progress}%", fontSize = 12.sp, color = Accent, fontWeight = FontWeight.SemiBold)
        } else {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clip(RoundedCornerShape(50)).background(AccentSoft).padding(horizontal = 8.dp, vertical = 4.dp)) {
                Icon(Icons.Default.Visibility, contentDescription = null, tint = Accent, modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(3.dp))
                Text("预览", fontSize = 11.sp, color = Accent, fontWeight = FontWeight.Medium)
            }
        }
    }
    if (previewOpen) TemplatePreviewDialog(vm, state, t, onDismiss = { previewOpen = false })
}

// ---------- 练习记录 ----------
@Composable
fun PracticeScreen(vm: ChatViewModel, state: UiState, onBack: () -> Unit) {
    ScreenScaffold("练习记录", Icons.Default.History, onBack) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("共 ${state.practice.size} 轮问答", fontSize = 13.sp, color = TextMuted, modifier = Modifier.weight(1f))
                if (state.practice.isNotEmpty()) TextButton(onClick = { vm.clearPractice() }) { Text("清空全部", fontSize = 12.sp, color = Danger) }
            }
            if (state.practice.isNotEmpty()) {
                val report = remember(state.practice) { com.offercatcher.app.agents.InterviewEngine.buildReport(state.practice) }
                val rounds = remember(state.practice) {
                    state.practice.takeLast(5).mapIndexed { index, rec ->
                        val q = com.offercatcher.app.agents.InterviewEngine.answerQuality(rec.answer, rec.question)
                        com.offercatcher.app.data.RoundSummary(round = index + 1, q = rec.question, a = rec.answer, tier = 2, qualityScore = q.score, length = q.length, metrics = q.metrics, structure = q.structure, depth = q.depth, topics = q.topics.size, evasive = q.evasive, stuffing = q.stuffing)
                    }
                }
                Text("最近练习复盘报告", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                ReportVisuals(report, rounds)
                if (report.improvements.isNotEmpty()) {
                    SectionCard(title = "优先改进") {
                        report.improvements.forEach { t -> Text("· $t", fontSize = 13.sp, color = Ink, lineHeight = 21.sp, modifier = Modifier.padding(vertical = 2.dp)) }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text("历史问答", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink)
            }
            if (state.practice.isEmpty()) {
                SectionCard {
                    EmptyHint("还没有练习记录。在「AI 问答」里选择「模拟面试官 林悦 → 快速提问 / 回答并追问」，作答后会记录在这里。")
                    GhostButton("去出一道面试题", onClick = { vm.newConversation(null); vm.sendWithSkill("interviewer", "interview.quick", "出一道面试题"); onBack() })
                }
            }
            state.practice.reversed().forEach { p ->
                SectionCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(fmt(p.createdAt), fontSize = 11.sp, color = TextSubtle, modifier = Modifier.weight(1f))
                        IconButton(onClick = { vm.deletePractice(p.id) }, modifier = Modifier.size(30.dp)) {
                            Icon(Icons.Default.Delete, contentDescription = "删除记录", tint = TextSubtle, modifier = Modifier.size(16.dp))
                        }
                    }
                    Text("面试官：${p.question}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink, lineHeight = 20.sp)
                    Spacer(Modifier.height(6.dp))
                    Text("我的回答：${p.answer}", fontSize = 13.sp, color = TextMuted, lineHeight = 20.sp)
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GhostButton("STAR 优化这条回答", onClick = { vm.newConversation(null); vm.sendWithSkill("coach", "coach.star", p.answer); onBack() })
                    }
                }
            }
        }
    }
}

// ---------- 长期记忆 ----------
@Composable
fun MemoryScreen(vm: ChatViewModel, state: UiState, onBack: () -> Unit) {
    var label by remember { mutableStateOf("") }
    var value by remember { mutableStateOf("") }
    ScreenScaffold("长期记忆", Icons.Default.Psychology, onBack) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SectionCard(title = "添加记忆") {
                Text("各 Agent 会在需要时参考已确认的资料，减少重复填写；不会编造未填写的信息。", fontSize = 12.sp, color = TextMuted, lineHeight = 18.sp)
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(label, { label = it }, label = { Text("标签，如：目标城市 / 薄弱项", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp), textStyle = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, color = Ink))
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(value, { value = it }, label = { Text("内容", fontSize = 13.sp) }, modifier = Modifier.fillMaxWidth(), minLines = 2, maxLines = 4, shape = RoundedCornerShape(12.dp), textStyle = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, color = Ink))
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("保存记忆", enabled = label.isNotBlank() && value.isNotBlank(), onClick = {
                        vm.saveMemory(label, value); label = ""; value = ""
                    })
                    GhostButton("清除全部记忆", onClick = { vm.clearMemory() }, tint = Danger)
                }
            }
            if (state.memory.isEmpty()) {
                SectionCard { EmptyHint("还没有保存的记忆。确认简历、填写偏好或完成面试后，关键信息会自动保存在这里。") }
            } else {
                state.memory.sortedByDescending { it.createdAt }.forEach { item ->
                    SectionCard {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            SoftChip(item.label, AccentSoft, Accent)
                            Spacer(Modifier.weight(1f))
                            IconButton(onClick = { vm.deleteMemory(item.id) }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Default.Delete, contentDescription = "删除记忆", tint = TextSubtle, modifier = Modifier.size(16.dp))
                            }
                        }
                        Text(item.value, fontSize = 13.sp, color = Ink, lineHeight = 20.sp, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
    }
}

// ---------- 系统设置 ----------
@Composable
fun SettingsScreen(vm: ChatViewModel, state: UiState, onBack: () -> Unit) {
    val s = state.settings
    var baseUrl by remember(s.baseUrl) { mutableStateOf(s.baseUrl) }
    var showAddModel by remember { mutableStateOf(false) }
    ScreenScaffold("系统设置", Icons.Default.Settings, onBack) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            SectionCard(title = "后端服务") {
                OutlinedTextField(baseUrl, { baseUrl = it }, label = { Text("服务器地址", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp), textStyle = androidx.compose.ui.text.TextStyle(fontSize = 14.sp, color = Ink))
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("保存并测试", onClick = {
                        val clean = baseUrl.trim()
                        if (!clean.startsWith("https://")) { vm.notify("服务器地址必须使用 HTTPS", error = true); return@PrimaryButton }
                        vm.updateSettings { it.copy(baseUrl = if (clean.endsWith("/")) clean else "$clean/") }
                        vm.notify("已保存服务器地址")
                    })
                    GhostButton("测试连接", onClick = { vm.testConnection() })
                }
                Spacer(Modifier.height(6.dp))
                Text("默认：https://59.110.70.148:8081（系统证书校验，仅允许 HTTPS）", fontSize = 11.sp, color = TextSubtle)
            }
            SectionCard(title = "模型设置") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("共享远程模型", fontSize = 14.sp, color = Ink, fontWeight = FontWeight.Medium)
                        Text("由后端 /api/ai/chat 代理，客户端不接触密钥", fontSize = 11.sp, color = TextSubtle)
                    }
                    Switch(checked = s.provider == "shared", onCheckedChange = { vm.updateSettings { it.copy(provider = "shared") } })
                }
                Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    SoftChip(if (state.aiAvailable) "后端共享模型可用" else "后端共享模型未配置", if (state.aiAvailable) Color(0xFFE7F5EE) else Color(0xFFFFF3F2), if (state.aiAvailable) Coach else Danger)
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = { vm.refreshAiConfig() }) { Text("刷新状态", fontSize = 12.sp, color = Accent) }
                }
                Box(Modifier.fillMaxWidth().height(1.dp).background(Line).padding(vertical = 6.dp))
                Spacer(Modifier.height(8.dp))
                Text("自定义模型（OpenAI 兼容接口，直连）", fontSize = 14.sp, color = Ink, fontWeight = FontWeight.Medium)
                Text("仅保存在本机 DataStore；地址需 HTTPS（本机回环可用 HTTP）", fontSize = 11.sp, color = TextSubtle)
                Spacer(Modifier.height(6.dp))
                if (state.models.isEmpty()) EmptyHint("还没有添加自定义模型。")
                state.models.forEach { m ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(12.dp))
                            .background(if (s.provider == "custom" && (s.selectedModelId == m.id || s.selectedModelId == null)) AccentSoft else Surface2)
                            .clickable { vm.updateSettings { it.copy(provider = "custom", selectedModelId = m.id) } }.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("${m.name}（${m.rate}）", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Ink)
                            Text("${m.model} · ${m.baseURL}", fontSize = 11.sp, color = TextSubtle, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        IconButton(onClick = { vm.removeModel(m.id) }, modifier = Modifier.size(30.dp)) {
                            Icon(Icons.Default.Delete, contentDescription = "删除模型", tint = TextSubtle, modifier = Modifier.size(16.dp))
                        }
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton("＋ 添加自定义模型", onClick = { showAddModel = true })
                    if (s.provider == "custom") GhostButton("切回共享模型", onClick = { vm.updateSettings { it.copy(provider = "shared") } })
                }
                Spacer(Modifier.height(8.dp))
                Text("温度 temperature：${"%.1f".format(s.temperature)}", fontSize = 12.sp, color = TextMuted)
                Slider(value = s.temperature.toFloat(), onValueChange = { v -> vm.updateSettings { it.copy(temperature = (v * 10).toInt() / 10.0) } }, valueRange = 0f..1.5f)
            }
            SectionCard(title = "语音与朗读") {
                ToggleRow("自动朗读面试官题目", "生成新题后用 TextToSpeech 朗读", s.autoReadQuestion) { v -> vm.updateSettings { it.copy(autoReadQuestion = v) } }
                ToggleRow("自动朗读 AI 回复", "回答完成后自动朗读（面试官回复除外）", s.autoSpeak) { v -> vm.updateSettings { it.copy(autoSpeak = v) } }
                Text("面试官音色", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                    val female = s.interviewerGender != "male"
                    GhostButton(if (female) "✓ 女声（林悦）" else "女声（林悦）", onClick = { vm.updateSettings { it.copy(interviewerGender = "female") } })
                    GhostButton(if (!female) "✓ 男声（林峰）" else "男声（林峰）", onClick = { vm.updateSettings { it.copy(interviewerGender = "male") } })
                }
                Text("朗读语速：${"%.1f".format(s.ttsRate)}x", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
                Slider(value = s.ttsRate, onValueChange = { v -> vm.updateSettings { it.copy(ttsRate = v) } }, valueRange = 0.5f..1.8f)
                GhostButton("试听朗读", onClick = { vm.tts.speak("你好，我是今天的面试官林悦，请先做一个简短的自我介绍。", s.ttsRate, s.interviewerGender, 2) })
            }
            SectionCard(title = "隐私与记忆") {
                ToggleRow("启用长期记忆", "把已确认的资料与薄弱项注入 Agent 提示词", s.memoryEnabled) { v -> vm.updateSettings { it.copy(memoryEnabled = v) } }
                Text("所有会话、简历草稿、练习记录与记忆仅保存在本机 DataStore，不会自动上传；启用共享/自定义模型时，对话内容会发送给所选模型服务。", fontSize = 11.sp, color = TextSubtle, lineHeight = 17.sp)
            }
            SectionCard(title = "应用更新") {
                Text("当前版本：v${BuildConfig.VERSION_NAME}（${BuildConfig.VERSION_CODE}）", fontSize = 13.sp, color = Ink)
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton(if (state.update.checking) "检查中…" else "检查更新", enabled = !state.update.checking, onClick = { vm.checkUpdate(manual = true) })
                    if (state.update.hasUpdate) PrimaryButton("下载并安装", enabled = !state.update.downloading, onClick = { vm.downloadAndInstallUpdate() })
                }
                if (state.update.message != null) {
                    Text(state.update.message ?: "", fontSize = 12.sp, color = if (state.update.error) Danger else TextMuted, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
    }
    if (showAddModel) AddModelDialog(onDismiss = { showAddModel = false }, onAdd = { entry -> vm.addModel(entry); showAddModel = false })
}

@Composable
private fun ToggleRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, color = Ink, fontWeight = FontWeight.Medium)
            Text(subtitle, fontSize = 11.sp, color = TextSubtle)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun AddModelDialog(onDismiss: () -> Unit, onAdd: (ModelEntry) -> Unit) {
    var name by remember { mutableStateOf("") }
    var baseURL by remember { mutableStateOf("https://api.deepseek.com/v1") }
    var apiKey by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var rate by remember { mutableStateOf("1x") }
    Dialog(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("添加自定义模型", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink)
            OutlinedTextField(name, { name = it }, label = { Text("显示名称", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
            OutlinedTextField(baseURL, { baseURL = it }, label = { Text("接口地址（Base URL）", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
            OutlinedTextField(apiKey, { apiKey = it }, label = { Text("API Key", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
            OutlinedTextField(model, { model = it }, label = { Text("模型 ID，如 deepseek-chat", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
            OutlinedTextField(rate, { rate = it }, label = { Text("倍率（参考）", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("取消", color = TextMuted) }
                TextButton(
                    enabled = name.isNotBlank() && baseURL.startsWith("https://") && apiKey.isNotBlank() && model.isNotBlank(),
                    onClick = { onAdd(ModelEntry(id = UUID.randomUUID().toString(), name = name.trim(), rate = rate.ifBlank { "1x" }, baseURL = baseURL.trim(), apiKey = apiKey.trim(), model = model.trim())) },
                ) { Text("保存模型", color = Accent, fontWeight = FontWeight.SemiBold) }
            }
        }
    }
}

// ---------- 个人中心 ----------
@Composable
fun ProfileScreen(vm: ChatViewModel, state: UiState, onBack: () -> Unit, onOpenSettings: () -> Unit, onOpenResumes: () -> Unit, onOpenPractice: () -> Unit, onOpenMemory: () -> Unit) {
    var name by remember(state.settings.profileName) { mutableStateOf(state.settings.profileName) }
    var target by remember(state.settings.profileTarget) { mutableStateOf(state.settings.profileTarget) }
    ScreenScaffold("个人中心", Icons.Default.Person, onBack) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            SectionCard(title = "我的资料") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    UserAvatar(48)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(name.ifBlank { "Offer Catcher 用户" }, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                        Text(target.ifBlank { "未填写求职目标" }, fontSize = 12.sp, color = TextMuted)
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(name, { name = it }, label = { Text("昵称", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(target, { target = it }, label = { Text("求职目标 / 意向岗位", fontSize = 13.sp) }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp))
                Spacer(Modifier.height(8.dp))
                PrimaryButton("保存资料", onClick = {
                    vm.updateSettings { it.copy(profileName = name.trim(), profileTarget = target.trim()) }
                    if (target.isNotBlank() && state.settings.memoryEnabled) vm.saveMemory("求职意向", target.trim())
                    vm.notify("资料已保存")
                })
            }
            SectionCard(title = "数据概览") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatTile("会话", state.conversations.size.toString(), Modifier.weight(1f)) { onBack() }
                    StatTile("模板", state.templates.size.toString(), Modifier.weight(1f)) { onOpenResumes() }
                    StatTile("练习", state.practice.size.toString(), Modifier.weight(1f)) { onOpenPractice() }
                    StatTile("记忆", state.memory.size.toString(), Modifier.weight(1f)) { onOpenMemory() }
                }
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton("系统设置", onClick = onOpenSettings)
                    GhostButton("简历模板库", onClick = onOpenResumes)
                }
            }
            SectionCard(title = "应用更新") {
                Text("当前版本：v${BuildConfig.VERSION_NAME}（versionCode ${BuildConfig.VERSION_CODE}）", fontSize = 13.sp, color = Ink)
                if (state.update.latest != null) {
                    Text("最新版本：v${state.update.latest?.versionName}（${state.update.latest?.versionCode}）${state.update.latest?.publishedAt?.let { " · $it" } ?: ""}", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
                }
                if (state.update.message != null) Text(state.update.message ?: "", fontSize = 12.sp, color = if (state.update.error) Danger else TextMuted, modifier = Modifier.padding(top = 4.dp))
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton(if (state.update.checking) "检查中…" else "检查更新", enabled = !state.update.checking, onClick = { vm.checkUpdate(manual = true) })
                    if (state.update.hasUpdate) PrimaryButton(if (state.update.downloading) "下载中 ${state.update.progress}%" else "下载并安装", enabled = !state.update.downloading, onClick = { vm.downloadAndInstallUpdate() })
                }
                if (state.update.downloading) {
                    Spacer(Modifier.height(8.dp))
                    LinearProgressIndicator(progress = { state.update.progress / 100f }, modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Surface2)
                }
                val notes = state.update.latest?.releaseNotes ?: emptyList()
                if (notes.isNotEmpty() && state.update.hasUpdate) {
                    Spacer(Modifier.height(8.dp))
                    Text("更新内容", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    notes.forEach { n -> Text("· $n", fontSize = 12.sp, color = TextMuted, lineHeight = 19.sp) }
                }
            }
            SectionCard(title = "关于") {
                Text("Offer Catcher 原生 Android 客户端（Kotlin + Jetpack Compose）", fontSize = 13.sp, color = Ink)
                Text("后端：${state.settings.baseUrl}", fontSize = 12.sp, color = TextSubtle, modifier = Modifier.padding(top = 4.dp))
                Text("minSdk 26 · targetSdk 35 · 数据仅保存在本机", fontSize = 12.sp, color = TextSubtle, modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

@Composable
private fun StatTile(label: String, value: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier = modifier.clip(RoundedCornerShape(12.dp)).background(Paper).border(1.dp, Line, RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Ink)
        Text(label, fontSize = 11.sp, color = TextMuted)
    }
}

// ---------- 更新弹窗 ----------
@Composable
fun UpdateDialog(state: UiState, onDismiss: () -> Unit, onInstall: () -> Unit) {
    val u = state.update
    if (!u.promptOpen || u.latest == null) return
    val latest = u.latest
    AlertDialog(
        onDismissRequest = { if (!latest.force) onDismiss() },
        title = { Text("发现新版本 ${latest.versionName}", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = Ink) },
        text = {
            Column {
                Text("当前版本 v${BuildConfig.VERSION_NAME}（${BuildConfig.VERSION_CODE}） → 最新版本 ${latest.versionName}（${latest.versionCode}）", fontSize = 12.sp, color = TextMuted, lineHeight = 18.sp)
                if (latest.releaseNotes.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    latest.releaseNotes.forEach { n -> Text("· $n", fontSize = 13.sp, color = Ink, lineHeight = 20.sp) }
                }
                if (u.downloading) {
                    Spacer(Modifier.height(10.dp))
                    LinearProgressIndicator(progress = { u.progress / 100f }, modifier = Modifier.fillMaxWidth(), color = Accent, trackColor = Surface2)
                    Text("正在下载 ${u.progress}%", fontSize = 12.sp, color = TextMuted, modifier = Modifier.padding(top = 4.dp))
                } else if (u.message != null) {
                    Text(u.message ?: "", fontSize = 12.sp, color = if (u.error) Danger else TextMuted, modifier = Modifier.padding(top = 8.dp))
                }
                if (latest.force) Text("此版本为强制更新。", fontSize = 12.sp, color = Danger, modifier = Modifier.padding(top = 8.dp))
            }
        },
        confirmButton = {
            TextButton(enabled = !u.downloading, onClick = onInstall) {
                Text(if (u.downloading) "下载中…" else if (u.pendingApkPath != null) "立即安装" else "下载并安装", color = Accent, fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            if (!latest.force) TextButton(onClick = onDismiss) { Text("稍后", color = TextMuted) }
        },
        containerColor = Color.White,
    )
}

// ---------- 轻提示 ----------
@Composable
fun NoticeHost(state: UiState, onDismiss: () -> Unit) {
    val notice = state.notice
    if (notice == null) return
    LaunchedEffect(notice.id) {
        delay(2600)
        onDismiss()
    }
    Box(Modifier.fillMaxSize().navigationBarsPadding().padding(bottom = 110.dp, start = 20.dp, end = 20.dp), contentAlignment = Alignment.BottomCenter) {
        Text(
            notice.text,
            color = Color.White,
            fontSize = 13.sp,
            lineHeight = 19.sp,
            modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(if (notice.error) Color(0xFFB83B3B) else Color(0xE61F232B)).clickable(onClick = onDismiss).padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}
