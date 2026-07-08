import { isTauri, safeInvoke } from "@/services/tauri";

export interface SystemSnapshot {
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
}

const emptySnapshot: SystemSnapshot = {
  cpuPercent: 0,
  memoryPercent: 0,
  diskPercent: 0,
  memoryUsedBytes: 0,
  memoryTotalBytes: 0,
  diskUsedBytes: 0,
  diskTotalBytes: 0,
};

export async function getSystemSnapshot(): Promise<SystemSnapshot> {
  if (!isTauri) {
    return emptySnapshot;
  }
  return safeInvoke<SystemSnapshot>("system_snapshot");
}
