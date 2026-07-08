use std::time::Duration;

use serde::Serialize;
use sysinfo::{Disks, System};

use crate::error::{AppError, AppResult};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshot {
    pub cpu_percent: f32,
    pub memory_percent: f32,
    pub disk_percent: f32,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub disk_used_bytes: u64,
    pub disk_total_bytes: u64,
}

fn percent(used: u64, total: u64) -> f32 {
    if total == 0 {
        0.0
    } else {
        ((used as f64 / total as f64) * 100.0).clamp(0.0, 100.0) as f32
    }
}

fn collect_system_snapshot() -> SystemSnapshot {
    let mut sys = System::new_all();
    sys.refresh_all();
    // sysinfo 的 CPU 使用率需要两次采样之间有时间间隔，短暂等待后刷新一次。
    std::thread::sleep(Duration::from_millis(180));
    sys.refresh_cpu();
    sys.refresh_memory();

    let cpu_percent = sys.global_cpu_info().cpu_usage().clamp(0.0, 100.0);
    let memory_total_bytes = sys.total_memory().saturating_mul(1024);
    let memory_used_bytes = sys.used_memory().saturating_mul(1024);

    let disks = Disks::new_with_refreshed_list();
    let disk_total_bytes = disks.iter().map(|d| d.total_space()).sum::<u64>();
    let disk_free_bytes = disks.iter().map(|d| d.available_space()).sum::<u64>();
    let disk_used_bytes = disk_total_bytes.saturating_sub(disk_free_bytes);

    SystemSnapshot {
        cpu_percent,
        memory_percent: percent(memory_used_bytes, memory_total_bytes),
        disk_percent: percent(disk_used_bytes, disk_total_bytes),
        memory_used_bytes,
        memory_total_bytes,
        disk_used_bytes,
        disk_total_bytes,
    }
}

#[tauri::command]
pub async fn system_snapshot() -> AppResult<SystemSnapshot> {
    tauri::async_runtime::spawn_blocking(collect_system_snapshot)
        .await
        .map_err(|e| AppError::InvalidArg(format!("system snapshot task failed: {e}")))
}
