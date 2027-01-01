use crate::db::common::*;
use crate::models::*;
use anyhow::{anyhow, Result};
use mysql_async::{
    prelude::*, Conn, Opts, OptsBuilder, Pool, PoolConstraints, PoolOpts, Row as MyRow, SslOpts,
    Value as MyValue,
};
use serde_json::{Map, Value};
use std::time::Instant;

fn build_opts(params: &ConnectionTestRequest, with_ssl: bool) -> Result<Opts> {
    let host = if params.host.trim().is_empty() {
        "127.0.0.1"
    } else {
        params.host.trim()
    };
    let port = if params.port == 0 { 3306 } else { params.port };
    let user = if params.username.trim().is_empty() {
        "root"
    } else {
        params.username.trim()
    };

    let constraints = PoolConstraints::new(1, 5).unwrap();
    let pool_opts = PoolOpts::default().with_constraints(constraints);

    let mut builder = OptsBuilder::default()
        .ip_or_hostname(host)
        .tcp_port(port)
        .user(Some(user))
        .pool_opts(pool_opts);

    if !params.password.is_empty() {
        builder = builder.pass(Some(params.password.clone()));
    }
    if !params.database.trim().is_empty() {
        builder = builder.db_name(Some(params.database.trim()));
    }
    if with_ssl {
        let ssl = SslOpts::default().with_danger_accept_invalid_certs(params.allow_invalid_certs);
        builder = builder.ssl_opts(Some(ssl));
    }

    Ok(Opts::from(builder))
}

pub async fn connect_pool(params: &ConnectionTestRequest) -> Result<(Pool, Conn)> {
    let mode = params.ssl_mode.to_lowercase();
    match mode.as_str() {
        "require" => {
            let pool = Pool::new(build_opts(params, true)?);
            let conn = pool
                .get_conn()
                .await
                .map_err(|e| anyhow!("{}", tr!("MySQL/MariaDB SSL bağlantısı başarısız: {}", "MySQL/MariaDB SSL connection failed: {}", e)))?;
            Ok((pool, conn))
        }
        "prefer" => {
            if let Ok(opts) = build_opts(params, true) {
                let pool = Pool::new(opts);
                if let Ok(conn) = pool.get_conn().await {
                    return Ok((pool, conn));
                }
                let _ = pool.disconnect().await;
            }
            let pool = Pool::new(build_opts(params, false)?);
            let conn = pool
                .get_conn()
                .await
                .map_err(|e| anyhow!("{}", tr!("MySQL/MariaDB bağlantısı başarısız: {}", "MySQL/MariaDB connection failed: {}", e)))?;
            Ok((pool, conn))
        }
        _ => {
            let pool = Pool::new(build_opts(params, false)?);
            let conn = pool
                .get_conn()
                .await
                .map_err(|e| anyhow!("{}", tr!("MySQL/MariaDB bağlantısı başarısız: {}", "MySQL/MariaDB connection failed: {}", e)))?;
            Ok((pool, conn))
        }
    }
}

pub async fn test_connection(params: &ConnectionTestRequest) -> ConnectionTestResponse {
    let start = Instant::now();
    match connect_pool(params).await {
        Ok((pool, mut conn)) => {
            let row: std::result::Result<Option<(String, Option<String>, String)>, _> = conn
                .query_first("SELECT VERSION(), DATABASE(), CURRENT_USER()")
                .await;
            let latency_ms = start.elapsed().as_millis() as u64;
            drop(conn);
            let _ = pool.disconnect().await;
            match row {
                Ok(Some((ver, db, user))) => ConnectionTestResponse {
                    ok: true,
                    message: tr!("Bağlantı başarılı!", "Connection successful!"),
                    version: Some(ver),
                    latency_ms,
                    database: db,
                    username: Some(user),
                },
                Ok(None) => ConnectionTestResponse {
                    ok: true,
                    message: tr!("Bağlantı başarılı!", "Connection successful!"),
                    version: None,
                    latency_ms,
                    database: None,
                    username: None,
                },
                Err(e) => ConnectionTestResponse {
                    ok: false,
                    message: tr!(
                        "Sunucu bilgisi alınamadı: {}",
                        "Failed to retrieve server information: {}",
                        e
                    ),
                    version: None,
                    latency_ms,
                    database: None,
                    username: None,
                },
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

fn my_value_to_json(v: &MyValue) -> Value {
    match v {
        MyValue::NULL => Value::Null,
        MyValue::Bytes(b) => match std::str::from_utf8(b) {
            Ok(s) => Value::String(s.to_string()),
            Err(_) => {
                let hex: String = b.iter().map(|x| format!("{:02x}", x)).collect();
                Value::String(format!("0x{}", hex))
            }
        },
        MyValue::Int(i) => Value::Number((*i).into()),
        MyValue::UInt(u) => Value::Number((*u).into()),
        MyValue::Float(f) => serde_json::Number::from_f64(*f as f64)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        MyValue::Double(d) => serde_json::Number::from_f64(*d)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        MyValue::Date(y, m, d, h, min, s, us) => {
            if *h == 0 && *min == 0 && *s == 0 && *us == 0 {
                Value::String(format!("{:04}-{:02}-{:02}", y, m, d))
            } else if *us > 0 {
                Value::String(format!(
                    "{:04}-{:02}-{:02} {:02}:{:02}:{:02}.{:06}",
                    y, m, d, h, min, s, us
                ))
            } else {
                Value::String(format!(
                    "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
                    y, m, d, h, min, s
                ))
            }
        }
        MyValue::Time(neg, days, h, m, s, _us) => Value::String(format!(
            "{}{:02}:{:02}:{:02}",
            if *neg { "-" } else { "" },
            days * 24 + (*h as u32),
            m,
            s
        )),
    }
}

fn my_value_to_opt_string(v: &MyValue) -> Option<String> {
    match my_value_to_json(v) {
        Value::Null => None,
        Value::String(s) => Some(s),
        other => Some(other.to_string()),
    }
}

pub async fn list_databases(pool: &Pool) -> Result<Vec<DatabaseInfo>> {
    let mut conn = pool.get_conn().await?;
    let sql = r#"
        SELECT
            s.SCHEMA_NAME,
            s.DEFAULT_CHARACTER_SET_NAME,
            s.DEFAULT_COLLATION_NAME,
            COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS size_bytes
        FROM information_schema.SCHEMATA s
        LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME
        GROUP BY s.SCHEMA_NAME, s.DEFAULT_CHARACTER_SET_NAME, s.DEFAULT_COLLATION_NAME
        ORDER BY s.SCHEMA_NAME ASC
    "#;
    let rows: Vec<(String, String, String, f64)> = conn.query(sql).await?;
    Ok(rows
        .into_iter()
        .map(|(name, encoding, collation, size_f)| {
            let size_bytes = size_f as i64;
            let is_sys = matches!(
                name.as_str(),
                "information_schema" | "performance_schema" | "sys"
            );
            DatabaseInfo {
                name,
                owner: "server".to_string(),
                encoding,
                collation,
                size_bytes,
                size_pretty: format_bytes(size_bytes),
                is_template: is_sys,
                active_connections: 0,
            }
        })
        .collect())
}

pub async fn create_database(
    pool: &Pool,
    engine: SqlEngine,
    req: &CreateDatabaseRequest,
) -> Result<String> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(anyhow!("{}", tr!("Veritabanı adı boş olamaz.", "Database name cannot be empty.")));
    }
    let charset = req
        .encoding
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| {
            if s.eq_ignore_ascii_case("UTF8") {
                "utf8mb4"
            } else {
                s.trim()
            }
        })
        .unwrap_or("utf8mb4");
    let sql = format!(
        "CREATE DATABASE {} CHARACTER SET {}",
        quote_ident(engine, name),
        charset
    );
    let mut conn = pool.get_conn().await?;
    conn.query_drop(&sql).await?;
    Ok(sql)
}

pub async fn rename_database(
    pool: &Pool,
    engine: SqlEngine,
    old_name: &str,
    new_name: &str,
) -> Result<String> {
    let mut conn = pool.get_conn().await?;
    let create_sql = format!(
        "CREATE DATABASE {} CHARACTER SET utf8mb4",
        quote_ident(engine, new_name)
    );
    conn.query_drop(&create_sql).await?;

    let tables: Vec<String> = conn
        .exec(
            "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
            (old_name,),
        )
        .await?;

    for tbl in &tables {
        let mv = format!(
            "RENAME TABLE {}.{} TO {}.{}",
            quote_ident(engine, old_name),
            quote_ident(engine, tbl),
            quote_ident(engine, new_name),
            quote_ident(engine, tbl)
        );
        conn.query_drop(&mv).await?;
    }

    let drop_sql = format!("DROP DATABASE {}", quote_ident(engine, old_name));
    conn.query_drop(&drop_sql).await?;
    Ok(tr!(
        "{}; /* {} tablo taşındı */ {}",
        "{}; /* {} table(s) moved */ {}",
        create_sql,
        tables.len(),
        drop_sql
    ))
}

pub async fn drop_database(
    pool: &Pool,
    engine: SqlEngine,
    req: &DropDatabaseRequest,
) -> Result<String> {
    let sql = format!("DROP DATABASE {}", quote_ident(engine, req.name.trim()));
    let mut conn = pool.get_conn().await?;
    conn.query_drop(&sql).await?;
    Ok(sql)
}

pub async fn list_schemas(_pool: &Pool, current_db: &str) -> Result<Vec<String>> {
    Ok(vec![current_db.to_string()])
}

pub async fn list_tables(pool: &Pool, current_db: &str, schema: Option<&str>) -> Result<Vec<TableInfo>> {
    let target_db = schema
        .filter(|s| !s.trim().is_empty() && *s != "public")
        .unwrap_or(current_db);
    let mut conn = pool.get_conn().await?;
    let sql = r#"
        SELECT
            TABLE_SCHEMA,
            TABLE_NAME,
            TABLE_TYPE,
            COALESCE(TABLE_ROWS, 0),
            COALESCE(DATA_LENGTH + INDEX_LENGTH, 0),
            TABLE_COMMENT
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = ?
        ORDER BY TABLE_NAME ASC
    "#;
    let rows: Vec<(String, String, String, i64, i64, Option<String>)> =
        conn.exec(sql, (target_db,)).await?;
    Ok(rows
        .into_iter()
        .map(|(sc, name, ttype, est, bytes, comment)| TableInfo {
            schema: sc,
            name,
            table_type: if ttype.contains("VIEW") {
                "VIEW".to_string()
            } else {
                "BASE TABLE".to_string()
            },
            estimated_rows: est,
            size_bytes: bytes,
            size_pretty: format_bytes(bytes),
            comment: comment.filter(|c| !c.is_empty()),
        })
        .collect())
}

pub async fn get_table_columns(
    conn: &mut Conn,
    current_db: &str,
    schema: &str,
    table: &str,
) -> Result<(Vec<ColumnInfo>, Vec<String>)> {
    let db = if schema.trim().is_empty() || schema == "public" {
        current_db
    } else {
        schema.trim()
    };
    let sql = r#"
        SELECT
            COLUMN_NAME,
            DATA_TYPE,
            COLUMN_TYPE,
            IS_NULLABLE,
            COLUMN_DEFAULT,
            COLUMN_KEY,
            ORDINAL_POSITION,
            CHARACTER_MAXIMUM_LENGTH,
            COLUMN_COMMENT
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
        ORDER BY ORDINAL_POSITION ASC
    "#;
    let rows: Vec<MyRow> = conn.exec(sql, (db, table)).await?;
    let mut columns = Vec::new();
    let mut pks = Vec::new();
    for r in rows {
        let name: String = r.get(0).unwrap_or_default();
        let data_type: String = r.get(1).unwrap_or_default();
        let column_type: String = r.get(2).unwrap_or_else(|| data_type.clone());
        let is_nullable_s: String = r.get(3).unwrap_or_default();
        let default_val = r.as_ref(4).and_then(my_value_to_opt_string);
        let col_key: String = r.get(5).unwrap_or_default();
        let ordinal: i32 = r.get::<i64, _>(6).unwrap_or(0) as i32;
        let max_len: Option<i32> = r.get::<Option<i64>, _>(7).flatten().map(|v| v as i32);
        let comment: Option<String> = r.get::<Option<String>, _>(8).flatten().filter(|c| !c.is_empty());

        let is_pk = col_key == "PRI";
        if is_pk {
            pks.push(name.clone());
        }
        columns.push(ColumnInfo {
            name,
            data_type,
            udt_name: column_type,
            is_nullable: is_nullable_s == "YES",
            default_value: default_val,
            is_primary_key: is_pk,
            ordinal_position: ordinal,
            max_length: max_len,
            comment,
        });
    }
    Ok((columns, pks))
}

pub async fn get_table_structure(
    pool: &Pool,
    current_db: &str,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    let db = if schema.trim().is_empty() || schema == "public" {
        current_db
    } else {
        schema.trim()
    };
    let mut conn = pool.get_conn().await?;
    let (columns, primary_keys) = get_table_columns(&mut conn, current_db, db, table).await?;

    let idx_rows: Vec<(String, i64, String)> = conn
        .exec(
            "SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ', ') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? GROUP BY INDEX_NAME, NON_UNIQUE",
            (db, table),
        )
        .await
        .unwrap_or_default();
    let indexes = idx_rows
        .into_iter()
        .map(|(name, non_unique, cols)| IndexInfo {
            is_primary: name == "PRIMARY",
            is_unique: non_unique == 0,
            definition: format!("INDEX {} ({})", name, cols),
            name,
        })
        .collect();

    let fk_rows: Vec<(String, String, String, String, String)> = conn
        .exec(
            "SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL",
            (db, table),
        )
        .await
        .unwrap_or_default();
    let foreign_keys = fk_rows
        .into_iter()
        .map(|(cn, col, fsc, ft, fc)| ForeignKeyInfo {
            constraint_name: cn,
            column_name: col,
            foreign_schema: fsc,
            foreign_table: ft,
            foreign_column: fc,
        })
        .collect();

    let meta: Option<(i64, i64, Option<String>)> = conn
        .exec_first(
            "SELECT COALESCE(TABLE_ROWS, 0), COALESCE(DATA_LENGTH + INDEX_LENGTH, 0), TABLE_COMMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?",
            (db, table),
        )
        .await
        .unwrap_or(None);
    let (estimated_rows, bytes, comment) = meta.unwrap_or((0, 0, None));

    Ok(TableStructureResponse {
        schema: db.to_string(),
        table: table.to_string(),
        columns,
        primary_keys,
        indexes,
        foreign_keys,
        estimated_rows,
        size_pretty: format_bytes(bytes),
        comment: comment.filter(|c| !c.is_empty()),
    })
}

pub async fn get_table_data(
    pool: &Pool,
    engine: SqlEngine,
    current_db: &str,
    req: &TableDataRequest,
) -> Result<TableDataResponse> {
    let start = Instant::now();
    let db = if req.schema.trim().is_empty() || req.schema == "public" {
        current_db
    } else {
        req.schema.trim()
    };
    let mut conn = pool.get_conn().await?;
    let (columns, primary_keys) = get_table_columns(&mut conn, current_db, db, &req.table).await?;
    let fq = qualify_table(engine, db, &req.table);
    let where_clause = build_where_clause(
        engine,
        Some("t"),
        &req.filters,
        req.quick_search.as_deref(),
        &columns,
    );

    let count_sql = format!("SELECT COUNT(*) FROM {} t {}", fq, where_clause);
    let total_count: i64 = conn
        .query_first::<i64, _>(&count_sql)
        .await
        .ok()
        .flatten()
        .unwrap_or(0);

    let order_clause = match &req.order_by {
        Some(col) if !col.trim().is_empty() && columns.iter().any(|c| c.name == *col) => {
            let dir = match req.order_dir.as_deref() {
                Some(d) if d.eq_ignore_ascii_case("DESC") => "DESC",
                _ => "ASC",
            };
            format!("ORDER BY t.{} {}", quote_ident(engine, col), dir)
        }
        _ => {
            if let Some(pk) = primary_keys.first() {
                format!("ORDER BY t.{} ASC", quote_ident(engine, pk))
            } else {
                String::new()
            }
        }
    };

    let limit = req.limit.clamp(1, 1000);
    let offset = req.offset.max(0);
    let data_sql = format!(
        "SELECT * FROM {} t {} {} LIMIT {} OFFSET {}",
        fq, where_clause, order_clause, limit, offset
    );

    let rows_raw: Vec<MyRow> = conn.query(&data_sql).await?;
    let mut rows = Vec::with_capacity(rows_raw.len());
    for (idx, r) in rows_raw.into_iter().enumerate() {
        let mut data = Map::new();
        for (ci, col) in columns.iter().enumerate() {
            let val = r.as_ref(ci).map(my_value_to_json).unwrap_or(Value::Null);
            data.insert(col.name.clone(), val);
        }
        rows.push(RowItem {
            ctid: format!("row-{}", offset + idx as i64),
            data,
        });
    }

    Ok(TableDataResponse {
        schema: db.to_string(),
        table: req.table.clone(),
        columns,
        primary_keys,
        rows,
        total_count,
        limit,
        offset,
        execution_ms: start.elapsed().as_millis() as u64,
        generated_sql: format!("{};", data_sql.split_whitespace().collect::<Vec<_>>().join(" ")),
    })
}

pub async fn apply_changes(
    pool: &Pool,
    engine: SqlEngine,
    current_db: &str,
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let db = if req.schema.trim().is_empty() || req.schema == "public" {
        current_db
    } else {
        req.schema.trim()
    };
    let mut conn = pool.get_conn().await?;
    let (columns, _) = get_table_columns(&mut conn, current_db, db, &req.table).await?;
    let statements = build_change_statements(engine, db, &req.table, &columns, req)?;

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: tr!("SQL önizlemesi hazırlandı.", "SQL preview prepared."),
        });
    }

    let mut tx = conn.start_transaction(mysql_async::TxOpts::default()).await?;
    let mut affected = 0u64;
    for stmt in &statements {
        tx.query_drop(stmt)
            .await
            .map_err(|e| anyhow!("{}", tr!("SQL Hatası ({}): {}", "SQL Error ({}): {}", stmt, e)))?;
        affected += tx.affected_rows();
    }
    tx.commit().await?;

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

pub async fn execute_ddl(pool: &Pool, sql: &str) -> Result<String> {
    let mut conn = pool.get_conn().await?;
    for stmt in split_sql_statements(sql) {
        conn.query_drop(&stmt).await?;
    }
    Ok(sql.to_string())
}

pub async fn execute_sql(pool: &Pool, req: &SqlExecuteRequest) -> SqlExecuteResponse {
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

    let mut conn = match pool.get_conn().await {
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
    for stmt in statements {
        match conn.query_iter(&stmt).await {
            Ok(mut qr) => {
                let col_names: Vec<String> = qr
                    .columns_ref()
                    .iter()
                    .map(|c| c.name_str().to_string())
                    .collect();
                if !col_names.is_empty() {
                    match qr.collect::<MyRow>().await {
                        Ok(all_rows) => {
                            let total = all_rows.len() as u64;
                            let truncated = all_rows.len() > max_rows;
                            let rows: Vec<Vec<Option<String>>> = all_rows
                                .into_iter()
                                .take(max_rows)
                                .map(|r| {
                                    (0..col_names.len())
                                        .map(|i| r.as_ref(i).and_then(my_value_to_opt_string))
                                        .collect()
                                })
                                .collect();
                            results.push(SqlStatementResult {
                                kind: "rows".to_string(),
                                columns: col_names,
                                rows,
                                row_count: total,
                                command_tag: tr!("{} satır", "{} rows", total),
                                truncated,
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
                } else {
                    let affected = qr.affected_rows();
                    let _ = qr.drop_result().await;
                    results.push(SqlStatementResult {
                        kind: "command".to_string(),
                        columns: vec![],
                        rows: vec![],
                        row_count: affected,
                        command_tag: tr!(
                            "Tamamlandı ({} satır etkilendi)",
                            "Completed ({} rows affected)",
                            affected
                        ),
                        truncated: false,
                    });
                }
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

    SqlExecuteResponse {
        ok: true,
        results,
        execution_ms: start.elapsed().as_millis() as u64,
        error: None,
    }
}
