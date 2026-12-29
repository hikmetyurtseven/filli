$ErrorActionPreference = "Stop"
Write-Host "1/2 - Filli arayuzu (gemiui / React) derleniyor..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\ui"
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "UI build basarisiz oldu." }
} finally {
    Pop-Location
}

Write-Host "2/2 - Filli Rust cekirdegi derleniyor..." -ForegroundColor Cyan
cargo build --release
if ($LASTEXITCODE -ne 0) { throw "Rust build basarisiz oldu." }

Write-Host "Hazir: $PSScriptRoot\target\release\filli.exe" -ForegroundColor Green
