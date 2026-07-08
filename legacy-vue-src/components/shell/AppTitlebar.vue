<script setup lang="ts">
import { computed } from "vue";

import { useAppContext } from "@/stores/appContext";
import { useConnectionsStore } from "@/stores/connections";
import { isTauri } from "@/services/tauri";

const ctx = useAppContext();
const connections = useConnectionsStore();

const projectName = computed(() => connections.activeConnection?.name ?? "未连接");
const envLabel = computed(() => ctx.currentEnvLabel);

async function winAction(action: "minimize" | "toggleMaximize" | "close") {
  if (!isTauri) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const w = getCurrentWindow();
    if (action === "minimize") await w.minimize();
    else if (action === "toggleMaximize") await w.toggleMaximize();
    else await w.close();
  } catch {
    /* 浏览器调试环境忽略 */
  }
}
</script>

<template>
  <div class="titlebar" data-tauri-drag-region>
    <div class="tb-left">
      <span class="tb-mark">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 3 4 9v14l12 6 12-6V9L16 3Zm0 3.2 8.7 4.35-8.7 4.35-8.7-4.35L16 6.2Zm-10 6.9 9 4.5v9.6l-9-4.5v-9.6Zm20 0v9.6l-9 4.5v-9.6l9-4.5Z" />
        </svg>
      </span>
      <b class="tb-name">GeoServer AI 智能配图中心</b>
      <span class="tb-sep">—</span>
      <span class="tb-project">{{ projectName }}</span>
      <span class="tb-env">{{ envLabel }}</span>
    </div>

    <div class="tb-right">
      <button class="win-btn" type="button" title="最小化" @click="winAction('minimize')">
        <svg viewBox="0 0 12 12"><path d="M2.5 6h7" /></svg>
      </button>
      <button class="win-btn" type="button" title="最大化/还原" @click="winAction('toggleMaximize')">
        <svg viewBox="0 0 12 12"><rect x="2.6" y="2.6" width="6.8" height="6.8" rx="1" /></svg>
      </button>
      <button class="win-btn danger" type="button" title="关闭" @click="winAction('close')">
        <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
      </button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100%;
  padding: 0 6px 0 12px;
  user-select: none;
  -webkit-user-select: none;
}
.tb-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
}
.tb-mark {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  color: var(--blue);
}
.tb-mark svg {
  width: 17px;
  height: 17px;
  fill: currentColor;
}
.tb-name {
  color: var(--title);
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: .2px;
  white-space: nowrap;
}
.tb-sep {
  color: var(--muted-2, #6E7681);
}
.tb-project {
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}
.tb-env {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-soft);
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 600;
}
.tb-right {
  display: flex;
  align-items: center;
  gap: 2px;
}
.win-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background .14s ease, color .14s ease;
}
.win-btn svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.win-btn:hover {
  background: var(--hover);
  color: var(--title);
}
.win-btn.danger:hover {
  background: rgba(248, 81, 73, .85);
  color: #fff;
}
</style>
