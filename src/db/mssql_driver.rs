use crate::db::common::*;
use crate::models::*;
use anyhow::{anyhow, Result};
use futures_util::TryStreamExt;
use serde_json::{Map, Value};
use std::time::Instant;
use tiberius::{AuthMethod, Client, Config, EncryptionLevel, QueryItem, Row as MsRow};
use tokio::net::TcpStream;
use tokio_util::compat::{Compat, TokioAsyncWriteCompatExt};

pub type MssqlClient = Client<Compat<TcpStream>>;

pub async fn connect_client(params: &ConnectionTestRequest) -> Result<MssqlClient> {
    let host = if params.host.trim().is_empty() {
        "127.0.0.1"
    } else {
        params.host.trim()
    };
    let port = if params.port == 0 { 1433 } else { params.port };
    let user = if params.username.trim().is_empty() {
        "sa"
    } else {
        params.username.trim()
    };

    let mut cfg = Config::new();
    cfg.host(host);
    cfg.port(port);
    cfg.authentication(AuthMethod::sql_server(user, &params.password));
    if !params.database.trim().is_empty() {
        cfg.database(params.database.trim());
    }
    cfg.application_name("Filli");
    if params.allow_invalid_certs {
        cfg.trust_cert();
    }

    match params.ssl_mode.to_lowercase().as_str() {
        "require" => cfg.encryption(EncryptionLevel::Required),
        "disable" => cfg.encryption(EncryptionLevel::NotSupported),
        _ => cfg.encryption(EncryptionLevel::On),
    }

    let tcp = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        TcpStream::connect(cfg.get_addr()),
    )
    .await
    .map_err(|_| anyhow!("{}", tr!("SQL Server bağlantı zaman aşımı ({}:{})", "SQL Server connection timed out ({}:{})", host, port)))?
    .map_err(|e| anyhow!("{}", tr!("SQL Server TCP bağlantısı başarısız: {}", "SQL Server TCP connection failed: {}", e)))?;
    tcp.set_nodelay(true)?;

    let client = Client::connect(cfg, tcp.compat_write())
        .await
        .map_err(|e| anyhow!("{}", tr!("SQL Server oturumu açılamadı: {}", "Failed to open SQL Server session: {}", e)))?;
    Ok(client)
}

fn cell_to_opt_string(row: &MsRow, idx: usize) -> Option<String> {
    if let Ok(v) = row.try_get::<&str, _>(idx) {
        return v.map(|s| s.to_string());
    }
    if let Ok(v) = row.try_get::<i64, _>(idx) {
        return v.map(|n| n.to_string());
    }
    if let Ok(v) = row.try_get::<i32, _>(idx) {
        return v.map(|n| n.to_string());
    }
    if let Ok(v) = row.try_get::<i16, _>(idx) {
        return v.map(|n| n.to_string());
    }
    if let Ok(v) = row.try_get::<u8, _>(idx) {
        return v.map(|n| n.to_string());
    }
    if let Ok(v) = row.try_get::<bool, _>(idx) {
        return v.map(|b| b.to_string());
    }
    if let Ok(v) = row.try_get::<rust_decimal::Decimal, _>(idx) {
        return v.map(|d| d.to_string());
    }
    if let Ok(v) = row.try_get::<f64, _>(idx) {
        return v.map(|f| f.to_string());
    }
    if let Ok(v) = row.try_get::<f32, _>(idx) {
        return v.map(|f| f.to_string());
    }
    if let Ok(v) = row.try_get::<chrono::NaiveDateTime, _>(idx) {
        return v.map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string());
    }
    if let Ok(v) = row.try_get::<chrono::DateTime<chrono::FixedOffset>, _>(idx) {
        return v.map(|dt| dt.to_rfc3339());
    }
    if let Ok(v) = row.try_get::<chrono::NaiveDate, _>(idx) {
        return v.map(|d| d.to_string());
    }
    if let Ok(v) = row.try_get::<chrono::NaiveTime, _>(idx) {
        return v.map(|t| t.to_string());
    }
    if let Ok(v) = row.try_get::<&[u8], _>(idx) {
        return v.map(|b| {
            let hex: String = b.iter().map(|x| format!("{:02x}", x)).collect();
            format!("0x{}", hex)
        });
    }
    None
}

fn cell_to_json(row: &MsRow, idx: usize) -> Value {
    if let Ok(Some(v)) = row.try_get::<bool, _>(idx) {
        return Value::Bool(v);
    }
    if let Ok(Some(v)) = row.try_get::<i64, _>(idx) {
        return Value::Number(v.into());
    }
    if let Ok(Some(v)) = row.try_get::<i32, _>(idx) {
        return Value::Number(v.into());
    }
    if let Ok(Some(v)) = row.try_get::<i16, _>(idx) {
        return Value::Number(v.into());
    }
    if let Ok(Some(v)) = row.try_get::<u8, _>(idx) {
        return Value::Number(v.into());
    }
    if let Ok(Some(v)) = row.try_get::<f64, _>(idx) {
        if let Some(n) = serde_json::Number::from_f64(v) {
            return Value::Number(n);
        }
    }
    match cell_to_opt_string(row, idx) {
        Some(s) => Value::String(s),
        None => Value::Null,
    }
}

pub async fn test_connection(params: &ConnectionTestRequest) -> ConnectionTestResponse {
    let start = Instant::now();
    match connect_client(params).await {
        Ok(mut client) => {
            let res = client
                .simple_query("SELECT CAST(@@VERSION AS NVARCHAR(300)), DB_NAME(), SUSER_SNAME()")
                .await;
            let latency_ms = start.elapsed().as_millis() as u64;
            match res {
                Ok(stream) => match stream.into_row().await {
                    Ok(Some(r)) => ConnectionTestResponse {
                        ok: true,
                        message: tr!(
                            "SQL Server bağlantısı başarılı!",
                            "SQL Server connection successful!"
                        ),
                        version: cell_to_opt_string(&r, 0)
                            .map(|v| v.lines().next().unwrap_or(&v).to_string()),
                        latency_ms,
                        database: cell_to_opt_string(&r, 1),
                        username: cell_to_opt_string(&r, 2),
                    },
                    _ => ConnectionTestResponse {
                        ok: true,
                        message: tr!("Bağlantı başarılı!", "Connection successful!"),
                        version: None,
                        latency_ms,
                        database: None,
                        username: None,
                    },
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

pub async fn list_databases(params: &ConnectionTestRequest) -> Result<Vec<DatabaseInfo>> {
    let mut client = connect_client(params).await?;
    let sql = r#"
        SELECT
            d.name,
            COALESCE(SUSER_SNAME(d.owner_sid), 'sa') AS owner_name,
            COALESCE(d.collation_name, 'SQL_Latin1_General_CP1_CI_AS') AS coll,
            COALESCE((SELECT SUM(CAST(size AS BIGINT)) * 8192 FROM sys.master_files mf WHERE mf.database_id = d.database_id), 0) AS size_bytes
        FROM sys.databases d
        ORDER BY d.database_id ASC
    "#;
    let rows = client.simple_query(sql).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let name = cell_to_opt_string(&r, 0).unwrap_or_default();
            let owner = cell_to_opt_string(&r, 1).unwrap_or_else(|| "sa".to_string());
            let collation = cell_to_opt_string(&r, 2).unwrap_or_default();
            let size_bytes: i64 = r.try_get::<i64, _>(3).ok().flatten().unwrap_or(0);
            let is_sys = matches!(name.as_str(), "master" | "tempdb" | "model" | "msdb");
            DatabaseInfo {
                name,
                owner,
                encoding: "UTF-16 / UCS-2".to_string(),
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
    params: &ConnectionTestRequest,
    req: &CreateDatabaseRequest,
) -> Result<String> {
    let mut client = connect_client(params).await?;
    let sql = format!(
        "CREATE DATABASE {}",
        quote_ident(SqlEngine::Mssql, req.name.trim())
    );
    client.simple_query(&sql).await?.into_results().await?;
    Ok(sql)
}

pub async fn rename_database(
    params: &ConnectionTestRequest,
    old_name: &str,
    new_name: &str,
) -> Result<String> {
    let mut client = connect_client(params).await?;
    let sql = format!(
        "ALTER DATABASE {} MODIFY NAME = {}",
        quote_ident(SqlEngine::Mssql, old_name),
        quote_ident(SqlEngine::Mssql, new_name)
    );
    client.simple_query(&sql).await?.into_results().await?;
    Ok(sql)
}

pub async fn drop_database(
    params: &ConnectionTestRequest,
    req: &DropDatabaseRequest,
) -> Result<String> {
    let mut client = connect_client(params).await?;
    let q = quote_ident(SqlEngine::Mssql, req.name.trim());
    if req.force {
        let single = format!(
            "ALTER DATABASE {} SET SINGLE_USER WITH ROLLBACK IMMEDIATE;",
            q
        );
        let _ = client.simple_query(&single).await;
    }
    let sql = format!("DROP DATABASE {}", q);
    client.simple_query(&sql).await?.into_results().await?;
    Ok(sql)
}

pub async fn list_schemas(params: &ConnectionTestRequest) -> Result<Vec<String>> {
    let mut client = connect_client(params).await?;
    let sql = r#"
        SELECT SCHEMA_NAME
        FROM INFORMATION_SCHEMA.SCHEMATA
        WHERE SCHEMA_NAME NOT IN ('sys', 'INFORMATION_SCHEMA', 'guest')
          AND SCHEMA_NAME NOT LIKE 'db_%'
        ORDER BY CASE WHEN SCHEMA_NAME = 'dbo' THEN 0 ELSE 1 END, SCHEMA_NAME
    "#;
    let rows = client.simple_query(sql).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| cell_to_opt_string(&r, 0))
        .collect())
}

pub async fn list_tables(
    params: &ConnectionTestRequest,
    schema: Option<&str>,
) -> Result<Vec<TableInfo>> {
    let mut client = connect_client(params).await?;
    let filter = match schema {
        Some(s) if !s.trim().is_empty() && s != "__ALL__" => {
            format!("AND t.TABLE_SCHEMA = N{}", quote_literal(s.trim()))
        }
        _ => String::new(),
    };
    let sql = format!(
        r#"
        SELECT
            t.TABLE_SCHEMA,
            t.TABLE_NAME,
            t.TABLE_TYPE
        FROM INFORMATION_SCHEMA.TABLES t
        WHERE t.TABLE_SCHEMA NOT IN ('sys', 'INFORMATION_SCHEMA')
        {}
        ORDER BY t.TABLE_SCHEMA, t.TABLE_NAME
        "#,
        filter
    );
    let rows = client.simple_query(&sql).await?.into_first_result().await?;
    Ok(rows
        .into_iter()
        .map(|r| TableInfo {
            schema: cell_to_opt_string(&r, 0).unwrap_or_else(|| "dbo".to_string()),
            name: cell_to_opt_string(&r, 1).unwrap_or_default(),
            table_type: cell_to_opt_string(&r, 2).unwrap_or_else(|| "BASE TABLE".to_string()),
            estimated_rows: 0,
            size_pretty: "—".to_string(),
            size_bytes: 0,
            comment: None,
        })
        .collect())
}

pub async fn get_table_columns(
    client: &mut MssqlClient,
    schema: &str,
    table: &str,
) -> Result<(Vec<ColumnInfo>, Vec<String>)> {
    let sc = if schema.trim().is_empty() || schema == "public" {
        "dbo"
    } else {
        schema.trim()
    };
    let pk_sql = format!(
        r#"
        SELECT kcu.COLUMN_NAME
        FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
        JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
          ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
         AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
        WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
          AND tc.TABLE_SCHEMA = N{}
          AND tc.TABLE_NAME = N{}
        ORDER BY kcu.ORDINAL_POSITION
        "#,
        quote_literal(sc),
        quote_literal(table)
    );
    let pk_rows = client.simple_query(&pk_sql).await?.into_first_result().await?;
    let pks: Vec<String> = pk_rows
        .into_iter()
        .filter_map(|r| cell_to_opt_string(&r, 0))
        .collect();

    let col_sql = format!(
        r#"
        SELECT
            COLUMN_NAME,
            DATA_TYPE,
            IS_NULLABLE,
            COLUMN_DEFAULT,
            ORDINAL_POSITION,
            CHARACTER_MAXIMUM_LENGTH
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = N{} AND TABLE_NAME = N{}
        ORDER BY ORDINAL_POSITION
        "#,
        quote_literal(sc),
        quote_literal(table)
    );
    let col_rows = client.simple_query(&col_sql).await?.into_first_result().await?;
    let columns = col_rows
        .into_iter()
        .map(|r| {
            let name = cell_to_opt_string(&r, 0).unwrap_or_default();
            let dtype = cell_to_opt_string(&r, 1).unwrap_or_default();
            let is_null = cell_to_opt_string(&r, 2).unwrap_or_default() == "YES";
            let def = cell_to_opt_string(&r, 3);
            let ord: i32 = r.try_get::<i32, _>(4).ok().flatten().unwrap_or(1);
            let max_len: Option<i32> = r.try_get::<i32, _>(5).ok().flatten();
            ColumnInfo {
                is_primary_key: pks.contains(&name),
                name,
                udt_name: dtype.clone(),
                data_type: dtype,
                is_nullable: is_null,
                default_value: def,
                ordinal_position: ord,
                max_length: max_len,
                comment: None,
            }
        })
        .collect();

    Ok((columns, pks))
}

pub async fn get_table_structure(
    params: &ConnectionTestRequest,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    let sc = if schema.trim().is_empty() || schema == "public" {
        "dbo"
    } else {
        schema.trim()
    };
    let mut client = connect_client(params).await?;
    let (columns, primary_keys) = get_table_columns(&mut client, sc, table).await?;

    Ok(TableStructureResponse {
        schema: sc.to_string(),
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
    req: &TableDataRequest,
) -> Result<TableDataResponse> {
    let start = Instant::now();
    let sc = if req.schema.trim().is_empty() || req.schema == "public" {
        "dbo"
    } else {
        req.schema.trim()
    };
    let mut client = connect_client(params).await?;
    let (columns, primary_keys) = get_table_columns(&mut client, sc, &req.table).await?;
    let fq = qualify_table(SqlEngine::Mssql, sc, &req.table);
    let where_clause = build_where_clause(
        SqlEngine::Mssql,
        Some("t"),
        &req.filters,
        req.quick_search.as_deref(),
        &columns,
    );

    let count_sql = format!("SELECT CAST(COUNT(*) AS BIGINT) FROM {} t {}", fq, where_clause);
    let total_count: i64 = client
        .simple_query(&count_sql)
        .await?
        .into_row()
        .await?
        .and_then(|r| r.try_get::<i64, _>(0).ok().flatten())
        .unwrap_or(0);

    let order_col = match &req.order_by {
        Some(col) if !col.trim().is_empty() && columns.iter().any(|c| c.name == *col) => {
            let dir = match req.order_dir.as_deref() {
                Some(d) if d.eq_ignore_ascii_case("DESC") => "DESC",
                _ => "ASC",
            };
            format!("ORDER BY t.{} {}", quote_ident(SqlEngine::Mssql, col), dir)
        }
        _ => {
            if let Some(pk) = primary_keys.first() {
                format!("ORDER BY t.{} ASC", quote_ident(SqlEngine::Mssql, pk))
            } else {
                "ORDER BY (SELECT NULL)".to_string()
            }
        }
    };

    let limit = req.limit.clamp(1, 1000);
    let offset = req.offset.max(0);
    let data_sql = format!(
        "SELECT t.* FROM {} t {} {} OFFSET {} ROWS FETCH NEXT {} ROWS ONLY",
        fq, where_clause, order_col, offset, limit
    );

    let rows_raw = client.simple_query(&data_sql).await?.into_first_result().await?;
    let mut rows = Vec::with_capacity(rows_raw.len());
    for (idx, r) in rows_raw.into_iter().enumerate() {
        let mut data = Map::new();
        for (ci, col) in columns.iter().enumerate() {
            data.insert(col.name.clone(), cell_to_json(&r, ci));
        }
        rows.push(RowItem {
            ctid: format!("row-{}", offset + idx as i64),
            data,
        });
    }

    Ok(TableDataResponse {
        schema: sc.to_string(),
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
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let sc = if req.schema.trim().is_empty() || req.schema == "public" {
        "dbo"
    } else {
        req.schema.trim()
    };
    let mut client = connect_client(params).await?;
    let (columns, _) = get_table_columns(&mut client, sc, &req.table).await?;
    let statements = build_change_statements(SqlEngine::Mssql, sc, &req.table, &columns, req)?;

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: tr!("SQL önizlemesi hazırlandı.", "SQL preview prepared."),
        });
    }

    client.simple_query("BEGIN TRANSACTION").await?.into_results().await?;
    let mut affected = 0u64;
    for stmt in &statements {
        match client.execute(stmt, &[]).await {
            Ok(res) => affected += res.total(),
            Err(e) => {
                let _ = client.simple_query("ROLLBACK TRANSACTION").await;
                return Err(anyhow!("{}", tr!("T-SQL Hatası ({}): {}", "T-SQL Error ({}): {}", stmt, e)));
            }
        }
    }
    client.simple_query("COMMIT TRANSACTION").await?.into_results().await?;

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

pub async fn execute_ddl(params: &ConnectionTestRequest, sql: &str) -> Result<String> {
    let mut client = connect_client(params).await?;
    client.simple_query(sql).await?.into_results().await?;
    Ok(sql.to_string())
}

pub async fn execute_sql(
    params: &ConnectionTestRequest,
    req: &SqlExecuteRequest,
) -> SqlExecuteResponse {
    let start = Instant::now();
    let max_rows = req.max_rows.unwrap_or(1000).clamp(1, 5000);
    let sql = req.sql.trim();
    if sql.is_empty() {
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

    let mut client = match connect_client(params).await {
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

    let response = match client.simple_query(sql).await {
        Ok(mut stream) => {
            let mut results = Vec::new();
            let mut current_cols: Vec<String> = Vec::new();
            let mut current_rows: Vec<Vec<Option<String>>> = Vec::new();
            let mut total = 0u64;
            let mut truncated = false;
            let mut in_set = false;

            loop {
                match stream.try_next().await {
                    Ok(Some(QueryItem::Metadata(meta))) => {
                        if in_set {
                            results.push(SqlStatementResult {
                                kind: "rows".to_string(),
                                columns: std::mem::take(&mut current_cols),
                                rows: std::mem::take(&mut current_rows),
                                row_count: total,
                                command_tag: tr!("{} satır", "{} rows", total),
                                truncated,
                            });
                            total = 0;
                            truncated = false;
                        }
                        in_set = true;
                        current_cols = meta.columns().iter().map(|c| c.name().to_string()).collect();
                    }
                    Ok(Some(QueryItem::Row(r))) => {
                        total += 1;
                        if current_rows.len() < max_rows {
                            let vals = (0..current_cols.len())
                                .map(|i| cell_to_opt_string(&r, i))
                                .collect();
                            current_rows.push(vals);
                        } else {
                            truncated = true;
                        }
                    }
                    Ok(None) => break,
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

            if in_set {
                results.push(SqlStatementResult {
                    kind: "rows".to_string(),
                    columns: current_cols,
                    rows: current_rows,
                    row_count: total,
                    command_tag: tr!("{} satır", "{} rows", total),
                    truncated,
                });
            } else {
                results.push(SqlStatementResult {
                    kind: "command".to_string(),
                    columns: vec![],
                    rows: vec![],
                    row_count: 0,
                    command_tag: tr!("Tamamlandı", "Completed"),
                    truncated: false,
                });
            }

            SqlExecuteResponse {
                ok: true,
                results,
                execution_ms: start.elapsed().as_millis() as u64,
                error: None,
            }
        }
        Err(e) => SqlExecuteResponse {
            ok: false,
            results: vec![],
            execution_ms: start.elapsed().as_millis() as u64,
            error: Some(e.to_string()),
        },
    };
    response
}
