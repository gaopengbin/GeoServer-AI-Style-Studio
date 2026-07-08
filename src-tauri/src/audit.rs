use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishAuditRecord {
    pub id: String,
    pub time: String,
    pub layer: String,
    pub action: String,
    pub old_style: String,
    pub new_style: String,
    pub operator: String,
    pub env: String,
    pub status: String,
}

fn db_path(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join("publish-audit.sqlite3"))
}

fn open_db(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS publish_audit_records (
            id TEXT PRIMARY KEY,
            time TEXT NOT NULL,
            layer TEXT NOT NULL,
            action TEXT NOT NULL,
            old_style TEXT NOT NULL,
            new_style TEXT NOT NULL,
            operator TEXT NOT NULL,
            env TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_publish_audit_time ON publish_audit_records(time DESC);
        "#,
    )?;
    Ok(conn)
}

fn upsert_record(conn: &Connection, record: &PublishAuditRecord) -> AppResult<()> {
    conn.execute(
        r#"
        INSERT INTO publish_audit_records (
            id, time, layer, action, old_style, new_style, operator, env, status, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
            time = excluded.time,
            layer = excluded.layer,
            action = excluded.action,
            old_style = excluded.old_style,
            new_style = excluded.new_style,
            operator = excluded.operator,
            env = excluded.env,
            status = excluded.status,
            updated_at = CURRENT_TIMESTAMP
        "#,
        params![
            record.id,
            record.time,
            record.layer,
            record.action,
            record.old_style,
            record.new_style,
            record.operator,
            record.env,
            record.status,
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub async fn publish_audit_list(
    app: AppHandle,
    limit: Option<u32>,
) -> AppResult<Vec<PublishAuditRecord>> {
    let path = db_path(&app)?;
    tokio::task::spawn_blocking(move || -> AppResult<Vec<PublishAuditRecord>> {
        let conn = open_db(&path)?;
        let limit = i64::from(limit.unwrap_or(1000).clamp(1, 5000));
        let mut stmt = conn.prepare(
            r#"
            SELECT id, time, layer, action, old_style, new_style, operator, env, status
            FROM publish_audit_records
            ORDER BY time DESC, created_at DESC
            LIMIT ?1
            "#,
        )?;
        let rows = stmt.query_map([limit], |row| {
            Ok(PublishAuditRecord {
                id: row.get(0)?,
                time: row.get(1)?,
                layer: row.get(2)?,
                action: row.get(3)?,
                old_style: row.get(4)?,
                new_style: row.get(5)?,
                operator: row.get(6)?,
                env: row.get(7)?,
                status: row.get(8)?,
            })
        })?;
        let mut records = Vec::new();
        for row in rows {
            records.push(row?);
        }
        Ok(records)
    })
    .await?
}

#[tauri::command]
pub async fn publish_audit_append(
    app: AppHandle,
    record: PublishAuditRecord,
) -> AppResult<PublishAuditRecord> {
    let path = db_path(&app)?;
    let out = record.clone();
    tokio::task::spawn_blocking(move || -> AppResult<()> {
        let conn = open_db(&path)?;
        upsert_record(&conn, &record)
    })
    .await??;
    Ok(out)
}

#[tauri::command]
pub async fn publish_audit_import(
    app: AppHandle,
    records: Vec<PublishAuditRecord>,
) -> AppResult<usize> {
    let path = db_path(&app)?;
    tokio::task::spawn_blocking(move || -> AppResult<usize> {
        let mut conn = open_db(&path)?;
        let tx = conn.transaction()?;
        let mut count = 0usize;
        for record in records.iter() {
            upsert_record(&tx, record)?;
            count += 1;
        }
        tx.commit()?;
        Ok(count)
    })
    .await?
}
