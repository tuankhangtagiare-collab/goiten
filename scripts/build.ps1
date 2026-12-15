# Automated Production Build Script for Goi Hoc Sinh (Portable EXE + Windows 10/11 Setup Installer)
$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "=== GOI HOC SINH v1.4.0 - PRODUCTION WINDOWS BUILD ===" -ForegroundColor Cyan

# Locate Go binary
$GoExe = Get-Command go -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $GoExe) {
    $Candidates = @(
        "C:\Program Files\Go\bin\go.exe",
        "$env:LOCALAPPDATA\Programs\GoSDK\go\bin\go.exe",
        "$env:USERPROFILE\go-sdk\go\bin\go.exe"
    )
    foreach ($c in $Candidates) {
        if (Test-Path $c) {
            $GoExe = $c
            $env:PATH = (Split-Path -Parent $c) + ";" + $env:PATH
            break
        }
    }
}
if (-not $GoExe) {
    Write-Error "Khong tim thay Go (golang). Vui long cai dat Go >= 1.22."
}

Write-Host "[1/6] Go toolchain:" (& $GoExe version)

# Generate Windows .syso icon & DPI/CommonControls-v6 manifest resources if Python is available
$PyExe = Get-Command python -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if ($PyExe -and (Test-Path "build\appicon.ico") -and (Test-Path "scripts\gen_syso.py")) {
    Write-Host "[2/6] Embedding Windows ICO & Win10/11 Manifest (.syso)..."
    & $PyExe scripts\gen_syso.py build\appicon.ico rsrc_windows_amd64.syso
    Copy-Item -Force rsrc_windows_amd64.syso cmd\uninstaller\rsrc_windows_amd64.syso
    Copy-Item -Force rsrc_windows_amd64.syso cmd\installer\rsrc_windows_amd64.syso
}

Write-Host "[3/6] Tidying Go modules & running unit tests..."
& $GoExe mod tidy
if ($LASTEXITCODE -ne 0) { throw "go mod tidy failed" }
& $GoExe test ./internal/...
if ($LASTEXITCODE -ne 0) { throw "go test failed" }

$OutputDir = Join-Path $ProjectRoot "build\bin"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$ExePath = Join-Path $OutputDir "GoiHocSinh.exe"
$UninstPath = Join-Path $OutputDir "Uninstall.exe"
$SetupPath = Join-Path $OutputDir "GoiHocSinh-Setup.exe"

$env:CGO_ENABLED = "0"

Write-Host "[4/6] Building main application GoiHocSinh.exe..."
& $GoExe build -tags "desktop,production" -ldflags "-H windowsgui -s -w" -o $ExePath .
if ($LASTEXITCODE -ne 0) { throw "go build GoiHocSinh.exe failed" }

Write-Host "[5/6] Building Uninstall.exe & compressing installer payload..."
& $GoExe build -ldflags "-H windowsgui -s -w" -o $UninstPath .\cmd\uninstaller
if ($LASTEXITCODE -ne 0) { throw "go build Uninstall.exe failed" }

$PayloadDir = Join-Path $ProjectRoot "cmd\installer\payload"
New-Item -ItemType Directory -Force -Path $PayloadDir | Out-Null

function Compress-GzipFile([string]$Src, [string]$Dst) {
    $inBytes = [System.IO.File]::ReadAllBytes($Src)
    $fs = [System.IO.File]::Create($Dst)
    $gz = New-Object System.IO.Compression.GZipStream($fs, [System.IO.Compression.CompressionLevel]::Optimal)
    $gz.Write($inBytes, 0, $inBytes.Length)
    $gz.Close()
    $fs.Close()
}

Compress-GzipFile $ExePath (Join-Path $PayloadDir "GoiHocSinh.exe.gz")
Compress-GzipFile $UninstPath (Join-Path $PayloadDir "Uninstall.exe.gz")
Copy-Item -Force "build\appicon.ico" (Join-Path $PayloadDir "appicon.ico")

Write-Host "[6/6] Building standalone Windows 10/11 Installer GoiHocSinh-Setup.exe..."
& $GoExe build -ldflags "-H windowsgui -s -w" -o $SetupPath .\cmd\installer
if ($LASTEXITCODE -ne 0) { throw "go build GoiHocSinh-Setup.exe failed" }

# Clean temporary payload .gz files so repo stays lightweight
Remove-Item -Force $UninstPath -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $PayloadDir -ErrorAction SilentlyContinue

if ((Test-Path $ExePath) -and (Test-Path $SetupPath)) {
    $ReleaseDir = Join-Path $ProjectRoot "release"
    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
    Copy-Item -Force $SetupPath (Join-Path $ReleaseDir "GoiHocSinh-Setup.exe")

    $appMB = [math]::Round((Get-Item $ExePath).Length / 1MB, 2)
    $setupMB = [math]::Round((Get-Item $SetupPath).Length / 1MB, 2)
    Write-Host "=====================================================" -ForegroundColor Green
    Write-Host "BUILD & PACKAGING THANH CONG!" -ForegroundColor Green
    Write-Host "  1. Portable App : $ExePath ($appMB MB)" -ForegroundColor Green
    Write-Host "  2. Setup Wizard : $SetupPath ($setupMB MB)" -ForegroundColor Green
    Write-Host "  3. Git OTA File : $(Join-Path $ReleaseDir 'GoiHocSinh-Setup.exe') ($setupMB MB)" -ForegroundColor Green
    Write-Host "=====================================================" -ForegroundColor Green
} else {
    Write-Error "Build khong tao duoc file EXE hoac Setup.exe."
}
