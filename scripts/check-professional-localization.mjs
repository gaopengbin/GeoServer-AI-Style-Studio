import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const workspace = read("src/features/style-agent/StyleAgentWorkspace.tsx");
const panels = read("src/features/style-agent/panels.tsx");
const runtime = read("src/features/style-agent/agent-runtime.ts");
const app = read("src/app/App.tsx");

const requirements = [
  [app, "<StyleAgentWorkspace locale={locale} embedded />", "app locale reaches the professional workspace"],
  [workspace, "locale={locale}", "workspace passes locale into child panels"],
  [workspace, "locale,\n        callbacks", "workspace passes locale into the Agent runtime"],
  [panels, "AI is thinking", "thinking state has English copy"],
  [panels, "Confirm production publishing", "publishing controls have English copy"],
  [panels, "Connect GeoServer to show an interactive OpenLayers map here", "empty map state has English copy"],
  [runtime, "const EN_SYSTEM_PROMPT", "Agent runtime has an English system prompt"],
  [runtime, "Reply in concise English", "English response policy is explicit"],
  [runtime, "Publish through the current Cartography Adapter", "write tool has an English description"],
];

for (const [source, needle, label] of requirements) {
  if (!source.includes(needle)) throw new Error(`LOCALIZATION_CHECK_FAILED: ${label}`);
}

console.log(`PROFESSIONAL_LOCALIZATION_OK checks=${requirements.length}`);
