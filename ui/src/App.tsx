import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  HardDriveDownload,
  Keyboard,
  PanelLeft,
  Plug,
  Power,
  Server,
  Settings,
  Table2,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FloatingContextMenu, type ContextMenuState } from '@/components/ui/context-menu'
import { LangFlag } from '@/components/Flags'
import ConnectionsPanel from '@/components/ConnectionsPanel'
import DatabasesPanel from '@/components/DatabasesPanel'
import TableExplorerPanel from '@/components/TableExplorerPanel'
import SqlPanel from '@/components/SqlPanel'
import SqlInstallerPanel from '@/components/SqlInstallerPanel'
import SettingsPanel from '@/components/SettingsPanel'
import { api } from '@/lib/api'
import { applyAppearance } from '@/lib/appearance'
import { I18nProvider, resolveLang, setCurrentLang, translate } from '@/lib/i18n'
import {
  getEngineMeta,
  type ActiveSessionInfo,
  type AppSettings,
  type ConnectionProfile,
  type DatabaseInfo,
  type QueryHistoryItem,
  type SystemCheckResponse,
  type TableInfo,
  type ToastMessage,
} from '@/types'

type ActivePanel = 'connections' | 'databases' | 'tables' | 'sql' | 'installer' | 'settings'

const EMPTY_SESSION: ActiveSessionInfo = {
  connected: false,
  engine: 'postgres',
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
  accent_color: 'theme',
  font_scale: 'normal',
  grid_density: 'normal',
  sidebar_position: 'left',
  striped_rows: false,
  show_cell_borders: true,
  border_radius: 'modern',
  code_font: 'jetbrains',
  default_page_size: 100,
  confirm_dangerous_actions: true,
  auto_limit_sql: true,
  auto_check_updates: true,
  auto_check_dependencies: true,
  language: 'auto',
  ui_font: 'inter',
  custom_ui_font: '',
  custom_code_font: '',
  sql_color_preset: 'auto',
  sql_colors: {},
  sql_syntax_highlight: true,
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
  const [systemStatus, setSystemStatus] = useState<SystemCheckResponse | null>(null)
  const [checkingSystem, setCheckingSystem] = useState(false)
  const [loadingDbs, setLoadingDbs] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  const lang = useMemo(() => resolveLang(settings.language), [settings.language])
  const t = useCallback(
    (key: string, params?: Record<string, string | number | null | undefined>) =>
      translate(lang, key, params),
    [lang],
  )

  useEffect(() => {
    setCurrentLang(lang)
  }, [lang])

  // Persistent SQL editor drafts
  const [sqlDrafts, setSqlDrafts] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('filli_sql_drafts_v1')
      return raw ? (JSON.parse(raw) as Record<string, string>) : {}
    } catch {
      return {}
    }
  })
  const [sqlDraftSaved, setSqlDraftSaved] = useState(true)
  const sqlSaveTimerRef = useRef<number | null>(null)
  const settingsSaveChainRef = useRef<Promise<void>>(Promise.resolve())

  const activeSqlDraftKey = useMemo(() => {
    if (!session.connected) return '__default__'
    return `${session.profile_id || session.host || 'local'}:${session.engine}:${session.database}`
  }, [session.connected, session.profile_id, session.host, session.engine, session.database])

  const activeSqlText = sqlDrafts[activeSqlDraftKey] ?? ''

  const handleSqlDraftChange = useCallback(
    (nextSql: string, flushNow = false) => {
      const key = activeSqlDraftKey
      setSqlDrafts((prev) => {
        const updated = { ...prev, [key]: nextSql }
        try {
          localStorage.setItem('filli_sql_drafts_v1', JSON.stringify(updated))
        } catch {
          // ignore storage quota errors
        }
        return updated
      })

      if (sqlSaveTimerRef.current !== null) {
        window.clearTimeout(sqlSaveTimerRef.current)
        sqlSaveTimerRef.current = null
      }

      if (flushNow) {
        setSqlDraftSaved(true)
        api.saveSqlDraft(key, nextSql).catch(() => {})
      } else {
        setSqlDraftSaved(false)
        sqlSaveTimerRef.current = window.setTimeout(() => {
          api
            .saveSqlDraft(key, nextSql)
            .then(() => setSqlDraftSaved(true))
            .catch(() => {})
          sqlSaveTimerRef.current = null
        }, 450)
      }
    },
    [activeSqlDraftKey],
  )

  const [newSignal, setNewSignal] = useState(0)
  const [saveSignal, setSaveSignal] = useState(0)
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [searchSignal, setSearchSignal] = useState(0)

  const onToast = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'default') => {
      const id = `${Date.now()}-${Math.random()}`
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }])
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, 4200)
    },
    [],
  )

  const refreshSystemStatus = useCallback(async () => {
    setCheckingSystem(true)
    try {
      const st = await api.checkSystem()
      setSystemStatus(st)
    } catch {
      // ignore offline check failure
    } finally {
      setCheckingSystem(false)
    }
  }, [])

  const refreshConnections = useCallback(async () => {
    try {
      setConnections(await api.listConnections())
    } catch {
      // ignore
    }
  }, [])

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await api.listHistory())
    } catch {
      // ignore
    }
  }, [])

  const refreshDatabases = useCallback(async () => {
    setLoadingDbs(true)
    try {
      setDatabases(await api.listDatabases())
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
    applyAppearance(settings)
  }, [settings])

  useEffect(() => {
    api.heartbeat().catch(() => {})
    const hb = setInterval(() => {
      api.heartbeat().catch(() => {})
    }, 4000)
    const onUnload = () => {
      try {
        navigator.sendBeacon('/api/app/window-closed', '{}')
      } catch {
        // ignore
      }
    }
    window.addEventListener('pagehide', onUnload)
    return () => {
      clearInterval(hb)
      window.removeEventListener('pagehide', onUnload)
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const [sess, conns, hist, cfg, remoteDrafts] = await Promise.all([
          api.getSession(),
          api.listConnections(),
          api.listHistory(),
          api.getSettings(),
          api.getSqlDrafts().catch(() => ({} as Record<string, string>)),
        ])
        const mergedCfg: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...cfg,
          sql_colors: cfg?.sql_colors || {},
        }
        const initialLang = resolveLang(mergedCfg.language)
        setCurrentLang(initialLang)
        setSession(sess)
        setConnections(conns)
        setHistory(hist)
        setSettings(mergedCfg)
        applyAppearance(mergedCfg)
        if (remoteDrafts && Object.keys(remoteDrafts).length > 0) {
          setSqlDrafts((prev) => {
            const merged = { ...remoteDrafts, ...prev }
            try {
              localStorage.setItem('filli_sql_drafts_v1', JSON.stringify(merged))
            } catch {
              // ignore
            }
            return merged
          })
        }
        if (sess.connected) {
          setActivePanel('tables')
          await Promise.all([refreshDatabases(), refreshSchemaAndTables()])
        }
        if (mergedCfg.auto_check_updates || mergedCfg.auto_check_dependencies) {
          const sys = await api.checkSystem()
          setSystemStatus(sys)
          if (sys.update_available || !sys.dependencies_ok) {
            onToast(
              translate(initialLang, 'app.toast.updateTitle'),
              sys.update_available
                ? translate(initialLang, 'app.toast.newVersion', { version: sys.latest_version })
                : translate(initialLang, 'app.toast.missingDeps', { count: sys.missing_count }),
            )
          }
        }
      } catch {
        // backend warming up
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (activePanel !== 'sql' && sqlSaveTimerRef.current !== null) {
      window.clearTimeout(sqlSaveTimerRef.current)
      sqlSaveTimerRef.current = null
      api
        .saveSqlDraft(activeSqlDraftKey, activeSqlText)
        .then(() => setSqlDraftSaved(true))
        .catch(() => {})
    }
  }, [activePanel, activeSqlDraftKey, activeSqlText])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key >= '1' && e.key <= '6') {
        e.preventDefault()
        const order: ActivePanel[] = ['connections', 'databases', 'tables', 'sql', 'installer', 'settings']
        const next = order[Number(e.key) - 1]
        if (next) setActivePanel(next)
        return
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        setSaveSignal((n) => n + 1)
        return
      }
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        setNewSignal((n) => n + 1)
        return
      }
      if (mod && e.key.toLowerCase() === 'f' && activePanel === 'tables') {
        e.preventDefault()
        setSearchSignal((n) => n + 1)
        return
      }
      if (mod && (e.key === '/' || e.key.toLowerCase() === 'k')) {
        // Allow Ctrl+/ inside SQL editor textarea to toggle line comments instead
        const tag = (e.target as HTMLElement | null)?.tagName
        if (activePanel === 'sql' && e.key === '/' && tag === 'TEXTAREA') return
        e.preventDefault()
        setShortcutsOpen((v) => !v)
        return
      }
      if (e.key === 'F5') {
        e.preventDefault()
        setRefreshSignal((n) => n + 1)
        if (activePanel === 'databases') refreshDatabases()
        if (activePanel === 'connections') refreshConnections()
        if (activePanel === 'settings') refreshSystemStatus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activePanel, refreshConnections, refreshDatabases, refreshSystemStatus])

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
      onToast(t('app.toast.dbSwitched'), t('app.toast.activeDb', { db: info.database }), 'success')
      setActivePanel('tables')
    } catch (e) {
      onToast(t('app.toast.switchError'), (e as Error).message, 'destructive')
    }
  }

  // Serialized, optimistic settings save so rapid clicks (fonts/colors/themes) never race or lose updates
  const handleSaveSettings = async (next: AppSettings, silent = false) => {
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...next, sql_colors: next.sql_colors || {} }
    const nextLang = resolveLang(merged.language)
    setCurrentLang(nextLang)
    setSettings(merged)
    applyAppearance(merged)

    const job = settingsSaveChainRef.current.then(async () => {
      try {
        const saved = await api.saveSettings(merged)
        const normalized: AppSettings = { ...DEFAULT_SETTINGS, ...saved, sql_colors: saved.sql_colors || {} }
        setSettings(normalized)
        applyAppearance(normalized)
        if (!silent) {
          onToast(
            translate(nextLang, 'app.toast.settingsSaved'),
            translate(nextLang, 'app.toast.settingsSavedDesc'),
            'success',
          )
        }
      } catch (e) {
        onToast(translate(nextLang, 'app.toast.saveFailed'), (e as Error).message, 'destructive')
      }
    })
    settingsSaveChainRef.current = job.catch(() => {})
    return job
  }

  const handleToggleQuickLang = () => {
    const nextLang = lang === 'tr' ? 'en' : 'tr'
    handleSaveSettings({ ...settings, language: nextLang }, true)
  }

  const handleOpenSql = (sqlText: string) => {
    handleSqlDraftChange(sqlText, true)
    setActivePanel('sql')
  }

  const handleQuitApp = async () => {
    try {
      await api.quitApp()
      window.close()
    } catch {
      window.close()
    }
  }

  const settingsNeedsAttention = !!systemStatus && (systemStatus.update_available || !systemStatus.dependencies_ok)

  const navItems: {
    id: ActivePanel
    label: string
    shortcut: string
    icon: React.ReactNode
    blinkWarning?: boolean
  }[] = [
    { id: 'connections', label: t('app.nav.connections'), shortcut: 'Ctrl+1', icon: <Server className="h-4 w-4 shrink-0" /> },
    { id: 'databases', label: t('app.nav.databases'), shortcut: 'Ctrl+2', icon: <Database className="h-4 w-4 shrink-0" /> },
    { id: 'tables', label: t('app.nav.tables'), shortcut: 'Ctrl+3', icon: <Table2 className="h-4 w-4 shrink-0" /> },
    { id: 'sql', label: t('app.nav.sql'), shortcut: 'Ctrl+4', icon: <Terminal className="h-4 w-4 shrink-0" /> },
    { id: 'installer', label: t('app.nav.installer'), shortcut: 'Ctrl+5', icon: <HardDriveDownload className="h-4 w-4 shrink-0" /> },
    {
      id: 'settings',
      label: t('app.nav.settings'),
      shortcut: 'Ctrl+6',
      icon: <Settings className="h-4 w-4 shrink-0" />,
      blinkWarning: settingsNeedsAttention,
    },
  ]

  const sidebarNode = (
    <div
      className={`${
        sidebarCollapsed ? 'w-16' : 'w-64'
      } ${settings.sidebar_position === 'right' ? 'border-l' : 'border-r'} bg-muted/10 transition-all duration-200 flex flex-col shrink-0`}
    >
      {/* Header */}
      <div className="flex h-14 items-center px-3.5 shrink-0">
        {!sidebarCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/filli.svg" alt="Filli" className="h-7 w-7 rounded-lg shrink-0 shadow-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold leading-none tracking-tight">Filli</h1>
                <span className="text-[10px] text-muted-foreground font-mono-code">v1.0.7</span>
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{t('app.subtitle')}</p>
            </div>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={sidebarCollapsed ? 'mx-auto h-9 w-9' : 'ml-auto h-8 w-8'}
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title={sidebarCollapsed ? t('app.sidebar.expand') : t('app.sidebar.collapse')}
        >
          <PanelLeft className="h-4 w-4" />
        </Button>
      </div>

      <Separator />

      {/* Connection Pill */}
      {!sidebarCollapsed && (
        <div className="p-2.5 border-b">
          {session.connected ? (
            <div
              className={`rounded-xl border p-2.5 text-xs ${
                session.environment === 'production'
                  ? 'border-destructive/50 bg-destructive/10'
                  : 'border-emerald-500/30 bg-emerald-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      session.environment === 'production' ? 'bg-destructive' : 'bg-emerald-500'
                    }`}
                  />
                  <span className="font-semibold truncate">{session.name}</span>
                </div>
                <Badge
                  variant="outline"
                  className="text-[9px] px-1.5 py-0 shrink-0"
                  style={{ borderColor: getEngineMeta(session.engine).badgeColor }}
                >
                  {getEngineMeta(session.engine).shortLabel}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground font-mono-code truncate mt-0.5">{session.database}</p>
              {session.environment === 'production' && (
                <Badge variant="destructive" className="mt-1 text-[9px] px-1.5 py-0">
                  {t('app.status.production')}
                </Badge>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-2.5 text-[11px] text-muted-foreground text-center">
              {t('app.status.notConnected')}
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
              className={`w-full h-9 relative border rounded-xl ${
                item.blinkWarning
                  ? 'animate-warning-blink text-amber-500 dark:text-amber-300 border-amber-400 font-semibold'
                  : 'border-transparent'
              } ${sidebarCollapsed ? 'px-2 justify-center' : 'justify-start'}`}
              onClick={() => setActivePanel(item.id)}
              title={`${item.label} (${item.shortcut})`}
            >
              {item.icon}
              {!sidebarCollapsed && <span className="ml-2 text-sm truncate">{item.label}</span>}
              {item.blinkWarning && (
                <span className={`${sidebarCollapsed ? 'absolute top-1.5 right-1.5' : 'ml-auto'} inline-flex items-center gap-1`}>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400 animate-dot-blink" />
                </span>
              )}
            </Button>
          ))}
        </nav>
      </div>

      {/* Bottom Quick Items */}
      {!sidebarCollapsed && (
        <div className="flex h-40 flex-col border-t p-2 shrink-0">
          <div className="flex items-center justify-between mb-1 px-1">
            <h3 className="text-xs font-medium text-muted-foreground">
              {session.connected ? t('app.quick.tables') : t('app.quick.servers')}
            </h3>
            <span className="text-[10px] text-muted-foreground">
              {session.connected ? tables.length : connections.length}
            </span>
          </div>
          <ScrollArea className="flex-1">
            <div className="space-y-0.5">
              {session.connected ? (
                tables.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground px-1 py-2">{t('app.quick.noTables')}</p>
                ) : (
                  tables.slice(0, 15).map((tbl) => (
                    <button
                      key={`${tbl.schema}.${tbl.name}`}
                      type="button"
                      onClick={() => {
                        setSelectedTable(tbl)
                        setActivePanel('tables')
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          title: tbl.name,
                          items: [
                            {
                              label: t('app.quick.openTable'),
                              icon: <Table2 className="h-3.5 w-3.5" />,
                              onClick: () => {
                                setSelectedTable(tbl)
                                setActivePanel('tables')
                              },
                            },
                            {
                              label: t('app.quick.openSelect'),
                              icon: <Terminal className="h-3.5 w-3.5" />,
                              onClick: () => handleOpenSql(`SELECT * FROM "${tbl.name}" LIMIT 100;`),
                            },
                            {
                              label: t('app.quick.copyTableName'),
                              icon: <Copy className="h-3.5 w-3.5" />,
                              onClick: () => {
                                navigator.clipboard.writeText(tbl.name)
                                onToast(t('common.copied'), tbl.name, 'success')
                              },
                            },
                          ],
                        })
                      }}
                      className="w-full flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-accent text-left"
                    >
                      <Table2 className="h-3 w-3 text-muted-foreground shrink-0" />
                      <span className="text-xs truncate font-mono-code">{tbl.name}</span>
                    </button>
                  ))
                )
              ) : connections.length === 0 ? (
                <p className="text-[11px] text-muted-foreground px-1 py-2">{t('app.quick.noConnections')}</p>
              ) : (
                connections.slice(0, 8).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActivePanel('connections')}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        title: c.name,
                        items: [
                          {
                            label: t('app.quick.connectNow'),
                            icon: <Plug className="h-3.5 w-3.5" />,
                            onClick: async () => {
                              try {
                                const info = await api.connect({
                                  profile_id: c.id,
                                  name: c.name,
                                  environment: c.environment,
                                  connection: {
                                    engine: c.engine || 'postgres',
                                    host: c.host,
                                    port: c.port,
                                    username: c.username,
                                    password: c.password,
                                    database: c.database,
                                    file_path: c.file_path,
                                    ssl_mode: c.ssl_mode,
                                    allow_invalid_certs: Boolean(c.allow_invalid_certs),
                                  },
                                })
                                await handleConnected(info)
                              } catch (err) {
                                onToast(t('app.toast.connectError'), (err as Error).message, 'destructive')
                              }
                            },
                          },
                          {
                            label: t('common.delete'),
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            danger: true,
                            onClick: async () => {
                              await api.deleteConnection(c.id)
                              await refreshConnections()
                            },
                          },
                        ],
                      })
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-accent text-left"
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: getEngineMeta(c.engine).badgeColor }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{c.name}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      )}

      {/* Footer Actions: Language Flag, Shortcuts & Quit */}
      <div className="border-t p-1.5 flex items-center justify-between gap-1 shrink-0">
        <Button
          variant="ghost"
          size={sidebarCollapsed ? 'icon' : 'sm'}
          className={sidebarCollapsed ? 'h-8 w-8 mx-auto' : 'h-7 text-[11px] flex-1 justify-start px-2'}
          onClick={() => setShortcutsOpen(true)}
          title={t('app.footer.shortcutsTitle')}
        >
          <Keyboard className="h-3.5 w-3.5 shrink-0" />
          {!sidebarCollapsed && <span className="ml-1.5">{t('app.footer.shortcuts')}</span>}
        </Button>
        {!sidebarCollapsed && (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[10px] gap-1"
              onClick={handleToggleQuickLang}
              title={t('app.footer.switchLang')}
            >
              <LangFlag lang={lang} className="h-3.5 w-5" />
              <span className="uppercase font-semibold">{lang}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={handleQuitApp}
              title={t('app.footer.quit')}
            >
              <Power className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
  )

  return (
    <I18nProvider lang={lang}>
      <div className="flex h-screen bg-background text-foreground overflow-hidden">
        {settings.sidebar_position !== 'right' && sidebarNode}

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {activePanel === 'connections' && (
            <ConnectionsPanel
              connections={connections}
              session={session}
              newTrigger={activePanel === 'connections' ? newSignal : 0}
              onRefreshConnections={refreshConnections}
              onConnected={handleConnected}
              onDisconnected={handleDisconnected}
              onOpenInstaller={() => setActivePanel('installer')}
              onContextMenu={setContextMenu}
              onToast={onToast}
            />
          )}
          {activePanel === 'databases' && (
            <DatabasesPanel
              session={session}
              databases={databases}
              loading={loadingDbs}
              newTrigger={activePanel === 'databases' ? newSignal : 0}
              onRefresh={refreshDatabases}
              onSwitchDatabase={handleSwitchDatabase}
              onGoToConnections={() => setActivePanel('connections')}
              onGoToTables={() => setActivePanel('tables')}
              onOpenSql={handleOpenSql}
              onContextMenu={setContextMenu}
              onToast={onToast}
            />
          )}
          {activePanel === 'tables' && (
            <TableExplorerPanel
              session={session}
              schemas={schemas}
              tables={tables}
              selectedTable={selectedTable}
              settings={settings}
              newTrigger={activePanel === 'tables' ? newSignal : 0}
              saveTrigger={saveSignal}
              refreshTrigger={refreshSignal}
              searchTrigger={searchSignal}
              onSelectTable={setSelectedTable}
              onRefreshTables={refreshSchemaAndTables}
              onGoToConnections={() => setActivePanel('connections')}
              onOpenSql={handleOpenSql}
              onContextMenu={setContextMenu}
              onToast={onToast}
            />
          )}
          {activePanel === 'sql' && (
            <SqlPanel
              session={session}
              tables={tables}
              history={history}
              autoLimit={settings.auto_limit_sql}
              syntaxHighlight={settings.sql_syntax_highlight}
              sql={activeSqlText}
              draftSaved={sqlDraftSaved}
              onSqlChange={handleSqlDraftChange}
              onRefreshHistory={refreshHistory}
              onSchemaChanged={refreshSchemaAndTables}
              onGoToConnections={() => setActivePanel('connections')}
              onContextMenu={setContextMenu}
              onToast={onToast}
            />
          )}
          {activePanel === 'installer' && (
            <SqlInstallerPanel
              onRefreshConnections={refreshConnections}
              onConnected={handleConnected}
              onToast={onToast}
            />
          )}
          {activePanel === 'settings' && (
            <SettingsPanel
              settings={settings}
              session={session}
              systemStatus={systemStatus}
              checkingSystem={checkingSystem}
              onRefreshSystem={refreshSystemStatus}
              onSave={handleSaveSettings}
              onToast={onToast}
            />
          )}
        </div>

        {settings.sidebar_position === 'right' && sidebarNode}

        <FloatingContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

        {/* Keyboard Shortcuts Reference Modal */}
        <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t('app.shortcuts.title')}</DialogTitle>
              <DialogDescription>{t('app.shortcuts.desc')}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5 text-xs">
              {[
                ['Ctrl + 1..6', t('app.shortcuts.k1')],
                ['Ctrl + N', t('app.shortcuts.k2')],
                ['Ctrl + S', t('app.shortcuts.k3')],
                ['Ctrl + Enter', t('app.shortcuts.k4')],
                ['Ctrl + Space', t('app.shortcuts.k5')],
                ['Ctrl + Shift + F', t('app.shortcuts.k6')],
                ['Ctrl + F', t('app.shortcuts.k7')],
                ['F5', t('app.shortcuts.k8')],
                [t('app.shortcuts.doubleClick'), t('app.shortcuts.k9')],
                [t('app.shortcuts.rightClick'), t('app.shortcuts.k10')],
                ['Ctrl + /', t('app.shortcuts.k11')],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between py-1.5 border-b last:border-0">
                  <span className="text-muted-foreground">{desc}</span>
                  <kbd className="font-mono-code bg-muted px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ml-2">{k}</kbd>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* Toast Notifications */}
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-xl border p-3 shadow-lg flex items-start gap-2.5 text-xs transition-all ${
                toast.variant === 'destructive'
                  ? 'bg-destructive text-destructive-foreground border-destructive'
                  : toast.variant === 'success'
                    ? 'bg-card border-emerald-500/50 text-foreground'
                    : 'bg-card border-border text-foreground'
              }`}
            >
              {toast.variant === 'destructive' ? (
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              ) : toast.variant === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : null}
              <div className="flex-1 min-w-0">
                <p className="font-semibold">{toast.title}</p>
                {toast.description && <p className="opacity-85 mt-0.5 break-words">{toast.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== toast.id))}
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </I18nProvider>
  )
}
