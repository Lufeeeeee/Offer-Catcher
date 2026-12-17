package com.offercatcher.app.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.data.TemplateDto
import com.offercatcher.app.data.TemplateLibrary
import com.offercatcher.app.data.UiState
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.AccentSoft
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Paper
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.rendering.ImageType
import com.tom_roush.pdfbox.rendering.PDFRenderer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore

/** 本地 PDF 首屏渲染缓存与并发控制（对应网页 pdf.js 预览）。 */
object TemplatePreviewRenderer {
    private val bitmapCache = ConcurrentHashMap<String, Bitmap>()
    private val semaphore = Semaphore(3)

    // 缩略图与大图分开缓存：缩略图只需小尺寸，大图必须按高分辨率重新渲染，避免把缩略图放大导致模糊。
    private fun bucket(targetWidthPx: Int): String = if (targetWidthPx >= 420) "hi" else "lo"

    fun cacheKey(id: String, targetWidthPx: Int): String = "$id@${bucket(targetWidthPx)}"

    fun cached(id: String, targetWidthPx: Int): Bitmap? = bitmapCache[cacheKey(id, targetWidthPx)]

    /** 用 PDFBox-Android 渲染模板第一页 PDF 为 Bitmap；大图至少按 1200px 宽渲染（上限 1600px），保证手机高清屏也清晰。 */
    fun render(pdfBytes: ByteArray, id: String, targetWidthPx: Int): Bitmap? {
        val hi = bucket(targetWidthPx) == "hi"
        val key = cacheKey(id, targetWidthPx)
        val renderWidth = if (hi) targetWidthPx.coerceIn(1200, 1600) else targetWidthPx.coerceIn(240, 600)
        bitmapCache[key]?.let { return it }
        semaphore.acquire()
        try {
            bitmapCache[key]?.let { return it }
            PDDocument.load(pdfBytes).use { doc ->
                if (doc.numberOfPages <= 0) return null
                val page = doc.getPage(0)
                val box = page.mediaBox
                val pageWidthPt = (box.upperRightX - box.lowerLeftX).takeIf { it > 0f } ?: 595f
                val scale = (renderWidth / pageWidthPt).coerceIn(0.2f, 6f)
                val renderer = PDFRenderer(doc)
                renderer.setSubsamplingAllowed(false)
                val bitmap = renderer.renderImage(0, scale, ImageType.RGB)
                val argb = if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, false)
                bitmapCache[key] = argb
                return argb
            }
        } catch (t: Throwable) {
            return null
        } finally {
            semaphore.release()
        }
    }

    fun clear() = bitmapCache.clear()
}

/**
 * 模板第一页预览：优先使用本地渲染的 PDF 首屏，加载中显示占位，失败回退到色块示意。
 */
@Composable
fun TemplatePreviewImage(vm: ChatViewModel, template: TemplateDto, width: Dp, modifier: Modifier = Modifier) {
    // 按屏幕密度换算物理像素；大图/高清屏最高按 1600px 渲染，确保文字边缘清晰。
    val density = androidx.compose.ui.platform.LocalDensity.current
    val targetPx = with(density) { width.roundToPx() }.coerceIn(120, 1600)
    val pageW = template.pageW.takeIf { it > 0 } ?: 794
    val pageH = template.pageH.takeIf { it > 0 } ?: 1123
    val ratio = (pageW.toFloat() / pageH.toFloat()).coerceIn(0.5f, 1f)
    val cacheKey = TemplatePreviewRenderer.cacheKey(template.id, targetPx)
    val bitmap by produceState<ImageBitmap?>(initialValue = TemplatePreviewRenderer.cached(template.id, targetPx)?.asImageBitmap(), cacheKey) {
        if (value != null) return@produceState
        val cached = TemplatePreviewRenderer.cached(template.id, targetPx)
        if (cached != null) { value = cached.asImageBitmap(); return@produceState }
        val bytes = vm.templatePdf(template)
        if (bytes != null) {
            val bmp = withContext(Dispatchers.IO) { TemplatePreviewRenderer.render(bytes, template.id, targetPx) }
            if (bmp != null) value = bmp.asImageBitmap()
        }
    }
    val color = runCatching { Color(android.graphics.Color.parseColor(template.color)) }.getOrDefault(Accent)
    Box(
        modifier = modifier.width(width).aspectRatio(ratio).clip(RoundedCornerShape(8.dp)).background(Color.White).border(1.dp, Line, RoundedCornerShape(8.dp)),
        contentAlignment = Alignment.Center,
    ) {
        val img = bitmap
        if (img != null) {
            Image(bitmap = img, contentDescription = "${template.name} 模板预览", contentScale = ContentScale.Fit, filterQuality = androidx.compose.ui.graphics.FilterQuality.High, modifier = Modifier.fillMaxSize())
        } else {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.size(34.dp).clip(RoundedCornerShape(8.dp)).background(color.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Default.Visibility, contentDescription = null, tint = color, modifier = Modifier.size(16.dp))
                }
                Text("正在加载预览…", fontSize = 10.sp, color = TextSubtle)
                Text(template.name.ifBlank { template.id }, fontSize = 11.sp, color = TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 6.dp))
            }
        }
    }
}

private val COLOR_ORDER = listOf("全部", "商务蓝", "活力红", "清新绿", "优雅紫", "暖阳金", "曜石黑", "高级灰", "大地棕", "珍珠白", "莫兰迪")
private val DENSITIES = listOf("全部", "简约", "经典", "专业")

@Composable
private fun FilterChipRow(label: String, options: List<String>, selected: String, onSelect: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, fontSize = 11.sp, color = TextSubtle, modifier = Modifier.width(30.dp))
        options.forEach { name ->
            PillButton(name, active = selected == name, onClick = { onSelect(name) })
        }
    }
}

/** 模板大图预览 + 单模板下载对话框（对应网页 TemplateBrowserModal 的大图区）。 */
@Composable
fun TemplatePreviewDialog(vm: ChatViewModel, state: UiState, template: TemplateDto, onDismiss: () -> Unit) {
    val dl = state.download
    val name = template.fileName.ifBlank { TemplateLibrary.fileName(template.id) }
    val downloading = dl.active == name
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier.fillMaxWidth(0.94f).clip(RoundedCornerShape(18.dp)).background(Color.White).padding(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(template.name.ifBlank { template.id }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${template.colorFamily.ifBlank { "通用" }}${if (template.density.isNotBlank()) " · ${template.density}" else ""} · 编号 ${template.catalogNo.takeIf { it > 0 } ?: template.id}", fontSize = 11.sp, color = TextSubtle)
                }
                IconButton(onClick = onDismiss) { Icon(Icons.Default.Close, contentDescription = "关闭预览", tint = TextMuted) }
            }
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth().heightIn(max = 460.dp).clip(RoundedCornerShape(12.dp)).background(Paper).verticalScroll(rememberScrollState()).padding(10.dp), contentAlignment = Alignment.TopCenter) {
                TemplatePreviewImage(vm, template, width = 340.dp)
            }
            Spacer(Modifier.height(8.dp))
            Text("预览为模板原版第一页。下载后请在 Word / WPS 中填写自己的真实信息；把 9 项内容发给我，我可以帮你优化文字。", fontSize = 11.sp, color = TextSubtle, lineHeight = 16.sp)
            if (dl.message != null && (downloading || dl.error)) {
                Spacer(Modifier.height(4.dp))
                Text(dl.message ?: "", fontSize = 12.sp, color = if (dl.error) com.offercatcher.app.ui.theme.Danger else TextMuted)
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                GhostButton("关闭", onClick = onDismiss)
                Spacer(Modifier.weight(1f))
                PrimaryButton(
                    text = if (downloading) "下载中 ${dl.progress}%" else "下载此模板",
                    enabled = dl.active == null,
                    onClick = { vm.downloadTemplate(template) },
                )
            }
        }
    }
}

/** 模板库浏览对话框：搜索 + 色系/版式筛选 + 缩略图网格 + 点击查看大图并下载。 */
@Composable
fun TemplateBrowserDialog(vm: ChatViewModel, state: UiState, initialId: String? = null, onDismiss: () -> Unit) {
    val all = state.templates
    var query by remember { mutableStateOf("") }
    var color by remember { mutableStateOf("全部") }
    var density by remember { mutableStateOf("全部") }
    var previewId by remember { mutableStateOf(initialId ?: all.firstOrNull()?.id) }
    val colors = remember(all) {
        val present = all.map { it.colorFamily }.filter { it.isNotBlank() }.toSet()
        COLOR_ORDER.filter { it == "全部" || it in present } + present.filter { it !in COLOR_ORDER }
    }
    val filtered = remember(all, query, color, density) {
        val q = query.trim().lowercase()
        all.filter { t ->
            (color == "全部" || t.colorFamily == color) && (density == "全部" || t.density == density) &&
                (q.isEmpty() || listOf(t.name, t.id, t.originalName, t.colorFamily, t.density).joinToString(" ").lowercase().contains(q))
        }
    }
    val selected = all.firstOrNull { it.id == previewId } ?: filtered.firstOrNull() ?: all.firstOrNull()
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxWidth(0.96f).heightIn(max = 680.dp).clip(RoundedCornerShape(18.dp)).background(Color.White).padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("简历模板库", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    Text("共 ${all.size} 款 Word 模板 · 点击模板放大预览，挑选喜欢的版式后单独下载", fontSize = 11.sp, color = TextSubtle)
                }
                IconButton(onClick = onDismiss) { Icon(Icons.Default.Close, contentDescription = "关闭模板库", tint = TextMuted) }
            }
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Paper).border(1.dp, Line, RoundedCornerShape(12.dp)).padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Default.Search, contentDescription = null, tint = TextSubtle, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(6.dp))
                Box(Modifier.weight(1f)) {
                    if (query.isEmpty()) Text("搜索模板名称、色系或编号", fontSize = 13.sp, color = TextSubtle)
                    BasicTextField(query, { query = it }, singleLine = true, textStyle = TextStyle(fontSize = 13.sp, color = Ink), cursorBrush = SolidColor(Accent), modifier = Modifier.fillMaxWidth())
                }
                if (query.isNotEmpty()) Icon(Icons.Default.Close, contentDescription = "清除搜索", tint = TextSubtle, modifier = Modifier.size(15.dp).clickable { query = "" })
            }
            Spacer(Modifier.height(6.dp))
            FilterChipRow("色系", colors, color) { color = it }
            Spacer(Modifier.height(4.dp))
            FilterChipRow("版式", DENSITIES, density) { density = it }
            Spacer(Modifier.height(8.dp))
            // 大图预览条
            if (selected != null) {
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Paper).padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TemplatePreviewImage(vm, selected, width = 110.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(selected.name.ifBlank { selected.id }, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${selected.colorFamily.ifBlank { "通用" }}${if (selected.density.isNotBlank()) " · ${selected.density}" else ""} · 编号 ${selected.catalogNo.takeIf { it > 0 } ?: selected.id}", fontSize = 11.sp, color = TextSubtle, maxLines = 2)
                        val dl = state.download
                        val name = selected.fileName.ifBlank { TemplateLibrary.fileName(selected.id) }
                        val downloading = dl.active == name
                        PrimaryButton(
                            text = if (downloading) "下载中 ${dl.progress}%" else "下载此模板",
                            enabled = dl.active == null,
                            onClick = { vm.downloadTemplate(selected) },
                        )
                        if (dl.message != null && (downloading || dl.error)) Text(dl.message ?: "", fontSize = 11.sp, color = if (dl.error) com.offercatcher.app.ui.theme.Danger else TextMuted, maxLines = 2)
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
            if (filtered.isEmpty()) {
                Text("没有符合筛选条件的模板，换个关键词或清空筛选试试。", fontSize = 13.sp, color = TextMuted, modifier = Modifier.padding(vertical = 20.dp))
            } else {
                LazyVerticalGrid(columns = GridCells.Fixed(3), modifier = Modifier.fillMaxWidth().weight(1f, fill = false), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(filtered, key = { it.id }) { t ->
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                .background(if (selected?.id == t.id) AccentSoft else Color.Transparent)
                                .border(1.dp, if (selected?.id == t.id) Accent else Color.Transparent, RoundedCornerShape(10.dp))
                                .clickable { previewId = t.id }.padding(4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            TemplatePreviewImage(vm, t, width = 96.dp)
                            Spacer(Modifier.height(4.dp))
                            Text(t.name.ifBlank { t.id }, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${t.colorFamily.ifBlank { "通用" }}${if (t.density.isNotBlank()) " · ${t.density}" else ""}", fontSize = 10.sp, color = TextSubtle, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}
