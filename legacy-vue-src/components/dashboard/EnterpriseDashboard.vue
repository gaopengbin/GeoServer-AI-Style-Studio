<script setup lang="ts">
import { NButton, NDataTable, NEmpty, NModal, NTag, useMessage, type DataTableColumns } from "naive-ui";
import type { EChartsOption } from "echarts";
import { computed, h, onMounted, ref } from "vue";
import { useRouter } from "vue-router";

import EChart from "@/components/ui/EChart.vue";
import MapPreview from "@/components/ui/MapPreview.vue";
import {
  getGeoServerVersion,
  getSystemStatus,
  type GeoServerVersion,
  type SystemStatusMetric,
} from "@/services/geoserver-api";
import { useCacheStore } from "@/stores/cache";
import { useConnectionsStore } from "@/stores/connections";
import { useLayersStore } from "@/stores/layers";
import { usePublishStore } from "@/stores/publish";
import { useSettingsStore } from "@/stores/settings";
import { useStylesStore } from "@/stores/styles";
import { useSystemStore } from "@/stores/system";
import type { ServiceState } from "@/types";

const router = useRouter();
const message = useMessage();
const connections = useConnectionsStore();
const layers = useLayersStore();
const styles = useStylesStore();
const publish = usePublishStore();
const cache = useCacheStore();
const settings = useSettingsStore();
const system = useSystemStore();

const versions = ref<GeoServerVersion[]>([]);
const metrics = ref<SystemStatusMetric[]>([]);
const syncing = ref(false);
const lastSyncAt = ref<string>("—");

const iconPaths = {
  server: "M4 6.5h16v4H4v-4Zm0 7h16v4H4v-4ZM7 8.5h.01M7 15.5h.01M11 8.5h6M11 15.5h6",
  layers: "M12 4 4 8l8 4 8-4-8-4Zm-8 8 8 4 8-4M4 16l8 4 8-4",
  publish: "M12 4v10m0-10-4 4m4-4 4 4M5 20h14",
  failed: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-3-12 6 6m0-6-6 6",
  cache: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3v12c0 1.7-3.1 3-7 3s-7-1.3-7-3V6Zm0 0c0 1.7 3.1 3 7 3s7-1.3 7-3M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  workspace: "M4 5h7v6H4V5Zm9 0h7v6h-7V5ZM4 13h7v6H4v-6Zm9 0h7v6h-7v-6Z",
  ai: "M9 3v4M15 3v4M5 9h14M5 9l1.5 10h11L19 9M9 13v3M15 13v3",
  map: "M4 6.5 9.5 4l5 2.5L20 4v13.5L14.5 20l-5-2.5L4 20V6.5Zm5.5-2.5v13.5M14.5 6.5V20",
  expand: "M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5",
  cpu: "M8 8h8v8H8zM9 2v2M12 2v2M15 2v2M9 20v2M12 20v2M15 20v2M2 9h2M2 12h2M2 15h2M20 9h2M20 12h2M20 15h2",
  mem: "M3 8h18v8H3zM6 8v8M10 8v8M14 8v8M18 8v8M6 5v3M18 5v3",
  disk: "M4 5h16v6H4zM4 13h16v6H4zM7.5 8h.01M7.5 16h.01",
  jvm: "M12 3c1.6 2.8 4 4.4 4 7.6a4 4 0 0 1-8 0C8 7.4 10 5.5 12 3ZM8.5 19c0 1.4 1.6 2 3.5 2s3.5-.6 3.5-2",
  latency: "M3 12h3l2-5 3.5 10 2.5-7 1.5 4H21",
  refresh: "M20 11a8 8 0 1 0-2.3 6.1M20 5v6h-6",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  calendar: "M5 5h14v14H5zM5 9h14M9 3v4M15 3v4",
  trend: "M4 18 9.5 12l3.5 3.5L20 7M15 7h5v5",
  log: "M5 5h14v14H5zM8 9l2.5 2.5L8 14M13 15h4",
};

type IconName = keyof typeof iconPaths;
type Tone = "blue" | "green" | "cyan" | "violet" | "orange" | "red";

interface TopWsRow {
  rank: number;
  ws: string;
  layers: number;
  styles: number;
  updated: string;
}

function serviceMeta(status: ServiceState["status"]) {
  if (status === "running") return { label: "运行中", tone: "green" as Tone };
  if (status === "warn") return { label: "告警", tone: "orange" as Tone };
  return { label: "异常", tone: "red" as Tone };
}

function parseMetricPercent(value: string | undefined) {
  if (!value) return undefined;
  const n = Number(value.replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(n)) return undefined;
  if (n > 0 && n <= 1 && value.includes(".")) return Math.round(n * 1000) / 10;
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

function metricByKeywords(keywords: string[]) {
  const normalized = keywords.map((k) => k.toLowerCase());
  return metrics.value.find((m) => {
    const text = `${m.name} ${m.description ?? ""}`.toLowerCase();
    return normalized.some((k) => text.includes(k));
  });
}

function formatPercent(value: number | undefined | null) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(value % 1 ? 1 : 0)}` : "—";
}

async function syncRuntime(showToast = false) {
  syncing.value = true;
  try {
    const cred = await connections.buildCredential();
    const [vs, ms] = await Promise.all([getGeoServerVersion(cred), getSystemStatus(cred), system.refresh()]);
    versions.value = vs;
    metrics.value = ms;
    lastSyncAt.value = new Date().toTimeString().slice(0, 8);
    if (showToast) message.success(`运行信息已同步：${vs.length} 个组件，${ms.length} 条指标`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (showToast) message.error(`同步失败：${msg}`);
  } finally {
    syncing.value = false;
  }
}

onMounted(() => {
  void syncRuntime(false);
  cache.startPolling();
  // 浏览器刷新后图层 store 会被重置，若已有连接但无工作区数据则补一次拉取
  if (connections.activeConnection && !layers.state.workspaces.length) {
    void layers.refresh().catch(() => {});
  }
});

const serviceList = computed<ServiceState[]>(() => {
  if (system.state.services.length) return system.state.services;
  if (!versions.value.length) return [];
  return versions.value.map((v) => ({
    id: /gwc|cache/i.test(v.name) ? "gwc" : "geoserver",
    name: v.name,
    version: v.version,
    uptime: lastSyncAt.value === "—" ? "—" : `同步于 ${lastSyncAt.value}`,
    cpu: 0,
    mem: 0,
    status: "running",
  })) as ServiceState[];
});

const geoServer = computed(() =>
  serviceList.value.find((s) => s.id === "geoserver") ?? {
    id: "geoserver",
    name: "GeoServer",
    version: "—",
    uptime: "未同步",
    cpu: 0,
    mem: 0,
    status: "warn",
  } as ServiceState,
);

const gwc = computed(() => serviceList.value.find((s) => s.id === "gwc"));
const aiService = computed(() => serviceList.value.find((s) => s.id === "ai"));

const trendRows = computed(() => {
  const days: { label: string; key: string; success: number; failed: number }[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const pad = (n: number) => String(n).padStart(2, "0");
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const items = publish.state.items.filter((p) => (p.time || "").slice(0, 10) === key);
    days.push({
      label: `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      key,
      success: items.filter((p) => p.status === "success").length,
      failed: items.filter((p) => p.status === "failed").length,
    });
  }
  return days;
});

const cacheHitRate = computed(() =>
  parseMetricPercent(metricByKeywords(["cache hit", "hit ratio", "hit_rate", "gwc hit"])?.value),
);

const successCount = computed(() => publish.state.items.filter((p) => p.status === "success").length);
const failedCount = computed(() => publish.state.items.filter((p) => p.status === "failed").length);

const summaryTodayKey = new Date().toISOString().slice(0, 10);
const publishSummary = computed(() => {
  const items = publish.state.items;
  const total = items.length;
  const today = items.filter((p) => (p.time || "").slice(0, 10) === summaryTodayKey).length;
  const ok = successCount.value;
  const rate = total ? Math.round((ok / total) * 100) : 0;
  return [
    { label: "今日发布", value: String(today), tone: "blue" as Tone },
    { label: "成功率", value: `${rate}%`, tone: rate >= 80 ? "green" as Tone : rate >= 50 ? "orange" as Tone : "red" as Tone },
    { label: "失败", value: String(failedCount.value), tone: failedCount.value ? "red" as Tone : "green" as Tone },
  ];
});

const opsCards = computed(() => {
  const jvmMetric = metricByKeywords(["jvm", "heap", "memory_used"]);
  const throughputMetric = metricByKeywords(["throughput", "request", "requests"]);
  return [
    { label: "GeoServer", value: serviceMeta(geoServer.value.status).label, meta: geoServer.value.version, tone: serviceMeta(geoServer.value.status).tone },
    { label: "GeoWebCache", value: gwc.value ? serviceMeta(gwc.value.status).label : "未同步", meta: gwc.value?.uptime ?? "GWC REST", tone: gwc.value ? serviceMeta(gwc.value.status).tone : "orange" as Tone },
    { label: "JVM", value: jvmMetric?.value || "N/A", meta: jvmMetric?.name || "system-status", tone: "violet" as Tone },
    { label: "CPU", value: `${system.state.cpu}%`, meta: system.state.source === "tauri" ? "本机采样" : system.state.statusText, tone: system.state.cpu > 80 ? "red" as Tone : "green" as Tone },
    { label: "请求吞吐", value: throughputMetric?.value || "N/A", meta: throughputMetric?.name || "未启用监控指标", tone: "blue" as Tone },
    { label: "缓存命中率", value: cacheHitRate.value == null ? "N/A" : `${formatPercent(cacheHitRate.value)}%`, meta: cacheHitRate.value == null ? "未返回指标" : "GWC/GeoServer", tone: "cyan" as Tone },
  ];
});

const trendOption = computed<EChartsOption>(() => ({
  color: ["#3FB950", "#F85149"],
  grid: { left: 8, right: 12, top: 30, bottom: 8, containLabel: true },
  tooltip: {
    trigger: "axis",
    axisPointer: {
      type: "line",
      lineStyle: { color: "rgba(168, 183, 200, .18)", width: 1, type: "dashed" },
    },
  },
  legend: {
    top: 0,
    right: 0,
    itemWidth: 8,
    itemHeight: 8,
    icon: "roundRect",
    textStyle: { color: "#A8B7C8", fontSize: 11 },
    data: ["成功", "失败"],
  },
  xAxis: {
    type: "category",
    boundaryGap: false,
    data: trendRows.value.map((r) => r.label),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: "#718096", fontSize: 11 },
  },
  yAxis: {
    type: "value",
    minInterval: 1,
    splitNumber: 3,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: "#718096", fontSize: 11 },
    splitLine: { lineStyle: { color: "rgba(148, 163, 184, .08)" } },
  },
  series: [
    {
      name: "成功",
      type: "line",
      smooth: true,
      showSymbol: false,
      symbol: "circle",
      symbolSize: 5,
      lineStyle: { width: 2, color: "#3FB950" },
      areaStyle: {
        color: {
          type: "linear",
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: "rgba(63, 185, 80, .16)" },
            { offset: 1, color: "rgba(63, 185, 80, 0)" },
          ],
        },
      },
      emphasis: { focus: "series" },
      data: trendRows.value.map((r) => r.success),
    },
    {
      name: "失败",
      type: "line",
      smooth: true,
      showSymbol: false,
      symbol: "circle",
      symbolSize: 5,
      lineStyle: { width: 2, color: "#F85149" },
      areaStyle: {
        color: {
          type: "linear",
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: "rgba(248, 81, 73, .13)" },
            { offset: 1, color: "rgba(248, 81, 73, 0)" },
          ],
        },
      },
      emphasis: { focus: "series" },
      data: trendRows.value.map((r) => r.failed),
    },
  ],
}));

const timeline = computed(() =>
  publish.state.items.slice(0, 6).map((p) => ({
    id: p.id,
    time: (p.time || "").slice(11, 16) || p.time,
    title: p.status === "success" ? "发布成功" : "发布失败",
    desc: `${p.layer} / ${p.newStyle || p.oldStyle || "—"}`,
    who: p.operator || "system",
    tone: p.status === "success" ? "green" as Tone : "red" as Tone,
  })),
);

const topWsData = computed<TopWsRow[]>(() => {
  const rows = layers.state.workspaces.map((w) => {
    const wsLayers = layers.state.items.filter((l) => l.workspace === w.name);
    const wsStyles = styles.state.items.filter((s) => s.workspace === w.name);
    const updated = [...wsLayers.map((l) => l.updatedAt), ...wsStyles.map((s) => s.updatedAt)]
      .filter(Boolean)
      .sort()
      .slice(-1)[0] ?? "—";
    return { ws: w.name, layers: wsLayers.length, styles: wsStyles.length, updated };
  });
  return rows
    .sort((a, b) => b.layers - a.layers || b.styles - a.styles)
    .slice(0, 5)
    .map((row, index) => ({ ...row, rank: index + 1 }));
});

const topWsColumns: DataTableColumns<TopWsRow> = [
  { title: "#", key: "rank", width: 48 },
  {
    title: "工作区",
    key: "ws",
    render: (row) => h(NTag, { size: "small", bordered: false, type: row.rank <= 3 ? "info" : "default" }, { default: () => row.ws }),
  },
  { title: "图层", key: "layers", width: 72 },
  { title: "样式", key: "styles", width: 72 },
  { title: "最近更新", key: "updated", ellipsis: { tooltip: true } },
];

const activeLayer = computed(() => layers.activeLayer ?? layers.state.items[0] ?? null);
const mapLayerName = computed(() => activeLayer.value ? `${activeLayer.value.workspace}:${activeLayer.value.name}` : undefined);
const operationalScope = computed(() =>
  mapLayerName.value
    ?? connections.activeConnection?.defaultWorkspace
    ?? connections.activeConnection?.name
    ?? "GeoServer Scope",
);

const todayKey = computed(() => new Date().toISOString().slice(0, 10));
const aiStyles = computed(() => styles.state.items.filter((s) => s.source === "AI"));
const todayAiGenerated = computed(() => aiStyles.value.filter((s) => (s.updatedAt || "").slice(0, 10) === todayKey.value).length);
const aiSuccessRate = computed(() => {
  const total = publish.state.items.length;
  if (!total) return null;
  return Math.round((successCount.value / total) * 100);
});
const recentAiTasks = computed(() => {
  const fromAudit = publish.state.items
    .filter((p) => /ai|智能|生成|样式/i.test(`${p.action} ${p.newStyle}`))
    .slice(0, 3)
    .map((p) => ({ title: p.action, desc: `${p.layer} / ${p.newStyle || "—"}`, status: p.status }));
  if (fromAudit.length) return fromAudit;
  return aiStyles.value.slice(0, 3).map((s) => ({ title: s.name, desc: `${s.workspace || "global"} / ${s.geom}`, status: s.validated ? "success" : "failed" as const }));
});
const recommendedStyles = computed(() =>
  styles.state.items
    .filter((s) => s.validated || s.source === "AI")
    .slice(0, 4)
    .map((s) => s.name),
);

const aiReady = computed(() => Boolean(settings.state.ai.apiUrl && settings.state.ai.model && settings.state.ai.apiKeySaved));
const aiCapabilities = computed(() => [
  { label: "模型接入", value: aiReady.value ? "可用" : "未配置", tone: aiReady.value ? "green" as Tone : "orange" as Tone },
  { label: "今日生成", value: `${todayAiGenerated.value}`, tone: "cyan" as Tone },
  { label: "成功率", value: aiSuccessRate.value == null ? "N/A" : `${aiSuccessRate.value}%`, tone: aiSuccessRate.value == null ? "orange" as Tone : "green" as Tone },
  { label: "字段理解", value: activeLayer.value?.fields.length ? `${activeLayer.value.fields.length} 字段` : "等待图层", tone: "blue" as Tone },
  { label: "发布守卫", value: settings.state.policies.filter((p) => p.on).length ? "已启用" : "未启用", tone: "violet" as Tone },
]);

// ---- Current Connection Strip ----
const gwcVersionText = computed(() => gwc.value?.version ?? "—");
const geoServerEndpoint = computed(
  () => connections.activeConnection?.baseUrl ?? "http://localhost:8080/geoserver",
);
const connectionRunning = computed(() => geoServer.value.status === "running");
const connectionWorkspace = computed(
  () => connections.activeConnection?.defaultWorkspace ?? layers.state.workspaces[0]?.name ?? "—",
);

interface StripMetric {
  label: string;
  value: string;
  tone: Tone;
}

const stripMetrics = computed<StripMetric[]>(() => [
  { label: "GeoServer", value: geoServer.value.version || "—", tone: "blue" },
  { label: "GeoWebCache", value: gwcVersionText.value, tone: "cyan" },
  { label: "工作区", value: connectionWorkspace.value, tone: "orange" },
  { label: "图层", value: String(layers.state.items.length), tone: "blue" },
  { label: "样式", value: String(styles.state.items.length), tone: "violet" },
  { label: "发布成功", value: String(successCount.value), tone: "green" },
  { label: "发布失败", value: String(failedCount.value), tone: failedCount.value ? "red" : "green" },
]);

// ---- Log Output ----
interface LogRow {
  id: string;
  time: string;
  level: "INFO" | "WARN" | "ERROR";
  message: string;
}

const logRows = computed<LogRow[]>(() => {
  const rows = publish.state.items.slice(0, 9).map<LogRow>((p) => {
    const time = (p.time || "").slice(11, 19) || "--:--:--";
    const target = `${p.layer}${p.newStyle || p.oldStyle ? ` / ${p.newStyle || p.oldStyle}` : ""}`;
    if (p.status === "failed") {
      return { id: `${p.id}-e`, time, level: "ERROR", message: `失败：${p.action} ${target}` };
    }
    return { id: `${p.id}-i`, time, level: "INFO", message: `${p.action} ${target} 成功` };
  });
  if (rows.length) return rows;
  return [
    { id: "seed-1", time: "--:--:--", level: "INFO", message: "等待 GeoServer 同步发布日志" },
  ];
});

function go(path: string) {
  void router.push(path);
}

// ---- 卡片展开弹窗 ----
type PanelKey = "service" | "activity" | "ai" | "map" | "ws" | "trend" | "log";
const panelTitles: Record<PanelKey, string> = {
  service: "服务状态",
  activity: "发布活动",
  ai: "AI 智能配图",
  map: "地图预览",
  ws: "工作区管理",
  trend: "发布趋势",
  log: "日志输出",
};
const expanded = ref<PanelKey | null>(null);
const headIcon: Record<PanelKey, IconName> = {
  service: "server",
  activity: "publish",
  ai: "ai",
  map: "map",
  ws: "workspace",
  trend: "trend",
  log: "log",
};
const modalOpen = computed({
  get: () => expanded.value !== null,
  set: (v: boolean) => {
    if (!v) expanded.value = null;
  },
});
const svcTab = ref<"overview" | "perf" | "runtime" | "raw">("overview");
const svcTabs = [
  { key: "overview", label: "概览" },
  { key: "perf", label: "性能" },
  { key: "runtime", label: "运行时" },
  { key: "raw", label: "原始指标" },
] as const;
function openPanel(key: PanelKey) {
  if (key === "service") svcTab.value = "overview";
  expanded.value = key;
}

const serviceConnUrl = computed(() => connections.activeConnection?.baseUrl || "未连接");

const runtimeInfo = computed(() => {
  const raw = metrics.value.find((m) => m.name === "SYSTEM_UPTIME")?.value;
  const sec = Number(raw);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (!Number.isFinite(sec) || sec <= 0) return { uptime: "—", startTime: "—" };
  const h = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = Math.floor(sec % 60);
  const start = new Date(Date.now() - sec * 1000);
  return {
    uptime: `${pad(h)}:${pad(mm)}:${pad(ss)}`,
    startTime: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())} ${pad(start.getHours())}:${pad(start.getMinutes())}:${pad(start.getSeconds())}`,
  };
});

const svcMetricCards = computed<{ icon: IconName; label: string; value: string; sub: string; tone: Tone }[]>(() => {
  const jvm = metricByKeywords(["jvm", "heap", "memory_used"]);
  const rest = metricByKeywords(["rest", "latency", "response"]);
  const sub = system.state.source === "tauri" ? "本机采样" : system.state.statusText;
  return [
    { icon: "cpu", label: "CPU", value: `${system.state.cpu}%`, sub, tone: system.state.cpu > 80 ? "red" : "blue" },
    { icon: "mem", label: "内存", value: `${system.state.mem}%`, sub, tone: system.state.mem > 80 ? "red" : "green" },
    { icon: "disk", label: "磁盘", value: `${system.state.disk}%`, sub, tone: system.state.disk > 80 ? "red" : "cyan" },
    { icon: "jvm", label: "JVM 状态", value: jvm?.value || "N/A", sub: jvm?.name || "MEMORY_USED", tone: "violet" },
    { icon: "latency", label: "REST 延迟", value: rest?.value || "N/A", sub: rest?.name || "未启用监控指标", tone: "orange" },
  ];
});

const serviceInfoRows = computed<{ label: string; value: string; status: { label: string; tone: Tone } | null }[]>(() => {
  const jvm = metricByKeywords(["jvm", "heap", "memory_used"]);
  const throughput = metricByKeywords(["throughput", "request"]);
  return [
    { label: "GeoServer", value: geoServer.value.version, status: serviceMeta(geoServer.value.status) },
    { label: "GeoWebCache", value: gwc.value?.version || "—", status: gwc.value ? serviceMeta(gwc.value.status) : null },
    { label: "JVM", value: jvm?.value || "NOT AVAILABLE", status: null },
    { label: "缓存命中率", value: cacheHitRate.value == null ? "N/A" : `${formatPercent(cacheHitRate.value)}%`, status: null },
    { label: "请求吞吐", value: throughput?.value || "N/A", status: null },
    { label: "启动时间", value: runtimeInfo.value.startTime, status: null },
  ];
});

const coreStatus = computed(() => opsCards.value.filter((c) => ["GeoServer", "GeoWebCache", "JVM", "请求吞吐"].includes(c.label)));
</script>

<template>
  <section class="workbench">
    <!-- ① Current Connection Strip -->
    <header class="conn-strip panel">
      <div class="conn-id">
        <span class="conn-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths.server" /></svg></span>
        <div class="conn-meta">
          <div class="conn-line">
            <b>{{ connections.activeConnection?.name ?? "GeoServer" }}</b>
            <span :class="['dot-state', connectionRunning ? 'on' : 'off']">
              <i /> {{ connectionRunning ? "运行中" : "空闲" }}
            </span>
          </div>
          <code>{{ geoServerEndpoint }}</code>
        </div>
      </div>
      <div class="conn-metrics">
        <div v-for="m in stripMetrics" :key="m.label" :class="['strip-cell', `tone-${m.tone}`]">
          <span>{{ m.label }}</span>
          <strong>{{ m.value }}</strong>
        </div>
      </div>
    </header>

    <!-- ② Middle grid -->
    <div class="grid-mid">
      <!-- Service Status -->
      <article class="panel panel--service">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.server" /></svg></span>服务状态</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('service')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <NButton size="tiny" text type="primary" @click="go('/settings')">配置</NButton>
        </div>
        <div class="svc-hero">
          <div>
            <h3>{{ geoServer.name }}</h3>
            <p>{{ geoServer.version }} · {{ geoServer.uptime }}</p>
          </div>
          <span :class="['badge', `tone-${serviceMeta(geoServer.status).tone}`]">{{ serviceMeta(geoServer.status).label }}</span>
        </div>
        <div class="svc-bars">
          <label><span>CPU</span><i><b :style="{ width: `${system.state.cpu}%` }" /></i><em>{{ system.state.cpu }}%</em></label>
          <label><span>内存</span><i><b :style="{ width: `${system.state.mem}%` }" /></i><em>{{ system.state.mem }}%</em></label>
          <label><span>磁盘</span><i><b :style="{ width: `${system.state.disk}%` }" /></i><em>{{ system.state.disk }}%</em></label>
        </div>
        <div class="svc-grid">
          <div v-for="item in opsCards" :key="item.label" :class="['svc-tile', `tone-${item.tone}`]">
            <span>{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
            <em>{{ item.meta }}</em>
          </div>
        </div>
      </article>

      <!-- Publish Activity / Job Queue -->
      <article class="panel panel--activity">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.publish" /></svg></span>发布活动</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('activity')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <NButton size="tiny" text type="primary" @click="go('/publish')">全部</NButton>
        </div>
        <div v-if="timeline.length" class="activity-list">
          <div v-for="item in timeline" :key="item.id" class="activity-row">
            <span :class="['act-dot', `tone-${item.tone}`]" />
            <div class="act-body">
              <b>{{ item.title }}</b>
              <p>{{ item.desc }}</p>
            </div>
            <div class="act-meta">
              <em>{{ item.who }}</em>
              <small>{{ item.time }}</small>
            </div>
          </div>
        </div>
        <NEmpty v-else description="暂无发布记录" class="empty" />
        <div class="activity-foot">
          <div v-for="s in publishSummary" :key="s.label" :class="['af-stat', `tone-${s.tone}`]">
            <strong>{{ s.value }}</strong>
            <span>{{ s.label }}</span>
          </div>
        </div>
      </article>

      <!-- AI Cartography -->
      <article class="panel panel--ai">
        <div class="panel-head">
          <h2><span class="ph-icon ai"><svg viewBox="0 0 24 24"><path :d="iconPaths.ai" /></svg></span>AI 智能配图</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('ai')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <span :class="['badge', aiReady ? 'tone-green' : 'tone-orange']">{{ aiReady ? "就绪" : "待配置" }}</span>
        </div>
        <div class="ai-core">
          <span class="ai-avatar"><svg viewBox="0 0 24 24"><path :d="iconPaths.ai" /></svg></span>
          <div>
            <h3>{{ settings.state.ai.model || "未选择模型" }}</h3>
            <p>{{ settings.state.ai.vendor || "OpenAI 兼容" }} · 样式流水线</p>
          </div>
        </div>
        <div class="ai-caps">
          <div v-for="cap in aiCapabilities" :key="cap.label" :class="[`tone-${cap.tone}`]">
            <span>{{ cap.label }}</span>
            <b>{{ cap.value }}</b>
          </div>
        </div>
        <div class="ai-tasks">
          <span class="ai-sub">最近 AI 任务</span>
          <p v-if="!recentAiTasks.length" class="muted">暂无 AI 任务</p>
          <p v-for="task in recentAiTasks" :key="`${task.title}-${task.desc}`" class="ai-task-row">
            <i :class="task.status === 'success' ? 'ok' : 'warn'" /><b>{{ task.title }}</b><em>{{ task.desc }}</em>
          </p>
        </div>
        <NButton block type="primary" ghost @click="go('/studio')">进入 AI 智能配图工作台</NButton>
      </article>

      <!-- Mini GIS Preview -->
      <article class="panel panel--map">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.map" /></svg></span>迷你地图预览</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('map')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <NButton size="tiny" text type="primary" @click="go('/layers')">图层</NButton>
        </div>
        <div class="mini-gis">
          <MapPreview class="mini-map" :layer="mapLayerName" :kind="layers.state.items.length ? 'dense' : 'points'" />
          <div class="map-scope">
            <span>当前范围</span>
            <b>{{ operationalScope }}</b>
            <em>EPSG:4326 · {{ layers.state.items.length }} 个图层</em>
          </div>
        </div>
      </article>
    </div>

    <!-- ③ Bottom grid -->
    <div class="grid-bottom">
      <!-- Workspace Manager -->
      <article class="panel panel--ws">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.workspace" /></svg></span>工作区管理</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('ws')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <NButton size="tiny" text type="primary" @click="go('/layers')">管理</NButton>
        </div>
        <NDataTable class="ws-table" :columns="topWsColumns" :data="topWsData" size="small" :bordered="false" />
      </article>

      <!-- Publish Trend -->
      <article class="panel panel--trend">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.publish" /></svg></span>发布趋势</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('trend')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <span class="range-tag">近7天</span>
        </div>
        <EChart :option="trendOption" height="208px" />
      </article>

      <!-- Log Output -->
      <article class="panel panel--log">
        <div class="panel-head">
          <h2><span class="ph-icon"><svg viewBox="0 0 24 24"><path :d="iconPaths.publish" /></svg></span>日志输出</h2>
          <button class="panel-expand" type="button" title="展开" aria-label="展开" @click="openPanel('log')">
            <svg viewBox="0 0 24 24"><path :d="iconPaths.expand" /></svg>
          </button>
          <span class="range-tag">实时</span>
        </div>
        <div class="log-console">
          <div v-for="row in logRows" :key="row.id" class="log-row">
            <span class="log-time">{{ row.time }}</span>
            <span :class="['log-level', row.level.toLowerCase()]">{{ row.level }}</span>
            <span class="log-msg">{{ row.message }}</span>
          </div>
        </div>
      </article>
    </div>

    <!-- 卡片展开详情弹窗 -->
    <NModal
      v-model:show="modalOpen"
      preset="card"
      :class="['panel-modal', { 'is-inspector': expanded === 'service' }]"
      :bordered="false"
      size="huge"
      :style="{ width: expanded === 'service' ? '960px' : '880px', maxWidth: '94vw' }"
    >
      <template #header>
        <div class="pm-head">
          <span class="pm-head-ico">
            <svg viewBox="0 0 24 24"><path :d="iconPaths[expanded ? headIcon[expanded] : 'server']" /></svg>
          </span>
          <div class="pm-head-text">
            <h3>{{ expanded === 'service' ? 'GeoServer 服务详情' : (expanded ? panelTitles[expanded] : '') }}</h3>
            <p v-if="expanded === 'service'">{{ geoServer.version }} · {{ serviceConnUrl }}</p>
          </div>
        </div>
      </template>
      <template #header-extra>
        <div class="pm-head-extra">
          <span v-if="expanded === 'service'" :class="['pm-status', `tone-${serviceMeta(geoServer.status).tone}`]">
            <i />{{ serviceMeta(geoServer.status).label }}
          </span>
          <button
            v-if="expanded === 'service'"
            class="pm-icon-btn"
            type="button"
            title="同步"
            :disabled="syncing"
            @click="syncRuntime(true)"
          >
            <svg :class="{ spin: syncing }" viewBox="0 0 24 24"><path :d="iconPaths.refresh" /></svg>
          </button>
        </div>
      </template>

      <div v-if="expanded === 'map'" class="pm-map">
        <MapPreview class="pm-map-canvas" :layer="mapLayerName" :kind="layers.state.items.length ? 'dense' : 'points'" />
        <div class="pm-map-meta">
          <div><span>当前范围</span><b>{{ operationalScope }}</b></div>
          <div><span>坐标系</span><b>EPSG:4326</b></div>
          <div><span>图层</span><b>{{ layers.state.items.length }}</b></div>
          <div><span>缓存任务</span><b>{{ cache.state.tasks.length }}</b></div>
          <div><span>失败</span><b>{{ failedCount }}</b></div>
        </div>
      </div>

      <div v-else-if="expanded === 'service'" class="svc-inspector">
        <nav class="svc-tabs">
          <button
            v-for="t in svcTabs"
            :key="t.key"
            type="button"
            :class="['svc-tab', { active: svcTab === t.key }]"
            @click="svcTab = t.key"
          >{{ t.label }}</button>
        </nav>

        <!-- 概览 -->
        <div v-if="svcTab === 'overview'" class="svc-pane">
          <div class="svc-cards">
            <div v-for="c in svcMetricCards" :key="c.label" :class="['svc-card', `tone-${c.tone}`]">
              <span class="svc-card-ico"><svg viewBox="0 0 24 24"><path :d="iconPaths[c.icon]" /></svg></span>
              <div class="svc-card-body">
                <span class="svc-card-label">{{ c.label }}</span>
                <strong>{{ c.value }}</strong>
                <em>{{ c.sub }}</em>
              </div>
            </div>
          </div>
          <div class="svc-cols">
            <section class="svc-sec">
              <h4 class="svc-sec-title">资源概览</h4>
              <div class="svc-bars">
                <label><span>CPU</span><i><b :style="{ width: `${system.state.cpu}%` }" /></i><em>{{ system.state.cpu }}%</em></label>
                <label><span>内存</span><i><b :style="{ width: `${system.state.mem}%` }" /></i><em>{{ system.state.mem }}%</em></label>
                <label><span>磁盘</span><i><b :style="{ width: `${system.state.disk}%` }" /></i><em>{{ system.state.disk }}%</em></label>
              </div>
              <h4 class="svc-sec-title">运行时信息</h4>
              <div class="svc-runtime">
                <div class="rt-cell">
                  <span class="rt-ico"><svg viewBox="0 0 24 24"><path :d="iconPaths.clock" /></svg></span>
                  <div><em>系统运行时长</em><b>{{ runtimeInfo.uptime }}</b></div>
                </div>
                <div class="rt-cell">
                  <span class="rt-ico"><svg viewBox="0 0 24 24"><path :d="iconPaths.calendar" /></svg></span>
                  <div><em>启动时间</em><b>{{ runtimeInfo.startTime }}</b></div>
                </div>
              </div>
            </section>
            <section class="svc-sec">
              <h4 class="svc-sec-title">服务信息</h4>
              <ul class="svc-kv">
                <li v-for="row in serviceInfoRows" :key="row.label">
                  <span>{{ row.label }}</span>
                  <b>{{ row.value }}</b>
                  <i v-if="row.status" :class="['kv-badge', `tone-${row.status.tone}`]">{{ row.status.label }}</i>
                </li>
              </ul>
              <h4 class="svc-sec-title">核心状态</h4>
              <div class="svc-core">
                <div v-for="c in coreStatus" :key="c.label" :class="['svc-core-cell', `tone-${c.tone}`]">
                  <span class="cc-head"><i class="cc-dot" />{{ c.label }}</span>
                  <b>{{ c.value }}</b>
                  <em>{{ c.meta }}</em>
                </div>
              </div>
            </section>
          </div>
        </div>

        <!-- 性能 -->
        <div v-else-if="svcTab === 'perf'" class="svc-pane">
          <div class="svc-bars svc-bars-lg">
            <label><span>CPU</span><i><b :style="{ width: `${system.state.cpu}%` }" /></i><em>{{ system.state.cpu }}%</em></label>
            <label><span>内存</span><i><b :style="{ width: `${system.state.mem}%` }" /></i><em>{{ system.state.mem }}%</em></label>
            <label><span>磁盘</span><i><b :style="{ width: `${system.state.disk}%` }" /></i><em>{{ system.state.disk }}%</em></label>
          </div>
          <div class="svc-core">
            <div v-for="c in opsCards" :key="c.label" :class="['svc-core-cell', `tone-${c.tone}`]">
              <span class="cc-head"><i class="cc-dot" />{{ c.label }}</span>
              <b>{{ c.value }}</b>
              <em>{{ c.meta }}</em>
            </div>
          </div>
        </div>

        <!-- 运行时 -->
        <div v-else-if="svcTab === 'runtime'" class="svc-pane">
          <div class="svc-runtime">
            <div class="rt-cell">
              <span class="rt-ico"><svg viewBox="0 0 24 24"><path :d="iconPaths.clock" /></svg></span>
              <div><em>系统运行时长</em><b>{{ runtimeInfo.uptime }}</b></div>
            </div>
            <div class="rt-cell">
              <span class="rt-ico"><svg viewBox="0 0 24 24"><path :d="iconPaths.calendar" /></svg></span>
              <div><em>启动时间</em><b>{{ runtimeInfo.startTime }}</b></div>
            </div>
          </div>
          <h4 class="svc-sec-title">服务组件</h4>
          <ul class="svc-kv">
            <li v-for="s in serviceList" :key="s.id">
              <span>{{ s.name }}</span>
              <b>{{ s.version }}</b>
              <i :class="['kv-badge', `tone-${serviceMeta(s.status).tone}`]">{{ serviceMeta(s.status).label }}</i>
            </li>
            <li v-if="!serviceList.length"><span>暂无组件信息</span><b>—</b></li>
          </ul>
        </div>

        <!-- 原始指标 -->
        <div v-else class="svc-pane">
          <div v-if="metrics.length" class="svc-rawtable">
            <div class="raw-head"><span>指标名称</span><span>值</span></div>
            <div class="raw-body">
              <div v-for="m in metrics" :key="m.name" class="raw-row">
                <span class="raw-name">{{ m.name }}</span>
                <span class="raw-val">{{ m.value }}</span>
              </div>
            </div>
          </div>
          <NEmpty v-else description="暂无原始指标，点击右上角同步" />
        </div>

        <footer class="svc-foot">
          <span class="foot-sync"><i class="cc-dot" />最后同步 {{ lastSyncAt }}</span>
          <div class="foot-btns">
            <button type="button" class="foot-ghost" @click="openPanel('log')">查看日志</button>
            <button type="button" class="foot-primary" @click="expanded = null">关闭</button>
          </div>
        </footer>
      </div>

      <div v-else-if="expanded === 'activity'" class="pm-block">
        <div v-if="publish.state.items.length" class="activity-list">
          <div v-for="item in publish.state.items" :key="item.id" class="activity-row">
            <span :class="['act-dot', item.status === 'failed' ? 'tone-red' : 'tone-green']" />
            <div class="act-body">
              <b>{{ item.action }}</b>
              <p>{{ item.layer }}{{ item.newStyle || item.oldStyle ? ` / ${item.newStyle || item.oldStyle}` : '' }}</p>
            </div>
            <div class="act-meta">
              <em>{{ item.operator || 'system' }}</em>
              <small>{{ (item.time || '').slice(0, 19).replace('T', ' ') }}</small>
            </div>
          </div>
        </div>
        <NEmpty v-else description="暂无发布记录" />
      </div>

      <div v-else-if="expanded === 'ai'" class="pm-block">
        <div class="ai-core">
          <span class="ai-avatar"><svg viewBox="0 0 24 24"><path :d="iconPaths.ai" /></svg></span>
          <div>
            <h3>{{ settings.state.ai.model || "未选择模型" }}</h3>
            <p>{{ settings.state.ai.vendor || "OpenAI 兼容" }} · 样式流水线</p>
          </div>
        </div>
        <div class="pm-grid">
          <div v-for="cap in aiCapabilities" :key="cap.label" :class="['svc-tile', `tone-${cap.tone}`]">
            <span>{{ cap.label }}</span>
            <strong>{{ cap.value }}</strong>
          </div>
        </div>
        <div class="ai-tasks">
          <span class="ai-sub">最近 AI 任务</span>
          <p v-if="!recentAiTasks.length" class="muted">暂无 AI 任务</p>
          <p v-for="task in recentAiTasks" :key="`${task.title}-${task.desc}`" class="ai-task-row">
            <i :class="task.status === 'success' ? 'ok' : 'warn'" /><b>{{ task.title }}</b><em>{{ task.desc }}</em>
          </p>
        </div>
        <div v-if="recommendedStyles.length" class="pm-tags">
          <span class="ai-sub">推荐样式</span>
          <NTag v-for="s in recommendedStyles" :key="s" size="small" :bordered="false">{{ s }}</NTag>
        </div>
      </div>

      <div v-else-if="expanded === 'ws'" class="pm-block">
        <NDataTable :columns="topWsColumns" :data="topWsData" size="small" :bordered="false" :max-height="460" />
      </div>

      <div v-else-if="expanded === 'trend'" class="pm-block">
        <EChart :option="trendOption" height="420px" />
      </div>

      <div v-else-if="expanded === 'log'" class="pm-block">
        <div class="log-console pm-log">
          <div v-for="row in logRows" :key="row.id" class="log-row">
            <span class="log-time">{{ row.time }}</span>
            <span :class="['log-level', row.level.toLowerCase()]">{{ row.level }}</span>
            <span class="log-msg">{{ row.message }}</span>
          </div>
        </div>
      </div>
    </NModal>
  </section>
</template>

<style scoped lang="scss">
/* ============================================================
   Desktop GIS Ops Console — Dashboard Workbench
   graphite navy / low saturation / high density
   ============================================================ */
.workbench {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--title);
  font-variant-numeric: tabular-nums;

  --p-bg: var(--panel);
  --p-border: var(--line);
  --p-shadow: 0 1px 2px rgba(0, 0, 0, .06);
  --inner-bg: var(--surface-soft);
  --inner-border: var(--line-soft);
}

/* ---- tone tokens ---- */
.tone-blue { --tone: var(--blue); --tone-soft: var(--active); }
.tone-cyan { --tone: #39C5CF; --tone-soft: rgba(57, 197, 207, .15); }
.tone-green { --tone: #3FB950; --tone-soft: rgba(63, 185, 80, .15); }
.tone-orange { --tone: #D29922; --tone-soft: rgba(210, 153, 34, .15); }
.tone-red { --tone: #F85149; --tone-soft: rgba(248, 81, 73, .15); }
.tone-violet { --tone: #BC8CFF; --tone-soft: rgba(188, 140, 255, .15); }

/* ---- generic panel ---- */
.panel {
  position: relative;
  min-width: 0;
  border: 1px solid var(--p-border);
  border-radius: 10px;
  background: var(--p-bg);
  box-shadow: var(--p-shadow);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--inner-border);
}
.panel-head h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 auto 0 0;
  color: var(--title);
  font-size: 13px;
  font-weight: 650;
}
.panel-expand {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--p-border);
  border-radius: 7px;
  background: var(--inner-bg);
  color: var(--muted, #8B949E);
  cursor: pointer;
  transition: background .14s ease, color .14s ease, border-color .14s ease;
}
.panel-expand svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.panel-expand:hover {
  color: var(--blue);
  border-color: var(--blue);
  background: var(--active);
}
.ph-icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--p-border);
  border-radius: 7px;
  background: var(--inner-bg);
  color: var(--blue);
}
.ph-icon.ai { color: #BC8CFF; }
.ph-icon svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* ---- shared badge / tag ---- */
.badge,
.range-tag {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--p-border);
  border-radius: 6px;
  background: var(--inner-bg);
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .02em;
}
.badge { color: var(--tone, #C9D1D9); }
.badge::before {
  content: "";
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: currentColor;
}
.range-tag {
  text-transform: uppercase;
  letter-spacing: .08em;
  color: var(--muted);
}

/* ============================================================
   ① Current Connection Strip
   ============================================================ */
.conn-strip {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 14px;
}
.conn-id {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  padding-right: 16px;
  border-right: 1px solid var(--inner-border);
}
.conn-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--blue);
  border-radius: 9px;
  background: var(--active);
  color: var(--blue);
}
.conn-mark svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.conn-meta { min-width: 0; }
.conn-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.conn-line b {
  color: var(--title);
  font-size: 13px;
  font-weight: 650;
}
.dot-state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
}
.dot-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.dot-state.on { color: #3FB950; }
.dot-state.on i { background: #3FB950; box-shadow: 0 0 0 3px rgba(63, 185, 80, .18); }
.dot-state.off { color: #D29922; }
.dot-state.off i { background: #D29922; }
.conn-meta code {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 320px;
}
.conn-metrics {
  display: flex;
  align-items: stretch;
  flex: 1;
  min-width: 0;
  gap: 0;
  overflow: hidden;
}
.strip-cell {
  flex: 1;
  min-width: 0;
  padding: 0 14px;
  border-left: 1px solid var(--inner-border);
}
.strip-cell:first-child { border-left: none; }
.strip-cell span {
  display: block;
  color: var(--muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.strip-cell strong {
  display: block;
  margin-top: 3px;
  color: var(--title);
  font-size: 15px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.strip-cell strong { color: var(--tone, var(--title)); }

/* ============================================================
   ② Middle grid
   ============================================================ */
.grid-mid {
  display: grid;
  grid-template-columns: minmax(0, 4.6fr) minmax(0, 3.2fr) minmax(0, 3fr) minmax(0, 4.2fr);
  gap: 12px;
  align-items: stretch;
}
.grid-mid > .panel {
  display: flex;
  flex-direction: column;
  min-height: 360px;
}

/* ---- Service Status ---- */
.svc-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin: 10px 12px 8px;
  padding: 10px;
  border-radius: 8px;
  background: var(--inner-bg);
  border: 1px solid var(--inner-border);
}
.svc-hero h3 {
  margin: 0;
  color: var(--title);
  font-size: 14px;
  font-weight: 650;
}
.svc-hero p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 11px;
}
.svc-bars {
  display: grid;
  gap: 7px;
  padding: 0 12px 10px;
}
.svc-bars label {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) 38px;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 11px;
}
.svc-bars i {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(110, 118, 129, .2);
}
.svc-bars b {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--blue-deep), var(--blue));
}
.svc-bars em {
  color: var(--text);
  font-style: normal;
  text-align: right;
}
.svc-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: 7px;
  padding: 0 12px 12px;
  flex: 1;
  min-height: 0;
}
.svc-tile {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 8px 9px;
  border-radius: 8px;
  background: var(--inner-bg);
  border: 1px solid var(--inner-border);
  border-left: 2px solid var(--tone, #58A6FF);
}
.svc-tile span {
  display: block;
  color: var(--muted);
  font-size: 10px;
}
.svc-tile strong {
  display: block;
  margin-top: 4px;
  color: var(--title);
  font-size: 13px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.svc-tile em {
  display: block;
  margin-top: 3px;
  color: var(--muted-2, #6E7681);
  font-size: 10px;
  font-style: normal;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---- Publish Activity ---- */
.activity-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 12px 10px;
}
.activity-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--inner-border);
}
.activity-row:last-child { border-bottom: none; }
.act-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--tone, #6E7681);
  box-shadow: 0 0 0 3px var(--tone-soft, transparent);
}
.act-body { min-width: 0; }
.act-body b {
  display: block;
  color: var(--title);
  font-size: 12px;
  font-weight: 600;
}
.act-body p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.act-meta {
  text-align: right;
  flex: none;
}
.act-meta em {
  display: block;
  color: var(--text);
  font-size: 11px;
  font-style: normal;
}
.act-meta small {
  display: block;
  margin-top: 2px;
  color: var(--muted-2, #6E7681);
  font-size: 10px;
}
.panel--activity .empty { flex: 1; }
.activity-foot {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin: auto 12px 12px;
  padding-top: 10px;
  border-top: 1px solid var(--inner-border);
}
.af-stat {
  min-width: 0;
  text-align: center;
  padding: 7px 6px;
  border-radius: 8px;
  background: var(--inner-bg);
  border: 1px solid var(--inner-border);
  border-bottom: 2px solid var(--tone, #58A6FF);
}
.af-stat strong {
  display: block;
  color: var(--title);
  font-size: 16px;
  font-weight: 680;
  line-height: 1.1;
}
.af-stat span {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 10px;
}

/* ---- AI Cartography ---- */
.panel--ai {
  background:
    radial-gradient(circle at top right, rgba(188, 140, 255, .06), transparent 42%),
    var(--p-bg);
}
.ai-core {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  margin: 10px 12px 8px;
  padding: 10px;
  border-radius: 8px;
  background: linear-gradient(180deg, rgba(188, 140, 255, .08), var(--inner-bg));
  border: 1px solid rgba(188, 140, 255, .22);
}
.ai-avatar {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 9px;
  background: rgba(188, 140, 255, .16);
  border: 1px solid rgba(188, 140, 255, .3);
  color: #BC8CFF;
}
.ai-avatar svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.ai-core h3 {
  margin: 0;
  color: var(--title);
  font-size: 14px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-core p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-caps {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 0 12px 8px;
}
.ai-caps div {
  padding: 7px 8px;
  border-radius: 8px;
  background: var(--inner-bg);
  border: 1px solid var(--inner-border);
}
.ai-caps span {
  display: block;
  color: var(--muted);
  font-size: 10px;
}
.ai-caps b {
  display: block;
  margin-top: 3px;
  color: var(--tone, var(--title));
  font-size: 13px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-tasks {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding: 0 12px 8px;
}
.ai-sub {
  display: block;
  margin-bottom: 5px;
  color: var(--muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.ai-task-row {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 5px;
  font-size: 11px;
  overflow: hidden;
}
.ai-task-row i {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
}
.ai-task-row i.ok { background: #3FB950; }
.ai-task-row i.warn { background: #F85149; }
.ai-task-row b {
  color: var(--title);
  font-weight: 600;
  white-space: nowrap;
}
.ai-task-row em {
  color: var(--muted);
  font-style: normal;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-task-row .muted,
.muted { color: var(--muted); }
.panel--ai :deep(.n-button) {
  margin: auto 12px 12px;
  width: calc(100% - 24px);
}

/* ---- Mini GIS Preview ---- */
.mini-gis {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 10px 12px 12px;
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid var(--inner-border);
  background: var(--map-base, linear-gradient(145deg, #0D1117, #161B22 58%, #010409));
}
.mini-map {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.basemap-grid {
  position: absolute;
  inset: 0;
  opacity: .35;
  background-image:
    linear-gradient(rgba(110, 118, 129, .1) 1px, transparent 1px),
    linear-gradient(90deg, rgba(110, 118, 129, .1) 1px, transparent 1px);
  background-size: 32px 32px;
  mask-image: radial-gradient(circle at center, #000 36%, transparent 80%);
}
.heat-cell {
  position: absolute;
  width: 46px;
  height: 32px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(63, 185, 80, .15), rgba(63, 185, 80, .035) 54%, transparent 72%);
  filter: blur(8px);
}
.map-marker {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  transform: translate(-50%, -50%);
  border: 1px solid var(--p-border);
  border-radius: 999px;
  background: var(--inner-bg);
  box-shadow: 0 8px 18px rgba(1, 4, 9, .5);
  color: var(--text);
  font-size: 11px;
  font-weight: 800;
}
.map-marker.tone-green { border-color: rgba(63, 185, 80, .45); color: #3FB950; }
.map-marker.tone-cyan { border-color: rgba(57, 197, 207, .45); color: #39C5CF; }
.map-marker.tone-violet { border-color: rgba(188, 140, 255, .45); color: #BC8CFF; }
.map-controls {
  position: absolute;
  right: 10px;
  top: 10px;
  z-index: 3;
  display: grid;
  gap: 5px;
}
.map-controls span {
  display: grid;
  place-items: center;
  width: 26px;
  height: 24px;
  border-radius: 6px;
  background: var(--p-bg);
  border: 1px solid var(--p-border);
  color: var(--text);
  font-size: 12px;
  font-weight: 700;
}
.map-scope {
  position: absolute;
  z-index: 5;
  right: 12px;
  top: 12px;
  left: auto;
  max-width: 170px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--scope-bg, rgba(13, 17, 23, .88));
  border: 1px solid var(--p-border);
  backdrop-filter: blur(6px);
  pointer-events: none;
}
.map-scope span,
.map-scope em {
  display: block;
  color: var(--muted);
  font-size: 10px;
  font-style: normal;
}
.map-scope b {
  display: block;
  margin: 2px 0;
  color: var(--title);
  font-size: 12px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ============================================================
   ③ Bottom grid
   ============================================================ */
.grid-bottom {
  display: grid;
  grid-template-columns: minmax(0, 4fr) minmax(0, 4.4fr) minmax(0, 3.6fr);
  gap: 12px;
  align-items: stretch;
}
.grid-bottom > .panel {
  display: flex;
  flex-direction: column;
  height: 262px;
}
.ws-table {
  flex: 1;
  min-height: 0;
  padding: 4px 8px 8px;
}
.ws-table :deep(.n-data-table-th),
.ws-table :deep(.n-data-table-td) {
  background: transparent !important;
  border-color: var(--inner-border) !important;
  font-size: 12px;
}
.ws-table :deep(.n-data-table-th) { color: var(--muted) !important; }
.ws-table :deep(.n-data-table-td) { color: var(--text) !important; }
.panel--trend :deep(.echart) { padding: 4px 10px 10px; }

/* ---- Log Output console ---- */
.log-console {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 8px 10px 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--console-bg, #010409);
  border: 1px solid var(--inner-border);
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
}
.log-row {
  display: flex;
  align-items: baseline;
  gap: 9px;
  padding: 3px 0;
  font-size: 11.5px;
  line-height: 1.5;
}
.log-time {
  flex: none;
  color: var(--muted-2, #6E7681);
}
.log-level {
  flex: none;
  width: 42px;
  font-weight: 700;
  letter-spacing: .03em;
}
.log-level.info { color: var(--blue); }
.log-level.warn { color: #D29922; }
.log-level.error { color: #F85149; }
.log-msg {
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty { padding: 30px 0; }

/* ============================================================
   Responsive
   ============================================================ */
@media (max-width: 1400px) {
  .grid-mid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .grid-mid > .panel { height: 340px; }
  .grid-bottom { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .panel--log { grid-column: 1 / -1; }
}
@media (max-width: 1080px) {
  .conn-strip { flex-wrap: wrap; }
  .conn-metrics { flex-wrap: wrap; }
  .strip-cell { flex: 1 1 30%; padding: 6px 12px; }
}
@media (max-width: 860px) {
  .grid-mid { grid-template-columns: minmax(0, 1fr); }
  .grid-bottom { grid-template-columns: minmax(0, 1fr); }
  .grid-mid > .panel,
  .grid-bottom > .panel { height: auto; min-height: 280px; }
}

/* ---- 卡片展开详情弹窗 ---- */
.pm-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pm-map {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pm-map-canvas {
  position: relative;
  width: 100%;
  height: 58vh;
  min-height: 360px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--inner-border, #21262D);
}
.pm-map-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}
.pm-map-meta > div {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--inner-bg, #0D1117);
  border: 1px solid var(--inner-border, #21262D);
}
.pm-map-meta span {
  display: block;
  color: var(--muted, #8B949E);
  font-size: 10.5px;
}
.pm-map-meta b {
  display: block;
  margin-top: 3px;
  color: var(--title);
  font-size: 14px;
  font-weight: 650;
}
.pm-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 8px;
}
.pm-metrics {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 240px;
  overflow: auto;
}
.pm-metric-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 10px;
  border-radius: 7px;
  background: var(--inner-bg, #0D1117);
  border: 1px solid var(--inner-border, #21262D);
  font-size: 12px;
}
.pm-metric-row b {
  color: var(--text);
  font-weight: 550;
}
.pm-metric-row span {
  color: var(--title);
  font-weight: 650;
}
.pm-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pm-log {
  max-height: 60vh;
  overflow: auto;
}
.panel-modal .activity-list {
  max-height: 60vh;
  overflow: auto;
}

/* ============================================================
   桌面级 Inspector —— GeoServer 服务详情
   ============================================================ */
/* 弹窗头部（slot 内容，带 data-v，可被 scoped 命中） */
.pm-head {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.pm-head-ico {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 9px;
  background: linear-gradient(160deg, rgba(76, 141, 255, .16), rgba(76, 141, 255, .04));
  border: 1px solid rgba(76, 141, 255, .26);
  color: #6CA0FF;
}
.pm-head-ico svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.pm-head-text { min-width: 0; }
.pm-head-text h3 {
  margin: 0;
  color: #E6EDF3;
  font-size: 15px;
  font-weight: 640;
  letter-spacing: .01em;
}
.pm-head-text p {
  margin: 2px 0 0;
  color: #7D8794;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pm-head-extra {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pm-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: #9FB0C0;
  background: rgba(148, 163, 184, .08);
  border: 1px solid rgba(148, 163, 184, .16);
}
.pm-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.pm-status.tone-green { color: #3FB950; background: rgba(63, 185, 80, .1); border-color: rgba(63, 185, 80, .24); }
.pm-status.tone-orange { color: #D29922; background: rgba(210, 153, 34, .1); border-color: rgba(210, 153, 34, .24); }
.pm-status.tone-red { color: #F85149; background: rgba(248, 81, 73, .1); border-color: rgba(248, 81, 73, .24); }
.pm-icon-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, .16);
  background: rgba(148, 163, 184, .05);
  color: #9FB0C0;
  cursor: pointer;
  transition: background .14s ease, color .14s ease, border-color .14s ease;
}
.pm-icon-btn:hover:not(:disabled) { color: #6CA0FF; border-color: rgba(76, 141, 255, .4); background: rgba(76, 141, 255, .1); }
.pm-icon-btn:disabled { opacity: .5; cursor: default; }
.pm-icon-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.pm-icon-btn svg.spin { animation: pm-spin .9s linear infinite; }
@keyframes pm-spin { to { transform: rotate(360deg); } }

.svc-inspector {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* Tabs —— 桌面工具栏标签 */
.svc-tabs {
  display: flex;
  gap: 2px;
  padding: 2px;
  margin-bottom: 16px;
  border-radius: 9px;
  background: rgba(148, 163, 184, .06);
  border: 1px solid rgba(148, 163, 184, .1);
  width: fit-content;
}
.svc-tab {
  appearance: none;
  padding: 6px 16px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #7D8794;
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background .14s ease, color .14s ease;
}
.svc-tab:hover { color: #C9D1D9; }
.svc-tab.active {
  background: rgba(76, 141, 255, .16);
  color: #CFE0FF;
  box-shadow: inset 0 0 0 1px rgba(76, 141, 255, .26);
}
.svc-pane {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* 指标卡 —— 轻量 */
.svc-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}
.svc-card {
  --tone: #6CA0FF;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-radius: 10px;
  background: linear-gradient(180deg, rgba(148, 163, 184, .045), rgba(148, 163, 184, .015));
  border: 1px solid rgba(148, 163, 184, .1);
}
.svc-card.tone-blue { --tone: #6CA0FF; }
.svc-card.tone-green { --tone: #3FB950; }
.svc-card.tone-cyan { --tone: #39C5CF; }
.svc-card.tone-violet { --tone: #BC8CFF; }
.svc-card.tone-orange { --tone: #D29922; }
.svc-card.tone-red { --tone: #F85149; }
.svc-card-ico {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 8px;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 14%, transparent);
}
.svc-card-ico svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.svc-card-body { min-width: 0; display: flex; flex-direction: column; }
.svc-card-label { color: #8B95A1; font-size: 10.5px; letter-spacing: .02em; }
.svc-card-body strong {
  color: #E6EDF3;
  font-size: 17px;
  font-weight: 660;
  line-height: 1.15;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.svc-card-body em {
  margin-top: 1px;
  color: #6B7480;
  font-size: 10px;
  font-style: normal;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 两栏 Inspector 区 */
.svc-cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 22px;
}
.svc-sec { display: flex; flex-direction: column; }
.svc-sec-title {
  margin: 0 0 11px;
  color: #B6C2CF;
  font-size: 12px;
  font-weight: 620;
  letter-spacing: .02em;
}
.svc-sec-title:not(:first-child) { margin-top: 18px; }

/* 进度条 */
.svc-bars { display: flex; flex-direction: column; gap: 11px; }
.svc-bars label {
  display: grid;
  grid-template-columns: 38px 1fr 42px;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
}
.svc-bars label > span { color: #8B95A1; }
.svc-bars label > i {
  height: 6px;
  border-radius: 999px;
  background: rgba(148, 163, 184, .12);
  overflow: hidden;
}
.svc-bars label > i b {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #4C8DFF, #6CA0FF);
}
.svc-bars label > em { color: #C9D1D9; font-style: normal; text-align: right; font-variant-numeric: tabular-nums; }
.svc-bars-lg label { grid-template-columns: 44px 1fr 48px; }
.svc-bars-lg label > i { height: 9px; }

/* 运行时信息 */
.svc-runtime { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.rt-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(148, 163, 184, .04);
  border: 1px solid rgba(148, 163, 184, .09);
}
.rt-ico {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 7px;
  color: #8FA0B2;
  background: rgba(148, 163, 184, .08);
}
.rt-ico svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.rt-cell em { display: block; color: #7D8794; font-size: 10.5px; font-style: normal; }
.rt-cell b { display: block; margin-top: 2px; color: #DCE3EA; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }

/* 服务信息 key-value */
.svc-kv { list-style: none; margin: 0; padding: 0; }
.svc-kv li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 2px;
  border-bottom: 1px solid rgba(148, 163, 184, .08);
  font-size: 12px;
}
.svc-kv li:last-child { border-bottom: 0; }
.svc-kv li > span { color: #8B95A1; flex: none; min-width: 84px; }
.svc-kv li > b { color: #DCE3EA; font-weight: 550; margin-left: auto; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kv-badge {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-style: normal;
  font-weight: 600;
}
.kv-badge.tone-green { color: #3FB950; background: rgba(63, 185, 80, .1); }
.kv-badge.tone-orange { color: #D29922; background: rgba(210, 153, 34, .1); }
.kv-badge.tone-red { color: #F85149; background: rgba(248, 81, 73, .1); }

/* 核心状态网格 */
.svc-core { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; }
.svc-core-cell {
  --tone: #6CA0FF;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 11px;
  border-radius: 9px;
  background: rgba(148, 163, 184, .04);
  border: 1px solid rgba(148, 163, 184, .09);
}
.svc-core-cell.tone-blue { --tone: #6CA0FF; }
.svc-core-cell.tone-green { --tone: #3FB950; }
.svc-core-cell.tone-cyan { --tone: #39C5CF; }
.svc-core-cell.tone-violet { --tone: #BC8CFF; }
.svc-core-cell.tone-orange { --tone: #D29922; }
.svc-core-cell.tone-red { --tone: #F85149; }
.cc-head { display: inline-flex; align-items: center; gap: 6px; color: #8B95A1; font-size: 11px; }
.cc-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--tone); box-shadow: 0 0 0 3px color-mix(in srgb, var(--tone) 18%, transparent); }
.svc-core-cell b { color: #E6EDF3; font-size: 13px; font-weight: 620; }
.svc-core-cell em { color: #6B7480; font-size: 10px; font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 原始指标表 —— 桌面属性表 */
.svc-rawtable {
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, .1);
  overflow: hidden;
}
.raw-head {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  padding: 8px 14px;
  background: rgba(148, 163, 184, .05);
  color: #8B95A1;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
}
.raw-body { max-height: 50vh; overflow: auto; }
.raw-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  padding: 7px 14px;
  font-size: 12px;
  border-top: 1px solid rgba(148, 163, 184, .06);
}
.raw-row:nth-child(odd) { background: rgba(148, 163, 184, .018); }
.raw-name { color: #9FB0C0; font-family: "SFMono-Regular", Consolas, monospace; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.raw-val { color: #DCE3EA; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 底部操作栏 */
.svc-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid rgba(148, 163, 184, .1);
}
.foot-sync { display: inline-flex; align-items: center; gap: 7px; color: #7D8794; font-size: 11.5px; }
.foot-sync .cc-dot { --tone: #3FB950; }
.foot-btns { display: flex; gap: 8px; }
.foot-ghost, .foot-primary {
  height: 32px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background .14s ease, border-color .14s ease, color .14s ease;
}
.foot-ghost {
  border: 1px solid rgba(148, 163, 184, .2);
  background: transparent;
  color: #B6C2CF;
}
.foot-ghost:hover { border-color: rgba(148, 163, 184, .36); color: #E6EDF3; background: rgba(148, 163, 184, .06); }
.foot-primary {
  border: 1px solid rgba(76, 141, 255, .5);
  background: linear-gradient(180deg, #4C8DFF, #3B7DF0);
  color: #fff;
}
.foot-primary:hover { background: linear-gradient(180deg, #5C99FF, #4685F5); }

@media (max-width: 760px) {
  .svc-cols { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .svc-runtime { grid-template-columns: 1fr; }
}

/* ============================================================
   亮色主题覆盖（<html> 上挂 .theme-light 时生效）
   仅重定义本地语义变量，面板/内嵌块/分隔线随之翻转为亮色
   ============================================================ */
:global(html.theme-light) .workbench {
  --map-base: linear-gradient(145deg, #eef2f7, #f8fafc 60%, #e2e8f0);
  --scope-bg: rgba(255, 255, 255, .92);
  --console-bg: #f8fafc;
}
:global(html.theme-light) .log-console {
  border-color: var(--inner-border);
}
:global(html.theme-light) .conn-strip code {
  color: var(--muted);
}
:global(html.theme-light) .map-scope {
  box-shadow: 0 6px 16px rgba(15, 23, 42, .1);
}
</style>

<!-- 弹窗外壳主题（naive card 由 body 渲染，需非 scoped 全局样式） -->
<style lang="scss">
.panel-modal.n-card {
  background: linear-gradient(180deg, #161C24 0%, #11161D 42%, #0E131A 100%);
  border: 1px solid rgba(148, 163, 184, .12);
  border-radius: 14px;
  box-shadow: 0 18px 56px -22px rgba(0, 0, 0, .7), 0 0 0 1px rgba(0, 0, 0, .3);
  overflow: hidden;
}
.panel-modal.n-card > .n-card-header {
  padding: 16px 18px;
  border-bottom: 1px solid rgba(148, 163, 184, .1);
  background: rgba(148, 163, 184, .02);
}
.panel-modal.n-card > .n-card-header .n-card-header__main { width: 100%; }
.panel-modal.n-card > .n-card-header .n-card-header__extra { margin-left: 12px; }
.panel-modal.n-card > .n-card-header .n-card-header__close {
  --n-close-icon-color: #7D8794;
  --n-close-icon-color-hover: #E6EDF3;
  --n-close-color-hover: rgba(148, 163, 184, .12);
  --n-close-color-pressed: rgba(148, 163, 184, .18);
  margin-left: 10px;
}
.panel-modal.n-card > .n-card__content {
  padding: 18px;
  max-height: 76vh;
  overflow: auto;
}
.panel-modal.is-inspector.n-card > .n-card__content { padding: 18px 20px 16px; }

/* 细滚动条 —— 桌面工具感 */
.panel-modal .n-card__content::-webkit-scrollbar,
.panel-modal .raw-body::-webkit-scrollbar { width: 8px; height: 8px; }
.panel-modal .n-card__content::-webkit-scrollbar-thumb,
.panel-modal .raw-body::-webkit-scrollbar-thumb {
  border-radius: 8px;
  background: rgba(148, 163, 184, .18);
}
.panel-modal .n-card__content::-webkit-scrollbar-thumb:hover,
.panel-modal .raw-body::-webkit-scrollbar-thumb:hover { background: rgba(148, 163, 184, .3); }
.panel-modal .n-card__content::-webkit-scrollbar-track,
.panel-modal .raw-body::-webkit-scrollbar-track { background: transparent; }

/* ============================================================
   亮色主题：弹窗外壳 + Inspector 内容（teleport 到 body，用全局选择器）
   ============================================================ */
html.theme-light .panel-modal.n-card {
  background: #ffffff;
  border: 1px solid var(--line);
  box-shadow: 0 18px 56px -22px rgba(15, 23, 42, .28), 0 0 0 1px rgba(15, 23, 42, .04);
}
html.theme-light .panel-modal.n-card > .n-card-header {
  border-bottom: 1px solid var(--line-soft);
  background: #f8fafc;
}
html.theme-light .panel-modal.n-card > .n-card-header .n-card-header__close {
  --n-close-icon-color: #64748b;
  --n-close-icon-color-hover: #0f172a;
  --n-close-color-hover: rgba(15, 23, 42, .06);
  --n-close-color-pressed: rgba(15, 23, 42, .1);
}
html.theme-light .panel-modal .n-card__content::-webkit-scrollbar-thumb,
html.theme-light .panel-modal .raw-body::-webkit-scrollbar-thumb { background: rgba(15, 23, 42, .16); }
html.theme-light .panel-modal .n-card__content::-webkit-scrollbar-thumb:hover,
html.theme-light .panel-modal .raw-body::-webkit-scrollbar-thumb:hover { background: rgba(15, 23, 42, .26); }

/* Inspector 头部文字 */
html.theme-light .panel-modal .pm-head-text h3 { color: var(--title); }
html.theme-light .panel-modal .pm-head-text p { color: var(--muted); }
html.theme-light .panel-modal .pm-status {
  color: var(--muted);
  background: rgba(15, 23, 42, .05);
  border-color: var(--line);
}
html.theme-light .panel-modal .pm-icon-btn {
  color: var(--muted);
  background: rgba(15, 23, 42, .04);
  border-color: var(--line);
}
html.theme-light .panel-modal .pm-icon-btn:hover:not(:disabled) {
  color: var(--blue);
  border-color: rgba(22, 119, 255, .4);
  background: rgba(22, 119, 255, .08);
}

/* 地图预览：底部信息卡 + 画布边框（弹窗在 body 内取不到 .workbench 变量） */
html.theme-light .panel-modal .pm-map-canvas { border-color: var(--line); }
html.theme-light .panel-modal .pm-map-meta > div {
  background: #f8fafc;
  border-color: var(--line-soft);
}
html.theme-light .panel-modal .pm-map-meta span { color: var(--muted); }
html.theme-light .panel-modal .pm-map-meta b { color: var(--title); }

/* Tab */
html.theme-light .svc-tab { color: var(--muted); }
html.theme-light .svc-tab:hover { color: var(--title); }
html.theme-light .svc-tab.active {
  background: rgba(22, 119, 255, .1);
  color: var(--blue-deep);
  box-shadow: inset 0 0 0 1px rgba(22, 119, 255, .22);
}

/* 指标卡 / 进度 / 运行时 / KV / 核心 / 原始表 文字 */
html.theme-light .svc-card-label,
html.theme-light .svc-bars label > span,
html.theme-light .svc-kv li > span,
html.theme-light .cc-head,
html.theme-light .raw-head,
html.theme-light .rt-cell em,
html.theme-light .foot-sync { color: var(--muted); }
html.theme-light .svc-card-body em,
html.theme-light .svc-core-cell em { color: var(--muted-2); }
html.theme-light .svc-card-body strong,
html.theme-light .svc-core-cell b,
html.theme-light .rt-cell b,
html.theme-light .svc-kv li > b,
html.theme-light .raw-val { color: var(--title); }
html.theme-light .svc-bars label > em { color: var(--text); }
html.theme-light .raw-name { color: var(--muted); }
html.theme-light .rt-ico { color: var(--muted); }
html.theme-light .svc-sec-title { color: var(--title); }

/* 卡片 / 单元格底与描边（亮色用更实的浅灰） */
html.theme-light .svc-card,
html.theme-light .rt-cell,
html.theme-light .svc-core-cell {
  background: #f8fafc;
  border-color: var(--line-soft);
}
html.theme-light .svc-bars label > i,
html.theme-light .svc-rawtable { border-color: var(--line-soft); }
html.theme-light .svc-bars label > i { background: rgba(15, 23, 42, .07); }
html.theme-light .svc-kv li,
html.theme-light .raw-row { border-color: var(--line-soft); }
html.theme-light .raw-head { background: #f1f5f9; }
html.theme-light .raw-row:nth-child(odd) { background: rgba(15, 23, 42, .015); }
html.theme-light .svc-foot { border-color: var(--line-soft); }
html.theme-light .foot-ghost { border-color: var(--line); color: var(--text); }
html.theme-light .foot-ghost:hover {
  border-color: var(--line-strong);
  color: var(--title);
  background: #f1f5f9;
}
</style>
