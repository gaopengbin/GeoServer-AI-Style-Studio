import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import { getGeoServerVersion, getSystemStatus, listGwcLayers } from "@/services/geoserver-api";
import { getSystemSnapshot } from "@/services/system";
import { isTauri } from "@/services/tauri";
import type { ServiceState } from "@/types";
import { useConnectionsStore } from "./connections";
import { useSettingsStore } from "./settings";

function emptyService(id: ServiceState["id"], name: string, status: ServiceState["status"], version = "—", uptime = "—"): ServiceState {
  return { id, name, version, uptime, cpu: 0, mem: 0, status };
}

function metricNumber(metrics: { name: string; value: string }[], names: string[]): number | undefined {
  const hit = metrics.find((m) => names.includes(m.name));
  if (!hit) return undefined;
  const n = Number(String(hit.value).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : undefined;
}

function formatUptime(metrics: { name: string; value: string }[]): string {
  const raw = metrics.find((m) => m.name === "SYSTEM_UPTIME")?.value;
  const sec = Number(raw);
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}天${hours}小时`;
  if (hours > 0) return `${hours}小时${minutes}分钟`;
  return `${minutes}分钟`;
}

export const useSystemStore = defineStore("system", () => {
  const state = reactive({
    services: [] as ServiceState[],
    alerts: 0,
    queue: 0,
    cpu: 0,
    mem: 0,
    disk: 0,
    statusText: "未同步",
    lastSyncAt: "—",
    lastError: "",
    metricCount: 0,
    source: "pending" as "pending" | "tauri" | "browser",
  });

  const loading = ref(false);

  const tasksPercent = computed(() => Math.round((state.cpu + state.mem + state.disk) / 3));

  const statusClass = computed(() => {
    if (state.statusText === "正常") return "ok";
    if (state.statusText === "未同步" || state.statusText === "浏览器调试") return "warn";
    return "down";
  });

  function updateSummary() {
    const abnormal = state.services.filter((s) => s.status !== "running").length;
    state.alerts = abnormal;
    state.queue = 0;
    if (state.source === "browser") {
      state.statusText = "浏览器调试";
    } else if (!state.services.length && state.source === "pending") {
      state.statusText = "未同步";
    } else if (state.services.some((s) => s.status === "down")) {
      state.statusText = "异常";
    } else if (state.services.some((s) => s.status === "warn")) {
      state.statusText = "有提醒";
    } else {
      state.statusText = "正常";
    }
  }

  async function refresh() {
    if (loading.value) return;
    loading.value = true;
    try {
      if (!isTauri) {
        state.source = "browser";
        state.lastError = "浏览器开发模式不读取真实系统指标，请在 Tauri 桌面端查看";
        state.lastSyncAt = new Date().toTimeString().slice(0, 8);
        state.services = [];
        state.cpu = 0;
        state.mem = 0;
        state.disk = 0;
        state.metricCount = 0;
        updateSummary();
        return;
      }

      state.source = "tauri";
      const snapshot = await getSystemSnapshot();
      state.cpu = Math.round(snapshot.cpuPercent);
      state.mem = Math.round(snapshot.memoryPercent);
      state.disk = Math.round(snapshot.diskPercent);

      const conn = useConnectionsStore();
      const settings = useSettingsStore();
      const services: ServiceState[] = [];

      try {
        const cred = await conn.buildCredential();
        const [versions, metrics] = await Promise.all([
          getGeoServerVersion(cred),
          getSystemStatus(cred),
        ]);
        const geoserverVersion = versions.find((v) => /geoserver/i.test(v.name)) ?? versions[0];
        const gsCpu = metricNumber(metrics, ["GEOSERVER_CPU_USAGE", "CPU_LOAD"]);
        const gsMem = metricNumber(metrics, ["GEOSERVER_JVM_MEMORY_USAGE", "MEMORY_USED"]);
        services.push({
          id: "geoserver",
          name: "GeoServer",
          version: geoserverVersion?.version ?? "—",
          uptime: formatUptime(metrics),
          cpu: Math.round(gsCpu ?? 0),
          mem: Math.round(gsMem ?? 0),
          status: "running",
        });
        state.metricCount = metrics.length;

        try {
          const gwcLayers = await listGwcLayers(cred);
          services.push({
            id: "gwc",
            name: "GeoWebCache",
            version: "GWC REST",
            uptime: `图层 ${gwcLayers.length}`,
            cpu: 0,
            mem: 0,
            status: "running",
          });
        } catch (e) {
          services.push(emptyService("gwc", "GeoWebCache", "warn", "GWC REST", e instanceof Error ? e.message : "不可用"));
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        services.push(emptyService("geoserver", "GeoServer", "down", "—", msg));
        services.push(emptyService("gwc", "GeoWebCache", "down", "—", "GeoServer 不可用"));
        state.metricCount = 0;
      }

      const aiConfigured = Boolean(settings.state.ai.apiUrl && settings.state.ai.model && settings.state.ai.apiKeySaved);
      services.push({
        id: "ai",
        name: "AI 模型",
        version: settings.state.ai.model || "未配置",
        uptime: aiConfigured ? "已配置，手动测试" : "未配置",
        cpu: 0,
        mem: 0,
        status: aiConfigured ? "warn" : "down",
      });

      state.services = services;
      state.lastSyncAt = new Date().toTimeString().slice(0, 8);
      state.lastError = "";
      updateSummary();
    } catch (e) {
      state.lastError = e instanceof Error ? e.message : String(e);
      updateSummary();
    } finally {
      loading.value = false;
    }
  }

  function tick(_now: Date) {
    void refresh();
  }

  return { state, loading, tasksPercent, statusClass, refresh, tick };
});
