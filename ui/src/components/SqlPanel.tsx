import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  Copy,
  Download,
  Eraser,
  FileInput,
  KeyRound,
  Loader2,
  Play,
  Save,
  Search,
  Sparkles,
  Table2,
  Terminal,
  Trash2,
  Wand2,
  Wrench,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { api, downloadTextFile } from '@/lib/api'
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
import {
  getEngineMeta,
  type ActiveSessionInfo,
  type ColumnInfo,
  type QueryHistoryItem,
  type SqlEngine,
  type SqlExecuteResponse,
  type TableInfo,
} from '@/types'
import type { ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  session: ActiveSessionInfo
  tables: TableInfo[]
  history: QueryHistoryItem[]
  autoLimit: boolean
  sql: string
  draftSaved: boolean
  onSqlChange: (nextSql: string, flushNow?: boolean) => void
  onRefreshHistory: () => Promise<void>
  onSchemaChanged: () => Promise<void>
  onGoToConnections: () => void
  onContextMenu: (state: ContextMenuState) => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

function getTemplatesForEngine(engine: SqlEngine) {
  switch (engine) {
    case 'sqlite':
      return [
        {
          label: 'Tabloları Listele',
          sql: "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY name;",
        },
        {
          label: 'SQLite Sürümü',
          sql: 'SELECT sqlite_version() AS surum;',
        },
        {
          label: 'Örnek Tablo Oluştur',
          sql: 'CREATE TABLE IF NOT EXISTS notlar (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  baslik TEXT NOT NULL,\n  icerik TEXT,\n  olusturma_tarihi DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
        },
      ]
    case 'mysql':
    case 'mariadb':
      return [
        {
          label: 'Tabloları Listele',
          sql: 'SHOW FULL TABLES;',
        },
        {
          label: 'Sunucu Süreçleri',
          sql: 'SHOW PROCESSLIST;',
        },
        {
          label: 'Örnek Tablo Oluştur',
          sql: 'CREATE TABLE IF NOT EXISTS `notlar` (\n  `id` INT AUTO_INCREMENT PRIMARY KEY,\n  `baslik` VARCHAR(255) NOT NULL,\n  `icerik` TEXT,\n  `olusturma_tarihi` DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
        },
      ]
    case 'mssql':
      return [
        {
          label: 'Tabloları Listele',
          sql: 'SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_SCHEMA, TABLE_NAME;',
        },
        {
          label: 'Sunucu Sürümü',
          sql: 'SELECT @@VERSION AS sunucu_surumu, DB_NAME() AS aktif_veritabani;',
        },
        {
          label: 'Örnek Tablo (T-SQL)',
          sql: "IF OBJECT_ID('dbo.notlar', 'U') IS NULL\nCREATE TABLE dbo.notlar (\n  id INT IDENTITY(1,1) PRIMARY KEY,\n  baslik NVARCHAR(255) NOT NULL,\n  icerik NVARCHAR(MAX),\n  olusturma_tarihi DATETIME2 DEFAULT GETDATE()\n);",
        },
      ]
    case 'clickhouse':
      return [
        {
          label: 'Tabloları Listele',
          sql: 'SELECT database, name, engine, total_rows FROM system.tables WHERE database = currentDatabase();',
        },
        {
          label: 'Örnek Analitik Tablo',
          sql: 'CREATE TABLE IF NOT EXISTS olaylar (\n  id UInt64,\n  ad String,\n  zaman DateTime DEFAULT now()\n) ENGINE = MergeTree() ORDER BY id;',
        },
      ]
    default:
      return [
        {
          label: 'Tabloları Listele',
          sql: "SELECT table_schema, table_name, table_type\nFROM information_schema.tables\nWHERE table_schema NOT IN ('pg_catalog', 'information_schema')\nORDER BY table_schema, table_name;",
        },
        {
          label: 'Tablo Boyutları',
          sql: 'SELECT relname AS tablo, pg_size_pretty(pg_total_relation_size(relid)) AS boyut, n_live_tup AS tahmini_satir\nFROM pg_stat_user_tables\nORDER BY pg_total_relation_size(relid) DESC;',
        },
        {
          label: 'Örnek Tablo Oluştur',
          sql: 'CREATE TABLE IF NOT EXISTS public.notlar (\n  id SERIAL PRIMARY KEY,\n  baslik TEXT NOT NULL,\n  icerik TEXT,\n  tamamlandi BOOLEAN DEFAULT FALSE,\n  olusturma_tarihi TIMESTAMPTZ DEFAULT NOW()\n);',
        },
      ]
  }
}

const KIND_META: Record<SqlCompletionItem['kind'], { label: string; cls: string }> = {
  table: { label: 'TABLO', cls: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  column: { label: 'SÜTUN', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  function: { label: 'FONKS', cls: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
  snippet: { label: 'ŞABLON', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  type: { label: 'TİP', cls: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30' },
  keyword: { label: 'SQL', cls: 'bg-muted text-muted-foreground border-border' },
}

export default function SqlPanel({
  session,
  tables,
  history,
  autoLimit,
  sql,
  draftSaved,
  onSqlChange,
  onRefreshHistory,
  onSchemaChanged,
  onGoToConnections,
  onContextMenu,
  onToast,
}: Props) {
  const templates = useMemo(() => getTemplatesForEngine(session.engine), [session.engine])
  const dialectRef = useMemo(() => getDialectReference(session.engine), [session.engine])

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const gutterRef = useRef<HTMLDivElement | null>(null)

  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<SqlExecuteResponse | null>(null)
  const [sideTab, setSideTab] = useState<'none' | 'assistant' | 'history'>('assistant')
  const [showDiagnostics, setShowDiagnostics] = useState(true)

  // Cursor & selection tracking
  const [cursorPos, setCursorPos] = useState(0)
  const [hasSelection, setHasSelection] = useState(false)

  // Live schema column cache for autocomplete & column typo detection
  const [columnsByTable, setColumnsByTable] = useState<Record<string, ColumnInfo[]>>({})
  const [loadingTables, setLoadingTables] = useState<Record<string, boolean>>({})
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({})
  const [schemaSearch, setSchemaSearch] = useState('')

  // Autocomplete popup state
  const [completions, setCompletions] = useState<SqlCompletionItem[]>([])
  const [completionRange, setCompletionRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 })
  const [completionIdx, setCompletionIdx] = useState(0)
  const [completionOpen, setCompletionOpen] = useState(false)

  // Clear cached columns when database or engine changes
  useEffect(() => {
    setColumnsByTable({})
    setExpandedTables({})
    setResult(null)
  }, [session.database, session.engine, session.profile_id])

  const fetchColumnsForTable = useCallback(
    async (t: TableInfo) => {
      const key = `${t.schema}.${t.name}`
      if (columnsByTable[key] || loadingTables[key]) return
      setLoadingTables((prev) => ({ ...prev, [key]: true }))
      try {
        const struct = await api.getTableStructure(t.schema, t.name)
        setColumnsByTable((prev) => ({
          ...prev,
          [key]: struct.columns,
          [t.name]: struct.columns,
        }))
      } catch {
        // ignore background schema fetch error
      } finally {
        setLoadingTables((prev) => ({ ...prev, [key]: false }))
      }
    },
    [columnsByTable, loadingTables],
  )

  // Auto-prefetch columns for any tables mentioned in the user's SQL query
  useEffect(() => {
    if (!session.connected || tables.length === 0 || !sql.trim()) return
    const { referenced } = extractTableAliases(sql, session.engine, tables)
    for (const t of referenced.slice(0, 6)) {
      const key = `${t.schema}.${t.name}`
      if (!columnsByTable[key] && !loadingTables[key]) {
        fetchColumnsForTable(t)
      }
    }
  }, [sql, session.connected, session.engine, tables, columnsByTable, loadingTables, fetchColumnsForTable])

  const schemaCtx = useMemo(
    () => ({ tables, columnsByTable }),
    [tables, columnsByTable],
  )

  const runtimeError = result && !result.ok ? result.error : null

  const diagnostics = useMemo(
    () => analyzeSql(sql, session.engine, schemaCtx, runtimeError),
    [sql, session.engine, schemaCtx, runtimeError],
  )

  const errorCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'error').length,
    [diagnostics],
  )
  const warningCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'warning').length,
    [diagnostics],
  )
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

  const lineCount = useMemo(() => Math.max(8, sql.split('\n').length), [sql])
  const caretLineCol = useMemo(() => getLineColAt(sql, cursorPos), [sql, cursorPos])

  const updateCompletions = useCallback(
    (nextSql: string, nextCursor: number, force = false) => {
      const res = getSqlCompletions(nextSql, nextCursor, session.engine, schemaCtx, force)
      if (res.items.length > 0) {
        setCompletions(res.items)
        setCompletionRange({ start: res.replaceStart, end: res.replaceEnd })
        setCompletionIdx(0)
        setCompletionOpen(true)
      } else {
        setCompletionOpen(false)
      }
    },
    [session.engine, schemaCtx],
  )

  const applyCompletion = useCallback(
    (item: SqlCompletionItem) => {
      const next =
        sql.slice(0, completionRange.start) +
        item.insertText +
        sql.slice(completionRange.end)
      const nextCursor =
        completionRange.start + item.insertText.length - (item.cursorBack || 0)
      onSqlChange(next)
      setCompletionOpen(false)
      setCursorPos(nextCursor)
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (el) {
          el.focus()
          el.setSelectionRange(nextCursor, nextCursor)
        }
      })
    },
    [sql, completionRange, onSqlChange],
  )

  const insertAtCursor = useCallback(
    (snippet: string) => {
      const el = textareaRef.current
      const start = el ? el.selectionStart : sql.length
      const end = el ? el.selectionEnd : sql.length
      const next = sql.slice(0, start) + snippet + sql.slice(end)
      const nextPos = start + snippet.length
      onSqlChange(next)
      setCursorPos(nextPos)
      requestAnimationFrame(() => {
        if (el) {
          el.focus()
          el.setSelectionRange(nextPos, nextPos)
        }
      })
    },
    [sql, onSqlChange],
  )

  const jumpToDiagnostic = (d: SqlDiagnostic) => {
    const el = textareaRef.current
    if (!el) return
    el.focus()
    const start = Math.max(0, Math.min(d.start, sql.length))
    const end = Math.max(start, Math.min(d.end, sql.length))
    el.setSelectionRange(start, end)
    setCursorPos(start)
    // Approximate scroll to line
    const lineHeight = 20
    el.scrollTop = Math.max(0, (d.line - 3) * lineHeight)
  }

  const handleApplyFix = (d: SqlDiagnostic, runAfter = false) => {
    if (!d.fix) return
    const fixed = d.fix.apply(sql)
    if (fixed !== sql) {
      onSqlChange(fixed, true)
      onToast('Düzeltme uygulandı', d.fix.label, 'success')
      if (runAfter) {
        handleRun(fixed)
      }
    }
  }

  const handleApplyAllFixes = () => {
    const res = applyAllSafeFixes(sql, session.engine, schemaCtx, runtimeError)
    if (res.fixedCount === 0) {
      onToast('Otomatik düzeltilecek hata yok', 'Kodunuz temiz görünüyor.')
      return
    }
    onSqlChange(res.sql, true)
    onToast(
      `${res.fixedCount} sorun otomatik düzeltildi`,
      res.appliedTitles.slice(0, 3).join(' • '),
      'success',
    )
  }

  const handleFormat = () => {
    if (!sql.trim()) return
    const formatted = formatSql(sql, session.engine)
    onSqlChange(formatted, true)
    onToast('SQL biçimlendirildi', `${getEngineMeta(session.engine).shortLabel} sözdizimine göre düzenlendi.`, 'success')
  }

  const handleRun = async (overrideSql?: string) => {
    let textToRun = overrideSql
    if (textToRun === undefined) {
      const el = textareaRef.current
      if (el && el.selectionStart !== el.selectionEnd) {
        const selected = sql.slice(el.selectionStart, el.selectionEnd).trim()
        if (selected) textToRun = selected
      }
    }
    const text = (textToRun ?? sql).trim()
    if (!text) return
    onSqlChange(overrideSql ?? sql, true)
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
        onToast('SQL hatası', res.error || 'Sorgu çalıştırılamadı', 'destructive')
      }
    } catch (e) {
      onToast('Sorgu hatası', (e as Error).message, 'destructive')
    } finally {
      setRunning(false)
    }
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
    onToast('Kopyalandı', 'Sonuç JSON olarak panoya kopyalandı.', 'success')
  }

  const handleDownloadCsv = (columns: string[], rows: (string | null)[][]) => {
    const escape = (v: string | null) => {
      if (v === null) return ''
      if (v.includes(',') || v.includes('"') || v.includes('\n')) {
        return `"${v.replace(/"/g, '""')}"`
      }
      return v
    }
    const csv = [
      columns.map(escape).join(','),
      ...rows.map((r) => r.map(escape).join(',')),
    ].join('\n')
    downloadTextFile('filli-sorgu-sonucu.csv', csv, 'text/csv;charset=utf-8')
  }

  const openHistoryContextMenu = (e: React.MouseEvent, item: QueryHistoryItem) => {
    e.preventDefault()
    e.stopPropagation()
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `Geçmiş (${item.database})`,
      items: [
        {
          label: 'Editöre Yükle',
          icon: <FileInput className="h-3.5 w-3.5" />,
          onClick: () => onSqlChange(item.sql, true),
        },
        {
          label: 'Hemen Çalıştır',
          icon: <Play className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+Enter',
          onClick: () => {
            onSqlChange(item.sql, true)
            handleRun(item.sql)
          },
        },
        {
          label: 'SQL Sorgusunu Kopyala',
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(item.sql)
            onToast('Kopyalandı', 'SQL sorgusu panoya kopyalandı.', 'success')
          },
        },
      ],
    })
  }

  const filteredTables = useMemo(() => {
    const q = schemaSearch.trim().toLowerCase()
    if (!q) return tables
    return tables.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.schema.toLowerCase().includes(q),
    )
  }, [tables, schemaSearch])

  if (!session.connected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-3">
        <Terminal className="h-10 w-10 text-muted-foreground" />
        <h3 className="font-semibold">SQL çalıştırmak için önce bir sunucuya bağlanın</h3>
        <Button onClick={onGoToConnections}>Bağlantılara Git</Button>
      </div>
    )
  }

  const meta = getEngineMeta(session.engine)

  return (
    <div className="flex h-full flex-col">
      {/* Top Toolbar */}
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2 flex-wrap">
        <Terminal className="h-5 w-5 text-primary shrink-0" />
        <h2 className="font-semibold">SQL Editörü</h2>
        <Badge variant="outline" style={{ borderColor: meta.badgeColor }}>
          {meta.shortLabel}
        </Badge>
        <Badge variant="secondary" className="font-mono-code text-xs max-w-[160px] truncate">
          {session.database}
        </Badge>
        <span
          className="hidden xl:inline-flex items-center gap-1 text-[11px] text-muted-foreground"
          title="Yazdığınız SQL otomatik olarak fili_data içinde saklanır ve sayfa geçişlerinde kaybolmaz."
        >
          <Save className="h-3 w-3 text-emerald-500" />
          {draftSaved ? 'Taslak kaydedildi' : 'Kaydediliyor...'}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          {/* Live Debug Status Button */}
          <Button
            variant={errorCount > 0 ? 'destructive' : warningCount > 0 ? 'outline' : 'ghost'}
            size="sm"
            className={`h-8 text-xs ${
              warningCount > 0 && errorCount === 0
                ? 'border-amber-500/50 text-amber-500 hover:bg-amber-500/10'
                : ''
            }`}
            onClick={() => setShowDiagnostics((v) => !v)}
            title="Hata Ayıklama ve Sözdizimi Analizi Panelini Aç/Kapat"
          >
            <Bug className="h-3.5 w-3.5 mr-1.5" />
            {errorCount > 0
              ? `${errorCount} Hata${warningCount > 0 ? `, ${warningCount} Uyarı` : ''}`
              : warningCount > 0
                ? `${warningCount} Uyarı`
                : 'Hata Yok'}
          </Button>

          {fixableCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="h-8 text-xs bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40 hover:bg-amber-500/25"
              onClick={handleApplyAllFixes}
              title="Tespit edilen tüm güvenli sözdizimi ve SQL dili hatalarını tek tıkla düzelt"
            >
              <Wrench className="h-3.5 w-3.5 mr-1.5" />
              Tümünü Düzelt ({fixableCount})
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={handleFormat}
            title="SQL kodunu düzenle / biçimlendir (Ctrl+Shift+F)"
          >
            <Wand2 className="h-3.5 w-3.5 mr-1" />
            Formatla
          </Button>

          <Button
            variant={sideTab === 'assistant' ? 'secondary' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setSideTab(sideTab === 'assistant' ? 'none' : 'assistant')}
            title="Şema & SQL Yazma Yardımcısı"
          >
            <BookOpen className="h-3.5 w-3.5 mr-1.5" />
            Yardımcı
          </Button>

          <Button
            variant={sideTab === 'history' ? 'secondary' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setSideTab(sideTab === 'history' ? 'none' : 'history')}
          >
            <Clock className="h-3.5 w-3.5 mr-1.5" />
            Geçmiş ({history.length})
          </Button>

          <Button
            size="sm"
            className="h-8"
            onClick={() => handleRun()}
            disabled={running}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 mr-1.5" />
            )}
            {hasSelection ? 'Seçiliyi Çalıştır' : 'Çalıştır (Ctrl+Enter)'}
          </Button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          {/* Engine Templates Strip */}
          <div className="flex items-center gap-1.5 px-4 py-1.5 border-b bg-muted/20 overflow-x-auto shrink-0">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-1" />
            <span className="text-[11px] text-muted-foreground shrink-0">{meta.shortLabel} Şablonları:</span>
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
                title="Otomatik Tamamlama Önerilerini Göster (Ctrl+Space)"
              >
                Tamamlama (Ctrl+Space)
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
                  title="Editörü temizle"
                >
                  <Eraser className="h-3 w-3 mr-1" />
                  Temizle
                </Button>
              )}
            </div>
          </div>

          {/* Smart Code Editor with Line Gutter + IntelliSense Popup */}
          <div className="border-b shrink-0 bg-card/50 relative">
            <div className="flex relative min-h-[175px] max-h-[300px]">
              {/* Line Numbers & Error Gutter */}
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

              {/* Editor Textarea */}
              <textarea
                ref={textareaRef}
                value={sql}
                onChange={(e) => {
                  const val = e.target.value
                  const pos = e.target.selectionStart
                  onSqlChange(val)
                  setCursorPos(pos)
                  setHasSelection(e.target.selectionStart !== e.target.selectionEnd)
                  updateCompletions(val, pos, false)
                }}
                onScroll={(e) => {
                  if (gutterRef.current) {
                    gutterRef.current.scrollTop = e.currentTarget.scrollTop
                  }
                }}
                onSelect={(e) => {
                  setCursorPos(e.currentTarget.selectionStart)
                  setHasSelection(e.currentTarget.selectionStart !== e.currentTarget.selectionEnd)
                }}
                onBlur={() => {
                  onSqlChange(sql, true)
                  // Delay closing so clicks on popup items register
                  setTimeout(() => setCompletionOpen(false), 180)
                }}
                onKeyDown={(e) => {
                  // Autocomplete keyboard navigation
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

                  // Ctrl+Space -> manual IntelliSense trigger
                  if (e.ctrlKey && e.code === 'Space') {
                    e.preventDefault()
                    const pos = e.currentTarget.selectionStart
                    updateCompletions(sql, pos, true)
                    return
                  }

                  // Ctrl+Enter -> run SQL
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault()
                    handleRun()
                    return
                  }

                  // Ctrl+Shift+F -> format SQL
                  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
                    e.preventDefault()
                    handleFormat()
                    return
                  }

                  // Tab -> indent with 2 spaces when autocomplete is closed
                  if (e.key === 'Tab' && !completionOpen) {
                    e.preventDefault()
                    insertAtCursor('  ')
                  }
                }}
                placeholder={`${meta.label} sorgunuzu buraya yazın... (Öneriler: Ctrl+Space • Çalıştır: Ctrl+Enter • Yazdıklarınız otomatik kaydedilir)`}
                className="flex-1 w-full min-h-[175px] max-h-[300px] bg-transparent px-3 py-2.5 font-mono-code text-xs leading-5 focus:outline-none resize-y"
                spellCheck={false}
              />

              {/* Floating Autocomplete / IntelliSense Popup */}
              {completionOpen && completions.length > 0 && (
                <div
                  className="absolute left-14 top-10 z-30 w-[400px] max-w-[85%] rounded-lg border bg-popover text-popover-foreground shadow-xl overflow-hidden"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-b bg-muted/40 text-[10px] text-muted-foreground">
                    <span>SQL Yazma Yardımcısı ({meta.shortLabel})</span>
                    <span>↑↓ Seç • Tab/Enter Ekle • Esc Kapat</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto py-1">
                    {completions.map((item, idx) => {
                      const active = idx === completionIdx
                      const km = KIND_META[item.kind]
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
                          <span
                            className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border shrink-0 font-mono-code ${km.cls}`}
                          >
                            {km.label}
                          </span>
                          <span className="font-mono-code font-medium truncate">{item.label}</span>
                          <span className="ml-auto text-[10px] text-muted-foreground truncate max-w-[160px]">
                            {item.detail}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Editor Status Bar */}
            <div className="flex items-center justify-between px-3 py-1 border-t bg-muted/20 text-[10px] text-muted-foreground font-mono-code">
              <div className="flex items-center gap-3">
                <span>
                  Satır {caretLineCol.line}, Sütun {caretLineCol.col}
                </span>
                <span>{sql.length} karakter</span>
                {hasSelection && <span className="text-primary font-semibold">Seçim aktif</span>}
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline">Ctrl+Space: Tamamlama</span>
                <span className="hidden md:inline">Ctrl+Shift+F: Formatla</span>
                <span>Ctrl+Enter: Çalıştır</span>
              </div>
            </div>
          </div>

          {/* Live SQL Debugger & Auto-Fix Panel */}
          {showDiagnostics && diagnostics.length > 0 && (
            <div className="border-b bg-muted/15 max-h-44 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between px-3 py-1.5 border-b bg-muted/30 sticky top-0 z-10">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Bug className="h-3.5 w-3.5 text-primary" />
                  <span>
                    SQL Hata Ayıklayıcı ({meta.label}) — {diagnostics.length} bulgu
                  </span>
                </div>
                {fixableCount > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 px-2 text-[11px]"
                    onClick={handleApplyAllFixes}
                  >
                    <Wrench className="h-3 w-3 mr-1" />
                    Tümünü Otomatik Düzelt ({fixableCount})
                  </Button>
                )}
              </div>
              <div className="divide-y">
                {diagnostics.map((d) => (
                  <div
                    key={d.id}
                    className="px-3 py-2 flex items-start gap-2.5 text-xs hover:bg-accent/30 transition-colors"
                  >
                    {d.severity === 'error' ? (
                      <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <button
                      type="button"
                      onClick={() => jumpToDiagnostic(d)}
                      className="text-left min-w-0 flex-1"
                      title="Hatalı satıra git"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{d.title}</span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono-code">
                          Satır {d.line}:{d.col}
                        </Badge>
                        {d.fromRuntime && (
                          <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                            Sunucu Hatası
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{d.message}</p>
                    </button>
                    {d.fix && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px] border-primary/40 hover:bg-primary/10"
                          onClick={() => handleApplyFix(d, false)}
                        >
                          <Wrench className="h-3 w-3 mr-1" />
                          Düzelt
                        </Button>
                        {d.fromRuntime && (
                          <Button
                            size="sm"
                            variant="default"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => handleApplyFix(d, true)}
                          >
                            <Play className="h-3 w-3 mr-1" />
                            Düzelt & Çalıştır
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Query Results Area */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {!result ? (
              <div className="flex-1 flex flex-col items-center justify-center text-sm text-muted-foreground gap-1.5 p-4 text-center">
                <p>Sonuçları görmek için yukarıdan bir {meta.label} sorgusu çalıştırın.</p>
                <p className="text-xs opacity-75">
                  İpucu: Tablo veya sütun adlarını otomatik tamamlamak için <code className="bg-muted px-1 rounded">Ctrl+Space</code> kullanın; yazdığınız kod sayfa değişimlerinde korunur.
                </p>
              </div>
            ) : !result.ok ? (
              <div className="p-4 overflow-y-auto">
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3">
                  <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-sm text-destructive">Sorgu Hatası ({result.execution_ms} ms)</h4>
                    <pre className="text-xs font-mono-code mt-1 whitespace-pre-wrap break-words text-foreground">
                      {result.error}
                    </pre>
                    {diagnostics.some((d) => d.fix) && (
                      <div className="mt-3 flex items-center gap-2 flex-wrap">
                        {diagnostics
                          .filter((d) => d.fix)
                          .slice(0, 2)
                          .map((d) => (
                            <Button
                              key={d.id}
                              size="sm"
                              variant="default"
                              className="h-7 text-xs"
                              onClick={() => handleApplyFix(d, true)}
                            >
                              <Wrench className="h-3.5 w-3.5 mr-1.5" />
                              {d.fix!.label} ve Tekrar Çalıştır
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
                    <span>
                      {result.results.length} ifade başarıyla çalıştırıldı • Süre:{' '}
                      <strong className="text-foreground">{result.execution_ms} ms</strong>
                    </span>
                  </div>

                  {result.results.map((stmt, idx) => (
                    <div key={idx} className="rounded-lg border overflow-hidden bg-card">
                      <div className="flex items-center justify-between px-3 py-2 bg-muted/40 border-b text-xs">
                        <div className="flex items-center gap-2">
                          <Badge variant={stmt.kind === 'rows' ? 'secondary' : 'success'} className="text-[10px]">
                            {stmt.kind === 'rows' ? 'SONUÇ' : 'KOMUT'}
                          </Badge>
                          <span className="font-medium">{stmt.command_tag}</span>
                          {stmt.truncated && (
                            <Badge variant="warning" className="text-[10px]">
                              İlk {stmt.rows.length} satır gösteriliyor
                            </Badge>
                          )}
                        </div>
                        {stmt.kind === 'rows' && stmt.columns.length > 0 && (
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={() => handleCopyJson(stmt.columns, stmt.rows)}
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              JSON
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={() => handleDownloadCsv(stmt.columns, stmt.rows)}
                            >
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
                                <th className="px-2 py-1.5 text-left font-mono-code text-[10px] text-muted-foreground border-b border-r w-10">
                                  #
                                </th>
                                {stmt.columns.map((col, ci) => (
                                  <th
                                    key={ci}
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
                                  <td className="px-2 py-1 text-[10px] text-muted-foreground font-mono-code border-r bg-muted/20">
                                    {ri + 1}
                                  </td>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={ci}
                                      onContextMenu={(e) => {
                                        e.preventDefault()
                                        onContextMenu({
                                          x: e.clientX,
                                          y: e.clientY,
                                          title: stmt.columns[ci],
                                          items: [
                                            {
                                              label: 'Hücre Değerini Kopyala',
                                              icon: <Copy className="h-3.5 w-3.5" />,
                                              onClick: () => {
                                                navigator.clipboard.writeText(cell ?? '')
                                                onToast('Kopyalandı', 'Hücre kopyalandı.', 'success')
                                              },
                                            },
                                          ],
                                        })
                                      }}
                                      className="px-3 py-1.5 border-r font-mono-code max-w-[320px] truncate"
                                      title={cell ?? 'NULL'}
                                    >
                                      {cell === null ? (
                                        <span className="italic text-muted-foreground/70">NULL</span>
                                      ) : (
                                        cell
                                      )}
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

        {/* Right Side Panel: Schema & Writing Assistant OR History */}
        {sideTab !== 'none' && (
          <div className="w-80 border-l bg-muted/10 flex flex-col shrink-0">
            <div className="flex items-center border-b px-2 py-1.5 gap-1">
              <Button
                variant={sideTab === 'assistant' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 text-xs flex-1"
                onClick={() => setSideTab('assistant')}
              >
                <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                Şema & Yardım
              </Button>
              <Button
                variant={sideTab === 'history' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 text-xs flex-1"
                onClick={() => setSideTab('history')}
              >
                <Clock className="h-3.5 w-3.5 mr-1.5" />
                Geçmiş ({history.length})
              </Button>
            </div>

            {sideTab === 'assistant' ? (
              <ScrollArea className="flex-1">
                <div className="p-2.5 space-y-3">
                  {/* Live Schema Browser (Click to Insert) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Table2 className="h-3.5 w-3.5" />
                        Tablolar & Sütunlar ({tables.length})
                      </span>
                      <span className="text-[10px] text-muted-foreground">Tıkla: Ekle</span>
                    </div>
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2 top-2" />
                      <Input
                        value={schemaSearch}
                        onChange={(e) => setSchemaSearch(e.target.value)}
                        placeholder="Tablo ara..."
                        className="h-7 pl-7 text-xs"
                      />
                    </div>
                    {filteredTables.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground text-center py-2">
                        Eşleşen tablo yok.
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
                        {filteredTables.slice(0, 40).map((t) => {
                          const tKey = `${t.schema}.${t.name}`
                          const expanded = !!expandedTables[tKey]
                          const cols = columnsByTable[tKey] || []
                          const isLoading = !!loadingTables[tKey]
                          return (
                            <div key={tKey} className="rounded-md border bg-card/80 overflow-hidden">
                              <div className="flex items-center gap-1 px-1.5 py-1 hover:bg-accent/50">
                                <button
                                  type="button"
                                  className="p-0.5 text-muted-foreground hover:text-foreground"
                                  onClick={() => {
                                    const next = !expanded
                                    setExpandedTables((prev) => ({ ...prev, [tKey]: next }))
                                    if (next && !columnsByTable[tKey]) {
                                      fetchColumnsForTable(t)
                                    }
                                  }}
                                  title="Sütunları göster"
                                >
                                  {expanded ? (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="flex-1 text-left font-mono-code text-[11px] font-medium truncate hover:text-primary"
                                  onClick={() => insertAtCursor(qualifyTableForEngine(session.engine, t))}
                                  title="Tablo adını editöre ekle"
                                >
                                  {t.name}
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
                                            const st = await api.getTableStructure(t.schema, t.name)
                                            loadedCols = st.columns
                                            setColumnsByTable((prev) => ({
                                              ...prev,
                                              [tKey]: st.columns,
                                              [t.name]: st.columns,
                                            }))
                                          } catch {
                                            loadedCols = []
                                          }
                                        }
                                        const snippet = buildTableSnippet(
                                          session.engine,
                                          t,
                                          loadedCols || [],
                                          kind,
                                        )
                                        onSqlChange(snippet, true)
                                      }}
                                      className="text-[9px] font-mono-code px-1 py-0.5 rounded bg-muted hover:bg-primary hover:text-primary-foreground uppercase"
                                      title={`${t.name} için ${kind.toUpperCase()} sorgusu oluştur`}
                                    >
                                      {kind.slice(0, 3)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              {expanded && (
                                <div className="border-t bg-muted/20 px-2 py-1 space-y-0.5">
                                  {isLoading ? (
                                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground py-1">
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                      Sütunlar yükleniyor...
                                    </div>
                                  ) : cols.length === 0 ? (
                                    <p className="text-[10px] text-muted-foreground py-0.5">Sütun bilgisi yok</p>
                                  ) : (
                                    cols.map((c) => (
                                      <button
                                        key={c.name}
                                        type="button"
                                        onClick={() => insertAtCursor(quoteIdentForEngine(session.engine, c.name))}
                                        className="w-full flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-accent text-left text-[11px]"
                                        title={`Editöre ekle: ${c.name} (${c.data_type})`}
                                      >
                                        {c.is_primary_key ? (
                                          <KeyRound className="h-3 w-3 text-amber-500 shrink-0" />
                                        ) : (
                                          <Columns3 className="h-3 w-3 text-muted-foreground shrink-0" />
                                        )}
                                        <span className="font-mono-code truncate">{c.name}</span>
                                        <span className="ml-auto text-[10px] text-muted-foreground font-mono-code truncate max-w-[90px]">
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

                  {/* Active SQL Dialect Quick Reference */}
                  <div className="rounded-lg border bg-card p-2.5 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        {dialectRef.label} Söz Dizimi Rehberi
                      </span>
                    </div>
                    <div className="space-y-1 font-mono-code text-[10px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground font-sans">Tırnak:</span>
                        <span className="truncate">{dialectRef.identQuote}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground font-sans">Sayfalama:</span>
                        <span className="truncate">{dialectRef.pagination}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground font-sans">Otomatik ID:</span>
                        <span className="truncate">{dialectRef.autoIncrement}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground font-sans">Şu An:</span>
                        <span className="truncate">{dialectRef.currentTime}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground font-sans">NULL Alternatif:</span>
                        <span className="truncate">{dialectRef.nullCoalesce}</span>
                      </div>
                    </div>
                    <ul className="space-y-1 pt-1 border-t text-[10px] text-muted-foreground list-disc pl-3.5">
                      {dialectRef.tips.map((tip, idx) => (
                        <li key={idx}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </ScrollArea>
            ) : (
              <>
                <div className="flex items-center justify-between px-3 py-1.5 border-b">
                  <span className="text-[11px] font-medium text-muted-foreground">Sorgu Geçmişi (Sağ tık)</span>
                  {history.length > 0 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      title="Geçmişi Temizle"
                      onClick={async () => {
                        await api.clearHistory()
                        await onRefreshHistory()
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <ScrollArea className="flex-1 p-2">
                  {history.length === 0 ? (
                    <p className="text-xs text-muted-foreground p-2 text-center">Henüz sorgu geçmişi yok.</p>
                  ) : (
                    <div className="space-y-1.5">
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
                          className="w-full text-left rounded-md border bg-card p-2 hover:bg-accent/50 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-mono-code text-muted-foreground truncate">
                              {getEngineMeta(item.engine).shortLabel} • {item.database}
                            </span>
                            <span className={`text-[10px] font-medium ${item.ok ? 'text-emerald-500' : 'text-destructive'}`}>
                              {item.ok ? `${item.execution_ms}ms` : 'Hata'}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono-code line-clamp-2 break-all text-foreground">
                            {item.sql}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
