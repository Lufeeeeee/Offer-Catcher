// 由 web/public/offer-catcher-icon.svg 生成安卓全套图标与开屏图
import sharp from 'sharp'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const res = path.join(root, 'android/app/src/main/res')
const svg = await readFile(path.resolve(root, '../web/public/offer-catcher-icon.svg'), 'utf8')

// 去掉圆角背景矩形 → 全出血渐变（自适应图标 background）
const bgSvg = svg
  .replace(/<rect width="512" height="512" rx="128" fill="url\(#bg\)"\/>/, '<rect width="512" height="512" fill="url(#bg)"/>')
  .replace(/<rect width="512" height="512" rx="128" fill="url\(#sheen\)"\/>/, '<rect width="512" height="512" fill="url(#sheen)"/>')

// 仅白色图形（气泡+对勾+星芒），viewBox 平移使图形居中，留透明边距
const glyphSvg = svg
  .replace('viewBox="0 0 512 512"', 'viewBox="28 -20 512 512"')
  .replace(/<rect width="512" height="512" rx="128" fill="url\(#bg\)"\/>\s*/, '')
  .replace(/<rect width="512" height="512" rx="128" fill="url\(#sheen\)"\/>\s*/, '')

const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
]

for (const [name, legacy, adaptive] of densities) {
  const dir = path.join(res, `mipmap-${name}`)
  const full = await sharp(Buffer.from(svg)).resize(legacy, legacy).png().toBuffer()
  await writeFile(path.join(dir, 'ic_launcher.png'), full)

  const mask = Buffer.from(`<svg width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}" fill="#fff"/></svg>`)
  const round = await sharp(full).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
  await writeFile(path.join(dir, 'ic_launcher_round.png'), round)

  const bg = await sharp(Buffer.from(bgSvg)).resize(adaptive, adaptive).png().toBuffer()
  await writeFile(path.join(dir, 'ic_launcher_background.png'), bg)

  const glyphSize = Math.round(adaptive * 0.76)
  const glyph = await sharp(Buffer.from(glyphSvg)).resize(glyphSize, glyphSize).png().toBuffer()
  const fg = await sharp({ create: { width: adaptive, height: adaptive, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: glyph, gravity: 'center' }]).png().toBuffer()
  await writeFile(path.join(dir, 'ic_launcher_foreground.png'), fg)
  console.log(`mipmap-${name} 完成`)
}

// 开屏图：沿用各 drawable 目录现有 splash.png 尺寸，纸白底 + 居中图标
const splashDirs = (await readdir(res)).filter((d) => d === 'drawable' || d.startsWith('drawable-'))
for (const d of splashDirs) {
  const file = path.join(res, d, 'splash.png')
  let meta
  try { meta = await sharp(file).metadata() } catch { continue }
  const { width, height } = meta
  const iconSize = Math.round(Math.min(width, height) * 0.36)
  const icon = await sharp(Buffer.from(svg)).resize(iconSize, iconSize).png().toBuffer()
  const splash = await sharp({ create: { width, height, channels: 4, background: '#f5f6f8' } })
    .composite([{ input: icon, gravity: 'center' }]).png().toBuffer()
  await writeFile(file, splash)
  console.log(`${d}/splash.png ${width}x${height} 完成`)
}

// 自适应图标背景改用渐变 PNG
for (const n of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const p = path.join(res, 'mipmap-anydpi-v26', n)
  const xml = (await readFile(p, 'utf8')).replace('@color/ic_launcher_background', '@mipmap/ic_launcher_background')
  await writeFile(p, xml)
}
console.log('全部图标生成完成')
