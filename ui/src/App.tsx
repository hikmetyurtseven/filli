import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Database,
  PanelLeft,
  Server,
  Settings,
  Table2,
  Terminal,
  X,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import ConnectionsPanel from '@/components/ConnectionsPanel'
import DatabasesPanel from '@/components/DatabasesPanel'
import TableExplorerPanel from '@/components/TableExplorerPanel'
import SqlPanel from '@/components/SqlPanel'
import SettingsPanel from '@/components/SettingsPanel'
import { api } from '@/lib/api'
import type {
  ActiveSessionInfo,
  AppSettings,
  ConnectionProfile,
  DatabaseInfo,
  QueryHistoryItem,
  TableInfo,
  ToastMessage,
} from '@/types'

type ActivePanel = 'connections' | 'databases' | 'tables' | 'sql' | 'settings'

const EMPTY_SESSION: ActiveSessionInfo = {
  connected: false,
  name: '',
  host: '',
  port: 5432,
  username: '',
  database: '',
  ssl_mode: 'prefer',
  environment: 'local',
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  default_page_size: 100,
  confirm_dangerous_actions: true,
  auto_limit_sql: true,
}

function applyThemeClass(theme: AppSettings['theme']) {
  const root = document.documentElement
  root.classList.remove('dark', 'theme-github', 'theme-dracula')
  if (theme === 'dark') root.classList.add('dark')
  if (theme === 'github') root.classList.add('theme-github')
  if (theme === 'dracula') root.classList.add('dark', 'theme-dracula')
}

export default function App() {
  const [activePanel, setActivePanel] = useState<ActivePanel>('connections')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const [session, setSession] = useState<ActiveSessionInfo>(EMPTY_SESSION)
  const [connections, setConnections] = useState<ConnectionProfile[]>([])
  const [databases, setDatabases] = useState<DatabaseInfo[]>([])
  const [schemas, setSchemas] = useState<string[]>([])
  const [tables, setTables] = useState<TableInfo[]>([])
  const [selectedTable, setSelectedTable] = useState<TableInfo | null>(null)
  const [history, setHistory] = useState<QueryHistoryItem[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [loadingDbs, setLoadingDbs] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const onToast = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'default') => {
      const id = `${Date.now()}-${Math.random()}`
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }])
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, 4200)
    },
    [],
  )

  const refreshConnections = useCallback(async () => {
    try {
      const list = await api.listConnections()
      setConnections(list)
    } catch {
      // ignore initial error
    }
  }, [])

  const refreshHistory = useCallback(async () => {
    try {
      const h = await api.listHistory()
      setHistory(h)
    } catch {
      // ignore
    }
  }, [])

  const refreshDatabases = useCallback(async () => {
    setLoadingDbs(true)
    try {
      const dbs = await api.listDatabases()
      setDatabases(dbs)
    } catch {
      setDatabases([])
    } finally {
      setLoadingDbs(false)
    }
  }, [])

  const refreshSchemaAndTables = useCallback(async () => {
    try {
      const [sc, tb] = await Promise.all([api.listSchemas(), api.listTables()])
      setSchemas(sc)
      setTables(tb)
    } catch {
      setSchemas([])
      setTables([])
    }
  }, [])

  useEffect(() => {
    applyThemeClass(settings.theme)
  }, [settings.theme])

  useEffect(() => {
    ;(async () => {
      try {
        const [sess, conns, hist, cfg] = await Promise.all([
          api.getSession(),
          api.listConnections(),
          api.listHistory(),
          api.getSettings(),
        ])
        setSession(sess)
        setConnections(conns)
        setHistory(hist)
        setSettings(cfg)
        applyThemeClass(cfg.theme)
        if (sess.connected) {
          setActivePanel('tables')
          await Promise.all([refreshDatabases(), refreshSchemaAndTables()])
        }
      } catch {
        // backend warming up
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleConnected = async (info: ActiveSessionInfo) => {
    setSession(info)
    setSelectedTable(null)
    await Promise.all([refreshDatabases(), refreshSchemaAndTables(), refreshConnections()])
    setActivePanel('tables')
  }

  const handleDisconnected = () => {
    setSession(EMPTY_SESSION)
    setDatabases([])
    setSchemas([])
    setTables([])
    setSelectedTable(null)
    setActivePanel('connections')
  }

  const handleSwitchDatabase = async (dbName: string) => {
    try {
      const info = await api.switchDatabase(dbName)
      setSession(info)
      setSelectedTable(null)
      await Promise.all([refreshDatabases(), refreshSchemaAndTables()])
      onToast('Veritabanı değiştirildi', `Aktif veritabanı: ${info.database}`, 'success')
      setActivePanel('tables')
    } catch (e) {
      onToast('Geçiş hatası', (e as Error).message, 'destructive')
    }
  }

  const handleSaveSettings = async (next: AppSettings) => {
    try {
      const saved = await api.saveSettings(next)
      setSettings(saved)
      applyThemeClass(saved.theme)
      onToast('Ayarlar kaydedildi', undefined, 'success')
    } catch (e) {
      onToast('Kaydedilemedi', (e as Error).message, 'destructive')
    }
  }

  const navItems: { id: ActivePanel; label: string; icon: React.ReactNode; disabled?: boolean }[] = [
    { id: 'connections', label: 'Bağlantılar', icon: <Server className="h-4 w-4 shrink-0" /> },
    { id: 'databases', label: 'Veritabanları', icon: <Database className="h-4 w-4 shrink-0" /> },
    { id: 'tables', label: 'Tablolar & Veri', icon: <Table2 className="h-4 w-4 shrink-0" /> },
    { id: 'sql', label: 'SQL Editörü', icon: <Terminal className="h-4 w-4 shrink-0" /> },
    { id: 'settings', label: 'Ayarlar', icon: <Settings className="h-4 w-4 shrink-0" /> },
  ]

  return (
    <div className="flex h-screen bg-background text-foreground overflow-hidden">
      {/* Sidebar — faithfully following MarkShawn2020/gemiui layout */}
      <div
        className={`${
          sidebarCollapsed ? 'w-16' : 'w-64'
        } border-r bg-muted/10 transition-all duration-200 flex flex-col shrink-0`}
      >
        {/* Header */}
        <div className="flex h-14 items-center px-3.5 shrink-0">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <img src="/filli.svg" alt="Filli" className="h-7 w-7 rounded-md shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base font-bold leading-none tracking-tight">Filli</h1>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">PostgreSQL Yöneticisi</p>
              </div>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={sidebarCollapsed ? 'mx-auto h-9 w-9' : 'ml-auto h-8 w-8'}
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
          >
            <PanelLeft className="h-4 w-4" />
          </Button>
        </div>

        <Separator />

        {/* Connection Pill when expanded */}
        {!sidebarCollapsed && (
          <div className="p-2.5 border-b">
            {session.connected ? (
              <div
                className={`rounded-md border p-2 text-xs ${
                  session.environment === 'production'
                    ? 'border-destructive/50 bg-destructive/10'
                    : 'border-emerald-500/30 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      session.environment === 'production' ? 'bg-destructive' : 'bg-emerald-500'
                    }`}
                  />
                  <span className="font-semibold truncate">{session.name}</span>
                </div>
                <p className="text-[11px] text-muted-foreground font-mono-code truncate mt-0.5">
                  {session.database}
                </p>
                {session.environment === 'production' && (
                  <Badge variant="destructive" className="mt-1 text-[9px] px-1.5 py-0">
                    CANLI ORTAM
                  </Badge>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-dashed p-2 text-[11px] text-muted-foreground text-center">
                Sunucuya bağlı değil
              </div>
            )}
          </div>
        )}

        {/* Navigation */}
        <div className="flex-1 p-2 overflow-y-auto">
          <nav className="space-y-1">
            {navItems.map((item) => (
              <Button
                key={item.id}
                variant={activePanel === item.id ? 'secondary' : 'ghost'}
                className={`w-full h-9 ${sidebarCollapsed ? 'px-2 justify-center' : 'justify-start'}`}
                onClick={() => setActivePanel(item.id)}
                title={item.label}
              >
                {item.icon}
                {!sidebarCollapsed && <span className="ml-2 text-sm">{item.label}</span>}
              </Button>
            ))}
          </nav>
        </div>

        {/* Bottom quick section matching gemiui Sidebar.tsx */}
        {!sidebarCollapsed && (
          <div className="flex h-44 flex-col border-t p-2 shrink-0">
            <div className="flex items-center justify-between mb-1.5 px-1">
              <h3 className="text-xs font-medium text-muted-foreground">
                {session.connected ? 'Hızlı Tablolar' : 'Kayıtlı Sunucular'}
              </h3>
              <span className="text-[10px] text-muted-foreground">
                {session.connected ? tables.length : connections.length}
              </span>
            </div>
            <ScrollArea className="flex-1">
              <div className="space-y-0.5">
                {session.connected ? (
                  tables.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground px-1 py-2">Tablo yok</p>
                  ) : (
                    tables.slice(0, 15).map((t) => (
                      <button
                        key={`${t.schema}.${t.name}`}
                        type="button"
                        onClick={() => {
                          setSelectedTable(t)
                          setActivePanel('tables')
                        }}
                        className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent text-left"
                      >
                        <Table2 className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className="text-xs truncate font-mono-code">{t.name}</span>
                      </button>
                    ))
                  )
                ) : connections.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground px-1 py-2">Henüz bağlantı yok</p>
                ) : (
                  connections.slice(0, 8).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActivePanel('connections')}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent text-left"
                    >
                      <Server className="h-3 w-3 text-muted-foreground shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{c.name}</p>
                        <p className="text-[10px] text-muted-foreground truncate font-mono-code">
                          {c.host}:{c.port}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activePanel === 'connections' && (
          <ConnectionsPanel
            connections={connections}
            session={session}
            onRefreshConnections={refreshConnections}
            onConnected={handleConnected}
            onDisconnected={handleDisconnected}
            onToast={onToast}
          />
        )}
        {activePanel === 'databases' && (
          <DatabasesPanel
            session={session}
            databases={databases}
            loading={loadingDbs}
            onRefresh={refreshDatabases}
            onSwitchDatabase={handleSwitchDatabase}
            onGoToConnections={() => setActivePanel('connections')}
            onToast={onToast}
          />
        )}
        {activePanel === 'tables' && (
          <TableExplorerPanel
            session={session}
            schemas={schemas}
            tables={tables}
            selectedTable={selectedTable}
            defaultPageSize={settings.default_page_size}
            onSelectTable={setSelectedTable}
            onRefreshTables={refreshSchemaAndTables}
            onGoToConnections={() => setActivePanel('connections')}
            onToast={onToast}
          />
        )}
        {activePanel === 'sql' && (
          <SqlPanel
            session={session}
            history={history}
            autoLimit={settings.auto_limit_sql}
            onRefreshHistory={refreshHistory}
            onSchemaChanged={refreshSchemaAndTables}
            onGoToConnections={() => setActivePanel('connections')}
            onToast={onToast}
          />
        )}
        {activePanel === 'settings' && (
          <SettingsPanel
            settings={settings}
            session={session}
            onSave={handleSaveSettings}
          />
        )}
      </div>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border p-3 shadow-lg flex items-start gap-2.5 text-xs transition-all ${
              t.variant === 'destructive'
                ? 'bg-destructive text-destructive-foreground border-destructive'
                : t.variant === 'success'
                  ? 'bg-card border-emerald-500/50 text-foreground'
                  : 'bg-card border-border text-foreground'
            }`}
          >
            {t.variant === 'destructive' ? (
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : t.variant === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            ) : null}
            <div className="flex-1 min-w-0">
              <p className="font-semibold">{t.title}</p>
              {t.description && <p className="opacity-85 mt-0.5 break-words">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
