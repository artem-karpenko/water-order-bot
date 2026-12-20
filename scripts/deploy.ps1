<#
.SYNOPSIS
  Deploy to the Hetzner VPS from Windows PowerShell: copy sources with scp, then build and restart there.

.EXAMPLE
  .\scripts\deploy.ps1 -DeployHost root@203.0.113.10
  $env:DEPLOY_HOST = "root@203.0.113.10"; npm run deploy:ps

.NOTES
  Uses the OpenSSH client built into Windows (ssh, scp). The server-side .env in DeployDir is never touched.
#>
param(
    [string]$DeployHost = $env:DEPLOY_HOST,
    [string]$DeployDir = $(if ($env:DEPLOY_DIR) { $env:DEPLOY_DIR } else { "/opt/water-order-bot" })
)

$ErrorActionPreference = "Stop"

if (-not $DeployHost) {
    throw "Set -DeployHost or `$env:DEPLOY_HOST, e.g. root@203.0.113.10"
}

function Invoke-Native {
    param([string]$File, [string[]]$Arguments)
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$File failed with exit code $LASTEXITCODE"
    }
}

Push-Location (Join-Path $PSScriptRoot "..")
try {
    Write-Host "Copying files to ${DeployHost}:${DeployDir} ..."
    Invoke-Native ssh @($DeployHost, "mkdir -p '$DeployDir' && rm -rf '$DeployDir/src'")
    Invoke-Native scp @(
        "-r",
        "Dockerfile", ".dockerignore", "docker-compose.yml",
        "package.json", "package-lock.json", "tsconfig.json", "src",
        "${DeployHost}:${DeployDir}/"
    )

    Write-Host "Building and restarting ..."
    Invoke-Native ssh @($DeployHost, "cd '$DeployDir' && test -f .env || { echo 'Missing $DeployDir/.env on the server'; exit 1; }; docker compose up -d --build && docker compose ps")
}
finally {
    Pop-Location
}
