export type ChatAction =
  | "connect-geoserver"
  | "test-ai"
  | "run-diagnostics"
  | "publish-style"
  | "refresh-models"
  | "refresh-preview"
  | "preview-server-style"
  | "preview-draft-style"
  | "preview-published-style"
  | "sync-server-diff"
  | "run-policy-check"
  | "show-sld-summary"
  | "copy-sld"
  | "format-sld"
  | "review-generated-style"
  | "confirm-generated-style"
  | "select-layer"
  | "select-model"
  | "select-ai-route"
  | "set-geoserver-url"
  | "set-geoserver-user"
  | "set-geoserver-env"
  | "set-geoserver-access"
  | "set-ai-url"
  | "set-style-name"
  | "confirm-production"
  | "confirm-publish"
  | "set-overwrite"
  | "set-overwrite-reason"
  | "show-status"
  | "show-run-summaries"
  | "show-help"
  | "show-layers"
  | "show-layer-schema"
  | "show-feature-samples"
  | "show-readiness"
  | "show-setup-guide"
  | "open-secure-credentials"
  | "open-advanced"
  | "export-config"
  | "import-config";

export type GeoServerEnv = "dev" | "test" | "demo" | "prod";
export type GeoServerAccess = "rw" | "ro";
export type AiRouteMode = "ccswitch" | "openai-compatible";

const commandTokens = {
  set: ["\u8bbe\u7f6e", "\u8bbe\u5b9a", "\u914d\u7f6e", "\u4f7f\u7528"],
  connect: ["\u8fde\u63a5", "\u52a0\u8f7d", "\u8bfb\u53d6"],
  switch: ["\u5207\u6362", "\u9009\u62e9", "\u4f7f\u7528"],
  refresh: ["\u5237\u65b0", "\u62c9\u53d6"],
  confirm: ["\u786e\u8ba4"],
  cancel: ["\u53d6\u6d88", "\u64a4\u9500", "\u5173\u95ed", "\u7981\u6b62", "\u4e0d\u5141\u8bb8"],
  publish: ["\u53d1\u5e03", "\u4e0a\u7ebf", "\u5199\u5165", "\u7ed1\u5b9a\u6837\u5f0f"],
  diagnostics: ["\u8bca\u65ad", "\u5065\u5eb7\u68c0\u67e5", "\u68c0\u67e5\u72b6\u6001", "\u5168\u91cf\u68c0\u67e5"],
  geoserver: ["geoserver", "geo server"],
  user: ["\u7528\u6237", "\u7528\u6237\u540d", "user", "username"],
  env: ["\u73af\u5883", "env", "environment"],
  prod: ["\u751f\u4ea7", "prod", "production"],
  demo: ["\u6f14\u793a", "demo"],
  test: ["\u6d4b\u8bd5", "test", "testing"],
  dev: ["\u5f00\u53d1", "dev", "development"],
  readOnly: ["\u53ea\u8bfb", "read-only", "readonly", "ro"],
  readWrite: ["\u8bfb\u5199", "\u5199\u5165", "read-write", "read/write", "rw"],
  ai: ["ai", "ccswitch", "cc-switch", "openai", "\u8def\u7531", "\u6a21\u578b"],
  testAi: ["\u6d4b\u8bd5 ai", "\u6d4b\u8bd5\u6a21\u578b", "\u6d4b\u8bd5 ccswitch", "\u68c0\u67e5 ccswitch", "test ai", "test ccswitch"],
  route: ["\u8def\u7531", "route"],
  direct: ["\u76f4\u8fde", "\u5b98\u65b9", "\u539f\u751f", "direct", "openai-compatible", "openai compatible"],
  model: ["\u6a21\u578b", "model"],
  modelList: ["\u6a21\u578b\u5217\u8868", "\u53ef\u7528\u6a21\u578b", "models", "list models"],
  layer: ["\u56fe\u5c42", "\u76ee\u6807\u56fe\u5c42", "layer"],
  layerList: ["\u56fe\u5c42\u5217\u8868", "\u53ef\u7528\u56fe\u5c42", "layers", "list layers"],
  schema: ["\u5b57\u6bb5", "\u5b57\u6bb5\u5217\u8868", "\u56fe\u5c42\u5b57\u6bb5", "\u7ed3\u6784", "schema", "fields", "field list", "layer schema"],
  samples: ["\u6837\u672c", "\u793a\u4f8b\u503c", "\u5c5e\u6027\u6837\u672c", "\u8981\u7d20\u6837\u672c", "samples", "sample values", "wfs samples", "feature samples"],
  styleName: ["\u6837\u5f0f\u540d", "\u6837\u5f0f\u540d\u79f0", "style name"],
  overwrite: ["\u8986\u76d6", "overwrite"],
  reason: ["\u539f\u56e0", "reason", "because"],
  preview: ["\u9884\u89c8", "preview", "wms"],
  previewServer: ["server preview", "preview server", "server style", "current server style"],
  previewDraft: ["draft preview", "preview draft", "draft style", "generated draft"],
  previewPublished: ["published preview", "preview published", "published style", "live published style"],
  serverDiff: [
    "\u540c\u6b65\u670d\u52a1\u7aef",
    "\u670d\u52a1\u7aef\u6837\u5f0f",
    "\u670d\u52a1\u7aef\u5dee\u5f02",
    "\u5dee\u5f02\u5bf9\u6bd4",
    "\u5bf9\u6bd4\u670d\u52a1\u7aef",
    "server diff",
    "diff",
  ],
  policyCheck: ["\u7b56\u7565\u68c0\u67e5", "\u53d1\u5e03\u7b56\u7565", "policy check", "policy"],
  sld: ["sld", "\u6837\u5f0f\u4ee3\u7801", "\u6837\u5f0f\u6587\u4ef6", "artifact"],
  copy: ["\u590d\u5236", "copy"],
  format: ["\u683c\u5f0f\u5316", "format"],
  reviewGenerated: ["\u67e5\u770b\u751f\u6210\u7ed3\u679c", "\u590d\u76d8\u751f\u6210", "\u5ba1\u9605\u751f\u6210", "\u751f\u6210\u7ed3\u679c", "review generated", "review style", "review draft"],
  confirmGenerated: ["\u786e\u8ba4\u751f\u6210\u7ed3\u679c", "\u91c7\u7528\u751f\u6210\u7ed3\u679c", "\u786e\u8ba4\u751f\u6210\u7a3f", "\u91c7\u7528\u6837\u5f0f", "confirm generated", "accept generated", "accept style", "approve style"],
  status: ["\u72b6\u6001", "\u5f53\u524d\u72b6\u6001", "\u8fd0\u884c\u72b6\u6001", "\u6982\u89c8", "status", "summary"],
  runSummary: ["run summary", "run summaries", "session summary", "recent runs", "show runs", "runs"],
  readiness: ["\u51c6\u5907", "\u5c31\u7eea", "\u751f\u6210\u68c0\u67e5", "\u53d1\u5e03\u68c0\u67e5", "\u9884\u68c0", "ready", "readiness", "preflight"],
  setupGuide: ["\u914d\u7f6e\u5411\u5bfc", "\u8fde\u63a5\u5411\u5bfc", "\u5f00\u59cb\u914d\u7f6e", "setup", "setup guide", "connection guide", "wizard", "quick start"],
  help: ["\u5e2e\u52a9", "\u547d\u4ee4", "\u53ef\u7528\u547d\u4ee4", "help", "commands"],
  secret: ["\u5bc6\u7801", "\u5bc6\u94a5", "\u51ed\u636e", "password", "api key", "apikey", "token", "secret", "credential", "credentials"],
  advanced: ["\u9ad8\u7ea7", "\u8bbe\u7f6e\u9875", "\u6253\u5f00\u8bbe\u7f6e", "\u914d\u7f6e\u9762\u677f", "\u8bbe\u7f6e\u9762\u677f", "\u9762\u677f", "advanced"],
  importConfig: ["\u5bfc\u5165\u914d\u7f6e", "import config"],
  exportConfig: ["\u5bfc\u51fa\u914d\u7f6e", "export config"],
};

function hasToken(text: string, tokens: string[]) {
  const value = text.toLowerCase();
  return tokens.some((token) => value.includes(token.toLowerCase()));
}

export function isCancelIntent(text: string) {
  return hasToken(text, commandTokens.cancel) || /disable|off|false|no/i.test(text);
}

function hasSetIntent(text: string) {
  return hasToken(text, commandTokens.set);
}

function detectSafeChatAction(text: string): ChatAction | null {
  const value = text.toLowerCase().trim();
  const hasGeoServer = hasToken(text, commandTokens.geoserver);
  const hasAi = hasToken(text, commandTokens.ai);

  if (hasToken(text, commandTokens.secret)) return "open-secure-credentials";
  if (/^\/style(?:-name)?\s+/i.test(value) || (hasSetIntent(text) && hasToken(text, commandTokens.styleName))) return "set-style-name";
  if (hasToken(text, commandTokens.reason) && hasToken(text, commandTokens.overwrite)) return "set-overwrite-reason";
  if (hasToken(text, commandTokens.overwrite)) return "set-overwrite";
  if (hasToken(text, commandTokens.confirm) && hasToken(text, commandTokens.prod)) return "confirm-production";
  if (hasToken(text, commandTokens.confirm) && hasToken(text, commandTokens.publish)) return "confirm-publish";
  if (hasToken(text, commandTokens.setupGuide)) return "show-setup-guide";
  if (hasToken(text, commandTokens.previewPublished)) return "preview-published-style";
  if (hasToken(text, commandTokens.previewDraft)) return "preview-draft-style";
  if (hasToken(text, commandTokens.previewServer)) return "preview-server-style";
  if (hasToken(text, commandTokens.confirmGenerated)) return "confirm-generated-style";
  if (hasToken(text, commandTokens.reviewGenerated)) return "review-generated-style";
  if (hasToken(text, commandTokens.readiness)) return "show-readiness";
  if (hasToken(text, commandTokens.policyCheck)) return "run-policy-check";
  if (hasToken(text, commandTokens.publish)) return "publish-style";
  if (hasToken(text, commandTokens.diagnostics)) return "run-diagnostics";
  if ((hasSetIntent(text) || value.startsWith("/geoserver ")) && hasGeoServer && /https?:\/\//i.test(text)) return "set-geoserver-url";
  if ((hasSetIntent(text) || value.startsWith("/geoserver-user ")) && hasGeoServer && hasToken(text, commandTokens.user)) return "set-geoserver-user";
  if (hasGeoServer && hasToken(text, commandTokens.env)) return "set-geoserver-env";
  if (hasGeoServer && (hasToken(text, commandTokens.readOnly) || hasToken(text, commandTokens.readWrite))) return "set-geoserver-access";
  if ((hasSetIntent(text) || value.startsWith("/ai-url ")) && hasAi && /https?:\/\//i.test(text)) return "set-ai-url";
  if (hasToken(text, commandTokens.testAi)) return "test-ai";
  if (hasToken(text, commandTokens.direct) || ((hasToken(text, [...commandTokens.route, ...commandTokens.switch, ...commandTokens.set]) || hasAi) && /ccswitch|cc-switch|cc switch/i.test(value))) return "select-ai-route";
  if (hasToken(text, commandTokens.modelList)) return "refresh-models";
  if (hasToken(text, commandTokens.model) && hasToken(text, [...commandTokens.switch, ...commandTokens.set])) return "select-model";
  if (hasToken(text, commandTokens.model) && hasToken(text, commandTokens.refresh)) return "refresh-models";
  if (hasToken(text, commandTokens.serverDiff)) return "sync-server-diff";
  if (hasToken(text, commandTokens.sld) && hasToken(text, commandTokens.copy)) return "copy-sld";
  if (hasToken(text, commandTokens.sld) && hasToken(text, commandTokens.format)) return "format-sld";
  if (hasToken(text, commandTokens.sld)) return "show-sld-summary";
  if (hasToken(text, commandTokens.runSummary)) return "show-run-summaries";
  if (hasToken(text, commandTokens.status)) return "show-status";
  if (hasToken(text, commandTokens.help)) return "show-help";
  if (hasToken(text, commandTokens.layerList)) return "show-layers";
  if (hasToken(text, commandTokens.samples)) return "show-feature-samples";
  if (hasToken(text, commandTokens.schema)) return "show-layer-schema";
  if (hasToken(text, commandTokens.layer) && hasToken(text, commandTokens.switch)) return "select-layer";
  if (hasToken(text, commandTokens.preview) && hasToken(text, commandTokens.refresh)) return "refresh-preview";
  if (hasToken(text, commandTokens.exportConfig)) return "export-config";
  if (hasToken(text, commandTokens.importConfig)) return "import-config";
  if (hasToken(text, commandTokens.advanced)) return "open-advanced";
  if (hasGeoServer && hasToken(text, commandTokens.connect)) return "connect-geoserver";
  return null;
}

export function detectChatAction(text: string): ChatAction | null {
  const safeAction = detectSafeChatAction(text);
  if (safeAction) return safeAction;

  const value = text.toLowerCase().trim();
  if (/^\/style(?:-name)?\s+|(?:set|use)\s+(?:style\s*name|style)\b|style\s*name\s*[:\uff1a]/i.test(text)) return "set-style-name";
  if (/overwrite reason|reason\s*:|because/i.test(text)) return "set-overwrite-reason";
  if (/allow overwrite|enable overwrite|disable overwrite|overwrite existing/i.test(text)) return "set-overwrite";
  if (/confirm production|production confirm|confirm prod/i.test(text)) return "confirm-production";
  if (/confirm publish target|confirm publish|publish confirmed/i.test(text)) return "confirm-publish";
  if (/setup\s*guide|connection\s*guide|quick\s*start|wizard/i.test(text)) return "show-setup-guide";
  if (/confirm\s*generated|accept\s*generated|accept\s*style|approve\s*style/i.test(text)) return "confirm-generated-style";
  if (/review\s*generated|review\s*style|review\s*draft|generated\s*result/i.test(text)) return "review-generated-style";
  if (/ready|readiness|preflight/i.test(text)) return "show-readiness";
  if (/policy\s*check|publish\s*policy/i.test(text)) return "run-policy-check";
  if (/publish/i.test(text)) return "publish-style";
  if (/diagnostics?/i.test(text)) return "run-diagnostics";
  if (/(set|use).*(geoserver|geo\s*server).*(https?:\/\/)|\/geoserver\s+https?:\/\//i.test(text)) return "set-geoserver-url";
  if (/(geoserver|geo\s*server).*(user|username)|\/geoserver-user\s+/i.test(text)) return "set-geoserver-user";
  if (/(geoserver|geo\s*server).*(env|environment|prod|production|test|demo|dev)|\/geoserver-env\s+/i.test(text)) return "set-geoserver-env";
  if (/(geoserver|geo\s*server).*(access|mode|read[-\s]?only|read[-\s]?write|\bro\b|\brw\b)|\/geoserver-access\s+/i.test(text)) return "set-geoserver-access";
  if (/(set|use).*(ai|ccswitch|cc-switch|openai|route).*(https?:\/\/)|\/ai-url\s+https?:\/\//i.test(text)) return "set-ai-url";
  if (/(switch|use).*(ccswitch|cc-switch|cc switch|openai|direct|openai-compatible)|route\s*(?:mode)?/i.test(text)) return "select-ai-route";
  if (/test\s*ai|test\s*ccswitch|ai\s*route/i.test(text)) return "test-ai";
  if (/\/model|use\s+model|switch\s+model|select\s+model|set\s+model/i.test(text)) return "select-model";
  if (/refresh\s*models?|list\s*models?|^models?$/i.test(text.trim())) return "refresh-models";
  if (/preview\s*published|published\s*preview|published\s*style/i.test(text)) return "preview-published-style";
  if (/preview\s*draft|draft\s*preview|draft\s*style|generated\s*draft/i.test(text)) return "preview-draft-style";
  if (/preview\s*server|server\s*preview|current\s*server\s*style/i.test(text)) return "preview-server-style";
  if (/server\s*diff/i.test(text)) return "sync-server-diff";
  if (/(copy|clipboard).*(sld|artifact)|\/copy-sld/i.test(text)) return "copy-sld";
  if (/format.*(sld|artifact)|\/format-sld/i.test(text)) return "format-sld";
  if (/\bsld\b|style\s*artifact|artifact\s*summary/i.test(text)) return "show-sld-summary";
  if (/run\s*summar(?:y|ies)|session\s*summary|recent\s*runs|show\s*runs|^runs$/i.test(text.trim())) return "show-run-summaries";
  if (/status|summary/i.test(text)) return "show-status";
  if (/help|commands/i.test(text)) return "show-help";
  if (/password|api\s*key|apikey|token|secret|credentials?/i.test(text)) return "open-secure-credentials";
  if (/list\s*layers?|^layers?$|available\s*layers?/i.test(text.trim())) return "show-layers";
  if (/samples?|sample\s*values?|wfs\s*samples?|feature\s*samples?/i.test(text.trim())) return "show-feature-samples";
  if (/schema|fields?|field\s*list|layer\s*schema/i.test(text.trim())) return "show-layer-schema";
  if (/select\s*layer|switch\s*layer|use\s*layer/i.test(text)) return "select-layer";
  if (/refresh\s*preview|refresh\s*wms/i.test(text)) return "refresh-preview";
  if (/export\s*config/i.test(text)) return "export-config";
  if (/import\s*config/i.test(text)) return "import-config";
  if (/advanced/i.test(text)) return "open-advanced";
  if (/connect.*geoserver/i.test(text)) return "connect-geoserver";
  if (value.startsWith("/connect")) return "connect-geoserver";
  if (value.startsWith("/publish")) return "publish-style";
  if (value.startsWith("/diagnose")) return "run-diagnostics";
  return null;
}

export function extractModelCandidate(text: string) {
  const patterns = [
    /(?:\u4f7f\u7528\u6a21\u578b|\u5207\u6362\u6a21\u578b|\u9009\u62e9\u6a21\u578b|\u6a21\u578b)\s*[:\uff1a]?\s*([A-Za-z0-9._:/@-]+)/i,
    /(?:use|switch|select|set)\s+model\s+([A-Za-z0-9._:/@-]+)/i,
    /\/model\s+([A-Za-z0-9._:/@-]+)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

export function extractAiRouteMode(text: string): AiRouteMode | null {
  const value = text.toLowerCase();
  if (hasToken(text, commandTokens.direct)) return "openai-compatible";
  if (/ccswitch|cc-switch|cc switch/i.test(value) || hasToken(text, commandTokens.route)) return "ccswitch";
  return null;
}

export function extractUrlCandidate(text: string) {
  const match = text.match(/https?:\/\/[^\s\u3002\uff0c\uff1b\uff1a]+/i);
  return match?.[0]?.replace(/\/+$/, "") ?? "";
}

export function extractGeoServerUsername(text: string) {
  const patterns = [
    /(?:geoserver|geo\s*server).*(?:\u7528\u6237|\u7528\u6237\u540d|user|username)\s*[:\uff1a]?\s*([A-Za-z0-9._@-]+)/i,
    /(?:\u8bbe\u7f6e|\u914d\u7f6e|set|use).*(?:\u7528\u6237|\u7528\u6237\u540d|user|username)\s*[:\uff1a]?\s*([A-Za-z0-9._@-]+)/i,
    /\/geoserver-user\s+([A-Za-z0-9._@-]+)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

export function extractGeoServerEnv(text: string): GeoServerEnv | "" {
  const value = text.toLowerCase();
  if (hasToken(text, commandTokens.prod)) return "prod";
  if (hasToken(text, commandTokens.demo)) return "demo";
  if (hasToken(text, commandTokens.test)) return "test";
  if (hasToken(text, commandTokens.dev)) return "dev";
  if (/\bprod(?:uction)?\b/.test(value)) return "prod";
  if (/\bdemo\b/.test(value)) return "demo";
  if (/\btest(?:ing)?\b/.test(value)) return "test";
  if (/\bdev(?:elopment)?\b/.test(value)) return "dev";
  return "";
}

export function extractGeoServerAccess(text: string): GeoServerAccess | "" {
  if (hasToken(text, commandTokens.readOnly)) return "ro";
  if (hasToken(text, commandTokens.readWrite)) return "rw";
  return "";
}

export function extractStyleName(text: string) {
  const patterns = [
    /(?:\u8bbe\u7f6e|\u8bbe\u5b9a|\u914d\u7f6e|\u4f7f\u7528|set|use)\s*(?:\u6837\u5f0f\u540d|\u6837\u5f0f\u540d\u79f0|style\s*name|style)\s*[:\uff1a]?\s+(.+)$/i,
    /(?:\u6837\u5f0f\u540d|\u6837\u5f0f\u540d\u79f0|style\s*name)\s*[:\uff1a]\s*(.+)$/i,
    /\/style(?:-name)?\s+(.+)$/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const value = match?.[1]?.trim();
    if (value) return value;
  }
  return "";
}

export function extractOverwriteReason(text: string) {
  const match = text.match(/(?:\u8986\u76d6\u539f\u56e0|overwrite reason|reason|because|\u539f\u56e0)\s*[:\uff1a]?\s*(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

export function redactChatSecrets(text: string) {
  return text
    .replace(/((?:api\s*key|apikey|token|secret|password|credential|credentials)\s*[:=]?\s+)(\S+)/gi, "$1[redacted]")
    .replace(/((?:\u5bc6\u7801|\u5bc6\u94a5|\u51ed\u636e)\s*[:\uff1a=]?\s*)([^\s\u3002\uff0c\uff1b]+)/g, "$1[redacted]");
}
