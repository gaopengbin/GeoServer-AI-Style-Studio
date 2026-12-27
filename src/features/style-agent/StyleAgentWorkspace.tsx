import {
  Bot,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minus,
  RefreshCw,
  Rocket,
  Send,
  Settings2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { geoServerCartographyAdapter } from "@/adapters/geoserver/cartography-adapter";
import type { CartographyDraftPreviewResult, CartographySession, CartographyStyleArtifact } from "@/cartography/contracts";
import { openStyleSldCompiler } from "@/cartography/openstyle-sld-compiler";
import {
  CCSWITCH_DEFAULT_BASE_URL,
  completionEndpointUrl,
  completeWithRuntimeConfig,
  describeRoute,
  generateStyleModelWithRuntimeConfig,
  listModelsWithRuntimeConfig,
  normalizeBaseUrl,
} from "@/services/ai/client";
import { runAgentTurn, type AgentEffects, type AgentState, type AgentToolkit, type PreviewMode as AgentPreviewMode } from "./agent-runtime";
import { lastAgentFetchDebug } from "@/services/ai/agent-model";
import type { ModelMessage } from "ai";
import {
  DEEPSEEK_FLASH_MODEL,
  DEEPSEEK_OFFICIAL_BASE_URL,
  exportRuntimeConfigText,
  hasStoredRuntimeConfig,
  importRuntimeConfigText,
  readRuntimeConfig,
  type StoredRuntimeConfig,
  writeRuntimeConfig,
} from "@/services/config/local-config";
import {
  aiSecretKey,
  fallbackAiSecretKey,
  fallbackGeoSecretKey,
  geoserverSecretKey,
  loadRuntimeSecret,
  saveRuntimeSecret,
} from "@/services/config/secrets";
import { listPublishAuditRecords, savePublishAuditRecord } from "@/services/publish-audit";
import { isTauri } from "@/services/tauri";
import type { Layer, PublishRecord, StyleModel } from "@/types";
import { formatSld } from "@/utils/sld-compiler";
import {
  createCredential,
  hasVersionSuffix,
  layerName,
  nextStyleName,
  nowTime,
  readVersionHistory,
  slug,
  summarizeSld,
  summarizeSldDiff,
  validateModelFieldRefs,
  validateSldPreflight,
  writeVersionHistory,
} from "./helpers";
import {
  type ChatAction,
  detectChatAction,
  extractAiRouteMode,
  extractGeoServerAccess,
  extractGeoServerEnv,
  extractGeoServerUsername,
  extractModelCandidate,
  extractOverwriteReason,
  extractStyleName,
  extractUrlCandidate,
  isCancelIntent,
  redactChatSecrets,
} from "./chat-actions";
import {
  ArtifactPanel,
  AiRoutePanel,
  ConnectionStrip,
  DiagnosticsPanel,
  MessagesPanel,
  PreviewPanel,
  RunSummaryPanel,
  ToolRunsPanel,
  VersionHistoryPanel,
} from "./panels";
import type { DiagnosticResult, MessageBlock, PolicyIssue, RunSummary, TimelineMessage, ToolRun, VersionRecord } from "./types";
import type { AppLocale } from "@/i18n/locale";

const viewModeStorageKey = "gisai:style-agent:view-mode";
const selectedLayerStorageKey = "gisai:style-agent:selected-layer";

type PreviewMode = "server" | "draft" | "published";

type GeneratedDraft = {
  layer: Layer;
  model: StyleModel | null;
  artifact: CartographyStyleArtifact;
  sld: string;
  styleName: string;
};

function initialMessages(locale: AppLocale): TimelineMessage[] {
  return [{
    id: "m-hello",
    role: "assistant",
    content: locale === "zh-CN"
      ? "我是你的地图样式 Agent。左侧负责看效果，右侧只保留对话：你描述目标，我连接 GeoServer、调用 AI、生成 SLD，并把结果反馈给你。"
      : "I’m your cartography agent. Describe the result you want; I’ll connect to GeoServer, inspect the data, generate an OpenStyle model and SLD, render it, and report the result.",
    status: "done",
    source: "ai",
  }];
}

function readShowAdvancedPreference() {
  try {
    return localStorage.getItem(viewModeStorageKey) === "advanced";
  } catch {
    return false;
  }
}

function readSelectedLayerPreference() {
  try {
    return localStorage.getItem(selectedLayerStorageKey) ?? "";
  } catch {
    return "";
  }
}

function emptyDiff() {
  return { headline: "暂无可比较的 SLD。", added: [] as string[], removed: [] as string[] };
}

function shortError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** 把工具返回值收敛成 chat 里能显示的一行摘要。 */
function summarizeToolOutput(output: unknown): string {
  if (output == null) return "无返回";
  if (typeof output === "string") return output.length > 200 ? `${output.slice(0, 200)}...` : output;
  if (typeof output !== "object") return String(output);
  const obj = output as Record<string, unknown>;
  // 优先展示常见字段
  const keys = ["ok", "reason", "message", "selected", "styleName", "layerCount", "total", "size", "count", "published", "boundTo", "mode", "styleName"];
  const bits: string[] = [];
  for (const k of keys) {
    if (k in obj) {
      const v = obj[k];
      if (v !== undefined) bits.push(`${k}=${typeof v === "string" ? v : JSON.stringify(v)}`);
    }
    if (bits.length >= 4) break;
  }
  if (bits.length === 0) {
    const raw = JSON.stringify(obj);
    return raw.length > 200 ? `${raw.slice(0, 200)}...` : raw;
  }
  return bits.join(" · ");
}

function actionId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}


function commandThinkingText(action: ChatAction) {
  const labels: Partial<Record<ChatAction, string>> = {
    "connect-geoserver": "我来连接 GeoServer，并加载可用图层。",
    "test-ai": "我来测试当前 AI 路由是否真的可用。",
    "run-diagnostics": "我来跑一遍连接、AI、预览和发布策略诊断。",
    "publish-style": "我来发布当前样式，并绑定到目标图层。",
    "refresh-models": "我来刷新可用模型列表。",
    "refresh-preview": "我来刷新左侧 WMS 预览。",
    "preview-server-style": "我来切换到服务端当前样式预览。",
    "preview-draft-style": "我来切换到草稿预览。",
    "preview-published-style": "我来切换到已发布样式预览。",
    "sync-server-diff": "我来同步服务端样式并更新差异。",
    "run-policy-check": "我来执行发布前策略检查。",
    "show-sld-summary": "我来整理当前 SLD 摘要。",
    "copy-sld": "我来复制当前 SLD。",
    "format-sld": "我来格式化当前 SLD。",
    "review-generated-style": "我来复盘当前生成结果。",
    "confirm-generated-style": "我来确认采用当前生成结果。",
    "select-layer": "我来切换目标图层。",
    "select-model": "我来切换 AI 模型。",
    "select-ai-route": "我来切换 AI 路由模式。",
    "show-status": "我来汇总当前运行状态。",
    "show-help": "我来列出你可以直接对我说的事。",
    "show-layers": "我来读取当前可用图层。",
    "show-layer-schema": "我来读取当前图层字段。",
    "show-feature-samples": "我来读取当前图层样本值。",
    "show-readiness": "我来检查当前是否具备发布条件。",
    "show-setup-guide": "我来打开设置，并说明最短配置路径。",
    "open-secure-credentials": "我来打开凭据设置。",
    "open-advanced": "我来打开设置面板。",
    "export-config": "我来导出运行配置。",
    "import-config": "我来导入运行配置。",
  };
  return labels[action] ?? "我来处理这个操作。";
}

function commandReasoningText(action: ChatAction) {
  const setupActions: ChatAction[] = [
    "set-geoserver-url",
    "set-geoserver-user",
    "set-geoserver-env",
    "set-geoserver-access",
    "set-ai-url",
    "set-style-name",
    "confirm-production",
    "confirm-publish",
    "set-overwrite",
    "set-overwrite-reason",
  ];
  if (setupActions.includes(action)) return "这是配置变更，我会更新本地状态，并只返回一条确认消息。";
  return "我会把详细步骤写入执行日志，主对话里只保留必要结果。";
}

export function StyleAgentWorkspace({ locale, embedded = false }: { locale: AppLocale; embedded?: boolean }) {
  const isZh = locale === "zh-CN";
  const ui = (zh: string, en: string) => (isZh ? zh : en);
  const [config, setConfig] = useState<StoredRuntimeConfig>(() => readRuntimeConfig());
  const [messages, setMessages] = useState<TimelineMessage[]>(() => initialMessages(locale));
  const [toolRuns, setToolRuns] = useState<ToolRun[]>([]);
  const [runSummaries, setRunSummaries] = useState<RunSummary[]>([]);
  const [versionHistory, setVersionHistory] = useState<VersionRecord[]>(() => readVersionHistory());
  const [prompt, setPrompt] = useState(() => ui("为当前图层生成一个现代、清晰、高对比度、适合深色底图的专业地图样式；", "Create a modern, clear, high-contrast professional style for the current layer on a dark basemap."));
  const [layers, setLayers] = useState<Layer[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState(() => readSelectedLayerPreference());
  const [styleName, setStyleName] = useState("ai_generated_style");
  const [styleModel, setStyleModel] = useState<StyleModel | null>(null);
  const [sld, setSld] = useState("");
  const [previousSld, setPreviousSld] = useState("");
  const [serverSld, setServerSld] = useState("");
  const [serverDiffStatus, setServerDiffStatus] = useState(() => ui("尚未同步服务端样式", "Server style not synced"));
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [previewStyle, setPreviewStyle] = useState("");
  const [draftPreviewStyle, setDraftPreviewStyle] = useState("");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("server");
  const [publishedPreviewStyle, setPublishedPreviewStyle] = useState("");
  const [previewCacheBust, setPreviewCacheBust] = useState("");
  const [previewStatus, setPreviewStatus] = useState(() => ui("预览尚未加载", "Preview not loaded"));
  const [geoStatus, setGeoStatus] = useState(() => ui("未连接", "Disconnected"));
  const [aiStatus, setAiStatus] = useState(() => ui("未测试", "Not tested"));
  const [aiModels, setAiModels] = useState<{ id: string; ownedBy?: string }[]>([]);
  const [aiModelsStatus, setAiModelsStatus] = useState(() => ui("模型尚未加载", "Models not loaded"));
  const [publishStatus, setPublishStatus] = useState(() => ui("尚未发布", "Not published"));
  const [auditStatus, setAuditStatus] = useState(() => ui("发布审计尚未加载", "Publishing audit not loaded"));
  const [auditRecords, setAuditRecords] = useState<PublishRecord[]>([]);
  const [lastPublishError, setLastPublishError] = useState("");
  const [publishConfirmed, setPublishConfirmed] = useState(false);
  const [productionConfirmed, setProductionConfirmed] = useState(false);
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [overwriteReason, setOverwriteReason] = useState("");
  const [requireVersionedName, setRequireVersionedName] = useState(true);
  const [policyIssues, setPolicyIssues] = useState<PolicyIssue[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticResult[]>([
    { id: "geoserver", label: ui("GeoServer 连接", "GeoServer connection"), state: "idle", detail: ui("尚未检查", "Not checked") },
    { id: "ai", label: ui("AI 路由", "AI route"), state: "idle", detail: ui("尚未检查", "Not checked") },
    { id: "wms", label: ui("WMS 预览", "WMS preview"), state: "idle", detail: ui("尚未检查", "Not checked") },
    { id: "policy", label: ui("发布策略", "Publishing policy"), state: "idle", detail: ui("尚未检查", "Not checked") },
  ]);
  const [diagnosticStatus, setDiagnosticStatus] = useState(() => ui("尚未运行诊断", "Diagnostics not run"));
  const [configPortabilityStatus, setConfigPortabilityStatus] = useState(() => ui("运行配置导入/导出不会包含密钥", "Runtime config import/export never includes secrets"));
  const [showAdvanced, setShowAdvanced] = useState(() => readShowAdvancedPreference());
  const [busy, setBusy] = useState(false);
  const [secretsRestored, setSecretsRestored] = useState(false);
  const hasSavedRuntimeConfig = useMemo(() => hasStoredRuntimeConfig(), []);

  useEffect(() => {
    const defaultPromptZh = "为当前图层生成一个现代、清晰、高对比度、适合深色底图的专业地图样式；";
    const defaultPromptEn = "Create a modern, clear, high-contrast professional style for the current layer on a dark basemap.";
    setMessages((items) => items.map((message) => message.id === "m-hello" ? initialMessages(locale)[0] : message));
    setPrompt((value) => value === defaultPromptZh || value === defaultPromptEn ? ui(defaultPromptZh, defaultPromptEn) : value);
    setServerDiffStatus((value) => ["尚未同步服务端样式", "Server style not synced"].includes(value) ? ui("尚未同步服务端样式", "Server style not synced") : value);
    setPreviewStatus((value) => ["预览尚未加载", "Preview not loaded"].includes(value) ? ui("预览尚未加载", "Preview not loaded") : value);
    setGeoStatus((value) => ["未连接", "Disconnected"].includes(value) ? ui("未连接", "Disconnected") : value);
    setAiStatus((value) => ["未测试", "Not tested"].includes(value) ? ui("未测试", "Not tested") : value);
    setAiModelsStatus((value) => ["模型尚未加载", "Models not loaded"].includes(value) ? ui("模型尚未加载", "Models not loaded") : value);
    setPublishStatus((value) => ["尚未发布", "Not published"].includes(value) ? ui("尚未发布", "Not published") : value);
    setAuditStatus((value) => ["发布审计尚未加载", "Publishing audit not loaded"].includes(value) ? ui("发布审计尚未加载", "Publishing audit not loaded") : value);
    setDiagnosticStatus((value) => ["尚未运行诊断", "Diagnostics not run"].includes(value) ? ui("尚未运行诊断", "Diagnostics not run") : value);
    setConfigPortabilityStatus((value) => ["运行配置导入/导出不会包含密钥", "Runtime config import/export never includes secrets"].includes(value) ? ui("运行配置导入/导出不会包含密钥", "Runtime config import/export never includes secrets") : value);
    setDiagnostics((items) => items.map((item) => item.state === "idle" ? {
      ...item,
      label: item.id === "geoserver" ? ui("GeoServer 连接", "GeoServer connection") : item.id === "ai" ? ui("AI 路由", "AI route") : item.id === "wms" ? ui("WMS 预览", "WMS preview") : ui("发布策略", "Publishing policy"),
      detail: ui("尚未检查", "Not checked"),
    } : item));
  }, [locale]);
  const startupRestoreRan = useRef(false);
  const pendingAgentTurnId = useRef<string | null>(null);
  const pendingAgentResult = useRef<{
    content: string;
    id: string;
    status: TimelineMessage["status"];
  } | null>(null);
  const lastStylePrompt = useRef("");
  const latestGeneratedDraft = useRef<GeneratedDraft | null>(null);
  // AI SDK 工具循环用的 refs——每次 render 更新 .current，工具 execute 里
  // 通过 toolkit.getState() 读到最新值（避开 React 闭包旧值问题）。
  const chatHistoryRef = useRef<ModelMessage[]>([]);
  const agentStateRef = useRef<AgentState>({
    config: config.ai,
    cartography: {
      source: { adapter: geoServerCartographyAdapter, session: {
        adapterId: geoServerCartographyAdapter.id,
        connection: { base_url: "", username: "", password: "" },
        writePolicy: {
          accessMode: "ro",
          environment: "dev",
          productionConfirmed: false,
          allowOverwrite: false,
          overwriteReason: "",
        },
      } },
      renderer: { adapter: geoServerCartographyAdapter, session: {
        adapterId: geoServerCartographyAdapter.id,
        connection: { base_url: "", username: "", password: "" },
        writePolicy: {
          accessMode: "ro",
          environment: "dev",
          productionConfirmed: false,
          allowOverwrite: false,
          overwriteReason: "",
        },
      } },
      publisher: { adapter: geoServerCartographyAdapter, session: {
        adapterId: geoServerCartographyAdapter.id,
        connection: { base_url: "", username: "", password: "" },
        writePolicy: {
          accessMode: "ro",
          environment: "dev",
          productionConfirmed: false,
          allowOverwrite: false,
          overwriteReason: "",
        },
      } },
      compiler: openStyleSldCompiler,
    },
    layers: [],
    selectedLayer: undefined,
    styleName: "",
    currentSld: "",
    serverSld: "",
    latestDraft: null,
  });
  const agentEffectsRef = useRef<AgentEffects>({
    refreshLayers: () => undefined,
    selectLayer: () => undefined,
    setStyleName: () => undefined,
    setGeneratedDraft: () => undefined,
    setServerSld: () => undefined,
    setDraftPreview: () => undefined,
    setPreviewMode: () => undefined,
    recordPublish: async () => undefined,
    requestApproval: async () => true,
  });
  // 待用户确认的 approval 卡片队列：blockId -> resolve 函数
  const pendingApprovalsRef = useRef<Map<string, (approved: boolean) => void>>(new Map());
  // 本轮 assistant 消息 id——工具 execute 里给这条消息挂 tool-call/approval 块
  const currentAgentTurnMessageRef = useRef<string | null>(null);

  const selectedLayer = useMemo(
    () => layers.find((layer) => layer.id === selectedLayerId),
    [layers, selectedLayerId],
  );

  // 每次 render 都把最新的 state / effects 同步到 refs，工具循环里读的就是这份
  agentStateRef.current = {
    config: config.ai,
    cartography: {
      source: { adapter: geoServerCartographyAdapter, session: cartographySession() },
      renderer: { adapter: geoServerCartographyAdapter, session: cartographySession() },
      publisher: { adapter: geoServerCartographyAdapter, session: cartographySession() },
      compiler: openStyleSldCompiler,
    },
    layers,
    selectedLayer,
    styleName,
    currentSld: sld,
    serverSld,
    latestDraft: latestGeneratedDraft.current,
  };
  agentEffectsRef.current = {
    refreshLayers: (nextLayers) => {
      setLayers(nextLayers);
    },
    selectLayer: (layerId) => {
      setSelectedLayerId(layerId);
      const target = layers.find((l) => l.id === layerId);
      if (target) applySelectedLayer(target);
    },
    setStyleName: (name) => {
      setStyleName(name);
    },
    setGeneratedDraft: (draft) => {
      latestGeneratedDraft.current = draft;
      setDraftPreviewStyle("");
      setStyleModel(draft.model);
      setPreviousSld(sld);
      setSld(draft.sld);
      setStyleName(draft.styleName);
    },
    setServerSld: (nextSld, summary) => {
      setServerSld(nextSld);
      setServerDiffStatus(summary);
    },
    setDraftPreview: (result) => {
      applyDraftPreviewResult(result);
    },
    setPreviewMode: (mode: AgentPreviewMode) => {
      setPreviewMode(mode);
      // 触发 cache bust，让 OL 重新 request 图（否则 STYLES/SLD_BODY 变了但 OL 不知道要 reload）
      setPreviewCacheBust(String(Date.now()));
    },
    recordPublish: async ({ layer, styleName: name, success, overwritten, error }) => {
      if (success) {
        setPublishStatus(`已发布 ${layer.workspace}:${name}`);
        setPublishedPreviewStyle(`${layer.workspace}:${name}`);
        setLastPublishError("");
      } else {
        setLastPublishError(error ?? "发布失败");
        setPublishStatus(`发布失败：${error ?? "未知原因"}`);
      }
      const record: PublishRecord = {
        id: actionId("publish"),
        action: success ? (overwritten ? "update-style" : "create-style") : "publish-style",
        env: config.geoserver.env,
        layer: layerName(layer),
        newStyle: name,
        oldStyle: layer.defaultStyle || "",
        operator: "local-user",
        status: success ? "success" : "failed",
        time: new Date().toISOString(),
      };
      await savePublishAuditRecord(record).catch(() => record);
      setAuditRecords((items) => [record, ...items].slice(0, 8));
      setAuditStatus("发布审计已记录");
    },
    // 默认自动通过；真正带 UI 卡片的 requestApproval 在 runAgentDialogueTurn 里覆盖
    requestApproval: async () => true,
  };

  const aiEndpoint = completionEndpointUrl(config.ai);
  const aiRouteDescription = isZh
    ? describeRoute(config.ai).replace("key delegated to local router", "密钥由本地路由托管")
    : describeRoute(config.ai);
  const aiSecretSource = config.ai.apiKey.trim()
    ? ui("已在本机安全存储", "Stored securely on this device")
    : config.ai.routeMode === "ccswitch"
      ? ui("由 CC-Switch 本地路由托管", "Managed by the local CC-Switch route")
      : ui("未配置", "Not configured");
  const geoserverSecretSource = config.geoserver.password ? ui("已在本机安全存储", "Stored securely on this device") : ui("未配置", "Not configured");
  const sldDiff = useMemo(() => summarizeSldDiff(previousSld, sld), [previousSld, sld]);
  const serverSldDiff = useMemo(() => summarizeSldDiff(serverSld, sld), [serverSld, sld]);

  function pushAssistant(
    content: string,
    status: TimelineMessage["status"] = "done",
    options?: Pick<TimelineMessage, "source" | "reasoning">,
  ) {
    const pendingId = pendingAgentTurnId.current;
    if (pendingId) {
      pendingAgentResult.current = { content, id: pendingId, status };
      setMessages((items) =>
        items.map((item) =>
          item.id === pendingId
            ? {
                ...item,
                content,
                status,
                source: options?.source ?? "ai",
                reasoning: options?.reasoning,
              }
            : item,
        ),
      );
      return pendingId;
    }

    const id = actionId("assistant");
    setMessages((items) => [
      ...items,
      {
        id,
        role: "assistant",
        content,
        status,
        source: options?.source ?? "ai",
        reasoning: options?.reasoning,
      },
    ]);
    return id;
  }

  function pushAssistantThinking(content: string, reasoning?: string) {
    const id = actionId("assistant");
    setMessages((items) => [
      ...items,
      {
        id,
        role: "assistant",
        content,
        status: "thinking",
        source: "ai",
        reasoning,
      },
    ]);
    return id;
  }

  function updateAssistantMessage(
    id: string,
    patch: Partial<Pick<TimelineMessage, "content" | "status" | "source" | "reasoning">>,
  ) {
    setMessages((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item,
      ),
    );
  }

  function removeAssistantMessage(id: string) {
    setMessages((items) => items.filter((item) => item.id !== id));
  }

  function pushUser(content: string) {
    setMessages((items) => [
      ...items,
      { id: actionId("user"), role: "user", content, status: "done", source: "system" },
    ]);
  }

  function canUseAiDialogue() {
    if (!normalizeBaseUrl(config.ai) || !config.ai.model.trim()) return false;
    return Boolean(config.ai.apiKey.trim()) || config.ai.routeMode === "ccswitch";
  }

  function agentContextSummary() {
    return [
      `GeoServer: ${geoStatus}`,
      `AI: ${aiStatus}`,
      `AI route: ${describeRoute(config.ai)}`,
      `Current layer: ${selectedLayer ? layerName(selectedLayer) : "not selected"}`,
      `Preview mode: ${previewMode}`,
      `Style name: ${styleName || "not set"}`,
      `Has generated SLD: ${sld.trim() ? "yes" : "no"}`,
      `Publish status: ${publishStatus}`,
      `Open policy issues: ${policyIssues.length ? policyIssues.map((issue) => issue.title).join("; ") : "none"}`,
    ].join("\n");
  }

  // 旧的"AI 意图分类器 + 回复改写器"整套（planAgentTurnWithAi / rewriteAgentReply /
  // naturalizeAssistantMessage / respondToOpenChat / recentDialogue / completeAgentDialogue /
  // normalizeAiPlan）已删除。自然语言输入统一走 runAgentTurn 工具循环。

  function addToolRun(name: string, description: string, phase?: string) {
    const run: ToolRun = {
      id: actionId("tool"),
      name,
      description,
      phase,
      state: "running",
      startedAt: new Date().toISOString(),
    };
    setToolRuns((items) => [run, ...items].slice(0, 24));
    return run.id;
  }

  function updateToolRun(id: string, patch: Partial<ToolRun>) {
    setToolRuns((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch, completedAt: patch.state ? new Date().toISOString() : item.completedAt } : item)),
    );
  }

  function addRunSummary(summary: Omit<RunSummary, "id" | "completedAt">) {
    setRunSummaries((items) => [
      { ...summary, id: actionId("summary"), completedAt: new Date().toISOString() },
      ...items,
    ].slice(0, 12));
  }

  function updateDiagnostic(id: string, patch: Partial<DiagnosticResult>) {
    setDiagnostics((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function updateConfig(next: StoredRuntimeConfig) {
    setConfig(next);
    writeRuntimeConfig(next);
  }

  function setAdvancedMode(value: boolean) {
    setShowAdvanced(value);
    try {
      localStorage.setItem(viewModeStorageKey, value ? "advanced" : "focus");
    } catch {
      // Ignore preference persistence failures.
    }
  }

  function applySelectedLayer(layer: Layer | undefined) {
    if (layer) {
      const nextName = nextStyleName(layer);
      setStyleName(nextName);
      setPreviewStyle("");
      setDraftPreviewStyle("");
      setPreviewMode("server");
      setPreviewStatus(`已选择图层 ${layerName(layer)}，正在预览服务端当前样式。`);
    }
  }

  function persistSelectedLayer(layerId: string) {
    try {
      localStorage.setItem(selectedLayerStorageKey, layerId);
    } catch {
      // Ignore preference persistence failures.
    }
  }

  function updateSelectedLayer(layerId: string) {
    setSelectedLayerId(layerId);
    applySelectedLayer(layers.find((item) => item.id === layerId));
    persistSelectedLayer(layerId);
  }

  function updateStyleName(value: string) {
    setStyleName(slug(value));
    setPublishConfirmed(false);
    setProductionConfirmed(false);
  }

  function activePreviewStyle() {
    if (previewMode === "published") return publishedPreviewStyle || previewStyle || selectedLayer?.defaultStyle || "";
    if (previewMode === "draft") {
      if (draftPreviewStyle) return draftPreviewStyle;
      return previewStyle || selectedLayer?.defaultStyle || "";
    }
    return selectedLayer?.defaultStyle || "";
  }

  function refreshPreview() {
    setPreviewCacheBust(String(Date.now()));
    setPreviewStatus(selectedLayer ? "正在刷新 WMS 预览。" : "请先选择图层；");
  }

  function setPreviewModeFromChat(mode: PreviewMode) {
    setPreviewMode(mode);
    setPreviewCacheBust(String(Date.now()));
    if (mode === "server") setPreviewStatus("正在预览 GeoServer 当前默认样式；");
    if (mode === "draft") setPreviewStatus(draftPreviewStyle ? `正在预览适配器草稿：${draftPreviewStyle}` : "当前草稿尚无可用渲染产物。");
    if (mode === "published") setPreviewStatus(publishedPreviewStyle ? `正在预览已发布样式：${publishedPreviewStyle}` : "暂无已发布样式；");
  }

  function credential() {
    return createCredential(config);
  }

  function cartographySession(): CartographySession {
    return {
      adapterId: geoServerCartographyAdapter.id,
      connection: credential(),
      writePolicy: {
        accessMode: config.geoserver.mode ?? "rw",
        environment: config.geoserver.env,
        productionConfirmed,
        allowOverwrite,
        overwriteReason,
      },
    };
  }

  function applyDraftPreviewResult(result: CartographyDraftPreviewResult) {
    if (result.status === "ready") {
      setDraftPreviewStyle(result.preview.styleRef);
      setPreviewStatus(`正在预览适配器草稿：${result.preview.styleRef}`);
      return;
    }
    setDraftPreviewStyle("");
    const reason = result.detail || (result.reason === "read-only"
      ? "当前适配器为只读模式，草稿保留在本地。"
      : result.reason === "production-unconfirmed"
        ? "生产环境未确认，未物化草稿预览。"
        : "适配器未生成可用草稿预览。");
    setPreviewStatus(reason);
  }

  async function minimizeWindow() {
    if (isTauri) await getCurrentWindow().minimize();
  }

  async function toggleMaximizeWindow() {
    if (isTauri) await getCurrentWindow().toggleMaximize();
  }

  async function closeWindow() {
    if (isTauri) await getCurrentWindow().close();
  }

  async function updateAiSecret(apiKey: string) {
    setConfig((current) => {
      const next = { ...current, ai: { ...current.ai, apiKey } };
      writeRuntimeConfig(next);
      return next;
    });
    await saveRuntimeSecret(aiSecretKey, fallbackAiSecretKey, apiKey);
  }

  async function updateGeoserverPassword(password: string) {
    setConfig((current) => {
      const next = { ...current, geoserver: { ...current.geoserver, password, hasPassword: Boolean(password) } };
      writeRuntimeConfig(next);
      return next;
    });
    await saveRuntimeSecret(geoserverSecretKey, fallbackGeoSecretKey, password);
  }

  function applyAiRouteMode(routeMode: StoredRuntimeConfig["ai"]["routeMode"]) {
    updateConfig({
      ...config,
      ai: {
        ...config.ai,
        routeMode,
        apiFormat: routeMode === "ccswitch" ? config.ai.apiFormat : "openai-chat",
        apiUrl: routeMode === "ccswitch" && !config.ai.apiUrl ? CCSWITCH_DEFAULT_BASE_URL : config.ai.apiUrl,
      },
    });
  }

  async function connectGeoServer(options?: { silent?: boolean }) {
    const runId = addToolRun("连接 GeoServer", config.geoserver.baseUrl, "GeoServer");
    setBusy(true);
    setGeoStatus("连接；");
    updateDiagnostic("geoserver", { state: "running", detail: "正在连接 GeoServer" });
    try {
      const session = cartographySession();
      const result = await geoServerCartographyAdapter.probe(session);
      if (!result.ok) throw new Error(`HTTP ${result.status}`);
      const loaded = await geoServerCartographyAdapter.listLayers(session);
      setLayers(loaded.layers);
      const layer = loaded.layers.find((item) => item.id === selectedLayerId) ?? loaded.layers[0];
      if (layer) {
        setSelectedLayerId(layer.id);
        applySelectedLayer(layer);
        persistSelectedLayer(layer.id);
      }
      setGeoStatus(`已连。"· ${loaded.layers.length} 图层`);
      setPreviewStatus(layer ? `已加。"${layerName(layer)} 。"WMS 预览。` : "已连接，但没有发现图层；");
      updateDiagnostic("geoserver", { state: "ok", detail: `${loaded.layers.length} 个图层，延迟 ${result.latencyMs}ms` });
      updateToolRun(runId, { state: "done", detail: "GeoServer 连接成功" });
      if (!options?.silent) {
        pushAssistant(
          loaded.layers.length
            ? `GeoServer 已连接，加载。"${loaded.layers.length} 个图层。我已选中 ${layer ? layerName(layer) : "第一个可用图。"}，你现在可以直接描述想要的地图风格。`
            : "GeoServer 已连接，但没有发现可用图层。请在设置里确认工作区和服务状态。",
        );
      }
    } catch (error) {
      const message = shortError(error);
      setGeoStatus("连接失败");
      updateDiagnostic("geoserver", { state: "error", detail: message });
      updateToolRun(runId, { state: "error", detail: message });
      if (!options?.silent) pushAssistant(`GeoServer 连接失败：${message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function refreshAiModels() {
    setAiModelsStatus("正在加载模型");
    try {
      const models = await listModelsWithRuntimeConfig(config.ai);
      setAiModels(models);
      setAiModelsStatus(models.length ? `已加。"${models.length} 个模型` : "路由可用，可手动输入模型；");
      return models;
    } catch (error) {
      const message = shortError(error);
      setAiModelsStatus(message);
      throw error;
    }
  }

  async function testAiRoute() {
    const runId = addToolRun("测试 AI 路由", normalizeBaseUrl(config.ai) || "未配。", "AI");
    setBusy(true);
    setAiStatus("测试；");
    updateDiagnostic("ai", {
      state: "running",
      detail: `正在请求 ${config.ai.apiFormat === "anthropic-messages" ? "Claude Messages" : "OpenAI Chat"}`,
    });
    try {
      const result = await completeWithRuntimeConfig(
        config.ai,
        [
          {
            role: "user",
            content: "用中文回复“路由可用”。",
          },
        ],
        { timeoutSec: 45 },
      );
      const reply = result.content.trim().replace(/\s+/g, " ").slice(0, 80);
      setAiStatus(`可用 · ${config.ai.model || "未选模。"}`);
      updateDiagnostic("ai", { state: "ok", detail: `${describeRoute(config.ai)} · ${reply || "已返。"}` });
      updateToolRun(runId, { state: "done", detail: reply || "AI 路由已返。" });
      pushAssistant(`AI 路由已接通：${describeRoute(config.ai)}：${reply ? `模型返回：${reply}` : "模型已正常返回。"}`);
    } catch (error) {
      const message = shortError(error);
      setAiStatus("测试失败");
      updateDiagnostic("ai", { state: "error", detail: message });
      updateToolRun(runId, { state: "error", detail: message });
      pushAssistant(`AI 路由测试失败：${message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function generateStyleFromPrompt(userPrompt: string): Promise<boolean> {
    if (!selectedLayer) {
      pushAssistant("请先在设置里连接 GeoServer 并选择图层。", "error");
      setAdvancedMode(true);
      return false;
    }

    lastStylePrompt.current = userPrompt;
    const runId = addToolRun("生成 SLD 样式", layerName(selectedLayer), "AI");
    const startedAt = new Date().toISOString();
    const thinkingMessageId = pushAssistantThinking(
      "我正在根据当前图层生成地图样式...",
      `目标图层：${layerName(selectedLayer)}\nAI 路由：${describeRoute(config.ai)}\n流程：读取样本、生成样式模型、编。"SLD、执行发布前检查。`,
    );
    setBusy(true);
    try {
      const session = cartographySession();
      const samples = await geoServerCartographyAdapter.fetchFeatureSamples(session, selectedLayer, 8).catch(() => []);
      const desiredName = slug(styleName || nextStyleName(selectedLayer));
      const result = await generateStyleModelWithRuntimeConfig({
        config: config.ai,
        desiredName,
        layer: selectedLayer,
        prompt: userPrompt,
        samples,
      });
      const validation = openStyleSldCompiler.validateModel(result.model);
      if (!validation.ok) throw new Error(validation.errors.join("\n"));
      const artifact = openStyleSldCompiler.compile(result.model);
      const compiled = artifact.body;
      const issues = [...validateModelFieldRefs(result.model, selectedLayer), ...validateSldPreflight(compiled)];
      setPreviousSld(sld);
      setSld(compiled);
      setStyleModel(result.model);
      setStyleName(desiredName);
      latestGeneratedDraft.current = {
        layer: selectedLayer,
        model: result.model,
        artifact,
        sld: compiled,
        styleName: desiredName,
      };
      const preview = await geoServerCartographyAdapter.prepareDraftPreview(session, selectedLayer, artifact);
      applyDraftPreviewResult(preview);
      setPreviewMode(preview.status === "ready" ? "draft" : "server");
      setPolicyIssues(issues);
      setPublishConfirmed(false);
      setProductionConfirmed(false);
      updateDiagnostic("policy", {
        state: issues.some((issue) => issue.severity === "block") ? "error" : "ok",
        detail: issues.map((issue) => issue.title).join("；"),
      });
      updateToolRun(runId, { state: "done", detail: summarizeSld(compiled, result.model) });
      addRunSummary({
        title: `已生。"${desiredName}`,
        target: layerName(selectedLayer),
        status: "generated",
        detail: summarizeSld(compiled, result.model),
        startedAt,
        toolRunIds: [runId],
      });
      const record: VersionRecord = {
        id: actionId("version"),
        layer: layerName(selectedLayer),
        sld: compiled,
        state: "generated",
        style: desiredName,
        summary: summarizeSld(compiled, result.model),
        time: nowTime(),
      };
      const nextHistory = [record, ...versionHistory].slice(0, 12);
      setVersionHistory(nextHistory);
      writeVersionHistory(nextHistory);
      setSelectedVersionId(record.id);
      updateAssistantMessage(thinkingMessageId, {
        content: `样式草稿已生成：${desiredName}。\n\n${summarizeSld(compiled, result.model)}\n\n${preview.status === "ready" ? "左侧已切到适配器草稿预览。" : `草稿已保留在本地，预览未物化：${preview.detail ?? preview.reason}。`}你可以继续说“发布”“再柔和一点”或“道路线宽减半”。`,
        status: "done",
        source: "ai",
        reasoning: `已完成：AI 生成、SLD 编译、字段校验、发布前策略检查。\n模型路由：${describeRoute(config.ai)}`,
      });
      return true;
    } catch (error) {
      const message = shortError(error);
      updateToolRun(runId, { state: "error", detail: message });
      addRunSummary({
        title: "生成失败",
        target: selectedLayer ? layerName(selectedLayer) : "未选择图层",
        status: "failed",
        detail: message,
        startedAt,
        toolRunIds: [runId],
      });
      updateAssistantMessage(thinkingMessageId, {
        content: `这次生成失败了：${message}\n\n你可以检。"AI 路由。"GeoServer 图层，也可以把需求说得更具体一点让我重试。`,
        status: "error",
        source: "ai",
        reasoning: `AI 生成流程已中断。\n模型路由：${describeRoute(config.ai)}`,
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function publishGeneratedStyle(draft: GeneratedDraft | null = null): Promise<boolean> {
    const targetLayer = draft?.layer ?? selectedLayer;
    const publishSld = draft?.sld ?? sld;
    const publishModel = draft?.model ?? styleModel;
    if (!targetLayer || !publishSld.trim()) {
      pushAssistant("还没有可发布的 SLD。请先生成样式。", "error");
      return false;
    }
    const name = slug(draft?.styleName ?? styleName ?? nextStyleName(targetLayer));
    const issues = runPolicyCheckSync(draft);
    const blockers = issues.filter((issue) => issue.severity === "block");
    if (blockers.length) {
      pushAssistant(`发布被策略检查拦截：${blockers.map((issue) => issue.title).join("；")}`, "error");
      setAdvancedMode(true);
      return false;
    }

    const runId = addToolRun("发布 GeoServer 样式", name, "发布");
    const startedAt = new Date().toISOString();
    setBusy(true);
    try {
      const result = await geoServerCartographyAdapter.publishStyle(cartographySession(), {
        layer: targetLayer,
        styleName: name,
        artifact: { format: "sld-1.0.0", body: publishSld },
        overwriteExisting: allowOverwrite,
        overwriteReason,
      });
      await agentEffectsRef.current.recordPublish({
        layer: targetLayer,
        styleName: name,
        sld: publishSld,
        success: true,
        overwritten: result.overwritten,
      });
      setPreviewStyle(result.publishedStyle);
      setPreviewMode("published");
      setPreviewCacheBust(String(Date.now()));
      setPublishStatus(`已发。"· ${name}`);
      latestGeneratedDraft.current = null;
      setLastPublishError("");
      updateToolRun(runId, { state: "done", detail: `已绑定到 ${layerName(targetLayer)}` });
      addRunSummary({
        title: `已发。"${name}`,
        target: layerName(targetLayer),
        status: "published",
        detail: `已创。"更新 GeoServer 样式并绑定为默认样式。`,
        startedAt,
        toolRunIds: [runId],
      });
      pushAssistant(`已发。"${name}，并绑定。"${layerName(targetLayer)}。左侧预览已切到已发布样式。`);
      return true;
    } catch (error) {
      const message = shortError(error);
      await agentEffectsRef.current.recordPublish({
        layer: targetLayer,
        styleName: name,
        sld: publishSld,
        success: false,
        error: message,
      });
      setLastPublishError(message);
      setPublishStatus("发布失败");
      updateToolRun(runId, { state: "error", detail: message });
      pushAssistant(`发布失败：${message}`, "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function runPolicyCheckSync(draft: GeneratedDraft | null = null) {
    const targetLayer = draft?.layer ?? selectedLayer;
    const targetSld = draft?.sld ?? sld;
    const targetModel = draft?.model ?? styleModel;
    const name = slug(draft?.styleName ?? styleName ?? targetModel?.name ?? nextStyleName(targetLayer));
    const issues: PolicyIssue[] = [];
    if (!targetLayer) {
      issues.push({ id: "missing-layer", severity: "block", title: "未选择图层", detail: "发布前必须选择当前数据源中的真实图层。" });
    }
    if (!targetSld.trim()) {
      issues.push({ id: "missing-sld", severity: "block", title: "缺少 SLD", detail: "请先生成或粘贴 SLD。" });
    }
    if (requireVersionedName && !hasVersionSuffix(name)) {
      issues.push({ id: "version-name", severity: "warn", title: "建议使用版本化样式名", detail: "建议使用 roads_dark_v1 这样的样式名。" });
    }
    if (config.geoserver.env === "prod" && !productionConfirmed) {
      issues.push({ id: "prod-confirm", severity: "block", title: "生产发布未确。", detail: "生产环境发布需要额外确认。" });
    }
    if ((config.geoserver.mode ?? "rw") === "ro") {
      issues.push({ id: "read-only", severity: "block", title: "当前连接为只读", detail: "只读适配器会话禁止草稿物化和正式发布。" });
    }
    if (allowOverwrite && !overwriteReason.trim()) {
      issues.push({ id: "overwrite-reason", severity: "block", title: "缺少覆盖原因", detail: "允许覆盖已有样式时必须填写覆盖原因。" });
    }
    if (!publishConfirmed) {
      issues.push({ id: "target-confirm", severity: "block", title: "发布目标未确。", detail: "发布前必须确认目标图层和样式名。" });
    }
    issues.push(...validateModelFieldRefs(targetModel, targetLayer), ...validateSldPreflight(targetSld));
    setPolicyIssues(issues);
    return issues;
  }

  async function runPolicyCheck() {
    const issues = runPolicyCheckSync();
    const blockers = issues.filter((issue) => issue.severity === "block").length;
    updateDiagnostic("policy", {
      state: blockers ? "error" : "ok",
      detail: blockers ? `${blockers} 个阻塞项` : "策略检查通过",
    });
    pushAssistant(blockers ? `策略检查发。"${blockers} 个阻塞项。` : "策略检查通过；");
  }

  async function syncServerStyleDiff() {
    if (!selectedLayer || !styleName) {
      pushAssistant("请先选择图层并生成或指定样式名，再同步服务端样式差异。", "error");
      return;
    }
    setBusy(true);
    try {
      const body = (await geoServerCartographyAdapter.readStyle(
        cartographySession(),
        selectedLayer,
        slug(styleName),
      )).body;
      setServerSld(body);
      setServerDiffStatus("已同步服务端样式差异");
      pushAssistant("已同步服务端 SLD，差异结果已更新到设置面板；");
    } catch (error) {
      const message = shortError(error);
      setServerSld("");
      setServerDiffStatus(message);
      if (/404|not\s*found|不存在|not exist/i.test(message)) {
        pushAssistant(
          sld.trim() || latestGeneratedDraft.current
            ? `服务端还没有 ${slug(styleName)}。如果你要发布，我会创建这个 GeoServer 样式并绑定到 ${layerName(selectedLayer)}。`
            : `服务端还没有 ${slug(styleName)}，而且当前还没有可发布的 SLD。你可以直接描述要生成的样式。`,
          "error",
        );
        return;
      }
      pushAssistant(`同步服务端样式失败：${message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function runDiagnostics() {
    setDiagnosticStatus("正在运行诊断");
    await connectGeoServer();
    await testAiRoute();
    runPolicyCheckSync();
    updateDiagnostic("wms", {
      state: config.geoserver.baseUrl && selectedLayer ? "ok" : "warn",
      detail: config.geoserver.baseUrl && selectedLayer ? "OpenLayers WMS 图层已配。" : "尚无可预览图。",
    });
    setDiagnosticStatus("诊断完成");
    pushAssistant("诊断完成。GeoServer、AI 路由、WMS 预览和发布策略的详细结果已更新到设置面板；");
  }

  function formatSldArtifact() {
    if (!sld.trim()) {
      pushAssistant("还没有可复制的 SLD。先让我生成一个样式草稿。", "error");
      return;
    }
    setSld(formatSld(sld));
  }

  function updateSldArtifact(value: string) {
    setSld(value);
    setPolicyIssues(validateSldPreflight(value));
  }

  async function copySldArtifact() {
    if (!sld.trim()) return;
    await navigator.clipboard.writeText(sld);
    pushAssistant("SLD 已复制到剪贴板；");
  }

  function restoreVersion(record: VersionRecord) {
    if (!record.sld) return;
    setSelectedVersionId(record.id);
    setStyleName(record.style);
    setPreviousSld(sld);
    setSld(record.sld);
    setDraftPreviewStyle("");
    setPreviewMode("server");
    if (selectedLayer) {
      void geoServerCartographyAdapter
        .prepareDraftPreview(cartographySession(), selectedLayer, { format: "sld-1.0.0", body: record.sld })
        .then((result) => {
          applyDraftPreviewResult(result);
          if (result.status === "ready") setPreviewMode("draft");
        });
    }
    pushAssistant(`已恢复版本：${record.style}。适配器会在允许写入时重新物化草稿预览。`);
  }

  function useDeepSeekOfficial() {
    updateConfig({
      ...config,
      ai: {
        ...config.ai,
        routeMode: "openai-compatible",
        apiFormat: "openai-chat",
        apiUrl: DEEPSEEK_OFFICIAL_BASE_URL,
        model: DEEPSEEK_FLASH_MODEL,
      },
    });
    setAiStatus(`已选择 · ${DEEPSEEK_FLASH_MODEL}`);
  }

  async function exportRuntimeConfig() {
    const text = exportRuntimeConfigText(config);
    await navigator.clipboard.writeText(text);
    setConfigPortabilityStatus("配置已复制到剪贴板，密钥未包含在；");
  }

  async function importRuntimeConfig() {
    const text = window.prompt("粘贴导出的运行配置 JSON");
    if (!text) return;
    const next = importRuntimeConfigText(text, config);
    updateConfig(next);
    setConfigPortabilityStatus("配置已导入，密钥保持当前本机设置");
  }

  function showHelp() {
    pushAssistant(
      [
        "你可以像 Agent 编程一样直接说需求，例如：把道路做得更清晰，水系用柔和蓝色，建筑降低存在感。",
        "",
        "常用指令：连接 GeoServer、测试 AI、运行诊断、图层列表、切换图层、字段列表、样本值。",
        "生成后可以继续说：发布、策略检查、复制 SLD、格式化 SLD、查看状态。",
        "模型与路由可以说：切换模型 claude-sonnet-4-6、切换模型 gpt-4.1、切换到 CC-Switch、使用 OpenAI-compatible。",
      ].join("\n"),
    );
  }

  function showStatus() {
    pushAssistant(
      [
        `GeoServer：${geoStatus}`,
        `AI：${aiStatus}：${describeRoute(config.ai)}）`,
        `当前图层：${selectedLayer ? layerName(selectedLayer) : "未选择"}`,
        `样式名称：${styleName || "未命。"}`,
        `生成状态：${sld.trim() ? summarizeSld(sld, styleModel) : "尚未生成 SLD"}`,
        `发布状态：${publishStatus}`,
      ].join("\n"),
    );
  }

  function showReadiness() {
    const issues = runPolicyCheckSync();
    const blockers = issues.filter((issue) => issue.severity === "block");
    const warnings = issues.filter((issue) => issue.severity === "warn");
    pushAssistant(
      [
        blockers.length ? `阻塞项：${blockers.map((issue) => issue.title).join("；")}` : "阻塞项：。",
        warnings.length ? `提醒：${warnings.map((issue) => issue.title).join("；")}` : "提醒：无",
        selectedLayer ? `目标图层：${layerName(selectedLayer)}` : "目标图层：未选择",
        sld.trim() ? `SLD：${summarizeSld(sld, styleModel)}` : "SLD：尚未生。",
      ].join("\n"),
      blockers.length ? "error" : "done",
    );
  }

  function selectLayerFromText(text: string) {
    if (!layers.length) {
      pushAssistant("还没有加载图层。请先发送“连接 GeoServer”或在设置里连接。", "error");
      setAdvancedMode(true);
      return;
    }
    const value = text.toLowerCase();
    const layer = layers.find((item) => {
      const full = layerName(item).toLowerCase();
      return value.includes(full) || value.includes(item.name.toLowerCase()) || value.includes(item.id.toLowerCase());
    });
    if (!layer) {
      pushAssistant(`没有匹配到图层。\n可用图层：${layers.slice(0, 12).map(layerName).join("；")}${layers.length > 12 ? "..." : ""}`, "error");
      return;
    }
    updateSelectedLayer(layer.id);
    pushAssistant(`已切换到图层：${layerName(layer)}。`);
  }

  async function showLayerSchema() {
    if (!selectedLayer) {
      pushAssistant("请先选择图层，再查看字段列表。", "error");
      setAdvancedMode(true);
      return;
    }
    setBusy(true);
    try {
      const schema = await geoServerCartographyAdapter.describeLayer(cartographySession(), selectedLayer);
      const fields = schema.attributes
        .slice(0, 24)
        .map((field) => `- ${field.name}：${field.type}${field.nillable ? "" : "，必。"}`)
        .join("\n");
      pushAssistant(`图层字段：${schema.typeName}\n${fields || "未返回字段。"}${schema.attributes.length > 24 ? "\n..." : ""}`);
    } catch (error) {
      pushAssistant(`读取字段失败：${shortError(error)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function showFeatureSamples() {
    if (!selectedLayer) {
      pushAssistant("请先选择图层，再查看样本值。", "error");
      setAdvancedMode(true);
      return;
    }
    setBusy(true);
    try {
      const samples = await geoServerCartographyAdapter.fetchFeatureSamples(cartographySession(), selectedLayer, 5);
      if (!samples.length) {
        pushAssistant("WFS 未返回可用样本；");
        return;
      }
      pushAssistant(
        samples
          .map((sample, index) => `样本 ${index + 1}：${JSON.stringify(sample).slice(0, 500)}`)
          .join("\n"),
      );
    } catch (error) {
      pushAssistant(`读取样本失败：${shortError(error)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  // 旧的短回复识别（isAffirmIntent/isRejectIntent/normalizeShortReply）+
  // pending intent 追踪（runPendingIntentIfMatched/executePendingIntent）+
  // AI 分类分派器（executeAiPlannedTurn）全部删除。用户"发布"/"确认"这类短句
  // 现在由 runAgentTurn 里的模型自己在对话上下文中理解，工具循环里若判断该
  // 发布就直接调 publish_style；用户想取消，也是自然回复"算了"就行。

  /** 往指定消息追加或更新 blocks 数组里的一条 block（按 block.id 匹配）。 */
  function upsertMessageBlock(messageId: string, block: MessageBlock) {
    setMessages((items) =>
      items.map((item) => {
        if (item.id !== messageId) return item;
        const blocks = item.blocks ? [...item.blocks] : [];
        const idx = blocks.findIndex((b) => b.id === block.id);
        if (idx >= 0) blocks[idx] = block;
        else blocks.push(block);
        return { ...item, blocks };
      }),
    );
  }

  /** 更新指定消息某个 block 的部分字段（用于工具 running → done 的过渡） */
  function patchMessageBlock(messageId: string, blockId: string, patch: Partial<MessageBlock>) {
    setMessages((items) =>
      items.map((item) => {
        if (item.id !== messageId) return item;
        if (!item.blocks) return item;
        const blocks = item.blocks.map((b) => (b.id === blockId ? ({ ...b, ...patch } as MessageBlock) : b));
        return { ...item, blocks };
      }),
    );
  }

  /** UI 侧：用户点了确认卡片的按钮时被 MessagesPanel 调用。 */
  function handleApprovalDecision(messageId: string, blockId: string, decision: "approved" | "denied") {
    patchMessageBlock(messageId, blockId, { status: decision });
    const resolver = pendingApprovalsRef.current.get(blockId);
    if (resolver) {
      resolver(decision === "approved");
      pendingApprovalsRef.current.delete(blockId);
    }
  }

  /**
   * 跑一轮自然语言对话。所有工具执行、SLD 生成、发布都在 agent-runtime 里发生；
   * 组件只负责通过 toolkit.effects 把结果同步进 React 状态。
   */
  async function runAgentDialogueTurn(userText: string) {
    if (!canUseAiDialogue()) {
      pushAssistant(
        ui("AI 路由还不可用。先在设置里接通 CC-Switch 或 OpenAI-compatible 路由，我才能开始工具循环。", "The AI route is unavailable. Connect CC-Switch or an OpenAI-compatible route in Settings before starting the tool loop."),
        "error",
      );
      return;
    }

    // 空 content——Reasoning 卡片会顶着显示 "AI 正在思考"，等 stream 出真文本再填
    const assistantId = pushAssistantThinking(
      "",
      ui("启动工具循环，模型会按需调用 connect_source/select_layer/generate_style/publish_style。", "Starting the tool loop. The model will call connect_source, select_layer, generate_style, and publish_style as needed."),
    );
    currentAgentTurnMessageRef.current = assistantId;

    let streamed = "";
    setBusy(true);

    // 为当前轮设置一个 approval effect，让工具能挂卡片到 assistantId 上并等待用户点击
    const originalEffects = agentEffectsRef.current;
    agentEffectsRef.current = {
      ...originalEffects,
      requestApproval: (params) =>
        new Promise<boolean>((resolve) => {
          const blockId = actionId("approval");
          pendingApprovalsRef.current.set(blockId, resolve);
          upsertMessageBlock(assistantId, {
            type: "approval",
            id: blockId,
            title: params.title,
            description: params.description,
            details: params.details,
            status: "pending",
          });
        }),
    };

    const toolkit: AgentToolkit = {
      getState: () => agentStateRef.current,
      effects: agentEffectsRef.current,
    };

    try {
      const newMessages = await runAgentTurn({
        toolkit,
        history: chatHistoryRef.current,
        userInput: userText,
        locale,
        callbacks: {
          onTextDelta: (delta) => {
            streamed += delta;
            updateAssistantMessage(assistantId, {
              // 别塞 "..." 占位——空字符串时 Reasoning 卡片自己 shimmer
              content: streamed,
              status: "thinking",
              source: "ai",
            });
          },
          onToolCall: ({ toolName, toolCallId, input }) => {
            addToolRun(ui(`AI 工具：${toolName}`, `AI tool: ${toolName}`), `call ${toolCallId}`, "Agent");
            const inputPreview = input && typeof input === "object" ? JSON.stringify(input).slice(0, 160) : String(input ?? "");
            upsertMessageBlock(assistantId, {
              type: "tool-call",
              id: toolCallId,
              toolName,
              inputPreview,
              state: "running",
            });
          },
          onToolResult: ({ toolCallId, output }) => {
            const summary = summarizeToolOutput(output);
            patchMessageBlock(assistantId, toolCallId, { state: "done", outputSummary: summary });
          },
          onToolError: ({ toolCallId, toolName, error }) => {
            const message = error instanceof Error ? error.message : String(error);
            addToolRun(ui(`AI 工具错误：${toolName ?? "?"}`, `AI tool error: ${toolName ?? "?"}`), message, "Agent");
            if (toolCallId) patchMessageBlock(assistantId, toolCallId, { state: "error", errorMessage: message });
          },
          onFinish: () => {
            // no-op；final text 已在 onTextDelta 累积
          },
        },
      });

      chatHistoryRef.current = [
        ...chatHistoryRef.current,
        { role: "user", content: userText } as ModelMessage,
        ...newMessages,
      ].slice(-40);

      updateAssistantMessage(assistantId, {
        content: streamed.trim() || ui("已完成本轮。", "This turn is complete."),
        status: "done",
        source: "ai",
      });
    } catch (error) {
      // 把错误对象的所有可读字段都展开，方便直接看到根因（比如 provider fetch 401、CORS、JSON 结构错等）
      const parts: string[] = [];
      if (error instanceof Error) {
        parts.push(`${error.name}: ${error.message}`);
        const anyError = error as unknown as Record<string, unknown>;
        for (const key of ["cause", "status", "statusText", "url", "data", "responseBody", "reason"]) {
          const value = anyError[key];
          if (value !== undefined) parts.push(`${key}: ${typeof value === "string" ? value : JSON.stringify(value).slice(0, 400)}`);
        }
      } else {
        parts.push(String(error));
      }
      // 附上最后一次 AI SDK fetch 的诊断（url / status / response body preview）
      const d = lastAgentFetchDebug;
      if (d.url) {
        parts.push("");
        parts.push("--- Last AI fetch ---");
        parts.push(`${d.method} ${d.url}`);
        parts.push(`status: ${d.status ?? "?"} ${d.statusText ?? ""}`);
        if (d.requestHeaders) {
          const redacted = { ...d.requestHeaders };
          for (const k of Object.keys(redacted)) {
            if (/authorization|api-?key|x-api-key/i.test(k)) redacted[k] = "***";
          }
          parts.push(`req headers: ${JSON.stringify(redacted)}`);
        }
        if (d.requestBodyPreview) parts.push(`req body: ${d.requestBodyPreview}`);
        if (d.responseHeaders) parts.push(`resp headers: ${JSON.stringify(d.responseHeaders)}`);
        if (d.responseBodyPreview) parts.push(`resp body: ${d.responseBodyPreview}`);
        if (d.error) parts.push(`fetch error: ${d.error}`);
      }
      updateAssistantMessage(assistantId, {
        content: `${ui("本轮工具循环失败", "The tool loop failed")}:\n\n${parts.join("\n")}`,
        status: "error",
        source: "ai",
      });
      // 同时打到 console，方便复制
      console.error("[runAgentDialogueTurn] failed", error, { lastFetch: lastAgentFetchDebug });
    } finally {
      setBusy(false);
      // 清掉本轮未 resolve 的 approval（异常路径下工具没走到 resolve）
      pendingApprovalsRef.current.forEach((resolve) => resolve(false));
      pendingApprovalsRef.current.clear();
      currentAgentTurnMessageRef.current = null;
      // 恢复 effects 里的 requestApproval 为默认
      agentEffectsRef.current = { ...agentEffectsRef.current, requestApproval: async () => true };
    }
  }

  async function handleChatAction(text: string) {
    // 斜杠命令走 command 分支（UI 按钮走这里）；其它都进 runAgentTurn 工具循环
    const slashAction = text.trim().startsWith("/") ? detectChatAction(text) : null;
    if (!slashAction) {
      await runAgentDialogueTurn(text);
      return;
    }

    const action = slashAction;
    const turnId = pushAssistantThinking(commandThinkingText(action), commandReasoningText(action));
    pendingAgentTurnId.current = turnId;
    pendingAgentResult.current = null;

    try {
      switch (action) {
        case "connect-geoserver":
          await connectGeoServer();
          return;
      case "test-ai":
        await testAiRoute();
        return;
      case "run-diagnostics":
        await runDiagnostics();
        return;
      case "publish-style":
        await publishGeneratedStyle(latestGeneratedDraft.current);
        return;
      case "refresh-models": {
        setBusy(true);
        try {
          const models = await refreshAiModels();
          pushAssistant(
            models.length
              ? `已刷新模型列表：${models.slice(0, 12).map((model) => model.id).join("；")}`
              : "CC-Switch 已连接，但未暴露模型列表。可直接输入路由模型名，例如 claude-sonnet-4-6 或 gpt-4.1。",
          );
        } catch (error) {
          pushAssistant(`刷新模型失败：${shortError(error)}`, "error");
        } finally {
          setBusy(false);
        }
        return;
      }
      case "refresh-preview":
        refreshPreview();
        pushAssistant("已刷新左侧 WMS 预览。");
        return;
      case "preview-server-style":
        setPreviewModeFromChat("server");
        pushAssistant("已切换为服务端当前样式预览；");
        return;
      case "preview-draft-style":
        setPreviewModeFromChat("draft");
        pushAssistant(sld ? "已切换为草稿预览模式。" : "还没有生成草稿 SLD。", sld ? "done" : "error");
        return;
      case "preview-published-style":
        setPreviewModeFromChat("published");
        pushAssistant(publishedPreviewStyle ? `已切换为已发布样式：${publishedPreviewStyle}` : "还没有已发布样式。", publishedPreviewStyle ? "done" : "error");
        return;
      case "sync-server-diff":
        await syncServerStyleDiff();
        return;
      case "run-policy-check":
        await runPolicyCheck();
        return;
      case "show-sld-summary":
        pushAssistant(sld.trim() ? summarizeSld(sld, styleModel) : "还没有生成 SLD。");
        return;
      case "copy-sld":
        await copySldArtifact();
        return;
      case "format-sld":
        formatSldArtifact();
        pushAssistant(sld.trim() ? "SLD 已格式化。" : "还没有可格式化的 SLD。", sld.trim() ? "done" : "error");
        return;
      case "review-generated-style":
        pushAssistant(sld.trim() ? `当前生成结果：\n${summarizeSld(sld, styleModel)}\n样式名：${styleName}` : "还没有生成结果；");
        return;
      case "confirm-generated-style":
        setPublishConfirmed(true);
        pushAssistant("已确认采用当前生成结果；");
        return;
      case "select-layer":
        selectLayerFromText(text);
        return;
      case "select-model": {
        const model = extractModelCandidate(text);
        if (!model) {
          pushAssistant("没有识别到模型名称。示例：切换模型 claude-sonnet-4-6 或切换模型 gpt-4.1", "error");
          return;
        }
        updateConfig({ ...config, ai: { ...config.ai, model } });
        setAiStatus(`已选择 · ${model}`);
        pushAssistant(`已切换模型：${model}`);
        return;
      }
      case "select-ai-route": {
        const routeMode = extractAiRouteMode(text);
        if (!routeMode) {
          pushAssistant("没有识别到路由模式。可发送“切换到 CC-Switch”或“使用 OpenAI-compatible”。", "error");
          return;
        }
        applyAiRouteMode(routeMode);
        pushAssistant(`已切。"AI 路由模式：${routeMode === "ccswitch" ? "CC-Switch" : "OpenAI 兼容"}`);
        return;
      }
      case "set-geoserver-url": {
        const url = extractUrlCandidate(text);
        if (!url) {
          pushAssistant("没有识别到 GeoServer URL。示例：设置 GeoServer http://localhost:8080/geoserver", "error");
          return;
        }
        updateConfig({ ...config, geoserver: { ...config.geoserver, baseUrl: url } });
        setGeoStatus("已更新连接地址");
        pushAssistant(`GeoServer 地址已更新：${url}`);
        return;
      }
      case "set-geoserver-user": {
        const username = extractGeoServerUsername(text);
        if (!username) {
          pushAssistant("没有识别到用户名。示例：设置 GeoServer 用户 admin", "error");
          return;
        }
        updateConfig({ ...config, geoserver: { ...config.geoserver, username } });
        pushAssistant(`GeoServer 用户名已更新：${username}`);
        return;
      }
      case "set-geoserver-env": {
        const env = extractGeoServerEnv(text);
        if (!env) {
          pushAssistant("没有识别到环境，可用 dev / test / demo / prod。", "error");
          return;
        }
        updateConfig({ ...config, geoserver: { ...config.geoserver, env } });
        pushAssistant(`GeoServer 环境已切换为：${env}`);
        return;
      }
      case "set-geoserver-access": {
        const access = extractGeoServerAccess(text);
        if (!access) {
          pushAssistant("没有识别到权限模式，可发送“设置 GeoServer 只读”或“设置 GeoServer 读写”。", "error");
          return;
        }
        updateConfig({ ...config, geoserver: { ...config.geoserver, mode: access } });
        pushAssistant(`GeoServer 权限模式已切换为：${access === "ro" ? "只读" : "读写"}`);
        return;
      }
      case "set-ai-url": {
        const url = extractUrlCandidate(text);
        if (!url) {
          pushAssistant("没有识别到 AI 路由地址。示例：设置 AI 路由 http://127.0.0.1:15721/v1", "error");
          return;
        }
        updateConfig({ ...config, ai: { ...config.ai, apiUrl: url } });
        setAiStatus("已更新路由地址");
        pushAssistant(`AI 路由地址已更新：${url}`);
        return;
      }
      case "set-style-name": {
        const name = extractStyleName(text);
        if (!name) {
          pushAssistant("没有识别到样式名称。示例：设置样式 roads_dark_v1", "error");
          return;
        }
        updateStyleName(name);
        pushAssistant(`样式名称已更新：${slug(name)}`);
        return;
      }
      case "confirm-production":
        setProductionConfirmed(!isCancelIntent(text));
        pushAssistant(isCancelIntent(text) ? "已取消生产发布确认。" : "已确认生产环境发布；");
        return;
      case "confirm-publish":
        setPublishConfirmed(!isCancelIntent(text));
        pushAssistant(isCancelIntent(text) ? "已取消发布目标确认。" : "已确认发布目标；");
        return;
      case "set-overwrite":
        setAllowOverwrite(!isCancelIntent(text));
        pushAssistant(isCancelIntent(text) ? "已关闭覆盖已有样式。" : "已允许覆盖已有 GeoServer 样式。");
        return;
      case "set-overwrite-reason": {
        const reason = extractOverwriteReason(text);
        if (!reason) {
          pushAssistant("没有识别到覆盖原因。示例：覆盖原因 approved style update", "error");
          return;
        }
        setOverwriteReason(reason);
        pushAssistant("覆盖原因已记录；");
        return;
      }
      case "show-status":
        showStatus();
        return;
      case "show-run-summaries":
        pushAssistant(
          runSummaries.length
            ? runSummaries.map((item) => `${item.title} / ${item.status} / ${item.detail}`).join("\n")
            : "暂无运行摘要。",
        );
        return;
      case "show-help":
        showHelp();
        return;
      case "show-layers":
        pushAssistant(layers.length ? `可用图层：\n${layers.map(layerName).join("\n")}` : "还没有加载图层。请先连接 GeoServer。");
        return;
      case "show-layer-schema":
        await showLayerSchema();
        return;
      case "show-feature-samples":
        await showFeatureSamples();
        return;
      case "show-readiness":
        showReadiness();
        return;
      case "show-setup-guide":
        setAdvancedMode(true);
        pushAssistant("已打开设置。先配置 GeoServer 地址/账号，再配置 CC-Switch 或 OpenAI 兼容路由，然后点击连接和测试。");
        return;
      case "open-secure-credentials":
        setAdvancedMode(true);
        pushAssistant("密钥和密码请在设置页填写。对话里识别到的敏感内容不会直接保存；");
        return;
      case "open-advanced":
        setAdvancedMode(true);
        pushAssistant("已打开设置页；");
        return;
      case "export-config":
        await exportRuntimeConfig();
        pushAssistant("运行配置已复制到剪贴板，密钥不会导出；");
        return;
      case "import-config":
        await importRuntimeConfig();
        pushAssistant("配置导入流程已完成或已取消；");
        return;
        default:
          await generateStyleFromPrompt(text);
      }
    } finally {
      pendingAgentTurnId.current = null;
      pendingAgentResult.current = null;
    }
  }

  function handleComposerSubmit(message: { text: string }) {
    const text = message.text.trim();
    if (!text || busy) return;
    pushUser(redactChatSecrets(text));
    setPrompt("");
    void handleChatAction(text);
  }

  useEffect(() => {
    let cancelled = false;
    async function restoreSecrets() {
      const [apiKey, geoserverPassword] = await Promise.all([
        loadRuntimeSecret(aiSecretKey, fallbackAiSecretKey),
        loadRuntimeSecret(geoserverSecretKey, fallbackGeoSecretKey),
      ]);
      if (cancelled) return;
      setConfig((current) => ({
        ...current,
        ai: { ...current.ai, apiKey: apiKey ?? "" },
        geoserver: { ...current.geoserver, password: geoserverPassword ?? "", hasPassword: Boolean(geoserverPassword) },
      }));
      setSecretsRestored(true);
    }
    void restoreSecrets();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!secretsRestored || startupRestoreRan.current || !hasSavedRuntimeConfig) return;
    startupRestoreRan.current = true;
    if (config.geoserver.baseUrl) void connectGeoServer({ silent: true });
    if (normalizeBaseUrl(config.ai)) void refreshAiModels().catch(() => undefined);
  }, [config, hasSavedRuntimeConfig, secretsRestored]);

  useEffect(() => {
    let cancelled = false;
    async function loadAudit() {
      if (!isTauri) {
        setAuditStatus("桌面端可记录发布审计");
        return;
      }
      try {
        const records = await listPublishAuditRecords(8);
        if (!cancelled) {
          setAuditRecords(records);
          setAuditStatus(records.length ? `已加。"${records.length} 条发布审计` : "暂无发布审计");
        }
      } catch (error) {
        if (!cancelled) setAuditStatus(shortError(error));
      }
    }
    void loadAudit();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className={`workspace ${showAdvanced ? "settings-open" : ""} ${embedded ? "platform-embedded" : ""}`}>
      {!embedded ? <header className="desktop-titlebar" data-tauri-drag-region>
        <div className="titlebar-brand" data-tauri-drag-region>
          <span className="traffic-dot red" />
          <span className="traffic-dot yellow" />
          <span className="traffic-dot green" />
          <strong data-tauri-drag-region>GeoServer AI Style Studio</strong>
          <em data-tauri-drag-region>{ui("地图预览 · Agent 对话 · 中文优先", "Map preview · Agent workflow · OpenStyle pipeline")}</em>
        </div>
        <div className="titlebar-meta" data-tauri-drag-region>
          <span className={layers.length ? "ready" : ""}>{layers.length ? ui(`${layers.length} 图层`, `${layers.length} layers`) : ui("未连接", "Disconnected")}</span>
          <span className={normalizeBaseUrl(config.ai) ? "ready" : ""}>
            {config.ai.routeMode === "ccswitch" ? "CC-Switch" : "OpenAI-compatible"}
          </span>
        </div>
        <div className="window-controls">
          <button type="button" aria-label={ui("打开设置", "Open settings")} onClick={() => setAdvancedMode(true)}>
            <Settings2 size={14} />
          </button>
          <button type="button" aria-label={ui("最小化", "Minimize")} onClick={() => void minimizeWindow()}>
            <Minus size={14} />
          </button>
          <button type="button" aria-label={ui("最大化", "Maximize")} onClick={() => void toggleMaximizeWindow()}>
            <Maximize2 size={13} />
          </button>
          <button type="button" aria-label={ui("关闭", "Close")} className="close" onClick={() => void closeWindow()}>
            <X size={14} />
          </button>
        </div>
      </header> : null}

      <ResizablePanelGroup direction="horizontal" className="workspace-main">
        <ResizablePanel defaultSize="66%" minSize="560px">
          <section className="preview-pane">
            <PreviewPanel
              activeStyle={activePreviewStyle()}
              baseUrl={config.geoserver.baseUrl}
              credential={selectedLayer ? credential() : undefined}
              draftAvailable={Boolean(draftPreviewStyle)}
              geoStatus={geoStatus}
              layer={selectedLayer}
              mode={previewMode}
              modes={[
                { id: "server", label: ui("服务端", "Server") },
                { id: "draft", label: ui("草稿", "Draft") },
                { id: "published", label: ui("已发布", "Published") },
              ]}
              onModeChange={setPreviewModeFromChat}
              onRefresh={refreshPreview}
              previewStatus={previewStatus}
              publishedStyle={publishedPreviewStyle}
              refreshKey={previewCacheBust}
              locale={locale}
            />
          </section>
        </ResizablePanel>

        <ResizableHandle />

        <ResizablePanel defaultSize="34%" minSize="390px" maxSize="560px">
          <aside className="chat-pane">
            <section className="chat-header">
              <div className="agent-orb">
                <Bot size={18} />
              </div>
              <div>
                <span>{ui("AI 配图 Agent", "Cartography Agent")}</span>
                <strong>{selectedLayer ? layerName(selectedLayer) : ui("先连接 GeoServer，然后直接描述你要的地图风格", "Connect GeoServer, then describe the map style you want")}</strong>
              </div>
              <div className="chat-header-actions">
                <em className={busy ? "working" : "idle"}>{busy ? ui("执行中", "Running") : ui("待命", "Ready")}</em>
                {embedded ? (
                  <button type="button" aria-label={ui("打开模型设置", "Open model settings")} onClick={() => setAdvancedMode(true)}>
                    <Settings2 size={15} />
                  </button>
                ) : null}
              </div>
            </section>

            <MessagesPanel messages={messages} onApprovalDecision={handleApprovalDecision} locale={locale} />

            <PromptInput className="composer" onSubmit={handleComposerSubmit}>
              <PromptInputTextarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder={ui("直接描述你想要的地图效果，例如：道路更清晰、水系用柔和蓝色、建筑降低存在感...", "Describe the map you want, for example: clearer roads, softer blue water, and quieter buildings...")}
              />
              <PromptInputFooter className="composer-footer">
                <PromptInputTools />
                <PromptInputSubmit
                  disabled={busy || !prompt.trim()}
                  status={busy ? "submitted" : "ready"}
                  aria-label={busy ? ui("AI 正在生成", "AI is generating") : ui("发送", "Send")}
                >
                  {busy ? <Loader2 className="spin" size={18} /> : <Send size={18} />}
                </PromptInputSubmit>
              </PromptInputFooter>
            </PromptInput>
          </aside>
        </ResizablePanel>
      </ResizablePanelGroup>

      {showAdvanced ? (
        <section className="settings-overlay" aria-label={ui("设置面板", "Settings panel")}>
          <button
            type="button"
            className="settings-backdrop"
            aria-label={ui("关闭设置", "Close settings")}
            onClick={() => setAdvancedMode(false)}
          />
          <aside className="settings-drawer">
            <header className="settings-drawer-header">
              <div>
                <span>{ui("设置中心", "Settings")}</span>
                <strong>{ui("连接 · AI · 发布", "Connections · AI · Publishing")}</strong>
              </div>
              <button type="button" onClick={() => setAdvancedMode(false)} aria-label={ui("关闭设置", "Close settings")}>
                <X size={16} />
              </button>
            </header>

            <div className="settings-drawer-content">
              <details className="settings-section" open>
                <summary>
                  <span>{ui("基础连接", "Connection")}</span>
                  <em>{geoStatus}</em>
                </summary>
                <div className="settings-section-body">
                  <ConnectionStrip
                    config={config}
                    layers={layers}
                    onConfigChange={updateConfig}
                    onLayerChange={updateSelectedLayer}
                    onPasswordChange={(password) => void updateGeoserverPassword(password)}
                    selectedLayerId={selectedLayerId}
                    locale={locale}
                  />
                  <div className="settings-actions compact-actions">
                    <Button type="button" onClick={() => void connectGeoServer()} disabled={busy}>
                      {busy ? <Loader2 className="spin" size={15} /> : <RefreshCw size={15} />}
                      {ui("连接 GeoServer", "Connect GeoServer")}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => void exportRuntimeConfig()} disabled={busy}>
                      {ui("导出配置", "Export config")}
                    </Button>
                    <Button type="button" variant="outline" onClick={importRuntimeConfig} disabled={busy}>
                      {ui("导入配置", "Import config")}
                    </Button>
                  </div>
                  <div className="config-portability-status">{configPortabilityStatus}</div>
                </div>
              </details>

              <details className="settings-section" open>
                <summary>
                  <span>{ui("AI 路由", "AI route")}</span>
                  <em>{config.ai.routeMode === "ccswitch" ? "CC-Switch" : "OpenAI 兼容"}</em>
                </summary>
                <div className="settings-section-body">
                  <AiRoutePanel
                    aiStatus={aiStatus}
                    apiKey={config.ai.apiKey}
                    apiUrl={config.ai.apiUrl}
                    endpoint={aiEndpoint}
                    keySource={aiSecretSource}
                    model={config.ai.model}
                    models={aiModels}
                    modelsStatus={aiModelsStatus}
                    apiFormat={config.ai.apiFormat}
                    onApiFormatChange={(apiFormat) => updateConfig({ ...config, ai: { ...config.ai, apiFormat } })}
                    onApiKeyChange={(apiKey) => void updateAiSecret(apiKey)}
                    onApiUrlChange={(apiUrl) => updateConfig({ ...config, ai: { ...config.ai, apiUrl } })}
                    onModelChange={(model) => updateConfig({ ...config, ai: { ...config.ai, model } })}
                    onRefreshModels={() => void refreshAiModels()}
                    onRouteModeChange={applyAiRouteMode}
                    onUseDeepSeekOfficial={useDeepSeekOfficial}
                    onUseLocalCcswitch={() =>
                      updateConfig({
                        ...config,
                        ai: {
                          ...config.ai,
                          routeMode: "ccswitch",
                          apiFormat: "anthropic-messages",
                          apiUrl: CCSWITCH_DEFAULT_BASE_URL,
                        },
                      })
                    }
                    passwordSource={geoserverSecretSource}
                    routeDescription={aiRouteDescription}
                    routeMode={config.ai.routeMode}
                    locale={locale}
                  />
                  <div className="settings-actions compact-actions">
                    <Button type="button" variant="outline" onClick={testAiRoute} disabled={busy}>
                      {ui("测试 AI", "Test AI")}
                    </Button>
                    <Button type="button" variant="outline" onClick={runDiagnostics} disabled={busy}>
                      {ui("运行诊断", "Run diagnostics")}
                    </Button>
                  </div>
                </div>
              </details>

              <details className="settings-section">
                <summary>
                  <span>{ui("生成与发布", "Generate and publish")}</span>
                  <em>{sld.trim() ? publishStatus : ui("等待生成", "Waiting for generation")}</em>
                </summary>
                <div className="settings-section-body">
                  <section className="generation-settings">
                    <label>
                      {ui("样式名称", "Style name")}
                      <input value={styleName} onChange={(event) => updateStyleName(event.target.value)} />
                    </label>
                    <div className="settings-actions compact-actions">
                      <Button type="button" onClick={() => void publishGeneratedStyle()} disabled={busy || !sld}>
                        <Rocket size={15} />
                        {ui("发布样式", "Publish style")}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => void runPolicyCheck()} disabled={busy}>
                        {ui("策略检查", "Policy check")}
                      </Button>
                      <Button type="button" variant="outline" onClick={syncServerStyleDiff} disabled={busy || !selectedLayer || !styleName}>
                        {ui("同步差异", "Sync diff")}
                      </Button>
                    </div>
                  </section>
                  <ArtifactPanel
                    allowOverwrite={allowOverwrite}
                    auditRecords={auditRecords}
                    auditStatus={auditStatus}
                    busy={busy}
                    geoserverBaseUrl={config.geoserver.baseUrl}
                    geoserverEnv={config.geoserver.env}
                    lastPublishError={lastPublishError}
                    onRunPolicyCheck={() => void runPolicyCheck()}
                    onSetAllowOverwrite={setAllowOverwrite}
                    onSetOverwriteReason={setOverwriteReason}
                    onSetProductionConfirmed={setProductionConfirmed}
                    onSetPublishConfirmed={setPublishConfirmed}
                    onSetRequireVersionedName={setRequireVersionedName}
                    onCopySld={() => void copySldArtifact()}
                    onFormatSld={formatSldArtifact}
                    onSldChange={updateSldArtifact}
                    overwriteReason={overwriteReason}
                    policyIssues={policyIssues}
                    previewLayer={selectedLayer}
                    productionConfirmed={productionConfirmed}
                    publishConfirmed={publishConfirmed}
                    publishStatus={publishStatus}
                    requireVersionedName={requireVersionedName}
                    serverDiffStatus={serverDiffStatus}
                    serverSldDiff={serverSld ? serverSldDiff : emptyDiff()}
                    sld={sld}
                    sldDiff={sld ? sldDiff : emptyDiff()}
                    styleModel={styleModel}
                    styleName={styleName}
                    locale={locale}
                  />
                </div>
              </details>

              <details className="settings-section">
                <summary>
                  <span>{ui("诊断与历史", "Diagnostics and history")}</span>
                  <em>{diagnosticStatus}</em>
                </summary>
                <div className="settings-section-body">
                  <DiagnosticsPanel diagnostics={diagnostics} status={diagnosticStatus} icon={<CheckCircle2 size={15} />} locale={locale} />
                  <RunSummaryPanel summaries={runSummaries} locale={locale} />
                  <ToolRunsPanel toolRuns={toolRuns} locale={locale} />
                  <VersionHistoryPanel selectedVersionId={selectedVersionId} versionHistory={versionHistory} onRestore={restoreVersion} locale={locale} />
                </div>
              </details>
            </div>
          </aside>
        </section>
      ) : null}
    </main>
  );
}

