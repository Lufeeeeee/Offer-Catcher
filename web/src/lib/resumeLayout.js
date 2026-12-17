import { isNative } from './native.js'

const RENDER_ROUTE = '/api/render-resume'
const MAX_ENCODED_FILE = 16 * 1024 * 1024
const fields = ['name', 'age', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw', 'phone', 'email']
const errors = {
  400: '简历内容不符合排版要求，请返回检查后重试。',
  403: '排版服务仅接受当前网站的请求。',
  404: '这个网站没有启用同源预览。仍可在本机导出 Word。',
  413: '简历内容或图片过大，请缩小后重试。',
  429: '排版服务正在处理其他任务，请稍后重试。',
  503: '排版服务尚未启用，或服务器未安装文档渲染器。',
  504: '排版转换超时，请重试或继续使用本机内容预览。',
}

export const canRequestResumeLayout = () => typeof window !== 'undefined' && window.isSecureContext === true && !isNative()

function decodeFile(value, signature) {
  if (typeof value !== 'string' || !value || value.length > MAX_ENCODED_FILE) throw new Error('排版服务返回的文件无效或过大。')
  let raw
  try { raw = atob(value) } catch { throw new Error('排版服务返回的文件无法读取。') }
  const data = new Uint8Array(raw.length)
  for (let index = 0; index < data.length; index += 1) data[index] = raw.charCodeAt(index)
  if (!signature.every((byte, index) => data[index] === byte)) throw new Error('排版服务没有返回有效的 Word 和 PDF 文件。')
  return data
}

export function readResumeLayout(packet) {
  if (!['Word', 'LibreOffice'].includes(packet?.renderer)) throw new Error('排版服务没有返回可识别的渲染结果。')
  return {
    docx: decodeFile(packet.docx, [0x50, 0x4b, 0x03, 0x04]),
    pdf: decodeFile(packet.pdf, [0x25, 0x50, 0x44, 0x46, 0x2d]),
    renderer: packet.renderer,
  }
}

export async function requestResumeLayout(templateId, info, { signal, fetcher = fetch } = {}) {
  if (info?.photoData) throw new Error('含照片的简历只能在本机预览和导出。')
  if (!canRequestResumeLayout()) throw new Error('同源预览需在支持排版服务的 HTTPS 或本机网页中使用。')
  const input = Object.fromEntries(fields.flatMap((key) => typeof info?.[key] === 'string' ? [[key, info[key]]] : []))
  let response
  try {
    response = await fetcher(RENDER_ROUTE, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ templateId, info: input }), signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('无法连接本网站的排版服务。仍可在本机查看内容并导出 Word。')
  }
  if (!response.ok) throw new Error(errors[response.status] || '排版服务暂时不可用，请稍后重试。')
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error(errors[404])
  return readResumeLayout(await response.json())
}

export function currentResumeLayout(layout, templateId, info) {
  return layout && layout.templateId === templateId && layout.info === info ? layout : null
}
