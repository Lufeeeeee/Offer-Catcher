package com.offercatcher.app.agents

data class MdBlock(
    val type: String, // code / heading / hr / quote / list / table / paragraph
    val text: String = "",
    val lang: String = "",
    val level: Int = 1,
    val ordered: Boolean = false,
    val items: List<String> = emptyList(),
    val headers: List<String> = emptyList(),
    val align: List<String> = emptyList(),
    val rows: List<List<String>> = emptyList(),
)

data class InlineToken(val type: String, val text: String, val href: String? = null)

private val FENCE = Regex("^\\s*(```+|~~~+)\\s*([\\w+-]*)\\s*$")
private val HEADING = Regex("^\\s{0,3}(#{1,6})\\s+(.+?)\\s*#*\\s*$")
private val HR = Regex("^\\s{0,3}([-*_])(?:\\s*\\1){2,}\\s*$")
private val QUOTE = Regex("^\\s{0,3}>\\s?(.*)$")
private val UL = Regex("^\\s{0,3}[-*+]\\s+(.+)$")
private val OL = Regex("^\\s{0,3}(\\d+)[.)]\\s+(.+)$")
private val TABLE_SEP = Regex("^\\s*\\|?\\s*:?-{2,}:?\\s*(\\|\\s*:?-{2,}:?\\s*)*\\|?\\s*$")
private val INLINE = Regex("(`[^`\\n]+`)|(\\*\\*[^*\\n]+\\*\\*)|(__[^_\\n]+__)|(~~[^~\\n]+~~)|(\\*[^*\\n]+\\*)|(\\[[^\\]\\n]+\\]\\([^)\\s]+\\))")

private fun splitTableRow(line: String): List<String> {
    var text = line.trim()
    if (text.startsWith("|")) text = text.substring(1)
    if (text.endsWith("|")) text = text.dropLast(1)
    val cells = mutableListOf<String>()
    val current = StringBuilder()
    var inCode = false
    for (ch in text) {
        if (ch == '`') inCode = !inCode
        if (ch == '|' && !inCode) {
            cells.add(current.toString().trim())
            current.setLength(0)
            continue
        }
        current.append(ch)
    }
    cells.add(current.toString().trim())
    return cells
}

private fun tableAlignments(separator: String): List<String> = splitTableRow(separator).map { cell ->
    val left = cell.startsWith(":")
    val right = cell.endsWith(":")
    when {
        left && right -> "center"
        right -> "right"
        else -> "left"
    }
}

private fun isTableStart(lines: List<String>, i: Int): Boolean =
    lines[i].contains("|") && i + 1 < lines.size && TABLE_SEP.matches(lines[i + 1])

fun parseBlocks(source: String): List<MdBlock> {
    val lines = source.replace("\r\n", "\n").replace('\r', '\n').split('\n')
    val blocks = mutableListOf<MdBlock>()
    var i = 0
    while (i < lines.size) {
        val line = lines[i]
        if (line.isBlank()) { i++; continue }
        val fence = FENCE.matchEntire(line)
        if (fence != null) {
            val marker = fence.groupValues[1][0]
            val lang = fence.groupValues[2]
            val body = mutableListOf<String>()
            i++
            val close = Regex("^\\s*" + (if (marker == '`') "```+" else "~~~+") + "\\s*$")
            while (i < lines.size && !close.matches(lines[i])) {
                body.add(lines[i])
                i++
            }
            if (i < lines.size) i++ else if (body.isNotEmpty() && body.last() == "") body.removeAt(body.size - 1)
            blocks.add(MdBlock(type = "code", text = body.joinToString("\n"), lang = lang))
            continue
        }
        val heading = HEADING.matchEntire(line)
        if (heading != null) {
            blocks.add(MdBlock(type = "heading", level = heading.groupValues[1].length, text = heading.groupValues[2]))
            i++
            continue
        }
        if (HR.matches(line)) { blocks.add(MdBlock(type = "hr")); i++; continue }
        if (QUOTE.matches(line)) {
            val body = mutableListOf<String>()
            while (i < lines.size && QUOTE.matches(lines[i])) {
                body.add(QUOTE.matchEntire(lines[i])!!.groupValues[1])
                i++
            }
            blocks.add(MdBlock(type = "quote", text = body.joinToString("\n")))
            continue
        }
        if (UL.matches(line) || OL.matches(line)) {
            val ordered = OL.matches(line)
            val items = mutableListOf<String>()
            while (i < lines.size) {
                val m = if (ordered) OL.matchEntire(lines[i]) else UL.matchEntire(lines[i])
                if (m == null) {
                    if (lines[i].isNotBlank() && items.isNotEmpty() && Regex("^\\s{2,}").containsMatchIn(lines[i])) {
                        items[items.size - 1] = items.last() + "\n" + lines[i].trim()
                        i++
                        continue
                    }
                    break
                }
                items.add(if (ordered) m.groupValues[2] else m.groupValues[1])
                i++
            }
            blocks.add(MdBlock(type = "list", ordered = ordered, items = items))
            continue
        }
        if (isTableStart(lines, i)) {
            val headers = splitTableRow(line)
            val align = tableAlignments(lines[i + 1])
            val rows = mutableListOf<List<String>>()
            i += 2
            while (i < lines.size && lines[i].isNotBlank() && lines[i].contains("|")) {
                val cells = splitTableRow(lines[i]).toMutableList()
                while (cells.size < headers.size) cells.add("")
                rows.add(cells.take(headers.size))
                i++
            }
            blocks.add(MdBlock(type = "table", headers = headers, align = align, rows = rows))
            continue
        }
        val paragraph = mutableListOf<String>()
        while (i < lines.size && lines[i].isNotBlank() && FENCE.matchEntire(lines[i]) == null && HEADING.matchEntire(lines[i]) == null
            && !HR.matches(lines[i]) && !QUOTE.matches(lines[i]) && !UL.matches(lines[i]) && !OL.matches(lines[i]) && !isTableStart(lines, i)
        ) {
            paragraph.add(lines[i])
            i++
        }
        if (paragraph.isNotEmpty()) blocks.add(MdBlock(type = "paragraph", text = paragraph.joinToString("\n")))
        else i++
    }
    return blocks
}

private fun safeHref(url: String): String? = if (Regex("^(https?://|mailto:)", RegexOption.IGNORE_CASE).containsMatchIn(url)) url else null

fun parseInline(text: String): List<InlineToken> {
    val tokens = mutableListOf<InlineToken>()
    var last = 0
    for (match in INLINE.findAll(text)) {
        val index = match.range.first
        if (index > last) tokens.add(InlineToken("text", text.substring(last, index)))
        val raw = match.value
        val g = match.groupValues
        when {
            g[1].isNotEmpty() -> tokens.add(InlineToken("code", raw.substring(1, raw.length - 1)))
            g[2].isNotEmpty() || g[3].isNotEmpty() -> tokens.add(InlineToken("strong", raw.substring(2, raw.length - 2)))
            g[4].isNotEmpty() -> tokens.add(InlineToken("del", raw.substring(2, raw.length - 2)))
            g[5].isNotEmpty() -> tokens.add(InlineToken("em", raw.substring(1, raw.length - 1)))
            g[6].isNotEmpty() -> {
                val link = Regex("^\\[([^\\]]+)\\]\\(([^)\\s]+)\\)$").matchEntire(raw)
                val href = link?.let { safeHref(it.groupValues[2]) }
                if (link != null && href != null) tokens.add(InlineToken("link", link.groupValues[1], href))
                else tokens.add(InlineToken("text", raw))
            }
        }
        last = index + raw.length
    }
    if (last < text.length) tokens.add(InlineToken("text", text.substring(last)))
    return tokens
}

fun isMarkdown(text: String): Boolean =
    Regex("```|^#{1,6}\\s|\\n[-*+]\\s|\\n\\d+[.)]\\s|^\\s*\\||\\*\\*[^*\\n]+\\*\\*|`[^`\\n]+`|^\\s*>\\s|^[-*_]{3,}\\s*$", RegexOption.MULTILINE).containsMatchIn(text)
