import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import {
  createStyle as apiCreateStyle,
  deleteStyle as apiDeleteStyle,
  getStyleBody,
  listStyles,
  putStyleBody,
} from "@/services/geoserver-api";
import type { StyleAsset } from "@/types";
import { useConnectionsStore } from "./connections";
import { persistRef } from "./persistence";
import { usePublishStore } from "./publish";
import { assertCanMutateGeoServer } from "./writeGuard";

export const useStylesStore = defineStore("styles", () => {
  const state = reactive({
    items: [] as StyleAsset[],
    activeId: "",
  });
  persistRef(state, { key: "styles", pick: ["activeId"] });

  const loading = ref(false);
  const lastError = ref<string | null>(null);
  const lastSyncAt = ref<number | null>(null);

  const activeStyle = computed<StyleAsset | undefined>(() =>
    state.items.find((s) => s.id === state.activeId),
  );

  function select(id: string) {
    state.activeId = id;
  }

  /**
   * 从远端刷新 style 列表。
   * - 不带 ws：拉全局 styles（/rest/styles.json）
   * - 带 ws：仅拉该 workspace 的 styles
   * 注意：只拿到名字 + workspace，body/rules 不在此处加载（通过 ensureActiveBody 懒加载）。
   */
  async function refresh(ws?: string) {
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      const list = await listStyles(cred, ws);
      state.items = list.map<StyleAsset>((s) => ({
        id: s.workspace ? `${s.workspace}:${s.name}` : s.name,
        name: s.name,
        type: "SLD",
        geom: "Point",
        source: "Import",
        workspace: s.workspace || "(global)",
        version: "v1.0.0",
        updatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
        validated: false,
      }));
      lastSyncAt.value = Date.now();
      if (!state.items.some((s) => s.id === state.activeId)) {
        state.activeId = state.items[0]?.id ?? "";
      }
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  /** 若当前选中样式无 code，则从远端拉 SLD 写入。 */
  async function ensureActiveBody() {
    const s = activeStyle.value;
    if (!s || s.code) return;
    const conn = useConnectionsStore();
    const cred = await conn.buildCredential();
    const ws = s.workspace === "(global)" ? undefined : s.workspace;
    s.code = await getStyleBody(cred, ws, s.name);
    s.validated = true;
  }

  /** 把当前选中样式的 code 推回 GeoServer（PUT），不写发布记录；用于预览前同步草稿。 */
  async function saveActiveBody() {
    const s = activeStyle.value;
    if (!s || !s.code) throw new Error("当前样式无内容");
    assertCanMutateGeoServer("保存样式内容");
    const conn = useConnectionsStore();
    const cred = await conn.buildCredential();
    const ws = s.workspace === "(global)" ? undefined : s.workspace;
    await putStyleBody(cred, ws, s.name, s.code);
    s.updatedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
    s.validated = true;
  }

  /** 把当前选中样式的 code 推回 GeoServer（PUT），并写一条发布记录。 */
  async function publishActive(opts?: { layer?: string; action?: string }) {
    const s = activeStyle.value;
    if (!s || !s.code) throw new Error("当前样式无内容");
    const ws = s.workspace === "(global)" ? undefined : s.workspace;
    const oldUpdatedAt = s.updatedAt;
    await saveActiveBody();

    // 写发布记录（推回样式内容 = 升级当前样式版本）
    const publish = usePublishStore();
    const fq = ws ? `${ws}:${s.name}` : s.name;
    publish.record({
      layer: opts?.layer ?? s.boundLayer ?? fq,
      action: opts?.action ?? "更新样式内容",
      oldStyle: `${fq}@${oldUpdatedAt}`,
      newStyle: `${fq}@${s.updatedAt}`,
    });
  }

  /** 在远端创建一个新样式占位（可选附带初始 SLD），并加入本地列表。 */
  async function createStyle(name: string, ws?: string, initialSld?: string) {
    assertCanMutateGeoServer("创建样式");
    const conn = useConnectionsStore();
    const cred = await conn.buildCredential();
    await apiCreateStyle(cred, ws, name, initialSld);
    const asset: StyleAsset = {
      id: ws ? `${ws}:${name}` : name,
      name,
      type: "SLD",
      geom: "Point",
      source: "Human",
      workspace: ws ?? "(global)",
      version: "v1.0.0",
      updatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      validated: false,
      code: initialSld,
    };
    state.items.unshift(asset);
    state.activeId = asset.id;
    return asset;
  }

  /** 删除远端样式 + 本地列表。 */
  async function deleteStyle(id: string) {
    const s = state.items.find((it) => it.id === id);
    if (!s) return;
    assertCanMutateGeoServer("删除样式");
    const conn = useConnectionsStore();
    const cred = await conn.buildCredential();
    const ws = s.workspace === "(global)" ? undefined : s.workspace;
    await apiDeleteStyle(cred, ws, s.name);
    state.items = state.items.filter((it) => it.id !== id);
    if (state.activeId === id) state.activeId = state.items[0]?.id ?? "";
  }

  return {
    state,
    loading,
    lastError,
    lastSyncAt,
    activeStyle,
    select,
    refresh,
    ensureActiveBody,
    saveActiveBody,
    publishActive,
    createStyle,
    deleteStyle,
  };
});
