import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import {
  importPublishAuditRecords,
  listPublishAuditRecords,
  savePublishAuditRecord,
} from "@/services/publish-audit";
import { isTauri } from "@/services/tauri";
import type { EnvKind, PublishRecord, PublishStatus } from "@/types";
import { useConnectionsStore } from "./connections";
import { useLayersStore } from "./layers";
import { persistRef } from "./persistence";

/** 生成简单的发布记录 ID。 */
function genId(): string {
  return `pub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function nowText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function loadLegacyRecords(): PublishRecord[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem("gisai:publish");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items?: PublishRecord[] };
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch (e) {
    console.warn("[publish] load legacy records failed", e);
    return [];
  }
}

function sortRecords(records: PublishRecord[]): PublishRecord[] {
  return records.slice().sort((a, b) => (b.time || "").localeCompare(a.time || ""));
}

function uniqueRecords(records: PublishRecord[]): PublishRecord[] {
  const seen = new Set<string>();
  const out: PublishRecord[] = [];
  for (const r of sortRecords(records)) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

export const usePublishStore = defineStore("publish", () => {
  const legacyRecords = loadLegacyRecords();
  const state = reactive({
    items: legacyRecords as PublishRecord[],
    activeId: "",
  });
  persistRef(state, { key: "publish", pick: ["activeId"] });
  normalizePersistedRecords();

  const loading = ref(false);
  const lastError = ref<string | null>(null);
  const lastSyncAt = ref<number | null>(null);

  function normalizePersistedRecords() {
    const legacyExampleIds = new Set(["pub-001", "pub-002", "pub-003", "pub-004", "pub-005", "pub-006"]);
    state.items = state.items.filter((r) => !legacyExampleIds.has(r.id));
    if (!state.items.some((r) => r.id === state.activeId)) {
      state.activeId = state.items[0]?.id ?? "";
    }
  }

  const activeRecord = computed<PublishRecord | undefined>(() =>
    state.items.find((r) => r.id === state.activeId),
  );

  function select(id: string) {
    state.activeId = id;
  }

  function append(record: PublishRecord) {
    state.items = uniqueRecords([record, ...state.items]);
    state.activeId = record.id;
  }

  async function persistRecord(record: PublishRecord) {
    if (!isTauri) return;
    try {
      await savePublishAuditRecord(record);
      lastSyncAt.value = Date.now();
      lastError.value = null;
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      console.warn("[publish] save audit record failed", e);
    }
  }

  async function refresh() {
    if (loading.value) return;
    loading.value = true;
    lastError.value = null;
    try {
      if (!isTauri) {
        state.items = uniqueRecords(state.items);
        normalizePersistedRecords();
        return;
      }
      if (legacyRecords.length > 0) {
        await importPublishAuditRecords(uniqueRecords(legacyRecords));
      }
      state.items = uniqueRecords(await listPublishAuditRecords(2000));
      normalizePersistedRecords();
      lastSyncAt.value = Date.now();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  /**
   * 写入一条发布记录。常见调用方：样式 PUT 成功后、图层绑定成功后、回滚后。
   * 缺失字段会用上下文自动补全（操作人 = 当前连接用户名；env = 当前连接环境；time = 现在）。
   */
  function record(input: {
    layer: string;
    action: string;
    oldStyle: string;
    newStyle: string;
    status?: PublishStatus;
    operator?: string;
    env?: EnvKind;
    time?: string;
  }) {
    const conn = useConnectionsStore();
    const c = conn.currentConnection ?? conn.activeConnection;
    const rec: PublishRecord = {
      id: genId(),
      time: input.time ?? nowText(),
      layer: input.layer,
      action: input.action,
      oldStyle: input.oldStyle,
      newStyle: input.newStyle,
      operator: input.operator ?? c?.username ?? "anonymous",
      env: input.env ?? c?.env ?? "dev",
      status: input.status ?? "success",
    };
    append(rec);
    void persistRecord(rec);
    return rec;
  }

  /**
   * 回滚：把记录所指图层的默认样式恢复为 record.oldStyle，并写一条新的回滚记录。
   * 通过 layers store 的 bindStyle 调 GeoServer REST。
   */
  async function rollback(recordId: string) {
    const r = state.items.find((it) => it.id === recordId);
    if (!r) throw new Error(`发布记录 ${recordId} 不存在`);
    if (!r.oldStyle || r.oldStyle === "—") {
      throw new Error("该记录无可回滚的旧样式");
    }
    const layers = useLayersStore();
    const layer = layers.state.items.find(
      (l) => `${l.workspace}:${l.name}` === r.layer || l.id === r.layer,
    );
    if (!layer) throw new Error(`本地未加载图层 ${r.layer}`);
    const [maybeWs, maybeName] = r.oldStyle.includes(":")
      ? r.oldStyle.split(":")
      : [undefined, r.oldStyle];
    await layers.bindStyle(layer.id, maybeName!, "default", maybeWs);
    return record({
      layer: r.layer,
      action: "回滚默认样式",
      oldStyle: r.newStyle,
      newStyle: r.oldStyle,
    });
  }

  void refresh().catch((e) => console.warn("[publish] initial audit refresh failed", e));

  return {
    state,
    loading,
    lastError,
    lastSyncAt,
    activeRecord,
    select,
    append,
    refresh,
    record,
    rollback,
  };
});
