import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import {
  deleteIconResource,
  iconCategoryId,
  iconResourcePath,
  listIconResources,
  listWorkspaces,
  renameIconResource,
  workspaceFromIconCategory,
  type IconResourceSummary,
} from "@/services/geoserver-api";
import type { IconAsset, IconCategory } from "@/types";
import { useConnectionsStore } from "./connections";
import { persistRef } from "./persistence";
import { assertCanMutateGeoServer } from "./writeGuard";

const defaultCategories: IconCategory[] = [
  { id: "global", name: "全局 styles/icons", count: 0 },
];

function iconId(workspace: string | undefined, fileName: string): string {
  return `${iconCategoryId(workspace)}__${fileName}`;
}

function iconName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

function categoryName(workspace?: string): string {
  return workspace ? `${workspace} / styles/icons` : "全局 styles/icons";
}

function assetFromResource(r: IconResourceSummary): IconAsset {
  return {
    id: iconId(r.workspace, r.name),
    name: iconName(r.name),
    file: r.name,
    category: iconCategoryId(r.workspace),
    status: "online",
    size: "—",
    workspace: r.workspace,
    resourcePath: r.path,
  };
}

export const useIconsStore = defineStore("icons", () => {
  const state = reactive({
    categories: [...defaultCategories] as IconCategory[],
    items: [] as IconAsset[],
    activeCategory: "global" as string,
    activeIcon: "" as string,
  });
  persistRef(state, { key: "icons", pick: ["activeCategory", "activeIcon"] });
  normalizeState();

  const loading = ref(false);
  const lastError = ref<string | null>(null);
  const lastSyncAt = ref<number | null>(null);

  const filtered = computed(() =>
    state.items.filter((i) => i.category === state.activeCategory),
  );

  const activeAsset = computed<IconAsset | undefined>(() =>
    state.items.find((i) => i.id === state.activeIcon),
  );

  function selectCategory(id: string) {
    state.activeCategory = id;
  }

  function selectIcon(id: string) {
    state.activeIcon = id;
  }

  function refreshCategoryCounts() {
    for (const c of state.categories) {
      c.count = state.items.filter((i) => i.category === c.id).length;
    }
  }

  function normalizeState() {
    if (!state.categories.length) {
      state.categories = [...defaultCategories];
    }
    if (state.activeCategory === "uncategorized") {
      state.activeCategory = "global";
    }
    if (!state.categories.some((c) => c.id === state.activeCategory)) {
      state.activeCategory = state.categories[0]?.id ?? "global";
    }
    if (!state.items.some((i) => i.id === state.activeIcon)) {
      state.activeIcon = state.items.find((i) => i.category === state.activeCategory)?.id ?? "";
    }
    refreshCategoryCounts();
  }

  function addIcon(asset: IconAsset) {
    if (!state.categories.some((c) => c.id === asset.category)) {
      state.categories.push({ id: asset.category, name: categoryName(asset.workspace), count: 0 });
    }
    const normalized = {
      ...asset,
      id: iconId(asset.workspace, asset.file),
      name: iconName(asset.file),
      category: iconCategoryId(asset.workspace),
      resourcePath: asset.resourcePath ?? iconResourcePath(asset.workspace, asset.file),
    };
    state.items = [normalized, ...state.items.filter((i) => i.id !== normalized.id)];
    state.activeCategory = normalized.category;
    state.activeIcon = normalized.id;
    refreshCategoryCounts();
  }

  async function refresh() {
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      const workspaceNames = new Set<string>();
      const preferredWorkspace = conn.currentConnection?.defaultWorkspace;
      if (preferredWorkspace) workspaceNames.add(preferredWorkspace);
      try {
        for (const ws of await listWorkspaces(cred)) {
          workspaceNames.add(ws.name);
        }
      } catch (e) {
        console.warn("[icons] list workspaces failed, fallback to default workspace", e);
      }
      const scopes: (string | undefined)[] = [undefined, ...workspaceNames];
      const resources = (await Promise.all(scopes.map((ws) => listIconResources(cred, ws)))).flat();
      state.categories = scopes.map((ws) => ({ id: iconCategoryId(ws), name: categoryName(ws), count: 0 }));
      state.items = resources.map(assetFromResource);
      lastSyncAt.value = Date.now();
      normalizeState();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  async function deleteIcon(id: string) {
    const asset = state.items.find((i) => i.id === id);
    if (!asset) throw new Error(`图标 ${id} 不存在`);
    assertCanMutateGeoServer("删除图标资源");
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      await deleteIconResource(cred, asset.workspace, asset.file);
      state.items = state.items.filter((i) => i.id !== id);
      normalizeState();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  async function renameIcon(id: string, newFileName: string) {
    const asset = state.items.find((i) => i.id === id);
    if (!asset) throw new Error(`图标 ${id} 不存在`);
    const next = newFileName.trim();
    if (!next || next === asset.file) return;
    assertCanMutateGeoServer("重命名图标资源");
    const conn = useConnectionsStore();
    loading.value = true;
    lastError.value = null;
    try {
      const cred = await conn.buildCredential();
      await renameIconResource(cred, asset.workspace, asset.file, next);
      asset.file = next;
      asset.name = iconName(next);
      asset.id = iconId(asset.workspace, next);
      asset.category = iconCategoryId(asset.workspace);
      asset.resourcePath = iconResourcePath(asset.workspace, next);
      state.activeIcon = asset.id;
      normalizeState();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  function workspaceForActiveCategory() {
    return workspaceFromIconCategory(state.activeCategory);
  }

  return {
    state,
    loading,
    lastError,
    lastSyncAt,
    filtered,
    activeAsset,
    selectCategory,
    selectIcon,
    addIcon,
    refresh,
    deleteIcon,
    renameIcon,
    refreshCategoryCounts,
    workspaceForActiveCategory,
  };
});
