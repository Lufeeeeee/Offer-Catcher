// 纯读取：调用方决定把结果绑定到哪个工作台任务或面试会话。
import { parseResume } from './resumeParse.js'

const PDF_NAME = /\.pdf$/i
const DOCX_NAME = /\.docx$/i
const DOC_NAME = /\.doc$/i
const TEXT_NAME = /\.(txt|md|markdown)$/i
const PDF_MIME = 'application/pdf'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const TEXT_MIMES = new Set(['text/plain', 'text/markdown'])

export const RESUME_ACCEPT = '.pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.txt,text/plain,.md,text/markdown'

const isPdf = (file) => PDF_NAME.test(file.name || '') || file.type === PDF_MIME
const isDocx = (file) => DOCX_NAME.test(file.name || '') || file.type === DOCX_MIME
const isText = (file) => TEXT_NAME.test(file.name || '') || TEXT_MIMES.has(file.type)

export function isSupportedResumeFile(file) {
  return !!file && (isPdf(file) || isDocx(file) || isText(file))
}

function decodeXmlEntities(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (match, hex, dec, named) => {
    if (hex) {
      try { return String.fromCodePoint(parseInt(hex, 16)) } catch { return match }
    }
    if (dec) {
      try { return String.fromCodePoint(parseInt(dec, 10)) } catch { return match }
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[named.toLowerCase()] ?? match
  })
}

// 从 WordprocessingML 提取正文：保留段落、换行、制表符与表格分隔，忽略修订删除和域代码。
export function docxXmlToText(xml) {
  const marked = xml
    .replace(/<w:(?:instrText|delText)\b[^>]*>[\s\S]*?<\/w:(?:instrText|delText)>/g, '')
    .replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/g, '')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<[^>]+>/g, '')
  return decodeXmlEntities(marked)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function extractDocxText(file) {
  const { readZip } = await import('./zip.js')
  let zip
  try {
    zip = await readZip(await file.arrayBuffer())
  } catch {
    throw new Error('文件损坏或不是有效的 Word(.docx) 文档，请换一份可打开的文件。')
  }
  const xmlBytes = await zip.get('word/document.xml')
  if (!xmlBytes) throw new Error('不是有效的 Word(.docx) 文档（缺少正文）。')
  return docxXmlToText(new TextDecoder('utf-8').decode(xmlBytes))
}

function decodeTextBytes(bytes) {
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { /* 继续尝试常见中文编码 */ }
  try { return new TextDecoder('gb18030').decode(bytes) } catch { return new TextDecoder().decode(bytes) }
}

export async function readResumeFile(file, onPage) {
  if (!file) throw new Error('请选择简历文件。')
  let text
  if (isPdf(file)) {
    const { extractPdfText } = await import('./pdf')
    try { text = await extractPdfText(file, onPage) } catch (err) {
      if (err?.name === 'InvalidPDFException') throw new Error('文件损坏或不是有效 PDF，请换一份可打开的 PDF。')
      if (err?.name === 'PasswordException') throw new Error('这份 PDF 需要密码，请改用无密码的副本，或在面试准备页粘贴文本。')
      throw err
    }
    if (!text.trim()) throw new Error('没有读取到文字。请换用文字版 PDF，或在面试准备页粘贴简历。')
  } else if (isDocx(file)) {
    text = await extractDocxText(file)
    if (!text.trim()) throw new Error('没有读取到文字。请确认 Word 文档中包含可复制的简历文字。')
  } else if (isText(file)) {
    text = decodeTextBytes(new Uint8Array(await file.arrayBuffer()))
    if (!text.trim()) throw new Error('文件内容为空，请换一份简历。')
  } else if (DOC_NAME.test(file.name || '')) {
    throw new Error('暂不支持旧版 .doc 文件，请在 Word 中另存为 .docx 后重新上传。')
  } else {
    throw new Error('仅支持 PDF、Word(.docx)、TXT、Markdown 文件，请重新选择。')
  }
  return parseResume(text)
}
