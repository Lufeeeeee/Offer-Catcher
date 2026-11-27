// 头像统一使用 PNG DataURL，浏览器压缩与 Node/浏览器解码校验共用。
export const MAX_PHOTO_BYTES = 1024 * 1024

export function decodePhotoData(photoData, photoMime = 'image/png') {
  if (!photoData) return null
  if (photoMime !== 'image/png') throw new Error('头像必须转换为 PNG')
  const match = String(photoData).match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match || match[1].length % 4 !== 0) throw new Error('头像 DataURL 格式无效')
  let binary
  try {
    binary = atob(match[1])
  } catch {
    throw new Error('头像 base64 无法解码')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error('头像不能超过 1 MiB')
  const magic = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < magic.length || magic.some((v, i) => bytes[i] !== v)) throw new Error('头像内容不是有效 PNG')
  return bytes
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('头像读取失败'))
    reader.readAsDataURL(file)
  })
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('头像图片无法解析'))
    image.src = src
  })
}

export async function fileToPngData(file) {
  if (!file || !['image/png', 'image/jpeg'].includes(file.type)) throw new Error('请选择 PNG 或 JPG 图片')
  if (file.size > 8 * 1024 * 1024) throw new Error('原始图片不能超过 8 MiB')
  const image = await loadImage(await readAsDataURL(file))
  const targetRatio = 3 / 4
  const sourceRatio = image.naturalWidth / image.naturalHeight
  let sx = 0
  let sy = 0
  let sw = image.naturalWidth
  let sh = image.naturalHeight
  if (sourceRatio > targetRatio) {
    sw = image.naturalHeight * targetRatio
    sx = (image.naturalWidth - sw) / 2
  } else {
    sh = image.naturalWidth / targetRatio
    sy = (image.naturalHeight - sh) / 2
  }
  for (const width of [600, 510, 420, 340, 300]) {
    const height = Math.round(width / targetRatio)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height)
    const photoData = canvas.toDataURL('image/png')
    const base64 = photoData.slice(photoData.indexOf(',') + 1)
    const byteLength = base64.length * 3 / 4 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0)
    if (byteLength <= MAX_PHOTO_BYTES) {
      decodePhotoData(photoData)
      return { photoData, photoMime: 'image/png' }
    }
  }
  throw new Error('头像压缩后仍超过 1 MiB，请更换图片')
}
