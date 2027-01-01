import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Copy,
  Database,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Table2,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { getEngineMeta, type ActiveSessionInfo, type DatabaseInfo } from '@/types'
import type { ContextMenuState } from '@/components/ui/context-menu'

interface Props {
  session: ActiveSessionInfo
  databases: DatabaseInfo[]
  loading: boolean
  newTrigger?: number
  onRefresh: () => Promise<void>
  onSwitchDatabase: (name: string) => Promise<void>
  onGoToConnections: () => void
  onGoToTables: () => void
  onOpenSql: (sql: string) => void
  onContextMenu: (state: ContextMenuState) => void
  onToast: (title: string, description?: string, variant?: 'default' | 'success' | 'destructive') => void
}

export default function DatabasesPanel({
  session,
  databases,
  loading,
  newTrigger,
  onRefresh,
  onSwitchDatabase,
  onGoToConnections,
  onGoToTables,
  onOpenSql,
  onContextMenu,
  onToast,
}: Props) {
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [encoding, setEncoding] = useState('UTF8')
  const [template, setTemplate] = useState('template0')
  const [owner, setOwner] = useState('')
  const [comment, setComment] = useState('')
  const [creating, setCreating] = useState(false)

  const [renameTarget, setRenameTarget] = useState<DatabaseInfo | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)

  const [dropTarget, setDropTarget] = useState<DatabaseInfo | null>(null)
  const [dropForce, setDropForce] = useState(true)
  const [dropConfirmText, setDropConfirmText] = useState('')
  const [dropping, setDropping] = useState(false)

  useEffect(() => {
    if (newTrigger && newTrigger > 0 && session.connected) {
      setCreateOpen(true)
    }
  }, [newTrigger, session.connected])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return databases
    return databases.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.owner.toLowerCase().includes(q),
    )
  }, [databases, search])

  const previewSql = useMemo(() => {
    const n = newName.trim() || 'yeni_veritabani'
    if (session.engine === 'sqlite') {
      return `-- SQLite dosyası: fili_data/databases/${n.endsWith('.db') ? n : `${n}.db`}`
    }
    if (session.engine === 'mysql' || session.engine === 'mariadb') {
      return `CREATE DATABASE \`${n}\` CHARACTER SET utf8mb4;`
    }
    if (session.engine === 'mssql') {
      return `CREATE DATABASE [${n}];`
    }
    if (session.engine === 'clickhouse') {
      return `CREATE DATABASE \`${n}\`;`
    }
    const opts: string[] = []
    if (owner.trim()) opts.push(`OWNER = "${owner.trim()}"`)
    if (encoding.trim()) opts.push(`ENCODING = '${encoding.trim()}'`)
    if (template.trim() && session.engine === 'postgres') opts.push(`TEMPLATE = "${template.trim()}"`)
    return `CREATE DATABASE "${n}"${opts.length ? ` WITH ${opts.join(' ')}` : ''};`
  }, [newName, owner, encoding, template, session.engine])

  const handleCreate = async () => {
    if (!newName.trim()) {
      onToast('Eksik bilgi', 'Veritabanı adı boş olamaz.', 'destructive')
      return
    }
    setCreating(true)
    try {
      const res = await api.createDatabase({
        name: newName.trim(),
        encoding: encoding.trim() || undefined,
        template: template.trim() || undefined,
        owner: owner.trim() || undefined,
        comment: comment.trim() || undefined,
      })
      onToast('Veritabanı oluşturuldu', res.message, 'success')
      setCreateOpen(false)
      setNewName('')
      setComment('')
      await onRefresh()
    } catch (e) {
      onToast('Oluşturulamadı', (e as Error).message, 'destructive')
    } finally {
      setCreating(false)
    }
  }

  const handleRename = async () => {
    if (!renameTarget || !renameValue.trim()) return
    setRenaming(true)
    try {
      const res = await api.renameDatabase(renameTarget.name, renameValue.trim())
      onToast('Adı güncellendi', res.message, 'success')
      setRenameTarget(null)
      await onRefresh()
    } catch (e) {
      onToast('Yeniden adlandırılamadı', (e as Error).message, 'destructive')
    } finally {
      setRenaming(false)
    }
  }

  const handleDrop = async () => {
    if (!dropTarget) return
    if (dropConfirmText.trim() !== dropTarget.name) {
      onToast('Onay eşleşmiyor', 'Silmek için veritabanı adını tam olarak yazın.', 'destructive')
      return
    }
    setDropping(true)
    try {
      const res = await api.dropDatabase(dropTarget.name, dropForce)
      onToast('Veritabanı silindi', res.message, 'success')
      setDropTarget(null)
      setDropConfirmText('')
      await onRefresh()
    } catch (e) {
      onToast('Silinemedi', (e as Error).message, 'destructive')
    } finally {
      setDropping(false)
    }
  }

  const openDbContextMenu = (e: React.MouseEvent, db: DatabaseInfo) => {
    e.preventDefault()
    e.stopPropagation()
    const isCurrent = session.database === db.name
    const isProtected = db.is_template || ['postgres', 'mysql', 'master', 'system'].includes(db.name)
    onContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: db.name,
      items: [
        {
          label: isCurrent ? 'Tabloları Görüntüle' : 'Bu Veritabanına Geç',
          icon: isCurrent ? <Table2 className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />,
          shortcut: 'Enter',
          disabled: db.is_template && !isCurrent,
          onClick: () => (isCurrent ? onGoToTables() : onSwitchDatabase(db.name)),
        },
        {
          label: 'SQL Editöründe Aç',
          icon: <Terminal className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+4',
          onClick: async () => {
            if (!isCurrent && !db.is_template) {
              await onSwitchDatabase(db.name)
            }
            onOpenSql(`-- Aktif Veritabanı: ${db.name}\nSELECT 1;`)
          },
        },
        { separator: true },
        {
          label: 'Veritabanı Adını Düzenle',
          icon: <Pencil className="h-3.5 w-3.5" />,
          shortcut: 'F2',
          disabled: isProtected || (isCurrent && session.engine !== 'sqlite'),
          onClick: () => {
            setRenameTarget(db)
            setRenameValue(db.name)
          },
        },
        {
          label: 'Adı Kopyala',
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+C',
          onClick: () => {
            navigator.clipboard.writeText(db.name)
            onToast('Kopyalandı', `${db.name} panoya kopyalandı.`, 'success')
          },
        },
        {
          label: 'Yeni Veritabanı Oluştur',
          icon: <Plus className="h-3.5 w-3.5" />,
          shortcut: 'Ctrl+N',
          onClick: () => setCreateOpen(true),
        },
        {
          label: 'Listeyi Yenile',
          icon: <RefreshCw className="h-3.5 w-3.5" />,
          shortcut: 'F5',
          onClick: () => onRefresh(),
        },
        { separator: true },
        {
          label: 'Veritabanını Sil',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          shortcut: 'Del',
          danger: true,
          disabled: isProtected || (isCurrent && session.engine !== 'sqlite'),
          onClick: () => {
            setDropTarget(db)
            setDropConfirmText('')
          },
        },
      ],
    })
  }

  if (!session.connected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-3">
        <Database className="h-10 w-10 text-muted-foreground" />
        <h3 className="font-semibold">Veritabanlarını görmek için önce bağlanın</h3>
        <p className="text-sm text-muted-foreground max-w-sm">
          Bağlantılar panelinden herhangi bir SQL sunucusuna veya SQLite dosyasına bağlandıktan sonra veritabanlarını yönetebilirsiniz.
        </p>
        <Button onClick={onGoToConnections}>Bağlantılara Git</Button>
      </div>
    )
  }

  const engineMeta = getEngineMeta(session.engine)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4 border-b shrink-0 gap-3">
        <Database className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">Veritabanları</h2>
        <Badge variant="outline" style={{ borderColor: engineMeta.badgeColor }}>
          {engineMeta.shortLabel}
        </Badge>
        <Badge variant="secondary" className="text-xs">{databases.length} adet</Badge>
        <div className="ml-auto flex items-center gap-2">
          <Input
            placeholder="Veritabanı ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-52 text-xs"
          />
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={onRefresh} title="Yenile (F5)">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button size="sm" className="h-8" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            Yeni Veritabanı
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="max-w-5xl space-y-2.5">
          <p className="text-xs text-muted-foreground mb-1">
            İpucu: Veritabanına çift tıklayarak geçiş yapabilir, <strong>sağ tıklayarak</strong> yeniden adlandırma, silme ve SQL kısayollarına erişebilirsiniz.
          </p>
          {filtered.map((db) => {
            const isCurrent = session.database === db.name
            const isProtected = db.is_template || ['postgres', 'mysql', 'master', 'system'].includes(db.name)
            return (
              <div
                key={db.name}
                onContextMenu={(e) => openDbContextMenu(e, db)}
                onDoubleClick={() => {
                  if (!isCurrent && !db.is_template) onSwitchDatabase(db.name)
                  else if (isCurrent) onGoToTables()
                }}
                className={`flex items-center justify-between gap-4 rounded-lg border p-4 transition-colors hover:bg-accent/40 cursor-pointer ${
                  isCurrent ? 'border-primary/60 bg-primary/5' : 'bg-card'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`p-2 rounded-md ${isCurrent ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                    <Database className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-sm font-mono-code truncate">{db.name}</h3>
                      {isCurrent && <Badge variant="success">Aktif</Badge>}
                      {db.is_template && <Badge variant="outline">Sistem / Şablon</Badge>}
                    </div>
                    <div className="flex items-center gap-4 mt-1.5 text-xs text-muted-foreground flex-wrap">
                      <span>Sahip: <strong className="text-foreground font-normal">{db.owner}</strong></span>
                      <span>Kodlama: <strong className="text-foreground font-normal">{db.encoding}</strong></span>
                      <span className="inline-flex items-center gap-1">
                        <HardDrive className="h-3 w-3" /> {db.size_pretty}
                      </span>
                      {session.engine === 'postgres' && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" /> {db.active_connections} bağlantı
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {!isCurrent && !db.is_template && (
                    <Button size="sm" variant="secondary" className="h-8 text-xs" onClick={() => onSwitchDatabase(db.name)}>
                      Geçiş Yap
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  )}
                  {(!isCurrent || session.engine === 'sqlite') && !isProtected && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="Adını Düzenle (F2)"
                        onClick={() => {
                          setRenameTarget(db)
                          setRenameValue(db.name)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        title="Veritabanını Sil (Del)"
                        onClick={() => {
                          setDropTarget(db)
                          setDropConfirmText('')
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </ScrollArea>

      {/* Create Database Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Yeni Veritabanı Oluştur ({engineMeta.label})</DialogTitle>
            <DialogDescription>
              SQL yazmadan saniyeler içinde yeni bir veritabanı oluşturun.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-xs">Veritabanı Adı *</Label>
              <Input
                placeholder={session.engine === 'sqlite' ? 'ornek_proje.db' : 'ornek_proje_db'}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 font-mono-code h-9"
                autoFocus
              />
            </div>
            {session.engine === 'postgres' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Karakter Kodlaması</Label>
                    <select
                      className="mt-1 w-full h-9 px-3 py-1 text-sm bg-background border border-input rounded-md"
                      value={encoding}
                      onChange={(e) => setEncoding(e.target.value)}
                    >
                      <option value="UTF8">UTF8 (Önerilen)</option>
                      <option value="SQL_ASCII">SQL_ASCII</option>
                      <option value="LATIN1">LATIN1</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Şablon (Template)</Label>
                    <select
                      className="mt-1 w-full h-9 px-3 py-1 text-sm bg-background border border-input rounded-md"
                      value={template}
                      onChange={(e) => setTemplate(e.target.value)}
                    >
                      <option value="template0">template0 (Temiz)</option>
                      <option value="template1">template1</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Sahip / Owner (İsteğe Bağlı)</Label>
                  <Input
                    placeholder={session.username || 'postgres'}
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    className="mt-1 font-mono-code h-9"
                  />
                </div>
              </>
            )}
            <div className="rounded-md bg-muted/60 p-3 border">
              <p className="text-[11px] font-medium text-muted-foreground mb-1">Oluşturulacak SQL Önizlemesi</p>
              <code className="text-xs font-mono-code break-all">{previewSql}</code>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>İptal</Button>
            <Button onClick={handleCreate} disabled={creating}>
              {creating && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Oluştur
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Database Dialog */}
      <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Veritabanı Adını Düzenle</DialogTitle>
            <DialogDescription>
              <strong className="font-mono-code text-foreground">{renameTarget?.name}</strong> için yeni ad girin:
            </DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="font-mono-code h-9"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRename()
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>İptal</Button>
            <Button onClick={handleRename} disabled={renaming || !renameValue.trim()}>
              {renaming && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Drop Database Confirmation Dialog */}
      <Dialog open={!!dropTarget} onOpenChange={(o) => !o && setDropTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive">Veritabanını Sil</DialogTitle>
            <DialogDescription>
              Bu işlem geri alınamaz! <strong className="text-foreground font-mono-code">{dropTarget?.name}</strong> veritabanı ve içindeki tüm tablolar kalıcı olarak silinecek.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {session.engine !== 'sqlite' && (
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={dropForce}
                  onChange={(e) => setDropForce(e.target.checked)}
                />
                Aktif bağlantıları zorla sonlandır
              </label>
            )}
            <div>
              <Label className="text-xs">
                Onaylamak için <span className="font-mono-code font-bold">{dropTarget?.name}</span> yazın:
              </Label>
              <Input
                value={dropConfirmText}
                onChange={(e) => setDropConfirmText(e.target.value)}
                placeholder={dropTarget?.name}
                className="mt-1 font-mono-code h-9"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDropTarget(null)}>Vazgeç</Button>
            <Button
              variant="destructive"
              onClick={handleDrop}
              disabled={dropping || dropConfirmText.trim() !== dropTarget?.name}
            >
              {dropping && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Kalıcı Olarak Sil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
