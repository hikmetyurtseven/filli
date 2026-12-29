import { useState } from 'react'
import { Check, Info, Palette, Server, Settings, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import type { ActiveSessionInfo, AppSettings } from '@/types'

interface Props {
  settings: AppSettings
  session: ActiveSessionInfo
  onSave: (next: AppSettings) => Promise<void>
}

const THEMES: { id: AppSettings['theme']; label: string; desc: string; swatch: string }[] = [
  { id: 'dark', label: 'Koyu (Dark)', desc: 'Göz yormayan modern koyu tema', swatch: '#0f172a' },
  { id: 'default', label: 'Açık (Default)', desc: 'gemiui klasik temiz açık tema', swatch: '#ffffff' },
  { id: 'github', label: 'GitHub', desc: 'Net kontrastlı geliştirici teması', swatch: '#f6f8fa' },
  { id: 'dracula', label: 'Dracula', desc: 'Mor vurgulu popüler kod teması', swatch: '#282a36' },
]

export default function SettingsPanel({ settings, session, onSave }: Props) {
  const [draft, setDraft] = useState<AppSettings>({ ...settings })
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(draft)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header matching gemiui SettingsPanel */}
      <div className="flex h-14 items-center px-4 border-b shrink-0">
        <Settings className="h-5 w-5 mr-2 text-primary" />
        <h2 className="font-semibold">Ayarlar</h2>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-6 max-w-2xl">
          {/* Appearance */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Palette className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Görünüm ve Tema</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 bg-muted/50 p-4 rounded-lg border">
              {THEMES.map((t) => {
                const selected = draft.theme === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const next = { ...draft, theme: t.id }
                      setDraft(next)
                      onSave(next)
                    }}
                    className={`flex items-start gap-3 p-3 rounded-md border text-left transition-all ${
                      selected ? 'border-primary bg-background shadow-sm' : 'border-transparent hover:bg-background/60'
                    }`}
                  >
                    <div
                      className="h-7 w-7 rounded-md border shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: t.swatch }}
                    >
                      {selected && <Check className="h-4 w-4 text-primary" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{t.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{t.desc}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* Data Grid Preferences */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Veri Izgarası ve Güvenlik</h3>
            </div>
            <div className="space-y-4 bg-muted/50 p-4 rounded-lg border">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Varsayılan Sayfa Satır Sayısı</label>
                <Input
                  type="number"
                  min={20}
                  max={500}
                  value={draft.default_page_size}
                  onChange={(e) =>
                    setDraft({ ...draft, default_page_size: Number(e.target.value) || 100 })
                  }
                  className="max-w-[160px] h-9"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.confirm_dangerous_actions}
                  onChange={(e) =>
                    setDraft({ ...draft, confirm_dangerous_actions: e.target.checked })
                  }
                />
                Tablo/veritabanı silme gibi tehlikeli işlemlerde onay iste
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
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

          {/* Engine & About */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Server className="h-4 w-4 text-primary" />
              <h3 className="font-medium">Motor ve Hakkında</h3>
            </div>
            <div className="bg-muted/50 p-4 rounded-lg border space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Uygulama</span>
                <span className="font-medium">Filli v1.0.0</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Arka Uç (Backend)</span>
                <Badge variant="success">Rust + Tokio + Axum + tokio-postgres</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Arayüz Sistemi</span>
                <span className="font-medium">gemiui (React + Tailwind + shadcn/ui)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Aktif Sunucu</span>
                <span className="font-mono-code">
                  {session.connected ? `${session.host}:${session.port} (${session.database})` : 'Bağlı değil'}
                </span>
              </div>
              <div className="flex items-start gap-2 pt-2 text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  Tüm verileriniz ve bağlantı ayarlarınız yalnızca bilgisayarınızdaki uygulama yapılandırma klasöründe saklanır.
                </span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
            </Button>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}
