// Capacitor 原生壳检测与文件保存/分享。
// 不引入 npm 依赖：原生壳注入 window.Capacitor 桥对象，插件经 Plugins 暴露。
export function isNative() {
  return typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.()
}

function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

// 安卓 WebView 不支持 <a download> blob 下载：写入缓存后经系统分享面板交给 WPS/Word/网盘等。
export async function saveAndShareDocx(bytes, filename) {
  const plugins = window.Capacitor?.Plugins || {}
  const { Filesystem, Share } = plugins
  if (!Filesystem || !Share) throw new Error('原生文件能力不可用')
  const written = await Filesystem.writeFile({
    path: filename,
    data: bytesToBase64(bytes),
    directory: 'CACHE',
    recursive: true,
  })
  await Share.share({ title: filename, url: written.uri, dialogTitle: '保存或发送简历' })
}
