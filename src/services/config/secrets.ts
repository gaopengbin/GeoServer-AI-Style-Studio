import * as credentialStore from "@/services/credential";
import { isTauri } from "@/services/tauri";

export interface SecretKey {
  kind: string;
  id: string;
}

export const aiSecretKey: SecretKey = { kind: "ai-api-key", id: "style-agent" };
export const geoserverSecretKey: SecretKey = { kind: "geoserver", id: "react-style-agent" };

export const fallbackAiSecretKey = "gisai:dev-secret:style-agent-ai";
export const fallbackGeoSecretKey = "gisai:dev-secret:style-agent-geoserver";

export async function loadRuntimeSecret(key: SecretKey, fallbackKey: string) {
  if (isTauri) return credentialStore.load(key);
  return localStorage.getItem(fallbackKey);
}

export async function saveRuntimeSecret(key: SecretKey, fallbackKey: string, value: string) {
  if (isTauri) {
    if (value) await credentialStore.save(key, value);
    else await credentialStore.remove(key);
    return;
  }

  if (value) localStorage.setItem(fallbackKey, value);
  else localStorage.removeItem(fallbackKey);
}
