#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use axum::{
    extract::State,
    http::header,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const APP_VERSION: &str = "1.0.6";
const EMBEDDED_FILLI_EXE: &[u8] = include_bytes!("../../target/release/filli.exe");
const EMBEDDED_LICENSE: &[u8] = include_bytes!("../../LICENSE");
const EMBEDDED_README: &[u8] = include_bytes!("../../README.md");
const EMBEDDED_DEPS_CMD: &[u8] = include_bytes!("../../scripts/bagimliliklari_yukle.cmd");
const EMBEDDED_ICON: &[u8] = include_bytes!("../../assets/filli.ico");

fn no_win_cmd(prog: &str) -> Command {
    let mut c = Command::new(prog);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(CREATE_NO_WINDOW);
    }
    c
}

fn default_install_dir() -> String {
    let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| r"C:\Filli".to_string());
    Path::new(&base)
        .join("Programs")
        .join("Filli")
        .to_string_lossy()
        .to_string()
}

fn default_lang() -> String {
    "tr".to_string()
}

#[derive(Debug, Clone, Deserialize)]
struct SetupOptions {
    install_dir: String,
    install_dependencies: bool,
    desktop_shortcut: bool,
    start_menu_shortcut: bool,
    launch_after: bool,
    #[serde(default = "default_lang")]
    language: String,
}

#[derive(Debug, Clone, Serialize)]
struct SetupProgress {
    running: bool,
    done: bool,
    progress: u8,
    step: String,
    logs: Vec<String>,
    error: Option<String>,
    installed_exe: Option<String>,
}

#[derive(Clone)]
struct WizardState {
    progress: Arc<Mutex<SetupProgress>>,
}

/// Persists the language selected in the setup wizard into `fili_data/fili_data.json`
/// while preserving any existing connections, drafts, history, or user settings on upgrade.
fn write_initial_language(target: &Path, lang: &str) {
    let chosen = if lang.eq_ignore_ascii_case("en") {
        "en"
    } else {
        "tr"
    };
    let data_file = target.join("fili_data").join("fili_data.json");
    let mut doc: Value = fs::read_to_string(&data_file)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .filter(|v: &Value| v.is_object())
        .unwrap_or_else(|| {
            json!({
                "version": APP_VERSION,
                "settings": {},
                "connections": [],
                "history": [],
                "sql_drafts": {}
            })
        });

    if let Some(root) = doc.as_object_mut() {
        root.insert("version".to_string(), Value::String(APP_VERSION.to_string()));
        let settings_val = root
            .entry("settings".to_string())
            .or_insert_with(|| json!({}));
        if !settings_val.is_object() {
            *settings_val = json!({});
        }
        if let Some(settings_obj) = settings_val.as_object_mut() {
            settings_obj.insert("language".to_string(), Value::String(chosen.to_string()));
        }
    }

    if let Ok(pretty) = serde_json::to_string_pretty(&doc) {
        let _ = fs::write(&data_file, pretty);
    }
}

fn run_install_blocking(opts: SetupOptions, state: Arc<Mutex<SetupProgress>>) {
    let en = opts.language.eq_ignore_ascii_case("en");
    let msg = |tr_s: &str, en_s: &str| -> String {
        if en { en_s.to_string() } else { tr_s.to_string() }
    };

    let push = |pct: u8, step: String, log: String| {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.progress = pct;
            g.step = step;
            if !log.is_empty() {
                g.logs.push(log);
            }
        }
    };

    let target = PathBuf::from(opts.install_dir.trim());
    push(
        10,
        msg(
            "Kurulum dizini ve fili_data hazırlanıyor...",
            "Preparing installation folder and fili_data...",
        ),
        if en {
            format!("Target folder: {} • Language: English", target.display())
        } else {
            format!("Hedef klasör: {} • Dil: Türkçe", target.display())
        },
    );

    let fili_data = target.join("fili_data").join("databases");
    if let Err(e) = fs::create_dir_all(&fili_data) {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.running = false;
            g.error = Some(if en {
                format!("Could not create installation folder: {}", e)
            } else {
                format!("Kurulum klasörü oluşturulamadı: {}", e)
            });
        }
        return;
    }

    if opts.install_dependencies {
        push(
            28,
            msg(
                "Sistem bağımlılıkları kontrol ediliyor...",
                "Checking system dependencies...",
            ),
            msg(
                "VC++ Runtime, WebView2 ve OpenSSH doğrulanıyor...",
                "Verifying VC++ Runtime, WebView2, and OpenSSH...",
            ),
        );
        if !Path::new(r"C:\Windows\System32\vcruntime140.dll").exists() {
            push(
                35,
                msg(
                    "Visual C++ Redistributable yükleniyor...",
                    "Installing Visual C++ Redistributable...",
                ),
                "winget: Microsoft.VCRedist.2015+.x64".to_string(),
            );
            let _ = no_win_cmd("winget")
                .args([
                    "install",
                    "-e",
                    "--id",
                    "Microsoft.VCRedist.2015+.x64",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                    "--silent",
                ])
                .output();
        } else {
            push(
                35,
                msg("Visual C++ Redistributable hazır.", "Visual C++ Redistributable ready."),
                msg("✓ vcruntime140.dll doğrulandı.", "✓ vcruntime140.dll verified."),
            );
        }

        let edge_ok = Path::new(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe").exists()
            || Path::new(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe").exists();
        if !edge_ok {
            push(
                45,
                msg(
                    "Edge WebView2 çalışma zamanı yükleniyor...",
                    "Installing Edge WebView2 Runtime...",
                ),
                "winget: Microsoft.EdgeWebView2Runtime".to_string(),
            );
            let _ = no_win_cmd("winget")
                .args([
                    "install",
                    "-e",
                    "--id",
                    "Microsoft.EdgeWebView2Runtime",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                    "--silent",
                ])
                .output();
        } else {
            push(
                45,
                msg("Edge masaüstü çalışma zamanı hazır.", "Edge desktop runtime ready."),
                msg("✓ Microsoft Edge doğrulandı.", "✓ Microsoft Edge verified."),
            );
        }

        if no_win_cmd("ssh").arg("-V").output().is_err() {
            push(
                55,
                msg("OpenSSH istemcisi yükleniyor...", "Installing OpenSSH Client..."),
                msg("OpenSSH Client etkinleştiriliyor...", "Enabling OpenSSH Client..."),
            );
            let _ = no_win_cmd("winget")
                .args([
                    "install",
                    "-e",
                    "--id",
                    "Microsoft.OpenSSH.Beta",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                    "--silent",
                ])
                .output();
        } else {
            push(
                55,
                msg("OpenSSH istemcisi hazır.", "OpenSSH client ready."),
                msg("✓ ssh.exe doğrulandı.", "✓ ssh.exe verified."),
            );
        }
    }

    push(
        68,
        if en {
            format!("Copying Filli v{} files...", APP_VERSION)
        } else {
            format!("Filli v{} dosyaları kopyalanıyor...", APP_VERSION)
        },
        msg(
            "filli.exe, LICENSE, README.md ve dil yapılandırması yazılıyor...",
            "Extracting filli.exe, LICENSE, README.md, and language configuration...",
        ),
    );
    let exe_path = target.join("filli.exe");
    if let Err(e) = fs::write(&exe_path, EMBEDDED_FILLI_EXE) {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.running = false;
            g.error = Some(if en {
                format!("Could not write filli.exe (close Filli if it is running): {}", e)
            } else {
                format!("filli.exe yazılamadı (uygulama açıksa kapatın): {}", e)
            });
        }
        return;
    }
    let _ = fs::write(target.join("LICENSE"), EMBEDDED_LICENSE);
    let _ = fs::write(target.join("README.md"), EMBEDDED_README);
    let _ = fs::write(target.join("bagimliliklari_yukle.cmd"), EMBEDDED_DEPS_CMD);
    let ico_path = target.join("filli.ico");
    let _ = fs::write(&ico_path, EMBEDDED_ICON);

    // Save selected language into fili_data/fili_data.json so Filli starts in the chosen language
    write_initial_language(&target, &opts.language);

    // Uninstaller script
    let uninstall_cmd = target.join("uninstall.cmd");
    let uninst_content = [
        "@echo off",
        "setlocal",
        "chcp 65001 >nul",
        if en { "echo Uninstalling Filli..." } else { "echo Filli kaldiriliyor..." },
        "set \"FILLI_UNINSTALL_DIR=%~dp0\"",
        "if \"%FILLI_UNINSTALL_DIR:~-1%\"==\"\\\" set \"FILLI_UNINSTALL_DIR=%FILLI_UNINSTALL_DIR:~0,-1%\"",
        "if not defined FILLI_UNINSTALL_DIR exit /b 1",
        "if not exist \"%FILLI_UNINSTALL_DIR%\\uninstall.cmd\" exit /b 1",
        "taskkill /F /T /IM filli.exe >nul 2>&1",
        "ping 127.0.0.1 -n 2 >nul",
        "del /F /Q \"%USERPROFILE%\\Desktop\\Filli.lnk\" >nul 2>&1",
        "rmdir /S /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Filli\" >nul 2>&1",
        "reg delete \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Filli\" /f >nul 2>&1",
        "cd /d \"%TEMP%\"",
        "set \"FILLI_PS_CLEAN=Start-Sleep -Milliseconds 800; $d=[Environment]::GetFolderPath('Desktop'); Remove-Item -LiteralPath (Join-Path $d 'Filli.lnk') -Force -ErrorAction SilentlyContinue; $p=Join-Path ([Environment]::GetFolderPath('Programs')) 'Filli'; Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue; $t=$env:FILLI_UNINSTALL_DIR; if ($t -and $t.Length -gt 6 -and (Test-Path -LiteralPath $t)) { for ($i=0; $i -lt 12; $i++) { Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction SilentlyContinue; if (-not (Test-Path -LiteralPath $t)) { break }; Start-Sleep -Milliseconds 500 } }\"",
        "start \"\" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command \"%FILLI_PS_CLEAN%\"",
        if en { "echo Removing Filli files..." } else { "echo Filli dosyalari siliniyor..." },
        "exit /b 0",
        "",
    ]
    .join("\r\n");
    let _ = fs::write(&uninstall_cmd, uninst_content);

    push(
        84,
        msg(
            "Kısayollar ve Windows Uygulama Kaydı oluşturuluyor...",
            "Creating shortcuts and Windows Uninstall registration...",
        ),
        msg("Kısayollar yapılandırılıyor...", "Configuring shortcuts..."),
    );
    let shortcut_desc = if en {
        "Filli - Modern Universal SQL Manager"
    } else {
        "Filli - Modern Evrensel SQL Yoneticisi"
    };
    let ps_shortcuts = format!(
        r#"
        $WshShell = New-Object -ComObject WScript.Shell
        if (${desktop}) {{
            $DesktopPath = [Environment]::GetFolderPath('Desktop')
            $S = $WshShell.CreateShortcut("$DesktopPath\Filli.lnk")
            $S.TargetPath = '{exe}'
            $S.IconLocation = '{ico},0'
            $S.WorkingDirectory = '{dir}'
            $S.Description = '{desc}'
            $S.Save()
        }}
        if (${startmenu}) {{
            $StartDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Filli'
            New-Item -ItemType Directory -Force -Path $StartDir | Out-Null
            $S2 = $WshShell.CreateShortcut("$StartDir\Filli.lnk")
            $S2.TargetPath = '{exe}'
            $S2.IconLocation = '{ico},0'
            $S2.WorkingDirectory = '{dir}'
            $S2.Description = '{desc}'
            $S2.Save()
        }}
        $RegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Filli'
        New-Item -Path $RegPath -Force | Out-Null
        Set-ItemProperty -Path $RegPath -Name 'DisplayName' -Value 'Filli'
        Set-ItemProperty -Path $RegPath -Name 'DisplayVersion' -Value '{ver}'
        Set-ItemProperty -Path $RegPath -Name 'Publisher' -Value 'Hikmet Yurtseven'
        Set-ItemProperty -Path $RegPath -Name 'DisplayIcon' -Value '{ico}'
        Set-ItemProperty -Path $RegPath -Name 'InstallLocation' -Value '{dir}'
        Set-ItemProperty -Path $RegPath -Name 'UninstallString' -Value '"{uninst}"'
        Set-ItemProperty -Path $RegPath -Name 'NoModify' -Value 1 -Type DWord
        Set-ItemProperty -Path $RegPath -Name 'NoRepair' -Value 1 -Type DWord
        "#,
        desktop = if opts.desktop_shortcut { "true" } else { "false" },
        startmenu = if opts.start_menu_shortcut { "true" } else { "false" },
        exe = exe_path.display(),
        ico = ico_path.display(),
        dir = target.display(),
        desc = shortcut_desc,
        ver = APP_VERSION,
        uninst = uninstall_cmd.display(),
    );
    let _ = no_win_cmd("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_shortcuts])
        .output();

    if opts.launch_after {
        let _ = no_win_cmd(&exe_path.to_string_lossy())
            .current_dir(&target)
            .spawn();
    }

    if let Ok(mut g) = state.blocking_lock_safe() {
        g.running = false;
        g.done = true;
        g.progress = 100;
        g.step = if en {
            format!("Filli v{} installed successfully!", APP_VERSION)
        } else {
            format!("Filli v{} başarıyla kuruldu!", APP_VERSION)
        };
        g.installed_exe = Some(exe_path.to_string_lossy().to_string());
        g.logs.push(msg(
            "✓ Kurulum başarıyla tamamlandı! (Dil: Türkçe)",
            "✓ Installation completed successfully! (Language: English)",
        ));
    }
}

trait BlockingLockExt<T> {
    fn blocking_lock_safe(&self) -> Result<tokio::sync::MutexGuard<'_, T>, ()>;
}

impl<T> BlockingLockExt<T> for Mutex<T> {
    fn blocking_lock_safe(&self) -> Result<tokio::sync::MutexGuard<'_, T>, ()> {
        Ok(self.blocking_lock())
    }
}

const WIZARD_HTML: &str = r##"<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8"/>
<link rel="icon" type="image/x-icon" href="/favicon.ico"/>
<title>Filli Setup Wizard</title>
<style>
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  body {
    margin: 0;
    background:
      radial-gradient(50rem 36rem at 8% 0%, rgba(99, 102, 241, 0.34), transparent 60%),
      radial-gradient(45rem 30rem at 95% 15%, rgba(14, 165, 233, 0.28), transparent 60%),
      radial-gradient(40rem 35rem at 80% 100%, rgba(236, 72, 153, 0.22), transparent 60%),
      #090e1d;
    color: #f1f5f9;
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
  }
  .header {
    padding: 18px 22px;
    background: rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(20px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .logo {
    width: 44px; height: 44px; border-radius: 13px;
    background: linear-gradient(135deg, #3b82f6, #1d4ed8);
    box-shadow: 0 8px 22px rgba(37, 99, 235, 0.45), inset 0 1px 0 rgba(255,255,255,0.35);
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 20px; color: white; flex-shrink: 0;
  }
  .hdr-text { flex: 1; min-width: 0; }
  .title { font-size: 16.5px; font-weight: 700; margin: 0; }
  .sub { font-size: 11.5px; color: #94a3b8; margin: 3px 0 0; }
  .lang-switch { display: flex; gap: 6px; flex-shrink: 0; }
  .lang-btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 10px; border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1; font-size: 11.5px; font-weight: 600; cursor: pointer;
    transition: all 0.16s ease;
  }
  .lang-btn:hover { background: rgba(255, 255, 255, 0.13); color: #fff; }
  .lang-btn.active {
    background: rgba(59, 130, 246, 0.28);
    border-color: rgba(96, 165, 250, 0.85);
    color: #fff;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.22);
  }
  .flag { width: 20px; height: 14px; border-radius: 3px; display: block; box-shadow: 0 1px 2px rgba(0,0,0,0.4); }
  .content { flex: 1; padding: 20px 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
  label.lbl { font-size: 12px; color: #cbd5e1; display: block; margin-bottom: 6px; font-weight: 600; }
  input[type=text] {
    width: 100%; padding: 10px 12px; border-radius: 11px;
    border: 1px solid rgba(255,255,255,0.16);
    background: rgba(15, 23, 42, 0.72); color: #f8fafc;
    font-size: 12.5px; font-family: Consolas, monospace; outline: none;
  }
  input[type=text]:focus { border-color: #60a5fa; box-shadow: 0 0 0 3px rgba(59,130,246,0.2); }
  .checks {
    background: rgba(255, 255, 255, 0.05);
    backdrop-filter: blur(16px);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 14px; padding: 13px 15px;
    display: flex; flex-direction: column; gap: 10px; font-size: 12.5px;
  }
  .checks label { display: flex; align-items: center; gap: 9px; cursor: pointer; }
  .lang-note {
    font-size: 11.5px; color: #93c5fd;
    background: rgba(59, 130, 246, 0.12);
    border: 1px solid rgba(96, 165, 250, 0.28);
    border-radius: 11px; padding: 8px 12px;
  }
  .bar-wrap { background: rgba(255,255,255,0.1); height: 9px; border-radius: 99px; overflow: hidden; }
  .bar { background: linear-gradient(90deg, #3b82f6, #38bdf8); height: 100%; width: 0%; transition: width .25s; }
  .logs {
    background: rgba(2, 6, 23, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 11px; padding: 10px 12px;
    font-family: Consolas, monospace; font-size: 11px; color: #34d399;
    height: 100px; overflow-y: auto; white-space: pre-wrap;
  }
  .footer {
    padding: 14px 24px;
    border-top: 1px solid rgba(255,255,255,0.12);
    background: rgba(15, 23, 42, 0.65);
    backdrop-filter: blur(18px);
    display: flex; justify-content: space-between; align-items: center;
  }
  button.act { padding: 9px 18px; border-radius: 11px; border: none; font-weight: 600; font-size: 13px; cursor: pointer; transition: all .15s; }
  .btn-sec { background: rgba(255,255,255,0.1); color: #e2e8f0; }
  .btn-sec:hover { background: rgba(255,255,255,0.16); }
  .btn-pri {
    background: linear-gradient(135deg, #3b82f6, #2563eb);
    color: white;
    box-shadow: 0 8px 20px -6px rgba(37,99,235,0.75);
  }
  .btn-pri:hover:not(:disabled) { filter: brightness(1.08); }
  .btn-pri:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
</head>
<body>
  <div class="header">
    <div class="logo">F</div>
    <div class="hdr-text">
      <h1 class="title" id="tTitle">Filli v1.0.6 Kurulum Sihirbazı</h1>
      <p class="sub" id="tSub">Evrensel SQL Yöneticisi (PostgreSQL, MySQL, MariaDB, SQLite, MSSQL, ClickHouse, CockroachDB)</p>
    </div>
    <div class="lang-switch">
      <button type="button" class="lang-btn active" id="btnTr" onclick="setLang('tr')" title="Türkçe">
        <svg class="flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#E30A17"/><circle cx="10.6" cy="10" r="5" fill="#fff"/><circle cx="12" cy="10" r="4" fill="#E30A17"/><polygon fill="#fff" points="18.1,10 16.274,10.635 16.234,12.568 15.066,11.027 13.216,11.588 14.32,10 13.216,8.412 15.066,8.973 16.234,7.432 16.274,9.365"/></svg>
        TR
      </button>
      <button type="button" class="lang-btn" id="btnEn" onclick="setLang('en')" title="English">
        <svg class="flag" viewBox="0 0 60 40"><rect width="60" height="40" fill="#012169"/><path d="M0,0 L60,40 M60,0 L0,40" stroke="#fff" stroke-width="7"/><path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" stroke-width="2.6"/><rect x="24" width="12" height="40" fill="#fff"/><rect y="14" width="60" height="12" fill="#fff"/><rect x="26.5" width="7" height="40" fill="#C8102E"/><rect y="16.5" width="60" height="7" fill="#C8102E"/></svg>
        EN
      </button>
    </div>
  </div>
  <div class="content">
    <div class="lang-note" id="tLangNote">Kurulum dili: Türkçe — Filli de otomatik olarak Türkçe kurulacaktır.</div>
    <div>
      <label class="lbl" id="tDirLbl">Kurulum Klasörü (fili_data bu klasörde oluşturulur)</label>
      <input type="text" id="dir" />
    </div>
    <div class="checks">
      <label><input type="checkbox" id="deps" checked /> <span id="tDeps">Gerekli bağımlılıkları doğrula ve eksikse otomatik yükle (VC++ Runtime, Edge WebView2, OpenSSH)</span></label>
      <label><input type="checkbox" id="desk" checked /> <span id="tDesk">Masaüstü kısayolu oluştur</span></label>
      <label><input type="checkbox" id="menu" checked /> <span id="tMenu">Başlat Menüsü kısayolu ve Uygulama Kaldırıcı ekle</span></label>
      <label><input type="checkbox" id="launch" checked /> <span id="tLaunch">Kurulum tamamlandığında Filli'yi başlat</span></label>
    </div>
    <div id="progBox" style="display:none; flex-direction:column; gap:8px;">
      <div style="display:flex; justify-content:space-between; font-size:12px;">
        <span id="stepTxt">Hazırlanıyor...</span>
        <span id="pctTxt">0%</span>
      </div>
      <div class="bar-wrap"><div class="bar" id="bar"></div></div>
      <div class="logs" id="logs"></div>
    </div>
  </div>
  <div class="footer">
    <button class="act btn-sec" id="closeBtn" onclick="quitSetup()">Kapat</button>
    <button class="act btn-pri" id="installBtn" onclick="startInstall()">Kurulumu Başlat</button>
  </div>
<script>
  const I18N = {
    tr: {
      docTitle: 'Filli Kurulum Sihirbazı',
      title: 'Filli v1.0.6 Kurulum Sihirbazı',
      sub: 'Evrensel SQL Yöneticisi (PostgreSQL, MySQL, MariaDB, SQLite, MSSQL, ClickHouse, CockroachDB)',
      langNote: 'Kurulum dili: Türkçe — Filli de otomatik olarak Türkçe kurulacaktır.',
      dirLbl: 'Kurulum Klasörü (fili_data bu klasörde oluşturulur)',
      deps: 'Gerekli bağımlılıkları doğrula ve eksikse otomatik yükle (VC++ Runtime, Edge WebView2, OpenSSH)',
      desk: 'Masaüstü kısayolu oluştur',
      menu: 'Başlat Menüsü kısayolu ve Uygulama Kaldırıcı ekle',
      launch: "Kurulum tamamlandığında Filli'yi başlat",
      prep: 'Hazırlanıyor...',
      close: 'Kapat',
      start: 'Kurulumu Başlat',
      doneClose: 'Tamamlandı - Kapat',
      errPrefix: 'Hata: ',
    },
    en: {
      docTitle: 'Filli Setup Wizard',
      title: 'Filli v1.0.6 Setup Wizard',
      sub: 'Universal SQL Manager (PostgreSQL, MySQL, MariaDB, SQLite, MSSQL, ClickHouse, CockroachDB)',
      langNote: 'Installer language: English — Filli will also be installed and launched in English.',
      dirLbl: 'Installation Folder (fili_data is created inside this folder)',
      deps: 'Verify and automatically install missing dependencies (VC++ Runtime, Edge WebView2, OpenSSH)',
      desk: 'Create Desktop shortcut',
      menu: 'Create Start Menu shortcut and Windows Uninstaller',
      launch: 'Launch Filli when installation finishes',
      prep: 'Preparing...',
      close: 'Close',
      start: 'Start Installation',
      doneClose: 'Finished - Close',
      errPrefix: 'Error: ',
    }
  };

  let curLang = (navigator.language || 'tr').toLowerCase().startsWith('tr') ? 'tr' : 'en';
  let installDone = false;

  function setLang(l) {
    curLang = l === 'en' ? 'en' : 'tr';
    const d = I18N[curLang];
    document.documentElement.lang = curLang;
    document.title = d.docTitle;
    document.getElementById('tTitle').textContent = d.title;
    document.getElementById('tSub').textContent = d.sub;
    document.getElementById('tLangNote').textContent = d.langNote;
    document.getElementById('tDirLbl').textContent = d.dirLbl;
    document.getElementById('tDeps').textContent = d.deps;
    document.getElementById('tDesk').textContent = d.desk;
    document.getElementById('tMenu').textContent = d.menu;
    document.getElementById('tLaunch').textContent = d.launch;
    document.getElementById('closeBtn').textContent = d.close;
    document.getElementById('installBtn').textContent = installDone ? d.doneClose : d.start;
    document.getElementById('btnTr').classList.toggle('active', curLang === 'tr');
    document.getElementById('btnEn').classList.toggle('active', curLang === 'en');
  }
  setLang(curLang);

  fetch('/api/defaults').then(r=>r.json()).then(d=>{ document.getElementById('dir').value = d.install_dir; });

  async function startInstall() {
    const d = I18N[curLang];
    document.getElementById('installBtn').disabled = true;
    document.getElementById('btnTr').disabled = true;
    document.getElementById('btnEn').disabled = true;
    document.getElementById('stepTxt').textContent = d.prep;
    document.getElementById('progBox').style.display = 'flex';
    await fetch('/api/install', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        install_dir: document.getElementById('dir').value,
        install_dependencies: document.getElementById('deps').checked,
        desktop_shortcut: document.getElementById('desk').checked,
        start_menu_shortcut: document.getElementById('menu').checked,
        launch_after: document.getElementById('launch').checked,
        language: curLang
      })
    });
    const timer = setInterval(async () => {
      const s = await (await fetch('/api/status')).json();
      document.getElementById('stepTxt').textContent = s.error ? (I18N[curLang].errPrefix + s.error) : s.step;
      document.getElementById('pctTxt').textContent = s.progress + '%';
      document.getElementById('bar').style.width = s.progress + '%';
      document.getElementById('logs').textContent = s.logs.join('\n');
      if (s.done || s.error) {
        clearInterval(timer);
        if (s.done) {
          installDone = true;
          document.getElementById('installBtn').textContent = I18N[curLang].doneClose;
          document.getElementById('installBtn').disabled = false;
          document.getElementById('installBtn').onclick = quitSetup;
        } else {
          document.getElementById('installBtn').disabled = false;
          document.getElementById('btnTr').disabled = false;
          document.getElementById('btnEn').disabled = false;
        }
      }
    }, 500);
  }
  async function quitSetup() {
    try { await fetch('/api/quit', {method:'POST'}); } catch(e) {}
    window.close();
  }
</script>
</body>
</html>
"##;

fn open_wizard_window(url: &str) {
    let candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ];
    for exe in candidates {
        if Path::new(exe).exists() {
            if no_win_cmd(exe)
                .arg(format!("--app={}", url))
                .arg("--window-size=680,600")
                .arg("--disable-extensions")
                .spawn()
                .is_ok()
            {
                return;
            }
        }
    }
    let _ = no_win_cmd("cmd").args(["/C", "start", "", url]).spawn();
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let silent = args.iter().any(|a| a == "--silent" || a == "/S");
    let mut custom_dir = default_install_dir();
    let mut custom_lang = default_lang();
    for i in 0..args.len() {
        if args[i] == "--dir" {
            if let Some(d) = args.get(i + 1) {
                custom_dir = d.clone();
            }
        } else if args[i] == "--lang" {
            if let Some(l) = args.get(i + 1) {
                custom_lang = l.clone();
            }
        }
    }

    let progress = Arc::new(Mutex::new(SetupProgress {
        running: false,
        done: false,
        progress: 0,
        step: "Ready".to_string(),
        logs: vec![],
        error: None,
        installed_exe: None,
    }));

    if silent {
        let p = progress.clone();
        tokio::task::spawn_blocking(move || {
            run_install_blocking(
                SetupOptions {
                    install_dir: custom_dir,
                    install_dependencies: true,
                    desktop_shortcut: false,
                    start_menu_shortcut: false,
                    launch_after: false,
                    language: custom_lang,
                },
                p,
            );
        })
        .await?;
        let g = progress.lock().await;
        if g.error.is_some() {
            std::process::exit(1);
        }
        return Ok(());
    }

    let state = WizardState { progress };
    let app = Router::new()
        .route(
            "/",
            get(|| async { ([(header::CONTENT_TYPE, "text/html; charset=utf-8")], WIZARD_HTML) }),
        )
        .route(
            "/favicon.ico",
            get(|| async { ([(header::CONTENT_TYPE, "image/x-icon")], EMBEDDED_ICON) }),
        )
        .route(
            "/api/defaults",
            get(|| async { Json(json!({ "install_dir": default_install_dir() })) }),
        )
        .route(
            "/api/status",
            get(|State(st): State<WizardState>| async move {
                let g = st.progress.lock().await;
                Json(g.clone())
            }),
        )
        .route(
            "/api/install",
            post(
                |State(st): State<WizardState>, Json(opts): Json<SetupOptions>| async move {
                    {
                        let mut g = st.progress.lock().await;
                        if g.running {
                            return Json(json!({ "ok": false })).into_response();
                        }
                        g.running = true;
                        g.done = false;
                        g.error = None;
                        g.logs.clear();
                    }
                    let p = st.progress.clone();
                    tokio::task::spawn_blocking(move || run_install_blocking(opts, p));
                    Json(json!({ "ok": true })).into_response()
                },
            ),
        )
        .route(
            "/api/quit",
            post(|| async {
                tokio::spawn(async {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    std::process::exit(0);
                });
                Json(json!({ "ok": true }))
            }),
        )
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).await?;
    let url = format!("http://{}", listener.local_addr()?);
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(180)).await;
        open_wizard_window(&url);
    });

    axum::serve(listener, app).await?;
    Ok(())
}
