import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileInput,
  Loader2,
  Play,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { api, downloadTextFile } from '@/lib/api'
import {
  getEngineMeta,
  type ActiveSessionInfo,
  type QueryHistoryItem,
  type SqlEngine,
  type SqlExecuteResponse,
} from '@/types'
import type { ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  session: ActiveSessionInfo
  history: QueryHistoryItem[]
  autoLimit: boolean
  externalSql?: string | null
  onConsumeExternalSql?: () => void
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

export default function SqlPanel({
  session,
  history,
  autoLimit,
  externalSql,
  onConsumeExternalSql,
  onRefreshHistory,
  onSchemaChanged,
  onGoToConnections,
  onContextMenu,
  onToast,
}: Props) {
  const templates = useMemo(() => getTemplatesForEngine(session.engine), [session.engine])
  const [sql, setSql] = useState(templates[0].sql)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<SqlExecuteResponse | null>(null)
  const [showHistory, setShowHistory] = useState(true)

  useEffect(() => {
    setSql(templates[0].sql)
  }, [templates])

  useEffect(() => {
    if (externalSql) {
      setSql(externalSql)
      onConsumeExternalSql?.()
    }
  }, [externalSql, onConsumeExternalSql])

  const handleRun = async (overrideSql?: string) => {
    const text = (overrideSql ?? sql).trim()
    if (!text) return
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
          onClick: () => setSql(item.sql),
        },
        {
          label: 'Hemen Çalıştır',
          icon: <Play className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+Enter',
          onClick: () => {
            setSql(item.sql)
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
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-2">
        <Terminal className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">SQL Editörü</h2>
        <Badge variant="outline" style={{ borderColor: meta.badgeColor }}>
          {meta.shortLabel}
        </Badge>
        <Badge variant="secondary" className="font-mono-code text-xs">
          {session.database}
        </Badge>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setShowHistory(!showHistory)}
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
            Çalıştır (Ctrl+Enter)
          </Button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 px-4 py-2 border-b bg-muted/20 overflow-x-auto shrink-0">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-1" />
            <span className="text-[11px] text-muted-foreground shrink-0">{meta.shortLabel} Şablonları:</span>
            {templates.map((tpl) => (
              <Button
                key={tpl.label}
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs shrink-0"
                onClick={() => setSql(tpl.sql)}
              >
                {tpl.label}
              </Button>
            ))}
          </div>

          <div className="p-3 border-b shrink-0 bg-card/50">
            <Textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  handleRun()
                }
              }}
              placeholder="SQL sorgunuzu yazın..."
              className="min-h-[150px] max-h-[260px] font-mono-code text-xs leading-relaxed resize-y"
              spellCheck={false}
            />
          </div>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {!result ? (
              <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
                Sonuçları görmek için yukarıdan bir {meta.label} sorgusu çalıştırın.
              </div>
            ) : !result.ok ? (
              <div className="p-4">
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3">
                  <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h4 className="font-semibold text-sm text-destructive">Sorgu Hatası ({result.execution_ms} ms)</h4>
                    <pre className="text-xs font-mono-code mt-1 whitespace-pre-wrap break-words text-foreground">
                      {result.error}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <ScrollArea className="flex-1 p-3">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>
                      {result.results.length} ifade başarıyla çalıştırıldı • Süre: <strong className="text-foreground">{result.execution_ms} ms</strong>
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
                            <Badge variant="warning" className="text-[10px]">İlk {stmt.rows.length} satır gösteriliyor</Badge>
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
                                <th className="px-2 py-1.5 text-left font-mono-code text-[10px] text-muted-foreground border-b border-r w-10">#</th>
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

        {showHistory && (
          <div className="w-72 border-l bg-muted/10 flex flex-col shrink-0">
            <div className="flex items-center justify-between px-3 py-2 border-b">
              <span className="text-xs font-medium text-muted-foreground">Sorgu Geçmişi (Sağ tık)</span>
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
                      onClick={() => setSql(item.sql)}
                      onContextMenu={(e) => openHistoryContextMenu(e, item)}
                      onDoubleClick={() => {
                        setSql(item.sql)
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
          </div>
        )}
      </div>
    </div>
  )
}
