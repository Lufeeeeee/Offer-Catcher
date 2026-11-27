// 共享 AI 配置持久化：data/ai-config.json；管理员密码 env ADMIN_PASSWORD > data/admin.json > 默认 admin123。
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { DATA, enqueue, writeAtomic } from './store.mjs'

const CONFIG = path.join(DATA, 'ai-config.json')
const ADMIN = path.join(DATA, 'admin.json')

export async function readSharedConfig() {
  try {
    const cfg = JSON.parse(await readFile(CONFIG, 'utf8'))
    return cfg && typeof cfg === 'object' ? cfg : null
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}

export function saveSharedConfig(cfg) {
  return enqueue(() => writeAtomic(CONFIG, JSON.stringify(cfg, null, 2)))
}

export async function checkAdminPassword(pwd) {
  if (process.env.ADMIN_PASSWORD) return pwd === process.env.ADMIN_PASSWORD
  try {
    const stored = JSON.parse(await readFile(ADMIN, 'utf8'))?.password
    if (typeof stored === 'string' && stored) return pwd === stored
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return pwd === 'admin123'
}