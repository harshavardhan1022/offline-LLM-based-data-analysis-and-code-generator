# Local Data Analyst - Windows PowerShell launcher
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path "frontend\dist\index.html")) {
  Write-Host "Building frontend..."
  Set-Location "frontend"
  npm.cmd install --no-audit --no-fund
  npm.cmd run build
  Set-Location $Root
}

$AppHost = if ($env:APP_HOST) { $env:APP_HOST } else { "127.0.0.1" }
$AppPort = if ($env:APP_PORT) { $env:APP_PORT } else { "8000" }

Write-Host "Starting Local Data Analyst at http://${AppHost}:${AppPort}"
python -m uvicorn backend.main:app --host $AppHost --port $AppPort
