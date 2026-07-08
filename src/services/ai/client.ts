import {
  buildSystemPrompt,
  describeLayer as describeLayerOpenstyle,
  extractJson as extractJsonOpenstyle,
} from "@openstyle/ai";

import { safeInvoke } from "@/services/tauri";
import type {
  AiCompleteRequest,
  AiCompleteResult,
  AiListModelsRequest,
  AiModelInfo,
  Layer,
  StyleModel,
} from "@/types";

import type { AiRuntimeConfig } from "@/services/config/local-config";

export const CCSWITCH_DEFAULT_BASE_URL = "http://127.0.0.1:15721/v1";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function normalizeBaseUrl(config: AiRuntimeConfig): string {
  const raw = config.apiUrl.trim();
  if (!raw) return "";
  const withoutTrailingSlash = raw.replace(/\/+$/, "");
  if (withoutTrailingSlash.endsWith("/chat/completions")) {
    return withoutTrailingSlash.replace(/\/chat\/completions$/, "");
  }
  if (withoutTrailingSlash.endsWith("/messages")) {
    return withoutTrailingSlash.replace(/\/messages$/, "");
  }
  return withoutTrailingSlash;
}

export function completionEndpointUrl(config: AiRuntimeConfig): string {
  const baseUrl = normalizeBaseUrl(config);
  if (!baseUrl) return "";
  return config.apiFormat === "anthropic-messages" ? `${baseUrl}/messages` : `${baseUrl}/chat/completions`;
}

export function describeRoute(config: AiRuntimeConfig): string {
  const endpoint = completionEndpointUrl(config) || "not configured";
  const format = config.apiFormat === "anthropic-messages" ? "Claude Messages" : "OpenAI Chat";
  if (config.routeMode === "ccswitch") {
    return `CC-Switch ${format} - ${endpoint}${config.apiKey.trim() ? "" : " (key delegated to local router)"}`;
  }
  return `${format} compatible - ${endpoint}`;
}

export async function completeWithRuntimeConfig(
  config: AiRuntimeConfig,
  messages: ChatMessage[],
  options?: { jsonMode?: boolean; timeoutSec?: number },
): Promise<AiCompleteResult> {
  const apiUrl = normalizeBaseUrl(config);
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();

  if (!apiUrl) throw new Error("Please configure the AI API base URL first.");
  if (!model) throw new Error("Please configure the model name first.");
  if (!apiKey && config.routeMode !== "ccswitch") {
    throw new Error("Please configure an API key for OpenAI-compatible direct routes.");
  }

  const req: AiCompleteRequest = {
    apiUrl,
    apiKey: apiKey || undefined,
    apiFormat: config.apiFormat,
    model,
    messages,
    temperature: config.temperature,
    jsonMode: options?.jsonMode,
    timeoutSec: options?.timeoutSec ?? 120,
  };

  return safeInvoke<AiCompleteResult>("ai_complete", { args: req });
}

export async function listModelsWithRuntimeConfig(config: AiRuntimeConfig): Promise<AiModelInfo[]> {
  const apiUrl = normalizeBaseUrl(config);
  const apiKey = config.apiKey.trim();

  if (!apiUrl) throw new Error("Please configure the AI API base URL first.");
  if (!apiKey && config.routeMode !== "ccswitch") {
    throw new Error("Please configure an API key for OpenAI-compatible direct routes.");
  }

  const req: AiListModelsRequest = {
    apiUrl,
    apiKey: apiKey || undefined,
    apiFormat: config.apiFormat,
  };

  return safeInvoke<AiModelInfo[]>("ai_list_models", { args: req });
}

export const extractJson = extractJsonOpenstyle;

function isJsonModeUnsupported(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /response_format|json_object|json mode|unsupported|not support|invalid parameter/i.test(message);
}

function layerGeom(layer: Layer): StyleModel["geom"] {
  if (layer.geom === "Point") return "point";
  if (layer.geom === "Line") return "line";
  return "polygon";
}

/** Adapt Style Studio 的 `Layer` 到 openstyle 的 `LayerContext`（只读它用得到的字段）。 */
function describeLayer(layer: Layer, samples?: Record<string, unknown>[]): string {
  return describeLayerOpenstyle(
    {
      workspace: layer.workspace,
      name: layer.name,
      geom: layer.geom,
      crs: layer.crs,
      description: layer.description,
      fields: layer.fields.map((field) => ({
        name: field.name,
        type: field.type,
        desc: field.desc,
      })),
    },
    samples,
  );
}

export async function generateStyleModelWithRuntimeConfig(params: {
  config: AiRuntimeConfig;
  layer: Layer;
  prompt: string;
  desiredName: string;
  samples?: Record<string, unknown>[];
}): Promise<{ model: StyleModel; raw: string; usage: AiCompleteResult; jsonModeFallback: boolean }> {
  const system = buildSystemPrompt();

  const user = `${describeLayer(params.layer, params.samples)}

Desired style name: ${params.desiredName}
Required geom: ${layerGeom(params.layer)}

User styling request:
${params.prompt}`;

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let usage: AiCompleteResult;
  let jsonModeFallback = false;
  try {
    usage = await completeWithRuntimeConfig(params.config, messages, { jsonMode: true, timeoutSec: 180 });
  } catch (error) {
    if (!isJsonModeUnsupported(error)) throw error;
    jsonModeFallback = true;
    usage = await completeWithRuntimeConfig(params.config, messages, { jsonMode: false, timeoutSec: 180 });
  }

  const model = extractJson<StyleModel>(usage.content);
  model.name = params.desiredName;
  model.geom ||= layerGeom(params.layer);
  return { model, raw: usage.content, usage, jsonModeFallback };
}
