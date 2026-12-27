import { Bot, ChevronDown, ChevronRight, FileCode2, Map, Maximize2, Minus, Plus, UserRound, Wrench } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import OLMap from "ol/Map";
import View from "ol/View";
import { defaults as defaultControls } from "ol/control/defaults";
import { defaults as defaultInteractions } from "ol/interaction/defaults";
import ImageLayer from "ol/layer/Image";
import ImageWMS from "ol/source/ImageWMS";
import { fromLonLat, transformExtent } from "ol/proj";
import "ol/ol.css";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import {
  DEEPSEEK_FLASH_MODEL,
  DEEPSEEK_OFFICIAL_BASE_URL,
  DEEPSEEK_PRO_MODEL,
  type AiApiFormat,
  type AiRouteMode,
  type StoredRuntimeConfig,
} from "@/services/config/local-config";
import type { GeoServerCredential } from "@/services/geoserver";
import { fetchWmsUrlAsDataUrl } from "@/services/geoserver-api";
import type { AiModelInfo, Layer, PublishRecord, StyleModel } from "@/types";
import { layerName, summarizeSld } from "./helpers";
import type { DiagnosticResult, MessageBlock, RunSummary, TimelineMessage, ToolRun, VersionRecord } from "./types";
import type { AppLocale } from "@/i18n/locale";

const tx = (locale: AppLocale, zh: string, en: string) => locale === "zh-CN" ? zh : en;

function summarizeSldForLocale(sld: string, model: StyleModel | null, locale: AppLocale) {
  if (locale === "zh-CN") return summarizeSld(sld, model);
  if (!sld.trim()) return "SLD has not been generated yet.";
  const ruleCount = (sld.match(/<Rule>/g) ?? []).length;
  const symbolizerCount = (sld.match(/<(?:Point|Line|Polygon|Raster|Text)Symbolizer>/g) ?? []).length;
  const classification = model?.classification ? `classification field: ${model.classification.field}` : "single-symbol style";
  return `${ruleCount} rules, ${symbolizerCount} symbolizers, ${sld.length.toLocaleString()} characters, ${classification}`;
}

const MODEL_PRESETS = [
  { label: "DeepSeek V4 Flash", value: DEEPSEEK_FLASH_MODEL },
  { label: "DeepSeek V4 Pro", value: DEEPSEEK_PRO_MODEL },
  { label: "Claude Sonnet", value: "claude-sonnet-4-6" },
  { label: "Claude Opus", value: "claude-opus-4-7" },
  { label: "GPT-4.1", value: "gpt-4.1" },
  { label: "GPT-4o", value: "gpt-4o" },
];

interface SldDiffSummary {
  headline: string;
  added: string[];
  removed: string[];
}

type PreviewMode = "server" | "draft" | "published";

function fitLayerExtent(map: OLMap, layer?: Layer) {
  const view = map.getView();
  if (layer?.bbox) {
    view.fit(transformExtent(layer.bbox, "EPSG:4326", "EPSG:3857", 8), {
      duration: 220,
      maxZoom: 14,
      padding: [42, 42, 42, 42],
    });
    return;
  }
  view.animate({ center: fromLonLat([104.2, 35.8]), duration: 220, zoom: 4 });
}

export function DiagnosticsPanel(props: {
  diagnostics: DiagnosticResult[];
  status: string;
  icon: ReactNode;
  locale: AppLocale;
}) {
  return (
    <section className="diagnostics-panel">
      <div className="panel-title">
        <span>
          {props.icon}
          {tx(props.locale, "运行诊断", "Diagnostics")}
        </span>
        <span>{props.status}</span>
      </div>
      <div className="diagnostic-grid">
        {props.diagnostics.map((item) => (
          <article key={item.id} className={item.state}>
            <b>{item.label}</b>
            <em>{item.state}</em>
            <span>{item.detail}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

export function ToolRunsPanel(props: { toolRuns: ToolRun[]; locale: AppLocale }) {
  function formatRunTime(value?: string) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function formatDuration(run: ToolRun) {
    if (!run.startedAt) return "";
    const start = new Date(run.startedAt).getTime();
    const end = run.completedAt ? new Date(run.completedAt).getTime() : Date.now();
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "";
    const seconds = Math.max(1, Math.round((end - start) / 1000));
    return `${seconds}s`;
  }

  return (
    <section className="tool-runs">
      <div className="panel-title">{tx(props.locale, "Agent 执行日志", "Agent execution log")}</div>
      {props.toolRuns.length === 0 ? (
        <div className="empty-tools">{tx(props.locale, "连接 GeoServer、测试 AI 或发布样式后，这里会显示执行步骤。", "Steps appear here after connecting GeoServer, testing AI, or publishing a style.")}</div>
      ) : (
        props.toolRuns.map((run) => (
          <article key={run.id} className={`tool-card ${run.state}`}>
            <div>
              <strong>{run.name}</strong>
              <span>{run.description}</span>
            </div>
            <em>{run.state}</em>
            <div className="tool-meta">
              <span>{run.phase ?? tx(props.locale, "工作流", "Workflow")}</span>
              {formatRunTime(run.startedAt) ? <span>{formatRunTime(run.startedAt)}</span> : null}
              {formatDuration(run) ? <span>{formatDuration(run)}</span> : null}
            </div>
            {run.detail ? <p>{run.detail}</p> : null}
          </article>
        ))
      )}
    </section>
  );
}

export function RunSummaryPanel(props: { summaries: RunSummary[]; locale: AppLocale }) {
  function formatRunTime(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function formatDuration(summary: RunSummary) {
    const start = new Date(summary.startedAt).getTime();
    const end = new Date(summary.completedAt).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "";
    return `${Math.max(1, Math.round((end - start) / 1000))}s`;
  }

  return (
    <section className="run-summaries">
      <div className="panel-title">{tx(props.locale, "运行摘要", "Run summary")}</div>
      {props.summaries.length === 0 ? (
        <div className="empty-tools">{tx(props.locale, "生成和发布结果会在这里汇总。", "Generation and publishing results are summarized here.")}</div>
      ) : (
        props.summaries.map((summary) => (
          <article key={summary.id} className={`run-summary ${summary.status}`}>
            <div>
              <strong>{summary.title}</strong>
              <span>{summary.target}</span>
            </div>
            <em>{summary.status}</em>
            <p>{summary.detail}</p>
            <small>
              {formatRunTime(summary.startedAt)} / {formatDuration(summary)} / {summary.toolRunIds.length} {tx(props.locale, "个步骤", "steps")}
            </small>
          </article>
        ))
      )}
    </section>
  );
}

export function VersionHistoryPanel(props: {
  selectedVersionId: string;
  versionHistory: VersionRecord[];
  onRestore: (record: VersionRecord) => void;
  locale: AppLocale;
}) {
  return (
    <section className="version-history">
      <div className="panel-title">{tx(props.locale, "版本历史", "Version history")}</div>
      {props.versionHistory.length === 0 ? (
        <div className="empty-tools">{tx(props.locale, "生成和发布过的样式会显示在这里。", "Generated and published styles appear here.")}</div>
      ) : (
        props.versionHistory.map((record) => (
          <article
            key={record.id}
            className={`version-card ${record.state} ${record.id === props.selectedVersionId ? "selected" : ""}`}
          >
            <div>
              <strong>{record.style}</strong>
              <span>{record.layer}</span>
            </div>
            <em>{record.state}</em>
            <p>{record.summary}</p>
            <small>{record.time}</small>
            <button type="button" onClick={() => props.onRestore(record)} disabled={!record.sld}>
              {tx(props.locale, "恢复 SLD", "Restore SLD")}
            </button>
          </article>
        ))
      )}
    </section>
  );
}

type ToolCallBlockData = Extract<MessageBlock, { type: "tool-call" }>;

/**
 * 一整轮里所有 tool-call 折叠成一行 chip。
 * 收起时只看到 "🔧 调用了 N 个工具" + 转圈/勾/叉；展开后每个工具一小行。
 * 卡片自身放在气泡末尾，避免撑爆回复气泡。
 */
function ToolCallGroup(props: { blocks: ToolCallBlockData[]; locale: AppLocale }) {
  const [open, setOpen] = useState(false);
  const { blocks } = props;
  if (blocks.length === 0) return null;

  const running = blocks.filter((b) => b.state === "running").length;
  const error = blocks.filter((b) => b.state === "error").length;
  const done = blocks.filter((b) => b.state === "done").length;

  let summaryTone = "border-slate-200 bg-slate-50 text-slate-700";
  let summaryDot = "bg-slate-400";
  if (running > 0) {
    summaryTone = "border-blue-200 bg-blue-50 text-blue-800";
    summaryDot = "bg-blue-500 animate-pulse";
  } else if (error > 0) {
    summaryTone = "border-rose-200 bg-rose-50 text-rose-800";
    summaryDot = "bg-rose-500";
  } else if (done === blocks.length) {
    summaryTone = "border-emerald-200 bg-emerald-50 text-emerald-800";
    summaryDot = "bg-emerald-500";
  }

  const summaryText =
    running > 0
      ? tx(props.locale, `正在执行 ${running} / ${blocks.length} 个工具`, `Running ${running} / ${blocks.length} tools`)
      : error > 0
        ? tx(props.locale, `${blocks.length} 个工具（${error} 个失败）`, `${blocks.length} tools (${error} failed)`)
        : tx(props.locale, `已调用 ${blocks.length} 个工具`, `Called ${blocks.length} tools`);

  return (
    <div className={`mt-2 rounded-md border text-xs ${summaryTone}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left"
      >
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${summaryDot}`} />
        <Wrench size={11} className="opacity-60" />
        <span className="flex-1 truncate">{summaryText}</span>
        {open ? <ChevronDown size={12} className="opacity-60" /> : <ChevronRight size={12} className="opacity-60" />}
      </button>
      {open ? (
        <div className="border-t border-current/10 px-2 py-1.5">
          {blocks.map((block) => (
            <ToolCallRow key={block.id} block={block} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ToolCallRow(props: { block: ToolCallBlockData }) {
  const { block } = props;
  const stateDot: Record<typeof block.state, string> = {
    running: "bg-blue-500 animate-pulse",
    done: "bg-emerald-500",
    error: "bg-rose-500",
  };
  return (
    <div className="py-1 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2">
        <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${stateDot[block.state]}`} />
        <span className="font-mono text-[11px] font-semibold">{block.toolName}</span>
        {block.inputPreview ? (
          <span className="truncate font-mono text-[10px] opacity-70">{block.inputPreview}</span>
        ) : null}
      </div>
      {block.outputSummary ? (
        <div className="ml-3.5 mt-0.5 text-[11px] opacity-80">{block.outputSummary}</div>
      ) : null}
      {block.errorMessage ? (
        <div className="ml-3.5 mt-0.5 text-[11px] text-rose-800">{block.errorMessage}</div>
      ) : null}
    </div>
  );
}

function ApprovalBlock(props: {
  block: Extract<MessageBlock, { type: "approval" }>;
  onDecide: (blockId: string, decision: "approved" | "denied") => void;
  locale: AppLocale;
}) {
  const { block, onDecide } = props;
  const pending = block.status === "pending";
  const stateNote: Record<typeof block.status, { label: string; className: string }> = {
    pending: { label: tx(props.locale, "等待你的确认", "Waiting for your confirmation"), className: "border-amber-300 bg-amber-50 text-amber-900" },
    approved: { label: tx(props.locale, "已确认，正在执行", "Confirmed, running"), className: "border-emerald-300 bg-emerald-50 text-emerald-900" },
    denied: { label: tx(props.locale, "已取消", "Cancelled"), className: "border-slate-300 bg-slate-50 text-slate-700" },
  };
  const s = stateNote[block.status];
  return (
    <div className={`my-2 rounded-md border px-3 py-2 ${s.className}`}>
      <div className="text-sm font-semibold">{block.title}</div>
      <div className="mt-1 text-xs opacity-90">{block.description}</div>
      {block.details?.length ? (
        <ul className="mt-2 space-y-0.5 text-[11px] opacity-80">
          {block.details.map((d, i) => (
            <li key={i}>· {d}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        {pending ? (
          <>
            <button
              type="button"
              onClick={() => onDecide(block.id, "denied")}
              className="rounded border border-current bg-white px-3 py-1 text-xs font-medium hover:bg-slate-50"
            >
              {tx(props.locale, "取消", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => onDecide(block.id, "approved")}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              {tx(props.locale, "确认执行", "Confirm")}
            </button>
          </>
        ) : (
          <span className="text-[11px] opacity-80">{s.label}</span>
        )}
      </div>
    </div>
  );
}

export function MessagesPanel(props: {
  messages: TimelineMessage[];
  onApprovalDecision?: (messageId: string, blockId: string, decision: "approved" | "denied") => void;
  locale: AppLocale;
}) {
  const visibleMessages = props.messages.filter((message) => message.source !== "system" || message.role === "user");

  return (
    <Conversation className="messages">
      <ConversationContent className="messages-content">
        {visibleMessages.map((message) => (
          <Message
            key={message.id}
            className={[
              message.status ? `message-${message.status}` : "",
              message.source ? `message-source-${message.source}` : "",
            ]
              .filter(Boolean)
              .join(" ")}
            from={message.role}
          >
            <div className="message-row">
              <div className="message-avatar">
                {message.role === "assistant" ? <Bot size={15} /> : <UserRound size={14} />}
              </div>
              <MessageContent className="message-bubble">
                {message.role === "assistant" && message.status === "thinking" ? (
                    <Reasoning isStreaming className="message-reasoning" defaultOpen={false}>
                    <ReasoningTrigger
                      getThinkingMessage={() => <span>{tx(props.locale, "AI 正在思考", "AI is thinking")}</span>}
                    />
                    <ReasoningContent>
                      {message.reasoning ?? tx(props.locale, "正在理解你的需求。", "Understanding your request.")}
                    </ReasoningContent>
                  </Reasoning>
                ) : null}
                {message.content ? <MessageResponse>{message.content}</MessageResponse> : null}
                {(() => {
                  const toolBlocks: ToolCallBlockData[] = [];
                  const approvals: Extract<MessageBlock, { type: "approval" }>[] = [];
                  for (const block of message.blocks ?? []) {
                    if (block.type === "tool-call") toolBlocks.push(block);
                    else if (block.type === "approval") approvals.push(block);
                  }
                  return (
                    <>
                      {approvals.map((block) => (
                        <ApprovalBlock
                          key={block.id}
                          block={block}
                          onDecide={(blockId, decision) =>
                            props.onApprovalDecision?.(message.id, blockId, decision)
                          }
                          locale={props.locale}
                        />
                      ))}
                      <ToolCallGroup blocks={toolBlocks} locale={props.locale} />
                    </>
                  );
                })()}
              </MessageContent>
            </div>
          </Message>
        ))}
      </ConversationContent>
      <ConversationScrollButton />
    </Conversation>
  );
}

export function ConnectionStrip(props: {
  config: StoredRuntimeConfig;
  layers: Layer[];
  onConfigChange: (config: StoredRuntimeConfig) => void;
  onLayerChange: (layerId: string) => void;
  onPasswordChange: (password: string) => void;
  selectedLayerId: string;
  locale: AppLocale;
}) {
  return (
    <section className="connection-strip">
      <label>
        GeoServer
        <input
          value={props.config.geoserver.baseUrl}
          onChange={(event) =>
            props.onConfigChange({
              ...props.config,
              geoserver: { ...props.config.geoserver, baseUrl: event.target.value },
            })
          }
        />
      </label>
      <label>
        {tx(props.locale, "用户名", "Username")}
        <input
          value={props.config.geoserver.username}
          onChange={(event) =>
            props.onConfigChange({
              ...props.config,
              geoserver: { ...props.config.geoserver, username: event.target.value },
            })
          }
        />
      </label>
      <label>
        {tx(props.locale, "密码", "Password")}
        <input
          type="password"
          value={props.config.geoserver.password ?? ""}
          onChange={(event) => props.onPasswordChange(event.target.value)}
        />
      </label>
      <label>
        {tx(props.locale, "图层", "Layer")}
        <select value={props.selectedLayerId} onChange={(event) => props.onLayerChange(event.target.value)}>
          <option value="">{tx(props.locale, "选择图层", "Select layer")}</option>
          {props.layers.map((layer) => (
            <option key={layer.id} value={layer.id}>
              {layerName(layer)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tx(props.locale, "环境", "Environment")}
        <select
          value={props.config.geoserver.env}
          onChange={(event) =>
            props.onConfigChange({
              ...props.config,
              geoserver: {
                ...props.config.geoserver,
                env: event.target.value as StoredRuntimeConfig["geoserver"]["env"],
              },
            })
          }
        >
          <option value="dev">dev</option>
          <option value="test">test</option>
          <option value="demo">demo</option>
          <option value="prod">prod</option>
        </select>
      </label>
      <label>
        {tx(props.locale, "权限", "Access")}
        <select
          value={props.config.geoserver.mode ?? "rw"}
          onChange={(event) =>
            props.onConfigChange({
              ...props.config,
              geoserver: {
                ...props.config.geoserver,
                mode: event.target.value as "rw" | "ro",
              },
            })
          }
        >
          <option value="rw">{tx(props.locale, "读写", "Read/write")}</option>
          <option value="ro">{tx(props.locale, "只读", "Read-only")}</option>
        </select>
      </label>
    </section>
  );
}

export function PreviewPanel(props: {
  activeStyle: string;
  baseUrl: string;
  credential?: GeoServerCredential;
  draftAvailable: boolean;
  geoStatus: string;
  layer?: Layer;
  mode: PreviewMode;
  modes: { id: PreviewMode; label: string }[];
  onModeChange: (mode: PreviewMode) => void;
  onRefresh: () => void;
  previewStatus: string;
  publishedStyle: string;
  refreshKey: string;
  locale: AppLocale;
}) {
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OLMap | null>(null);
  const wmsSourceRef = useRef<ImageWMS | null>(null);
  const credentialRef = useRef(props.credential);

  const wmsUrl = useMemo(() => {
    if (!props.baseUrl) return "";
    return `${props.baseUrl.replace(/\/+$/, "")}/wms`;
  }, [props.baseUrl]);

  const wmsParams = useMemo(() => {
    // 所有模式都走 STYLES=<样式名> 的标准 GET WMS。
    // draft 模式下 activeStyle 来自 Cartography Adapter 返回的临时预览产物。
    return {
      FORMAT: "image/png",
      LAYERS: props.layer ? layerName(props.layer) : "",
      TRANSPARENT: true,
      VERSION: "1.1.1",
      _cb: props.refreshKey || undefined,
      STYLES: props.activeStyle,
    };
  }, [props.activeStyle, props.layer, props.refreshKey]);

  useEffect(() => {
    credentialRef.current = props.credential;
  }, [props.credential]);

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current || !props.baseUrl || !props.layer) return;

    const source = new ImageWMS({
      hidpi: true,
      imageLoadFunction: (image, src) => {
        const element = image.getImage() as HTMLImageElement;
        const credential = credentialRef.current;
        // eslint-disable-next-line no-console
        console.debug("[WMS load]", {
          urlLen: src.length,
          hasCred: Boolean(credential?.base_url),
          urlHead: src.slice(0, 200),
        });
        if (!credential?.base_url) {
          console.warn("[WMS load] no credential; falling back to browser <img> GET — 长 SLD_BODY 会 414");
          element.src = src;
          return;
        }
        fetchWmsUrlAsDataUrl(credential, src, { format: "image/png" })
          .then((dataUrl) => {
            // eslint-disable-next-line no-console
            console.debug("[WMS load] dataUrl received", {
              length: dataUrl.length,
              head: dataUrl.slice(0, 80),
              // 取 base64 里段中间 100 字节做快速内容指纹，比对 draft 和 published 图是否本质一致
              fingerprint: dataUrl.slice(4000, 4100),
              isPng: dataUrl.startsWith("data:image/png"),
              isXmlError: dataUrl.includes("ServiceException") || dataUrl.startsWith("data:application/vnd.ogc.se_xml") || dataUrl.startsWith("data:text/xml"),
            });
            // dataUrl 大到 400KB+ 时，某些 webview 里 <img> 的 load event 时序不稳；
            // 把 base64 decode 成 blob，再用 blob URL——同源、无需 fetch、img decode 更稳定
            try {
              const commaIdx = dataUrl.indexOf(",");
              const meta = dataUrl.slice(5, commaIdx); // "image/png;base64"
              const mime = meta.split(";")[0] || "image/png";
              const b64 = dataUrl.slice(commaIdx + 1);
              const binary = atob(b64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
              const blob = new Blob([bytes], { type: mime });
              const blobUrl = URL.createObjectURL(blob);
              // 上一次的 blob URL 泄漏问题：img 一旦替换 src，旧 blob URL 就可以 revoke 了。
              // 简单做法：img 上挂 onload 之后 revoke（load 已触发 = 已 decode = 可以放）
              const prev = element.dataset.blobUrl;
              element.onload = () => {
                if (prev) URL.revokeObjectURL(prev);
              };
              element.dataset.blobUrl = blobUrl;
              element.src = blobUrl;
            } catch (e) {
              console.error("[WMS load] blob conversion failed, fallback to dataUrl", e);
              element.src = dataUrl;
            }
          })
          .catch((error) => {
            console.error("[WMS load] fetchWmsUrlAsDataUrl failed, fallback to img GET", error);
            element.src = src;
          });
      },
      params: wmsParams,
      ratio: 1.4,
      serverType: "geoserver",
      url: wmsUrl || undefined,
    });
    wmsSourceRef.current = source;

    const map = new OLMap({
      controls: defaultControls({ attribution: false, rotate: false, zoom: false }),
      interactions: defaultInteractions({ altShiftDragRotate: false, pinchRotate: false }),
      layers: [
        new ImageLayer({
          source,
        }),
      ],
      target: mapElementRef.current,
      view: new View({
        center: fromLonLat([104.2, 35.8]),
        maxZoom: 20,
        minZoom: 1,
        zoom: 4,
      }),
    });
    mapRef.current = map;
    fitLayerExtent(map, props.layer);

    const resizeObserver = new ResizeObserver(() => {
      map.updateSize();
    });
    resizeObserver.observe(mapElementRef.current);

    return () => {
      resizeObserver.disconnect();
      map.setTarget(undefined);
      mapRef.current = null;
      wmsSourceRef.current = null;
    };
  }, [props.baseUrl, props.layer?.id, wmsParams, wmsUrl]);

  useEffect(() => {
    const source = wmsSourceRef.current;
    if (!source) return;
    source.setUrl(wmsUrl || undefined);
    source.updateParams(wmsParams);
  }, [wmsParams, wmsUrl]);

  useEffect(() => {
    if (!mapRef.current) return;
    fitLayerExtent(mapRef.current, props.layer);
  }, [props.layer?.id]);

  function zoomBy(delta: number) {
    const view = mapRef.current?.getView();
    if (!view) return;
    const zoom = view.getZoom() ?? 4;
    view.animate({ duration: 160, zoom: zoom + delta });
  }

  function resetView() {
    if (mapRef.current) fitLayerExtent(mapRef.current, props.layer);
  }

  return (
    <section className="canvas-shell">
      <div className="canvas-toolbar">
        <span className="canvas-layer-title">
          <Map size={15} />
          <strong>{props.layer ? layerName(props.layer) : tx(props.locale, "未选择图层", "No layer selected")}</strong>
          <em>{props.geoStatus}</em>
        </span>
        <div className="preview-toolbar-actions">
          <div className="preview-mode-switch" aria-label={tx(props.locale, "预览模式", "Preview mode")}>
            {props.modes.map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={props.mode === mode.id ? "selected" : ""}
                onClick={() => props.onModeChange(mode.id)}
                disabled={mode.id === "draft" ? !props.draftAvailable : mode.id === "published" ? !props.publishedStyle : false}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <button type="button" className="preview-refresh" onClick={props.onRefresh} disabled={!props.layer}>
            {tx(props.locale, "刷新", "Refresh")}
          </button>
        </div>
      </div>
      <div className={`preview-status mode-${props.mode}`}>
        {props.previewStatus}
        {props.mode === "draft" ? tx(props.locale, " 当前显示适配器生成的临时渲染产物。", " Showing the adapter's temporary render.") : ""}
      </div>
      <div className="map-canvas">
        {props.baseUrl && props.layer ? (
          <>
            <div ref={mapElementRef} className="ol-map-viewport" />
            <div className="map-zoom-controls" aria-label={tx(props.locale, "地图缩放控制", "Map zoom controls")}>
              <button type="button" onClick={() => zoomBy(-1)} aria-label={tx(props.locale, "缩小地图", "Zoom out")}>
                <Minus size={14} />
              </button>
              <button type="button" onClick={() => zoomBy(1)} aria-label={tx(props.locale, "放大地图", "Zoom in")}>
                <Plus size={14} />
              </button>
              <button type="button" onClick={resetView} aria-label={tx(props.locale, "重置地图视图", "Reset map view")}>
                <Maximize2 size={14} />
              </button>
            </div>
          </>
        ) : (
          <div className="empty-preview">
            <Map size={48} />
            <strong>{tx(props.locale, "连接 GeoServer 后，这里会显示可拖拽缩放的 OpenLayers 地图", "Connect GeoServer to show an interactive OpenLayers map here")}</strong>
            <span>{tx(props.locale, "当前预览使用 GeoServer WMS 图层；后续可直接叠加 PBF / MVT 矢量瓦片。", "The preview uses GeoServer WMS and can later overlay PBF / MVT vector tiles.")}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function AiRoutePanel(props: {
  apiFormat: AiApiFormat;
  aiStatus: string;
  apiKey: string;
  apiUrl: string;
  endpoint: string;
  keySource: string;
  models: AiModelInfo[];
  modelsStatus: string;
  model: string;
  onApiFormatChange: (value: AiApiFormat) => void;
  onApiKeyChange: (value: string) => void;
  onApiUrlChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onRefreshModels: () => void;
  onRouteModeChange: (value: AiRouteMode) => void;
  onUseDeepSeekOfficial: () => void;
  onUseLocalCcswitch: () => void;
  passwordSource: string;
  routeDescription: string;
  routeMode: AiRouteMode;
  locale: AppLocale;
}) {
  return (
    <section className="ai-config">
      <div className="segmented">
        <button
          className={props.routeMode === "ccswitch" ? "selected" : ""}
          onClick={() => props.onRouteModeChange("ccswitch")}
        >
          CC-Switch
        </button>
        <button
          className={props.routeMode === "openai-compatible" ? "selected" : ""}
          onClick={() => props.onRouteModeChange("openai-compatible")}
        >
          {tx(props.locale, "OpenAI 兼容", "OpenAI compatible")}
        </button>
      </div>
      <div className="segmented protocol-switch">
        <button
          type="button"
          className={props.apiFormat === "anthropic-messages" ? "selected" : ""}
          onClick={() => props.onApiFormatChange("anthropic-messages")}
        >
          Claude Messages
        </button>
        <button
          type="button"
          className={props.apiFormat === "openai-chat" ? "selected" : ""}
          onClick={() => props.onApiFormatChange("openai-chat")}
        >
          OpenAI Chat
        </button>
      </div>
      <label className="field">
        {tx(props.locale, "接口地址", "Endpoint URL")}
        <input
          value={props.apiUrl}
          placeholder={DEEPSEEK_OFFICIAL_BASE_URL}
          onChange={(event) => props.onApiUrlChange(event.target.value)}
        />
      </label>
      <div className="model-picker">
        <label className="field">
          {tx(props.locale, "模型", "Model")}
          <input
            value={props.model}
            list="ai-route-models"
            placeholder={tx(props.locale, `例如 ${DEEPSEEK_FLASH_MODEL} / ${DEEPSEEK_PRO_MODEL}`, `e.g. ${DEEPSEEK_FLASH_MODEL} / ${DEEPSEEK_PRO_MODEL}`)}
            onChange={(event) => props.onModelChange(event.target.value)}
          />
        </label>
        <datalist id="ai-route-models">
          {props.models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.ownedBy ?? model.id}
            </option>
          ))}
        </datalist>
        <button type="button" onClick={props.onRefreshModels}>
          {tx(props.locale, "刷新", "Refresh")}
        </button>
      </div>
      <div className="model-presets" aria-label={tx(props.locale, "模型预设", "Model presets")}>
        {MODEL_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={props.model === preset.value ? "selected" : ""}
            onClick={() => props.onModelChange(preset.value)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <label className="field">
        API Key
        <input
          type="password"
          value={props.apiKey}
          placeholder={props.routeMode === "ccswitch" ? tx(props.locale, "可选，可由本地路由托管", "Optional; managed by the local router") : tx(props.locale, "填写 OpenAI 兼容密钥", "Enter an OpenAI-compatible key")}
          onChange={(event) => props.onApiKeyChange(event.target.value)}
        />
      </label>
      <div className="route-footer">
        <div className="route-presets">
          <button type="button" className="route-preset" onClick={props.onUseDeepSeekOfficial}>
            {tx(props.locale, "使用 DeepSeek 官方", "Use official DeepSeek")}
          </button>
          <button type="button" className="route-preset" onClick={props.onUseLocalCcswitch}>
            {tx(props.locale, "使用本地 CC-Switch", "Use local CC-Switch")}
          </button>
        </div>
        <div className="route-meta">
          <span>
            <b>{tx(props.locale, "协议", "Protocol")}</b>
            {props.apiFormat === "anthropic-messages" ? "Claude /v1/messages" : "OpenAI /chat/completions"}
          </span>
          <span>
            <b>{tx(props.locale, "模型", "Model")}</b>
            {props.modelsStatus}
          </span>
          <span>
            <b>{tx(props.locale, "路由", "Route")}</b>
            {props.routeDescription}
          </span>
          <span>
            <b>{tx(props.locale, "端点", "Endpoint")}</b>
            {props.endpoint || tx(props.locale, "未配置", "Not configured")}
          </span>
          <span>
            <b>{tx(props.locale, "密钥", "Key")}</b>
            {props.keySource}
          </span>
          <span>
            <b>GeoServer</b>
            {props.passwordSource}
          </span>
          <span>
            <b>{tx(props.locale, "状态", "Status")}</b>
            {props.aiStatus}
          </span>
        </div>
      </div>
      {props.routeMode === "ccswitch" && !props.apiKey.trim() ? (
        <div className="route-note">{tx(props.locale, "CC-Switch 模式可不填写密钥，由本地路由托管供应商凭据。", "In CC-Switch mode, provider credentials may be managed by the local router.")}</div>
      ) : null}
      {props.routeMode === "openai-compatible" && props.apiUrl.replace(/\/+$/, "") === DEEPSEEK_OFFICIAL_BASE_URL ? (
        <div className="route-note">{tx(props.locale, "当前直连 DeepSeek 官方 API。密钥只保存在本机凭据存储中，不会写入导出配置。", "Connected directly to the official DeepSeek API. The key stays in local credential storage and is excluded from exports.")}</div>
      ) : null}
    </section>
  );
}

export function ArtifactPanel(props: {
  allowOverwrite: boolean;
  auditRecords: PublishRecord[];
  auditStatus: string;
  busy: boolean;
  geoserverBaseUrl: string;
  geoserverEnv: string;
  lastPublishError: string;
  onRunPolicyCheck: () => void;
  onSetAllowOverwrite: (value: boolean) => void;
  onSetOverwriteReason: (value: string) => void;
  onSetProductionConfirmed: (value: boolean) => void;
  onSetPublishConfirmed: (value: boolean) => void;
  onSetRequireVersionedName: (value: boolean) => void;
  onCopySld: () => void;
  onFormatSld: () => void;
  onSldChange: (value: string) => void;
  overwriteReason: string;
  policyIssues: { id: string; severity: string; title: string; detail: string }[];
  previewLayer?: Layer;
  productionConfirmed: boolean;
  publishConfirmed: boolean;
  publishStatus: string;
  requireVersionedName: boolean;
  serverDiffStatus: string;
  serverSldDiff: SldDiffSummary;
  sld: string;
  sldDiff: SldDiffSummary;
  styleModel: StyleModel | null;
  styleName: string;
  locale: AppLocale;
}) {
  return (
    <section className="artifact-panel">
      <div className="panel-title">
        <span>
          <FileCode2 size={15} />
          {tx(props.locale, "SLD 样式产物", "SLD style artifact")}
        </span>
        <span>{props.publishStatus}</span>
      </div>
      <div className="sld-summary">
        <strong>{tx(props.locale, "摘要", "Summary")}</strong>
        <span>{summarizeSldForLocale(props.sld, props.styleModel, props.locale)}</span>
      </div>
      <div className="policy-panel">
        <strong>{tx(props.locale, "发布策略", "Publishing policy")}</strong>
        <label>
          <input
            type="checkbox"
            checked={props.requireVersionedName}
            onChange={(event) => props.onSetRequireVersionedName(event.target.checked)}
          />
          {tx(props.locale, "要求样式名称带版本号", "Require a versioned style name")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={props.allowOverwrite}
            onChange={(event) => props.onSetAllowOverwrite(event.target.checked)}
          />
          {tx(props.locale, "允许覆盖已有 GeoServer 样式", "Allow overwriting an existing GeoServer style")}
        </label>
        {props.allowOverwrite ? (
          <textarea
            className="overwrite-reason"
            value={props.overwriteReason}
            onChange={(event) => props.onSetOverwriteReason(event.target.value)}
            placeholder={tx(props.locale, "说明覆盖线上样式的原因", "Explain why the existing style should be overwritten")}
            rows={3}
          />
        ) : null}
        <button type="button" onClick={props.onRunPolicyCheck} disabled={props.busy}>
          {tx(props.locale, "运行策略检查", "Run policy check")}
        </button>
        <div className="policy-issues">
          {props.policyIssues.length === 0 ? (
            <span>{tx(props.locale, "尚未运行发布策略检查。", "Publishing policy has not been checked yet.")}</span>
          ) : (
            props.policyIssues.map((issue) => (
              <article key={issue.id} className={issue.severity}>
                <b>{issue.title}</b>
                <span>{issue.detail}</span>
              </article>
            ))
          )}
        </div>
      </div>
      <label className="publish-confirm">
        <input
          type="checkbox"
          checked={props.publishConfirmed}
          onChange={(event) => props.onSetPublishConfirmed(event.target.checked)}
          disabled={!props.sld || !props.previewLayer}
        />
        {tx(props.locale, "确认发布目标", "Confirm publish target")}: {props.previewLayer ? layerName(props.previewLayer) : tx(props.locale, "未选择图层", "No layer selected")} → {props.styleName || tx(props.locale, "未命名样式", "Unnamed style")}
      </label>
      <label className="publish-confirm production-confirm">
        <input
          type="checkbox"
          checked={props.productionConfirmed}
          onChange={(event) => props.onSetProductionConfirmed(event.target.checked)}
          disabled={props.geoserverEnv !== "prod" || !props.sld || !props.previewLayer}
        />
        {tx(props.locale, "确认生产环境发布", "Confirm production publishing")}: {props.geoserverBaseUrl || tx(props.locale, "未配置 GeoServer", "GeoServer not configured")}
      </label>
      {props.lastPublishError ? (
        <div className="publish-error">
          <strong>{tx(props.locale, "最近一次发布错误", "Latest publishing error")}</strong>
          <span>{props.lastPublishError}</span>
        </div>
      ) : null}
      <details className="artifact-details">
        <summary>{tx(props.locale, "差异比较", "Diff")}</summary>
        <DiffBlock title={tx(props.locale, "与上一个生成 SLD 的差异", "Difference from the previous generated SLD")} diff={props.sldDiff} />
        <DiffBlock
          title={tx(props.locale, "与当前 GeoServer SLD 的差异", "Difference from the current GeoServer SLD")}
          status={props.serverDiffStatus}
          diff={props.serverSldDiff}
          className="server-diff"
          keyPrefix="server"
        />
      </details>
      <details className="artifact-details">
        <summary>{tx(props.locale, "发布审计", "Publishing audit")}</summary>
        <div className="audit-panel">
          <strong>{tx(props.locale, "发布审计", "Publishing audit")}</strong>
          <span>{props.auditStatus}</span>
          {props.auditRecords.length === 0 ? (
            <small>{tx(props.locale, "暂无发布记录。", "No publishing records.")}</small>
          ) : (
            props.auditRecords.slice(0, 4).map((record) => (
              <article key={record.id} className={record.status}>
                <b>{record.layer}</b>
                <span>
                  {record.oldStyle} {"->"} {record.newStyle}
                </span>
                <small>
                  {record.action} / {record.env} / {record.operator} / {new Date(record.time).toLocaleString()}
                </small>
              </article>
            ))
          )}
        </div>
      </details>
      <details className="artifact-details">
        <summary>{tx(props.locale, "SLD 源码", "SLD source")}</summary>
        <label className="sld-editor-wrap">
          <span className="sld-editor-header">
            {tx(props.locale, "可编辑 SLD", "Editable SLD")}
            <span>
              <button type="button" onClick={props.onFormatSld} disabled={!props.sld || props.busy}>
                {tx(props.locale, "格式化", "Format")}
              </button>
              <button type="button" onClick={props.onCopySld} disabled={!props.sld}>
                {tx(props.locale, "复制", "Copy")}
              </button>
            </span>
          </span>
          <textarea
            className="sld-editor"
            value={props.sld}
            onChange={(event) => props.onSldChange(event.target.value)}
            placeholder={tx(props.locale, "AI 生成的 StyleModel 会编译为 SLD 并显示在这里。发布前可以手动修正，然后运行策略检查。", "The AI-generated StyleModel is compiled to SLD here. You can edit it before running the policy check.")}
            spellCheck={false}
          />
        </label>
      </details>
    </section>
  );
}

function DiffBlock(props: {
  className?: string;
  diff: SldDiffSummary;
  keyPrefix?: string;
  status?: string;
  title: string;
}) {
  const keyPrefix = props.keyPrefix ?? "diff";
  return (
    <div className={`sld-diff ${props.className ?? ""}`}>
      <strong>{props.title}</strong>
      {props.status ? <span>{props.status}</span> : null}
      <span>{props.diff.headline}</span>
      {props.diff.added.length > 0 ? (
        <ul>
          {props.diff.added.map((line, index) => (
            <li key={`${keyPrefix}-added-${index}`} className="added">
              + {line}
            </li>
          ))}
        </ul>
      ) : null}
      {props.diff.removed.length > 0 ? (
        <ul>
          {props.diff.removed.map((line, index) => (
            <li key={`${keyPrefix}-removed-${index}`} className="removed">
              - {line}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
