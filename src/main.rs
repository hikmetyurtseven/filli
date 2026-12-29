mod models;
mod pg;
mod storage;

use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::Utc;
use models::*;
use rust_embed::Embed;
use serde::Deserialize;
use serde_json::json;
use std::net::SocketAddr;
use std::process::Command;
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_postgres::Client;
use tower_http::cors::CorsLayer;
use uuid::Uuid;

#[derive(Embed)]
#[folder = "ui/dist"]
struct Assets;

struct ActiveConnection {
    client: Client,
    profile_id: Option<String>,
    name: String,
    host: String,
    port: u16,
    username: String,
    password: String,
    database: String,
    ssl_mode: String,
    environment: String,
    version: Option<String>,
    server_encoding: Option<String>,
    current_user: Option<String>,
}

#[derive(Clone)]
struct AppState {
    active: Arc<Mutex<Option<ActiveConnection>>>,
}

fn api_error(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(json!({ "error": msg.into() }))).into_response()
}

fn no_conn() -> Response {
    api_error(
        StatusCode::BAD_REQUEST,
        "Aktif bir PostgreSQL bağlantısı yok. Önce bir sunucuya bağlanın.",
    )
}

async fn static_handler(uri: Uri) -> impl IntoResponse {
    let path = uri.path().trim_start_matches('/');
    let target = if path.is_empty() { "index.html" } else { path };

    if let Some(content) = Assets::get(target) {
        let mime = mime_guess::from_path(target).first_or_octet_stream();
        return (
            [(header::CONTENT_TYPE, mime.as_ref().to_string())],
            content.data,
        )
            .into_response();
    }

    // SPA fallback
    if let Some(index) = Assets::get("index.html") {
        return (
            [(header::CONTENT_TYPE, "text/html; charset=utf-8".to_string())],
            index.data,
        )
            .into_response();
    }

    (StatusCode::NOT_FOUND, "Filli arayüz dosyaları bulunamadı.").into_response()
}

async fn get_health() -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "app": "Filli",
        "version": env!("CARGO_PKG_VERSION"),
        "config_dir": storage::config_dir().to_string_lossy()
    }))
}

async fn get_session(State(state): State<AppState>) -> impl IntoResponse {
    let guard = state.active.lock().await;
    match guard.as_ref() {
        Some(c) => Json(ActiveSessionInfo {
            connected: true,
            profile_id: c.profile_id.clone(),
            name: c.name.clone(),
            host: c.host.clone(),
            port: c.port,
            username: c.username.clone(),
            database: c.database.clone(),
            ssl_mode: c.ssl_mode.clone(),
            environment: c.environment.clone(),
            version: c.version.clone(),
            server_encoding: c.server_encoding.clone(),
            current_user: c.current_user.clone(),
        }),
        None => Json(ActiveSessionInfo {
            connected: false,
            profile_id: None,
            name: String::new(),
            host: String::new(),
            port: 5432,
            username: String::new(),
            database: String::new(),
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
    if profile.name.trim().is_empty() {
        profile.name = format!("{}:{}", profile.host, profile.port);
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
    match pg::parse_postgres_url(&req.url) {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn test_connection_handler(Json(req): Json<ConnectionTestRequest>) -> impl IntoResponse {
    Json(pg::test_connection(&req).await)
}

async fn connect_handler(State(state): State<AppState>, Json(req): Json<ConnectRequest>) -> Response {
    let client = match pg::connect_client(&req.connection).await {
        Ok(c) => c,
        Err(e) => return api_error(StatusCode::BAD_REQUEST, e.to_string()),
    };

    let meta = client
        .query_one(
            "SELECT version(), current_database(), current_user, pg_encoding_to_char(encoding) FROM pg_database WHERE datname = current_database()",
            &[],
        )
        .await;

    let (version, db, current_user, server_encoding) = match meta {
        Ok(r) => (
            Some(r.get::<_, String>(0)),
            r.get::<_, String>(1),
            Some(r.get::<_, String>(2)),
            Some(r.get::<_, String>(3)),
        ),
        Err(_) => (
            None,
            req.connection.database.clone(),
            Some(req.connection.username.clone()),
            None,
        ),
    };

    let name = req
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("{}:{}", req.connection.host, req.connection.port));
    let environment = req.environment.unwrap_or_else(|| "local".to_string());

    if let Some(pid) = &req.profile_id {
        let mut conns = storage::load_connections();
        if let Some(c) = conns.iter_mut().find(|x| &x.id == pid) {
            c.last_connected_at = Some(Utc::now().to_rfc3339());
            let _ = storage::save_connections(&conns);
        }
    }

    let info = ActiveSessionInfo {
        connected: true,
        profile_id: req.profile_id.clone(),
        name: name.clone(),
        host: req.connection.host.clone(),
        port: req.connection.port,
        username: req.connection.username.clone(),
        database: db.clone(),
        ssl_mode: req.connection.ssl_mode.clone(),
        environment: environment.clone(),
        version: version.clone(),
        server_encoding: server_encoding.clone(),
        current_user: current_user.clone(),
    };

    let mut guard = state.active.lock().await;
    *guard = Some(ActiveConnection {
        client,
        profile_id: req.profile_id,
        name,
        host: req.connection.host,
        port: req.connection.port,
        username: req.connection.username,
        password: req.connection.password,
        database: db,
        ssl_mode: req.connection.ssl_mode,
        environment,
        version,
        server_encoding,
        current_user,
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
        ConnectRequest {
            profile_id: c.profile_id.clone(),
            name: Some(c.name.clone()),
            environment: Some(c.environment.clone()),
            connection: ConnectionTestRequest {
                host: c.host.clone(),
                port: c.port,
                username: c.username.clone(),
                password: c.password.clone(),
                database: req.database.trim().to_string(),
                ssl_mode: c.ssl_mode.clone(),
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
    match pg::list_databases(&c.client).await {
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
    match pg::create_database(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}' veritabanı oluşturuldu.", req.name.trim())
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
    if c.database == req.name.trim() {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Şu anda bağlı olduğunuz veritabanını silemezsiniz. Önce başka bir veritabanına geçin (örn. postgres).",
        );
    }
    match pg::drop_database(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}' veritabanı silindi.", req.name.trim())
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
    match pg::list_schemas(&c.client).await {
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
    match pg::list_tables(&c.client, q.schema.as_deref()).await {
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
    match pg::get_table_structure(&c.client, &q.schema, &q.table).await {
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
    match pg::get_table_data(&c.client, &req).await {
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
    match pg::apply_changes(&mut c.client, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn create_table_handler(
    State(state): State<AppState>,
    Json(req): Json<CreateTableRequest>,
) -> Response {
    if req.preview_only {
        return match pg::build_create_table_sql(&req) {
            Ok(sql) => Json(json!({ "ok": true, "sql": sql })).into_response(),
            Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
        };
    }
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match pg::create_table(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}.{}' tablosu oluşturuldu.", req.schema, req.table_name)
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
    match pg::add_column(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}' sütunu eklendi.", req.column.name)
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
    match pg::drop_column(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}' sütunu silindi.", req.column_name)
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
    match pg::drop_table(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}.{}' tablosu silindi.", req.schema, req.table)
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
    match pg::truncate_table(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("'{}.{}' tablosu boşaltıldı.", req.schema, req.table)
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
    match pg::rename_table(&c.client, &req).await {
        Ok(sql) => Json(json!({
            "ok": true,
            "sql": sql,
            "message": format!("Tablo '{}' olarak yeniden adlandırıldı.", req.new_name)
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
    let res = pg::execute_sql(&c.client, &req).await;
    let total_rows: u64 = res.results.iter().map(|r| r.row_count).sum();
    let _ = storage::append_history(QueryHistoryItem {
        id: Uuid::new_v4().to_string(),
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

async fn export_table_handler(
    State(state): State<AppState>,
    Json(req): Json<ExportRequest>,
) -> Response {
    let guard = state.active.lock().await;
    let Some(c) = guard.as_ref() else {
        return no_conn();
    };
    match pg::export_table(&c.client, &req).await {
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
    match pg::import_rows(&mut c.client, &req).await {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_error(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn get_settings_handler() -> impl IntoResponse {
    Json(storage::load_settings())
}

async fn save_settings_handler(Json(settings): Json<AppSettings>) -> Response {
    match storage::save_settings(&settings) {
        Ok(_) => Json(settings).into_response(),
        Err(e) => api_error(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

/// Launch Filli in a dedicated chromeless desktop window using Microsoft Edge or Chrome `--app` mode.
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
                let spawn = Command::new(exe)
                    .arg(format!("--app={}", url))
                    .arg("--window-size=1360,860")
                    .arg("--disable-extensions")
                    .spawn();
                if spawn.is_ok() {
                    return;
                }
            }
        }
        let _ = Command::new("cmd").args(["/C", "start", "", url]).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open").arg(url).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let no_open = args.iter().any(|a| a == "--no-open" || a == "--headless");
    let mut preferred_port: u16 = 47821;
    for i in 0..args.len() {
        if args[i] == "--port" {
            if let Some(p) = args.get(i + 1).and_then(|v| v.parse::<u16>().ok()) {
                preferred_port = p;
            }
        }
    }

    let state = AppState {
        active: Arc::new(Mutex::new(None)),
    };

    let app = Router::new()
        .route("/api/health", get(get_health))
        .route("/api/session", get(get_session))
        .route("/api/connections", get(list_connections).post(save_connection_profile))
        .route("/api/connections/:id", delete(delete_connection_profile))
        .route("/api/connections/parse-url", post(parse_url_handler))
        .route("/api/connections/test", post(test_connection_handler))
        .route("/api/connect", post(connect_handler))
        .route("/api/disconnect", post(disconnect_handler))
        .route("/api/databases", get(list_databases_handler).post(create_database_handler))
        .route("/api/databases/switch", post(switch_database_handler))
        .route("/api/databases/drop", post(drop_database_handler))
        .route("/api/schemas", get(list_schemas_handler))
        .route("/api/tables", get(list_tables_handler).post(create_table_handler))
        .route("/api/tables/structure", get(table_structure_handler))
        .route("/api/tables/data", post(table_data_handler))
        .route("/api/tables/apply", post(apply_changes_handler))
        .route("/api/tables/columns/add", post(add_column_handler))
        .route("/api/tables/columns/drop", post(drop_column_handler))
        .route("/api/tables/drop", post(drop_table_handler))
        .route("/api/tables/truncate", post(truncate_table_handler))
        .route("/api/tables/rename", post(rename_table_handler))
        .route("/api/sql/execute", post(execute_sql_handler))
        .route("/api/history", get(list_history_handler).delete(clear_history_handler))
        .route("/api/export", post(export_table_handler))
        .route("/api/import", post(import_rows_handler))
        .route("/api/settings", get(get_settings_handler).put(save_settings_handler))
        .fallback(static_handler)
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([127, 0, 0, 1], preferred_port));
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(_) => tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).await?,
    };
    let bound_addr = listener.local_addr()?;
    let url = format!("http://{}", bound_addr);

    println!("╔══════════════════════════════════════════════╗");
    println!("║  Filli — Modern PostgreSQL Yöneticisi v1.0   ║");
    println!("║  Rust Engine + gemiui Design System          ║");
    println!("╚══════════════════════════════════════════════╝");
    println!("  Adres: {}", url);
    println!("  Ayarlar: {}", storage::config_dir().display());
    println!("  Kapatmak için bu pencereyi kapatın veya Ctrl+C basın.");

    if !no_open {
        let open_url = url.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            open_desktop_window(&open_url);
        });
    }

    axum::serve(listener, app).await?;
    Ok(())
}
