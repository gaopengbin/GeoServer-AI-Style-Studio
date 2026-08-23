/**
 * Style Agent 工具循环。
 *
 * 用 Vercel AI SDK v7 的 streamText + tools + stopWhen 一站式跑完对话：
 *  - LLM 每一轮自己决定要不要调工具、调哪个
 *  - 工具 execute 里做真业务：调 Cartography Adapter / 编译样式 / 修改前端状态
 *  - stopWhen: stepCountIs(10) 兜底防死循环
 *
 * 前端组件通过 AgentToolkit 注入回调（读当前状态 + 改状态），工具循环里
 * 通过 toolkit.state 读到"这一轮此刻最新"的状态——所以调用方需要把状态
 * 挂在 ref 上，避免 React 闭包读到旧值。
 */

import { hasToolCall, stepCountIs, streamText, tool, type ModelMessage, type ToolSet } from "ai";
import { z } from "zod";

import type {
  CartographyDraftPreviewResult,
  CartographyPipeline,
  CartographyStyleArtifact,
} from "@/cartography/contracts";
import type { AiRuntimeConfig } from "@/services/config/local-config";
import { buildAgentModel } from "@/services/ai/agent-model";
import { generateStyleModelWithRuntimeConfig } from "@/services/ai/client";
import type { Layer, StyleModel } from "@/types";
import { validateSldPreflight } from "./helpers";
import type { AppLocale } from "@/i18n/locale";

// ========== 前端注入的 toolkit ==========

export type PreviewMode = "server" | "draft" | "published";

/**
 * 工具循环运行时能拿到的"当前世界"——所有字段都必须是"读时候取最新"，
 * 因此调用方要把它们挂在 ref 里传进来（不要传 useState 的快照）。
 */
export interface AgentState {
  config: AiRuntimeConfig;
  cartography: CartographyPipeline;
  layers: Layer[];
  selectedLayer?: Layer;
  styleName: string;
  currentSld: string;
  serverSld: string;
  latestDraft: {
    layer: Layer;
    model: StyleModel | null;
    artifact: CartographyStyleArtifact;
    sld: string;
    styleName: string;
  } | null;
}

/**
 * 工具改前端状态用的回调集合。工具循环里只做"业务 + 通知"，
 * 组件通过这些回调把状态同步到 React。
 */
export interface AgentEffects {
  refreshLayers: (layers: Layer[]) => void;
  selectLayer: (layerId: string) => void;
  setStyleName: (name: string) => void;
  setGeneratedDraft: (draft: {
    layer: Layer;
    model: StyleModel | null;
    artifact: CartographyStyleArtifact;
    sld: string;
    styleName: string;
  }) => void;
  setServerSld: (sld: string, summary: string) => void;
  setDraftPreview: (result: CartographyDraftPreviewResult) => void;
  setPreviewMode: (mode: PreviewMode) => void;
  recordPublish: (result: {
    layer: Layer;
    styleName: string;
    sld: string;
    success: boolean;
    overwritten?: boolean;
    error?: string;
  }) => Promise<void>;
  /**
   * 用户确认拦截。工具（比如 publish_style）在真正干活之前 await 这个 Promise；
   * UI 侧渲染确认卡片、用户点了按钮之后 resolve 成 true/false。
   * 返回 true=继续、false=用户拒绝（工具应当 throw 或返回 ok:false）。
   */
  requestApproval: (params: {
    title: string;
    description: string;
    details?: string[];
  }) => Promise<boolean>;
}

/**
 * 工具循环的运行时——组件在每次 turn 前把 getState/effects 绑好交进来。
 * getState 用 getter 而不是普通字段，是为了让工具 execute 里读到"此刻"
 * 的状态，即使同一轮里前面的工具改过。
 */
export interface AgentToolkit {
  getState: () => AgentState;
  effects: AgentEffects;
}

// ========== 流式回调 ==========

export interface AgentStreamCallbacks {
  onTextDelta: (delta: string) => void;
  onToolCall: (call: { toolCallId: string; toolName: string; input: unknown }) => void;
  onToolResult: (result: { toolCallId: string; toolName: string; output: unknown }) => void;
  onToolError: (err: { toolCallId?: string; toolName?: string; error: unknown }) => void;
  onFinish: (info: { finishReason: string; steps: number }) => void;
}

// ========== System prompt ==========

const ZH_SYSTEM_PROMPT = `你是一个 Cartography Agent。用户会用自然语言描述他们想要的地图样式，你要通过当前制图适配器调用工具来：

1. 连接当前数据源、读取图层元数据/字段/样本
2. 让用户或你自己选定目标图层（如果只有一个明确图层就直接用）
3. 用 generate_style 生成结构化样式产物
4. 让用户确认后再 publish_style 发布

行为守则：
- 说中文，简短、有节奏、不要长段落。
- **决定调工具就直接调，不要先说"我来..."或"稍等"再才调**——一步到位。
- 每次工具跑完，用 1-2 句总结结果，再决定下一步。
- 发布工具 publish_style 总是通过确认卡片和适配器写策略；只读或未确认的生产会话不得绕过。
- 如果字段/图层缺失、连接没配好，就告诉用户具体差什么，不要瞎猜。
- SLD 生成失败或校验有 block 级错误时，不要发布；先解释问题。

工具循环上限 10 步；如果 8 步内还没做到用户想要的，就总结进展并让用户下一步指令。`;

const EN_SYSTEM_PROMPT = `You are a Cartography Agent. The user describes a desired map in natural language. Use the active cartography adapters and tools to:

1. Connect to the current data source and inspect layers, fields, and samples.
2. Select the target layer, choosing the only obvious layer directly when appropriate.
3. Use generate_style to create a structured OpenStyle style artifact and compile it to SLD.
4. Observe the rendered result, repair blocking issues, and ask for confirmation before publish_style.

Rules:
- Reply in concise English.
- If a tool is needed, call it immediately instead of narrating that you will do so.
- After tools finish, summarize the result in one or two sentences and decide the next step.
- publish_style must always respect the confirmation card and adapter write policy. Never bypass read-only or unconfirmed production sessions.
- If a layer, field, or connection is missing, name the exact missing item. Never invent data.
- Never publish when generation fails or validation contains a blocking issue; explain and repair it first.

The tool loop is limited to 10 steps. If the goal is not complete by step 8, summarize progress and ask for the next instruction.`;

const rt = (locale: AppLocale, zh: string, en: string) => locale === "zh-CN" ? zh : en;

// ========== 构建工具集 ==========

export function buildAgentTools(toolkit: AgentToolkit, locale: AppLocale = "zh-CN"): ToolSet {
  const s = () => toolkit.getState();

  return {
    connect_source: tool({
      description: rt(locale, "探测当前 Cartography Adapter 的数据源，同时加载可用图层列表。", "Probe the current Cartography Adapter data source and load its layers."),
      inputSchema: z.object({}),
      execute: async () => {
        const state = s();
        const { adapter, session } = state.cartography.source;
        const probeResult = await adapter.probe(session);
        if (!probeResult.ok) {
          throw new Error(`${adapter.displayName} 探测失败：HTTP ${probeResult.status}`);
        }
        const { workspaces, layers } = await adapter.listLayers(session);
        toolkit.effects.refreshLayers(layers);
        return {
          adapter: adapter.id,
          workspaces,
          layerCount: layers.length,
          firstLayers: layers.slice(0, 5).map((l) => `${l.workspace}:${l.name}`),
        };
      },
    }),

    list_layers: tool({
      description: rt(locale, "列出当前适配器已加载的图层。带数据空间前缀。", "List loaded layers with workspace-qualified names."),
      inputSchema: z.object({
        workspace: z.string().optional().describe("只列这个工作空间下的图层"),
      }),
      execute: async ({ workspace }) => {
        const list = s().layers.filter((l) => !workspace || l.workspace === workspace);
        return {
          total: list.length,
          layers: list.map((l) => ({
            id: l.id,
            fq: `${l.workspace}:${l.name}`,
            geom: l.geom,
            crs: l.crs,
            fieldCount: l.fields.length,
          })),
        };
      },
    }),

    select_layer: tool({
      description: rt(locale, "把某个图层设为当前操作对象，后续 generate_style/publish 都以它为目标。", "Select the target layer for generate_style and publish_style."),
      inputSchema: z.object({
        layerFq: z.string().describe("形如 workspace:name 的完全限定名，或纯 name"),
      }),
      execute: async ({ layerFq }) => {
        const state = s();
        const match =
          state.layers.find((l) => `${l.workspace}:${l.name}` === layerFq) ??
          state.layers.find((l) => l.name === layerFq);
        if (!match) {
          throw new Error(
            `找不到图层 ${layerFq}。可用图层：${state.layers.map((l) => `${l.workspace}:${l.name}`).join(", ")}`,
          );
        }
        toolkit.effects.selectLayer(match.id);
        return {
          selected: `${match.workspace}:${match.name}`,
          geom: match.geom,
          fieldCount: match.fields.length,
        };
      },
    }),

    get_layer_fields: tool({
      description: rt(locale, "查看当前选中图层的字段列表（属性名 + 类型）。用于 AI 决定分类字段。", "Inspect the selected layer's field names and types for classification decisions."),
      inputSchema: z.object({}),
      execute: async () => {
        const state = s();
        if (!state.selectedLayer) throw new Error("尚未选定图层，请先 select_layer。");
        try {
          const schema = await state.cartography.source.adapter.describeLayer(
            state.cartography.source.session,
            state.selectedLayer,
          );
          return {
            layer: `${state.selectedLayer.workspace}:${state.selectedLayer.name}`,
            fields: schema.attributes.map((a) => ({ name: a.name, type: a.type, nullable: a.nillable })),
          };
        } catch {
          return {
            layer: `${state.selectedLayer.workspace}:${state.selectedLayer.name}`,
            fields: state.selectedLayer.fields.map((f) => ({ name: f.name, type: f.type })),
            note: "使用 REST 元数据字段（WFS DescribeFeatureType 不可用）",
          };
        }
      },
    }),

    get_feature_samples: tool({
      description: rt(locale, "抓取 WFS 样本要素属性，用于观察真实取值分布，辅助生成分类样式。", "Fetch real feature samples to inspect value distributions before styling."),
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(8),
      }),
      execute: async ({ limit }) => {
        const state = s();
        if (!state.selectedLayer) throw new Error("尚未选定图层，请先 select_layer。");
        const samples = await state.cartography.source.adapter.fetchFeatureSamples(
          state.cartography.source.session,
          state.selectedLayer,
          limit,
        );
        return {
          count: samples.length,
          samples: samples.slice(0, limit),
        };
      },
    }),

    set_style_name: tool({
      description: rt(locale, "设置将要生成/发布的 SLD 样式名（ASCII，无空格）。", "Set the ASCII, whitespace-free name for the generated or published style."),
      inputSchema: z.object({
        name: z.string().min(1).describe("样式名，例如 highway_thickness_v3"),
      }),
      execute: async ({ name }) => {
        const cleaned = name
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, "_")
          .replace(/^_+|_+$/g, "");
        if (!cleaned) throw new Error("样式名必须包含至少一个 ASCII 字母/数字。");
        toolkit.effects.setStyleName(cleaned);
        return { styleName: cleaned };
      },
    }),

    generate_style: tool({
      description: rt(locale,
        "根据用户自然语言意图生成新的 SLD 草稿。会调用 AI 生成 StyleModel，然后编译为 SLD。生成后仅进入草稿状态，不会发布。",
        "Generate a new draft from the user's intent: inspect real data, create a StyleModel, validate it, compile it to SLD, and prepare a render preview without publishing."),
      inputSchema: z.object({
        prompt: z.string().min(1).describe("用户对样式的完整意图描述"),
      }),
      execute: async ({ prompt }) => {
        const state = s();
        if (!state.selectedLayer) throw new Error("尚未选定图层，请先 select_layer。");
        const layer = state.selectedLayer;

        let samples: Record<string, unknown>[] = [];
        try {
          samples = await state.cartography.source.adapter.fetchFeatureSamples(
            state.cartography.source.session,
            layer,
            8,
          );
        } catch {
          samples = [];
        }

        const { model, jsonModeFallback } = await generateStyleModelWithRuntimeConfig({
          config: state.config,
          layer,
          prompt,
          desiredName: state.styleName || `${layer.name}_ai_style`,
          samples,
        });

        const validation = state.cartography.compiler.validateModel(model);
        if (!validation.ok) {
          return { ok: false, errors: validation.errors, warnings: validation.warnings };
        }

        // Intent check：用户 prompt 明明提到 label / 标注 / 名字，AI 却没生成 label —— 打回重试。
        // openstyle 的 validateSldPreflight 不知道用户"想不想要"label（它看的是 SLD 结构），
        // 这一条规则专属于 agent-runtime 这里，因为只有这里能同时看到 prompt 和 model。
        const wantsLabel = /label|标注|名字|名称|标签|沿路|沿线|注记|道路名|display.*name|show.*name/i.test(prompt);
        if (wantsLabel && !model.label) {
          return {
            ok: false,
            reason: "label-intent-missing",
            hint: `用户在描述里明确要求了标注/label（原话包含"${prompt.match(/label|标注|名字|名称|标签|沿路|沿线|注记|道路名/i)?.[0] ?? ""}"），但生成的 StyleModel 没有 label 字段。请重新生成，加上 label:{field: "<真实字段名>", placement:{kind:"line", followLine:true, repeat:150}}（geom 为 line 时必须用 line placement）。可用字段见 get_layer_fields 的返回；优先选 name/label/title 之类的字符串字段。禁止以"schema 不支持""方案更简"为由跳过 label。`,
            model,
          };
        }

        const artifact = state.cartography.compiler.compile(model);
        const sld = artifact.body;
        const styleName = state.styleName || `${layer.name}_ai_style`;

        // 结构预检：openstyle 的 validateSldPreflight 会检出 AI 常犯的"重复 filter 无 scale"
        // 和"线要素 label 未沿线"等 block-severity 问题；命中就把 SLD 抛回 LLM 让它自己看到
        // 错误并重试，别急着 upsert 到服务端 draft 让预览显示错的样式。
        const issues = validateSldPreflight(sld);
        const blocking = issues.filter((i) => i.severity === "block");
        if (blocking.length > 0) {
          return {
            ok: false,
            reason: "sld-preflight-block",
            issues: blocking.map((i) => ({
              id: i.id,
              title: i.title,
              detail: i.detail,
            })),
            hint: "SLD 有阻塞性问题，请根据上面的 issues 修正 StyleModel 再重试。常见修法：给 label 加 placement:{kind:'line', followLine:true, repeat:150}；给重复 filter 的 class 加互不重叠的 scale。",
            sldPreview: sld.slice(0, 800) + (sld.length > 800 ? "..." : ""),
          };
        }

        toolkit.effects.setGeneratedDraft({ layer, model, artifact, sld, styleName });

        const preview = await state.cartography.renderer.adapter.prepareDraftPreview(
          state.cartography.renderer.session,
          layer,
          artifact,
        );
        toolkit.effects.setDraftPreview(preview);
        toolkit.effects.setPreviewMode(preview.status === "ready" ? "draft" : "server");

        return {
          ok: true,
          styleName,
          artifactFormat: artifact.format,
          artifactPreview: sld.slice(0, 400) + (sld.length > 400 ? "..." : ""),
          hasClassification: Boolean(model.classification),
          hasLabel: Boolean(model.label),
          warnings: validation.warnings,
          jsonModeFallback,
          preview,
        };
      },
    }),

    check_publish_readiness: tool({
      description: rt(locale, "检查当前草稿是否具备发布条件（连接、图层、SLD、样式名）。发布前应先跑这一步。", "Check connection, layer, SLD, style name, and write policy before publishing."),
      inputSchema: z.object({}),
      execute: async () => {
        const state = s();
        const missing: string[] = [];
        try {
          const connection = await state.cartography.source.adapter.probe(state.cartography.source.session);
          if (!connection.ok) missing.push(`${state.cartography.source.adapter.displayName} 连接`);
        } catch {
          missing.push(`${state.cartography.source.adapter.displayName} 连接`);
        }
        if (state.cartography.publisher.session.writePolicy.accessMode === "ro") missing.push("适配器写权限");
        if (
          state.cartography.publisher.session.writePolicy.environment === "prod" &&
          !state.cartography.publisher.session.writePolicy.productionConfirmed
        ) missing.push("生产环境确认");
        if (!state.selectedLayer) missing.push("目标图层");
        if (!state.latestDraft?.artifact.body) missing.push("样式草稿（先跑 generate_style）");
        if (!state.styleName) missing.push("样式名");
        return {
          ready: missing.length === 0,
          missing,
          target: state.selectedLayer
            ? `${state.selectedLayer.workspace}:${state.selectedLayer.name}`
            : null,
          styleName: state.styleName,
        };
      },
    }),

    publish_style: tool({
      description: rt(locale,
        "通过当前 Cartography Adapter 发布样式产物。这是写操作；工具内部会弹确认卡片，并由适配器强制执行只读、生产和覆盖策略。",
        "Publish through the current Cartography Adapter. This write operation requires UI confirmation and enforces read-only, production, and overwrite policy."),
      inputSchema: z.object({
        overwriteExisting: z.boolean().default(false).describe("如果样式名已存在，是否请求覆盖"),
        overwriteReason: z.string().optional().describe("覆盖已有样式的原因"),
      }),
      execute: async ({ overwriteExisting, overwriteReason }) => {
        const state = s();
        if (!state.selectedLayer) throw new Error("尚未选定图层。");
        const draft = state.latestDraft;
        if (!draft?.artifact.body) throw new Error("没有可发布的样式草稿，请先 generate_style。");
        const layer = state.selectedLayer;
        const styleName = draft.styleName || state.styleName;

        // 先检查有没有同名，好把细节告诉用户
        let already = false;
        try {
          already = await state.cartography.publisher.adapter.styleExists(
            state.cartography.publisher.session,
            layer,
            styleName,
          );
        } catch {
          // 拉不到就当没有；后续 create/put 时会报错
        }

        // === 用户确认拦截 ===
        const approved = await toolkit.effects.requestApproval({
          title: rt(locale, `发布 ${styleName}`, `Publish ${styleName}`),
          description: already
            ? rt(locale, `样式 ${styleName} 已存在，将覆盖服务端并重新绑定到 ${layer.workspace}:${layer.name}。`, `Style ${styleName} exists and will be overwritten and rebound to ${layer.workspace}:${layer.name}.`)
            : rt(locale, `将在 ${layer.workspace} 下新建样式 ${styleName}，并绑定为 ${layer.workspace}:${layer.name} 的默认样式。`, `Create ${styleName} in ${layer.workspace} and bind it as the default style for ${layer.workspace}:${layer.name}.`),
          details: [
            rt(locale, `工作空间：${layer.workspace}`, `Workspace: ${layer.workspace}`),
            rt(locale, `图层：${layer.name}`, `Layer: ${layer.name}`),
            rt(locale, `样式名：${styleName}`, `Style: ${styleName}`),
            rt(locale, `产物格式：${draft.artifact.format}`, `Artifact format: ${draft.artifact.format}`),
            rt(locale, `产物大小：${draft.artifact.body.length} 字符`, `Artifact size: ${draft.artifact.body.length} characters`),
            already ? rt(locale, "同名样式已存在，将覆盖", "An existing style will be overwritten") : rt(locale, "同名样式不存在，将新建", "A new style will be created"),
            overwriteExisting ? rt(locale, "已允许覆盖", "Overwrite allowed") : rt(locale, "未强制覆盖", "Overwrite not forced"),
          ],
        });
        if (!approved) {
          return { ok: false, reason: "user-denied", message: rt(locale, "用户取消了发布。", "The user cancelled publishing.") };
        }

        if (already && !overwriteExisting) {
          // 兼容：即使用户点了"确认发布"，若模型没主动传 overwriteExisting=true，也当作允许覆盖
          overwriteExisting = true;
        }

        try {
          const result = await state.cartography.publisher.adapter.publishStyle(
            state.cartography.publisher.session,
            {
            layer,
            styleName,
            artifact: draft.artifact,
            overwriteExisting,
            overwriteReason,
            },
          );

          await toolkit.effects.recordPublish({
            layer,
            styleName,
            sld: draft.sld,
            success: true,
            overwritten: result.overwritten,
          });
          toolkit.effects.setPreviewMode("published");
          return {
            ok: true,
            published: result.publishedStyle,
            boundTo: result.boundLayer,
            overwritten: result.overwritten,
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await toolkit.effects.recordPublish({
            layer,
            styleName,
            sld: draft.sld,
            success: false,
            error: message,
          });
          throw error;
        }
      },
    }),

    sync_published_style: tool({
      description: rt(locale, "通过当前适配器拉取已经发布的样式产物，与本地草稿对比。", "Fetch a published style artifact through the adapter and compare it with the local draft."),
      inputSchema: z.object({}),
      execute: async () => {
        const state = s();
        if (!state.selectedLayer) throw new Error("尚未选定图层。");
        const layer = state.selectedLayer;
        const styleName = layer.defaultStyle || state.styleName;
        if (!styleName) throw new Error("图层没有绑定默认样式，也没有当前样式名。");

        let sld = "";
        try {
          sld = (await state.cartography.publisher.adapter.readStyle(
            state.cartography.publisher.session,
            layer,
            styleName,
          )).body;
        } catch (error) {
          throw error;
        }
        const summary = `已发布样式 ${styleName}: ${sld.length} 字符${state.latestDraft?.sld ? "，本地已有草稿可对比" : ""}`;
        toolkit.effects.setServerSld(sld, summary);
        return { styleName, size: sld.length, preview: sld.slice(0, 300) };
      },
    }),

    set_preview_mode: tool({
      description: rt(locale, "切换左侧地图预览的样式来源：server（服务端当前）/ draft（本地草稿）/ published（刚发布的）", "Switch the map preview among server, draft, and published style sources."),
      inputSchema: z.object({
        mode: z.enum(["server", "draft", "published"]),
      }),
      execute: async ({ mode }) => {
        toolkit.effects.setPreviewMode(mode);
        return { mode };
      },
    }),
  } satisfies ToolSet;
}

// ========== turn 主入口 ==========

export interface RunAgentTurnParams {
  toolkit: AgentToolkit;
  history: ModelMessage[];
  userInput: string;
  callbacks: AgentStreamCallbacks;
  abortSignal?: AbortSignal;
  locale?: AppLocale;
}

/**
 * 跑一轮完整的对话：user 消息 + 工具循环 + 最终 assistant 回复。
 * 返回本轮跑完后完整的 messages（含 assistant + 工具调用 + 工具结果），
 * 调用方把它并回自己维护的历史就行。
 */
export async function runAgentTurn(params: RunAgentTurnParams): Promise<ModelMessage[]> {
  const { toolkit, history, userInput, callbacks, abortSignal, locale = "zh-CN" } = params;

  const state = toolkit.getState();
  const { model } = buildAgentModel(state.config);

  const tools = buildAgentTools(toolkit, locale);

  const contextSummary = describeContext(state, locale);
  const messages: ModelMessage[] = [
    ...history,
    { role: "user", content: `${userInput}\n\n---\n[${rt(locale, "当前状态", "Current state")}]\n${contextSummary}` },
  ];

  // 累积流内错误，最后如果没有任何输出就抛出，方便 UI 侧看到真实原因
  const streamErrors: unknown[] = [];

  const result = streamText({
    model,
    maxRetries: 0,
    system: locale === "zh-CN" ? ZH_SYSTEM_PROMPT : EN_SYSTEM_PROMPT,
    messages,
    tools,
    toolChoice: "auto",
    stopWhen: [stepCountIs(10), hasToolCall("publish_style")],
    abortSignal,
    onError: ({ error }) => {
      streamErrors.push(error);
      callbacks.onToolError({ error });
    },
  });

  let sawTextOrTool = false;
  for await (const part of result.stream) {
    // 一律先打个日志，方便在开发者工具里看到具体事件
    // 保留一行低噪音日志，方便下次调工具循环时快速看事件流；正式发布前可删。
    // eslint-disable-next-line no-console
    if (part.type !== "text-delta") console.debug("[agent-runtime stream]", part.type);
    switch (part.type) {
      case "text-delta":
        sawTextOrTool = true;
        callbacks.onTextDelta(part.text);
        break;
      case "tool-call":
        sawTextOrTool = true;
        callbacks.onToolCall({
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          input: part.input,
        });
        break;
      case "tool-result":
        callbacks.onToolResult({
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          output: part.output,
        });
        break;
      case "tool-error":
        streamErrors.push(part.error);
        callbacks.onToolError({
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          error: part.error,
        });
        break;
      case "error":
        streamErrors.push((part as { error: unknown }).error);
        callbacks.onToolError({ error: (part as { error: unknown }).error });
        break;
      default:
        break;
    }
  }

  const finishReason = await result.finishReason;
  const steps = await result.steps;
  callbacks.onFinish({ finishReason, steps: steps.length });

  if (!sawTextOrTool && streamErrors.length > 0) {
    const first = streamErrors[0];
    const message = first instanceof Error ? `${first.name}: ${first.message}` : String(first);
    throw new Error(rt(locale, `AI 流启动失败：${message}`, `AI stream failed to start: ${message}`));
  }

  return (await result.response).messages;
}

// ========== helpers ==========

function describeContext(state: AgentState, locale: AppLocale): string {
  const layer = state.selectedLayer;
  const draft = state.latestDraft;
  return [
    `Source adapter: ${state.cartography.source.adapter.displayName} (${state.cartography.source.adapter.id})`,
    `Renderer adapter: ${state.cartography.renderer.adapter.displayName} (${state.cartography.renderer.adapter.id})`,
    `Publisher adapter: ${state.cartography.publisher.adapter.displayName} (${state.cartography.publisher.adapter.id})`,
    `Compiler adapter: ${state.cartography.compiler.displayName} (${state.cartography.compiler.id})`,
    `Access: ${state.cartography.publisher.session.writePolicy.accessMode}`,
    `Environment: ${state.cartography.publisher.session.writePolicy.environment}`,
    rt(locale, `已加载图层: ${state.layers.length}`, `Loaded layers: ${state.layers.length}`),
    layer
      ? rt(locale, `当前图层: ${layer.workspace}:${layer.name} (${layer.geom}, ${layer.fields.length} fields)`, `Current layer: ${layer.workspace}:${layer.name} (${layer.geom}, ${layer.fields.length} fields)`)
      : rt(locale, "当前图层: 尚未选定", "Current layer: not selected"),
    rt(locale, `样式名: ${state.styleName || "未设"}`, `Style name: ${state.styleName || "not set"}`),
    draft?.artifact.body
      ? rt(locale, `草稿产物: ${draft.artifact.format} (${draft.artifact.body.length} chars)`, `Draft artifact: ${draft.artifact.format} (${draft.artifact.body.length} chars)`)
      : rt(locale, "草稿产物: 无", "Draft artifact: none"),
    state.serverSld ? rt(locale, `服务端 SLD: 已同步 (${state.serverSld.length} chars)`, `Server SLD: synced (${state.serverSld.length} chars)`) : rt(locale, "服务端 SLD: 未同步", "Server SLD: not synced"),
  ].join("\n");
}
