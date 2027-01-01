import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react'
import { LOCALES } from '@/locales'

export type Lang = 'tr' | 'en'
export type LangSetting = 'auto' | Lang

export const SUPPORTED_LANGS: { id: Lang; label: string; native: string }[] = [
  { id: 'tr', label: 'Turkish', native: 'Türkçe' },
  { id: 'en', label: 'English', native: 'English' },
]

export function detectLang(): Lang {
  try {
    const n = (navigator.languages?.[0] || navigator.language || 'en').toLowerCase()
    return n.startsWith('tr') ? 'tr' : 'en'
  } catch {
    return 'en'
  }
}

export function resolveLang(setting?: string | null): Lang {
  return setting === 'tr' || setting === 'en' ? setting : detectLang()
}

let currentLang: Lang = detectLang()

export function getLang(): Lang {
  return currentLang
}

export function setCurrentLang(lang: Lang) {
  currentLang = lang
  try {
    document.documentElement.lang = lang
  } catch {
    // ignore
  }
}

export type TParams = Record<string, string | number | null | undefined>

export function translate(lang: Lang, key: string, params?: TParams): string {
  const raw = LOCALES[lang]?.[key] ?? LOCALES.en[key] ?? LOCALES.tr[key] ?? key
  if (!params) return raw
  return raw.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = params[name]
    return v === undefined || v === null ? m : String(v)
  })
}

export type TFunction = (key: string, params?: TParams) => string

interface I18nValue {
  lang: Lang
  t: TFunction
}

const I18nContext = createContext<I18nValue>({
  lang: currentLang,
  t: (key, params) => translate(currentLang, key, params),
})

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  setCurrentLang(lang)
  const value = useMemo<I18nValue>(
    () => ({ lang, t: (key, params) => translate(lang, key, params) }),
    [lang],
  )
  return createElement(I18nContext.Provider, { value }, children)
}

export function useI18n(): I18nValue {
  return useContext(I18nContext)
}
