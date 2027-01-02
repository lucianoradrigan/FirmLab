# FirmLab on Windows: install (first time) and start. Right-click > Run with PowerShell, or
#   powershell -ExecutionPolicy Bypass -File install.ps1 [lite|standard|full]
# It only calls the launcher in bin\ (firmlab help lists everything it does).
param([string]$Profile = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "amd64" }
$bin = Join-Path $PSScriptRoot "bin\firmlab-windows-$arch.exe"
if (-not (Test-Path $bin)) {
  Write-Host "Missing $bin: download the release archive (it includes the launcher)."
  Write-Host "From the source code, run install.sh inside WSL2 (Docker Desktop with WSL2)."
  Read-Host "Press Enter to close"
  exit 1
}
# Installed before the rename (.embedded-ia\): update moves it to FirmLab, keeping profile and port.
if (-not (Test-Path ".firmlab\state.json") -and (Test-Path ".embedded-ia\state.json")) { & $bin update }
if (-not (Test-Path ".firmlab\state.json")) {
  & $bin doctor
  if ($Profile) { & $bin install --profile $Profile } else { & $bin install }
  if ($LASTEXITCODE -ne 0) { Read-Host "Press Enter to close"; exit $LASTEXITCODE }
}
& $bin start
