import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createPreviewRenderer } from './wordPdf.mjs'

const docx = Buffer.from('synthetic DOCX bytes received by the subprocess')
const pdf = '%PDF-1.7\n%%EOF\n'

function fakeOffice(code, timeoutMs) {
  const calls = []
  const renderer = createPreviewRenderer({ backend: 'libreoffice', soffice: 'fixture soffice', timeoutMs,
    spawnProcess(executable, args, options) {
      calls.push({ executable, args, options })
      return spawn(process.execPath, ['-e', code, args.at(-1)], options)
    },
  })
  return { calls, renderer }
}

test('LibreOffice invocation isolates its profile, converts the exact input, and removes its work directory', async () => {
  const { calls, renderer } = fakeOffice(`
    const fs = require('node:fs');
    if (fs.readFileSync(process.argv[1], 'utf8') !== ${JSON.stringify(docx.toString())}) process.exit(1);
    fs.writeFileSync('resume.pdf', ${JSON.stringify(pdf)});
  `)
  assert.equal(renderer.name, 'LibreOffice')
  assert.equal(Buffer.from(await renderer.render(docx)).toString(), pdf)
  assert.equal(calls.length, 1)
  const [{ executable, args, options }] = calls
  assert.equal(executable, 'fixture soffice')
  assert.equal(options.shell, false)
  assert.equal(options.detached, process.platform !== 'win32')
  assert.equal(options.env.HOME, options.cwd)
  assert.equal(options.env.TMPDIR, path.join(options.cwd, 'tmp'))
  assert.equal(options.env.OFFER_CATCHER_ADMIN_PASSWORD, undefined)
  assert.match(args[0], /^-env:UserInstallation=file:/)
  assert.equal(fileURLToPath(args[0].split('=')[1]), path.join(options.cwd, 'profile'))
  assert.ok(args.includes('--headless'))
  assert.deepEqual(args.slice(-5), ['--convert-to', 'pdf:writer_pdf_Export', '--outdir', options.cwd, path.join(options.cwd, 'resume.docx')])
  await assert.rejects(stat(options.cwd), { code: 'ENOENT' })
})

test('LibreOffice timeout, process failure and invalid output return clean errors and remove the workspace', async () => {
  for (const [code, timeoutMs, expected, status] of [
    ['setInterval(() => {}, 1000)', 150, 'PREVIEW_TIMEOUT', 504],
    ['process.exit(7)', 10_000, 'PREVIEW_UNAVAILABLE', 503],
    ["require('node:fs').writeFileSync('resume.pdf', 'invalid')", 10_000, 'PREVIEW_UNAVAILABLE', 503],
  ]) {
    const { calls, renderer } = fakeOffice(code, timeoutMs)
    await assert.rejects(renderer.render(docx), { code: expected, status, renderer: 'LibreOffice' })
    assert.equal(calls.length, 1)
    await assert.rejects(stat(calls[0].options.cwd), { code: 'ENOENT' })
  }
})
