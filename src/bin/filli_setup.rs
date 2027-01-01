#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use axum::{
    extract::State,
    http::header,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fs;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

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

#[derive(Debug, Clone, Deserialize)]
struct SetupOptions {
    install_dir: String,
    install_dependencies: bool,
    desktop_shortcut: bool,
    start_menu_shortcut: bool,
    launch_after: bool,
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

fn run_install_blocking(opts: SetupOptions, state: Arc<Mutex<SetupProgress>>) {
    let push = |pct: u8, step: &str, log: &str| {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.progress = pct;
            g.step = step.to_string();
            if !log.is_empty() {
                g.logs.push(log.to_string());
            }
        }
    };

    let target = PathBuf::from(opts.install_dir.trim());
    push(10, "Kurulum dizini ve fili_data hazırlanıyor...", &format!("Hedef klasör: {}", target.display()));

    let fili_data = target.join("fili_data").join("databases");
    if let Err(e) = fs::create_dir_all(&fili_data) {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.running = false;
            g.error = Some(format!("Kurulum klasörü oluşturulamadı: {}", e));
        }
        return;
    }

    let _ = no_win_cmd("icacls")
        .arg(target.join("fili_data"))
        .args(["/grant", "*S-1-5-32-545:(OI)(CI)M", "/T", "/Q"])
        .output();

    if opts.install_dependencies {
        push(28, "Sistem bağımlılıkları kontrol ediliyor...", "VC++ Runtime, WebView2 ve OpenSSH doğrulanıyor...");
        if !Path::new(r"C:\Windows\System32\vcruntime140.dll").exists() {
            push(35, "Visual C++ Redistributable yükleniyor...", "winget: Microsoft.VCRedist.2015+.x64");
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
            push(35, "Visual C++ Redistributable hazır.", "✓ vcruntime140.dll doğrulandı.");
        }

        let edge_ok = Path::new(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe").exists()
            || Path::new(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe").exists();
        if !edge_ok {
            push(45, "Edge WebView2 çalışma zamanı yükleniyor...", "winget: Microsoft.EdgeWebView2Runtime");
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
            push(45, "Edge masaüstü çalışma zamanı hazır.", "✓ Microsoft Edge doğrulandı.");
        }

        if no_win_cmd("ssh").arg("-V").output().is_err() {
            push(55, "OpenSSH istemcisi yükleniyor...", "OpenSSH Client etkinleştiriliyor...");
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
            push(55, "OpenSSH istemcisi hazır.", "✓ ssh.exe doğrulandı.");
        }
    }

    push(68, "Filli v1.0.3 dosyaları kopyalanıyor...", "filli.exe, LICENSE, README.md çıkartılıyor...");
    let exe_path = target.join("filli.exe");
    if let Err(e) = fs::write(&exe_path, EMBEDDED_FILLI_EXE) {
        if let Ok(mut g) = state.blocking_lock_safe() {
            g.running = false;
            g.error = Some(format!("filli.exe yazılamadı (uygulama açıksa kapatın): {}", e));
        }
        return;
    }
    let _ = fs::write(target.join("LICENSE"), EMBEDDED_LICENSE);
    let _ = fs::write(target.join("README.md"), EMBEDDED_README);
    let _ = fs::write(target.join("bagimliliklari_yukle.cmd"), EMBEDDED_DEPS_CMD);
    let ico_path = target.join("filli.ico");
    let _ = fs::write(&ico_path, EMBEDDED_ICON);

    // Uninstaller script (handles spaces, Unicode/Turkish chars, OneDrive Desktop, and locked handles)
    let uninstall_cmd = target.join("uninstall.cmd");
    let uninst_content = [
        "@echo off",
        "setlocal",
        "chcp 65001 >nul",
        "echo Filli kaldiriliyor...",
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
        "echo Filli dosyalari siliniyor...",
        "exit /b 0",
        "",
    ]
    .join("\r\n");
    let _ = fs::write(&uninstall_cmd, uninst_content);

    push(84, "Kısayollar ve Windows Uygulama Kaydı oluşturuluyor...", "Kısayollar yapılandırılıyor...");
    let ps_shortcuts = format!(
        r#"
        $WshShell = New-Object -ComObject WScript.Shell
        if (${desktop}) {{
            $DesktopPath = [Environment]::GetFolderPath('Desktop')
            $S = $WshShell.CreateShortcut("$DesktopPath\Filli.lnk")
            $S.TargetPath = '{exe}'
            $S.IconLocation = '{ico},0'
            $S.WorkingDirectory = '{dir}'
            $S.Description = 'Filli - Modern Evrensel SQL Yoneticisi'
            $S.Save()
        }}
        if (${startmenu}) {{
            $StartDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Filli'
            New-Item -ItemType Directory -Force -Path $StartDir | Out-Null
            $S2 = $WshShell.CreateShortcut("$StartDir\Filli.lnk")
            $S2.TargetPath = '{exe}'
            $S2.IconLocation = '{ico},0'
            $S2.WorkingDirectory = '{dir}'
            $S2.Description = 'Filli - Modern Evrensel SQL Yoneticisi'
            $S2.Save()
        }}
        $RegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Filli'
        New-Item -Path $RegPath -Force | Out-Null
        Set-ItemProperty -Path $RegPath -Name 'DisplayName' -Value 'Filli'
        Set-ItemProperty -Path $RegPath -Name 'DisplayVersion' -Value '1.0.3'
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
        g.step = "Filli v1.0.3 başarıyla kuruldu!".to_string();
        g.installed_exe = Some(exe_path.to_string_lossy().to_string());
        g.logs.push("✓ Kurulum başarıyla tamamlandı!".to_string());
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

const WIZARD_HTML: &str = r#"<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8"/>
<link rel="icon" type="image/x-icon" href="/favicon.ico"/>
<title>Filli Kurulum Sihirbazı</title>
<style>
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
  body { margin: 0; background: #0b1120; color: #f1f5f9; display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
  .header { padding: 20px 24px; background: linear-gradient(135deg, #1e3a8a, #0f172a); border-bottom: 1px solid #1e293b; display: flex; align-items: center; gap: 14px; }
  .logo { width: 42px; height: 42px; border-radius: 10px; background: #2563eb; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 20px; color: white; }
  .title { font-size: 17px; font-weight: 700; margin: 0; }
  .sub { font-size: 12px; color: #94a3b8; margin: 2px 0 0; }
  .content { flex: 1; padding: 20px 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
  label.lbl { font-size: 12px; color: #cbd5e1; display: block; margin-bottom: 5px; font-weight: 600; }
  input[type=text] { width: 100%; padding: 9px 11px; border-radius: 7px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 12.5px; font-family: Consolas, monospace; }
  .checks { background: #111827; border: 1px solid #1f2937; border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 9px; font-size: 12.5px; }
  .checks label { display: flex; align-items: center; gap: 9px; cursor: pointer; }
  .bar-wrap { background: #1e293b; height: 8px; border-radius: 99px; overflow: hidden; }
  .bar { background: #3b82f6; height: 100%; width: 0%; transition: width .25s; }
  .logs { background: #020617; border: 1px solid #1e293b; border-radius: 7px; padding: 10px; font-family: Consolas, monospace; font-size: 11px; color: #34d399; height: 105px; overflow-y: auto; white-space: pre-wrap; }
  .footer { padding: 14px 24px; border-top: 1px solid #1e293b; background: #0f172a; display: flex; justify-content: space-between; align-items: center; }
  button { padding: 9px 18px; border-radius: 7px; border: none; font-weight: 600; font-size: 13px; cursor: pointer; }
  .btn-sec { background: #1e293b; color: #cbd5e1; }
  .btn-pri { background: #2563eb; color: white; }
  .btn-pri:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
</head>
<body>
  <div class="header">
    <div class="logo">F</div>
    <div>
      <h1 class="title">Filli v1.0.3 Kurulum Sihirbazı</h1>
      <p class="sub">Evrensel SQL Yöneticisi (PostgreSQL, MySQL, MariaDB, SQLite, MSSQL, ClickHouse, CockroachDB)</p>
    </div>
  </div>
  <div class="content">
    <div>
      <label class="lbl">Kurulum Klasörü (fili_data bu klasörde oluşturulur)</label>
      <input type="text" id="dir" />
    </div>
    <div class="checks">
      <label><input type="checkbox" id="deps" checked /> Gerekli bağımlılıkları doğrula ve eksikse otomatik yükle (VC++ Runtime, Edge WebView2, OpenSSH)</label>
      <label><input type="checkbox" id="desk" checked /> Masaüstü kısayolu oluştur</label>
      <label><input type="checkbox" id="menu" checked /> Başlat Menüsü kısayolu ve Uygulama Kaldırıcı ekle</label>
      <label><input type="checkbox" id="launch" checked /> Kurulum tamamlandığında Filli'yi başlat</label>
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
    <button class="btn-sec" onclick="quitSetup()">Kapat</button>
    <button class="btn-pri" id="installBtn" onclick="startInstall()">Kurulumu Başlat</button>
  </div>
<script>
  fetch('/api/defaults').then(r=>r.json()).then(d=>{ document.getElementById('dir').value = d.install_dir; });
  async function startInstall() {
    document.getElementById('installBtn').disabled = true;
    document.getElementById('progBox').style.display = 'flex';
    await fetch('/api/install', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        install_dir: document.getElementById('dir').value,
        install_dependencies: document.getElementById('deps').checked,
        desktop_shortcut: document.getElementById('desk').checked,
        start_menu_shortcut: document.getElementById('menu').checked,
        launch_after: document.getElementById('launch').checked
      })
    });
    const timer = setInterval(async () => {
      const s = await (await fetch('/api/status')).json();
      document.getElementById('stepTxt').textContent = s.error ? ('Hata: ' + s.error) : s.step;
      document.getElementById('pctTxt').textContent = s.progress + '%';
      document.getElementById('bar').style.width = s.progress + '%';
      document.getElementById('logs').textContent = s.logs.join('\n');
      if (s.done || s.error) {
        clearInterval(timer);
        if (s.done) {
          document.getElementById('installBtn').textContent = 'Tamamlandı - Kapat';
          document.getElementById('installBtn').disabled = false;
          document.getElementById('installBtn').onclick = quitSetup;
        } else {
          document.getElementById('installBtn').disabled = false;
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
"#;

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
                .arg("--window-size=640,560")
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
    for i in 0..args.len() {
        if args[i] == "--dir" {
            if let Some(d) = args.get(i + 1) {
                custom_dir = d.clone();
            }
        }
    }

    let progress = Arc::new(Mutex::new(SetupProgress {
        running: false,
        done: false,
        progress: 0,
        step: "Hazır".to_string(),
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
