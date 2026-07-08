<script setup lang="ts">
import { NButton, NCard, NDataTable, NInput, NInputNumber, NList, NListItem, NSelect, NSwitch, useMessage } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import { computed, h, ref } from "vue";

import Panel from "@/components/ui/Panel.vue";
import * as ai from "@/services/ai";
import { useSettingsStore } from "@/stores/settings";
import type { RoleDef } from "@/types";

const store = useSettingsStore();
const message = useMessage();

const activeRole = ref(store.state.roles.length - 1);

const roleData = computed(() => store.state.roles);
const cell = (on: boolean) => h("span", { class: on ? "cell-yes" : "cell-no" }, on ? "✓" : "—");
const roleColumns: DataTableColumns<RoleDef> = [
  { title: "角色", key: "name", render: (r) => h("b", r.name) },
  { title: "查看图层/样式", key: "view", render: (r) => cell(r.view) },
  { title: "生成样式", key: "gen", render: (r) => cell(r.gen) },
  { title: "发布测试", key: "test", render: (r) => cell(r.test) },
  { title: "发布生产", key: "prod", render: (r) => cell(r.prod) },
  { title: "回滚", key: "rollback", render: (r) => cell(r.rollback) },
  { title: "成员", key: "members" },
];
function roleRowProps(_row: RoleDef, index: number) {
  return {
    class: index === activeRole.value ? "selected-row" : "",
    style: "cursor:pointer",
    onClick: () => {
      activeRole.value = index;
    },
  };
}

function addRole() {
  const name = `自定义角色 ${store.state.roles.length + 1}`;
  store.addRole(name);
  activeRole.value = store.state.roles.length - 1;
  message.success(`已新建角色：${name}`);
}

const scenes = computed(() => store.state.scenes);

function addScene() {
  const title = `自定义场景 ${store.state.scenes.length + 1}`;
  store.addScene({ title, geom: "Point", desc: "新建的业务场景模板，可在此基础上配置规则。" });
  message.success(`已新建场景模板：${title}`);
}

function previewScene(index: number) {
  const s = store.state.scenes[index];
  if (!s) return;
  pushSysLog(`场景预览 · ${s.title} · ${s.geom} · 关联样式 ${s.count} 个`);
  message.info(`${s.title}：${s.desc}`);
}

function editScene(index: number) {
  const s = store.state.scenes[index];
  if (!s) return;
  const title = window.prompt("场景名称", s.title);
  if (!title) return;
  const desc = window.prompt("场景描述", s.desc);
  if (desc === null) return;
  s.title = title;
  s.desc = desc;
  pushSysLog(`场景模板已编辑 · ${s.title}`);
  message.success(`已更新场景模板：${s.title}`);
}

const aiVendorOptions = ["OpenAI Compatible", "OpenAI", "齐调1.5", "文心一言", "DeepSeek", "本地 Ollama"];
const outputOptions = ["StyleModel JSON", "SLD XML", "Mapbox Style"];
const toOpts = (arr: string[]) => arr.map((v) => ({ label: v, value: v }));
const aiVendorSelectOptions = toOpts(aiVendorOptions);
const outputSelectOptions = toOpts(outputOptions);
const logLevelOptions = toOpts(["Debug", "Info", "Warn", "Error"]);

const sysLogs = ref<string[]>([
  `${new Date().toTimeString().slice(0, 8)} 设置面板已加载`,
]);
function pushSysLog(text: string) {
  sysLogs.value.unshift(`${new Date().toTimeString().slice(0, 8)} ${text}`);
  if (sysLogs.value.length > 30) sysLogs.value.length = 30;
}

const apiKeyDraft = ref("");
const apiKeyMsg = ref("");
const testing = ref(false);

async function saveApiKey() {
  if (!apiKeyDraft.value) {
    apiKeyMsg.value = "请输入 API Key";
    return;
  }
  try {
    await store.saveApiKey(apiKeyDraft.value);
    apiKeyMsg.value = "API Key 已保存到本地凭据库";
    apiKeyDraft.value = "";
    pushSysLog(`API Key 已保存 (vendor=${store.state.ai.vendor})`);
  } catch (e) {
    apiKeyMsg.value = `保存失败：${e instanceof Error ? e.message : String(e)}`;
  }
}

async function deleteApiKey() {
  try {
    await store.deleteApiKey();
    apiKeyMsg.value = "API Key 已删除";
    pushSysLog(`API Key 已删除 (vendor=${store.state.ai.vendor})`);
  } catch (e) {
    apiKeyMsg.value = `删除失败：${e instanceof Error ? e.message : String(e)}`;
  }
}

async function testModel() {
  testing.value = true;
  try {
    const r = await ai.testConnection();
    pushSysLog(`AI 连通性测试: ${r.ok ? "成功" : "失败"} · ${r.message}`);
    if (r.ok) message.success(r.message);
    else message.error(r.message);
  } finally {
    testing.value = false;
  }
}

function saveModelConfig() {
  pushSysLog(
    `AI 模型配置已保存 · vendor=${store.state.ai.vendor} · model=${store.state.ai.model} · url=${store.state.ai.apiUrl}`,
  );
  message.success("配置已保存（本地持久化）");
}
</script>

<template>
  <div class="settings-grid">
    <Panel title="AI 模型配置" class="span-rows">
      <div class="form-grid editable">
        <label>
          <span>模型供应商</span>
          <NSelect v-model:value="store.state.ai.vendor" :options="aiVendorSelectOptions" size="small" />
        </label>
        <label>
          <span>模型名称</span>
          <NInput v-model:value="store.state.ai.model" size="small" placeholder="例如 gpt-4o-mini / deepseek-chat / qwen2.5" />
        </label>
        <label class="full">
          <span>API 地址</span>
          <NInput v-model:value="store.state.ai.apiUrl" size="small" placeholder="例如 https://api.openai.com/v1" />
        </label>
        <label>
          <span>API Key</span>
          <b>{{ store.state.ai.apiKeySaved ? "sk-••••••••••••••••" : "(未保存)" }}</b>
        </label>
        <label>
          <span>输出格式</span>
          <NSelect v-model:value="store.state.ai.output" :options="outputSelectOptions" size="small" />
        </label>
        <label>
          <span>温度参数</span>
          <NInputNumber v-model:value="store.state.ai.temperature" :min="0" :max="2" :step="0.1" size="small" />
        </label>
      </div>
      <div class="api-key-row">
        <NInput v-model:value="apiKeyDraft" type="password" show-password-on="click" size="small" placeholder="输入新的 API Key…" />
        <NButton size="small" type="primary" @click="saveApiKey">保存 Key</NButton>
        <NButton v-if="store.state.ai.apiKeySaved" size="small" @click="deleteApiKey">删除 Key</NButton>
      </div>
      <p v-if="apiKeyMsg" class="api-key-msg">{{ apiKeyMsg }}</p>
      <div class="button-row">
        <NButton size="small" :loading="testing" :disabled="testing" @click="testModel">测试模型</NButton>
        <NButton size="small" type="primary" @click="saveModelConfig">保存模型配置</NButton>
      </div>
    </Panel>

    <Panel title="发布安全策略">
      <NList class="switch-list" :show-divider="false">
        <NListItem v-for="p in store.state.policies" :key="p.key">
          <div class="switch-row">
            <span>{{ p.label }}</span>
            <NSwitch :value="p.on" @update:value="store.togglePolicy(p.key)">
              <template #checked>开启</template>
              <template #unchecked>关闭</template>
            </NSwitch>
          </div>
        </NListItem>
      </NList>
    </Panel>

    <Panel title="界面与代理">
      <div class="form-grid editable">
        <label>
          <span>主题模式</span>
          <NInput v-model:value="store.state.ui.theme" size="small" />
        </label>
        <label>
          <span>地图底图</span>
          <NInput v-model:value="store.state.ui.baseMap" size="small" />
        </label>
        <label>
          <span>语言</span>
          <NInput v-model:value="store.state.ui.locale" size="small" />
        </label>
        <label>
          <span>HTTP 代理</span>
          <NInput v-model:value="store.state.ui.proxy" size="small" placeholder="http://127.0.0.1:7890" />
        </label>
        <label>
          <span>日志级别</span>
          <NSelect v-model:value="store.state.ui.logLevel" :options="logLevelOptions" size="small" />
        </label>
        <label>
          <span>自动刷新(秒)</span>
          <NInputNumber v-model:value="store.state.ui.refreshSec" :min="1" :max="600" size="small" />
        </label>
      </div>
    </Panel>

    <Panel class="full">
      <template #title><span class="panel-title-text">角色与权限</span></template>
      <template #extra><a class="link-btn" @click="addRole">+ 新建角色</a></template>
      <NDataTable
        class="role-table"
        :columns="roleColumns"
        :data="roleData"
        :row-props="roleRowProps"
        size="small"
        :bordered="false"
      />
    </Panel>

    <Panel class="full">
      <template #title><span class="panel-title-text">业务场景模板</span></template>
      <template #extra><a class="link-btn" @click="addScene">+ 新建模板</a></template>
      <div class="scene-grid">
        <NCard v-for="(s, i) in scenes" :key="i" size="small" :bordered="true" class="scene-card">
          <b>{{ s.title }}<em class="type" :class="s.geom.toLowerCase()">{{ s.geom }}</em></b>
          <p>{{ s.desc }}</p>
          <span>关联样式 {{ s.count }} 个 · <a @click="previewScene(i)">预览</a> <a @click="editScene(i)">编辑</a></span>
        </NCard>
      </div>
    </Panel>

    <Panel title="运行日志" class="full">
      <NList class="settings-log" :show-divider="false">
        <NListItem v-for="(t, i) in sysLogs" :key="i">{{ t }}</NListItem>
      </NList>
    </Panel>
  </div>
</template>

<style lang="scss" scoped>
.link-btn {
  cursor: pointer;
  color: var(--brand, #2f8cff);
  font-size: 13px;
}
.link-btn:hover {
  text-decoration: underline;
}
.settings-grid {
  display: grid;
  gap: 10px;
  padding: 14px 16px 14px;
  grid-template-columns: 1fr 1fr;
}
.settings-grid > .span-rows {
  grid-row: 1 / 3;
}
.settings-grid > .full {
  grid-column: 1 / 3;
}

.switch-list {
  padding: 16px;
  background: transparent;
}
.switch-list :deep(.n-list-item) { padding: 0; border: none !important; }
.switch-list :deep(.n-list-item__main) { width: 100%; }
.switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 0 10px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
  user-select: none;
}

.settings-log {
  padding: 16px;
  background: transparent;
}
.settings-log :deep(.n-list-item) {
  margin: 0 0 10px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface-item);
  color: var(--text);
  font-family: Consolas, "JetBrains Mono", monospace;
}

.scene-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 14px 16px;
}
.scene-card { background: var(--surface-item) !important; }
.scene-card b {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  font-weight: 600;
}
.scene-card b em {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid var(--line);
  color: var(--cyan);
  background: rgba(34,211,238,.12);
  font-style: normal;
  font-size: 12px;
}
.scene-card p {
  margin: 6px 0;
  color: var(--text);
  font-size: 13px;
}
.scene-card span {
  color: var(--muted);
  font-size: 12px;
}
.scene-card span a {
  cursor: pointer;
  color: var(--brand, #2f8cff);
  text-decoration: none;
}
.scene-card span a:hover {
  text-decoration: underline;
}

.role-table :deep(.cell-yes) {
  color: var(--green);
  font-weight: 600;
}
.role-table :deep(.cell-no) { color: var(--muted); }
.role-table :deep(.selected-row td) {
  background: var(--active) !important;
}

.api-key-row {
  display: flex;
  gap: 8px;
  padding: 0 14px 8px;
}
.api-key-row :deep(.n-input) { flex: 1; }
.api-key-msg {
  margin: 0 14px 8px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface-soft);
  color: var(--text);
  font-size: 12px;
}
.button-row {
  display: flex;
  gap: 8px;
  padding: 0 14px 14px;
}

.form-grid.editable {
  label.full { grid-column: 1 / -1; }
}
</style>
