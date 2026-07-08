<script setup lang="ts">
import {
  NButton,
  NDataTable,
  NInput,
  NList,
  NListItem,
  NPopconfirm,
  NSpace,
  useMessage,
} from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, h, ref } from "vue";

import ConnectionForm from "@/components/connections/ConnectionForm.vue";
import Panel from "@/components/ui/Panel.vue";
import {
  getGeoServerVersion,
  listLayersOfWorkspace,
  listStyles,
  listWorkspaces,
} from "@/services/geoserver-api";
import { useConnectionsStore } from "@/stores/connections";
import type { Connection, EnvKind } from "@/types";

const store = useConnectionsStore();
const message = useMessage();
const connSearch = ref("");

const envLabel: Record<EnvKind, string> = { dev: "开发", test: "测试", demo: "演示", prod: "生产" };
const envClassMap: Record<EnvKind, string> = {
  prod: "env-prod",
  test: "env-test",
  demo: "env-demo",
  dev: "env-dev",
};

function tagClass(tag?: Connection["tag"]) {
  if (tag === "current") return "tag-current";
  if (tag === "default") return "tag-default";
  if (tag === "lock") return "tag-lock";
  return "";
}

function statusLabel(status: Connection["status"]) {
  if (status === "unknown") return "未探测";
  if (status === "ok") return "正常";
  if (status === "readonly") return "只读";
  if (status === "checking") return "检测中";
  return "异常";
}

const active = computed(() => store.activeConnection);

const detailFields = computed(() => {
  const c = active.value;
  if (!c) return [];
  const probe = store.lastProbe[c.id];
  return [
    ["连接名称", c.name],
    ["服务地址", c.baseUrl],
    ["用户名", c.username],
    ["密码", c.hasPassword ? "•••••••••••• (已保存)" : "(未保存)"],
    ["环境类型", envLabel[c.env] + "环境"],
    ["默认 Workspace", c.defaultWorkspace ?? "-"],
    ["请求超时", `${c.timeoutSec ?? 15} 秒`],
    ["连接模式", c.mode === "ro" ? "只读模式" : "读写模式"],
    ["最近探测", probe ? `${new Date(probe.ts).toLocaleTimeString()}　${probe.latency}ms` : "未探测"],
  ];
});

const showForm = ref(false);
const formMode = ref<"create" | "edit">("create");
const editingSource = ref<Connection | null>(null);

function openCreate() {
  formMode.value = "create";
  editingSource.value = null;
  showForm.value = true;
}

function openEdit() {
  if (!active.value) {
    message.warning("请先选择一个连接");
    return;
  }
  formMode.value = "edit";
  editingSource.value = active.value;
  showForm.value = true;
}

function onSaved(conn: Connection) {
  store.select(conn.id);
}

async function deleteActive() {
  const c = active.value;
  if (!c) return;
  try {
    if (c.hasPassword) await store.deletePassword(c.id);
  } catch {
    /* ignore */
  }
  store.remove(c.id);
  message.success(`连接 ${c.name} 已删除`);
}

const probeMsg = ref<string>("");
const probing = ref(false);

async function testActive() {
  const c = active.value;
  if (!c) return;
  probing.value = true;
  probeMsg.value = "探测中…";
  try {
    const r = await store.testConnection(c.id);
    probeMsg.value = r.ok
      ? `探测成功　GeoServer ${r.version ?? "-"}　${r.latency_ms}ms`
      : `探测失败：${r.message ?? "未知错误"}`;
    r.ok ? message.success("探测成功") : message.error(probeMsg.value);
    if (r.ok) {
      void loadProbeStats(c.id);
    } else {
      delete probeStats.value[c.id];
    }
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    probeMsg.value = `探测失败：${text}`;
    message.error(probeMsg.value);
    delete probeStats.value[c.id];
  } finally {
    probing.value = false;
  }
}

interface ProbeStats {
  workspaces: number;
  layers: number;
  styles: number;
  gwcVersion: string;
  loading: boolean;
}

// 真实探测结果统计：按连接 id 缓存。仅在「测试连接」成功后调 GeoServer REST 拉取真实数量。
const probeStats = ref<Record<string, ProbeStats>>({});

async function loadProbeStats(id: string) {
  probeStats.value[id] = { workspaces: 0, layers: 0, styles: 0, gwcVersion: "-", loading: true };
  try {
    const cred = await store.buildCredential(id);
    const [wss, styles, versions] = await Promise.all([
      listWorkspaces(cred),
      listStyles(cred),
      getGeoServerVersion(cred).catch(() => []),
    ]);
    // 逐 workspace 统计图层数量（只 list 不取详情，控制请求量）
    let layerCount = 0;
    const counts = await Promise.all(
      wss.map((w) => listLayersOfWorkspace(cred, w.name).then((l) => l.length).catch(() => 0)),
    );
    layerCount = counts.reduce((a, b) => a + b, 0);
    const gwc = versions.find((v) => /gwc|geowebcache/i.test(v.name));
    probeStats.value[id] = {
      workspaces: wss.length,
      layers: layerCount,
      styles: styles.length,
      gwcVersion: gwc?.version ?? "-",
      loading: false,
    };
  } catch (e) {
    console.warn("[connections] loadProbeStats failed", e);
    delete probeStats.value[id];
  }
}

function setActiveAsDefault() {
  if (active.value) {
    store.setDefault(active.value.id);
    message.success(`${active.value.name} 已设为默认`);
  }
}

const checks = computed(() => {
  const c = active.value;
  const probe = c ? store.lastProbe[c.id] : undefined;
  const stats = c ? probeStats.value[c.id] : undefined;
  const latency = probe ? `${probe.latency}ms` : "未探测";
  const apiStatus = probe ? (probe.ok ? "正常" : "失败") : "未探测";
  const version = probe?.version ?? "未探测";
  const loading = stats?.loading;
  const num = (n: number | undefined, unit: string) =>
    loading ? "统计中…" : stats ? `${n} ${unit}` : "未探测";
  const st = (ok: boolean) => (loading ? "统计中" : stats ? (ok ? "正常" : "异常") : "未探测");
  return [
    ["GeoServer REST API", version, latency, apiStatus],
    ["Workspace 读取", num(stats?.workspaces, "个"), "-", st(true)],
    ["Layer 读取", num(stats?.layers, "个"), "-", st(true)],
    ["Style 读取", num(stats?.styles, "个"), "-", st(true)],
    ["GeoWebCache", loading ? "统计中…" : stats?.gwcVersion ?? "未探测", "-", stats?.gwcVersion && stats.gwcVersion !== "-" ? "正常" : "未探测"],
    ["生产覆盖保护", c?.env === "prod" ? "已启用" : "不限制", "-", "通过"],
  ];
});

const policies = [
  "生产环境默认禁止覆盖原样式",
  "密码和 API Key 需要本地加密保存",
  "发布操作必须生成审计日志",
  "支持只读连接模式，禁止发布和回滚",
  "发布前校验 Workspace、Layer 与字段引用",
];

const filteredConnections = computed(() => {
  const q = connSearch.value.trim().toLowerCase();
  if (!q) return store.state.items;
  return store.state.items.filter(
    (c) => c.name.toLowerCase().includes(q) || c.baseUrl.toLowerCase().includes(q),
  );
});

interface CheckRow {
  name: string;
  value: string;
  latency: string;
  status: string;
}
const checkColumns: DataTableColumns<CheckRow> = [
  { title: "检测项", key: "name" },
  { title: "结果", key: "value" },
  { title: "延迟", key: "latency" },
  {
    title: "状态",
    key: "status",
    render: (r) =>
      h("span", { class: r.status === "失败" ? "check-bad" : "check-ok" }, r.status),
  },
];
const checkData = computed<CheckRow[]>(() =>
  checks.value.map((c) => ({ name: c[0], value: c[1], latency: c[2], status: c[3] })),
);
</script>

<template>
  <div class="connections-grid">
    <Panel>
      <template #title><span>连接列表</span></template>
      <template #extra>
        <NButton size="tiny" type="primary" ghost @click="openCreate">＋ 新建连接</NButton>
      </template>
      <div class="search">
        <NInput v-model:value="connSearch" placeholder="搜索连接名称、服务地址" clearable size="small" />
      </div>
      <NList class="connection-list" :show-divider="false">
        <NListItem
          v-for="c in filteredConnections"
          :key="c.id"
          :class="{ active: c.id === store.state.activeId }"
        >
          <div class="conn-row" @click="store.select(c.id)">
            <b>
              {{ c.name }}
              <em v-if="c.tag" :class="tagClass(c.tag)">
                {{ c.tag === 'current' ? '当前' : c.tag === 'default' ? '默认' : '保护' }}
              </em>
            </b>
            <span>{{ c.baseUrl }}</span>
            <p>
              <span class="env-tag" :class="envClassMap[c.env]">{{ envLabel[c.env] }}</span>
              <i class="dot" :class="{ ok: c.status === 'ok' || c.status === 'readonly' }" />
              {{ statusLabel(c.status) }}
            </p>
          </div>
        </NListItem>
      </NList>
    </Panel>

    <Panel title="连接详情">
      <div class="form-grid">
        <label v-for="(f, i) in detailFields" :key="i">
          <span>{{ f[0] }}</span><b>{{ f[1] }}</b>
        </label>
      </div>
      <div class="probe-msg" v-if="probeMsg">{{ probeMsg }}</div>
      <div class="connection-actions">
        <NSpace>
          <NButton :loading="probing" @click="testActive">测试连接</NButton>
          <NButton @click="setActiveAsDefault">设为默认</NButton>
          <NButton @click="openEdit">编辑</NButton>
          <NPopconfirm
            negative-text="取消"
            positive-text="确认删除"
            @positive-click="deleteActive"
          >
            <template #trigger>
              <NButton type="error" ghost>删除</NButton>
            </template>
            确认删除连接 <b>{{ active?.name }}</b>？此操作不可撤销。
          </NPopconfirm>
        </NSpace>
      </div>
    </Panel>

    <Panel title="服务探测结果">
      <NDataTable
        class="checks-table"
        :columns="checkColumns"
        :data="checkData"
        size="small"
        :bordered="false"
      />
    </Panel>

    <Panel title="安全策略">
      <NList class="policy-list" :show-divider="false">
        <NListItem v-for="(t, i) in policies" :key="i">
          <p class="policy-row"><i class="bullet ok" />{{ t }}</p>
        </NListItem>
      </NList>
    </Panel>
  </div>

  <ConnectionForm
    v-model:show="showForm"
    :mode="formMode"
    :source="editingSource"
    @saved="onSaved"
  />
</template>

<style lang="scss" scoped>
.connections-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: 340px 1fr 1fr;
}
.connections-grid :deep(.panel:nth-child(1)) { grid-row: span 2; }
.connections-grid :deep(.panel:nth-child(4)) { grid-column: 2 / 4; }

.connection-list {
  padding: 0 10px 8px;
}
/* 搜索框只保留外边距，去掉外层包裹框的边框/背景，避免与 NInput 自带边框形成双重框 */
.connections-grid :deep(.search) {
  height: auto;
  margin: 8px 10px 6px;
  padding: 0;
  border: none;
  background: transparent;
}
.connection-list :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
}
.connection-list :deep(.n-list-item__main) {
  width: 100%;
}
.conn-row {
  display: grid;
  gap: 6px;
  margin-bottom: 8px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface-item);
  cursor: pointer;
}
.connection-list :deep(.n-list-item.active) .conn-row {
  border-color: var(--blue);
  background: var(--active);
}
.conn-row b {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
}
.conn-row b > em {
  margin-left: auto;
}
.conn-row em {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--cyan);
  background: var(--active);
  font-size: 12px;
  font-style: normal;
}
.conn-row span,
.conn-row p {
  margin: 0;
  color: var(--muted);
  font-style: normal;
}
.conn-row p {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.checks-table {
  padding: 6px 12px 12px;
}
.checks-table :deep(.check-ok) { color: var(--green); font-weight: 600; }
.checks-table :deep(.check-bad) { color: #ff766e; font-weight: 600; }

.policy-list {
  padding: 6px 12px 12px;
}
.policy-list :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
}
.policy-list :deep(.n-list-item__main) {
  width: 100%;
}
.policy-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
}

.probe-msg {
  margin: 0 14px 8px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface-soft);
  color: var(--text);
  font-size: 12px;
}
.connection-actions {
  padding: 8px 14px 14px;
}
</style>
