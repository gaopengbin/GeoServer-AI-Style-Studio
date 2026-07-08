mod ai;
mod audit;
mod credential;
mod error;
mod geoserver;
mod system;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_http::init())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      geoserver::geoserver_probe,
      geoserver::geoserver_request,
      geoserver::geoserver_request_binary,
      geoserver::geoserver_upload_resource,
      geoserver::geoserver_rename_resource,
      credential::credential_save,
      credential::credential_load,
      credential::credential_delete,
      ai::ai_complete,
      ai::ai_list_models,
      audit::publish_audit_list,
      audit::publish_audit_append,
      audit::publish_audit_import,
      system::system_snapshot,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
