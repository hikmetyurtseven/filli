use crate::models::{AppSettings, ConnectionProfile, QueryHistoryItem};
use anyhow::Result;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::OnceLock;

/// Unified storage record kept inside `fili_data/fili_data.json` for both installed and portable builds.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FiliDataStore {
    #[serde(default = "store_version")]
    pub version: String,
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub connections: Vec<ConnectionProfile>,
    #[serde(default)]
    pub history: Vec<QueryHistoryItem>,
}

fn store_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

impl Default for FiliDataStore {
    fn default() -> Self {
        Self {
            version: store_version(),
            settings: AppSettings::default(),
            connections: Vec::new(),
            history: Vec::new(),
        }
    }
}

static DATA_DIR_CACHE: OnceLock<PathBuf> = OnceLock::new();

fn is_dir_writable(dir: &PathBuf) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".write_probe");
    match fs::write(&probe, b"ok") {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Returns the `fili_data` directory.
/// Prefers `<exe_dir>/fili_data` (works in both portable and standard installed modes),
/// falling back to `<local_data_dir>/Filli/fili_data` only if the executable directory is read-only.
pub fn fili_data_dir() -> PathBuf {
    DATA_DIR_CACHE
        .get_or_init(|| {
            if let Ok(exe) = std::env::current_exe() {
                if let Some(parent) = exe.parent() {
                    let candidate = parent.join("fili_data");
                    if is_dir_writable(&candidate) {
                        let _ = fs::create_dir_all(candidate.join("databases"));
                        return candidate;
                    }
                }
            }
            let fallback = dirs::data_local_dir()
                .or_else(dirs::config_dir)
                .unwrap_or_else(|| PathBuf::from("."))
                .join("Filli")
                .join("fili_data");
            let _ = fs::create_dir_all(fallback.join("databases"));
            fallback
        })
        .clone()
}

pub fn fili_data_file() -> PathBuf {
    fili_data_dir().join("fili_data.json")
}

pub fn sqlite_databases_dir() -> PathBuf {
    let dir = fili_data_dir().join("databases");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn log_event(category: &str, message: &str) {
    let log_path = fili_data_dir().join("filli.log");
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(log_path) {
        let _ = writeln!(
            f,
            "[{}] [{}] {}",
            Utc::now().to_rfc3339(),
            category,
            message
        );
    }
}

fn migrate_legacy_v1_if_needed() -> Option<FiliDataStore> {
    let legacy_dir = dirs::config_dir()?.join("filli");
    if !legacy_dir.exists() {
        return None;
    }
    let settings: AppSettings = fs::read_to_string(legacy_dir.join("settings.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let connections: Vec<ConnectionProfile> = fs::read_to_string(legacy_dir.join("connections.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let history: Vec<QueryHistoryItem> = fs::read_to_string(legacy_dir.join("history.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    if connections.is_empty() && history.is_empty() {
        return None;
    }

    Some(FiliDataStore {
        version: store_version(),
        settings,
        connections,
        history,
    })
}

pub fn load_store() -> FiliDataStore {
    let path = fili_data_file();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(store) = serde_json::from_str::<FiliDataStore>(&raw) {
            return store;
        }
    }
    let initial = migrate_legacy_v1_if_needed().unwrap_or_default();
    let _ = save_store(&initial);
    initial
}

pub fn save_store(store: &FiliDataStore) -> Result<()> {
    let mut clean = store.clone();
    clean.version = store_version();
    for c in &mut clean.connections {
        if !c.remember_password {
            c.password.clear();
        }
    }
    let json = serde_json::to_string_pretty(&clean)?;
    fs::write(fili_data_file(), json)?;
    Ok(())
}

pub fn load_connections() -> Vec<ConnectionProfile> {
    load_store().connections
}

pub fn save_connections(conns: &[ConnectionProfile]) -> Result<()> {
    let mut store = load_store();
    store.connections = conns.to_vec();
    save_store(&store)
}

pub fn load_history() -> Vec<QueryHistoryItem> {
    load_store().history
}

pub fn append_history(item: QueryHistoryItem) -> Result<()> {
    let mut store = load_store();
    store.history.insert(0, item);
    if store.history.len() > 250 {
        store.history.truncate(250);
    }
    save_store(&store)
}

pub fn clear_history() -> Result<()> {
    let mut store = load_store();
    store.history.clear();
    save_store(&store)
}

pub fn load_settings() -> AppSettings {
    load_store().settings
}

pub fn save_settings(settings: &AppSettings) -> Result<()> {
    let mut store = load_store();
    store.settings = settings.clone();
    save_store(&store)
}
