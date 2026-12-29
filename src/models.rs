use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionProfile {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default = "default_database")]
    pub database: String,
    #[serde(default = "default_ssl_mode")]
    pub ssl_mode: String, // "disable" | "prefer" | "require"
    #[serde(default = "default_env")]
    pub environment: String, // "local" | "development" | "production"
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub remember_password: bool,
    #[serde(default)]
    pub last_connected_at: Option<String>,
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
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default = "default_database")]
    pub database: String,
    #[serde(default = "default_ssl_mode")]
    pub ssl_mode: String,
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
    pub profile_id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub database: String,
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
pub struct DropDatabaseRequest {
    pub name: String,
    #[serde(default)]
    pub force: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableInfo {
    pub schema: String,
    pub name: String,
    pub table_type: String, // "BASE TABLE" | "VIEW" | "MATERIALIZED VIEW"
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
    pub operator: String, // "=" | "!=" | "ILIKE" | "LIKE" | ">" | ">=" | "<" | "<=" | "IS NULL" | "IS NOT NULL" | "IN"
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
    pub order_dir: Option<String>, // "ASC" | "DESC"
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
}

fn default_public() -> String {
    "public".to_string()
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
    pub kind: String, // "rows" | "command"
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
    pub format: String, // "csv" | "json" | "sql"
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
    pub format: String, // "json" | "csv"
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    #[serde(default = "default_theme")]
    pub theme: String, // "default" | "dark" | "github" | "dracula"
    #[serde(default = "default_page_size")]
    pub default_page_size: i64,
    #[serde(default = "default_true")]
    pub confirm_dangerous_actions: bool,
    #[serde(default = "default_true")]
    pub auto_limit_sql: bool,
}

fn default_theme() -> String {
    "dark".to_string()
}
fn default_page_size() -> i64 {
    100
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            default_page_size: default_page_size(),
            confirm_dangerous_actions: true,
            auto_limit_sql: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseUrlRequest {
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseUrlResponse {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub database: String,
    pub ssl_mode: String,
}
