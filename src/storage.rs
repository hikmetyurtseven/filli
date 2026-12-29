use crate::models::{AppSettings, ConnectionProfile, QueryHistoryItem};
use anyhow::Result;
use std::fs;
use std::path::PathBuf;

pub fn config_dir() -> PathBuf {
    let base = dirs::config_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("filli");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn connections_path() -> PathBuf {
    config_dir().join("connections.json")
}

fn history_path() -> PathBuf {
    config_dir().join("history.json")
}

fn settings_path() -> PathBuf {
    config_dir().join("settings.json")
}

pub fn load_connections() -> Vec<ConnectionProfile> {
    let path = connections_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_connections(conns: &[ConnectionProfile]) -> Result<()> {
    let sanitized: Vec<ConnectionProfile> = conns
        .iter()
        .cloned()
        .map(|mut c| {
            if !c.remember_password {
                c.password.clear();
            }
            c
        })
        .collect();
    let json = serde_json::to_string_pretty(&sanitized)?;
    fs::write(connections_path(), json)?;
    Ok(())
}

pub fn load_history() -> Vec<QueryHistoryItem> {
    let path = history_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn append_history(item: QueryHistoryItem) -> Result<()> {
    let mut history = load_history();
    history.insert(0, item);
    if history.len() > 200 {
        history.truncate(200);
    }
    let json = serde_json::to_string_pretty(&history)?;
    fs::write(history_path(), json)?;
    Ok(())
}

pub fn clear_history() -> Result<()> {
    let json = serde_json::to_string_pretty(&Vec::<QueryHistoryItem>::new())?;
    fs::write(history_path(), json)?;
    Ok(())
}

pub fn load_settings() -> AppSettings {
    let path = settings_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_settings(settings: &AppSettings) -> Result<()> {
    let json = serde_json::to_string_pretty(settings)?;
    fs::write(settings_path(), json)?;
    Ok(())
}
