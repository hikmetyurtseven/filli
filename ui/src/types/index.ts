export type SqlEngine =
  | 'postgres'
  | 'mysql'
  | 'mariadb'
  | 'sqlite'
  | 'mssql'
  | 'clickhouse'
  | 'cockroachdb'

export interface SqlEngineMeta {
  id: SqlEngine
  label: string
  shortLabel: string
  defaultPort: number
  defaultUser: string
  defaultDatabase: string
  isFileBased?: boolean
  badgeColor: string
  description: string
}

export const SQL_ENGINES: SqlEngineMeta[] = [
  {
    id: 'postgres',
    label: 'PostgreSQL',
    shortLabel: 'PG',
    defaultPort: 5432,
    defaultUser: 'postgres',
    defaultDatabase: 'postgres',
    badgeColor: '#336791',
    description: 'Gelişmiş açık kaynaklı ilişkisel veritabanı (Supabase, Neon, RDS uyumlu)',
  },
  {
    id: 'mysql',
    label: 'MySQL',
    shortLabel: 'MySQL',
    defaultPort: 3306,
    defaultUser: 'root',
    defaultDatabase: 'mysql',
    badgeColor: '#00758f',
    description: 'Dünyanın en yaygın açık kaynak web ve uygulama veritabanı',
  },
  {
    id: 'mariadb',
    label: 'MariaDB',
    shortLabel: 'MariaDB',
    defaultPort: 3306,
    defaultUser: 'root',
    defaultDatabase: 'mysql',
    badgeColor: '#c0765a',
    description: 'Yüksek performanslı MySQL uyumlu topluluk veritabanı sunucusu',
  },
  {
    id: 'sqlite',
    label: 'SQLite',
    shortLabel: 'SQLite',
    defaultPort: 0,
    defaultUser: '',
    defaultDatabase: 'main',
    isFileBased: true,
    badgeColor: '#0f80cc',
    description: 'Sunucusuz, tek dosyalı gömülü yerel SQL motoru (.db / .sqlite / :memory:)',
  },
  {
    id: 'mssql',
    label: 'Microsoft SQL Server (T-SQL)',
    shortLabel: 'MSSQL',
    defaultPort: 1433,
    defaultUser: 'sa',
    defaultDatabase: 'master',
    badgeColor: '#cc2927',
    description: 'Kurumsal Microsoft SQL Server ve Azure SQL (T-SQL / TDS protokolü)',
  },
  {
    id: 'clickhouse',
    label: 'ClickHouse',
    shortLabel: 'CH',
    defaultPort: 8123,
    defaultUser: 'default',
    defaultDatabase: 'default',
    badgeColor: '#d9a300',
    description: 'Ultra hızlı sütun bazlı analitik OLAP SQL veritabanı',
  },
  {
    id: 'cockroachdb',
    label: 'CockroachDB',
    shortLabel: 'CRDB',
    defaultPort: 26257,
    defaultUser: 'root',
    defaultDatabase: 'defaultdb',
    badgeColor: '#6933ff',
    description: 'Bulut tabanlı dağıtık, yüksek erişilebilirlikli PostgreSQL uyumlu SQL',
  },
]

export function getEngineMeta(engine?: string): SqlEngineMeta {
  return SQL_ENGINES.find((e) => e.id === engine) || SQL_ENGINES[0]
}

export interface ConnectionProfile {
  id: string
  engine: SqlEngine
  name: string
  host: string
  port: number
  username: string
  password: string
  database: string
  file_path?: string
  ssl_mode: 'disable' | 'prefer' | 'require'
  allow_invalid_certs?: boolean
  environment: 'local' | 'development' | 'production'
  color?: string | null
  remember_password: boolean
  last_connected_at?: string | null
}

export interface ConnectionTestRequest {
  engine: SqlEngine
  host: string
  port: number
  username: string
  password: string
  database: string
  file_path?: string
  ssl_mode: string
  allow_invalid_certs?: boolean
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
  engine: SqlEngine
  profile_id?: string | null
  name: string
  host: string
  port: number
  username: string
  database: string
  file_path?: string | null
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
  engine?: SqlEngine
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

export type ThemeId =
  | 'dark'
  | 'default'
  | 'liquid-glass'
  | 'liquid-glass-light'
  | 'github'
  | 'github-dark'
  | 'dracula'
  | 'nord'
  | 'catppuccin'
  | 'tokyo-night'
  | 'emerald'
  | 'sunset'
  | 'monokai'
  | 'ocean'

export type AccentColorId =
  | 'theme'
  | 'blue'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'orange'

export type LanguageSetting = 'auto' | 'tr' | 'en'

export type UiFontId =
  | 'inter'
  | 'nunito'
  | 'system'
  | 'segoe'
  | 'arial'
  | 'verdana'
  | 'tahoma'
  | 'trebuchet'
  | 'georgia'
  | 'calibri'
  | 'custom'

export type CodeFontId = 'jetbrains' | 'fira' | 'cascadia' | 'consolas' | 'courier' | 'custom'

export type SqlTokenCategory =
  | 'keyword'
  | 'function'
  | 'type'
  | 'string'
  | 'number'
  | 'comment'
  | 'operator'
  | 'identifier'
  | 'punctuation'

export interface AppSettings {
  theme: ThemeId
  accent_color: AccentColorId
  font_scale: 'small' | 'normal' | 'large'
  grid_density: 'compact' | 'normal' | 'comfortable'
  sidebar_position: 'left' | 'right'
  striped_rows: boolean
  show_cell_borders: boolean
  border_radius: 'sharp' | 'modern' | 'rounded'
  code_font: CodeFontId
  default_page_size: number
  confirm_dangerous_actions: boolean
  auto_limit_sql: boolean
  auto_check_updates: boolean
  auto_check_dependencies: boolean
  language: LanguageSetting
  ui_font: UiFontId
  custom_ui_font: string
  custom_code_font: string
  sql_color_preset: string
  sql_colors: Partial<Record<SqlTokenCategory, string>>
  sql_syntax_highlight: boolean
}

export interface DependencyItem {
  id: string
  name: string
  description: string
  required: boolean
  installed: boolean
  version?: string | null
  install_hint: string
}

export interface SystemCheckResponse {
  current_version: string
  latest_version?: string | null
  update_available: boolean
  release_url?: string | null
  download_url?: string | null
  release_notes?: string | null
  dependencies_ok: boolean
  missing_count: number
  dependencies: DependencyItem[]
  data_dir: string
  data_file: string
  os_name: string
  os_arch: string
  checked_at: string
}

export interface RemoteSshConfig {
  host: string
  port: number
  username: string
  auth_type: 'password' | 'key'
  password?: string
  private_key_path?: string
  use_sudo: boolean
}

export interface DetectedSystemInfo {
  ok: boolean
  target: 'local' | 'remote'
  os_id: string
  os_name: string
  os_version: string
  arch: string
  package_manager: string
  disk_free?: string | null
  ram_total?: string | null
  installed_engines: string[]
  message: string
}

export interface SqlInstallRequest {
  target: 'local' | 'remote'
  engine: SqlEngine
  version?: string
  port: number
  admin_password: string
  initial_database?: string
  allow_remote: boolean
  auto_start: boolean
  auto_add_connection: boolean
  sqlite_file_name?: string
  remote?: RemoteSshConfig
}

export interface InstallJobStatus {
  id: string
  engine: SqlEngine
  target: 'local' | 'remote'
  status: 'running' | 'completed' | 'failed'
  progress: number
  step: string
  logs: string[]
  error?: string | null
  created_profile_id?: string | null
}

export interface ToastMessage {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'success' | 'destructive'
}
