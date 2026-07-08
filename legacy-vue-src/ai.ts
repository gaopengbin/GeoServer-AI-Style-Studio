/**
 * AI 主链路：
 * - complete: 调用 OpenAI 兼容 chat completion（通过 Tauri 后端，避免 CORS / 暴露 API Key）
 * - extractJson: 从模型返回中尽力解析 JSON
 * - generateStyleModel: 把图层信息 + 用户提示翻译成 StyleModel
 */
import * as credential from "@/services/credential";
import { isTauri, safeInvoke } from "@/services/tauri";
import { useSettingsStore } from "@/stores/settings";
import type {
  AiCompleteRequest,
  AiCompleteResult,
  Layer,
  StyleModel,
} from "@/types";

export async function complete(req: AiCompleteRequest): Promise<AiCompleteResult> {
  if (!isTauri) {
    throw new Error("AI 调用需在桌面端运行（浏览器开发模式仅供 UI 调试）");
  }
  return safeInvoke<AiCompleteResult>("ai_complete", { args: req });
}

export async function resolveCredentials(): Promise<{ apiUrl: string; apiKey: string; model: string; temperature: number }> {
  const settings = useSettingsStore();
  const apiUrl = settings.state.ai.apiUrl.trim();
  const model = settings.state.ai.model.trim();
  const temperature = settings.state.ai.temperature;
  if (!apiUrl) throw new Error("请先在「设置 → AI 模型」配置 apiUrl");
  if (!model) throw new Error("请先在「设置 → AI 模型」配置 model");
  const apiKey = await credential.load({ kind: "ai-api-key", id: settings.state.ai.vendor });
  if (!apiKey) throw new Error("未找到 API Key，请到「设置 → AI 模型」保存");
  return { apiUrl, apiKey, model, temperature };
}

/** 从模型回复中提取 JSON 对象（兼容 ```json fenced block 与含前后文的情形） */
export function extractJson<T = unknown>(text: string): T {
  const trimmed = text.trim();
  // 1. 直接尝试
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    /* ignore */
  }
  // 2. fenced code block
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim()) as T;
    } catch {
      /* ignore */
    }
  }
  // 3. 抓第一个 {...} 平衡块
  const start = trimmed.indexOf("{");
  if (start >= 0) {
    let depth = 0;
    for (let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const slice = trimmed.slice(start, i + 1);
          return JSON.parse(slice) as T;
        }
      }
    }
  }
  throw new Error("AI 返回内容无法解析为 JSON");
}

function describeLayer(layer: Layer): string {
  const fields = (layer.fields || [])
    .map((f) => `  - ${f.name}: ${f.type}${f.example ? `（示例: ${f.example}）` : ""}${f.desc ? `（说明: ${f.desc}）` : ""}`)
    .join("\n");
  return `图层名: ${layer.workspace}:${layer.name}
几何类型: ${layer.geom}
要素数: ${layer.featureCount}
字段:
${fields || "  - （未知字段）"}`;
}

const SYSTEM_PROMPT = `你是 GIS 地图配图与 SLD 样式专家。你的任务：根据用户的自然语言需求和图层字段信息，输出一段严格符合下方 JSON Schema 的 StyleModel JSON。

严格要求：
1. 只返回 JSON 对象，不要任何解释文字、Markdown 包裹或代码块。
2. 字段名严格使用 camelCase。
3. 颜色使用十六进制（如 #FF5722）。
4. 仅引用「图层字段」中真实存在的字段名（区分大小写）。
5. 若用户需求涉及"按 X 分类/根据 X 设置颜色"，请使用 classification 块；否则用单一 symbolizer。
6. geom 必须是 "point" / "line" / "polygon" 之一（图层 Raster 时也用 polygon）。

StyleModel JSON Schema（示例）：
{
  "name": "string，样式名（英文、下划线、不能与已有冲突）",
  "title": "string，可读标题",
  "geom": "point | line | polygon",
  "classification": {
    "field": "字段名",
    "classes": [
      {
        "label": "高",
        "filter": { "op": "eq | neq | gt | gte | lt | lte | between | in | like", "value": "字符串或数字，between/in 时为数组" },
        "symbolizer": {
          "kind": "point | line | polygon",
          "shape": "circle | square | triangle | star（仅 point）",
          "fill": "#RRGGBB",
          "fillOpacity": 0.85,
          "stroke": "#RRGGBB",
          "strokeWidth": 1.5,
          "size": 12
        }
      }
    ],
    "fallback": { "kind": "point", "shape": "circle", "fill": "#888888", "size": 6 }
  },
  "symbolizer": { /* 与 classification.classes[i].symbolizer 同结构，二选一 */ },
  "label": {
    "field": "字段名",
    "fontSize": 12,
    "fontColor": "#FFFFFF",
    "haloColor": "#000000",
    "haloWidth": 1
  }
}`;

export interface GenerateStyleParams {
  layer: Layer;
  prompt: string;
  /** 期望生成的样式名（默认从图层名派生） */
  desiredName?: string;
}

export async function generateStyleModel(params: GenerateStyleParams): Promise<{
  model: StyleModel;
  raw: string;
  usage: AiCompleteResult;
}> {
  const { apiUrl, apiKey, model, temperature } = await resolveCredentials();
  const userPrompt = `${describeLayer(params.layer)}

用户需求:
${params.prompt}

期望样式名: ${params.desiredName || `${params.layer.name}_ai`}

请输出 StyleModel JSON。`;

  const usage = await complete({
    apiUrl,
    apiKey,
    model,
    temperature,
    jsonMode: true,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
  });

  const parsed = extractJson<StyleModel>(usage.content);
  if (!parsed.name) parsed.name = params.desiredName || `${params.layer.name}_ai`;
  if (!parsed.geom) {
    parsed.geom = params.layer.geom === "Point" ? "point" : params.layer.geom === "Line" ? "line" : "polygon";
  }
  return { model: parsed, raw: usage.content, usage };
}

/** 简易连通性测试：发送一句 ping，看模型是否能响应。 */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const { apiUrl, apiKey, model } = await resolveCredentials();
    const r = await complete({
      apiUrl,
      apiKey,
      model,
      messages: [
        { role: "system", content: "Reply with exactly 'pong'." },
        { role: "user", content: "ping" },
      ],
      temperature: 0,
    });
    return { ok: true, message: `OK · model=${r.model} · ${r.content.trim().slice(0, 40)}` };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: msg };
  }
}
