<script setup lang="ts">
import { NButton, NDataTable, useDialog, useMessage } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, h, onMounted, ref } from "vue";

import MapPreview from "@/components/ui/MapPreview.vue";
import Panel from "@/components/ui/Panel.vue";
import { getStyleBody } from "@/services/geoserver-api";
import { useConnectionsStore } from "@/stores/connections";
import { useLayersStore } from "@/stores/layers";
import { usePublishStore } from "@/stores/publish";
import { policyEnabled } from "@/stores/writeGuard";
import type { EnvKind, PublishStatus } from "@/types";

const store = usePublishStore();
const connections = useConnectionsStore();
const layers = useLayersStore();
const message = useMessage();
const dialog = useDialog();

const envLabel: Record<EnvKind, string> = { dev: "开发", test: "测试", demo: "演示", prod: "生产" };
const statusLabel: Record<PublishStatus, string> = { success: "成功", failed: "失败" };

type PubRow = (typeof store.state.items)[number];
const pubColumns: DataTableColumns<PubRow> = [
  { title: "时间", key: "time" },
  { title: "图层", key: "layer" },
  { title: "操作", key: "action" },
  { title: "原样式", key: "oldStyle" },
  { title: "新样式", key: "newStyle" },
  { title: "操作者", key: "operator" },
  { title: "环境", key: "env", render: (r) => envLabel[r.env] },
  {
    title: "状态",
    key: "status",
    render: (r) => h("span", { class: r.status === "failed" ? "red-text" : "cell-yes" }, statusLabel[r.status]),
  },
];
function pubRowProps(row: PubRow) {
  return {
    class: row.id === store.state.activeId ? "selected-row" : "",
    style: "cursor:pointer",
    onClick: () => store.select(row.id),
  };
}

const active = computed(() => store.activeRecord);
const showPreview = ref(false);

onMounted(() => {
  void onRefreshAudit(false);
});

const detailKv = computed(() => {
  const r = active.value;
  if (!r) return [];
  const [workspace, layer] = r.layer.split(":");
  const baseUrl = connections.currentConnection?.baseUrl ?? "—";
  return [
    ["操作时间", r.time],
    ["GeoServer", baseUrl],
    ["Workspace", workspace ?? "-"],
    ["Layer", layer ?? "-"],
    ["操作人", r.operator],
    ["发布方式", r.action],
    ["原样式", r.oldStyle],
    ["新样式", r.newStyle],
  ];
});

// 简单 diff：仅以"原 → 新"的样式名差异展示
const diffs = computed(() => {
  const r = active.value;
  if (!r) return [];
  return [
    { kind: "del" as const, text: `原样式：${r.oldStyle}` },
    { kind: "ins" as const, text: `新样式：${r.newStyle}` },
    { kind: "ins" as const, text: `操作：${r.action}` },
  ];
});

const auditLogs = computed(() => {
  const r = active.value;
  if (!r) return [];
  return [
    `${r.time}　${r.operator} 触发 ${r.action}`,
    `目标图层：${r.layer}`,
    `样式变更：${r.oldStyle} → ${r.newStyle}`,
    `结果：${statusLabel[r.status]}`,
  ];
});

const showRollbackTip = computed(() => active.value?.env === "prod" && policyEnabled("prod_confirm"));

// 解析当前 record 的图层为预览所需 ws:name
const previewLayer = computed<string | undefined>(() => {
  const r = active.value;
  if (!r) return undefined;
  return r.layer.includes(":") ? r.layer : undefined;
});
// 用 newStyle 作为预览样式（如有 ws:）
const previewStyle = computed<string | undefined>(() => active.value?.newStyle?.split("@")[0]);

const previewBBox = computed<[number, number, number, number] | undefined>(() => {
  const r = active.value;
  if (!r) return undefined;
  const layer = layers.state.items.find(
    (l) => `${l.workspace}:${l.name}` === r.layer || l.id === r.layer,
  );
  return layer?.bbox;
});

const busy = ref(false);

// === 操作 ===
async function onRefreshAudit(showToast = true) {
  try {
    await store.refresh();
    if (showToast) message.success(`已同步 ${store.state.items.length} 条 SQLite 审计记录`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (showToast) message.error(`同步审计库失败：${msg}`);
  }
}

function onTogglePreview() {
  showPreview.value = !showPreview.value;
}

async function onDownloadSld() {
  const r = active.value;
  if (!r) return;
  // newStyle 可能形如 "ws:name@updatedAt"
  const styleRef = r.newStyle.split("@")[0];
  const [maybeWs, maybeName] = styleRef.includes(":") ? styleRef.split(":") : [undefined, styleRef];
  const name = maybeName ?? styleRef;
  if (!name) return message.warning("记录中无可下载的样式名");
  try {
    const cred = await connections.buildCredential();
    const sld = await getStyleBody(cred, maybeWs, name);
    const blob = new Blob([sld], { type: "application/vnd.ogc.sld+xml" });
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `${name}.sld`;
    a.click();
    URL.revokeObjectURL(url);
    message.success("SLD 下载已开始");
  } catch (e) {
    message.error(`下载失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

// 导出全部发布记录为 CSV 审计日志
function onExportAudit() {
  const rows = store.state.items;
  if (!rows.length) {
    message.warning("暂无发布记录可导出");
    return;
  }
  const header = ["时间", "图层", "操作", "原样式", "新样式", "操作者", "环境", "状态"];
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [r.time, r.layer, r.action, r.oldStyle, r.newStyle, r.operator, envLabel[r.env], statusLabel[r.status]]
        .map((c) => esc(c ?? ""))
        .join(","),
    ),
  ];
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `publish-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  message.success(`已导出 ${rows.length} 条审计记录`);
}

async function doRollback() {
  const r = active.value;
  if (!r) return;
  busy.value = true;
  try {
    await store.rollback(r.id);
    message.success("回滚成功，已写入新记录");
  } catch (e) {
    message.error(`回滚失败：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    busy.value = false;
  }
}

function onRollback() {
  const r = active.value;
  if (!r) return message.warning("请先选择一条发布记录");
  if (r.env === "prod" && policyEnabled("prod_confirm")) {
    dialog.warning({
      title: "生产环境回滚二次确认",
      content: `将图层 ${r.layer} 的默认样式回滚为 ${r.oldStyle}，是否继续？`,
      positiveText: "确认回滚",
      negativeText: "取消",
      onPositiveClick: doRollback,
    });
  } else {
    doRollback();
  }
}
</script>

<template>
  <div class="publish-grid">
    <Panel>
      <template #title><span class="panel-title-text">发布历史</span></template>
      <template #extra>
        <div class="panel-actions">
          <NButton size="tiny" text type="primary" :loading="store.loading" @click="onRefreshAudit()">
            同步审计库
          </NButton>
          <NButton size="tiny" text type="primary" @click="onExportAudit">
            导出审计日志
          </NButton>
        </div>
      </template>
      <NDataTable
        class="publish-table"
        :columns="pubColumns"
        :data="store.state.items"
        :loading="store.loading"
        :row-props="pubRowProps"
        size="small"
        :bordered="false"
      />
    </Panel>

    <Panel extra="版本详情">
      <div class="version-detail" v-if="active">
        <div class="kv">
          <template v-for="(k, i) in detailKv" :key="i">
            <span>{{ k[0] }}</span><b>{{ k[1] }}</b>
          </template>
        </div>
        <div class="wms-preview" v-if="showPreview">
          <div class="wms-tile">
            <MapPreview :layer="previewLayer" :style="previewStyle" :bbox="previewBBox" kind="dense" />
          </div>
          <p>WMS GetMap · {{ active.layer }} · STYLE={{ previewStyle }}</p>
        </div>
      </div>
      <div v-else class="empty-tip">请在左侧选择一条记录</div>
      <div class="button-row">
        <NButton size="small" :disabled="!active" @click="onTogglePreview">{{ showPreview ? "收起预览" : "WMS 预览" }}</NButton>
        <NButton size="small" :disabled="!active" @click="onDownloadSld">下载 SLD</NButton>
        <NButton
          size="small"
          :type="showRollbackTip ? 'primary' : 'default'"
          :loading="busy"
          :disabled="!active || busy"
          @click="onRollback"
        >
          {{ showRollbackTip ? "回滚（生产）" : "回滚此版本" }}
        </NButton>
      </div>
    </Panel>

    <Panel title="SLD Diff 摘要">
      <div class="diff-box" v-if="diffs.length">
        <p v-for="(d, i) in diffs" :key="i">
          <del v-if="d.kind === 'del'">- {{ d.text }}</del>
          <ins v-else>+ {{ d.text }}</ins>
        </p>
      </div>
      <div v-else class="empty-tip">—</div>
    </Panel>

    <Panel title="发布日志">
      <div class="timeline audit-timeline" v-if="auditLogs.length">
        <div v-for="(t, i) in auditLogs" :key="i">
          <i class="ok" /><span>{{ active?.time?.split(" ")?.[1] ?? "" }}</span>
          <b>{{ t }}</b>
          <p>操作节点已完成</p>
          <em>REST</em>
        </div>
      </div>
      <div v-else class="empty-tip">—</div>
    </Panel>
  </div>
</template>

<style scoped lang="scss">
.link-btn {
  cursor: pointer;
  color: var(--brand, #2f8cff);
  font-size: 13px;
}
.link-btn:hover {
  text-decoration: underline;
}
.panel-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.publish-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
}
.publish-grid :deep(.panel:first-child),
.publish-grid :deep(.panel:last-child) {
  grid-column: 1 / 3;
}
.publish-grid .button-row {
  margin: 0 14px 14px;
}
.publish-table :deep(.cell-yes) { color: var(--green); font-weight: 600; }
.publish-table :deep(.red-text) { color: #ff766e; font-weight: 600; }
.publish-table :deep(.selected-row td) { background: var(--active) !important; }

.version-detail {
  display: grid;
  gap: 14px;
  padding: 8px 14px 0;
}
.version-detail :deep(.kv) {
  padding: 6px 0;
  grid-template-columns: 92px 1fr;
}

.empty-tip {
  padding: 24px;
  text-align: center;
  opacity: .6;
}

.wms-preview {
  display: grid;
  gap: 8px;
}
.wms-tile {
  position: relative;
  height: 200px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 5px;
}
.wms-tile :deep(.map-preview) {
  min-height: 0;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.wms-preview p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  font-family: Consolas, "JetBrains Mono", monospace;
}

.diff-box {
  padding: 16px;
  font-family: Consolas, "JetBrains Mono", monospace;
}
.diff-box p {
  margin: 0 0 10px;
  padding: 9px 12px;
  border-radius: 4px;
  background: var(--surface-item);
}
.diff-box del {
  color: #ff9b94;
  text-decoration: none;
}
.diff-box ins {
  color: #7ff39b;
  text-decoration: none;
}

.audit-timeline {
  max-height: 280px;
  overflow: auto;
}
</style>
