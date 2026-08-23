import type { AppLocale } from "@/i18n/locale";

export interface AgentFetchDebugSnapshot {
  status: number | null;
  statusText: string | null;
  responseBodyPreview: string | null;
  error: string | null;
}

export interface AgentFailureDescription {
  kind: "route-unavailable" | "authentication" | "rate-limit" | "network" | "provider";
  title: string;
  message: string;
  detail: string;
}

function reasonText(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}

function responseMessage(raw: string | null) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: unknown } | string; message?: unknown };
    if (typeof parsed.error === "object" && parsed.error && typeof parsed.error.message === "string") return parsed.error.message;
    if (typeof parsed.error === "string") return parsed.error;
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    // Some gateways return plain text. Preserve it as diagnostic detail.
  }
  return raw;
}

export function describeAgentFailure(input: {
  reason: unknown;
  debug: AgentFetchDebugSnapshot;
  locale: AppLocale;
  model: string;
}): AgentFailureDescription {
  const status = input.debug.status;
  const upstream = responseMessage(input.debug.responseBodyPreview).trim();
  const fallback = reasonText(input.reason).trim();
  const diagnostic = upstream || input.debug.error || fallback;
  const statusLabel = status ? `HTTP ${status}${input.debug.statusText ? ` ${input.debug.statusText}` : ""}` : "";
  const detail = [statusLabel, diagnostic].filter(Boolean).join(" · ");
  const routeUnavailable = /model_not_found|no available channel|no available provider|model.+not found|无可用(?:渠道|通道)|模型.+(?:不存在|未找到)/i.test(diagnostic);

  if (routeUnavailable) {
    return input.locale === "zh-CN"
      ? {
          kind: "route-unavailable",
          title: "模型路由暂无可用通道",
          message: `CC Switch 当前无法为 ${input.model} 找到可用上游。请检查模型映射或通道状态，切换模型后再重试。`,
          detail,
        }
      : {
          kind: "route-unavailable",
          title: "No model route is available",
          message: `CC Switch cannot currently route ${input.model}. Check the model mapping or channel status, then retry with an available model.`,
          detail,
        };
  }

  if (status === 401 || status === 403) {
    return input.locale === "zh-CN"
      ? { kind: "authentication", title: "模型服务鉴权失败", message: "请在专业工作台检查 API Key、路由模式和请求格式。", detail }
      : { kind: "authentication", title: "Model authentication failed", message: "Check the API key, route mode, and request format in the professional workspace.", detail };
  }

  if (status === 429) {
    return input.locale === "zh-CN"
      ? { kind: "rate-limit", title: "模型服务当前限流", message: "地图已保留。稍后重试，或切换到其他可用模型。", detail }
      : { kind: "rate-limit", title: "The model service is rate limited", message: "The map is preserved. Retry later or switch to another available model.", detail };
  }

  if (!status && (input.debug.error || /fetch|network|connection|econnrefused/i.test(fallback))) {
    return input.locale === "zh-CN"
      ? { kind: "network", title: "无法连接模型路由", message: "请确认 CC Switch 已启动且 API 地址可访问，然后重试。", detail }
      : { kind: "network", title: "Cannot reach the model route", message: "Confirm that CC Switch is running and its API URL is reachable, then retry.", detail };
  }

  return input.locale === "zh-CN"
    ? { kind: "provider", title: "模型服务调用失败", message: "当前地图和 OpenStyle 已保留。请检查模型路由后重试。", detail }
    : { kind: "provider", title: "The model service failed", message: "The current map and OpenStyle are preserved. Check the model route and retry.", detail };
}
