$ErrorActionPreference = "Stop"
Write-Host "1/3 - Filli arayuzu (gemiui / React) derleniyor..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\ui"
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "UI build basarisiz oldu." }
} finally {
    Pop-Location
}

Write-Host "2/3 - Filli v1.0.1 Rust cekirdegi derleniyor..." -ForegroundColor Cyan
cargo build --release --bin filli
if ($LASTEXITCODE -ne 0) { throw "Filli Rust build basarisiz oldu." }

Write-Host "3/3 - Filli Windows Kurulum Sihirbazi (Filli-Setup) derleniyor..." -ForegroundColor Cyan
cargo build --release --bin filli_setup --features windows-installer
if ($LASTEXITCODE -ne 0) { throw "Filli Setup build basarisiz oldu." }

Write-Host "Hazir: target\release\filli.exe ve target\release\filli_setup.exe" -ForegroundColor Green
