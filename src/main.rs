#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[macro_use]
mod i18n;
mod cmd_util;
mod db;
mod installer;
mod models;
mod storage;
mod system;

use axum::{
    extract::{Path, Query, Request, State},
    http::{header, HeaderValue, StatusCode, Uri},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::Utc;
use installer::InstallJobsMap;
use models::*;
use rust_embed::Embed;
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc,
};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;
use uuid::Uuid;

#[derive(Embed)]
#[folder = "ui/dist"]
struct Assets;

struct ActiveConnection {
    driver: db::ActiveDbDriver,
    profile_id: Option<String>,
    name: String,
    host: String,
    port: u16,
    username: String,
    password: String,
    database: String,
    file_path: Option<String>,
    ssl_mode: String,
    allow_invalid_certs: bool,
    environment: String,
    version: Option<String>,
    server_encoding: Option<String>,
    current_user: Option<String>,
}

struct LifecycleState {
    had_client: AtomicBool,
    last_heartbeat_ms: AtomicU64,
    close_signal_ms: AtomicU64,
}

#[derive(Clone)]
struct AppState {
    active: Arc<Mutex<Option<ActiveConnection>>>,
    install_jobs: InstallJobsMap,
    lifecycle: Arc<LifecycleState>,
    session_token: Arc<str>,
    allowed_port: u16,
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn is_allowed_host_header(host: &str) -> bool {
    let h = host.trim().to_ascii_lowercase();
    if h.is_empty() {
        return false;
    }
    let bare = if let Some(rest) = h.strip_prefix('[') {
        match rest.split_once(']') {
            Some((addr, port_part)) => {
                if !port_part.is_empty()
                    && (!port_part.starts_with(':')
                        || port_part[1..].parse::<u16>().is_err())
                {
                    return false;
                }
                addr
            }
            None => return false,
        }
    } else if let Some((name, port_part)) = h.rsplit_once(':') {
        if port_part.parse::<u16>().is_err() {
            return false;
        }
        name
    } else {
        h.as_str()
    };
    matches!(bare, "127.0.0.1" | "localhost" | "::1")
}

fn is_allowed_origin(origin: &str, allowed_port: u16) -> bool {
    let o = origin.trim().to_ascii_lowercase();
    o == format!("http://127.0.0.1:{}", allowed_port)
        || o == format!("http://localhost:{}", allowed_port)
        || o == format!("http://[::1]:{}", allowed_port)
}

fn extract_session_cookie(req: &Request) -> Option<String> {
    for val in req.headers().get_all(header::COOKIE) {
        if let Ok(raw) = val.to_str() {
            for part in raw.split(';') {
                if let Some((k, v)) = part.trim().split_once('=') {
                    if k.trim() == "filli_session" {
                        return Some(v.trim().to_string());
                    }
                }
            }
        }
    }
    None
}

async fn security_guard_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    if let Some(l) = req
        .headers()
        .get("x-filli-lang")
        .and_then(|v| v.to_str().ok())
    {
        i18n::set_lang(l);
    }

    let host_ok = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .map(is_allowed_host_header)
        .unwrap_or(false);
    if !host_ok {
        return api_error(
            StatusCode::FORBIDDEN,
            tr!(
                "Geçersiz Host başlığı reddedildi.",
                "Invalid Host header rejected."
            ),
        );
    }

    if let Some(origin) = req
        .headers()
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
    {
        if !is_allowed_origin(origin, state.allowed_port) {
            return api_error(
                StatusCode::FORBIDDEN,
                tr!(
                    "Farklı kaynaklı (Cross-Origin) istek engellendi.",
                    "Cross-origin request blocked."
                ),
            );
        }
    }

    if let Some(sec_fetch_site) = req
        .headers()
        .get("sec-fetch-site")
        .and_then(|v| v.to_str().ok())
    {
        if sec_fetch_site.eq_ignore_ascii_case("cross-site") {
            return api_error(
                StatusCode::FORBIDDEN,
                tr!("Cross-site istek engellendi.", "Cross-site request blocked."),
            );
        }
    }

    let path = req.uri().path();
    if path.starts_with("/api/") && path != "/api/health" {
        let header_tok = req
            .headers()
            .get("x-filli-token")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.trim().to_string());
        let cookie_tok = extract_session_cookie(&req);
        let expected = state.session_token.as_ref();
        let authorized = header_tok
            .as_deref()
            .map(|t| constant_time_eq(t, expected))
            .unwrap_or(false)
            || cookie_tok
                .as_deref()
                .map(|t| constant_time_eq(t, expected))
                .unwrap_or(false);
        if !authorized {
            return api_error(
                StatusCode::UNAUTHORIZED,
                tr!(
                    "Yetkisiz yerel API isteği. Lütfen Filli arayüzünden tekrar açın.",
                    "Unauthorized local API request. Please reopen it from the Filli interface."
                ),
            );
        }
    }

    let mut resp = next.run(req).await;
    let headers = resp.headers_mut();
    headers
        .entry(header::X_CONTENT_TYPE_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("nosniff"));
    headers
        .entry(header::X_FRAME_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("DENY"));
    headers
        .entry(header::REFERRER_POLICY)
        .or_insert_with(|| HeaderValue::from_static("no-referrer"));
    resp
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn api_error(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(json!({ "error": msg.into() }))).into_response()
}

fn no_conn() -> Response {
    api_error(
        StatusCode::BAD_REQUEST,
        tr!(
            "Aktif bir SQL veritabanı bağlantısı yok. Önce bir sunucuya veya veritabanına bağlanın.",
            "No active SQL database connection. Connect to a server or database first."
        ),
    )
}

fn serve_index_with_token(raw: &[u8], token: &str) -> Response {
    let html = String::from_utf8_lossy(raw);
    let meta_tag = format!(r#"<meta name="filli-token" content="{}" />"#, token);
    let injected = if let Some(pos) = html.to_ascii_lowercase().find("</head>") {
        format!("{}{}\n{}", &html[..pos], meta_tag, &html[pos..])
    } else {
        format!("{}\n{}", meta_tag, html)
    };
    let cookie = format!(
        "filli_session={}; HttpOnly; SameSite=Strict; Path=/",
        token
    );
    let mut resp = (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8".to_string()),
            (header::CACHE_CONTROL, "no-store".to_string()),
        ],
        injected,
    )
        .into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    resp
}

async fn static_handler(State(state): State<AppState>, uri: Uri) -> impl IntoResponse {
    let path = uri.path().trim_start_matches('/');
    let target = if path.is_empty() {
        "index.html"
    } else if path == "favicon.ico" {
        "filli.ico"
    } else {
        path
    };

    if target == "index.html" {
        if let Some(index) = Assets::get("index.html") {
            return serve_index_with_token(&index.data, &state.session_token);
        }
    }

    if let Some(content) = Assets::get(target) {
        let mime = mime_guess::from_path(target).first_or_octet_stream();
        return (
            [(header::CONTENT_TYPE, mime.as_ref().to_string())],
            content.data,
        )
            .into_response();
    }

    if let Some(index) = Assets::get("index.html") {
        return serve_index_with_token(&index.data, &state.session_token);
    }

    (
        StatusCode::NOT_FOUND,
        tr!(
            "Filli arayüz dosyaları bulunamadı.",
            "Filli UI assets not found."
        ),
    )
        .into_response()
}

async fn get_health() -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "app": "Filli",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

async fn heartbeat_handler(State(state): State<AppState>) -> impl IntoResponse {
    state.lifecycle.had_client.store(true, Ordering::SeqCst);
    state
        .lifecycle
        .last_heartbeat_ms
        .store(now_epoch_ms(), Ordering::SeqCst);
    state.lifecycle.close_signal_ms.store(0, Ordering::SeqCst);
    Json(json!({ "ok": true }))
}

async fn window_closed_handler(State(state): State<AppState>) -> impl IntoResponse {
    state
        .lifecycle
        .close_signal_ms
        .store(now_epoch_ms(), Ordering::SeqCst);
    Json(json!({ "ok": true }))
}

async fn quit_app_handler() -> impl IntoResponse {
    storage::log_event("APP", "Kullanıcı arayüzünden kapatma isteği alındı.");
    tokio::spawn(async {
        tokio::time::sleep(Duration::from_millis(200)).await;
        std::process::exit(0);
    });
    Json(json!({ "ok": true }))
}

async fn get_session(State(state): State<AppState>) -> impl IntoResponse {
    let guard = state.active.lock().await;
    match guard.as_ref() {
        Some(c) => Json(ActiveSessionInfo {
            connected: true,
            engine: c.driver.engine(),
            profile_id: c.profile_id.clone(),
            name: c.name.clone(),
            host: c.host.clone(),
            port: c.port,
            username: c.username.clone(),
            database: c.database.clone(),
            file_path: c.file_path.clone(),
            ssl_mode: c.ssl_mode.clone(),
            environment: c.environment.clone(),
            version: c.version.clone(),
            server_encoding: c.server_encoding.clone(),
            current_user: c.current_user.clone(),
        }),
        None => Json(ActiveSessionInfo {
            connected: false,
            engine: SqlEngine::Postgres,
            profile_id: None,
            name: String::new(),
            host: String::new(),
            port: 5432,
            username: String::new(),
            database: String::new(),
            file_path: None,
            ssl_mode: "prefer".to_string(),
            environment: "local".to_string(),
            version: None,
            server_encoding: None,
            current_user: None,
        }),
    }
}

async fn list_connections() -> impl IntoResponse {
    Json(storage::load_connections())
}

async fn save_connection_profile(Json(mut profile): Json<ConnectionProfile>) -> Response {
    if profile.id.trim().is_empty() {
        profile.id = Uuid::new_v4().to_string();
    }
    if profile.port == 0 && profile.engine != SqlEngine::Sqlite {
        profile.port = profile.engine.default_port();
    }
    if profile.name.trim().is_empty() {
        if profile.engine == SqlEngine::Sqlite {
            profile.name = format!(
                "SQLite ({})",
                profile.file_path.as_deref().unwrap_or("local.db")
            );
        } else {
            profile.name = format!("{}:{}", profile.host, profile.port);
        }
    }
    let mut conns = storage::load_connections();
    if let Some(pos) = conns.iter().position(|c| c.id == profile.id) {
        conns[pos] = profile.clone();
    } else {
        conns.insert(0, profile.clone());
    }
    match storage::save_connections(&conns) {
        Ok(_) => Json(profile).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn delete_connection_profile(Path(id): Path<String>) -> Response {
    let mut conns = storage::load_connections();
    conns.retain(|c| c.id != id);
    match storage::save_connections(&conns) {
        Ok(_) => Json(json!({ "ok": true })).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn parse_url_handler(Json(req): Json<ParseUrlRequest>) -> Response {
    match db::common::parse_connection_url(&req.url) {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn test_connection_handler(Json(req): Json<ConnectionTestRequest>) -> impl IntoResponse {
    Json(db::test_connection(&req).await)
}

async fn connect_handler(
    State(state): State<AppState>,
    Json(req): Json<ConnectRequest>,
) -> Response {
    let opened = match db::open_connection(&req.connection).await {
        Ok(c) => c,
        Err(e) => return api_error(StatusCode::BAD_REQUEST, e.to_string()),
    };

    let engine = req.connection.engine;
    let name = req
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if engine == SqlEngine::Sqlite {
                format!("SQLite ({})", opened.database)
            } else {
                format!("{}:{}", req.connection.host, req.connection.port)
            }
        });
    let environment = req.environment.unwrap_or_else(|| "local".to_string());

    if let Some(pid) = &req.profile_id {
        let mut conns = storage::load_connections();
        if let Some(c) = conns.iter_mut().find(|x| &x.id == pid) {
            c.last_connected_at = Some(Utc::now().to_rfc3339());
            let _ = storage::save_connections(&conns);
        }
    }

    storage::log_event(
        "CONNECT",
        &format!("{} ({}) bağlantısı açıldı.", name, engine.as_str()),
    );

    let info = ActiveSessionInfo {
        connected: true,
        engine,
        profile_id: req.profile_id.clone(),
        name: name.clone(),
        host: req.connection.host.clone(),
        port: req.connection.port,
        username: req.connection.username.clone(),
        database: opened.database.clone(),
        file_path: opened.file_path.clone(),
        ssl_mode: req.connection.ssl_mode.clone(),
        environment: environment.clone(),
        version: opened.version.clone(),
        server_encoding: opened.server_encoding.clone(),
        current_user: opened.current_user.clone(),
    };

    let mut guard = state.active.lock().await;
    *guard = Some(ActiveConnection {
        driver: opened.driver,
        profile_id: req.profile_id,
        name,
        host: req.connection.host,
        port: req.connection.port,
        username: req.connection.username,
        password: req.connection.password,
        database: opened.database,
        file_path: opened.file_path,
        ssl_mode: req.connection.ssl_mode,
        allow_invalid_certs: req.connection.allow_invalid_certs,
        environment,
        version: opened.version,
        server_encoding: opened.server_encoding,
        current_user: opened.current_user,
    });

    Json(info).into_response()
}

#[derive(Deserialize)]
struct SwitchDbRequest {
    database: String,
}

async fn switch_database_handler(
    State(state): State<AppState>,
    Json(req): Json<SwitchDbRequest>,
) -> Response {
    let params = {
        let guard = state.active.lock().await;
        let Some(c) = guard.as_ref() else {
            return no_conn();
        };
        let engine = c.driver.engine();
        let target = req.database.trim().to_string();
        ConnectRequest {
            profile_id: c.profile_id.clone(),
            name: Some(c.name.clone()),
            environment: Some(c.environment.clone()),
            connection: ConnectionTestRequest {
                engine,
                host: c.host.clone(),
                port: c.port,
                username: c.username.clone(),
                password: c.password.clone(),
                database: target.clone(),
                file_path: if engine == SqlEngine::Sqlite {
                    Some(target)
                } else {
                    c.file_path.clone()
                },
                ssl_mode: c.ssl_mode.clone(),
                allow_invalid_certs: c.allow_invalid_certs,
            },
        }
    };
    connect_handler(State(state), Json(params)).await
}

async fn disconnect_handler(State(state): State<AppState>) -> impl IntoResponse {
    let mut guard = state.active.lock().await;
    *guard = None;
    Json(json!({ "ok": true }))
}

async fn list_databases_handler(State(state): State<AppState>) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::list_databases(&c.driver).await {
        Ok(dbs) => Json(dbs).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn create_database_handler(
    State(state): State<AppState>,
    Json(req): Json<CreateDatabaseRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::create_database(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' veritabanı oluşturuldu.", "Database '{}' created.", req.name.trim())
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn rename_database_handler(
    State(state): State<AppState>,
    Json(req): Json<RenameDatabaseRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    if c.database == req.old_name.trim() && c.driver.engine() != SqlEngine::Sqlite {
        return api_error(
            StatusCode::BAD_REQUEST,
            tr!(
                "Aktif bağlı olduğunuz veritabanının adını değiştirmek için önce başka bir veritabanına (örn. postgres / mysql / master) geçiş yapın.",
                "To rename the currently connected database, switch to another database first (e.g., postgres / mysql / master)."
            ),
        );
    }
    match db::rename_database(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("Veritabanı '{}' -> '{}' olarak yeniden adlandırıldı.", "Database renamed '{}' -> '{}'.", req.old_name.trim(), req.new_name.trim())
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn drop_database_handler(
    State(state): State<AppState>,
    Json(req): Json<DropDatabaseRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    if c.database == req.name.trim() && c.driver.engine() != SqlEngine::Sqlite {
        return api_error(
            StatusCode::BAD_REQUEST,
            tr!(
                "Şu anda bağlı olduğunuz veritabanını silemezsiniz. Önce başka bir veritabanına geçiş yapın.",
                "You cannot drop the currently connected database. Switch to another database first."
            ),
        );
    }
    match db::drop_database(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' veritabanı silindi.", "Database '{}' dropped.", req.name.trim())
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn list_schemas_handler(State(state): State<AppState>) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::list_schemas(&c.driver).await {
        Ok(s) => Json(s).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
struct SchemaQuery {
    schema: Option<String>,
}

async fn list_tables_handler(
    State(state): State<AppState>,
    Query(q): Query<SchemaQuery>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::list_tables(&c.driver, q.schema.as_deref()).await {
        Ok(t) => Json(t).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
struct TableRefQuery {
    schema: String,
    table: String,
}

async fn table_structure_handler(
    State(state): State<AppState>,
    Query(q): Query<TableRefQuery>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::get_table_structure(&c.driver, &q.schema, &q.table).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn table_data_handler(
    State(state): State<AppState>,
    Json(req): Json<TableDataRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::get_table_data(&c.driver, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn apply_changes_handler(
    State(state): State<AppState>,
    Json(req): Json<ApplyChangesRequest>,
) -> Response {
    let mut guard = state.active.lock().await;
    let Some(c) = guard.as_mut() else {
        return no_conn();
    };
    match db::apply_changes(&mut c.driver, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn create_table_handler(
    State(state): State<AppState>,
    Json(req): Json<CreateTableRequest>,
) -> Response {
    let guard = state.active.lock().await;
    if req.preview_only {
        let engine = guard
            .as_ref()
            .map(|c| c.driver.engine())
            .or(req.engine)
            .unwrap_or(SqlEngine::Postgres);
        return match db::common::build_create_table_sql(engine, &req) {
            Ok(sql) => Json(json!({ "ok": true, "sql": sql })).into_response(),
            Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
        };
    }
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::create_table(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' tablosu oluşturuldu.", "Table '{}' created.", req.table_name)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn duplicate_table_handler(
    State(state): State<AppState>,
    Json(req): Json<DuplicateTableRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::duplicate_table(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("Tablo '{}' olarak kopyalandı.", "Table duplicated as '{}'.", req.new_name)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn add_column_handler(
    State(state): State<AppState>,
    Json(req): Json<AddColumnRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::add_column(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' sütunu eklendi.", "Column '{}' added.", req.column.name)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn drop_column_handler(
    State(state): State<AppState>,
    Json(req): Json<DropColumnRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::drop_column(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' sütunu silindi.", "Column '{}' dropped.", req.column_name)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn drop_table_handler(
    State(state): State<AppState>,
    Json(req): Json<DropTableRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::drop_table(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' tablosu silindi.", "Table '{}' dropped.", req.table)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn truncate_table_handler(
    State(state): State<AppState>,
    Json(req): Json<TruncateTableRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::truncate_table(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("'{}' tablosu boşaltıldı.", "Table '{}' truncated.", req.table)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn rename_table_handler(
    State(state): State<AppState>,
    Json(req): Json<RenameTableRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::rename_table(&c.driver, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": tr!("Tablo '{}' olarak yeniden adlandırıldı.", "Table renamed to '{}'.", req.new_name)
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn execute_sql_handler(
    State(state): State<AppState>,
    Json(req): Json<SqlExecuteRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    let res = db::execute_sql(&c.driver, &req).await;
    let total_rows: u64 = res.results.iter().map(|r| r.row_count).sum();
    let _ = storage::append_history(QueryHistoryItem {
        id: Uuid::new_v4().to_string(),
        engine: c.driver.engine(),
        sql: req.sql.clone(),
        database: c.database.clone(),
        connection_name: c.name.clone(),
        executed_at: Utc::now().to_rfc3339(),
        execution_ms: res.execution_ms,
        ok: res.ok,
        row_count: total_rows,
        error: res.error.clone(),
    });
    Json(res).into_response()
}

async fn list_history_handler() -> impl IntoResponse {
    Json(storage::load_history())
}

async fn clear_history_handler() -> Response {
    match storage::clear_history() {
        Ok(_) => Json(json!({ "ok": true })).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
struct SaveSqlDraftRequest {
    key: String,
    sql: String,
}

async fn get_sql_drafts_handler() -> impl IntoResponse {
    Json(storage::load_sql_drafts())
}

async fn save_sql_draft_handler(Json(req): Json<SaveSqlDraftRequest>) -> Response {
    match storage::save_sql_draft(&req.key, &req.sql) {
        Ok(_) => Json(json!({ "ok": true })).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn export_table_handler(
    State(state): State<AppState>,
    Json(req): Json<ExportRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match db::export_table(&c.driver, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn import_rows_handler(
    State(state): State<AppState>,
    Json(req): Json<ImportRowsRequest>,
) -> Response {
    let mut guard = state.active.lock().await;
    let Some(c) = guard.as_mut() else {
        return no_conn();
    };
    match db::import_rows(&mut c.driver, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn get_settings_handler() -> impl IntoResponse {
    Json(storage::load_settings())
}

async fn save_settings_handler(Json(settings): Json<AppSettings>) -> Response {
    if settings.language == "tr" || settings.language == "en" {
        i18n::set_lang(&settings.language);
    }
    match storage::save_settings(&settings) {
        Ok(_) => Json(settings).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn system_check_handler() -> impl IntoResponse {
    Json(system::check_system_status().await)
}

async fn install_dependencies_handler() -> Response {
    match system::install_or_update_dependencies().await {
        Ok((logs, status)) => Json(json!({
            "ok": true,
            "logs": logs,
            "status": status
        }))
        .into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn update_filli_handler() -> Response {
    match system::perform_self_update().await {
        Ok(msg) => Json(json!({ "ok": true, "message": msg })).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn detect_local_handler() -> impl IntoResponse {
    Json(installer::detect_local_system().await)
}

async fn detect_remote_handler(Json(ssh): Json<RemoteSshConfig>) -> Response {
    match installer::detect_remote_system(&ssh).await {
        Ok(info) => Json(info).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

#[derive(Deserialize)]
struct PreviewInstallBody {
    request: SqlInstallRequest,
    detected_pm: Option<String>,
}

async fn preview_install_handler(Json(body): Json<PreviewInstallBody>) -> impl IntoResponse {
    let cmds = installer::preview_commands(&body.request, body.detected_pm.as_deref());
    Json(json!({ "commands": cmds }))
}

async fn start_install_handler(
    State(state): State<AppState>,
    Json(req): Json<SqlInstallRequest>,
) -> impl IntoResponse {
    let job = installer::start_install_job(state.install_jobs.clone(), req).await;
    Json(job)
}

async fn get_install_job_handler(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Response {
    let guard = state.install_jobs.lock().await;
    match guard.get(&id) {
        Some(job) => Json(job.clone()).into_response(),
        None => api_error(
            StatusCode::NOT_FOUND,
            tr!("Kurulum görevi bulunamadı.", "Install job not found."),
        ),
    }
}

/// Launch Filli in a dedicated chromeless desktop window WITHOUT flashing any CMD window.
fn open_desktop_window(url: &str) {
    #[cfg(target_os = "windows")]
    {
        let candidates = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        ];
        for exe in candidates {
            if std::path::Path::new(exe).exists() {
                if cmd_util::std_cmd(exe)
                    .arg(format!("--app={}", url))
                    .arg("--window-size=1400,880")
                    .arg("--disable-extensions")
                    .spawn()
                    .is_ok()
                {
                    return;
                }
            }
        }
        let _ = cmd_util::std_cmd("cmd")
            .args(["/C", "start", "", url])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = cmd_util::std_cmd("open").arg(url).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = cmd_util::std_cmd("xdg-open").arg(url).spawn();
    }
}

async fn check_already_running(port: u16) -> bool {
    let url = format!("http://127.0.0.1:{}/api/health", port);
    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_millis(450))
        .build()
    else {
        return false;
    };
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => resp
            .text()
            .await
            .map(|t| t.contains("\"Filli\""))
            .unwrap_or(false),
        _ => false,
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let no_open = args.iter().any(|a| a == "--no-open" || a == "--headless");
    let daemon_mode = args.iter().any(|a| a == "--daemon") || no_open;
    let mut preferred_port: u16 = 47821;
    let mut explicit_port = false;
    for i in 0..args.len() {
        if args[i] == "--port" {
            if let Some(p) = args.get(i + 1).and_then(|v| v.parse::<u16>().ok()) {
                preferred_port = p;
                explicit_port = true;
            }
        }
    }

    // Initialize `fili_data` folder & store on startup
    let startup_store = storage::load_store();
    i18n::set_lang(&startup_store.settings.language);

    // Single-instance reuse: if Filli is already running on default port, just focus/open a window and exit
    if !no_open && !explicit_port && check_already_running(preferred_port).await {
        open_desktop_window(&format!("http://127.0.0.1:{}", preferred_port));
        return Ok(());
    }

    let lifecycle = Arc::new(LifecycleState {
        had_client: AtomicBool::new(false),
        last_heartbeat_ms: AtomicU64::new(now_epoch_ms()),
        close_signal_ms: AtomicU64::new(0),
    });

    let addr = SocketAddr::from(([127, 0, 0, 1], preferred_port));
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(_) => tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).await?,
    };
    let bound_addr = listener.local_addr()?;
    let url = format!("http://{}", bound_addr);

    let session_token: Arc<str> =
        Arc::from(format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple()));

    let state = AppState {
        active: Arc::new(Mutex::new(None)),
        install_jobs: Arc::new(Mutex::new(HashMap::new())),
        lifecycle: lifecycle.clone(),
        session_token,
        allowed_port: bound_addr.port(),
    };

    let app = Router::new()
        .route("/api/health", get(get_health))
        .route("/api/app/heartbeat", post(heartbeat_handler))
        .route("/api/app/window-closed", post(window_closed_handler))
        .route("/api/app/quit", post(quit_app_handler))
        .route("/api/session", get(get_session))
        .route(
            "/api/connections",
            get(list_connections).post(save_connection_profile),
        )
        .route("/api/connections/:id", delete(delete_connection_profile))
        .route("/api/connections/parse-url", post(parse_url_handler))
        .route("/api/connections/test", post(test_connection_handler))
        .route("/api/connect", post(connect_handler))
        .route("/api/disconnect", post(disconnect_handler))
        .route(
            "/api/databases",
            get(list_databases_handler).post(create_database_handler),
        )
        .route("/api/databases/switch", post(switch_database_handler))
        .route("/api/databases/rename", post(rename_database_handler))
        .route("/api/databases/drop", post(drop_database_handler))
        .route("/api/schemas", get(list_schemas_handler))
        .route(
            "/api/tables",
            get(list_tables_handler).post(create_table_handler),
        )
        .route("/api/tables/duplicate", post(duplicate_table_handler))
        .route("/api/tables/structure", get(table_structure_handler))
        .route("/api/tables/data", post(table_data_handler))
        .route("/api/tables/apply", post(apply_changes_handler))
        .route("/api/tables/columns/add", post(add_column_handler))
        .route("/api/tables/columns/drop", post(drop_column_handler))
        .route("/api/tables/drop", post(drop_table_handler))
        .route("/api/tables/truncate", post(truncate_table_handler))
        .route("/api/tables/rename", post(rename_table_handler))
        .route("/api/sql/execute", post(execute_sql_handler))
        .route(
            "/api/sql/drafts",
            get(get_sql_drafts_handler).put(save_sql_draft_handler),
        )
        .route(
            "/api/history",
            get(list_history_handler).delete(clear_history_handler),
        )
        .route("/api/export", post(export_table_handler))
        .route("/api/import", post(import_rows_handler))
        .route(
            "/api/settings",
            get(get_settings_handler).put(save_settings_handler),
        )
        .route("/api/system/check", get(system_check_handler))
        .route(
            "/api/system/install-dependencies",
            post(install_dependencies_handler),
        )
        .route("/api/system/update-filli", post(update_filli_handler))
        .route("/api/installer/detect-local", get(detect_local_handler))
        .route("/api/installer/detect-remote", post(detect_remote_handler))
        .route("/api/installer/preview", post(preview_install_handler))
        .route("/api/installer/start", post(start_install_handler))
        .route("/api/installer/jobs/:id", get(get_install_job_handler))
        .fallback(static_handler)
        .layer(middleware::from_fn_with_state(
            state.clone(),
            security_guard_middleware,
        ))
        .with_state(state);

    storage::log_event(
        "START",
        &format!(
            "Filli v{} başlatıldı ({}) • Veri klasörü: {}",
            env!("CARGO_PKG_VERSION"),
            url,
            storage::fili_data_dir().display()
        ),
    );

    if !no_open {
        let open_url = url.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(200)).await;
            open_desktop_window(&open_url);
        });
    }

    // Background lifecycle watcher: exits gracefully when desktop window closes (not on F5 reload)
    if !daemon_mode {
        let lc = lifecycle.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(2)).await;
                if !lc.had_client.load(Ordering::SeqCst) {
                    continue;
                }
                let now = now_epoch_ms();
                let closed_at = lc.close_signal_ms.load(Ordering::SeqCst);
                let last_hb = lc.last_heartbeat_ms.load(Ordering::SeqCst);
                if closed_at > 0 && now.saturating_sub(closed_at) > 5500 && last_hb <= closed_at {
                    storage::log_event("EXIT", "Pencere kapatıldı, Filli arka plan süreci temiz şekilde sonlandırılıyor.");
                    std::process::exit(0);
                }
                if now.saturating_sub(last_hb) > 45_000 {
                    storage::log_event("EXIT", "Arayüz oturumu sona erdi, Filli kapatılıyor.");
                    std::process::exit(0);
                }
            }
        });
    }

    axum::serve(listener, app).await?;
    Ok(())
}
