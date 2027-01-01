use crate::models::*;
use anyhow::{anyhow, Result};
use serde_json::{Map, Value};
use std::collections::HashMap;

pub fn format_bytes(bytes: i64) -> String {
    if bytes <= 0 {
        return "0 B".to_string();
    }
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.2} MB", b / MB)
    } else if b >= KB {
        format!("{:.1} KB", b / KB)
    } else {
        format!("{} B", bytes)
    }
}

pub fn quote_ident(engine: SqlEngine, ident: &str) -> String {
    match engine {
        SqlEngine::Mysql | SqlEngine::Mariadb | SqlEngine::Clickhouse => {
            format!("`{}`", ident.replace('`', "``"))
        }
        SqlEngine::Mssql => format!("[{}]", ident.replace(']', "]]")),
        SqlEngine::Postgres | SqlEngine::Cockroachdb | SqlEngine::Sqlite => {
            format!("\"{}\"", ident.replace('"', "\"\""))
        }
    }
}

pub fn quote_literal(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Engine-aware SQL string literal quoting (escapes backslashes for MySQL/MariaDB/ClickHouse).
pub fn quote_literal_for(engine: SqlEngine, s: &str) -> String {
    match engine {
        SqlEngine::Mysql | SqlEngine::Mariadb | SqlEngine::Clickhouse => {
            let escaped = s
                .replace('\0', "")
                .replace('\\', "\\\\")
                .replace('\'', "''");
            format!("'{}'", escaped)
        }
        _ => format!("'{}'", s.replace('\0', "").replace('\'', "''")),
    }
}

pub fn qualify_table(engine: SqlEngine, schema: &str, table: &str) -> String {
    let s = schema.trim();
    match engine {
        SqlEngine::Sqlite => quote_ident(engine, table),
        SqlEngine::Mysql | SqlEngine::Mariadb | SqlEngine::Clickhouse => {
            if s.is_empty() || s == "main" || s == "public" {
                quote_ident(engine, table)
            } else {
                format!("{}.{}", quote_ident(engine, s), quote_ident(engine, table))
            }
        }
        SqlEngine::Mssql => {
            let schema_eff = if s.is_empty() || s == "public" { "dbo" } else { s };
            format!("{}.{}", quote_ident(engine, schema_eff), quote_ident(engine, table))
        }
        SqlEngine::Postgres | SqlEngine::Cockroachdb => {
            let schema_eff = if s.is_empty() { "public" } else { s };
            format!("{}.{}", quote_ident(engine, schema_eff), quote_ident(engine, table))
        }
    }
}

pub fn json_to_sql_literal(engine: SqlEngine, v: &Value, col_type: Option<&str>) -> String {
    match v {
        Value::Null => "NULL".to_string(),
        Value::Bool(b) => match engine {
            SqlEngine::Mssql | SqlEngine::Sqlite | SqlEngine::Clickhouse => {
                if *b { "1".to_string() } else { "0".to_string() }
            }
            _ => if *b { "TRUE".to_string() } else { "FALSE".to_string() },
        },
        Value::Number(n) => n.to_string(),
        Value::String(s) => {
            if s == "__DEFAULT__" {
                return "DEFAULT".to_string();
            }
            if s == "__NOW__" {
                return match engine {
                    SqlEngine::Mssql => "GETDATE()".to_string(),
                    SqlEngine::Sqlite => "CURRENT_TIMESTAMP".to_string(),
                    SqlEngine::Clickhouse => "now()".to_string(),
                    _ => "NOW()".to_string(),
                };
            }
            let lower_type = col_type.unwrap_or("").to_lowercase();
            let ql = quote_literal_for(engine, s);
            if matches!(engine, SqlEngine::Postgres | SqlEngine::Cockroachdb) {
                if lower_type.contains("jsonb") {
                    return format!("{}::jsonb", ql);
                } else if lower_type == "json" {
                    return format!("{}::json", ql);
                } else if lower_type.contains("uuid") {
                    return format!("{}::uuid", ql);
                }
            }
            if engine == SqlEngine::Mssql {
                format!("N{}", ql)
            } else {
                ql
            }
        }
        Value::Array(_) | Value::Object(_) => {
            let s = serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string());
            let lower_type = col_type.unwrap_or("").to_lowercase();
            let ql = quote_literal_for(engine, &s);
            if matches!(engine, SqlEngine::Postgres | SqlEngine::Cockroachdb) {
                if lower_type.contains("jsonb") {
                    return format!("{}::jsonb", ql);
                } else if lower_type == "json" {
                    return format!("{}::json", ql);
                }
            }
            ql
        }
    }
}

fn cast_col_to_text(engine: SqlEngine, expr: &str) -> String {
    match engine {
        SqlEngine::Postgres | SqlEngine::Cockroachdb => format!("{}::text", expr),
        SqlEngine::Mysql | SqlEngine::Mariadb => format!("CAST({} AS CHAR)", expr),
        SqlEngine::Sqlite => format!("CAST({} AS TEXT)", expr),
        SqlEngine::Mssql => format!("CAST({} AS NVARCHAR(MAX))", expr),
        SqlEngine::Clickhouse => format!("toString({})", expr),
    }
}

fn case_insensitive_like(engine: SqlEngine, expr: &str, pattern: &str) -> String {
    let text_expr = cast_col_to_text(engine, expr);
    let ql = quote_literal_for(engine, pattern);
    match engine {
        SqlEngine::Postgres | SqlEngine::Cockroachdb | SqlEngine::Clickhouse => {
            format!("{} ILIKE {}", text_expr, ql)
        }
        _ => format!("LOWER({}) LIKE LOWER({})", text_expr, ql),
    }
}

pub fn build_where_clause(
    engine: SqlEngine,
    alias: Option<&str>,
    filters: &[FilterRule],
    quick_search: Option<&str>,
    columns: &[ColumnInfo],
) -> String {
    let prefix = alias.map(|a| format!("{}.", a)).unwrap_or_default();
    let mut parts = Vec::new();

    for f in filters {
        let col_name = f.column.trim();
        if col_name.is_empty() {
            continue;
        }
        let col = format!("{}{}", prefix, quote_ident(engine, col_name));
        let text_col = cast_col_to_text(engine, &col);
        let op = f.operator.trim().to_uppercase();
        let clause = match op.as_str() {
            "IS NULL" => format!("{} IS NULL", col),
            "IS NOT NULL" => format!("{} IS NOT NULL", col),
            "ILIKE" => case_insensitive_like(engine, &col, &format!("%{}%", f.value)),
            "LIKE" => format!("{} LIKE {}", text_col, quote_literal_for(engine, &format!("%{}%", f.value))),
            "STARTS WITH" => case_insensitive_like(engine, &col, &format!("{}%", f.value)),
            "IN" => {
                let items: Vec<String> = f
                    .value
                    .split(',')
                    .map(|x| quote_literal_for(engine, x.trim()))
                    .collect();
                if items.is_empty() {
                    continue;
                }
                format!("{} IN ({})", text_col, items.join(", "))
            }
            "=" | "!=" | "<>" | ">" | ">=" | "<" | "<=" => {
                let safe_op = if op == "!=" { "<>" } else { op.as_str() };
                format!("{} {} {}", text_col, safe_op, quote_literal_for(engine, &f.value))
            }
            _ => case_insensitive_like(engine, &col, &format!("%{}%", f.value)),
        };
        parts.push(clause);
    }

    if let Some(q) = quick_search {
        let trimmed = q.trim();
        if !trimmed.is_empty() && !columns.is_empty() {
            let pat = format!("%{}%", trimmed);
            let or_parts: Vec<String> = columns
                .iter()
                .map(|c| {
                    let col = format!("{}{}", prefix, quote_ident(engine, &c.name));
                    case_insensitive_like(engine, &col, &pat)
                })
                .collect();
            parts.push(format!("({})", or_parts.join(" OR ")));
        }
    }

    if parts.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", parts.join(" AND "))
    }
}

pub fn build_row_where(
    engine: SqlEngine,
    pk_where: Option<&Map<String, Value>>,
    ctid: Option<&str>,
    col_types: &HashMap<String, String>,
) -> Result<String> {
    if let Some(pk) = pk_where {
        if !pk.is_empty() {
            let conds: Vec<String> = pk
                .iter()
                .map(|(k, v)| {
                    if v.is_null() {
                        format!("{} IS NULL", quote_ident(engine, k))
                    } else {
                        let t = col_types.get(k).map(|s| s.as_str());
                        format!(
                            "{} = {}",
                            quote_ident(engine, k),
                            json_to_sql_literal(engine, v, t)
                        )
                    }
                })
                .collect();
            return Ok(conds.join(" AND "));
        }
    }
    if let Some(c) = ctid {
        if !c.is_empty() && !c.starts_with("view-") && !c.starts_with("row-") {
            match engine {
                SqlEngine::Postgres => {
                    return Ok(format!("ctid = {}::tid", quote_literal(c)));
                }
                SqlEngine::Cockroachdb => {
                    return Ok(format!("rowid = {}", c));
                }
                SqlEngine::Sqlite => {
                    if let Some(rid) = c.strip_prefix("rowid:") {
                        return Ok(format!("rowid = {}", rid));
                    }
                    if c.chars().all(|ch| ch.is_ascii_digit() || ch == '-') {
                        return Ok(format!("rowid = {}", c));
                    }
                }
                _ => {}
            }
        }
    }
    Err(anyhow!(
        "{}",
        tr!(
            "Satırı benzersiz tanımlayacak PRIMARY KEY bulunamadı. Lütfen tabloya birincil anahtar (PRIMARY KEY) ekleyin.",
            "No PRIMARY KEY found to uniquely identify the row. Please add a primary key (PRIMARY KEY) to the table."
        )
    ))
}

pub fn build_change_statements(
    engine: SqlEngine,
    schema: &str,
    table: &str,
    columns: &[ColumnInfo],
    req: &ApplyChangesRequest,
) -> Result<Vec<String>> {
    let col_types: HashMap<String, String> = columns
        .iter()
        .map(|c| (c.name.clone(), format!("{} {}", c.data_type, c.udt_name)))
        .collect();
    let fq = qualify_table(engine, schema, table);
    let mut statements = Vec::new();

    for row in &req.inserts {
        if row.is_empty() {
            match engine {
                SqlEngine::Mysql | SqlEngine::Mariadb => {
                    statements.push(format!("INSERT INTO {} () VALUES ();", fq));
                }
                _ => {
                    statements.push(format!("INSERT INTO {} DEFAULT VALUES;", fq));
                }
            }
            continue;
        }
        let mut cols = Vec::new();
        let mut vals = Vec::new();
        for (k, v) in row {
            cols.push(quote_ident(engine, k));
            let t = col_types.get(k).map(|s| s.as_str());
            vals.push(json_to_sql_literal(engine, v, t));
        }
        statements.push(format!(
            "INSERT INTO {} ({}) VALUES ({});",
            fq,
            cols.join(", "),
            vals.join(", ")
        ));
    }

    for upd in &req.updates {
        if upd.changes.is_empty() {
            continue;
        }
        let where_sql = build_row_where(engine, upd.pk_where.as_ref(), upd.ctid.as_deref(), &col_types)?;
        let sets: Vec<String> = upd
            .changes
            .iter()
            .map(|(k, v)| {
                let t = col_types.get(k).map(|s| s.as_str());
                format!(
                    "{} = {}",
                    quote_ident(engine, k),
                    json_to_sql_literal(engine, v, t)
                )
            })
            .collect();
        if engine == SqlEngine::Clickhouse {
            statements.push(format!(
                "ALTER TABLE {} UPDATE {} WHERE {};",
                fq,
                sets.join(", "),
                where_sql
            ));
        } else {
            statements.push(format!(
                "UPDATE {} SET {} WHERE {};",
                fq,
                sets.join(", "),
                where_sql
            ));
        }
    }

    for del in &req.deletes {
        let where_sql = build_row_where(engine, del.pk_where.as_ref(), del.ctid.as_deref(), &col_types)?;
        if engine == SqlEngine::Clickhouse {
            statements.push(format!("ALTER TABLE {} DELETE WHERE {};", fq, where_sql));
        } else {
            statements.push(format!("DELETE FROM {} WHERE {};", fq, where_sql));
        }
    }

    Ok(statements)
}

fn map_column_type(engine: SqlEngine, raw_type: &str, is_pk: bool) -> (String, bool) {
    let upper = raw_type.trim().to_uppercase();
    match engine {
        SqlEngine::Postgres | SqlEngine::Cockroachdb => (raw_type.trim().to_string(), false),
        SqlEngine::Mysql | SqlEngine::Mariadb => match upper.as_str() {
            "SERIAL" => ("INT".to_string(), true),
            "BIGSERIAL" => ("BIGINT".to_string(), true),
            "TIMESTAMPTZ" => ("DATETIME".to_string(), false),
            "JSONB" => ("JSON".to_string(), false),
            "UUID" => ("CHAR(36)".to_string(), false),
            "BYTEA" => ("LONGBLOB".to_string(), false),
            "BOOLEAN" => ("TINYINT(1)".to_string(), false),
            _ => (raw_type.trim().to_string(), false),
        },
        SqlEngine::Sqlite => match upper.as_str() {
            "SERIAL" | "BIGSERIAL" => ("INTEGER".to_string(), is_pk),
            "VARCHAR(255)" | "VARCHAR(100)" | "UUID" | "JSON" | "JSONB" => ("TEXT".to_string(), false),
            "TIMESTAMPTZ" | "TIMESTAMP" => ("DATETIME".to_string(), false),
            "BYTEA" => ("BLOB".to_string(), false),
            _ => (raw_type.trim().to_string(), false),
        },
        SqlEngine::Mssql => match upper.as_str() {
            "SERIAL" => ("INT".to_string(), true),
            "BIGSERIAL" => ("BIGINT".to_string(), true),
            "TEXT" => ("NVARCHAR(MAX)".to_string(), false),
            "VARCHAR(255)" => ("NVARCHAR(255)".to_string(), false),
            "VARCHAR(100)" => ("NVARCHAR(100)".to_string(), false),
            "BOOLEAN" => ("BIT".to_string(), false),
            "TIMESTAMP" => ("DATETIME2".to_string(), false),
            "TIMESTAMPTZ" => ("DATETIMEOFFSET".to_string(), false),
            "UUID" => ("UNIQUEIDENTIFIER".to_string(), false),
            "JSONB" | "JSON" => ("NVARCHAR(MAX)".to_string(), false),
            "BYTEA" => ("VARBINARY(MAX)".to_string(), false),
            "DOUBLE PRECISION" => ("FLOAT".to_string(), false),
            _ => (raw_type.trim().to_string(), false),
        },
        SqlEngine::Clickhouse => match upper.as_str() {
            "SERIAL" | "INTEGER" => ("Int32".to_string(), false),
            "BIGSERIAL" | "BIGINT" => ("Int64".to_string(), false),
            "SMALLINT" => ("Int16".to_string(), false),
            "TEXT" | "VARCHAR(255)" | "VARCHAR(100)" | "JSON" | "JSONB" => ("String".to_string(), false),
            "BOOLEAN" => ("Bool".to_string(), false),
            "DATE" => ("Date".to_string(), false),
            "TIMESTAMP" | "TIMESTAMPTZ" => ("DateTime".to_string(), false),
            "UUID" => ("UUID".to_string(), false),
            "REAL" => ("Float32".to_string(), false),
            "DOUBLE PRECISION" => ("Float64".to_string(), false),
            _ => (raw_type.trim().to_string(), false),
        },
    }
}

fn adapt_default_expr(engine: SqlEngine, def: &str) -> String {
    let trimmed = def.trim();
    if trimmed.eq_ignore_ascii_case("NOW()") {
        match engine {
            SqlEngine::Mssql => "GETDATE()".to_string(),
            SqlEngine::Sqlite => "CURRENT_TIMESTAMP".to_string(),
            SqlEngine::Mysql | SqlEngine::Mariadb => "CURRENT_TIMESTAMP".to_string(),
            SqlEngine::Clickhouse => "now()".to_string(),
            _ => "NOW()".to_string(),
        }
    } else {
        trimmed.to_string()
    }
}

pub fn build_create_table_sql(engine: SqlEngine, req: &CreateTableRequest) -> Result<String> {
    let table_name = req.table_name.trim();
    if table_name.is_empty() {
        return Err(anyhow!("{}", tr!("Tablo adı boş olamaz.", "Table name cannot be empty.")));
    }
    if req.columns.is_empty() {
        return Err(anyhow!("{}", tr!("En az bir sütun eklemelisiniz.", "You must add at least one column.")));
    }
    let fq = qualify_table(engine, &req.schema, table_name);
    let mut defs = Vec::new();
    let mut pks = Vec::new();
    let single_pk_count = req.columns.iter().filter(|c| c.is_primary_key).count();

    for col in &req.columns {
        let cname = col.name.trim();
        if cname.is_empty() {
            return Err(anyhow!("{}", tr!("Sütun adı boş olamaz.", "Column name cannot be empty.")));
        }
        let (mapped_type, auto_inc) = map_column_type(engine, &col.data_type, col.is_primary_key);

        if engine == SqlEngine::Clickhouse {
            let ch_type = if col.is_nullable && !col.is_primary_key {
                format!("Nullable({})", mapped_type)
            } else {
                mapped_type
            };
            let mut parts = vec![quote_ident(engine, cname), ch_type];
            if let Some(def) = &col.default_value {
                if !def.trim().is_empty() {
                    parts.push(format!("DEFAULT {}", adapt_default_expr(engine, def)));
                }
            }
            if col.is_primary_key {
                pks.push(quote_ident(engine, cname));
            }
            defs.push(format!("  {}", parts.join(" ")));
            continue;
        }

        if engine == SqlEngine::Sqlite && col.is_primary_key && auto_inc && single_pk_count == 1 {
            defs.push(format!(
                "  {} INTEGER PRIMARY KEY AUTOINCREMENT",
                quote_ident(engine, cname)
            ));
            continue;
        }

        let mut parts = vec![quote_ident(engine, cname), mapped_type];
        if auto_inc {
            match engine {
                SqlEngine::Mysql | SqlEngine::Mariadb => parts.push("AUTO_INCREMENT".to_string()),
                SqlEngine::Mssql => parts.push("IDENTITY(1,1)".to_string()),
                _ => {}
            }
        }
        if col.is_primary_key {
            parts.push("NOT NULL".to_string());
            pks.push(quote_ident(engine, cname));
        } else if !col.is_nullable {
            parts.push("NOT NULL".to_string());
        }
        if col.is_unique && !col.is_primary_key {
            parts.push("UNIQUE".to_string());
        }
        if let Some(def) = &col.default_value {
            if !def.trim().is_empty() && !auto_inc {
                parts.push(format!("DEFAULT {}", adapt_default_expr(engine, def)));
            }
        }
        if let (Some(rt), Some(rc)) = (&col.references_table, &col.references_column) {
            if !rt.trim().is_empty() && !rc.trim().is_empty() {
                parts.push(format!(
                    "REFERENCES {}({})",
                    qualify_table(engine, &req.schema, rt.trim()),
                    quote_ident(engine, rc.trim())
                ));
            }
        }
        defs.push(format!("  {}", parts.join(" ")));
    }

    if engine == SqlEngine::Clickhouse {
        let order_expr = if pks.is_empty() {
            "tuple()".to_string()
        } else {
            format!("({})", pks.join(", "))
        };
        return Ok(format!(
            "CREATE TABLE {} (\n{}\n) ENGINE = MergeTree()\nORDER BY {};",
            fq,
            defs.join(",\n"),
            order_expr
        ));
    }

    if !pks.is_empty() {
        defs.push(format!("  PRIMARY KEY ({})", pks.join(", ")));
    }

    let mut sql = format!("CREATE TABLE {} (\n{}\n);", fq, defs.join(",\n"));
    if let Some(comment) = &req.comment {
        if !comment.trim().is_empty() && matches!(engine, SqlEngine::Postgres | SqlEngine::Cockroachdb) {
            sql.push_str(&format!(
                "\nCOMMENT ON TABLE {} IS {};",
                fq,
                quote_literal(comment.trim())
            ));
        }
    }
    Ok(sql)
}

pub fn parse_connection_url(raw: &str) -> Result<ParseUrlResponse> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("{}", tr!("Bağlantı URL'si boş olamaz.", "Connection URL cannot be empty.")));
    }

    // Handle direct SQLite paths like `sqlite:///path/to/file.db`, `sqlite:file.db`, or `C:\...\app.db`
    if trimmed.starts_with("sqlite:")
        || trimmed.ends_with(".db")
        || trimmed.ends_with(".sqlite")
        || trimmed.ends_with(".sqlite3")
        || trimmed == ":memory:"
    {
        let path = trimmed
            .trim_start_matches("sqlite:///")
            .trim_start_matches("sqlite://")
            .trim_start_matches("sqlite:")
            .to_string();
        return Ok(ParseUrlResponse {
            engine: SqlEngine::Sqlite,
            host: String::new(),
            port: 0,
            username: String::new(),
            password: String::new(),
            database: "main".to_string(),
            file_path: Some(if path.is_empty() { ":memory:".to_string() } else { path }),
            ssl_mode: "disable".to_string(),
        });
    }

    let parsed = url::Url::parse(trimmed)
        .map_err(|e| anyhow!("{}", tr!("Geçersiz bağlantı URL'si: {}", "Invalid connection URL: {}", e)))?;
    let engine = match parsed.scheme().to_lowercase().as_str() {
        "postgres" | "postgresql" => {
            if parsed.port() == Some(26257) {
                SqlEngine::Cockroachdb
            } else {
                SqlEngine::Postgres
            }
        }
        "cockroach" | "cockroachdb" => SqlEngine::Cockroachdb,
        "mysql" => SqlEngine::Mysql,
        "mariadb" => SqlEngine::Mariadb,
        "mssql" | "sqlserver" => SqlEngine::Mssql,
        "clickhouse" | "http" | "https" => SqlEngine::Clickhouse,
        other => {
            return Err(anyhow!(
                "{}",
                tr!(
                    "Desteklenmeyen URL şeması: '{}'. (postgres://, mysql://, mariadb://, mssql://, sqlite://, clickhouse://, cockroachdb:// kullanın)",
                    "Unsupported URL scheme: '{}'. (Use postgres://, mysql://, mariadb://, mssql://, sqlite://, clickhouse://, or cockroachdb://)",
                    other
                )
            ))
        }
    };

    let host = parsed
        .host_str()
        .ok_or_else(|| anyhow!(
            "{}",
            tr!(
                "URL içinde sunucu adresi (host) bulunamadı.",
                "No host address found in URL."
            )
        ))?
        .to_string();
    let port = parsed.port().unwrap_or_else(|| engine.default_port());
    let username = url_decode(parsed.username());
    let password = url_decode(parsed.password().unwrap_or(""));
    let db_raw = parsed.path().trim_start_matches('/').to_string();
    let ssl_mode = parsed
        .query_pairs()
        .find(|(k, _)| {
            k.eq_ignore_ascii_case("sslmode")
                || k.eq_ignore_ascii_case("ssl-mode")
                || k.eq_ignore_ascii_case("ssl")
                || k.eq_ignore_ascii_case("encrypt")
        })
        .map(|(_, v)| match v.to_lowercase().as_str() {
            "true" | "1" | "require" | "required" | "verify-full" | "verify-ca" => "require".to_string(),
            "false" | "0" | "disable" | "disabled" => "disable".to_string(),
            _ => "prefer".to_string(),
        })
        .unwrap_or_else(|| {
            if parsed.scheme().eq_ignore_ascii_case("https") {
                "require".to_string()
            } else {
                "prefer".to_string()
            }
        });

    let default_db = match engine {
        SqlEngine::Postgres => "postgres",
        SqlEngine::Cockroachdb => "defaultdb",
        SqlEngine::Mysql | SqlEngine::Mariadb => "mysql",
        SqlEngine::Mssql => "master",
        SqlEngine::Clickhouse => "default",
        SqlEngine::Sqlite => "main",
    };

    Ok(ParseUrlResponse {
        engine,
        host,
        port,
        username,
        password,
        database: if db_raw.is_empty() {
            default_db.to_string()
        } else {
            db_raw
        },
        file_path: None,
        ssl_mode,
    })
}

fn url_decode(s: &str) -> String {
    let mut bytes = Vec::with_capacity(s.len());
    let raw = s.as_bytes();
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' && i + 2 < raw.len() {
            if let Ok(hex_str) = std::str::from_utf8(&raw[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex_str, 16) {
                    bytes.push(b);
                    i += 3;
                    continue;
                }
            }
        }
        bytes.push(raw[i]);
        i += 1;
    }
    String::from_utf8_lossy(&bytes).to_string()
}

/// Split SQL text into individual statements while respecting single/double/backtick quotes and comments.
pub fn split_sql_statements(sql: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let chars: Vec<char> = sql.chars().collect();
    let mut i = 0;
    let mut in_single = false;
    let mut in_double = false;
    let mut in_backtick = false;
    let mut in_line_comment = false;
    let mut in_block_comment = false;

    while i < chars.len() {
        let c = chars[i];
        let next = chars.get(i + 1).copied();

        if in_line_comment {
            current.push(c);
            if c == '\n' {
                in_line_comment = false;
            }
            i += 1;
            continue;
        }
        if in_block_comment {
            current.push(c);
            if c == '*' && next == Some('/') {
                current.push('/');
                in_block_comment = false;
                i += 2;
                continue;
            }
            i += 1;
            continue;
        }
        if in_single {
            current.push(c);
            if c == '\'' {
                if next == Some('\'') {
                    current.push('\'');
                    i += 2;
                    continue;
                }
                in_single = false;
            } else if c == '\\' && next.is_some() {
                current.push(next.unwrap());
                i += 2;
                continue;
            }
            i += 1;
            continue;
        }
        if in_double {
            current.push(c);
            if c == '"' {
                if next == Some('"') {
                    current.push('"');
                    i += 2;
                    continue;
                }
                in_double = false;
            }
            i += 1;
            continue;
        }
        if in_backtick {
            current.push(c);
            if c == '`' {
                if next == Some('`') {
                    current.push('`');
                    i += 2;
                    continue;
                }
                in_backtick = false;
            }
            i += 1;
            continue;
        }

        if c == '-' && next == Some('-') {
            current.push(c);
            current.push('-');
            in_line_comment = true;
            i += 2;
            continue;
        }
        if c == '/' && next == Some('*') {
            current.push(c);
            current.push('*');
            in_block_comment = true;
            i += 2;
            continue;
        }
        if c == '\'' {
            in_single = true;
            current.push(c);
            i += 1;
            continue;
        }
        if c == '"' {
            in_double = true;
            current.push(c);
            i += 1;
            continue;
        }
        if c == '`' {
            in_backtick = true;
            current.push(c);
            i += 1;
            continue;
        }
        if c == ';' {
            let trimmed = current.trim().to_string();
            if !trimmed.is_empty() {
                out.push(trimmed);
            }
            current.clear();
            i += 1;
            continue;
        }
        current.push(c);
        i += 1;
    }

    let trimmed = current.trim().to_string();
    if !trimmed.is_empty() {
        out.push(trimmed);
    }
    out
}
