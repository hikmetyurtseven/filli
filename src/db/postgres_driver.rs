use crate::db::common::*;
use crate::models::*;
use anyhow::{anyhow, Context, Result};
use native_tls::TlsConnector;
use postgres_native_tls::MakeTlsConnector;
use serde_json::{Map, Value};
use std::time::{Duration, Instant};
use tokio_postgres::{Client, Config, NoTls, SimpleQueryMessage};

pub async fn connect_client(params: &ConnectionTestRequest) -> Result<Client> {
    let mut cfg = Config::new();
    let host = if params.host.trim().is_empty() {
        "127.0.0.1"
    } else {
        params.host.trim()
    };
    let port = if params.port == 0 {
        params.engine.default_port()
    } else {
        params.port
    };
    cfg.host(host);
    cfg.port(port);
    if !params.username.trim().is_empty() {
        cfg.user(params.username.trim());
    }
    if !params.password.is_empty() {
        cfg.password(&params.password);
    }
    if !params.database.trim().is_empty() {
        cfg.dbname(params.database.trim());
    }
    cfg.connect_timeout(Duration::from_secs(10));
    cfg.application_name("Filli");

    let mode = params.ssl_mode.to_lowercase();
    let allow_invalid = params.allow_invalid_certs;
    match mode.as_str() {
        "require" => {
            let tls_builder = TlsConnector::builder()
                .danger_accept_invalid_certs(allow_invalid)
                .build()
                .with_context(|| tr!("TLS yapılandırılamadı", "Failed to configure TLS"))?;
            let connector = MakeTlsConnector::new(tls_builder);
            let (client, connection) = cfg
                .connect(connector)
                .await
                .map_err(|e| anyhow!("{}", tr!("SSL bağlantısı başarısız: {}", "SSL connection failed: {}", e)))?;
            tokio::spawn(async move {
                let _ = connection.await;
            });
            Ok(client)
        }
        "prefer" => {
            if let Ok(tls) = TlsConnector::builder()
                .danger_accept_invalid_certs(allow_invalid)
                .build()
            {
                let connector = MakeTlsConnector::new(tls);
                if let Ok((client, connection)) = cfg.connect(connector).await {
                    tokio::spawn(async move {
                        let _ = connection.await;
                    });
                    return Ok(client);
                }
            }
            let (client, connection) = cfg
                .connect(NoTls)
                .await
                .map_err(|e| anyhow!("{}", tr!("Bağlantı başarısız: {}", "Connection failed: {}", e)))?;
            tokio::spawn(async move {
                let _ = connection.await;
            });
            Ok(client)
        }
        _ => {
            let (client, connection) = cfg
                .connect(NoTls)
                .await
                .map_err(|e| anyhow!("{}", tr!("Bağlantı başarısız: {}", "Connection failed: {}", e)))?;
            tokio::spawn(async move {
                let _ = connection.await;
            });
            Ok(client)
        }
    }
}

pub async fn test_connection(params: &ConnectionTestRequest) -> ConnectionTestResponse {
    let start = Instant::now();
    match connect_client(params).await {
        Ok(client) => {
            let row = client
                .query_one("SELECT version(), current_database(), current_user", &[])
                .await;
            let latency_ms = start.elapsed().as_millis() as u64;
            match row {
                Ok(r) => ConnectionTestResponse {
                    ok: true,
                    message: tr!("Bağlantı başarılı!", "Connection successful!"),
                    version: Some(r.get(0)),
                    latency_ms,
                    database: Some(r.get(1)),
                    username: Some(r.get(2)),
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

pub async fn list_databases(client: &Client, engine: SqlEngine) -> Result<Vec<DatabaseInfo>> {
    if engine == SqlEngine::Cockroachdb {
        let rows = client.query("SHOW DATABASES", &[]).await?;
        let mut out = Vec::new();
        for r in rows {
            let name: String = r.get(0);
            out.push(DatabaseInfo {
                name,
                owner: "root".to_string(),
                encoding: "UTF8".to_string(),
                collation: "en_US.UTF-8".to_string(),
                size_bytes: 0,
                size_pretty: "—".to_string(),
                is_template: false,
                active_connections: 0,
            });
        }
        return Ok(out);
    }

    let sql = r#"
        SELECT
            d.datname,
            pg_get_userbyid(d.datdba) AS owner,
            pg_encoding_to_char(d.encoding) AS encoding,
            d.datcollate,
            pg_database_size(d.datname)::bigint AS size_bytes,
            pg_size_pretty(pg_database_size(d.datname)) AS size_pretty,
            d.datistemplate,
            (SELECT count(*)::bigint FROM pg_stat_activity a WHERE a.datname = d.datname) AS active_connections
        FROM pg_database d
        WHERE d.datistemplate = false OR d.datname = 'template1'
        ORDER BY d.datistemplate ASC, d.datname ASC
    "#;
    let rows = client.query(sql, &[]).await?;
    Ok(rows
        .into_iter()
        .map(|r| DatabaseInfo {
            name: r.get(0),
            owner: r.get(1),
            encoding: r.get(2),
            collation: r.get(3),
            size_bytes: r.get(4),
            size_pretty: r.get(5),
            is_template: r.get(6),
            active_connections: r.get(7),
        })
        .collect())
}

pub async fn create_database(
    client: &Client,
    engine: SqlEngine,
    req: &CreateDatabaseRequest,
) -> Result<String> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(anyhow!("{}", tr!("Veritabanı adı boş olamaz.", "Database name cannot be empty.")));
    }
    let q = quote_ident(engine, name);
    let mut sql = format!("CREATE DATABASE {}", q);
    if engine == SqlEngine::Postgres {
        let mut opts = Vec::new();
        if let Some(owner) = &req.owner {
            if !owner.trim().is_empty() {
                opts.push(format!("OWNER = {}", quote_ident(engine, owner.trim())));
            }
        }
        if let Some(encoding) = &req.encoding {
            if !encoding.trim().is_empty() {
                opts.push(format!("ENCODING = {}", quote_literal(encoding.trim())));
            }
        }
        if let Some(template) = &req.template {
            if !template.trim().is_empty() {
                opts.push(format!("TEMPLATE = {}", quote_ident(engine, template.trim())));
            }
        }
        if !opts.is_empty() {
            sql.push_str(" WITH ");
            sql.push_str(&opts.join(" "));
        }
    }
    client.batch_execute(&sql).await?;
    if let Some(comment) = &req.comment {
        if !comment.trim().is_empty() {
            let csql = format!("COMMENT ON DATABASE {} IS {}", q, quote_literal(comment.trim()));
            let _ = client.batch_execute(&csql).await;
        }
    }
    Ok(sql)
}

pub async fn rename_database(
    client: &Client,
    engine: SqlEngine,
    old_name: &str,
    new_name: &str,
) -> Result<String> {
    let terminate = format!(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = {} AND pid <> pg_backend_pid()",
        quote_literal(old_name)
    );
    let _ = client.batch_execute(&terminate).await;
    let sql = format!(
        "ALTER DATABASE {} RENAME TO {}",
        quote_ident(engine, old_name),
        quote_ident(engine, new_name)
    );
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn drop_database(
    client: &Client,
    engine: SqlEngine,
    req: &DropDatabaseRequest,
) -> Result<String> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(anyhow!("{}", tr!("Veritabanı adı boş olamaz.", "Database name cannot be empty.")));
    }
    if req.force && engine == SqlEngine::Postgres {
        let terminate = format!(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = {} AND pid <> pg_backend_pid()",
            quote_literal(name)
        );
        let _ = client.batch_execute(&terminate).await;
    }
    let cascade = if engine == SqlEngine::Cockroachdb && req.force {
        " CASCADE"
    } else {
        ""
    };
    let sql = format!("DROP DATABASE {}{}", quote_ident(engine, name), cascade);
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn list_schemas(client: &Client) -> Result<Vec<String>> {
    let sql = r#"
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name NOT LIKE 'pg_%'
          AND schema_name NOT IN ('information_schema', 'crdb_internal')
        ORDER BY CASE WHEN schema_name = 'public' THEN 0 ELSE 1 END, schema_name
    "#;
    let rows = client.query(sql, &[]).await?;
    Ok(rows.into_iter().map(|r| r.get(0)).collect())
}

pub async fn list_tables(
    client: &Client,
    engine: SqlEngine,
    schema: Option<&str>,
) -> Result<Vec<TableInfo>> {
    if engine == SqlEngine::Cockroachdb {
        let sql = r#"
            SELECT table_schema, table_name, table_type
            FROM information_schema.tables
            WHERE table_schema NOT LIKE 'pg_%'
              AND table_schema NOT IN ('information_schema', 'crdb_internal')
            ORDER BY table_schema, table_name
        "#;
        let rows = client.query(sql, &[]).await?;
        return Ok(rows
            .into_iter()
            .filter(|r| {
                let s: String = r.get(0);
                schema.map(|f| f.trim().is_empty() || f == s).unwrap_or(true)
            })
            .map(|r| TableInfo {
                schema: r.get(0),
                name: r.get(1),
                table_type: r.get(2),
                estimated_rows: 0,
                size_pretty: "—".to_string(),
                size_bytes: 0,
                comment: None,
            })
            .collect());
    }

    let schema_filter = match schema {
        Some(s) if !s.trim().is_empty() => format!("AND n.nspname = {}", quote_literal(s.trim())),
        _ => "AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'".to_string(),
    };
    let sql = format!(
        r#"
        SELECT
            n.nspname AS schema_name,
            c.relname AS table_name,
            CASE c.relkind
                WHEN 'r' THEN 'BASE TABLE'
                WHEN 'p' THEN 'BASE TABLE'
                WHEN 'v' THEN 'VIEW'
                WHEN 'm' THEN 'MATERIALIZED VIEW'
                ELSE 'OTHER'
            END AS table_type,
            GREATEST(c.reltuples::bigint, 0) AS estimated_rows,
            pg_size_pretty(pg_total_relation_size(c.oid)) AS size_pretty,
            pg_total_relation_size(c.oid)::bigint AS size_bytes,
            obj_description(c.oid, 'pg_class') AS comment
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p', 'v', 'm')
          {}
        ORDER BY n.nspname, c.relname
        "#,
        schema_filter
    );
    let rows = client.query(&sql, &[]).await?;
    Ok(rows
        .into_iter()
        .map(|r| TableInfo {
            schema: r.get(0),
            name: r.get(1),
            table_type: r.get(2),
            estimated_rows: r.get(3),
            size_pretty: r.get(4),
            size_bytes: r.get(5),
            comment: r.get(6),
        })
        .collect())
}

pub async fn get_table_columns(
    client: &Client,
    schema: &str,
    table: &str,
) -> Result<(Vec<ColumnInfo>, Vec<String>)> {
    let pk_sql = r#"
        SELECT kcu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY'
          AND tc.table_schema = $1
          AND tc.table_name = $2
        ORDER BY kcu.ordinal_position
    "#;
    let pk_rows = client.query(pk_sql, &[&schema, &table]).await?;
    let pks: Vec<String> = pk_rows.into_iter().map(|r| r.get(0)).collect();

    let col_sql = r#"
        SELECT
            c.column_name,
            c.data_type,
            c.udt_name,
            c.is_nullable = 'YES' AS is_nullable,
            c.column_default,
            c.ordinal_position::int4,
            c.character_maximum_length::int4
        FROM information_schema.columns c
        WHERE c.table_schema = $1 AND c.table_name = $2
        ORDER BY c.ordinal_position
    "#;
    let col_rows = client.query(col_sql, &[&schema, &table]).await?;
    let columns: Vec<ColumnInfo> = col_rows
        .into_iter()
        .map(|r| {
            let name: String = r.get(0);
            ColumnInfo {
                is_primary_key: pks.contains(&name),
                name,
                data_type: r.get(1),
                udt_name: r.get(2),
                is_nullable: r.get(3),
                default_value: r.get(4),
                ordinal_position: r.get(5),
                max_length: r.get(6),
                comment: None,
            }
        })
        .collect();

    Ok((columns, pks))
}

pub async fn get_table_structure(
    client: &Client,
    engine: SqlEngine,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    let (columns, primary_keys) = get_table_columns(client, schema, table).await?;

    let indexes = if engine == SqlEngine::Postgres {
        let idx_sql = r#"
            SELECT
                i.relname AS index_name,
                pg_get_indexdef(ix.indexrelid) AS definition,
                ix.indisunique,
                ix.indisprimary
            FROM pg_class t
            JOIN pg_namespace n ON n.oid = t.relnamespace
            JOIN pg_index ix ON t.oid = ix.indrelid
            JOIN pg_class i ON i.oid = ix.indexrelid
            WHERE n.nspname = $1 AND t.relname = $2
            ORDER BY ix.indisprimary DESC, i.relname
        "#;
        client
            .query(idx_sql, &[&schema, &table])
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|r| IndexInfo {
                name: r.get(0),
                definition: r.get(1),
                is_unique: r.get(2),
                is_primary: r.get(3),
            })
            .collect()
    } else {
        Vec::new()
    };

    let fk_sql = r#"
        SELECT
            tc.constraint_name,
            kcu.column_name,
            ccu.table_schema AS foreign_schema,
            ccu.table_name AS foreign_table,
            ccu.column_name AS foreign_column
        FROM information_schema.table_constraints AS tc
        JOIN information_schema.key_column_usage AS kcu
          ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage AS ccu
          ON ccu.constraint_name = tc.constraint_name
         AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_schema = $1
          AND tc.table_name = $2
        ORDER BY tc.constraint_name
    "#;
    let foreign_keys = client
        .query(fk_sql, &[&schema, &table])
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|r| ForeignKeyInfo {
            constraint_name: r.get(0),
            column_name: r.get(1),
            foreign_schema: r.get(2),
            foreign_table: r.get(3),
            foreign_column: r.get(4),
        })
        .collect();

    let (estimated_rows, size_pretty, comment) = if engine == SqlEngine::Postgres {
        let meta_sql = r#"
            SELECT
                GREATEST(c.reltuples::bigint, 0),
                pg_size_pretty(pg_total_relation_size(c.oid)),
                obj_description(c.oid, 'pg_class')
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = $1 AND c.relname = $2
        "#;
        match client.query_opt(meta_sql, &[&schema, &table]).await? {
            Some(r) => (r.get(0), r.get(1), r.get(2)),
            None => (0, "0 B".to_string(), None),
        }
    } else {
        (0, "—".to_string(), None)
    };

    Ok(TableStructureResponse {
        schema: schema.to_string(),
        table: table.to_string(),
        columns,
        primary_keys,
        indexes,
        foreign_keys,
        estimated_rows,
        size_pretty,
        comment,
    })
}

pub async fn get_table_data(
    client: &Client,
    engine: SqlEngine,
    req: &TableDataRequest,
) -> Result<TableDataResponse> {
    let start = Instant::now();
    let (columns, primary_keys) = get_table_columns(client, &req.schema, &req.table).await?;
    let fq = qualify_table(engine, &req.schema, &req.table);
    let where_clause = build_where_clause(
        engine,
        Some("t"),
        &req.filters,
        req.quick_search.as_deref(),
        &columns,
    );

    let count_sql = format!("SELECT count(*)::bigint FROM {} t {}", fq, where_clause);
    let total_count: i64 = client
        .query_one(&count_sql, &[])
        .await
        .map(|r| r.get(0))
        .unwrap_or(0);

    let order_clause = match &req.order_by {
        Some(col) if !col.trim().is_empty() && columns.iter().any(|c| c.name == *col) => {
            let dir = match req.order_dir.as_deref() {
                Some(d) if d.eq_ignore_ascii_case("DESC") => "DESC",
                _ => "ASC",
            };
            format!("ORDER BY t.{} {} NULLS LAST", quote_ident(engine, col), dir)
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

    let ctid_expr = if engine == SqlEngine::Postgres {
        let is_view_row = client
            .query_opt(
                "SELECT c.relkind::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2",
                &[&req.schema, &req.table],
            )
            .await?;
        let supports_ctid = is_view_row
            .map(|r| {
                let kind: String = r.get(0);
                kind == "r" || kind == "p"
            })
            .unwrap_or(false);
        if supports_ctid { "t.ctid::text" } else { "''::text" }
    } else {
        "''::text"
    };

    let data_sql = format!(
        "SELECT {} AS __ctid, to_jsonb(t)::text AS __row_json FROM {} t {} {} LIMIT {} OFFSET {}",
        ctid_expr, fq, where_clause, order_clause, limit, offset
    );

    let rows_raw = client.query(&data_sql, &[]).await?;
    let mut rows = Vec::with_capacity(rows_raw.len());
    for (idx, r) in rows_raw.into_iter().enumerate() {
        let ctid: String = r.get(0);
        let json_str: String = r.get(1);
        let data: Map<String, Value> = serde_json::from_str(&json_str).unwrap_or_default();
        rows.push(RowItem {
            ctid: if ctid.is_empty() {
                format!("row-{}", offset + idx as i64)
            } else {
                ctid
            },
            data,
        });
    }

    let pretty_sql = format!(
        "SELECT * FROM {} {} {} LIMIT {} OFFSET {};",
        fq,
        if where_clause.is_empty() { "" } else { &where_clause },
        order_clause,
        limit,
        offset
    )
    .split_whitespace()
    .collect::<Vec<_>>()
    .join(" ");

    Ok(TableDataResponse {
        schema: req.schema.clone(),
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

pub async fn apply_changes(
    client: &mut Client,
    engine: SqlEngine,
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let (columns, _) = get_table_columns(client, &req.schema, &req.table).await?;
    let statements = build_change_statements(engine, &req.schema, &req.table, &columns, req)?;

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: tr!("SQL önizlemesi hazırlandı.", "SQL preview prepared."),
        });
    }

    let tx = client.transaction().await?;
    let mut affected = 0u64;
    for stmt in &statements {
        let count = tx
            .execute(stmt, &[])
            .await
            .map_err(|e| anyhow!("{}", tr!("SQL Hatası ({}): {}", "SQL Error ({}): {}", stmt, e)))?;
        affected += count;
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

pub async fn execute_batch_ddl(client: &Client, sql: &str) -> Result<String> {
    client.batch_execute(sql).await?;
    Ok(sql.to_string())
}

pub async fn execute_sql(client: &Client, req: &SqlExecuteRequest) -> SqlExecuteResponse {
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

    match client.simple_query(sql).await {
        Ok(messages) => {
            let mut results: Vec<SqlStatementResult> = Vec::new();
            let mut current_cols: Vec<String> = Vec::new();
            let mut current_rows: Vec<Vec<Option<String>>> = Vec::new();
            let mut truncated = false;
            let mut in_row_set = false;

            for msg in messages {
                match msg {
                    SimpleQueryMessage::Row(row) => {
                        if !in_row_set {
                            in_row_set = true;
                            current_cols = row.columns().iter().map(|c| c.name().to_string()).collect();
                        }
                        if current_rows.len() < max_rows {
                            let mut vals = Vec::with_capacity(row.len());
                            for i in 0..row.len() {
                                vals.push(row.get(i).map(|s| s.to_string()));
                            }
                            current_rows.push(vals);
                        } else {
                            truncated = true;
                        }
                    }
                    SimpleQueryMessage::CommandComplete(affected) => {
                        if in_row_set {
                            results.push(SqlStatementResult {
                                kind: "rows".to_string(),
                                columns: std::mem::take(&mut current_cols),
                                rows: std::mem::take(&mut current_rows),
                                row_count: affected,
                                command_tag: tr!("{} satır", "{} rows", affected),
                                truncated,
                            });
                            in_row_set = false;
                            truncated = false;
                        } else {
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
                    _ => {}
                }
            }

            if in_row_set {
                let count = current_rows.len() as u64;
                results.push(SqlStatementResult {
                    kind: "rows".to_string(),
                    columns: current_cols,
                    rows: current_rows,
                    row_count: count,
                    command_tag: tr!("{} satır", "{} rows", count),
                    truncated,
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
    }
}
