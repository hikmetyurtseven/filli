import type { ColumnInfo, SqlEngine, TableInfo } from '@/types'

export type AssistantLang = 'tr' | 'en'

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

const ENGINE_FUNCTIONS: Record<SqlEngine, { name: string; sig: string; desc: string; descEn: string }[]> = {
  postgres: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'MIN', sig: 'MIN(col)', desc: 'En küçük değer', descEn: 'Minimum value' },
    { name: 'MAX', sig: 'MAX(col)', desc: 'En büyük değer', descEn: 'Maximum value' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değeri döndürür', descEn: 'Returns the first non-NULL value' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat (TIMESTAMPTZ)', descEn: 'Current date and time (TIMESTAMPTZ)' },
    { name: 'DATE_TRUNC', sig: "DATE_TRUNC('day', col)", desc: 'Tarihi belirli hassasiyete yuvarlar', descEn: 'Truncates a date to the specified precision' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Grup satırlarını metin olarak birleştirir', descEn: 'Concatenates grouped values into text' },
    { name: 'JSONB_BUILD_OBJECT', sig: "JSONB_BUILD_OBJECT('k', v)", desc: 'JSONB nesnesi oluşturur', descEn: 'Builds a JSONB object' },
    { name: 'LOWER', sig: 'LOWER(col)', desc: 'Küçük harfe çevirir', descEn: 'Converts to lowercase' },
    { name: 'UPPER', sig: 'UPPER(col)', desc: 'Büyük harfe çevirir', descEn: 'Converts to uppercase' },
    { name: 'TRIM', sig: 'TRIM(col)', desc: 'Baş ve sondaki boşlukları siler', descEn: 'Removes leading and trailing whitespace' },
    { name: 'CAST', sig: 'CAST(expr AS type)', desc: 'Veri tipi dönüşümü', descEn: 'Data type conversion' },
    { name: 'ROW_NUMBER', sig: 'ROW_NUMBER() OVER (ORDER BY col)', desc: 'Pencere sıra numarası', descEn: 'Window row number' },
  ],
  cockroachdb: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli zaman damgası', descEn: 'Current timestamp' },
    { name: 'GEN_RANDOM_UUID', sig: 'gen_random_uuid()', desc: 'Rastgele UUID üretir', descEn: 'Generates a random UUID' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Metin birleştirme', descEn: 'String concatenation' },
    { name: 'CAST', sig: 'CAST(expr AS type)', desc: 'Tip dönüşümü', descEn: 'Type conversion' },
  ],
  mysql: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer döndürür', descEn: 'Returns fallback value if NULL' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat', descEn: 'Current date and time' },
    { name: 'CONCAT', sig: 'CONCAT(a, b)', desc: 'Metinleri birleştirir', descEn: 'Concatenates strings' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col SEPARATOR ', ')", desc: 'Grup değerlerini birleştirir', descEn: 'Concatenates grouped values' },
    { name: 'DATE_FORMAT', sig: "DATE_FORMAT(col, '%Y-%m-%d')", desc: 'Tarihi biçimlendirir', descEn: 'Formats a date' },
    { name: 'JSON_EXTRACT', sig: "JSON_EXTRACT(col, '$.key')", desc: 'JSON alanını okur', descEn: 'Reads a JSON field' },
    { name: 'CAST', sig: 'CAST(expr AS CHAR)', desc: 'Tip dönüşümü', descEn: 'Type conversion' },
  ],
  mariadb: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer', descEn: 'Fallback value if NULL' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'NOW', sig: 'NOW()', desc: 'Geçerli tarih ve saat', descEn: 'Current date and time' },
    { name: 'CONCAT', sig: 'CONCAT(a, b)', desc: 'Metinleri birleştirir', descEn: 'Concatenates strings' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col SEPARATOR ', ')", desc: 'Grup değerlerini birleştirir', descEn: 'Concatenates grouped values' },
    { name: 'CAST', sig: 'CAST(expr AS CHAR)', desc: 'Tip dönüşümü', descEn: 'Type conversion' },
  ],
  sqlite: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'IFNULL', sig: 'IFNULL(a, b)', desc: 'NULL ise alternatif değer', descEn: 'Fallback value if NULL' },
    { name: 'DATETIME', sig: "datetime('now')", desc: 'Geçerli UTC tarih/saat', descEn: 'Current UTC date/time' },
    { name: 'STRFTIME', sig: "strftime('%Y-%m-%d', col)", desc: 'Tarih biçimlendirici', descEn: 'Date formatter' },
    { name: 'GROUP_CONCAT', sig: "GROUP_CONCAT(col, ', ')", desc: 'Grup metin birleştirici', descEn: 'Grouped string concatenation' },
    { name: 'JSON_EXTRACT', sig: "json_extract(col, '$.key')", desc: 'JSON alanı okur', descEn: 'Reads a JSON field' },
    { name: 'TYPEOF', sig: 'typeof(col)', desc: 'SQLite depolama sınıfını döndürür', descEn: 'Returns SQLite storage class' },
  ],
  mssql: [
    { name: 'COUNT', sig: 'COUNT(*)', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'SUM', sig: 'SUM(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'AVG', sig: 'AVG(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'ISNULL', sig: 'ISNULL(a, b)', desc: 'NULL ise alternatif değer (T-SQL)', descEn: 'Fallback value if NULL (T-SQL)' },
    { name: 'COALESCE', sig: 'COALESCE(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'GETDATE', sig: 'GETDATE()', desc: 'Geçerli sunucu tarih/saati', descEn: 'Current server date/time' },
    { name: 'SYSDATETIME', sig: 'SYSDATETIME()', desc: 'Yüksek hassasiyetli tarih/saat', descEn: 'High-precision date/time' },
    { name: 'DATEADD', sig: 'DATEADD(day, -7, GETDATE())', desc: 'Tarihe süre ekler', descEn: 'Adds an interval to a date' },
    { name: 'DATEDIFF', sig: 'DATEDIFF(day, start_col, end_col)', desc: 'İki tarih arası fark', descEn: 'Difference between two dates' },
    { name: 'STRING_AGG', sig: "STRING_AGG(col, ', ')", desc: 'Grup değerlerini birleştirir', descEn: 'Concatenates grouped values' },
    { name: 'NEWID', sig: 'NEWID()', desc: 'Benzersiz UNIQUEIDENTIFIER üretir', descEn: 'Generates a unique UNIQUEIDENTIFIER' },
    { name: 'CONVERT', sig: 'CONVERT(NVARCHAR(50), col)', desc: 'T-SQL tip dönüştürme', descEn: 'T-SQL type conversion' },
  ],
  clickhouse: [
    { name: 'count', sig: 'count()', desc: 'Satır sayısını döndürür', descEn: 'Returns row count' },
    { name: 'sum', sig: 'sum(col)', desc: 'Toplam değer', descEn: 'Sum of values' },
    { name: 'avg', sig: 'avg(col)', desc: 'Ortalama değer', descEn: 'Average value' },
    { name: 'uniqExact', sig: 'uniqExact(col)', desc: 'Kesin benzersiz sayı', descEn: 'Exact unique count' },
    { name: 'ifNull', sig: 'ifNull(a, b)', desc: 'NULL ise alternatif değer', descEn: 'Fallback value if NULL' },
    { name: 'coalesce', sig: 'coalesce(a, b)', desc: 'İlk NULL olmayan değer', descEn: 'First non-NULL value' },
    { name: 'now', sig: 'now()', desc: 'Geçerli zaman damgası', descEn: 'Current timestamp' },
    { name: 'toStartOfDay', sig: 'toStartOfDay(col)', desc: 'Günün başlangıcına yuvarlar', descEn: 'Rounds down to the start of the day' },
    { name: 'groupArray', sig: 'groupArray(col)', desc: 'Grup değerlerini diziye toplar', descEn: 'Collects grouped values into an array' },
    { name: 'formatReadableSize', sig: 'formatReadableSize(bytes)', desc: 'Okunabilir boyut biçimi', descEn: 'Human-readable size format' },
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

export function getDialectReference(engine: SqlEngine, lang: AssistantLang = 'tr'): DialectReference {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr)
  switch (engine) {
    case 'mysql':
    case 'mariadb':
      return {
        engine,
        label: engine === 'mysql' ? 'MySQL' : 'MariaDB',
        identQuote: L('`tablo_adi`', '`table_name`'),
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'INT AUTO_INCREMENT PRIMARY KEY',
        currentTime: 'NOW()',
        nullCoalesce: 'IFNULL(a, b) / COALESCE(a, b)',
        stringConcat: "CONCAT(a, ' ', b)",
        caseInsensitiveLike: L('LIKE (varsayılan utf8mb4_ci duyarsız)', 'LIKE (case-insensitive by default with utf8mb4_ci)'),
        tips: [
          L('Tanımlayıcılar için ters tırnak (`...`) kullanılır.', 'Use backticks (`...`) for identifiers.'),
          L('PostgreSQL `ILIKE` ve `::tip` yerine `LIKE` ve `CAST(x AS CHAR)` kullanın.', 'Use `LIKE` and `CAST(x AS CHAR)` instead of PostgreSQL `ILIKE` and `::type`.'),
          L('Metin birleştirme için `||` yerine `CONCAT()` kullanın.', 'Use `CONCAT()` instead of `||` for string concatenation.'),
        ],
      }
    case 'sqlite':
      return {
        engine,
        label: 'SQLite',
        identQuote: L('"tablo_adi"', '"table_name"'),
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'INTEGER PRIMARY KEY AUTOINCREMENT',
        currentTime: 'CURRENT_TIMESTAMP',
        nullCoalesce: 'COALESCE(a, b) / IFNULL(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: L('LIKE (ASCII duyarsız)', 'LIKE (ASCII case-insensitive)'),
        tips: [
          L('SQLite `TRUNCATE TABLE` desteklemez; yerine `DELETE FROM tablo;` kullanılır.', 'SQLite does not support `TRUNCATE TABLE`; use `DELETE FROM table;` instead.'),
          L('`NOW()` yerine `CURRENT_TIMESTAMP` veya `datetime(\'now\')` kullanın.', 'Use `CURRENT_TIMESTAMP` or `datetime(\'now\')` instead of `NOW()`.'),
          L('Otomatik artan anahtar için `INTEGER PRIMARY KEY AUTOINCREMENT` gerekir.', 'Use `INTEGER PRIMARY KEY AUTOINCREMENT` for auto-incrementing keys.'),
        ],
      }
    case 'mssql':
      return {
        engine,
        label: 'Microsoft SQL Server (T-SQL)',
        identQuote: L('[tablo_adi]', '[table_name]'),
        pagination: 'SELECT TOP 100 ... / OFFSET 0 ROWS FETCH NEXT 100 ROWS ONLY',
        autoIncrement: 'INT IDENTITY(1,1) PRIMARY KEY',
        currentTime: 'GETDATE() / SYSDATETIME()',
        nullCoalesce: 'ISNULL(a, b) / COALESCE(a, b)',
        stringConcat: "CONCAT(a, ' ', b) / a + ' ' + b",
        caseInsensitiveLike: L('LIKE (varsayılan CI collation)', 'LIKE (default CI collation)'),
        tips: [
          L('T-SQL `LIMIT` yerine `SELECT TOP N` veya `ORDER BY ... OFFSET 0 ROWS FETCH NEXT N ROWS ONLY` kullanır.', 'T-SQL uses `SELECT TOP N` or `ORDER BY ... OFFSET 0 ROWS FETCH NEXT N ROWS ONLY` instead of `LIMIT`.'),
          L('Tanımlayıcılar `[sütun]` köşeli parantez ile çevrelenir.', 'Wrap identifiers in square brackets like `[column]`.'),
          L('Unicode metinlerde `NVARCHAR` ve `N\'metin\'` öneki önerilir.', 'Prefer `NVARCHAR` and the `N\'text\'` prefix for Unicode strings.'),
        ],
      }
    case 'clickhouse':
      return {
        engine,
        label: 'ClickHouse',
        identQuote: L('`tablo_adi` / "tablo_adi"', '`table_name` / "table_name"'),
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: L('Yok (UInt64 / UUID kullanın)', 'None (use UInt64 / UUID)'),
        currentTime: 'now()',
        nullCoalesce: 'ifNull(a, b) / coalesce(a, b)',
        stringConcat: "concat(a, ' ', b)",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          L('`CREATE TABLE` ifadesi mutlaka `ENGINE = MergeTree() ORDER BY ...` içermelidir.', '`CREATE TABLE` must include `ENGINE = MergeTree() ORDER BY ...`.'),
          L('Satır güncelleme/silme işlemleri `ALTER TABLE t UPDATE/DELETE ... WHERE ...` ile yapılır.', 'Row updates and deletes use `ALTER TABLE t UPDATE/DELETE ... WHERE ...`.'),
          L('Fonksiyon adları büyük/küçük harfe duyarlı olabilir (`ifNull`, `groupArray`, `now`).', 'Function names can be case-sensitive (`ifNull`, `groupArray`, `now`).'),
        ],
      }
    case 'cockroachdb':
      return {
        engine,
        label: 'CockroachDB',
        identQuote: L('"tablo_adi"', '"table_name"'),
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'UUID DEFAULT gen_random_uuid() / unique_rowid()',
        currentTime: 'NOW()',
        nullCoalesce: 'COALESCE(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          L('PostgreSQL uyumlu sözdizimi kullanır; ek olarak `UPSERT INTO` destekler.', 'Uses PostgreSQL-compatible syntax and also supports `UPSERT INTO`.'),
          L('Dağıtık ölçekleme için `SERIAL` yerine `UUID DEFAULT gen_random_uuid()` önerilir.', 'Prefer `UUID DEFAULT gen_random_uuid()` over `SERIAL` for distributed scaling.'),
        ],
      }
    default:
      return {
        engine: 'postgres',
        label: 'PostgreSQL',
        identQuote: L('"tablo_adi"', '"table_name"'),
        pagination: 'LIMIT 100 OFFSET 0',
        autoIncrement: 'GENERATED ALWAYS AS IDENTITY / SERIAL',
        currentTime: 'NOW() / CURRENT_TIMESTAMP',
        nullCoalesce: 'COALESCE(a, b)',
        stringConcat: "a || ' ' || b",
        caseInsensitiveLike: 'ILIKE',
        tips: [
          L('Tanımlayıcılar için çift tırnak (`"..."`), metinler için tek tırnak (`\'...\'`) kullanılır.', 'Use double quotes (`"..."`) for identifiers and single quotes (`\'...\'`) for strings.'),
          L('`IFNULL` yerine `COALESCE`, `AUTO_INCREMENT` yerine `SERIAL` veya `IDENTITY` kullanın.', 'Use `COALESCE` instead of `IFNULL`, and `SERIAL` or `IDENTITY` instead of `AUTO_INCREMENT`.'),
          L('`RETURNING *` ile INSERT/UPDATE/DELETE sonrası etkilenen satırları hemen görebilirsiniz.', 'Use `RETURNING *` to inspect affected rows after INSERT/UPDATE/DELETE.'),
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
  lang: AssistantLang = 'tr',
): string {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr)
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
    const colsStr = targetCols.length > 0 ? targetCols.map((c) => quoteIdentForEngine(engine, c.name)).join(', ') : L('sutun1, sutun2', 'column1, column2')
    const valsStr = targetCols.length > 0
      ? targetCols
          .map((c) => {
            const dt = c.data_type.toLowerCase()
            if (dt.includes('int') || dt.includes('num') || dt.includes('dec') || dt.includes('float') || dt.includes('double')) return '0'
            if (dt.includes('bool') || dt === 'bit') return engine === 'mssql' ? '1' : 'TRUE'
            return `'${L('deger', 'value')}'`
          })
          .join(', ')
      : L("'deger1', 'deger2'", "'value1', 'value2'")
    return `INSERT INTO ${tbl} (${colsStr})\nVALUES (${valsStr});`
  }

  if (kind === 'update') {
    const nonPk = columns.find((c) => !c.is_primary_key)?.name || columns[0]?.name || L('sutun', 'column')
    const qSet = quoteIdentForEngine(engine, nonPk)
    if (engine === 'clickhouse') {
      return `ALTER TABLE ${tbl}\nUPDATE ${qSet} = '${L('yeni_deger', 'new_value')}'\nWHERE ${qPk} = 1;`
    }
    return `UPDATE ${tbl}\nSET ${qSet} = '${L('yeni_deger', 'new_value')}'\nWHERE ${qPk} = 1;`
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
  lang: AssistantLang = 'tr',
): SqlDiagnostic[] {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr)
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
        title: L('Kapatılmamış metin tırnağı', 'Unclosed string literal'),
        message: L(
          `Satır ${tk.line}, sütun ${tk.col} konumunda başlayan tek tırnak (') kapatılmamış.`,
          `The single quote (') starting at line ${tk.line}, column ${tk.col} is not closed.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L("Eksik tek tırnağı (') ekle", "Add missing single quote (')"),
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
        title: L('Kapatılmamış tanımlayıcı tırnağı', 'Unclosed identifier quote'),
        message: L(
          `Satır ${tk.line}, sütun ${tk.col} konumundaki ${opener}...${closer} tanımlayıcısı kapatılmamış.`,
          `The ${opener}...${closer} identifier at line ${tk.line}, column ${tk.col} is not closed.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L(`Eksik '${closer}' karakterini ekle`, `Add missing '${closer}'`),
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
        title: L('Kapatılmamış blok yorum (/* ... */)', 'Unclosed block comment (/* ... */)'),
        message: L(
          `Satır ${tk.line} konumunda açılan blok yorum '*/' ile kapatılmamış.`,
          `The block comment opened at line ${tk.line} is not closed with '*/'.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L('Eksik */ kapatmasını ekle', 'Add missing */ terminator'),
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
          title: L('Fazladan kapanış parantezi ")"', 'Extra closing parenthesis ")"'),
          message: L(
            `Satır ${tk.line}, sütun ${tk.col} konumundaki ')' parantezinin karşılığı olan '(' bulunamadı.`,
            `No matching '(' was found for the ')' at line ${tk.line}, column ${tk.col}.`,
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('Fazladan ")" parantezini kaldır', 'Remove extra ")"'),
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
      title: L(
        `${missingCount} adet kapatılmamış "(" parantezi`,
        `${missingCount} unclosed "(" ${missingCount === 1 ? 'parenthesis' : 'parentheses'}`,
      ),
      message: L(
        `Satır ${first.line}, sütun ${first.col} konumunda açılan parantez kapatılmamış.`,
        `The parenthesis opened at line ${first.line}, column ${first.col} is not closed.`,
      ),
      line: first.line,
      col: first.col,
      start: first.start,
      end: first.end,
      fix: {
        label: L(`Eksik "${closers}" parantezini ekle`, `Add missing "${closers}"`),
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
        title: L(
          `Yazım hatası: "${tk.value}" → "${correct}"`,
          `Typo: "${tk.value}" → "${correct}"`,
        ),
        message: L(
          `"${tk.value}" geçerli bir SQL anahtar kelimesi değil. Muhtemelen "${correct}" demek istediniz.`,
          `"${tk.value}" is not a valid SQL keyword. Did you mean "${correct}"?`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L(`"${correct}" olarak düzelt`, `Fix as "${correct}"`),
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
          title: L(
            `"${next.value}" öncesinde gereksiz virgül`,
            `Trailing comma before "${next.value}"`,
          ),
          message: L(
            `Satır ${tk.line}, sütun ${tk.col} konumundaki virgül "${next.value}" öncesinde sözdizimi hatasına yol açar.`,
            `The comma at line ${tk.line}, column ${tk.col} causes a syntax error before "${next.value}".`,
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('Gereksiz virgülü sil', 'Remove trailing comma'),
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
        title: L(
          `Yinelenen anahtar kelime: "${tk.upper} ${tk.upper}"`,
          `Duplicate keyword: "${tk.upper} ${tk.upper}"`,
        ),
        message: L(
          `"${tk.upper}" kelimesi art arda iki kez yazılmış.`,
          `The keyword "${tk.upper}" is repeated consecutively.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L('Fazladan tekrarı sil', 'Remove duplicate keyword'),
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
        title: L(
          `NULL karşılaştırması: "${tk.value} NULL" yerine "${replacement}"`,
          `NULL comparison: use "${replacement}" instead of "${tk.value} NULL"`,
        ),
        message: L(
          `SQL'de NULL değerleri "${tk.value}" ile karşılaştırılamaz (her zaman UNKNOWN döner). "${replacement}" kullanılmalıdır.`,
          `NULL values cannot be compared with "${tk.value}" in SQL (it always evaluates to UNKNOWN). Use "${replacement}".`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: L(`"${replacement}" olarak düzelt`, `Fix as "${replacement}"`),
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
        title: L('Boş IN () listesi', 'Empty IN () list'),
        message: L(
          'IN () ifadesi en az bir değer veya alt sorgu içermelidir.',
          'An IN () clause must contain at least one value or subquery.',
        ),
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
        const engineLabel = engine === 'postgres' ? 'PostgreSQL' : 'CockroachDB'
        push({
          severity: 'error',
          code: 'DIALECT_BACKTICK',
          title: L(
            `${engineLabel} ters tırnak (\`) desteklemez`,
            `${engineLabel} does not support backticks (\`)`,
          ),
          message: L(
            `Ters tırnak (\`${inner}\`) MySQL sözdizimidir. Bu motorda çift tırnak (${fixed}) kullanılır.`,
            `Backticks (\`${inner}\`) are MySQL syntax. Use double quotes (${fixed}) on this engine.`,
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L(`${fixed} olarak dönüştür`, `Convert to ${fixed}`),
            apply: (src) => replaceSpan(src, tk.start, tk.end, fixed),
          },
        })
      } else if (engine === 'mssql') {
        const fixed = `[${inner.replace(/\]/g, ']]')}]`
        push({
          severity: 'error',
          code: 'DIALECT_BACKTICK_MSSQL',
          title: L(
            'MSSQL ters tırnak (`) desteklemez',
            'MSSQL does not support backticks (`)',
          ),
          message: L(
            `T-SQL'de tanımlayıcılar köşeli parantez (${fixed}) ile yazılır.`,
            `In T-SQL, identifiers are wrapped in square brackets (${fixed}).`,
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L(`${fixed} olarak dönüştür`, `Convert to ${fixed}`),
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
        title: L(
          `"ILIKE" ${engine.toUpperCase()} tarafından desteklenmez`,
          `"ILIKE" is not supported by ${engine.toUpperCase()}`,
        ),
        message: L(
          'ILIKE PostgreSQL/ClickHouse operatörüdür. Bu motorda LIKE kullanılmalıdır.',
          'ILIKE is a PostgreSQL/ClickHouse operator. Use LIKE on this engine.',
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: tk.end,
        fix: {
          label: L('"LIKE" olarak düzelt', 'Fix as "LIKE"'),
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
        title: L(
          `"::" tip dönüşümü ${engine.toUpperCase()} dilinde geçersiz`,
          `"::" cast syntax is not valid in ${engine.toUpperCase()}`,
        ),
        message: L(
          `"::" PostgreSQL sözdizimidir. Bu motorda "${castExpr}" kullanın.`,
          `"::" is PostgreSQL syntax. Use "${castExpr}" on this engine.`,
        ),
        line: tk.line,
        col: tk.col,
        start: prev.start,
        end: next.end,
        fix: {
          label: L(`"${castExpr}" olarak dönüştür`, `Convert to "${castExpr}"`),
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
          title: L(
            'PostgreSQL\'de "IFNULL" yerine "COALESCE" kullanılır',
            'Use "COALESCE" instead of "IFNULL" in PostgreSQL',
          ),
          message: L(
            'IFNULL() MySQL fonksiyonudur; PostgreSQL/CockroachDB için COALESCE() kullanın.',
            'IFNULL() is a MySQL function; use COALESCE() for PostgreSQL/CockroachDB.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('COALESCE olarak değiştir', 'Replace with COALESCE'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'COALESCE'),
          },
        })
      } else if (engine === 'mssql') {
        push({
          severity: 'error',
          code: 'DIALECT_IFNULL_MSSQL',
          title: L(
            'T-SQL\'de "IFNULL" yerine "ISNULL" kullanılır',
            'Use "ISNULL" instead of "IFNULL" in T-SQL',
          ),
          message: L(
            'MSSQL\'de IFNULL() tanımlı değildir; ISNULL() veya COALESCE() kullanın.',
            'IFNULL() is not defined in MSSQL; use ISNULL() or COALESCE().',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('ISNULL olarak değiştir', 'Replace with ISNULL'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'ISNULL'),
          },
        })
      } else if (engine === 'clickhouse' && tk.value !== 'ifNull') {
        push({
          severity: 'warning',
          code: 'DIALECT_IFNULL_CH',
          title: L(
            'ClickHouse\'da fonksiyon adı büyük/küçük harfe duyarlı: "ifNull"',
            'Function name is case-sensitive in ClickHouse: "ifNull"',
          ),
          message: L(
            'ClickHouse\'da camelCase "ifNull" veya "coalesce" kullanılması gerekir.',
            'Use camelCase "ifNull" or "coalesce" in ClickHouse.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('"ifNull" olarak düzelt', 'Fix as "ifNull"'),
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
        title: L(
          `GETDATE() yalnızca MSSQL (T-SQL) fonksiyonudur`,
          `GETDATE() is only available in MSSQL (T-SQL)`,
        ),
        message: L(
          `Bu veritabanında "${replacement}" kullanılmalıdır.`,
          `Use "${replacement}" in this database engine.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: closeTok.end,
        fix: {
          label: L(`"${replacement}" olarak dönüştür`, `Convert to "${replacement}"`),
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
          title: L(
            'MSSQL\'de NOW() yerine GETDATE() kullanılır',
            'Use GETDATE() instead of NOW() in MSSQL',
          ),
          message: L(
            'T-SQL\'de geçerli zaman için GETDATE() veya SYSDATETIME() kullanılmalıdır.',
            'Use GETDATE() or SYSDATETIME() for the current timestamp in T-SQL.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: endPos,
          fix: {
            label: L('GETDATE() olarak değiştir', 'Replace with GETDATE()'),
            apply: (src) => replaceSpan(src, tk.start, endPos, 'GETDATE()'),
          },
        })
      } else if (engine === 'sqlite') {
        const endPos = codeTokens[i + 2].end
        push({
          severity: 'error',
          code: 'DIALECT_NOW_SQLITE',
          title: L(
            'SQLite\'ta NOW() tanımlı değildir',
            'NOW() is not defined in SQLite',
          ),
          message: L(
            "SQLite'ta geçerli zaman için CURRENT_TIMESTAMP veya datetime('now') kullanılır.",
            "Use CURRENT_TIMESTAMP or datetime('now') for the current time in SQLite.",
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: endPos,
          fix: {
            label: L('CURRENT_TIMESTAMP olarak değiştir', 'Replace with CURRENT_TIMESTAMP'),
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
          title: L(
            'PostgreSQL\'de AUTO_INCREMENT yerine IDENTITY / SERIAL kullanılır',
            'Use IDENTITY / SERIAL instead of AUTO_INCREMENT in PostgreSQL',
          ),
          message: L(
            'AUTO_INCREMENT MySQL sözdizimidir. PostgreSQL\'de GENERATED BY DEFAULT AS IDENTITY kullanın.',
            'AUTO_INCREMENT is MySQL syntax. Use GENERATED BY DEFAULT AS IDENTITY in PostgreSQL.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('GENERATED BY DEFAULT AS IDENTITY yap', 'Change to GENERATED BY DEFAULT AS IDENTITY'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'GENERATED BY DEFAULT AS IDENTITY'),
          },
        })
      } else if (engine === 'sqlite') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_SQLITE',
          title: L(
            'SQLite\'ta "AUTO_INCREMENT" değil "AUTOINCREMENT" yazılır',
            'SQLite uses "AUTOINCREMENT" instead of "AUTO_INCREMENT"',
          ),
          message: L(
            'SQLite alt çizgisiz AUTOINCREMENT anahtar kelimesini kullanır.',
            'SQLite uses the AUTOINCREMENT keyword without an underscore.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('AUTOINCREMENT olarak düzelt', 'Fix as AUTOINCREMENT'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'AUTOINCREMENT'),
          },
        })
      } else if (engine === 'mssql') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_MSSQL',
          title: L(
            'MSSQL\'de AUTO_INCREMENT yerine IDENTITY(1,1) kullanılır',
            'Use IDENTITY(1,1) instead of AUTO_INCREMENT in MSSQL',
          ),
          message: L(
            'T-SQL otomatik artan sütunlar için IDENTITY(1,1) kullanır.',
            'T-SQL uses IDENTITY(1,1) for auto-incrementing columns.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('IDENTITY(1,1) olarak değiştir', 'Replace with IDENTITY(1,1)'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'IDENTITY(1,1)'),
          },
        })
      } else if (engine === 'clickhouse') {
        push({
          severity: 'error',
          code: 'DIALECT_AUTOINC_CH',
          title: L(
            'ClickHouse AUTO_INCREMENT desteklemez',
            'ClickHouse does not support AUTO_INCREMENT',
          ),
          message: L(
            'ClickHouse analitik sütun motorudur; otomatik artan sayaç yerine UInt64 veya UUID kullanın.',
            'ClickHouse is a columnar analytics engine; use UInt64 or UUID instead of auto-increment.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('AUTO_INCREMENT ifadesini kaldır', 'Remove AUTO_INCREMENT'),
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
          title: L(
            `MySQL/MariaDB için "${rep}" önerilir`,
            `"${rep}" is recommended for MySQL/MariaDB`,
          ),
          message: L(
            'SERIAL PostgreSQL takma adıdır; açık tip ve AUTO_INCREMENT kullanmanız önerilir.',
            'SERIAL is a PostgreSQL alias; prefer an explicit integer type with AUTO_INCREMENT.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L(`"${rep}" olarak dönüştür`, `Convert to "${rep}"`),
            apply: (src) => replaceSpan(src, tk.start, tk.end, rep),
          },
        })
      } else if (engine === 'sqlite') {
        push({
          severity: 'error',
          code: 'DIALECT_SERIAL_SQLITE',
          title: L(
            'SQLite SERIAL tipini otomatik artan olarak tanımaz',
            'SQLite does not recognize SERIAL as auto-incrementing',
          ),
          message: L(
            'SQLite\'ta otomatik artan birincil anahtar için INTEGER PRIMARY KEY AUTOINCREMENT gerekir.',
            'Use INTEGER PRIMARY KEY AUTOINCREMENT for an auto-incrementing primary key in SQLite.',
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L('INTEGER olarak değiştir', 'Replace with INTEGER'),
            apply: (src) => replaceSpan(src, tk.start, tk.end, 'INTEGER'),
          },
        })
      } else if (engine === 'mssql') {
        const rep = tk.upper === 'BIGSERIAL' ? 'BIGINT IDENTITY(1,1)' : 'INT IDENTITY(1,1)'
        push({
          severity: 'error',
          code: 'DIALECT_SERIAL_MSSQL',
          title: L(
            `MSSQL'de "${tk.upper}" geçersizdir`,
            `"${tk.upper}" is not valid in MSSQL`,
          ),
          message: L(
            `T-SQL'de "${rep}" kullanılmalıdır.`,
            `Use "${rep}" in T-SQL.`,
          ),
          line: tk.line,
          col: tk.col,
          start: tk.start,
          end: tk.end,
          fix: {
            label: L(`"${rep}" olarak dönüştür`, `Convert to "${rep}"`),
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
        title: L(
          `PostgreSQL'de "LIMIT ${offsetNum}, ${countNum}" desteklenmez`,
          `"LIMIT ${offsetNum}, ${countNum}" is not supported in PostgreSQL`,
        ),
        message: L(
          `MySQL virgüllü LIMIT sözdizimi yerine "${replacement}" kullanılmalıdır.`,
          `Use "${replacement}" instead of MySQL comma-separated LIMIT syntax.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: endPos,
        fix: {
          label: L(`"${replacement}" olarak dönüştür`, `Convert to "${replacement}"`),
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
        title: L(
          'SQLite "TRUNCATE TABLE" komutunu desteklemez',
          'SQLite does not support "TRUNCATE TABLE"',
        ),
        message: L(
          'SQLite\'ta tabloyu boşaltmak için "DELETE FROM" komutu kullanılır.',
          'Use "DELETE FROM" to clear a table in SQLite.',
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: L('"DELETE FROM" olarak dönüştür', 'Convert to "DELETE FROM"'),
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
        title: L(
          `"SHOW ${next.upper}" bu SQL motorunda desteklenmez`,
          `"SHOW ${next.upper}" is not supported by this SQL engine`,
        ),
        message: L(
          `MySQL komutu yerine ${engine.toUpperCase()} uyumlu sistem sorgusu kullanın.`,
          `Use a ${engine.toUpperCase()}-compatible system query instead of the MySQL command.`,
        ),
        line: tk.line,
        col: tk.col,
        start: tk.start,
        end: next.end,
        fix: {
          label: L(
            `${engine.toUpperCase()} karşılığına dönüştür`,
            `Convert to ${engine.toUpperCase()} equivalent`,
          ),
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
          title: L(
            `MSSQL "LIMIT ${numTok.value}" sözdizimini desteklemez`,
            `MSSQL does not support "LIMIT ${numTok.value}" syntax`,
          ),
          message: L(
            `T-SQL'de satır sınırlamak için "SELECT TOP ${numTok.value} ..." kullanılmalıdır.`,
            `Use "SELECT TOP ${numTok.value} ..." to limit rows in T-SQL.`,
          ),
          line: limitTok.line,
          col: limitTok.col,
          start: limitTok.start,
          end: numTok.end,
          fix: {
            label: L(
              `"SELECT TOP ${numTok.value}" biçimine dönüştür`,
              `Convert to "SELECT TOP ${numTok.value}"`,
            ),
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
          title: L(
            `"SELECT TOP ${numTok.value}" yalnızca MSSQL sözdizimidir`,
            `"SELECT TOP ${numTok.value}" is MSSQL-only syntax`,
          ),
          message: L(
            `Bu veritabanında satır sınırlamak için sorgu sonuna "LIMIT ${numTok.value}" eklenir.`,
            `Add "LIMIT ${numTok.value}" at the end of the query to limit rows on this engine.`,
          ),
          line: topTok.line,
          col: topTok.col,
          start: topTok.start,
          end: numTok.end,
          fix: {
            label: L(
              `"LIMIT ${numTok.value}" biçimine dönüştür`,
              `Convert to "LIMIT ${numTok.value}"`,
            ),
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
        title: L(
          'ClickHouse CREATE TABLE ifadesinde ENGINE eksik',
          'Missing ENGINE in ClickHouse CREATE TABLE',
        ),
        message: L(
          'ClickHouse tabloları mutlaka bir tablo motoru (örn. ENGINE = MergeTree() ORDER BY tuple()) belirtmelidir.',
          'ClickHouse tables must specify a table engine (e.g. ENGINE = MergeTree() ORDER BY tuple()).',
        ),
        line: first.line,
        col: first.col,
        start: stmtStart,
        end: stmtEnd,
        fix: {
          label: L(
            'ENGINE = MergeTree() ORDER BY tuple() ekle',
            'Add ENGINE = MergeTree() ORDER BY tuple()',
          ),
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
        title: L(
          'ClickHouse\'da satır silme "ALTER TABLE ... DELETE WHERE ..." ile yapılır',
          'Row deletion in ClickHouse uses "ALTER TABLE ... DELETE WHERE ..."',
        ),
        message: L(
          'MergeTree tablolarında standart DELETE FROM yerine ALTER TABLE ... DELETE WHERE ... önerilir.',
          'For MergeTree tables, ALTER TABLE ... DELETE WHERE ... is recommended instead of DELETE FROM.',
        ),
        line: first.line,
        col: first.col,
        start: first.start,
        end: tblTok.end,
        fix: {
          label: L(
            `ALTER TABLE ${tblTok.value} DELETE olarak dönüştür`,
            `Convert to ALTER TABLE ${tblTok.value} DELETE`,
          ),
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
          title: L(
            `Dikkat: WHERE koşulu olmayan ${first.upper} komutu`,
            `Warning: ${first.upper} statement without a WHERE clause`,
          ),
          message: L(
            `Bu ${first.upper} ifadesi tablodaki TÜM satırları etkileyebilir. İstenmeyen veri kaybını önlemek için WHERE koşulu ekleyin.`,
            `This ${first.upper} statement may affect ALL rows in the table. Add a WHERE clause to prevent accidental data loss.`,
          ),
          line: first.line,
          col: first.col,
          start: first.start,
          end: stmtEnd,
          fix: {
            label: L('WHERE koşulu şablonu ekle', 'Add WHERE clause template'),
            apply: (src) => src.slice(0, stmtEnd) + ' WHERE id = 1' + src.slice(stmtEnd),
          },
        })
      }
      if (first.upper === 'UPDATE' && !stmt.some((t) => t.type === 'word' && t.upper === 'SET') && stmt.length >= 3) {
        const afterTable = stmt[1]
        push({
          severity: 'error',
          code: 'UPDATE_MISSING_SET',
          title: L(
            'UPDATE ifadesinde "SET" anahtar kelimesi eksik',
            'Missing "SET" keyword in UPDATE statement',
          ),
          message: L(
            'UPDATE <tablo> SET <sütun> = <değer> biçiminde yazılmalıdır.',
            'Use the syntax: UPDATE <table> SET <column> = <value>.',
          ),
          line: afterTable.line,
          col: afterTable.col,
          start: afterTable.start,
          end: afterTable.end,
          fix: {
            label: L('"SET" ekle', 'Add "SET"'),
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
              title: L(
                `"${rawName}" tablosu bulunamadı — "${closest}" mi demek istediniz?`,
                `Table "${rawName}" not found — did you mean "${closest}"?`,
              ),
              message: L(
                `Aktif veritabanında "${rawName}" adında bir tablo yok. En yakın eşleşme: "${closest}".`,
                `No table named "${rawName}" exists in the active database. Closest match: "${closest}".`,
              ),
              line: tblTok.line,
              col: tblTok.col,
              start: tblTok.start,
              end: tblTok.end,
              fix: {
                label: L(`"${closest}" olarak düzelt`, `Fix as "${closest}"`),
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
              title: L(
                `"${tbl.name}.${colRaw}" sütunu bulunamadı → "${closestCol}"`,
                `Column "${tbl.name}.${colRaw}" not found → "${closestCol}"`,
              ),
              message: L(
                `"${tbl.name}" tablosunda "${colRaw}" sütunu yok. En yakın sütun: "${closestCol}".`,
                `Table "${tbl.name}" has no column "${colRaw}". Closest column: "${closestCol}".`,
              ),
              line: rightTok.line,
              col: rightTok.col,
              start: rightTok.start,
              end: rightTok.end,
              fix: {
                label: L(`"${closestCol}" olarak düzelt`, `Fix as "${closestCol}"`),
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
    const rtDiags = analyzeRuntimeError(sql, engine, schema, runtimeError, lang)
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
  lang: AssistantLang = 'tr',
): Omit<SqlDiagnostic, 'id'>[] {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr)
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
        ? L(
            `Sunucu Hatası: "${badRaw}" tablosu yok → "${closest}" olabilir mi?`,
            `Server Error: table "${badRaw}" does not exist → did you mean "${closest}"?`,
          )
        : L(
            `Sunucu Hatası: "${badRaw}" tablosu bulunamadı`,
            `Server Error: table "${badRaw}" not found`,
          ),
      message: closest
        ? L(
            `Veritabanı "${badRaw}" tablosunu bulamadı. Mevcut tablolardan en yakın eşleşme "${closest}".`,
            `The database could not find table "${badRaw}". Closest existing match: "${closest}".`,
          )
        : L(
            `Veritabanında "${badRaw}" adında bir tablo bulunamadı. Tablo adını ve aktif şemayı kontrol edin.`,
            `No table named "${badRaw}" was found in the database. Check the table name and active schema.`,
          ),
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + badRaw.length : 0,
      fix:
        closest && idx >= 0
          ? {
              label: L(
                `"${badRaw}" → "${closest}" olarak düzelt`,
                `Fix "${badRaw}" → "${closest}"`,
              ),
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
        ? L(
            `Sunucu Hatası: "${badCol}" sütunu yok → "${closest}" olabilir mi?`,
            `Server Error: column "${badCol}" does not exist → did you mean "${closest}"?`,
          )
        : L(
            `Sunucu Hatası: "${badCol}" sütunu bulunamadı`,
            `Server Error: column "${badCol}" not found`,
          ),
      message: closest
        ? L(
            `"${badCol}" sütunu bulunamadı. En yakın sütun adı: "${closest}".`,
            `Column "${badCol}" was not found. Closest column name: "${closest}".`,
          )
        : L(
            `"${badCol}" sütunu seçili tabloda bulunamadı. Sağdaki Şema & Yardım panelinden geçerli sütunları görebilirsiniz.`,
            `Column "${badCol}" was not found in the selected table. Check the Schema & Help panel on the right for valid columns.`,
          ),
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + badCol.length : 0,
      fix:
        closest && idx >= 0
          ? {
              label: L(
                `"${badCol}" → "${closest}" olarak düzelt`,
                `Fix "${badCol}" → "${closest}"`,
              ),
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
      title: L(
        `Sözdizimi Hatası: "${nearToken}" yakınında (Satır ${pos.line})`,
        `Syntax Error: near "${nearToken}" (Line ${pos.line})`,
      ),
      message: typoFix
        ? L(
            `"${nearToken}" ifadesinde yazım hatası var; "${typoFix}" olarak düzeltilebilir.`,
            `"${nearToken}" has a typo and can be corrected to "${typoFix}".`,
          )
        : L(
            `Veritabanı sunucusu "${nearToken}" ifadesi civarında sözdizimi hatası bildirdi. Eksik virgül, parantez veya motor sözdizimini kontrol edin.`,
            `The database server reported a syntax error near "${nearToken}". Check for missing commas, parentheses, or dialect-specific syntax.`,
          ),
      line: pos.line,
      col: pos.col,
      start: Math.max(0, idx),
      end: idx >= 0 ? idx + nearToken.length : 0,
      fix:
        typoFix && idx >= 0
          ? {
              label: L(
                `"${nearToken}" → "${typoFix}" olarak düzelt`,
                `Fix "${nearToken}" → "${typoFix}"`,
              ),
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
  lang: AssistantLang = 'tr',
): { sql: string; fixedCount: number; appliedTitles: string[] } {
  let current = sql
  const appliedTitles: string[] = []
  const skipCodes = new Set(['MISSING_WHERE'])

  for (let step = 0; step < 15; step++) {
    const diags = analyzeSql(current, engine, schema, step === 0 ? runtimeError : null, lang)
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
  lang: AssistantLang = 'tr',
): { items: SqlCompletionItem[]; replaceStart: number; replaceEnd: number } {
  const L = (tr: string, en: string) => (lang === 'en' ? en : tr)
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
          detail: `${t.table_type} • ~${t.estimated_rows} ${L('satır', 'rows')}`,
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
          detail: `${t.schema} • ~${t.estimated_rows} ${L('satır', 'rows')}`,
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
      label: L('sel (SELECT şablonu)', 'sel (SELECT template)'),
      insertText:
        engine === 'mssql'
          ? L('SELECT TOP 100 *\nFROM tablo_adi\nWHERE 1 = 1;', 'SELECT TOP 100 *\nFROM table_name\nWHERE 1 = 1;')
          : L('SELECT *\nFROM tablo_adi\nWHERE 1 = 1\nLIMIT 100;', 'SELECT *\nFROM table_name\nWHERE 1 = 1\nLIMIT 100;'),
      kind: 'snippet',
      detail: L(`${engine.toUpperCase()} SELECT şablonu`, `${engine.toUpperCase()} SELECT template`),
    },
    {
      label: L('ins (INSERT şablonu)', 'ins (INSERT template)'),
      insertText: L(
        "INSERT INTO tablo_adi (sutun1, sutun2)\nVALUES ('deger1', 'deger2');",
        "INSERT INTO table_name (column1, column2)\nVALUES ('value1', 'value2');",
      ),
      kind: 'snippet',
      detail: L('INSERT INTO şablonu', 'INSERT INTO template'),
    },
    {
      label: L('upd (UPDATE şablonu)', 'upd (UPDATE template)'),
      insertText:
        engine === 'clickhouse'
          ? L("ALTER TABLE tablo_adi\nUPDATE sutun1 = 'yeni_deger'\nWHERE id = 1;", "ALTER TABLE table_name\nUPDATE column1 = 'new_value'\nWHERE id = 1;")
          : L("UPDATE tablo_adi\nSET sutun1 = 'yeni_deger'\nWHERE id = 1;", "UPDATE table_name\nSET column1 = 'new_value'\nWHERE id = 1;"),
      kind: 'snippet',
      detail: L('UPDATE şablonu', 'UPDATE template'),
    },
    {
      label: L('del (DELETE şablonu)', 'del (DELETE template)'),
      insertText:
        engine === 'clickhouse'
          ? L('ALTER TABLE tablo_adi\nDELETE WHERE id = 1;', 'ALTER TABLE table_name\nDELETE WHERE id = 1;')
          : L('DELETE FROM tablo_adi\nWHERE id = 1;', 'DELETE FROM table_name\nWHERE id = 1;'),
      kind: 'snippet',
      detail: L('DELETE şablonu', 'DELETE template'),
    },
    {
      label: L('join (INNER JOIN şablonu)', 'join (INNER JOIN template)'),
      insertText: L('INNER JOIN diger_tablo dt ON dt.id = t.diger_id', 'INNER JOIN other_table ot ON ot.id = t.other_id'),
      kind: 'snippet',
      detail: L('JOIN bağlantısı', 'JOIN clause'),
    },
    {
      label: 'grp (GROUP BY & COUNT)',
      insertText: L(
        'SELECT kategori, COUNT(*) AS adet\nFROM tablo_adi\nGROUP BY kategori\nORDER BY adet DESC;',
        'SELECT category, COUNT(*) AS cnt\nFROM table_name\nGROUP BY category\nORDER BY cnt DESC;',
      ),
      kind: 'snippet',
      detail: L('Gruplama & sayım şablonu', 'Grouping & count template'),
    },
    {
      label: L('cte (WITH CTE şablonu)', 'cte (WITH CTE template)'),
      insertText: L(
        'WITH gecici AS (\n  SELECT *\n  FROM tablo_adi\n)\nSELECT * FROM gecici;',
        'WITH temp AS (\n  SELECT *\n  FROM table_name\n)\nSELECT * FROM temp;',
      ),
      kind: 'snippet',
      detail: 'Common Table Expression',
    },
    {
      label: L('crt (CREATE TABLE şablonu)', 'crt (CREATE TABLE template)'),
      insertText:
        engine === 'mssql'
          ? L(
              'CREATE TABLE dbo.yeni_tablo (\n  id INT IDENTITY(1,1) PRIMARY KEY,\n  ad NVARCHAR(255) NOT NULL,\n  olusturma DATETIME2 DEFAULT GETDATE()\n);',
              'CREATE TABLE dbo.new_table (\n  id INT IDENTITY(1,1) PRIMARY KEY,\n  name NVARCHAR(255) NOT NULL,\n  created_at DATETIME2 DEFAULT GETDATE()\n);',
            )
          : engine === 'mysql' || engine === 'mariadb'
            ? L(
                'CREATE TABLE IF NOT EXISTS `yeni_tablo` (\n  `id` INT AUTO_INCREMENT PRIMARY KEY,\n  `ad` VARCHAR(255) NOT NULL,\n  `olusturma` DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
                'CREATE TABLE IF NOT EXISTS `new_table` (\n  `id` INT AUTO_INCREMENT PRIMARY KEY,\n  `name` VARCHAR(255) NOT NULL,\n  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
              )
            : engine === 'sqlite'
              ? L(
                  'CREATE TABLE IF NOT EXISTS yeni_tablo (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  ad TEXT NOT NULL,\n  olusturma DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
                  'CREATE TABLE IF NOT EXISTS new_table (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  name TEXT NOT NULL,\n  created_at DATETIME DEFAULT CURRENT_TIMESTAMP\n);',
                )
              : engine === 'clickhouse'
                ? L(
                    'CREATE TABLE IF NOT EXISTS yeni_tablo (\n  id UInt64,\n  ad String,\n  olusturma DateTime DEFAULT now()\n) ENGINE = MergeTree() ORDER BY id;',
                    'CREATE TABLE IF NOT EXISTS new_table (\n  id UInt64,\n  name String,\n  created_at DateTime DEFAULT now()\n) ENGINE = MergeTree() ORDER BY id;',
                  )
                : L(
                    'CREATE TABLE IF NOT EXISTS public.yeni_tablo (\n  id SERIAL PRIMARY KEY,\n  ad TEXT NOT NULL,\n  olusturma TIMESTAMPTZ DEFAULT NOW()\n);',
                    'CREATE TABLE IF NOT EXISTS public.new_table (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  created_at TIMESTAMPTZ DEFAULT NOW()\n);',
                  ),
      kind: 'snippet',
      detail: L(`${engine.toUpperCase()} tablo oluşturma`, `${engine.toUpperCase()} create table`),
    },
  ]

  if (isTableContext) {
    addTables()
  } else if (isTypeContext) {
    for (const dt of ENGINE_TYPES[engine] || []) {
      if (matchesPrefix(dt)) {
        addItem({ label: dt, insertText: dt, kind: 'type', detail: `${engine.toUpperCase()} ${L('veri tipi', 'data type')}` })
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
          detail: L(fn.desc, fn.descEn),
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
      addItem({ label: kw, insertText: kw, kind: 'keyword', detail: L('SQL anahtar kelimesi', 'SQL keyword') })
    }
  }

  for (const fn of ENGINE_FUNCTIONS[engine] || []) {
    if (matchesPrefix(fn.name)) {
      addItem({
        label: fn.sig,
        insertText: `${fn.name}()`,
        kind: 'function',
        detail: L(fn.desc, fn.descEn),
        cursorBack: 1,
      })
    }
  }

  for (const dt of ENGINE_TYPES[engine] || []) {
    if (matchesPrefix(dt)) {
      addItem({ label: dt, insertText: dt, kind: 'type', detail: `${engine.toUpperCase()} ${L('veri tipi', 'data type')}` })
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
