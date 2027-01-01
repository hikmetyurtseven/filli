pub mod clickhouse_driver;
pub mod common;
pub mod mssql_driver;
pub mod mysql_driver;
pub mod postgres_driver;
pub mod sqlite_driver;

use crate::models::*;
use anyhow::{anyhow, Result};
use common::*;
use serde_json::{Map, Value};
use std::collections::HashMap;

pub enum ActiveDbDriver {
    Postgres {
        client: tokio_postgres::Client,
        engine: SqlEngine,
    },
    Mysql {
        pool: mysql_async::Pool,
        engine: SqlEngine,
        database: String,
    },
    Sqlite {
        file_path: String,
    },
    Mssql {
        params: ConnectionTestRequest,
    },
    Clickhouse {
        params: ConnectionTestRequest,
    },
}

pub struct ConnectedDatabase {
    pub driver: ActiveDbDriver,
    pub database: String,
    pub file_path: Option<String>,
    pub version: Option<String>,
    pub server_encoding: Option<String>,
    pub current_user: Option<String>,
}

impl ActiveDbDriver {
    pub fn engine(&self) -> SqlEngine {
        match self {
            Self::Postgres { engine, .. } => *engine,
            Self::Mysql { engine, .. } => *engine,
            Self::Sqlite { .. } => SqlEngine::Sqlite,
            Self::Mssql { .. } => SqlEngine::Mssql,
            Self::Clickhouse { .. } => SqlEngine::Clickhouse,
        }
    }
}

pub async fn test_connection(req: &ConnectionTestRequest) -> ConnectionTestResponse {
    match req.engine {
        SqlEngine::Postgres | SqlEngine::Cockroachdb => postgres_driver::test_connection(req).await,
        SqlEngine::Mysql | SqlEngine::Mariadb => mysql_driver::test_connection(req).await,
        SqlEngine::Sqlite => sqlite_driver::test_connection(req),
        SqlEngine::Mssql => mssql_driver::test_connection(req).await,
        SqlEngine::Clickhouse => clickhouse_driver::test_connection(req).await,
    }
}

pub async fn open_connection(req: &ConnectionTestRequest) -> Result<ConnectedDatabase> {
    match req.engine {
        SqlEngine::Postgres | SqlEngine::Cockroachdb => {
            let client = postgres_driver::connect_client(req).await?;
            let meta = client
                .query_one("SELECT version(), current_database(), current_user", &[])
                .await;
            let (version, db, current_user) = match meta {
                Ok(r) => (
                    Some(r.get::<_, String>(0)),
                    r.get::<_, String>(1),
                    Some(r.get::<_, String>(2)),
                ),
                Err(_) => (
                    None,
                    req.database.clone(),
                    Some(req.username.clone()),
                ),
            };
            Ok(ConnectedDatabase {
                driver: ActiveDbDriver::Postgres {
                    client,
                    engine: req.engine,
                },
                database: db,
                file_path: None,
                version,
                server_encoding: Some("UTF8".to_string()),
                current_user,
            })
        }
        SqlEngine::Mysql | SqlEngine::Mariadb => {
            use mysql_async::prelude::*;
            let (pool, mut conn) = mysql_driver::connect_pool(req).await?;
            let row: Option<(String, Option<String>, String)> = conn
                .query_first("SELECT VERSION(), DATABASE(), CURRENT_USER()")
                .await
                .unwrap_or(None);
            drop(conn);
            let (version, db, current_user) = match row {
                Some((v, d, u)) => (
                    Some(v),
                    d.unwrap_or_else(|| req.database.clone()),
                    Some(u),
                ),
                None => (None, req.database.clone(), Some(req.username.clone())),
            };
            Ok(ConnectedDatabase {
                driver: ActiveDbDriver::Mysql {
                    pool,
                    engine: req.engine,
                    database: db.clone(),
                },
                database: db,
                file_path: None,
                version,
                server_encoding: Some("utf8mb4".to_string()),
                current_user,
            })
        }
        SqlEngine::Sqlite => {
            let resolved = sqlite_driver::resolve_sqlite_path(req.file_path.as_deref(), &req.database);
            let check = sqlite_driver::test_connection(&ConnectionTestRequest {
                file_path: Some(resolved.clone()),
                ..req.clone()
            });
            if !check.ok {
                return Err(anyhow!(check.message));
            }
            let disp_db = std::path::Path::new(&resolved)
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| resolved.clone());
            Ok(ConnectedDatabase {
                driver: ActiveDbDriver::Sqlite {
                    file_path: resolved.clone(),
                },
                database: disp_db,
                file_path: Some(resolved),
                version: check.version,
                server_encoding: Some("UTF-8".to_string()),
                current_user: Some("local".to_string()),
            })
        }
        SqlEngine::Mssql => {
            let check = mssql_driver::test_connection(req).await;
            if !check.ok {
                return Err(anyhow!(check.message));
            }
            let db = check
                .database
                .unwrap_or_else(|| if req.database.is_empty() { "master".to_string() } else { req.database.clone() });
            let mut params = req.clone();
            params.database = db.clone();
            Ok(ConnectedDatabase {
                driver: ActiveDbDriver::Mssql { params },
                database: db,
                file_path: None,
                version: check.version,
                server_encoding: Some("UTF-16".to_string()),
                current_user: check.username,
            })
        }
        SqlEngine::Clickhouse => {
            let check = clickhouse_driver::test_connection(req).await;
            if !check.ok {
                return Err(anyhow!(check.message));
            }
            let db = check
                .database
                .unwrap_or_else(|| if req.database.is_empty() { "default".to_string() } else { req.database.clone() });
            let mut params = req.clone();
            params.database = db.clone();
            Ok(ConnectedDatabase {
                driver: ActiveDbDriver::Clickhouse { params },
                database: db,
                file_path: None,
                version: check.version,
                server_encoding: Some("UTF-8".to_string()),
                current_user: check.username,
            })
        }
    }
}

pub async fn list_databases(drv: &ActiveDbDriver) -> Result<Vec<DatabaseInfo>> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::list_databases(client, *engine).await
        }
        ActiveDbDriver::Mysql { pool, .. } => mysql_driver::list_databases(pool).await,
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::list_databases(file_path),
        ActiveDbDriver::Mssql { params } => mssql_driver::list_databases(params).await,
        ActiveDbDriver::Clickhouse { params } => clickhouse_driver::list_databases(params).await,
    }
}

pub async fn create_database(drv: &ActiveDbDriver, req: &CreateDatabaseRequest) -> Result<String> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::create_database(client, *engine, req).await
        }
        ActiveDbDriver::Mysql { pool, engine, .. } => {
            mysql_driver::create_database(pool, *engine, req).await
        }
        ActiveDbDriver::Sqlite { .. } => sqlite_driver::create_database(req),
        ActiveDbDriver::Mssql { params } => mssql_driver::create_database(params, req).await,
        ActiveDbDriver::Clickhouse { params } => clickhouse_driver::create_database(params, req).await,
    }
}

pub async fn rename_database(drv: &ActiveDbDriver, req: &RenameDatabaseRequest) -> Result<String> {
    let old_name = req.old_name.trim();
    let new_name = req.new_name.trim();
    if old_name.is_empty() || new_name.is_empty() {
        return Err(anyhow!(
            "{}",
            tr!(
                "Eski ve yeni veritabanı adı boş olamaz.",
                "Old and new database names cannot be empty."
            )
        ));
    }
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::rename_database(client, *engine, old_name, new_name).await
        }
        ActiveDbDriver::Mysql { pool, engine, .. } => {
            mysql_driver::rename_database(pool, *engine, old_name, new_name).await
        }
        ActiveDbDriver::Sqlite { .. } => sqlite_driver::rename_database(old_name, new_name),
        ActiveDbDriver::Mssql { params } => {
            mssql_driver::rename_database(params, old_name, new_name).await
        }
        ActiveDbDriver::Clickhouse { params } => {
            clickhouse_driver::rename_database(params, old_name, new_name).await
        }
    }
}

pub async fn drop_database(drv: &ActiveDbDriver, req: &DropDatabaseRequest) -> Result<String> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::drop_database(client, *engine, req).await
        }
        ActiveDbDriver::Mysql { pool, engine, .. } => {
            mysql_driver::drop_database(pool, *engine, req).await
        }
        ActiveDbDriver::Sqlite { .. } => sqlite_driver::drop_database(req),
        ActiveDbDriver::Mssql { params } => mssql_driver::drop_database(params, req).await,
        ActiveDbDriver::Clickhouse { params } => clickhouse_driver::drop_database(params, req).await,
    }
}

pub async fn list_schemas(drv: &ActiveDbDriver) -> Result<Vec<String>> {
    match drv {
        ActiveDbDriver::Postgres { client, .. } => postgres_driver::list_schemas(client).await,
        ActiveDbDriver::Mysql { pool, database, .. } => {
            mysql_driver::list_schemas(pool, database).await
        }
        ActiveDbDriver::Sqlite { .. } => Ok(vec!["main".to_string()]),
        ActiveDbDriver::Mssql { params } => mssql_driver::list_schemas(params).await,
        ActiveDbDriver::Clickhouse { params } => Ok(vec![params.database.clone()]),
    }
}

pub async fn list_tables(drv: &ActiveDbDriver, schema: Option<&str>) -> Result<Vec<TableInfo>> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::list_tables(client, *engine, schema).await
        }
        ActiveDbDriver::Mysql { pool, database, .. } => {
            mysql_driver::list_tables(pool, database, schema).await
        }
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::list_tables(file_path),
        ActiveDbDriver::Mssql { params } => mssql_driver::list_tables(params, schema).await,
        ActiveDbDriver::Clickhouse { params } => {
            clickhouse_driver::list_tables(params, &params.database).await
        }
    }
}

pub async fn get_table_structure(
    drv: &ActiveDbDriver,
    schema: &str,
    table: &str,
) -> Result<TableStructureResponse> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::get_table_structure(client, *engine, schema, table).await
        }
        ActiveDbDriver::Mysql { pool, database, .. } => {
            mysql_driver::get_table_structure(pool, database, schema, table).await
        }
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::get_table_structure(file_path, table),
        ActiveDbDriver::Mssql { params } => {
            mssql_driver::get_table_structure(params, schema, table).await
        }
        ActiveDbDriver::Clickhouse { params } => {
            clickhouse_driver::get_table_structure(params, &params.database, schema, table).await
        }
    }
}

pub async fn get_table_data(
    drv: &ActiveDbDriver,
    req: &TableDataRequest,
) -> Result<TableDataResponse> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::get_table_data(client, *engine, req).await
        }
        ActiveDbDriver::Mysql {
            pool,
            engine,
            database,
        } => mysql_driver::get_table_data(pool, *engine, database, req).await,
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::get_table_data(file_path, req),
        ActiveDbDriver::Mssql { params } => mssql_driver::get_table_data(params, req).await,
        ActiveDbDriver::Clickhouse { params } => {
            clickhouse_driver::get_table_data(params, &params.database, req).await
        }
    }
}

pub async fn apply_changes(
    drv: &mut ActiveDbDriver,
    req: &ApplyChangesRequest,
) -> Result<ApplyChangesResponse> {
    match drv {
        ActiveDbDriver::Postgres { client, engine } => {
            postgres_driver::apply_changes(client, *engine, req).await
        }
        ActiveDbDriver::Mysql {
            pool,
            engine,
            database,
        } => mysql_driver::apply_changes(pool, *engine, database, req).await,
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::apply_changes(file_path, req),
        ActiveDbDriver::Mssql { params } => mssql_driver::apply_changes(params, req).await,
        ActiveDbDriver::Clickhouse { params } => {
            clickhouse_driver::apply_changes(params, &params.database, req).await
        }
    }
}

async fn run_ddl(drv: &ActiveDbDriver, sql: &str) -> Result<String> {
    match drv {
        ActiveDbDriver::Postgres { client, .. } => {
            postgres_driver::execute_batch_ddl(client, sql).await
        }
        ActiveDbDriver::Mysql { pool, .. } => mysql_driver::execute_ddl(pool, sql).await,
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::execute_ddl(file_path, sql),
        ActiveDbDriver::Mssql { params } => mssql_driver::execute_ddl(params, sql).await,
        ActiveDbDriver::Clickhouse { params } => clickhouse_driver::execute_ddl(params, sql).await,
    }
}

pub async fn create_table(drv: &ActiveDbDriver, req: &CreateTableRequest) -> Result<String> {
    let sql = build_create_table_sql(drv.engine(), req)?;
    if req.preview_only {
        return Ok(sql);
    }
    run_ddl(drv, &sql).await
}

pub async fn duplicate_table(drv: &ActiveDbDriver, req: &DuplicateTableRequest) -> Result<String> {
    let engine = drv.engine();
    let src = qualify_table(engine, &req.schema, &req.table);
    let dst = qualify_table(engine, &req.schema, req.new_name.trim());
    let sql = match engine {
        SqlEngine::Mssql => {
            if req.include_data {
                format!("SELECT * INTO {} FROM {};", dst, src)
            } else {
                format!("SELECT TOP 0 * INTO {} FROM {};", dst, src)
            }
        }
        SqlEngine::Mysql | SqlEngine::Mariadb => {
            if req.include_data {
                format!("CREATE TABLE {} LIKE {}; INSERT INTO {} SELECT * FROM {};", dst, src, dst, src)
            } else {
                format!("CREATE TABLE {} LIKE {};", dst, src)
            }
        }
        SqlEngine::Clickhouse => {
            if req.include_data {
                format!("CREATE TABLE {} AS {}; INSERT INTO {} SELECT * FROM {};", dst, src, dst, src)
            } else {
                format!("CREATE TABLE {} AS {};", dst, src)
            }
        }
        _ => {
            if req.include_data {
                format!("CREATE TABLE {} AS SELECT * FROM {};", dst, src)
            } else {
                format!("CREATE TABLE {} AS SELECT * FROM {} WHERE 1=0;", dst, src)
            }
        }
    };
    run_ddl(drv, &sql).await
}

pub async fn add_column(drv: &ActiveDbDriver, req: &AddColumnRequest) -> Result<String> {
    let engine = drv.engine();
    let fq = qualify_table(engine, &req.schema, &req.table);
    let c = &req.column;
    let add_kw = if engine == SqlEngine::Mssql {
        "ADD"
    } else {
        "ADD COLUMN"
    };
    let mut parts = vec![
        format!("ALTER TABLE {} {}", fq, add_kw),
        quote_ident(engine, c.name.trim()),
        c.data_type.trim().to_string(),
    ];
    if !c.is_nullable {
        parts.push("NOT NULL".to_string());
    }
    if c.is_unique && engine != SqlEngine::Clickhouse {
        parts.push("UNIQUE".to_string());
    }
    if let Some(def) = &c.default_value {
        if !def.trim().is_empty() {
            parts.push(format!("DEFAULT {}", def.trim()));
        }
    }
    let sql = format!("{};", parts.join(" "));
    run_ddl(drv, &sql).await
}

pub async fn drop_column(drv: &ActiveDbDriver, req: &DropColumnRequest) -> Result<String> {
    let engine = drv.engine();
    let fq = qualify_table(engine, &req.schema, &req.table);
    let cascade = if req.cascade && matches!(engine, SqlEngine::Postgres | SqlEngine::Cockroachdb) {
        " CASCADE"
    } else {
        ""
    };
    let sql = format!(
        "ALTER TABLE {} DROP COLUMN {}{};",
        fq,
        quote_ident(engine, &req.column_name),
        cascade
    );
    run_ddl(drv, &sql).await
}

pub async fn drop_table(drv: &ActiveDbDriver, req: &DropTableRequest) -> Result<String> {
    let engine = drv.engine();
    let fq = qualify_table(engine, &req.schema, &req.table);
    let cascade = if req.cascade && matches!(engine, SqlEngine::Postgres | SqlEngine::Cockroachdb) {
        " CASCADE"
    } else {
        ""
    };
    let sql = format!("DROP TABLE {}{};", fq, cascade);
    run_ddl(drv, &sql).await
}

pub async fn truncate_table(drv: &ActiveDbDriver, req: &TruncateTableRequest) -> Result<String> {
    let engine = drv.engine();
    let fq = qualify_table(engine, &req.schema, &req.table);
    let sql = match engine {
        SqlEngine::Sqlite => {
            if req.restart_identity {
                format!(
                    "DELETE FROM {}; DELETE FROM sqlite_sequence WHERE name = {};",
                    fq,
                    quote_literal(&req.table)
                )
            } else {
                format!("DELETE FROM {};", fq)
            }
        }
        SqlEngine::Postgres => {
            let mut s = format!("TRUNCATE TABLE {}", fq);
            if req.restart_identity {
                s.push_str(" RESTART IDENTITY");
            }
            if req.cascade {
                s.push_str(" CASCADE");
            }
            s.push(';');
            s
        }
        _ => format!("TRUNCATE TABLE {};", fq),
    };
    run_ddl(drv, &sql).await
}

pub async fn rename_table(drv: &ActiveDbDriver, req: &RenameTableRequest) -> Result<String> {
    let engine = drv.engine();
    let fq = qualify_table(engine, &req.schema, &req.table);
    let new_trim = req.new_name.trim();
    let sql = match engine {
        SqlEngine::Mssql => {
            let sc = if req.schema.trim().is_empty() { "dbo" } else { req.schema.trim() };
            format!(
                "EXEC sp_rename N'{}.{}', N'{}';",
                sc.replace('\'', "''"),
                req.table.replace('\'', "''"),
                new_trim.replace('\'', "''")
            )
        }
        SqlEngine::Mysql | SqlEngine::Mariadb | SqlEngine::Clickhouse => format!(
            "RENAME TABLE {} TO {};",
            fq,
            qualify_table(engine, &req.schema, new_trim)
        ),
        _ => format!("ALTER TABLE {} RENAME TO {};", fq, quote_ident(engine, new_trim)),
    };
    run_ddl(drv, &sql).await
}

pub async fn execute_sql(drv: &ActiveDbDriver, req: &SqlExecuteRequest) -> SqlExecuteResponse {
    match drv {
        ActiveDbDriver::Postgres { client, .. } => postgres_driver::execute_sql(client, req).await,
        ActiveDbDriver::Mysql { pool, .. } => mysql_driver::execute_sql(pool, req).await,
        ActiveDbDriver::Sqlite { file_path } => sqlite_driver::execute_sql(file_path, req),
        ActiveDbDriver::Mssql { params } => mssql_driver::execute_sql(params, req).await,
        ActiveDbDriver::Clickhouse { params } => clickhouse_driver::execute_sql(params, req).await,
    }
}

pub async fn export_table(drv: &ActiveDbDriver, req: &ExportRequest) -> Result<ExportResponse> {
    let engine = drv.engine();
    let data = get_table_data(
        drv,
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
            let fq = qualify_table(engine, &data.schema, &req.table);
            let col_types: HashMap<String, String> = data
                .columns
                .iter()
                .map(|c| (c.name.clone(), format!("{} {}", c.data_type, c.udt_name)))
                .collect();
            let quoted_cols: Vec<String> = col_names.iter().map(|c| quote_ident(engine, c)).collect();
            let mut lines = vec![tr!(
                "-- Filli ({}) dışa aktarım: {}.{}\n-- Toplam satır: {}\n",
                "-- Filli ({}) export: {}.{}\n-- Total rows: {}\n",
                engine.as_str(),
                data.schema,
                req.table,
                row_count
            )];
            for row in &data.rows {
                let vals: Vec<String> = col_names
                    .iter()
                    .map(|c| {
                        let v = row.data.get(c).unwrap_or(&Value::Null);
                        json_to_sql_literal(engine, v, col_types.get(c).map(|s| s.as_str()))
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
    drv: &mut ActiveDbDriver,
    req: &ImportRowsRequest,
) -> Result<ApplyChangesResponse> {
    let mut rows_to_insert: Vec<Map<String, Value>> = Vec::new();
    match req.format.to_lowercase().as_str() {
        "json" => {
            let val: Value = serde_json::from_str(&req.content)
                .map_err(|e| anyhow!("{}", tr!("Geçersiz JSON formatı: {}", "Invalid JSON format: {}", e)))?;
            match val {
                Value::Array(arr) => {
                    for item in arr {
                        if let Value::Object(map) = item {
                            rows_to_insert.push(map);
                        }
                    }
                }
                Value::Object(map) => rows_to_insert.push(map),
                _ => return Err(anyhow!(
                    "{}",
                    tr!(
                        "JSON verisi bir nesne veya nesne dizisi olmalıdır.",
                        "JSON data must be an object or an array of objects."
                    )
                )),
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
        return Err(anyhow!(
            "{}",
            tr!(
                "İçe aktarılacak satır bulunamadı.",
                "No rows found to import."
            )
        ));
    }

    apply_changes(
        drv,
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
