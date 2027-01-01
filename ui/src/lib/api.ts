import type {
  ActiveSessionInfo,
  ApplyChangesResponse,
  AppSettings,
  ConnectionProfile,
  ConnectionTestRequest,
  ConnectionTestResponse,
  DatabaseInfo,
  DeleteRowOp,
  DetectedSystemInfo,
  ExportResponse,
  FilterRule,
  InstallJobStatus,
  NewColumnSpec,
  QueryHistoryItem,
  RemoteSshConfig,
  SqlEngine,
  SqlExecuteResponse,
  SqlInstallRequest,
  SystemCheckResponse,
  TableDataResponse,
  TableInfo,
  TableStructureResponse,
  UpdateRowOp,
} from '@/types'
import { getLang } from '@/lib/i18n'

let tokenOverride: string | null = null

function getFilliToken(): string {
  if (tokenOverride) return tokenOverride
  if (typeof document === 'undefined') return ''
  const meta = document.querySelector('meta[name="filli-token"]')
  return meta?.getAttribute('content') || ''
}

/** Re-reads the per-process session token from the served index page (self-heals stale windows). */
async function refreshFilliToken(): Promise<boolean> {
  try {
    const res = await fetch('/', { cache: 'no-store', credentials: 'same-origin' })
    const html = await res.text()
    const m = html.match(/name="filli-token"\s+content="([a-f0-9]+)"/i)
    if (m) {
      tokenOverride = m[1]
      return true
    }
  } catch {
    // ignore
  }
  return false
}

async function doFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = getFilliToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Filli-Lang': getLang(),
    ...(token ? { 'X-Filli-Token': token } : {}),
  }
  return fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  })
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await doFetch(path, init)
  } catch {
    // transient network hiccup: retry once
    await new Promise((r) => setTimeout(r, 250))
    res = await doFetch(path, init)
  }
  if (res.status === 401 && (await refreshFilliToken())) {
    res = await doFetch(path, init)
  }
  const text = await res.text()
  let data: unknown = {}
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: text }
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${res.status} hatası`
    throw new Error(errMsg)
  }
  return data as T
}

export const api = {
  heartbeat: () => request<{ ok: boolean }>('/api/app/heartbeat', { method: 'POST' }),
  quitApp: () => request<{ ok: boolean }>('/api/app/quit', { method: 'POST' }),

  getSession: () => request<ActiveSessionInfo>('/api/session'),
  listConnections: () => request<ConnectionProfile[]>('/api/connections'),
  saveConnection: (profile: Partial<ConnectionProfile>) =>
    request<ConnectionProfile>('/api/connections', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),
  deleteConnection: (id: string) =>
    request<{ ok: boolean }>(`/api/connections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  parseUrl: (url: string) =>
    request<{
      engine: SqlEngine
      host: string
      port: number
      username: string
      password: string
      database: string
      file_path?: string | null
      ssl_mode: string
    }>('/api/connections/parse-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  testConnection: (conn: ConnectionTestRequest) =>
    request<ConnectionTestResponse>('/api/connections/test', {
      method: 'POST',
      body: JSON.stringify(conn),
    }),
  connect: (payload: {
    profile_id?: string | null
    name?: string
    environment?: string
    connection: ConnectionTestRequest
  }) =>
    request<ActiveSessionInfo>('/api/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  disconnect: () => request<{ ok: boolean }>('/api/disconnect', { method: 'POST' }),

  listDatabases: () => request<DatabaseInfo[]>('/api/databases'),
  createDatabase: (payload: {
    name: string
    owner?: string
    encoding?: string
    template?: string
    comment?: string
  }) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/databases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  renameDatabase: (old_name: string, new_name: string) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/databases/rename', {
      method: 'POST',
      body: JSON.stringify({ old_name, new_name }),
    }),
  switchDatabase: (database: string) =>
    request<ActiveSessionInfo>('/api/databases/switch', {
      method: 'POST',
      body: JSON.stringify({ database }),
    }),
  dropDatabase: (name: string, force: boolean) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/databases/drop', {
      method: 'POST',
      body: JSON.stringify({ name, force }),
    }),

  listSchemas: () => request<string[]>('/api/schemas'),
  listTables: (schema?: string) =>
    request<TableInfo[]>(
      schema ? `/api/tables?schema=${encodeURIComponent(schema)}` : '/api/tables',
    ),
  getTableStructure: (schema: string, table: string) =>
    request<TableStructureResponse>(
      `/api/tables/structure?schema=${encodeURIComponent(schema)}&table=${encodeURIComponent(table)}`,
    ),
  getTableData: (payload: {
    schema: string
    table: string
    limit: number
    offset: number
    order_by?: string | null
    order_dir?: 'ASC' | 'DESC'
    filters: FilterRule[]
    quick_search?: string
  }) =>
    request<TableDataResponse>('/api/tables/data', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  applyChanges: (payload: {
    schema: string
    table: string
    inserts: Record<string, unknown>[]
    updates: UpdateRowOp[]
    deletes: DeleteRowOp[]
    preview_only?: boolean
  }) =>
    request<ApplyChangesResponse>('/api/tables/apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createTable: (payload: {
    schema: string
    table_name: string
    columns: NewColumnSpec[]
    comment?: string
    preview_only?: boolean
    engine?: SqlEngine
  }) =>
    request<{ ok: boolean; sql: string; message?: string }>('/api/tables', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  duplicateTable: (schema: string, table: string, new_name: string, include_data = true) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/duplicate', {
      method: 'POST',
      body: JSON.stringify({ schema, table, new_name, include_data }),
    }),
  addColumn: (schema: string, table: string, column: NewColumnSpec) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/columns/add', {
      method: 'POST',
      body: JSON.stringify({ schema, table, column }),
    }),
  dropColumn: (schema: string, table: string, column_name: string, cascade = false) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/columns/drop', {
      method: 'POST',
      body: JSON.stringify({ schema, table, column_name, cascade }),
    }),
  dropTable: (schema: string, table: string, cascade = false) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/drop', {
      method: 'POST',
      body: JSON.stringify({ schema, table, cascade }),
    }),
  truncateTable: (schema: string, table: string, restart_identity = true, cascade = false) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/truncate', {
      method: 'POST',
      body: JSON.stringify({ schema, table, restart_identity, cascade }),
    }),
  renameTable: (schema: string, table: string, new_name: string) =>
    request<{ ok: boolean; sql: string; message: string }>('/api/tables/rename', {
      method: 'POST',
      body: JSON.stringify({ schema, table, new_name }),
    }),

  executeSql: (sql: string, max_rows = 1000) =>
    request<SqlExecuteResponse>('/api/sql/execute', {
      method: 'POST',
      body: JSON.stringify({ sql, max_rows }),
    }),
  getSqlDrafts: () => request<Record<string, string>>('/api/sql/drafts'),
  saveSqlDraft: (key: string, sql: string) =>
    request<{ ok: boolean }>('/api/sql/drafts', {
      method: 'PUT',
      body: JSON.stringify({ key, sql }),
    }),
  listHistory: () => request<QueryHistoryItem[]>('/api/history'),
  clearHistory: () => request<{ ok: boolean }>('/api/history', { method: 'DELETE' }),

  exportTable: (payload: {
    schema: string
    table: string
    format: 'csv' | 'json' | 'sql'
    filters: FilterRule[]
    limit?: number
  }) =>
    request<ExportResponse>('/api/export', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importRows: (payload: {
    schema: string
    table: string
    format: 'csv' | 'json'
    content: string
  }) =>
    request<ApplyChangesResponse>('/api/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (settings: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  checkSystem: () => request<SystemCheckResponse>('/api/system/check'),
  installDependencies: () =>
    request<{ ok: boolean; logs: string[]; status: SystemCheckResponse }>(
      '/api/system/install-dependencies',
      { method: 'POST' },
    ),
  updateFilli: () =>
    request<{ ok: boolean; message: string }>('/api/system/update-filli', {
      method: 'POST',
    }),

  detectLocalSystem: () => request<DetectedSystemInfo>('/api/installer/detect-local'),
  detectRemoteSystem: (ssh: RemoteSshConfig) =>
    request<DetectedSystemInfo>('/api/installer/detect-remote', {
      method: 'POST',
      body: JSON.stringify(ssh),
    }),
  previewInstall: (req: SqlInstallRequest, detected_pm?: string) =>
    request<{ commands: string[] }>('/api/installer/preview', {
      method: 'POST',
      body: JSON.stringify({ request: req, detected_pm }),
    }),
  startInstall: (req: SqlInstallRequest) =>
    request<InstallJobStatus>('/api/installer/start', {
      method: 'POST',
      body: JSON.stringify(req),
    }),
  getInstallJob: (id: string) =>
    request<InstallJobStatus>(`/api/installer/jobs/${encodeURIComponent(id)}`),
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
