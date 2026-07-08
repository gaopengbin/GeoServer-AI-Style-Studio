import { safeInvoke } from "./tauri";

export interface CredentialKey {
  kind: string;
  id: string;
}

export interface CredentialResult {
  key: string;
  ok: boolean;
}

export function save(key: CredentialKey, secret: string) {
  return safeInvoke<CredentialResult>("credential_save", {
    args: { key, secret },
  });
}

export function load(key: CredentialKey) {
  return safeInvoke<string | null>("credential_load", { key });
}

export function remove(key: CredentialKey) {
  return safeInvoke<CredentialResult>("credential_delete", { key });
}
