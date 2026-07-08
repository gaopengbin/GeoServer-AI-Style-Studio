import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { useConnectionsStore } from "@/stores/connections";
import { useLayersStore } from "@/stores/layers";
import type { EnvKind } from "@/types";

export type ThemeMode = "dark" | "light";

const envLabel: Record<EnvKind, string> = {
  dev: "开发环境",
  test: "测试环境",
  demo: "演示环境",
  prod: "生产环境",
};

/**
 * 全局上下文聚合层：把顶栏 三个选择器（连接/工作空间/图层）
 * 桥接到底层 connections / layers store，单一数据源、避免双写。
 */
export const useAppContext = defineStore("appContext", () => {
  const connections = useConnectionsStore();
  const layers = useLayersStore();

  // 侧栏折叠状态（持久化）
  const SIDEBAR_KEY = "ui.sidebarCollapsed";
  const sidebarCollapsed = ref<boolean>(
    typeof window !== "undefined" && window.localStorage.getItem(SIDEBAR_KEY) === "1",
  );
  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed.value ? "1" : "0");
    }
  }

  // 主题模式（暗色/亮色，持久化 + 同步到 <html> class）
  const THEME_KEY = "ui.theme";
  function readStoredTheme(): ThemeMode {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  }
  function applyThemeClass(mode: ThemeMode) {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("theme-light", mode === "light");
  }
  const theme = ref<ThemeMode>(readStoredTheme());
  applyThemeClass(theme.value);
  const isLight = computed(() => theme.value === "light");
  function setTheme(mode: ThemeMode) {
    theme.value = mode;
    applyThemeClass(mode);
    if (typeof window !== "undefined") window.localStorage.setItem(THEME_KEY, mode);
  }
  function toggleTheme() {
    setTheme(theme.value === "dark" ? "light" : "dark");
  }

  const currentConnection = computed(() => connections.activeConnection);
  const currentEnv = computed<EnvKind | undefined>(() => currentConnection.value?.env);
  const currentEnvLabel = computed(() =>
    currentEnv.value ? envLabel[currentEnv.value] : "未选择",
  );
  const currentWorkspace = computed(() => layers.activeLayer?.workspace ?? "");
  const currentLayer = computed(() => layers.activeLayer?.name ?? "");

  function selectConnection(id: string) {
    connections.select(id);
  }

  /** 切环境时，自动跳到该环境下第一个连接 */
  function selectEnv(env: EnvKind) {
    const c = connections.state.items.find((it) => it.env === env);
    if (c) connections.select(c.id);
  }

  /** 切工作空间时，自动选该 workspace 下第一个图层 */
  function selectWorkspace(ws: string) {
    const first = layers.state.items.find((it) => it.workspace === ws);
    if (first) layers.select(first.id);
  }

  function selectLayer(id: string) {
    layers.select(id);
  }

  return {
    currentConnection,
    currentEnv,
    currentEnvLabel,
    currentWorkspace,
    currentLayer,
    sidebarCollapsed,
    toggleSidebar,
    theme,
    isLight,
    setTheme,
    toggleTheme,
    selectConnection,
    selectEnv,
    selectWorkspace,
    selectLayer,
  };
});
