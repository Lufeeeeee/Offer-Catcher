const port = process.argv[2] || process.env.PORT || '8081'
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error('Specify a port between 1 and 65535.')
}
process.env.PORT = port
process.env.HOST = '127.0.0.1'
process.env.OFFER_CATCHER_SERVE_WEB = '1'
process.env.OFFER_CATCHER_RENDER_RESUME ??= '1'
const { createApiServer } = await import('../server/index.mjs')
createApiServer().listen(Number(port), '127.0.0.1', () => console.log(`Offer Catcher: http://127.0.0.1:${port}`))
