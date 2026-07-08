/**
 * GeoServer 业务接口层。
 * - 纯函数：所有接口都接 GeoServerCredential 参数，不依赖 Pinia store
 * - 类型映射：把 GeoServer REST 的原始 JSON 转成项目内类型（Layer/Workspace/StyleAsset）
 * - 错误处理：非 2xx 直接抛 Error，由调用方决定 UI 提示
 */

import type { GeomKind, Layer, Workspace } from "@/types";
import {
  renameResource,
  request,
  requestBinary,
  type GeoServerCredential,
  type GeoServerRequestArgs,
} from "./geoserver";

// ========== 通用工具 ==========

type MaybeArray<T> = T | T[];

/**
 * GeoServer REST JSON 列表归一化：
 * 当列表只有 1 个元素时，GeoServer 会返回单个对象而非数组（如单样式时
 * `styles.style` = {name,href} 而非 [{...}]）。统一转成数组，避免 .map/.find 报错。
 */
function asArray<T>(v: T | T[] | null | undefined): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

async function jsonRequest<T>(
  credential: GeoServerCredential,
  args: Omit<GeoServerRequestArgs, "credential">,
): Promise<T> {
  const resp = await request({ ...args, credential });
  if (!resp.ok) {
    throw new Error(
      `GeoServer ${args.method} ${args.path} → HTTP ${resp.status}\n${resp.body.slice(0, 300)}`,
    );
  }
  if (!resp.body) return undefined as unknown as T;
  try {
    return JSON.parse(resp.body) as T;
  } catch {
    throw new Error(`GeoServer 响应非 JSON：${resp.body.slice(0, 200)}`);
  }
}

async function textRequest(
  credential: GeoServerCredential,
  args: Omit<GeoServerRequestArgs, "credential">,
): Promise<string> {
  const resp = await request({ ...args, credential });
  if (!resp.ok) {
    throw new Error(
      `GeoServer ${args.method} ${args.path} → HTTP ${resp.status}\n${resp.body.slice(0, 300)}`,
    );
  }
  return resp.body;
}

// ========== Workspaces ==========

interface RawWorkspaces {
  workspaces?: { workspace?: MaybeArray<{ name: string; href: string }> };
}

export async function listWorkspaces(cred: GeoServerCredential): Promise<Workspace[]> {
  const data = await jsonRequest<RawWorkspaces>(cred, {
    method: "GET",
    path: "/rest/workspaces.json",
  });
  const list = asArray(data.workspaces?.workspace);
  return list.map((w) => ({ name: w.name, layerIds: [] }));
}

// ========== Layers ==========

interface RawLayersByWs {
  layers?: { layer?: MaybeArray<{ name: string; href: string }> };
}

interface RawLayer {
  layer?: {
    name: string;
    type?: string;
    defaultStyle?: { name: string };
    styles?: { style?: MaybeArray<{ name: string }> };
    resource?: { name?: string; href?: string };
  };
}

interface RawFeatureType {
  featureType?: {
    name: string;
    srs?: string;
    abstract?: string;
    title?: string;
    attributes?: { attribute?: MaybeArray<{ name: string; binding: string }> };
    latLonBoundingBox?: { minx: number; miny: number; maxx: number; maxy: number };
    nativeBoundingBox?: { minx: number; miny: number; maxx: number; maxy: number };
  };
}

interface RawCoverage {
  coverage?: {
    name: string;
    srs?: string;
    abstract?: string;
    title?: string;
    latLonBoundingBox?: { minx: number; miny: number; maxx: number; maxy: number };
  };
}

function geomFromBinding(binding: string): GeomKind {
  const b = binding.toLowerCase();
  if (b.includes("point")) return "Point";
  if (b.includes("line") || b.includes("curve")) return "Line";
  if (b.includes("polygon") || b.includes("surface")) return "Polygon";
  return "Polygon";
}

function fieldTypeFromBinding(binding: string): string {
  const last = binding.split(".").pop() ?? binding;
  return last;
}

export interface LayerSummary {
  name: string;
  href: string;
}

export async function listLayersOfWorkspace(
  cred: GeoServerCredential,
  ws: string,
): Promise<LayerSummary[]> {
  const data = await jsonRequest<RawLayersByWs>(cred, {
    method: "GET",
    path: `/rest/workspaces/${encodeURIComponent(ws)}/layers.json`,
  });
  return asArray(data.layers?.layer);
}

export async function getLayerDetail(
  cred: GeoServerCredential,
  ws: string,
  name: string,
): Promise<Layer> {
  const data = await jsonRequest<RawLayer>(cred, {
    method: "GET",
    path: `/rest/workspaces/${encodeURIComponent(ws)}/layers/${encodeURIComponent(name)}.json`,
  });
  const l = data.layer;
  if (!l) throw new Error(`图层 ${ws}:${name} 不存在`);

  let geom: GeomKind = "Polygon";
  let crs = "EPSG:4326";
  let description = "";
  let fields: Layer["fields"] = [];
  let bbox: Layer["bbox"] | undefined;

  const resHref = l.resource?.href ?? "";
  if (resHref) {
    // GeoServer 返回的 href 是绝对 URL，提取 /rest/... 路径
    const m = resHref.match(/\/rest\/[^?#]+/);
    if (m) {
      let path = m[0];
      // 强制 .json
      path = path.replace(/\.xml$/, ".json");
      if (!path.endsWith(".json")) path += ".json";

      if (path.includes("/featuretypes/")) {
        const ft = await jsonRequest<RawFeatureType>(cred, { method: "GET", path });
        crs = ft.featureType?.srs ?? crs;
        description = ft.featureType?.abstract ?? ft.featureType?.title ?? "";
        const attrs = asArray(ft.featureType?.attributes?.attribute);
        const geomAttr = attrs.find((a) =>
          a.binding?.startsWith("org.locationtech.jts.geom."),
        );
        if (geomAttr) geom = geomFromBinding(geomAttr.binding);
        fields = attrs
          .filter((a) => !a.binding?.startsWith("org.locationtech.jts.geom."))
          .map((a) => ({
            name: a.name,
            type: fieldTypeFromBinding(a.binding),
            example: "—",
            desc: "—",
            aiUsable: true,
          }));
        const b = ft.featureType?.latLonBoundingBox;
        if (b) bbox = [b.minx, b.miny, b.maxx, b.maxy];
      } else if (path.includes("/coverages/")) {
        const cv = await jsonRequest<RawCoverage>(cred, { method: "GET", path });
        crs = cv.coverage?.srs ?? crs;
        description = cv.coverage?.abstract ?? cv.coverage?.title ?? "";
        geom = "Raster";
        const b = cv.coverage?.latLonBoundingBox;
        if (b) bbox = [b.minx, b.miny, b.maxx, b.maxy];
      }
    }
  }

  return {
    id: `${ws}:${name}`,
    name,
    workspace: ws,
    geom,
    status: "published",
    defaultStyle: l.defaultStyle?.name,
    altStyles: asArray(l.styles?.style).map((s) => s.name),
    featureCount: 0,
    updatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    crs,
    description: description || undefined,
    fields,
    bbox,
  };
}

/** 拉取所有 workspace + 所有 layer 详情。会发 N+M 个请求，量大时可改为按需懒加载。 */
export async function listAllLayers(
  cred: GeoServerCredential,
): Promise<{ workspaces: Workspace[]; layers: Layer[] }> {
  const wss = await listWorkspaces(cred);
  const layers: Layer[] = [];
  for (const ws of wss) {
    let items: LayerSummary[] = [];
    try {
      items = await listLayersOfWorkspace(cred, ws.name);
    } catch (e) {
      console.warn(`[geoserver-api] list layers of ${ws.name} failed`, e);
      continue;
    }
    for (const it of items) {
      try {
        const detail = await getLayerDetail(cred, ws.name, it.name);
        layers.push(detail);
        ws.layerIds.push(detail.id);
      } catch (e) {
        console.warn(`[geoserver-api] detail ${ws.name}:${it.name} failed`, e);
      }
    }
  }
  return { workspaces: wss, layers };
}

// ========== Styles ==========

interface RawStyles {
  styles?: { style?: MaybeArray<{ name: string; href: string }> };
}

export interface StyleSummary {
  name: string;
  workspace: string;
}

export async function listStyles(
  cred: GeoServerCredential,
  ws?: string,
): Promise<StyleSummary[]> {
  const path = ws
    ? `/rest/workspaces/${encodeURIComponent(ws)}/styles.json`
    : `/rest/styles.json`;
  const data = await jsonRequest<RawStyles>(cred, { method: "GET", path });
  const list = asArray(data.styles?.style);
  return list.map((s) => ({ name: s.name, workspace: ws ?? "" }));
}

export async function getStyleBody(
  cred: GeoServerCredential,
  ws: string | undefined,
  name: string,
): Promise<string> {
  const path = ws
    ? `/rest/workspaces/${encodeURIComponent(ws)}/styles/${encodeURIComponent(name)}.sld`
    : `/rest/styles/${encodeURIComponent(name)}.sld`;
  return textRequest(cred, {
    method: "GET",
    path,
    headers: { Accept: "application/vnd.ogc.sld+xml" },
  });
}

export async function putStyleBody(
  cred: GeoServerCredential,
  ws: string | undefined,
  name: string,
  sld: string,
): Promise<void> {
  const path = ws
    ? `/rest/workspaces/${encodeURIComponent(ws)}/styles/${encodeURIComponent(name)}`
    : `/rest/styles/${encodeURIComponent(name)}`;
  await textRequest(cred, {
    method: "PUT",
    path,
    raw_body: sld,
    headers: { "Content-Type": "application/vnd.ogc.sld+xml" },
  });
}

/**
 * 创建新样式占位：POST /rest/styles  body 仅 name + filename
 * 创建后需要再 PUT body 写入 SLD 内容（见 putStyleBody）
 */
export async function createStyle(
  cred: GeoServerCredential,
  ws: string | undefined,
  name: string,
  initialSld?: string,
): Promise<void> {
  const listPath = ws
    ? `/rest/workspaces/${encodeURIComponent(ws)}/styles`
    : `/rest/styles`;
  const body = `<style><name>${name}</name><filename>${name}.sld</filename></style>`;
  await textRequest(cred, {
    method: "POST",
    path: listPath,
    raw_body: body,
    headers: { "Content-Type": "application/xml" },
  });
  if (initialSld) {
    await putStyleBody(cred, ws, name, initialSld);
  }
}

/** 删除样式（默认 purge 物理文件 + 解绑所有引用）。 */
export async function deleteStyle(
  cred: GeoServerCredential,
  ws: string | undefined,
  name: string,
  opts?: { purge?: boolean; recurse?: boolean },
): Promise<void> {
  const path = ws
    ? `/rest/workspaces/${encodeURIComponent(ws)}/styles/${encodeURIComponent(name)}`
    : `/rest/styles/${encodeURIComponent(name)}`;
  await textRequest(cred, {
    method: "DELETE",
    path,
    query: {
      purge: String(opts?.purge ?? true),
      recurse: String(opts?.recurse ?? true),
    },
  });
}

// ========== Resource API / Icons ==========

const iconExtPattern = /\.(svg|png|jpg|jpeg|gif|webp)$/i;

export interface IconResourceSummary {
  name: string;
  workspace?: string;
  path: string;
  href?: string;
}

export function iconCategoryId(workspace?: string): string {
  return workspace ? `workspace:${workspace}` : "global";
}

export function workspaceFromIconCategory(category: string): string | undefined {
  return category.startsWith("workspace:") ? category.slice("workspace:".length) : undefined;
}

export function iconResourcePath(workspace: string | undefined, fileName?: string): string {
  const base = workspace
    ? `/rest/resource/workspaces/${encodeURIComponent(workspace)}/styles/icons`
    : "/rest/resource/styles/icons";
  return fileName ? `${base}/${encodeURIComponent(fileName)}` : base;
}

function decodeHtmlText(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseResourceDirectoryHtml(html: string, workspace?: string): IconResourceSummary[] {
  const out: IconResourceSummary[] = [];
  const re = /<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const href = decodeHtmlText(m[1] ?? "");
    const name = decodeHtmlText(m[2] ?? "").trim();
    if (!iconExtPattern.test(name)) continue;
    out.push({
      name,
      workspace,
      path: iconResourcePath(workspace, name),
      href,
    });
  }
  return out;
}

export async function listIconResources(
  cred: GeoServerCredential,
  workspace?: string,
): Promise<IconResourceSummary[]> {
  const path = iconResourcePath(workspace);
  const resp = await request({
    credential: cred,
    method: "GET",
    path,
    headers: { Accept: "text/html,application/xhtml+xml" },
  });
  if (resp.status === 404) return [];
  if (!resp.ok) {
    throw new Error(`GeoServer GET ${path} → HTTP ${resp.status}\n${resp.body.slice(0, 300)}`);
  }
  return parseResourceDirectoryHtml(resp.body, workspace);
}

export async function deleteIconResource(
  cred: GeoServerCredential,
  workspace: string | undefined,
  fileName: string,
): Promise<void> {
  const path = iconResourcePath(workspace, fileName);
  const resp = await request({ credential: cred, method: "DELETE", path });
  if (!resp.ok && resp.status !== 404) {
    throw new Error(`GeoServer DELETE ${path} → HTTP ${resp.status}\n${resp.body.slice(0, 300)}`);
  }
}

export async function renameIconResource(
  cred: GeoServerCredential,
  workspace: string | undefined,
  oldName: string,
  newName: string,
): Promise<void> {
  if (!iconExtPattern.test(newName)) {
    throw new Error("新文件名必须以 svg/png/jpg/jpeg/gif/webp 结尾");
  }
  const resp = await renameResource({
    credential: cred,
    old_path: iconResourcePath(workspace, oldName),
    new_path: iconResourcePath(workspace, newName),
  });
  if (!resp.ok) {
    throw new Error(`GeoServer rename ${oldName} → ${newName} 失败：HTTP ${resp.status}\n${resp.body.slice(0, 300)}`);
  }
}

// ========== Layer ↔ Style 绑定 ==========

/**
 * 把图层的默认样式改为指定 style。
 * - style 在某 workspace 下用 `ws:name`；全局 style 直接用 `name`。
 * - 同时可选追加备用样式列表（覆盖现有 styles 列表）。
 */
export async function setLayerStyles(
  cred: GeoServerCredential,
  ws: string,
  layer: string,
  defaultStyle: { name: string; workspace?: string },
  altStyles?: { name: string; workspace?: string }[],
): Promise<void> {
  const fq = (s: { name: string; workspace?: string }) =>
    s.workspace ? `${s.workspace}:${s.name}` : s.name;
  const body: Record<string, unknown> = {
    layer: {
      defaultStyle: { name: fq(defaultStyle) },
      ...(altStyles
        ? { styles: { style: altStyles.map((s) => ({ name: fq(s) })) } }
        : {}),
    },
  };
  await jsonRequest(cred, {
    method: "PUT",
    path: `/rest/workspaces/${encodeURIComponent(ws)}/layers/${encodeURIComponent(layer)}`,
    body,
    headers: { "Content-Type": "application/json" },
  });
}

// ========== WMS / Legend URL 构建 ==========

export interface WmsGetMapOptions {
  style?: string;
  bbox?: [number, number, number, number];
  cacheBust?: string;
  width?: number;
  height?: number;
  srs?: string;
  format?: string;
  transparent?: boolean;
}

export function buildWmsGetMapQuery(
  layer: string,
  opts?: WmsGetMapOptions,
): Record<string, string> {
  const bbox = opts?.bbox ?? [-180, -90, 180, 90];
  const query: Record<string, string> = {
    service: "WMS",
    version: "1.1.1",
    request: "GetMap",
    layers: layer,
    bbox: bbox.join(","),
    width: String(opts?.width ?? 800),
    height: String(opts?.height ?? 500),
    srs: opts?.srs ?? "EPSG:4326",
    format: opts?.format ?? "image/png",
    transparent: String(opts?.transparent ?? true),
  };
  if (opts?.style) query.styles = opts.style;
  if (opts?.cacheBust) query._cb = opts.cacheBust;
  return query;
}

/**
 * 构造 WMS 1.1.1 GetMap URL。前端可直接放进 `<img :src>` 渲染。
 * 不带认证；要求 GeoServer 该图层允许匿名读（默认 admin 装机即可）。
 */
export function buildWmsGetMapUrl(
  baseUrl: string,
  layer: string,
  opts?: WmsGetMapOptions,
): string {
  const params = new URLSearchParams(buildWmsGetMapQuery(layer, opts));
  return `${baseUrl.replace(/\/+$/, "")}/wms?${params.toString()}`;
}

export async function fetchWmsGetMapDataUrl(
  cred: GeoServerCredential,
  layer: string,
  opts?: WmsGetMapOptions,
): Promise<string> {
  const resp = await requestBinary({
    credential: cred,
    method: "GET",
    path: "/wms",
    query: buildWmsGetMapQuery(layer, opts),
    headers: { Accept: opts?.format ?? "image/png" },
    timeout_ms: 30_000,
  });
  if (!resp.ok) {
    throw new Error(`GeoServer WMS GetMap failed: HTTP ${resp.status}`);
  }
  return `data:${resp.content_type ?? opts?.format ?? "image/png"};base64,${resp.body_base64}`;
}

export async function fetchWmsUrlAsDataUrl(
  cred: GeoServerCredential,
  wmsUrl: string,
  opts?: { format?: string; usePost?: boolean },
): Promise<string> {
  const url = new URL(wmsUrl);
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  // Rust build_url 会把 base_url + path 直接拼；如果 wmsUrl 已经包含 base_url 的路径
  // 前缀（比如 base=http://host/geoserver，url.pathname=/geoserver/wms），会得到
  // /geoserver/geoserver/wms → 404。这里剥掉重复的前缀。
  let path = url.pathname;
  try {
    const baseUrl = new URL(cred.base_url);
    const basePath = baseUrl.pathname.replace(/\/+$/, "");
    if (basePath && path.startsWith(basePath + "/")) {
      path = path.slice(basePath.length);
    } else if (basePath && path === basePath) {
      path = "/";
    }
  } catch {
    // base_url 不是合法 URL 就不处理
  }

  // POST 分支：SLD_BODY 一律走 POST（不管长度）——它天生就适合放 body，且很容易撞
  // 服务器 URL 长度上限（GeoServer/Tomcat 默认 8KB）。其它情况保持 GET 兼容缓存。
  const hasSldBody = "SLD_BODY" in query || "sld_body" in query;
  const shouldPost = opts?.usePost ?? (hasSldBody || url.toString().length > 4000);

  const resp = shouldPost
    ? await requestBinary({
        credential: cred,
        method: "POST",
        path,
        raw_body: new URLSearchParams(query).toString(),
        headers: {
          Accept: opts?.format ?? query.FORMAT ?? query.format ?? "image/png",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        timeout_ms: 30_000,
      })
    : await requestBinary({
        credential: cred,
        method: "GET",
        path,
        query,
        headers: { Accept: opts?.format ?? query.FORMAT ?? query.format ?? "image/png" },
        timeout_ms: 30_000,
      });
  if (!resp.ok) {
    throw new Error(`GeoServer WMS image failed: HTTP ${resp.status}`);
  }
  return `data:${resp.content_type ?? opts?.format ?? query.FORMAT ?? query.format ?? "image/png"};base64,${resp.body_base64}`;
}

export function buildLegendUrl(
  baseUrl: string,
  layer: string,
  style?: string,
  opts?: { width?: number; height?: number },
): string {
  const params = new URLSearchParams({
    service: "WMS",
    version: "1.1.1",
    request: "GetLegendGraphic",
    layer,
    format: "image/png",
    width: String(opts?.width ?? 16),
    height: String(opts?.height ?? 16),
  });
  if (style) params.set("style", style);
  return `${baseUrl.replace(/\/+$/, "")}/wms?${params.toString()}`;
}

// ========== GWC Cache ==========

export type GwcSeedType = "seed" | "reseed" | "truncate";

export interface GwcSeedRequestInput {
  layerFq: string;
  type: GwcSeedType;
  zoomStart?: number;
  zoomStop?: number;
  gridSet?: string;
  format?: string;
  threadCount?: number;
  bounds?: [number, number, number, number];
  parameters?: Record<string, string>;
}

export interface TruncateInput {
  workspace: string;
  layer: string;
  zoomStart?: number;
  zoomStop?: number;
  gridSet?: string;
  format?: string;
}

function xmlEscape(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function seedRequestXml(input: GwcSeedRequestInput): string {
  const bounds = input.bounds
    ? `
  <bounds>
    <coords>
      <double>${xmlEscape(input.bounds[0])}</double>
      <double>${xmlEscape(input.bounds[1])}</double>
      <double>${xmlEscape(input.bounds[2])}</double>
      <double>${xmlEscape(input.bounds[3])}</double>
    </coords>
  </bounds>`
    : "";
  const params = input.parameters && Object.keys(input.parameters).length > 0
    ? `
  <parameters>${Object.entries(input.parameters)
    .map(([k, v]) => `
    <entry>
      <string>${xmlEscape(k)}</string>
      <string>${xmlEscape(v)}</string>
    </entry>`)
    .join("")}
  </parameters>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<seedRequest>
  <name>${xmlEscape(input.layerFq)}</name>${bounds}
  <gridSetId>${xmlEscape(input.gridSet ?? "EPSG:900913")}</gridSetId>
  <zoomStart>${xmlEscape(input.zoomStart ?? 0)}</zoomStart>
  <zoomStop>${xmlEscape(input.zoomStop ?? 14)}</zoomStop>
  <format>${xmlEscape(input.format ?? "image/png")}</format>
  <type>${xmlEscape(input.type)}</type>
  <threadCount>${xmlEscape(input.threadCount ?? 1)}</threadCount>${params}
</seedRequest>`;
}

export async function submitGwcSeedTask(
  cred: GeoServerCredential,
  input: GwcSeedRequestInput,
): Promise<void> {
  await textRequest(cred, {
    method: "POST",
    path: `/gwc/rest/seed/${encodeURIComponent(input.layerFq)}.xml`,
    raw_body: seedRequestXml(input),
    headers: { "Content-Type": "application/xml" },
    timeout_ms: 60_000,
  });
}

export async function truncateLayerCache(
  cred: GeoServerCredential,
  input: TruncateInput,
): Promise<void> {
  await submitGwcSeedTask(cred, {
    layerFq: `${input.workspace}:${input.layer}`,
    type: "truncate",
    gridSet: input.gridSet,
    zoomStart: input.zoomStart,
    zoomStop: input.zoomStop,
    format: input.format,
    threadCount: 1,
  });
}

export async function seedLayerCache(
  cred: GeoServerCredential,
  input: Omit<GwcSeedRequestInput, "type">,
): Promise<void> {
  await submitGwcSeedTask(cred, { ...input, type: "seed" });
}

export async function reseedLayerCache(
  cred: GeoServerCredential,
  input: Omit<GwcSeedRequestInput, "type">,
): Promise<void> {
  await submitGwcSeedTask(cred, { ...input, type: "reseed" });
}

interface RawGwcSeedTasks {
  "long-array-array"?: unknown;
}

export type GwcSeedStatusCode = -1 | 0 | 1 | 2;

export interface GwcSeedTaskRow {
  processed: number;
  total: number;
  remainingSeconds: number;
  taskId: number;
  statusCode: GwcSeedStatusCode;
  status: "aborted" | "pending" | "running" | "done";
}

function seedStatus(code: number): GwcSeedTaskRow["status"] {
  if (code === -1) return "aborted";
  if (code === 0) return "pending";
  if (code === 2) return "done";
  return "running";
}

function parseGwcSeedRows(raw: unknown): GwcSeedTaskRow[] {
  if (!Array.isArray(raw)) return [];
  const rows = Array.isArray(raw[0]) ? raw : [raw];
  return rows
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => {
      const statusCode = Number(row[4] ?? 0) as GwcSeedStatusCode;
      return {
        processed: Number(row[0] ?? 0),
        total: Number(row[1] ?? 0),
        remainingSeconds: Number(row[2] ?? 0),
        taskId: Number(row[3] ?? 0),
        statusCode,
        status: seedStatus(statusCode),
      };
    });
}

export async function getGwcSeedTasks(
  cred: GeoServerCredential,
  layerFq?: string,
): Promise<GwcSeedTaskRow[]> {
  const path = layerFq
    ? `/gwc/rest/seed/${encodeURIComponent(layerFq)}.json`
    : "/gwc/rest/seed.json";
  const data = await jsonRequest<RawGwcSeedTasks>(cred, { method: "GET", path });
  return parseGwcSeedRows(data["long-array-array"]);
}

export async function killGwcSeedTasks(
  cred: GeoServerCredential,
  layerFq?: string,
  scope: "running" | "pending" | "all" = "all",
): Promise<void> {
  const path = layerFq
    ? `/gwc/rest/seed/${encodeURIComponent(layerFq)}`
    : "/gwc/rest/seed";
  await textRequest(cred, {
    method: "POST",
    path,
    raw_body: `kill_all=${encodeURIComponent(scope)}`,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
}

interface RawGwcLayers {
  layers?: { layer?: { name: string; href?: string }[] | { name: string; href?: string } };
}

export interface GwcLayerSummary {
  name: string;
  workspace?: string;
  bare: string;
}

/** 列出 GWC 已注册的图层（不含 GridSet/Zoom，详细数据需要再请求每个 layer.xml） */
export async function listGwcLayers(cred: GeoServerCredential): Promise<GwcLayerSummary[]> {
  const data = await jsonRequest<RawGwcLayers>(cred, {
    method: "GET",
    path: "/gwc/rest/layers.json",
  });
  const arr = data.layers?.layer;
  const list = Array.isArray(arr) ? arr : arr ? [arr] : [];
  return list.map((l) => {
    const idx = l.name.indexOf(":");
    if (idx >= 0) {
      return { name: l.name, workspace: l.name.slice(0, idx), bare: l.name.slice(idx + 1) };
    }
    return { name: l.name, bare: l.name };
  });
}

interface RawGwcLayerDetail {
  GeoServerLayer?: {
    name?: string;
    enabled?: boolean;
    gridSubsets?: { gridSubset?: Array<{ gridSetName: string; zoomStart?: number; zoomStop?: number }> | { gridSetName: string; zoomStart?: number; zoomStop?: number } };
    mimeFormats?: { string?: string[] | string };
  };
}

export interface GwcLayerDetail {
  name: string;
  enabled: boolean;
  gridSets: { name: string; zoomStart: number; zoomStop: number }[];
  formats: string[];
}

export async function getGwcLayerDetail(
  cred: GeoServerCredential,
  layerFq: string,
): Promise<GwcLayerDetail> {
  const data = await jsonRequest<RawGwcLayerDetail>(cred, {
    method: "GET",
    path: `/gwc/rest/layers/${encodeURIComponent(layerFq)}.json`,
  });
  const g = data.GeoServerLayer ?? {};
  const gsRaw = g.gridSubsets?.gridSubset;
  const gsList = Array.isArray(gsRaw) ? gsRaw : gsRaw ? [gsRaw] : [];
  const fmtRaw = g.mimeFormats?.string;
  const fmtList = Array.isArray(fmtRaw) ? fmtRaw : fmtRaw ? [fmtRaw] : [];
  return {
    name: g.name ?? layerFq,
    enabled: g.enabled !== false,
    gridSets: gsList.map((s) => ({
      name: s.gridSetName,
      zoomStart: s.zoomStart ?? 0,
      zoomStop: s.zoomStop ?? 14,
    })),
    formats: fmtList,
  };
}

interface RawAboutVersion {
  about?: { resource?: Array<{ "@name"?: string; name?: string; Version?: string; version?: string }> };
}

export interface GeoServerVersion {
  name: string;
  version: string;
}

export async function getGeoServerVersion(cred: GeoServerCredential): Promise<GeoServerVersion[]> {
  const data = await jsonRequest<RawAboutVersion>(cred, {
    method: "GET",
    path: "/rest/about/version.json",
  });
  const list = data.about?.resource ?? [];
  return list.map((r) => ({
    name: r["@name"] ?? r.name ?? "?",
    version: r.Version ?? r.version ?? "?",
  }));
}

interface RawSystemStatus {
  metrics?: {
    metric?: Array<{ name?: string; value?: string | number; identifier?: string; description?: string }>;
  };
}

export interface SystemStatusMetric {
  name: string;
  value: string;
  description?: string;
}

/** GeoServer monitor 插件提供的系统状态。如果未启用插件会返回空数组。 */
export async function getSystemStatus(cred: GeoServerCredential): Promise<SystemStatusMetric[]> {
  try {
    const data = await jsonRequest<RawSystemStatus>(cred, {
      method: "GET",
      path: "/rest/about/system-status.json",
    });
    const list = data.metrics?.metric ?? [];
    return list.map((m) => ({
      name: m.name ?? m.identifier ?? "?",
      value: String(m.value ?? ""),
      description: m.description,
    }));
  } catch {
    return [];
  }
}

interface RawAttribute {
  name: string;
  binding?: string;
  nillable?: boolean;
  minOccurs?: number;
  maxOccurs?: number;
}
interface RawDescribeFeatureType {
  featureTypes?: Array<{ typeName: string; properties: RawAttribute[] }>;
}

export interface FeatureSchema {
  typeName: string;
  attributes: { name: string; type: string; nillable: boolean }[];
}

/** DescribeFeatureType (WFS 2.0) - JSON */
export async function describeFeatureType(
  cred: GeoServerCredential,
  workspace: string,
  layer: string,
): Promise<FeatureSchema> {
  const url = `/wfs?service=WFS&version=2.0.0&request=DescribeFeatureType&typeNames=${encodeURIComponent(`${workspace}:${layer}`)}&outputFormat=application/json`;
  const data = await jsonRequest<RawDescribeFeatureType>(cred, {
    method: "GET",
    path: url,
  });
  const ft = data.featureTypes?.[0];
  return {
    typeName: ft?.typeName ?? `${workspace}:${layer}`,
    attributes: (ft?.properties ?? []).map((a) => ({
      name: a.name,
      type: (a.binding || "").replace(/^.*\./, ""),
      nillable: a.nillable ?? true,
    })),
  };
}

interface RawGetPropertyValue {
  values?: Array<{ value: unknown }>;
}

/** WFS 2.0 GetPropertyValue - 拉某字段的所有取值（用于分类配图） */
export async function getUniqueValues(
  cred: GeoServerCredential,
  workspace: string,
  layer: string,
  field: string,
  limit = 50,
): Promise<(string | number)[]> {
  const url = `/wfs?service=WFS&version=2.0.0&request=GetPropertyValue&typeNames=${encodeURIComponent(
    `${workspace}:${layer}`,
  )}&valueReference=${encodeURIComponent(field)}&count=${limit}&outputFormat=application/json`;
  const data = await jsonRequest<RawGetPropertyValue>(cred, {
    method: "GET",
    path: url,
  });
  const vs = (data.values ?? []).map((x) => x.value as string | number);
  return Array.from(new Set(vs));
}

interface RawFeatureCollection {
  features?: Array<{ properties?: Record<string, unknown> }>;
}

/** WFS 2.0 GetFeature - sample real feature properties for AI style context. */
export async function fetchFeatureSamples(
  cred: GeoServerCredential,
  workspace: string,
  layer: string,
  limit = 8,
): Promise<Record<string, unknown>[]> {
  const url = `/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(
    `${workspace}:${layer}`,
  )}&count=${limit}&outputFormat=${encodeURIComponent("application/json")}`;
  const data = await jsonRequest<RawFeatureCollection>(cred, {
    method: "GET",
    path: url,
  });
  return (data.features ?? [])
    .map((feature) => feature.properties ?? {})
    .filter((properties) => Object.keys(properties).length > 0);
}
