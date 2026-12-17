package com.offercatcher.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Pin
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.offercatcher.app.R
import com.offercatcher.app.agents.Registry
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.data.Conversation
import com.offercatcher.app.data.UiState
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@Composable
fun OverlayScrim(onClose: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.32f)).clickable(onClick = onClose))
}

@Composable
fun LeftDrawer(vm: ChatViewModel, state: UiState, onClose: () -> Unit, onOpenSettings: () -> Unit, onOpenProfile: () -> Unit, onOpenResumes: () -> Unit, onOpenPractice: () -> Unit, onOpenMemory: () -> Unit) {
    Row(Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier.width(292.dp).fillMaxHeight().background(Color.White).statusBarsPadding().navigationBarsPadding(),
        ) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 12.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Image(
                    painter = painterResource(R.drawable.ic_brand),
                    contentDescription = null,
                    modifier = Modifier.size(32.dp).clip(RoundedCornerShape(9.dp)),
                )
                Spacer(Modifier.width(8.dp))
                Text("Offer Catcher", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Ink, modifier = Modifier.weight(1f))
                IconButton(onClick = onClose) { Icon(Icons.Default.Close, contentDescription = "关闭功能导航", tint = TextMuted) }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
            Column(Modifier.weight(1f).padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                DrawerAction("新建对话", Icons.Default.Add, primary = true, onClick = { vm.newConversation(null); onClose() })
                Spacer(Modifier.height(4.dp))
                DrawerNavItem("AI 问答", Icons.Default.ChatBubbleOutline, active = true, onClick = {
                    val conv = state.conversations.firstOrNull { it.id == state.activeId }
                    if (conv == null || conv.messages.isNotEmpty()) vm.newConversation(null) else vm.setConversationMode(conv.id, null)
                    onClose()
                })
                Spacer(Modifier.height(8.dp))
                Text("个人空间", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = TextSubtle, modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp))
                DrawerNavItem("简历模板库", Icons.Default.FolderOpen, onClick = { onClose(); onOpenResumes() })
                DrawerNavItem("练习记录", Icons.Default.History, onClick = { onClose(); onOpenPractice() })
                DrawerNavItem("长期记忆", Icons.Default.Psychology, onClick = { onClose(); onOpenMemory() })
                Spacer(Modifier.weight(1f))
                Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                Spacer(Modifier.height(4.dp))
                DrawerNavItem("系统设置", Icons.Default.Settings, onClick = { onClose(); onOpenSettings() })
                DrawerNavItem("个人中心", Icons.Default.Person, onClick = { onClose(); onOpenProfile() })
            }
        }
        OverlayScrim(onClose)
    }
}

@Composable
private fun DrawerAction(label: String, icon: ImageVector, primary: Boolean = false, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (primary) Ink else Color.Transparent).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (primary) Color.White else TextMuted, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = if (primary) Color.White else Ink)
    }
}

@Composable
private fun DrawerNavItem(label: String, icon: ImageVector, active: Boolean = false, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(if (active) AccentSoft else Color.Transparent).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (active) Accent else TextMuted, modifier = Modifier.size(17.dp))
        Spacer(Modifier.width(10.dp))
        Text(label, fontSize = 14.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal, color = if (active) Accent else Ink)
    }
}

// ---------- 右侧历史会话抽屉 ----------
private val FILTERS = listOf("all" to "全部", "qa" to "问答", "resume" to "简历", "interview" to "面试", "coach" to "复盘", "job" to "岗位")

fun categoryOf(conv: Conversation): String {
    if (!conv.mode.isNullOrBlank() && conv.mode != "auto") return when (conv.mode) {
        "interviewer" -> "interview"; else -> conv.mode
    }
    val last = conv.messages.lastOrNull { it.agentId != null && it.agentId != "router" } ?: return "qa"
    return when (last.agentId) {
        "resume" -> "resume"
        "interviewer" -> "interview"
        "coach" -> "coach"
        "job" -> "job"
        else -> "qa"
    }
}

private fun timeOf(ts: Long): String = SimpleDateFormat("HH:mm", Locale.CHINA).format(Date(ts))

private fun dayGroup(ts: Long, now: Long): String {
    val today = Calendar.getInstance().apply { timeInMillis = now; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    val week = today - 6L * 24 * 3600 * 1000
    return when {
        ts >= today -> "today"
        ts >= today - 24L * 3600 * 1000 -> "yesterday"
        ts >= week -> "week"
        else -> "earlier"
    }
}

@Composable
fun RightDrawer(vm: ChatViewModel, state: UiState, onClose: () -> Unit) {
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var menuId by remember { mutableStateOf<String?>(null) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var editValue by remember { mutableStateOf("") }
    var pendingDelete by remember { mutableStateOf<String?>(null) }

    val saved = state.conversations.filter { it.messages.isNotEmpty() }
    val now = System.currentTimeMillis()
    val visible = saved.filter { c ->
        (filter == "all" || categoryOf(c) == filter) && (query.isBlank() || c.title.contains(query.trim(), true) || c.messages.any { it.text.contains(query.trim(), true) })
    }.sortedByDescending { it.updatedAt }
    val pinned = visible.filter { it.pinned }
    val groups = listOf("today" to "今天", "yesterday" to "昨天", "week" to "最近七天", "earlier" to "更早").mapNotNull { (id, label) ->
        val list = visible.filter { !it.pinned && dayGroup(it.updatedAt, now) == id }
        if (list.isEmpty()) null else label to list
    }

    Row(Modifier.fillMaxSize()) {
        OverlayScrim(onClose)
        Column(Modifier.width(316.dp).fillMaxHeight().background(Color.White).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 12.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("历史会话", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Ink, modifier = Modifier.weight(1f))
                IconButton(onClick = onClose) { Icon(Icons.Default.Close, contentDescription = "关闭历史会话", tint = TextMuted) }
            }
            Column(Modifier.padding(horizontal = 12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Paper).border(1.dp, Line, RoundedCornerShape(12.dp)).padding(horizontal = 10.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Default.Search, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Box(Modifier.weight(1f)) {
                        if (query.isEmpty()) Text("搜索历史会话", fontSize = 13.sp, color = TextSubtle)
                        BasicTextField(query, { query = it }, singleLine = true, textStyle = TextStyle(fontSize = 13.sp, color = Ink), cursorBrush = SolidColor(Accent), modifier = Modifier.fillMaxWidth())
                    }
                    if (query.isNotEmpty()) Icon(Icons.Default.Close, contentDescription = "清除搜索", tint = TextSubtle, modifier = Modifier.size(15.dp).clickable { query = "" })
                }
                Spacer(Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FILTERS.forEach { (id, label) -> PillButton(label, active = filter == id, onClick = { filter = id }, modifier = Modifier.weight(1f)) }
                }
                Spacer(Modifier.height(8.dp))
                GhostButton("＋ 新建对话", onClick = { vm.newConversation(null); onClose() }, modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(6.dp))
            if (saved.isEmpty()) {
                Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Icon(Icons.Default.FolderOpen, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(30.dp))
                    Spacer(Modifier.height(8.dp))
                    Text("还没有历史会话", fontSize = 14.sp, color = TextMuted)
                    Text("第一次发送后，对话会保存在这里。", fontSize = 12.sp, color = TextSubtle)
                }
            } else if (visible.isEmpty()) {
                Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Text("没有匹配的会话", fontSize = 14.sp, color = TextMuted)
                    Text("换个关键词或类型试试。", fontSize = 12.sp, color = TextSubtle)
                }
            } else {
                LazyColumn(Modifier.fillMaxSize().padding(horizontal = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (pinned.isNotEmpty()) {
                        item { GroupLabel("已置顶") }
                        items(pinned, key = { it.id }) { c -> HistoryRow(vm, state, c, menuId, { menuId = it }, editingId, { editingId = it }, editValue, { editValue = it }, { pendingDelete = it }, onClose) }
                    }
                    groups.forEach { (label, list) ->
                        item { GroupLabel(label) }
                        items(list, key = { it.id }) { c -> HistoryRow(vm, state, c, menuId, { menuId = it }, editingId, { editingId = it }, editValue, { editValue = it }, { pendingDelete = it }, onClose) }
                    }
                    item { Spacer(Modifier.height(12.dp)) }
                }
            }
        }
    }
    pendingDelete?.let { id ->
        val conv = state.conversations.firstOrNull { it.id == id }
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("删除会话", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink) },
            text = { Text("删除「${conv?.title ?: "新建对话"}」和它的对话？", fontSize = 14.sp, color = TextMuted) },
            confirmButton = { TextButton(onClick = { vm.deleteConversation(id); pendingDelete = null }) { Text("确认删除", color = Color(0xFFD64545)) } },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("保留", color = TextMuted) } },
            containerColor = Color.White,
        )
    }
}

@Composable
private fun GroupLabel(label: String) {
    Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = TextSubtle, modifier = Modifier.padding(start = 6.dp, top = 10.dp, bottom = 4.dp))
}

@Composable
private fun HistoryRow(
    vm: ChatViewModel,
    state: UiState,
    conv: Conversation,
    menuId: String?,
    setMenuId: (String?) -> Unit,
    editingId: String?,
    setEditingId: (String?) -> Unit,
    editValue: String,
    setEditValue: (String) -> Unit,
    setPendingDelete: (String?) -> Unit,
    onClose: () -> Unit,
) {
    val current = state.activeId == conv.id
    val category = categoryOf(conv)
    val tone = when (category) {
        "resume" -> Accent
        "interview" -> Color(0xFFD64545)
        "coach" -> Color(0xFF16855B)
        "job" -> Color(0xFF29465E)
        else -> Accent
    }
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (current) AccentSoft else Color.Transparent).padding(start = 10.dp, end = 2.dp, top = 8.dp, bottom = 8.dp),
    ) {
        if (editingId == conv.id) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BasicTextField(
                    value = editValue, onValueChange = { setEditValue(it.take(60)) }, singleLine = true,
                    textStyle = TextStyle(fontSize = 14.sp, color = Ink, fontWeight = FontWeight.SemiBold), cursorBrush = SolidColor(Accent),
                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(Color.White).border(1.dp, Accent, RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 6.dp),
                )
                IconButton(onClick = { if (editValue.isNotBlank()) vm.renameConversation(conv.id, editValue); setEditingId(null) }, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Default.Check, contentDescription = "保存名称", tint = Accent, modifier = Modifier.size(16.dp))
                }
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).clickable {
                    if (state.busy) vm.notify("正在生成回答，请先停止或等待完成") else { vm.selectConversation(conv.id); onClose() }
                }, verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).background(tone.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                        Icon(if (conv.pinned) Icons.Default.PushPin else agentIcon(conv.mode ?: conv.messages.lastOrNull { it.agentId != null }?.agentId), contentDescription = null, tint = tone, modifier = Modifier.size(14.dp))
                    }
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(conv.title.ifBlank { "新建对话" }, fontSize = 13.5.sp, fontWeight = if (current) FontWeight.SemiBold else FontWeight.Medium, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${conv.messages.count { it.role == "assistant" }} 条回复 · ${timeOf(conv.updatedAt)}", fontSize = 11.sp, color = TextSubtle, maxLines = 1)
                    }
                }
                Box {
                    IconButton(onClick = { setMenuId(if (menuId == conv.id) null else conv.id) }, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.Default.MoreHoriz, contentDescription = "会话操作", tint = TextMuted, modifier = Modifier.size(18.dp))
                    }
                    DropdownMenu(expanded = menuId == conv.id, onDismissRequest = { setMenuId(null) }) {
                        DropdownMenuItem(
                            text = { Row(verticalAlignment = Alignment.CenterVertically) { Icon(if (conv.pinned) Icons.Default.PushPin else Icons.Default.Pin, contentDescription = null, tint = TextMuted, modifier = Modifier.size(15.dp)); Spacer(Modifier.width(8.dp)); Text(if (conv.pinned) "取消置顶" else "置顶", fontSize = 14.sp, color = Ink) } },
                            onClick = { vm.togglePin(conv.id); setMenuId(null) },
                        )
                        DropdownMenuItem(
                            text = { Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Default.Edit, contentDescription = null, tint = TextMuted, modifier = Modifier.size(15.dp)); Spacer(Modifier.width(8.dp)); Text("重命名", fontSize = 14.sp, color = Ink) } },
                            onClick = { setMenuId(null); setEditValue(conv.title); setEditingId(conv.id) },
                        )
                        DropdownMenuItem(
                            text = { Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Default.Delete, contentDescription = null, tint = Color(0xFFD64545), modifier = Modifier.size(15.dp)); Spacer(Modifier.width(8.dp)); Text("删除", fontSize = 14.sp, color = Color(0xFFD64545)) } },
                            onClick = { setMenuId(null); setPendingDelete(conv.id) },
                        )
                    }
                }
            }
        }
    }
}
