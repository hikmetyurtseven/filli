import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Cpu,
  Globe,
  HardDriveDownload,
  KeyRound,
  Laptop,
  Loader2,
  Play,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Wand2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { api } from '@/lib/api'
import {
  getEngineMeta,
  SQL_ENGINES,
  type ActiveSessionInfo,
  type DetectedSystemInfo,
  type InstallJobStatus,
  type RemoteSshConfig,
  type SqlEngine,
} from '@/types'

interface Props {
  onRefreshConnections: () => Promise<void>
  onConnected: (info: ActiveSessionInfo) => Promise<void>
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const ENGINE_VERSIONS: Record<SqlEngine, string[]> = {
  postgres: ['17', '16', '15'],
  mysql: ['8.4 LTS', '8.0'],
  mariadb: ['11.4 LTS', '10.11'],
  sqlite: ['3.46 (Gömülü + CLI)'],
  mssql: ['2022 Express'],
  clickhouse: ['24.x LTS'],
  cockroachdb: ['24.3'],
}

function generateStrongPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%'
  let out = 'Fl!'
  for (let i = 0; i < 13; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export default function SqlInstallerPanel({
  onRefreshConnections,
  onConnected,
  onToast,
}: Props) {
  // Step 1: Target ("local" | "remote")
  const [target, setTarget] = useState<'local' | 'remote'>('local')

  // System detection state
  const [localSys, setLocalSys] = useState<DetectedSystemInfo | null>(null)
  const [remoteSys, setRemoteSys] = useState<DetectedSystemInfo | null>(null)
  const [detectingRemote, setDetectingRemote] = useState(false)

  // SSH config for remote target
  const [ssh, setSsh] = useState<RemoteSshConfig>({
    host: '',
    port: 22,
    username: 'root',
    auth_type: 'password',
    password: '',
    private_key_path: '',
    use_sudo: true,
  })

  // Step 2 & 3: Selected SQL Engine & Settings Tab
  const [engine, setEngine] = useState<SqlEngine>('postgres')
  const [version, setVersion] = useState<string>('17')
  const [port, setPort] = useState<number>(5432)
  const [adminPassword, setAdminPassword] = useState<string>(() => generateStrongPassword())
  const [initialDb, setInitialDb] = useState<string>('filli_db')
  const [sqliteFileName, setSqliteFileName] = useState<string>('yerel_proje.db')
  const [allowRemote, setAllowRemote] = useState<boolean>(false)
  const [autoStart, setAutoStart] = useState<boolean>(true)
  const [autoAddConn, setAutoAddConn] = useState<boolean>(true)
  const [previewCmds, setPreviewCmds] = useState<string[]>([])

  // Active installation job
  const [job, setJob] = useState<InstallJobStatus | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    api.detectLocalSystem().then(setLocalSys).catch(() => {})
  }, [])

  const handleSelectEngine = (next: SqlEngine) => {
    const meta = getEngineMeta(next)
    setEngine(next)
    setVersion(ENGINE_VERSIONS[next][0] || '')
    setPort(meta.defaultPort)
  }

  useEffect(() => {
    setAllowRemote(target === 'remote')
  }, [target])

  const activeSys = target === 'local' ? localSys : remoteSys

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await api.previewInstall(
          {
            target,
            engine,
            version,
            port,
            admin_password: adminPassword,
            initial_database: initialDb,
            allow_remote: allowRemote,
            auto_start: autoStart,
            auto_add_connection: autoAddConn,
            sqlite_file_name: sqliteFileName,
            remote: target === 'remote' ? ssh : undefined,
          },
          activeSys?.package_manager,
        )
        setPreviewCmds(res.commands)
      } catch {
        setPreviewCmds([])
      }
    }, 200)
    return () => clearTimeout(timer)
  }, [
    target,
    engine,
    version,
    port,
    adminPassword,
    initialDb,
    allowRemote,
    autoStart,
    autoAddConn,
    sqliteFileName,
    ssh,
    activeSys?.package_manager,
  ])

  // Poll running job
  useEffect(() => {
    if (!job || job.status !== 'running') return
    const interval = setInterval(async () => {
      try {
        const next = await api.getInstallJob(job.id)
        setJob(next)
        if (next.status === 'completed') {
          await onRefreshConnections()
          onToast(
            'SQL Kurulumu Tamamlandı!',
            `${getEngineMeta(next.engine).label} kuruldu ve kullanıma hazır.`,
            'success',
          )
        } else if (next.status === 'failed') {
          onToast('Kurulum başarısız', next.error || 'Logları inceleyin.', 'destructive')
        }
      } catch {
        // ignore transient poll error
      }
    }, 1100)
    return () => clearInterval(interval)
  }, [job, onRefreshConnections, onToast])

  const handleDetectRemote = async () => {
    if (!ssh.host.trim()) {
      onToast('Eksik bilgi', 'Uzak sunucu IP veya alan adını girin.', 'destructive')
      return
    }
    setDetectingRemote(true)
    setRemoteSys(null)
    try {
      const detected = await api.detectRemoteSystem(ssh)
      setRemoteSys(detected)
      onToast('Sunucu algılandı', detected.message, 'success')
    } catch (e) {
      onToast('SSH tespit hatası', (e as Error).message, 'destructive')
    } finally {
      setDetectingRemote(false)
    }
  }

  const handleStartInstall = async () => {
    if (target === 'remote') {
      if (!ssh.host.trim()) {
        onToast('Sunucu gerekli', 'Lütfen önce uzak sunucu SSH bilgilerini girin.', 'destructive')
        return
      }
    }
    if (engine !== 'sqlite' && !adminPassword.trim()) {
      onToast('Şifre gerekli', 'Yönetici (root/postgres/sa) şifresi belirleyin.', 'destructive')
      return
    }
    setStarting(true)
    try {
      const started = await api.startInstall({
        target,
        engine,
        version: version.split(' ')[0],
        port,
        admin_password: adminPassword,
        initial_database: initialDb.trim() || undefined,
        allow_remote: allowRemote,
        auto_start: autoStart,
        auto_add_connection: autoAddConn,
        sqlite_file_name: sqliteFileName.trim() || undefined,
        remote: target === 'remote' ? ssh : undefined,
      })
      setJob(started)
    } catch (e) {
      onToast('Kurulum başlatılamadı', (e as Error).message, 'destructive')
    } finally {
      setStarting(false)
    }
  }

  const handleConnectInstalled = async () => {
    if (!job?.created_profile_id) return
    const list = await api.listConnections()
    const found = list.find((c) => c.id === job.created_profile_id)
    if (!found) return
    try {
      const info = await api.connect({
        profile_id: found.id,
        name: found.name,
        environment: found.environment,
        connection: {
          engine: found.engine,
          host: found.host,
          port: found.port,
          username: found.username,
          password: found.password || adminPassword,
          database: found.database,
          file_path: found.file_path,
          ssl_mode: found.ssl_mode,
        },
      })
      await onConnected(info)
    } catch (e) {
      onToast('Bağlantı hatası', (e as Error).message, 'destructive')
    }
  }

  const engineMeta = getEngineMeta(engine)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2">
        <HardDriveDownload className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">Tek Tıkla SQL Kurulum Merkezi</h2>
        <Badge variant="secondary" className="text-xs">Yerel & Uzak SSH</Badge>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="max-w-4xl space-y-6">
          {/* STEP 1: LOCAL VS REMOTE */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge className="h-5 w-5 rounded-full p-0 flex items-center justify-center">1</Badge>
              <h3 className="font-semibold text-sm">Kurulum Hedefini Seçin: Yerel mi, Uzak Sunucu mu?</h3>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTarget('local')}
                className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-all ${
                  target === 'local'
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'bg-card hover:bg-accent/40'
                }`}
              >
                <div className={`p-2.5 rounded-md ${target === 'local' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                  <Laptop className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">Bu Bilgisayara Kur (Yerel)</span>
                    {target === 'local' && <Badge variant="success" className="text-[10px]">Seçili</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Kendi bilgisayarınıza seçtiğiniz SQL veritabanı motorunu otomatik indirir ve servis olarak yapılandırır.
                  </p>
                  {localSys && (
                    <p className="text-[11px] font-mono-code text-primary mt-2 truncate">
                      {localSys.os_name} • {localSys.package_manager}
                    </p>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTarget('remote')}
                className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-all ${
                  target === 'remote'
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'bg-card hover:bg-accent/40'
                }`}
              >
                <div className={`p-2.5 rounded-md ${target === 'remote' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">Uzak Sunucuya Kur (SSH)</span>
                    {target === 'remote' && <Badge variant="success" className="text-[10px]">Seçili</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    VPS/VDS sunucunuzun işletim sistemini ve sürümünü SSH üzerinden otomatik tespit eder, uygun paketlerle uzaktan kurar.
                  </p>
                </div>
              </button>
            </div>

            {/* Remote SSH Configuration & OS Auto-Detection */}
            {target === 'remote' && (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-primary" />
                    <h4 className="font-medium text-xs">Uzak Sunucu SSH Bilgileri & Otomatik İşletim Sistemi Tespiti</h4>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs"
                    onClick={handleDetectRemote}
                    disabled={detectingRemote}
                  >
                    {detectingRemote ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    İşletim Sistemini Tespit Et
                  </Button>
                </div>

                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Sunucu IP / Host *</Label>
                    <Input
                      placeholder="192.168.1.50 veya db.sirketim.com"
                      value={ssh.host}
                      onChange={(e) => setSsh({ ...ssh, host: e.target.value })}
                      className="mt-1 h-8 text-xs font-mono-code"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">SSH Port</Label>
                    <Input
                      type="number"
                      value={ssh.port}
                      onChange={(e) => setSsh({ ...ssh, port: Number(e.target.value) || 22 })}
                      className="mt-1 h-8 text-xs font-mono-code"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Kullanıcı Adı</Label>
                    <Input
                      placeholder="root / ubuntu"
                      value={ssh.username}
                      onChange={(e) => setSsh({ ...ssh, username: e.target.value })}
                      className="mt-1 h-8 text-xs font-mono-code"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <Label className="text-xs">Kimlik Doğrulama</Label>
                    <select
                      value={ssh.auth_type}
                      onChange={(e) => setSsh({ ...ssh, auth_type: e.target.value as 'password' | 'key' })}
                      className="mt-1 w-full h-8 px-2 text-xs bg-background border border-input rounded-md"
                    >
                      <option value="password">SSH Şifresi</option>
                      <option value="key">SSH Özel Anahtar (.pem / id_rsa)</option>
                    </select>
                  </div>
                  {ssh.auth_type === 'password' ? (
                    <div>
                      <Label className="text-xs">SSH Şifresi</Label>
                      <Input
                        type="password"
                        placeholder="••••••••"
                        value={ssh.password || ''}
                        onChange={(e) => setSsh({ ...ssh, password: e.target.value })}
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                  ) : (
                    <div>
                      <Label className="text-xs">Özel Anahtar Dosya Yolu</Label>
                      <Input
                        placeholder="C:\Users\ad\.ssh\id_ed25519"
                        value={ssh.private_key_path || ''}
                        onChange={(e) => setSsh({ ...ssh, private_key_path: e.target.value })}
                        className="mt-1 h-8 text-xs font-mono-code"
                      />
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-xs pb-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ssh.use_sudo}
                      onChange={(e) => setSsh({ ...ssh, use_sudo: e.target.checked })}
                    />
                    Root değilse <code className="bg-muted px-1 rounded">sudo</code> kullan
                  </label>
                </div>

                {remoteSys && (
                  <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-emerald-500 shrink-0" />
                      <div>
                        <p className="font-semibold">
                          Algılanan Sistem: {remoteSys.os_name} {remoteSys.os_version} ({remoteSys.arch})
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Paket Yöneticisi: <strong>{remoteSys.package_manager}</strong>
                          {remoteSys.ram_total && ` • RAM: ${remoteSys.ram_total}`}
                          {remoteSys.disk_free && ` • Boş Disk: ${remoteSys.disk_free}`}
                          {remoteSys.installed_engines.length > 0 &&
                            ` • Kurulu SQL: ${remoteSys.installed_engines.join(', ')}`}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success">Kuruluma Uygun</Badge>
                  </div>
                )}
              </div>
            )}
          </div>

          <Separator />

          {/* STEP 2: SQL ENGINE SELECTION */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge className="h-5 w-5 rounded-full p-0 flex items-center justify-center">2</Badge>
              <h3 className="font-semibold text-sm">Kurulacak SQL Dilini / Motorunu Seçin</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {SQL_ENGINES.map((eng) => {
                const isSelected = engine === eng.id
                const isInstalled = activeSys?.installed_engines?.includes(eng.id)
                return (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => handleSelectEngine(eng.id)}
                    className={`rounded-lg border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'bg-card hover:bg-accent/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: eng.badgeColor }}
                      />
                      {isInstalled && (
                        <Badge variant="secondary" className="text-[9px] px-1 py-0">
                          Algılandı
                        </Badge>
                      )}
                    </div>
                    <p className="font-semibold text-xs mt-2">{eng.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                      {eng.description}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* STEP 3: CONFIGURATION TAB FOR SELECTED SQL ENGINE */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Badge className="h-5 w-5 rounded-full p-0 flex items-center justify-center">3</Badge>
                <h3 className="font-semibold text-sm">
                  {engineMeta.label} Kurulum Ayarları ({target === 'local' ? 'Yerel Kurulum' : 'Uzak Sunucu Kurulumu'})
                </h3>
              </div>
              <Badge variant="outline" style={{ borderColor: engineMeta.badgeColor }}>
                {engineMeta.shortLabel}
              </Badge>
            </div>

            <div className="rounded-lg border bg-card p-4 space-y-4">
              {engine === 'sqlite' && target === 'local' ? (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Oluşturulacak SQLite Veritabanı Dosya Adı</Label>
                    <Input
                      value={sqliteFileName}
                      onChange={(e) => setSqliteFileName(e.target.value)}
                      placeholder="proje_veritabani.db"
                      className="mt-1 h-9 font-mono-code"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Filli gömülü SQLite motoruna sahiptir; dosya anında <code className="bg-muted px-1 rounded">fili_data/databases/</code> içinde WAL modunda oluşturulur.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs">Sürüm</Label>
                    <select
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      className="mt-1 w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                    >
                      {ENGINE_VERSIONS[engine].map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Port</Label>
                    <Input
                      type="number"
                      value={port}
                      onChange={(e) => setPort(Number(e.target.value))}
                      className="mt-1 h-9 font-mono-code text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Başlangıç Veritabanı (İsteğe Bağlı)</Label>
                    <Input
                      value={initialDb}
                      onChange={(e) => setInitialDb(e.target.value)}
                      placeholder="filli_db"
                      className="mt-1 h-9 font-mono-code text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Label className="text-xs flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5" />
                      Yönetici ({engineMeta.defaultUser || 'admin'}) Şifresi
                    </Label>
                    <div className="flex gap-2 mt-1">
                      <Input
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="h-9 font-mono-code text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 text-xs shrink-0"
                        onClick={() => setAdminPassword(generateStrongPassword())}
                      >
                        <Wand2 className="h-3.5 w-3.5 mr-1" />
                        Şifre Üret
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-5 pt-1">
                {engine !== 'sqlite' && (
                  <>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoStart}
                        onChange={(e) => setAutoStart(e.target.checked)}
                      />
                      Sistem açılışında servisi otomatik başlat
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowRemote}
                        onChange={(e) => setAllowRemote(e.target.checked)}
                      />
                      Dış ağ bağlantılarına izin ver (listen_addresses / uzaktan erişim)
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAddConn}
                    onChange={(e) => setAutoAddConn(e.target.checked)}
                  />
                  Kurulum bitince Filli Bağlantılarına otomatik kaydet
                </label>
              </div>

              {/* Command Plan Preview */}
              {previewCmds.length > 0 && (
                <div className="rounded-md bg-muted/60 border p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    <span>Uygulanacak Otomatik Kurulum Adımları</span>
                  </div>
                  <pre className="text-[11px] font-mono-code whitespace-pre-wrap max-h-36 overflow-y-auto text-foreground/90">
                    {previewCmds.join('\n')}
                  </pre>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  onClick={handleStartInstall}
                  disabled={starting || job?.status === 'running'}
                  className="h-9"
                >
                  {starting || job?.status === 'running' ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 mr-1.5" />
                  )}
                  {engineMeta.label} Kurulumunu Başlat
                </Button>
              </div>
            </div>
          </div>

          {/* LIVE INSTALLATION LOGS & PROGRESS */}
          {job && (
            <div className="rounded-lg border bg-card overflow-hidden">
              <div className="px-4 py-3 bg-muted/40 border-b flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {job.status === 'running' && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
                  {job.status === 'completed' && <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />}
                  {job.status === 'failed' && <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                  <span className="font-semibold text-xs truncate">{job.step}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    variant={
                      job.status === 'completed'
                        ? 'success'
                        : job.status === 'failed'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    %{job.progress}
                  </Badge>
                  {job.status === 'completed' && job.created_profile_id && (
                    <Button size="sm" className="h-7 text-xs" onClick={handleConnectInstalled}>
                      <Plug className="h-3.5 w-3.5 mr-1" />
                      Hemen Bağlan
                    </Button>
                  )}
                </div>
              </div>
              <div className="h-1.5 bg-muted w-full">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${job.progress}%` }}
                />
              </div>
              <div className="p-3 bg-black/85 text-emerald-300 font-mono-code text-[11px] max-h-56 overflow-y-auto space-y-1">
                <div className="flex items-center gap-1.5 text-zinc-400 mb-1">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Canlı Kurulum Çıktısı</span>
                </div>
                {job.logs.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap break-all">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
