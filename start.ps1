$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path .env)) {
  'POSTGRES_PASSWORD='+[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) | Set-Content .env
}
if (!(Test-Path node_modules)) { npm.cmd ci }
if (!(Test-Path dist/index.html)) { npm.cmd run build }
if (!(docker image ls -q python:3.11-slim)) { docker pull python:3.11-slim }
docker compose up -d --build --wait --wait-timeout 200
Write-Output 'Open http://127.0.0.1:5175'
