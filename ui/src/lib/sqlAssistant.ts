import type { ColumnInfo, SqlEngine, TableInfo } from '@/types'

export type TokenType =
  | 'word'
  | 'string'
  | 'quoted_ident'
  | 'backtick_ident'
  | 'bracket_ident'
  | 'number'
  | 'operator'
  | 'punct'
  | 'comment'
  | 'unclosed_string'
  | 'unclosed_ident'
  | 'unclosed_comment'

export interface SqlToken {
  type: TokenType
  value: string
  upper: string
  start: number
  end: number
  line: number
  col: number
}

export interface SqlFix {
  label: string
  apply: (sql: string) => string
}

export interface SqlDiagnostic {
  id: string
  severity: 'error' | 'warning' | 'info'
  code: string
  title: string
  message: string
  line: number
  col: number
  start: number
  end: number
  fix?: SqlFix
  fromRuntime?: boolean
}

export interface SqlCompletionItem {
  label: string
  insertText: string
  kind: 'table' | 'column' | 'keyword' | 'function' | 'snippet' | 'type'
  detail: string
  documentation?: string
  cursorBack?: number
}

export interface SqlSchemaContext {
  tables: TableInfo[]
  columnsByTable: Record<string, ColumnInfo[]>
}

export interface DialectReference {
  engine: SqlEngine
  label: string
  identQuote: string
  pagination: string
  autoIncrement: string
  currentTime: string
  nullCoalesce: string
  stringConcat: string
  caseInsensitiveLike: string
  tips: string[]
}

const COMMON_KEYWORDS = [
  'SELECT', 'DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL',
  'AS', 'ON', 'JOIN', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL OUTER JOIN', 'CROSS JOIN',
  'GROUP BY', 'HAVING', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'FETCH', 'NEXT',
  'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
  'CREATE TABLE', 'CREATE TABLE IF NOT EXISTS', 'CREATE INDEX', 'CREATE VIEW', 'CREATE DATABASE',
  'ALTER TABLE', 'ADD COLUMN', 'DROP COLUMN', 'RENAME TO', 'DROP TABLE', 'DROP TABLE IF EXISTS',
  'TRUNCATE TABLE', 'WITH', 'UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'BETWEEN', 'LIKE', 'EXISTS',
  'PRIMARY KEY', 'FOREIGN KEY', 'REFERENCES', 'UNIQUE', 'DEFAULT', 'CHECK', 'CONSTRAINT',
  'BEGIN', 'COMMIT', 'ROLLBACK', 'EXPLAIN', 'ANALYZE', 'CAST', 'COALESCE', 'NULLIF',
]

const ENGINE_KEYWORDS: Record<SqlEngine, string[]> = {
  postgres: ['ILIKE', 'RETURNING', 'ON CONFLICT', 'DO NOTHING', 'DO UPDATE SET', 'LATERAL', 'WINDOW', 'OVER', 'PARTITION BY', 'GENERATE_SERIES', 'SERIAL', 'BIGSERIAL', 'GENERATED ALWAYS AS IDENTITY', 'JSONB', 'TIMESTAMPTZ', 'UUID'],
  cockroachdb: ['ILIKE', 'RETURNING', 'UPSERT INTO', 'ON CONFLICT', 'DO NOTHING', 'DO UPDATE SET', 'OVER', 'PARTITION BY', 'AS OF SYSTEM TIME', 'UUID', 'JSONB', 'TIMESTAMPTZ'],
  mysql: ['AUTO_INCREMENT', 'ON DUPLICATE KEY UPDATE', 'SHOW TABLES', 'SHOW DATABASES', 'SHOW COLUMNS FROM', 'DESCRIBE', 'ENGINE=InnoDB', 'CHARSET=utf8mb4', 'STRAIGHT_JOIN', 'REGEXP', 'REPLACE INTO'],
  mariadb: ['AUTO_INCREMENT', 'ON DUPLICATE KEY UPDATE', 'RETURNING', 'SHOW TABLES', 'SHOW DATABASES', 'DESCRIBE', 'ENGINE=InnoDB', 'CHARSET=utf8mb4', 'REGEXP', 'REPLACE INTO'],
  sqlite: ['AUTOINCREMENT', 'WITHOUT ROWID', 'STRICT', 'PRAGMA', 'ON CONFLICT', 'RETURNING', 'GLOB', 'VACUUM', 'ATTACH DATABASE', 'REPLACE INTO'],
  mssql: ['TOP', 'IDENTITY(1,1)', 'NVARCHAR', 'DATETIME2', 'UNIQUEIDENTIFIER', 'GO', 'DECLARE', 'OUTPUT', 'MERGE', 'CROSS APPLY', 'OUTER APPLY', 'NOLOCK', 'OPTION', 'OFFSET 0 ROWS FETCH NEXT'],
  clickhouse: ['ENGINE = MergeTree()', 'ORDER BY', 'PARTITION BY', 'PRIMARY KEY', 'SETTINGS', 'FINAL', 'PREWHERE', 'ARRAY JOIN', 'GLOBAL IN', 'SAMPLE', 'FORMAT JSON', 'ALTER TABLE', 'OPTIMIZE TABLE', 'MATERIALIZED VIEW'],
}

const ENGINE_FUNCTIONS: Record<SqlEngine, { name: string; sig: string; desc: string }[]> = {
  postgres: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'MIN', sig: 'MIN(col)', desc: 'En küçük değer' },
    { name: 'MAX', sig: 'MAX(col)', desc: 'En büyük değer' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değeri döndürür' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat (TIMESTAMPTZ)' },
    { name: 'DATE_TRUNC', sig: "DATE_TRUNC('day', col)", desc: 'Tarihi belirli hassasiyete yuvarlar' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Grup satırlarını metin olarak birleştirir' },
    { name: 'JSONB_BUILD_OBJECT', sig: "JSONB_BUILD_OBJECT('k', v)", desc: 'JSONB nesnesi oluşturur' },
    { name: 'LOWER', sig: 'LOWER(col)', desc: 'Küçük harfe çevirir' },
    { name: 'UPPER', sig: 'UPPER(col)', desc: 'Büyük harfe çevirir' },
    { name: 'TRIM', sig: 'TRIM(col)', desc: 'Baş ve sondaki boşlukları siler' },
    { name: 'CAST', sig: 'CAST(expr AS type)', desc: 'Veri tipi dönüşümü' },
    { name: 'ROW_NUMBER', sig: 'ROW_NUMBER() OVER (ORDER BY col)', desc: 'Pencere sıra numarası' },
  ],
  cockroachdb: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli zaman damgası' },
    { name: 'GEN_RANDOM_UUID', sig: 'gen_random_uuid()', desc: 'Rastgele UUID üretir' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Metin birleştirme' },
    { name: 'CAST', sig: 'CAST(expr AS type)', desc: 'Tip dönüşümü' },
  ],
  mysql: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer döndürür' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat' },
    { name: 'CONCAT', sig: 'CONCAT(a, b)', desc: 'Metinleri birleştirir' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col SEPARATOR ', ')", desc: 'Grup değerlerini birleştirir' },
    { name: 'DATE_FORMAT', sig: "DATE_FORMAT(col, '%Y-%m-%d')", desc: 'Tarihi biçimlendirir' },
    { name: 'JSON_EXTRACT', sig: "JSON_EXTRACT(col, '$.key')", desc: 'JSON alanını okur' },
    { name: 'CAST', sig: 'CAST(expr AS CHAR)', desc: 'Tip dönüşümü' },
  ],
  mariadb: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat' },
    { name: 'CONCAT', sig: 'CONCAT(a, b)', desc: 'Metinleri birleştirir' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col SEPARATOR ', ')", desc: 'Grup değerlerini birleştirir' },
    { name: 'CAST', sig: 'CAST(expr AS CHAR)', desc: 'Tip dönüşümü' },
  ],
  sqlite: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer' },
    { name: 'DATETIME', sig: "datetime('now')", desc: 'Geçerli UTC tarih/saat' },
    { name: 'STRFTIME', sig: "strftime('%Y-%m-%d', col)", desc: 'Tarih biçimlendirici' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col, ', ')", desc: 'Grup metin birleştirici' },
    { name: 'JSON_EXTRACT', sig: "json_extract(col, '$.key')", desc: 'JSON alanı okur' },
    { name: 'TYPEOF', sig: 'typeof(col)', desc: 'SQLite depolama sınıfını döndürür' },
  ],
  mssql: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer' },
    { name: 'ISNULL', sig: 'ISNULL(a, b)', desc: 'NULL ise alternatif değer (T-SQL)' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'GETDATE', sig: 'GETDATE()', desc: 'Geçerli sunucu tarih/saati' },
    { name: 'SYSDATETIME', sig: 'SYSDATETIME()', desc: 'Yüksek hassasiyetli tarih/saat' },
    { name: 'DATEADD', sig: 'DATEADD(day, -7, GETDATE())', desc: 'Tarihe süre ekler' },
    { name: 'DATEDIFF', sig: 'DATEDIFF(day, start_col, end_col)', desc: 'İki tarih arası fark' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Grup değerlerini birleştirir' },
    { name: 'NEWID', sig: 'NEWID()', desc: 'Benzersiz UNIQUEIDENTIFIER üretir' },
    { name: 'CONVERT', sig: 'CONVERT(NVARCHAR(50), col)', desc: 'T-SQL tip dönüştürme' },
  ],
  clickhouse: [
    { name: 'count', sig: 'count()', desc: 'Satır sayısını döndürür' },
    { name: 'sum', sig: 'sum(col)', desc: 'Toplam değer' },
    { name: 'avg', sig: 'avg(col)', desc: 'Ortalama değer' },
    { name: 'uniqExact', sig: 'uniqExact(col)', desc: 'Kesin benzersiz sayı' },
    { name: 'ifNull', sig: 'ifNull(a, b)', desc: 'NULL ise alternatif değer' },
    { name: 'coalesce', sig: 'coalesce(a, b)', desc: 'İlk NULL olmayan değer' },
    { name: 'now', sig: 'now()', desc: 'Geçerli zaman damgası' },
    { name: 'toStartOfDay', sig: 'toStartOfDay(col)', desc: 'Günün başlangıcına yuvarlar' },
    { name: 'groupArray', sig: 'groupArray(col)', desc: 'Grup değerlerini diziye toplar' },
    { name: 'formatReadableSize', sig: 'formatReadableSize(bytes)', desc: 'Okunabilir boyut biçimi' },
  ],
}

const ENGINE_TYPES: Record<SqlEngine, string[]> = {
  postgres: ['INTEGER', 'BIGINT', 'SMALLINT', 'SERIAL', 'BIGSERIAL', 'TEXT', 'VARCHAR(255)', 'BOOLEAN', 'NUMERIC(12,2)', 'DOUBLE PRECISION', 'DATE', 'TIMESTAMP', 'TIMESTAMPTZ', 'UUID', 'JSONB', 'BYTEA'],
  cockroachdb: ['INT8', 'INT4', 'STRING', 'VARCHAR(255)', 'BOOL', 'DECIMAL(12,2)', 'FLOAT8', 'DATE', 'TIMESTAMPTZ', 'UUID', 'JSONB', 'BYTES'],
  mysql: ['INT', 'BIGINT', 'SMALLINT', 'TINYINT(1)', 'VARCHAR(255)', 'TEXT', 'LONGTEXT', 'DECIMAL(12,2)', 'DOUBLE', 'BOOLEAN', 'DATE', 'DATETIME', 'TIMESTAMP', 'JSON', 'BLOB'],
  mariadb: ['INT', 'BIGINT', 'SMALLINT', 'TINYINT(1)', 'VARCHAR(255)', 'TEXT', 'DECIMAL(12,2)', 'DOUBLE', 'BOOLEAN', 'DATE', 'DATETIME', 'TIMESTAMP', 'JSON', 'UUID'],
  sqlite: ['INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC', 'DATETIME', 'BOOLEAN'],
  mssql: ['INT', 'BIGINT', 'SMALLINT', 'BIT', 'NVARCHAR(255)', 'NVARCHAR(MAX)', 'VARCHAR(255)', 'DECIMAL(12,2)', 'FLOAT', 'DATE', 'DATETIME2', 'UNIQUEIDENTIFIER', 'VARBINARY(MAX)'],
  clickhouse: ['UInt64', 'UInt32', 'Int64', 'Int32', 'Float64', 'Decimal(12,2)', 'String', 'LowCardinality(String)', 'Bool', 'Date', 'DateTime', 'DateTime64(3)', 'UUID', 'Nullable(String)', 'Array(String)'],
}

const KEYWORD_TYPOS: Record<string, string> = {
  SLECT: 'SELECT',
  SELEC: 'SELECT',
  SELCT: 'SELECT',
  SELCET: 'SELECT',
  SLCT: 'SELECT',
  SELET: 'SELECT',
  SELECTT: 'SELECT',
  FORM: 'FROM',
  FOMR: 'FROM',
  FRM: 'FROM',
  FRO: 'FROM',
  FROMM: 'FROM',
  WEHRE: 'WHERE',
  WHER: 'WHERE',
  WHRE: 'WHERE',
  WERE: 'WHERE',
  WHEREE: 'WHERE',
  UPDAT: 'UPDATE',
  UDPATE: 'UPDATE',
  UPADTE: 'UPDATE',
  UPDAET: 'UPDATE',
  INSRET: 'INSERT',
  INSRT: 'INSERT',
  INSET: 'INSERT',
  ISNERT: 'INSERT',
  DELET: 'DELETE',
  DELTE: 'DELETE',
  DLEETE: 'DELETE',
  DELEET: 'DELETE',
  GRUOP: 'GROUP',
  GORUP: 'GROUP',
  GROP: 'GROUP',
  ODER: 'ORDER',
  ORDR: 'ORDER',
  OREDR: 'ORDER',
  TABEL: 'TABLE',
  TABL: 'TABLE',
  TABELE: 'TABLE',
  DATABSE: 'DATABASE',
  DATABAE: 'DATABASE',
  DATBASE: 'DATABASE',
  VALUS: 'VALUES',
  VALES: 'VALUES',
  VLAUES: 'VALUES',
  VAULES: 'VALUES',
  CREAT: 'CREATE',
  CRETAE: 'CREATE',
  CERATE: 'CREATE',
  CRAETE: 'CREATE',
  DROOP: 'DROP',
  DORP: 'DROP',
  ALETR: 'ALTER',
  ATLER: 'ALTER',
  JION: 'JOIN',
  JON: 'JOIN',
  INNNER: 'INNER',
  INER: 'INNER',
  OUTTER: 'OUTER',
  HAVNG: 'HAVING',
  HAVIG: 'HAVING',
  HAVIN: 'HAVING',
  DISTICT: 'DISTINCT',
  DISINCT: 'DISTINCT',
  DISTNCT: 'DISTINCT',
  LIMTI: 'LIMIT',
  LIMT: 'LIMIT',
  LIIMT: 'LIMIT',
  OFSET: 'OFFSET',
  OFFST: 'OFFSET',
  TRUNCAT: 'TRUNCATE',
  TRNCATE: 'TRUNCATE',
  RNEAME: 'RENAME',
  RENAM: 'RENAME',
  EXSITS: 'EXISTS',
  EXITS: 'EXISTS',
  BETWEN: 'BETWEEN',
  BETEEN: 'BETWEEN',
  DEFUALT: 'DEFAULT',
  DEFAUT: 'DEFAULT',
  PRIMRY: 'PRIMARY',
  PRIAMRY: 'PRIMARY',
  FOREGIN: 'FOREIGN',
  FORIEGN: 'FOREIGN',
  REFERNCES: 'REFERENCES',
  CONSTRANT: 'CONSTRAINT',
  UNIQE: 'UNIQUE',
  UNQIUE: 'UNIQUE',
  VARCHR: 'VARCHAR',
  VARCAHR: 'VARCHAR',
  INTEGR: 'INTEGER',
  INTGER: 'INTEGER',
  BOOLEN: 'BOOLEAN',
  BOLEAN: 'BOOLEAN',
  TIMESTMP: 'TIMESTAMP',
  COALSECE: 'COALESCE',
  REUTRNING: 'RETURNING',
  RETUNING: 'RETURNING',
}

export function getDialectReference(engine: SqlEngine): DialectReference {
  switch (engine) {
    case 'mysql':
    case 'mariadb':
      return {
        engine,
        label: engine === 'mysql' ? 'MySQL' : 'MariaDB',
        identQuote: '`tablo_adi`',
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'INT AUTO_INCREMENT PRIMARY KEY',
        currentTime: 'NOW()',
        nullCoalesce: 'IFNULL(a, b) / COALESCE(a, b)',
        stringConcat: "CONCAT(a, ' ', b)",
        caseInsensitiveLike: 'LIKE (varsayılan utf8mb4_ci duyarsız)',
        tips: [
          'Tanımlayıcılar için ters tırnak (`...`) kullanılır.',
          'PostgreSQL `ILIKE` ve `::tip` yerine `LIKE` ve `CAST(x AS CHAR)` kullanın.',
          'Metin birleştirme için `||` yerine `CONCAT()` kullanın.',
        ],
      }
    case 'sqlite':
      return {
        engine,
        label: 'SQLite',
        identQuote: '"tablo_adi"',
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'INTEGER PRIMARY KEY AUTOINCREMENT',
        currentTime: 'CURRENT_TIMESTAMP',
        nullCoalesce: 'COALESCE(a, b) / IFNULL(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: 'LIKE (ASCII duyarsız)',
        tips: [
          'SQLite `TRUNCATE TABLE` desteklemez; yerine `DELETE FROM tablo;` kullanılır.',
          '`NOW()` yerine `CURRENT_TIMESTAMP` veya `datetime(\'now\')` kullanın.',
          'Otomatik artan anahtar için `INTEGER PRIMARY KEY AUTOINCREMENT` gerekir.',
        ],
      }
    case 'mssql':
      return {
        engine,
        label: 'Microsoft SQL Server (T-SQL)',
        identQuote: '[tablo_adi]',
        pagination: 'SELECT TOP 100 ... / OFFSET 0 ROWS FETCH NEXT 100 ROWS ONLY',
        autoIncrement: 'INT IDENTITY(1,1) PRIMARY KEY',
        currentTime: 'GETDATE() / SYSDATETIME()',
        nullCoalesce: 'ISNULL(a, b) / COALESCE(a, b)',
        stringConcat: "CONCAT(a, ' ', b) / a + ' ' + b",
        caseInsensitiveLike: 'LIKE (varsayılan CI collation)',
        tips: [
          'T-SQL `LIMIT` yerine `SELECT TOP N` veya `ORDER BY ... OFFSET 0 ROWS FETCH NEXT N ROWS ONLY` kullanır.',
          'Tanımlayıcılar `[sütun]` köşeli parantez ile çevrelenir.',
          'Unicode metinlerde `NVARCHAR` ve `N\'metin\'` öneki önerilir.',
        ],
      }
    case 'clickhouse':
      return {
        engine,
        label: 'ClickHouse',
        identQuote: '`tablo_adi` / "tablo_adi"',
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'Yok (UInt64 / UUID kullanın)',
        currentTime: 'now()',
        nullCoalesce: 'ifNull(a, b) / coalesce(a, b)',
        stringConcat: "concat(a, ' ', b)",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          '`CREATE TABLE` ifadesi mutlaka `ENGINE = MergeTree() ORDER BY ...` içermelidir.',
          'Satır güncelleme/silme işlemleri `ALTER TABLE t UPDATE/DELETE ... WHERE ...` ile yapılır.',
          'Fonksiyon adları büyük/küçük harfe duyarlı olabilir (`ifNull`, `groupArray`, `now`).',
        ],
      }
    case 'cockroachdb':
      return {
        engine,
        label: 'CockroachDB',
        identQuote: '"tablo_adi"',
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'UUID DEFAULT gen_random_uuid() / unique_rowid()',
        currentTime: 'NOW()',
        nullCoalesce: 'COALESCE(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          'PostgreSQL uyumlu sözdizimi kullanır; ek olarak `UPSERT INTO` destekler.',
          'Dağıtık ölçekleme için `SERIAL` yerine `UUID DEFAULT gen_random_uuid()` önerilir.',
        ],
      }
    default:
      return {
        engine: 'postgres',
        label: 'PostgreSQL',
        identQuote: '"tablo_adi"',
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'GENERATED ALWAYS AS IDENTITY / SERIAL',
        currentTime: 'NOW() / CURRENT_TIMESTAMP',
        nullCoalesce: 'COALESCE(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          'Tanımlayıcılar için çift tırnak (`"..."`), metinler için tek tırnak (`\'...\'`) kullanılır.',
          '`IFNULL` yerine `COALESCE`, `AUTO_INCREMENT` yerine `SERIAL` veya `IDENTITY` kullanın.',
          '`RETURNING *` ile INSERT/UPDATE/DELETE sonrası etkilenen satırları hemen görebilirsiniz.',
        ],
      }
  }
}

export function quoteIdentForEngine(engine: SqlEngine, name: string): string {
  if (/^[a-z_][a-z0-9_]*$/.test(name)) return name
  if (engine === 'mysql' || engine === 'mariadb' || engine === 'clickhouse') {
    return '`' + name.replace(/`/g, '``') + '`'
  }
  if (engine === 'mssql') {
    return '[' + name.replace(/\]/g, ']]') + ']'
  }
  return '"' + name.replace(/"/g, '""') + '"'
}

export function qualifyTableForEngine(engine: SqlEngine, table: TableInfo): string {
  const qTable = quoteIdentForEngine(engine, table.name)
  if (
    !table.schema ||
    table.schema === 'main' ||
    (engine === 'postgres' && table.schema === 'public') ||
    (engine === 'cockroachdb' && table.schema === 'public') ||
    (engine === 'mssql' && table.schema === 'dbo') ||
    engine === 'mysql' ||
    engine === 'mariadb' ||
    engine === 'clickhouse'
  ) {
    return qTable
  }
  return `${quoteIdentForEngine(engine, table.schema)}.${qTable}`
}

export function buildTableSnippet(
  engine: SqlEngine,
  table: TableInfo,
  columns: ColumnInfo[],
  kind: 'select' | 'insert' | 'update' | 'delete',
): string {
  const tbl = qualifyTableForEngine(engine, table)
  const colNames = columns.length > 0 ? columns.map((c) => quoteIdentForEngine(engine, c.name)) : ['*']
  const pkCol = columns.find((c) => c.is_primary_key)?.name || columns[0]?.name || 'id'
  const qPk = quoteIdentForEngine(engine, pkCol)

  if (kind === 'select') {
    const colList = columns.length > 0 && columns.length <= 10 ? colNames.join(', ') : '*'
    if (engine === 'mssql') {
      return `SELECT TOP 100 ${colList}\nFROM ${tbl};`
    }
    return `SELECT ${colList}\nFROM ${tbl}\nLIMIT 100;`
  }

  if (kind === 'insert') {
    const editable = columns.filter((c) => !(c.is_primary_key && (c.default_value?.toLowerCase().includes('nextval') || c.default_value?.toLowerCase().includes('identity'))))
    const targetCols = editable.length > 0 ? editable : columns
    const colsStr = targetCols.length > 0 ? targetCols.map((c) => quoteIdentForEngine(engine, c.name)).join(', ') : 'sutun1, sutun2'
    const valsStr = targetCols.length > 0
      ? targetCols
          .map((c) => {
            const dt = c.data_type.toLowerCase()
            if (dt.includes('int') || dt.includes('num') || dt.includes('dec') || dt.includes('float') || dt.includes('double')) return '0'
            if (dt.includes('bool') || dt === 'bit') return engine === 'mssql' ? '1' : 'TRUE'
            return `'deger'`
          })
          .join(', ')
      : "'deger1', 'deger2'"
    return `INSERT INTO ${tbl} (${colsStr})\nVALUES (${valsStr});`
  }

  if (kind === 'update') {
    const nonPk = columns.find((c) => !c.is_primary_key)?.name || columns[0]?.name || 'sutun'
    const qSet = quoteIdentForEngine(engine, nonPk)
    if (engine === 'clickhouse') {
      return `ALTER TABLE ${tbl}\nUPDATE ${qSet} = 'yeni_deger'\nWHERE ${qPk} = 1;`
    }
    return `UPDATE ${tbl}\nSET ${qSet} = 'yeni_deger'\nWHERE ${qPk} = 1;`
  }

  if (engine === 'clickhouse') {
    return `ALTER TABLE ${tbl}\nDELETE WHERE ${qPk} = 1;`
  }
  return `DELETE FROM ${tbl}\nWHERE ${qPk} = 1;`
}

export function getLineColAt(text: string, index: number): { line: number; col: number } {
  let line = 1
  let col = 1
  const clamped = Math.max(0, Math.min(index, text.length))
  for (let i = 0; i < clamped; i++) {
    if (text[i] === '\n') {
      line++
      col = 1
    } else {
      col++
    }
  }
  return { line, col }
}

export function tokenizeSql(sql: string, engine: SqlEngine): SqlToken[] {
  const tokens: SqlToken[] = []
  let i = 0
  let line = 1
  let col = 1
  const len = sql.length

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (sql[i] === '\n') {
        line++
        col = 1
      } else {
        col++
      }
      i++
    }
  }

  const allowBackslashEscape = engine === 'mysql' || engine === 'mariadb' || engine === 'clickhouse'

  while (i < len) {
    const ch = sql[i]

    if (/\s/.test(ch)) {
      advance()
      continue
    }

    const start = i
    const startLine = line
    const startCol = col

    // Line comment --
    if (ch === '-' && sql[i + 1] === '-') {
      while (i < len && sql[i] !== '\n') advance()
      const value = sql.slice(start, i)
      tokens.push({ type: 'comment', value, upper: value, start, end: i, line: startLine, col: startCol })
      continue
    }

    // MySQL / MariaDB # line comment
    if (ch === '#' && (engine === 'mysql' || engine === 'mariadb')) {
      while (i < len && sql[i] !== '\n') advance()
      const value = sql.slice(start, i)
      tokens.push({ type: 'comment', value, upper: value, start, end: i, line: startLine, col: startCol })
      continue
    }

    // Block comment /* ... */
    if (ch === '/' && sql[i + 1] === '*') {
      advance(2)
      let closed = false
      while (i < len) {
        if (sql[i] === '*' && sql[i + 1] === '/') {
          advance(2)
          closed = true
          break
        }
        advance()
      }
      const value = sql.slice(start, i)
      tokens.push({
        type: closed ? 'comment' : 'unclosed_comment',
        value,
        upper: value,
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // Single-quoted string literal
    if (ch === "'") {
      advance()
      let closed = false
      while (i < len) {
        if (allowBackslashEscape && sql[i] === '\\' && i + 1 < len) {
          advance(2)
          continue
        }
        if (sql[i] === "'") {
          advance()
          if (sql[i] === "'") {
            advance()
            continue
          }
          closed = true
          break
        }
        advance()
      }
      const value = sql.slice(start, i)
      tokens.push({
        type: closed ? 'string' : 'unclosed_string',
        value,
        upper: value,
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // Double-quoted identifier
    if (ch === '"') {
      advance()
      let closed = false
      while (i < len) {
        if (sql[i] === '"') {
          advance()
          if (sql[i] === '"') {
            advance()
            continue
          }
          closed = true
          break
        }
        advance()
      }
      const value = sql.slice(start, i)
      tokens.push({
        type: closed ? 'quoted_ident' : 'unclosed_ident',
        value,
        upper: value.toUpperCase(),
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // Backtick identifier
    if (ch === '`') {
      advance()
      let closed = false
      while (i < len) {
        if (sql[i] === '`') {
          advance()
          if (sql[i] === '`') {
            advance()
            continue
          }
          closed = true
          break
        }
        advance()
      }
      const value = sql.slice(start, i)
      tokens.push({
        type: closed ? 'backtick_ident' : 'unclosed_ident',
        value,
        upper: value.toUpperCase(),
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // MSSQL bracket identifier [col]
    if (ch === '[' && engine === 'mssql') {
      advance()
      let closed = false
      while (i < len) {
        if (sql[i] === ']') {
          advance()
          if (sql[i] === ']') {
            advance()
            continue
          }
          closed = true
          break
        }
        advance()
      }
      const value = sql.slice(start, i)
      tokens.push({
        type: closed ? 'bracket_ident' : 'unclosed_ident',
        value,
        upper: value.toUpperCase(),
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // Number
    if (/[0-9]/.test(ch)) {
      while (i < len && /[0-9._]/.test(sql[i])) advance()
      const value = sql.slice(start, i)
      tokens.push({ type: 'number', value, upper: value, start, end: i, line: startLine, col: startCol })
      continue
    }

    // Word / identifier / keyword (supports Unicode letters including Turkish)
    if (/[A-Za-z_@\u00C0-\u024F]/.test(ch)) {
      while (i < len && /[A-Za-z0-9_$\u00C0-\u024F]/.test(sql[i])) advance()
      const value = sql.slice(start, i)
      tokens.push({
        type: 'word',
        value,
        upper: value.toUpperCase(),
        start,
        end: i,
        line: startLine,
        col: startCol,
      })
      continue
    }

    // Multi-char operators
    const two = sql.slice(i, i + 2)
    if (['::', '!=', '<>', '<=', '>=', '||', '->', '->>'].includes(two)) {
      advance(2)
      tokens.push({ type: 'operator', value: two, upper: two, start, end: i, line: startLine, col: startCol })
      continue
    }

    // Punctuation
    if ('(),;.'.includes(ch)) {
      advance()
      tokens.push({ type: 'punct', value: ch, upper: ch, start, end: i, line: startLine, col: startCol })
      continue
    }

    // Single-char operator
    advance()
    tokens.push({ type: 'operator', value: ch, upper: ch, start, end: i, line: startLine, col: startCol })
  }

  return tokens
}

function replaceSpan(sql: string, start: number, end: number, replacement: string): string {
  return sql.slice(0, start) + replacement + sql.slice(end)
}

function stripIdentQuotes(raw: string): string {
  if (raw.length >= 2) {
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith('`') && raw.endsWith('`'))) {
      return raw.slice(1, -1)
    }
    if (raw.startsWith('[') && raw.endsWith(']')) {
      return raw.slice(1, -1)
    }
  }
  return raw
}

function levenshtein(a: string, b: string): number {
  const al = a.length
  const bl = b.length
  if (al === 0) return bl
  if (bl === 0) return al
  const dp: number[] = Array.from({ length: bl + 1 }, (_, i) => i)
  for (let i = 1; i <= al; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= bl; j++) {
      const temp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = temp
    }
  }
  return dp[bl]
}

function findClosestMatch(input: string, candidates: string[], maxDist = 2): string | null {
  const lower = input.toLowerCase()
  let best: string | null = null
  let bestScore = Infinity
  for (const c of candidates) {
    const cl = c.toLowerCase()
    if (cl === lower) return c
    const d = levenshtein(lower, cl)
    if (d <= maxDist && d < bestScore) {
      bestScore = d
      best = c
    }
  }
  return best
}

function mapCastTypeForEngine(rawType: string, engine: SqlEngine): string {
  const u = rawType.toUpperCase()
  if (engine === 'mysql' || engine === 'mariadb') {
    if (u === 'TEXT' || u === 'VARCHAR' || u === 'STRING') return 'CHAR'
    if (u === 'INT' || u === 'INT4' || u === 'INT8' || u === 'INTEGER' || u === 'BIGINT') return 'SIGNED'
    if (u === 'FLOAT' || u === 'DOUBLE' || u === 'NUMERIC') return 'DECIMAL(18,4)'
    if (u === 'BOOL' || u === 'BOOLEAN') return 'UNSIGNED'
    return rawType
  }
  if (engine === 'mssql') {
    if (u === 'TEXT' || u === 'VARCHAR' || u === 'STRING') return 'NVARCHAR(MAX)'
    if (u === 'INT4' || u === 'INTEGER') return 'INT'
    if (u === 'INT8') return 'BIGINT'
    if (u === 'BOOL' || u === 'BOOLEAN') return 'BIT'
    if (u === 'TIMESTAMPTZ' || u === 'TIMESTAMP') return 'DATETIME2'
    return rawType
  }
  if (engine === 'sqlite') {
    if (u === 'VARCHAR' || u === 'STRING') return 'TEXT'
    if (u === 'INT' || u === 'INT4' || u === 'INT8' || u === 'BIGINT') return 'INTEGER'
    if (u === 'FLOAT' || u === 'DOUBLE' || u === 'NUMERIC') return 'REAL'
    return rawType
  }
  return rawType
}

/** Extract table aliases & referenced table names from SQL */
export function extractTableAliases(
  sql: string,
  engine: SqlEngine,
  tables: TableInfo[],
): { aliases: Record<string, TableInfo>; referenced: TableInfo[] } {
  const tokens = tokenizeSql(sql, engine).filter((t) => t.type !== 'comment')
  const aliases: Record<string, TableInfo> = {}
  const referenced: TableInfo[] = []
  const seen = new Set<string>()
  const tableByLower = new Map<string, TableInfo>()
  for (const t of tables) {
    tableByLower.set(t.name.toLowerCase(), t)
    if (t.schema) {
      tableByLower.set(`${t.schema.toLowerCase()}.${t.name.toLowerCase()}`, t)
    }
  }

  const clauseStops = new Set([
    'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER',
    'ON', 'USING', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'SET',
    'VALUES', 'UNION', 'INTERSECT', 'EXCEPT', 'RETURNING', 'INTO', 'SELECT',
    'FETCH', 'FOR', 'WINDOW', 'PREWHERE', 'SETTINGS', 'FORMAT',
  ])

  for (let idx = 0; idx < tokens.length; idx++) {
    const tk = tokens[idx]
    if (
      tk.type === 'word' &&
      (tk.upper === 'FROM' || tk.upper === 'JOIN' || tk.upper === 'UPDATE' || tk.upper === 'INTO' || tk.upper === 'TABLE')
    ) {
      const next = tokens[idx + 1]
      if (!next || next.value === '(') continue
      let name1 = stripIdentQuotes(next.value).toLowerCase()
      let cursor = idx + 2
      if (tokens[cursor]?.value === '.' && tokens[cursor + 1]) {
        const name2 = stripIdentQuotes(tokens[cursor + 1].value).toLowerCase()
        name1 = `${name1}.${name2}`
        cursor += 2
      }
      const matched = tableByLower.get(name1) || tableByLower.get(name1.split('.').pop() || '')
      if (matched) {
        const key = `${matched.schema}.${matched.name}`
        if (!seen.has(key)) {
          seen.add(key)
          referenced.push(matched)
        }
        aliases[matched.name.toLowerCase()] = matched

        // Optional AS alias or bare alias
        let aliasTok = tokens[cursor]
        if (aliasTok?.type === 'word' && aliasTok.upper === 'AS') {
          aliasTok = tokens[cursor + 1]
        }
        if (
          aliasTok &&
          (aliasTok.type === 'word' || aliasTok.type === 'quoted_ident' || aliasTok.type === 'backtick_ident' || aliasTok.type === 'bracket_ident') &&
          !clauseStops.has(aliasTok.upper)
        ) {
          aliases[stripIdentQuotes(aliasTok.value).toLowerCase()] = matched
        }
      }
    }
  }

  return { aliases, referenced }
}

/** Collect CTE names declared via `WITH cte_name AS (...)` so we don't flag them as missing tables */
function extractCteNames(tokens: SqlToken[]): Set<string> {
  const ctes = new Set<string>()
  for (let i = 0; i < tokens.length - 2; i++) {
    if (tokens[i].type === 'word' && tokens[i].upper === 'WITH') {
      let j = i + 1
      if (tokens[j]?.upper === 'RECURSIVE') j++
      while (j < tokens.length - 1) {
        if (tokens[j].type === 'word' && tokens[j + 1]?.upper === 'AS') {
          ctes.add(tokens[j].value.toLowerCase())
        }
        // skip until matching top-level comma or SELECT/INSERT/UPDATE/DELETE
        let depth = 0
        j++
        while (j < tokens.length) {
          if (tokens[j].value === '(') depth++
          else if (tokens[j].value === ')') {
            depth--
            if (depth === 0) {
              j++
              break
            }
          }
          j++
        }
        if (tokens[j]?.value === ',') {
          j++
          continue
        }
        break
      }
    }
  }
  return ctes
}

/** Static multi-dialect SQL analyzer + auto-fix generator */
export function analyzeSql(
  sql: string,
  engine: SqlEngine,
  schema: SqlSchemaContext,
  runtimeError?: string | null,
): SqlDiagnostic[] {
  const diags: SqlDiagnostic[] = []
  if (!sql.trim()) return diags

  const allTokens = tokenizeSql(sql, engine)
  const codeTokens = allTokens.filter((t) => t.type !== 'comment')
  const tableNamesLower = new Set(schema.tables.map((t) => t.name.toLowerCase()))
  const allColNamesLower = new Set<string>()
  for (const cols of Object.values(schema.columnsByTable)) {
    for (const c of cols) allColNamesLower.add(c.name.toLowerCase())
  }
  const cteNames = extractCteNames(codeTokens)

  let idSeq = 0
  const push = (d: Omit<SqlDiagnostic, 'id'>) => {
    diags.push({ ...d, id: `diag-${idSeq++}` })
  }

  // 1. Unclosed strings, identifiers, and block comments
  for (const tk of allTokens) {
    if (tk.type === 'unclosed_string') {
      push({
        severity: 'error',
        code: 'UNCLOSED_STRING',
        title: 'Kapatılmamış metin tırnağı',
        message: `Satır ${tk.line}, sütun ${tk.col} konumunda başlayan tek tırnak (') kapatılmamış.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: "Eksik tek tırnağı (') ekle",
          apply: (src) => {
            const lineEnd = src.indexOf('\n', tk.start)
            const insertAt = lineEnd === -1 ? src.length : lineEnd
            return src.slice(0, insertAt) + "'" + src.slice(insertAt)
          },
        },
      })
    } else if (tk.type === 'unclosed_ident') {
      const opener = tk.value[0]
      const closer = opener === '[' ? ']' : opener
      push({
        severity: 'error',
        code: 'UNCLOSED_IDENT',
        title: 'Kapatılmamış tanımlayıcı tırnağı',
        message: `Satır ${tk.line}, sütun ${tk.col} konumundaki ${opener}...${closer} tanımlayıcısı kapatılmamış.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: `Eksik '${closer}' karakterini ekle`,
          apply: (src) => {
            const lineEnd = src.indexOf('\n', tk.start)
            const insertAt = lineEnd === -1 ? src.length : lineEnd
            return src.slice(0, insertAt) + closer + src.slice(insertAt)
          },
        },
      })
    } else if (tk.type === 'unclosed_comment') {
      push({
        severity: 'error',
        code: 'UNCLOSED_COMMENT',
        title: 'Kapatılmamış blok yorum (/* ... */)',
        message: `Satır ${tk.line} konumunda açılan blok yorum '*/' ile kapatılmamış.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: 'Eksik */ kapatmasını ekle',
          apply: (src) => src + ' */',
        },
      })
    }
  }

  // 2. Unbalanced parentheses
  const parenStack: SqlToken[] = []
  for (const tk of codeTokens) {
    if (tk.type === 'punct' && tk.value === '(') {
      parenStack.push(tk)
    } else if (tk.type === 'punct' && tk.value === ')') {
      if (parenStack.length === 0) {
        push({
          severity: 'error',
          code: 'EXTRA_CLOSE_PAREN',
          title: 'Fazladan kapanış parantezi ")"',
          message: `Satır ${tk.line}, sütun ${tk.col} konumundaki ')' parantezinin karşılığı olan '(' bulunamadı.`,
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'Fazladan ")" parantezini kaldır',
            apply: (src) => replaceSpan(src, tk.start, tk.end, ''),
          },
        })
      } else {
        parenStack.pop()
      }
    }
  }
  if (parenStack.length > 0) {
    const first = parenStack[0]
    const missingCount = parenStack.length
    const closers = ')'.repeat(missingCount)
    push({
      severity: 'error',
      code: 'UNCLOSED_PAREN',
      title: `${missingCount} adet kapatılmamış "(" parantezi`,
      message: `Satır ${first.line}, sütun ${first.col} konumunda açılan parantez kapatılmamış.`,
      line: first.line,
      col: first.col,
      start: first.start,
      end: first.end,
      fix: {
        label: `Eksik "${closers}" parantezini ekle`,
        apply: (src) => {
          const trimmed = src.trimEnd()
          if (trimmed.endsWith(';')) {
            return trimmed.slice(0, -1) + closers + ';'
          }
          return trimmed + closers
        },
      },
    })
  }

  // 3. Token-level checks: typos, trailing commas, duplicates, NULL comparison, empty IN(), dialect mismatches
  const TRAILING_COMMA_FOLLOWERS = new Set([
    'FROM', 'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'SET', 'VALUES', 'UNION', 'RETURNING', ')',
  ])
  const DUPLICATE_CHECK_KW = new Set([
    'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'BY', 'TABLE', 'INTO', 'SET', 'LIMIT', 'OFFSET', 'GROUP', 'ORDER',
  ])

  let inSetClause = false

  for (let i = 0; i < codeTokens.length; i++) {
    const tk = codeTokens[i]
    const prev = codeTokens[i - 1]
    const next = codeTokens[i + 1]

    if (tk.type === 'punct' && tk.value === ';') {
      inSetClause = false
      continue
    }
    if (tk.type === 'word' && tk.upper === 'SET') {
      inSetClause = true
    } else if (tk.type === 'word' && (tk.upper === 'WHERE' || tk.upper === 'FROM' || tk.upper === 'RETURNING')) {
      inSetClause = false
    }

    // 3a. Keyword typos
    if (
      tk.type === 'word' &&
      KEYWORD_TYPOS[tk.upper] &&
      !tableNamesLower.has(tk.value.toLowerCase()) &&
      !allColNamesLower.has(tk.value.toLowerCase()) &&
      prev?.value !== '.'
    ) {
      const correct = KEYWORD_TYPOS[tk.upper]
      push({
        severity: 'error',
        code: 'KEYWORD_TYPO',
        title: `Yazım hatası: "${tk.value}" → "${correct}"`,
        message: `"${tk.value}" geçerli bir SQL anahtar kelimesi değil. Muhtemelen "${correct}" demek istediniz.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: `"${correct}" olarak düzelt`,
          apply: (src) => replaceSpan(src, tk.start, tk.end, correct),
        },
      })
    }

    // 3b. Trailing comma before clause or ')'
    if (tk.type === 'punct' && tk.value === ',' && next) {
      if (
        (next.type === 'word' && TRAILING_COMMA_FOLLOWERS.has(next.upper)) ||
        (next.type === 'punct' && next.value === ')')
      ) {
        push({
          severity: 'error',
          code: 'TRAILING_COMMA',
          title: `"${next.value}" öncesinde gereksiz virgül`,
          message: `Satır ${tk.line}, sütun ${tk.col} konumundaki virgül "${next.value}" öncesinde sözdizimi hatasına yol açar.`,
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'Gereksiz virgülü sil',
            apply: (src) => replaceSpan(src, tk.start, tk.end, ''),
          },
        })
      }
    }

    // 3c. Duplicate consecutive keywords
    if (
      tk.type === 'word' &&
      prev?.type === 'word' &&
      tk.upper === prev.upper &&
      DUPLICATE_CHECK_KW.has(tk.upper)
    ) {
      push({
        severity: 'error',
        code: 'DUPLICATE_KEYWORD',
        title: `Yinelenen anahtar kelime: "${tk.upper} ${tk.upper}"`,
        message: `"${tk.upper}" kelimesi art arda iki kez yazılmış.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: 'Fazladan tekrarı sil',
          apply: (src) => replaceSpan(src, prev.end, tk.end, ''),
        },
      })
    }

    // 3d. `= NULL` / `!= NULL` / `<> NULL` outside SET clause
    if (
      !inSetClause &&
      tk.type === 'operator' &&
      (tk.value === '=' || tk.value === '!=' || tk.value === '<>') &&
      next?.type === 'word' &&
      next.upper === 'NULL'
    ) {
      const replacement = tk.value === '=' ? 'IS NULL' : 'IS NOT NULL'
      push({
        severity: 'warning',
        code: 'NULL_COMPARISON',
        title: `NULL karşılaştırması: "${tk.value} NULL" yerine "${replacement}"`,
        message: `SQL'de NULL değerleri "${tk.value}" ile karşılaştırılamaz (her zaman UNKNOWN döner). "${replacement}" kullanılmalıdır.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: `"${replacement}" olarak düzelt`,
          apply: (src) => replaceSpan(src, tk.start, next.end, replacement),
        },
      })
    }

    // 3e. Empty IN ()
    if (
      tk.type === 'word' &&
      tk.upper === 'IN' &&
      next?.value === '(' &&
      codeTokens[i + 2]?.value === ')'
    ) {
      push({
        severity: 'error',
        code: 'EMPTY_IN',
        title: 'Boş IN () listesi',
        message: 'IN () ifadesi en az bir değer veya alt sorgu içermelidir.',
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: codeTokens[i + 2].end,
      })
    }

    // 3f. Dialect-specific checks!
    // Backticks on PostgreSQL / CockroachDB / MSSQL
    if (tk.type === 'backtick_ident') {
      const inner = stripIdentQuotes(tk.value)
      if (engine === 'postgres' || engine === 'cockroachdb') {
        const fixed = `"${inner.replace(/"/g, '""')}"`
        push({
          severity: 'error',
          code: 'DIALECT_BACKTICK',
          title: `${engine === 'postgres' ? 'PostgreSQL' : 'CockroachDB'} ters tırnak (\`) desteklemez`,
          message: `Ters tırnak (\`${inner}\`) MySQL sözdizimidir. Bu motorda çift tırnak (${fixed}) kullanılır.`,
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: `${fixed} olarak dönüştür`,
            apply: (src) => replaceSpan(src, tk.start, tk.end, fixed),
          },
        })
      } else if (engine === 'mssql') {
        const fixed = `[${inner.replace(/\]/g, ']]')}]`
        push({
          severity: 'error',
          code: 'DIALECT_BACKTICK_MSSQL',
          title: 'MSSQL ters tırnak (`) desteklemez',
          message: `T-SQL'de tanımlayıcılar köşeli parantez (${fixed}) ile yazılır.`,
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: `${fixed} olarak dönüştür`,
            apply: (src) => replaceSpan(src, tk.start, tk.end, fixed),
          },
        })
      }
    }

    // ILIKE on MySQL / MariaDB / SQLite / MSSQL
    if (
      tk.type === 'word' &&
      tk.upper === 'ILIKE' &&
      (engine === 'mysql' || engine === 'mariadb' || engine === 'sqlite' || engine === 'mssql')
    ) {
      push({
        severity: 'error',
        code: 'DIALECT_ILIKE',
        title: `"ILIKE" ${engine.toUpperCase()} tarafından desteklenmez`,
        message: 'ILIKE PostgreSQL/ClickHouse operatörüdür. Bu motorda LIKE kullanılmalıdır.',
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: '"LIKE" olarak düzelt',
          apply: (src) => replaceSpan(src, tk.start, tk.end, 'LIKE'),
        },
      })
    }

    // PostgreSQL `expr::type` cast on MySQL / MariaDB / SQLite / MSSQL
    if (
      tk.type === 'operator' &&
      tk.value === '::' &&
      prev &&
      next &&
      (engine === 'mysql' || engine === 'mariadb' || engine === 'sqlite' || engine === 'mssql')
    ) {
      const targetType = mapCastTypeForEngine(next.value, engine)
      const castExpr = `CAST(${prev.value} AS ${targetType})`
      push({
        severity: 'error',
        code: 'DIALECT_DOUBLE_COLON_CAST',
        title: `"::" tip dönüşümü ${engine.toUpperCase()} dilinde geçersiz`,
        message: `"::" PostgreSQL sözdizimidir. Bu motorda "${castExpr}" kullanın.`,
        line: tk.line,
        col: tk.col,
        start: prev.start,
        end: next.end,
        fix: {
          label: `"${castExpr}" olarak dönüştür`,
          apply: (src) => replaceSpan(src, prev.start, next.end, castExpr),
        },
      })
    }

    // IFNULL on PostgreSQL / CockroachDB / MSSQL / ClickHouse
    if (tk.type === 'word' && tk.upper === 'IFNULL' && next?.value === '(') {
      if (engine === 'postgres' || engine === 'cockroachdb') {
        push({
          severity: 'error',
          code: 'DIALECT_IFNULL_PG',
          title: 'PostgreSQL\'de "IFNULL" yerine "COALESCE" kullanılır',
          message: 'IFNULL() MySQL fonksiyonudur; PostgreSQL/CockroachDB için COALESCE() kullanın.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'COALESCE olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'COALESCE'),
          },
        })
      } else if (engine === 'mssql') {
        push({
          severity: 'error',
          code: 'DIALECT_IFNULL_MSSQL',
          title: 'T-SQL\'de "IFNULL" yerine "ISNULL" kullanılır',
          message: 'MSSQL\'de IFNULL() tanımlı değildir; ISNULL() veya COALESCE() kullanın.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'ISNULL olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'ISNULL'),
          },
        })
      } else if (engine === 'clickhouse' && tk.value !== 'ifNull') {
        push({
          severity: 'warning',
          code: 'DIALECT_IFNULL_CH',
          title: 'ClickHouse\'da fonksiyon adı büyük/küçük harfe duyarlı: "ifNull"',
          message: 'ClickHouse\'da camelCase "ifNull" veya "coalesce" kullanılması gerekir.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: '"ifNull" olarak düzelt',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'ifNull'),
          },
        })
      }
    }

    // GETDATE() on non-MSSQL
    if (tk.type === 'word' && tk.upper === 'GETDATE' && next?.value === '(' && engine !== 'mssql') {
      const replacement = engine === 'sqlite' ? 'CURRENT_TIMESTAMP' : engine === 'clickhouse' ? 'now()' : 'NOW()'
      const closeTok = codeTokens[i + 2]?.value === ')' ? codeTokens[i + 2] : next
      push({
        severity: 'error',
        code: 'DIALECT_GETDATE',
        title: `GETDATE() yalnızca MSSQL (T-SQL) fonksiyonudur`,
        message: `Bu veritabanında "${replacement}" kullanılmalıdır.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: closeTok.end,
        fix: {
          label: `"${replacement}" olarak dönüştür`,
          apply: (src) => replaceSpan(src, tk.start, closeTok.end, replacement),
        },
      })
    }

    // NOW() on MSSQL or SQLite
    if (tk.type === 'word' && tk.upper === 'NOW' && next?.value === '(' && codeTokens[i + 2]?.value === ')') {
      if (engine === 'mssql') {
        const endPos = codeTokens[i + 2].end
        push({
          severity: 'error',
          code: 'DIALECT_NOW_MSSQL',
          title: 'MSSQL\'de NOW() yerine GETDATE() kullanılır',
          message: 'T-SQL\'de geçerli zaman için GETDATE() veya SYSDATETIME() kullanılmalıdır.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: endPos,
          fix: {
            label: 'GETDATE() olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, endPos, 'GETDATE()'),
          },
        })
      } else if (engine === 'sqlite') {
        const endPos = codeTokens[i + 2].end
        push({
          severity: 'error',
          code: 'DIALECT_NOW_SQLITE',
          title: 'SQLite\'ta NOW() tanımlı değildir',
          message: "SQLite'ta geçerli zaman için CURRENT_TIMESTAMP veya datetime('now') kullanılır.",
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: endPos,
          fix: {
            label: 'CURRENT_TIMESTAMP olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, endPos, 'CURRENT_TIMESTAMP'),
          },
        })
      }
    }

    // AUTO_INCREMENT / SERIAL dialect mismatches
    if (tk.type === 'word' && tk.upper === 'AUTO_INCREMENT') {
      if (engine === 'postgres' || engine === 'cockroachdb') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_PG',
          title: 'PostgreSQL\'de AUTO_INCREMENT yerine IDENTITY / SERIAL kullanılır',
          message: 'AUTO_INCREMENT MySQL sözdizimidir. PostgreSQL\'de GENERATED BY DEFAULT AS IDENTITY kullanın.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'GENERATED BY DEFAULT AS IDENTITY yap',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'GENERATED BY DEFAULT AS IDENTITY'),
          },
        })
      } else if (engine === 'sqlite') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_SQLITE',
          title: 'SQLite\'ta "AUTO_INCREMENT" değil "AUTOINCREMENT" yazılır',
          message: 'SQLite alt çizgisiz AUTOINCREMENT anahtar kelimesini kullanır.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'AUTOINCREMENT olarak düzelt',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'AUTOINCREMENT'),
          },
        })
      } else if (engine === 'mssql') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_MSSQL',
          title: 'MSSQL\'de AUTO_INCREMENT yerine IDENTITY(1,1) kullanılır',
          message: 'T-SQL otomatik artan sütunlar için IDENTITY(1,1) kullanır.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'IDENTITY(1,1) olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'IDENTITY(1,1)'),
          },
        })
      } else if (engine === 'clickhouse') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_CH',
          title: 'ClickHouse AUTO_INCREMENT desteklemez',
          message: 'ClickHouse analitik sütun motorudur; otomatik artan sayaç yerine UInt64 veya UUID kullanın.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'AUTO_INCREMENT ifadesini kaldır',
            apply: (src) => replaceSpan(src, tk.start, tk.end, ''),
          },
        })
      }
    }

    if (tk.type === 'word' && (tk.upper === 'SERIAL' || tk.upper === 'BIGSERIAL')) {
      if (engine === 'mysql' || engine === 'mariadb') {
        const rep = tk.upper === 'BIGSERIAL' ? 'BIGINT AUTO_INCREMENT' : 'INT AUTO_INCREMENT'
        push({
          severity: 'warning',
          code: 'DIALECT_SERIAL_MYSQL',
          title: `MySQL/MariaDB için "${rep}" önerilir`,
          message: 'SERIAL PostgreSQL takma adıdır; açık tip ve AUTO_INCREMENT kullanmanız önerilir.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: `"${rep}" olarak dönüştür`,
            apply: (src) => replaceSpan(src, tk.start, tk.end, rep),
          },
        })
      } else if (engine === 'sqlite') {
        push({
          severity: 'error',
          code: 'DIALECT_SERIAL_SQLITE',
          title: 'SQLite SERIAL tipini otomatik artan olarak tanımaz',
          message: 'SQLite\'ta otomatik artan birincil anahtar için INTEGER PRIMARY KEY AUTOINCREMENT gerekir.',
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: 'INTEGER olarak değiştir',
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'INTEGER'),
          },
        })
      } else if (engine === 'mssql') {
        const rep = tk.upper === 'BIGSERIAL' ? 'BIGINT IDENTITY(1,1)' : 'INT IDENTITY(1,1)'
        push({
          severity: 'error',
          code: 'DIALECT_SERIAL_MSSQL',
          title: `MSSQL'de "${tk.upper}" geçersizdir`,
          message: `T-SQL'de "${rep}" kullanılmalıdır.`,
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: `"${rep}" olarak dönüştür`,
            apply: (src) => replaceSpan(src, tk.start, tk.end, rep),
          },
        })
      }
    }

    // MySQL `LIMIT offset, count` on PG / CockroachDB / SQLite / ClickHouse
    if (
      tk.type === 'word' &&
      tk.upper === 'LIMIT' &&
      next?.type === 'number' &&
      codeTokens[i + 2]?.value === ',' &&
      codeTokens[i + 3]?.type === 'number' &&
      (engine === 'postgres' || engine === 'cockroachdb')
    ) {
      const offsetNum = next.value
      const countNum = codeTokens[i + 3].value
      const endPos = codeTokens[i + 3].end
      const replacement = `LIMIT ${countNum} OFFSET ${offsetNum}`
      push({
        severity: 'error',
        code: 'DIALECT_LIMIT_COMMA',
        title: `PostgreSQL'de "LIMIT ${offsetNum}, ${countNum}" desteklenmez`,
        message: `MySQL virgüllü LIMIT sözdizimi yerine "${replacement}" kullanılmalıdır.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: endPos,
        fix: {
          label: `"${replacement}" olarak dönüştür`,
          apply: (src) => replaceSpan(src, tk.start, endPos, replacement),
        },
      })
    }

    // SQLite TRUNCATE TABLE -> DELETE FROM
    if (
      engine === 'sqlite' &&
      tk.type === 'word' &&
      tk.upper === 'TRUNCATE' &&
      next?.type === 'word' &&
      next.upper === 'TABLE'
    ) {
      push({
        severity: 'error',
        code: 'DIALECT_TRUNCATE_SQLITE',
        title: 'SQLite "TRUNCATE TABLE" komutunu desteklemez',
        message: 'SQLite\'ta tabloyu boşaltmak için "DELETE FROM" komutu kullanılır.',
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: '"DELETE FROM" olarak dönüştür',
          apply: (src) => replaceSpan(src, tk.start, next.end, 'DELETE FROM'),
        },
      })
    }

    // SHOW TABLES / SHOW DATABASES on non-MySQL/MariaDB/ClickHouse
    if (
      tk.type === 'word' &&
      tk.upper === 'SHOW' &&
      next?.type === 'word' &&
      (next.upper === 'TABLES' || next.upper === 'DATABASES') &&
      engine !== 'mysql' &&
      engine !== 'mariadb' &&
      engine !== 'clickhouse'
    ) {
      let replacement = ''
      if (next.upper === 'TABLES') {
        if (engine === 'sqlite') {
          replacement = "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
        } else if (engine === 'mssql') {
          replacement = 'SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_SCHEMA, TABLE_NAME'
        } else {
          replacement = "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY table_name"
        }
      } else {
        if (engine === 'mssql') {
          replacement = 'SELECT name FROM sys.databases ORDER BY name'
        } else if (engine === 'sqlite') {
          replacement = 'PRAGMA database_list'
        } else {
          replacement = 'SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname'
        }
      }
      push({
        severity: 'error',
        code: 'DIALECT_SHOW',
        title: `"SHOW ${next.upper}" bu SQL motorunda desteklenmez`,
        message: `MySQL komutu yerine ${engine.toUpperCase()} uyumlu sistem sorgusu kullanın.`,
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: `${engine.toUpperCase()} karşılığına dönüştür`,
          apply: (src) => replaceSpan(src, tk.start, next.end, replacement),
        },
      })
    }
  }

  // 4. Statement-level checks (split by ;)
  const statements: SqlToken[][] = []
  let currentStmt: SqlToken[] = []
  for (const tk of codeTokens) {
    if (tk.type === 'punct' && tk.value === ';') {
      if (currentStmt.length > 0) statements.push(currentStmt)
      currentStmt = []
    } else {
      currentStmt.push(tk)
    }
  }
  if (currentStmt.length > 0) statements.push(currentStmt)

  for (const stmt of statements) {
    const first = stmt[0]
    if (!first) continue
    const stmtStart = first.start
    const stmtEnd = stmt[stmt.length - 1].end

    // 4a. MSSQL: SELECT ... LIMIT N -> SELECT TOP N ...
    if (engine === 'mssql' && first.type === 'word' && first.upper === 'SELECT') {
      const limitIdx = stmt.findIndex((t) => t.type === 'word' && t.upper === 'LIMIT')
      if (limitIdx !== -1 && stmt[limitIdx + 1]?.type === 'number') {
        const limitTok = stmt[limitIdx]
        const numTok = stmt[limitIdx + 1]
        const hasDistinct = stmt[1]?.type === 'word' && stmt[1].upper === 'DISTINCT'
        const insertAfter = hasDistinct ? stmt[1] : first
        push({
          severity: 'error',
          code: 'DIALECT_LIMIT_MSSQL',
          title: `MSSQL "LIMIT ${numTok.value}" sözdizimini desteklemez`,
          message: `T-SQL'de satır sınırlamak için "SELECT TOP ${numTok.value} ..." kullanılmalıdır.`,
          line: limitTok.line,
          col: limitTok.col,
          start: limitTok.start,
          end: numTok.end,
          fix: {
            label: `"SELECT TOP ${numTok.value}" biçimine dönüştür`,
            apply: (src) => {
              // Remove LIMIT N (and optional preceding whitespace), insert TOP N after SELECT [DISTINCT]
              let removeStart = limitTok.start
              while (removeStart > 0 && (src[removeStart - 1] === ' ' || src[removeStart - 1] === '\t')) {
                removeStart--
              }
              const withoutLimit = src.slice(0, removeStart) + src.slice(numTok.end)
              return (
                withoutLimit.slice(0, insertAfter.end) +
                ` TOP ${numTok.value}` +
                withoutLimit.slice(insertAfter.end)
              )
            },
          },
        })
      }
    }

    // 4b. Non-MSSQL: SELECT TOP N ... -> SELECT ... LIMIT N
    if (engine !== 'mssql' && first.type === 'word' && first.upper === 'SELECT') {
      const topIdx = stmt[1]?.upper === 'DISTINCT' ? 2 : 1
      if (stmt[topIdx]?.type === 'word' && stmt[topIdx].upper === 'TOP' && stmt[topIdx + 1]?.type === 'number') {
        const topTok = stmt[topIdx]
        const numTok = stmt[topIdx + 1]
        push({
          severity: 'error',
          code: 'DIALECT_TOP_NON_MSSQL',
          title: `"SELECT TOP ${numTok.value}" yalnızca MSSQL sözdizimidir`,
          message: `Bu veritabanında satır sınırlamak için sorgu sonuna "LIMIT ${numTok.value}" eklenir.`,
          line: topTok.line,
          col: topTok.col,
          start: topTok.start,
          end: numTok.end,
          fix: {
            label: `"LIMIT ${numTok.value}" biçimine dönüştür`,
            apply: (src) => {
              let rmEnd = numTok.end
              while (rmEnd < src.length && src[rmEnd] === ' ') rmEnd++
              const delta = rmEnd - topTok.start
              const withoutTop = src.slice(0, topTok.start) + src.slice(rmEnd)
              const adjEnd = stmtEnd - delta
              return withoutTop.slice(0, adjEnd) + ` LIMIT ${numTok.value}` + withoutTop.slice(adjEnd)
            },
          },
        })
      }
    }

    // 4c. ClickHouse: CREATE TABLE missing ENGINE =
    if (
      engine === 'clickhouse' &&
      first.type === 'word' &&
      first.upper === 'CREATE' &&
      stmt.some((t) => t.type === 'word' && t.upper === 'TABLE') &&
      !stmt.some((t) => t.type === 'word' && t.upper === 'ENGINE')
    ) {
      push({
        severity: 'error',
        code: 'CLICKHOUSE_MISSING_ENGINE',
        title: 'ClickHouse CREATE TABLE ifadesinde ENGINE eksik',
        message: 'ClickHouse tabloları mutlaka bir tablo motoru (örn. ENGINE = MergeTree() ORDER BY tuple()) belirtmelidir.',
        line: first.line,
        col: first.col,
        start: stmtStart,
        end: stmtEnd,
        fix: {
          label: 'ENGINE = MergeTree() ORDER BY tuple() ekle',
          apply: (src) =>
            src.slice(0, stmtEnd) + ' ENGINE = MergeTree() ORDER BY tuple()' + src.slice(stmtEnd),
        },
      })
    }

    // 4d. ClickHouse: DELETE FROM tbl WHERE ... -> ALTER TABLE tbl DELETE WHERE ...
    if (
      engine === 'clickhouse' &&
      first.type === 'word' &&
      first.upper === 'DELETE' &&
      stmt[1]?.type === 'word' &&
      stmt[1].upper === 'FROM' &&
      stmt[2]
    ) {
      const tblTok = stmt[2]
      push({
        severity: 'warning',
        code: 'CLICKHOUSE_DELETE_SYNTAX',
        title: 'ClickHouse\'da satır silme "ALTER TABLE ... DELETE WHERE ..." ile yapılır',
        message: 'MergeTree tablolarında standart DELETE FROM yerine ALTER TABLE ... DELETE WHERE ... önerilir.',
        line: first.line,
        col: first.col,
        start: first.start,
        end: tblTok.end,
        fix: {
          label: `ALTER TABLE ${tblTok.value} DELETE olarak dönüştür`,
          apply: (src) => replaceSpan(src, first.start, tblTok.end, `ALTER TABLE ${tblTok.value} DELETE`),
        },
      })
    }

    // 4e. UPDATE / DELETE without WHERE safety warning
    if (first.type === 'word' && (first.upper === 'UPDATE' || first.upper === 'DELETE')) {
      const hasWhere = stmt.some((t) => t.type === 'word' && t.upper === 'WHERE')
      if (!hasWhere) {
        push({
          severity: 'warning',
          code: 'MISSING_WHERE',
          title: `Dikkat: WHERE koşulu olmayan ${first.upper} komutu`,
          message: `Bu ${first.upper} ifadesi tablodaki TÜM satırları etkileyebilir. İstenmeyen veri kaybını önlemek için WHERE koşulu ekleyin.`,
          line: first.line,
          col: first.col,
          start: first.start,
          end: stmtEnd,
          fix: {
            label: 'WHERE koşulu şablonu ekle',
            apply: (src) => src.slice(0, stmtEnd) + ' WHERE id = 1' + src.slice(stmtEnd),
          },
        })
      }
      if (first.upper === 'UPDATE' && !stmt.some((t) => t.type === 'word' && t.upper === 'SET') && stmt.length >= 3) {
        const afterTable = stmt[1]
        push({
          severity: 'error',
          code: 'UPDATE_MISSING_SET',
          title: 'UPDATE ifadesinde "SET" anahtar kelimesi eksik',
          message: 'UPDATE <tablo> SET <sütun> = <değer> biçiminde yazılmalıdır.',
          line: afterTable.line,
          col: afterTable.col,
          start: afterTable.start,
          end: afterTable.end,
          fix: {
            label: '"SET" ekle',
            apply: (src) => src.slice(0, afterTable.end) + ' SET' + src.slice(afterTable.end),
          },
        })
      }
    }

    // 4f. Schema-aware unknown table typo check
    if (schema.tables.length > 0) {
      const knownTableNames = schema.tables.map((t) => t.name)
      const systemPrefixes = ['pg_', 'information_schema', 'sqlite_', 'system', 'sys', 'mysql', 'performance_schema']
      for (let j = 0; j < stmt.length - 1; j++) {
        const kw = stmt[j]
        if (
          kw.type === 'word' &&
          (kw.upper === 'FROM' || kw.upper === 'JOIN' || kw.upper === 'UPDATE' || kw.upper === 'INTO')
        ) {
          let tblTok = stmt[j + 1]
          if (!tblTok || tblTok.value === '(') continue
          // Skip schema. prefix if present
          let schemaPrefix = ''
          if (stmt[j + 2]?.value === '.' && stmt[j + 3]) {
            schemaPrefix = stripIdentQuotes(tblTok.value).toLowerCase()
            tblTok = stmt[j + 3]
          }
          if (
            tblTok.type !== 'word' &&
            tblTok.type !== 'quoted_ident' &&
            tblTok.type !== 'backtick_ident' &&
            tblTok.type !== 'bracket_ident'
          ) {
            continue
          }
          const rawName = stripIdentQuotes(tblTok.value)
          const lower = rawName.toLowerCase()
          if (
            tableNamesLower.has(lower) ||
            cteNames.has(lower) ||
            systemPrefixes.some((p) => lower.startsWith(p) || schemaPrefix === p)
          ) {
            continue
          }
          const closest = findClosestMatch(rawName, knownTableNames, 2)
          if (closest && closest.toLowerCase() !== lower) {
            const fixedIdent = quoteIdentForEngine(engine, closest)
            push({
              severity: 'warning',
              code: 'UNKNOWN_TABLE_TYPO',
              title: `"${rawName}" tablosu bulunamadı — "${closest}" mi demek istediniz?`,
              message: `Aktif veritabanında "${rawName}" adında bir tablo yok. En yakın eşleşme: "${closest}".`,
              line: tblTok.line,
              col: tblTok.col,
              start: tblTok.start,
              end: tblTok.end,
              fix: {
                label: `"${closest}" olarak düzelt`,
                apply: (src) => replaceSpan(src, tblTok.start, tblTok.end, fixedIdent),
              },
            })
          }
        }
      }

      // 4g. Schema-aware alias.column / table.column typo check
      const { aliases } = extractTableAliases(sql, engine, schema.tables)
      for (let j = 0; j < stmt.length - 2; j++) {
        if (stmt[j + 1]?.value === '.') {
          const left = stripIdentQuotes(stmt[j].value).toLowerCase()
          const rightTok = stmt[j + 2]
          if (rightTok.value === '*') continue
          const tbl = aliases[left]
          if (!tbl) continue
          const cols = schema.columnsByTable[`${tbl.schema}.${tbl.name}`] || schema.columnsByTable[tbl.name]
          if (!cols || cols.length === 0) continue
          const colRaw = stripIdentQuotes(rightTok.value)
          if (cols.some((c) => c.name.toLowerCase() === colRaw.toLowerCase())) continue
          const closestCol = findClosestMatch(
            colRaw,
            cols.map((c) => c.name),
            2,
          )
          if (closestCol) {
            const fixedCol = quoteIdentForEngine(engine, closestCol)
            push({
              severity: 'error',
              code: 'UNKNOWN_COLUMN_TYPO',
              title: `"${tbl.name}.${colRaw}" sütunu bulunamadı → "${closestCol}"`,
              message: `"${tbl.name}" tablosunda "${colRaw}" sütunu yok. En yakın sütun: "${closestCol}".`,
              line: rightTok.line,
              col: rightTok.col,
              start: rightTok.start,
              end: rightTok.end,
              fix: {
                label: `"${closestCol}" olarak düzelt`,
                apply: (src) => replaceSpan(src, rightTok.start, rightTok.end, fixedCol),
              },
            })
          }
        }
      }
    }
  }

  // 5. Runtime DB error analyzer (if query just failed against the live server)
  if (runtimeError && runtimeError.trim()) {
    const rtDiags = analyzeRuntimeError(sql, engine, schema, runtimeError)
    for (const rd of rtDiags) {
      push({ ...rd, fromRuntime: true })
    }
  }

  return diags
}

function analyzeRuntimeError(
  sql: string,
  engine: SqlEngine,
  schema: SqlSchemaContext,
  err: string,
): Omit<SqlDiagnostic, 'id'>[] {
  const out: Omit<SqlDiagnostic, 'id'>[] = []

  // Missing relation / table across PG, MySQL, SQLite, MSSQL, ClickHouse
  const missingTableMatch =
    err.match(/relation "([^"]+)" does not exist/i) ||
    err.match(/Table '([^']+)' doesn't exist/i) ||
    err.match(/no such table:\s*([^\s;]+)/i) ||
    err.match(/Invalid object name '([^']+)'/i) ||
    err.match(/Table ([^\s]+) doesn't exist/i)

  if (missingTableMatch) {
    const badRaw = missingTableMatch[1].split('.').pop() || missingTableMatch[1]
    const closest = findClosestMatch(
      badRaw,
      schema.tables.map((t) => t.name),
      3,
    )
    const idx = sql.toLowerCase().indexOf(badRaw.toLowerCase())
    const pos = idx >= 0 ? getLineColAt(sql, idx) : { line: 1, col: 1 }
    out.push({
      severity: 'error',
      code: 'RUNTIME_MISSING_TABLE',
      title: closest
        ? `Sunucu Hatası: "${badRaw}" tablosu yok → "${closest}" olabilir mi?`
        : `Sunucu Hatası: "${badRaw}" tablosu bulunamadı`,
      message: closest
        ? `Veritabanı "${badRaw}" tablosunu bulamadı. Mevcut tablolardan en yakın eşleşme "${closest}".`
        : `Veritabanında "${badRaw}" adında bir tablo bulunamadı. Tablo adını ve aktif şemayı kontrol edin.`,
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + badRaw.length : 0,
      fix:
        closest && idx >= 0
          ? {
              label: `"${badRaw}" → "${closest}" olarak düzelt`,
              apply: (src) => {
                const escaped = badRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                return src.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), quoteIdentForEngine(engine, closest))
              },
            }
          : undefined,
    })
  }

  // Missing column across PG, MySQL, SQLite, MSSQL, ClickHouse
  const missingColMatch =
    err.match(/column "([^"]+)" does not exist/i) ||
    err.match(/Unknown column '([^']+)'/i) ||
    err.match(/no such column:\s*([^\s;]+)/i) ||
    err.match(/Invalid column name '([^']+)'/i) ||
    err.match(/Missing columns:\s*'([^']+)'/i)

  if (missingColMatch) {
    const badCol = missingColMatch[1].split('.').pop() || missingColMatch[1]
    const allCols = Object.values(schema.columnsByTable)
      .flat()
      .map((c) => c.name)
    const closest = findClosestMatch(badCol, allCols, 3)
    const idx = sql.toLowerCase().indexOf(badCol.toLowerCase())
    const pos = idx >= 0 ? getLineColAt(sql, idx) : { line: 1, col: 1 }
    out.push({
      severity: 'error',
      code: 'RUNTIME_MISSING_COLUMN',
      title: closest
        ? `Sunucu Hatası: "${badCol}" sütunu yok → "${closest}" olabilir mi?`
        : `Sunucu Hatası: "${badCol}" sütunu bulunamadı`,
      message: closest
        ? `"${badCol}" sütunu bulunamadı. En yakın sütun adı: "${closest}".`
        : `"${badCol}" sütunu seçili tabloda bulunamadı. Sağdaki Şema & Yardım panelinden geçerli sütunları görebilirsiniz.`,
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + badCol.length : 0,
      fix:
        closest && idx >= 0
          ? {
              label: `"${badCol}" → "${closest}" olarak düzelt`,
              apply: (src) => {
                const escaped = badCol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                return src.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), quoteIdentForEngine(engine, closest))
              },
            }
          : undefined,
    })
  }

  // Syntax error near token
  const nearMatch =
    err.match(/syntax error at or near "([^"]+)"/i) ||
    err.match(/near '([^']+)'/i) ||
    err.match(/near "([^"]+)"/i) ||
    err.match(/Incorrect syntax near '([^']+)'/i)

  if (nearMatch && out.length === 0) {
    const nearToken = nearMatch[1]
    const idx = sql.toLowerCase().indexOf(nearToken.toLowerCase())
    const pos = idx >= 0 ? getLineColAt(sql, idx) : { line: 1, col: 1 }
    const typoFix = KEYWORD_TYPOS[nearToken.toUpperCase()]
    out.push({
      severity: 'error',
      code: 'RUNTIME_SYNTAX',
      title: `Sözdizimi Hatası: "${nearToken}" yakınında (Satır ${pos.line})`,
      message: typoFix
        ? `"${nearToken}" ifadesinde yazım hatası var; "${typoFix}" olarak düzeltilebilir.`
        : `Veritabanı sunucusu "${nearToken}" ifadesi civarında sözdizimi hatası bildirdi. Eksik virgül, parantez veya motor sözdizimini kontrol edin.`,
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + nearToken.length : 0,
      fix:
        typoFix && idx >= 0
          ? {
              label: `"${nearToken}" → "${typoFix}" olarak düzelt`,
              apply: (src) => replaceSpan(src, idx, idx + nearToken.length, typoFix),
            }
          : undefined,
    })
  }

  return out
}

/** Iteratively applies all safe auto-fixes (excluding destructive/template-only warnings like MISSING_WHERE) */
export function applyAllSafeFixes(
  sql: string,
  engine: SqlEngine,
  schema: SqlSchemaContext,
  runtimeError?: string | null,
): { sql: string; fixedCount: number; appliedTitles: string[] } {
  let current = sql
  const appliedTitles: string[] = []
  const skipCodes = new Set(['MISSING_WHERE'])

  for (let step = 0; step < 15; step++) {
    const diags = analyzeSql(current, engine, schema, step === 0 ? runtimeError : null)
    const candidate = diags.find((d) => d.fix && !skipCodes.has(d.code))
    if (!candidate || !candidate.fix) break
    const next = candidate.fix.apply(current)
    if (next === current) break
    current = next
    appliedTitles.push(candidate.title)
  }

  return { sql: current, fixedCount: appliedTitles.length, appliedTitles }
}

/** Context-aware SQL IntelliSense / Autocomplete */
export function getSqlCompletions(
  sql: string,
  cursorPos: number,
  engine: SqlEngine,
  schema: SqlSchemaContext,
  forceOpen = false,
): { items: SqlCompletionItem[]; replaceStart: number; replaceEnd: number } {
  const before = sql.slice(0, cursorPos)
  const wordMatch = before.match(/([A-Za-z0-9_$\u00C0-\u024F]*)$/)
  const prefix = wordMatch ? wordMatch[1] : ''
  const replaceStart = cursorPos - prefix.length
  const replaceEnd = cursorPos

  // Check dot completion: `alias.` or `table.` or `schema.`
  const dotMatch = before.match(/([A-Za-z0-9_"`\[\]\u00C0-\u024F]+)\.([A-Za-z0-9_$\u00C0-\u024F]*)$/)
  if (dotMatch) {
    const leftRaw = stripIdentQuotes(dotMatch[1]).toLowerCase()
    const colPrefix = (dotMatch[2] || '').toLowerCase()
    const dotReplaceStart = cursorPos - (dotMatch[2]?.length || 0)

    const { aliases } = extractTableAliases(sql, engine, schema.tables)
    const matchedTable =
      aliases[leftRaw] || schema.tables.find((t) => t.name.toLowerCase() === leftRaw)

    const items: SqlCompletionItem[] = []
    if (matchedTable) {
      const cols =
        schema.columnsByTable[`${matchedTable.schema}.${matchedTable.name}`] ||
        schema.columnsByTable[matchedTable.name] ||
        []
      for (const c of cols) {
        if (!colPrefix || c.name.toLowerCase().includes(colPrefix)) {
          items.push({
            label: c.name,
            insertText: quoteIdentForEngine(engine, c.name),
            kind: 'column',
            detail: `${c.data_type}${c.is_primary_key ? ' • PK' : ''}${c.is_nullable ? '' : ' • NOT NULL'}`,
            documentation: `${matchedTable.name}.${c.name}`,
          })
        }
      }
    }

    // Schema prefix (`public.`, `dbo.`)
    for (const t of schema.tables) {
      if (t.schema.toLowerCase() === leftRaw && (!colPrefix || t.name.toLowerCase().includes(colPrefix))) {
        items.push({
          label: t.name,
          insertText: quoteIdentForEngine(engine, t.name),
          kind: 'table',
          detail: `${t.table_type} • ~${t.estimated_rows} satır`,
          documentation: `${t.schema}.${t.name} (${t.size_pretty})`,
        })
      }
    }

    return { items: items.slice(0, 18), replaceStart: dotReplaceStart, replaceEnd: cursorPos }
  }

  // Require at least 1 char unless forced (Ctrl+Space) or right after FROM/JOIN/etc.
  const prevTokens = tokenizeSql(before.slice(0, replaceStart), engine).filter((t) => t.type !== 'comment')
  const prevTok = prevTokens[prevTokens.length - 1]
  const prevUpper = prevTok?.type === 'word' ? prevTok.upper : prevTok?.value || ''

  const isTableContext = ['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE', 'TRUNCATE', 'DESCRIBE', 'DESC'].includes(prevUpper)
  const isColumnContext = ['SELECT', 'WHERE', 'AND', 'OR', 'ON', 'SET', 'BY', 'HAVING', ',', '(', 'DISTINCT'].includes(prevUpper)
  const isTypeContext = prevUpper === 'AS' && prevTokens[prevTokens.length - 3]?.upper === 'CAST'

  if (!forceOpen && !isTableContext && prefix.length < 2) {
    return { items: [], replaceStart, replaceEnd }
  }

  const lowerPrefix = prefix.toLowerCase()
  const items: SqlCompletionItem[] = []
  const seen = new Set<string>()
  const addItem = (item: SqlCompletionItem) => {
    const k = `${item.kind}:${item.label.toLowerCase()}`
    if (seen.has(k)) return
    seen.add(k)
    items.push(item)
  }

  const matchesPrefix = (text: string) =>
    !lowerPrefix || text.toLowerCase().startsWith(lowerPrefix) || text.toLowerCase().includes(lowerPrefix)

  // 1. Live tables (highest priority in table context)
  const addTables = () => {
    for (const t of schema.tables) {
      if (matchesPrefix(t.name)) {
        addItem({
          label: t.name,
          insertText: qualifyTableForEngine(engine, t),
          kind: 'table',
          detail: `${t.schema} • ~${t.estimated_rows} satır`,
          documentation: `${t.table_type} (${t.size_pretty})`,
        })
      }
    }
  }

  // 2. Live columns of referenced tables
  const addReferencedColumns = () => {
    const { referenced } = extractTableAliases(sql, engine, schema.tables)
    const targetTables = referenced.length > 0 ? referenced : schema.tables.slice(0, 6)
    for (const t of targetTables) {
      const cols =
        schema.columnsByTable[`${t.schema}.${t.name}`] || schema.columnsByTable[t.name] || []
      for (const c of cols) {
        if (matchesPrefix(c.name)) {
          addItem({
            label: c.name,
            insertText: quoteIdentForEngine(engine, c.name),
            kind: 'column',
            detail: `${t.name} • ${c.data_type}${c.is_primary_key ? ' • PK' : ''}`,
          })
        }
      }
    }
  }

  // 3. Engine-adapted snippets
  const snippets: SqlCompletionItem[] = [
    {
      label: 'sel (SELECT şablonu)',
      insertText:
        engine === 'mssql'
          ? 'SELECT TOP 100 *\nFROM tablo_adi\nWHERE 1 = 1;'
          : 'SELECT *\nFROM tablo_adi\nWHERE 1 = 1\nLIMIT 100;',
      kind: 'snippet',
      detail: `${engine.toUpperCase()} SELECT şablonu`,
    },
    {
      label: 'ins (INSERT şablonu)',
      insertText: "INSERT INTO tablo_adi (sutun1, sutun2)\nVALUES ('deger1', 'deger2');",
      kind: 'snippet',
      detail: 'INSERT INTO şablonu',
    },
    {
      label: 'upd (UPDATE şablonu)',
      insertText:
        engine === 'clickhouse'
          ? "ALTER TABLE tablo_adi\nUPDATE sutun1 = 'yeni_deger'\nWHERE id = 1;"
          : "UPDATE tablo_adi\nSET sutun1 = 'yeni_deger'\nWHERE id = 1;",
      kind: 'snippet',
      detail: 'UPDATE şablonu',
    },
    {
      label: 'del (DELETE şablonu)',
      insertText:
        engine === 'clickhouse'
          ? 'ALTER TABLE tablo_adi\nDELETE WHERE id = 1;'
          : 'DELETE FROM tablo_adi\nWHERE id = 1;',
      kind: 'snippet',
      detail: 'DELETE şablonu',
    },
    {
      label: 'join (INNER JOIN şablonu)',
      insertText: 'INNER JOIN diger_tablo dt ON dt.id = t.diger_id',
      kind: 'snippet',
      detail: 'JOIN bağlantısı',
    },
    {
      label: 'grp (GROUP BY & COUNT)',
      insertText: 'SELECT kategori, COUNT(*) AS adet\nFROM tablo_adi\nGROUP BY kategori\nORDER BY adet DESC;',
      kind: 'snippet',
      detail: 'Gruplama & sayım şablonu',
    },
    {
      label: 'cte (WITH CTE şablonu)',
      insertText: 'WITH gecici AS (\n  SELECT *\n  FROM tablo_adi\n)\nSELECT * FROM gecici;',
      kind: 'snippet',
      detail: 'Common Table Expression',
    },
    {
      label: 'crt (CREATE TABLE şablonu)',
      insertText:
        engine === 'mssql'
          ? 'CREATE TABLE dbo.yeni_tablo (\n  id INT IDENTITY(1,1) PRIMARY KEY,\n  ad NVARCHAR(255) NOT NULL,\n  olusturma DATETIME2 DEFAULT GETDATE()\n);'
          : engine === 'mysql' || engine === 'mariadb'
            ? 'CREATE TABLE IF NOT EXISTS `yeni_tablo` (\n  `id` INT AUTO_INCREMENT PRIMARY KEY,\n  `ad` VARCHAR(255) NOT NULL,\n  `olusturma` DATETIME DEFAULT CURRENT_TIMESTAMP\n);'
            : engine === 'sqlite'
              ? 'CREATE TABLE IF NOT EXISTS yeni_tablo (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  ad TEXT NOT NULL,\n  olusturma DATETIME DEFAULT CURRENT_TIMESTAMP\n);'
              : engine === 'clickhouse'
                ? 'CREATE TABLE IF NOT EXISTS yeni_tablo (\n  id UInt64,\n  ad String,\n  olusturma DateTime DEFAULT now()\n) ENGINE = MergeTree() ORDER BY id;'
                : 'CREATE TABLE IF NOT EXISTS public.yeni_tablo (\n  id SERIAL PRIMARY KEY,\n  ad TEXT NOT NULL,\n  olusturma TIMESTAMPTZ DEFAULT NOW()\n);',
      kind: 'snippet',
      detail: `${engine.toUpperCase()} tablo oluşturma`,
    },
  ]

  if (isTableContext) {
    addTables()
  } else if (isTypeContext) {
    for (const dt of ENGINE_TYPES[engine] || []) {
      if (matchesPrefix(dt)) {
        addItem({ label: dt, insertText: dt, kind: 'type', detail: `${engine.toUpperCase()} veri tipi` })
      }
    }
  } else if (isColumnContext) {
    addReferencedColumns()
    for (const fn of ENGINE_FUNCTIONS[engine] || []) {
      if (matchesPrefix(fn.name)) {
        addItem({
          label: fn.sig,
          insertText: `${fn.name}()`,
          kind: 'function',
          detail: fn.desc,
          cursorBack: 1,
        })
      }
    }
  }

  // Always include matching snippets, tables, columns, keywords, functions, types
  for (const s of snippets) {
    if (matchesPrefix(s.label)) addItem(s)
  }
  addTables()
  addReferencedColumns()

  const kwPool = [...(ENGINE_KEYWORDS[engine] || []), ...COMMON_KEYWORDS]
  for (const kw of kwPool) {
    if (matchesPrefix(kw)) {
      addItem({ label: kw, insertText: kw, kind: 'keyword', detail: 'SQL anahtar kelimesi' })
    }
  }

  for (const fn of ENGINE_FUNCTIONS[engine] || []) {
    if (matchesPrefix(fn.name)) {
      addItem({
        label: fn.sig,
        insertText: `${fn.name}()`,
        kind: 'function',
        detail: fn.desc,
        cursorBack: 1,
      })
    }
  }

  for (const dt of ENGINE_TYPES[engine] || []) {
    if (matchesPrefix(dt)) {
      addItem({ label: dt, insertText: dt, kind: 'type', detail: `${engine.toUpperCase()} veri tipi` })
    }
  }

  // Prioritize exact prefix matches over substring matches
  items.sort((a, b) => {
    const aStarts = a.label.toLowerCase().startsWith(lowerPrefix) ? 0 : 1
    const bStarts = b.label.toLowerCase().startsWith(lowerPrefix) ? 0 : 1
    return aStarts - bStarts
  })

  return { items: items.slice(0, 18), replaceStart, replaceEnd }
}

/** Clean multi-dialect SQL formatter (preserves string literals & comments) */
export function formatSql(sql: string, engine: SqlEngine): string {
  if (!sql.trim()) return sql
  const tokens = tokenizeSql(sql, engine)
  const majorClauses = new Set([
    'SELECT', 'FROM', 'WHERE', 'HAVING', 'LIMIT', 'OFFSET', 'VALUES', 'SET',
    'UNION', 'INTERSECT', 'EXCEPT', 'RETURNING', 'PREWHERE', 'SETTINGS',
  ])
  const twoWordClauses = new Set([
    'GROUP BY', 'ORDER BY', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL JOIN',
    'CROSS JOIN', 'INSERT INTO', 'DELETE FROM', 'PARTITION BY', 'UNION ALL',
  ])
  const uppercaseKeywords = new Set([
    ...COMMON_KEYWORDS.flatMap((k) => k.split(' ')),
    ...(ENGINE_KEYWORDS[engine] || []).flatMap((k) => k.split(' ')),
  ])

  const out: string[] = []
  let parenDepth = 0

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i]
    const next = tokens[i + 1]
    const prev = tokens[i - 1]

    if (tk.type === 'comment') {
      out.push((out.length > 0 ? '\n' : '') + tk.value + '\n')
      continue
    }

    // Two-word major clause at top level
    if (parenDepth === 0 && tk.type === 'word' && next?.type === 'word') {
      const pair = `${tk.upper} ${next.upper}`
      if (twoWordClauses.has(pair)) {
        if (out.length > 0 && !out[out.length - 1].endsWith('\n')) out.push('\n')
        out.push(pair)
        i++
        continue
      }
    }

    if (tk.type === 'punct') {
      if (tk.value === '(') {
        parenDepth++
        const needsSpace = prev && prev.type === 'word' && ['IN', 'VALUES', 'SET', 'AS', 'ON', 'AND', 'OR', 'WHERE'].includes(prev.upper)
        out.push((needsSpace ? ' ' : '') + '(')
      } else if (tk.value === ')') {
        parenDepth = Math.max(0, parenDepth - 1)
        out.push(')')
      } else if (tk.value === ',') {
        out.push(parenDepth === 0 ? ', ' : ', ')
      } else if (tk.value === ';') {
        out.push(';\n\n')
      } else if (tk.value === '.') {
        out.push('.')
      }
      continue
    }

    if (parenDepth === 0 && tk.type === 'word' && majorClauses.has(tk.upper)) {
      if (out.length > 0 && !out[out.length - 1].endsWith('\n')) out.push('\n')
      out.push(tk.upper)
      continue
    }

    if (parenDepth === 0 && tk.type === 'word' && (tk.upper === 'AND' || tk.upper === 'OR')) {
      out.push('\n  ' + tk.upper)
      continue
    }

    const formattedVal =
      tk.type === 'word' && uppercaseKeywords.has(tk.upper) ? tk.upper : tk.value

    const lastChunk = out[out.length - 1] || ''
    const noSpaceBefore =
      out.length === 0 ||
      lastChunk.endsWith('\n') ||
      lastChunk.endsWith(' ') ||
      lastChunk.endsWith('(') ||
      lastChunk.endsWith('.') ||
      lastChunk.endsWith('::') ||
      tk.value === '::'

    out.push((noSpaceBefore ? '' : ' ') + formattedVal)
  }

  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
