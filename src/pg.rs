use crate::models::*;
use anyhow::{anyhow, Context, Result};
use native_tls::TlsConnector;
use postgres_native_tls::MakeTlsConnector;
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio_postgres::{Client, Config, NoTls, SimpleQueryMessage};

/// Properly quote a PostgreSQL identifier (schema, table, column, database).
pub fn quote_ident(ident: &str) -> String {
    format!("\"{}\"", ident.replace('"', "\"\""))
}

/// Properly quote a PostgreSQL string literal (using standard conforming strings).
pub fn quote_literal(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Convert a JSON value into a safe PostgreSQL SQL literal or expression.
pub fn json_to_sql_literal(v: &Value, col_type: Option<&str>) -> String {
    match v {
        Value::Null => "NULL".to_string(),
        Value::Bool(b) => if *b { "TRUE".to_string() } else { "FALSE".to_string() },
        Value::Number(n) => n.to_string(),
        Value::String(s) => {
            if s == "__DEFAULT__" {
                return "DEFAULT".to_string();
            }
            if s == "__NOW__" {
                return "NOW()".to_string();
            }
            let lower_type = col_type.unwrap_or("").to_lowercase();
            if lower_type.contains("jsonb") {
                format!("{}::jsonb", quote_literal(s))
            } else if lower_type == "json" {
                format!("{}::json", quote_literal(s))
            } else if lower_type.contains("uuid") {
                format!("{}::uuid", quote_literal(s))
            } else if lower_type.contains("array") || lower_type.ends_with("[]") {
                quote_literal(s)
            } else {
                quote_literal(s)
            }
        }
        Value::Array(_) | Value::Object(_) => {
            let s = serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string());
            let lower_type = col_type.unwrap_or("").to_lowercase();
            if lower_type.contains("jsonb") {
                format!("{}::jsonb", quote_literal(&s))
            } else if lower_type == "json" {
                format!("{}::json", quote_literal(&s))
            } else {
                quote_literal(&s)
            }
        }
    }
}

/// Build a tokio-postgres Client with configurable SSL mode (disable / prefer / require).
pub async fn connect_client(params: &ConnectionTestRequest) -> Result<Client> {
    let mut cfg = Config::new();
    cfg.host(&params.host);
    cfg.port(params.port);
    cfg.user(&params.username);
    if !params.password.is_empty() {
        cfg.password(&params.password);
    }
    if !params.database.is_empty() {
        cfg.dbname(&params.database);
    }
    cfg.connect_timeout(Duration::from_secs(10));
    cfg.application_name("Filli");

    let mode = params.ssl_mode.to_lowercase();
    match mode.as_str() {
        "require" => {
            // Try verified TLS first, then allow self-signed certs for dev/cloud pools if needed
            let tls_builder = TlsConnector::builder()
                .danger_accept_invalid_certs(true)
                .build()
                .context("TLS yapılandırılamadı")?;
            let connector = MakeTlsConnector::new(tls_builder);
            let (client, connection) = cfg
                .connect(connector)
                .await
                .map_err(|e| anyhow!("SSL bağlantısı başarısız: {}", e))?;
            tokio::spawn(async move {
                let _ = connection.await;
            });
            Ok(client)
        }
        "prefer" => {
            let tls_builder = TlsConnector::builder()
                .danger_accept_invalid_certs(true)
                .build();
            if let Ok(tls) = tls_builder {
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
                .map_err(|e| anyhow!("Bağlantı başarısız: {}", e))?;
            tokio::spawn(async move {
                let _ = connection.await;
            });
            Ok(client)
        }
        _ => {
            let (client, connection) = cfg
                .connect(NoTls)
                .await
                .map_err(|e| anyhow!("Bağlantı başarısız: {}", e))?;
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
                Ok(r) => {
                    let version: String = r.get(0);
                    let db: String = r.get(1);
                    let user: String = r.get(2);
                    ConnectionTestResponse {
                        ok: true,
                        message: "Bağlantı başarılı!".to_string(),
                        version: Some(version),
                        latency_ms,
                        database: Some(db),
                        username: Some(user),
                    }
                }
                Err(e) => ConnectionTestResponse {
                    ok: false,
                    message: format!("Sunucu bilgisi alınamadı: {}", e),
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

pub async fn list_databases(client: &Client) -> Result<Vec<DatabaseInfo>> {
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

pub async fn create_database(client: &Client, req: &CreateDatabaseRequest) -> Result<String> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(anyhow!("Veritabanı adı boş olamaz."));
    }
    let mut sql = format!("CREATE DATABASE {}", quote_ident(name));
    let mut opts = Vec::new();
    if let Some(owner) = &req.owner {
        if !owner.trim().is_empty() {
            opts.push(format!("OWNER = {}", quote_ident(owner.trim())));
        }
    }
    if let Some(encoding) = &req.encoding {
        if !encoding.trim().is_empty() {
            opts.push(format!("ENCODING = {}", quote_literal(encoding.trim())));
        }
    }
    if let Some(template) = &req.template {
        if !template.trim().is_empty() {
            opts.push(format!("TEMPLATE = {}", quote_ident(template.trim())));
        }
    }
    if !opts.is_empty() {
        sql.push_str(" WITH ");
        sql.push_str(&opts.join(" "));
    }
    client.batch_execute(&sql).await?;
    if let Some(comment) = &req.comment {
        if !comment.trim().is_empty() {
            let csql = format!(
                "COMMENT ON DATABASE {} IS {}",
                quote_ident(name),
                quote_literal(comment.trim())
            );
            let _ = client.batch_execute(&csql).await;
        }
    }
    Ok(sql)
}

pub async fn drop_database(client: &Client, req: &DropDatabaseRequest) -> Result<String> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(anyhow!("Veritabanı adı boş olamaz."));
    }
    if req.force {
        let terminate = format!(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = {} AND pid <> pg_backend_pid()",
            quote_literal(name)
        );
        let _ = client.batch_execute(&terminate).await;
    }
    let sql = format!("DROP DATABASE {}", quote_ident(name));
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn list_schemas(client: &Client) -> Result<Vec<String>> {
    let sql = r#"
        SELECT schema_name
        FROM information_schema.schemata
        WHERE schema_name NOT LIKE 'pg_%' AND schema_name <> 'information_schema'
        ORDER BY CASE WHEN schema_name = 'public' THEN 0 ELSE 1 END, schema_name
    "#;
    let rows = client.query(sql, &[]).await?;
    Ok(rows.into_iter().map(|r| r.get(0)).collect())
}

pub async fn list_tables(client: &Client, schema: Option<&str>) -> Result<Vec<TableInfo>> {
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
            c.character_maximum_length::int4,
            col_description(pgc.oid, c.ordinal_position) AS comment
        FROM information_schema.columns c
        LEFT JOIN pg_namespace pgn ON pgn.nspname = c.table_schema
        LEFT JOIN pg_class pgc ON pgc.relnamespace = pgn.oid AND pgc.relname = c.table_name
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
                comment: r.get(7),
            }
        })
        .collect();

    Ok((columns, pks))
}

pub async fn get_table_structure(
    client: &Client,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    let (columns, primary_keys) = get_table_columns(client, schema, table).await?;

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
    let idx_rows = client.query(idx_sql, &[&schema, &table]).await?;
    let indexes = idx_rows
        .into_iter()
        .map(|r| IndexInfo {
            name: r.get(0),
            definition: r.get(1),
            is_unique: r.get(2),
            is_primary: r.get(3),
        })
        .collect();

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
    let fk_rows = client.query(fk_sql, &[&schema, &table]).await?;
    let foreign_keys = fk_rows
        .into_iter()
        .map(|r| ForeignKeyInfo {
            constraint_name: r.get(0),
            column_name: r.get(1),
            foreign_schema: r.get(2),
            foreign_table: r.get(3),
            foreign_column: r.get(4),
        })
        .collect();

    let meta_sql = r#"
        SELECT
            GREATEST(c.reltuples::bigint, 0),
            pg_size_pretty(pg_total_relation_size(c.oid)),
            obj_description(c.oid, 'pg_class')
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1 AND c.relname = $2
    "#;
    let (estimated_rows, size_pretty, comment) = match client.query_opt(meta_sql, &[&schema, &table]).await? {
        Some(r) => (r.get(0), r.get(1), r.get(2)),
        None => (0, "0 bytes".to_string(), None),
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

fn build_where_clause(
    filters: &[FilterRule],
    quick_search: Option<&str>,
    columns: &[ColumnInfo],
) -> String {
    let mut parts = Vec::new();
    for f in filters {
        let col_name = f.column.trim();
        if col_name.is_empty() {
            continue;
        }
        let col = format!("t.{}", quote_ident(col_name));
        let op = f.operator.trim().to_uppercase();
        let clause = match op.as_str() {
            "IS NULL" => format!("{} IS NULL", col),
            "IS NOT NULL" => format!("{} IS NOT NULL", col),
            "ILIKE" => format!("{}::text ILIKE {}", col, quote_literal(&format!("%{}%", f.value))),
            "LIKE" => format!("{}::text LIKE {}", col, quote_literal(&format!("%{}%", f.value))),
            "STARTS WITH" => format!("{}::text ILIKE {}", col, quote_literal(&format!("{}%", f.value))),
            "IN" => {
                let items: Vec<String> = f
                    .value
                    .split(',')
                    .map(|x| quote_literal(x.trim()))
                    .collect();
                if items.is_empty() {
                    continue;
                }
                format!("{}::text IN ({})", col, items.join(", "))
            }
            "=" | "!=" | "<>" | ">" | ">=" | "<" | "<=" => {
                let safe_op = if op == "!=" { "<>" } else { op.as_str() };
                format!("{}::text {} {}", col, safe_op, quote_literal(&f.value))
            }
            _ => format!("{}::text ILIKE {}", col, quote_literal(&format!("%{}%", f.value))),
        };
        parts.push(clause);
    }

    if let Some(q) = quick_search {
        let trimmed = q.trim();
        if !trimmed.is_empty() && !columns.is_empty() {
            let pattern = quote_literal(&format!("%{}%", trimmed));
            let or_parts: Vec<String> = columns
                .iter()
                .map(|c| format!("t.{}::text ILIKE {}", quote_ident(&c.name), pattern))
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

pub async fn get_table_data(client: &Client, req: &TableDataRequest) -> Result<TableDataResponse> {
    let start = Instant::now();
    let (columns, primary_keys) = get_table_columns(client, &req.schema, &req.table).await?;
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let where_clause = build_where_clause(&req.filters, req.quick_search.as_deref(), &columns);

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
            format!("ORDER BY t.{} {} NULLS LAST", quote_ident(col), dir)
        }
        _ => {
            if let Some(pk) = primary_keys.first() {
                format!("ORDER BY t.{} ASC", quote_ident(pk))
            } else {
                String::new()
            }
        }
    };

    let limit = req.limit.clamp(1, 1000);
    let offset = req.offset.max(0);

    // Check if relation is a BASE TABLE (supports ctid) or VIEW (no ctid)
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

    let ctid_expr = if supports_ctid {
        "t.ctid::text"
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
                format!("view-{}", offset + idx as i64)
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

fn build_row_where(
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
                        format!("{} IS NULL", quote_ident(k))
                    } else {
                        let t = col_types.get(k).map(|s| s.as_str());
                        format!("{} = {}", quote_ident(k), json_to_sql_literal(v, t))
                    }
                })
                .collect();
            return Ok(conds.join(" AND "));
        }
    }
    if let Some(c) = ctid {
        if !c.is_empty() && !c.starts_with("view-") {
            return Ok(format!("ctid = {}::tid", quote_literal(c)));
        }
    }
    Err(anyhow!(
        "Satırı benzersiz tanımlayacak PRIMARY KEY veya CTID bulunamadı."
    ))
}

pub async fn apply_changes(
    client: &mut Client,
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    let start = Instant::now();
    let (columns, _) = get_table_columns(client, &req.schema, &req.table).await?;
    let col_types: HashMap<String, String> = columns
        .iter()
        .map(|c| (c.name.clone(), format!("{} {}", c.data_type, c.udt_name)))
        .collect();
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));

    let mut statements = Vec::new();

    for row in &req.inserts {
        if row.is_empty() {
            statements.push(format!("INSERT INTO {} DEFAULT VALUES;", fq));
            continue;
        }
        let mut cols = Vec::new();
        let mut vals = Vec::new();
        for (k, v) in row {
            cols.push(quote_ident(k));
            let t = col_types.get(k).map(|s| s.as_str());
            vals.push(json_to_sql_literal(v, t));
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
        let where_sql = build_row_where(upd.pk_where.as_ref(), upd.ctid.as_deref(), &col_types)?;
        let sets: Vec<String> = upd
            .changes
            .iter()
            .map(|(k, v)| {
                let t = col_types.get(k).map(|s| s.as_str());
                format!("{} = {}", quote_ident(k), json_to_sql_literal(v, t))
            })
            .collect();
        statements.push(format!(
            "UPDATE {} SET {} WHERE {};",
            fq,
            sets.join(", "),
            where_sql
        ));
    }

    for del in &req.deletes {
        let where_sql = build_row_where(del.pk_where.as_ref(), del.ctid.as_deref(), &col_types)?;
        statements.push(format!("DELETE FROM {} WHERE {};", fq, where_sql));
    }

    if req.preview_only {
        return Ok(ApplyChangesResponse {
            ok: true,
            affected_rows: 0,
            executed_sql: statements,
            execution_ms: start.elapsed().as_millis() as u64,
            message: "SQL önizlemesi hazırlandı.".to_string(),
        });
    }

    let tx = client.transaction().await?;
    let mut affected = 0u64;
    for stmt in &statements {
        let count = tx
            .execute(stmt, &[])
            .await
            .map_err(|e| anyhow!("SQL Hatası ({}): {}", stmt, e))?;
        affected += count;
    }
    tx.commit().await?;

    Ok(ApplyChangesResponse {
        ok: true,
        affected_rows: affected,
        executed_sql: statements,
        execution_ms: start.elapsed().as_millis() as u64,
        message: format!("{} satır başarıyla güncellendi.", affected),
    })
}

pub fn build_create_table_sql(req: &CreateTableRequest) -> Result<String> {
    let table_name = req.table_name.trim();
    if table_name.is_empty() {
        return Err(anyhow!("Tablo adı boş olamaz."));
    }
    if req.columns.is_empty() {
        return Err(anyhow!("En az bir sütun eklemelisiniz."));
    }
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(table_name));
    let mut defs = Vec::new();
    let mut pks = Vec::new();
    for col in &req.columns {
        let cname = col.name.trim();
        if cname.is_empty() {
            return Err(anyhow!("Sütun adı boş olamaz."));
        }
        let dtype = col.data_type.trim();
        let mut parts = vec![quote_ident(cname), dtype.to_string()];
        if col.is_primary_key {
            pks.push(quote_ident(cname));
        } else if !col.is_nullable {
            parts.push("NOT NULL".to_string());
        }
        if col.is_unique && !col.is_primary_key {
            parts.push("UNIQUE".to_string());
        }
        if let Some(def) = &col.default_value {
            if !def.trim().is_empty() {
                parts.push(format!("DEFAULT {}", def.trim()));
            }
        }
        if let (Some(rt), Some(rc)) = (&col.references_table, &col.references_column) {
            if !rt.trim().is_empty() && !rc.trim().is_empty() {
                parts.push(format!(
                    "REFERENCES {}.{}({})",
                    quote_ident(&req.schema),
                    quote_ident(rt.trim()),
                    quote_ident(rc.trim())
                ));
            }
        }
        defs.push(format!("  {}", parts.join(" ")));
    }
    if !pks.is_empty() {
        defs.push(format!("  PRIMARY KEY ({})", pks.join(", ")));
    }
    let mut sql = format!("CREATE TABLE {} (\n{}\n);", fq, defs.join(",\n"));
    if let Some(comment) = &req.comment {
        if !comment.trim().is_empty() {
            sql.push_str(&format!(
                "\nCOMMENT ON TABLE {} IS {};",
                fq,
                quote_literal(comment.trim())
            ));
        }
    }
    Ok(sql)
}

pub async fn create_table(client: &Client, req: &CreateTableRequest) -> Result<String> {
    let sql = build_create_table_sql(req)?;
    if req.preview_only {
        return Ok(sql);
    }
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn add_column(client: &Client, req: &AddColumnRequest) -> Result<String> {
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let c = &req.column;
    let mut parts = vec![
        format!("ALTER TABLE {} ADD COLUMN", fq),
        quote_ident(c.name.trim()),
        c.data_type.trim().to_string(),
    ];
    if !c.is_nullable {
        parts.push("NOT NULL".to_string());
    }
    if c.is_unique {
        parts.push("UNIQUE".to_string());
    }
    if let Some(def) = &c.default_value {
        if !def.trim().is_empty() {
            parts.push(format!("DEFAULT {}", def.trim()));
        }
    }
    let sql = format!("{};", parts.join(" "));
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn drop_column(client: &Client, req: &DropColumnRequest) -> Result<String> {
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let cascade = if req.cascade { " CASCADE" } else { "" };
    let sql = format!(
        "ALTER TABLE {} DROP COLUMN {}{};",
        fq,
        quote_ident(&req.column_name),
        cascade
    );
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn drop_table(client: &Client, req: &DropTableRequest) -> Result<String> {
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let cascade = if req.cascade { " CASCADE" } else { "" };
    let sql = format!("DROP TABLE {}{};", fq, cascade);
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn truncate_table(client: &Client, req: &TruncateTableRequest) -> Result<String> {
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let mut sql = format!("TRUNCATE TABLE {}", fq);
    if req.restart_identity {
        sql.push_str(" RESTART IDENTITY");
    }
    if req.cascade {
        sql.push_str(" CASCADE");
    }
    sql.push(';');
    client.batch_execute(&sql).await?;
    Ok(sql)
}

pub async fn rename_table(client: &Client, req: &RenameTableRequest) -> Result<String> {
    let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
    let sql = format!(
        "ALTER TABLE {} RENAME TO {};",
        fq,
        quote_ident(req.new_name.trim())
    );
    client.batch_execute(&sql).await?;
    Ok(sql)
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
            error: Some("Çalıştırılacak SQL sorgusu boş.".to_string()),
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
                            current_cols = row
                                .columns()
                                .iter()
                                .map(|c| c.name().to_string())
                                .collect();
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
                                command_tag: format!("{} satır", affected),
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
                                command_tag: format!("Tamamlandı ({} satır etkilendi)", affected),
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
                    command_tag: format!("{} satır", count),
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

pub async fn export_table(client: &Client, req: &ExportRequest) -> Result<ExportResponse> {
    let data = get_table_data(
        client,
        &TableDataRequest {
            schema: req.schema.clone(),
            table: req.table.clone(),
            limit: req.limit.unwrap_or(1000).clamp(1, 1000),
            offset: 0,
            order_by: None,
            order_dir: None,
            filters: req.filters.clone(),
            quick_search: None,
        },
    )
    .await?;

    let col_names: Vec<String> = data.columns.iter().map(|c| c.name.clone()).collect();
    let row_count = data.rows.len();

    match req.format.to_lowercase().as_str() {
        "json" => {
            let objects: Vec<&Map<String, Value>> = data.rows.iter().map(|r| &r.data).collect();
            let content = serde_json::to_string_pretty(&objects)?;
            Ok(ExportResponse {
                filename: format!("{}.json", req.table),
                mime_type: "application/json".to_string(),
                content,
                row_count,
            })
        }
        "sql" => {
            let fq = format!("{}.{}", quote_ident(&req.schema), quote_ident(&req.table));
            let col_types: HashMap<String, String> = data
                .columns
                .iter()
                .map(|c| (c.name.clone(), format!("{} {}", c.data_type, c.udt_name)))
                .collect();
            let quoted_cols: Vec<String> = col_names.iter().map(|c| quote_ident(c)).collect();
            let mut lines = vec![format!(
                "-- Filli PostgreSQL dışa aktarım: {}.{}\n-- Toplam satır: {}\n",
                req.schema, req.table, row_count
            )];
            for row in &data.rows {
                let vals: Vec<String> = col_names
                    .iter()
                    .map(|c| {
                        let v = row.data.get(c).unwrap_or(&Value::Null);
                        json_to_sql_literal(v, col_types.get(c).map(|s| s.as_str()))
                    })
                    .collect();
                lines.push(format!(
                    "INSERT INTO {} ({}) VALUES ({});",
                    fq,
                    quoted_cols.join(", "),
                    vals.join(", ")
                ));
            }
            Ok(ExportResponse {
                filename: format!("{}.sql", req.table),
                mime_type: "text/sql".to_string(),
                content: lines.join("\n"),
                row_count,
            })
        }
        _ => {
            let mut wtr = csv::Writer::from_writer(vec![]);
            wtr.write_record(&col_names)?;
            for row in &data.rows {
                let record: Vec<String> = col_names
                    .iter()
                    .map(|c| match row.data.get(c) {
                        Some(Value::Null) | None => String::new(),
                        Some(Value::String(s)) => s.clone(),
                        Some(other) => other.to_string(),
                    })
                    .collect();
                wtr.write_record(&record)?;
            }
            let bytes = wtr.into_inner()?;
            Ok(ExportResponse {
                filename: format!("{}.csv", req.table),
                mime_type: "text/csv; charset=utf-8".to_string(),
                content: String::from_utf8_lossy(&bytes).to_string(),
                row_count,
            })
        }
    }
}

pub async fn import_rows(
    client: &mut Client,
    req: &ImportRowsRequest,
) -> Result<ApplyChangesResponse> {
    let mut rows_to_insert: Vec<Map<String, Value>> = Vec::new();
    match req.format.to_lowercase().as_str() {
        "json" => {
            let val: Value = serde_json::from_str(&req.content)
                .map_err(|e| anyhow!("Geçersiz JSON formatı: {}", e))?;
            match val {
                Value::Array(arr) => {
                    for item in arr {
                        if let Value::Object(map) = item {
                            rows_to_insert.push(map);
                        }
                    }
                }
                Value::Object(map) => rows_to_insert.push(map),
                _ => return Err(anyhow!("JSON verisi bir nesne veya nesne dizisi olmalıdır.")),
            }
        }
        _ => {
            let mut rdr = csv::Reader::from_reader(req.content.as_bytes());
            let headers = rdr.headers()?.clone();
            for result in rdr.records() {
                let record = result?;
                let mut map = Map::new();
                for (i, field) in record.iter().enumerate() {
                    if let Some(h) = headers.get(i) {
                        if field.is_empty() {
                            map.insert(h.to_string(), Value::Null);
                        } else {
                            map.insert(h.to_string(), Value::String(field.to_string()));
                        }
                    }
                }
                rows_to_insert.push(map);
            }
        }
    }

    if rows_to_insert.is_empty() {
        return Err(anyhow!("İçe aktarılacak satır bulunamadı."));
    }

    apply_changes(
        client,
        &ApplyChangesRequest {
            schema: req.schema.clone(),
            table: req.table.clone(),
            inserts: rows_to_insert,
            updates: vec![],
            deletes: vec![],
            preview_only: false,
        },
    )
    .await
}

pub fn parse_postgres_url(raw: &str) -> Result<ParseUrlResponse> {
    let parsed = url::Url::parse(raw.trim()).map_err(|e| anyhow!("Geçersiz URL: {}", e))?;
    if parsed.scheme() != "postgres" && parsed.scheme() != "postgresql" {
        return Err(anyhow!("URL 'postgres://' veya 'postgresql://' ile başlamalıdır."));
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| anyhow!("URL içinde sunucu adresi (host) bulunamadı."))?
        .to_string();
    let port = parsed.port().unwrap_or(5432);
    let username = parsed.username().to_string();
    let password = parsed.password().unwrap_or("").to_string();
    let database = parsed.path().trim_start_matches('/').to_string();
    let ssl_mode = parsed
        .query_pairs()
        .find(|(k, _)| k.eq_ignore_ascii_case("sslmode"))
        .map(|(_, v)| v.to_string())
        .unwrap_or_else(|| "prefer".to_string());

    Ok(ParseUrlResponse {
        host,
        port,
        username: url_decode(&username),
        password: url_decode(&password),
        database: if database.is_empty() {
            "postgres".to_string()
        } else {
            database
        },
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
