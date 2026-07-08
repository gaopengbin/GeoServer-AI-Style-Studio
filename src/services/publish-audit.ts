import type { PublishRecord } from "@/types";
import { safeInvoke } from "./tauri";

export function listPublishAuditRecords(limit = 1000): Promise<PublishRecord[]> {
  return safeInvoke<PublishRecord[]>("publish_audit_list", { limit });
}

export function savePublishAuditRecord(record: PublishRecord): Promise<PublishRecord> {
  return safeInvoke<PublishRecord>("publish_audit_append", { record });
}

export function importPublishAuditRecords(records: PublishRecord[]): Promise<number> {
  return safeInvoke<number>("publish_audit_import", { records });
}
