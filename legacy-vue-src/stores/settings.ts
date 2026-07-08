import { defineStore } from "pinia";
import { reactive } from "vue";

import * as credential from "@/services/credential";
import type { AppSettings } from "@/types";
import { defaultSettings } from "./defaults";
import { persistRef } from "./persistence";

export const useSettingsStore = defineStore("settings", () => {
  const state = reactive<AppSettings>(structuredClone(defaultSettings));
  persistRef(state, { key: "settings" });

  function normalizeAiConfig() {
    const apiUrl = state.ai.apiUrl.trim();
    if (apiUrl === "https://api.example.com/v1") {
      state.ai.apiUrl = "";
    }
    if (state.ai.model === "gpt-4.1" && !state.ai.apiUrl.trim()) {
      state.ai.model = "";
    }
    if (state.ai.apiKeySaved && !state.ai.apiUrl.trim()) {
      state.ai.apiKeySaved = false;
    }
  }

  normalizeAiConfig();

  function togglePolicy(key: string, on?: boolean) {
    const p = state.policies.find((x) => x.key === key);
    if (p) p.on = on ?? !p.on;
  }

  async function saveApiKey(secret: string) {
    await credential.save({ kind: "ai-api-key", id: state.ai.vendor }, secret);
    state.ai.apiKeySaved = true;
  }

  async function loadApiKey(): Promise<string | null> {
    return credential.load({ kind: "ai-api-key", id: state.ai.vendor });
  }

  async function deleteApiKey() {
    await credential.remove({ kind: "ai-api-key", id: state.ai.vendor });
    state.ai.apiKeySaved = false;
  }

  function addRole(name: string) {
    state.roles.push({ name, view: true, gen: false, test: false, prod: false, rollback: false, members: 0 });
  }

  function removeRole(index: number) {
    state.roles.splice(index, 1);
  }

  function addScene(scene: { title: string; geom: "Point" | "Line" | "Polygon"; desc: string }) {
    state.scenes.push({ ...scene, count: 0 });
  }

  function removeScene(index: number) {
    state.scenes.splice(index, 1);
  }

  return { state, togglePolicy, saveApiKey, loadApiKey, deleteApiKey, addRole, removeRole, addScene, removeScene };
});
