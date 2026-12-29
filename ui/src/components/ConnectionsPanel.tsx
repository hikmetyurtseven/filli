import { useState } from 'react'
import {
  CheckCircle2,
  Database,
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
import type { ActiveSessionInfo, ConnectionProfile, ConnectionTestResponse } from '@/types'

interface Props {
  connections: ConnectionProfile[]
  session: ActiveSessionInfo
  onRefreshConnections: () => Promise<void>
  onConnected: (info: ActiveSessionInfo) => Promise<void>
  onDisconnected: () => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const emptyForm = (): ConnectionProfile => ({
  id: '',
  name: '',
  host: 'localhost',
  port: 5432,
  username: 'postgres',
  password: '',
  database: 'postgres',
  ssl_mode: 'prefer',
  environment: 'local',
  color: '#2563eb',
  remember_password: true,
})

const ENV_META: Record<string, { label: string; variant: 'secondary' | 'warning' | 'destructive' }> = {
  local: { label: 'Yerel', variant: 'secondary' },
  development: { label: 'Geliştirme', variant: 'warning' },
  production: { label: 'Canlı', variant: 'destructive' },
}

export default function ConnectionsPanel({
  connections,
  session,
  onRefreshConnections,
  onConnected,
  onDisconnected,
  onToast,
}: Props) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<ConnectionProfile>(emptyForm())
  const [urlInput, setUrlInput] = useState('')
  const [testing, setTesting] = useState(false)
  const [connectingId, setConnectingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResponse | null>(null)

  const openNew = () => {
    setForm(emptyForm())
    setUrlInput('')
    setTestResult(null)
    setDialogOpen(true)
  }

  const openEdit = (conn: ConnectionProfile) => {
    setForm({ ...conn })
    setUrlInput('')
    setTestResult(null)
    setDialogOpen(true)
  }

  const handleParseUrl = async () => {
    if (!urlInput.trim()) return
    try {
      const parsed = await api.parseUrl(urlInput.trim())
      setForm((prev) => ({
        ...prev,
        host: parsed.host,
        port: parsed.port,
        username: parsed.username || prev.username,
        password: parsed.password || prev.password,
        database: parsed.database || 'postgres',
        ssl_mode: (parsed.ssl_mode === 'disable' || parsed.ssl_mode === 'require' || parsed.ssl_mode === 'prefer'
          ? parsed.ssl_mode
          : 'prefer'),
        name: prev.name || `${parsed.host}/${parsed.database}`,
        environment: parsed.host === 'localhost' || parsed.host === '127.0.0.1' ? 'local' : 'production',
      }))
      setTestResult(null)
      onToast('URL çözümlendi', 'Bağlantı alanları otomatik dolduruldu.', 'success')
    } catch (e) {
      onToast('URL geçersiz', (e as Error).message, 'destructive')
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testConnection({
        host: form.host.trim(),
        port: Number(form.port) || 5432,
        username: form.username.trim(),
        password: form.password,
        database: form.database.trim() || 'postgres',
        ssl_mode: form.ssl_mode,
      })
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

  const handleSave = async (connectAfter = false) => {
    if (!form.host.trim()) {
      onToast('Eksik bilgi', 'Sunucu adresi (Host) zorunludur.', 'destructive')
      return
    }
    setSaving(true)
    try {
      const saved = await api.saveConnection({
        ...form,
        host: form.host.trim(),
        port: Number(form.port) || 5432,
        username: form.username.trim() || 'postgres',
        database: form.database.trim() || 'postgres',
        name: form.name.trim() || `${form.host.trim()}:${form.port}`,
      })
      await onRefreshConnections()
      onToast('Bağlantı kaydedildi', `${saved.name} profili kaydedildi.`, 'success')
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

  const handleConnect = async (conn: ConnectionProfile) => {
    setConnectingId(conn.id || 'quick')
    try {
      const info = await api.connect({
        profile_id: conn.id || null,
        name: conn.name,
        environment: conn.environment,
        connection: {
          host: conn.host,
          port: conn.port,
          username: conn.username,
          password: conn.password,
          database: conn.database || 'postgres',
          ssl_mode: conn.ssl_mode || 'prefer',
        },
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

  return (
    <div className="flex h-full flex-col">
      {/* Header matching gemiui panel style */}
      <div className="flex h-14 items-center px-4 border-b shrink-0">
        <Server className="h-5 w-5 mr-2 text-primary" />
        <h2 className="font-semibold">Sunucu Bağlantıları</h2>
        <div className="ml-auto flex items-center space-x-2">
          {session.connected && (
            <Button variant="outline" size="sm" onClick={handleDisconnect} className="h-8">
              <Unplug className="h-3.5 w-3.5 mr-1.5" />
              Bağlantıyı Kes
            </Button>
          )}
          <Button size="sm" onClick={openNew} className="h-8">
            <Plus className="h-4 w-4 mr-1.5" />
            Yeni Bağlantı
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="max-w-4xl space-y-6">
          {/* Active Session Banner */}
          {session.connected && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{session.name}</span>
                    <Badge variant="success">Bağlı</Badge>
                    <Badge variant={ENV_META[session.environment]?.variant || 'secondary'}>
                      {ENV_META[session.environment]?.label || session.environment}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {session.username}@{session.host}:{session.port} / <span className="font-medium text-foreground">{session.database}</span> • SSL: {session.ssl_mode}
                  </p>
                  {session.version && (
                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{session.version}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Database className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-medium">{session.server_encoding || 'UTF8'}</span>
              </div>
            </div>
          )}

          {/* Quick Connect Hint when empty */}
          {connections.length === 0 ? (
            <div className="rounded-lg border border-dashed p-10 text-center space-y-4 bg-muted/20">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Server className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h3 className="font-semibold text-base">Henüz kayıtlı PostgreSQL bağlantınız yok</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                  Yerel bilgisayarınızdaki PostgreSQL sunucusuna veya uzak bulut veritabanlarına (Supabase, Neon, Render, AWS RDS vb.) birkaç saniyede bağlanın.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Button onClick={openNew}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  İlk Bağlantıyı Ekle
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="font-medium text-sm text-muted-foreground mb-3">
                Kayıtlı Sunucular ({connections.length})
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {connections.map((conn) => {
                  const isActive = session.connected && session.profile_id === conn.id
                  const env = ENV_META[conn.environment] || ENV_META.local
                  return (
                    <div
                      key={conn.id}
                      className={`group rounded-lg border p-4 transition-colors hover:bg-accent/40 ${
                        isActive ? 'border-primary/60 bg-primary/5' : 'bg-card'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: isActive ? '#10b981' : conn.color || '#2563eb' }}
                            />
                            <h4 className="font-semibold text-sm truncate">{conn.name}</h4>
                            <Badge variant={env.variant} className="text-[10px] px-1.5 py-0">
                              {env.label}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1.5 font-mono-code truncate">
                            {conn.username}@{conn.host}:{conn.port}/{conn.database}
                          </p>
                          <div className="flex items-center gap-2 mt-2 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              {conn.ssl_mode === 'require' ? (
                                <ShieldCheck className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <ShieldAlert className="h-3 w-3 text-muted-foreground" />
                              )}
                              SSL: {conn.ssl_mode}
                            </span>
                            {isActive && <Badge variant="success" className="text-[10px] px-1.5 py-0">Aktif</Badge>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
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
                      <div className="flex justify-end">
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

          {/* Quick Tips card matching gemiui SettingsPanel muted card style */}
          <div className="rounded-lg bg-muted/50 p-4 border space-y-2">
            <h3 className="text-sm font-medium">Kolay Bağlantı İpuçları</h3>
            <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
              <li>
                Supabase, Neon, Render veya Railway gibi uzak sunuculardan aldığınız <code className="bg-muted px-1 py-0.5 rounded font-mono-code">postgres://...</code> adresini yeni bağlantı penceresine yapıştırıp tek tıkla doldurabilirsiniz.
              </li>
              <li>Yerel PostgreSQL için varsayılan ayarlar: <code className="bg-muted px-1 py-0.5 rounded font-mono-code">localhost:5432</code>, kullanıcı <code className="bg-muted px-1 py-0.5 rounded font-mono-code">postgres</code>, SSL <code className="bg-muted px-1 py-0.5 rounded font-mono-code">prefer</code> veya <code className="bg-muted px-1 py-0.5 rounded font-mono-code">disable</code>.</li>
              <li>Canlı (Production) ortam olarak işaretlenen bağlantılar, yanlış veri silmeyi önlemek için üst çubukta belirgin şekilde uyarılır.</li>
            </ul>
          </div>
        </div>
      </ScrollArea>

      {/* New / Edit Connection Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Bağlantıyı Düzenle' : 'Yeni PostgreSQL Bağlantısı'}</DialogTitle>
            <DialogDescription>
              Yerel veya uzak bir PostgreSQL sunucusuna ait bilgileri girin ya da bağlantı URL&apos;si yapıştırın.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* URL Parser */}
            <div className="rounded-lg bg-muted/50 p-3 space-y-2">
              <Label className="text-xs flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" />
                Bağlantı URL&apos;si ile Hızlı Doldur (İsteğe Bağlı)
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

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs">Bağlantı Adı</Label>
                <Input
                  placeholder="Örn: Yerel Postgres veya Üretim DB"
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
                  placeholder="postgres"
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
                <Label className="text-xs">Başlangıç Veritabanı</Label>
                <Input
                  placeholder="postgres"
                  value={form.database}
                  onChange={(e) => setForm({ ...form, database: e.target.value })}
                  className="mt-1 h-9 font-mono-code"
                />
              </div>

              <div>
                <Label className="text-xs">SSL Modu</Label>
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
                  Şifreyi yerel cihazda hatırla
                </label>
              </div>
            </div>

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
