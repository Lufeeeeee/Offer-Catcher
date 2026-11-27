// 简历 Agent 后端接口；仅网络或代理故障由调用方回退到浏览器实现。
// 原生 App（Capacitor）内无服务器：全部接口直接走端侧实现 localApi。
import { isNative } from './native.js'
import * as local from './localApi.js'

export class ApiError extends Error {
  constructor(message, status, code, structured) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.structured = structured
  }
}

async function request(path, options) {
  const res = await fetch(path, options)
  if (!res.ok) {
    let message = `API ${res.status}`
    let code = 'HTTP_ERROR'
    let structured = false
    try {
      const body = await res.json()
      if (typeof body.error === 'string') {
        message = body.error
        structured = true
      }
      if (typeof body.code === 'string') code = body.code
    } catch {}
    throw new ApiError(message, res.status, code, structured)
  }
  return res
}

export async function getHealth() {
  return (await request('/api/health')).json()
}

export async function listTemplates() {
  if (isNative()) return local.listTemplates()
  return (await request('/api/templates')).json()
}

export async function getTemplate(id) {
  if (isNative()) return local.getTemplate(id)
  return (await request(`/api/templates/${encodeURIComponent(id)}`)).json()
}

export async function optimize(info) {
  if (isNative()) return local.optimize(info)
  return (await request('/api/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(info),
  })).json()
}

export async function agentChat(info, message, history, settings) {
  if (isNative()) return local.agentChat(info, message, history, settings)
  return (await request('/api/agent/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ info, message, history, settings }),
  })).json()
}

export async function previewResume(templateId, info) {
  if (isNative()) return local.previewResume(templateId, info)
  const res = await request('/api/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ templateId, info }),
  })
  return new Uint8Array(await res.arrayBuffer())
}

export async function generateDocx(templateId, info) {
  if (isNative()) return local.generateDocx(templateId, info)
  const res = await request('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ templateId, info }),
  })
  return {
    bytes: new Uint8Array(await res.arrayBuffer()),
    resumeId: res.headers.get('X-Resume-Id'),
  }
}

export async function listResumes() {
  if (isNative()) return local.listResumes()
  return (await request('/api/resumes')).json()
}

export async function getResumeMeta(id) {
  if (isNative()) return local.getResumeMeta(id)
  return (await request(`/api/resumes/${encodeURIComponent(id)}/meta`)).json()
}

export async function downloadResume(id) {
  if (isNative()) return local.downloadResume(id)
  const res = await request(`/api/resumes/${encodeURIComponent(id)}`)
  return new Uint8Array(await res.arrayBuffer())
}

export async function deleteResume(id) {
  if (isNative()) return local.deleteResume(id)
  await request(`/api/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
