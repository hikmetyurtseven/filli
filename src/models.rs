use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SqlEngine {
    Postgres,
    Mysql,
    Mariadb,
    Sqlite,
    Mssql,
    Clickhouse,
    Cockroachdb,
}

impl Default for SqlEngine {
    fn default() -> Self {
        Self::Postgres
    }
}

impl SqlEngine {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Postgres => "postgres",
            Self::Mysql => "mysql",
            Self::Mariadb => "mariadb",
            Self::Sqlite => "sqlite",
            Self::Mssql => "mssql",
            Self::Clickhouse => "clickhouse",
            Self::Cockroachdb => "cockroachdb",
        }
    }

    pub fn default_port(&self) -> u16 {
        match self {
            Self::Postgres => 5432,
            Self::Mysql | Self::Mariadb => 3306,
            Self::Sqlite => 0,
            Self::Mssql => 1433,
            Self::Clickhouse => 8123,
            Self::Cockroachdb => 26257,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionProfile {
    pub id: String,
    #[serde(default)]
    pub engine: SqlEngine,
    pub name: String,
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_pg_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default = "default_database")]
    pub database: String,
    #[serde(default)]
    pub file_path: Option<String>,
    #[serde(default = "default_ssl_mode")]
    pub ssl_mode: String,
    #[serde(default)]
    pub allow_invalid_certs: bool,
    #[serde(default = "default_env")]
    pub environment: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub remember_password: bool,
    #[serde(default)]
    pub last_connected_at: Option<String>,
}

fn default_pg_port() -> u16 {
    5432
}
fn default_database() -> String {
    "postgres".to_string()
}
fn default_ssl_mode() -> String {
    "prefer".to_string()
}
fn default_env() -> String {
    "local".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionTestRequest {
    #[serde(default)]
    pub engine: SqlEngine,
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub database: String,
    #[serde(default)]
    pub file_path: Option<String>,
    #[serde(default = "default_ssl_mode")]
    pub ssl_mode: String,
    #[serde(default)]
    pub allow_invalid_certs: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionTestResponse {
    pub ok: bool,
    pub message: String,
    pub version: Option<String>,
    pub latency_ms: u64,
    pub database: Option<String>,
    pub username: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectRequest {
    pub profile_id: Option<String>,
    pub connection: ConnectionTestRequest,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub environment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveSessionInfo {
    pub connected: bool,
    pub engine: SqlEngine,
    pub profile_id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub database: String,
    pub file_path: Option<String>,
    pub ssl_mode: String,
    pub environment: String,
    pub version: Option<String>,
    pub server_encoding: Option<String>,
    pub current_user: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatabaseInfo {
    pub name: String,
    pub owner: String,
    pub encoding: String,
    pub collation: String,
    pub size_bytes: i64,
    pub size_pretty: String,
    pub is_template: bool,
    pub active_connections: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateDatabaseRequest {
    pub name: String,
    #[serde(default)]
    pub owner: Option<String>,
    #[serde(default)]
    pub encoding: Option<String>,
    #[serde(default)]
    pub template: Option<String>,
    #[serde(default)]
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenameDatabaseRequest {
    pub old_name: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropDatabaseRequest {
    pub name: String,
    #[serde(default)]
    pub force: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableInfo {
    pub schema: String,
    pub name: String,
    pub table_type: String,
    pub estimated_rows: i64,
    pub size_pretty: String,
    pub size_bytes: i64,
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColumnInfo {
    pub name: String,
    pub data_type: String,
    pub udt_name: String,
    pub is_nullable: bool,
    pub default_value: Option<String>,
    pub is_primary_key: bool,
    pub ordinal_position: i32,
    pub max_length: Option<i32>,
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndexInfo {
    pub name: String,
    pub definition: String,
    pub is_unique: bool,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ForeignKeyInfo {
    pub constraint_name: String,
    pub column_name: String,
    pub foreign_schema: String,
    pub foreign_table: String,
    pub foreign_column: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableStructureResponse {
    pub schema: String,
    pub table: String,
    pub columns: Vec<ColumnInfo>,
    pub primary_keys: Vec<String>,
    pub indexes: Vec<IndexInfo>,
    pub foreign_keys: Vec<ForeignKeyInfo>,
    pub estimated_rows: i64,
    pub size_pretty: String,
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FilterRule {
    pub column: String,
    pub operator: String,
    #[serde(default)]
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableDataRequest {
    pub schema: String,
    pub table: String,
    #[serde(default = "default_limit")]
    pub limit: i64,
    #[serde(default)]
    pub offset: i64,
    #[serde(default)]
    pub order_by: Option<String>,
    #[serde(default)]
    pub order_dir: Option<String>,
    #[serde(default)]
    pub filters: Vec<FilterRule>,
    #[serde(default)]
    pub quick_search: Option<String>,
}

fn default_limit() -> i64 {
    100
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RowItem {
    pub ctid: String,
    pub data: serde_json::Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableDataResponse {
    pub schema: String,
    pub table: String,
    pub columns: Vec<ColumnInfo>,
    pub primary_keys: Vec<String>,
    pub rows: Vec<RowItem>,
    pub total_count: i64,
    pub limit: i64,
    pub offset: i64,
    pub execution_ms: u64,
    pub generated_sql: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateRowOp {
    pub pk_where: Option<serde_json::Map<String, Value>>,
    pub ctid: Option<String>,
    pub changes: serde_json::Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeleteRowOp {
    pub pk_where: Option<serde_json::Map<String, Value>>,
    pub ctid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApplyChangesRequest {
    pub schema: String,
    pub table: String,
    #[serde(default)]
    pub inserts: Vec<serde_json::Map<String, Value>>,
    #[serde(default)]
    pub updates: Vec<UpdateRowOp>,
    #[serde(default)]
    pub deletes: Vec<DeleteRowOp>,
    #[serde(default)]
    pub preview_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApplyChangesResponse {
    pub ok: bool,
    pub affected_rows: u64,
    pub executed_sql: Vec<String>,
    pub execution_ms: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewColumnSpec {
    pub name: String,
    pub data_type: String,
    #[serde(default = "default_true")]
    pub is_nullable: bool,
    #[serde(default)]
    pub is_primary_key: bool,
    #[serde(default)]
    pub is_unique: bool,
    #[serde(default)]
    pub default_value: Option<String>,
    #[serde(default)]
    pub references_table: Option<String>,
    #[serde(default)]
    pub references_column: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTableRequest {
    #[serde(default = "default_public")]
    pub schema: String,
    pub table_name: String,
    pub columns: Vec<NewColumnSpec>,
    #[serde(default)]
    pub comment: Option<String>,
    #[serde(default)]
    pub preview_only: bool,
    #[serde(default)]
    pub engine: Option<SqlEngine>,
}

fn default_public() -> String {
    "public".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateTableRequest {
    pub schema: String,
    pub table: String,
    pub new_name: String,
    #[serde(default = "default_true")]
    pub include_data: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AddColumnRequest {
    pub schema: String,
    pub table: String,
    pub column: NewColumnSpec,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropColumnRequest {
    pub schema: String,
    pub table: String,
    pub column_name: String,
    #[serde(default)]
    pub cascade: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropTableRequest {
    pub schema: String,
    pub table: String,
    #[serde(default)]
    pub cascade: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TruncateTableRequest {
    pub schema: String,
    pub table: String,
    #[serde(default)]
    pub restart_identity: bool,
    #[serde(default)]
    pub cascade: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenameTableRequest {
    pub schema: String,
    pub table: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqlExecuteRequest {
    pub sql: String,
    #[serde(default)]
    pub max_rows: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqlStatementResult {
    pub kind: String,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
    pub row_count: u64,
    pub command_tag: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqlExecuteResponse {
    pub ok: bool,
    pub results: Vec<SqlStatementResult>,
    pub execution_ms: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueryHistoryItem {
    pub id: String,
    #[serde(default)]
    pub engine: SqlEngine,
    pub sql: String,
    pub database: String,
    pub connection_name: String,
    pub executed_at: String,
    pub execution_ms: u64,
    pub ok: bool,
    pub row_count: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportRequest {
    pub schema: String,
    pub table: String,
    pub format: String,
    #[serde(default)]
    pub filters: Vec<FilterRule>,
    #[serde(default)]
    pub limit: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportResponse {
    pub filename: String,
    pub mime_type: String,
    pub content: String,
    pub row_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportRowsRequest {
    pub schema: String,
    pub table: String,
    pub format: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_accent")]
    pub accent_color: String,
    #[serde(default = "default_normal")]
    pub font_scale: String,
    #[serde(default = "default_normal")]
    pub grid_density: String,
    #[serde(default = "default_left")]
    pub sidebar_position: String,
    #[serde(default)]
    pub striped_rows: bool,
    #[serde(default = "default_true")]
    pub show_cell_borders: bool,
    #[serde(default = "default_modern")]
    pub border_radius: String,
    #[serde(default = "default_jetbrains")]
    pub code_font: String,
    #[serde(default = "default_page_size")]
    pub default_page_size: i64,
    #[serde(default = "default_true")]
    pub confirm_dangerous_actions: bool,
    #[serde(default = "default_true")]
    pub auto_limit_sql: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_true")]
    pub auto_check_dependencies: bool,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_ui_font")]
    pub ui_font: String,
    #[serde(default)]
    pub custom_ui_font: String,
    #[serde(default)]
    pub custom_code_font: String,
    #[serde(default = "default_sql_preset")]
    pub sql_color_preset: String,
    #[serde(default)]
    pub sql_colors: std::collections::HashMap<String, String>,
    #[serde(default = "default_true")]
    pub sql_syntax_highlight: bool,
}

fn default_language() -> String {
    "auto".to_string()
}
fn default_ui_font() -> String {
    "inter".to_string()
}
fn default_sql_preset() -> String {
    "auto".to_string()
}

fn default_theme() -> String {
    "dark".to_string()
}
fn default_accent() -> String {
    "theme".to_string()
}
fn default_normal() -> String {
    "normal".to_string()
}
fn default_left() -> String {
    "left".to_string()
}
fn default_modern() -> String {
    "modern".to_string()
}
fn default_jetbrains() -> String {
    "jetbrains".to_string()
}
fn default_page_size() -> i64 {
    100
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            accent_color: default_accent(),
            font_scale: default_normal(),
            grid_density: default_normal(),
            sidebar_position: default_left(),
            striped_rows: false,
            show_cell_borders: true,
            border_radius: default_modern(),
            code_font: default_jetbrains(),
            default_page_size: default_page_size(),
            confirm_dangerous_actions: true,
            auto_limit_sql: true,
            auto_check_updates: true,
            auto_check_dependencies: true,
            language: default_language(),
            ui_font: default_ui_font(),
            custom_ui_font: String::new(),
            custom_code_font: String::new(),
            sql_color_preset: default_sql_preset(),
            sql_colors: std::collections::HashMap::new(),
            sql_syntax_highlight: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseUrlRequest {
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseUrlResponse {
    pub engine: SqlEngine,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub database: String,
    pub file_path: Option<String>,
    pub ssl_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DependencyItem {
    pub id: String,
    pub name: String,
    pub description: String,
    pub required: bool,
    pub installed: bool,
    pub version: Option<String>,
    pub install_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemCheckResponse {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_url: Option<String>,
    pub download_url: Option<String>,
    pub release_notes: Option<String>,
    pub dependencies_ok: bool,
    pub missing_count: usize,
    pub dependencies: Vec<DependencyItem>,
    pub data_dir: String,
    pub data_file: String,
    pub os_name: String,
    pub os_arch: String,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteSshConfig {
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub port: u16,
    #[serde(default = "default_root")]
    pub username: String,
    #[serde(default = "default_pw_auth")]
    pub auth_type: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub private_key_path: Option<String>,
    #[serde(default = "default_true")]
    pub use_sudo: bool,
}

fn default_ssh_port() -> u16 {
    22
}
fn default_root() -> String {
    "root".to_string()
}
fn default_pw_auth() -> String {
    "password".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedSystemInfo {
    pub ok: bool,
    pub target: String,
    pub os_id: String,
    pub os_name: String,
    pub os_version: String,
    pub arch: String,
    pub package_manager: String,
    pub disk_free: Option<String>,
    pub ram_total: Option<String>,
    pub installed_engines: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqlInstallRequest {
    pub target: String, // "local" | "remote"
    pub engine: SqlEngine,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub port: u16,
    #[serde(default)]
    pub admin_password: String,
    #[serde(default)]
    pub initial_database: Option<String>,
    #[serde(default)]
    pub allow_remote: bool,
    #[serde(default = "default_true")]
    pub auto_start: bool,
    #[serde(default = "default_true")]
    pub auto_add_connection: bool,
    #[serde(default)]
    pub sqlite_file_name: Option<String>,
    #[serde(default)]
    pub remote: Option<RemoteSshConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallJobStatus {
    pub id: String,
    pub engine: SqlEngine,
    pub target: String,
    pub status: String, // "running" | "completed" | "failed"
    pub progress: u8,
    pub step: String,
    pub logs: Vec<String>,
    pub error: Option<String>,
    pub created_profile_id: Option<String>,
}
