/**
 * 项目共享业务类型定义。
 */

export type EnvKind = "dev" | "test" | "demo" | "prod";
export type ConnStatus = "unknown" | "ok" | "error" | "readonly" | "checking";
export type ConnTag = "default" | "current" | "lock" | undefined;

export interface Connection {
  id: string;
  name: string;
  baseUrl: string;
  username: string;
  env: EnvKind;
  status: ConnStatus;
  tag?: ConnTag;
  defaultWorkspace?: string;
  timeoutSec?: number;
  mode?: "rw" | "ro";
  /** 仅持久化非敏感字段；密码走 Tauri keyring */
  hasPassword?: boolean;
}

export type GeomKind = "Point" | "Line" | "Polygon" | "Raster";
export type LayerStatus = "published" | "draft" | "disabled";

export interface LayerField {
  name: string;
  type: string;
  example: string;
  desc: string;
  aiUsable: boolean;
}

export interface Layer {
  id: string;
  name: string;
  workspace: string;
  geom: GeomKind;
  status: LayerStatus;
  defaultStyle?: string;
  altStyles: string[];
  featureCount: number;
  updatedAt: string;
  crs: string;
  description?: string;
  fields: LayerField[];
  keyFields?: { label: string; field: string }[];
  /** WGS84 经纬度 BBox：[minX, minY, maxX, maxY] */
  bbox?: [number, number, number, number];
}

export interface Workspace {
  name: string;
  isDefault?: boolean;
  layerIds: string[];
}

export type StyleType = "SLD" | "YSLD" | "CSS" | "MBStyle";
export type StyleSource = "AI" | "Human" | "Import" | "Optimized";

export interface StyleRule {
  level: "high" | "mid" | "low";
  title: string;
  desc: string;
  color: string;
  size: number;
}

export interface StyleAsset {
  id: string;
  name: string;
  title?: string;
  type: StyleType;
  geom: GeomKind;
  source: StyleSource;
  workspace: string;
  boundLayer?: string;
  version: string;
  updatedAt: string;
  validated: boolean;
  rules?: StyleRule[];
  code?: string;
  boundLayers?: string[];
}

/**
 * AI 配图返回的结构化样式模型，编译后输出 SLD。
 * 类型定义已抽到 @openstyle/schema，这里 re-export 保持项目里 `@/types` 导入路径不变。
 */
export type {
  AnySymbolizer,
  ClassifyOp,
  LineSymbolizer,
  PointSymbolizer,
  PolygonSymbolizer,
  StyleLabel,
  StyleModel,
  StyleModelGeom,
  StyleModelValidation,
  StyleRuleClass,
} from "@openstyle/schema";

export interface AiCompleteRequest {
  apiUrl: string;
  apiKey?: string;
  apiFormat?: "openai-chat" | "anthropic-messages";
  model: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  temperature?: number;
  jsonMode?: boolean;
  timeoutSec?: number;
}

export interface AiCompleteResult {
  content: string;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  finishReason?: string;
}

export interface AiListModelsRequest {
  apiUrl: string;
  apiKey?: string;
  apiFormat?: "openai-chat" | "anthropic-messages";
}

export interface AiModelInfo {
  id: string;
  ownedBy?: string;
}

export interface IconAsset {
  id: string;
  name: string;
  file: string;
  category: string;
  status: "online" | "offline" | "alert";
  size: string;
  workspace?: string;
  resourcePath?: string;
  refStyles?: { name: string; workspace: string; tag: string }[];
}

export interface IconCategory {
  id: string;
  name: string;
  count: number;
}

export type PublishStatus = "success" | "failed";

export interface PublishRecord {
  id: string;
  time: string;
  layer: string;
  action: string;
  oldStyle: string;
  newStyle: string;
  operator: string;
  env: EnvKind;
  status: PublishStatus;
}

export type CacheStatus = "ok" | "pending" | "rebuilding";

export interface CacheItem {
  id: string;
  layer: string;
  layerFq?: string;
  workspace?: string;
  bareLayer?: string;
  gridSet: string;
  zoomRange: string;
  zoomStart?: number;
  zoomStop?: number;
  format?: string;
  formats?: string[];
  enabled?: boolean;
  status: CacheStatus;
  size: string;
  message?: string;
}

export interface CacheTask {
  id: string;
  title: string;
  percent: number;
  status: "running" | "done" | "failed";
  operator?: string;
  type?: "seed" | "reseed" | "truncate";
  layer?: string;
  layerFq?: string;
  gridSet?: string;
  format?: string;
  zoomStart?: number;
  zoomStop?: number;
  processed?: number;
  total?: number;
  remainingSeconds?: number;
  gwcTaskIds?: number[];
  rawStatus?: -1 | 0 | 1 | 2;
  startedAt?: string;
  updatedAt?: string;
  message?: string;
}

export interface AppSettings {
  ai: {
    vendor: string;
    model: string;
    apiUrl: string;
    apiKeySaved: boolean;
    output: string;
    temperature: number;
  };
  ui: {
    theme: string;
    baseMap: string;
    locale: string;
    proxy: string;
    logLevel: string;
    refreshSec: number;
  };
  policies: { key: string; label: string; on: boolean }[];
  roles: RoleDef[];
  scenes: SceneTemplate[];
}

export interface RoleDef {
  name: string;
  view: boolean;
  gen: boolean;
  test: boolean;
  prod: boolean;
  rollback: boolean;
  members: number;
}

export interface SceneTemplate {
  title: string;
  geom: "Point" | "Line" | "Polygon";
  desc: string;
  count: number;
}

export interface SystemStat {
  label: string;
  value: string | number;
  delta?: string;
}

export interface ServiceState {
  id: "geoserver" | "gwc" | "ai";
  name: string;
  version: string;
  uptime: string;
  cpu: number;
  mem: number;
  status: "running" | "warn" | "down";
}
