import {
  buildSystemPrompt,
  describeLayer as describeLayerOpenstyle,
  extractJson as extractJsonOpenstyle,
} from "@openstyle/ai";

import { isTauri, safeInvoke } from "@/services/tauri";
import type {
  AiCompleteRequest,
  AiCompleteResult,
  AiListModelsRequest,
  AiModelInfo,
  Layer,
  StyleModel,
} from "@/types";

import {
  DEEPSEEK_OFFICIAL_BASE_URL,
  type AiRuntimeConfig,
} from "@/services/config/local-config";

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

function browserBaseUrl(config: AiRuntimeConfig, apiUrl: string): string {
  if (config.routeMode === "ccswitch" && /^https?:\/\/(127\.0\.0\.1|localhost):15721\/v1\/?$/i.test(apiUrl)) {
    return "/__ccswitch/v1";
  }
  if (apiUrl === DEEPSEEK_OFFICIAL_BASE_URL) return "/__deepseek";
  return apiUrl;
}

async function readErrorResponse(response: Response): Promise<Error> {
  const raw = await response.text();
  try {
    const payload = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    const message = typeof payload.error === "string"
      ? payload.error
      : payload.error?.message ?? payload.message;
    return new Error(message ? `AI API ${response.status}: ${message}` : `AI API ${response.status}: ${response.statusText}`);
  } catch {
    return new Error(`AI API ${response.status}: ${raw || response.statusText}`);
  }
}

async function completeInBrowser(
  config: AiRuntimeConfig,
  req: AiCompleteRequest,
): Promise<AiCompleteResult> {
  const baseUrl = browserBaseUrl(config, req.apiUrl);
  const endpoint = req.apiFormat === "anthropic-messages" ? `${baseUrl}/messages` : `${baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), (req.timeoutSec ?? 120) * 1000);

  const headers: Record<string, string> = { "content-type": "application/json" };
  if (req.apiKey) {
    if (req.apiFormat === "anthropic-messages") {
      headers["x-api-key"] = req.apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers.authorization = `Bearer ${req.apiKey}`;
    }
  }

  const body = req.apiFormat === "anthropic-messages"
    ? {
        model: req.model,
        system: req.messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n") || undefined,
        messages: req.messages.filter((message) => message.role !== "system"),
        max_tokens: 1024,
        temperature: req.temperature,
      }
    : {
        model: req.model,
        messages: req.messages,
        temperature: req.temperature,
        ...(req.apiUrl === DEEPSEEK_OFFICIAL_BASE_URL ? { thinking: { type: "disabled" } } : {}),
        ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
      };

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw await readErrorResponse(response);

    const payload = await response.json() as {
      model?: string;
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      content?: Array<{ type?: string; text?: string }>;
      stop_reason?: string;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        input_tokens?: number;
        output_tokens?: number;
      };
    };
    const content = req.apiFormat === "anthropic-messages"
      ? payload.content?.filter((item) => item.type === "text").map((item) => item.text ?? "").join("") ?? ""
      : payload.choices?.[0]?.message?.content ?? "";
    if (!content) throw new Error("AI API returned an empty response.");

    const promptTokens = payload.usage?.prompt_tokens ?? payload.usage?.input_tokens;
    const completionTokens = payload.usage?.completion_tokens ?? payload.usage?.output_tokens;
    return {
      content,
      model: payload.model ?? req.model,
      promptTokens,
      completionTokens,
      totalTokens: payload.usage?.total_tokens ?? (
        promptTokens !== undefined && completionTokens !== undefined ? promptTokens + completionTokens : undefined
      ),
      finishReason: payload.choices?.[0]?.finish_reason ?? payload.stop_reason,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function describeRoute(config: AiRuntimeConfig): string {
  const endpoint = completionEndpointUrl(config) || "not configured";
  const format = config.apiFormat === "anthropic-messages" ? "Claude Messages" : "OpenAI Chat";
  if (config.routeMode === "ccswitch") {
    return `CC-Switch ${format} - ${endpoint}${config.apiKey.trim() ? "" : " (key delegated to local router)"}`;
  }
  if (normalizeBaseUrl(config) === DEEPSEEK_OFFICIAL_BASE_URL) {
    return `DeepSeek 官方 ${format} - ${endpoint}`;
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

  if (!isTauri) return completeInBrowser(config, req);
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

  if (!isTauri) {
    const baseUrl = browserBaseUrl(config, apiUrl);
    const headers: Record<string, string> = {};
    if (apiKey) {
      if (config.apiFormat === "anthropic-messages") headers["x-api-key"] = apiKey;
      else headers.authorization = `Bearer ${apiKey}`;
    }
    const response = await fetch(`${baseUrl}/models`, { headers });
    if (!response.ok) throw await readErrorResponse(response);
    const payload = await response.json() as { data?: Array<{ id: string; owned_by?: string }> };
    return (payload.data ?? []).map((item) => ({ id: item.id, ownedBy: item.owned_by }));
  }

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
