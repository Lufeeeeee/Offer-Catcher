// 将 ../web/dist 构建产物同步到 Capacitor 的 www 目录
import { cp, mkdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const dist = path.resolve(root, '../web/dist')
const www = path.join(root, 'www')

if (!existsSync(dist)) {
  console.error('未找到 ../web/dist，请先运行 npm run build:web')
  process.exit(1)
}
await rm(www, { recursive: true, force: true })
await mkdir(www, { recursive: true })
// 排除 APK：下载包只留在 web 端，避免打进安卓包造成体积套娃
await cp(dist, www, { recursive: true, filter: (src) => !src.toLowerCase().endsWith('.apk') })
console.log('已同步 web/dist → www')
