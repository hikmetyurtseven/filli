export interface ConnectionProfile {
  id: string
  name: string
  host: string
  port: number
  username: string
  password: string
  database: string
  ssl_mode: 'disable' | 'prefer' | 'require'
  environment: 'local' | 'development' | 'production'
  color?: string | null
  remember_password: boolean
  last_connected_at?: string | null
}

export interface ConnectionTestRequest {
  host: string
  port: number
  username: string
  password: string
  database: string
  ssl_mode: string
}

export interface ConnectionTestResponse {
  ok: boolean
  message: string
  version?: string | null
  latency_ms: number
  database?: string | null
  username?: string | null
}

export interface ActiveSessionInfo {
  connected: boolean
  profile_id?: string | null
  name: string
  host: string
  port: number
  username: string
  database: string
  ssl_mode: string
  environment: string
  version?: string | null
  server_encoding?: string | null
  current_user?: string | null
}

export interface DatabaseInfo {
  name: string
  owner: string
  encoding: string
  collation: string
  size_bytes: number
  size_pretty: string
  is_template: boolean
  active_connections: number
}

export interface TableInfo {
  schema: string
  name: string
  table_type: string
  estimated_rows: number
  size_pretty: string
  size_bytes: number
  comment?: string | null
}

export interface ColumnInfo {
  name: string
  data_type: string
  udt_name: string
  is_nullable: boolean
  default_value?: string | null
  is_primary_key: boolean
  ordinal_position: number
  max_length?: number | null
  comment?: string | null
}

export interface IndexInfo {
  name: string
  definition: string
  is_unique: boolean
  is_primary: boolean
}

export interface ForeignKeyInfo {
  constraint_name: string
  column_name: string
  foreign_schema: string
  foreign_table: string
  foreign_column: string
}

export interface TableStructureResponse {
  schema: string
  table: string
  columns: ColumnInfo[]
  primary_keys: string[]
  indexes: IndexInfo[]
  foreign_keys: ForeignKeyInfo[]
  estimated_rows: number
  size_pretty: string
  comment?: string | null
}

export interface FilterRule {
  id?: string
  column: string
  operator: string
  value: string
}

export interface RowItem {
  ctid: string
  data: Record<string, unknown>
}

export interface TableDataResponse {
  schema: string
  table: string
  columns: ColumnInfo[]
  primary_keys: string[]
  rows: RowItem[]
  total_count: number
  limit: number
  offset: number
  execution_ms: number
  generated_sql: string
}

export interface UpdateRowOp {
  pk_where?: Record<string, unknown> | null
  ctid?: string | null
  changes: Record<string, unknown>
}

export interface DeleteRowOp {
  pk_where?: Record<string, unknown> | null
  ctid?: string | null
}

export interface ApplyChangesResponse {
  ok: boolean
  affected_rows: number
  executed_sql: string[]
  execution_ms: number
  message: string
}

export interface NewColumnSpec {
  name: string
  data_type: string
  is_nullable: boolean
  is_primary_key: boolean
  is_unique: boolean
  default_value?: string
  references_table?: string
  references_column?: string
}

export interface SqlStatementResult {
  kind: 'rows' | 'command'
  columns: string[]
  rows: (string | null)[][]
  row_count: number
  command_tag: string
  truncated: boolean
}

export interface SqlExecuteResponse {
  ok: boolean
  results: SqlStatementResult[]
  execution_ms: number
  error?: string | null
}

export interface QueryHistoryItem {
  id: string
  sql: string
  database: string
  connection_name: string
  executed_at: string
  execution_ms: number
  ok: boolean
  row_count: number
  error?: string | null
}

export interface ExportResponse {
  filename: string
  mime_type: string
  content: string
  row_count: number
}

export interface AppSettings {
  theme: 'default' | 'dark' | 'github' | 'dracula'
  default_page_size: number
  confirm_dangerous_actions: boolean
  auto_limit_sql: boolean
}

export interface ToastMessage {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'success' | 'destructive'
}
