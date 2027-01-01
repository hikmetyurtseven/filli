import { useEffect, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Copy,
  Database,
  FilePlus2,
  HardDriveDownload,
  Link2,
  Loader2,
  Pencil,
  Plug,
  Plus,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unplug,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import {
  getEngineMeta,
  SQL_ENGINES,
  type ActiveSessionInfo,
  type ConnectionProfile,
  type ConnectionTestResponse,
  type SqlEngine,
} from '@/types'
import type { ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  connections: ConnectionProfile[]
  session: ActiveSessionInfo
  newTrigger?: number
  onRefreshConnections: () => Promise<void>
  onConnected: (info: ActiveSessionInfo) => Promise<void>
  onDisconnected: () => void
  onOpenInstaller: () => void
  onContextMenu: (state: ContextMenuState) => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const emptyForm = (engine: SqlEngine = 'postgres'): ConnectionProfile => {
  const meta = getEngineMeta(engine)
  return {
    id: '',
    engine,
    name: '',
    host: meta.isFileBased ? '' : 'localhost',
    port: meta.defaultPort,
    username: meta.defaultUser,
    password: '',
    database: meta.defaultDatabase,
    file_path: meta.isFileBased ? 'yerel_uygulama.db' : '',
    ssl_mode: meta.isFileBased ? 'disable' : 'prefer',
    allow_invalid_certs: false,
    environment: 'local',
    color: meta.badgeColor,
    remember_password: true,
  }
}

const ENV_META: Record<string, { label: string; variant: 'secondary' | 'warning' | 'destructive' }> = {
  local: { label: 'Yerel', variant: 'secondary' },
  development: { label: 'Geliştirme', variant: 'warning' },
  production: { label: 'Canlı', variant: 'destructive' },
}

export default function ConnectionsPanel({
  connections,
  session,
  newTrigger,
  onRefreshConnections,
  onConnected,
  onDisconnected,
  onOpenInstaller,
  onContextMenu,
  onToast,
}: Props) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<ConnectionProfile>(emptyForm('postgres'))
  const [urlInput, setUrlInput] = useState('')
  const [testing, setTesting] = useState(false)
  const [connectingId, setConnectingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResponse | null>(null)

  useEffect(() => {
    if (newTrigger && newTrigger > 0) {
      openNew()
    }
  }, [newTrigger])

  const openNew = (engine: SqlEngine = 'postgres') => {
    setForm(emptyForm(engine))
    setUrlInput('')
    setTestResult(null)
    setDialogOpen(true)
  }

  const openEdit = (conn: ConnectionProfile) => {
    setForm({ ...conn, engine: conn.engine || 'postgres' })
    setUrlInput('')
    setTestResult(null)
    setDialogOpen(true)
  }

  const handleEngineSwitch = (engine: SqlEngine) => {
    const meta = getEngineMeta(engine)
    setForm((prev) => ({
      ...prev,
      engine,
      host: meta.isFileBased ? '' : prev.host || 'localhost',
      port: meta.defaultPort,
      username: meta.isFileBased ? '' : meta.defaultUser,
      database: meta.defaultDatabase,
      file_path: meta.isFileBased ? prev.file_path || 'yerel_uygulama.db' : '',
      ssl_mode: meta.isFileBased ? 'disable' : prev.ssl_mode || 'prefer',
      color: meta.badgeColor,
    }))
    setTestResult(null)
  }

  const handleParseUrl = async () => {
    if (!urlInput.trim()) return
    try {
      const parsed = await api.parseUrl(urlInput.trim())
      const meta = getEngineMeta(parsed.engine)
      setForm((prev) => ({
        ...prev,
        engine: parsed.engine,
        host: parsed.host,
        port: parsed.port,
        username: parsed.username || prev.username,
        password: parsed.password || prev.password,
        database: parsed.database || meta.defaultDatabase,
        file_path: parsed.file_path || prev.file_path,
        ssl_mode:
          parsed.ssl_mode === 'disable' || parsed.ssl_mode === 'require' || parsed.ssl_mode === 'prefer'
            ? parsed.ssl_mode
            : 'prefer',
        name:
          prev.name ||
          (parsed.engine === 'sqlite'
            ? `SQLite (${parsed.file_path})`
            : `${meta.shortLabel} • ${parsed.host}/${parsed.database}`),
        color: meta.badgeColor,
        environment:
          parsed.engine === 'sqlite' || parsed.host === 'localhost' || parsed.host === '127.0.0.1'
            ? 'local'
            : 'production',
      }))
      setTestResult(null)
      onToast('URL çözümlendi', `${meta.label} bağlantı bilgileri otomatik dolduruldu.`, 'success')
    } catch (e) {
      onToast('URL geçersiz', (e as Error).message, 'destructive')
    }
  }

  const buildTestReq = (c: ConnectionProfile) => ({
    engine: c.engine || 'postgres',
    host: (c.host || '').trim(),
    port: Number(c.port) || getEngineMeta(c.engine).defaultPort,
    username: (c.username || '').trim(),
    password: c.password || '',
    database: (c.database || '').trim() || getEngineMeta(c.engine).defaultDatabase,
    file_path: c.file_path?.trim() || undefined,
    ssl_mode: c.ssl_mode || 'prefer',
    allow_invalid_certs: Boolean(c.allow_invalid_certs),
  })

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testConnection(buildTestReq(form))
      setTestResult(res)
    } catch (e) {
      setTestResult({
        ok: false,
        message: (e as Error).message,
        latency_ms: 0,
      })
    } finally {
      setTesting(false)
    }
  }

  const handleQuickTestCard = async (conn: ConnectionProfile) => {
    try {
      const res = await api.testConnection(buildTestReq(conn))
      if (res.ok) {
        onToast('Bağlantı başarılı', `${conn.name} • ${res.latency_ms} ms (${res.version || ''})`, 'success')
      } else {
        onToast('Test başarısız', res.message, 'destructive')
      }
    } catch (e) {
      onToast('Test hatası', (e as Error).message, 'destructive')
    }
  }

  const handleSave = async (connectAfter = false) => {
    const meta = getEngineMeta(form.engine)
    if (!meta.isFileBased && !form.host.trim()) {
      onToast('Eksik bilgi', 'Sunucu adresi (Host) zorunludur.', 'destructive')
      return
    }
    setSaving(true)
    try {
      const defaultName = meta.isFileBased
        ? `SQLite (${form.file_path?.trim() || 'filli_local.db'})`
        : `${meta.shortLabel} • ${form.host.trim()}:${form.port}`
      const saved = await api.saveConnection({
        ...form,
        host: form.host.trim(),
        port: Number(form.port) || meta.defaultPort,
        username: form.username.trim(),
        database: form.database.trim() || meta.defaultDatabase,
        file_path: form.file_path?.trim() || undefined,
        name: form.name.trim() || defaultName,
      })
      await onRefreshConnections()
      onToast('Bağlantı kaydedildi', `${saved.name} profili fili_data içine kaydedildi.`, 'success')
      if (connectAfter) {
        await handleConnect({ ...saved, password: form.password })
      }
      setDialogOpen(false)
    } catch (e) {
      onToast('Kaydedilemedi', (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const handleQuickSqlite = async () => {
    try {
      const saved = await api.saveConnection({
        ...emptyForm('sqlite'),
        name: 'Yerel Hızlı SQLite',
        file_path: 'filli_hizli.db',
      })
      await onRefreshConnections()
      await handleConnect(saved)
    } catch (e) {
      onToast('SQLite açılamadı', (e as Error).message, 'destructive')
    }
  }

  const handleDuplicate = async (conn: ConnectionProfile) => {
    try {
      await api.saveConnection({
        ...conn,
        id: '',
        name: `${conn.name} (Kopya)`,
      })
      await onRefreshConnections()
      onToast('Profil çoğaltıldı', `${conn.name} kopyalandı.`, 'success')
    } catch (e) {
      onToast('Çoğaltılamadı', (e as Error).message, 'destructive')
    }
  }

  const buildConnUri = (conn: ConnectionProfile) => {
    if (conn.engine === 'sqlite') {
      return `sqlite://${conn.file_path || conn.database}`
    }
    return `${conn.engine}://${encodeURIComponent(conn.username)}@${conn.host}:${conn.port}/${conn.database}`
  }

  const handleConnect = async (conn: ConnectionProfile) => {
    setConnectingId(conn.id || 'quick')
    try {
      const info = await api.connect({
        profile_id: conn.id || null,
        name: conn.name,
        environment: conn.environment,
        connection: buildTestReq(conn),
      })
      await onConnected(info)
      onToast('Bağlantı kuruldu', `${info.name} → ${info.database}`, 'success')
    } catch (e) {
      onToast('Bağlantı hatası', (e as Error).message, 'destructive')
    } finally {
      setConnectingId(null)
    }
  }

  const handleDelete = async (conn: ConnectionProfile) => {
    try {
      await api.deleteConnection(conn.id)
      await onRefreshConnections()
      onToast('Silindi', `${conn.name} kaldırıldı.`)
    } catch (e) {
      onToast('Silinemedi', (e as Error).message, 'destructive')
    }
  }

  const handleDisconnect = async () => {
    try {
      await api.disconnect()
      onDisconnected()
      onToast('Bağlantı kesildi', 'Sunucu oturumu kapatıldı.')
    } catch (e) {
      onToast('Hata', (e as Error).message, 'destructive')
    }
  }

  const openCardContextMenu = (e: React.MouseEvent, conn: ConnectionProfile) => {
    e.preventDefault()
    e.stopPropagation()
    const isActive = session.connected && session.profile_id === conn.id
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${conn.name} (${getEngineMeta(conn.engine).shortLabel})`,
      items: [
        {
          label: isActive ? 'Yeniden Bağlan' : 'Sunucuya Bağlan',
          icon: <Plug className="h-3.5 w-3.5" />,
          shortcut: 'Enter',
          onClick: () => handleConnect(conn),
        },
        {
          label: 'Bağlantıyı Test Et',
          icon: <Activity className="h-3.5 w-3.5" />,
          onClick: () => handleQuickTestCard(conn),
        },
        { separator: true },
        {
          label: 'Profili Düzenle',
          icon: <Pencil className="h-3.5 w-3.5" />,
          shortcut: 'F2',
          onClick: () => openEdit(conn),
        },
        {
          label: 'Profili Çoğalt',
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+D',
          onClick: () => handleDuplicate(conn),
        },
        {
          label: 'Bağlantı URL Kopyala',
          icon: <Link2 className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(buildConnUri(conn))
            onToast('Kopyalandı', 'Bağlantı adresi panoya kopyalandı.', 'success')
          },
        },
        ...(isActive
          ? [
              { separator: true },
              {
                label: 'Bağlantıyı Kes',
                icon: <Unplug className="h-3.5 w-3.5" />,
                onClick: handleDisconnect,
              },
            ]
          : []),
        { separator: true },
        {
          label: 'Bağlantıyı Sil',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          shortcut: 'Del',
          danger: true,
          onClick: () => handleDelete(conn),
        },
      ],
    })
  }

  const currentFormMeta = getEngineMeta(form.engine)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2">
        <Server className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">Çoklu SQL Bağlantıları</h2>
        <Badge variant="outline" className="text-[11px] hidden sm:inline-flex">
          7 SQL Motoru Destekli
        </Badge>
        <div className="ml-auto flex items-center space-x-2">
          <Button variant="outline" size="sm" onClick={onOpenInstaller} className="h-8 text-xs">
            <HardDriveDownload className="h-3.5 w-3.5 mr-1.5" />
            SQL Kurulum Merkezi
          </Button>
          {session.connected && (
            <Button variant="outline" size="sm" onClick={handleDisconnect} className="h-8 text-xs">
              <Unplug className="h-3.5 w-3.5 mr-1.5" />
              Bağlantıyı Kes
            </Button>
          )}
          <Button size="sm" onClick={() => openNew('postgres')} className="h-8 text-xs">
            <Plus className="h-4 w-4 mr-1.5" />
            Yeni Bağlantı
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="max-w-5xl space-y-6">
          {/* Supported SQL Engines Strip */}
          <div className="flex items-center gap-2 flex-wrap">
            {SQL_ENGINES.map((eng) => (
              <button
                key={eng.id}
                type="button"
                onClick={() => openNew(eng.id)}
                className="inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1.5 text-xs hover:bg-accent transition-colors"
                title={`${eng.label} bağlantısı oluştur`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: eng.badgeColor }} />
                <span className="font-medium">{eng.label}</span>
                <Plus className="h-3 w-3 text-muted-foreground" />
              </button>
            ))}
          </div>

          {/* Active Session Banner */}
          {session.connected && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{session.name}</span>
                    <Badge variant="default" style={{ backgroundColor: getEngineMeta(session.engine).badgeColor }}>
                      {getEngineMeta(session.engine).label}
                    </Badge>
                    <Badge variant="success">Bağlı</Badge>
                    <Badge variant={ENV_META[session.environment]?.variant || 'secondary'}>
                      {ENV_META[session.environment]?.label || session.environment}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 truncate font-mono-code">
                    {session.engine === 'sqlite'
                      ? session.file_path || session.database
                      : `${session.username}@${session.host}:${session.port} / ${session.database} • SSL: ${session.ssl_mode}`}
                  </p>
                  {session.version && (
                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{session.version}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Database className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-medium">{session.server_encoding || 'UTF-8'}</span>
              </div>
            </div>
          )}

          {connections.length === 0 ? (
            <div className="rounded-lg border border-dashed p-10 text-center space-y-4 bg-muted/20">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Server className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h3 className="font-semibold text-base">Henüz kayıtlı bir SQL bağlantınız yok</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-lg mx-auto">
                  PostgreSQL, MySQL, MariaDB, SQLite, Microsoft SQL Server, ClickHouse veya CockroachDB veritabanlarınıza bağlanın ya da tek tıkla yeni bir SQL sunucusu kurun.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <Button onClick={() => openNew('postgres')}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Yeni Bağlantı Ekle
                </Button>
                <Button variant="secondary" onClick={handleQuickSqlite}>
                  <FilePlus2 className="h-4 w-4 mr-1.5" />
                  Tek Tıkla Yerel SQLite Aç
                </Button>
                <Button variant="outline" onClick={onOpenInstaller}>
                  <HardDriveDownload className="h-4 w-4 mr-1.5" />
                  SQL Sunucusu Kur
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-medium text-sm text-muted-foreground">
                  Kayıtlı Bağlantılar ({connections.length}) — Ekstra seçenekler için kartlara sağ tıklayın
                </h3>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleQuickSqlite}>
                  <FilePlus2 className="h-3.5 w-3.5 mr-1" />
                  Hızlı SQLite Oluştur
                </Button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {connections.map((conn) => {
                  const isActive = session.connected && session.profile_id === conn.id
                  const env = ENV_META[conn.environment] || ENV_META.local
                  const meta = getEngineMeta(conn.engine)
                  return (
                    <div
                      key={conn.id}
                      onContextMenu={(e) => openCardContextMenu(e, conn)}
                      onDoubleClick={() => handleConnect(conn)}
                      className={`group rounded-lg border p-4 transition-colors hover:bg-accent/40 cursor-pointer ${
                        isActive ? 'border-primary/60 bg-primary/5' : 'bg-card'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: isActive ? '#10b981' : meta.badgeColor }}
                            />
                            <h4 className="font-semibold text-sm truncate">{conn.name}</h4>
                            <Badge
                              variant="outline"
                              className="text-[10px] px-1.5 py-0 font-mono-code"
                              style={{ borderColor: meta.badgeColor }}
                            >
                              {meta.shortLabel}
                            </Badge>
                            <Badge variant={env.variant} className="text-[10px] px-1.5 py-0">
                              {env.label}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1.5 font-mono-code truncate">
                            {conn.engine === 'sqlite'
                              ? conn.file_path || conn.database
                              : `${conn.username}@${conn.host}:${conn.port}/${conn.database}`}
                          </p>
                          <div className="flex items-center gap-2 mt-2 text-[11px] text-muted-foreground">
                            {conn.engine !== 'sqlite' && (
                              <span className="inline-flex items-center gap-1">
                                {conn.ssl_mode === 'require' ? (
                                  <ShieldCheck className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <ShieldAlert className="h-3 w-3 text-muted-foreground" />
                                )}
                                SSL: {conn.ssl_mode}
                              </span>
                            )}
                            {isActive && <Badge variant="success" className="text-[10px] px-1.5 py-0">Aktif</Badge>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            title="Düzenle"
                            onClick={() => openEdit(conn)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            title="Sil"
                            onClick={() => handleDelete(conn)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                      <Separator className="my-3" />
                      <div className="flex items-center justify-between" onClick={(e) => e.stopPropagation()}>
                        <span className="text-[11px] text-muted-foreground">Sağ tık: Kısayol menüsü</span>
                        <Button
                          size="sm"
                          variant={isActive ? 'secondary' : 'default'}
                          className="h-8 text-xs"
                          disabled={connectingId === conn.id}
                          onClick={() => handleConnect(conn)}
                        >
                          {connectingId === conn.id ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Plug className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          {isActive ? 'Yeniden Bağlan' : 'Bağlan'}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      {/* New / Edit Connection Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Bağlantıyı Düzenle' : 'Yeni SQL Bağlantısı'}</DialogTitle>
            <DialogDescription>
              SQL dilini/motorunu seçin veya herhangi bir bağlantı URL&apos;sini yapıştırarak otomatik doldurun.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* SQL Engine Selector */}
            <div>
              <Label className="text-xs mb-1.5 block">SQL Motoru / Dili</Label>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {SQL_ENGINES.map((eng) => {
                  const selected = form.engine === eng.id
                  return (
                    <button
                      key={eng.id}
                      type="button"
                      onClick={() => handleEngineSwitch(eng.id)}
                      className={`flex flex-col items-center justify-center rounded-md border px-2 py-2 text-xs transition-all ${
                        selected
                          ? 'border-primary bg-primary/10 font-semibold shadow-sm'
                          : 'bg-card hover:bg-accent/50'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full mb-1"
                        style={{ backgroundColor: eng.badgeColor }}
                      />
                      <span className="truncate max-w-full text-[11px]">{eng.shortLabel}</span>
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{currentFormMeta.description}</p>
            </div>

            {/* URL Parser */}
            <div className="rounded-lg bg-muted/50 p-3 space-y-2">
              <Label className="text-xs flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" />
                Bağlantı URL&apos;si ile Otomatik Doldur (postgres://, mysql://, mssql://, sqlite://, clickhouse://)
              </Label>
              <div className="flex gap-2">
                <Input
                  placeholder="postgresql://kullanici:sifre@sunucu:5432/veritabani?sslmode=require"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="text-xs font-mono-code h-9"
                />
                <Button variant="secondary" size="sm" onClick={handleParseUrl} className="h-9 shrink-0">
                  Çözümle
                </Button>
              </div>
            </div>

            {currentFormMeta.isFileBased ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label className="text-xs">Bağlantı Adı</Label>
                  <Input
                    placeholder="Örn: Yerel Uygulama SQLite"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 h-9"
                  />
                </div>
                <div className="col-span-2">
                  <Label className="text-xs">SQLite Dosya Adı veya Tam Yolu</Label>
                  <Input
                    placeholder="uygulama.db veya C:\Veriler\proje.sqlite veya :memory:"
                    value={form.file_path || ''}
                    onChange={(e) => setForm({ ...form, file_path: e.target.value })}
                    className="mt-1 h-9 font-mono-code"
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Sadece dosya adı yazarsanız otomatik olarak <code className="bg-muted px-1 rounded">fili_data/databases/</code> klasöründe oluşturulur.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label className="text-xs">Bağlantı Adı</Label>
                  <Input
                    placeholder={`Örn: Yerel ${currentFormMeta.label}`}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 h-9"
                  />
                </div>

                <div>
                  <Label className="text-xs">Sunucu (Host)</Label>
                  <Input
                    placeholder="localhost"
                    value={form.host}
                    onChange={(e) => setForm({ ...form, host: e.target.value })}
                    className="mt-1 h-9 font-mono-code"
                  />
                </div>

                <div>
                  <Label className="text-xs">Port</Label>
                  <Input
                    type="number"
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                    className="mt-1 h-9 font-mono-code"
                  />
                </div>

                <div>
                  <Label className="text-xs">Kullanıcı Adı</Label>
                  <Input
                    placeholder={currentFormMeta.defaultUser}
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="mt-1 h-9 font-mono-code"
                  />
                </div>

                <div>
                  <Label className="text-xs">Şifre</Label>
                  <Input
                    type="password"
                    placeholder="••••••••"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="mt-1 h-9"
                  />
                </div>

                <div>
                  <Label className="text-xs">Veritabanı</Label>
                  <Input
                    placeholder={currentFormMeta.defaultDatabase}
                    value={form.database}
                    onChange={(e) => setForm({ ...form, database: e.target.value })}
                    className="mt-1 h-9 font-mono-code"
                  />
                </div>

                <div>
                  <Label className="text-xs">SSL / Şifreleme Modu</Label>
                  <select
                    className="mt-1 w-full h-9 px-3 py-1 text-sm bg-background border border-input rounded-md"
                    value={form.ssl_mode}
                    onChange={(e) =>
                      setForm({ ...form, ssl_mode: e.target.value as ConnectionProfile['ssl_mode'] })
                    }
                  >
                    <option value="prefer">Prefer (Önerilen)</option>
                    <option value="require">Require (Uzak / Bulut SSL)</option>
                    <option value="disable">Disable (SSL Kapalı - Yerel)</option>
                  </select>
                </div>

                <div>
                  <Label className="text-xs">Ortam Etiketi</Label>
                  <select
                    className="mt-1 w-full h-9 px-3 py-1 text-sm bg-background border border-input rounded-md"
                    value={form.environment}
                    onChange={(e) =>
                      setForm({ ...form, environment: e.target.value as ConnectionProfile['environment'] })
                    }
                  >
                    <option value="local">Yerel (Local)</option>
                    <option value="development">Geliştirme (Dev)</option>
                    <option value="production">Canlı (Production)</option>
                  </select>
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.remember_password}
                      onChange={(e) => setForm({ ...form, remember_password: e.target.checked })}
                      className="rounded border-input"
                    />
                    Şifreyi fili_data içinde hatırla (Windows&apos;ta DPAPI şifreli)
                  </label>
                </div>

                {form.ssl_mode !== 'disable' && (
                  <div className="col-span-2">
                    <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(form.allow_invalid_certs)}
                        onChange={(e) => setForm({ ...form, allow_invalid_certs: e.target.checked })}
                        className="rounded border-input"
                      />
                      Doğrulanmamış / self-signed TLS sertifikalarına izin ver (önerilmez, yalnızca güvenilir özel sunucular için)
                    </label>
                  </div>
                )}
              </div>
            )}

            {testResult && (
              <div
                className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
                  testResult.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-destructive/40 bg-destructive/10 text-destructive'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">
                    {testResult.message}
                    {testResult.ok && ` (${testResult.latency_ms} ms)`}
                  </p>
                  {testResult.version && (
                    <p className="opacity-80 mt-0.5 truncate">{testResult.version}</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" onClick={handleTest} disabled={testing} type="button">
              {testing && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Bağlantıyı Test Et
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => handleSave(false)} disabled={saving}>
                Kaydet
              </Button>
              <Button onClick={() => handleSave(true)} disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                Kaydet ve Bağlan
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
