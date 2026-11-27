param(
  [Parameter(Mandatory = $true)][string]$ManifestPath,
  [Parameter(Mandatory = $true)][string]$StatusPath
)

$ErrorActionPreference = 'Stop'
$word = $null
$failures = @()

function Release-ComObject($value) {
  if ($null -ne $value) {
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($value)
  }
}

try {
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  $beforeWordIds = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $word.Options.UpdateLinksAtOpen = $false

  # 仅记录本次新建的 Word 进程；若 COM 复用已有进程则不记录、不结束它。
  $wordProcess = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $beforeWordIds -notcontains $_.Id } | Select-Object -First 1)
  if ($wordProcess.Count -gt 0) {
    Set-Content -LiteralPath $StatusPath -Value $wordProcess[0].Id -Encoding ascii
  }

  $jobs = Get-Content -LiteralPath $ManifestPath -Raw -Encoding utf8 | ConvertFrom-Json
  foreach ($job in $jobs) {
    $doc = $null
    try {
      Unblock-File -LiteralPath $job.input -ErrorAction SilentlyContinue
      $doc = $word.Documents.OpenNoRepairDialog([string]$job.input, $false, $true, $false)
      $doc.ExportAsFixedFormat([string]$job.output, 17)
      Write-Output ("ok " + $job.output)
    } catch {
      $failures += ($job.input + ': ' + $_.Exception.Message)
      Write-Output ("fail " + $job.input)
    } finally {
      if ($null -ne $doc) {
        try { $doc.Close(0) } catch {}
        Release-ComObject $doc
      }
    }
  }
} finally {
  if ($null -ne $word) {
    try { $word.Quit() } catch {}
    Release-ComObject $word
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}

if ($failures.Count -gt 0) {
  throw ($failures -join "`n")
}
