import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  Eraser,
  Eye,
  FileCode2,
  Filter,
  KeyRound,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Table2,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api, downloadTextFile } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import NewTableDialog from './NewTableDialog'
import type {
  ActiveSessionInfo,
  AppSettings,
  ColumnInfo,
  FilterRule,
  RowItem,
  TableDataResponse,
  TableInfo,
  TableStructureResponse,
  UpdateRowOp,
} from '@/types'
import type { ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  session: ActiveSessionInfo
  schemas: string[]
  tables: TableInfo[]
  selectedTable: TableInfo | null
  settings: AppSettings
  newTrigger?: number
  saveTrigger?: number
  refreshTrigger?: number
  searchTrigger?: number
  onSelectTable: (table: TableInfo | null) => void
  onRefreshTables: () => Promise<void>
  onGoToConnections: () => void
  onOpenSql: (sql: string) => void
  onContextMenu: (state: ContextMenuState) => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const OPERATORS = ['ILIKE', '=', '!=', '>', '>=', '<', '<=', 'IS NULL', 'IS NOT NULL', 'IN']

function formatCellPreview(val: unknown): { text: string; isNull: boolean; isJson: boolean } {
  if (val === null || val === undefined) return { text: 'NULL', isNull: true, isJson: false }
  if (typeof val === 'boolean') return { text: val ? 'true' : 'false', isNull: false, isJson: false }
  if (typeof val === 'object') return { text: JSON.stringify(val), isNull: false, isJson: true }
  return { text: String(val), isNull: false, isJson: false }
}

function parseValueForColumn(raw: string, col: ColumnInfo | undefined): unknown {
  if (!col) return raw
  const dt = `${col.data_type} ${col.udt_name}`.toLowerCase()
  if (dt.includes('bool') || dt === 'bit') {
    if (raw.toLowerCase() === 'true' || raw === '1') return true
    if (raw.toLowerCase() === 'false' || raw === '0') return false
    return raw
  }
  if (dt.includes('json')) {
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }
  return raw
}

export default function TableExplorerPanel({
  session,
  schemas,
  tables,
  selectedTable,
  settings,
  newTrigger,
  saveTrigger,
  refreshTrigger,
  searchTrigger,
  onSelectTable,
  onRefreshTables,
  onGoToConnections,
  onOpenSql,
  onContextMenu,
  onToast,
}: Props) {
  const { t, lang } = useI18n()
  const [schemaFilter, setSchemaFilter] = useState<string>('__ALL__')
  const [tableSearch, setTableSearch] = useState('')
  const [tab, setTab] = useState<'data' | 'structure'>('data')

  const [dataRes, setDataRes] = useState<TableDataResponse | null>(null)
  const [structure, setStructure] = useState<TableStructureResponse | null>(null)
  const [loadingData, setLoadingData] = useState(false)
  const [loadingStruct, setLoadingStruct] = useState(false)

  const [limit, setLimit] = useState(settings.default_page_size || 100)
  const [offset, setOffset] = useState(0)
  const [orderBy, setOrderBy] = useState<string | null>(null)
  const [orderDir, setOrderDir] = useState<'ASC' | 'DESC'>('ASC')
  const [quickSearch, setQuickSearch] = useState('')
  const [filters, setFilters] = useState<FilterRule[]>([])
  const [showFilters, setShowFilters] = useState(false)

  const [pendingUpdates, setPendingUpdates] = useState<Record<string, Record<string, unknown>>>({})
  const [pendingDeletes, setPendingDeletes] = useState<Set<string>>(new Set())
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set())

  const [editingCell, setEditingCell] = useState<{ ctid: string; col: string } | null>(null)
  const [editingValue, setEditingValue] = useState('')

  const [newTableOpen, setNewTableOpen] = useState(false)
  const [addRowOpen, setAddRowOpen] = useState(false)
  const [addRowValues, setAddRowValues] = useState<Record<string, string>>({})
  const [addRowNulls, setAddRowNulls] = useState<Record<string, boolean>>({})
  const [previewSqlOpen, setPreviewSqlOpen] = useState(false)
  const [previewSqlList, setPreviewSqlList] = useState<string[]>([])
  const [jsonEditor, setJsonEditor] = useState<{
    ctid: string
    col: ColumnInfo
    value: string
  } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importFormat, setImportFormat] = useState<'json' | 'csv'>('json')
  const [importContent, setImportContent] = useState('')
  const [addColOpen, setAddColOpen] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [newColType, setNewColType] = useState('TEXT')
  const [newColNullable, setNewColNullable] = useState(true)
  const [newColDefault, setNewColDefault] = useState('')
  const [renameTarget, setRenameTarget] = useState<TableInfo | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [dupTarget, setDupTarget] = useState<TableInfo | null>(null)
  const [dupName, setDupName] = useState('')
  const [dupIncludeData, setDupIncludeData] = useState(true)
  const [saving, setSaving] = useState(false)

  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase()
    return tables.filter((tbl) => {
      if (schemaFilter !== '__ALL__' && tbl.schema !== schemaFilter) return false
      if (q && !`${tbl.schema}.${tbl.name}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [tables, schemaFilter, tableSearch])

  const stagedCount = Object.keys(pendingUpdates).length + pendingDeletes.size

  const clearStaged = useCallback(() => {
    setPendingUpdates({})
    setPendingDeletes(new Set())
    setSelectedRows(new Set())
    setEditingCell(null)
  }, [])

  const loadData = useCallback(
    async (opts?: {
      offset?: number
      orderBy?: string | null
      orderDir?: 'ASC' | 'DESC'
      filters?: FilterRule[]
      quickSearch?: string
    }) => {
      if (!selectedTable || !session.connected) return
      setLoadingData(true)
      try {
        const res = await api.getTableData({
          schema: selectedTable.schema,
          table: selectedTable.name,
          limit,
          offset: opts?.offset ?? offset,
          order_by: opts?.orderBy !== undefined ? opts.orderBy : orderBy,
          order_dir: opts?.orderDir ?? orderDir,
          filters: opts?.filters ?? filters,
          quick_search: opts?.quickSearch !== undefined ? opts.quickSearch : quickSearch,
        })
        setDataRes(res)
      } catch (e) {
        onToast(t('tbl.toast.load_data_error'), (e as Error).message, 'destructive')
      } finally {
        setLoadingData(false)
      }
    },
    [selectedTable, session.connected, limit, offset, orderBy, orderDir, filters, quickSearch, onToast, t],
  )

  const loadStructure = useCallback(async () => {
    if (!selectedTable || !session.connected) return
    setLoadingStruct(true)
    try {
      const res = await api.getTableStructure(selectedTable.schema, selectedTable.name)
      setStructure(res)
    } catch (e) {
      onToast(t('tbl.toast.load_structure_error'), (e as Error).message, 'destructive')
    } finally {
      setLoadingStruct(false)
    }
  }, [selectedTable, session.connected, onToast, t])

  useEffect(() => {
    clearStaged()
    setOffset(0)
    setOrderBy(null)
    setOrderDir('ASC')
    setFilters([])
    setQuickSearch('')
    if (selectedTable && session.connected) {
      loadData({ offset: 0, orderBy: null, orderDir: 'ASC', filters: [], quickSearch: '' })
      loadStructure()
    } else {
      setDataRes(null)
      setStructure(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable?.schema, selectedTable?.name, session.database, session.connected])

  useEffect(() => {
    if (selectedTable && session.connected) {
      loadData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit, offset, orderBy, orderDir])

  // Keyboard shortcut triggers passed from App.tsx
  useEffect(() => {
    if (!newTrigger) return
    if (selectedTable && dataRes) setAddRowOpen(true)
    else setNewTableOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newTrigger])

  useEffect(() => {
    if (saveTrigger && stagedCount > 0) {
      handleApplyStaged(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveTrigger])

  useEffect(() => {
    if (refreshTrigger) {
      onRefreshTables()
      if (selectedTable) loadData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger])

  useEffect(() => {
    if (searchTrigger) {
      searchInputRef.current?.focus()
    }
  }, [searchTrigger])

  const getPkWhere = (row: RowItem): Record<string, unknown> | null => {
    if (!dataRes || dataRes.primary_keys.length === 0) return null
    const map: Record<string, unknown> = {}
    for (const pk of dataRes.primary_keys) {
      map[pk] = row.data[pk]
    }
    return map
  }

  const stageCellChange = (ctid: string, colName: string, newVal: unknown, origVal: unknown) => {
    setPendingUpdates((prev) => {
      const next = { ...prev }
      const rowPatch = { ...(next[ctid] || {}) }
      if (JSON.stringify(newVal) === JSON.stringify(origVal)) {
        delete rowPatch[colName]
      } else {
        rowPatch[colName] = newVal
      }
      if (Object.keys(rowPatch).length === 0) {
        delete next[ctid]
      } else {
        next[ctid] = rowPatch
      }
      return next
    })
  }

  const commitInlineEdit = (row: RowItem, col: ColumnInfo) => {
    const parsed = parseValueForColumn(editingValue, col)
    stageCellChange(row.ctid, col.name, parsed, row.data[col.name])
    setEditingCell(null)
  }

  const buildOps = (): {
    updates: UpdateRowOp[]
    deletes: { pk_where: Record<string, unknown> | null; ctid: string }[]
  } => {
    const rowByCtid = new Map((dataRes?.rows || []).map((r) => [r.ctid, r]))
    const updates: UpdateRowOp[] = []
    for (const [ctid, changes] of Object.entries(pendingUpdates)) {
      if (pendingDeletes.has(ctid)) continue
      const row = rowByCtid.get(ctid)
      if (!row) continue
      updates.push({ pk_where: getPkWhere(row), ctid, changes })
    }
    const deletes = Array.from(pendingDeletes)
      .map((ctid) => {
        const row = rowByCtid.get(ctid)
        if (!row) return null
        return { pk_where: getPkWhere(row), ctid }
      })
      .filter(Boolean) as { pk_where: Record<string, unknown> | null; ctid: string }[]
    return { updates, deletes }
  }

  const handleApplyStaged = async (previewOnly = false) => {
    if (!selectedTable || stagedCount === 0) return
    setSaving(true)
    try {
      const { updates, deletes } = buildOps()
      const res = await api.applyChanges({
        schema: selectedTable.schema,
        table: selectedTable.name,
        inserts: [],
        updates,
        deletes,
        preview_only: previewOnly,
      })
      if (previewOnly) {
        setPreviewSqlList(res.executed_sql)
        setPreviewSqlOpen(true)
      } else {
        onToast(t('tbl.toast.changes_saved'), res.message, 'success')
        clearStaged()
        await loadData()
        await onRefreshTables()
      }
    } catch (e) {
      onToast(t('tbl.toast.save_error'), (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const handleAddRow = async () => {
    if (!selectedTable || !dataRes) return
    const values: Record<string, unknown> = {}
    for (const col of dataRes.columns) {
      if (addRowNulls[col.name]) {
        values[col.name] = null
        continue
      }
      const raw = addRowValues[col.name]
      if (raw === undefined || raw === '') continue
      values[col.name] = parseValueForColumn(raw, col)
    }
    setSaving(true)
    try {
      const res = await api.applyChanges({
        schema: selectedTable.schema,
        table: selectedTable.name,
        inserts: [values],
        updates: [],
        deletes: [],
      })
      onToast(t('tbl.toast.row_added'), res.message, 'success')
      setAddRowOpen(false)
      setAddRowValues({})
      setAddRowNulls({})
      await loadData()
      await onRefreshTables()
    } catch (e) {
      onToast(t('tbl.toast.row_add_error'), (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicateRow = (row: RowItem) => {
    if (!dataRes) return
    const vals: Record<string, string> = {}
    const nulls: Record<string, boolean> = {}
    for (const col of dataRes.columns) {
      if (col.is_primary_key) continue // skip PK so sequence/new key is generated
      const v = row.data[col.name]
      if (v === null || v === undefined) {
        nulls[col.name] = true
      } else if (typeof v === 'object') {
        vals[col.name] = JSON.stringify(v)
      } else {
        vals[col.name] = String(v)
      }
    }
    setAddRowValues(vals)
    setAddRowNulls(nulls)
    setAddRowOpen(true)
  }

  const handleExport = async (format: 'csv' | 'json' | 'sql', targetTable?: TableInfo) => {
    const tbl = targetTable || selectedTable
    if (!tbl) return
    try {
      const res = await api.exportTable({
        schema: tbl.schema,
        table: tbl.name,
        format,
        filters: targetTable ? [] : filters,
        limit: 1000,
      })
      downloadTextFile(res.filename, res.content, res.mime_type)
      onToast(
        t('tbl.toast.exported'),
        t('tbl.toast.exported_desc', { filename: res.filename, count: res.row_count }),
        'success',
      )
      setExportOpen(false)
    } catch (e) {
      onToast(t('tbl.toast.export_error'), (e as Error).message, 'destructive')
    }
  }

  const handleImport = async () => {
    if (!selectedTable || !importContent.trim()) return
    setSaving(true)
    try {
      const res = await api.importRows({
        schema: selectedTable.schema,
        table: selectedTable.name,
        format: importFormat,
        content: importContent,
      })
      onToast(t('tbl.toast.imported'), res.message, 'success')
      setImportOpen(false)
      setImportContent('')
      await loadData()
      await onRefreshTables()
    } catch (e) {
      onToast(t('tbl.toast.import_error'), (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const handleAddColumn = async () => {
    if (!selectedTable || !newColName.trim()) return
    setSaving(true)
    try {
      const res = await api.addColumn(selectedTable.schema, selectedTable.name, {
        name: newColName.trim(),
        data_type: newColType,
        is_nullable: newColNullable,
        is_primary_key: false,
        is_unique: false,
        default_value: newColDefault.trim() || undefined,
      })
      onToast(t('tbl.toast.col_added'), res.message, 'success')
      setAddColOpen(false)
      setNewColName('')
      setNewColDefault('')
      await loadStructure()
      await loadData()
    } catch (e) {
      onToast(t('tbl.toast.col_add_error'), (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const handleDropColumn = async (colName: string) => {
    if (!selectedTable) return
    if (settings.confirm_dangerous_actions && !window.confirm(t('tbl.confirm.drop_col', { name: colName }))) {
      return
    }
    try {
      const res = await api.dropColumn(selectedTable.schema, selectedTable.name, colName, false)
      onToast(t('tbl.toast.col_dropped'), res.message, 'success')
      await loadStructure()
      await loadData()
    } catch (e) {
      onToast(t('tbl.toast.col_drop_error'), (e as Error).message, 'destructive')
    }
  }

  const handleTruncate = async (target?: TableInfo) => {
    const tbl = target || selectedTable
    if (!tbl) return
    if (
      settings.confirm_dangerous_actions &&
      !window.confirm(t('tbl.confirm.truncate', { name: tbl.name }))
    ) {
      return
    }
    try {
      const res = await api.truncateTable(tbl.schema, tbl.name, true, false)
      onToast(t('tbl.toast.truncated'), res.message, 'success')
      if (selectedTable?.name === tbl.name) await loadData()
      await onRefreshTables()
    } catch (e) {
      onToast(t('tbl.toast.action_failed'), (e as Error).message, 'destructive')
    }
  }

  const handleDropTable = async (target?: TableInfo) => {
    const tbl = target || selectedTable
    if (!tbl) return
    if (
      settings.confirm_dangerous_actions &&
      !window.confirm(t('tbl.confirm.drop_table', { schema: tbl.schema, name: tbl.name }))
    ) {
      return
    }
    try {
      const res = await api.dropTable(tbl.schema, tbl.name, false)
      onToast(t('tbl.toast.table_dropped'), res.message, 'success')
      if (selectedTable?.name === tbl.name) onSelectTable(null)
      await onRefreshTables()
    } catch (e) {
      onToast(t('tbl.toast.table_drop_error'), (e as Error).message, 'destructive')
    }
  }

  const handleRenameTable = async () => {
    if (!renameTarget || !renameValue.trim()) return
    try {
      const res = await api.renameTable(renameTarget.schema, renameTarget.name, renameValue.trim())
      onToast(t('tbl.toast.table_renamed'), res.message, 'success')
      const renamed = renameValue.trim()
      const wasSelected = selectedTable?.name === renameTarget.name
      const targetCopy = renameTarget
      setRenameTarget(null)
      await onRefreshTables()
      if (wasSelected) {
        onSelectTable({ ...targetCopy, name: renamed })
      }
    } catch (e) {
      onToast(t('tbl.toast.rename_error'), (e as Error).message, 'destructive')
    }
  }

  const handleDuplicateTable = async () => {
    if (!dupTarget || !dupName.trim()) return
    setSaving(true)
    try {
      const res = await api.duplicateTable(dupTarget.schema, dupTarget.name, dupName.trim(), dupIncludeData)
      onToast(t('tbl.toast.table_duplicated'), res.message, 'success')
      setDupTarget(null)
      await onRefreshTables()
    } catch (e) {
      onToast(t('tbl.toast.duplicate_error'), (e as Error).message, 'destructive')
    } finally {
      setSaving(false)
    }
  }

  const toggleSort = (colName: string) => {
    if (orderBy === colName) {
      setOrderDir((d) => (d === 'ASC' ? 'DESC' : 'ASC'))
    } else {
      setOrderBy(colName)
      setOrderDir('ASC')
    }
  }

  const applyQuickFilter = (colName: string, operator: string, value = '') => {
    const nextFilters: FilterRule[] = [{ column: colName, operator, value }]
    setFilters(nextFilters)
    setShowFilters(true)
    setOffset(0)
    loadData({ offset: 0, filters: nextFilters })
  }

  // Context Menus
  const openTableListMenu = (e: React.MouseEvent, tbl: TableInfo) => {
    e.preventDefault()
    e.stopPropagation()
    const selectStmt =
      session.engine === 'mssql'
        ? `SELECT TOP 100 * FROM [${tbl.schema}].[${tbl.name}];`
        : session.engine === 'mysql' || session.engine === 'mariadb' || session.engine === 'clickhouse'
          ? `SELECT * FROM \`${tbl.name}\` LIMIT 100;`
          : `SELECT * FROM "${tbl.schema}"."${tbl.name}" LIMIT 100;`

    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${tbl.schema}.${tbl.name}`,
      items: [
        {
          label: t('tbl.menu.view_data'),
          icon: <Table2 className="h-3.5 w-3.5" />,
          onClick: () => {
            onSelectTable(tbl)
            setTab('data')
          },
        },
        {
          label: t('tbl.menu.open_structure'),
          icon: <Columns3 className="h-3.5 w-3.5" />,
          onClick: () => {
            onSelectTable(tbl)
            setTab('structure')
          },
        },
        {
          label: t('tbl.menu.open_select_sql'),
          icon: <Terminal className="h-3.5 w-3.5" />,
          onClick: () => onOpenSql(selectStmt),
        },
        { separator: true },
        {
          label: t('tbl.menu.add_row'),
          icon: <Plus className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+N',
          onClick: () => {
            onSelectTable(tbl)
            setTab('data')
            setTimeout(() => setAddRowOpen(true), 120)
          },
        },
        {
          label: t('common.rename'),
          icon: <Pencil className="h-3.5 w-3.5" />,
          shortcut: 'F2',
          onClick: () => {
            setRenameTarget(tbl)
            setRenameValue(tbl.name)
          },
        },
        {
          label: t('tbl.menu.duplicate_table'),
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+D',
          onClick: () => {
            setDupTarget(tbl)
            setDupName(`${tbl.name}${t('tbl.dup.suffix')}`)
            setDupIncludeData(true)
          },
        },
        {
          label: t('tbl.menu.copy_table_name'),
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(tbl.name)
            onToast(t('common.copied'), tbl.name, 'success')
          },
        },
        { separator: true },
        {
          label: t('tbl.menu.export_csv'),
          icon: <Download className="h-3.5 w-3.5" />,
          onClick: () => handleExport('csv', tbl),
        },
        {
          label: t('tbl.menu.export_json'),
          icon: <Download className="h-3.5 w-3.5" />,
          onClick: () => handleExport('json', tbl),
        },
        {
          label: t('tbl.menu.export_sql'),
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          onClick: () => handleExport('sql', tbl),
        },
        { separator: true },
        {
          label: t('tbl.menu.truncate_table'),
          icon: <Eraser className="h-3.5 w-3.5" />,
          danger: true,
          onClick: () => handleTruncate(tbl),
        },
        {
          label: t('tbl.menu.drop_table'),
          icon: <Trash2 className="h-3.5 w-3.5" />,
          shortcut: 'Del',
          danger: true,
          onClick: () => handleDropTable(tbl),
        },
      ],
    })
  }

  const openColumnHeaderMenu = (e: React.MouseEvent, col: ColumnInfo) => {
    e.preventDefault()
    e.stopPropagation()
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: t('tbl.menu.col_title', { name: col.name, type: col.udt_name }),
      items: [
        {
          label: t('tbl.menu.sort_asc'),
          icon: <ArrowUp className="h-3.5 w-3.5" />,
          onClick: () => {
            setOrderBy(col.name)
            setOrderDir('ASC')
          },
        },
        {
          label: t('tbl.menu.sort_desc'),
          icon: <ArrowDown className="h-3.5 w-3.5" />,
          onClick: () => {
            setOrderBy(col.name)
            setOrderDir('DESC')
          },
        },
        { separator: true },
        {
          label: t('tbl.menu.filter_col'),
          icon: <Filter className="h-3.5 w-3.5" />,
          onClick: () => applyQuickFilter(col.name, 'ILIKE', ''),
        },
        {
          label: t('tbl.menu.show_not_null'),
          icon: <Filter className="h-3.5 w-3.5" />,
          onClick: () => applyQuickFilter(col.name, 'IS NOT NULL'),
        },
        {
          label: t('tbl.menu.show_only_null'),
          icon: <Filter className="h-3.5 w-3.5" />,
          onClick: () => applyQuickFilter(col.name, 'IS NULL'),
        },
        { separator: true },
        {
          label: t('tbl.menu.copy_col_name'),
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(col.name)
            onToast(t('common.copied'), col.name, 'success')
          },
        },
        {
          label: t('tbl.menu.add_col'),
          icon: <Plus className="h-3.5 w-3.5" />,
          onClick: () => setAddColOpen(true),
        },
        {
          label: t('tbl.menu.drop_col'),
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onClick: () => handleDropColumn(col.name),
        },
      ],
    })
  }

  const openCellContextMenu = (e: React.MouseEvent, row: RowItem, col: ColumnInfo, currentVal: unknown) => {
    e.preventDefault()
    e.stopPropagation()
    const preview = formatCellPreview(currentVal)
    const buildRowInsertSql = () => {
      if (!selectedTable || !dataRes) return ''
      const cols = dataRes.columns.map((c) => `"${c.name}"`).join(', ')
      const vals = dataRes.columns
        .map((c) => {
          const v = row.data[c.name]
          if (v === null || v === undefined) return 'NULL'
          if (typeof v === 'number' || typeof v === 'boolean') return String(v)
          const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
          return `'${s.replace(/'/g, "''")}'`
        })
        .join(', ')
      return `INSERT INTO "${selectedTable.name}" (${cols}) VALUES (${vals});`
    }

    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${col.name}: ${preview.text.slice(0, 32)}`,
      items: [
        {
          label: t('tbl.menu.edit_cell'),
          icon: <Pencil className="h-3.5 w-3.5" />,
          shortcut: 'F2',
          onClick: () => {
            setEditingCell({ ctid: row.ctid, col: col.name })
            setEditingValue(preview.isNull ? '' : preview.text)
          },
        },
        {
          label: t('tbl.menu.open_json_editor'),
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          onClick: () =>
            setJsonEditor({
              ctid: row.ctid,
              col,
              value:
                currentVal === null || currentVal === undefined
                  ? ''
                  : typeof currentVal === 'object'
                    ? JSON.stringify(currentVal, null, 2)
                    : String(currentVal),
            }),
        },
        {
          label: t('tbl.menu.set_null'),
          icon: <Eraser className="h-3.5 w-3.5" />,
          disabled: !col.is_nullable,
          onClick: () => stageCellChange(row.ctid, col.name, null, row.data[col.name]),
        },
        { separator: true },
        {
          label: t('tbl.menu.copy_cell'),
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(preview.isNull ? '' : preview.text)
            onToast(t('common.copied'), t('tbl.toast.cell_copied'), 'success')
          },
        },
        {
          label: t('tbl.menu.copy_row_json'),
          icon: <Copy className="h-3.5 w-3.5" />,
          onClick: () => {
            navigator.clipboard.writeText(JSON.stringify(row.data, null, 2))
            onToast(t('common.copied'), t('tbl.toast.row_json_copied'), 'success')
          },
        },
        {
          label: t('tbl.menu.copy_row_sql'),
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          onClick: () => {
            navigator.clipboard.writeText(buildRowInsertSql())
            onToast(t('common.copied'), t('tbl.toast.row_sql_copied'), 'success')
          },
        },
        { separator: true },
        {
          label: t('tbl.menu.filter_by_value'),
          icon: <Filter className="h-3.5 w-3.5" />,
          onClick: () =>
            preview.isNull
              ? applyQuickFilter(col.name, 'IS NULL')
              : applyQuickFilter(col.name, '=', preview.text),
        },
        {
          label: t('tbl.menu.duplicate_row'),
          icon: <Plus className="h-3.5 w-3.5" />,
          onClick: () => handleDuplicateRow(row),
        },
        { separator: true },
        {
          label: pendingDeletes.has(row.ctid) ? t('tbl.menu.unmark_delete') : t('tbl.menu.delete_row'),
          icon: <Trash2 className="h-3.5 w-3.5" />,
          shortcut: 'Del',
          danger: !pendingDeletes.has(row.ctid),
          onClick: () => {
            setPendingDeletes((prev) => {
              const next = new Set(prev)
              if (next.has(row.ctid)) next.delete(row.ctid)
              else next.add(row.ctid)
              return next
            })
          },
        },
      ],
    })
  }

  if (!session.connected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-3">
        <Table2 className="h-10 w-10 text-muted-foreground" />
        <h3 className="font-semibold">{t('tbl.empty.disconnected_title')}</h3>
        <Button onClick={onGoToConnections}>{t('tbl.empty.go_connections')}</Button>
      </div>
    )
  }

  const cellPad =
    settings.grid_density === 'compact'
      ? 'px-2 py-0.5'
      : settings.grid_density === 'comfortable'
        ? 'px-3.5 py-2.5'
        : 'px-3 py-1.5'
  const cellBorder = settings.show_cell_borders ? 'border-r' : ''

  return (
    <div className="flex h-full min-h-0">
      {/* Left Table Explorer Column */}
      <div className="w-60 border-r bg-muted/10 flex flex-col shrink-0">
        <div className="h-14 px-3 flex items-center justify-between border-b shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate font-mono-code">{session.database}</p>
            <p className="text-[10px] text-muted-foreground">{t('tbl.sidebar.object_count', { count: tables.length })}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onRefreshTables} title={t('tbl.action.refresh_shortcut')}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button variant="default" size="icon" className="h-7 w-7" onClick={() => setNewTableOpen(true)} title={t('tbl.action.new_table')}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="p-2 space-y-1.5 border-b shrink-0">
          {schemas.length > 1 && (
            <select
              value={schemaFilter}
              onChange={(e) => setSchemaFilter(e.target.value)}
              className="w-full h-7 px-2 text-xs bg-background border border-input rounded-md font-mono-code"
            >
              <option value="__ALL__">{t('tbl.sidebar.all_schemas')}</option>
              {schemas.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="h-3 w-3 absolute left-2.5 top-2 text-muted-foreground" />
            <Input
              placeholder={t('tbl.sidebar.search_placeholder')}
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              className="h-7 pl-7 text-xs"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 p-1.5">
          {filteredTables.length === 0 ? (
            <div className="p-4 text-center space-y-2">
              <p className="text-xs text-muted-foreground">{t('tbl.sidebar.no_tables')}</p>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setNewTableOpen(true)}>
                <Plus className="h-3 w-3 mr-1" /> {t('tbl.sidebar.new_table_short')}
              </Button>
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredTables.map((tbl) => {
                const isSelected = selectedTable?.schema === tbl.schema && selectedTable?.name === tbl.name
                return (
                  <button
                    key={`${tbl.schema}.${tbl.name}`}
                    type="button"
                    onClick={() => onSelectTable(tbl)}
                    onContextMenu={(e) => openTableListMenu(e, tbl)}
                    className={`w-full flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-secondary text-secondary-foreground font-medium'
                        : 'hover:bg-accent/60 text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {tbl.table_type === 'VIEW' ? (
                        <Eye className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <Table2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                      )}
                      <span className="truncate font-mono-code">{tbl.name}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground shrink-0">{tbl.size_pretty}</span>
                  </button>
                )
              })}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Right Main Data / Structure Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {!selectedTable ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <Table2 className="h-12 w-12 text-muted-foreground/60" />
            <h3 className="font-semibold text-base">{t('tbl.empty.select_title')}</h3>
            <p className="text-sm text-muted-foreground max-w-md">
              {t('tbl.empty.select_desc_before')} <strong>{t('tbl.empty.select_desc_strong')}</strong> {t('tbl.empty.select_desc_after')}
            </p>
            <Button onClick={() => setNewTableOpen(true)}>
              <Plus className="h-4 w-4 mr-1.5" />
              {t('tbl.action.new_table')}
            </Button>
          </div>
        ) : (
          <>
            <div className="h-14 px-4 border-b flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Table2 className="h-4 w-4 text-primary shrink-0" />
                <h2 className="font-semibold text-sm font-mono-code truncate">
                  {selectedTable.schema}.{selectedTable.name}
                </h2>
                {dataRes && (
                  <Badge variant="secondary" className="text-[11px] shrink-0">
                    {t('tbl.header.row_count', {
                      count: dataRes.total_count.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US'),
                    })}
                  </Badge>
                )}
                {dataRes && (
                  <span className="text-[11px] text-muted-foreground hidden lg:inline">
                    {dataRes.execution_ms} ms
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex rounded-md border bg-muted/40 p-0.5 mr-1">
                  <button
                    type="button"
                    onClick={() => setTab('data')}
                    className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                      tab === 'data' ? 'bg-background shadow-sm font-medium' : 'text-muted-foreground'
                    }`}
                  >
                    {t('tbl.tab.data')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('structure')}
                    className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                      tab === 'structure' ? 'bg-background shadow-sm font-medium' : 'text-muted-foreground'
                    }`}
                  >
                    {t('tbl.tab.structure')}
                  </button>
                </div>

                {tab === 'data' && (
                  <>
                    <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setImportOpen(true)}>
                      <Upload className="h-3.5 w-3.5 mr-1" />
                      {t('tbl.action.import')}
                    </Button>
                    <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setExportOpen(true)}>
                      <Download className="h-3.5 w-3.5 mr-1" />
                      {t('tbl.action.export')}
                    </Button>
                    <Button size="sm" className="h-8 text-xs" onClick={() => setAddRowOpen(true)}>
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      {t('tbl.action.add_row')}
                    </Button>
                  </>
                )}
              </div>
            </div>

            {tab === 'data' ? (
              <>
                <div className="px-3 py-2 border-b bg-muted/20 flex items-center gap-2 shrink-0 flex-wrap">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      setOffset(0)
                      loadData({ offset: 0, quickSearch })
                    }}
                    className="relative flex-1 min-w-[180px] max-w-xs"
                  >
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      ref={searchInputRef}
                      placeholder={t('tbl.toolbar.quick_search')}
                      value={quickSearch}
                      onChange={(e) => setQuickSearch(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </form>

                  <Button
                    variant={showFilters || filters.length > 0 ? 'secondary' : 'outline'}
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setShowFilters(!showFilters)}
                  >
                    <Filter className="h-3.5 w-3.5 mr-1" />
                    {t('tbl.toolbar.filter')} {filters.length > 0 ? `(${filters.length})` : ''}
                  </Button>

                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => loadData()} title={t('tbl.action.refresh_shortcut')}>
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                  </Button>

                  {selectedRows.size > 0 && (
                    <Button
                      variant="destructive"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => {
                        setPendingDeletes((prev) => {
                          const next = new Set(prev)
                          selectedRows.forEach((id) => next.add(id))
                          return next
                        })
                        setSelectedRows(new Set())
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      {t('tbl.toolbar.delete_selected', { count: selectedRows.size })}
                    </Button>
                  )}

                  <span className="ml-auto text-[11px] text-muted-foreground hidden md:inline">
                    {t('tbl.toolbar.hint')}
                  </span>
                </div>

                {showFilters && dataRes && (
                  <div className="px-3 py-2 border-b bg-muted/40 space-y-2 shrink-0">
                    {filters.map((f, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={f.column}
                          onChange={(e) =>
                            setFilters((prev) => prev.map((x, i) => (i === idx ? { ...x, column: e.target.value } : x)))
                          }
                          className="h-7 px-2 text-xs font-mono-code bg-background border border-input rounded-md"
                        >
                          {dataRes.columns.map((c) => (
                            <option key={c.name} value={c.name}>{c.name}</option>
                          ))}
                        </select>
                        <select
                          value={f.operator}
                          onChange={(e) =>
                            setFilters((prev) => prev.map((x, i) => (i === idx ? { ...x, operator: e.target.value } : x)))
                          }
                          className="h-7 px-2 text-xs bg-background border border-input rounded-md"
                        >
                          {OPERATORS.map((op) => (
                            <option key={op} value={op}>{op}</option>
                          ))}
                        </select>
                        {f.operator !== 'IS NULL' && f.operator !== 'IS NOT NULL' && (
                          <Input
                            value={f.value}
                            onChange={(e) =>
                              setFilters((prev) => prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))
                            }
                            placeholder={t('tbl.filter.value_placeholder')}
                            className="h-7 text-xs flex-1 max-w-xs"
                          />
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setFilters((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() =>
                          setFilters((prev) => [
                            ...prev,
                            { column: dataRes.columns[0]?.name || '', operator: 'ILIKE', value: '' },
                          ])
                        }
                      >
                        <Plus className="h-3 w-3 mr-1" /> {t('tbl.filter.add_condition')}
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          setOffset(0)
                          loadData({ offset: 0, filters })
                        }}
                      >
                        {t('tbl.filter.apply')}
                      </Button>
                      {filters.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setFilters([])
                            setOffset(0)
                            loadData({ offset: 0, filters: [] })
                          }}
                        >
                          {t('tbl.filter.clear')}
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-auto relative">
                  {loadingData && !dataRes ? (
                    <div className="flex items-center justify-center h-full">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                  ) : dataRes && dataRes.columns.length > 0 ? (
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-muted">
                        <tr>
                          <th className={`w-9 px-2 py-2 border-b ${cellBorder} text-center`}>
                            <input
                              type="checkbox"
                              checked={dataRes.rows.length > 0 && selectedRows.size === dataRes.rows.length}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRows(new Set(dataRes.rows.map((r) => r.ctid)))
                                } else {
                                  setSelectedRows(new Set())
                                }
                              }}
                            />
                          </th>
                          {dataRes.columns.map((col) => (
                            <th
                              key={col.name}
                              onClick={() => toggleSort(col.name)}
                              onContextMenu={(e) => openColumnHeaderMenu(e, col)}
                              className={`px-3 py-2 border-b ${cellBorder} text-left cursor-pointer hover:bg-accent/70 whitespace-nowrap select-none`}
                            >
                              <div className="flex items-center gap-1.5">
                                {col.is_primary_key && <KeyRound className="h-3 w-3 text-amber-500 shrink-0" />}
                                <span className="font-semibold font-mono-code">{col.name}</span>
                                {orderBy === col.name &&
                                  (orderDir === 'ASC' ? (
                                    <ArrowUp className="h-3 w-3 text-primary" />
                                  ) : (
                                    <ArrowDown className="h-3 w-3 text-primary" />
                                  ))}
                              </div>
                              <div className="text-[10px] font-normal text-muted-foreground font-mono-code">
                                {col.udt_name}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dataRes.rows.length === 0 ? (
                          <tr>
                            <td colSpan={dataRes.columns.length + 1} className="p-10 text-center text-muted-foreground">
                              {t('tbl.grid.empty')}{' '}
                              <button
                                type="button"
                                className="text-primary underline"
                                onClick={() => setAddRowOpen(true)}
                              >
                                {t('tbl.grid.add_row_link')}
                              </button>
                            </td>
                          </tr>
                        ) : (
                          dataRes.rows.map((row, rIdx) => {
                            const isDeleted = pendingDeletes.has(row.ctid)
                            const isSelected = selectedRows.has(row.ctid)
                            const rowPatch = pendingUpdates[row.ctid] || {}
                            const stripeBg = settings.striped_rows && rIdx % 2 === 1 ? 'bg-muted/20' : ''
                            return (
                              <tr
                                key={row.ctid}
                                className={`border-b transition-colors ${
                                  isDeleted
                                    ? 'bg-destructive/15 line-through opacity-60'
                                    : isSelected
                                      ? 'bg-primary/10'
                                      : `${stripeBg} hover:bg-accent/40`
                                }`}
                              >
                                <td className={`px-2 py-1 ${cellBorder} text-center bg-muted/20`}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={(e) => {
                                      setSelectedRows((prev) => {
                                        const next = new Set(prev)
                                        if (e.target.checked) next.add(row.ctid)
                                        else next.delete(row.ctid)
                                        return next
                                      })
                                    }}
                                  />
                                </td>
                                {dataRes.columns.map((col) => {
                                  const isModified = Object.prototype.hasOwnProperty.call(rowPatch, col.name)
                                  const val = isModified ? rowPatch[col.name] : row.data[col.name]
                                  const preview = formatCellPreview(val)
                                  const isEditing = editingCell?.ctid === row.ctid && editingCell?.col === col.name

                                  if (isEditing) {
                                    return (
                                      <td key={col.name} className={`p-0 ${cellBorder} bg-background`}>
                                        <input
                                          autoFocus
                                          value={editingValue}
                                          onChange={(e) => setEditingValue(e.target.value)}
                                          onBlur={() => commitInlineEdit(row, col)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitInlineEdit(row, col)
                                            if (e.key === 'Escape') setEditingCell(null)
                                          }}
                                          className="w-full h-8 px-2 text-xs font-mono-code bg-background outline-none ring-2 ring-primary"
                                        />
                                      </td>
                                    )
                                  }

                                  return (
                                    <td
                                      key={col.name}
                                      onContextMenu={(e) => openCellContextMenu(e, row, col, val)}
                                      onDoubleClick={() => {
                                        if (isDeleted) return
                                        const dt = `${col.data_type} ${col.udt_name}`.toLowerCase()
                                        if (dt.includes('json') || preview.text.length > 80) {
                                          setJsonEditor({
                                            ctid: row.ctid,
                                            col,
                                            value:
                                              val === null || val === undefined
                                                ? ''
                                                : typeof val === 'object'
                                                  ? JSON.stringify(val, null, 2)
                                                  : String(val),
                                          })
                                        } else {
                                          setEditingCell({ ctid: row.ctid, col: col.name })
                                          setEditingValue(preview.isNull ? '' : preview.text)
                                        }
                                      }}
                                      title={preview.text}
                                      className={`${cellPad} ${cellBorder} font-mono-code max-w-[260px] truncate cursor-cell ${
                                        isModified ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-medium' : ''
                                      }`}
                                    >
                                      {preview.isNull ? (
                                        <span className="italic text-muted-foreground/60">NULL</span>
                                      ) : preview.isJson ? (
                                        <span className="text-sky-600 dark:text-sky-400">{preview.text}</span>
                                      ) : (
                                        preview.text
                                      )}
                                    </td>
                                  )
                                })}
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  ) : null}
                </div>

                {stagedCount > 0 && (
                  <div className="px-4 py-2 border-t bg-amber-500/15 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 text-xs">
                      <Badge variant="warning">{t('tbl.staged.pending_count', { count: stagedCount })}</Badge>
                      <span className="text-muted-foreground">
                        {t('tbl.staged.summary', {
                          updates: Object.keys(pendingUpdates).length,
                          deletes: pendingDeletes.size,
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearStaged}>
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        {t('tbl.staged.revert')}
                      </Button>
                      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => handleApplyStaged(true)}>
                        {t('tbl.staged.preview_sql')}
                      </Button>
                      <Button size="sm" className="h-7 text-xs" onClick={() => handleApplyStaged(false)} disabled={saving}>
                        {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                        {t('tbl.staged.save_shortcut')}
                      </Button>
                    </div>
                  </div>
                )}

                {dataRes && (
                  <div className="h-10 px-4 border-t bg-muted/20 flex items-center justify-between text-xs shrink-0">
                    <div className="text-muted-foreground">
                      {dataRes.total_count === 0
                        ? t('tbl.pagination.zero')
                        : t('tbl.pagination.range', {
                            from: offset + 1,
                            to: Math.min(offset + dataRes.rows.length, dataRes.total_count),
                            total: dataRes.total_count.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US'),
                          })}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={limit}
                        onChange={(e) => {
                          setLimit(Number(e.target.value))
                          setOffset(0)
                        }}
                        className="h-7 px-2 text-xs bg-background border border-input rounded-md"
                      >
                        <option value={50}>{t('tbl.pagination.page_size', { count: 50 })}</option>
                        <option value={100}>{t('tbl.pagination.page_size', { count: 100 })}</option>
                        <option value={250}>{t('tbl.pagination.page_size', { count: 250 })}</option>
                        <option value={500}>{t('tbl.pagination.page_size', { count: 500 })}</option>
                      </select>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        disabled={offset === 0}
                        onClick={() => setOffset(Math.max(0, offset - limit))}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        disabled={offset + limit >= dataRes.total_count}
                        onClick={() => setOffset(offset + limit)}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <ScrollArea className="flex-1 p-4">
                {loadingStruct || !structure ? (
                  <div className="flex justify-center p-10">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : (
                  <div className="max-w-4xl space-y-6">
                    <div className="flex items-center justify-between flex-wrap gap-2 bg-muted/40 p-3 rounded-lg border">
                      <div className="text-xs text-muted-foreground space-x-3">
                        <span>{t('tbl.struct.size')} <strong className="text-foreground">{structure.size_pretty}</strong></span>
                        <span>{t('tbl.struct.estimated_rows')} <strong className="text-foreground">{structure.estimated_rows}</strong></span>
                        <span>Primary Key: <strong className="text-foreground font-mono-code">{structure.primary_keys.join(', ') || t('common.none')}</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setDupTarget(selectedTable)
                            setDupName(`${selectedTable.name}${t('tbl.dup.suffix')}`)
                          }}
                        >
                          <Copy className="h-3 w-3 mr-1" /> {t('tbl.struct.duplicate')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setRenameTarget(selectedTable)
                            setRenameValue(selectedTable.name)
                          }}
                        >
                          <Pencil className="h-3 w-3 mr-1" /> {t('common.rename')}
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => handleTruncate()}>
                          {t('tbl.struct.truncate')}
                        </Button>
                        <Button variant="destructive" size="sm" className="h-7 text-xs" onClick={() => handleDropTable()}>
                          <Trash2 className="h-3 w-3 mr-1" /> {t('tbl.struct.drop_table')}
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-lg border overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40 border-b">
                        <div className="flex items-center gap-2">
                          <Columns3 className="h-4 w-4 text-primary" />
                          <h3 className="font-semibold text-sm">{t('tbl.struct.columns_count', { count: structure.columns.length })}</h3>
                        </div>
                        <Button size="sm" className="h-7 text-xs" onClick={() => setAddColOpen(true)}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> {t('tbl.struct.add_col')}
                        </Button>
                      </div>
                      <table className="w-full text-xs">
                        <thead className="bg-muted/20 border-b">
                          <tr>
                            <th className="px-4 py-2 text-left">{t('common.name')}</th>
                            <th className="px-4 py-2 text-left">{t('tbl.struct.col_type')}</th>
                            <th className="px-4 py-2 text-left">NULL?</th>
                            <th className="px-4 py-2 text-left">{t('tbl.struct.col_default')}</th>
                            <th className="px-4 py-2 text-right">{t('tbl.struct.col_action')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {structure.columns.map((c) => (
                            <tr
                              key={c.name}
                              onContextMenu={(e) => openColumnHeaderMenu(e, c)}
                              className="hover:bg-accent/40 cursor-pointer"
                            >
                              <td className="px-4 py-2 font-mono-code font-medium flex items-center gap-1.5">
                                {c.is_primary_key && <KeyRound className="h-3.5 w-3.5 text-amber-500" />}
                                {c.name}
                              </td>
                              <td className="px-4 py-2 font-mono-code text-muted-foreground">{c.udt_name}</td>
                              <td className="px-4 py-2">{c.is_nullable ? t('common.yes') : <Badge variant="secondary">NOT NULL</Badge>}</td>
                              <td className="px-4 py-2 font-mono-code text-muted-foreground">{c.default_value || '—'}</td>
                              <td className="px-4 py-2 text-right">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive hover:text-destructive"
                                  onClick={() => handleDropColumn(c.name)}
                                  title={t('tbl.menu.drop_col')}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-lg border overflow-hidden">
                      <div className="px-4 py-2.5 bg-muted/40 border-b">
                        <h3 className="font-semibold text-sm">{t('tbl.struct.indexes_count', { count: structure.indexes.length })}</h3>
                      </div>
                      <div className="p-3 space-y-2">
                        {structure.indexes.length === 0 ? (
                          <p className="text-xs text-muted-foreground">{t('tbl.struct.no_indexes')}</p>
                        ) : (
                          structure.indexes.map((idx) => (
                            <div key={idx.name} className="rounded border bg-card p-2.5">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-mono-code font-medium text-xs">{idx.name}</span>
                                {idx.is_primary && <Badge variant="warning">PRIMARY</Badge>}
                                {idx.is_unique && !idx.is_primary && <Badge variant="secondary">UNIQUE</Badge>}
                              </div>
                              <code className="text-[11px] font-mono-code text-muted-foreground break-all">
                                {idx.definition}
                              </code>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {structure.foreign_keys.length > 0 && (
                      <div className="rounded-lg border overflow-hidden">
                        <div className="px-4 py-2.5 bg-muted/40 border-b flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-primary" />
                          <h3 className="font-semibold text-sm">{t('tbl.struct.fks_count', { count: structure.foreign_keys.length })}</h3>
                        </div>
                        <div className="p-3 space-y-2 text-xs font-mono-code">
                          {structure.foreign_keys.map((fk) => (
                            <div key={fk.constraint_name} className="flex items-center gap-2 p-2 rounded border bg-card">
                              <span>{fk.column_name}</span>
                              <span className="text-muted-foreground">→</span>
                              <span className="text-primary">{fk.foreign_schema}.{fk.foreign_table}.{fk.foreign_column}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </ScrollArea>
            )}
          </>
        )}
      </div>

      {/* New Table Wizard */}
      <NewTableDialog
        open={newTableOpen}
        schema={schemaFilter === '__ALL__' ? schemas[0] || 'public' : schemaFilter}
        engine={session.engine}
        existingTables={tables.map((t) => t.name)}
        onOpenChange={setNewTableOpen}
        onToast={onToast}
        onCreated={async (tableName) => {
          await onRefreshTables()
          onSelectTable({
            schema: schemaFilter === '__ALL__' ? schemas[0] || 'public' : schemaFilter,
            name: tableName,
            table_type: 'BASE TABLE',
            estimated_rows: 0,
            size_pretty: '0 B',
            size_bytes: 0,
          })
        }}
      />

      {/* Add Row Dialog */}
      <Dialog open={addRowOpen} onOpenChange={setAddRowOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('tbl.menu.add_row')}</DialogTitle>
            <DialogDescription>
              {t('tbl.add_row.desc')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {dataRes?.columns.map((col) => (
              <div key={col.name} className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-mono-code">
                    {col.name} <span className="text-muted-foreground font-normal">({col.udt_name})</span>
                  </Label>
                  {col.is_nullable && (
                    <label className="text-[11px] text-muted-foreground flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!addRowNulls[col.name]}
                        onChange={(e) => setAddRowNulls({ ...addRowNulls, [col.name]: e.target.checked })}
                      />
                      NULL
                    </label>
                  )}
                </div>
                <Input
                  disabled={!!addRowNulls[col.name]}
                  placeholder={
                    col.default_value
                      ? t('tbl.add_row.default_placeholder', { value: col.default_value })
                      : col.is_nullable
                        ? t('tbl.add_row.nullable_placeholder')
                        : t('tbl.add_row.required_placeholder')
                  }
                  value={addRowValues[col.name] || ''}
                  onChange={(e) => setAddRowValues({ ...addRowValues, [col.name]: e.target.value })}
                  className="h-9 text-xs font-mono-code"
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddRowOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleAddRow} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('tbl.add_row.submit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* JSON / Long Text Editor Modal */}
      <Dialog open={!!jsonEditor} onOpenChange={(o) => !o && setJsonEditor(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-mono-code">{t('tbl.json.title', { name: jsonEditor?.col.name ?? '' })}</DialogTitle>
            <DialogDescription>{t('tbl.json.type', { type: jsonEditor?.col.data_type ?? '' })}</DialogDescription>
          </DialogHeader>
          <Textarea
            value={jsonEditor?.value || ''}
            onChange={(e) => jsonEditor && setJsonEditor({ ...jsonEditor, value: e.target.value })}
            className="min-h-[240px] font-mono-code text-xs"
          />
          <DialogFooter className="sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!jsonEditor) return
                const row = dataRes?.rows.find((r) => r.ctid === jsonEditor.ctid)
                if (row) stageCellChange(jsonEditor.ctid, jsonEditor.col.name, null, row.data[jsonEditor.col.name])
                setJsonEditor(null)
              }}
            >
              {t('tbl.json.set_null')}
            </Button>
            <div className="flex gap-2">
              {jsonEditor?.col.data_type.toLowerCase().includes('json') && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    try {
                      const pretty = JSON.stringify(JSON.parse(jsonEditor.value), null, 2)
                      setJsonEditor({ ...jsonEditor, value: pretty })
                    } catch {
                      onToast(t('tbl.toast.invalid_json'), t('tbl.toast.invalid_json_desc'), 'destructive')
                    }
                  }}
                >
                  {t('tbl.json.format')}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  if (!jsonEditor) return
                  const row = dataRes?.rows.find((r) => r.ctid === jsonEditor.ctid)
                  if (row) {
                    const parsed = parseValueForColumn(jsonEditor.value, jsonEditor.col)
                    stageCellChange(jsonEditor.ctid, jsonEditor.col.name, parsed, row.data[jsonEditor.col.name])
                  }
                  setJsonEditor(null)
                }}
              >
                {t('common.apply')}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SQL Preview Dialog */}
      <Dialog open={previewSqlOpen} onOpenChange={setPreviewSqlOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('tbl.preview.title')}</DialogTitle>
            <DialogDescription>{t('tbl.preview.desc')}</DialogDescription>
          </DialogHeader>
          <pre className="p-3 rounded-md bg-muted font-mono-code text-xs overflow-auto max-h-[360px] whitespace-pre-wrap">
            {previewSqlList.join('\n')}
          </pre>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewSqlOpen(false)}>{t('common.close')}</Button>
            <Button
              onClick={async () => {
                setPreviewSqlOpen(false)
                await handleApplyStaged(false)
              }}
            >
              {t('tbl.preview.confirm_save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Dialog */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('tbl.export.title')}</DialogTitle>
            <DialogDescription>
              {t('tbl.export.desc', { name: selectedTable?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="outline" className="h-20 flex-col gap-1" onClick={() => handleExport('csv')}>
              <Download className="h-5 w-5" />
              <span className="text-xs font-semibold">CSV</span>
            </Button>
            <Button variant="outline" className="h-20 flex-col gap-1" onClick={() => handleExport('json')}>
              <Download className="h-5 w-5" />
              <span className="text-xs font-semibold">JSON</span>
            </Button>
            <Button variant="outline" className="h-20 flex-col gap-1" onClick={() => handleExport('sql')}>
              <Download className="h-5 w-5" />
              <span className="text-xs font-semibold">SQL INSERT</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Import Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('tbl.import.title')}</DialogTitle>
            <DialogDescription>
              {t('tbl.import.desc', { name: selectedTable?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Button
              variant={importFormat === 'json' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setImportFormat('json')}
            >
              JSON
            </Button>
            <Button
              variant={importFormat === 'csv' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setImportFormat('csv')}
            >
              CSV
            </Button>
          </div>
          <Textarea
            value={importContent}
            onChange={(e) => setImportContent(e.target.value)}
            placeholder={
              importFormat === 'json'
                ? t('tbl.import.json_placeholder')
                : t('tbl.import.csv_placeholder')
            }
            className="min-h-[180px] font-mono-code text-xs"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleImport} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('tbl.action.import')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Column Dialog */}
      <Dialog open={addColOpen} onOpenChange={setAddColOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('tbl.menu.add_col')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">{t('tbl.add_col.name')}</Label>
              <Input
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder={t('tbl.add_col.name_placeholder')}
                className="mt-1 font-mono-code h-9"
              />
            </div>
            <div>
              <Label className="text-xs">{t('tbl.add_col.type')}</Label>
              <select
                value={newColType}
                onChange={(e) => setNewColType(e.target.value)}
                className="mt-1 w-full h-9 px-3 text-sm bg-background border border-input rounded-md font-mono-code"
              >
                {['TEXT', 'VARCHAR(255)', 'INTEGER', 'BIGINT', 'NUMERIC(12,2)', 'BOOLEAN', 'DATE', 'TIMESTAMPTZ', 'UUID', 'JSONB'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">{t('tbl.add_col.default')}</Label>
              <Input
                value={newColDefault}
                onChange={(e) => setNewColDefault(e.target.value)}
                placeholder={t('tbl.add_col.default_placeholder')}
                className="mt-1 font-mono-code h-9"
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={newColNullable}
                onChange={(e) => setNewColNullable(e.target.checked)}
              />
              {t('tbl.add_col.nullable')}
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddColOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleAddColumn} disabled={saving}>{t('tbl.add_col.submit')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Table Dialog */}
      <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('tbl.rename.title')}</DialogTitle>
            <DialogDescription className="font-mono-code">{renameTarget?.name}</DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="font-mono-code h-9"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRenameTable()
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>{t('common.cancel')}</Button>
            <Button onClick={handleRenameTable}>{t('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Table Dialog */}
      <Dialog open={!!dupTarget} onOpenChange={(o) => !o && setDupTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('tbl.dup.title')}</DialogTitle>
            <DialogDescription className="font-mono-code">{dupTarget?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">{t('tbl.dup.new_name')}</Label>
              <Input
                value={dupName}
                onChange={(e) => setDupName(e.target.value)}
                className="mt-1 font-mono-code h-9"
                autoFocus
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={dupIncludeData}
                onChange={(e) => setDupIncludeData(e.target.checked)}
              />
              {t('tbl.dup.include_data')}
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupTarget(null)}>{t('common.cancel')}</Button>
            <Button onClick={handleDuplicateTable} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('common.copy')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
