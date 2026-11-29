# Isolated local League of Gold comparison. No production deployment.
[CmdletBinding()]
param(
  [string]$LeagueId = "1313454100225990656",
  [string]$ReportPath = (Join-Path ([Environment]::GetFolderPath("Desktop")) "vault-price-need-duration-league.json"),
  [string]$ExistingVault = (Join-Path ([Environment]::GetFolderPath("Desktop")) "vault")
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node.exe -ErrorAction Stop).Source
if ($LeagueId -notmatch '^\d+$') { throw "Expected numeric Sleeper league ID." }
if (Test-Path -LiteralPath $ReportPath) {
  $ReportPath = Join-Path (Split-Path $ReportPath -Parent) ("vault-price-need-duration-league-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".json")
}
$oldNodePath = $env:NODE_PATH
$oldBrowser = $env:VAULT_BROWSER
$partial = "$ReportPath.partial"
Push-Location $root
try {
  & $node scripts/check-price-need-duration.js
  if ($LASTEXITCODE -ne 0) { throw "Model tests failed." }
  $modules = Join-Path $ExistingVault "node_modules"
  if (Test-Path -LiteralPath (Join-Path $modules "playwright")) {
    $env:NODE_PATH = (@($modules, $oldNodePath) | Where-Object { $_ }) -join [IO.Path]::PathSeparator
  }
  $available = & $node -e "try{require('playwright');process.stdout.write('yes')}catch{}"
  if ($available -ne "yes") {
    Write-Host "Installing browser test dependency in this isolated checkout only."
    & npm.cmd install --no-save --no-package-lock playwright
    if ($LASTEXITCODE -ne 0) { throw "Playwright installation failed." }
  }
  $candidates = @()
  foreach ($dir in @($env:ProgramFiles, [Environment]::GetEnvironmentVariable("ProgramFiles(x86)"))) {
    if ($dir) {
      $candidates += (Join-Path $dir "Google\Chrome\Application\chrome.exe")
      $candidates += (Join-Path $dir "Microsoft\Edge\Application\msedge.exe")
    }
  }
  if (!$env:VAULT_BROWSER) {
    $env:VAULT_BROWSER = $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  }
  if (!$env:VAULT_BROWSER) {
    $installed = & $node -e "const fs=require('fs'),p=require('playwright').chromium.executablePath();process.stdout.write(fs.existsSync(p)?p:'')"
    if (!$installed) {
      & npx.cmd playwright install chromium
      if ($LASTEXITCODE -ne 0) { throw "Chromium installation failed." }
    }
  }
  Write-Host "Comparing existing Coach offers for every roster. No trades are submitted."
  & $node scripts/audit-price-need-duration.cjs $LeagueId | Set-Content -LiteralPath $partial -Encoding UTF8
  $code = $LASTEXITCODE
  try { $report = Get-Content -LiteralPath $partial -Raw | ConvertFrom-Json }
  catch { throw "Browser audit did not produce valid JSON. Diagnostic output: $partial" }
  if (!$report.summary -or !$report.priceNeedDuration) { throw "Missing comparison summary: $partial" }
  Move-Item -LiteralPath $partial -Destination $ReportPath
  $report.summary | Format-List
  $report.priceNeedDuration.scenarios | Format-Table -AutoSize
  Write-Host "Report: $ReportPath"
  if ($code -ne 0) { Write-Warning "Some live checks failed; report preserved for review." }
  exit $code
} finally {
  $env:NODE_PATH = $oldNodePath
  $env:VAULT_BROWSER = $oldBrowser
  Pop-Location
}
