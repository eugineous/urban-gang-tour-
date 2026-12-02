<#
  Enter the site's secrets on the server without pasting them anywhere else.
  Run on your own computer (Windows PowerShell):
    powershell -ExecutionPolicy Bypass -File deploy\oracle\set-secrets.ps1 -ServerIp <server IP>
  Each value is typed into a masked prompt and sent straight to /etc/ugt/ugt.env
  on the server over SSH. Press Enter to keep a value that is already set.
#>
param(
  [Parameter(Mandatory = $true)][string]$ServerIp,
  [string]$User = 'ubuntu',
  [string]$KeyPath = "$HOME\.ssh\ugt_oracle"
)
$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding $false

# name, required, generate-if-blank, where to find it
$fields = @(
  @('DATABASE_URL',                     $true,  $false, 'Neon dashboard > your project > Connection string (pooled)'),
  @('SESSION_SECRET',                   $true,  $true,  'Leave blank to generate (signs everyone out once)'),
  @('ADMIN_ACCESS_CODE',                $true,  $false, 'Your owner emergency access code'),
  @('ADMIN_GOOGLE_EMAILS',              $true,  $false, 'Owner Google sign-in email(s), comma separated'),
  @('UGT_CRON_SECRET',                  $true,  $true,  'Leave blank to generate (also updates GitHub)'),
  @('PAYSTACK_ENABLED',                 $true,  $false, 'true'),
  @('PAYSTACK_SECRET_KEY',              $true,  $false, 'Paystack dashboard > Settings > API Keys (sk_live_...)'),
  @('NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY',  $true,  $false, 'Paystack dashboard > Settings > API Keys (pk_live_...)'),
  @('RESEND_API_KEY',                   $true,  $false, 'Resend dashboard > API Keys'),
  @('GOOGLE_OAUTH_CLIENT_ID',           $true,  $false, 'Google Cloud console > APIs & Services > Credentials'),
  @('NEXT_PUBLIC_GOOGLE_CLIENT_ID',     $true,  $false, 'Same value as GOOGLE_OAUTH_CLIENT_ID'),
  @('GOOGLE_OAUTH_CLIENT_SECRET',       $true,  $false, 'Google Cloud console > the same OAuth client'),
  @('GOOGLE_SERVICE_ACCOUNT_JSON_B64',  $false, $false, 'Optional: base64 of the service-account JSON (Gmail/Search Console)'),
  @('GA4_PROPERTY_ID',                  $false, $false, 'Optional: Google Analytics property ID'),
  @('NEXT_PUBLIC_GA_MEASUREMENT_ID',    $false, $false, 'Optional: G-XXXXXXX'),
  @('SEARCH_CONSOLE_SITE_URL',          $false, $false, 'Optional: e.g. sc-domain:urbangangtour.co.ke'),
  @('WHATSAPP_PHONE_NUMBER_ID',         $false, $false, 'Optional: Meta WhatsApp Business'),
  @('WHATSAPP_VERIFY_TOKEN',            $false, $false, 'Optional: Meta webhook verify token'),
  @('META_FB_PAGE_ID',                  $false, $false, 'Optional: Facebook page ID'),
  @('YOUTUBE_API_KEY',                  $false, $false, 'Optional: YouTube Data API key')
)
$fixed = [ordered]@{ SITE_URL = 'https://urbangangtour.co.ke'; URBAN_NEWS_ENABLED = 'true' }

$ssh = @('-i', $KeyPath, '-o', 'StrictHostKeyChecking=accept-new', "$User@$ServerIp")
function Read-Plain([string]$prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function New-Secret { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return (($b | ForEach-Object { $_.ToString('x2') }) -join '') }

Write-Host "Reading the current settings from $ServerIp ..."
$existing = [ordered]@{}
$current = & ssh @ssh 'sudo cat /etc/ugt/ugt.env 2>/dev/null || true'
foreach ($line in $current) {
  if ($line -match "^([A-Z0-9_]+)='(.*)'$") { $existing[$Matches[1]] = $Matches[2] }
}

$values = [ordered]@{}
$cronChanged = $false
foreach ($f in $fields) {
  $name = $f[0]; $required = $f[1]; $canGenerate = $f[2]; $hint = $f[3]
  $state = if ($existing.Contains($name) -and $existing[$name]) { 'set - Enter keeps it' } elseif ($required) { 'required' } else { 'optional - Enter skips' }
  Write-Host ""
  Write-Host "$name  ($state)" -ForegroundColor Cyan
  Write-Host "  $hint"
  $value = Read-Plain '  value'
  if (-not $value) {
    if ($existing.Contains($name) -and $existing[$name]) { $value = $existing[$name] }
    elseif ($canGenerate) { $value = New-Secret; Write-Host '  generated' }
    elseif ($required) { throw "$name is required" }
  }
  if ($value -match "[`r`n']") { throw "$name contains a newline or single quote, which the server env file cannot hold" }
  if ($value) {
    $values[$name] = $value
    if ($name -eq 'UGT_CRON_SECRET' -and $value -ne $existing[$name]) { $cronChanged = $true }
  }
}
foreach ($k in $fixed.Keys) { $values[$k] = $fixed[$k] }
# Keep any extra settings that were added on the server by hand.
foreach ($k in $existing.Keys) { if (-not $values.Contains($k)) { $values[$k] = $existing[$k] } }

$body = ($values.Keys | ForEach-Object { "$_='$($values[$_])'" }) -join "`n"
$body | & ssh @ssh "tr -d '\r' | sudo sh -c 'umask 027; cat > /etc/ugt/ugt.env.new && chown root:ugt /etc/ugt/ugt.env.new && chmod 640 /etc/ugt/ugt.env.new && mv /etc/ugt/ugt.env.new /etc/ugt/ugt.env'"
if ($LASTEXITCODE -ne 0) { throw 'Writing the settings on the server failed' }
Write-Host "`nSaved $($values.Count) settings to /etc/ugt/ugt.env on $ServerIp." -ForegroundColor Green

if ($cronChanged) {
  $values['UGT_CRON_SECRET'] | gh secret set UGT_CRON_SECRET --repo eugineous/urban-gang-tour-
  Write-Host 'Updated the UGT_CRON_SECRET GitHub secret to match.'
}
& ssh @ssh 'sudo systemctl is-active --quiet ugt-web && sudo systemctl restart ugt-web && echo "Restarted the site." || true'
