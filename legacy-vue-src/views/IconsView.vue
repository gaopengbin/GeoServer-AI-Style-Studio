<script setup lang="ts">
import { open } from "@tauri-apps/plugin-dialog";
import { NButton, NCard, NEmpty, NInput, NList, NListItem, NModal, NPopconfirm, useMessage } from "naive-ui";
import { computed, ref, watch } from "vue";

import Panel from "@/components/ui/Panel.vue";
import * as geo from "@/services/geoserver";
import { iconCategoryId, iconResourcePath } from "@/services/geoserver-api";
import { isTauri } from "@/services/tauri";
import { useConnectionsStore } from "@/stores/connections";
import { useIconsStore } from "@/stores/icons";
import { useStylesStore } from "@/stores/styles";
import { assertCanMutateGeoServer } from "@/stores/writeGuard";
import type { IconAsset } from "@/types";

const store = useIconsStore();
const stylesStore = useStylesStore();
const connections = useConnectionsStore();
const message = useMessage();

const statusLabel: Record<IconAsset["status"], string> = {
  online: "在线",
  offline: "离线",
  alert: "告警",
};

function statusClass(s: IconAsset["status"]) {
  return s === "alert" ? "high" : s === "offline" ? "off" : "ok";
}

const active = computed(() => store.activeAsset);

const detailKv = computed(() => {
  const a = active.value;
  if (!a) return [];
  const cat = store.state.categories.find((c) => c.id === a.category)?.name ?? a.category;
  return [
    ["图标名称", a.file],
    ["分类", cat],
    ["资源范围", a.workspace || "全局"],
    ["尺寸", a.size],
    ["状态", statusLabel[a.status]],
    ["REST 路径", a.resourcePath ?? iconResourcePath(a.workspace, a.file)],
    ["命名规范", `${a.id}_*`],
  ];
});

const previews = [
  { cls: "dark", label: "深色底图" },
  { cls: "light", label: "浅色底图" },
  { cls: "trans", label: "透明背景" },
];

// 真实"被引用样式"：扫描所有样式的 SLD 代码 / 已声明 refStyles，凡引用该图标文件名或 id 的样式即列出。
const refStyles = computed(() => {
  const a = active.value;
  if (!a) return [];
  // 1) 图标资产自带的 refStyles（如来自后端/上传记录）优先
  if (a.refStyles && a.refStyles.length > 0) {
    return a.refStyles.slice(0, 6).map((r) => [r.name, r.workspace, r.tag]);
  }
  // 2) 否则按样式 SLD 内容真实匹配图标文件名 / id
  const needleFile = a.file.toLowerCase();
  const needleId = a.id.toLowerCase();
  return stylesStore.state.items
    .filter((s) => {
      const code = (s.code ?? "").toLowerCase();
      return code.includes(needleFile) || code.includes(needleId);
    })
    .slice(0, 6)
    .map((s) => [s.name, s.workspace, s.source === "AI" ? "AI 生成" : "手工样式"]);
});

const extGraphic = computed(() => {
  const a = active.value;
  if (!a) return "";
  return `<ExternalGraphic>
  <OnlineResource xlink:href="styles/icons/${a.file}" />
  <Format>${guessContentType(a.file)}</Format>
</ExternalGraphic>`;
});

const uploading = ref(false);
const previewUrls = ref<Record<string, string>>({});
const renameVisible = ref(false);
const renameDraft = ref("");

const lastSyncText = computed(() => {
  if (!store.lastSyncAt) return "尚未同步";
  return new Date(store.lastSyncAt).toLocaleString();
});

function guessContentType(name: string): string {
  const n = name.toLowerCase();
  if (n.endsWith(".svg")) return "image/svg+xml";
  if (n.endsWith(".png")) return "image/png";
  if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
  if (n.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

function base64ByteLength(base64: string): number {
  const normalized = base64.replace(/\s/g, "");
  const padding = normalized.endsWith("==") ? 2 : normalized.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((normalized.length * 3) / 4) - padding);
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unit]}`;
}

async function onUpload() {
  if (!isTauri) {
    message.warning("上传需要在桌面端运行");
    return;
  }
  let picked: string | null = null;
  try {
    const r = await open({
      multiple: false,
      filters: [{ name: "图标", extensions: ["svg", "png", "jpg", "jpeg", "gif"] }],
    });
    picked = typeof r === "string" ? r : Array.isArray(r) ? r[0] ?? null : null;
  } catch (e) {
    message.error(`选择文件失败：${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  if (!picked) return;

  const fileName = picked.split(/[/\\]/).pop() ?? "icon.svg";
  const ws = store.workspaceForActiveCategory();
  const path = iconResourcePath(ws, fileName);

  uploading.value = true;
  try {
    assertCanMutateGeoServer("上传图标资源");
    const cred = await connections.buildCredential();
    const resp = await geo.uploadResource({
      credential: cred,
      path,
      local_path: picked,
      content_type: guessContentType(fileName),
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${resp.body.slice(0, 200)}`);
    }
    const newAsset: IconAsset = {
      id: `${iconCategoryId(ws)}__${fileName}`,
      name: fileName.replace(/\.[^.]+$/, ""),
      file: fileName,
      category: iconCategoryId(ws),
      status: "online",
      size: "—",
      workspace: ws,
      resourcePath: path,
    };
    store.addIcon(newAsset);
    message.success(`已上传 ${fileName} 到 ${path}`);
  } catch (e) {
    message.error(`上传失败：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    uploading.value = false;
  }
}

async function onRefresh() {
  if (!isTauri) {
    message.warning("同步远端资源需要在桌面端运行");
    return;
  }
  try {
    await store.refresh();
    message.success("已同步 GeoServer 图标资源");
  } catch (e) {
    message.error(`同步失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

function openRenameDialog() {
  const a = active.value;
  if (!a) return;
  if (!isTauri) {
    message.warning("重命名远端资源需要在桌面端运行");
    return;
  }
  renameDraft.value = a.file;
  renameVisible.value = true;
}

async function confirmRename() {
  const a = active.value;
  if (!a) return;
  const oldId = a.id;
  const next = renameDraft.value.trim();
  if (!next || next === a.file) {
    renameVisible.value = false;
    return;
  }
  try {
    await store.renameIcon(a.id, next);
    previewUrls.value = Object.fromEntries(
      Object.entries(previewUrls.value).filter(([id]) => id !== oldId),
    );
    renameVisible.value = false;
    message.success(`已重命名为 ${next}`);
  } catch (e) {
    message.error(`重命名失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function onDelete() {
  const a = active.value;
  if (!a) return;
  if (!isTauri) {
    message.warning("删除远端资源需要在桌面端运行");
    return;
  }
  try {
    await store.deleteIcon(a.id);
    message.success(`已删除 ${a.file}`);
  } catch (e) {
    message.error(`删除失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function fetchPreview(a: IconAsset): Promise<{ url: string; size: string } | null> {
  if (!isTauri || !a.resourcePath) return null;
  const cred = await connections.buildCredential();
  const resp = await geo.requestBinary({
    credential: cred,
    method: "GET",
    path: a.resourcePath,
    headers: { Accept: "image/*,*/*" },
    timeout_ms: 10_000,
  });
  if (!resp.ok) return null;
  return {
    url: `data:${resp.content_type ?? guessContentType(a.file)};base64,${resp.body_base64}`,
    size: formatBytes(base64ByteLength(resp.body_base64)),
  };
}

let previewSeq = 0;
watch(
  () => store.filtered.map((a) => `${a.id}:${a.resourcePath ?? ""}`).join("|"),
  async () => {
    if (!isTauri || !store.filtered.length) return;
    const seq = ++previewSeq;
    const next = { ...previewUrls.value };
    for (const a of store.filtered.slice(0, 80)) {
      if (next[a.id]) continue;
      try {
        const preview = await fetchPreview(a);
        if (preview) {
          next[a.id] = preview.url;
          a.size = preview.size;
        }
      } catch {
        // 预览失败不影响远端资源管理。
      }
    }
    if (seq === previewSeq) previewUrls.value = next;
  },
  { immediate: true },
);
</script>

<template>
  <div class="icons-grid">
    <Panel title="图标分类">
      <NList class="icon-categories" :show-divider="false">
        <NListItem v-for="c in store.state.categories" :key="c.id">
          <div
            class="cat-row"
            :class="{ active: c.id === store.state.activeCategory }"
            @click="store.selectCategory(c.id)"
          >
            <b>{{ c.name }}</b>
            <span>{{ c.count }}</span>
          </div>
        </NListItem>
      </NList>
    </Panel>

    <Panel>
      <template #title>图标资产</template>
      <template #extra>
        <NButton size="tiny" ghost :loading="store.loading" @click="onRefresh">
          同步远端
        </NButton>
        <NButton size="tiny" type="primary" ghost :loading="uploading" @click="onUpload">
          上传图标
        </NButton>
      </template>
      <div class="sync-note">
        最近同步：{{ lastSyncText }}
        <span v-if="store.lastError">；{{ store.lastError }}</span>
      </div>
      <div class="icon-gallery">
        <NCard
          v-for="a in store.filtered"
          :key="a.id"
          class="gallery-card"
          :class="{ active: a.id === store.state.activeIcon }"
          :bordered="false"
          content-style="padding:14px 10px"
          @click="store.selectIcon(a.id)"
        >
          <i class="asset-icon" :class="statusClass(a.status)">
            <img v-if="previewUrls[a.id]" :src="previewUrls[a.id]" :alt="a.name" />
            <template v-else>{{ a.name.slice(0, 1) }}</template>
          </i>
          <b>{{ a.name }}</b>
          <span>{{ a.file }}</span>
          <em>{{ statusLabel[a.status] }}</em>
        </NCard>
        <NEmpty v-if="!store.filtered.length" description="暂无图标资产，请上传真实 SVG / PNG 图标" />
      </div>
    </Panel>

    <Panel>
      <template #title>图标详情</template>
      <template #extra>
        <NButton size="tiny" ghost :disabled="!active || store.loading" @click="openRenameDialog">
          重命名
        </NButton>
        <NPopconfirm @positive-click="onDelete">
          <template #trigger>
            <NButton size="tiny" type="error" ghost :disabled="!active || store.loading">
              删除
            </NButton>
          </template>
          确认删除远端图标资源？该操作会从 GeoServer Resource API 删除文件。
        </NPopconfirm>
      </template>
      <div class="icon-detail" v-if="active">
        <div class="asset-icon large">
          <img v-if="previewUrls[active.id]" :src="previewUrls[active.id]" :alt="active.name" />
          <template v-else>{{ active.name.slice(0, 1) }}</template>
        </div>
        <div class="kv">
          <template v-for="(k, i) in detailKv" :key="i">
            <span>{{ k[0] }}</span><b>{{ k[1] }}</b>
          </template>
        </div>
      </div>
      <div class="icon-preview-row" v-if="active">
        <div v-for="(p, i) in previews" :key="i" class="preview-tile" :class="p.cls">
          <i class="asset-icon">
            <img v-if="previewUrls[active.id]" :src="previewUrls[active.id]" :alt="active.name" />
            <template v-else>{{ active.name.slice(0, 1) }}</template>
          </i>
          <span>{{ p.label }}</span>
        </div>
      </div>
      <label class="assist-label">ExternalGraphic 引用</label>
      <pre class="code-box">{{ extGraphic }}</pre>
      <label class="assist-label">被引用样式（{{ refStyles.length }}）</label>
      <NList class="ref-list" :show-divider="false">
        <NListItem v-for="(r, i) in refStyles" :key="i">
          <div class="ref-row">
            <b>{{ r[0] }}</b>
            <span>{{ r[1] }}</span>
            <em>{{ r[2] }}</em>
          </div>
        </NListItem>
      </NList>
      <NEmpty v-if="active && !refStyles.length" description="暂无样式引用该图标" class="ref-empty" />
    </Panel>
  </div>
  <NModal
    v-model:show="renameVisible"
    preset="card"
    title="重命名远端图标"
    class="rename-modal"
    :bordered="false"
  >
    <p class="modal-tip">请输入新的图标文件名，需保留 svg/png/jpg/jpeg/gif/webp 扩展名。</p>
    <NInput
      v-model:value="renameDraft"
      placeholder="例如 marker.svg"
      @keyup.enter="confirmRename"
    />
    <template #footer>
      <div class="modal-actions">
        <NButton size="small" @click="renameVisible = false">取消</NButton>
        <NButton size="small" type="primary" :loading="store.loading" @click="confirmRename">
          确认重命名
        </NButton>
      </div>
    </template>
  </NModal>
</template>

<style scoped lang="scss">
.icons-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: 240px minmax(0, 1fr) 380px;
}

.icon-categories {
  padding: 14px;
}
.icon-categories :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
  margin-bottom: 10px;
}
.icon-categories :deep(.n-list-item__main) { width: 100%; }
.cat-row {
  height: 46px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
  cursor: pointer;
}
.cat-row.active {
  border-color: var(--blue);
  background: var(--active);
}
.cat-row span {
  min-width: 30px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  color: var(--cyan);
  background: var(--active);
}

.icon-gallery {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  padding: 16px;
}
.sync-note {
  padding: 12px 16px 0;
  color: var(--muted);
  font-size: 12px;
}
.sync-note span {
  color: #ef4444;
}
.gallery-card {
  min-height: 132px;
  border: 1px solid var(--line) !important;
  border-radius: 7px !important;
  background: var(--surface-item) !important;
  cursor: pointer;
}
.gallery-card :deep(.n-card-content) {
  display: grid;
  justify-items: center;
  gap: 8px;
}
.gallery-card.active {
  border-color: var(--blue) !important;
  background: var(--active) !important;
}
.gallery-card span,
.gallery-card em {
  color: var(--muted);
  font-size: 12px;
  font-style: normal;
}

.asset-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  color: #fff;
  background: linear-gradient(135deg, var(--blue), var(--blue-deep));
  font-style: normal;
  font-weight: 800;
}
.asset-icon img {
  width: 70%;
  height: 70%;
  object-fit: contain;
}
.asset-icon.high {
  background: linear-gradient(135deg, #ef4444, #a91d1d);
}
.asset-icon.off {
  background: linear-gradient(135deg, #64748b, #334155);
}
.asset-icon.large {
  width: 96px;
  height: 96px;
  font-size: 32px;
}

.icon-detail {
  display: grid;
  grid-template-columns: 120px 1fr;
  align-items: center;
  gap: 16px;
  padding: 16px 16px 0;
}

.icon-preview-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 0 16px 12px;
}
.preview-tile {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 14px 8px;
  border: 1px solid var(--line);
  border-radius: 5px;
  color: var(--muted);
  font-size: 12px;
}
.preview-tile.dark { background: #061426; }
.preview-tile.light { color: #1f2937; background: #e9eef5; }
.preview-tile.trans {
  background:
    linear-gradient(45deg, rgba(142,164,191,.18) 25%, transparent 25%) 0 0/12px 12px,
    linear-gradient(-45deg, rgba(142,164,191,.18) 25%, transparent 25%) 0 6px/12px 12px,
    rgba(4,17,31,.5);
}

.ref-list {
  padding: 0 16px 16px;
}
.ref-list :deep(.n-list-item) {
  padding: 0 !important;
  border: none !important;
  margin-bottom: 8px;
}
.ref-list :deep(.n-list-item__main) { width: 100%; }
.ref-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
}
.ref-row b {
  flex: 1 1 140px;
  font-weight: 500;
}
.ref-row span,
.ref-row em {
  color: var(--muted);
  font-style: normal;
  font-size: 12px;
}
.ref-row em {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--cyan);
  background: rgba(34,211,238,.14);
}

.modal-tip {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 13px;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
:global(.rename-modal) {
  max-width: 460px;
  background: var(--surface-panel) !important;
}

@media (min-width: 1500px) {
  .icons-grid { grid-template-columns: 280px minmax(0, 1fr) 420px; }
}
</style>
