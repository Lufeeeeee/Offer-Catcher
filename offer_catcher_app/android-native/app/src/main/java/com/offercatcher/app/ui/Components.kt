package com.offercatcher.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.BusinessCenter
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.offercatcher.app.agents.MdBlock
import com.offercatcher.app.agents.parseBlocks
import com.offercatcher.app.agents.parseInline
import com.offercatcher.app.agents.Registry
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.CodeBg
import com.offercatcher.app.ui.theme.CodeText
import com.offercatcher.app.ui.theme.Coach
import com.offercatcher.app.ui.theme.CoachSoft
import com.offercatcher.app.ui.theme.Danger
import com.offercatcher.app.ui.theme.DangerSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.JobSoft
import com.offercatcher.app.ui.theme.JobTone
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle

fun agentIcon(agentId: String?): ImageVector = when (agentId) {
    "resume" -> Icons.Default.Description
    "interviewer" -> Icons.Default.BusinessCenter
    "coach" -> Icons.Default.Assessment
    "job" -> Icons.Default.Flag
    "qa" -> Icons.Default.ChatBubbleOutline
    "basic" -> Icons.Default.AutoAwesome
    else -> Icons.Default.SmartToy
}

fun agentTone(agentId: String?): Pair<Color, Color> = when (agentId) {
    "resume" -> AccentSoft to Accent
    "interviewer" -> DangerSoft to Danger
    "coach" -> CoachSoft to Coach
    "job" -> JobSoft to JobTone
    "qa" -> AccentSoft to Accent
    else -> Surface2 to TextMuted
}

@Composable
fun AgentAvatar(agentId: String?, size: Int = 30, modifier: Modifier = Modifier) {
    val (bg, fg) = agentTone(agentId)
    Box(
        modifier = modifier.size(size.dp).clip(RoundedCornerShape(10.dp)).background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Icon(agentIcon(agentId), contentDescription = null, tint = fg, modifier = Modifier.size((size * 0.56f).dp))
    }
}

@Composable
fun UserAvatar(size: Int = 30, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier.size(size.dp).clip(CircleShape).background(AccentSoft),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Default.Person, contentDescription = null, tint = Accent, modifier = Modifier.size((size * 0.6f).dp))
    }
}

@Composable
fun CopyButton(text: String, label: String = "复制") {
    val clipboard = LocalClipboardManager.current
    var copied by remember(text) { mutableStateOf(false) }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable {
            clipboard.setText(AnnotatedString(text))
            copied = true
        }.padding(horizontal = 6.dp, vertical = 4.dp),
    ) {
        Icon(if (copied) Icons.Default.Check else Icons.Default.ContentCopy, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(13.dp))
        Spacer(Modifier.width(4.dp))
        Text(if (copied) "已复制" else label, fontSize = 12.sp, color = TextSubtle)
    }
}

@Composable
fun SoftChip(text: String, bg: Color = Surface2, fg: Color = TextMuted, modifier: Modifier = Modifier) {
    Text(
        text = text,
        color = fg,
        fontSize = 11.sp,
        fontWeight = FontWeight.Medium,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier.clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 9.dp, vertical = 4.dp),
    )
}

@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, enabled: Boolean = true, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (enabled) Ink else Color(0xFFB8BDCB),
        modifier = modifier,
    ) {
        Box(
            modifier = Modifier.clickable(enabled = enabled, onClick = onClick).padding(horizontal = 16.dp, vertical = 11.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(text, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
fun GhostButton(text: String, onClick: () -> Unit, enabled: Boolean = true, modifier: Modifier = Modifier, tint: Color = Ink) {
    Surface(shape = RoundedCornerShape(12.dp), color = Color.White, border = androidx.compose.foundation.BorderStroke(1.dp, Line), modifier = modifier) {
        Box(
            modifier = Modifier.clickable(enabled = enabled, onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(text, color = if (enabled) tint else TextSubtle, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
fun SectionCard(title: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier = modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(16.dp)).padding(14.dp),
    ) {
        if (title != null) {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink)
            Spacer(Modifier.height(8.dp))
        }
        content()
    }
}

@Composable
fun EmptyHint(text: String, modifier: Modifier = Modifier) {
    Text(text, color = TextSubtle, fontSize = 13.sp, lineHeight = 20.sp, modifier = modifier.padding(vertical = 8.dp))
}

// ---------- Markdown 渲染 ----------
@Composable
fun InlineMarkdown(text: String, baseColor: Color = Ink, baseSize: Int = 15) {
    val tokens = remember(text) { parseInline(text) }
    val annotated = buildAnnotatedString {
        for (t in tokens) {
            when (t.type) {
                "code" -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = Surface2, color = Accent, fontSize = (baseSize - 2).sp)) { append(t.text) }
                "strong" -> withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(t.text) }
                "em" -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(t.text) }
                "del" -> withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) { append(t.text) }
                "link" -> withStyle(SpanStyle(color = Accent, textDecoration = TextDecoration.Underline)) { append(t.text) }
                else -> append(t.text)
            }
        }
    }
    Text(annotated, color = baseColor, fontSize = baseSize.sp, lineHeight = (baseSize + 8).sp)
}

@Composable
fun MarkdownView(text: String, modifier: Modifier = Modifier, baseSize: Int = 15) {
    val blocks = remember(text) { parseBlocks(text) }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        blocks.forEach { block -> MarkdownBlock(block, baseSize) }
    }
}

@Composable
private fun MarkdownBlock(block: MdBlock, baseSize: Int) {
    when (block.type) {
        "code" -> CodeBlock(block.lang, block.text)
        "heading" -> {
            val size = when (block.level) { 1 -> baseSize + 6; 2 -> baseSize + 4; 3 -> baseSize + 2; else -> baseSize + 1 }
            InlineMarkdown(block.text, baseSize = size)
            Spacer(Modifier.height(0.dp))
        }
        "hr" -> Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
        "quote" -> Row(Modifier.fillMaxWidth()) {
            Box(Modifier.width(3.dp).height(20.dp).background(Accent).clip(RoundedCornerShape(2.dp)))
            Spacer(Modifier.width(10.dp))
            InlineMarkdown(block.text, baseColor = TextMuted, baseSize = baseSize - 1)
        }
        "list" -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            block.items.forEachIndexed { index, item ->
                Row(Modifier.fillMaxWidth()) {
                    Text(
                        if (block.ordered) "${index + 1}." else "•",
                        color = TextMuted,
                        fontSize = baseSize.sp,
                        fontWeight = if (block.ordered) FontWeight.Medium else FontWeight.Bold,
                        modifier = Modifier.width(22.dp).padding(top = 0.dp),
                    )
                    Column(Modifier.weight(1f)) {
                        item.split("\n").forEach { line -> InlineMarkdown(line, baseSize = baseSize) }
                    }
                }
            }
        }
        "table" -> MarkdownTable(block, baseSize)
        else -> InlineMarkdown(block.text, baseSize = baseSize)
    }
}

@Composable
private fun MarkdownTable(block: MdBlock, baseSize: Int) {
    val scroll = rememberScrollState()
    val columnCount = block.headers.size.coerceAtLeast(1)
    val colWidth = if (columnCount <= 2) 150.dp else if (columnCount == 3) 120.dp else 104.dp
    Column(
        modifier = Modifier.horizontalScroll(scroll).clip(RoundedCornerShape(10.dp)).border(1.dp, Line, RoundedCornerShape(10.dp)),
    ) {
        Row(Modifier.background(Surface2)) {
            block.headers.forEachIndexed { i, cell ->
                Box(Modifier.width(colWidth).padding(horizontal = 10.dp, vertical = 8.dp)) {
                    InlineMarkdown(cell, baseSize = baseSize - 3)
                }
            }
        }
        block.rows.forEachIndexed { r, row ->
            Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
            Row(Modifier.background(if (r % 2 == 0) Color.White else Color(0xFFFAFBFD))) {
                for (i in 0 until columnCount) {
                    Box(Modifier.width(colWidth).padding(horizontal = 10.dp, vertical = 8.dp)) {
                        InlineMarkdown(row.getOrElse(i) { "" }, baseSize = baseSize - 3)
                    }
                }
            }
        }
    }
}

@Composable
private fun CodeBlock(lang: String, text: String) {
    Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CodeBg)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(lang.ifBlank { "code" }, color = Color(0xFF9AA3B5), fontSize = 11.sp, fontFamily = FontFamily.Monospace, modifier = Modifier.weight(1f))
            val clipboard = LocalClipboardManager.current
            var copied by remember(text) { mutableStateOf(false) }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable {
                    clipboard.setText(AnnotatedString(text))
                    copied = true
                }.padding(horizontal = 6.dp, vertical = 4.dp),
            ) {
                Icon(if (copied) Icons.Default.Check else Icons.Default.ContentCopy, contentDescription = null, tint = Color(0xFFB7C0D3), modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(4.dp))
                Text(if (copied) "已复制" else "复制", color = Color(0xFFB7C0D3), fontSize = 11.sp)
            }
        }
        val hScroll = rememberScrollState()
        Text(
            text = text,
            color = CodeText,
            fontSize = 12.5.sp,
            lineHeight = 19.sp,
            fontFamily = FontFamily.Monospace,
            modifier = Modifier.horizontalScroll(hScroll).padding(start = 12.dp, end = 12.dp, top = 2.dp, bottom = 12.dp),
        )
    }
}

@Composable
fun PillButton(text: String, active: Boolean = false, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(50),
        color = if (active) Accent else Surface2,
        modifier = modifier,
    ) {
        Box(Modifier.clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 6.dp)) {
            Text(text, color = if (active) Color.White else TextMuted, fontSize = 12.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
        }
    }
}

@Composable
fun AgentLabel(agentId: String?) {
    Text(
        Registry.displayName(agentId),
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        color = TextSubtle,
        style = TextStyle(lineHeight = 16.sp),
    )
}

@Suppress("unused")
val PagePadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)

@Suppress("unused")
val CardShape = RoundedCornerShape(16.dp)

@Suppress("unused")
val PaperColor = Paper
