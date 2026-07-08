<script setup lang="ts">
import {
  NButton,
  NDataTable,
  NEmpty,
  NInput,
  NList,
  NListItem,
  NScrollbar,
  NSelect,
  NTabPane,
  NTabs,
  NTag,
  type DataTableColumns,
  type SelectOption,
  useMessage,
} from "naive-ui";
import { computed, h, onMounted, ref } from "vue";
import { useRouter } from "vue-router";

import MapPreview from "@/components/ui/MapPreview.vue";
import Panel from "@/components/ui/Panel.vue";
import { useConnectionsStore } from "@/stores/connections";
import { useLayersStore } from "@/stores/layers";
import { isTauri } from "@/services/tauri";
import type { GeomKind, LayerField, LayerStatus } from "@/types";

const store = useLayersStore();
const connections = useConnectionsStore();
const message = useMessage();
const router = useRouter();

async function onRefresh() {
  try {
    await store.refresh();
    message.success(
      `已同步 ${store.state.workspaces.length} 个工作空间 / ${store.state.items.length} 个图层`,
    );
  } catch (e) {
    message.error(`刷新失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

// 进入页面时自动拉一次真实数据（仅 Tauri + 有连接 + 还没同步过）
onMounted(async () => {
  if (!isTauri) return;
  if (store.lastSyncAt) return;
  const conn = connections.currentConnection ?? connections.activeConnection;
  if (!conn) return;
  try {
    await store.refresh();
  } catch (e) {
    message.warning(`未能自动加载真实数据：${e instanceof Error ? e.message : String(e)}`);
  }
});

const hasSynced = computed(() => Boolean(store.lastSyncAt));

const statusMeta: Record<LayerStatus, { label: string; type: "success" | "info" | "default" }> = {
  published: { label: "已发布", type: "success" },
  draft: { label: "草稿", type: "info" },
  disabled: { label: "已停用", type: "default" },
};

const geomMeta: Record<GeomKind, { label: string; color: string }> = {
  Point: { label: "Point", color: "#22c55e" },
  Line: { label: "Line", color: "#2f8cff" },
  Polygon: { label: "Polygon", color: "#f59e0b" },
  Raster: { label: "Raster", color: "#a855f7" },
};

// ===== 工作空间搜索 + 过滤 =====
const wsKeyword = ref("");
const wsGroups = computed(() => {
  const kw = wsKeyword.value.trim().toLowerCase();
  const map = store.byWorkspace;
  return store.state.workspaces
    .map((ws) => ({
      name: ws.name,
      label: ws.isDefault ? `${ws.name}（默认）` : ws.name,
      children: map.get(ws.name) ?? [],
    }))
    .filter((g) =>
      !kw ||
      g.name.toLowerCase().includes(kw) ||
      g.children.some((c) => c.name.toLowerCase().includes(kw)),
    );
});

// ===== 图层列表筛选 =====
const listKeyword = ref("");
const geomFilter = ref<GeomKind | null>(null);
const statusFilter = ref<LayerStatus | null>(null);

const geomOptions: SelectOption[] = [
  { label: "全部类型", value: null as unknown as string },
  { label: "Point", value: "Point" },
  { label: "Line", value: "Line" },
  { label: "Polygon", value: "Polygon" },
  { label: "Raster", value: "Raster" },
];
const statusOptions: SelectOption[] = [
  { label: "全部状态", value: null as unknown as string },
  { label: "已发布", value: "published" },
  { label: "草稿", value: "draft" },
  { label: "已停用", value: "disabled" },
];

const filteredLayers = computed(() => {
  const kw = listKeyword.value.trim().toLowerCase();
  return store.state.items.filter((l) => {
    if (kw && !l.name.toLowerCase().includes(kw)) return false;
    if (geomFilter.value && l.geom !== geomFilter.value) return false;
    if (statusFilter.value && l.status !== statusFilter.value) return false;
    return true;
  });
});

// ===== 详情 =====
const active = computed(() => store.activeLayer);

const detailKv = computed(() => {
  const l = active.value;
  if (!l) return [] as Array<{ k: string; v: string }>;
  return [
    { k: "图层名称", v: l.name },
    { k: "工作空间", v: l.workspace },
    { k: "几何类型", v: l.geom },
    { k: "默认样式", v: l.defaultStyle ?? "（未设置）" },
    { k: "备用样式", v: l.altStyles.length ? l.altStyles.join("，") : "（无）" },
    { k: "要素数量", v: l.featureCount.toLocaleString() },
    { k: "更新时间", v: l.updatedAt },
    { k: "发布状态", v: statusMeta[l.status].label },
    { k: "坐标参考系", v: l.crs },
    { k: "图层描述", v: l.description ?? "—" },
  ];
});

const fullLayerRef = computed(() =>
  active.value ? `${active.value.workspace}:${active.value.name}` : undefined,
);

function gotoStudio() {
  if (!active.value) return;
  router.push({ path: "/studio", query: { layer: fullLayerRef.value } });
}

function gotoStyles() {
  if (!active.value?.defaultStyle) {
    message.info("当前图层未绑定默认样式");
    return;
  }
  router.push({ path: "/styles", query: { name: active.value.defaultStyle } });
}

// ===== 字段表格 =====
const fieldColumns: DataTableColumns<LayerField> = [
  { title: "字段名", key: "name", minWidth: 140 },
  { title: "类型", key: "type", width: 110 },
  { title: "示例值", key: "example", minWidth: 140, ellipsis: { tooltip: true } },
  { title: "说明", key: "desc", minWidth: 180, ellipsis: { tooltip: true } },
  {
    title: "AI 可用",
    key: "aiUsable",
    width: 100,
    align: "center",
    render: (row) =>
      h(
        NTag,
        { size: "small", type: row.aiUsable ? "success" : "default", bordered: false },
        { default: () => (row.aiUsable ? "是" : "否") },
      ),
  },
];
</script>

<template>
  <div class="layers-grid">
    <!-- 左：工作空间 -->
    <Panel cls="ws-panel">
      <template #title>
        <span class="title-with-tag">
          工作空间
          <NTag v-if="!hasSynced" size="tiny" type="warning" :bordered="false">未同步</NTag>
          <NTag v-else size="tiny" type="success" :bordered="false">已同步</NTag>
        </span>
      </template>
      <template #extra>
        <NButton size="tiny" type="primary" ghost :loading="store.loading" @click="onRefresh">
          {{ hasSynced ? "同步" : "拉取真实数据" }}
        </NButton>
      </template>
      <div class="ws-search">
        <NInput v-model:value="wsKeyword" size="small" placeholder="搜索工作空间或图层" clearable />
      </div>
      <NScrollbar class="ws-scroll">
        <div class="ws-tree">
          <div v-for="g in wsGroups" :key="g.name" class="ws-group">
            <div class="ws-group-hd">
              <span class="ws-group-name">{{ g.label }}</span>
              <span class="ws-count">{{ g.children.length }}</span>
            </div>
            <NList v-if="g.children.length" class="ws-list" :show-divider="false">
              <NListItem v-for="c in g.children" :key="c.id">
                <div
                  class="ws-item"
                  :class="{ active: c.id === store.state.activeId }"
                  @click="store.select(c.id)"
                >
                  <i class="dot" :style="{ background: geomMeta[c.geom].color }" />
                  <span class="ws-item-name">{{ c.name }}</span>
                </div>
              </NListItem>
            </NList>
            <p v-else class="ws-empty">（暂无图层）</p>
          </div>
          <p v-if="!wsGroups.length" class="ws-empty">未匹配到工作空间</p>
        </div>
      </NScrollbar>
    </Panel>

    <!-- 中：图层列表 -->
    <Panel cls="list-panel">
      <template #title>图层列表</template>
      <template #extra>
        <span class="muted">共 {{ filteredLayers.length }} / {{ store.state.items.length }}</span>
      </template>
      <div class="list-toolbar">
        <NInput
          v-model:value="listKeyword"
          size="small"
          placeholder="搜索图层名称"
          clearable
          class="list-search"
        />
        <NSelect
          v-model:value="geomFilter"
          size="small"
          :options="geomOptions"
          placeholder="类型"
          clearable
        />
        <NSelect
          v-model:value="statusFilter"
          size="small"
          :options="statusOptions"
          placeholder="状态"
          clearable
        />
      </div>
      <NScrollbar class="list-scroll">
        <div class="layer-list">
          <NList v-if="filteredLayers.length" :show-divider="false">
            <NListItem v-for="l in filteredLayers" :key="l.id">
              <div
                class="layer-row"
                :class="{ active: l.id === store.state.activeId }"
                @click="store.select(l.id)"
              >
                <span class="layer-name">
                  <i class="dot" :style="{ background: geomMeta[l.geom].color }" />
                  {{ l.name }}
                </span>
                <NTag size="small" :bordered="false" class="layer-geom">{{ l.geom }}</NTag>
                <NTag size="small" :type="statusMeta[l.status].type" :bordered="false">
                  {{ statusMeta[l.status].label }}
                </NTag>
              </div>
            </NListItem>
          </NList>
          <NEmpty
            v-else
            description="没有符合条件的图层"
            style="margin: 32px 0"
          />
        </div>
      </NScrollbar>
    </Panel>

    <!-- 右：大地图 + Tab(详情/字段/关键字段) -->
    <div class="right-col">
      <Panel cls="map-panel">
        <template #title>
          <span class="title-with-tag">
            地图预览
            <NTag v-if="active" size="tiny" :bordered="false">{{ fullLayerRef }}</NTag>
          </span>
        </template>
        <template #extra v-if="active">
          <div class="map-actions">
            <NButton size="tiny" @click="gotoStyles">查看样式</NButton>
            <NButton size="tiny" type="primary" @click="gotoStudio">进入 AI 配图</NButton>
          </div>
        </template>
        <div class="map-wrap">
          <MapPreview
            v-if="active"
            class="big-map"
            :layer="fullLayerRef"
            :bbox="active.bbox"
          />
          <NEmpty v-else description="请先选择一个图层" style="margin-top: 80px" />
        </div>
      </Panel>

      <Panel cls="info-panel">
        <template #title>图层信息</template>
        <template #extra v-if="active">
          <span class="muted">{{ active.featureCount.toLocaleString() }} 个要素 · 更新于 {{ active.updatedAt }}</span>
        </template>
        <NTabs v-if="active" type="line" size="small" animated class="info-tabs">
          <NTabPane name="meta" tab="基本信息">
            <div class="detail-kv">
              <template v-for="kv in detailKv" :key="kv.k">
                <span class="k">{{ kv.k }}</span>
                <span class="v">{{ kv.v }}</span>
              </template>
            </div>
          </NTabPane>
          <NTabPane :name="'fields'" :tab="`字段（${active.fields.length}）`">
            <NDataTable
              v-if="active.fields.length"
              :columns="fieldColumns"
              :data="active.fields"
              :bordered="false"
              :single-line="false"
              size="small"
              flex-height
              striped
              style="height: 100%"
            />
            <NEmpty v-else description="无字段信息" style="margin-top: 40px" />
          </NTabPane>
          <NTabPane :name="'key'" :tab="`关键字段（${active.keyFields?.length ?? 0}）`">
            <div v-if="active.keyFields?.length" class="key-list">
              <div v-for="(f, i) in active.keyFields" :key="i" class="key-item">
                <span class="k">{{ f.label }}</span>
                <span class="v">{{ f.field }}</span>
              </div>
            </div>
            <NEmpty v-else description="未配置 AI 识别关键字段" style="margin-top: 24px" />
          </NTabPane>
        </NTabs>
        <NEmpty v-else description="请选择图层后查看详情" style="margin-top: 40px" />
      </Panel>
    </div>
  </div>
</template>

<style scoped lang="scss">
.layers-grid {
  display: grid;
  grid-template-columns: 240px 320px minmax(0, 1fr);
  gap: var(--gap);
  height: calc(100vh - var(--topbar-h) - var(--statusbar-h) - var(--content-pad) * 2);
  min-height: 540px;
}

.ws-panel,
.list-panel { min-width: 0; }

.right-col {
  min-width: 0;
  display: grid;
  grid-template-rows: minmax(280px, 1.4fr) minmax(220px, 1fr);
  gap: var(--gap);
}

.map-panel,
.info-panel { min-height: 0; }

/* Panel 内部高度 = 100% */
.layers-grid :deep(.panel),
.right-col :deep(.panel) {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.layers-grid :deep(.panel > .n-card-content),
.right-col :deep(.panel > .n-card-content) {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* ===== 工作空间 ===== */
.ws-search { padding: 8px 12px 6px; }
.ws-scroll { flex: 1 1 auto; min-height: 0; }
.ws-tree { padding: 4px 8px 12px; }
.ws-group { margin-bottom: 10px; }
.ws-group-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  color: var(--muted-strong);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .3px;
  text-transform: uppercase;
}
.ws-count {
  min-width: 22px;
  height: 18px;
  padding: 0 6px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: rgba(142,164,191,.14);
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
}
.ws-list :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
}
.ws-list :deep(.n-list-item__main) { width: 100%; }
.ws-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 10px 0 18px;
  margin: 0;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-align: left;
  font-size: 13px;
  transition: background .15s ease, color .15s ease;
}
.ws-item:hover { background: var(--hover); color: var(--text); }
.ws-item.active {
  background: var(--active);
  color: var(--title);
  font-weight: 500;
}
.ws-item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}
.ws-empty {
  margin: 4px 0 0;
  padding: 4px 18px;
  color: var(--muted);
  font-size: 12px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 0 2px rgba(255,255,255,.06);
}

/* ===== 图层列表 ===== */
.list-toolbar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 8px 12px 6px;
}
.list-toolbar .list-search { grid-column: 1 / -1; }
.list-scroll { flex: 1 1 auto; min-height: 0; }
.layer-list { padding: 4px 8px 12px; }
.layer-list :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
}
.layer-list :deep(.n-list-item__main) { width: 100%; }
.layer-row {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 6px 10px;
  margin-bottom: 4px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: var(--surface-item);
  color: var(--text);
  cursor: pointer;
  text-align: left;
  transition: background .15s ease, border-color .15s ease;
}
.layer-row:hover { background: var(--hover); }
.layer-row.active {
  border-color: var(--blue);
  background: var(--active);
}
.layer-name {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  font-weight: 500;
  font-size: 13px;
}
.layer-geom {
  font-family: ui-monospace, "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
}

/* ===== 右侧大地图 ===== */
.map-actions {
  display: inline-flex;
  gap: 6px;
}
.map-wrap {
  flex: 1 1 auto;
  min-height: 0;
  padding: 8px;
  display: flex;
}
.big-map {
  flex: 1;
  min-height: 0;
  border-radius: var(--radius);
  overflow: hidden;
}

/* ===== Tab 信息区 ===== */
.info-tabs {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.info-tabs :deep(.n-tabs-nav) {
  padding: 0 12px;
}
.info-tabs :deep(.n-tab-pane) {
  flex: 1 1 auto;
  min-height: 0;
  padding: 8px 12px 12px !important;
  overflow: auto;
  height: 100%;
}
.info-tabs :deep(.n-tabs-pane-wrapper) {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}

.detail-kv {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  row-gap: 4px;
  column-gap: 16px;
  font-size: 13px;
}
.detail-kv .k {
  color: var(--muted);
  padding: 4px 0;
}
.detail-kv .v {
  color: var(--text);
  padding: 4px 0;
  word-break: break-all;
}

.key-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}
.key-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius);
  background: var(--surface-item);
  font-size: 13px;
}
.key-item .k { color: var(--muted); }
.key-item .v {
  color: var(--text);
  font-family: ui-monospace, "JetBrains Mono", Consolas, monospace;
}

.muted { color: var(--muted); font-size: 12px; }
.title-with-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* ===== 响应式 ===== */
@media (max-width: 1280px) {
  .layers-grid {
    grid-template-columns: 220px 280px minmax(0, 1fr);
  }
}
@media (max-width: 1100px) {
  .layers-grid {
    grid-template-columns: 220px minmax(0, 1fr);
    grid-template-rows: minmax(280px, 1fr) minmax(360px, 1fr);
    height: auto;
    min-height: 0;
  }
  .ws-panel { grid-row: 1 / 3; min-height: 360px; }
  .list-panel { grid-column: 2; grid-row: 1; min-height: 320px; }
  .right-col { grid-column: 2; grid-row: 2; min-height: 540px; }
}
@media (max-width: 820px) {
  .layers-grid {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
    gap: 10px;
  }
  .ws-panel,
  .list-panel,
  .right-col {
    grid-row: auto;
    grid-column: 1;
    min-height: 320px;
  }
  .right-col { min-height: 540px; }
}
</style>
