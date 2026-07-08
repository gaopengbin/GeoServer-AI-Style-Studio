<script setup lang="ts">
import * as monaco from "monaco-editor";
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";

import { useAppContext } from "@/stores/appContext";
import { setupMonacoEnvironment, monacoDarkTheme, monacoLightTheme } from "./monaco-setup";

interface Props {
  modelValue: string;
  language?: string;
  readonly?: boolean;
  height?: string;
  minimap?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  language: "xml",
  readonly: false,
  height: "320px",
  minimap: false,
});

const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const container = ref<HTMLDivElement>();
const editor = shallowRef<monaco.editor.IStandaloneCodeEditor>();
const ctx = useAppContext();

onMounted(() => {
  if (!container.value) return;
  setupMonacoEnvironment();
  monaco.editor.defineTheme("gisai-dark", monacoDarkTheme);
  monaco.editor.defineTheme("gisai-light", monacoLightTheme);
  editor.value = monaco.editor.create(container.value, {
    value: props.modelValue,
    language: props.language,
    theme: ctx.isLight ? "gisai-light" : "gisai-dark",
    readOnly: props.readonly,
    automaticLayout: true,
    minimap: { enabled: props.minimap },
    fontSize: 13,
    lineNumbers: "on",
    scrollBeyondLastLine: false,
    tabSize: 2,
    fontFamily: 'Consolas,"Fira Code",Menlo,monospace',
  });
  editor.value.onDidChangeModelContent(() => {
    const value = editor.value!.getValue();
    if (value !== props.modelValue) emit("update:modelValue", value);
  });
});

onBeforeUnmount(() => {
  editor.value?.dispose();
});

watch(
  () => props.modelValue,
  (v) => {
    if (editor.value && editor.value.getValue() !== v) {
      editor.value.setValue(v);
    }
  },
);

watch(
  () => props.readonly,
  (ro) => editor.value?.updateOptions({ readOnly: ro }),
);

watch(
  () => props.language,
  (lang) => {
    const model = editor.value?.getModel();
    if (model) monaco.editor.setModelLanguage(model, lang);
  },
);

watch(
  () => ctx.isLight,
  (light) => {
    monaco.editor.setTheme(light ? "gisai-light" : "gisai-dark");
  },
);
</script>

<template>
  <div
    ref="container"
    class="monaco-host"
    :style="{ height }"
  />
</template>

<style lang="scss" scoped>
.monaco-host {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
}
</style>
