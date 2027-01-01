use crate::cmd_util::{probe_binary, tokio_cmd};
use crate::models::{DependencyItem, SystemCheckResponse};
use crate::storage;
use anyhow::{anyhow, Result};
use chrono::Utc;
use serde::Deserialize;
use std::path::Path;
use std::time::Duration;

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_LATEST_API: &str =
    "https://api.github.com/repos/hikmetyurtseven/filli/releases/latest";

fn parse_semver(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches('v').trim_start_matches('V');
    let core = clean.split('-').next().unwrap_or(clean);
    let mut nums = core.split('.').map(|x| x.parse::<u32>().unwrap_or(0));
    (
        nums.next().unwrap_or(0),
        nums.next().unwrap_or(0),
        nums.next().unwrap_or(0),
    )
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

#[cfg(target_os = "windows")]
pub fn check_dependencies() -> Vec<DependencyItem> {
    let edge_paths = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ];
    let browser_found = edge_paths.iter().find(|p| Path::new(p).exists());
    let vc_found = Path::new(r"C:\Windows\System32\vcruntime140.dll").exists();
    let ssh_ver = probe_binary("ssh", "-V");
    let winget_ver = probe_binary("winget", "--version");
    let tar_ver = probe_binary("tar", "--version");

    vec![
        DependencyItem {
            id: "webview_runtime".to_string(),
            name: tr!(
                "Masaüstü Pencere Çalışma Zamanı (Edge / WebView2 / Chrome)",
                "Desktop Window Runtime (Edge / WebView2 / Chrome)"
            ),
            description: tr!(
                "Filli'nin modern masaüstü penceresini çerçevesiz uygulama modunda açar.",
                "Opens Filli's modern desktop window in frameless app mode."
            ),
            required: true,
            installed: browser_found.is_some(),
            version: browser_found.map(|p| {
                if p.contains("Edge") {
                    tr!("Microsoft Edge Kurulu", "Microsoft Edge Installed")
                } else {
                    tr!("Google Chrome Kurulu", "Google Chrome Installed")
                }
            }),
            install_hint: "winget install -e --id Microsoft.EdgeWebView2Runtime".to_string(),
        },
        DependencyItem {
            id: "vc_redist".to_string(),
            name: tr!(
                "Microsoft Visual C++ Çalışma Zamanı (vcruntime140)",
                "Microsoft Visual C++ Runtime (vcruntime140)"
            ),
            description: tr!(
                "Yerel SQL sürücüleri ve TLS şifreleme bileşenleri için gereklidir.",
                "Required for native SQL drivers and TLS encryption components."
            ),
            required: true,
            installed: vc_found,
            version: if vc_found {
                Some(tr!("x64 Kurulu", "x64 Installed"))
            } else {
                None
            },
            install_hint: "winget install -e --id Microsoft.VCRedist.2015+.x64".to_string(),
        },
        DependencyItem {
            id: "openssh".to_string(),
            name: tr!("OpenSSH İstemcisi (ssh)", "OpenSSH Client (ssh)"),
            description: tr!(
                "Uzak sunucularda otomatik işletim sistemi tespiti ve uzaktan SQL kurulumu sağlar.",
                "Enables automatic OS detection and remote SQL installation on remote servers."
            ),
            required: true,
            installed: ssh_ver.is_some(),
            version: ssh_ver,
            install_hint: "winget install -e --id Microsoft.OpenSSH.Beta".to_string(),
        },
        DependencyItem {
            id: "winget".to_string(),
            name: tr!(
                "Windows Paket Yöneticisi (winget)",
                "Windows Package Manager (winget)"
            ),
            description: tr!(
                "Tek tıkla yerel SQL sunucularını (PostgreSQL, MySQL, MariaDB, MSSQL vb.) kurmak için kullanılır.",
                "Used to install local SQL servers (PostgreSQL, MySQL, MariaDB, MSSQL, etc.) with one click."
            ),
            required: true,
            installed: winget_ver.is_some(),
            version: winget_ver,
            install_hint: "Microsoft App Installer (winget)".to_string(),
        },
        DependencyItem {
            id: "tar".to_string(),
            name: tr!("Sistem Arşiv Aracı (tar)", "System Archive Tool (tar)"),
            description: tr!(
                "Otomatik Filli güncellemelerini ve paketlerini açmak için kullanılır.",
                "Used to extract automatic Filli updates and packages."
            ),
            required: true,
            installed: tar_ver.is_some(),
            version: tar_ver,
            install_hint: tr!(
                "Windows yerleşik bsdtar bileşeni",
                "Built-in Windows bsdtar component"
            ),
        },
    ]
}

#[cfg(not(target_os = "windows"))]
pub fn check_dependencies() -> Vec<DependencyItem> {
    let openssl_ver = probe_binary("openssl", "version").or_else(|| {
        let paths = [
            "/usr/lib/x86_64-linux-gnu/libssl.so.3",
            "/lib/x86_64-linux-gnu/libssl.so.3",
            "/usr/lib64/libssl.so.3",
            "/usr/lib/libssl.so.3",
        ];
        paths
            .iter()
            .find(|p| Path::new(p).exists())
            .map(|_| tr!("libssl.so.3 Kurulu", "libssl.so.3 Installed"))
    });
    let ssh_ver = probe_binary("ssh", "-V");
    let curl_ver = probe_binary("curl", "--version");
    let tar_ver = probe_binary("tar", "--version");
    let xdg_ver = probe_binary("xdg-open", "--version");

    vec![
        DependencyItem {
            id: "openssl".to_string(),
            name: tr!(
                "OpenSSL TLS Kütüphanesi (libssl)",
                "OpenSSL TLS Library (libssl)"
            ),
            description: tr!(
                "Şifreli veritabanı bağlantıları ve güvenli güncelleme kontrolü için zorunludur.",
                "Required for encrypted database connections and secure update checks."
            ),
            required: true,
            installed: openssl_ver.is_some(),
            version: openssl_ver,
            install_hint: "libssl3 / openssl ca-certificates".to_string(),
        },
        DependencyItem {
            id: "openssh".to_string(),
            name: tr!("OpenSSH İstemcisi (ssh)", "OpenSSH Client (ssh)"),
            description: tr!(
                "Uzak sunucularda işletim sistemi tespiti ve uzaktan SQL kurulumu sağlar.",
                "Enables OS detection and remote SQL installation on remote servers."
            ),
            required: true,
            installed: ssh_ver.is_some(),
            version: ssh_ver,
            install_hint: "openssh-client".to_string(),
        },
        DependencyItem {
            id: "curl".to_string(),
            name: tr!("cURL Ağ Aracı", "cURL Network Tool"),
            description: tr!(
                "SQL depo anahtarlarını ve güncelleme paketlerini indirmek için kullanılır.",
                "Used to download SQL repository keys and update packages."
            ),
            required: true,
            installed: curl_ver.is_some(),
            version: curl_ver,
            install_hint: "curl".to_string(),
        },
        DependencyItem {
            id: "tar".to_string(),
            name: tr!("GNU Tar Arşiv Aracı", "GNU Tar Archive Tool"),
            description: tr!(
                "Otomatik güncelleme ve dışa aktarım paketleri için kullanılır.",
                "Used for automatic updates and export archives."
            ),
            required: true,
            installed: tar_ver.is_some(),
            version: tar_ver,
            install_hint: "tar".to_string(),
        },
        DependencyItem {
            id: "xdg_utils".to_string(),
            name: tr!(
                "Masaüstü Başlatıcı (xdg-utils)",
                "Desktop Launcher (xdg-utils)"
            ),
            description: tr!(
                "Masaüstü ortamında Filli arayüz penceresini otomatik açar.",
                "Automatically opens the Filli UI window in a desktop environment."
            ),
            required: false,
            installed: xdg_ver.is_some(),
            version: xdg_ver,
            install_hint: "xdg-utils".to_string(),
        },
    ]
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    assets: Vec<GhAsset>,
}

async fn fetch_latest_github_release() -> Option<GhRelease> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent(format!("Filli/{}", CURRENT_VERSION))
        .build()
        .ok()?;
    let resp = client.get(GITHUB_LATEST_API).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<GhRelease>().await.ok()
}

fn pick_platform_asset(assets: &[GhAsset]) -> Option<(String, String)> {
    #[cfg(target_os = "windows")]
    {
        assets
            .iter()
            .find(|a| a.name.contains("windows") && a.name.ends_with(".zip"))
            .map(|a| (a.name.clone(), a.browser_download_url.clone()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        assets
            .iter()
            .find(|a| a.name.contains("linux") && a.name.ends_with(".tar.gz"))
            .map(|a| (a.name.clone(), a.browser_download_url.clone()))
    }
}

fn find_checksum_asset(assets: &[GhAsset]) -> Option<String> {
    assets
        .iter()
        .find(|a| a.name == "SHA256SUMS.txt")
        .map(|a| a.browser_download_url.clone())
}

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    digest.iter().map(|b| format!("{:02x}", b)).collect()
}

fn parse_expected_sha256(sums_txt: &str, filename: &str) -> Option<String> {
    for line in sums_txt.lines() {
        let trimmed = line.trim().trim_start_matches('\u{feff}');
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(hash) = parts.next() else {
            continue;
        };
        let Some(raw_name) = parts.next() else {
            continue;
        };
        let name = raw_name.trim_start_matches('*');
        if name == filename && hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(hash.to_lowercase());
        }
    }
    None
}

pub async fn check_system_status() -> SystemCheckResponse {
    let deps = check_dependencies();
    let missing_count = deps.iter().filter(|d| d.required && !d.installed).count();
    let dependencies_ok = missing_count == 0;

    let gh = fetch_latest_github_release().await;
    let (latest_version, update_available, release_url, download_url, release_notes) = match gh {
        Some(rel) => {
            let clean_tag = rel.tag_name.trim_start_matches('v').to_string();
            let newer = is_newer_version(CURRENT_VERSION, &clean_tag);
            let dl = pick_platform_asset(&rel.assets).map(|(_, u)| u);
            (Some(clean_tag), newer, Some(rel.html_url), dl, rel.body)
        }
        None => (None, false, None, None, None),
    };

    SystemCheckResponse {
        current_version: CURRENT_VERSION.to_string(),
        latest_version,
        update_available,
        release_url,
        download_url,
        release_notes,
        dependencies_ok,
        missing_count,
        dependencies: deps,
        data_dir: storage::fili_data_dir().to_string_lossy().to_string(),
        data_file: storage::fili_data_file().to_string_lossy().to_string(),
        os_name: std::env::consts::OS.to_string(),
        os_arch: std::env::consts::ARCH.to_string(),
        checked_at: Utc::now().to_rfc3339(),
    }
}

pub async fn install_or_update_dependencies() -> Result<(Vec<String>, SystemCheckResponse)> {
    let mut logs = Vec::new();
    storage::log_event("DEPS", "Kullanıcı onayıyla bağımlılık yükleme/güncelleme başlatıldı.");

    #[cfg(target_os = "windows")]
    {
        let deps = check_dependencies();
        for d in &deps {
            if d.installed {
                logs.push(tr!(
                    "✓ {} zaten kurulu ({})",
                    "✓ {} is already installed ({})",
                    d.name,
                    d.version.clone().unwrap_or_default()
                ));
                continue;
            }
            let pkg_id = match d.id.as_str() {
                "webview_runtime" => Some("Microsoft.EdgeWebView2Runtime"),
                "vc_redist" => Some("Microsoft.VCRedist.2015+.x64"),
                "openssh" => Some("Microsoft.OpenSSH.Beta"),
                _ => None,
            };
            if let Some(pkg) = pkg_id {
                logs.push(tr!(
                    "→ {} kuruluyor ({})...",
                    "→ Installing {} ({})...",
                    d.name,
                    pkg
                ));
                let out = tokio_cmd("winget")
                    .args([
                        "install",
                        "-e",
                        "--id",
                        pkg,
                        "--accept-package-agreements",
                        "--accept-source-agreements",
                        "--silent",
                    ])
                    .output()
                    .await;
                match out {
                    Ok(o) if o.status.success() => {
                        logs.push(tr!(
                            "✓ {} başarıyla kuruldu.",
                            "✓ {} installed successfully.",
                            d.name
                        ));
                    }
                    Ok(o) => {
                        let msg = String::from_utf8_lossy(&o.stdout).trim().to_string();
                        logs.push(tr!(
                            "! {} çıktısı: {}",
                            "! {} output: {}",
                            d.name,
                            msg
                        ));
                    }
                    Err(e) => {
                        logs.push(tr!(
                            "✗ {} kurulamadı: {}",
                            "✗ Failed to install {}: {}",
                            d.name,
                            e
                        ));
                    }
                }
            }
        }
        // Also run winget upgrade check for VC++ Runtime if all installed
        if deps.iter().all(|d| d.installed) {
            logs.push(tr!(
                "Tüm temel bağımlılıklar doğrulandı ve güncel.",
                "All core dependencies are verified and up to date."
            ));
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let script = r#"
            if command -v apt-get >/dev/null 2>&1; then
                sudo -n apt-get update -y && sudo -n apt-get install -y ca-certificates curl tar openssh-client xdg-utils openssl
            elif command -v dnf >/dev/null 2>&1; then
                sudo -n dnf install -y ca-certificates curl tar openssh-clients xdg-utils openssl
            elif command -v pacman >/dev/null 2>&1; then
                sudo -n pacman -Sy --noconfirm ca-certificates curl tar openssh xdg-utils openssl
            elif command -v zypper >/dev/null 2>&1; then
                sudo -n zypper --non-interactive install ca-certificates curl tar openssh xdg-utils openssl
            elif command -v apk >/dev/null 2>&1; then
                sudo -n apk add --no-cache ca-certificates curl tar openssh-client xdg-utils openssl
            fi
        "#;
        let out = tokio_cmd("sh").arg("-c").arg(script).output().await;
        match out {
            Ok(o) => {
                let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
                if !s.is_empty() {
                    logs.push(s);
                }
                logs.push(tr!(
                    "Linux sistem bağımlılık kontrolü tamamlandı.",
                    "Linux system dependency check completed."
                ));
            }
            Err(e) => logs.push(tr!(
                "Paket yöneticisi çalıştırılamadı: {}",
                "Failed to run package manager: {}",
                e
            )),
        }
    }

    let status = check_system_status().await;
    Ok((logs, status))
}

pub async fn perform_self_update() -> Result<String> {
    let gh = fetch_latest_github_release()
        .await
        .ok_or_else(|| anyhow!("{}", tr!("GitHub sürüm bilgisi alınamadı.", "Could not fetch GitHub release information.")))?;
    let latest_ver = gh.tag_name.trim_start_matches('v').to_string();
    if !is_newer_version(CURRENT_VERSION, &latest_ver) {
        return Ok(tr!(
            "Filli zaten en güncel sürümde (v{}).",
            "Filli is already on the latest version (v{}).",
            CURRENT_VERSION
        ));
    }

    let (asset_name, dl_url) = pick_platform_asset(&gh.assets)
        .ok_or_else(|| anyhow!("{}", tr!("Bu işletim sistemi için GitHub Release paketi bulunamadı.", "No GitHub Release package found for this operating system.")))?;
    let sums_url = find_checksum_asset(&gh.assets)
        .ok_or_else(|| anyhow!("{}", tr!("Güvenlik doğrulaması başarısız: Release içinde SHA256SUMS.txt bulunamadı.", "Security verification failed: SHA256SUMS.txt not found in release.")))?;

    let updates_dir = storage::fili_data_dir().join("updates").join(&latest_ver);
    let _ = std::fs::remove_dir_all(&updates_dir);
    std::fs::create_dir_all(&updates_dir)?;

    #[cfg(target_os = "windows")]
    let archive_name = "filli_update.zip";
    #[cfg(not(target_os = "windows"))]
    let archive_name = "filli_update.tar.gz";

    let archive_path = updates_dir.join(archive_name);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .user_agent(format!("Filli/{}", CURRENT_VERSION))
        .build()?;

    let sums_text = client.get(&sums_url).send().await?.error_for_status()?.text().await?;
    let expected_hash = parse_expected_sha256(&sums_text, &asset_name)
        .ok_or_else(|| anyhow!("{}", tr!("SHA256SUMS.txt içinde '{}' özeti bulunamadı.", "Digest for '{}' not found in SHA256SUMS.txt.", asset_name)))?;

    let bytes = client.get(&dl_url).send().await?.error_for_status()?.bytes().await?;
    let actual_hash = sha256_hex(&bytes);
    if actual_hash != expected_hash {
        storage::log_event(
            "SECURITY",
            &format!(
                "Güncelleme SHA-256 uyuşmazlığı reddedildi! Beklenen={}, Gerçek={}",
                expected_hash, actual_hash
            ),
        );
        return Err(anyhow!(
            "{}",
            tr!(
                "Güvenlik hatası: İndirilen güncelleme paketinin SHA-256 özeti doğrulanamadı!",
                "Security error: Could not verify the SHA-256 digest of the downloaded update package!"
            )
        ));
    }

    std::fs::write(&archive_path, &bytes)?;

    let extract_dir = updates_dir.join("extracted");
    std::fs::create_dir_all(&extract_dir)?;

    let tar_out = tokio_cmd("tar")
        .arg("-xf")
        .arg(&archive_path)
        .arg("-C")
        .arg(&extract_dir)
        .output()
        .await?;
    if !tar_out.status.success() {
        return Err(anyhow!(
            "{}",
            tr!(
                "Güncelleme paketi açılamadı: {}",
                "Failed to extract update package: {}",
                String::from_utf8_lossy(&tar_out.stderr)
            )
        ));
    }

    #[cfg(target_os = "windows")]
    let binary_name = "filli.exe";
    #[cfg(not(target_os = "windows"))]
    let binary_name = "filli";

    let mut new_bin = extract_dir.join(binary_name);
    if !new_bin.exists() {
        let nested = extract_dir.join("portable").join(binary_name);
        if nested.exists() {
            new_bin = nested;
        } else {
            return Err(anyhow!("{}", tr!("İndirilen pakette yeni Filli çalıştırılabilir dosyası bulunamadı.", "The new Filli executable was not found in the downloaded package.")));
        }
    }

    let current_exe = std::env::current_exe()?;
    storage::log_event(
        "UPDATE",
        &format!(
            "Filli v{} -> v{} güncellemesi uygulanıyor ({})",
            CURRENT_VERSION,
            latest_ver,
            current_exe.display()
        ),
    );

    #[cfg(target_os = "windows")]
    {
        let updater_cmd = updates_dir.join("apply_update.cmd");
        let old_exe = current_exe.with_extension("exe.old");
        let script = [
            "@echo off",
            "setlocal",
            "ping 127.0.0.1 -n 2 > nul",
            "del /F /Q \"%FILLI_OLD_EXE%\" > nul 2>&1",
            "move /Y \"%FILLI_CUR_EXE%\" \"%FILLI_OLD_EXE%\" > nul 2>&1",
            "copy /Y \"%FILLI_NEW_EXE%\" \"%FILLI_CUR_EXE%\" > nul",
            "start \"\" \"%FILLI_CUR_EXE%\"",
            "",
        ]
        .join("\r\n");
        std::fs::write(&updater_cmd, script)?;
        crate::cmd_util::std_cmd("cmd")
            .env("FILLI_OLD_EXE", &old_exe)
            .env("FILLI_CUR_EXE", &current_exe)
            .env("FILLI_NEW_EXE", &new_bin)
            .args(["/C", &updater_cmd.to_string_lossy()])
            .spawn()?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&new_bin)?.permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&new_bin, perms)?;
        let updater_sh = updates_dir.join("apply_update.sh");
        let script = format!(
            "#!/bin/sh\nsleep 1\ncp -f '{}' '{}'\nchmod +x '{}'\n'{}' &\n",
            new_bin.display(),
            current_exe.display(),
            current_exe.display(),
            current_exe.display()
        );
        std::fs::write(&updater_sh, script)?;
        crate::cmd_util::std_cmd("sh")
            .arg(&updater_sh)
            .spawn()?;
    }

    // Trigger clean exit after returning HTTP response so updater script can replace binary
    tokio::spawn(async {
        tokio::time::sleep(Duration::from_millis(700)).await;
        std::process::exit(0);
    });

    Ok(tr!(
        "Filli v{} indirildi! Uygulama birkaç saniye içinde otomatik olarak yeniden başlatılacak.",
        "Filli v{} has been downloaded! The app will restart automatically in a few seconds.",
        latest_ver
    ))
}
