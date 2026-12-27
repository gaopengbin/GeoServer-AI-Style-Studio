import type { Connection } from "@/types";

export type AiRouteMode = "openai-compatible" | "ccswitch";
export type AiApiFormat = "openai-chat" | "anthropic-messages";

export const DEEPSEEK_OFFICIAL_BASE_URL = "https://api.deepseek.com";
export const DEEPSEEK_FLASH_MODEL = "deepseek-v4-flash";
export const DEEPSEEK_PRO_MODEL = "deepseek-v4-pro";

export interface AiRuntimeConfig {
  routeMode: AiRouteMode;
  apiFormat: AiApiFormat;
  apiUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface StoredRuntimeConfig {
  ai: AiRuntimeConfig;
  geoserver: Connection & { password?: string };
}

const KEY = "gisai:react-runtime-config";
const EXPORT_SCHEMA = "geoserver-ai-style-studio.runtime-config";

export const defaultRuntimeConfig: StoredRuntimeConfig = {
  ai: {
    routeMode: "openai-compatible",
    apiFormat: "openai-chat",
    apiUrl: DEEPSEEK_OFFICIAL_BASE_URL,
    apiKey: "",
    model: DEEPSEEK_FLASH_MODEL,
    temperature: 0.2,
  },
  geoserver: {
    id: "conn-local-dev",
    name: "Local GeoServer",
    baseUrl: "http://localhost:8080/geoserver",
    username: "admin",
    password: "",
    env: "dev",
    status: "unknown",
    tag: "current",
    defaultWorkspace: "topp",
    timeoutSec: 15,
    mode: "rw",
    hasPassword: false,
  },
};

export function readRuntimeConfig(): StoredRuntimeConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultRuntimeConfig;
    const parsed = JSON.parse(raw) as Partial<StoredRuntimeConfig>;
    const { apiKey: _ignoredApiKey, ...ai } = parsed.ai ?? {};
    const { password: _ignoredPassword, ...geoserver } = parsed.geoserver ?? {};
    return {
      ai: { ...defaultRuntimeConfig.ai, ...ai, apiKey: "" },
      geoserver: { ...defaultRuntimeConfig.geoserver, ...geoserver, password: "" },
    };
  } catch {
    return defaultRuntimeConfig;
  }
}

export function hasStoredRuntimeConfig() {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export function writeRuntimeConfig(config: StoredRuntimeConfig) {
  localStorage.setItem(KEY, JSON.stringify(sanitizeRuntimeConfig(config)));
}

export function sanitizeRuntimeConfig(config: StoredRuntimeConfig) {
  const { apiKey: _ignoredApiKey, ...ai } = config.ai;
  const { password: _ignoredPassword, ...geoserver } = config.geoserver;
  return { ai, geoserver };
}

export function exportRuntimeConfigText(config: StoredRuntimeConfig) {
  return JSON.stringify(
    {
      schema: EXPORT_SCHEMA,
      version: 1,
      exportedAt: new Date().toISOString(),
      config: sanitizeRuntimeConfig(config),
      secrets: "excluded",
    },
    null,
    2,
  );
}

export function importRuntimeConfigText(raw: string, current: StoredRuntimeConfig): StoredRuntimeConfig {
  const parsed = JSON.parse(raw) as {
    config?: Partial<StoredRuntimeConfig>;
    ai?: Partial<AiRuntimeConfig>;
    geoserver?: Partial<StoredRuntimeConfig["geoserver"]>;
  };
  const source = parsed.config ?? parsed;
  const { apiKey: _ignoredApiKey, ...ai } = source.ai ?? {};
  const { password: _ignoredPassword, ...geoserver } = source.geoserver ?? {};

  return {
    ai: {
      ...defaultRuntimeConfig.ai,
      ...current.ai,
      ...ai,
      apiKey: current.ai.apiKey,
    },
    geoserver: {
      ...defaultRuntimeConfig.geoserver,
      ...current.geoserver,
      ...geoserver,
      password: current.geoserver.password,
    },
  };
}
