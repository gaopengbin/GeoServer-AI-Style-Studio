<script setup lang="ts">
import { NButton, NCard, NDataTable, useDialog, useMessage } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";

import CodeEditor from "@/components/editor/CodeEditor.vue";
import MapPreview from "@/components/ui/MapPreview.vue";
import Panel from "@/components/ui/Panel.vue";
import * as ai from "@/services/ai";
import { useLayersStore } from "@/stores/layers";
import { usePublishStore } from "@/stores/publish";
import { useStylesStore } from "@/stores/styles";
import { policyEnabled, requirePreviewBeforePublish, requiresProductionConfirm } from "@/stores/writeGuard";
import { compileToSld, formatSld, validateStyleModel } from "@/utils/sld-compiler";

const layers = useLayersStore();
const styles = useStylesStore();
const publish = usePublishStore();
const message = useMessage();
const dialog = useDialog();
const router = useRouter();

const layer = computed(() => layers.activeLayer);
const style = computed(() => styles.activeStyle);

const infoKv = computed(() => {
  const l = layer.value;
  return [
    ["工作空间", l?.workspace ?? "-"],
    ["图层", l?.name ?? "-"],
    ["几何类型", l?.geom ?? "-"],
  ];
});

const versions = computed(() => {
  const s = style.value;
  if (!s) return [] as { name: string; time: string }[];
  return [{ name: `${s.version}（当前版本）`, time: s.updatedAt ?? "-" }];
});
const activeVersion = ref(0);
const assistantCollapsed = ref(false);

const fieldRows = computed(() => {
  const l = layer.value;
  if (!l?.fields?.length) return [] as [string, string, string, string][];
  return l.fields.slice(0, 5).map(
    (f) => [f.name, f.type, f.desc.split("/")[0] ?? "—", f.example] as [string, string, string, string],
  );
});

interface FieldRow {
  name: string;
  type: string;
  alias: string;
  example: string;
}
const fieldColumns: DataTableColumns<FieldRow> = [
  { title: "字段名", key: "name" },
  { title: "类型", key: "type" },
  { title: "别名", key: "alias" },
  { title: "示例值", key: "example" },
];
const fieldData = computed<FieldRow[]>(() =>
  fieldRows.value.map((r) => ({ name: r[0], type: r[1], alias: r[2], example: r[3] })),
);

// 快捷风格预设：点击后把风格倾向注入到自然语言描述，作为 AI 生成的风格基调。
const quickStyles: { name: string; prompt: string }[] = [
  { name: "政企科技蓝", prompt: "整体采用政企科技蓝色调，深色底图友好，线条简洁专业。" },
  { name: "智慧排水大屏", prompt: "面向大屏展示，高饱和荧光色，强对比，重点要素发光描边。" },
  { name: "城市治理一张图", prompt: "城市治理一张图风格，多要素分层清晰，配色稳重协调。" },
  { name: "移动巡检简洁风", prompt: "移动端巡检场景，极简配色，大号图标，弱化次要信息。" },
  { name: "风险预警突出风", prompt: "按风险等级强突出：高风险红色大号，中风险橙色，低风险蓝色弱化。" },
  { name: "浅色政务地图", prompt: "浅色政务地图底图，低饱和柔和配色，正式克制。" },
  { name: "暗色领导驾驶舱", prompt: "暗色领导驾驶舱风格，深色背景 + 高亮关键指标，科技感强。" },
];
const activeStyleIdx = ref(1);

function applyQuickStyle(i: number) {
  activeStyleIdx.value = i;
  const preset = quickStyles[i];
  promptText.value = preset.prompt;
  message.success(`已套用风格预设：${preset.name}`);
}

const rules = computed(() => {
  const items = style.value?.rules;
  if (!items?.length) return [];
  const tagMap: Record<string, { tag: string; cls: string }> = {
    high: { tag: "突出", cls: "" },
    mid: { tag: "中等", cls: "warn" },
    low: { tag: "弱化", cls: "weak" },
  };
  return items.map((r) => ({
    bullet: r.level,
    title: `${r.title}（risk_level = '${r.title.charAt(0)}'）`,
    tag: tagMap[r.level]?.tag ?? "",
    tagClass: tagMap[r.level]?.cls ?? "",
    desc: `颜色 ${r.color} / 大小 ${r.size}px`,
  }));
});

// 图例条：由真实样式规则生成（取每条规则的颜色/尺寸），无规则时为空
const legendItems = computed(() => {
  const items = style.value?.rules;
  if (!items?.length) return [] as { label: string; color: string; size: number }[];
  return items.map((r) => ({ label: r.title, color: r.color, size: r.size }));
});

const publishModes = [
  { label: "发布为默认样式", tag: "推荐", kind: "default" },
  { label: "发布为备用样式", tag: "", kind: "alt" },
  { label: "仅上传不绑定", tag: "", kind: "upload" },
];
const activeMode = ref(0);

// 运行日志：真实操作驱动
interface LogEntry {
  ok: boolean;
  title: string;
  time: string;
  desc: string;
}
const logs = ref<LogEntry[]>([]);

function pushLog(entry: Omit<LogEntry, "time">) {
  const t = new Date().toTimeString().slice(0, 8);
  logs.value.unshift({ ...entry, time: t });
  if (logs.value.length > 30) logs.value.length = 30;
}

async function createStyleVersion() {
  const s = style.value;
  if (!s?.code) {
    message.warning("请先选择带 SLD 内容的样式");
    return;
  }
  const ws = s.workspace === "(global)" ? undefined : s.workspace;
  const name = `${s.name}_v_${Date.now().toString(36).slice(-5)}`;
  try {
    const asset = await styles.createStyle(name, ws, s.code);
    pushLog({ ok: true, title: "新建样式版本", desc: asset.id });
    message.success(`已创建新样式版本：${asset.id}`);
  } catch (e) {
    message.error(`新建版本失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

async function refreshLayerFields() {
  try {
    await layers.refresh();
    pushLog({ ok: true, title: "字段信息已刷新", desc: `图层数 ${layers.state.items.length}` });
    message.success("字段信息已刷新");
  } catch (e) {
    message.error(`字段刷新失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

function viewAllFields() {
  if (!layer.value) {
    message.warning("请先选择图层");
    return;
  }
  router.push("/layers");
}

function formatPreviewSld() {
  const s = style.value;
  if (!s?.code) {
    message.warning("当前没有可格式化的样式内容");
    return;
  }
  s.code = formatSld(sldCode.value);
  pushLog({ ok: true, title: "SLD 已格式化", desc: s.name });
  message.success("SLD 已格式化");
}

async function copyPreviewSld() {
  try {
    await navigator.clipboard.writeText(sldCode.value);
    pushLog({ ok: true, title: "SLD 已复制", desc: `${sldCode.value.length} 字符` });
    message.success("SLD 已复制到剪贴板");
  } catch (e) {
    message.error(`复制失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

function exportLogs() {
  if (!logs.value.length) {
    message.info("当前没有运行日志可导出");
    return;
  }
  const text = logs.value.map((l) => `[${l.time}] ${l.ok ? "OK" : "WARN"} ${l.title} - ${l.desc}`).join("\n");
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `studio-run-log-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
  message.success("运行日志已导出");
}

const sldCode = computed(() => {
  const s = style.value;
  const l = layer.value;
  if (s?.code) {
    return s.code.trim().startsWith("<?xml")
      ? s.code
      : `<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0">
  <NamedLayer>
    <Name>${l?.name ?? "layer"}</Name>
    <UserStyle>
      <Name>${s.name}</Name>
      <FeatureTypeStyle>
${s.code.split("\n").map((line) => "        " + line).join("\n")}
      </FeatureTypeStyle>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- 未选中样式 -->`;
});

const lastPreviewToken = ref("");

function currentPreviewToken() {
  const l = layer.value;
  if (!l) return "";
  return `${l.id}|${sldCode.value}`;
}

const promptText = ref(
  `请根据风险等级进行分级展示：高风险用红色大号突出显示，中风险用橙色中等大小，低风险用蓝色小号弱化显示，并显示点位名称。`,
);

// === 预览驱动 ===
// previewStyle 用于驱动 MapPreview 的 styles 参数；点 [预览] 后才更新
const previewLayer = computed<string | undefined>(() => {
  const l = layer.value;
  return l ? `${l.workspace}:${l.name}` : undefined;
});
const previewStyle = ref<string | undefined>(undefined);
const previewBBox = computed<[number, number, number, number] | undefined>(
  () => layer.value?.bbox,
);

// 切图层时同步 active style 默认为图层 defaultStyle
watch(
  () => layer.value?.id,
  () => {
    previewStyle.value = layer.value?.defaultStyle;
    lastPreviewToken.value = "";
  },
  { immediate: true },
);

// === 4 个底部按钮 ===
const busy = ref(false);

async function onAnalyze() {
  const l = layer.value;
  if (!l) return message.warning("请先选择图层");
  pushLog({ ok: true, title: "图层分析", desc: `${l.workspace}:${l.name} · 字段 ${l.fields.length} 项 · BBox ${l.bbox ? l.bbox.join(",") : "未知"}` });
  message.success(`已分析 ${l.name}`);
}

async function onGenerate() {
  const l = layer.value;
  if (!l) return message.warning("请先选择图层");
  if (!promptText.value.trim()) return message.warning("请先填写自然语言描述");
  busy.value = true;
  pushLog({ ok: true, title: "AI 调用中", desc: "prompt: " + promptText.value.slice(0, 60) });
  try {
    const desiredName = `${l.name}_ai_${Date.now().toString(36).slice(-4)}`;
    const { model, usage } = await ai.generateStyleModel({
      layer: l,
      prompt: promptText.value,
      desiredName,
    });
    const v = validateStyleModel(model);
    if (!v.ok) {
      pushLog({ ok: false, title: "StyleModel 校验失败", desc: v.errors.join("; ") });
      message.error("AI 返回的 StyleModel 不合法: " + v.errors.join("; "));
      return;
    }
    const sld = compileToSld(model);
    // 写入或新建一个样式资产，并立即同步到 GeoServer，保证 WMS STYLES 能真实预览
    const styleWs = l.workspace;
    const existed = styles.state.items.find((x) => x.name === model.name);
    let target = existed;
    if (!target) {
      target = await styles.createStyle(model.name, styleWs, sld);
    }
    target.code = sld;
    target.geom = l.geom;
    target.source = "AI";
    target.workspace = styleWs;
    styles.select(target.id);
    if (existed) {
      await styles.saveActiveBody();
    }
    lastPreviewToken.value = "";
    previewStyle.value = `${styleWs}:${model.name}`;
    v.warnings.forEach((w) => pushLog({ ok: true, title: "StyleModel 警告", desc: w }));
    pushLog({
      ok: true,
      title: "AI 生成完成",
      desc: `style=${styleWs}:${model.name} 已同步到 GeoServer · tokens=${usage.totalTokens ?? "?"} · finish=${usage.finishReason ?? "?"}`,
    });
    message.success(`AI 生成 ${model.name} 成功，已同步并刷新预览`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    pushLog({ ok: false, title: "AI 生成失败", desc: msg });
    message.error(`AI 生成失败：${msg}`);
  } finally {
    busy.value = false;
  }
}

async function onPreview() {
  const s = style.value;
  const l = layer.value;
  if (!s) return message.warning("请先选择或生成样式");
  busy.value = true;
  try {
    if (s.code) {
      await styles.saveActiveBody();
      pushLog({ ok: true, title: "样式草稿已同步", desc: `${s.workspace}:${s.name}` });
    }
    previewStyle.value = s.workspace === "(global)" ? s.name : `${s.workspace}:${s.name}`;
    lastPreviewToken.value = currentPreviewToken();
    pushLog({ ok: true, title: "预览已刷新", desc: `layer=${l ? `${l.workspace}:${l.name}` : "—"} · style=${previewStyle.value}` });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    pushLog({ ok: false, title: "预览同步失败", desc: msg });
    message.error(`预览失败：${msg}`);
  } finally {
    busy.value = false;
  }
}

async function runPublish() {
  const s = style.value;
  const l = layer.value;
  if (!s) return message.warning("请先选择样式");
  if (!l) return message.warning("请先选择图层");
  const mode = publishModes[activeMode.value] ?? publishModes[0];
  if (requirePreviewBeforePublish() && lastPreviewToken.value !== currentPreviewToken()) {
    pushLog({ ok: false, title: "发布被策略拦截", desc: "策略要求发布前完成 WMS 预览" });
    message.warning("策略要求发布前强制 WMS 预览，请先点击“预览”确认效果");
    return;
  }
  busy.value = true;
  try {
    let publishStyle = s;
    if (s.code && policyEnabled("no_overwrite") && policyEnabled("always_new_version")) {
      const ws = s.workspace === "(global)" ? undefined : s.workspace;
      const versionName = `${s.name}_v_${Date.now().toString(36).slice(-5)}`;
      publishStyle = await styles.createStyle(versionName, ws, sldCode.value);
      styles.select(publishStyle.id);
      pushLog({ ok: true, title: "策略创建新版本", desc: publishStyle.id });
    } else if (s.code && policyEnabled("no_overwrite") && mode.kind === "upload") {
      throw new Error("策略禁止直接覆盖原样式；请启用“默认创建新版本样式”或改用绑定发布流程");
    }
    const modeLabel = mode.label;
    // 1) 内容回写（如样式有 code 改动）
    if (publishStyle.code) {
      await styles.ensureActiveBody();
      await styles.publishActive({ layer: `${l.workspace}:${l.name}`, action: modeLabel });
      pushLog({ ok: true, title: "样式内容已 PUT", desc: `${publishStyle.workspace}:${publishStyle.name}` });
    }
    // 2) 绑定行为
    if (mode.kind === "default") {
      // 发布为默认样式
      const oldStyle = l.defaultStyle ?? "—";
      const styleWs = publishStyle.workspace === "(global)" ? undefined : publishStyle.workspace;
      await layers.bindStyle(l.id, publishStyle.name, "default", styleWs);
      publish.record({
        layer: `${l.workspace}:${l.name}`,
        action: "绑定默认样式",
        oldStyle,
        newStyle: styleWs ? `${styleWs}:${publishStyle.name}` : publishStyle.name,
      });
      pushLog({ ok: true, title: "已绑定为默认样式", desc: `${l.name} ← ${publishStyle.name}` });
    } else if (mode.kind === "alt") {
      // 备用样式
      const oldStyle = l.altStyles?.join(",") || "—";
      const styleWs = publishStyle.workspace === "(global)" ? undefined : publishStyle.workspace;
      await layers.bindStyle(l.id, publishStyle.name, "alt", styleWs);
      publish.record({
        layer: `${l.workspace}:${l.name}`,
        action: "绑定备用样式",
        oldStyle,
        newStyle: styleWs ? `${styleWs}:${publishStyle.name}` : publishStyle.name,
      });
      pushLog({ ok: true, title: "已追加备用样式", desc: `${l.name} += ${publishStyle.name}` });
    }
    // 3) 预览刷新
    previewStyle.value = publishStyle.workspace === "(global)" ? publishStyle.name : `${publishStyle.workspace}:${publishStyle.name}`;
    lastPreviewToken.value = "";
    message.success("发布成功");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    pushLog({ ok: false, title: "发布失败", desc: msg });
    message.error(`发布失败：${msg}`);
  } finally {
    busy.value = false;
  }
}

async function onPublish() {
  const s = style.value;
  const l = layer.value;
  if (!s) return message.warning("请先选择样式");
  if (!l) return message.warning("请先选择图层");
  if (requiresProductionConfirm()) {
    dialog.warning({
      title: "生产环境发布二次确认",
      content: `将向生产环境图层 ${l.workspace}:${l.name} 发布样式 ${s.name}，是否继续？`,
      positiveText: "确认发布",
      negativeText: "取消",
      onPositiveClick: () => {
        void runPublish();
      },
    });
    return;
  }
  await runPublish();
}
</script>

<template>
  <div class="studio-page">
  <div class="studio-grid">
    <Panel title="图层信息" cls="left-info">
      <div class="info-list">
        <template v-for="(k, i) in infoKv" :key="i">
          <span>{{ k[0] }}</span><b>{{ k[1] }}</b>
        </template>
        <span>当前样式</span>
        <b class="blue">{{ layer?.defaultStyle ?? "—" }} ↗</b>
      </div>
      <div class="subhead">样式版本 <a @click="createStyleVersion">+ 新建版本</a></div>
      <div class="version-list">
        <div
          v-for="(v, i) in versions"
          :key="i"
          class="version"
          :class="{ active: i === activeVersion }"
          @click="activeVersion = i"
        >
          <b>{{ v.name }}</b>
          <span>{{ v.time }}　管理员</span>
          <em>⋮</em>
        </div>
      </div>
      <div class="subhead">字段信息 <a @click="refreshLayerFields">刷新</a></div>
      <NDataTable
        class="field-table"
        :columns="fieldColumns"
        :data="fieldData"
        size="small"
        :bordered="false"
      />
      <div class="panel-foot">共 {{ layer?.fields?.length ?? 0 }} 个字段 <a @click="viewAllFields">查看全部</a></div>
    </Panel>

    <Panel cls="map-panel">
      <template #title><span>地图预览</span><small>数据预览</small></template>
      <MapPreview
        :layer="previewLayer"
        :style="previewStyle"
        :bbox="previewBBox"
      />
    </Panel>

    <Panel title="AI 智能助手" cls="assistant-panel">
      <template #extra>
        <a class="link-btn" @click="assistantCollapsed = !assistantCollapsed">{{ assistantCollapsed ? "展开" : "收起" }}</a>
      </template>
      <div v-if="!assistantCollapsed" class="assistant-body">
        <label class="assist-label">自然语言描述您的配图需求</label>
        <textarea class="prompt-box" v-model="promptText" maxlength="200" rows="3" />
        <div class="counter">{{ promptText.length }}/200</div>

        <label class="assist-label">快捷风格方案</label>
        <div class="tag-row">
          <button
            v-for="(t, i) in quickStyles"
            :key="i"
            :class="{ active: i === activeStyleIdx }"
            @click="applyQuickStyle(i)"
          >{{ t.name }}</button>
        </div>

        <label class="assist-label">AI 生成的配图规则</label>
        <div class="rule-list" v-if="rules.length">
          <div v-for="(r, i) in rules" :key="i">
            <i class="bullet" :class="r.bullet" />
            <b>{{ r.title }}</b>
            <span :class="r.tagClass">{{ r.tag }}</span>
            <p>{{ r.desc }}</p>
          </div>
        </div>
        <p v-else class="rule-empty">当前样式暂无结构化规则，运行「AI 生成」或选择含规则的样式后展示。</p>

        <label class="assist-label">生成的 SLD 预览 <a @click="formatPreviewSld">格式化</a> <a @click="copyPreviewSld">复制</a></label>
        <CodeEditor class="sld-preview-editor" :model-value="sldCode" language="xml" height="100%" readonly />

        <div class="legend-strip" v-if="legendItems.length">
          <template v-for="(g, i) in legendItems" :key="i">
            <i class="bullet" :class="g.color ? '' : 'mid'" :style="g.color ? { background: g.color } : undefined" />{{ g.label }}（{{ g.size }}px）
          </template>
        </div>

        <label class="assist-label">发布设置</label>
        <div class="publish-mode">
          <label
            v-for="(m, i) in publishModes"
            :key="i"
            :class="{ active: i === activeMode }"
          >
            <input type="radio" name="pubmode" :checked="i === activeMode" @change="activeMode = i" />
            <b>{{ m.label }}</b>
            <em v-if="m.tag">{{ m.tag }}</em>
          </label>
        </div>
      </div>

      <div v-if="!assistantCollapsed" class="assist-actions">
        <NButton size="small" :disabled="busy" @click="onAnalyze">分析图层</NButton>
        <NButton size="small" :disabled="busy" @click="onGenerate">生成样式</NButton>
        <NButton size="small" :disabled="busy" @click="onPreview">预览</NButton>
        <NButton size="small" type="primary" :loading="busy" :disabled="busy" @click="onPublish">发布</NButton>
      </div>
    </Panel>
  </div>

  <section class="log-panel studio-log-panel">
    <div class="panel-title">
      <h2>运行日志</h2>
      <span class="log-actions"><a @click="logs = []">清空日志</a><a @click="exportLogs">导出日志</a></span>
    </div>
    <div class="log-grid">
      <NCard v-if="!logs.length" class="log-card" :bordered="false" content-style="padding:14px" style="grid-column: 1 / -1; opacity: .6">
        <b>暂无日志</b><span>—</span><p>点击下方"分析图层 / 生成样式 / 预览 / 发布"按钮触发操作</p>
      </NCard>
      <NCard v-for="(l, i) in logs" :key="i" class="log-card" :bordered="false" content-style="padding:14px">
        <b>{{ l.ok ? "✓" : "ℹ" }} {{ l.title }}</b>
        <span>{{ l.time }}</span>
        <p>{{ l.desc }}</p>
      </NCard>
    </div>
  </section>
  </div>
</template>

<style scoped lang="scss">
.studio-page {
  display: grid;
  grid-template-rows: minmax(0, 1fr) 132px;
  gap: 8px;
  height: calc(100vh - var(--topbar-h) - var(--statusbar-h) - 2 * var(--content-pad));
  min-height: 0;
  overflow: hidden;
}

.studio-page .studio-grid {
  height: auto;
  min-height: 0;
}

.studio-page :deep(.left-info),
.studio-page :deep(.map-panel),
.studio-page :deep(.assistant-panel) {
  min-height: 0;
}

.studio-page :deep(.assistant-panel) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.studio-page :deep(.assistant-panel .n-card-content) {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.assistant-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.rule-empty {
  margin: 0 12px;
  padding: 7px 9px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.35;
  border: 1px dashed var(--line);
  border-radius: 6px;
}
.publish-mode {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
  padding: 0 12px;
}
.publish-mode label {
  position: relative;
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 25px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 5px;
  cursor: pointer;
  background: var(--surface-item);
}
.publish-mode label.active {
  border-color: var(--blue);
  background: var(--active);
}
.publish-mode input {
  margin: 0;
  accent-color: var(--blue-2);
}
.publish-mode b {
  flex: 1;
  min-width: 0;
  font-weight: 500;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.publish-mode em {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--cyan);
  background: rgba(34,211,238,.16);
  font-style: normal;
  font-size: 11px;
}

.prompt-box {
  width: calc(100% - 32px);
  min-height: 52px;
  max-height: 56px;
  margin: 3px 16px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface-input);
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  resize: none;
}
.prompt-box:focus {
  outline: none;
  border-color: var(--blue);
}

.assist-actions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: auto;
  padding: 7px 12px 8px;
  border-top: 1px solid var(--line-soft);
  background: var(--studio-soft-bg);
}
.assist-actions :deep(.n-button) {
  width: 100%;
}
.assist-label {
  padding: 6px 12px 4px;
  font-size: 12px;
  line-height: 1.35;
}
.assist-label a,
.link-btn,
.log-actions a {
  cursor: pointer;
  color: var(--blue-2);
  text-decoration: none;
}
.assist-label a:hover,
.link-btn:hover,
.log-actions a:hover {
  text-decoration: underline;
}
.counter {
  margin: 2px 14px 0 0;
  line-height: 1;
}
.tag-row {
  gap: 6px;
  max-height: 54px;
  padding: 0 12px;
  overflow: hidden;
}
.tag-row button {
  height: 24px;
  padding: 0 9px;
  font-size: 12px;
}
.rule-list {
  margin: 0 12px;
  max-height: 58px;
  overflow: hidden;
}
.rule-list div {
  padding: 6px 58px 5px 10px;
}
.rule-list p {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.35;
}
.rule-list span {
  top: 8px;
  right: 9px;
}
.sld-preview-editor {
  flex: 1 1 150px;
  min-height: 120px;
}
.legend-strip {
  margin: 6px 12px 0;
  padding: 6px 9px;
  font-size: 12px;
}
.field-table {
  padding: 0 14px;
}
.field-table :deep(.n-data-table) {
  --n-merged-th-color: transparent;
}
.log-card {
  background: var(--studio-card-bg) !important;
  border: 1px solid var(--studio-card-border) !important;
}
.log-card :deep(.n-card-content) {
  padding: 10px 12px !important;
}
.studio-log-panel {
  min-height: 0;
  margin-top: 0;
}
.studio-log-panel .panel-title {
  min-height: 32px;
  padding: 0 12px;
}
.studio-log-panel .panel-title h2 {
  font-size: 13px;
}
.log-actions {
  display: inline-flex;
  gap: 12px;
  color: var(--muted);
  font-size: 12px;
}
.studio-log-panel .log-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: 6px;
  height: calc(100% - 32px);
  padding: 6px 8px;
  overflow: hidden;
}
.studio-log-panel .log-card {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.studio-log-panel .log-card :deep(.n-card-content) {
  height: 100%;
  padding: 8px 10px !important;
  overflow: hidden;
}
.studio-log-panel .log-card b {
  display: inline-block;
  max-width: calc(100% - 58px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.studio-log-panel .log-card span {
  float: right;
  margin-top: 0;
}
.studio-log-panel .log-card p {
  display: -webkit-box;
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.4;
  white-space: normal;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

@media (max-width: 1400px) {
  .studio-page {
    grid-template-rows: minmax(0, 1fr) 128px;
  }
  .studio-page .studio-grid {
    grid-template-columns: 188px minmax(0, 1fr) 296px;
  }
  .assist-actions {
    gap: 6px;
    padding-inline: 10px;
  }
  .assist-actions :deep(.n-button) {
    padding-inline: 6px;
  }
}

@media (max-width: 1200px) and (min-width: 900px) {
  .studio-page {
    height: calc(100vh - var(--topbar-h) - var(--statusbar-h) - 2 * var(--content-pad));
    overflow: hidden;
  }
  .studio-page .studio-grid {
    grid-template-columns: 176px minmax(0, 1fr) 270px;
    grid-template-rows: none;
  }
  .studio-page .studio-grid > .map-panel {
    grid-column: auto;
    min-height: 0;
  }
  .publish-mode b {
    font-size: 11px;
  }
}

@media (max-width: 899px) and (min-width: 720px) {
  .studio-page {
    grid-template-rows: minmax(0, 1fr) 124px;
    height: calc(100vh - var(--topbar-h) - var(--statusbar-h) - 2 * var(--content-pad));
    overflow: hidden;
  }
  .studio-page .studio-grid {
    grid-template-columns: 132px minmax(0, 1fr) 228px;
    grid-template-rows: none;
  }
  .studio-page .studio-grid > .map-panel {
    grid-column: auto;
    min-height: 0;
  }
  .studio-log-panel .log-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 719px) {
  .studio-page {
    height: auto;
    overflow: visible;
  }
}
</style>
