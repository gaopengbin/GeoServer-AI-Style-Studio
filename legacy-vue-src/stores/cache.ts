import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import {
  getGwcLayerDetail,
  getGwcSeedTasks,
  killGwcSeedTasks,
  listGwcLayers,
  submitGwcSeedTask,
  type GwcSeedTaskRow,
  type GwcSeedType,
} from "@/services/geoserver-api";
import type { CacheItem, CacheTask } from "@/types";
import { useConnectionsStore } from "./connections";
import { persistRef } from "./persistence";
import { assertCanMutateGeoServer } from "./writeGuard";

type CacheStrategy = "skip" | "clear" | "seed" | "rebuild";

const taskTypeLabel: Record<GwcSeedType, string> = {
  seed: "预切缓存",
  reseed: "重切缓存",
  truncate: "清理缓存",
};

function nowText(): string {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

function splitLayer(layerFq: string): { workspace?: string; bareLayer: string } {
  const idx = layerFq.indexOf(":");
  if (idx < 0) return { bareLayer: layerFq };
  return { workspace: layerFq.slice(0, idx), bareLayer: layerFq.slice(idx + 1) };
}

function pickFormat(formats: string[]): string {
  return formats.find((f) => f === "image/png") ?? formats[0] ?? "image/png";
}

function statusFromType(type: GwcSeedType): CacheItem["status"] {
  return type === "truncate" ? "pending" : "rebuilding";
}

function seedTypeFromAction(action: CacheStrategy | GwcSeedType): GwcSeedType | null {
  if (action === "skip") return null;
  if (action === "clear" || action === "truncate") return "truncate";
  if (action === "seed") return "seed";
  return "reseed";
}

function aggregateRows(rows: GwcSeedTaskRow[]) {
  const processed = rows.reduce((sum, r) => sum + Math.max(0, r.processed), 0);
  const total = rows.reduce((sum, r) => sum + Math.max(0, r.total), 0);
  const remainingSeconds = rows.length ? Math.max(...rows.map((r) => Math.max(0, r.remainingSeconds))) : 0;
  const rawStatus = rows.some((r) => r.statusCode === -1)
    ? -1
    : rows.some((r) => r.statusCode === 1)
      ? 1
      : rows.some((r) => r.statusCode === 0)
        ? 0
        : 2;
  return {
    processed,
    total,
    remainingSeconds,
    rawStatus: rawStatus as CacheTask["rawStatus"],
    taskIds: rows.map((r) => r.taskId).filter((id) => Number.isFinite(id)),
    percent: total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0,
  };
}

export const useCacheStore = defineStore("cache", () => {
  const state = reactive({
    items: [] as CacheItem[],
    tasks: [] as CacheTask[],
    activeId: "" as string,
    activeStrategy: "rebuild" as CacheStrategy,
  });
  persistRef(state, { key: "cache", pick: ["activeId", "activeStrategy"] });

  const loading = ref(false);
  const polling = ref(false);
  const lastError = ref<string | null>(null);
  const lastSyncAt = ref<number | null>(null);
  let pollTimer: number | null = null;

  const activeCache = computed<CacheItem | undefined>(() =>
    state.items.find((c) => c.id === state.activeId),
  );

  function select(id: string) {
    state.activeId = id;
  }

  function selectStrategy(s: typeof state.activeStrategy) {
    state.activeStrategy = s;
  }

  function hasRunningTasks() {
    return state.tasks.some((t) => t.status === "running");
  }

  function updateItemStatus(layerFq: string | undefined, gridSet: string | undefined, status: CacheItem["status"]) {
    if (!layerFq || !gridSet) return;
    const item = state.items.find((c) => (c.layerFq ?? c.layer) === layerFq && c.gridSet === gridSet);
    if (item) item.status = status;
  }

  /** 从 GWC 拉真实图层列表，并展开每个图层的 gridSet 行。 */
  async function refresh() {
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      const layers = await listGwcLayers(cred);
      const items: CacheItem[] = [];
      for (const l of layers) {
        try {
          const d = await getGwcLayerDetail(cred, l.name);
          const formats = d.formats.length ? d.formats : ["image/png"];
          const format = pickFormat(formats);
          const layerParts = splitLayer(l.name);
          if (d.gridSets.length === 0) {
            items.push({
              id: `${l.name}@-`,
              layer: l.name,
              layerFq: l.name,
              workspace: l.workspace ?? layerParts.workspace,
              bareLayer: l.bare ?? layerParts.bareLayer,
              gridSet: "未配置",
              zoomRange: "—",
              zoomStart: 0,
              zoomStop: 0,
              format,
              formats,
              enabled: false,
              status: "ok",
              size: "—",
              message: "该 GWC 图层没有 GridSet 配置，无法提交 seed/reseed/truncate",
            });
          } else {
            for (const gs of d.gridSets) {
              items.push({
                id: `${l.name}@${gs.name}`,
                layer: l.name,
                layerFq: l.name,
                workspace: l.workspace ?? layerParts.workspace,
                bareLayer: l.bare ?? layerParts.bareLayer,
                gridSet: gs.name,
                zoomRange: `${gs.zoomStart}-${gs.zoomStop}`,
                zoomStart: gs.zoomStart,
                zoomStop: gs.zoomStop,
                format,
                formats,
                enabled: d.enabled,
                status: "ok",
                size: "—",
                message: d.enabled ? undefined : "该 GWC 图层已禁用",
              });
            }
          }
        } catch (e) {
          console.warn(`[cache] getGwcLayerDetail ${l.name} failed`, e);
        }
      }
      state.items = items;
      lastSyncAt.value = Date.now();
      if (!state.items.some((c) => c.id === state.activeId)) {
        state.activeId = state.items[0]?.id ?? "";
      }
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  async function submitActiveTask(typeOrStrategy?: GwcSeedType | CacheStrategy) {
    const item = activeCache.value;
    if (!item) throw new Error("未选择缓存项");
    if (item.enabled === false) throw new Error(item.message || "当前缓存条目不可提交任务");
    const type = typeOrStrategy ? seedTypeFromAction(typeOrStrategy) : seedTypeFromAction(state.activeStrategy);
    if (!type) throw new Error("当前策略为不清理缓存，无需提交任务");
    assertCanMutateGeoServer("提交 GWC 缓存任务");
    const layerFq = item.layerFq ?? item.layer;
    if (state.tasks.some((t) => t.status === "running" && (t.layerFq ?? t.layer) === layerFq)) {
      throw new Error(`图层 ${layerFq} 已有运行中的 GWC 任务，请等待完成或先取消`);
    }
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      await submitGwcSeedTask(cred, {
        layerFq,
        type,
        gridSet: item.gridSet,
        zoomStart: item.zoomStart ?? 0,
        zoomStop: item.zoomStop ?? 14,
        format: item.format ?? "image/png",
        threadCount: 1,
      });
      item.status = statusFromType(type);
      const at = nowText();
      const task: CacheTask = {
        id: `${Date.now()}-${type}-${item.id}`,
        title: `${taskTypeLabel[type]}：${layerFq}`,
        percent: 0,
        status: "running",
        operator: conn.currentConnection?.username ?? "GeoServer",
        type,
        layer: item.layer,
        layerFq,
        gridSet: item.gridSet,
        format: item.format ?? "image/png",
        zoomStart: item.zoomStart ?? 0,
        zoomStop: item.zoomStop ?? 14,
        processed: 0,
        total: 0,
        remainingSeconds: 0,
        gwcTaskIds: [],
        rawStatus: 0,
        startedAt: at,
        updatedAt: at,
        message: "任务已提交，等待 GWC 任务队列返回进度",
      };
      state.tasks = [task, ...state.tasks.filter((t) => t.id !== task.id)].slice(0, 20);
      startPolling();
      void pollTasks(layerFq);
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  async function truncateActive() {
    await submitActiveTask("truncate");
  }

  async function pollTasks(layerFq?: string) {
    if (polling.value) return;
    const running = state.tasks.filter((t) => t.status === "running" && (!layerFq || (t.layerFq ?? t.layer) === layerFq));
    if (!running.length) {
      if (!hasRunningTasks()) stopPolling();
      return;
    }
    polling.value = true;
    try {
      const conn = useConnectionsStore();
      const cred = await conn.buildCredential();
      const layers = Array.from(new Set(running.map((t) => t.layerFq ?? t.layer).filter(Boolean))) as string[];
      for (const fq of layers) {
        const rows = await getGwcSeedTasks(cred, fq);
        const tasks = state.tasks.filter((t) => t.status === "running" && (t.layerFq ?? t.layer) === fq);
        for (const task of tasks) {
          const ageMs = task.startedAt ? Date.now() - new Date(task.startedAt.replace(" ", "T")).getTime() : 0;
          task.updatedAt = nowText();
          if (!rows.length) {
            if (ageMs < 3_000) {
              task.message = "等待 GWC 注册任务";
              continue;
            }
            task.status = "done";
            task.percent = 100;
            task.remainingSeconds = 0;
            task.message = "GWC 已无运行任务，判定完成";
            updateItemStatus(task.layerFq, task.gridSet, "ok");
            continue;
          }
          const agg = aggregateRows(rows);
          task.processed = agg.processed;
          task.total = agg.total;
          task.remainingSeconds = agg.remainingSeconds;
          task.gwcTaskIds = agg.taskIds;
          task.rawStatus = agg.rawStatus;
          task.percent = agg.rawStatus === 2 ? 100 : agg.percent;
          if (agg.rawStatus === -1) {
            task.status = "failed";
            task.message = "GWC 任务已中止";
            updateItemStatus(task.layerFq, task.gridSet, "ok");
          } else if (agg.rawStatus === 2) {
            task.status = "done";
            task.message = "GWC 任务完成";
            updateItemStatus(task.layerFq, task.gridSet, "ok");
          } else {
            task.status = "running";
            task.message = agg.rawStatus === 0 ? "GWC 队列等待中" : "GWC 正在处理瓦片";
          }
        }
      }
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      for (const task of running) {
        task.status = "failed";
        task.updatedAt = nowText();
        task.message = `轮询失败：${lastError.value}`;
        updateItemStatus(task.layerFq, task.gridSet, "ok");
      }
    } finally {
      polling.value = false;
      if (!hasRunningTasks()) stopPolling();
    }
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = window.setInterval(() => {
      void pollTasks();
    }, 2_000);
    void pollTasks();
  }

  function stopPolling() {
    if (!pollTimer) return;
    window.clearInterval(pollTimer);
    pollTimer = null;
  }

  async function cancelTask(id: string) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) throw new Error(`任务 ${id} 不存在`);
    if (task.status !== "running") return;
    assertCanMutateGeoServer("取消 GWC 缓存任务");
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      await killGwcSeedTasks(cred, task.layerFq ?? task.layer, "all");
      task.status = "failed";
      task.rawStatus = -1;
      task.updatedAt = nowText();
      task.message = "已向 GWC 发送取消请求";
      updateItemStatus(task.layerFq, task.gridSet, "ok");
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
      if (!hasRunningTasks()) stopPolling();
    }
  }

  return {
    state,
    loading,
    polling,
    lastError,
    lastSyncAt,
    activeCache,
    select,
    selectStrategy,
    refresh,
    submitActiveTask,
    truncateActive,
    pollTasks,
    startPolling,
    stopPolling,
    cancelTask,
  };
});
