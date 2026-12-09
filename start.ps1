# Offer Catcher 一键启动 / 部署（由 一键启动.bat 调用；UTF-8 BOM 保存）
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$web = Join-Path $PSScriptRoot 'web'
if (-not (Test-Path $web)) {
  Write-Host '[错误] 找不到 web 目录，请把本脚本放在项目根目录。' -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}
Set-Location $web

Write-Host '============================================================'
Write-Host '   Offer Catcher · AI 语音面试陪练智能体'
Write-Host '   一键启动 / 一键部署'
Write-Host '============================================================'
Write-Host ''

$node = Get-Command node -ErrorAction SilentlyContinue
$npm = Get-Command npm -ErrorAction SilentlyContinue
if (-not $node -or -not $npm) {
  Write-Host '[错误] 未检测到 Node.js / npm，请先安装：https://nodejs.org/' -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}
Write-Host "[OK] Node.js $(node -v)"

if (-not (Test-Path 'node_modules')) {
  Write-Host '[..] 首次运行，正在安装依赖 npm install ...'
  & npm install
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[错误] 依赖安装失败，请检查网络后重试。' -ForegroundColor Red
    Read-Host '按回车退出'
    exit 1
  }
  Write-Host '[OK] 依赖安装完成'
}
Write-Host '[OK] 依赖已就绪 node_modules'

if (-not (Test-Path 'dist\index.html')) {
  Write-Host '[..] 未检测到部署产物，正在构建 npm run build ...'
  & npm run build
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[错误] 构建失败，请查看上方日志。' -ForegroundColor Red
    Read-Host '按回车退出'
    exit 1
  }
  Write-Host '[OK] 部署完成，已生成 dist'
} else {
  Write-Host '[OK] 已部署，正在检测文件...'
  foreach ($f in @('dist\index.html', 'dist\assets', 'server\index.mjs', 'server\aiConfig.mjs', 'package.json', 'src\lib\cloudConfig.js')) {
    if (Test-Path $f) { Write-Host "     [OK] $f" } else { Write-Host "     [缺失] $f" -ForegroundColor Yellow }
  }
}

function Wait-Ready {
  Write-Host '[..] 等待前端就绪 http://localhost:4174 ...'
  for ($i = 0; $i -lt 40; $i++) {
    try {
      Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 -Uri 'http://localhost:4174' | Out-Null
      Write-Host '[OK] 前端已就绪'
      return
    } catch { Start-Sleep -Milliseconds 500 }
  }
  Write-Host '[警告] 前端尚未就绪，打开后若报错请等几秒刷新。' -ForegroundColor Yellow
}

while ($true) {
  Write-Host ''
  Write-Host '------------------------------------------------------------'
  Write-Host ' 请选择后端模式：'
  Write-Host '   [1] 本地后端    本机启动后端 :8081 + 前端 :4174'
  Write-Host '   [2] 服务器后端  前端 :4174 代理到你指定的 HTTPS 服务器'
  Write-Host '   [3] 重新构建部署 npm run build'
  Write-Host '   [0] 退出'
  Write-Host '------------------------------------------------------------'
  $choice = Read-Host '请输入选项 1/2/3/0'
  if ($choice -eq '0') { exit 0 }
  if ($choice -eq '3') {
    Write-Host '[..] 重新构建 npm run build ...'
    & npm run build
    if ($LASTEXITCODE -ne 0) { Write-Host '[错误] 构建失败，请查看上方日志。' -ForegroundColor Red }
    else { Write-Host '[OK] 重新构建完成' }
    Read-Host '按回车继续'
    continue
  }
  $target = $null
  if ($choice -eq '2') {
    $inputOrigin = Read-Host '输入服务器 HTTPS 源地址（例如 https://example.com，不含路径）'
    if (-not [System.Uri]::TryCreate($inputOrigin, [System.UriKind]::Absolute, [ref]$target) -or
        $target.Scheme -ne 'https' -or -not $target.Host -or $target.UserInfo -or
        $target.AbsolutePath -ne '/' -or $target.Query -or $target.Fragment) {
      Write-Host '[错误] 请输入有效的 HTTPS 源地址，不含账号信息、路径、查询或片段。' -ForegroundColor Yellow
      continue
    }
  }
  if ($choice -eq '1' -or $choice -eq '2') { break }
  Write-Host '无效选项，请重新输入。' -ForegroundColor Yellow
}

if ($choice -eq '1') {
  $env:API_TARGET = 'http://127.0.0.1:8081'
  if (-not $env:OFFER_CATCHER_RENDER_RESUME) { $env:OFFER_CATCHER_RENDER_RESUME = '1' }
  if (-not $env:ADMIN_PASSWORD) { $env:ADMIN_PASSWORD = 'OfferCatcher@2026' }
  Write-Host '[..] 启动本地后端 http://localhost:8081 ...'
  Start-Process cmd -ArgumentList '/k', 'node server/index.mjs' -WorkingDirectory $web
  Start-Sleep -Seconds 2
  Write-Host '[..] 启动前端 http://localhost:4174  代理到本地后端 ...'
  Start-Process cmd -ArgumentList '/k', 'npm run preview -- --port 4174 --strictPort' -WorkingDirectory $web
  Wait-Ready
  Start-Process 'http://localhost:4174'
  Write-Host ''
  Write-Host '[OK] 本地模式已启动'
  Write-Host '     前端 http://localhost:4174'
  Write-Host '     后端 http://localhost:8081'
  Write-Host '     关闭 OC-Backend / OC-Frontend 窗口即可停止服务。'
  Write-Host "     管理员密码 $env:ADMIN_PASSWORD"
} else {
  $env:API_TARGET = $target.GetLeftPart([System.UriPartial]::Authority)
  Write-Host '[..] 启动前端 http://localhost:4174  代理到指定的 HTTPS 服务器 ...'
  Start-Process cmd -ArgumentList '/k', 'npm run preview -- --port 4174 --strictPort' -WorkingDirectory $web
  Wait-Ready
  Start-Process 'http://localhost:4174'
  Write-Host ''
  Write-Host '[OK] 服务器模式已启动'
  Write-Host '     前端 http://localhost:4174'
  Write-Host "     后端 $env:API_TARGET"
  Write-Host '     需确保服务器在线；关闭 OC-Frontend 窗口即可停止。'
}
Read-Host '按回车退出'
