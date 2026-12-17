import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currentResumeLayout, readResumeLayout, requestResumeLayout } from '../src/lib/resumeLayout.js'

const packet = {
  renderer: 'Word',
  docx: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x12]).toString('base64'),
  pdf: Buffer.from('%PDF-1.7\nexample').toString('base64'),
}

test('only accepts recognizable paired documents from the renderer', () => {
  const layout = readResumeLayout(packet)
  assert.deepEqual([...layout.docx], [80, 75, 3, 4, 18])
  assert.equal(new TextDecoder().decode(layout.pdf), '%PDF-1.7\nexample')
  assert.throws(() => readResumeLayout({ ...packet, pdf: packet.docx }))
  assert.throws(() => readResumeLayout({ ...packet, renderer: 'unknown' }))
})

test('new or modified drafts cannot export a stale rendered file', () => {
  const info = { name: '样例人' }
  const layout = { ...readResumeLayout(packet), templateId: '单页44', info }
  assert.equal(currentResumeLayout(null, undefined, info), null)
  assert.equal(currentResumeLayout(layout, '单页44', info), layout)
  assert.equal(currentResumeLayout(layout, '单页44', { ...info }), null)
  assert.equal(currentResumeLayout(layout, '单页02', info), null)
})

test('explicit rendering sends only the approved fields and only to the same-origin endpoint', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'))
  await assert.rejects(requestResumeLayout('单页44', { name: '样例人' }), /HTTPS/)
  const previous = globalThis.window
  globalThis.window = { isSecureContext: true }
  try {
    await assert.rejects(requestResumeLayout('单页44', { name: '样例人', photoData: 'local-photo' }, {
      fetcher: () => assert.fail('含照片简历不得发给排版服务'),
    }), /只能在本机/)
    const result = await requestResumeLayout('单页44', { name: '样例人', token: 'omit-me', skills: 'React' }, {
      fetcher: async (url, options) => {
        assert.equal(url, '/api/render-resume')
        assert.equal(options.redirect, 'error')
        assert.deepEqual(JSON.parse(options.body), { templateId: '单页44', info: { name: '样例人', skills: 'React' } })
        return new Response(JSON.stringify(packet), { headers: { 'Content-Type': 'application/json' } })
      },
    })
    assert.equal(result.renderer, 'Word')
  } finally {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
})
