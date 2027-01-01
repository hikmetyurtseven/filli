import type { LocaleDict, LocaleModule } from './types'
import { common } from './common'
import { app } from './app'
import { connections } from './connections'
import { databases } from './databases'
import { tables } from './tables'
import { installer } from './installer'
import { sql } from './sql'
import { settings } from './settings'

const modules: LocaleModule[] = [common, app, connections, databases, tables, installer, sql, settings]

function merge(lang: 'tr' | 'en'): LocaleDict {
  const out: LocaleDict = {}
  for (const m of modules) Object.assign(out, m[lang])
  return out
}

export const LOCALES: Record<'tr' | 'en', LocaleDict> = {
  tr: merge('tr'),
  en: merge('en'),
}