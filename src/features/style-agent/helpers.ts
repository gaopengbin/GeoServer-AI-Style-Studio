import {
  summarizeSldDiff as summarizeSldDiffOpenstyle,
  validateModelFieldRefs as validateModelFieldRefsOpenstyle,
  validateSldPreflight as validateSldPreflightOpenstyle,
  type StyleIssue,
} from "@openstyle/ai";

import type { StoredRuntimeConfig } from "@/services/config/local-config";
import type { GeoServerCredential } from "@/services/geoserver";
import type { Layer, StyleModel } from "@/types";

import type { PolicyIssue, VersionRecord } from "./types";

export const versionHistoryKey = "gisai:style-agent:version-history";

export function createCredential(config: StoredRuntimeConfig): GeoServerCredential {
  return {
    base_url: config.geoserver.baseUrl,
    username: config.geoserver.username,
    password: config.geoserver.password ?? "",
  };
}

export function layerName(layer?: Layer) {
  if (!layer) return "未选择图层";
  return `${layer.workspace}:${layer.name}`;
}

export function slug(input: string) {
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || `ai_style_${Date.now()}`;
}

export function nextStyleName(layer?: Layer) {
  const base = layer ? `${layer.name}_ai_style` : "ai_generated_style";
  return slug(base);
}

export function nowTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function readVersionHistory(): VersionRecord[] {
  try {
    const raw = localStorage.getItem(versionHistoryKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as VersionRecord[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function writeVersionHistory(records: VersionRecord[]) {
  localStorage.setItem(versionHistoryKey, JSON.stringify(records.slice(0, 12)));
}

export function summarizeSld(sld: string, model: StyleModel | null) {
  if (!sld.trim()) return "尚未生成 SLD。";
  const ruleCount = (sld.match(/<Rule>/g) ?? []).length;
  const symbolizerCount = (sld.match(/<(?:Point|Line|Polygon|Text)Symbolizer>/g) ?? []).length;
  const classification = model?.classification ? `分类字段：${model.classification.field}` : "单一符号样式";
  return `${ruleCount} 条规则，${symbolizerCount} 个符号器，${sld.length.toLocaleString()} 字符，${classification}`;
}

/** 中文文案薄壳：调 openstyle 的 line-based diff，替换 headline 为项目一贯口径。 */
export function summarizeSldDiff(previous: string, current: string) {
  const diff = summarizeSldDiffOpenstyle(previous, current, 5);
  if (!current.trim()) {
    return { headline: "尚未生成 SLD。", added: diff.added, removed: diff.removed };
  }
  if (!previous.trim()) {
    return {
      headline: "这是首个生成版本，暂无上一版可比较。",
      added: diff.added,
      removed: diff.removed,
    };
  }
  return {
    headline: `相较上一版：新增 ${diff.added.length} 行，删除 ${diff.removed.length} 行。`,
    added: diff.added,
    removed: diff.removed,
  };
}

export function hasVersionSuffix(name: string) {
  return /(?:_v\d+|_\d{8}|_\d{14}|_rev\d+)$/i.test(name);
}

/**
 * openstyle `StyleIssue` → 项目内 `PolicyIssue`（结构相同，中文文案覆盖）。
 * 按 issue id 查表；未命中的 id 保留原文（英文），确保 openstyle 后续新增规则也能显示。
 */
const ZH_TITLE_BY_ID: Record<string, string> = {
  "sld-root-missing": "缺少 SLD 根节点",
  "sld-layer-missing": "缺少图层定义",
  "sld-rule-missing": "缺少样式规则",
  "sld-symbolizer-missing": "缺少符号器",
  "sld-placeholder-text": "SLD 仍包含占位文本",
  "sld-duplicate-filter-no-scale": "存在无法生效的重复过滤器 Rule",
  "sld-line-label-not-along-line": "线要素标注未沿线布置",
  "sld-preflight-ok": "SLD 预检通过",
};
const ZH_DETAIL_BY_ID: Record<string, string> = {
  "sld-root-missing": "发布前必须包含 StyledLayerDescriptor 根节点。",
  "sld-layer-missing": "发布前必须包含 NamedLayer 或 UserLayer 定义。",
  "sld-rule-missing": "发布前至少需要一个 Rule。",
  "sld-symbolizer-missing": "发布前至少需要一个 Point、Line、Polygon、Raster 或 Text 符号器。",
  "sld-placeholder-text": "产物里仍有提示词模板占位内容，需要重新生成或手动修正后再发布。",
  "sld-duplicate-filter-no-scale":
    "两条或多条 Rule 的过滤条件完全一致，但没有全部带 scale 范围。GeoServer 只会用第一条匹配的 Rule，后续同过滤的 Rule 永远不会被使用。请给每个 Rule 加上互不重叠的 minScaleDenominator/maxScaleDenominator，或者合并 Rule。",
  "sld-line-label-not-along-line":
    "SLD 里同时有 LineSymbolizer 和 TextSymbolizer，但没有 LinePlacement。GeoServer 会把每条线的标注放到几何中点，长道路的名字会飘在路中间。请给 label.placement 设置 { kind: \"line\", followLine: true, repeat: 150, ... }，让文字沿线走并沿路重复。",
  "sld-preflight-ok": "生成的 SLD 结构完整，包含必要的图层、规则和符号器。",
};

function zhIssue(issue: StyleIssue): PolicyIssue {
  return {
    id: issue.id,
    severity: issue.severity,
    title: ZH_TITLE_BY_ID[issue.id] ?? issue.title,
    detail: ZH_DETAIL_BY_ID[issue.id] ?? issue.detail,
  };
}

export function validateModelFieldRefs(
  model: StyleModel | null,
  layer: Layer | undefined,
): PolicyIssue[] {
  if (!model || !layer) return [];
  const raw = validateModelFieldRefsOpenstyle(model, {
    workspace: layer.workspace,
    name: layer.name,
    geom: layer.geom,
    crs: layer.crs,
    description: layer.description,
    fields: layer.fields.map((field) => ({
      name: field.name,
      type: field.type,
      desc: field.desc,
    })),
  });
  return raw.map((issue) => ({
    id: issue.id,
    severity: issue.severity,
    title: "引用了不存在的图层字段",
    detail: issue.detail.replace(
      /Field "(.+?)" does not exist on (.+?)$/,
      (_, field, target) => `StyleModel 引用了字段 "${field}"，但 ${target} 中不存在该字段。`,
    ),
  }));
}

/**
 * 结构预检：把 openstyle 的正则规则复用过来，再叠一层浏览器专属的 DOMParser 校验。
 * 前者能过 SSR/Node，后者能捕捉 XML 解析错误（openstyle 里不依赖 DOM）。
 */
export function validateSldPreflight(sld: string): PolicyIssue[] {
  const trimmed = sld.trim();
  if (!trimmed) return [];

  const issues: PolicyIssue[] = [];
  const parser = new DOMParser();
  const parsed = parser.parseFromString(trimmed, "application/xml");
  const parseError = parsed.querySelector("parsererror");
  if (parseError) {
    issues.push({
      id: "sld-xml-parse",
      severity: "block",
      title: "SLD XML 格式不正确",
      detail:
        parseError.textContent?.replace(/\s+/g, " ").trim().slice(0, 220) ||
        "生成的 SLD 无法按 XML 解析。",
    });
  }

  const structural = validateSldPreflightOpenstyle(trimmed).map(zhIssue);
  // openstyle 的 "ok" 只在它自身规则全过时给出；这里若已经有 XML 解析错误，把 ok 剔掉。
  if (issues.length > 0) {
    return issues.concat(structural.filter((i) => i.severity !== "ok"));
  }
  return issues.concat(structural);
}
