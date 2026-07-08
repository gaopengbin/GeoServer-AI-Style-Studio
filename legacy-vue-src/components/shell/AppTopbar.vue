<script setup lang="ts">
import { NBadge, NButton, NIcon, NInput, NSelect, NSpace, type SelectOption } from "naive-ui";
import { computed, h, ref } from "vue";
import { useRouter } from "vue-router";
import { useMessage } from "naive-ui";

import { useAppContext } from "@/stores/appContext";
import { useConnectionsStore } from "@/stores/connections";
import { useLayersStore } from "@/stores/layers";
import { useStylesStore } from "@/stores/styles";
import { useSystemStore } from "@/stores/system";
import { requirePreviewBeforePublish } from "@/stores/writeGuard";
import type { EnvKind } from "@/types";

const ctx = useAppContext();
const connections = useConnectionsStore();
const layers = useLayersStore();
const styles = useStylesStore();
const system = useSystemStore();
const router = useRouter();
const message = useMessage();
const actionBusy = ref(false);
const searchValue = ref("");

const envTagMap: Record<EnvKind, string> = {
  dev: "开发",
  test: "测试",
  demo: "演示",
  prod: "生产",
};

const connectionOptions = computed<SelectOption[]>(() =>
  connections.state.items.map((c) => ({
    label: `[${envTagMap[c.env]}] ${c.name}`,
    value: c.id,
  })),
);

const workspaceOptions = computed<SelectOption[]>(() =>
  [
    { label: "全部", value: "__all" },
    ...layers.state.workspaces.map((w) => ({
    label: w.isDefault ? `${w.name}（默认）` : w.name,
    value: w.name,
    })),
  ],
);

const connectionValue = computed<string>({
  get: () => connections.state.activeId ?? "",
  set: (v) => v && ctx.selectConnection(v),
});

const workspaceValue = computed<string>({
  get: () => ctx.currentWorkspace || "__all",
  set: (v) => v && v !== "__all" && ctx.selectWorkspace(v),
});

const sendIcon = () =>
  h(
    "svg",
    { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" },
    [h("path", { d: "M3 8h10M9 4l4 4-4 4" })],
  );
const userIcon = () =>
  h(
    "svg",
    { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
    [
      h("circle", { cx: "8", cy: "6", r: "2.6" }),
      h("path", { d: "M2.5 14c.6-2.8 3-4 5.5-4s4.9 1.2 5.5 4" }),
    ],
  );
const syncIcon = () =>
  h(
    "svg",
    { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
    [
      h("path", { d: "M3 8a5 5 0 0 1 8.6-3.4M13 3.5v3h-3" }),
      h("path", { d: "M13 8a5 5 0 0 1-8.6 3.4M3 12.5v-3h3" }),
    ],
  );
const bellIcon = () =>
  h(
    "svg",
    { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
    [h("path", { d: "M12.5 6.7a4.5 4.5 0 1 0-9 0c0 4-1.5 4.8-1.5 4.8h12s-1.5-.8-1.5-4.8Z" }), h("path", { d: "M6.5 14h3" })],
  );
const searchIcon = () =>
  h(
    "svg",
    { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
    [h("circle", { cx: "7", cy: "7", r: "4.5" }), h("path", { d: "m10.5 10.5 3 3" })],
  );
const themeIcon = () =>
  ctx.isLight
    ? h(
        "svg",
        { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
        [h("path", { d: "M13.2 9.4A5.2 5.2 0 0 1 6.6 2.8 5.2 5.2 0 1 0 13.2 9.4Z" })],
      )
    : h(
        "svg",
        { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" },
        [
          h("circle", { cx: "8", cy: "8", r: "3" }),
          h("path", { d: "M8 1.5v1.5m0 10v1.5M1.5 8H3m10 0h1.5M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1" }),
        ],
      );

async function publishActiveStyle() {
  const style = styles.activeStyle;
  if (!style?.code) {
    message.warning("当前没有可发布的样式内容，请先在样式库或 AI 配图中选择样式");
    return;
  }
  if (requirePreviewBeforePublish()) {
    message.warning("策略要求发布前强制 WMS 预览，请在智能配图页点击预览后发布");
    await router.push("/studio");
    return;
  }
  actionBusy.value = true;
  try {
    const layer = layers.activeLayer;
    const layerRef = layer ? `${layer.workspace}:${layer.name}` : style.boundLayer;
    await styles.publishActive({ layer: layerRef, action: "顶栏发布样式" });
    message.success(`样式 ${style.name} 已发布`);
    await router.push("/publish");
  } catch (e) {
    message.error(`发布失败：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    actionBusy.value = false;
  }
}

async function syncSystemStatus() {
  await system.refresh();
  if (system.state.lastError) {
    message.warning(system.state.lastError);
    return;
  }
  message.success("运行状态已同步");
}

async function handleSearch() {
  const q = searchValue.value.trim();
  if (!q) return;
  const layer = layers.state.items.find((it) =>
    [it.name, `${it.workspace}:${it.name}`, it.defaultStyle ?? ""]
      .some((text) => text.toLowerCase().includes(q.toLowerCase())),
  );
  const style = styles.state.items.find((it) =>
    [it.name, it.title ?? "", it.boundLayer ?? ""]
      .some((text) => text.toLowerCase().includes(q.toLowerCase())),
  );
  if (layer) {
    ctx.selectLayer(layer.id);
    await router.push("/layers");
    return;
  }
  if (style) {
    styles.select(style.id);
    await router.push("/styles");
    return;
  }
  message.info("未在已同步图层或样式中找到匹配项");
}
</script>

<template>
  <div class="topbar">
    <div class="context left-context">
      <label class="ctx-field env-field">
        <span>环境</span>
      <NSelect
        v-model:value="connectionValue"
        :options="connectionOptions"
        size="small"
          class="ctx-select"
          :menu-props="{ class: 'ctx-select-menu' }"
      />
      </label>
      <label class="ctx-field workspace-field">
        <span>工作区</span>
      <NSelect
        v-model:value="workspaceValue"
        :options="workspaceOptions"
        size="small"
        class="ctx-select"
        :menu-props="{ class: 'ctx-select-menu' }"
      />
      </label>
    </div>

    <div class="search-zone">
      <NInput
        v-model:value="searchValue"
        size="small"
        clearable
        class="global-search"
        placeholder="搜索图层、样式、工作区..."
        @keyup.enter="handleSearch"
      >
        <template #prefix><NIcon :component="searchIcon" /></template>
      </NInput>
    </div>

    <NSpace align="center" :size="6" class="actions">
      <NButton size="small" quaternary :loading="system.loading" title="同步运行状态" @click="syncSystemStatus">
        <template #icon><NIcon :component="syncIcon" /></template>
        <span class="action-label">同步</span>
      </NButton>
      <NBadge :value="system.state.alerts" :show="system.state.alerts > 0" :max="99">
        <NButton size="small" quaternary title="通知中心" @click="router.push('/settings')">
          <template #icon><NIcon :component="bellIcon" /></template>
        </NButton>
      </NBadge>
      <NButton size="small" quaternary title="用户与权限" @click="router.push('/settings')">
        <template #icon><NIcon :component="userIcon" /></template>
      </NButton>
      <NButton
        size="small"
        quaternary
        :title="ctx.isLight ? '切换深色' : '切换浅色'"
        @click="ctx.toggleTheme()"
      >
        <template #icon><NIcon :component="themeIcon" /></template>
      </NButton>
      <NButton size="small" type="primary" :loading="actionBusy" @click="publishActiveStyle">
        <template #icon><NIcon :component="sendIcon" /></template>
        <span class="publish-label">发布图层</span>
      </NButton>
    </NSpace>
  </div>
</template>

<style lang="scss" scoped>
.topbar {
  display: grid;
  grid-template-columns: auto minmax(220px, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 0 16px;
  min-height: var(--topbar-h);
  width: 100%;
}
.context {
  display: grid;
  grid-template-columns: minmax(150px, 208px) minmax(104px, 164px);
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.ctx-field {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 32px;
  padding: 0;
  border: none;
  background: transparent;
}
.ctx-field span {
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.ctx-select {
  min-width: 0;
}
.ctx-select :deep(.n-base-selection .n-base-selection__state-border),
.ctx-select :deep(.n-base-selection .n-base-selection-label__border) {
  display: none;
}
.ctx-select :deep(.n-base-selection) {
  --n-color: var(--ctrl-bg);
  --n-color-active: var(--ctrl-bg);
  background: var(--ctrl-bg);
  border: 1px solid var(--ctrl-border);
  border-radius: 7px;
  box-shadow: none;
}
.ctx-select :deep(.n-base-selection .n-base-selection-label) {
  background: transparent;
}
.ctx-select :deep(.n-base-selection:hover),
.ctx-select :deep(.n-base-selection--active) {
  border-color: var(--ctrl-hover-border);
  background: var(--ctrl-hover-bg);
}
.ctx-select :deep(.n-base-selection .n-base-selection-input__content),
.ctx-select :deep(.n-base-selection .n-base-selection-placeholder) {
  color: var(--ctrl-text);
}
.ctx-select :deep(.n-base-suffix__arrow) {
  color: var(--ctrl-icon);
}
.global-search {
  min-width: 0;
  max-width: 520px;
  --n-color: var(--ctrl-bg);
  --n-color-focus: var(--ctrl-hover-bg);
  background: var(--ctrl-bg);
  border: 1px solid var(--ctrl-border);
  border-radius: 7px;
  box-shadow: none;
}
.global-search :deep(.n-input__state-border),
.global-search :deep(.n-input__border) {
  display: none;
}
.global-search:hover,
.global-search.n-input--focus {
  border-color: var(--ctrl-hover-border);
  background: var(--ctrl-hover-bg);
}
.global-search :deep(.n-input__input-el),
.global-search :deep(.n-input__textarea-el) {
  color: var(--ctrl-text);
}
.global-search :deep(.n-input__placeholder) {
  color: var(--ctrl-placeholder);
}
.global-search :deep(.n-input__prefix),
.global-search :deep(.n-input__suffix) {
  color: var(--ctrl-icon);
}
.actions {
  justify-content: flex-end;
  min-width: max-content;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
}
@media (max-width: 1180px) {
  .topbar {
    grid-template-columns: auto minmax(120px, 1fr) auto;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
  }
  .actions {
    justify-content: flex-end;
    width: max-content;
    max-width: 100%;
  }
  .context {
    grid-template-columns: minmax(132px, 168px) minmax(84px, 124px);
    gap: 8px;
  }
  .ctx-field {
    grid-template-columns: minmax(0, 1fr);
    padding: 0 6px;
  }
  .ctx-field span,
  .action-label {
    display: none;
  }
}
@media (max-width: 760px) {
  .topbar {
    grid-template-columns: 1fr;
    align-items: stretch;
    padding: 0 10px;
  }
  .context {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ctx-field {
    grid-template-columns: minmax(0, 1fr);
  }
  .actions {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .actions::-webkit-scrollbar { display: none; }
}
</style>

<style lang="scss">
/* 环境 / 工作区下拉菜单：统一为石墨灰色系（非 scoped，因菜单 teleport 到 body） */
.ctx-select-menu.n-base-select-menu {
  background: var(--ctrl-menu-bg);
  border: 1px solid var(--ctrl-menu-border);
  border-radius: 8px;
  box-shadow: var(--ctrl-menu-shadow);
}
.ctx-select-menu .n-base-select-option {
  color: var(--ctrl-text);
}
.ctx-select-menu .n-base-select-option .n-base-select-option__content {
  color: inherit;
}
.ctx-select-menu .n-base-select-option:not(.n-base-select-option--disabled):hover,
.ctx-select-menu .n-base-select-option--pending {
  background: var(--ctrl-menu-hover);
  color: var(--ctrl-menu-active-text);
}
.ctx-select-menu .n-base-select-option--selected {
  background: var(--ctrl-menu-hover);
  color: var(--ctrl-menu-active-text);
}
.ctx-select-menu .n-base-select-option--selected .n-base-select-option__check {
  color: var(--blue);
}
.ctx-select-menu .n-scrollbar-rail__scrollbar {
  background: var(--ctrl-menu-border);
}
</style>
