import { useConnectionsStore } from "./connections";
import { useSettingsStore } from "./settings";

export type PolicyKey =
  | "prod_confirm"
  | "always_new_version"
  | "no_overwrite"
  | "wms_preview"
  | "field_check"
  | "auto_clear_cache";

export function policyEnabled(key: PolicyKey): boolean {
  const settings = useSettingsStore();
  return settings.state.policies.find((p) => p.key === key)?.on === true;
}

export function activeWriteConnection() {
  const connections = useConnectionsStore();
  return connections.activeConnection ?? connections.currentConnection;
}

export function assertCanMutateGeoServer(action: string): void {
  const conn = activeWriteConnection();
  if (!conn) {
    throw new Error("未选择 GeoServer 连接，请先在连接管理中选择当前连接");
  }
  if (conn.mode === "ro") {
    throw new Error(`当前连接「${conn.name}」为只读模式，禁止${action}。请切换读写连接或在连接管理中调整模式。`);
  }
}

export function requiresProductionConfirm(): boolean {
  const conn = activeWriteConnection();
  return conn?.env === "prod" && policyEnabled("prod_confirm");
}

export function requirePreviewBeforePublish(): boolean {
  return policyEnabled("wms_preview");
}
