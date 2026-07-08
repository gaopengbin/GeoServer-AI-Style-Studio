<script setup lang="ts">
import { NButton, NDataTable, NEmpty, NInput, NSelect, useDialog, useMessage } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, h, ref, watch } from "vue";

import CodeEditor from "@/components/editor/CodeEditor.vue";
import Panel from "@/components/ui/Panel.vue";
import { useStylesStore } from "@/stores/styles";
import type { StyleAsset, StyleSource } from "@/types";
import { formatSld } from "@/utils/sld-compiler";

const store = useStylesStore();
const message = useMessage();
const dialog = useDialog();

async function onRefresh() {
  try {
    await store.refresh();
    message.success(`已同步 ${store.state.items.length} 个样式`);
  } catch (e) {
    message.error(`刷新失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function onPublish() {
  try {
    await store.publishActive();
    message.success(`样式 ${store.activeStyle?.name} 已发布到 GeoServer`);
  } catch (e) {
    message.error(`发布失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

// 切换选中样式时，按需懒加载 SLD body
watch(
  () => store.state.activeId,
  async () => {
    try {
      await store.ensureActiveBody();
    } catch (e) {
      console.warn("[StylesView] ensureActiveBody failed", e);
    }
  },
  { immediate: false },
);

const filters = ref({
  workspace: "",
  type: "",
  geom: "",
  source: "",
  bound: "",
  q: "",
});
const workspaceOptions = computed(() => Array.from(new Set(store.state.items.map((s) => s.workspace))));

const filteredItems = computed(() => {
  const f = filters.value;
  return store.state.items.filter((s) => {
    if (f.workspace && s.workspace !== f.workspace) return false;
    if (f.type && s.type !== f.type) return false;
    if (f.geom && s.geom !== f.geom) return false;
    if (f.source && s.source !== f.source) return false;
    if (f.bound === "bound" && !s.boundLayer) return false;
    if (f.bound === "unbound" && s.boundLayer) return false;
    if (f.q && !s.name.toLowerCase().includes(f.q.toLowerCase())) return false;
    return true;
  });
});

const summary = computed(() => [
  ["样式总数", String(store.state.items.length)],
  ["AI 生成", String(store.state.items.filter((s) => s.source === "AI").length)],
  ["当前筛选", String(filteredItems.value.length)],
]);

const sourceLabel: Record<StyleSource, string> = {
  AI: "AI生成",
  Human: "人工",
  Import: "导入",
  Optimized: "人工优化",
};

const active = computed(() => store.activeStyle);

const detailKv = computed(() => {
  const s = active.value;
  if (!s) return [];
  return [
    ["样式名称", s.name],
    ["样式标题", s.title ?? s.name],
    ["工作空间", s.workspace],
    ["绑定图层", s.boundLayer ?? "(未绑定)"],
    ["当前版本", s.version],
    ["校验状态", s.validated ? "SLD 校验通过" : "未校验"],
  ];
});

const tools = ["格式化", "校验", "字段引用", "颜色", "图标", "导出"];
const activeTool = ref(0);

const editorMeta = computed(() => {
  const code = active.value?.code || "";
  const lines = code.split("\n").length;
  return `XML · UTF-8 · ${lines} 行 · ${code.length} 字符`;
});

function extractFields(code: string): string[] {
  return Array.from(new Set(Array.from(code.matchAll(/<ogc:PropertyName>([^<]+)<\/ogc:PropertyName>/g), (m) => m[1])));
}
function extractColors(code: string): string[] {
  return Array.from(new Set(Array.from(code.matchAll(/#[0-9a-fA-F]{3,8}\b/g), (m) => m[0].toUpperCase())));
}
function extractIcons(code: string): string[] {
  return Array.from(new Set(Array.from(code.matchAll(/xlink:href="([^"]+)"/g), (m) => m[1])));
}
function simpleValidateSld(code: string): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!/<StyledLayerDescriptor\b/.test(code)) errors.push("缺少 StyledLayerDescriptor 根节点");
  if (!/<NamedLayer>[\s\S]+<\/NamedLayer>/.test(code)) errors.push("缺少 NamedLayer");
  if (!/<UserStyle>[\s\S]+<\/UserStyle>/.test(code)) errors.push("缺少 UserStyle");
  if (!/<FeatureTypeStyle>[\s\S]+<\/FeatureTypeStyle>/.test(code)) errors.push("缺少 FeatureTypeStyle");
  if (!/<Rule>[\s\S]+<\/Rule>/.test(code)) errors.push("至少需要 1 条 Rule");
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(code, "application/xml");
    const perr = doc.querySelector("parsererror");
    if (perr) errors.push("XML 语法错误: " + perr.textContent?.slice(0, 200));
  } catch (e) {
    errors.push("XML 解析异常: " + (e instanceof Error ? e.message : String(e)));
  }
  return { ok: errors.length === 0, errors };
}

function onTool(idx: number) {
  activeTool.value = idx;
  const s = active.value;
  if (!s) return message.warning("请先选择样式");
  const code = s.code || "";
  switch (idx) {
    case 0: {
      s.code = formatSld(code);
      message.success("已格式化");
      break;
    }
    case 1: {
      const r = simpleValidateSld(code);
      s.validated = r.ok;
      if (r.ok) message.success("SLD 校验通过");
      else dialog.warning({ title: "校验未通过", content: r.errors.join("\n"), positiveText: "知道了" });
      break;
    }
    case 2: {
      const fs = extractFields(code);
      dialog.info({
        title: `引用字段 (${fs.length})`,
        content: fs.length ? fs.join(", ") : "未检测到 PropertyName",
        positiveText: "知道了",
      });
      break;
    }
    case 3: {
      const cs = extractColors(code);
      dialog.info({
        title: `使用颜色 (${cs.length})`,
        content: cs.length ? cs.join(", ") : "未检测到 #颜色",
        positiveText: "知道了",
      });
      break;
    }
    case 4: {
      const ic = extractIcons(code);
      dialog.info({
        title: `外部图标 (${ic.length})`,
        content: ic.length ? ic.join("\n") : "未检测到 ExternalGraphic",
        positiveText: "知道了",
      });
      break;
    }
    case 5: {
      const blob = new Blob([code], { type: "application/xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${s.name}.sld`;
      a.click();
      URL.revokeObjectURL(url);
      message.success(`已导出 ${s.name}.sld`);
      break;
    }
  }
}

async function onCreateStyle() {
  const name = window.prompt("输入样式名（英文/下划线）");
  if (!name) return;
  const ws = window.prompt("工作空间（留空 = 全局样式）", "") || undefined;
  try {
    const asset = await store.createStyle(name, ws);
    message.success(`已创建 ${asset.id}`);
  } catch (e) {
    message.error(`创建失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

function onDeleteStyle() {
  const s = active.value;
  if (!s) return message.warning("请先选择样式");
  dialog.warning({
    title: "删除样式",
    content: `确认删除 ${s.id}? 不可恢复。`,
    positiveText: "删除",
    negativeText: "取消",
    onPositiveClick: async () => {
      try {
        await store.deleteStyle(s.id);
        message.success(`已删除 ${s.id}`);
      } catch (e) {
        message.error(`删除失败：${e instanceof Error ? e.message : String(e)}`);
      }
    },
  });
}

async function onRowPublish(s: StyleAsset) {
  store.select(s.id);
  await store.ensureActiveBody();
  try {
    await store.publishActive();
    message.success(`已发布 ${s.name}`);
  } catch (e) {
    message.error(`发布失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function onRowPreview(s: StyleAsset) {
  store.select(s.id);
  await store.ensureActiveBody();
  message.info(`已选中 ${s.name}，请去「智能配图」面板点预览`);
}

const legend = computed(() => {
  const s = active.value;
  if (!s?.rules?.length) return [];
  return s.rules.map((r) => ({ color: r.level, title: r.title, info: r.desc }));
});

const bound = computed(() => active.value?.boundLayers ?? []);

const editorCode = computed({
  get: () => active.value?.code ?? "<!-- 未选中样式 -->",
  set: (v: string) => {
    const s = active.value;
    if (s) s.code = v;
  },
});

// 基于当前 SLD 内容实时统计字段引用与图标引用
const statusInfo = computed(() => {
  const code = active.value?.code ?? "";
  const fields = extractFields(code);
  const icons = extractIcons(code);
  return {
    validated: active.value?.validated ?? false,
    fieldText: fields.length ? `引用字段：${fields.join("、")}` : "未引用字段",
    iconCount: icons.length,
    ruleCount: active.value?.rules?.length ?? 0,
  };
});

function geomLabel(s: StyleAsset) {
  return s.geom;
}

const workspaceSelectOptions = computed(() => [
  { label: "所有 Workspace", value: "" },
  ...workspaceOptions.value.map((w) => ({ label: w, value: w })),
]);
const typeSelectOptions = [
  { label: "所有类型", value: "" },
  { label: "SLD", value: "SLD" },
  { label: "YSLD", value: "YSLD" },
  { label: "CSS", value: "CSS" },
  { label: "MBStyle", value: "MBStyle" },
];
const geomSelectOptions = [
  { label: "所有几何", value: "" },
  { label: "Point", value: "Point" },
  { label: "Line", value: "Line" },
  { label: "Polygon", value: "Polygon" },
  { label: "Raster", value: "Raster" },
];
const sourceSelectOptions = [
  { label: "所有来源", value: "" },
  { label: "AI 生成", value: "AI" },
  { label: "人工", value: "Human" },
  { label: "导入", value: "Import" },
  { label: "人工优化", value: "Optimized" },
];
const boundSelectOptions = [
  { label: "所有绑定状态", value: "" },
  { label: "已绑定", value: "bound" },
  { label: "未绑定", value: "unbound" },
];

const styleColumns: DataTableColumns<StyleAsset> = [
  { title: "样式名", key: "name" },
  { title: "类型", key: "type" },
  { title: "几何", key: "geom", render: (s) => geomLabel(s) },
  { title: "来源", key: "source", render: (s) => sourceLabel[s.source] },
  { title: "绑定图层", key: "boundLayer", render: (s) => s.boundLayer ?? "—" },
  { title: "更新时间", key: "updatedAt" },
  {
    title: "操作",
    key: "_act",
    render: (s) =>
      h("div", { class: "row-acts" }, [
        h(
          NButton,
          { text: true, type: "primary", size: "tiny", onClick: (e: MouseEvent) => { e.stopPropagation(); void onRowPreview(s); } },
          { default: () => "预览" },
        ),
        h(
          NButton,
          { text: true, type: "primary", size: "tiny", onClick: (e: MouseEvent) => { e.stopPropagation(); store.select(s.id); } },
          { default: () => "编辑" },
        ),
        h(
          NButton,
          { text: true, type: "primary", size: "tiny", onClick: (e: MouseEvent) => { e.stopPropagation(); void onRowPublish(s); } },
          { default: () => "发布" },
        ),
      ]),
  },
];
function styleRowProps(s: StyleAsset) {
  return {
    class: s.id === store.state.activeId ? "selected-row" : "",
    style: "cursor:pointer",
    onClick: () => store.select(s.id),
  };
}
</script>

<template>
  <div class="styles-grid">
    <Panel title="筛选条件">
      <div class="filter-form">
        <NInput v-model:value="filters.q" placeholder="按样式名搜索…" clearable size="small" />
        <NSelect v-model:value="filters.workspace" :options="workspaceSelectOptions" size="small" />
        <NSelect v-model:value="filters.type" :options="typeSelectOptions" size="small" />
        <NSelect v-model:value="filters.geom" :options="geomSelectOptions" size="small" />
        <NSelect v-model:value="filters.source" :options="sourceSelectOptions" size="small" />
        <NSelect v-model:value="filters.bound" :options="boundSelectOptions" size="small" />
      </div>
      <div class="style-summary">
        <p v-for="(s, i) in summary" :key="i">
          <span>{{ s[0] }}</span><b>{{ s[1] }}</b>
        </p>
      </div>
    </Panel>

    <Panel>
      <template #title>样式列表</template>
      <template #extra>        <NButton size="tiny" type="primary" ghost @click="onCreateStyle">+ 新建</NButton>
        &nbsp;
        <NButton size="tiny" type="error" ghost @click="onDeleteStyle">删除选中</NButton>
        &nbsp;        <NButton size="tiny" type="primary" ghost :loading="store.loading" @click="onRefresh">
          同步
        </NButton>
      </template>
      <NDataTable
        class="style-table"
        :columns="styleColumns"
        :data="filteredItems"
        :row-props="styleRowProps"
        size="small"
        :bordered="false"
      >
        <template #empty>点击「同步」拉取真实 GeoServer 样式</template>
      </NDataTable>
    </Panel>

    <Panel title="样式详情 / 代码编辑">
      <div class="style-detail" v-if="active">
        <div class="kv">
          <template v-for="(k, i) in detailKv" :key="i">
            <span>{{ k[0] }}</span><b>{{ k[1] }}</b>
          </template>
        </div>
        <div class="style-editor">
          <div class="editor-toolbar">
            <button
              v-for="(t, i) in tools"
              :key="i"
              :class="{ active: i === activeTool }"
              @click="onTool(i)"
            >{{ t }}</button>
            <span class="editor-meta">{{ editorMeta }}</span>
          </div>
          <CodeEditor v-model="editorCode" language="xml" height="280px" />
          <div class="editor-status">
            <span class="ok">● {{ statusInfo.validated ? "校验通过" : "未校验" }}</span>
            <span>{{ statusInfo.fieldText }}</span>
            <span>引用图标：{{ statusInfo.iconCount }} 个</span>
            <span>规则：{{ statusInfo.ruleCount }} 条</span>
          </div>
          <div class="editor-publish">
            <NButton type="primary" :disabled="!active.code" @click="onPublish">
              ⇪ 发布到 GeoServer
            </NButton>
          </div>
        </div>
      </div>
      <NEmpty v-else description="请选择样式，或点击同步拉取真实样式" style="margin: 32px 0" />
    </Panel>

    <Panel title="图例预览与绑定图层">
      <div class="legend-preview" v-if="legend.length">
        <p v-for="(l, i) in legend" :key="i">
          <i class="bullet" :class="l.color" />
          <b>{{ l.title }}</b>
          <span>{{ l.info }}</span>
        </p>
      </div>
      <div class="bound-layers">
        <span v-for="(b, i) in bound" :key="i">{{ b }}</span>
      </div>
    </Panel>
  </div>
</template>

<style scoped lang="scss">
.styles-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: 280px minmax(0, 1fr) 430px;
}
.styles-grid :deep(.panel:nth-child(2)) { grid-column: 2 / 4; }
.styles-grid :deep(.panel:nth-child(3)) { grid-column: 1 / 3; }
.styles-grid :deep(.panel:nth-child(4)) { grid-column: 3 / 4; }

.filter-stack {
  display: grid;
  gap: 10px;
  padding: 16px;
}
.filter-stack button {
  height: 38px;
  padding: 0 12px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface-item);
}

.filter-form {
  display: grid;
  gap: 8px;
  padding: 14px 16px 4px;
}
.style-table :deep(.selected-row td) { background: var(--active) !important; }
.style-table :deep(.row-acts) { display: flex; gap: 10px; }

.style-summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding: 0 16px 16px;
}
.style-summary p {
  margin: 0;
  padding: 12px;
  border-radius: 6px;
  background: var(--active);
}
.style-summary span { display: block; color: var(--muted); }
.style-summary b {
  display: block;
  margin-top: 5px;
  font-size: 24px;
}

.style-detail {
  display: grid;
  grid-template-columns: 1fr 1.1fr;
  gap: 12px;
  padding: 0 12px 12px;
}
.style-detail :deep(.kv) {
  padding: 14px 4px;
}

.style-editor {
  margin: 0 14px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface-input);
  overflow: hidden;
}
.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-soft);
}
.editor-toolbar button {
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
}
.editor-toolbar button.active {
  border-color: var(--blue);
  color: #fff;
  background: var(--blue);
}
.editor-meta {
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
  font-family: Consolas, "JetBrains Mono", monospace;
}
.editor-status {
  display: flex;
  gap: 18px;
  padding: 8px 12px;
  border-top: 1px solid var(--line);
  background: var(--surface-soft);
  color: var(--muted);
  font-size: 12px;
}
.editor-status .ok { color: var(--green); }
.editor-publish {
  display: flex;
  justify-content: flex-end;
  padding: 8px 12px;
  border-top: 1px solid var(--line);
  background: var(--surface-soft);
}

.legend-preview {
  padding: 16px;
}
.legend-preview p {
  display: grid;
  grid-template-columns: 26px 1fr 130px;
  align-items: center;
  margin: 0 0 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
}
.legend-preview span { display: block; color: var(--muted); }

.bound-layers {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 0 16px 16px;
}
.bound-layers span {
  padding: 6px 10px;
  border: 1px solid var(--blue);
  border-radius: 999px;
  color: var(--blue-2);
  background: var(--active);
  font-size: 12px;
  white-space: nowrap;
}
</style>
