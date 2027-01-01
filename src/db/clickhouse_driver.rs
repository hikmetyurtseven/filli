use crate::db::common::*;
use crate::models::*;
use anyhow::{anyhow, Result};
use serde_json::{Map, Value};
use std::time::{Duration, Instant};

fn base_url(params: &ConnectionTestRequest) -> String {
    let scheme = if params.ssl_mode.eq_ignore_ascii_case("require") {
        "https"
    } else {
        "http"
    };
    let host = if params.host.trim().is_empty() {
        "127.0.0.1"
    } else {
        params.host.trim()
    };
    let port = if params.port == 0 { 8123 } else { params.port };
    format!("{}://{}:{}/", scheme, host, port)
}

fn http_client(allow_invalid_certs: bool) -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .danger_accept_invalid_certs(allow_invalid_certs)
        .build()?)
}

async fn run_raw(params: &ConnectionTestRequest, sql: &str) -> Result<String> {
    let client = http_client(params.allow_invalid_certs)?;
    let mut req = client.post(base_url(params));
    let user = if params.username.trim().is_empty() {
        "default"
    } else {
        params.username.trim()
    };
    req = req.header("X-ClickHouse-User", user);
    if !params.password.is_empty() {
        req = req.header("X-ClickHouse-Key", &params.password);
    }
    if !params.database.trim().is_empty() {
        req = req.header("X-ClickHouse-Database", params.database.trim());
    }
    let resp = req.body(sql.to_string()).send().await?;
    let status = resp.status();
    let text = resp.text().await?;
    if !status.is_success() {
        return Err(anyhow!(
            "{}",
            tr!(
                "ClickHouse Hatası ({}): {}",
                "ClickHouse Error ({}): {}",
                status,
                text.trim()
            )
        ));
    }
    Ok(text)
}

async fn query_json(params: &ConnectionTestRequest, sql: &str) -> Result<Value> {
    let full = format!("{}\nFORMAT JSON", sql.trim().trim_end_matches(';'));
    let raw = run_raw(params, &full).await?;
    let val: Value = serde_json::from_str(&raw)
        .map_err(|e| anyhow!("{}", tr!("ClickHouse JSON yanıtı çözümlenemedi: {}", "Failed to parse ClickHouse JSON response: {}", e)))?;
    Ok(val)
}

pub async fn test_connection(params: &ConnectionTestRequest) -> ConnectionTestResponse {
    let start = Instant::now();
    match query_json(
        params,
        "SELECT version() AS ver, currentDatabase() AS db, currentUser() AS usr",
    )
    .await
    {
        Ok(v) => {
            let first = v
                .get("data")
                .and_then(|d| d.as_array())
                .and_then(|a| a.first());
            ConnectionTestResponse {
                ok: true,
                message: tr!(
                    "ClickHouse bağlantısı başarılı!",
                    "ClickHouse connection successful!"
                ),
                version: first
                    .and_then(|r| r.get("ver"))
                    .and_then(|x| x.as_str())
                    .map(|s| format!("ClickHouse {}", s)),
                latency_ms: start.elapsed().as_millis() as u64,
                database: first
                    .and_then(|r| r.get("db"))
                    .and_then(|x| x.as_str())
                    .map(|s| s.to_string()),
                username: first
                    .and_then(|r| r.get("usr"))
                    .and_then(|x| x.as_str())
                    .map(|s| s.to_string()),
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

pub async fn list_databases(params: &ConnectionTestRequest) -> Result<Vec<DatabaseInfo>> {
    let v = query_json(
        params,
        "SELECT d.name, d.engine, COALESCE(sum(t.total_bytes), 0) AS bytes FROM system.databases d LEFT JOIN system.tables t ON t.database = d.name GROUP BY d.name, d.engine ORDER BY d.name",
    )
    .await?;
    let mut out = Vec::new();
    if let Some(arr) = v.get("data").and_then(|d| d.as_array()) {
        for item in arr {
            let name = item.get("name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let engine = item.get("engine").and_then(|x| x.as_str()).unwrap_or("Atomic").to_string();
            let bytes = item
                .get("bytes")
                .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
                .unwrap_or(0);
            let is_sys = matches!(name.as_str(), "system" | "INFORMATION_SCHEMA" | "information_schema");
            out.push(DatabaseInfo {
                name,
                owner: engine,
                encoding: "UTF-8".to_string(),
                collation: "binary".to_string(),
                size_bytes: bytes,
                size_pretty: format_bytes(bytes),
                is_template: is_sys,
                active_connections: 0,
            });
        }
    }
    Ok(out)
}

pub async fn create_database(
    params: &ConnectionTestRequest,
    req: &CreateDatabaseRequest,
) -> Result<String> {
    let sql = format!(
        "CREATE DATABASE {}",
        quote_ident(SqlEngine::Clickhouse, req.name.trim())
    );
    run_raw(params, &sql).await?;
    Ok(sql)
}

pub async fn rename_database(
    params: &ConnectionTestRequest,
    old_name: &str,
    new_name: &str,
) -> Result<String> {
    let sql = format!(
        "RENAME DATABASE {} TO {}",
        quote_ident(SqlEngine::Clickhouse, old_name),
        quote_ident(SqlEngine::Clickhouse, new_name)
    );
    run_raw(params, &sql).await?;
    Ok(sql)
}

pub async fn drop_database(
    params: &ConnectionTestRequest,
    req: &DropDatabaseRequest,
) -> Result<String> {
    let sql = format!(
        "DROP DATABASE {}",
        quote_ident(SqlEngine::Clickhouse, req.name.trim())
    );
    run_raw(params, &sql).await?;
    Ok(sql)
}

pub async fn list_tables(
    params: &ConnectionTestRequest,
    current_db: &str,
) -> Result<Vec<TableInfo>> {
    let sql = format!(
        "SELECT database, name, engine, COALESCE(total_rows, 0) AS rows_cnt, COALESCE(total_bytes, 0) AS bytes, comment FROM system.tables WHERE database = {}",
        quote_literal_for(SqlEngine::Clickhouse, current_db)
    );
    let v = query_json(params, &sql).await?;
    let mut out = Vec::new();
    if let Some(arr) = v.get("data").and_then(|d| d.as_array()) {
        for item in arr {
            let schema = item.get("database").and_then(|x| x.as_str()).unwrap_or(current_db).to_string();
            let name = item.get("name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let eng = item.get("engine").and_then(|x| x.as_str()).unwrap_or("");
            let rows_cnt = item
                .get("rows_cnt")
                .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
                .unwrap_or(0);
            let bytes = item
                .get("bytes")
                .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
                .unwrap_or(0);
            let comment = item
                .get("comment")
                .and_then(|x| x.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            out.push(TableInfo {
                schema,
                name,
                table_type: if eng.contains("View") {
                    "VIEW".to_string()
                } else {
                    "BASE TABLE".to_string()
                },
                estimated_rows: rows_cnt,
                size_bytes: bytes,
                size_pretty: format_bytes(bytes),
                comment,
            });
        }
    }
    Ok(out)
}

pub async fn get_table_columns(
    params: &ConnectionTestRequest,
    db: &str,
    table: &str,
) -> Result<(Vec<ColumnInfo>, Vec<String>)> {
    let sql = format!(
        "SELECT name, type, default_expression, is_in_primary_key, position, comment FROM system.columns WHERE database = {} AND table = {} ORDER BY position",
        quote_literal_for(SqlEngine::Clickhouse, db),
        quote_literal_for(SqlEngine::Clickhouse, table)
    );
    let v = query_json(params, &sql).await?;
    let mut columns = Vec::new();
    let mut pks = Vec::new();
    if let Some(arr) = v.get("data").and_then(|d| d.as_array()) {
        for item in arr {
            let name = item.get("name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let dtype = item.get("type").and_then(|x| x.as_str()).unwrap_or("String").to_string();
            let def = item
                .get("default_expression")
                .and_then(|x| x.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let is_pk = item
                .get("is_in_primary_key")
                .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
                .unwrap_or(0)
                != 0;
            let pos = item
                .get("position")
                .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
                .unwrap_or(1) as i32;
            let comment = item
                .get("comment")
                .and_then(|x| x.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            if is_pk {
                pks.push(name.clone());
            }
            columns.push(ColumnInfo {
                name,
                is_nullable: dtype.starts_with("Nullable("),
                udt_name: dtype.clone(),
                data_type: dtype,
                default_value: def,
                is_primary_key: is_pk,
                ordinal_position: pos,
                max_length: None,
                comment,
            });
        }
    }
    Ok((columns, pks))
}

pub async fn get_table_structure(
    params: &ConnectionTestRequest,
    current_db: &str,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    let db = if schema.trim().is_empty() || schema == "public" {
        current_db
    } else {
        schema.trim()
    };
    let (columns, primary_keys) = get_table_columns(params, db, table).await?;
    Ok(TableStructureResponse {
        schema: db.to_string(),
        table: table.to_string(),
        columns,
        primary_keys,
        indexes: Vec::new(),
        foreign_keys: Vec::new(),
        estimated_rows: 0,
        size_pretty: "—".to_string(),
        comment: None,
    })
}

pub async fn get_table_data(
    params: &ConnectionTestRequest,
    current_db: &str,
    req: &TableDataRequest,
) -> Result<TableDataResponse> {
    let start = Instant::now();
    let db = if req.schema.trim().is_empty() || req.schema == "public" {
        current_db
    } else {
        req.schema.trim()
    };
    let (columns, primary_keys) = get_table_columns(params, db, &req.table).await?;
    let fq = qualify_table(SqlEngine::Clickhouse, db, &req.table);
    let where_clause = build_where_clause(
        SqlEngine::Clickhouse,
        Some("t"),
        &req.filters,
        req.quick_search.as_deref(),
        &columns,
    );

    let count_v = query_json(params, &format!("SELECT count() AS cnt FROM {} AS t {}", fq, where_clause)).await?;
    let total_count = count_v
        .get("data")
        .and_then(|d| d.as_array())
        .and_then(|a| a.first())
        .and_then(|r| r.get("cnt"))
        .and_then(|x| x.as_i64().or_else(|| x.as_str()?.parse().ok()))
        .unwrap_or(0);

    let order_clause = match &req.order_by {
        Some(col) if !col.trim().is_empty() && columns.iter().any(|c| c.name == *col) => {
            let dir = match req.order_dir.as_deref() {
                Some(d) if d.eq_ignore_ascii_case("DESC") => "DESC",
                _ => "ASC",
            };
            format!("ORDER BY t.{} {}", quote_ident(SqlEngine::Clickhouse, col), dir)
        }
        _ => String::new(),
    };

    let limit = req.limit.clamp(1, 1000);
    let offset = req.offset.max(0);
    let data_sql = format!(
        "SELECT * FROM {} AS t {} {} LIMIT {} OFFSET {}",
        fq, where_clause, order_clause, limit, offset
    );
    let v = query_json(params, &data_sql).await?;
    let mut rows = Vec::new();
    if let Some(arr) = v.get("data").and_then(|d| d.as_array()) {
        for (idx, item) in arr.iter().enumerate() {
            let data: Map<String, Value> = item.as_object().cloned().unwrap_or_default();
            rows.push(RowItem {
                ctid: format!("row-{}", offset + idx as i64),
                data,
            });
        }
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
    params: &ConnectionTestRequest,
    current_db: &str,
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let db = if req.schema.trim().is_empty() || req.schema == "public" {
        current_db
    } else {
        req.schema.trim()
    };
    let (columns, _) = get_table_columns(params, db, &req.table).await?;
    let statements = build_change_statements(SqlEngine::Clickhouse, db, &req.table, &columns, req)?;

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: tr!("SQL önizlemesi hazırlandı.", "SQL preview prepared."),
        });
    }

    for stmt in &statements {
        run_raw(params, stmt).await?;
    }

    Ok(ApplyChangesResponse {
        ok: true,
        affected_rows: statements.len() as u64,
        executed_sql: statements,
        execution_ms: start.elapsed().as_millis() as u64,
        message: tr!(
            "Değişiklikler ClickHouse sunucusuna uygulandı.",
            "Changes applied to ClickHouse server."
        ),
    })
}

pub async fn execute_ddl(params: &ConnectionTestRequest, sql: &str) -> Result<String> {
    for stmt in split_sql_statements(sql) {
        run_raw(params, &stmt).await?;
    }
    Ok(sql.to_string())
}

pub async fn execute_sql(
    params: &ConnectionTestRequest,
    req: &SqlExecuteRequest,
) -> SqlExecuteResponse {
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

    let mut results = Vec::new();
    for stmt in statements {
        let first_word = stmt
            .split_whitespace()
            .next()
            .unwrap_or("")
            .to_uppercase();
        let is_query = matches!(
            first_word.as_str(),
            "SELECT" | "SHOW" | "DESCRIBE" | "DESC" | "EXPLAIN" | "WITH"
        );
        if is_query {
            match query_json(params, &stmt).await {
                Ok(v) => {
                    let cols: Vec<String> = v
                        .get("meta")
                        .and_then(|m| m.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|m| m.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                                .collect()
                        })
                        .unwrap_or_default();
                    let data_arr = v
                        .get("data")
                        .and_then(|d| d.as_array())
                        .cloned()
                        .unwrap_or_default();
                    let total = data_arr.len() as u64;
                    let truncated = data_arr.len() > max_rows;
                    let rows: Vec<Vec<Option<String>>> = data_arr
                        .into_iter()
                        .take(max_rows)
                        .map(|obj| {
                            cols.iter()
                                .map(|c| match obj.get(c) {
                                    None | Some(Value::Null) => None,
                                    Some(Value::String(s)) => Some(s.clone()),
                                    Some(other) => Some(other.to_string()),
                                })
                                .collect()
                        })
                        .collect();
                    results.push(SqlStatementResult {
                        kind: "rows".to_string(),
                        columns: cols,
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
            match run_raw(params, &stmt).await {
                Ok(_) => results.push(SqlStatementResult {
                    kind: "command".to_string(),
                    columns: vec![],
                    rows: vec![],
                    row_count: 0,
                    command_tag: tr!("Tamamlandı", "Completed"),
                    truncated: false,
                }),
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
