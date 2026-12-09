# One-time owner setup. This never enables a paid product or changes the existing crawler.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-Wrangler {
    & npx --yes wrangler@4 @args
    if ($LASTEXITCODE -ne 0) { throw "Wrangler failed ($LASTEXITCODE). Collection has not been enabled by this step." }
}
if ((Read-Host 'Confirm your Cloudflare Workers and D1 account is on the Free plan (type FREE)') -cne 'FREE') { throw 'Stopped without changes.' }
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { throw 'Install Node.js 20 or newer before setup.' }
Invoke-Wrangler login
$config = 'wrangler.local.toml'
if (-not (Test-Path $config)) {
    Write-Host 'Create a FREE Managed Turnstile widget at https://dash.cloudflare.com/?to=/:account/turnstile .'
    Write-Host 'Allowed hostname: jacobpalmer60-coder.github.io. Copy its public site key (not the secret).'
    $siteKey = Read-Host 'Public Turnstile site key'
    if ($siteKey -notmatch '^[A-Za-z0-9_-]{10,100}$') { throw 'Invalid site key.' }
    Write-Host 'Creating the dedicated D1 database. If it already exists, cancel this step and list your existing databases instead.'
    & npx --yes wrangler@4 d1 create vault-calculator-research
    if ($LASTEXITCODE -ne 0) {
        Invoke-Wrangler d1 list
        if ((Read-Host 'If vault-calculator-research exists in the list, type EXISTING to reuse it') -cne 'EXISTING') { throw 'Stopped.' }
    }
    $db = Read-Host 'Database ID for vault-calculator-research (UUID from Wrangler)'
    if ($db -notmatch '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$') { throw 'Invalid database ID.' }
    $template = Get-Content 'wrangler.example.toml' -Raw
    $template.Replace('REPLACE_WITH_PUBLIC_SITE_KEY',$siteKey).Replace('REPLACE_WITH_DATABASE_ID',$db) | Set-Content $config -Encoding ASCII
}
$configuration = Get-Content $config -Raw
$configuration.Replace('COLLECTION_ENABLED = "true"','COLLECTION_ENABLED = "false"') | Set-Content $config -Encoding ASCII
Invoke-Wrangler d1 execute vault-calculator-research --remote --file schema.sql --config $config
Invoke-Wrangler d1 execute vault-calculator-research --remote --file daily-budget.sql --config $config
Invoke-Wrangler deploy --config $config
Write-Host 'Enter the PRIVATE Turnstile secret in the Wrangler prompt. Never paste it into chat or commit it.'
Invoke-Wrangler secret put TURNSTILE_SECRET --config $config
Write-Host 'Expected worker: https://vault-calculator-research.jacob-palmer60.workers.dev'
Write-Host 'If Wrangler reports a different hostname, stop and update the public client endpoint before enabling.'
if ((Read-Host 'Confirm that the Worker is on the Free plan and the hostname matches (type ENABLE)') -cne 'ENABLE') { throw 'Worker remains disabled.' }
(Get-Content $config -Raw).Replace('COLLECTION_ENABLED = "false"','COLLECTION_ENABLED = "true"') | Set-Content $config -Encoding ASCII
Invoke-Wrangler deploy --config $config
Write-Host 'Deployment command completed. Visitors must still opt in; the calculator does not require research sharing.'
