<script setup lang="ts">
import { NButton, NCard, NDataTable, NEmpty, NInput, NProgress, useMessage } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, h, onMounted, ref } from "vue";

import Panel from "@/components/ui/Panel.vue";
import { useCacheStore } from "@/stores/cache";
import type { CacheItem, CacheTask } from "@/types";

const store = useCacheStore();
const message = useMessage();

const search = ref("");
const taskLog = ref<[string, string, string][]>([]);

onMounted(() => {
  store.startPolling();
});

function pushLog(level: "INFO" | "WARN" | "ERROR", text: string) {
  const t = new Date().toTimeString().slice(0, 8);
  taskLog.value.unshift([t, level, text]);
  if (taskLog.value.length > 80) taskLog.value.length = 80;
}
function clearLog() {
  taskLog.value = [];
}

async function onRefresh() {
  try {
    await store.refresh();
    message.success(`已同步 ${store.state.items.length} 个缓存条目`);
    pushLog("INFO", `GWC 同步完成，获取 ${store.state.items.length} 条`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    message.error(`同步失败：${msg}`);
    pushLog("ERROR", `GWC 同步失败：${msg}`);
  }
}

async function onSubmitTask(strategy?: "skip" | "clear" | "seed" | "rebuild") {
  if (!active.value) {
    message.warning("请先在左侧选择一个缓存条目");
    return;
  }
  if (active.value.enabled === false) {
    message.warning(active.value.message || "当前缓存条目不可提交任务");
    return;
  }
  if (strategy) store.selectStrategy(strategy);
  if (store.state.activeStrategy === "skip") {
    message.info("当前策略为「不清理缓存」，无需提交任务");
    pushLog("INFO", `跳过清理：${active.value.layer}（策略：不清理缓存）`);
    return;
  }
  try {
    await store.submitActiveTask(store.state.activeStrategy);
    const layer = active.value?.layer;
    const verb = strategyTitle.value;
    message.success(`已提交${verb}任务：${layer}`);
    pushLog(
      "INFO",
      `提交 ${verb} 任务：${layer} · ${active.value?.gridSet} · Zoom ${active.value?.zoomRange}`,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    message.error(`提交失败：${msg}`);
    pushLog("ERROR", `GWC 任务提交失败：${msg}`);
  }
}

async function onCancelTask(task: CacheTask) {
  try {
    await store.cancelTask(task.id);
    message.success(`已取消任务：${task.title}`);
    pushLog("WARN", `取消 GWC 任务：${task.layerFq ?? task.layer ?? task.title}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    message.error(`取消失败：${msg}`);
    pushLog("ERROR", `取消 GWC 任务失败：${msg}`);
  }
}

const statusLabel: Record<CacheItem["status"], string> = {
  ok: "正常",
  pending: "待清理",
  rebuilding: "重切中",
};

const taskStatusLabel: Record<CacheTask["status"], string> = {
  running: "运行中",
  done: "完成",
  failed: "失败",
};

const taskTypeLabel: Record<NonNullable<CacheTask["type"]>, string> = {
  truncate: "清理",
  seed: "预切",
  reseed: "重切",
};

function formatEta(seconds?: number) {
  const n = Math.max(0, Math.round(seconds ?? 0));
  if (!n) return "—";
  if (n < 60) return `${n}s`;
  const m = Math.floor(n / 60);
  const s = n % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

const active = computed(() => store.activeCache);

const opForm = computed(() => {
  const c = active.value;
  if (!c) return [];
  return [
    ["目标图层", c.layer],
    ["GridSet", c.gridSet],
    ["Zoom 范围", `Zoom ${c.zoomRange}`],
    ["瓦片格式", c.format ?? "—"],
    ["可用格式", c.formats?.join(" / ") || "—"],
    ["缓存大小", c.size],
    ["当前状态", statusLabel[c.status]],
    ["是否可提交", c.enabled === false ? c.message ?? "否" : "是"],
    ["执行策略", strategyTitle.value],
  ];
});

const strategies = [
  { key: "skip" as const, title: "不清理缓存", desc: "适合未使用 WMTS 的图层", lv: "low" },
  { key: "clear" as const, title: "只清理当前图层缓存", desc: "适合小范围样式修改", lv: "mid" },
  { key: "seed" as const, title: "预切缓存", desc: "为新图层或空缓存生成瓦片", lv: "mid" },
  { key: "rebuild" as const, title: "重切缓存", desc: "刷新已有瓦片，适合正式发布", lv: "high" },
];

const strategyTitle = computed(
  () => strategies.find((s) => s.key === store.state.activeStrategy)?.title ?? "",
);

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return store.state.items;
  return store.state.items.filter(
    (c) =>
      c.layer.toLowerCase().includes(q) ||
      c.gridSet.toLowerCase().includes(q) ||
      (c.format ?? "").toLowerCase().includes(q) ||
      statusLabel[c.status].includes(q),
  );
});

const taskLog0 = [
  ["初始化", "INFO", "点击「同步」从 GWC 拉取真实缓存条目"],
] as [string, string, string][];

const cacheColumns: DataTableColumns<CacheItem> = [
  { title: "图层", key: "layer", ellipsis: { tooltip: true } },
  { title: "GridSet", key: "gridSet" },
  { title: "Zoom", key: "zoomRange", render: (c) => `Zoom ${c.zoomRange}` },
  { title: "格式", key: "format", render: (c) => c.format ?? "—" },
  {
    title: "状态",
    key: "status",
    render: (c) =>
      h(
        "span",
        { class: c.enabled === false ? "cache-off" : c.status === "ok" ? "cache-ok" : "cache-warn" },
        c.enabled === false ? "不可提交" : statusLabel[c.status],
      ),
  },
  { title: "大小", key: "size" },
];
function cacheRowProps(c: CacheItem) {
  return {
    class: c.id === store.state.activeId ? "selected-row" : "",
    style: "cursor:pointer",
    onClick: () => store.select(c.id),
  };
}
</script>

<template>
  <div class="cache-grid">
    <div class="cache-col">
    <Panel>
      <template #title>图层缓存列表</template>
      <template #extra>
        <NButton size="tiny" type="primary" ghost :loading="store.loading" @click="onRefresh">
          同步 GWC
        </NButton>
      </template>
      <div class="search">
        <NInput v-model:value="search" placeholder="搜索图层 / GridSet / 状态" clearable size="small" />
      </div>
      <NDataTable
        class="cache-table"
        :columns="cacheColumns"
        :data="filteredItems"
        :row-props="cacheRowProps"
        size="small"
        :bordered="false"
      >
        <template #empty>点击「同步 GWC」拉取真实缓存条目</template>
      </NDataTable>
    </Panel>

    <Panel title="缓存操作">
      <dl class="cache-form">
        <div v-for="(r, i) in opForm" :key="i" class="cache-form-row">
          <dt>{{ r[0] }}</dt>
          <dd>{{ r[1] }}</dd>
        </div>
      </dl>
      <div class="button-row">
        <NButton size="small" :disabled="store.loading || !active || active.enabled === false" @click="onSubmitTask('clear')">仅清理缓存</NButton>
        <NButton size="small" :disabled="store.loading || !active || active.enabled === false" @click="onSubmitTask('seed')">预切缓存</NButton>
        <NButton size="small" :disabled="store.loading || !active || active.enabled === false" @click="onSubmitTask('rebuild')">重切缓存</NButton>
        <NButton size="small" type="primary" :loading="store.loading" :disabled="store.loading || !active || active.enabled === false" @click="onSubmitTask()">
          提交任务
        </NButton>
      </div>
    </Panel>

    <Panel title="任务进度">
      <div class="task-cards">
        <NCard v-for="t in store.state.tasks" :key="t.id" class="task-card" :class="t.status" :bordered="false" content-style="padding:14px">
          <div class="task-head">
            <b>{{ t.title }}</b>
            <span>{{ taskStatusLabel[t.status] }}</span>
          </div>
          <p class="task-meta">
            {{ t.type ? taskTypeLabel[t.type] : "GWC" }} · {{ t.gridSet ?? "—" }} · {{ t.format ?? "—" }} · Zoom {{ t.zoomStart ?? 0 }}-{{ t.zoomStop ?? 0 }}
          </p>
          <NProgress type="line" :percentage="t.percent" :height="8" :show-indicator="false" />
          <em>{{ t.percent }}% · {{ t.processed ?? 0 }}/{{ t.total ?? 0 }} · ETA {{ formatEta(t.remainingSeconds) }}</em>
          <small v-if="t.gwcTaskIds?.length">GWC Task ID：{{ t.gwcTaskIds.join(", ") }}</small>
          <small v-if="t.message">{{ t.message }}</small>
          <NButton v-if="t.status === 'running'" size="tiny" tertiary type="warning" :loading="store.loading" @click="onCancelTask(t)">
            取消任务
          </NButton>
        </NCard>
        <NEmpty v-if="!store.state.tasks.length" description="暂无真实 GWC 任务进度" />
      </div>
    </Panel>
    </div>

    <div class="cache-col">
    <Panel title="缓存策略建议">
      <div class="strategy-cards">
        <NCard
          v-for="s in strategies"
          :key="s.key"
          class="strategy-card"
          :class="{ active: s.key === store.state.activeStrategy }"
          :bordered="false"
          content-style="padding:12px 14px"
          @click="store.selectStrategy(s.key)"
        >
          <i class="bullet" :class="s.lv" />
          <b>{{ s.title }}</b>
          <p>{{ s.desc }}</p>
        </NCard>
      </div>
    </Panel>
    </div>

    <Panel class="cache-log">
      <template #title>任务日志</template>
      <template #extra>
        <a @click="clearLog">清空</a>
      </template>
      <div class="task-log">
        <p v-if="!taskLog.length" class="log-line info">
          <span>{{ taskLog0[0][0] }}</span>
          <em>{{ taskLog0[0][1] }}</em>
          <b>{{ taskLog0[0][2] }}</b>
        </p>
        <p v-for="(l, i) in taskLog" :key="i" class="log-line" :class="l[1].toLowerCase()">
          <span>{{ l[0] }}</span>
          <em>{{ l[1] }}</em>
          <b>{{ l[2] }}</b>
        </p>
      </div>
    </Panel>
  </div>
</template>

<style scoped lang="scss">
.cache-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  align-items: start;
}
.cache-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.cache-grid > .cache-log {
  grid-column: 1 / 3;
}

.cache-table {
  padding: 0 14px 12px;
}
.cache-table :deep(.cache-ok) { color: var(--green); font-weight: 600; }
.cache-table :deep(.cache-warn) { color: #f0a73a; font-weight: 600; }
.cache-table :deep(.cache-off) { color: var(--muted); font-weight: 600; }
.cache-table :deep(.selected-row td) { background: var(--active) !important; }
/* 搜索框只保留外边距，去掉全局 .search 的边框/背景/内边距，避免与 NInput 自带边框双重框 */
.search {
  height: auto;
  margin: 8px 12px 6px;
  padding: 0;
  border: none;
  background: transparent;
}

.cache-form {
  margin: 0;
  padding: 4px 14px 10px;
}
.cache-form-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}
.cache-form-row:last-child {
  border-bottom: none;
}
.cache-form dt {
  flex: none;
  color: var(--muted);
  font-size: 13px;
}
.cache-form dd {
  margin: 0;
  overflow: hidden;
  color: var(--title-2);
  font-weight: 500;
  font-size: 13px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.strategy-cards {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  padding: 12px;
}
.strategy-card {
  cursor: pointer;
  border: 1px solid var(--line) !important;
  border-radius: 6px !important;
  background: var(--surface-item) !important;
}
.strategy-card.active {
  border-color: var(--blue) !important;
  background: var(--active) !important;
}
.strategy-card b {
  display: block;
  margin: 6px 0 4px;
  font-weight: 600;
}
.strategy-card p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.task-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 16px;
}
.task-card {
  border: 1px solid var(--line-soft) !important;
  border-radius: 6px !important;
  background: transparent !important;
}
.task-card.done { border-color: rgba(34,197,94,.35) !important; }
.task-card.failed { border-color: rgba(239,68,68,.42) !important; }
.task-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.task-head b { min-width: 0; font-weight: 600; }
.task-head span { flex: none; color: var(--cyan); font-size: 12px; }
.task-card.failed .task-head span { color: #ff766e; }
.task-card.done .task-head span { color: var(--green); }
.task-meta {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.task-card em,
.task-card small {
  display: block;
  margin-top: 6px;
  color: var(--muted);
  font-style: normal;
  font-size: 12px;
  line-height: 1.5;
}
.task-card :deep(.n-button) { margin-top: 10px; }
.task-card :deep(.n-progress) { margin-top: 10px; }
.task-card :deep(.n-progress-graph-line-rail) { background: var(--surface-soft) !important; }

.task-log {
  max-height: 260px;
  padding: 12px 16px;
  overflow: auto;
  font-family: Consolas, "JetBrains Mono", monospace;
}
</style>
