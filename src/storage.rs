use crate::models::{AppSettings, ConnectionProfile, QueryHistoryItem};
use anyhow::Result;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const DPAPI_PREFIX: &str = "dpapi:";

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
    #[serde(default)]
    pub sql_drafts: HashMap<String, String>,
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
            sql_drafts: HashMap::new(),
        }
    }
}

static DATA_DIR_CACHE: OnceLock<PathBuf> = OnceLock::new();

#[cfg(target_os = "windows")]
mod dpapi {
    use base64::Engine;
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    pub fn encrypt(plain: &str) -> Option<String> {
        if plain.is_empty() {
            return Some(String::new());
        }
        let mut raw = plain.as_bytes().to_vec();
        let in_blob = DataBlob {
            cb_data: raw.len() as u32,
            pb_data: raw.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let b64 = base64::engine::general_purpose::STANDARD.encode(slice);
        unsafe {
            LocalFree(out_blob.pb_data as *mut c_void);
        }
        Some(format!("{}{}", super::DPAPI_PREFIX, b64))
    }

    pub fn decrypt(encoded: &str) -> Option<String> {
        let b64 = encoded.strip_prefix(super::DPAPI_PREFIX)?;
        let mut cipher = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
        let in_blob = DataBlob {
            cb_data: cipher.len() as u32,
            pb_data: cipher.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let plain = String::from_utf8(slice.to_vec()).ok();
        unsafe {
            LocalFree(out_blob.pb_data as *mut c_void);
        }
        plain
    }
}

fn encrypt_password(plain: &str) -> String {
    if plain.is_empty() || plain.starts_with(DPAPI_PREFIX) {
        return plain.to_string();
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(enc) = dpapi::encrypt(plain) {
            return enc;
        }
    }
    plain.to_string()
}

fn decrypt_password(stored: &str) -> String {
    if !stored.starts_with(DPAPI_PREFIX) {
        return stored.to_string();
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(plain) = dpapi::decrypt(stored) {
            return plain;
        }
    }
    String::new()
}

fn restrict_dir_permissions(path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(path) {
            let mut perms = meta.permissions();
            perms.set_mode(0o700);
            let _ = fs::set_permissions(path, perms);
        }
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
}

fn restrict_file_permissions(path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(path) {
            let mut perms = meta.permissions();
            perms.set_mode(0o600);
            let _ = fs::set_permissions(path, perms);
        }
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
}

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
/// Prefers `<exe_dir>/fili_data` when writable, otherwise `<local_data_dir>/Filli/fili_data`.
/// On Unix, restricts permissions to `0700` (owner only) to protect stored connection configs.
pub fn fili_data_dir() -> PathBuf {
    DATA_DIR_CACHE
        .get_or_init(|| {
            if let Ok(exe) = std::env::current_exe() {
                if let Some(parent) = exe.parent() {
                    let candidate = parent.join("fili_data");
                    if is_dir_writable(&candidate) {
                        let db_dir = candidate.join("databases");
                        let _ = fs::create_dir_all(&db_dir);
                        restrict_dir_permissions(&candidate);
                        restrict_dir_permissions(&db_dir);
                        return candidate;
                    }
                }
            }
            let fallback = dirs::data_local_dir()
                .or_else(dirs::config_dir)
                .unwrap_or_else(|| PathBuf::from("."))
                .join("Filli")
                .join("fili_data");
            let db_dir = fallback.join("databases");
            let _ = fs::create_dir_all(&db_dir);
            restrict_dir_permissions(&fallback);
            restrict_dir_permissions(&db_dir);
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
    restrict_dir_permissions(&dir);
    dir
}

pub fn log_event(category: &str, message: &str) {
    let log_path = fili_data_dir().join("filli.log");
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&log_path) {
        let _ = writeln!(
            f,
            "[{}] [{}] {}",
            Utc::now().to_rfc3339(),
            category,
            message
        );
        restrict_file_permissions(&log_path);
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
    let connections: Vec<ConnectionProfile> =
        fs::read_to_string(legacy_dir.join("connections.json"))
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
        sql_drafts: HashMap::new(),
    })
}

pub fn load_store() -> FiliDataStore {
    let path = fili_data_file();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut store) = serde_json::from_str::<FiliDataStore>(&raw) {
            let mut needs_resave = false;
            for c in &mut store.connections {
                if !c.password.is_empty() {
                    if c.password.starts_with(DPAPI_PREFIX) {
                        c.password = decrypt_password(&c.password);
                    } else if cfg!(target_os = "windows") && c.remember_password {
                        // Legacy plaintext password found on Windows -> re-save encrypted via DPAPI
                        needs_resave = true;
                    }
                }
            }
            restrict_file_permissions(&path);
            if needs_resave {
                let _ = save_store(&store);
            }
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
        } else {
            c.password = encrypt_password(&c.password);
        }
    }
    let path = fili_data_file();
    let json = serde_json::to_string_pretty(&clean)?;
    fs::write(&path, json)?;
    restrict_file_permissions(&path);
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

pub fn load_sql_drafts() -> HashMap<String, String> {
    load_store().sql_drafts
}

pub fn save_sql_draft(key: &str, sql: &str) -> Result<()> {
    let k = key.trim();
    if k.is_empty() || k.len() > 256 {
        return Ok(());
    }
    let mut store = load_store();
    // Limit single draft size to 512 KB and keep at most 64 draft slots
    let clamped = if sql.len() > 512 * 1024 {
        sql.chars().take(512 * 1024).collect()
    } else {
        sql.to_string()
    };
    store.sql_drafts.insert(k.to_string(), clamped);
    if store.sql_drafts.len() > 64 {
        if let Some(oldest) = store
            .sql_drafts
            .keys()
            .find(|existing| existing.as_str() != k)
            .cloned()
        {
            store.sql_drafts.remove(&oldest);
        }
    }
    save_store(&store)
}
