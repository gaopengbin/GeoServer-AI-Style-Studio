import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/features/style-agent/chat-actions.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2022,
    target: ts.ScriptTarget.ES2022,
    strict: true,
  },
}).outputText;

const mod = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(compiled)}`);

const actionCases = [
  ["连接 GeoServer", "connect-geoserver"],
  ["设置 GeoServer http://localhost:8080/geoserver", "set-geoserver-url"],
  ["设置 GeoServer 用户 admin", "set-geoserver-user"],
  ["设置 GeoServer 环境 prod", "set-geoserver-env"],
  ["设置 GeoServer read-only", "set-geoserver-access"],
  ["切换图层 topp:roads", "select-layer"],
  ["设置样式名 roads_dark_v1", "set-style-name"],
  ["/style roads_dark_v1", "set-style-name"],
  ["确认生产发布", "confirm-production"],
  ["确认发布目标", "confirm-publish"],
  ["允许覆盖", "set-overwrite"],
  ["覆盖原因 approved style update", "set-overwrite-reason"],
  ["测试 AI", "test-ai"],
  ["设置 AI 路由 http://127.0.0.1:15721/v1", "set-ai-url"],
  ["刷新模型", "refresh-models"],
  ["模型列表", "refresh-models"],
  ["models", "refresh-models"],
  ["list models", "refresh-models"],
  ["切换到 CC-Switch", "select-ai-route"],
  ["使用 OpenAI-compatible", "select-ai-route"],
  ["切换模型 claude-sonnet-4-6", "select-model"],
  ["切换模型 gpt-4.1", "select-model"],
  ["诊断", "run-diagnostics"],
  ["发布", "publish-style"],
  ["发布检查", "show-readiness"],
  ["ready", "show-readiness"],
  ["preflight", "show-readiness"],
  ["setup guide", "show-setup-guide"],
  ["connection guide", "show-setup-guide"],
  ["quick start", "show-setup-guide"],
  ["policy check", "run-policy-check"],
  ["publish policy", "run-policy-check"],
  ["SLD", "show-sld-summary"],
  ["style artifact", "show-sld-summary"],
  ["copy SLD", "copy-sld"],
  ["format SLD", "format-sld"],
  ["review generated style", "review-generated-style"],
  ["review draft", "review-generated-style"],
  ["confirm generated style", "confirm-generated-style"],
  ["accept style", "confirm-generated-style"],
  ["同步服务端 diff", "sync-server-diff"],
  ["状态", "show-status"],
  ["status", "show-status"],
  ["run summaries", "show-run-summaries"],
  ["session summary", "show-run-summaries"],
  ["recent runs", "show-run-summaries"],
  ["帮助", "show-help"],
  ["help", "show-help"],
  ["commands", "show-help"],
  ["图层列表", "show-layers"],
  ["layers", "show-layers"],
  ["list layers", "show-layers"],
  ["字段列表", "show-layer-schema"],
  ["schema", "show-layer-schema"],
  ["fields", "show-layer-schema"],
  ["样本值", "show-feature-samples"],
  ["samples", "show-feature-samples"],
  ["wfs samples", "show-feature-samples"],
  ["设置 API key sk-test-secret", "open-secure-credentials"],
  ["设置 GeoServer 密码 geoserver-secret", "open-secure-credentials"],
  ["credentials", "open-secure-credentials"],
  ["preview server", "preview-server-style"],
  ["preview draft", "preview-draft-style"],
  ["preview published", "preview-published-style"],
  ["刷新预览", "refresh-preview"],
  ["导出配置", "export-config"],
  ["导入配置", "import-config"],
  ["打开高级配置", "open-advanced"],
];

for (const [input, expected] of actionCases) {
  assert.equal(mod.detectChatAction(input), expected, `detectChatAction(${input})`);
}

assert.equal(mod.extractGeoServerUsername("设置 GeoServer 用户 admin"), "admin");
assert.equal(mod.extractGeoServerEnv("设置 GeoServer 环境 prod"), "prod");
assert.equal(mod.extractGeoServerEnv("set GeoServer env test"), "test");
assert.equal(mod.extractGeoServerAccess("设置 GeoServer read-only"), "ro");
assert.equal(mod.extractGeoServerAccess("set GeoServer read/write"), "rw");
assert.equal(mod.extractUrlCandidate("设置 AI 路由 http://127.0.0.1:15721/v1。"), "http://127.0.0.1:15721/v1");
assert.equal(mod.extractModelCandidate("切换模型 claude-sonnet-4-6"), "claude-sonnet-4-6");
assert.equal(mod.extractModelCandidate("切换模型 gpt-4.1"), "gpt-4.1");
assert.equal(mod.extractStyleName("设置样式名 roads_dark_v1"), "roads_dark_v1");
assert.equal(mod.extractOverwriteReason("覆盖原因 approved style update"), "approved style update");
assert.equal(mod.extractAiRouteMode("切换到 CC-Switch"), "ccswitch");
assert.equal(mod.extractAiRouteMode("使用 OpenAI-compatible"), "openai-compatible");
assert.equal(mod.isCancelIntent("禁止覆盖"), true);
assert.equal(mod.isCancelIntent("allow overwrite"), false);
assert.equal(mod.redactChatSecrets("set API key sk-test-secret"), "set API key [redacted]");
assert.equal(mod.redactChatSecrets("设置密码 geoserver-secret"), "设置密码 [redacted]");

console.log(`CHAT_ACTIONS_OK cases=${actionCases.length}`);
