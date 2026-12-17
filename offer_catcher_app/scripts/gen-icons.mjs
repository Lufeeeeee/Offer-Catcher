// 由 web/public/offer-catcher-icon.svg 生成安卓全套图标与开屏图（原生工程 + 旧 Capacitor 工程）
import sharp from 'sharp'
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const svg = await readFile(path.resolve(root, '../web/public/offer-catcher-icon.svg'), 'utf8')

// 去掉圆角背景矩形与前景图形 → 全出血靛蓝渐变（自适应图标 background）
const bgSvg = svg
  .replace(/\s+rx="[^"]*"/, '')
  .replace(/<path\b[^>]*\/>\s*/g, '')

// 仅白色图形（气泡 + 星芒），去掉背景矩形
const glyphSvg = svg.replace(/<rect\b[^>]*\/>\s*/, '')

// 量测前景图形包围盒（按 alpha 像素），viewBox 平移使图形在自适应图标画布中居中
const probe = 1024
const { data: probeData, info: probeInfo } = await sharp(Buffer.from(glyphSvg))
  .resize(probe, probe)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })
let minX = probe, maxX = -1, minY = probe, maxY = -1
for (let y = 0; y < probeInfo.height; y++) {
  for (let x = 0; x < probeInfo.width; x++) {
    if (probeData[(y * probeInfo.width + x) * 4 + 3] > 8) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
}
const glyphCx = (((minX + maxX) / 2) / probe) * 512
const glyphCy = (((minY + maxY) / 2) / probe) * 512
const glyphViewBox = `${(glyphCx - 256).toFixed(1)} ${(glyphCy - 256).toFixed(1)} 512 512`
const glyphSvgCentered = glyphSvg.replace('viewBox="0 0 512 512"', `viewBox="${glyphViewBox}"`)

// 自适应图标前景缩放：新图形在 512 画布内约占 76%，取 0.68 后图形约占画布 52%，
// 在 72/108 可见区域内留有舒适边距，不会被圆形/圆角遮罩裁切
const GLYPH_SCALE = 0.68

const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
]

const resDirs = [
  'android-native/app/src/main/res',
  'android/app/src/main/res',
]
  .map((dir) => path.join(root, dir))
  .filter((dir) => existsSync(dir))

for (const res of resDirs) {
  console.log(`生成图标 → ${path.relative(root, res)}`)
  for (const [name, legacy, adaptive] of densities) {
    const dir = path.join(res, `mipmap-${name}`)
    const full = await sharp(Buffer.from(svg)).resize(legacy, legacy).png().toBuffer()
    await writeFile(path.join(dir, 'ic_launcher.png'), full)

    const mask = Buffer.from(`<svg width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}" fill="#fff"/></svg>`)
    const round = await sharp(full).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
    await writeFile(path.join(dir, 'ic_launcher_round.png'), round)

    const bg = await sharp(Buffer.from(bgSvg)).resize(adaptive, adaptive).png().toBuffer()
    await writeFile(path.join(dir, 'ic_launcher_background.png'), bg)

    const glyphSize = Math.round(adaptive * GLYPH_SCALE)
    const glyph = await sharp(Buffer.from(glyphSvgCentered)).resize(glyphSize, glyphSize).png().toBuffer()
    const fg = await sharp({ create: { width: adaptive, height: adaptive, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: glyph, gravity: 'center' }]).png().toBuffer()
    await writeFile(path.join(dir, 'ic_launcher_foreground.png'), fg)
    console.log(`  mipmap-${name} 完成`)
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
    console.log(`  ${d}/splash.png ${width}x${height} 完成`)
  }

  // 自适应图标背景使用渐变 PNG
  for (const n of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const p = path.join(res, 'mipmap-anydpi-v26', n)
    if (!existsSync(p)) continue
    const xml = (await readFile(p, 'utf8')).replace('@color/ic_launcher_background', '@mipmap/ic_launcher_background')
    await writeFile(p, xml)
  }
}

// 应用内品牌图标（原生 Compose 抽屉头部使用 R.drawable.ic_brand）
const brandDir = path.join(root, 'android-native/app/src/main/res/drawable-nodpi')
if (existsSync(path.dirname(brandDir))) {
  await mkdir(brandDir, { recursive: true })
  await writeFile(path.join(brandDir, 'ic_brand.png'), await sharp(Buffer.from(svg)).resize(192, 192).png().toBuffer())
  console.log('  android-native drawable-nodpi/ic_brand.png 192x192 完成')
}
console.log(`全部图标生成完成（前景居中 viewBox="${glyphViewBox}"）`)
