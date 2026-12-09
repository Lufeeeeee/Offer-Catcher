import { mkdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const web = fileURLToPath(new URL('..', import.meta.url))
const release = path.resolve(web, '..', 'release')
const archive = path.join(release, 'offer-catcher-web.tar.gz')
await mkdir(release, { recursive: true })
const result = spawnSync('tar', [
  '-czf', path.basename(archive), '--exclude=*.test.mjs', '--exclude=OfferCatcher.apk', '-C', web,
  'dist', 'server', 'src/lib', 'src/templates/index.json', 'public/templates/docx',
  'scripts/word-to-pdf.ps1', 'scripts/xmlmini.mjs', 'scripts/serve-local.mjs', 'package.json',
], { cwd: release, stdio: 'inherit' })
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status || 1)
console.log(`Release package: ${archive}`)
