/**
 * Vercel AI SDK v7 LanguageModel adapter.
 *
 * 把项目里的 AiRuntimeConfig 映射成一个能塞给 streamText/generateText 的
 * LanguageModel。两种走向：
 *  - anthropic-messages  →  @ai-sdk/anthropic
 *  - openai-chat         →  @ai-sdk/openai-compatible
 *
 * 桌面端（isTauri）走 @tauri-apps/plugin-http 的 fetch，绕开 webview 的
 * CORS/SameSite 限制；浏览器 dev 环境用原生 fetch。
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

import type { AiRuntimeConfig } from "@/services/config/local-config";
import { DEEPSEEK_OFFICIAL_BASE_URL } from "@/services/config/local-config";
import { normalizeBaseUrl } from "@/services/ai/client";
import { isTauri } from "@/services/tauri";

/** 惰性加载 Tauri plugin-http，避免浏览器环境把它打进 bundle 时报错。 */
async function loadTauriFetch(): Promise<typeof fetch> {
  const mod = await import("@tauri-apps/plugin-http");
  return mod.fetch as unknown as typeof fetch;
}

/**
 * 上一次 AI SDK fetch 调用的诊断信息——UI 侧在错误分支里读取展示，方便排查 CC-Switch
 * / provider header / 空响应等问题。全局单值，够用；如果并发多轮再改成数组。
 */
export const lastAgentFetchDebug: {
  url: string | null;
  method: string | null;
  requestHeaders: Record<string, string> | null;
  requestBodyPreview: string | null;
  status: number | null;
  statusText: string | null;
  responseHeaders: Record<string, string> | null;
  responseBodyPreview: string | null;
  error: string | null;
} = {
  url: null,
  method: null,
  requestHeaders: null,
  requestBodyPreview: null,
  status: null,
  statusText: null,
  responseHeaders: null,
  responseBodyPreview: null,
  error: null,
};

function stringifyHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    const out: Record<string, string> = {};
    headers.forEach((v, k) => (out[k] = v));
    return out;
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return headers as Record<string, string>;
}

function truncate(text: string, max = 400) {
  return text.length > max ? `${text.slice(0, max)}...(${text.length}b)` : text;
}

/**
 * 返回一个"带诊断的 fetch"：每次请求把 request/response 概况写进 lastAgentFetchDebug。
 * Tauri 环境走 plugin-http，浏览器环境用 window.fetch。
 */
function makeFetch(): typeof fetch {
  let cachedTauri: typeof fetch | null = null;

  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "POST";
    let requestInit = init;
    let reqBody = typeof init?.body === "string" ? init.body : null;
    if (reqBody && (/\/__deepseek(?:\/|$)/.test(url) || /^https:\/\/api\.deepseek\.com(?:\/|$)/.test(url))) {
      try {
        const body = JSON.parse(reqBody) as Record<string, unknown>;
        body.thinking = { type: "disabled" };
        reqBody = JSON.stringify(body);
        requestInit = { ...init, body: reqBody };
      } catch {
        // Leave non-JSON request bodies unchanged.
      }
    }
    const reqHeaders = stringifyHeaders(requestInit?.headers);

    lastAgentFetchDebug.url = url;
    lastAgentFetchDebug.method = method;
    lastAgentFetchDebug.requestHeaders = reqHeaders;
    lastAgentFetchDebug.requestBodyPreview = reqBody ? truncate(reqBody, 800) : null;
    lastAgentFetchDebug.status = null;
    lastAgentFetchDebug.statusText = null;
    lastAgentFetchDebug.responseHeaders = null;
    lastAgentFetchDebug.responseBodyPreview = null;
    lastAgentFetchDebug.error = null;

    try {
      const fetchImpl = isTauri ? (cachedTauri ??= await loadTauriFetch()) : window.fetch.bind(window);
      const resp = await fetchImpl(input, requestInit);
      lastAgentFetchDebug.status = resp.status;
      lastAgentFetchDebug.statusText = resp.statusText;
      const respHeaders: Record<string, string> = {};
      resp.headers.forEach((v, k) => (respHeaders[k] = v));
      lastAgentFetchDebug.responseHeaders = respHeaders;

      // 如果是错误状态（非 2xx），把 body 先克隆读出来；成功流则不能读 body 否则 SDK 拿不到
      if (!resp.ok) {
        const clone = resp.clone();
        try {
          const text = await clone.text();
          lastAgentFetchDebug.responseBodyPreview = truncate(text, 1200);
        } catch {
          lastAgentFetchDebug.responseBodyPreview = "<无法读取 body>";
        }
      }

      return resp;
    } catch (error) {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      lastAgentFetchDebug.error = message;
      // eslint-disable-next-line no-console
      console.error("[agent-fetch ERR]", message, error);
      throw error;
    }
  };
}

export interface AgentModelHandle {
  model: LanguageModel;
  modelId: string;
  provider: "anthropic-messages" | "openai-chat";
  endpoint: string;
}

/**
 * 构建 AI SDK v7 LanguageModel。
 *
 * 注意 baseURL 归一化：
 *  - anthropic-messages: baseURL 需要指向 API 根（不带 /messages），provider 会自动补
 *  - openai-chat: baseURL 需要指向 v1 前缀（不带 /chat/completions），provider 会自动补
 * normalizeBaseUrl 已经把 /messages 和 /chat/completions 后缀剥掉了。
 */
export function buildAgentModel(config: AiRuntimeConfig): AgentModelHandle {
  const configuredBaseURL = normalizeBaseUrl(config);
  if (!configuredBaseURL) throw new Error("请先配置 AI API base URL。");
  const browserOrigin = !isTauri ? window.location.origin : "";
  const baseURL = !isTauri && config.routeMode === "ccswitch" && /^https?:\/\/(127\.0\.0\.1|localhost):15721\/v1\/?$/i.test(configuredBaseURL)
    ? `${browserOrigin}/__ccswitch/v1`
    : !isTauri && configuredBaseURL === DEEPSEEK_OFFICIAL_BASE_URL
      ? `${browserOrigin}/__deepseek`
      : configuredBaseURL;

  const modelId = config.model.trim();
  if (!modelId) throw new Error("请先配置模型名。");

  const apiKey = config.apiKey.trim();
  if (!apiKey && config.routeMode !== "ccswitch") {
    throw new Error("OpenAI 兼容直连模式必须配置 API Key。");
  }

  const fetchImpl = makeFetch();

  if (config.apiFormat === "anthropic-messages") {
    // CC-Switch 路由不需要 key,provider 会把 undefined key 跳过
    const provider = createAnthropic({
      baseURL,
      apiKey: apiKey || "sk-noop", // provider 强制非空;真实鉴权走 header/路由
      fetch: fetchImpl,
      headers: apiKey
        ? undefined
        : {
            // 显式清掉 x-api-key,让 CC-Switch 用自己的凭据
            "x-api-key": "",
          },
    });
    return {
      model: provider.languageModel(modelId),
      modelId,
      provider: "anthropic-messages",
      endpoint: `${baseURL}/messages`,
    };
  }

  const provider = createOpenAICompatible({
    name: "custom-openai",
    baseURL,
    apiKey: apiKey || undefined,
    fetch: fetchImpl,
  });
  return {
    model: provider.chatModel(modelId),
    modelId,
    provider: "openai-chat",
    endpoint: `${baseURL}/chat/completions`,
  };
}
