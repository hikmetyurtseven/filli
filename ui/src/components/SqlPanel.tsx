import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bug,
  CaseLower,
  CaseUpper,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ClipboardPaste,
  Columns3,
  Copy,
  Download,
  Eraser,
  FileDown,
  FileInput,
  Hash,
  KeyRound,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Redo2,
  Save,
  Scissors,
  Search,
  Sparkles,
  Table2,
  Terminal,
  Trash2,
  Undo2,
  Wand2,
  Wrench,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { api, downloadTextFile } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import {
  analyzeSql,
  applyAllSafeFixes,
  buildTableSnippet,
  extractTableAliases,
  formatSql,
  getDialectReference,
  getLineColAt,
  getSqlCompletions,
  qualifyTableForEngine,
  quoteIdentForEngine,
  type SqlCompletionItem,
  type SqlDiagnostic,
} from '@/lib/sqlAssistant'
import { highlightSql, type HighlightRange } from '@/lib/sqlHighlight'
import {
  getEngineMeta,
  type ActiveSessionInfo,
  type ColumnInfo,
  type QueryHistoryItem,
  type SqlEngine,
  type SqlExecuteResponse,
  type TableInfo,
} from '@/types'
import type { ContextMenuEntry, ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  session: ActiveSessionInfo
  tables: TableInfo[]
  history: QueryHistoryItem[]
  autoLimit: boolean
  syntaxHighlight: boolean
  sql: string
  draftSaved: boolean
  onSqlChange: (nextSql: string, flushNow?: boolean) => void
  onRefreshHistory: () => Promise<void>
  onSchemaChanged: () => Promise<void>
  onGoToConnections: () => void
  onContextMenu: (state: ContextMenuState) => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const MAX_HIGHLIGHT_CHARS = 60000
const MIN_SIDE_WIDTH = 220
const MAX_SIDE_WIDTH = 560
const DEFAULT_SIDE_WIDTH = 300

/**
 * Measures the exact viewport (x, y, lineHeight) of `caretIndex` inside a `<textarea>`
 * so the autocomplete popup follows the active line and column pixel-for-pixel across
 * any font family, font size, tab width, and horizontal/vertical scroll offset.
 */
function measureCaretViewport(
  textarea: HTMLTextAreaElement,
  text: string,
  caretIndex: number,
): { x: number; y: number; lineHeight: number } {
  const style = window.getComputedStyle(textarea)
  const rect = textarea.getBoundingClientRect()
  const mirror = document.createElement('div')
  const props: (keyof CSSStyleDeclaration)[] = [
    'boxSizing',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderLeftWidth',
    'tabSize',
  ]
  mirror.style.position = 'fixed'
  mirror.style.visibility = 'hidden'
  mirror.style.pointerEvents = 'none'
  mirror.style.top = '-9999px'
  mirror.style.left = '-9999px'
  mirror.style.whiteSpace = 'pre'
  mirror.style.overflow = 'hidden'
  for (const p of props) {
    const v = style[p]
    if (typeof v === 'string') {
      ;(mirror.style as unknown as Record<string, string>)[p as string] = v
    }
  }
  const before = text.slice(0, Math.max(0, Math.min(caretIndex, text.length)))
  mirror.textContent = before
  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.appendChild(marker)
  document.body.appendChild(mirror)
  const lineHeight = parseFloat(style.lineHeight) || 20
  const x = rect.left + marker.offsetLeft - textarea.scrollLeft
  const y = rect.top + marker.offsetTop - textarea.scrollTop
  document.body.removeChild(mirror)
  return { x, y, lineHeight }
}

function getTemplatesForEngine(engine: SqlEngine, en: boolean, t: (k: string) => string) {
  const notes = en ? 'notes' : 'notlar'
  const title = en ? 'title' : 'baslik'
  const content = en ? 'content' : 'icerik'
  const created = en ? 'created_at' : 'olusturma_tarihi'
  const events = en ? 'events' : 'olaylar'
  const name = en ? 'name' : 'ad'
  const time = en ? 'event_time' : 'zaman'
  const size = en ? 'size' : 'boyut'
  const approxRows = en ? 'approx_rows' : 'tahmini_satir'
  const tableCol = en ? 'table_name' : 'tablo'
  const listTables = t('sql.tpl.listTables')
  const sample = t('sql.tpl.sampleTable')
  switch (engine) {
    case 'sqlite':
      return [
        {
          label: listTables,
          sql: "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY name;",
        },
        { label: t('sql.tpl.version'), sql: `SELECT sqlite_version() AS ${en ? 'version' : 'surum'};` },
        {
          label: sample,
          sql: `CREATE TABLE IF NOT EXISTS ${notes} (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  ${title} TEXT NOT NULL,\n  ${content} TEXT,\n  ${created} DATETIME DEFAULT CURRENT_TIMESTAMP\n);`,
        },
      ]
    case 'mysql':
    case 'mariadb':
      return [
        { label: listTables, sql: 'SHOW FULL TABLES;' },
        { label: t('sql.tpl.processes'), sql: 'SHOW PROCESSLIST;' },
        {
          label: sample,
          sql: `CREATE TABLE IF NOT EXISTS \`${notes}\` (\n  \`id\` INT AUTO_INCREMENT PRIMARY KEY,\n  \`${title}\` VARCHAR(255) NOT NULL,\n  \`${content}\` TEXT,\n  \`${created}\` DATETIME DEFAULT CURRENT_TIMESTAMP\n);`,
        },
      ]
    case 'mssql':
      return [
        {
          label: listTables,
          sql: 'SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_SCHEMA, TABLE_NAME;',
        },
        {
          label: t('sql.tpl.serverVersion'),
          sql: `SELECT @@VERSION AS ${en ? 'server_version' : 'sunucu_surumu'}, DB_NAME() AS ${en ? 'active_database' : 'aktif_veritabani'};`,
        },
        {
          label: t('sql.tpl.sampleTableTsql'),
          sql: `IF OBJECT_ID('dbo.${notes}', 'U') IS NULL\nCREATE TABLE dbo.${notes} (\n  id INT IDENTITY(1,1) PRIMARY KEY,\n  ${title} NVARCHAR(255) NOT NULL,\n  ${content} NVARCHAR(MAX),\n  ${created} DATETIME2 DEFAULT GETDATE()\n);`,
        },
      ]
    case 'clickhouse':
      return [
        {
          label: listTables,
          sql: 'SELECT database, name, engine, total_rows FROM system.tables WHERE database = currentDatabase();',
        },
        {
          label: t('sql.tpl.sampleAnalytic'),
          sql: `CREATE TABLE IF NOT EXISTS ${events} (\n  id UInt64,\n  ${name} String,\n  ${time} DateTime DEFAULT now()\n) ENGINE = MergeTree() ORDER BY id;`,
        },
      ]
    default:
      return [
        {
          label: listTables,
          sql: "SELECT table_schema, table_name, table_type\nFROM information_schema.tables\nWHERE table_schema NOT IN ('pg_catalog', 'information_schema')\nORDER BY table_schema, table_name;",
        },
        {
          label: t('sql.tpl.tableSizes'),
          sql: `SELECT relname AS ${tableCol}, pg_size_pretty(pg_total_relation_size(relid)) AS ${size}, n_live_tup AS ${approxRows}\nFROM pg_stat_user_tables\nORDER BY pg_total_relation_size(relid) DESC;`,
        },
        {
          label: sample,
          sql: `CREATE TABLE IF NOT EXISTS public.${notes} (\n  id SERIAL PRIMARY KEY,\n  ${title} TEXT NOT NULL,\n  ${content} TEXT,\n  completed BOOLEAN DEFAULT FALSE,\n  ${created} TIMESTAMPTZ DEFAULT NOW()\n);`,
        },
      ]
  }
}

const KIND_KEYS: Record<SqlCompletionItem['kind'], { key: string; cls: string }> = {
  table: { key: 'sql.kind.table', cls: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  column: { key: 'sql.kind.column', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  function: { key: 'sql.kind.function', cls: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
  snippet: { key: 'sql.kind.snippet', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  type: { key: 'sql.kind.type', cls: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30' },
  keyword: { key: 'sql.kind.keyword', cls: 'bg-muted text-muted-foreground border-border' },
}

export default function SqlPanel({
  session,
  tables,
  history,
  autoLimit,
  syntaxHighlight,
  sql,
  draftSaved,
  onSqlChange,
  onRefreshHistory,
  onSchemaChanged,
  onGoToConnections,
  onContextMenu,
  onToast,
}: Props) {
  const { t, lang } = useI18n()
  const isEn = lang === 'en'
  const templates = useMemo(() => getTemplatesForEngine(session.engine, isEn, t), [session.engine, isEn, t])
  const dialectRef = useMemo(() => getDialectReference(session.engine, lang), [session.engine, lang])

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const gutterRef = useRef<HTMLDivElement | null>(null)
  const preRef = useRef<HTMLPreElement | null>(null)
  const completionListRef = useRef<HTMLDivElement | null>(null)

  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<SqlExecuteResponse | null>(null)
  const [sideTab, setSideTab] = useState<'none' | 'assistant' | 'history'>(() => {
    try {
      const saved = localStorage.getItem('filli_sql_side_tab')
      if (saved === 'none' || saved === 'assistant' || saved === 'history') return saved
    } catch {
      // ignore
    }
    return 'assistant'
  })
  const [lastOpenSideTab, setLastOpenSideTab] = useState<'assistant' | 'history'>('assistant')
  const [sideWidth, setSideWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('filli_sql_side_width'))
      if (Number.isFinite(raw) && raw >= MIN_SIDE_WIDTH && raw <= MAX_SIDE_WIDTH) return raw
    } catch {
      // ignore
    }
    return DEFAULT_SIDE_WIDTH
  })
  const [resizingSide, setResizingSide] = useState(false)
  const [showDiagnostics, setShowDiagnostics] = useState(true)

  const [cursorPos, setCursorPos] = useState(0)
  const [hasSelection, setHasSelection] = useState(false)

  const [columnsByTable, setColumnsByTable] = useState<Record<string, ColumnInfo[]>>({})
  const [loadingTables, setLoadingTables] = useState<Record<string, boolean>>({})
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({})
  const [schemaSearch, setSchemaSearch] = useState('')

  const [completions, setCompletions] = useState<SqlCompletionItem[]>([])
  const [completionRange, setCompletionRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 })
  const [completionIdx, setCompletionIdx] = useState(0)
  const [completionOpen, setCompletionOpen] = useState(false)
  const [completionPos, setCompletionPos] = useState<{ left: number; top: number }>({ left: 100, top: 140 })

  const selectSideTab = useCallback((next: 'none' | 'assistant' | 'history') => {
    setSideTab(next)
    if (next !== 'none') setLastOpenSideTab(next)
    try {
      localStorage.setItem('filli_sql_side_tab', next)
    } catch {
      // ignore
    }
  }, [])

  const startResizeSide = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = sideWidth
    setResizingSide(true)
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX
      const maxAllowed = Math.min(MAX_SIDE_WIDTH, Math.max(MIN_SIDE_WIDTH, window.innerWidth - 360))
      const next = Math.max(MIN_SIDE_WIDTH, Math.min(maxAllowed, startW + delta))
      setSideWidth(next)
    }
    const onUp = (ev: MouseEvent) => {
      const delta = startX - ev.clientX
      const maxAllowed = Math.min(MAX_SIDE_WIDTH, Math.max(MIN_SIDE_WIDTH, window.innerWidth - 360))
      const finalW = Math.max(MIN_SIDE_WIDTH, Math.min(maxAllowed, startW + delta))
      setSideWidth(finalW)
      try {
        localStorage.setItem('filli_sql_side_width', String(Math.round(finalW)))
      } catch {
        // ignore
      }
      setResizingSide(false)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const positionCompletionAt = useCallback((text: string, pos: number) => {
    const ta = textareaRef.current
    if (!ta) return
    const { x, y, lineHeight } = measureCaretViewport(ta, text, pos)
    const popupW = Math.min(390, window.innerWidth - 24)
    const popupH = 264
    const left = Math.max(12, Math.min(x, window.innerWidth - popupW - 12))
    const belowTop = y + lineHeight + 5
    const top =
      belowTop + popupH <= window.innerHeight - 12
        ? belowTop
        : Math.max(12, y - popupH - 5)
    setCompletionPos({ left, top })
  }, [])

  useEffect(() => {
    if (!completionOpen) return
    const activeBtn = completionListRef.current?.children[completionIdx] as HTMLElement | undefined
    activeBtn?.scrollIntoView({ block: 'nearest' })
  }, [completionIdx, completionOpen])

  useEffect(() => {
    setColumnsByTable({})
    setExpandedTables({})
    setResult(null)
  }, [session.database, session.engine, session.profile_id])

  const fetchColumnsForTable = useCallback(
    async (tbl: TableInfo) => {
      const key = `${tbl.schema}.${tbl.name}`
      if (columnsByTable[key] || loadingTables[key]) return
      setLoadingTables((prev) => ({ ...prev, [key]: true }))
      try {
        const struct = await api.getTableStructure(tbl.schema, tbl.name)
        setColumnsByTable((prev) => ({
          ...prev,
          [key]: struct.columns,
          [tbl.name]: struct.columns,
        }))
      } catch {
        // ignore background schema fetch error
      } finally {
        setLoadingTables((prev) => ({ ...prev, [key]: false }))
      }
    },
    [columnsByTable, loadingTables],
  )

  useEffect(() => {
    if (!session.connected || tables.length === 0 || !sql.trim()) return
    const { referenced } = extractTableAliases(sql, session.engine, tables)
    for (const tbl of referenced.slice(0, 6)) {
      const key = `${tbl.schema}.${tbl.name}`
      if (!columnsByTable[key] && !loadingTables[key]) {
        fetchColumnsForTable(tbl)
      }
    }
  }, [sql, session.connected, session.engine, tables, columnsByTable, loadingTables, fetchColumnsForTable])

  const schemaCtx = useMemo(() => ({ tables, columnsByTable }), [tables, columnsByTable])

  const runtimeError = result && !result.ok ? result.error : null

  const diagnostics = useMemo(
    () => analyzeSql(sql, session.engine, schemaCtx, runtimeError, lang),
    [sql, session.engine, schemaCtx, runtimeError, lang],
  )

  const errorCount = useMemo(() => diagnostics.filter((d) => d.severity === 'error').length, [diagnostics])
  const warningCount = useMemo(() => diagnostics.filter((d) => d.severity === 'warning').length, [diagnostics])
  const fixableCount = useMemo(
    () => diagnostics.filter((d) => d.fix && d.code !== 'MISSING_WHERE').length,
    [diagnostics],
  )

  const lineDiagnosticsMap = useMemo(() => {
    const map = new Map<number, 'error' | 'warning' | 'info'>()
    for (const d of diagnostics) {
      const cur = map.get(d.line)
      if (!cur || d.severity === 'error' || (cur === 'info' && d.severity === 'warning')) {
        map.set(d.line, d.severity)
      }
    }
    return map
  }, [diagnostics])

  const highlightEnabled = syntaxHighlight && sql.length <= MAX_HIGHLIGHT_CHARS

  const segments = useMemo(() => {
    if (!highlightEnabled) return []
    const ranges: HighlightRange[] = diagnostics
      .filter((d) => d.code !== 'MISSING_WHERE' && d.end > d.start && !d.fromRuntime)
      .map((d) => ({ start: d.start, end: d.end, severity: d.severity }))
    return highlightSql(sql, session.engine, ranges)
  }, [highlightEnabled, sql, session.engine, diagnostics])

  const lineCount = useMemo(() => Math.max(8, sql.split('\n').length), [sql])
  const caretLineCol = useMemo(() => getLineColAt(sql, cursorPos), [sql, cursorPos])

  const updateCompletions = useCallback(
    (nextSql: string, nextCursor: number, force = false) => {
      const res = getSqlCompletions(nextSql, nextCursor, session.engine, schemaCtx, force, lang)
      if (res.items.length > 0) {
        setCompletions(res.items)
        setCompletionRange({ start: res.replaceStart, end: res.replaceEnd })
        setCompletionIdx(0)
        positionCompletionAt(nextSql, nextCursor)
        setCompletionOpen(true)
      } else {
        setCompletionOpen(false)
      }
    },
    [session.engine, schemaCtx, lang, positionCompletionAt],
  )

  /** Replaces a text range through the native edit stack so Ctrl+Z / Ctrl+Y keep working. */
  const replaceRange = useCallback(
    (start: number, end: number, text: string, selectAfter?: [number, number]) => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(start, end)
      let ok = false
      try {
        ok = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text)
      } catch {
        ok = false
      }
      if (!ok) {
        onSqlChange(el.value.slice(0, start) + text + el.value.slice(end))
      }
      const s = selectAfter ? selectAfter[0] : start + text.length
      const e2 = selectAfter ? selectAfter[1] : start + text.length
      requestAnimationFrame(() => {
        const cur = textareaRef.current
        if (!cur) return
        cur.setSelectionRange(s, e2)
        setCursorPos(s)
        setHasSelection(s !== e2)
      })
    },
    [onSqlChange],
  )

  const applyCompletion = useCallback(
    (item: SqlCompletionItem) => {
      const nextCursor = completionRange.start + item.insertText.length - (item.cursorBack || 0)
      replaceRange(completionRange.start, completionRange.end, item.insertText, [nextCursor, nextCursor])
      setCompletionOpen(false)
    },
    [completionRange, replaceRange],
  )

  const insertAtCursor = useCallback(
    (snippet: string) => {
      const el = textareaRef.current
      const start = el ? el.selectionStart : sql.length
      const end = el ? el.selectionEnd : sql.length
      replaceRange(start, end, snippet)
    },
    [sql.length, replaceRange],
  )

  const jumpToDiagnostic = (d: SqlDiagnostic) => {
    const el = textareaRef.current
    if (!el) return
    el.focus()
    const start = Math.max(0, Math.min(d.start, sql.length))
    const end = Math.max(start, Math.min(d.end, sql.length))
    el.setSelectionRange(start, end)
    setCursorPos(start)
    el.scrollTop = Math.max(0, (d.line - 3) * 20)
  }

  const handleApplyFix = (d: SqlDiagnostic, runAfter = false) => {
    if (!d.fix) return
    const fixed = d.fix.apply(sql)
    if (fixed !== sql) {
      onSqlChange(fixed, true)
      onToast(t('sql.fixApplied'), d.fix.label, 'success')
      if (runAfter) handleRun(fixed, true)
    }
  }

  const handleApplyAllFixes = () => {
    const res = applyAllSafeFixes(sql, session.engine, schemaCtx, runtimeError, lang)
    if (res.fixedCount === 0) {
      onToast(t('sql.nothingToFix'), t('sql.codeLooksClean'))
      return
    }
    onSqlChange(res.sql, true)
    onToast(
      t('sql.fixedMany', { count: res.fixedCount }),
      res.appliedTitles.slice(0, 3).join(' • '),
      'success',
    )
  }

  const handleFormat = () => {
    if (!sql.trim()) return
    onSqlChange(formatSql(sql, session.engine), true)
    onToast(t('sql.formatted'), t('sql.formattedDesc', { engine: getEngineMeta(session.engine).shortLabel }), 'success')
  }

  const getSelectedText = () => {
    const el = textareaRef.current
    if (!el || el.selectionStart === el.selectionEnd) return ''
    return sql.slice(el.selectionStart, el.selectionEnd)
  }

  /**
   * Runs the current editor content (or the selection). When `overrideSql` is given it is executed
   * as-is WITHOUT touching the editor text (used for EXPLAIN and history shortcuts).
   */
  const handleRun = async (overrideSql?: string, replaceEditor = false) => {
    let textToRun = overrideSql
    if (textToRun === undefined) {
      const selected = getSelectedText().trim()
      if (selected) textToRun = selected
    }
    const text = (textToRun ?? sql).trim()
    if (!text) return
    if (overrideSql === undefined) onSqlChange(sql, true)
    else if (replaceEditor) onSqlChange(overrideSql, true)
    setCompletionOpen(false)
    setRunning(true)
    try {
      const res = await api.executeSql(text, autoLimit ? 1000 : 5000)
      setResult(res)
      await onRefreshHistory()
      const upper = text.toUpperCase()
      if (
        res.ok &&
        (upper.includes('CREATE ') || upper.includes('DROP ') || upper.includes('ALTER ') || upper.includes('RENAME '))
      ) {
        await onSchemaChanged()
      }
      if (!res.ok) {
        setShowDiagnostics(true)
        onToast(t('sql.sqlError'), res.error || t('sql.queryFailed'), 'destructive')
      }
    } catch (e) {
      onToast(t('sql.queryError'), (e as Error).message, 'destructive')
    } finally {
      setRunning(false)
    }
  }

  const explainQuery = () => {
    const src = (getSelectedText().trim() || sql.trim()).replace(/;\s*$/, '')
    if (!src) return
    const prefix = session.engine === 'sqlite' ? 'EXPLAIN QUERY PLAN ' : 'EXPLAIN '
    handleRun(prefix + src)
  }

  const copyText = async (text: string, toastTitle?: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onToast(toastTitle || t('common.copied'), undefined, 'success')
    } catch {
      try {
        document.execCommand('copy')
      } catch {
        // ignore
      }
    }
  }

  const doCopy = () => {
    const sel = getSelectedText() || sql
    copyText(sel, t('sql.ctx.copiedSelection'))
  }

  const doCut = async () => {
    const el = textareaRef.current
    if (!el || el.selectionStart === el.selectionEnd) return
    await copyText(getSelectedText(), t('sql.ctx.cutDone'))
    replaceRange(el.selectionStart, el.selectionEnd, '')
  }

  const doPaste = async () => {
    const el = textareaRef.current
    if (!el) return
    try {
      const txt = await navigator.clipboard.readText()
      replaceRange(el.selectionStart, el.selectionEnd, txt)
    } catch {
      el.focus()
      onToast(t('sql.ctx.pasteBlocked'), t('sql.ctx.pasteBlockedDesc'))
    }
  }

  const doSelectAll = () => {
    const el = textareaRef.current
    if (!el) return
    el.focus()
    el.select()
    setHasSelection(el.value.length > 0)
  }

  const doUndo = () => {
    textareaRef.current?.focus()
    document.execCommand('undo')
  }

  const doRedo = () => {
    textareaRef.current?.focus()
    document.execCommand('redo')
  }

  const currentBlock = () => {
    const el = textareaRef.current
    const s = el ? el.selectionStart : 0
    const e = el ? el.selectionEnd : 0
    const blockStart = sql.lastIndexOf('\n', s - 1) + 1
    let blockEnd = sql.indexOf('\n', e > s && sql[e - 1] === '\n' ? e - 1 : e)
    if (blockEnd === -1) blockEnd = sql.length
    return { blockStart, blockEnd, block: sql.slice(blockStart, blockEnd) }
  }

  const toggleComment = () => {
    const { blockStart, blockEnd, block } = currentBlock()
    const lines = block.split('\n')
    const nonBlank = lines.filter((l) => l.trim())
    const allCommented = nonBlank.length > 0 && nonBlank.every((l) => /^\s*--/.test(l))
    const out = lines
      .map((l) => {
        if (!l.trim()) return l
        return allCommented ? l.replace(/^(\s*)--\s?/, '$1') : l.replace(/^(\s*)/, '$1-- ')
      })
      .join('\n')
    replaceRange(blockStart, blockEnd, out, [blockStart, blockStart + out.length])
  }

  const duplicateLine = () => {
    const { blockEnd, block } = currentBlock()
    replaceRange(blockEnd, blockEnd, '\n' + block)
  }

  const transformSelection = (fn: (s: string) => string) => {
    const el = textareaRef.current
    if (!el) return
    const s = el.selectionStart
    const e = el.selectionEnd
    if (s === e) {
      onToast(t('sql.ctx.selectFirst'), t('sql.ctx.selectFirstDesc'))
      return
    }
    replaceRange(s, e, fn(sql.slice(s, e)), [s, e])
  }

  const exportSqlFile = () => {
    downloadTextFile('filli-query.sql', sql, 'text/sql;charset=utf-8')
  }

  const genericSnippet = (kind: 'select' | 'insert' | 'update' | 'delete' | 'join' | 'cte') => {
    const tn = isEn ? 'table_name' : 'tablo_adi'
    const c1 = isEn ? 'column1' : 'sutun1'
    const c2 = isEn ? 'column2' : 'sutun2'
    const v1 = isEn ? 'value1' : 'deger1'
    const v2 = isEn ? 'value2' : 'deger2'
    const nv = isEn ? 'new_value' : 'yeni_deger'
    const ot = isEn ? 'other_table' : 'diger_tablo'
    const oid = isEn ? 'other_id' : 'diger_id'
    switch (kind) {
      case 'select':
        return session.engine === 'mssql'
          ? `SELECT TOP 100 *\nFROM ${tn}\nWHERE 1 = 1;`
          : `SELECT *\nFROM ${tn}\nWHERE 1 = 1\nLIMIT 100;`
      case 'insert':
        return `INSERT INTO ${tn} (${c1}, ${c2})\nVALUES ('${v1}', '${v2}');`
      case 'update':
        return session.engine === 'clickhouse'
          ? `ALTER TABLE ${tn}\nUPDATE ${c1} = '${nv}'\nWHERE id = 1;`
          : `UPDATE ${tn}\nSET ${c1} = '${nv}'\nWHERE id = 1;`
      case 'delete':
        return session.engine === 'clickhouse'
          ? `ALTER TABLE ${tn}\nDELETE WHERE id = 1;`
          : `DELETE FROM ${tn}\nWHERE id = 1;`
      case 'join':
        return `INNER JOIN ${ot} ot ON ot.id = t.${oid}`
      default:
        return `WITH temp AS (\n  SELECT *\n  FROM ${tn}\n)\nSELECT * FROM temp;`
    }
  }

  const openEditorContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const sel = getSelectedText()
    const hasSel = sel.length > 0
    const canExplain = session.engine !== 'mssql'
    const items: ContextMenuEntry[] = [
      {
        label: hasSel ? t('sql.ctx.runSelection') : t('sql.ctx.run'),
        icon: <Play className="h-3.5 w-3.5" />,
        shortcut: 'Ctrl+Enter',
        onClick: () => handleRun(),
      },
      {
        label: t('sql.ctx.explain'),
        icon: <Activity className="h-3.5 w-3.5" />,
        disabled: !canExplain || !sql.trim(),
        onClick: explainQuery,
      },
      { separator: true },
      { label: t('sql.ctx.undo'), icon: <Undo2 className="h-3.5 w-3.5" />, shortcut: 'Ctrl+Z', onClick: doUndo },
      { label: t('sql.ctx.redo'), icon: <Redo2 className="h-3.5 w-3.5" />, shortcut: 'Ctrl+Y', onClick: doRedo },
      { separator: true },
      { label: t('sql.ctx.cut'), icon: <Scissors className="h-3.5 w-3.5" />, shortcut: 'Ctrl+X', disabled: !hasSel, onClick: doCut },
      { label: t('sql.ctx.copy'), icon: <Copy className="h-3.5 w-3.5" />, shortcut: 'Ctrl+C', disabled: !sql, onClick: doCopy },
      { label: t('sql.ctx.paste'), icon: <ClipboardPaste className="h-3.5 w-3.5" />, shortcut: 'Ctrl+V', onClick: doPaste },
      { label: t('sql.ctx.selectAll'), icon: <Table2 className="h-3.5 w-3.5" />, shortcut: 'Ctrl+A', disabled: !sql, onClick: doSelectAll },
      { separator: true },
      {
        label: t('sql.ctx.format'),
        icon: <Wand2 className="h-3.5 w-3.5" />,
        shortcut: 'Ctrl+Shift+F',
        disabled: !sql.trim(),
        onClick: handleFormat,
      },
      {
        label: t('sql.ctx.toggleComment'),
        icon: <Hash className="h-3.5 w-3.5" />,
        shortcut: 'Ctrl+/',
        disabled: !sql,
        onClick: toggleComment,
      },
      {
        label: t('sql.ctx.upper'),
        icon: <CaseUpper className="h-3.5 w-3.5" />,
        shortcut: 'Ctrl+Shift+U',
        disabled: !hasSel,
        onClick: () => transformSelection((s) => s.toUpperCase()),
      },
      {
        label: t('sql.ctx.lower'),
        icon: <CaseLower className="h-3.5 w-3.5" />,
        disabled: !hasSel,
        onClick: () => transformSelection((s) => s.toLowerCase()),
      },
      {
        label: t('sql.ctx.duplicateLine'),
        icon: <Copy className="h-3.5 w-3.5" />,
        shortcut: 'Ctrl+Shift+D',
        disabled: !sql,
        onClick: duplicateLine,
      },
      { separator: true },
      { label: t('sql.ctx.insertSelect'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('select')) },
      { label: t('sql.ctx.insertInsert'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('insert')) },
      { label: t('sql.ctx.insertUpdate'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('update')) },
      { label: t('sql.ctx.insertDelete'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('delete')) },
      { label: t('sql.ctx.insertJoin'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('join')) },
      { label: t('sql.ctx.insertCte'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(genericSnippet('cte')) },
      { separator: true },
    ]
    if (fixableCount > 0) {
      items.push({
        label: t('sql.ctx.fixAll', { count: fixableCount }),
        icon: <Wrench className="h-3.5 w-3.5" />,
        onClick: handleApplyAllFixes,
      })
    }
    items.push(
      { label: t('sql.ctx.completion'), icon: <Sparkles className="h-3.5 w-3.5" />, shortcut: 'Ctrl+Space', onClick: () => {
          const pos = textareaRef.current?.selectionStart ?? sql.length
          updateCompletions(sql, pos, true)
        } },
      { label: t('sql.ctx.copyOneLine'), icon: <Copy className="h-3.5 w-3.5" />, disabled: !sql.trim(), onClick: () => copyText(sql.replace(/\s+/g, ' ').trim()) },
      { label: t('sql.ctx.exportFile'), icon: <FileDown className="h-3.5 w-3.5" />, disabled: !sql.trim(), onClick: exportSqlFile },
      {
        label: t('sql.ctx.clear'),
        icon: <Eraser className="h-3.5 w-3.5" />,
        danger: true,
        disabled: !sql,
        onClick: () => {
          onSqlChange('', true)
          setResult(null)
        },
      },
    )
    onContextMenu({ x: e.clientX, y: e.clientY, title: `SQL • ${getEngineMeta(session.engine).shortLabel}`, items })
  }

  const openDiagnosticContextMenu = (e: React.MouseEvent, d: SqlDiagnostic) => {
    e.preventDefault()
    e.stopPropagation()
    const items: ContextMenuEntry[] = [
      { label: t('sql.diag.goto'), icon: <Search className="h-3.5 w-3.5" />, onClick: () => jumpToDiagnostic(d) },
    ]
    if (d.fix) {
      items.push({ label: d.fix.label, icon: <Wrench className="h-3.5 w-3.5" />, onClick: () => handleApplyFix(d, false) })
      if (d.fromRuntime) {
        items.push({ label: t('sql.diag.fixRun'), icon: <Play className="h-3.5 w-3.5" />, onClick: () => handleApplyFix(d, true) })
      }
    }
    items.push(
      { separator: true },
      { label: t('sql.diag.copyMessage'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(`${d.title}\n${d.message}`) },
    )
    onContextMenu({ x: e.clientX, y: e.clientY, title: d.code, items })
  }

  const openTableContextMenu = async (e: React.MouseEvent, tbl: TableInfo) => {
    e.preventDefault()
    e.stopPropagation()
    const tKey = `${tbl.schema}.${tbl.name}`
    let cols = columnsByTable[tKey]
    const { clientX: x, clientY: y } = e
    const build = (columns: ColumnInfo[]) => {
      const snip = (kind: 'select' | 'insert' | 'update' | 'delete') =>
        buildTableSnippet(session.engine, tbl, columns, kind, lang)
      const items: ContextMenuEntry[] = [
        { label: t('sql.schema.insertName'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(qualifyTableForEngine(session.engine, tbl)) },
        { label: t('sql.schema.insertColumns'), icon: <Columns3 className="h-3.5 w-3.5" />, disabled: columns.length === 0, onClick: () => insertAtCursor(columns.map((c) => quoteIdentForEngine(session.engine, c.name)).join(', ')) },
        { separator: true },
        { label: t('sql.schema.selectTpl'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => onSqlChange(snip('select'), true) },
        { label: t('sql.schema.insertTpl'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => onSqlChange(snip('insert'), true) },
        { label: t('sql.schema.updateTpl'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => onSqlChange(snip('update'), true) },
        { label: t('sql.schema.deleteTpl'), icon: <FileInput className="h-3.5 w-3.5" />, danger: true, onClick: () => onSqlChange(snip('delete'), true) },
        { separator: true },
        { label: t('sql.schema.runSelect'), icon: <Play className="h-3.5 w-3.5" />, onClick: () => { const s = snip('select'); onSqlChange(s, true); handleRun(s) } },
        { label: t('sql.schema.copyName'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(tbl.name) },
      ]
      onContextMenu({ x, y, title: tbl.name, items })
    }
    if (!cols) {
      try {
        const st = await api.getTableStructure(tbl.schema, tbl.name)
        cols = st.columns
        setColumnsByTable((prev) => ({ ...prev, [tKey]: st.columns, [tbl.name]: st.columns }))
      } catch {
        cols = []
      }
    }
    build(cols || [])
  }

  const openColumnContextMenu = (e: React.MouseEvent, tbl: TableInfo, c: ColumnInfo) => {
    e.preventDefault()
    e.stopPropagation()
    const q = quoteIdentForEngine(session.engine, c.name)
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${tbl.name}.${c.name}`,
      items: [
        { label: t('sql.schema.insertColumn'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(q) },
        { label: t('sql.schema.insertQualified'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(`${quoteIdentForEngine(session.engine, tbl.name)}.${q}`) },
        { separator: true },
        { label: t('sql.schema.copyName'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(c.name) },
        { label: t('sql.schema.copyType'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(c.data_type) },
      ],
    })
  }

  const handleCopyJson = (columns: string[], rows: (string | null)[][]) => {
    const objects = rows.map((row) => {
      const obj: Record<string, string | null> = {}
      columns.forEach((c, i) => {
        obj[c] = row[i]
      })
      return obj
    })
    navigator.clipboard.writeText(JSON.stringify(objects, null, 2))
    onToast(t('common.copied'), t('sql.resultCopiedJson'), 'success')
  }

  const handleDownloadCsv = (columns: string[], rows: (string | null)[][]) => {
    const escape = (v: string | null) => {
      if (v === null) return ''
      if (v.includes(',') || v.includes('"') || v.includes('\n')) {
        return `"${v.replace(/"/g, '""')}"`
      }
      return v
    }
    const csv = [columns.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n')
    downloadTextFile(isEn ? 'filli-query-result.csv' : 'filli-sorgu-sonucu.csv', csv, 'text/csv;charset=utf-8')
  }

  const openHistoryContextMenu = (e: React.MouseEvent, item: QueryHistoryItem) => {
    e.preventDefault()
    e.stopPropagation()
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: t('sql.history.ctxTitle', { db: item.database }),
      items: [
        { label: t('sql.history.load'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => onSqlChange(item.sql, true) },
        {
          label: t('sql.history.runNow'),
          icon: <Play className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+Enter',
          onClick: () => {
            onSqlChange(item.sql, true)
            handleRun(item.sql)
          },
        },
        { label: t('sql.history.copy'), icon: <Copy className="h-3.5 w-3.5" />, shortcut: 'Ctrl+C', onClick: () => copyText(item.sql, t('sql.history.copied')) },
      ],
    })
  }

  const filteredTables = useMemo(() => {
    const q = schemaSearch.trim().toLowerCase()
    if (!q) return tables
    return tables.filter((tbl) => tbl.name.toLowerCase().includes(q) || tbl.schema.toLowerCase().includes(q))
  }, [tables, schemaSearch])

  if (!session.connected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-3">
        <Terminal className="h-10 w-10 text-muted-foreground" />
        <h3 className="font-semibold">{t('sql.connectFirst')}</h3>
        <Button onClick={onGoToConnections}>{t('sql.goToConnections')}</Button>
      </div>
    )
  }

  const meta = getEngineMeta(session.engine)

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex min-h-[3.5rem] items-center px-4 py-1.5 border-b shrink-0 gap-2 flex-wrap">
        <Terminal className="h-5 w-5 text-primary shrink-0" />
        <h2 className="font-semibold">{t('sql.title')}</h2>
        <Badge variant="outline" style={{ borderColor: meta.badgeColor }}>
          {meta.shortLabel}
        </Badge>
        <Badge variant="secondary" className="font-mono-code text-xs max-w-[160px] truncate">
          {session.database}
        </Badge>
        <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-muted-foreground" title={t('sql.draftHint')}>
          <Save className="h-3 w-3 text-emerald-500" />
          {draftSaved ? t('sql.draftSaved') : t('sql.draftSaving')}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            variant={errorCount > 0 ? 'destructive' : warningCount > 0 ? 'outline' : 'ghost'}
            size="sm"
            className={`h-8 text-xs ${warningCount > 0 && errorCount === 0 ? 'border-amber-500/50 text-amber-500 hover:bg-amber-500/10' : ''}`}
            onClick={() => setShowDiagnostics((v) => !v)}
            title={t('sql.debugToggle')}
          >
            <Bug className="h-3.5 w-3.5 mr-1.5" />
            {errorCount > 0
              ? warningCount > 0
                ? t('sql.errorsAndWarnings', { errors: errorCount, warnings: warningCount })
                : t('sql.errorsCount', { count: errorCount })
              : warningCount > 0
                ? t('sql.warningsCount', { count: warningCount })
                : t('sql.noErrors')}
          </Button>

          {fixableCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="h-8 text-xs bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40 hover:bg-amber-500/25"
              onClick={handleApplyAllFixes}
              title={t('sql.fixAllHint')}
            >
              <Wrench className="h-3.5 w-3.5 mr-1.5" />
              {t('sql.fixAll', { count: fixableCount })}
            </Button>
          )}

          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={handleFormat} title={t('sql.formatHint')}>
            <Wand2 className="h-3.5 w-3.5 mr-1" />
            {t('sql.format')}
          </Button>

          <Button
            variant={sideTab === 'assistant' ? 'secondary' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => selectSideTab(sideTab === 'assistant' ? 'none' : 'assistant')}
            title={t('sql.assistantHint')}
          >
            <BookOpen className="h-3.5 w-3.5 mr-1.5" />
            {t('sql.assistant')}
          </Button>

          <Button
            variant={sideTab === 'history' ? 'secondary' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => selectSideTab(sideTab === 'history' ? 'none' : 'history')}
          >
            <Clock className="h-3.5 w-3.5 mr-1.5" />
            {t('sql.history.title', { count: history.length })}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => selectSideTab(sideTab === 'none' ? lastOpenSideTab : 'none')}
            title={sideTab === 'none' ? t('sql.side.showPanel') : t('sql.side.hidePanel')}
          >
            {sideTab === 'none' ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </Button>

          <Button size="sm" className="h-8" onClick={() => handleRun()} disabled={running}>
            {running ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1.5" />}
            {hasSelection ? t('sql.runSelection') : t('sql.run')}
          </Button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          {/* Templates strip */}
          <div className="flex items-center gap-1.5 px-4 py-1.5 border-b bg-muted/20 overflow-x-auto shrink-0">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-1" />
            <span className="text-[11px] text-muted-foreground shrink-0">{t('sql.templates', { engine: meta.shortLabel })}</span>
            {templates.map((tpl) => (
              <Button
                key={tpl.label}
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs shrink-0"
                onClick={() => {
                  onSqlChange(tpl.sql, true)
                  setResult(null)
                }}
              >
                {tpl.label}
              </Button>
            ))}
            <div className="ml-auto flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                onClick={() => {
                  const pos = textareaRef.current?.selectionStart ?? sql.length
                  updateCompletions(sql, pos, true)
                  textareaRef.current?.focus()
                }}
                title={t('sql.completionHint')}
              >
                {t('sql.completion')}
              </Button>
              {sql.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    onSqlChange('', true)
                    setResult(null)
                    setCompletionOpen(false)
                    textareaRef.current?.focus()
                  }}
                  title={t('sql.clearHint')}
                >
                  <Eraser className="h-3 w-3 mr-1" />
                  {t('sql.clear')}
                </Button>
              )}
            </div>
          </div>

          {/* Editor with syntax highlighting overlay */}
          <div className="border-b shrink-0 bg-card/50 relative">
            <div className="flex relative min-h-[175px] max-h-[300px]">
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-12 shrink-0 select-none overflow-hidden border-r bg-muted/30 py-2.5 text-right font-mono-code text-[11px] leading-5 text-muted-foreground/70"
              >
                {Array.from({ length: lineCount }, (_, idx) => {
                  const ln = idx + 1
                  const sev = lineDiagnosticsMap.get(ln)
                  return (
                    <div
                      key={ln}
                      className={`px-2 flex items-center justify-end gap-1 ${
                        sev === 'error'
                          ? 'bg-destructive/15 text-destructive font-semibold'
                          : sev === 'warning'
                            ? 'bg-amber-500/15 text-amber-500 font-semibold'
                            : ''
                      }`}
                    >
                      {sev === 'error' && <span className="h-1.5 w-1.5 rounded-full bg-destructive shrink-0" />}
                      {sev === 'warning' && <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />}
                      <span>{ln}</span>
                    </div>
                  )
                })}
              </div>

              <div className="relative flex-1 min-w-0">
                {highlightEnabled && (
                  <pre
                    ref={preRef}
                    aria-hidden="true"
                    className="absolute inset-0 m-0 overflow-hidden whitespace-pre px-3 py-2.5 pr-5 pb-5 font-mono-code text-xs leading-5 pointer-events-none"
                    style={{ tabSize: 2 }}
                  >
                    {segments.map((seg, i) => (
                      <span
                        key={i}
                        className={`sql-tok-${seg.cat}${seg.underline ? ` sql-squiggle-${seg.underline}` : ''}`}
                      >
                        {seg.text}
                      </span>
                    ))}
                    {'\n'}
                  </pre>
                )}
                <textarea
                  ref={textareaRef}
                  value={sql}
                  wrap="off"
                  onChange={(e) => {
                    const val = e.target.value
                    const pos = e.target.selectionStart
                    onSqlChange(val)
                    setCursorPos(pos)
                    setHasSelection(e.target.selectionStart !== e.target.selectionEnd)
                    updateCompletions(val, pos, false)
                  }}
                  onScroll={(e) => {
                    const el = e.currentTarget
                    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop
                    if (preRef.current) {
                      preRef.current.scrollTop = el.scrollTop
                      preRef.current.scrollLeft = el.scrollLeft
                    }
                    if (completionOpen) {
                      positionCompletionAt(el.value, el.selectionStart)
                    }
                  }}
                  onSelect={(e) => {
                    const pos = e.currentTarget.selectionStart
                    setCursorPos(pos)
                    setHasSelection(pos !== e.currentTarget.selectionEnd)
                    if (completionOpen) {
                      positionCompletionAt(e.currentTarget.value, pos)
                    }
                  }}
                  onContextMenu={openEditorContextMenu}
                  onBlur={() => {
                    onSqlChange(sql, true)
                    setTimeout(() => setCompletionOpen(false), 180)
                  }}
                  onKeyDown={(e) => {
                    if (completionOpen && completions.length > 0) {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault()
                        setCompletionIdx((i) => (i + 1) % completions.length)
                        return
                      }
                      if (e.key === 'ArrowUp') {
                        e.preventDefault()
                        setCompletionIdx((i) => (i - 1 + completions.length) % completions.length)
                        return
                      }
                      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.metaKey)) {
                        e.preventDefault()
                        applyCompletion(completions[completionIdx])
                        return
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        setCompletionOpen(false)
                        return
                      }
                    }

                    if (e.ctrlKey && e.code === 'Space') {
                      e.preventDefault()
                      updateCompletions(sql, e.currentTarget.selectionStart, true)
                      return
                    }
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault()
                      handleRun()
                      return
                    }
                    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
                      e.preventDefault()
                      handleFormat()
                      return
                    }
                    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
                      e.preventDefault()
                      e.stopPropagation()
                      toggleComment()
                      return
                    }
                    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'u') {
                      e.preventDefault()
                      transformSelection((s) => s.toUpperCase())
                      return
                    }
                    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
                      e.preventDefault()
                      duplicateLine()
                      return
                    }
                    if (e.key === 'Tab' && !completionOpen) {
                      e.preventDefault()
                      insertAtCursor('  ')
                    }
                  }}
                  placeholder={t('sql.placeholder', { engine: meta.label })}
                  className={`block w-full min-h-[175px] max-h-[300px] px-3 py-2.5 pr-5 font-mono-code text-xs leading-5 focus:outline-none resize-y whitespace-pre overflow-auto ${
                    highlightEnabled ? 'sql-editor-textarea relative z-10' : 'sql-editor-plain bg-transparent'
                  }`}
                  style={{ tabSize: 2 }}
                  spellCheck={false}
                />
              </div>

              {completionOpen && completions.length > 0 && (
                <div
                  style={{ left: completionPos.left, top: completionPos.top }}
                  className="fixed z-[90] w-[390px] max-w-[calc(100vw-24px)] rounded-xl border bg-popover text-popover-foreground shadow-2xl overflow-hidden"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-b bg-muted/40 text-[10px] text-muted-foreground">
                    <span>{t('sql.completionTitle', { engine: meta.shortLabel })}</span>
                    <span>{t('sql.completionKeys')}</span>
                  </div>
                  <div ref={completionListRef} className="max-h-56 overflow-y-auto py-1">
                    {completions.map((item, idx) => {
                      const active = idx === completionIdx
                      const km = KIND_KEYS[item.kind]
                      return (
                        <button
                          key={`${item.kind}-${item.label}-${idx}`}
                          type="button"
                          onMouseEnter={() => setCompletionIdx(idx)}
                          onClick={() => applyCompletion(item)}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 text-xs transition-colors ${
                            active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                          }`}
                        >
                          <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border shrink-0 font-mono-code ${km.cls}`}>
                            {t(km.key)}
                          </span>
                          <span className="font-mono-code font-medium truncate">{item.label}</span>
                          <span className="ml-auto text-[10px] text-muted-foreground truncate max-w-[160px]">{item.detail}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-3 py-1 border-t bg-muted/20 text-[10px] text-muted-foreground font-mono-code">
              <div className="flex items-center gap-3">
                <span>{t('sql.status.lineCol', { line: caretLineCol.line, col: caretLineCol.col })}</span>
                <span>{t('sql.status.chars', { count: sql.length })}</span>
                {hasSelection && <span className="text-primary font-semibold">{t('sql.status.selection')}</span>}
                {syntaxHighlight && sql.length > MAX_HIGHLIGHT_CHARS && (
                  <span className="text-amber-500">{t('sql.status.highlightOff')}</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline">{t('sql.status.rightClick')}</span>
                <span className="hidden md:inline">Ctrl+Space</span>
                <span>Ctrl+Enter</span>
              </div>
            </div>
          </div>

          {/* Debugger panel */}
          {showDiagnostics && diagnostics.length > 0 && (
            <div className="border-b bg-muted/15 max-h-44 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between px-3 py-1.5 border-b bg-muted/30 sticky top-0 z-10">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Bug className="h-3.5 w-3.5 text-primary" />
                  <span>{t('sql.diag.title', { engine: meta.label, count: diagnostics.length })}</span>
                </div>
                {fixableCount > 0 && (
                  <Button size="sm" variant="secondary" className="h-6 px-2 text-[11px]" onClick={handleApplyAllFixes}>
                    <Wrench className="h-3 w-3 mr-1" />
                    {t('sql.diag.fixAll', { count: fixableCount })}
                  </Button>
                )}
              </div>
              <div className="divide-y">
                {diagnostics.map((d) => (
                  <div
                    key={d.id}
                    onContextMenu={(e) => openDiagnosticContextMenu(e, d)}
                    className="px-3 py-2 flex items-start gap-2.5 text-xs hover:bg-accent/30 transition-colors"
                  >
                    {d.severity === 'error' ? (
                      <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <button type="button" onClick={() => jumpToDiagnostic(d)} className="text-left min-w-0 flex-1" title={t('sql.diag.goto')}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{d.title}</span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono-code">
                          {t('sql.diag.lineCol', { line: d.line, col: d.col })}
                        </Badge>
                        {d.fromRuntime && (
                          <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                            {t('sql.diag.serverError')}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{d.message}</p>
                    </button>
                    {d.fix && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[11px] border-primary/40 hover:bg-primary/10" onClick={() => handleApplyFix(d, false)}>
                          <Wrench className="h-3 w-3 mr-1" />
                          {t('sql.diag.fix')}
                        </Button>
                        {d.fromRuntime && (
                          <Button size="sm" variant="default" className="h-6 px-2 text-[11px]" onClick={() => handleApplyFix(d, true)}>
                            <Play className="h-3 w-3 mr-1" />
                            {t('sql.diag.fixRun')}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Results */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {!result ? (
              <div className="flex-1 flex flex-col items-center justify-center text-sm text-muted-foreground gap-1.5 p-4 text-center">
                <p>{t('sql.result.empty', { engine: meta.label })}</p>
                <p className="text-xs opacity-75">{t('sql.result.emptyTip')}</p>
              </div>
            ) : !result.ok ? (
              <div className="p-4 overflow-y-auto">
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3">
                  <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-sm text-destructive">{t('sql.result.errorTitle', { ms: result.execution_ms })}</h4>
                    <pre className="text-xs font-mono-code mt-1 whitespace-pre-wrap break-words text-foreground">{result.error}</pre>
                    {diagnostics.some((d) => d.fix) && (
                      <div className="mt-3 flex items-center gap-2 flex-wrap">
                        {diagnostics
                          .filter((d) => d.fix)
                          .slice(0, 2)
                          .map((d) => (
                            <Button key={d.id} size="sm" variant="default" className="h-7 text-xs" onClick={() => handleApplyFix(d, true)}>
                              <Wrench className="h-3.5 w-3.5 mr-1.5" />
                              {t('sql.result.fixAndRun', { fix: d.fix!.label })}
                            </Button>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <ScrollArea className="flex-1 p-3">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>{t('sql.result.success', { count: result.results.length, ms: result.execution_ms })}</span>
                  </div>

                  {result.results.map((stmt, idx) => (
                    <div key={idx} className="rounded-lg border overflow-hidden bg-card">
                      <div className="flex items-center justify-between px-3 py-2 bg-muted/40 border-b text-xs">
                        <div className="flex items-center gap-2">
                          <Badge variant={stmt.kind === 'rows' ? 'secondary' : 'success'} className="text-[10px]">
                            {stmt.kind === 'rows' ? t('sql.result.kindRows') : t('sql.result.kindCommand')}
                          </Badge>
                          <span className="font-medium">{stmt.command_tag}</span>
                          {stmt.truncated && (
                            <Badge variant="warning" className="text-[10px]">
                              {t('sql.result.truncated', { count: stmt.rows.length })}
                            </Badge>
                          )}
                        </div>
                        {stmt.kind === 'rows' && stmt.columns.length > 0 && (
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleCopyJson(stmt.columns, stmt.rows)}>
                              <Copy className="h-3 w-3 mr-1" />
                              JSON
                            </Button>
                            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleDownloadCsv(stmt.columns, stmt.rows)}>
                              <Download className="h-3 w-3 mr-1" />
                              CSV
                            </Button>
                          </div>
                        )}
                      </div>
                      {stmt.kind === 'rows' && stmt.columns.length > 0 && (
                        <div className="overflow-auto max-h-[420px]">
                          <table className="w-full text-xs border-collapse">
                            <thead className="bg-muted/60 sticky top-0 z-10">
                              <tr>
                                <th className="px-2 py-1.5 text-left font-mono-code text-[10px] text-muted-foreground border-b border-r w-10">#</th>
                                {stmt.columns.map((col, ci) => (
                                  <th
                                    key={ci}
                                    onContextMenu={(e) => {
                                      e.preventDefault()
                                      onContextMenu({
                                        x: e.clientX,
                                        y: e.clientY,
                                        title: col,
                                        items: [
                                          { label: t('sql.result.copyColumnName'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(col) },
                                          {
                                            label: t('sql.result.copyColumnValues'),
                                            icon: <Copy className="h-3.5 w-3.5" />,
                                            onClick: () => copyText(stmt.rows.map((r) => r[ci] ?? '').join('\n')),
                                          },
                                          { label: t('sql.result.insertColumn'), icon: <FileInput className="h-3.5 w-3.5" />, onClick: () => insertAtCursor(quoteIdentForEngine(session.engine, col)) },
                                        ],
                                      })
                                    }}
                                    className="px-3 py-1.5 text-left font-semibold font-mono-code border-b border-r whitespace-nowrap"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {stmt.rows.map((row, ri) => (
                                <tr key={ri} className="hover:bg-accent/40 border-b last:border-b-0">
                                  <td className="px-2 py-1 text-[10px] text-muted-foreground font-mono-code border-r bg-muted/20">{ri + 1}</td>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={ci}
                                      onContextMenu={(e) => {
                                        e.preventDefault()
                                        const rowObj: Record<string, string | null> = {}
                                        stmt.columns.forEach((c, i) => {
                                          rowObj[c] = row[i]
                                        })
                                        onContextMenu({
                                          x: e.clientX,
                                          y: e.clientY,
                                          title: stmt.columns[ci],
                                          items: [
                                            { label: t('sql.result.copyCell'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(cell ?? '', t('sql.result.cellCopied')) },
                                            { label: t('sql.result.copyRowJson'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(JSON.stringify(rowObj, null, 2)) },
                                            { label: t('sql.result.copyRowCsv'), icon: <Copy className="h-3.5 w-3.5" />, onClick: () => copyText(row.map((v) => (v ?? '')).join(',')) },
                                            { separator: true },
                                            {
                                              label: t('sql.result.filterByValue'),
                                              icon: <FileInput className="h-3.5 w-3.5" />,
                                              disabled: cell === null,
                                              onClick: () => insertAtCursor(`${quoteIdentForEngine(session.engine, stmt.columns[ci])} = '${(cell ?? '').replace(/'/g, "''")}'`),
                                            },
                                          ],
                                        })
                                      }}
                                      className="px-3 py-1.5 border-r font-mono-code max-w-[320px] truncate"
                                      title={cell ?? 'NULL'}
                                    >
                                      {cell === null ? <span className="italic text-muted-foreground/70">NULL</span> : cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>

        {/* Right side panel (collapsible + draggable resize handle + overflow-free) */}
        {sideTab !== 'none' && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={startResizeSide}
              onDoubleClick={() => {
                setSideWidth(DEFAULT_SIDE_WIDTH)
                try {
                  localStorage.setItem('filli_sql_side_width', String(DEFAULT_SIDE_WIDTH))
                } catch {
                  // ignore
                }
              }}
              title={t('sql.side.resizeHint')}
              className={`w-1.5 shrink-0 cursor-col-resize border-l transition-colors relative group ${
                resizingSide ? 'bg-primary/50' : 'bg-transparent hover:bg-primary/35'
              }`}
            >
              <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-transparent group-hover:bg-primary/60" />
            </div>
            <div
              style={{ width: sideWidth }}
              className="bg-muted/10 flex flex-col shrink-0 min-w-0 max-w-full overflow-hidden"
            >
              <div className="flex items-center border-b px-2 py-1.5 gap-1 shrink-0 min-w-0">
                <Button
                  variant={sideTab === 'assistant' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 text-xs flex-1 min-w-0 px-2"
                  onClick={() => selectSideTab('assistant')}
                >
                  <BookOpen className="h-3.5 w-3.5 mr-1 shrink-0" />
                  <span className="truncate">{t('sql.side.schemaHelp')}</span>
                </Button>
                <Button
                  variant={sideTab === 'history' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 text-xs flex-1 min-w-0 px-2"
                  onClick={() => selectSideTab('history')}
                >
                  <Clock className="h-3.5 w-3.5 mr-1 shrink-0" />
                  <span className="truncate">{t('sql.history.title', { count: history.length })}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() => selectSideTab('none')}
                  title={t('sql.side.hidePanel')}
                >
                  <PanelRightClose className="h-3.5 w-3.5" />
                </Button>
              </div>

              {sideTab === 'assistant' ? (
                <div className="flex-1 overflow-y-auto overflow-x-hidden min-w-0">
                  <div className="p-2.5 space-y-3 min-w-0">
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1 min-w-0 truncate">
                          <Table2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t('sql.side.tablesColumns', { count: tables.length })}</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">{t('sql.side.clickToInsert')}</span>
                      </div>
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2 top-2" />
                        <Input
                          value={schemaSearch}
                          onChange={(e) => setSchemaSearch(e.target.value)}
                          placeholder={t('sql.side.searchTable')}
                          className="h-7 pl-7 text-xs w-full"
                        />
                      </div>
                      {filteredTables.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground text-center py-2">{t('sql.side.noMatch')}</p>
                      ) : (
                        <div className="space-y-1 max-h-64 overflow-y-auto overflow-x-hidden pr-0.5">
                          {filteredTables.slice(0, 40).map((tbl) => {
                            const tKey = `${tbl.schema}.${tbl.name}`
                            const expanded = !!expandedTables[tKey]
                            const cols = columnsByTable[tKey] || []
                            const isLoading = !!loadingTables[tKey]
                            return (
                              <div
                                key={tKey}
                                className="rounded-lg border bg-card/80 overflow-hidden min-w-0"
                                onContextMenu={(e) => openTableContextMenu(e, tbl)}
                              >
                                <div className="flex items-center gap-1 px-1.5 py-1 hover:bg-accent/50 min-w-0">
                                  <button
                                    type="button"
                                    className="p-0.5 text-muted-foreground hover:text-foreground shrink-0"
                                    onClick={() => {
                                      const next = !expanded
                                      setExpandedTables((prev) => ({ ...prev, [tKey]: next }))
                                      if (next && !columnsByTable[tKey]) fetchColumnsForTable(tbl)
                                    }}
                                    title={t('sql.side.showColumns')}
                                  >
                                    {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    className="flex-1 min-w-0 text-left font-mono-code text-[11px] font-medium truncate hover:text-primary"
                                    onClick={() => insertAtCursor(qualifyTableForEngine(session.engine, tbl))}
                                    title={`${tbl.name} — ${t('sql.side.insertTableName')}`}
                                  >
                                    {tbl.name}
                                  </button>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    {(['select', 'insert', 'update'] as const).map((kind) => (
                                      <button
                                        key={kind}
                                        type="button"
                                        onClick={async () => {
                                          let loadedCols = columnsByTable[tKey]
                                          if (!loadedCols) {
                                            try {
                                              const st = await api.getTableStructure(tbl.schema, tbl.name)
                                              loadedCols = st.columns
                                              setColumnsByTable((prev) => ({ ...prev, [tKey]: st.columns, [tbl.name]: st.columns }))
                                            } catch {
                                              loadedCols = []
                                            }
                                          }
                                          onSqlChange(buildTableSnippet(session.engine, tbl, loadedCols || [], kind, lang), true)
                                        }}
                                        className="text-[9px] font-mono-code px-1 py-0.5 rounded bg-muted hover:bg-primary hover:text-primary-foreground uppercase"
                                        title={t('sql.side.buildQuery', { table: tbl.name, kind: kind.toUpperCase() })}
                                      >
                                        {kind.slice(0, 3)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                {expanded && (
                                  <div className="border-t bg-muted/20 px-2 py-1 space-y-0.5 min-w-0">
                                    {isLoading ? (
                                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground py-1">
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                        {t('sql.side.loadingColumns')}
                                      </div>
                                    ) : cols.length === 0 ? (
                                      <p className="text-[10px] text-muted-foreground py-0.5">{t('sql.side.noColumnInfo')}</p>
                                    ) : (
                                      cols.map((c) => (
                                        <button
                                          key={c.name}
                                          type="button"
                                          onClick={() => insertAtCursor(quoteIdentForEngine(session.engine, c.name))}
                                          onContextMenu={(e) => openColumnContextMenu(e, tbl, c)}
                                          className="w-full min-w-0 flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-accent text-left text-[11px]"
                                          title={t('sql.side.insertColumnTitle', { name: c.name, type: c.data_type })}
                                        >
                                          {c.is_primary_key ? (
                                            <KeyRound className="h-3 w-3 text-amber-500 shrink-0" />
                                          ) : (
                                            <Columns3 className="h-3 w-3 text-muted-foreground shrink-0" />
                                          )}
                                          <span className="font-mono-code truncate min-w-0 flex-1">{c.name}</span>
                                          <span className="text-[10px] text-muted-foreground font-mono-code truncate max-w-[85px] shrink-0">
                                            {c.data_type}
                                          </span>
                                        </button>
                                      ))
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border bg-card p-2.5 space-y-2 text-[11px] min-w-0 overflow-hidden">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="font-semibold truncate">{t('sql.side.guideTitle', { engine: dialectRef.label })}</span>
                      </div>
                      <div className="space-y-1.5 text-[10px] min-w-0">
                        {[
                          [t('sql.side.guide.quote'), dialectRef.identQuote],
                          [t('sql.side.guide.paging'), dialectRef.pagination],
                          [t('sql.side.guide.autoId'), dialectRef.autoIncrement],
                          [t('sql.side.guide.now'), dialectRef.currentTime],
                          [t('sql.side.guide.nullAlt'), dialectRef.nullCoalesce],
                        ].map(([k, v]) => (
                          <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 min-w-0">
                            <span className="text-muted-foreground shrink-0">{k}</span>
                            <code className="font-mono-code text-[10px] text-foreground break-words text-right min-w-0">
                              {v}
                            </code>
                          </div>
                        ))}
                      </div>
                      <ul className="space-y-1 pt-1.5 border-t text-[10px] text-muted-foreground list-disc pl-3.5 break-words">
                        {dialectRef.tips.map((tip, idx) => (
                          <li key={idx} className="break-words">{tip}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-3 py-1.5 border-b shrink-0">
                    <span className="text-[11px] font-medium text-muted-foreground truncate">{t('sql.history.heading')}</span>
                    {history.length > 0 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 shrink-0"
                        title={t('sql.history.clear')}
                        onClick={async () => {
                          await api.clearHistory()
                          await onRefreshHistory()
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 min-w-0">
                    {history.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-2 text-center">{t('sql.history.empty')}</p>
                    ) : (
                      <div className="space-y-1.5 min-w-0">
                        {history.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onSqlChange(item.sql, true)}
                            onContextMenu={(e) => openHistoryContextMenu(e, item)}
                            onDoubleClick={() => {
                              onSqlChange(item.sql, true)
                              handleRun(item.sql)
                            }}
                            className="w-full text-left rounded-lg border bg-card p-2 hover:bg-accent/50 transition-colors min-w-0 overflow-hidden"
                          >
                            <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
                              <span className="text-[10px] font-mono-code text-muted-foreground truncate">
                                {getEngineMeta(item.engine).shortLabel} • {item.database}
                              </span>
                              <span className={`text-[10px] font-medium shrink-0 ${item.ok ? 'text-emerald-500' : 'text-destructive'}`}>
                                {item.ok ? `${item.execution_ms}ms` : t('sql.history.failed')}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono-code line-clamp-2 break-all text-foreground">{item.sql}</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
