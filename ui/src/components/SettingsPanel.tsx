import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Download,
  FolderArchive,
  Globe,
  Info,
  Layout,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Type,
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
import { FlagEN, FlagTR } from '@/components/Flags'
import { api } from '@/lib/api'
import { CODE_FONTS, isDarkTheme, UI_FONTS } from '@/lib/appearance'
import { useI18n } from '@/lib/i18n'
import {
  highlightSql,
  resolveSqlPalette,
  SQL_COLOR_PRESETS,
  SQL_TOKEN_CATEGORIES,
} from '@/lib/sqlHighlight'
import {
  getEngineMeta,
  type AccentColorId,
  type ActiveSessionInfo,
  type AppSettings,
  type CodeFontId,
  type LanguageSetting,
  type SqlTokenCategory,
  type SystemCheckResponse,
  type ThemeId,
  type UiFontId,
} from '@/types'

interface Props {
  settings: AppSettings
  session: ActiveSessionInfo
  systemStatus: SystemCheckResponse | null
  checkingSystem: boolean
  onRefreshSystem: () => Promise<void>
  onSave: (next: AppSettings, silent?: boolean) => Promise<void>
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const THEMES: { id: ThemeId; swatch: string; accent: string; glass?: boolean }[] = [
  { id: 'liquid-glass', swatch: 'linear-gradient(135deg,#3b1d7a,#0c4a6e,#831843)', accent: '#60a5fa', glass: true },
  { id: 'liquid-glass-light', swatch: 'linear-gradient(135deg,#e9d5ff,#bae6fd,#fbcfe8)', accent: '#2563eb', glass: true },
  { id: 'dark', swatch: '#090d16', accent: '#3b82f6' },
  { id: 'default', swatch: '#ffffff', accent: '#2563eb' },
  { id: 'dracula', swatch: '#282a36', accent: '#bd93f9' },
  { id: 'github', swatch: '#f6f8fa', accent: '#0969da' },
  { id: 'github-dark', swatch: '#161b22', accent: '#58a6ff' },
  { id: 'nord', swatch: '#2e3440', accent: '#88c0d0' },
  { id: 'catppuccin', swatch: '#1e1e2e', accent: '#cba6f7' },
  { id: 'tokyo-night', swatch: '#1a1b26', accent: '#7aa2f7' },
  { id: 'emerald', swatch: '#0d1c17', accent: '#2dd4bf' },
  { id: 'sunset', swatch: '#191724', accent: '#eb6f92' },
  { id: 'monokai', swatch: '#272822', accent: '#a6e22e' },
  { id: 'ocean', swatch: '#0a1929', accent: '#22d3ee' },
]

const ACCENT_COLORS: { id: AccentColorId; color: string }[] = [
  { id: 'theme', color: 'linear-gradient(135deg,#3b82f6,#a855f7)' },
  { id: 'blue', color: '#3b82f6' },
  { id: 'emerald', color: '#10b981' },
  { id: 'violet', color: '#8b5cf6' },
  { id: 'amber', color: '#f59e0b' },
  { id: 'rose', color: '#f43f5e' },
  { id: 'cyan', color: '#06b6d4' },
  { id: 'orange', color: '#f97316' },
]

const SAMPLE_SQL_TR = `-- Filli SQL sözdizimi önizlemesi
SELECT u.id, u.ad, COUNT(o.id) AS siparis_sayisi
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.aktif = TRUE AND o.tutar >= 250.50 AND u.sehir = 'İstanbul'
GROUP BY u.id, u.ad
ORDER BY siparis_sayisi DESC LIMIT 20;`

const SAMPLE_SQL_EN = `-- Filli SQL syntax highlighting preview
SELECT u.id, u.name, COUNT(o.id) AS order_count
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.active = TRUE AND o.amount >= 250.50 AND u.city = 'London'
GROUP BY u.id, u.name
ORDER BY order_count DESC LIMIT 20;`

export default function SettingsPanel({
  settings,
  session,
  systemStatus,
  checkingSystem,
  onRefreshSystem,
  onSave,
  onToast,
}: Props) {
  const { t, lang } = useI18n()
  const [draft, setDraft] = useState<AppSettings>({ ...settings })
  const [saving, setSaving] = useState(false)

  const [confirmDepsOpen, setConfirmDepsOpen] = useState(false)
  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false)
  const [installingDeps, setInstallingDeps] = useState(false)
  const [updatingFilli, setUpdatingFilli] = useState(false)
  const [depLogs, setDepLogs] = useState<string[]>([])

  // Keep draft synced when settings load asynchronously from backend
  useEffect(() => {
    setDraft({ ...settings })
  }, [settings])

  const normalizeSettings = (cfg: AppSettings): AppSettings => ({
    ...cfg,
    default_page_size: Math.max(20, Math.min(500, Math.round(Number(cfg.default_page_size) || 100))),
    custom_ui_font: (cfg.custom_ui_font || '').trim(),
    custom_code_font: (cfg.custom_code_font || '').trim(),
    sql_colors: cfg.sql_colors || {},
  })

  const applyImmediate = (patch: Partial<AppSettings>) => {
    const next = normalizeSettings({ ...draft, ...patch })
    setDraft(next)
    onSave(next)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(normalizeSettings(draft))
    } finally {
      setSaving(false)
    }
  }

  const handleSqlColorChange = (cat: SqlTokenCategory, hex: string) => {
    const nextColors = { ...(draft.sql_colors || {}), [cat]: hex }
    const next = normalizeSettings({ ...draft, sql_colors: nextColors })
    setDraft(next)
    onSave(next, true)
  }

  const handleResetSqlColors = () => {
    applyImmediate({ sql_colors: {} })
  }

  const handleConfirmedInstallDeps = async () => {
    setInstallingDeps(true)
    setDepLogs([])
    try {
      const res = await api.installDependencies()
      setDepLogs(res.logs)
      await onRefreshSystem()
      onToast(t('set.sys.depsDoneTitle'), t('set.sys.depsDoneDesc'), 'success')
      setConfirmDepsOpen(false)
    } catch (e) {
      onToast(t('set.sys.depsErrTitle'), (e as Error).message, 'destructive')
    } finally {
      setInstallingDeps(false)
    }
  }

  const handleConfirmedUpdateFilli = async () => {
    setUpdatingFilli(true)
    try {
      const res = await api.updateFilli()
      onToast(t('set.sys.updatingTitle'), res.message, 'success')
      setConfirmUpdateOpen(false)
    } catch (e) {
      onToast(t('set.sys.updateFailTitle'), (e as Error).message, 'destructive')
    } finally {
      setUpdatingFilli(false)
    }
  }

  const needsAttention = systemStatus && (systemStatus.update_available || !systemStatus.dependencies_ok)
  const effectivePalette = useMemo(
    () => resolveSqlPalette(draft.sql_color_preset, isDarkTheme(draft.theme), draft.sql_colors),
    [draft.sql_color_preset, draft.theme, draft.sql_colors],
  )
  const previewSegments = useMemo(
    () => highlightSql(lang === 'en' ? SAMPLE_SQL_EN : SAMPLE_SQL_TR, 'postgres'),
    [lang],
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2">
        <Settings className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">{t('set.title')}</h2>
        {needsAttention && (
          <Badge variant="warning" className="animate-warning-blink ml-2">
            {t('set.attentionBadge')}
          </Badge>
        )}
      </div>

      <ScrollArea className="flex-1 p-5">
        <div className="space-y-7 max-w-3xl">
          {/* LANGUAGE SWITCHER */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Globe className="h-4 w-4 text-primary" />
              <h3 className="font-medium">{t('set.lang.section')}</h3>
            </div>
            <div className="bg-muted/40 p-4 rounded-xl border space-y-3">
              <p className="text-xs text-muted-foreground">{t('set.lang.desc')}</p>
              <div className="flex items-center gap-2 flex-wrap">
                {(
                  [
                    { id: 'tr' as LanguageSetting, label: 'Türkçe', flag: <FlagTR /> },
                    { id: 'en' as LanguageSetting, label: 'English', flag: <FlagEN /> },
                    { id: 'auto' as LanguageSetting, label: t('set.lang.auto'), flag: <Globe className="h-4 w-4 text-primary" /> },
                  ] as const
                ).map((opt) => {
                  const selected = draft.language === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applyImmediate({ language: opt.id })}
                      className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all ${
                        selected
                          ? 'border-primary bg-background shadow-sm ring-1 ring-primary/40 font-semibold'
                          : 'bg-card/60 hover:bg-background/70 border-border/60'
                      }`}
                    >
                      {opt.flag}
                      <span>{opt.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <Separator />

          {/* SYSTEM UPDATE & DEPENDENCY VERIFICATION CENTER */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="font-medium">{t('set.sys.section')}</h3>
              </div>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onRefreshSystem} disabled={checkingSystem}>
                <RefreshCw className={`h-3.5 w-3.5 mr-1 ${checkingSystem ? 'animate-spin' : ''}`} />
                {t('set.sys.verifyNow')}
              </Button>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-4 transition-all ${
                needsAttention ? 'animate-warning-blink border-amber-400' : 'border-emerald-500/30 bg-emerald-500/5'
              }`}
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  {needsAttention ? (
                    <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">Filli v{systemStatus?.current_version || '1.0.7'}</span>
                      {systemStatus?.update_available ? (
                        <Badge variant="warning">{t('set.sys.newVersion', { version: systemStatus.latest_version })}</Badge>
                      ) : (
                        <Badge variant="success">{t('set.sys.upToDate')}</Badge>
                      )}
                      {systemStatus && !systemStatus.dependencies_ok ? (
                        <Badge variant="warning">{t('set.sys.missingCount', { count: systemStatus.missing_count })}</Badge>
                      ) : (
                        <Badge variant="success">{t('set.sys.depsOk')}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {needsAttention ? t('set.sys.needsAttentionDesc') : t('set.sys.allGoodDesc')}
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
                      {t('set.sys.installDeps')}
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
                      {t('set.sys.updateFilli', { version: systemStatus.latest_version })}
                    </Button>
                  )}
                </div>
              </div>

              {systemStatus && (
                <div className="grid sm:grid-cols-2 gap-2 pt-1">
                  {systemStatus.dependencies.map((dep) => (
                    <div
                      key={dep.id}
                      className={`rounded-lg border p-2.5 text-xs flex items-start justify-between gap-2 ${
                        dep.installed ? 'bg-card/80' : 'border-amber-400/60 bg-amber-500/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{dep.name}</p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">{dep.version || dep.description}</p>
                      </div>
                      <Badge variant={dep.installed ? 'success' : 'warning'} className="shrink-0 text-[10px]">
                        {dep.installed ? t('set.sys.installed') : t('set.sys.missing')}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                <span className="text-[11px] text-muted-foreground">{t('set.sys.manualHint')}</span>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setConfirmDepsOpen(true)}>
                  {t('set.sys.verifyDepsBtn')}
                </Button>
              </div>

              {depLogs.length > 0 && (
                <pre className="rounded-lg bg-black/80 text-emerald-300 p-2.5 text-[11px] font-mono-code max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {depLogs.join('\n')}
                </pre>
              )}
            </div>
          </div>

          <Separator />

          {/* 14 MODERN THEMES (INCLUDING LIQUID GLASS) */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Palette className="h-4 w-4 text-primary" />
              <h3 className="font-medium">{t('set.themes.section')}</h3>
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5 bg-muted/40 p-3.5 rounded-xl border">
              {THEMES.map((th) => {
                const selected = draft.theme === th.id
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => applyImmediate({ theme: th.id })}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                      selected
                        ? 'border-primary bg-background shadow-sm ring-1 ring-primary/40'
                        : 'border-transparent hover:bg-background/60'
                    }`}
                  >
                    <div
                      className="h-9 w-9 rounded-lg border shrink-0 flex items-center justify-center relative overflow-hidden"
                      style={{ background: th.swatch }}
                    >
                      {th.glass && (
                        <span
                          className="absolute inset-0"
                          style={{
                            background: 'linear-gradient(135deg, rgba(255,255,255,0.45), rgba(255,255,255,0.05))',
                          }}
                        />
                      )}
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-tl" style={{ backgroundColor: th.accent }} />
                      {selected && <Check className="h-4 w-4 text-white drop-shadow relative z-10" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{t(`set.theme.${th.id}.label`)}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">{t(`set.theme.${th.id}.desc`)}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* INTERFACE & TYPOGRAPHY CUSTOMIZATION */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Layout className="h-4 w-4 text-primary" />
              <h3 className="font-medium">{t('set.ui.section')}</h3>
            </div>
            <div className="bg-muted/40 p-4 rounded-xl border space-y-4">
              {/* Accent Color */}
              <div>
                <label className="text-xs font-medium mb-2 block">{t('set.ui.accent')}</label>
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
                        <span className="h-3 w-3 rounded-full border" style={{ background: ac.color }} />
                        <span>{t(`set.accent.${ac.id}`)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Typography Controls (UI Font + Code Font + Custom) */}
              <div className="rounded-xl border bg-card/60 p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Type className="h-3.5 w-3.5 text-primary" />
                  <span>{t('set.ui.uiFont')} &amp; {t('set.ui.codeFont')}</span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium mb-1 block">{t('set.ui.uiFont')}</label>
                    <select
                      value={draft.ui_font}
                      onChange={(e) => applyImmediate({ ui_font: e.target.value as UiFontId })}
                      className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                    >
                      {UI_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.labelKey ? t(f.labelKey) : f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium mb-1 block">{t('set.ui.codeFont')}</label>
                    <select
                      value={draft.code_font}
                      onChange={(e) => applyImmediate({ code_font: e.target.value as CodeFontId })}
                      className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                    >
                      {CODE_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.labelKey ? t(f.labelKey) : f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {draft.ui_font === 'custom' && (
                    <div>
                      <label className="text-xs font-medium mb-1 block">{t('set.ui.customUiFont')}</label>
                      <div className="flex gap-1.5">
                        <Input
                          value={draft.custom_ui_font || ''}
                          onChange={(e) => setDraft({ ...draft, custom_ui_font: e.target.value })}
                          placeholder={t('set.ui.customFontPlaceholder')}
                          className="h-8 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-8 text-xs shrink-0"
                          onClick={() => applyImmediate({ custom_ui_font: draft.custom_ui_font })}
                        >
                          {t('set.ui.applyFont')}
                        </Button>
                      </div>
                    </div>
                  )}

                  {draft.code_font === 'custom' && (
                    <div>
                      <label className="text-xs font-medium mb-1 block">{t('set.ui.customCodeFont')}</label>
                      <div className="flex gap-1.5">
                        <Input
                          value={draft.custom_code_font || ''}
                          onChange={(e) => setDraft({ ...draft, custom_code_font: e.target.value })}
                          placeholder={t('set.ui.customCodePlaceholder')}
                          className="h-8 text-xs font-mono-code"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-8 text-xs shrink-0"
                          onClick={() => applyImmediate({ custom_code_font: draft.custom_code_font })}
                        >
                          {t('set.ui.applyFont')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground rounded-lg bg-muted/40 px-3 py-2 border">
                  {t('set.ui.fontPreview')}
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium mb-1 block">{t('set.ui.fontScale')}</label>
                  <select
                    value={draft.font_scale}
                    onChange={(e) => applyImmediate({ font_scale: e.target.value as AppSettings['font_scale'] })}
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                  >
                    <option value="small">{t('set.ui.fontSmall')}</option>
                    <option value="normal">{t('set.ui.fontNormal')}</option>
                    <option value="large">{t('set.ui.fontLarge')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">{t('set.ui.gridDensity')}</label>
                  <select
                    value={draft.grid_density}
                    onChange={(e) => applyImmediate({ grid_density: e.target.value as AppSettings['grid_density'] })}
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                  >
                    <option value="compact">{t('set.ui.densityCompact')}</option>
                    <option value="normal">{t('set.ui.densityNormal')}</option>
                    <option value="comfortable">{t('set.ui.densityComfortable')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">{t('set.ui.sidebarPos')}</label>
                  <select
                    value={draft.sidebar_position}
                    onChange={(e) => applyImmediate({ sidebar_position: e.target.value as AppSettings['sidebar_position'] })}
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                  >
                    <option value="left">{t('set.ui.posLeft')}</option>
                    <option value="right">{t('set.ui.posRight')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">{t('set.ui.radius')}</label>
                  <select
                    value={draft.border_radius}
                    onChange={(e) => applyImmediate({ border_radius: e.target.value as AppSettings['border_radius'] })}
                    className="w-full h-9 px-3 text-xs bg-background border border-input rounded-lg"
                  >
                    <option value="sharp">{t('set.ui.radiusSharp')}</option>
                    <option value="modern">{t('set.ui.radiusModern')}</option>
                    <option value="rounded">{t('set.ui.radiusRounded')}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium mb-1 block">{t('set.ui.pageSize')}</label>
                  <Input
                    type="number"
                    min={20}
                    max={500}
                    value={draft.default_page_size}
                    onChange={(e) => setDraft({ ...draft, default_page_size: Number(e.target.value) || 100 })}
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
                  {t('set.ui.stripedRows')}
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.show_cell_borders}
                    onChange={(e) => applyImmediate({ show_cell_borders: e.target.checked })}
                  />
                  {t('set.ui.cellBorders')}
                </label>
              </div>
            </div>
          </div>

          <Separator />

          {/* SQL SYNTAX HIGHLIGHTING & COLOR CUSTOMIZATION */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                <Code2 className="h-4 w-4 text-primary" />
                <h3 className="font-medium">{t('set.sqlColors.section')}</h3>
              </div>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handleResetSqlColors}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                {t('set.sqlColors.reset')}
              </Button>
            </div>
            <div className="bg-muted/40 p-4 rounded-xl border space-y-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.sql_syntax_highlight}
                    onChange={(e) => applyImmediate({ sql_syntax_highlight: e.target.checked })}
                  />
                  {t('set.sqlColors.enable')}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{t('set.sqlColors.preset')}:</span>
                  <select
                    value={draft.sql_color_preset || 'auto'}
                    onChange={(e) => applyImmediate({ sql_color_preset: e.target.value, sql_colors: {} })}
                    className="h-8 px-2.5 text-xs bg-background border border-input rounded-lg"
                  >
                    <option value="auto">{t('set.sqlColors.presetAuto')}</option>
                    {SQL_COLOR_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-2">
                {SQL_TOKEN_CATEGORIES.map((cat) => {
                  const color = effectivePalette[cat]
                  return (
                    <label
                      key={cat}
                      className="flex items-center justify-between gap-2 rounded-lg border bg-card/80 px-2.5 py-2 text-xs cursor-pointer hover:bg-accent/40"
                    >
                      <span className="truncate">{t(`set.sqlTok.${cat}`)}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono-code text-[10px] text-muted-foreground uppercase">{color}</span>
                        <input
                          type="color"
                          value={color}
                          onChange={(e) => handleSqlColorChange(cat, e.target.value)}
                          className="h-5 w-6 rounded cursor-pointer border-0 bg-transparent p-0"
                        />
                      </div>
                    </label>
                  )
                })}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">{t('set.sqlColors.preview')}</span>
                <pre className="rounded-xl border bg-card/90 p-3 font-mono-code text-xs leading-5 overflow-x-auto">
                  {draft.sql_syntax_highlight
                    ? previewSegments.map((seg, i) => (
                        <span key={i} className={`sql-tok-${seg.cat}`}>
                          {seg.text}
                        </span>
                      ))
                    : lang === 'en'
                      ? SAMPLE_SQL_EN
                      : SAMPLE_SQL_TR}
                </pre>
              </div>
            </div>
          </div>

          <Separator />

          {/* SECURITY & STARTUP CHECKS */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Sliders className="h-4 w-4 text-primary" />
              <h3 className="font-medium">{t('set.sec.section')}</h3>
            </div>
            <div className="space-y-3 bg-muted/40 p-4 rounded-xl border text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_check_updates}
                  onChange={(e) => applyImmediate({ auto_check_updates: e.target.checked })}
                />
                {t('set.sec.autoUpdates')}
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_check_dependencies}
                  onChange={(e) => applyImmediate({ auto_check_dependencies: e.target.checked })}
                />
                {t('set.sec.autoDeps')}
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.confirm_dangerous_actions}
                  onChange={(e) => applyImmediate({ confirm_dangerous_actions: e.target.checked })}
                />
                {t('set.sec.confirmDanger')}
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_limit_sql}
                  onChange={(e) => applyImmediate({ auto_limit_sql: e.target.checked })}
                />
                {t('set.sec.autoLimit')}
              </label>
            </div>
          </div>

          <Separator />

          {/* FILI_DATA & ENGINE INFO */}
          <div>
            <div className="flex items-center space-x-2 mb-3">
              <Server className="h-4 w-4 text-primary" />
              <h3 className="font-medium">{t('set.info.section')}</h3>
            </div>
            <div className="bg-muted/40 p-4 rounded-xl border space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t('set.info.version')}</span>
                <span className="font-semibold">Filli v{systemStatus?.current_version || '1.0.7'}</span>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-muted-foreground">{t('set.info.engines')}</span>
                <Badge variant="success">PostgreSQL • MySQL • MariaDB • SQLite • MSSQL • ClickHouse • CockroachDB</Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground shrink-0 flex items-center gap-1">
                  <FolderArchive className="h-3.5 w-3.5" />
                  {t('set.info.dataFile')}
                </span>
                <code className="font-mono-code text-[11px] bg-muted px-2 py-0.5 rounded truncate">
                  {systemStatus?.data_file || 'fili_data/fili_data.json'}
                </code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t('set.info.activeConn')}</span>
                <span className="font-mono-code">
                  {session.connected
                    ? `${getEngineMeta(session.engine).label} → ${session.database}`
                    : t('set.info.notConnected')}
                </span>
              </div>
              <div className="flex items-start gap-2 pt-2 text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{t('set.info.note')}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button onClick={handleSave} disabled={saving}>
              <ShieldCheck className="h-4 w-4 mr-1.5" />
              {saving ? t('set.savingBtn') : t('set.saveBtn')}
            </Button>
          </div>
        </div>
      </ScrollArea>

      {/* User Approval Modal for Dependencies Install/Update */}
      <Dialog open={confirmDepsOpen} onOpenChange={setConfirmDepsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('set.modal.depsTitle')}</DialogTitle>
            <DialogDescription>{t('set.modal.depsDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDepsOpen(false)} disabled={installingDeps}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleConfirmedInstallDeps} disabled={installingDeps}>
              {installingDeps && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('set.modal.depsConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Approval Modal for Filli Self-Update */}
      <Dialog open={confirmUpdateOpen} onOpenChange={setConfirmUpdateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('set.modal.updateTitle', { version: systemStatus?.latest_version })}</DialogTitle>
            <DialogDescription>{t('set.modal.updateDesc')}</DialogDescription>
          </DialogHeader>
          {systemStatus?.release_notes && (
            <pre className="rounded-lg bg-muted p-2.5 text-xs font-mono-code max-h-40 overflow-y-auto whitespace-pre-wrap">
              {systemStatus.release_notes}
            </pre>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmUpdateOpen(false)} disabled={updatingFilli}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleConfirmedUpdateFilli} disabled={updatingFilli}>
              {updatingFilli && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('set.modal.updateConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
