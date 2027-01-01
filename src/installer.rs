use crate::cmd_util::{probe_binary, run_remote_ssh, tokio_cmd};
use crate::models::*;
use crate::storage;
use anyhow::{anyhow, Result};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;
use uuid::Uuid;

pub type InstallJobsMap = Arc<Mutex<HashMap<String, InstallJobStatus>>>;

pub async fn detect_local_system() -> DetectedSystemInfo {
    let mut installed = Vec::new();
    if probe_binary("psql", "--version").is_some() || probe_binary("postgres", "--version").is_some() {
        installed.push("postgres".to_string());
    }
    if probe_binary("mysql", "--version").is_some() || probe_binary("mysqld", "--version").is_some() {
        installed.push("mysql".to_string());
    }
    if probe_binary("mariadb", "--version").is_some() || probe_binary("mariadbd", "--version").is_some() {
        installed.push("mariadb".to_string());
    }
    // SQLite is built into Filli natively + optionally sqlite3 CLI
    installed.push("sqlite".to_string());
    if probe_binary("sqlcmd", "-?").is_some() || probe_binary("sqlservr", "-v").is_some() {
        installed.push("mssql".to_string());
    }
    if probe_binary("clickhouse", "--version").is_some()
        || probe_binary("clickhouse-client", "--version").is_some()
    {
        installed.push("clickhouse".to_string());
    }
    if probe_binary("cockroach", "version").is_some() {
        installed.push("cockroachdb".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let os_ver = tokio_cmd("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "(Get-CimInstance Win32_OperatingSystem).Caption",
            ])
            .output()
            .await
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Windows 10/11".to_string());
        let pm = if probe_binary("winget", "--version").is_some() {
            "winget"
        } else if probe_binary("choco", "--version").is_some() {
            "choco"
        } else {
            "powershell"
        };
        DetectedSystemInfo {
            ok: true,
            target: "local".to_string(),
            os_id: "windows".to_string(),
            os_name: os_ver,
            os_version: std::env::consts::ARCH.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            package_manager: pm.to_string(),
            disk_free: None,
            ram_total: None,
            installed_engines: installed,
            message: tr!(
                "Yerel Windows sistemi algılandı.",
                "Local Windows system detected."
            ),
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let raw = std::fs::read_to_string("/etc/os-release").unwrap_or_default();
        let mut os_id = "linux".to_string();
        let mut os_name = "Linux".to_string();
        let mut os_version = String::new();
        for line in raw.lines() {
            if let Some(v) = line.strip_prefix("ID=") {
                os_id = v.trim_matches('"').to_string();
            } else if let Some(v) = line.strip_prefix("PRETTY_NAME=") {
                os_name = v.trim_matches('"').to_string();
            } else if let Some(v) = line.strip_prefix("VERSION_ID=") {
                os_version = v.trim_matches('"').to_string();
            }
        }
        let pm = if probe_binary("apt-get", "--version").is_some() {
            "apt"
        } else if probe_binary("dnf", "--version").is_some() {
            "dnf"
        } else if probe_binary("yum", "--version").is_some() {
            "yum"
        } else if probe_binary("pacman", "--version").is_some() {
            "pacman"
        } else if probe_binary("zypper", "--version").is_some() {
            "zypper"
        } else if probe_binary("apk", "--version").is_some() {
            "apk"
        } else {
            "sh"
        };
        DetectedSystemInfo {
            ok: true,
            target: "local".to_string(),
            os_id,
            os_name,
            os_version,
            arch: std::env::consts::ARCH.to_string(),
            package_manager: pm.to_string(),
            disk_free: None,
            ram_total: None,
            installed_engines: installed,
            message: tr!(
                "Yerel Linux sistemi algılandı.",
                "Local Linux system detected."
            ),
        }
    }
}

pub async fn detect_remote_system(ssh: &RemoteSshConfig) -> Result<DetectedSystemInfo> {
    let probe_script = r#"
        OS_ID="linux"
        OS_NAME=$(uname -s)
        OS_VER=$(uname -r)
        if [ -f /etc/os-release ]; then
            . /etc/os-release
            OS_ID="${ID:-linux}"
            OS_NAME="${PRETTY_NAME:-$NAME}"
            OS_VER="${VERSION_ID:-}"
        fi
        ARCH=$(uname -m)
        PM="unknown"
        for p in apt-get dnf yum pacman zypper apk brew; do
            if command -v "$p" >/dev/null 2>&1; then
                PM="$p"
                break
            fi
        done
        DISK=$(df -h / 2>/dev/null | awk 'NR==2 {print $4}')
        RAM=$(free -h 2>/dev/null | awk '/^Mem:/ {print $2}')
        ENG=""
        command -v psql >/dev/null 2>&1 || command -v postgres >/dev/null 2>&1 && ENG="$ENG,postgres"
        command -v mysqld >/dev/null 2>&1 && ENG="$ENG,mysql"
        command -v mariadbd >/dev/null 2>&1 && ENG="$ENG,mariadb"
        command -v sqlite3 >/dev/null 2>&1 && ENG="$ENG,sqlite"
        [ -x /opt/mssql/bin/sqlservr ] && ENG="$ENG,mssql"
        command -v clickhouse-server >/dev/null 2>&1 && ENG="$ENG,clickhouse"
        command -v cockroach >/dev/null 2>&1 && ENG="$ENG,cockroachdb"
        printf "OS_ID=%s\nOS_NAME=%s\nOS_VER=%s\nARCH=%s\nPM=%s\nDISK=%s\nRAM=%s\nENG=%s\n" \
            "$OS_ID" "$OS_NAME" "$OS_VER" "$ARCH" "$PM" "$DISK" "$RAM" "$ENG"
    "#;

    let (ok, output) = run_remote_ssh(ssh, probe_script).await?;
    if !ok {
        return Err(anyhow!(
            "{}",
            tr!(
                "Uzak sunucuya SSH bağlantısı kurulamadı: {}",
                "Could not establish SSH connection to remote server: {}",
                output.trim()
            )
        ));
    }

    let mut kv: HashMap<String, String> = HashMap::new();
    for line in output.lines() {
        if let Some((k, v)) = line.split_once('=') {
            kv.insert(k.trim().to_string(), v.trim().to_string());
        }
    }

    let raw_pm = kv.get("PM").cloned().unwrap_or_else(|| "unknown".to_string());
    let pm = if raw_pm == "apt-get" {
        "apt".to_string()
    } else {
        raw_pm
    };

    let installed_engines: Vec<String> = kv
        .get("ENG")
        .map(|s| {
            s.split(',')
                .map(|x| x.trim().to_string())
                .filter(|x| !x.is_empty())
                .collect()
        })
        .unwrap_or_default();

    let os_name = kv
        .get("OS_NAME")
        .cloned()
        .unwrap_or_else(|| tr!("Uzak Linux Sunucu", "Remote Linux Server"));
    let os_version = kv.get("OS_VER").cloned().unwrap_or_default();
    let arch = kv.get("ARCH").cloned().unwrap_or_else(|| "x86_64".to_string());

    Ok(DetectedSystemInfo {
        ok: true,
        target: "remote".to_string(),
        os_id: kv.get("OS_ID").cloned().unwrap_or_else(|| "linux".to_string()),
        os_name: os_name.clone(),
        os_version: os_version.clone(),
        arch: arch.clone(),
        package_manager: pm.clone(),
        disk_free: kv.get("DISK").cloned().filter(|s| !s.is_empty()),
        ram_total: kv.get("RAM").cloned().filter(|s| !s.is_empty()),
        installed_engines,
        message: tr!(
            "{} ({}) algılandı • Paket yöneticisi: {}",
            "{} ({}) detected • Package manager: {}",
            os_name,
            arch,
            pm
        ),
    })
}

fn sanitize_db_name(raw: Option<&str>) -> Result<String> {
    let name = raw.unwrap_or("").trim();
    if name.is_empty() {
        return Ok(String::new());
    }
    if name.len() > 63 || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(anyhow!(
            "{}",
            tr!(
                "Güvenlik nedeniyle başlangıç veritabanı adı yalnızca harf, rakam ve alt çizgi (_) içerebilir.",
                "For security, the initial database name may only contain letters, digits, and underscores (_)."
            )
        ));
    }
    Ok(name.to_string())
}

fn build_linux_install_script(req: &SqlInstallRequest, pm: &str, use_sudo: bool) -> Result<String> {
    let sudo = if use_sudo {
        "if [ \"$(id -u)\" -ne 0 ]; then SUDO=\"sudo -S -p ''\"; else SUDO=\"\"; fi"
    } else {
        "SUDO=\"\""
    };
    let pw_escaped = req.admin_password.replace('\'', "'\"'\"'");
    let init_db = sanitize_db_name(req.initial_database.as_deref())?;
    let port = if req.port == 0 {
        req.engine.default_port()
    } else {
        req.port
    };

    let body = match req.engine {
        SqlEngine::Postgres => {
            let pkg_cmd = match pm {
                "dnf" | "yum" => format!(
                    "$SUDO {} install -y postgresql-server postgresql-contrib && ($SUDO postgresql-setup --initdb || true)",
                    pm
                ),
                "pacman" => "$SUDO pacman -Sy --noconfirm postgresql && ($SUDO su - postgres -c \"initdb -D /var/lib/postgres/data\" || true)".to_string(),
                "zypper" => "$SUDO zypper --non-interactive install postgresql-server postgresql".to_string(),
                "apk" => "$SUDO apk add --no-cache postgresql postgresql-contrib".to_string(),
                _ => "$SUDO apt-get update -y && DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y postgresql postgresql-contrib".to_string(),
            };
            let remote_cfg = if req.allow_remote {
                format!(
                    r#"
                    PG_CONF=$(find /etc/postgresql /var/lib/pgsql /var/lib/postgres -name postgresql.conf 2>/dev/null | head -n 1)
                    PG_HBA=$(find /etc/postgresql /var/lib/pgsql /var/lib/postgres -name pg_hba.conf 2>/dev/null | head -n 1)
                    if [ -n "$PG_CONF" ]; then
                        $SUDO sed -i "s/^#*listen_addresses.*/listen_addresses = '*'/" "$PG_CONF"
                        $SUDO sed -i "s/^#*port =.*/port = {port}/" "$PG_CONF"
                    fi
                    if [ -n "$PG_HBA" ] && ! $SUDO grep -q "0.0.0.0/0" "$PG_HBA"; then
                        echo "host all all 0.0.0.0/0 scram-sha-256" | $SUDO tee -a "$PG_HBA" >/dev/null
                    fi
                    "#,
                    port = port
                )
            } else {
                String::new()
            };
            let create_db = if !init_db.is_empty() {
                format!(
                    "$SUDO su - postgres -c \"psql -tc \\\"SELECT 1 FROM pg_database WHERE datname = '{}'\\\" | grep -q 1 || psql -c \\\"CREATE DATABASE \\\\\\\"{}\\\\\\\";\\\"\"",
                    init_db, init_db
                )
            } else {
                String::new()
            };
            format!(
                "{pkg_cmd}\n$SUDO systemctl enable --now postgresql\n{remote_cfg}\n$SUDO systemctl restart postgresql\n$SUDO su - postgres -c \"psql -c \\\"ALTER USER postgres WITH PASSWORD '{pw}';\\\"\"\n{create_db}",
                pkg_cmd = pkg_cmd,
                remote_cfg = remote_cfg,
                pw = pw_escaped,
                create_db = create_db
            )
        }
        SqlEngine::Mysql => {
            let pkg_cmd = match pm {
                "dnf" | "yum" => format!("$SUDO {} install -y mysql-server", pm),
                "pacman" => "$SUDO pacman -Sy --noconfirm mariadb && ($SUDO mariadb-install-db --user=mysql --basedir=/usr --datadir=/var/lib/mysql || true)".to_string(),
                _ => "$SUDO apt-get update -y && DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y mysql-server".to_string(),
            };
            let remote_sql = if req.allow_remote {
                format!(
                    "$SUDO mysql -e \"CREATE USER IF NOT EXISTS 'root'@'%' IDENTIFIED BY '{pw}'; GRANT ALL PRIVILEGES ON *.* TO 'root'@'%' WITH GRANT OPTION; FLUSH PRIVILEGES;\" || true",
                    pw = pw_escaped
                )
            } else {
                String::new()
            };
            let create_db = if !init_db.is_empty() {
                format!(
                    "$SUDO mysql -uroot -p'{pw}' -e \"CREATE DATABASE IF NOT EXISTS \\`{db}\\`;\" || $SUDO mysql -e \"CREATE DATABASE IF NOT EXISTS \\`{db}\\`;\"",
                    pw = pw_escaped,
                    db = init_db
                )
            } else {
                String::new()
            };
            format!(
                "{pkg_cmd}\n($SUDO systemctl enable --now mysql || $SUDO systemctl enable --now mysqld)\n$SUDO mysql -e \"ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY '{pw}'; FLUSH PRIVILEGES;\" || true\n{remote_sql}\n{create_db}",
                pkg_cmd = pkg_cmd,
                pw = pw_escaped,
                remote_sql = remote_sql,
                create_db = create_db
            )
        }
        SqlEngine::Mariadb => {
            let pkg_cmd = match pm {
                "dnf" | "yum" => format!("$SUDO {} install -y mariadb-server", pm),
                "pacman" => "$SUDO pacman -Sy --noconfirm mariadb && ($SUDO mariadb-install-db --user=mysql --basedir=/usr --datadir=/var/lib/mysql || true)".to_string(),
                "zypper" => "$SUDO zypper --non-interactive install mariadb".to_string(),
                "apk" => "$SUDO apk add --no-cache mariadb mariadb-client".to_string(),
                _ => "$SUDO apt-get update -y && DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y mariadb-server".to_string(),
            };
            let remote_sql = if req.allow_remote {
                format!(
                    "$SUDO mariadb -e \"GRANT ALL ON *.* TO 'root'@'%' IDENTIFIED BY '{pw}' WITH GRANT OPTION; FLUSH PRIVILEGES;\" || true",
                    pw = pw_escaped
                )
            } else {
                String::new()
            };
            let create_db = if !init_db.is_empty() {
                format!(
                    "$SUDO mariadb -uroot -p'{pw}' -e \"CREATE DATABASE IF NOT EXISTS \\`{db}\\`;\" || $SUDO mariadb -e \"CREATE DATABASE IF NOT EXISTS \\`{db}\\`;\"",
                    pw = pw_escaped,
                    db = init_db
                )
            } else {
                String::new()
            };
            format!(
                "{pkg_cmd}\n$SUDO systemctl enable --now mariadb\n$SUDO mariadb -e \"ALTER USER 'root'@'localhost' IDENTIFIED BY '{pw}'; FLUSH PRIVILEGES;\" || true\n{remote_sql}\n{create_db}",
                pkg_cmd = pkg_cmd,
                pw = pw_escaped,
                remote_sql = remote_sql,
                create_db = create_db
            )
        }
        SqlEngine::Sqlite => {
            let pkg_cmd = match pm {
                "dnf" | "yum" => format!("$SUDO {} install -y sqlite", pm),
                "pacman" => "$SUDO pacman -Sy --noconfirm sqlite".to_string(),
                "zypper" => "$SUDO zypper --non-interactive install sqlite3".to_string(),
                "apk" => "$SUDO apk add --no-cache sqlite".to_string(),
                _ => "$SUDO apt-get update -y && DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y sqlite3".to_string(),
            };
            format!("{}\nsqlite3 --version", pkg_cmd)
        }
        SqlEngine::Mssql => {
            format!(
                r#"
                if command -v apt-get >/dev/null 2>&1; then
                    curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | $SUDO gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg --yes
                    UBU_VER=$(. /etc/os-release && echo "${{VERSION_ID:-22.04}}")
                    curl -fsSL "https://packages.microsoft.com/config/ubuntu/${{UBU_VER}}/mssql-server-2022.list" | $SUDO tee /etc/apt/sources.list.d/mssql-server-2022.list >/dev/null
                    $SUDO apt-get update -y
                    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y mssql-server
                elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
                    curl -fsSL -o /tmp/mssql.repo https://packages.microsoft.com/config/rhel/9/mssql-server-2022.repo
                    $SUDO mv /tmp/mssql.repo /etc/yum.repos.d/mssql-server-2022.repo
                    $SUDO yum install -y mssql-server
                fi
                MSSQL_SA_PASSWORD='{pw}' MSSQL_PID='Express' $SUDO /opt/mssql/bin/mssql-conf -n setup accept-eula
                $SUDO systemctl enable --now mssql-server
                "#,
                pw = pw_escaped
            )
        }
        SqlEngine::Clickhouse => {
            format!(
                r#"
                if command -v apt-get >/dev/null 2>&1; then
                    $SUDO apt-get update -y && DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y apt-transport-https ca-certificates curl gnupg
                    curl -fsSL 'https://packages.clickhouse.com/rpm/lts/repodata/repomd.xml.key' | $SUDO gpg --dearmor -o /usr/share/keyrings/clickhouse-keyring.gpg --yes
                    echo "deb [signed-by=/usr/share/keyrings/clickhouse-keyring.gpg] https://packages.clickhouse.com/deb stable main" | $SUDO tee /etc/apt/sources.list.d/clickhouse.list >/dev/null
                    $SUDO apt-get update -y
                    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y clickhouse-server clickhouse-client
                elif command -v yum >/dev/null 2>&1 || command -v dnf >/dev/null 2>&1; then
                    $SUDO yum install -y yum-utils
                    $SUDO yum-config-manager --add-repo https://packages.clickhouse.com/rpm/clickhouse.repo
                    $SUDO yum install -y clickhouse-server clickhouse-client
                fi
                $SUDO systemctl enable --now clickhouse-server
                "#
            )
        }
        SqlEngine::Cockroachdb => {
            format!(
                r#"
                curl -fsSL https://binaries.cockroachdb.com/cockroach-v24.3.0.linux-amd64.tgz -o /tmp/cockroach.tgz
                tar -xzf /tmp/cockroach.tgz -C /tmp
                $SUDO cp -i /tmp/cockroach-v24.3.0.linux-amd64/cockroach /usr/local/bin/
                $SUDO chmod +x /usr/local/bin/cockroach
                cockroach version
                "#
            )
        }
    };

    Ok(format!("set -e\n{}\n{}\necho 'FILLI_INSTALL_OK'", sudo, body))
}

#[cfg(target_os = "windows")]
fn winget_package_for_engine(engine: SqlEngine, version: Option<&str>) -> (&'static str, Vec<String>) {
    match engine {
        SqlEngine::Postgres => {
            let id = match version.unwrap_or("17") {
                "16" => "PostgreSQL.PostgreSQL.16",
                "15" => "PostgreSQL.PostgreSQL.15",
                _ => "PostgreSQL.PostgreSQL.17",
            };
            (id, vec![])
        }
        SqlEngine::Mysql => ("Oracle.MySQL", vec![]),
        SqlEngine::Mariadb => ("MariaDB.Server", vec![]),
        SqlEngine::Sqlite => ("SQLite.SQLite", vec![]),
        SqlEngine::Mssql => ("Microsoft.SQLServer.2022.Express", vec![]),
        SqlEngine::Clickhouse => ("ClickHouse.ClickHouse", vec![]),
        SqlEngine::Cockroachdb => ("CockroachLabs.Cockroach", vec![]),
    }
}

pub fn preview_commands(req: &SqlInstallRequest, detected_pm: Option<&str>) -> Vec<String> {
    if req.engine == SqlEngine::Sqlite && req.target == "local" {
        let fname = req
            .sqlite_file_name
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .or(req.initial_database.as_deref())
            .unwrap_or("yerel_veritabani.db");
        return vec![
            tr!(
                "1. Gömülü SQLite motoru doğrulanacak (fili_data/databases/{})",
                "1. Verify embedded SQLite engine (fili_data/databases/{})",
                fname
            ),
            tr!(
                "2. WAL modu ve yabancı anahtar desteği etkinleştirilecek",
                "2. Enable WAL mode and foreign key support"
            ),
            tr!(
                "3. Bağlantı profili otomatik olarak Filli'ye eklenecek",
                "3. Automatically add the connection profile to Filli"
            ),
        ];
    }

    if req.target == "local" {
        #[cfg(target_os = "windows")]
        {
            let (pkg, _) = winget_package_for_engine(req.engine, req.version.as_deref());
            return vec![
                format!(
                    "winget install -e --id {} --accept-package-agreements --accept-source-agreements",
                    pkg
                ),
                tr!(
                    "Servis yapılandırması: Port {} • Otomatik Başlatma: {}",
                    "Service configuration: Port {} • Auto-start: {}",
                    if req.port == 0 { req.engine.default_port() } else { req.port },
                    if req.auto_start {
                        if crate::i18n::is_en() { "On" } else { "Açık" }
                    } else if crate::i18n::is_en() {
                        "Off"
                    } else {
                        "Kapalı"
                    }
                ),
            ];
        }
    }

    let pm = detected_pm.unwrap_or("apt");
    build_linux_install_script(req, pm, true)
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty() && l != "set -e" && l != "echo 'FILLI_INSTALL_OK'")
        .collect()
}

async fn update_job(
    jobs: &InstallJobsMap,
    id: &str,
    progress: u8,
    step: &str,
    log_line: Option<String>,
) {
    let mut guard = jobs.lock().await;
    if let Some(j) = guard.get_mut(id) {
        j.progress = progress;
        j.step = step.to_string();
        if let Some(l) = log_line {
            for line in l.lines() {
                if !line.trim().is_empty() {
                    j.logs.push(line.to_string());
                }
            }
        }
    }
}

pub async fn start_install_job(jobs: InstallJobsMap, req: SqlInstallRequest) -> InstallJobStatus {
    let id = Uuid::new_v4().to_string();
    let initial = InstallJobStatus {
        id: id.clone(),
        engine: req.engine,
        target: req.target.clone(),
        status: "running".to_string(),
        progress: 5,
        step: tr!("Kurulum hazırlanıyor...", "Preparing installation..."),
        logs: vec![tr!(
            "Filli SQL Kurulum Hizmeti başlatıldı: {} ({})",
            "Filli SQL Installer started: {} ({})",
            req.engine.as_str().to_uppercase(),
            if req.target == "remote" {
                if crate::i18n::is_en() { "Remote Server" } else { "Uzak Sunucu" }
            } else if crate::i18n::is_en() {
                "Local System"
            } else {
                "Yerel Sistem"
            }
        )],
        error: None,
        created_profile_id: None,
    };

    {
        let mut guard = jobs.lock().await;
        guard.insert(id.clone(), initial.clone());
    }

    let jobs_clone = jobs.clone();
    let job_id = id.clone();
    tokio::spawn(async move {
        let outcome = execute_install_workflow(&jobs_clone, &job_id, &req).await;
        let mut guard = jobs_clone.lock().await;
        if let Some(j) = guard.get_mut(&job_id) {
            match outcome {
                Ok(profile_id) => {
                    j.status = "completed".to_string();
                    j.progress = 100;
                    j.step = tr!(
                        "Kurulum başarıyla tamamlandı!",
                        "Installation completed successfully!"
                    );
                    j.created_profile_id = profile_id;
                    j.logs.push(tr!(
                        "✓ Tüm adımlar başarıyla tamamlandı.",
                        "✓ All steps completed successfully."
                    ));
                }
                Err(e) => {
                    j.status = "failed".to_string();
                    j.step = tr!(
                        "Kurulum sırasında hata oluştu.",
                        "An error occurred during installation."
                    );
                    j.error = Some(e.to_string());
                    j.logs.push(tr!("✗ HATA: {}", "✗ ERROR: {}", e));
                }
            }
        }
    });

    initial
}

async fn execute_install_workflow(
    jobs: &InstallJobsMap,
    job_id: &str,
    req: &SqlInstallRequest,
) -> Result<Option<String>> {
    let port = if req.port == 0 {
        req.engine.default_port()
    } else {
        req.port
    };

    // Fast path: Local SQLite database creation + CLI check
    if req.target == "local" && req.engine == SqlEngine::Sqlite {
        update_job(
            jobs,
            job_id,
            35,
            &tr!(
                "Yerel SQLite veritabanı dosyası oluşturuluyor...",
                "Creating local SQLite database file..."
            ),
            Some(tr!(
                "Gömülü SQLite 3 motoru hazır.",
                "Embedded SQLite 3 engine is ready."
            )),
        )
        .await;

        let raw_name = req
            .sqlite_file_name
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .or(req.initial_database.as_deref().filter(|s| !s.trim().is_empty()))
            .unwrap_or("yerel_veritabani.db");
        let full_path = crate::db::sqlite_driver::resolve_sqlite_path(Some(raw_name), "");
        crate::db::sqlite_driver::create_database(&CreateDatabaseRequest {
            name: full_path.clone(),
            owner: None,
            encoding: None,
            template: None,
            comment: None,
        })?;

        update_job(
            jobs,
            job_id,
            85,
            &tr!(
                "SQLite veritabanı oluşturuldu.",
                "SQLite database created."
            ),
            Some(tr!("Dosya yolu: {}", "File path: {}", full_path)),
        )
        .await;

        let created_id = if req.auto_add_connection {
            let pid = Uuid::new_v4().to_string();
            let mut conns = storage::load_connections();
            conns.insert(
                0,
                ConnectionProfile {
                    id: pid.clone(),
                    engine: SqlEngine::Sqlite,
                    name: tr!("Yerel SQLite ({})", "Local SQLite ({})", raw_name),
                    host: String::new(),
                    port: 0,
                    username: String::new(),
                    password: String::new(),
                    database: "main".to_string(),
                    file_path: Some(full_path),
                    ssl_mode: "disable".to_string(),
                    allow_invalid_certs: false,
                    environment: "local".to_string(),
                    color: Some("#0f80cc".to_string()),
                    remember_password: true,
                    last_connected_at: None,
                },
            );
            storage::save_connections(&conns)?;
            Some(pid)
        } else {
            None
        };
        return Ok(created_id);
    }

    if req.target == "remote" {
        let ssh = req
            .remote
            .as_ref()
            .ok_or_else(|| anyhow!("{}", tr!("Uzak sunucu SSH bilgileri eksik.", "Remote server SSH details are missing.")))?;

        update_job(
            jobs,
            job_id,
            20,
            &tr!(
                "Uzak sunucunun işletim sistemi ve sürümü tespit ediliyor...",
                "Detecting remote server operating system and version..."
            ),
            Some(tr!(
                "SSH bağlantısı kuruluyor: {}@{}:{}",
                "Connecting via SSH: {}@{}:{}",
                ssh.username,
                ssh.host,
                ssh.port
            )),
        )
        .await;

        let detected = detect_remote_system(ssh).await?;
        update_job(
            jobs,
            job_id,
            40,
            &tr!(
                "İşletim sistemi algılandı, kurulum paketleri yükleniyor...",
                "Operating system detected, installing packages..."
            ),
            Some(tr!(
                "Algılanan sistem: {} {} ({}) • Paket yöneticisi: {}",
                "Detected system: {} {} ({}) • Package manager: {}",
                detected.os_name,
                detected.os_version,
                detected.arch,
                detected.package_manager
            )),
        )
        .await;

        let script = build_linux_install_script(req, &detected.package_manager, ssh.use_sudo)?;
        // Never interpolate sudo password into a shell command line (`ps` leak + injection risk).
        // Pass sudo password via stdin file descriptor only when non-root password auth is used.
        let (ok, out) = run_remote_ssh(ssh, &script).await?;
        update_job(
            jobs,
            job_id,
            85,
            &tr!("Servis doğrulanıyor...", "Verifying service..."),
            Some(out.clone()),
        )
        .await;

        if !ok && !out.contains("FILLI_INSTALL_OK") {
            return Err(anyhow!(
                "{}",
                tr!(
                    "Uzaktan kurulum başarısız oldu. Çıktıyı inceleyin.",
                    "Remote installation failed. Please review the output."
                )
            ));
        }

        let created_id = if req.auto_add_connection {
            let pid = save_installed_profile(req, &ssh.host, port, "production")?;
            Some(pid)
        } else {
            None
        };
        return Ok(created_id);
    }

    // Local installation
    #[cfg(target_os = "windows")]
    {
        let (pkg_id, extra) = winget_package_for_engine(req.engine, req.version.as_deref());
        update_job(
            jobs,
            job_id,
            30,
            &tr!(
                "Windows paket yöneticisi (winget) ile indiriliyor ve kuruluyor...",
                "Downloading and installing via Windows Package Manager (winget)..."
            ),
            Some(tr!("Paket kimliği: {}", "Package ID: {}", pkg_id)),
        )
        .await;

        let mut cmd = tokio_cmd("winget");
        cmd.args([
            "install",
            "-e",
            "--id",
            pkg_id,
            "--accept-package-agreements",
            "--accept-source-agreements",
        ]);
        for a in extra {
            cmd.arg(a);
        }
        let out = cmd.output().await?;
        let text = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        update_job(
            jobs,
            job_id,
            85,
            &tr!("Kurulum tamamlanıyor...", "Finalizing installation..."),
            Some(text.clone()),
        )
        .await;

        if !out.status.success() && !text.to_lowercase().contains("already installed") {
            return Err(anyhow!(
                "{}",
                tr!(
                    "winget kurulumu tamamlanamadı (Kod: {:?}). Yönetici izni gerekebilir.",
                    "winget installation could not be completed (Code: {:?}). Administrator privileges may be required.",
                    out.status.code()
                )
            ));
        }

        let created_id = if req.auto_add_connection {
            Some(save_installed_profile(req, "127.0.0.1", port, "local")?)
        } else {
            None
        };
        return Ok(created_id);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let local_info = detect_local_system().await;
        update_job(
            jobs,
            job_id,
            30,
            &tr!(
                "Yerel Linux paket yöneticisi ile kuruluyor...",
                "Installing via local Linux package manager..."
            ),
            Some(tr!(
                "{} ({}) üzerinden kurulum başlatıldı.",
                "Installation started via {} ({}).",
                local_info.os_name,
                local_info.package_manager
            )),
        )
        .await;
        let script = build_linux_install_script(req, &local_info.package_manager, true)?;
        let out = tokio_cmd("sh").arg("-c").arg(&script).output().await?;
        let text = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        update_job(
            jobs,
            job_id,
            85,
            &tr!("Servis doğrulanıyor...", "Verifying service..."),
            Some(text.clone()),
        )
        .await;
        if !out.status.success() {
            return Err(anyhow!(
                "{}",
                tr!(
                    "Yerel kurulum başarısız oldu (sudo yetkisi kontrol edin).",
                    "Local installation failed (please check sudo privileges)."
                )
            ));
        }
        let created_id = if req.auto_add_connection {
            Some(save_installed_profile(req, "127.0.0.1", port, "local")?)
        } else {
            None
        };
        Ok(created_id)
    }
}

fn save_installed_profile(
    req: &SqlInstallRequest,
    host: &str,
    port: u16,
    env_tag: &str,
) -> Result<String> {
    let pid = Uuid::new_v4().to_string();
    let user = match req.engine {
        SqlEngine::Postgres => "postgres",
        SqlEngine::Mysql | SqlEngine::Mariadb | SqlEngine::Cockroachdb => "root",
        SqlEngine::Mssql => "sa",
        SqlEngine::Clickhouse => "default",
        SqlEngine::Sqlite => "",
    };
    let db = req
        .initial_database
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| match req.engine {
            SqlEngine::Postgres => "postgres",
            SqlEngine::Mysql | SqlEngine::Mariadb => "mysql",
            SqlEngine::Mssql => "master",
            SqlEngine::Clickhouse => "default",
            SqlEngine::Cockroachdb => "defaultdb",
            SqlEngine::Sqlite => "main",
        });

    let mut conns = storage::load_connections();
    conns.insert(
        0,
        ConnectionProfile {
            id: pid.clone(),
            engine: req.engine,
            name: format!(
                "{} ({})",
                req.engine.as_str().to_uppercase(),
                if host == "127.0.0.1" {
                    if crate::i18n::is_en() { "Local" } else { "Yerel" }
                } else {
                    host
                }
            ),
            host: host.to_string(),
            port,
            username: user.to_string(),
            password: req.admin_password.clone(),
            database: db.to_string(),
            file_path: None,
            ssl_mode: if host == "127.0.0.1" {
                "prefer".to_string()
            } else {
                "require".to_string()
            },
            allow_invalid_certs: false,
            environment: env_tag.to_string(),
            color: Some("#2563eb".to_string()),
            remember_password: true,
            last_connected_at: None,
        },
    );
    storage::save_connections(&conns)?;
    Ok(pid)
}
