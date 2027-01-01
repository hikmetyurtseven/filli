use crate::db::common::*;
use crate::models::*;
use crate::storage;
use anyhow::{anyhow, Result};
use rusqlite::{types::ValueRef, Connection};
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

pub fn resolve_sqlite_path(raw: Option<&str>, db_field: &str) -> String {
    let candidate = raw
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| db_field.trim());
    if candidate.is_empty() || candidate == "main" {
        return storage::sqlite_databases_dir()
            .join("filli_local.db")
            .to_string_lossy()
            .to_string();
    }
    if candidate == ":memory:" {
        return ":memory:".to_string();
    }
    let p = Path::new(candidate);
    if p.is_absolute() || candidate.contains('/') || candidate.contains('\\') {
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        candidate.to_string()
    } else {
        let fname = if candidate.ends_with(".db")
            || candidate.ends_with(".sqlite")
            || candidate.ends_with(".sqlite3")
        {
            candidate.to_string()
        } else {
            format!("{}.db", candidate)
        };
        storage::sqlite_databases_dir()
            .join(fname)
            .to_string_lossy()
            .to_string()
    }
}

fn open_conn(file_path: &str) -> Result<Connection> {
    let conn = Connection::open(file_path)
        .map_err(|e| anyhow!("{}", tr!("SQLite dosyası açılamadı ({}): {}", "Failed to open SQLite file ({}): {}", file_path, e)))?;
    let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
    Ok(conn)
}

fn value_ref_to_json(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::Number(i.into()),
        ValueRef::Real(f) => serde_json::Number::from_f64(f)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        ValueRef::Text(b) => Value::String(String::from_utf8_lossy(b).to_string()),
        ValueRef::Blob(b) => {
            let hex: String = b.iter().map(|x| format!("{:02x}", x)).collect();
            Value::String(format!("0x{}", hex))
        }
    }
}

fn value_ref_to_opt_string(v: ValueRef<'_>) -> Option<String> {
    match value_ref_to_json(v) {
        Value::Null => None,
        Value::String(s) => Some(s),
        other => Some(other.to_string()),
    }
}

pub fn test_connection(params: &ConnectionTestRequest) -> ConnectionTestResponse {
    let start = Instant::now();
    let path = resolve_sqlite_path(params.file_path.as_deref(), &params.database);
    match open_conn(&path) {
        Ok(conn) => {
            let ver: String = conn
                .query_row("SELECT sqlite_version()", [], |r| r.get(0))
                .unwrap_or_else(|_| "3.x".to_string());
            ConnectionTestResponse {
                ok: true,
                message: tr!("SQLite hazır ({})", "SQLite ready ({})", path),
                version: Some(format!("SQLite {}", ver)),
                latency_ms: start.elapsed().as_millis() as u64,
                database: Some(
                    Path::new(&path)
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or(path),
                ),
                username: Some("local".to_string()),
            }
        }
        Err(e) => ConnectionTestResponse {
            ok: false,
            message: e.to_string(),
            version: None,
            latency_ms: start.elapsed().as_millis() as u64,
            database: None,
            username: None,
        },
    }
}

pub fn list_databases(current_file: &str) -> Result<Vec<DatabaseInfo>> {
    let mut files: Vec<PathBuf> = Vec::new();
    let dir = storage::sqlite_databases_dir();
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_file() {
                if let Some(ext) = p.extension().and_then(|x| x.to_str()) {
                    if matches!(ext.to_lowercase().as_str(), "db" | "sqlite" | "sqlite3") {
                        files.push(p);
                    }
                }
            }
        }
    }

    if current_file != ":memory:" {
        let cur = PathBuf::from(current_file);
        if cur.exists() && !files.iter().any(|p| p == &cur) {
            files.push(cur);
        }
    }

    let mut list: Vec<DatabaseInfo> = files
        .into_iter()
        .map(|p| {
            let size_bytes = fs::metadata(&p).map(|m| m.len() as i64).unwrap_or(0);
            let name = if p.parent() == Some(dir.as_path()) {
                p.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| p.to_string_lossy().to_string())
            } else {
                p.to_string_lossy().to_string()
            };
            DatabaseInfo {
                name,
                owner: "local".to_string(),
                encoding: "UTF-8".to_string(),
                collation: "BINARY".to_string(),
                size_bytes,
                size_pretty: format_bytes(size_bytes),
                is_template: false,
                active_connections: 1,
            }
        })
        .collect();

    if current_file == ":memory:" {
        list.insert(
            0,
            DatabaseInfo {
                name: ":memory:".to_string(),
                owner: "memory".to_string(),
                encoding: "UTF-8".to_string(),
                collation: "BINARY".to_string(),
                size_bytes: 0,
                size_pretty: "RAM".to_string(),
                is_template: false,
                active_connections: 1,
            },
        );
    }

    list.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(list)
}

pub fn create_database(req: &CreateDatabaseRequest) -> Result<String> {
    let path = resolve_sqlite_path(Some(req.name.trim()), "");
    let conn = open_conn(&path)?;
    conn.execute_batch("PRAGMA journal_mode = WAL;")?;
    Ok(tr!(
        "-- SQLite veritabanı dosyası oluşturuldu: {}",
        "-- SQLite database file created: {}",
        path
    ))
}

pub fn rename_database(old_name: &str, new_name: &str) -> Result<String> {
    let old_path = PathBuf::from(resolve_sqlite_path(Some(old_name), ""));
    let new_path = PathBuf::from(resolve_sqlite_path(Some(new_name), ""));
    if !old_path.exists() {
        return Err(anyhow!(
            "{}",
            tr!(
                "Kaynak SQLite dosyası bulunamadı: {}",
                "Source SQLite file not found: {}",
                old_path.display()
            )
        ));
    }
    fs::rename(&old_path, &new_path)?;
    Ok(tr!(
        "-- SQLite dosyası yeniden adlandırıldı: {} -> {}",
        "-- SQLite file renamed: {} -> {}",
        old_path.display(),
        new_path.display()
    ))
}

pub fn drop_database(req: &DropDatabaseRequest) -> Result<String> {
    let path = PathBuf::from(resolve_sqlite_path(Some(req.name.trim()), ""));
    if path.exists() {
        fs::remove_file(&path)?;
    }
    Ok(tr!(
        "-- SQLite veritabanı dosyası silindi: {}",
        "-- SQLite database file deleted: {}",
        path.display()
    ))
}

pub fn list_tables(file_path: &str) -> Result<Vec<TableInfo>> {
    let conn = open_conn(file_path)?;
    let mut stmt = conn.prepare(
        "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name ASC",
    )?;
    let items: Vec<(String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .filter_map(|x| x.ok())
        .collect();

    let mut out = Vec::with_capacity(items.len());
    for (name, ttype) in items {
        let count_sql = format!(
            "SELECT COUNT(*) FROM {}",
            quote_ident(SqlEngine::Sqlite, &name)
        );
        let rows_count: i64 = conn
            .query_row(&count_sql, [], |r| r.get(0))
            .unwrap_or(0);
        out.push(TableInfo {
            schema: "main".to_string(),
            name,
            table_type: if ttype.eq_ignore_ascii_case("view") {
                "VIEW".to_string()
            } else {
                "BASE TABLE".to_string()
            },
            estimated_rows: rows_count,
            size_pretty: tr!("{} satır", "{} rows", rows_count),
            size_bytes: 0,
            comment: None,
        });
    }
    Ok(out)
}

pub fn get_table_columns(conn: &Connection, table: &str) -> Result<(Vec<ColumnInfo>, Vec<String>)> {
    let sql = format!("PRAGMA table_info({})", quote_ident(SqlEngine::Sqlite, table));
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |r| {
        let cid: i32 = r.get(0)?;
        let name: String = r.get(1)?;
        let dtype: String = r.get(2)?;
        let notnull: i32 = r.get(3)?;
        let dflt: Option<String> = r.get(4)?;
        let pk: i32 = r.get(5)?;
        Ok((cid, name, dtype, notnull, dflt, pk))
    })?;

    let mut columns = Vec::new();
    let mut pks = Vec::new();
    for item in rows {
        let (cid, name, dtype, notnull, dflt, pk) = item?;
        let is_pk = pk > 0;
        if is_pk {
            pks.push(name.clone());
        }
        let disp_type = if dtype.trim().is_empty() {
            "ANY".to_string()
        } else {
            dtype
        };
        columns.push(ColumnInfo {
            name,
            data_type: disp_type.clone(),
            udt_name: disp_type,
            is_nullable: notnull == 0 && !is_pk,
            default_value: dflt,
            is_primary_key: is_pk,
            ordinal_position: cid + 1,
            max_length: None,
            comment: None,
        });
    }
    Ok((columns, pks))
}

pub fn get_table_structure(file_path: &str, table: &str) -> Result<TableStructureResponse> {
    let conn = open_conn(file_path)?;
    let (columns, primary_keys) = get_table_columns(&conn, table)?;

    let mut indexes = Vec::new();
    if let Ok(mut idx_stmt) = conn.prepare(&format!(
        "PRAGMA index_list({})",
        quote_ident(SqlEngine::Sqlite, table)
    )) {
        let idx_list: Vec<(String, i32, String)> = idx_stmt
            .query_map([], |r| Ok((r.get(1)?, r.get(2)?, r.get(3)?)))
            .ok()
            .into_iter()
            .flatten()
            .filter_map(|x| x.ok())
            .collect();
        for (idx_name, unique, origin) in idx_list {
            let mut cols = Vec::new();
            if let Ok(mut info_stmt) = conn.prepare(&format!(
                "PRAGMA index_info({})",
                quote_ident(SqlEngine::Sqlite, &idx_name)
            )) {
                if let Ok(mapped) = info_stmt.query_map([], |r| r.get::<_, Option<String>>(2)) {
                    for c in mapped.flatten().flatten() {
                        cols.push(c);
                    }
                }
            }
            indexes.push(IndexInfo {
                definition: format!("INDEX {} ({})", idx_name, cols.join(", ")),
                is_unique: unique != 0,
                is_primary: origin == "pk",
                name: idx_name,
            });
        }
    }

    let mut foreign_keys = Vec::new();
    if let Ok(mut fk_stmt) = conn.prepare(&format!(
        "PRAGMA foreign_key_list({})",
        quote_ident(SqlEngine::Sqlite, table)
    )) {
        if let Ok(mapped) = fk_stmt.query_map([], |r| {
            Ok(ForeignKeyInfo {
                constraint_name: format!("fk_{}", r.get::<_, i32>(0)?),
                foreign_schema: "main".to_string(),
                foreign_table: r.get(2)?,
                column_name: r.get(3)?,
                foreign_column: r.get(4)?,
            })
        }) {
            for fk in mapped.flatten() {
                foreign_keys.push(fk);
            }
        }
    }

    let estimated_rows: i64 = conn
        .query_row(
            &format!("SELECT COUNT(*) FROM {}", quote_ident(SqlEngine::Sqlite, table)),
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let file_bytes = fs::metadata(file_path).map(|m| m.len() as i64).unwrap_or(0);

    Ok(TableStructureResponse {
        schema: "main".to_string(),
        table: table.to_string(),
        columns,
        primary_keys,
        indexes,
        foreign_keys,
        estimated_rows,
        size_pretty: format_bytes(file_bytes),
        comment: None,
    })
}

pub fn get_table_data(file_path: &str, req: &TableDataRequest) -> Result<TableDataResponse> {
    let start = Instant::now();
    let conn = open_conn(file_path)?;
    let (columns, primary_keys) = get_table_columns(&conn, &req.table)?;
    let fq = quote_ident(SqlEngine::Sqlite, &req.table);
    let where_clause = build_where_clause(
        SqlEngine::Sqlite,
        Some("t"),
        &req.filters,
        req.quick_search.as_deref(),
        &columns,
    );

    let count_sql = format!("SELECT COUNT(*) FROM {} t {}", fq, where_clause);
    let total_count: i64 = conn.query_row(&count_sql, [], |r| r.get(0)).unwrap_or(0);

    let order_clause = match &req.order_by {
        Some(col) if !col.trim().is_empty() && columns.iter().any(|c| c.name == *col) => {
            let dir = match req.order_dir.as_deref() {
                Some(d) if d.eq_ignore_ascii_case("DESC") => "DESC",
                _ => "ASC",
            };
            format!("ORDER BY t.{} {}", quote_ident(SqlEngine::Sqlite, col), dir)
        }
        _ => {
            if let Some(pk) = primary_keys.first() {
                format!("ORDER BY t.{} ASC", quote_ident(SqlEngine::Sqlite, pk))
            } else {
                String::new()
            }
        }
    };

    let limit = req.limit.clamp(1, 1000);
    let offset = req.offset.max(0);

    // Check if table supports rowid (views & WITHOUT ROWID tables do not)
    let supports_rowid = conn
        .prepare(&format!("SELECT t.rowid FROM {} t LIMIT 1", fq))
        .is_ok();
    let rowid_expr = if supports_rowid {
        "CAST(t.rowid AS TEXT)"
    } else {
        "''"
    };

    let col_selects: Vec<String> = columns
        .iter()
        .map(|c| format!("t.{}", quote_ident(SqlEngine::Sqlite, &c.name)))
        .collect();
    let data_sql = format!(
        "SELECT {} AS __rid, {} FROM {} t {} {} LIMIT {} OFFSET {}",
        rowid_expr,
        col_selects.join(", "),
        fq,
        where_clause,
        order_clause,
        limit,
        offset
    );

    let mut stmt = conn.prepare(&data_sql)?;
    let mut rows_iter = stmt.query([])?;
    let mut rows = Vec::new();
    let mut idx = 0i64;
    while let Some(r) = rows_iter.next()? {
        let rid = r
            .get_ref(0)
            .ok()
            .and_then(value_ref_to_opt_string)
            .unwrap_or_default();
        let mut data = Map::new();
        for (ci, col) in columns.iter().enumerate() {
            let val = r
                .get_ref(ci + 1)
                .map(value_ref_to_json)
                .unwrap_or(Value::Null);
            data.insert(col.name.clone(), val);
        }
        rows.push(RowItem {
            ctid: if rid.is_empty() {
                format!("view-{}", offset + idx)
            } else {
                format!("rowid:{}", rid)
            },
            data,
        });
        idx += 1;
    }

    let pretty_sql = format!(
        "SELECT * FROM {} {} {} LIMIT {} OFFSET {};",
        fq, where_clause, order_clause, limit, offset
    )
    .split_whitespace()
    .collect::<Vec<_>>()
    .join(" ");

    Ok(TableDataResponse {
        schema: "main".to_string(),
        table: req.table.clone(),
        columns,
        primary_keys,
        rows,
        total_count,
        limit,
        offset,
        execution_ms: start.elapsed().as_millis() as u64,
        generated_sql: pretty_sql,
    })
}

pub fn apply_changes(file_path: &str, req: &ApplyChangesRequest) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let mut conn = open_conn(file_path)?;
    let (columns, _) = get_table_columns(&conn, &req.table)?;
    let statements = build_change_statements(SqlEngine::Sqlite, "main", &req.table, &columns, req)?;

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: tr!("SQL önizlemesi hazırlandı.", "SQL preview prepared."),
        });
    }

    let tx = conn.transaction()?;
    let mut affected = 0u64;
    for stmt in &statements {
        let count = tx
            .execute(stmt, [])
            .map_err(|e| anyhow!("{}", tr!("SQLite Hatası ({}): {}", "SQLite Error ({}): {}", stmt, e)))?;
        affected += count as u64;
    }
    tx.commit()?;

    Ok(ApplyChangesResponse {
        ok: true,
        affected_rows: affected,
        executed_sql: statements,
        execution_ms: start.elapsed().as_millis() as u64,
        message: tr!(
            "{} satır başarıyla güncellendi.",
            "{} row(s) updated successfully.",
            affected
        ),
    })
}

pub fn execute_ddl(file_path: &str, sql: &str) -> Result<String> {
    let conn = open_conn(file_path)?;
    conn.execute_batch(sql)?;
    Ok(sql.to_string())
}

pub fn execute_sql(file_path: &str, req: &SqlExecuteRequest) -> SqlExecuteResponse {
    let start = Instant::now();
    let max_rows = req.max_rows.unwrap_or(1000).clamp(1, 5000);
    let statements = split_sql_statements(&req.sql);
    if statements.is_empty() {
        return SqlExecuteResponse {
            ok: false,
            results: vec![],
            execution_ms: 0,
            error: Some(tr!(
                "Çalıştırılacak SQL sorgusu boş.",
                "SQL query to execute is empty."
            )),
        };
    }

    let conn = match open_conn(file_path) {
        Ok(c) => c,
        Err(e) => {
            return SqlExecuteResponse {
                ok: false,
                results: vec![],
                execution_ms: start.elapsed().as_millis() as u64,
                error: Some(e.to_string()),
            }
        }
    };

    let mut results = Vec::new();
    for stmt_sql in statements {
        let mut stmt = match conn.prepare(&stmt_sql) {
            Ok(s) => s,
            Err(e) => {
                return SqlExecuteResponse {
                    ok: false,
                    results,
                    execution_ms: start.elapsed().as_millis() as u64,
                    error: Some(e.to_string()),
                }
            }
        };
        let col_count = stmt.column_count();
        if col_count > 0 {
            let col_names: Vec<String> = stmt
                .column_names()
                .into_iter()
                .map(|s| s.to_string())
                .collect();
            let mut qrows = match stmt.query([]) {
                Ok(q) => q,
                Err(e) => {
                    return SqlExecuteResponse {
                        ok: false,
                        results,
                        execution_ms: start.elapsed().as_millis() as u64,
                        error: Some(e.to_string()),
                    }
                }
            };
            let mut rows = Vec::new();
            let mut total = 0u64;
            let mut truncated = false;
            while let Ok(Some(r)) = qrows.next() {
                total += 1;
                if rows.len() < max_rows {
                    let mut vals = Vec::with_capacity(col_count);
                    for i in 0..col_count {
                        vals.push(r.get_ref(i).ok().and_then(value_ref_to_opt_string));
                    }
                    rows.push(vals);
                } else {
                    truncated = true;
                }
            }
            results.push(SqlStatementResult {
                kind: "rows".to_string(),
                columns: col_names,
                rows,
                row_count: total,
                command_tag: tr!("{} satır", "{} rows", total),
                truncated,
            });
        } else {
            drop(stmt);
            match conn.execute(&stmt_sql, []) {
                Ok(affected) => {
                    results.push(SqlStatementResult {
                        kind: "command".to_string(),
                        columns: vec![],
                        rows: vec![],
                        row_count: affected as u64,
                        command_tag: tr!(
                            "Tamamlandı ({} satır etkilendi)",
                            "Completed ({} rows affected)",
                            affected
                        ),
                        truncated: false,
                    });
                }
                Err(e) => {
                    return SqlExecuteResponse {
                        ok: false,
                        results,
                        execution_ms: start.elapsed().as_millis() as u64,
                        error: Some(e.to_string()),
                    }
                }
            }
        }
    }

    SqlExecuteResponse {
        ok: true,
        results,
        execution_ms: start.elapsed().as_millis() as u64,
        error: None,
    }
}
