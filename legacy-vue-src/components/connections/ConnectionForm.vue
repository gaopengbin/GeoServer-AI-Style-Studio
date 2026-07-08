<script setup lang="ts">
import {
  NButton,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NSelect,
  type FormInst,
  type FormRules,
  type SelectOption,
  useMessage,
} from "naive-ui";
import { computed, reactive, ref, watch } from "vue";

import { useConnectionsStore } from "@/stores/connections";
import type { Connection, EnvKind } from "@/types";

interface Props {
  show: boolean;
  mode: "create" | "edit";
  source?: Connection | null;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  "update:show": [v: boolean];
  saved: [conn: Connection];
}>();

const store = useConnectionsStore();
const message = useMessage();

const formRef = ref<FormInst | null>(null);
const submitting = ref(false);

interface FormState {
  id: string;
  name: string;
  baseUrl: string;
  username: string;
  password: string;
  env: EnvKind;
  defaultWorkspace: string;
  timeoutSec: number;
  mode: "rw" | "ro";
}

function emptyForm(): FormState {
  return {
    id: "",
    name: "",
    baseUrl: "http://localhost:8080/geoserver",
    username: "admin",
    password: "",
    env: "dev",
    defaultWorkspace: "",
    timeoutSec: 15,
    mode: "rw",
  };
}

const form = reactive<FormState>(emptyForm());

const title = computed(() => (props.mode === "create" ? "新建 GeoServer 连接" : "编辑连接配置"));

const envOptions: SelectOption[] = [
  { label: "开发 (dev)", value: "dev" },
  { label: "测试 (test)", value: "test" },
  { label: "演示 (demo)", value: "demo" },
  { label: "生产 (prod)", value: "prod" },
];

const modeOptions: SelectOption[] = [
  { label: "读写 (rw)", value: "rw" },
  { label: "只读 (ro)", value: "ro" },
];

const rules: FormRules = {
  name: { required: true, message: "请输入连接名称", trigger: ["blur", "input"] },
  baseUrl: [
    { required: true, message: "请输入 GeoServer 服务地址", trigger: ["blur", "input"] },
    {
      validator: (_r, value: string) => /^https?:\/\/.+/.test(value),
      message: "需要以 http:// 或 https:// 开头",
      trigger: ["blur", "input"],
    },
  ],
  username: { required: true, message: "请输入用户名", trigger: ["blur", "input"] },
  password: {
    validator: (_r, value: string) => {
      if (props.mode === "create" && !value) return new Error("新建连接时密码必填");
      return true;
    },
    trigger: ["blur"],
  },
};

watch(
  () => [props.show, props.mode, props.source] as const,
  ([show, mode, source]) => {
    if (!show) return;
    if (mode === "edit" && source) {
      form.id = source.id;
      form.name = source.name;
      form.baseUrl = source.baseUrl;
      form.username = source.username;
      form.password = "";
      form.env = source.env;
      form.defaultWorkspace = source.defaultWorkspace ?? "";
      form.timeoutSec = source.timeoutSec ?? 15;
      form.mode = source.mode ?? "rw";
    } else {
      Object.assign(form, emptyForm());
    }
  },
  { immediate: true },
);

function close() {
  emit("update:show", false);
}

async function submit() {
  if (!formRef.value) return;
  try {
    await formRef.value.validate();
  } catch {
    return;
  }
  submitting.value = true;
  try {
    const id =
      props.mode === "edit" && form.id
        ? form.id
        : `conn-${form.name.toLowerCase().replace(/\s+/g, "-")}-${Date.now().toString(36)}`;
    const next: Connection = {
      id,
      name: form.name,
      baseUrl: form.baseUrl.replace(/\/$/, ""),
      username: form.username,
      env: form.env,
      status: "unknown",
      defaultWorkspace: form.defaultWorkspace || undefined,
      timeoutSec: form.timeoutSec,
      mode: form.mode,
      hasPassword: !!form.password || !!props.source?.hasPassword,
    };
    store.upsert(next);
    if (form.password) {
      await store.savePassword(id, form.password);
    }
    message.success(props.mode === "create" ? "连接已创建" : "连接已更新");
    emit("saved", next);
    close();
  } catch (e) {
    message.error(`保存失败：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    :title="title"
    style="width: 560px"
    :mask-closable="false"
    @update:show="(v) => emit('update:show', v)"
  >
    <NForm
      ref="formRef"
      :model="form"
      :rules="rules"
      label-placement="left"
      label-width="110"
      require-mark-placement="right-hanging"
    >
      <NFormItem label="连接名称" path="name">
        <NInput v-model:value="form.name" placeholder="例如：本地开发环境" />
      </NFormItem>
      <NFormItem label="服务地址" path="baseUrl">
        <NInput v-model:value="form.baseUrl" placeholder="http://localhost:8080/geoserver" />
      </NFormItem>
      <NFormItem label="用户名" path="username">
        <NInput v-model:value="form.username" />
      </NFormItem>
      <NFormItem label="密码" path="password">
        <NInput
          v-model:value="form.password"
          type="password"
          show-password-on="click"
          :placeholder="mode === 'edit' ? '留空表示不修改' : '请输入 GeoServer 登录密码'"
        />
      </NFormItem>
      <NFormItem label="环境">
        <NSelect v-model:value="form.env" :options="envOptions" />
      </NFormItem>
      <NFormItem label="默认 Workspace">
        <NInput v-model:value="form.defaultWorkspace" placeholder="可选，留空表示不指定" />
      </NFormItem>
      <NFormItem label="请求超时(秒)">
        <NInputNumber v-model:value="form.timeoutSec" :min="3" :max="120" />
      </NFormItem>
      <NFormItem label="连接模式">
        <NSelect v-model:value="form.mode" :options="modeOptions" />
      </NFormItem>
    </NForm>
    <template #footer>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <NButton @click="close">取消</NButton>
        <NButton type="primary" :loading="submitting" @click="submit">
          {{ mode === "create" ? "创建连接" : "保存修改" }}
        </NButton>
      </div>
    </template>
  </NModal>
</template>
