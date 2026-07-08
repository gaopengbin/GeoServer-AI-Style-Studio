import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import { probe as probeRemote, type GeoServerCredential } from "@/services/geoserver";
import * as credential from "@/services/credential";
import type { Connection } from "@/types";
import { persistRef } from "./persistence";

const localConnection: Connection = {
  id: "conn-local-dev",
  name: "本地开发环境",
  baseUrl: "http://localhost:8080/geoserver",
  username: "admin",
  env: "dev",
  status: "unknown",
  tag: "current",
  defaultWorkspace: "topp",
  timeoutSec: 15,
  mode: "rw",
  hasPassword: false,
};

function createLocalConnection(): Connection {
  return { ...localConnection };
}

export const useConnectionsStore = defineStore("connections", () => {
  const state = reactive({
    items: [createLocalConnection()] as Connection[],
    activeId: "conn-local-dev" as string,
  });
  persistRef(state, { key: "connections", pick: ["items", "activeId"] });
  normalizePersistedConnections();

  const lastProbe = ref<Record<string, { ts: number; latency: number; version?: string | null; ok: boolean; message?: string | null }>>({});

  const activeConnection = computed<Connection | undefined>(() =>
    state.items.find((c) => c.id === state.activeId),
  );

  const currentConnection = computed<Connection | undefined>(() =>
    activeConnection.value ?? state.items.find((c) => c.tag === "current"),
  );

  function isPlaceholderConnection(c: Connection | undefined) {
    if (!c) return true;
    return /(^https?:\/\/[^/]*example\.com\b)|(^http:\/\/10\.12\.4\.23\b)/i.test(c.baseUrl);
  }

  function normalizePersistedConnections() {
    state.items = state.items.filter((c) => !isPlaceholderConnection(c));

    let local = state.items.find((c) => c.id === "conn-local-dev");
    if (!local) {
      local = createLocalConnection();
      state.items.unshift(local);
    } else {
      local.baseUrl ||= localConnection.baseUrl;
      local.username ||= localConnection.username;
      local.env ||= localConnection.env;
      local.defaultWorkspace ||= localConnection.defaultWorkspace;
      local.timeoutSec ||= localConnection.timeoutSec;
      local.mode ||= localConnection.mode;
    }

    const active = state.items.find((c) => c.id === state.activeId);
    if (!active) {
      state.activeId = local.id;
    }

    const taggedCurrent = state.items.find((c) => c.tag === "current");
    if (!taggedCurrent || isPlaceholderConnection(taggedCurrent)) {
      for (const c of state.items) {
        if (c.tag === "current") c.tag = undefined;
      }
      local.tag = "current";
    }
  }

  function select(id: string) {
    state.activeId = id;
  }

  function setCurrent(id: string) {
    for (const c of state.items) {
      if (c.tag === "current") c.tag = undefined;
    }
    const target = state.items.find((c) => c.id === id);
    if (target) {
      target.tag = "current";
      state.activeId = id;
    }
  }

  function setDefault(id: string) {
    for (const c of state.items) {
      if (c.tag === "default") c.tag = undefined;
    }
    const target = state.items.find((c) => c.id === id);
    if (target) target.tag = "default";
  }

  function upsert(c: Connection) {
    const idx = state.items.findIndex((x) => x.id === c.id);
    if (idx >= 0) state.items[idx] = c;
    else state.items.push(c);
  }

  function remove(id: string) {
    state.items = state.items.filter((c) => c.id !== id);
    if (state.activeId === id) state.activeId = state.items[0]?.id ?? "";
  }

  async function savePassword(id: string, password: string) {
    await credential.save({ kind: "geoserver", id }, password);
    const target = state.items.find((c) => c.id === id);
    if (target) target.hasPassword = true;
  }

  async function deletePassword(id: string) {
    await credential.remove({ kind: "geoserver", id });
    const target = state.items.find((c) => c.id === id);
    if (target) target.hasPassword = false;
  }

  async function loadPassword(id: string): Promise<string | null> {
    return credential.load({ kind: "geoserver", id });
  }

  /**
   * 构造调用 GeoServer 接口所需凭据：从指定连接 id（或当前连接）读密码。
   * 密码不在 store 中持久化，必须从 keyring/localStorage 实时读取。
   */
  async function buildCredential(id?: string): Promise<GeoServerCredential> {
    const target = id
      ? state.items.find((c) => c.id === id)
      : activeConnection.value ?? currentConnection.value;
    if (!target) {
      throw new Error("未选择 GeoServer 连接，请先在「连接管理」中选择当前连接");
    }
    const password = (await loadPassword(target.id)) ?? "";
    return {
      base_url: target.baseUrl,
      username: target.username,
      password,
    };
  }

  async function testConnection(id: string) {
    const c = state.items.find((x) => x.id === id);
    if (!c) throw new Error("connection not found: " + id);
    c.status = "checking";
    const password = (await loadPassword(id)) ?? "";
    try {
      const result = await probeRemote({
        base_url: c.baseUrl,
        username: c.username,
        password,
      });
      lastProbe.value[id] = {
        ts: Date.now(),
        latency: result.latency_ms,
        version: result.version,
        ok: result.ok,
        message: result.message,
      };
      c.status = result.ok ? (c.mode === "ro" ? "readonly" : "ok") : "error";
      return result;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      lastProbe.value[id] = { ts: Date.now(), latency: 0, ok: false, message: msg };
      c.status = "error";
      throw e;
    }
  }

  return {
    state,
    lastProbe,
    activeConnection,
    currentConnection,
    select,
    setCurrent,
    setDefault,
    upsert,
    remove,
    savePassword,
    deletePassword,
    loadPassword,
    testConnection,
    buildCredential,
  };
});
