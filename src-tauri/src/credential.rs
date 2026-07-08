use keyring::Entry;
use serde::{Deserialize, Serialize};

use crate::error::AppResult;

const SERVICE: &str = "com.gisai.studio";

#[derive(Debug, Deserialize)]
pub struct CredentialKey {
    pub kind: String,
    pub id: String,
}

#[derive(Debug, Deserialize)]
pub struct SaveCredentialArgs {
    pub key: CredentialKey,
    pub secret: String,
}

#[derive(Debug, Serialize)]
pub struct CredentialResult {
    pub key: String,
    pub ok: bool,
}

fn account_for(key: &CredentialKey) -> String {
    format!("{}::{}", key.kind, key.id)
}

#[tauri::command]
pub fn credential_save(args: SaveCredentialArgs) -> AppResult<CredentialResult> {
    let account = account_for(&args.key);
    let entry = Entry::new(SERVICE, &account)?;
    entry.set_password(&args.secret)?;
    Ok(CredentialResult { key: account, ok: true })
}

#[tauri::command]
pub fn credential_load(key: CredentialKey) -> AppResult<Option<String>> {
    let account = account_for(&key);
    let entry = Entry::new(SERVICE, &account)?;
    match entry.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

#[tauri::command]
pub fn credential_delete(key: CredentialKey) -> AppResult<CredentialResult> {
    let account = account_for(&key);
    let entry = Entry::new(SERVICE, &account)?;
    match entry.delete_credential() {
        Ok(_) => Ok(CredentialResult { key: account, ok: true }),
        Err(keyring::Error::NoEntry) => Ok(CredentialResult { key: account, ok: false }),
        Err(e) => Err(e.into()),
    }
}
