import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import { listAllLayers, setLayerStyles } from "@/services/geoserver-api";
import type { Layer, Workspace } from "@/types";
import { useConnectionsStore } from "./connections";
import { persistRef } from "./persistence";
import { assertCanMutateGeoServer } from "./writeGuard";

export const useLayersStore = defineStore("layers", () => {
  const state = reactive({
    workspaces: [] as Workspace[],
    items: [] as Layer[],
    activeId: "" as string,
    activeWorkspace: "" as string,
  });
  persistRef(state, { key: "layers", pick: ["activeId", "activeWorkspace"] });

  const loading = ref(false);
  const lastError = ref<string | null>(null);
  const lastSyncAt = ref<number | null>(null);

  const activeLayer = computed<Layer | undefined>(() =>
    state.items.find((l) => l.id === state.activeId),
  );

  const byWorkspace = computed(() => {
    const map = new Map<string, Layer[]>();
    for (const ws of state.workspaces) map.set(ws.name, []);
    for (const l of state.items) {
      if (!map.has(l.workspace)) map.set(l.workspace, []);
      map.get(l.workspace)!.push(l);
    }
    return map;
  });

  function select(id: string) {
    state.activeId = id;
    const layer = state.items.find((l) => l.id === id);
    if (layer) state.activeWorkspace = layer.workspace;
  }

  function selectWorkspace(name: string) {
    state.activeWorkspace = name;
  }

  function pickPreviewLayer(layers: Layer[]) {
    return (
      layers.find((l) => l.id === "topp:states") ??
      layers.find((l) => l.geom === "Polygon") ??
      layers[0]
    );
  }

  /**
   * 从当前 GeoServer 连接刷新工作空间 + 图层列表。
   * 覆盖 state.workspaces / state.items，但保留 activeId（若仍存在）。
   */
  async function refresh() {
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      const { workspaces, layers } = await listAllLayers(cred);
      state.workspaces = workspaces;
      state.items = layers;
      lastSyncAt.value = Date.now();
      // 校正 activeId：若新列表里没了，优先回退到最容易看见的预览图层
      if (!layers.some((l) => l.id === state.activeId)) {
        const fallback = pickPreviewLayer(layers);
        state.activeId = fallback?.id ?? "";
        state.activeWorkspace = fallback?.workspace ?? "";
      }
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  /**
   * 把图层的默认样式（或备用样式列表）绑定到指定 style。
  * - layerId 形如 `ws:name` 或仅 `name`（兼容旧本地记录）
   * - styleWorkspace 若 style 在某 workspace 下则传该 ws；全局 style 传 undefined
   * - kind = "default" 修改默认样式；"alt" 追加到备用列表
   * 成功后本地 state.items 也同步更新，便于 UI 立即反映。
   */
  async function bindStyle(
    layerId: string,
    styleName: string,
    kind: "default" | "alt" = "default",
    styleWorkspace?: string,
  ) {
    const layer = state.items.find((l) => l.id === layerId);
    if (!layer) throw new Error(`图层 ${layerId} 未找到`);
    assertCanMutateGeoServer("修改图层样式绑定");
    const conn = useConnectionsStore();
    const cred = await conn.buildCredential();

    if (kind === "default") {
      await setLayerStyles(cred, layer.workspace, layer.name, {
        name: styleName,
        workspace: styleWorkspace,
      });
      layer.defaultStyle = styleWorkspace
        ? `${styleWorkspace}:${styleName}`
        : styleName;
    } else {
      const altSet = new Set(layer.altStyles ?? []);
      const fq = styleWorkspace ? `${styleWorkspace}:${styleName}` : styleName;
      altSet.add(fq);
      const altList = [...altSet].map((s) => {
        const [ws, n] = s.includes(":") ? s.split(":") : [undefined, s];
        return { name: n!, workspace: ws };
      });
      await setLayerStyles(
        cred,
        layer.workspace,
        layer.name,
        { name: layer.defaultStyle ?? styleName, workspace: undefined },
        altList,
      );
      layer.altStyles = [...altSet];
    }
  }

  return {
    state,
    loading,
    lastError,
    lastSyncAt,
    activeLayer,
    byWorkspace,
    select,
    selectWorkspace,
    refresh,
    bindStyle,
  };
});
