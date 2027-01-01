import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { getEngineMeta, type NewColumnSpec, type SqlEngine } from '@/types'

const SQL_TYPES = [
  'SERIAL',
  'BIGSERIAL',
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'NUMERIC(12,2)',
  'REAL',
  'DOUBLE PRECISION',
  'TEXT',
  'VARCHAR(255)',
  'VARCHAR(100)',
  'BOOLEAN',
  'DATE',
  'TIME',
  'TIMESTAMP',
  'TIMESTAMPTZ',
  'UUID',
  'JSONB',
  'JSON',
  'BYTEA',
]

interface Props {
  open: boolean
  schema: string
  engine: SqlEngine
  existingTables: string[]
  onOpenChange: (open: boolean) => void
  onCreated: (tableName: string) => Promise<void>
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

const defaultColumns = (): NewColumnSpec[] => [
  { name: 'id', data_type: 'SERIAL', is_nullable: false, is_primary_key: true, is_unique: false, default_value: '' },
  { name: 'ad', data_type: 'VARCHAR(255)', is_nullable: false, is_primary_key: false, is_unique: false, default_value: '' },
  { name: 'olusturma_tarihi', data_type: 'TIMESTAMPTZ', is_nullable: true, is_primary_key: false, is_unique: false, default_value: 'NOW()' },
]

export default function NewTableDialog({
  open,
  schema,
  engine,
  existingTables,
  onOpenChange,
  onCreated,
  onToast,
}: Props) {
  const [tableName, setTableName] = useState('')
  const [comment, setComment] = useState('')
  const [columns, setColumns] = useState<NewColumnSpec[]>(defaultColumns())
  const [previewSql, setPreviewSql] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(async () => {
      if (!tableName.trim() || columns.length === 0) {
        setPreviewSql('')
        return
      }
      try {
        const res = await api.createTable({
          schema,
          table_name: tableName.trim(),
          columns,
          comment: comment.trim() || undefined,
          preview_only: true,
          engine,
        })
        setPreviewSql(res.sql)
      } catch {
        setPreviewSql('')
      }
    }, 150)
    return () => clearTimeout(timer)
  }, [open, schema, engine, tableName, columns, comment])

  const updateCol = (idx: number, patch: Partial<NewColumnSpec>) => {
    setColumns((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)))
  }

  const addCol = () => {
    setColumns((prev) => [
      ...prev,
      {
        name: `sutun_${prev.length + 1}`,
        data_type: 'TEXT',
        is_nullable: true,
        is_primary_key: false,
        is_unique: false,
        default_value: '',
      },
    ])
  }

  const removeCol = (idx: number) => {
    setColumns((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleCreate = async () => {
    if (!tableName.trim()) {
      onToast('Eksik bilgi', 'Tablo adı zorunludur.', 'destructive')
      return
    }
    setCreating(true)
    try {
      const res = await api.createTable({
        schema,
        table_name: tableName.trim(),
        columns,
        comment: comment.trim() || undefined,
        engine,
      })
      onToast('Tablo oluşturuldu', res.message || `${tableName} eklendi.`, 'success')
      const createdName = tableName.trim()
      setTableName('')
      setComment('')
      setColumns(defaultColumns())
      onOpenChange(false)
      await onCreated(createdName)
    } catch (e) {
      onToast('Tablo oluşturulamadı', (e as Error).message, 'destructive')
    } finally {
      setCreating(false)
    }
  }

  const meta = getEngineMeta(engine)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>Yeni Tablo Oluştur ({schema})</span>
            <Badge variant="outline" style={{ borderColor: meta.badgeColor }}>
              {meta.label}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Sütunları tanımlayın; seçtiğiniz veri tipleri aktif SQL motorunun ({meta.label}) sözdizimine otomatik uyarlanır.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Tablo Adı *</Label>
              <Input
                placeholder="kullanicilar, urunler, siparisler..."
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className="mt-1 font-mono-code h-9"
                autoFocus
              />
            </div>
            <div>
              <Label className="text-xs">Açıklama (İsteğe Bağlı)</Label>
              <Input
                placeholder="Bu tablo ne saklar?"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="mt-1 h-9"
              />
            </div>
          </div>

          <div className="rounded-md border overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-b">
              <span className="text-xs font-medium">Sütunlar ({columns.length})</span>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={addCol}>
                <Plus className="h-3.5 w-3.5 mr-1" />
                Sütun Ekle
              </Button>
            </div>
            <div className="overflow-x-auto max-h-[280px]">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 text-left">Sütun Adı</th>
                    <th className="px-2 py-2 text-left">Veri Tipi</th>
                    <th className="px-2 py-2 text-center" title="Primary Key">PK</th>
                    <th className="px-2 py-2 text-center">Boş (NULL)</th>
                    <th className="px-2 py-2 text-center">Tekil</th>
                    <th className="px-2 py-2 text-left">Varsayılan (Default)</th>
                    <th className="px-2 py-2 text-left">Referans Tablo</th>
                    <th className="px-2 py-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {columns.map((col, idx) => (
                    <tr key={idx}>
                      <td className="p-1.5">
                        <Input
                          value={col.name}
                          onChange={(e) => updateCol(idx, { name: e.target.value })}
                          className="h-8 text-xs font-mono-code min-w-[120px]"
                        />
                      </td>
                      <td className="p-1.5">
                        <select
                          value={col.data_type}
                          onChange={(e) => updateCol(idx, { data_type: e.target.value })}
                          className="h-8 px-2 text-xs font-mono-code bg-background border border-input rounded-md"
                        >
                          {SQL_TYPES.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={col.is_primary_key}
                          onChange={(e) =>
                            updateCol(idx, {
                              is_primary_key: e.target.checked,
                              is_nullable: e.target.checked ? false : col.is_nullable,
                            })
                          }
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={col.is_nullable}
                          disabled={col.is_primary_key}
                          onChange={(e) => updateCol(idx, { is_nullable: e.target.checked })}
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={col.is_unique}
                          disabled={col.is_primary_key}
                          onChange={(e) => updateCol(idx, { is_unique: e.target.checked })}
                        />
                      </td>
                      <td className="p-1.5">
                        <Input
                          value={col.default_value || ''}
                          onChange={(e) => updateCol(idx, { default_value: e.target.value })}
                          placeholder="NOW(), 0, 'aktif'"
                          className="h-8 text-xs font-mono-code min-w-[120px]"
                        />
                      </td>
                      <td className="p-1.5">
                        <div className="flex gap-1">
                          <select
                            value={col.references_table || ''}
                            onChange={(e) =>
                              updateCol(idx, {
                                references_table: e.target.value,
                                references_column: e.target.value ? col.references_column || 'id' : '',
                              })
                            }
                            className="h-8 px-1.5 text-[11px] font-mono-code bg-background border border-input rounded-md max-w-[100px]"
                          >
                            <option value="">Yok</option>
                            {existingTables.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          {col.references_table && (
                            <Input
                              value={col.references_column || 'id'}
                              onChange={(e) => updateCol(idx, { references_column: e.target.value })}
                              className="h-8 text-[11px] font-mono-code w-14"
                              placeholder="id"
                            />
                          )}
                        </div>
                      </td>
                      <td className="p-1.5 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => removeCol(idx)}
                          disabled={columns.length <= 1}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {previewSql && (
            <div className="rounded-md bg-muted/60 border p-3">
              <p className="text-[11px] font-medium text-muted-foreground mb-1">
                Canlı {meta.shortLabel} DDL Önizlemesi
              </p>
              <pre className="text-xs font-mono-code whitespace-pre-wrap">{previewSql}</pre>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>İptal</Button>
          <Button onClick={handleCreate} disabled={creating}>
            {creating && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
            Tabloyu Oluştur
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
