import { tokenizeSql, type SqlToken } from '@/lib/sqlAssistant'
import type { SqlEngine, SqlTokenCategory } from '@/types'

export type SqlHighlightCategory = SqlTokenCategory | 'plain' | 'error-underline'

export interface SqlPalette {
  dark: Record<SqlTokenCategory, string>
  light: Record<SqlTokenCategory, string>
}

export const SQL_TOKEN_CATEGORIES: SqlTokenCategory[] = [
  'keyword',
  'function',
  'type',
  'string',
  'number',
  'comment',
  'operator',
  'identifier',
  'punctuation',
]

/**
 * Colour presets based on widely used editor themes.
 * `vscode` = Visual Studio Code "Dark+" / "Light+" (the default, most recognisable scheme).
 */
export const SQL_COLOR_PRESETS: { id: string; label: string; palette: SqlPalette }[] = [
  {
    id: 'vscode',
    label: 'Visual Studio Code (Dark+ / Light+)',
    palette: {
      dark: {
        keyword: '#569cd6',
        function: '#dcdcaa',
        type: '#4ec9b0',
        string: '#ce9178',
        number: '#b5cea8',
        comment: '#6a9955',
        operator: '#d4d4d4',
        identifier: '#9cdcfe',
        punctuation: '#d4d4d4',
      },
      light: {
        keyword: '#0000ff',
        function: '#795e26',
        type: '#267f99',
        string: '#a31515',
        number: '#098658',
        comment: '#008000',
        operator: '#000000',
        identifier: '#001080',
        punctuation: '#000000',
      },
    },
  },
  {
    id: 'one',
    label: 'Atom One Dark / One Light',
    palette: {
      dark: {
        keyword: '#c678dd',
        function: '#61afef',
        type: '#e5c07b',
        string: '#98c379',
        number: '#d19a66',
        comment: '#5c6370',
        operator: '#56b6c2',
        identifier: '#e06c75',
        punctuation: '#abb2bf',
      },
      light: {
        keyword: '#a626a4',
        function: '#4078f2',
        type: '#c18401',
        string: '#50a14f',
        number: '#986801',
        comment: '#a0a1a7',
        operator: '#0184bc',
        identifier: '#e45649',
        punctuation: '#383a42',
      },
    },
  },
  {
    id: 'github',
    label: 'GitHub Dark / Light',
    palette: {
      dark: {
        keyword: '#ff7b72',
        function: '#d2a8ff',
        type: '#79c0ff',
        string: '#a5d6ff',
        number: '#79c0ff',
        comment: '#8b949e',
        operator: '#ff7b72',
        identifier: '#e6edf3',
        punctuation: '#e6edf3',
      },
      light: {
        keyword: '#cf222e',
        function: '#8250df',
        type: '#0550ae',
        string: '#0a3069',
        number: '#0550ae',
        comment: '#6e7781',
        operator: '#cf222e',
        identifier: '#24292f',
        punctuation: '#24292f',
      },
    },
  },
  {
    id: 'monokai',
    label: 'Monokai',
    palette: {
      dark: {
        keyword: '#f92672',
        function: '#a6e22e',
        type: '#66d9ef',
        string: '#e6db74',
        number: '#ae81ff',
        comment: '#75715e',
        operator: '#f92672',
        identifier: '#f8f8f2',
        punctuation: '#f8f8f2',
      },
      light: {
        keyword: '#c2185b',
        function: '#5a8a00',
        type: '#007c99',
        string: '#8a7e00',
        number: '#7b4fd6',
        comment: '#8a8775',
        operator: '#c2185b',
        identifier: '#272822',
        punctuation: '#272822',
      },
    },
  },
  {
    id: 'dracula',
    label: 'Dracula',
    palette: {
      dark: {
        keyword: '#ff79c6',
        function: '#50fa7b',
        type: '#8be9fd',
        string: '#f1fa8c',
        number: '#bd93f9',
        comment: '#6272a4',
        operator: '#ff79c6',
        identifier: '#f8f8f2',
        punctuation: '#f8f8f2',
      },
      light: {
        keyword: '#b5179e',
        function: '#1b8a3a',
        type: '#007a99',
        string: '#8f7a00',
        number: '#6f42c1',
        comment: '#5b6b9a',
        operator: '#b5179e',
        identifier: '#282a36',
        punctuation: '#282a36',
      },
    },
  },
  {
    id: 'solarized',
    label: 'Solarized',
    palette: {
      dark: {
        keyword: '#859900',
        function: '#268bd2',
        type: '#b58900',
        string: '#2aa198',
        number: '#d33682',
        comment: '#586e75',
        operator: '#859900',
        identifier: '#93a1a1',
        punctuation: '#93a1a1',
      },
      light: {
        keyword: '#859900',
        function: '#268bd2',
        type: '#b58900',
        string: '#2aa198',
        number: '#d33682',
        comment: '#93a1a1',
        operator: '#859900',
        identifier: '#586e75',
        punctuation: '#586e75',
      },
    },
  },
]

export function resolveSqlPalette(
  presetId: string | undefined,
  isDark: boolean,
  overrides?: Partial<Record<SqlTokenCategory, string>>,
): Record<SqlTokenCategory, string> {
  const preset =
    SQL_COLOR_PRESETS.find((p) => p.id === presetId) ||
    SQL_COLOR_PRESETS.find((p) => p.id === 'vscode')!
  const base = isDark ? preset.palette.dark : preset.palette.light
  const out = { ...base }
  if (overrides) {
    for (const cat of SQL_TOKEN_CATEGORIES) {
      const v = overrides[cat]
      if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) out[cat] = v
    }
  }
  return out
}

/** Writes `--sql-<category>` CSS variables on <html> so the editor, previews and result grids share them. */
export function applySqlPaletteVars(palette: Record<SqlTokenCategory, string>) {
  const root = document.documentElement
  for (const cat of SQL_TOKEN_CATEGORIES) {
    root.style.setProperty(`--sql-${cat}`, palette[cat])
  }
}

const KEYWORDS = new Set(
  (
    'SELECT DISTINCT FROM WHERE AND OR NOT IN IS NULL AS ON JOIN INNER LEFT RIGHT FULL OUTER CROSS NATURAL USING ' +
    'GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET FETCH NEXT ROWS ROW ONLY FIRST TOP PERCENT TIES ' +
    'INSERT INTO VALUES UPDATE SET DELETE REPLACE UPSERT MERGE MATCHED ' +
    'CREATE TABLE VIEW INDEX UNIQUE DATABASE SCHEMA SEQUENCE TRIGGER PROCEDURE FUNCTION MATERIALIZED TEMP TEMPORARY ' +
    'ALTER ADD DROP COLUMN RENAME TO TRUNCATE CASCADE RESTRICT IF EXISTS CONSTRAINT ' +
    'PRIMARY FOREIGN KEY REFERENCES DEFAULT CHECK AUTO_INCREMENT AUTOINCREMENT IDENTITY SERIAL ' +
    'WITH RECURSIVE UNION ALL INTERSECT EXCEPT ' +
    'CASE WHEN THEN ELSE END BETWEEN LIKE ILIKE REGEXP RLIKE GLOB SIMILAR ANY SOME ESCAPE ' +
    'BEGIN COMMIT ROLLBACK TRANSACTION SAVEPOINT START ' +
    'EXPLAIN ANALYZE VACUUM PRAGMA SHOW DESCRIBE USE GRANT REVOKE ' +
    'RETURNING OVER PARTITION WINDOW RANGE PRECEDING FOLLOWING UNBOUNDED CURRENT LATERAL ' +
    'DECLARE EXEC EXECUTE GO OUTPUT APPLY PIVOT UNPIVOT ' +
    'ENGINE FINAL PREWHERE SAMPLE SETTINGS FORMAT ARRAY GLOBAL ATTACH DETACH OPTIMIZE ' +
    'TRUE FALSE UNKNOWN ON DUPLICATE CONFLICT DO NOTHING FOR SHARE NOWAIT LOCK'
  ).split(/\s+/),
)

const TYPES = new Set(
  (
    'INT INTEGER BIGINT SMALLINT TINYINT MEDIUMINT SERIAL BIGSERIAL BIT BOOL BOOLEAN ' +
    'DECIMAL NUMERIC FLOAT DOUBLE REAL MONEY ' +
    'CHAR VARCHAR NVARCHAR NCHAR TEXT NTEXT LONGTEXT MEDIUMTEXT TINYTEXT STRING CLOB ' +
    'BLOB BYTEA VARBINARY BINARY LONGBLOB ' +
    'DATE TIME TIMESTAMP TIMESTAMPTZ DATETIME DATETIME2 INTERVAL YEAR ' +
    'UUID UNIQUEIDENTIFIER JSON JSONB XML ENUM ' +
    'UINT8 UINT16 UINT32 UINT64 INT8 INT16 INT32 INT64 FLOAT32 FLOAT64 DATETIME64 ARRAY NULLABLE LOWCARDINALITY'
  ).split(/\s+/),
)

const FUNCTIONS = new Set(
  (
    'COUNT SUM AVG MIN MAX COALESCE NULLIF IFNULL ISNULL NVL NOW GETDATE SYSDATETIME CURRENT_TIMESTAMP CURRENT_DATE CURRENT_TIME ' +
    'CAST CONVERT TRY_CAST LOWER UPPER TRIM LTRIM RTRIM LENGTH LEN CHAR_LENGTH SUBSTRING SUBSTR REPLACE CONCAT CONCAT_WS ' +
    'ROUND FLOOR CEIL CEILING ABS MOD POWER SQRT RANDOM RAND ' +
    'DATE_TRUNC DATE_PART EXTRACT DATEADD DATEDIFF DATE_FORMAT STRFTIME DATETIME TODAY ' +
    'STRING_AGG GROUP_CONCAT ARRAY_AGG JSON_EXTRACT JSONB_BUILD_OBJECT JSON_BUILD_OBJECT ' +
    'ROW_NUMBER RANK DENSE_RANK NTILE LAG LEAD FIRST_VALUE LAST_VALUE ' +
    'NEWID GEN_RANDOM_UUID UUID_GENERATE_V4 UUID ' +
    'IF IIF GREATEST LEAST TYPEOF SQLITE_VERSION VERSION DATABASE CURRENT_USER ' +
    'GROUPARRAY UNIQEXACT IFNULL TOSTARTOFDAY FORMATREADABLESIZE TODATE TODATETIME'
  ).split(/\s+/),
)

export interface HighlightSegment {
  text: string
  cat: SqlHighlightCategory
  underline?: 'error' | 'warning'
}

export interface HighlightRange {
  start: number
  end: number
  severity: 'error' | 'warning' | 'info'
}

function categorize(
  tk: SqlToken,
  next: SqlToken | undefined,
  prev: SqlToken | undefined,
): SqlHighlightCategory {
  switch (tk.type) {
    case 'comment':
    case 'unclosed_comment':
      return 'comment'
    case 'string':
    case 'unclosed_string':
      return 'string'
    case 'number':
      return 'number'
    case 'operator':
      return 'operator'
    case 'punct':
      return 'punctuation'
    case 'quoted_ident':
    case 'backtick_ident':
    case 'bracket_ident':
    case 'unclosed_ident':
      return 'identifier'
    case 'word': {
      const u = tk.upper
      const afterObjectKeyword =
        prev?.type === 'word' &&
        ['INTO', 'TABLE', 'FROM', 'JOIN', 'UPDATE', 'VIEW', 'INDEX', 'EXISTS', 'ON'].includes(prev.upper)
      if (afterObjectKeyword && !KEYWORDS.has(u)) return 'identifier'
      if (next && next.value === '(' && (FUNCTIONS.has(u) || !KEYWORDS.has(u))) return 'function'
      if (KEYWORDS.has(u)) return 'keyword'
      if (TYPES.has(u)) return 'type'
      if (FUNCTIONS.has(u)) return 'function'
      return 'identifier'
    }
    default:
      return 'plain'
  }
}

/**
 * Splits `sql` into coloured segments (covering every character, including whitespace) so an
 * overlay <pre> can render it exactly underneath a transparent <textarea>.
 */
export function highlightSql(
  sql: string,
  engine: SqlEngine,
  ranges: HighlightRange[] = [],
): HighlightSegment[] {
  const tokens = tokenizeSql(sql, engine)
  const segs: HighlightSegment[] = []
  let pos = 0

  const underlineFor = (start: number, end: number): 'error' | 'warning' | undefined => {
    let found: 'error' | 'warning' | undefined
    for (const r of ranges) {
      if (r.end <= r.start) continue
      if (start < r.end && end > r.start) {
        if (r.severity === 'error') return 'error'
        if (r.severity === 'warning') found = 'warning'
      }
    }
    return found
  }

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i]
    if (tk.start > pos) {
      segs.push({ text: sql.slice(pos, tk.start), cat: 'plain' })
    }
    // tokens after this one (skipping comments) decide if a word is a function call
    let nextTok: SqlToken | undefined
    for (let j = i + 1; j < tokens.length; j++) {
      if (tokens[j].type !== 'comment') {
        nextTok = tokens[j]
        break
      }
    }
    // Function call detection requires `(` to directly follow the identifier (ignoring whitespace only)
    const adjacentNext = nextTok && nextTok.start >= tk.end ? nextTok : undefined
    const prevTok = i > 0 ? tokens[i - 1] : undefined
    segs.push({
      text: sql.slice(tk.start, tk.end),
      cat: categorize(tk, adjacentNext, prevTok),
      underline: underlineFor(tk.start, tk.end),
    })
    pos = tk.end
  }
  if (pos < sql.length) {
    segs.push({ text: sql.slice(pos), cat: 'plain' })
  }
  return segs
}
