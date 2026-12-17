package com.offercatcher.app.util

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.offercatcher.app.data.Attachment
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.util.zip.ZipInputStream

object AttachmentReader {
    private const val MAX_CHARS = 20000

    suspend fun read(context: Context, uri: Uri): Result<Attachment> = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            var name = "附件"
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) name = c.getString(0) ?: name
            }
            val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: error("无法读取文件")
            if (bytes.size > 20 * 1024 * 1024) error("附件过大（超过 20MB）")
            val lower = name.lowercase()
            val text = when {
                lower.endsWith(".pdf") -> readPdf(context, bytes)
                lower.endsWith(".docx") -> readDocx(bytes)
                lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".csv") || lower.endsWith(".json") -> String(bytes, Charsets.UTF_8)
                else -> String(bytes, Charsets.UTF_8).takeIf { it.all { ch -> ch == '\n' || ch == '\r' || ch == '\t' || ch.code >= 32 } } ?: error("不支持的文件格式，请选择 PDF、Word(.docx)、TXT 或 Markdown")
            }
            val clean = text.replace(Regex("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]"), "").trim()
            if (clean.isEmpty()) error("未能从附件中提取到文字（扫描版 PDF 暂不支持）")
            Attachment(name = name, text = clean.take(MAX_CHARS), size = bytes.size.toLong())
        }
    }

    private fun readPdf(context: Context, bytes: ByteArray): String {
        runCatching { PDFBoxResourceLoader.init(context.applicationContext) }
        PDDocument.load(bytes).use { doc ->
            return PDFTextStripper().getText(doc)
        }
    }

    private fun readDocx(bytes: ByteArray): String {
        val sb = StringBuilder()
        ZipInputStream(ByteArrayInputStream(bytes)).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                if (entry.name == "word/document.xml") {
                    val xml = zip.readBytes().toString(Charsets.UTF_8)
                    val withBreaks = xml.replace(Regex("</w:p>"), "\n").replace(Regex("<w:tab[^>]*/>"), "\t").replace(Regex("<w:br[^>]*/>"), "\n")
                    val text = withBreaks.replace(Regex("<[^>]+>"), "")
                    sb.append(unescapeXml(text))
                    break
                }
                entry = zip.nextEntry
            }
        }
        return sb.toString()
    }

    private fun unescapeXml(s: String): String = s
        .replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}
