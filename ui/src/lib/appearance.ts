import type { AppSettings, CodeFontId, ThemeId, UiFontId } from '@/types'
import { applySqlPaletteVars, resolveSqlPalette } from '@/lib/sqlHighlight'

export const DARK_THEMES: ThemeId[] = [
  'dark',
  'liquid-glass',
  'github-dark',
  'dracula',
  'nord',
  'catppuccin',
  'tokyo-night',
  'emerald',
  'sunset',
  'monokai',
  'ocean',
]

const THEME_CLASSES = [
  'theme-github',
  'theme-github-dark',
  'theme-dracula',
  'theme-nord',
  'theme-catppuccin',
  'theme-tokyo-night',
  'theme-emerald',
  'theme-sunset',
  'theme-monokai',
  'theme-ocean',
  'theme-liquid-glass',
  'theme-liquid-glass-light',
  'glass-ui',
]

export function isDarkTheme(theme: ThemeId): boolean {
  return DARK_THEMES.includes(theme)
}

export function isGlassTheme(theme: ThemeId): boolean {
  return theme === 'liquid-glass' || theme === 'liquid-glass-light'
}

const ACCENT_HSL: Record<string, { primary: string; fg: string }> = {
  blue: { primary: '217.2 91.2% 59.8%', fg: '210 40% 98%' },
  emerald: { primary: '160 84% 39%', fg: '0 0% 100%' },
  violet: { primary: '262 83% 66%', fg: '0 0% 100%' },
  amber: { primary: '38 92% 50%', fg: '222.2 84% 4.9%' },
  rose: { primary: '347 77% 58%', fg: '0 0% 100%' },
  cyan: { primary: '189 94% 43%', fg: '222.2 84% 4.9%' },
  orange: { primary: '25 95% 53%', fg: '0 0% 100%' },
}

export interface FontOption<T extends string> {
  id: T
  label?: string
  labelKey?: string
  stack: string
}

const BASE_UI_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

export const UI_FONTS: FontOption<UiFontId>[] = [
  { id: 'inter', label: 'Inter', stack: `"Inter Variable", "Inter", ${BASE_UI_STACK}` },
  { id: 'nunito', label: 'Nunito (soft & rounded)', stack: `"Nunito Variable", "Nunito", ${BASE_UI_STACK}` },
  { id: 'system', labelKey: 'set.font.system', stack: BASE_UI_STACK },
  { id: 'segoe', label: 'Segoe UI', stack: '"Segoe UI", Tahoma, sans-serif' },
  { id: 'arial', label: 'Arial', stack: 'Arial, "Helvetica Neue", Helvetica, sans-serif' },
  { id: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { id: 'tahoma', label: 'Tahoma', stack: 'Tahoma, "Segoe UI", sans-serif' },
  { id: 'trebuchet', label: 'Trebuchet MS', stack: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'calibri', label: 'Calibri', stack: 'Calibri, Carlito, "Segoe UI", sans-serif' },
  { id: 'georgia', label: 'Georgia (serif)', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'custom', labelKey: 'set.font.custom', stack: '' },
]

export const CODE_FONTS: FontOption<CodeFontId>[] = [
  {
    id: 'jetbrains',
    label: 'JetBrains Mono',
    stack: '"JetBrains Mono Variable", "JetBrains Mono", "Cascadia Code", Consolas, monospace',
  },
  { id: 'fira', label: 'Fira Code', stack: '"Fira Code Variable", "Fira Code", Consolas, monospace' },
  { id: 'cascadia', label: 'Cascadia Code', stack: '"Cascadia Code", "Cascadia Mono", Consolas, monospace' },
  { id: 'consolas', label: 'Consolas', stack: 'Consolas, "Courier New", monospace' },
  { id: 'courier', label: 'Courier New', stack: '"Courier New", Courier, monospace' },
  { id: 'custom', labelKey: 'set.font.custom', stack: '' },
]

/** Accepts plain family names only (no CSS injection) and returns a quoted family or ''. */
export function sanitizeFontFamily(raw: string | undefined): string {
  const name = (raw || '').replace(/["'`;{}<>\\]/g, '').trim().slice(0, 64)
  return name ? `"${name}"` : ''
}

export function uiFontStack(cfg: Pick<AppSettings, 'ui_font' | 'custom_ui_font'>): string {
  const opt = UI_FONTS.find((f) => f.id === cfg.ui_font) || UI_FONTS[0]
  if (opt.id === 'custom') {
    const fam = sanitizeFontFamily(cfg.custom_ui_font)
    return fam ? `${fam}, ${UI_FONTS[0].stack}` : UI_FONTS[0].stack
  }
  return opt.stack
}

export function codeFontStack(cfg: Pick<AppSettings, 'code_font' | 'custom_code_font'>): string {
  const opt = CODE_FONTS.find((f) => f.id === cfg.code_font) || CODE_FONTS[0]
  if (opt.id === 'custom') {
    const fam = sanitizeFontFamily(cfg.custom_code_font)
    return fam ? `${fam}, ${CODE_FONTS[0].stack}` : CODE_FONTS[0].stack
  }
  return opt.stack
}

export function radiusFor(mode: AppSettings['border_radius']): string {
  return mode === 'sharp' ? '0.4rem' : mode === 'rounded' ? '1.3rem' : '0.85rem'
}

export function applyAppearance(cfg: AppSettings) {
  const root = document.documentElement
  root.classList.remove('dark', ...THEME_CLASSES)

  const dark = isDarkTheme(cfg.theme)
  if (dark) root.classList.add('dark')
  if (cfg.theme !== 'dark' && cfg.theme !== 'default') {
    root.classList.add(`theme-${cfg.theme}`)
  }
  if (isGlassTheme(cfg.theme)) root.classList.add('glass-ui')

  if (cfg.accent_color && cfg.accent_color !== 'theme' && ACCENT_HSL[cfg.accent_color]) {
    root.style.setProperty('--primary', ACCENT_HSL[cfg.accent_color].primary)
    root.style.setProperty('--primary-foreground', ACCENT_HSL[cfg.accent_color].fg)
    root.style.setProperty('--ring', ACCENT_HSL[cfg.accent_color].primary)
  } else {
    root.style.removeProperty('--primary')
    root.style.removeProperty('--primary-foreground')
    root.style.removeProperty('--ring')
  }

  const fs = cfg.font_scale === 'small' ? '13px' : cfg.font_scale === 'large' ? '15.5px' : '14px'
  root.style.setProperty('--ui-font-size', fs)
  root.style.setProperty('--radius', radiusFor(cfg.border_radius))
  root.style.setProperty('--ui-font', uiFontStack(cfg))
  root.style.setProperty('--code-font', codeFontStack(cfg))

  applySqlPaletteVars(resolveSqlPalette(cfg.sql_color_preset, dark, cfg.sql_colors))
}
