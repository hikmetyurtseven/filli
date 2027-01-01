import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FolderArchive,
  Info,
  Layout,
  Loader2,
  Palette,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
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
  type AccentColorId,
  type ActiveSessionInfo,
  type AppSettings,
  type SystemCheckResponse,
  type ThemeId,
} from '@/types'

interface Props {
  settings: AppSettings
  session: ActiveSessionInfo
  systemStatus: SystemCheckResponse | null
  checkingSystem: boolean
  onRefreshSystem: () => Promise<void>
  onSave: (next: AppSettings) => Promise<void>
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const THEMES: { id: ThemeId; label: string; desc: string; swatch: string; accent: string }[] = [
  { id: 'dark', label: 'Filli Gece (Dark)', desc: 'Modern koyu arduvaz tema', swatch: '#090d16', accent: '#3b82f6' },
  { id: 'default', label: 'Filli Açık (Light)', desc: 'Klasik temiz açık tema', swatch: '#ffffff', accent: '#2563eb' },
  { id: 'dracula', label: 'Dracula', desc: 'Mor vurgulu popüler tema', swatch: '#282a36', accent: '#bd93f9' },
  { id: 'github', label: 'GitHub Açık', desc: 'Net kontrastlı açık tema', swatch: '#f6f8fa', accent: '#0969da' },
  { id: 'github-dark', label: 'GitHub Koyu', desc: 'GitHub Dark geliştirici teması', swatch: '#161b22', accent: '#58a6ff' },
  { id: 'nord', label: 'Nord Kuzey', desc: 'Yumuşak buz mavisi İskandinav paleti', swatch: '#2e3440', accent: '#88c0d0' },
  { id: 'catppuccin', label: 'Catppuccin Mocha', desc: 'Sıcak pastel koyu tema', swatch: '#1e1e2e', accent: '#cba6f7' },
  { id: 'tokyo-night', label: 'Tokyo Night', desc: 'Gece mavisi neon kodlayıcı teması', swatch: '#1a1b26', accent: '#7aa2f7' },
  { id: 'emerald', label: 'Zümrüt Siber', desc: 'Koyu zümrüt yeşili terminal estetiği', swatch: '#0d1c17', accent: '#2dd4bf' },
  { id: 'sunset', label: 'Gün Batımı (Rose Pine)', desc: 'Zarif gül ve lavanta tonları', swatch: '#191724', accent: '#eb6f92' },
  { id: 'monokai', label: 'Monokai Pro', desc: 'Klasik sıcak kontrastlı editör teması', swatch: '#272822', accent: '#a6e22e' },
  { id: 'ocean', label: 'Derin Okyanus', desc: 'Okyanus mavisi yüksek odak teması', swatch: '#0a1929', accent: '#22d3ee' },
]

const ACCENT_COLORS: { id: AccentColorId; label: string; color: string }[] = [
  { id: 'theme', label: 'Tema Rengi', color: 'linear-gradient(135deg,#3b82f6,#a855f7)' },
  { id: 'blue', label: 'Mavi', color: '#3b82f6' },
  { id: 'emerald', label: 'Zümrüt', color: '#10b981' },
  { id: 'violet', label: 'Mor', color: '#8b5cf6' },
  { id: 'amber', label: 'Kehribar', color: '#f59e0b' },
  { id: 'rose', label: 'Gül', color: '#f43f5e' },
  { id: 'cyan', label: 'Camgöbeği', color: '#06b6d4' },
  { id: 'orange', label: 'Turuncu', color: '#f97316' },
]

export default function SettingsPanel({
  settings,
  session,
  systemStatus,
  checkingSystem,
  onRefreshSystem,
  onSave,
  onToast,
}: Props) {
  const [draft, setDraft] = useState<AppSettings>({ ...settings })
  const [saving, setSaving] = useState(false)

  const [confirmDepsOpen, setConfirmDepsOpen] = useState(false)
  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false)
  const [installingDeps, setInstallingDeps] = useState(false)
  const [updatingFilli, setUpdatingFilli] = useState(false)
  const [depLogs, setDepLogs] = useState<string[]>([])

  const applyImmediate = (patch: Partial<AppSettings>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    onSave(next)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(draft)
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmedInstallDeps = async () => {
    setInstallingDeps(true)
    setDepLogs([])
    try {
      const res = await api.installDependencies()
      setDepLogs(res.logs)
      await onRefreshSystem()
      onToast('Bağımlılık işlemi tamamlandı', 'Sistem durumu güncellendi.', 'success')
      setConfirmDepsOpen(false)
    } catch (e) {
      onToast('Bağımlılık yükleme hatası', (e as Error).message, 'destructive')
    } finally {
      setInstallingDeps(false)
    }
  }

  const handleConfirmedUpdateFilli = async () => {
    setUpdatingFilli(true)
    try {
      const res = await api.updateFilli()
      onToast('Filli güncelleniyor', res.message, 'success')
      setConfirmUpdateOpen(false)
    } catch (e) {
      onToast('Güncelleme başarısız', (e as Error).message, 'destructive')
    } finally {
      setUpdatingFilli(false)
    }
  }

  const needsAttention =
    systemStatus && (systemStatus.update_available || !systemStatus.dependencies_ok)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2">
        <Settings className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">Ayarlar, Görünüm & Güncelleme Merkezi</h2>
        {needsAttention && (
          <Badge variant="warning" className="animate-warning-blink ml-2">
            Güncelleme / Bağımlılık Uyarısı
          </Badge>
        )}
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-6 max-w-3xl">
          {/* SYSTEM UPDATE & DEPENDENCY VERIFICATION CENTER */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="font-medium">Sürüm & Bağımlılık Doğrulama Merkezi</h3>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={onRefreshSystem}
                disabled={checkingSystem}
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1 ${checkingSystem ? 'animate-spin' : ''}`} />
                Şimdi Doğrula
              </Button>
            </div>

            <div
              className={`rounded-lg border p-4 space-y-4 transition-all ${
                needsAttention
                  ? 'animate-warning-blink border-amber-400'
                  : 'border-emerald-500/30 bg-emerald-500/5'
              }`}
            >
              {/* Status summary */}
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  {needsAttention ? (
                    <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">
                        Filli v{systemStatus?.current_version || '1.0.1'}
                      </span>
                      {systemStatus?.update_available ? (
                        <Badge variant="warning">
                          Yeni Sürüm Mevcut: v{systemStatus.latest_version}
                        </Badge>
                      ) : (
                        <Badge variant="success">Filli Güncel</Badge>
                      )}
                      {systemStatus && !systemStatus.dependencies_ok ? (
                        <Badge variant="warning">
                          {systemStatus.missing_count} Eksik Bağımlılık
                        </Badge>
                      ) : (
                        <Badge variant="success">Bağımlılıklar Tam</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {needsAttention
                        ? 'Sisteminizde güncellenmesi veya yüklenmesi gereken bileşenler algılandı. Aşağıdan onaylayarak tek tıkla güncelleyebilirsiniz.'
                        : 'Filli sürümü ve tüm sistem çalışma zamanı bağımlılıkları doğrulandı ve güncel.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {systemStatus && !systemStatus.dependencies_ok && (
                    <Button
                      size="sm"
                      variant="default"
                      className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                      onClick={() => setConfirmDepsOpen(true)}
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Bağımlılıkları Yükle / Onar
                    </Button>
                  )}
                  {systemStatus?.update_available && (
                    <Button
                      size="sm"
                      variant="default"
                      className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                      onClick={() => setConfirmUpdateOpen(true)}
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Filli&apos;yi Güncelle (v{systemStatus.latest_version})
                    </Button>
                  )}
                </div>
              </div>

              {/* Dependencies checklist */}
              {systemStatus && (
                <div className="grid sm:grid-cols-2 gap-2 pt-1">
                  {systemStatus.dependencies.map((dep) => (
                    <div
                      key={dep.id}
                      className={`rounded-md border p-2.5 text-xs flex items-start justify-between gap-2 ${
                        dep.installed ? 'bg-card/80' : 'border-amber-400/60 bg-amber-500/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{dep.name}</p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">
                          {dep.version || dep.description}
                        </p>
                      </div>
                      <Badge variant={dep.installed ? 'success' : 'warning'} className="shrink-0 text-[10px]">
                        {dep.installed ? 'Kurulu' : 'Eksik'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                <span className="text-[11px] text-muted-foreground">
                  İsterseniz tüm bağımlılıkları manuel yeniden doğrulayıp güncelleyebilirsiniz:
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setConfirmDepsOpen(true)}
                >
                  Bağımlılıkları Doğrula / Güncelle
                </Button>
              </div>

              {depLogs.length > 0 && (
                <pre className="rounded bg-black/80 text-emerald-300 p-2.5 text-[11px] font-mono-code max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {depLogs.join('\n')}
                </pre>
              )}
            </div>
          </div>

          <Separator />

          {/* 12 MODERN THEMES */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Palette className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Modern Temalar (12 Tema)</h3>
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5 bg-muted/40 p-3.5 rounded-lg border">
              {THEMES.map((t) => {
                const selected = draft.theme === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyImmediate({ theme: t.id })}
                    className={`flex items-start gap-2.5 p-2.5 rounded-md border text-left transition-all ${
                      selected
                        ? 'border-primary bg-background shadow-sm ring-1 ring-primary/40'
                        : 'border-transparent hover:bg-background/60'
                    }`}
                  >
                    <div
                      className="h-8 w-8 rounded-md border shrink-0 flex items-center justify-center relative overflow-hidden"
                      style={{ backgroundColor: t.swatch }}
                    >
                      <span
                        className="absolute bottom-0 right-0 h-3 w-3 rounded-tl"
                        style={{ backgroundColor: t.accent }}
                      />
                      {selected && <Check className="h-4 w-4 text-primary relative z-10" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{t.label}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">{t.desc}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* INTERFACE CUSTOMIZATION OPTIONS */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Layout className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Arayüz Özelleştirme Seçenekleri</h3>
            </div>
            <div className="bg-muted/40 p-4 rounded-lg border space-y-4">
              {/* Accent Color */}
              <div>
                <label className="text-xs font-medium mb-2 block">Özel Vurgu Rengi (Accent Color)</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {ACCENT_COLORS.map((ac) => {
                    const active = draft.accent_color === ac.id
                    return (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => applyImmediate({ accent_color: ac.id })}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-all ${
                          active ? 'border-primary bg-background font-semibold shadow-sm' : 'bg-card/60 hover:bg-background'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border"
                          style={{ background: ac.color }}
                        />
                        <span>{ac.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium mb-1 block">Arayüz Yazı Boyutu</label>
                  <select
                    value={draft.font_scale}
                    onChange={(e) =>
                      applyImmediate({ font_scale: e.target.value as AppSettings['font_scale'] })
                    }
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                  >
                    <option value="small">Küçük (Kompakt - 13px)</option>
                    <option value="normal">Standart (14px)</option>
                    <option value="large">Büyük (Rahat - 15.5px)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">Veri Tablosu Yoğunluğu</label>
                  <select
                    value={draft.grid_density}
                    onChange={(e) =>
                      applyImmediate({ grid_density: e.target.value as AppSettings['grid_density'] })
                    }
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                  >
                    <option value="compact">Sıkışık (Daha Fazla Satır)</option>
                    <option value="normal">Standart</option>
                    <option value="comfortable">Geniş / Ferah</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">Kenar Çubuğu Konumu</label>
                  <select
                    value={draft.sidebar_position}
                    onChange={(e) =>
                      applyImmediate({ sidebar_position: e.target.value as AppSettings['sidebar_position'] })
                    }
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                  >
                    <option value="left">Solda (Varsayılan)</option>
                    <option value="right">Sağda</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">Köşe Yuvarlaklığı</label>
                  <select
                    value={draft.border_radius}
                    onChange={(e) =>
                      applyImmediate({ border_radius: e.target.value as AppSettings['border_radius'] })
                    }
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                  >
                    <option value="sharp">Keskin (Kare)</option>
                    <option value="modern">Modern (Varsayılan)</option>
                    <option value="rounded">Yuvarlak</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">SQL / Kod Yazı Tipi</label>
                  <select
                    value={draft.code_font}
                    onChange={(e) =>
                      applyImmediate({ code_font: e.target.value as AppSettings['code_font'] })
                    }
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-md"
                  >
                    <option value="jetbrains">JetBrains Mono</option>
                    <option value="cascadia">Cascadia Code</option>
                    <option value="fira">Fira Code</option>
                    <option value="consolas">Consolas</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">Sayfa Başına Satır</label>
                  <Input
                    type="number"
                    min={20}
                    max={500}
                    value={draft.default_page_size}
                    onChange={(e) =>
                      setDraft({ ...draft, default_page_size: Number(e.target.value) || 100 })
                    }
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.striped_rows}
                    onChange={(e) => applyImmediate({ striped_rows: e.target.checked })}
                  />
                  Veri tablosunda zebra (ardışık) satır renklendirme
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.show_cell_borders}
                    onChange={(e) => applyImmediate({ show_cell_borders: e.target.checked })}
                  />
                  Dikey hücre kenarlıklarını göster
                </label>
              </div>
            </div>
          </div>

          <Separator />

          {/* SECURITY & STARTUP CHECKS */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Sliders className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Güvenlik & Otomatik Başlangıç Kontrolleri</h3>
            </div>
            <div className="space-y-3 bg-muted/40 p-4 rounded-lg border text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_check_updates}
                  onChange={(e) => setDraft({ ...draft, auto_check_updates: e.target.checked })}
                />
                Açılışta Filli sürümünün güncel olup olmadığını otomatik doğrula
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_check_dependencies}
                  onChange={(e) => setDraft({ ...draft, auto_check_dependencies: e.target.checked })}
                />
                Açılışta sistem bağımlılıklarının yüklü olduğunu otomatik doğrula
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.confirm_dangerous_actions}
                  onChange={(e) =>
                    setDraft({ ...draft, confirm_dangerous_actions: e.target.checked })
                  }
                />
                Tablo/veritabanı silme gibi tehlikeli işlemlerde onay iste
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_limit_sql}
                  onChange={(e) => setDraft({ ...draft, auto_limit_sql: e.target.checked })}
                />
                SQL sonuçlarını performans için en fazla 1000 satırla sınırla
              </label>
            </div>
          </div>

          <Separator />

          {/* FILI_DATA & ENGINE INFO */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Server className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Kayıt Klasörü (fili_data) & Motor Bilgisi</h3>
            </div>
            <div className="bg-muted/40 p-4 rounded-lg border space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Uygulama Sürümü</span>
                <span className="font-semibold">Filli v{systemStatus?.current_version || '1.0.1'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Desteklenen SQL Motorları</span>
                <Badge variant="success">PostgreSQL • MySQL • MariaDB • SQLite • MSSQL • ClickHouse • CockroachDB</Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground shrink-0 flex items-center gap-1">
                  <FolderArchive className="h-3.5 w-3.5" />
                  Yapılandırma & Kayıt Dosyası
                </span>
                <code className="font-mono-code text-[11px] bg-muted px-2 py-0.5 rounded truncate">
                  {systemStatus?.data_file || 'fili_data/fili_data.json'}
                </code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Aktif Bağlantı</span>
                <span className="font-mono-code">
                  {session.connected
                    ? `${getEngineMeta(session.engine).label} → ${session.database}`
                    : 'Bağlı değil'}
                </span>
              </div>
              <div className="flex items-start gap-2 pt-2 text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  Hem kurulumlu hem de kurulumsuz (portable) sürümlerde tüm ayarlarınız, bağlantı profilleriniz, yerel SQLite veritabanlarınız ve günlük kayıtlarınız <strong>fili_data</strong> klasörü içinde saklanır.
                </span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button onClick={handleSave} disabled={saving}>
              <ShieldCheck className="h-4 w-4 mr-1.5" />
              {saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
            </Button>
          </div>
        </div>
      </ScrollArea>

      {/* User Approval Modal for Dependencies Install/Update */}
      <Dialog open={confirmDepsOpen} onOpenChange={setConfirmDepsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bağımlılıkları Yükle / Güncelle</DialogTitle>
            <DialogDescription>
              Filli eksik sistem bağımlılıklarını (WebView2, VC++ Runtime, OpenSSH vb.) otomatik olarak yükleyip doğrulayacak. Onaylıyor musunuz?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDepsOpen(false)} disabled={installingDeps}>
              İptal
            </Button>
            <Button onClick={handleConfirmedInstallDeps} disabled={installingDeps}>
              {installingDeps && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Onayla ve Yükle
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Approval Modal for Filli Self-Update */}
      <Dialog open={confirmUpdateOpen} onOpenChange={setConfirmUpdateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Filli v{systemStatus?.latest_version} Sürümüne Güncelle</DialogTitle>
            <DialogDescription>
              GitHub üzerinden en yeni Filli paketi indirilecek, mevcut sürüm güncellenecek ve uygulama otomatik olarak yeniden başlatılacak. Onaylıyor musunuz?
            </DialogDescription>
          </DialogHeader>
          {systemStatus?.release_notes && (
            <pre className="rounded bg-muted p-2.5 text-xs font-mono-code max-h-40 overflow-y-auto whitespace-pre-wrap">
              {systemStatus.release_notes}
            </pre>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmUpdateOpen(false)} disabled={updatingFilli}>
              İptal
            </Button>
            <Button onClick={handleConfirmedUpdateFilli} disabled={updatingFilli}>
              {updatingFilli && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Onayla ve Güncelle
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
