# Deploys Heimdall to AWS: push keys in SSM, the SAM stack, then the web app on Amplify Hosting.
# The PowerShell twin of deploy.sh. Credentials: whatever the AWS CLI, SAM CLI and AWS SDK find:
#   $env:AWS_PROFILE = "<profile>"                          (aws login, SSO or a named profile)
#   $env:AWS_ACCESS_KEY_ID, $env:AWS_SECRET_ACCESS_KEY, $env:AWS_SESSION_TOKEN   (keys)
# Region: $env:AWS_REGION, or ap-southeast-2 (Sydney) when it is not set.
# Run from anywhere: .\scripts\deploy.ps1
$ErrorActionPreference = "Stop"

# Native commands do not stop the script on failure, so each one is checked.
function Invoke-Native {
  param([string]$Command, [string[]]$Arguments)
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Command $($Arguments -join ' ') failed (exit $LASTEXITCODE)." }
}

$root = Split-Path -Parent $PSScriptRoot
if (-not $env:AWS_REGION) { $env:AWS_REGION = "ap-southeast-2" }
$env:AWS_DEFAULT_REGION = $env:AWS_REGION
$env:SAM_CLI_TELEMETRY = "0"

$samBin = "C:\Program Files\Amazon\AWSSAMCLI\bin"
if (-not (Get-Command sam -ErrorAction SilentlyContinue) -and (Test-Path $samBin)) {
  $env:Path = "$env:Path;$samBin"
}
foreach ($tool in "aws", "sam") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool not found. Install it, then run this again."
  }
}

Push-Location $root
try {
  Write-Host "== Checking AWS credentials (region $env:AWS_REGION)"
  aws sts get-caller-identity --query Arn --output text | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "No working AWS credentials. Set AWS_PROFILE or the AWS_* key variables first."
  }

  Write-Host "== Push keys"
  Invoke-Native pnpm @("--filter", "@heimdall/api", "run", "push-keys:ssm")

  Write-Host "== Backend"
  Invoke-Native pnpm @("--filter", "@heimdall/api", "run", "build")
  Push-Location api
  try {
    Invoke-Native sam @("build")
    Invoke-Native sam @("deploy", "--region", $env:AWS_REGION)
  } finally {
    Pop-Location
  }

  Write-Host "== Web app"
  Invoke-Native node @("scripts/deploy-web.ts")
} finally {
  Pop-Location
}
