import test from 'node:test'
import assert from 'node:assert/strict'
import { decodePhotoData, fileToPngData, MAX_PHOTO_BYTES } from '../src/lib/photo.js'

const PNG_MAGIC = [137, 80, 78, 71, 13, 10, 26, 10]

function pngData(size = 32) {
  const bytes = new Uint8Array(size)
  bytes.set(PNG_MAGIC)
  return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`
}

test('头像 DataURL：校验 MIME、base64、PNG 魔数和 1 MiB 上限', () => {
  const data = pngData()
  const bytes = decodePhotoData(data)
  assert.equal(bytes.length, 32)
  assert.deepEqual([...bytes.slice(0, 8)], PNG_MAGIC)
  assert.equal(decodePhotoData(''), null)
  assert.throws(() => decodePhotoData(data, 'image/jpeg'), /PNG/)
  assert.throws(() => decodePhotoData('data:image/png;base64,%%%%'), /DataURL/)
  assert.throws(() => decodePhotoData(`data:image/png;base64,${Buffer.from('not png').toString('base64')}`), /有效 PNG/)
  assert.throws(() => decodePhotoData(pngData(MAX_PHOTO_BYTES + 1)), /1 MiB/)
})

test('头像压缩：600px 超限时继续尝试更小尺寸并完成 3:4 裁剪', async (t) => {
  const originals = {
    FileReader: globalThis.FileReader,
    Image: globalThis.Image,
    document: globalThis.document,
  }
  t.after(() => {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })

  globalThis.FileReader = class {
    readAsDataURL() {
      this.result = 'data:image/png;base64,AA=='
      queueMicrotask(() => this.onload?.())
    }
  }
  globalThis.Image = class {
    constructor() {
      this.naturalWidth = 1200
      this.naturalHeight = 800
    }
    set src(_value) {
      queueMicrotask(() => this.onload?.())
    }
  }

  const widths = []
  let drawArgs
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas')
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: (...args) => { drawArgs = args } }),
        toDataURL() {
          widths.push(this.width)
          return pngData(this.width === 600 ? MAX_PHOTO_BYTES + 1 : 64)
        },
      }
    },
  }

  const result = await fileToPngData({ type: 'image/png', size: 1024 })
  assert.deepEqual(widths, [600, 510])
  assert.equal(result.photoMime, 'image/png')
  assert.equal(decodePhotoData(result.photoData).length, 64)
  assert.equal(drawArgs[1], 300)
  assert.equal(drawArgs[2], 0)
  assert.equal(drawArgs[3], 600)
  assert.equal(drawArgs[4], 800)
  assert.equal(drawArgs[7], 510)
  assert.equal(drawArgs[8], 680)
})
