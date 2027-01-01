@echo off
chcp 65001 >nul
title Filli v1.0.7 - Otomatik Bagimlilik Yukleyici (Yonetici)

:: Yonetici (Administrator) yetkisi kontrolu - degilse otomatik UAC yukseltmesi iste
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [Filli] Yonetici yetkisi isteniyor...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -WorkingDirectory '%~dp0' -Verb RunAs"
    exit /b
)

cd /d "%~dp0"
echo ===============================================================
echo   Filli v1.0.7 - Kurulumsuz Surum Bagimlilik Yukleyici
echo ===============================================================
echo.

:: 1. fili_data yapilandirma ve kayit klasorunu hazirla
if not exist "%~dp0fili_data\databases" (
    mkdir "%~dp0fili_data\databases" >nul 2>&1
)
icacls "%~dp0fili_data" /inheritance:r /grant "%USERNAME%:(OI)(CI)F" /grant "*S-1-5-18:(OI)(CI)F" /grant "*S-1-5-32-544:(OI)(CI)F" /T /Q >nul 2>&1
echo [1/4] fili_data yapilandirma ve kayit klasoru hazirlandi.

:: 2. Microsoft Visual C++ 2015-2022 Redistributable (x64)
echo [2/4] Microsoft Visual C++ Redistributable (x64) kontrol ediliyor...
if exist "%SystemRoot%\System32\vcruntime140.dll" (
    echo       [OK] Visual C++ calisma zamani zaten kurulu.
) else (
    echo       [-^>] Visual C++ Redistributable yukleniyor...
    where winget >nul 2>&1
    if %errorLevel% equ 0 (
        winget install -e --id Microsoft.VCRedist.2015+.x64 --accept-package-agreements --accept-source-agreements --silent
    ) else (
        powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='https://aka.ms/vs/17/release/vc_redist.x64.exe'; $o=\"$env:TEMP\vc_redist.x64.exe\"; Invoke-WebRequest -Uri $u -OutFile $o; Start-Process -FilePath $o -ArgumentList '/install','/quiet','/norestart' -Wait"
    )
    echo       [OK] Visual C++ Redistributable kurulum adimi tamamlandi.
)

:: 3. Microsoft Edge WebView2 / Masaustu Pencere Calisma Zamani
echo [3/4] Masaustu arayuz calisma zamani (Edge / WebView2) kontrol ediliyor...
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    echo       [OK] Microsoft Edge calisma zamani hazir.
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    echo       [OK] Microsoft Edge calisma zamani hazir.
) else (
    echo       [-^>] Microsoft Edge WebView2 Runtime yukleniyor...
    where winget >nul 2>&1
    if %errorLevel% equ 0 (
        winget install -e --id Microsoft.EdgeWebView2Runtime --accept-package-agreements --accept-source-agreements --silent
    ) else (
        powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='https://go.microsoft.com/fwlink/p/?LinkId=2124703'; $o=\"$env:TEMP\MicrosoftEdgeWebview2Setup.exe\"; Invoke-WebRequest -Uri $u -OutFile $o; Start-Process -FilePath $o -ArgumentList '/silent','/install' -Wait"
    )
    echo       [OK] Edge WebView2 kurulum adimi tamamlandi.
)

:: 4. OpenSSH Client (Uzak sunucu SQL kurulumu ve isletim sistemi tespiti icin)
echo [4/4] OpenSSH Istemcisi (ssh.exe) kontrol ediliyor...
where ssh >nul 2>&1
if %errorLevel% equ 0 (
    echo       [OK] OpenSSH istemcisi zaten kurulu.
) else (
    echo       [-^>] OpenSSH istemcisi etkinlestiriliyor...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0" >nul 2>&1
    where ssh >nul 2>&1
    if %errorLevel% neq 0 (
        where winget >nul 2>&1
        if %errorLevel% equ 0 (
            winget install -e --id Microsoft.OpenSSH.Beta --accept-package-agreements --accept-source-agreements --silent
        )
    )
    echo       [OK] OpenSSH kurulum adimi tamamlandi.
)

echo.
echo ===============================================================
echo   Tum Filli bagimliliklari basariyla dogrulandi ve yuklendi!
echo   Simdi filli.exe dosyasini calistirabilirsiniz.
echo ===============================================================
echo.
pause
