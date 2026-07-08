<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { useAppContext } from "@/stores/appContext";
import { useSystemStore } from "@/stores/system";

const system = useSystemStore();
const ctx = useAppContext();
const now = ref(new Date().toLocaleString("zh-CN", { hour12: false }));
let timer: number | undefined;

const metrics = computed(() => [
  { key: "cpu", label: "CPU", value: system.state.cpu, color: ctx.isLight ? "#1677ff" : "#7D8590" },
  { key: "mem", label: "内存", value: system.state.mem, color: "#39C5CF" },
  { key: "disk", label: "磁盘", value: system.state.disk, color: "#BC8CFF" },
]);

// 迷你环形指标：纯 SVG 实现，避免在状态栏内频繁实例化 ECharts 触发渲染期 setOption 崩溃。
const RING_R = 7;
const RING_C = 2 * Math.PI * RING_R;
const trackColor = computed(() => (ctx.isLight ? "rgba(15,40,70,.14)" : "rgba(110,118,129,.28)"));
function dashFor(value: number): string {
  const v = Math.max(0, Math.min(100, value));
  const filled = (v / 100) * RING_C;
  return `${filled} ${RING_C - filled}`;
}

async function refreshStatus() {
  now.value = new Date().toLocaleString("zh-CN", { hour12: false });
  await system.refresh();
}

onMounted(() => {
  void refreshStatus();
  timer = window.setInterval(() => {
    void refreshStatus();
  }, 5000);
});

onBeforeUnmount(() => {
  if (timer !== undefined) window.clearInterval(timer);
});
</script>

<template>
  <footer class="statusbar">
    <span>系统状态 <i class="dot" :class="system.statusClass" /> {{ system.state.statusText }}</span>
    <span>告警 <em class="badge red">{{ system.state.alerts }}</em></span>
    <span>任务队列 <em class="badge">{{ system.state.queue }}</em></span>
    <span v-for="m in metrics" :key="m.key" class="metric">
      <svg class="ring" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" :r="RING_R" fill="none" :stroke="trackColor" stroke-width="3" />
        <circle
          cx="9"
          cy="9"
          :r="RING_R"
          fill="none"
          :stroke="m.color"
          stroke-width="3"
          stroke-linecap="round"
          :stroke-dasharray="dashFor(m.value)"
          transform="rotate(-90 9 9)"
        />
      </svg>
      {{ m.label }} {{ m.value }}%
    </span>
    <span class="spacer" />
    <span>{{ now }}</span>
    <span class="refresh" :title="system.state.lastError || `来源：${system.state.source}`">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2.5 8a5.5 5.5 0 0 1 9.7-3.5M13.5 8a5.5 5.5 0 0 1-9.7 3.5" />
        <path d="M12.5 2v3h-3M3.5 14v-3h3" />
      </svg>
      {{ system.state.lastSyncAt }} 同步
    </span>
  </footer>
</template>

<style lang="scss" scoped>
.statusbar {
  display: flex;
  align-items: center;
  padding: 0 12px;
  gap: 12px;
  border-top-color: var(--line-soft);
  background: var(--statusbar-bg, #010409);
  color: var(--muted);
  font-size: 11px;
}
.statusbar > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.spacer { flex: 1; }
.badge {
  min-width: 0;
  height: auto;
  padding: 0;
  border-radius: 0;
  background: none;
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  font-style: normal;
}
.badge.red { background: none; color: var(--red); }
.metric {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text);
}
.metric .ring { width: 18px; flex: 0 0 18px; }
.refresh { display: inline-flex; align-items: center; gap: 4px; color: var(--text); }
.refresh svg { width: 12px; height: 12px; }
.dot.warn { background: var(--orange); box-shadow: 0 0 0 3px rgba(210,153,34,.12); }
.dot.down { background: var(--red); box-shadow: 0 0 0 3px rgba(248,81,73,.12); }
@media (max-width: 900px) {
  .metric:nth-child(n+5) { display: none; }
}
</style>
