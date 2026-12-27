import { generateText, stepCountIs, tool, type ModelMessage } from "ai";
import type { LayerProfile } from "@openstyle/cartography";
import { StyleModelSchema } from "@openstyle/schema";
import { z } from "zod";

import { buildAgentModel } from "@/services/ai/agent-model";
import type { AiRuntimeConfig } from "@/services/config/local-config";
import type { AppLocale } from "@/i18n/locale";
import { compileOpenStyleMapBundle, createInstantCartographyIntent, type OpenStyleMapBundle } from "./openstyle-map";

export interface InstantDataLayerProfile extends Omit<LayerProfile, "geometry"> {
  geometry: "point" | "line" | "polygon";
  classValues: string[];
  sampleNames: string[];
}
export interface InstantDataProfile { sourceId: string; location: string; totalFeatures: number; layers: InstantDataLayerProfile[] }
export interface InstantRenderObservation { bundleId: string; renderedFeatures: number; modelNames: string[]; warnings: string[]; viewport: { width: number; height: number } }
export interface InstantAgentEvent { id: string; kind: "thinking" | "tool-call" | "tool-result" | "text" | "error" | "done"; title: string; detail?: string }

const sourceLayerSchema = z.enum(["landcover", "landuse", "park", "water", "waterway", "building", "transportation", "transportation_name", "water_name", "place", "poi"]);
const scaleSchema = z.object({ minScaleDenominator: z.number().positive().optional(), maxScaleDenominator: z.number().positive().optional() });
const pointSymbolizerSchema = z.object({ kind: z.literal("point"), shape: z.string().optional(), externalGraphic: z.string().optional(), fill: z.string(), fillOpacity: z.number().min(0).max(1).optional(), stroke: z.string().optional(), strokeWidth: z.number().nonnegative().optional(), size: z.number().positive(), rotation: z.number().optional() });
const lineSymbolizerSchema = z.object({ kind: z.literal("line"), stroke: z.string(), strokeWidth: z.number().nonnegative(), strokeOpacity: z.number().min(0).max(1).optional(), dasharray: z.string().optional(), linecap: z.enum(["butt", "round", "square"]).optional(), linejoin: z.enum(["miter", "round", "bevel"]).optional() });
const polygonSymbolizerSchema = z.object({ kind: z.literal("polygon"), fill: z.string(), fillOpacity: z.number().min(0).max(1).optional(), stroke: z.string().optional(), strokeWidth: z.number().nonnegative().optional(), strokeOpacity: z.number().min(0).max(1).optional(), strokeDasharray: z.string().optional() });
const symbolizerSchema = z.discriminatedUnion("kind", [pointSymbolizerSchema, lineSymbolizerSchema, polygonSymbolizerSchema]);
const labelPlacementSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("point"), anchorX: z.number().min(0).max(1).optional(), anchorY: z.number().min(0).max(1).optional(), offsetX: z.number().optional(), offsetY: z.number().optional(), rotation: z.number().optional() }),
  z.object({ kind: z.literal("line"), perpendicularOffset: z.number().optional(), followLine: z.boolean().optional(), repeat: z.number().positive().optional(), maxAngleDelta: z.number().nonnegative().optional(), spaceAround: z.number().nonnegative().optional() }),
]);
const labelSchema = z.object({ field: z.string(), fontFamily: z.string().optional(), fontSize: z.number().positive().optional(), fontColor: z.string().optional(), haloColor: z.string().optional(), haloWidth: z.number().nonnegative().optional(), minScale: z.number().nonnegative().optional(), maxScale: z.number().nonnegative().optional(), placement: labelPlacementSchema.optional() });
const styleModelToolSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional(),
  geom: z.enum(["point", "line", "polygon"]),
  classification: z.object({
    field: z.string().min(1),
    classes: z.array(z.object({ label: z.string(), filter: z.object({ op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "between", "in", "like"]), value: z.union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))]) }), symbolizer: symbolizerSchema, scale: scaleSchema.optional() })).min(1),
    fallback: symbolizerSchema.optional(),
    fallbackScale: scaleSchema.optional(),
  }).optional(),
  symbolizer: symbolizerSchema.optional(),
  scale: scaleSchema.optional(),
  label: labelSchema.optional(),
});
const bundleInputSchema = z.object({
  title: z.string().min(1),
  rationale: z.string().min(1),
  background: z.string().min(1),
  layers: z.array(z.object({ id: z.string().min(1), sourceLayers: z.array(sourceLayerSchema).min(1), zIndex: z.number().int().min(0).max(30), style: styleModelToolSchema })).min(1).max(12),
});

const SYSTEM_PROMPTS: Record<AppLocale, string> = {
  "zh-CN": `你是 Cartography Agent，不是主题切换器。你的任务是针对当前真实地图数据，自主检查数据、制定制图方案，并提交结构化 OpenStyle StyleModel。
必须遵循这条工具链：
1. 先调用 inspect_dataset，读取真实 source layer、geometry、字段、分类值和样本名称。
2. 再调用 apply_openstyle_bundle。每个 layer 必须包含合法 StyleModel；工具会生成整图级 OpenStyle 0.6 根对象、执行能力协商，再由 @openstyle/openlayers 编译成 OpenLayers StyleFunction。禁止输出 CSS、SLD 或手写渲染代码。
3. 必须覆盖 inspect_dataset 返回的全部源图层。不要虚构当前数据中不存在的图层或字段。
4. 如果存在 transportation，道路应利用 class 分类；名称字段只能使用 inspect_dataset 返回的真实字段。
5. 调用 observe_render 读取真实编译和渲染证据。如有 warning 或覆盖不完整，应再次调用 apply_openstyle_bundle 修正，然后再次观察。
6. 最后用两三句中文说明做了什么。不要声称发布到了 GeoServer；这里是本地 OpenLayers renderer。
如果用户附加了参考地图，必须先分析其色板、道路层级、水系、建筑、标签密度和整体视觉语言，再将这些特征映射到真实数据；不要把参考图当作结果图片直接返回。
你不是在选择预制主题。颜色、线宽、分类、标签与层级都必须体现在你提交的 StyleModel 中。
当前 OpenLayers 适配器不支持 maxDisplacement、group、autoWrap；不要提交这些字段。`,
  "en-US": `You are a Cartography Agent, not a theme switcher. Inspect the current real map data, devise a cartographic plan, and submit structured OpenStyle StyleModels.
Follow this tool chain:
1. Call inspect_dataset first and use its real source layers, geometry types, fields, class values, and sample names.
2. Call apply_openstyle_bundle with valid layer StyleModels. The tool creates a whole-map OpenStyle 0.6 root, negotiates adapter capabilities, validates through @openstyle/schema, and compiles through @openstyle/openlayers. Never output CSS, SLD, or hand-written renderer code.
3. Cover every source layer returned by inspect_dataset. Never invent layers or fields that are absent from the current data.
4. If transportation exists, classify roads with class. Only reference fields returned by inspect_dataset.
5. Call observe_render to obtain actual compile/render evidence. If warnings or coverage issues remain, revise with apply_openstyle_bundle and observe again.
6. Finish with two or three concise English sentences. Do not claim that anything was published to GeoServer; this renderer is local OpenLayers.
When a reference map is attached, analyze its palette, road hierarchy, water, buildings, label density, and visual language, then map those traits onto the real data. Never return the reference bitmap as the result.
Every color, width, class, label, and hierarchy decision must exist in the submitted StyleModels.
The OpenLayers adapter does not support maxDisplacement, group, or autoWrap. Do not submit those fields.`,
};

const AGENT_COPY = {
  "zh-CN": {
    inspectDescription: "读取当前真实地图数据画像。生成样式前必须先调用。",
    inspected: "已分析真实数据",
    featureDetail: (features: number, layers: number) => `${features} 个要素，${layers} 个源图层`,
    applyDescription: "提交多图层 OpenStyle StyleModel，完成 schema 校验、OpenLayers 编译并应用到地图。",
    compiled: "OpenStyle 编译完成",
    modelDetail: (models: number) => `${models} 个 StyleModel → @openstyle/openlayers`,
    observeDescription: "观察刚应用的 OpenStyle bundle 是否已由真实 OpenLayers renderer 渲染。",
    noObservation: "渲染器尚未产生当前 bundle 的观察结果，请先调用 apply_openstyle_bundle。",
    observed: "已观察真实渲染",
    observedDetail: (features: number, models: number) => `${features} 个要素，${models} 个模型`,
    started: "Agent 已启动",
    call: "调用",
    failed: "失败",
    routeFailed: "模型路由失败",
    noBundle: "Agent 结束时没有提交任何 OpenStyle StyleModel，拒绝伪造成功状态。",
    done: "Agent 链路完成",
  },
  "en-US": {
    inspectDescription: "Read the current real-map data profile. This must run before style generation.",
    inspected: "Real data inspected",
    featureDetail: (features: number, layers: number) => `${features} features, ${layers} source layers`,
    applyDescription: "Submit multi-layer OpenStyle StyleModels, validate, compile, and apply them to the map.",
    compiled: "OpenStyle compilation completed",
    modelDetail: (models: number) => `${models} StyleModels → @openstyle/openlayers`,
    observeDescription: "Observe whether the current OpenStyle bundle was rendered by the real OpenLayers renderer.",
    noObservation: "The renderer has not produced evidence for the current bundle. Call apply_openstyle_bundle first.",
    observed: "Real render observed",
    observedDetail: (features: number, models: number) => `${features} features, ${models} models`,
    started: "Agent started",
    call: "Calling",
    failed: "failed",
    routeFailed: "Model route failed",
    noBundle: "The Agent ended without submitting an OpenStyle StyleModel. Refusing to fabricate success.",
    done: "Agent pipeline completed",
  },
};

export async function runInstantCartographyAgent(input: {
  config: AiRuntimeConfig;
  locale: AppLocale;
  prompt: string;
  profile: InstantDataProfile;
  currentBundle?: OpenStyleMapBundle;
  referenceImage?: { dataUrl: string; mediaType: string; name: string };
  history?: ModelMessage[];
  getObservation: () => InstantRenderObservation | null;
  onBundle: (bundle: OpenStyleMapBundle) => void;
  onEvent: (event: InstantAgentEvent) => void;
  abortSignal?: AbortSignal;
}) {
  const runId = `agent-${crypto.randomUUID()}`;
  const copy = AGENT_COPY[input.locale];
  const { model, modelId, provider } = buildAgentModel(input.config);
  let appliedBundle: OpenStyleMapBundle | null = null;
  let lastObservation: InstantRenderObservation | null = null;
  let eventIndex = 0;
  const emit = (event: Omit<InstantAgentEvent, "id">) => input.onEvent({ id: `${runId}-${++eventIndex}`, ...event });

  const tools = {
    inspect_dataset: tool({
      description: copy.inspectDescription,
      inputSchema: z.object({}),
      execute: async () => {
        emit({ kind: "tool-call", title: `${copy.call} inspect_dataset`, detail: "{}" });
        emit({ kind: "tool-result", title: copy.inspected, detail: copy.featureDetail(input.profile.totalFeatures, input.profile.layers.length) });
        return input.profile;
      },
    }),
    apply_openstyle_bundle: tool({
      description: copy.applyDescription,
      inputSchema: bundleInputSchema,
      execute: async ({ title, rationale, background, layers }) => {
        emit({ kind: "tool-call", title: `${copy.call} apply_openstyle_bundle`, detail: `${layers.length} StyleModels` });
        const bundleId = `${runId}-style-${Date.now()}`;
        const intent = createInstantCartographyIntent(`${bundleId}-intent`, title, `${input.prompt}\n\nAgent rationale: ${rationale}`, background);
        const bundle: OpenStyleMapBundle = {
          schemaVersion: "0.6.0",
          id: bundleId,
          name: title,
          title,
          intentRef: `cartography-intent://${intent.id}`,
          intent,
          background,
          createdBy: "agent",
          agentRunId: runId,
          requiredSourceLayers: input.profile.layers.map((layer) => layer.id),
          layers: layers.map((item) => {
            const style = StyleModelSchema.parse(item.style);
            return {
              id: item.id,
              selector: { sourceRef: input.profile.sourceId, sourceLayers: item.sourceLayers, geometry: style.geom },
              zIndex: item.zIndex,
              style,
            };
          }),
        };
        const compiled = compileOpenStyleMapBundle(bundle);
        appliedBundle = bundle;
        input.onBundle(bundle);
        emit({ kind: "tool-result", title: copy.compiled, detail: copy.modelDetail(compiled.evidence.modelNames.length) });
        return {
          ok: true,
          bundleId: bundle.id,
          schemaVersion: bundle.schemaVersion,
          intentRef: bundle.intentRef,
          validator: compiled.evidence.validator,
          compiler: compiled.evidence.compiler,
          adapter: {
            id: compiled.evidence.adapterId,
            target: compiled.evidence.target,
            nativeCapabilities: compiled.evidence.nativeCapabilities,
            emulatedCapabilities: compiled.evidence.emulatedCapabilities,
          },
          modelNames: compiled.evidence.modelNames,
          warnings: compiled.evidence.warnings,
        };
      },
    }),
    observe_render: tool({
      description: copy.observeDescription,
      inputSchema: z.object({}),
      execute: async () => {
        emit({ kind: "tool-call", title: `${copy.call} observe_render`, detail: "{}" });
        await new Promise((resolve) => setTimeout(resolve, 500));
        const observation = input.getObservation();
        if (!observation || observation.bundleId !== appliedBundle?.id) throw new Error(copy.noObservation);
        lastObservation = observation;
        emit({ kind: "tool-result", title: copy.observed, detail: copy.observedDetail(observation.renderedFeatures, observation.modelNames.length) });
        return observation;
      },
    }),
  };

  emit({ kind: "thinking", title: `${copy.started} · ${modelId}`, detail: `${provider} · ${runId}` });
  const currentStyleContext = input.currentBundle && input.currentBundle.createdBy !== "baseline"
    ? `\n\nCurrent editable OpenStyle bundle to refine:\n${JSON.stringify(input.currentBundle)}`
    : "";
  const referenceInstruction = input.referenceImage
    ? `\n\nA local reference map named "${input.referenceImage.name}" is attached. Analyze it and explain which visual traits you transferred.`
    : "";
  const composedPrompt = `${input.prompt}${currentStyleContext}${referenceInstruction}`;
  const userMessage: ModelMessage = input.referenceImage
    ? {
        role: "user",
        content: [
          { type: "text", text: composedPrompt },
          { type: "image", image: input.referenceImage.dataUrl, mediaType: input.referenceImage.mediaType },
        ],
      }
    : { role: "user", content: composedPrompt };
  let result;
  try {
    result = await generateText({
      model,
      maxRetries: 0,
      system: SYSTEM_PROMPTS[input.locale],
      messages: [...(input.history ?? []), userMessage],
      tools,
      toolChoice: "auto",
      stopWhen: stepCountIs(10),
      abortSignal: input.abortSignal,
      prepareStep: ({ stepNumber }) => {
        if (stepNumber === 0) {
          return { activeTools: ["inspect_dataset"], toolChoice: { type: "tool", toolName: "inspect_dataset" } };
        }
        if (stepNumber === 1) {
          return { activeTools: ["apply_openstyle_bundle"], toolChoice: { type: "tool", toolName: "apply_openstyle_bundle" } };
        }
        if (appliedBundle && lastObservation?.bundleId !== appliedBundle.id) {
          return { activeTools: ["observe_render"], toolChoice: { type: "tool", toolName: "observe_render" } };
        }
        return { toolChoice: "auto" };
      },
    });
  } catch (error) {
    emit({ kind: "error", title: copy.routeFailed, detail: error instanceof Error ? error.message : String(error) });
    throw error;
  }

  const text = result.text;
  if (text) emit({ kind: "text", title: "Agent", detail: text });
  const steps = result.steps;
  const finalBundle = appliedBundle as OpenStyleMapBundle | null;
  const observedBundle = lastObservation as InstantRenderObservation | null;
  if (!finalBundle) throw new Error(copy.noBundle);
  if (observedBundle?.bundleId !== finalBundle.id) throw new Error(copy.noObservation);
  emit({ kind: "done", title: copy.done, detail: `${steps.length} steps · ${finalBundle.id}` });
  return { runId, bundle: finalBundle, text, steps: steps.length, messages: result.response.messages };
}
