import type { AppLocale } from "../i18n/locale.ts";
import { instantOpenStylePresets, type OpenStyleMapBundle } from "../features/instant-demo/openstyle-map.ts";

export interface LocalizedText {
  "zh-CN": string;
  "en-US": string;
}

export interface MapWorkThumbnail {
  before: string;
  after: string;
  renderer: "openstyle-static-svg";
  datasetRef: string;
  styleRef: string;
}

export interface MapWork {
  id: string;
  slug: string;
  title: LocalizedText;
  description: LocalizedText;
  location: LocalizedText;
  author: { kind: "official"; name: LocalizedText };
  tags: LocalizedText[];
  featured: boolean;
  presetId: string;
  bundle: OpenStyleMapBundle;
  thumbnail: MapWorkThumbnail;
}

const presetById = new Map(instantOpenStylePresets.map((preset) => [preset.id, preset]));
const datasetRef = "osm://shanghai-center-2026-08-21";

function localized(zh: string, en: string): LocalizedText {
  return { "zh-CN": zh, "en-US": en };
}

function createWork(input: Omit<MapWork, "bundle" | "thumbnail" | "author">): MapWork {
  const preset = presetById.get(input.presetId);
  if (!preset) throw new Error(`Unknown official work preset: ${input.presetId}`);
  return {
    ...input,
    author: { kind: "official", name: localized("GeoStyle 官方", "GeoStyle Official") },
    bundle: preset.bundle,
    thumbnail: {
      before: "/work-thumbnails/shanghai-baseline.webp",
      after: `/work-thumbnails/${input.presetId}.webp`,
      renderer: "openstyle-static-svg",
      datasetRef,
      styleRef: `openstyle://${preset.bundle.id}`,
    },
  };
}

export const officialWorks: MapWork[] = [
  createWork({
    id: "work-shanghai-government",
    slug: "shanghai-civic-grid",
    presetId: "government",
    title: localized("上海 · 政务脉络", "Shanghai · Civic Grid"),
    description: localized("深色政务大屏制图，突出主干路、黄浦江与核心城市骨架。", "A restrained civic dashboard emphasizing primary roads, the Huangpu River, and the urban structure."),
    location: localized("上海 · 外滩—陆家嘴", "Shanghai · Bund—Lujiazui"),
    tags: [localized("政务", "Civic"), localized("路网", "Roads"), localized("大屏", "Dashboard")],
    featured: true,
  }),
  createWork({
    id: "work-shanghai-calm-light",
    slug: "shanghai-clear-day",
    presetId: "apple-light",
    title: localized("上海 · 清朗城市", "Shanghai · Clear Day"),
    description: localized("低噪声浅色地图，弱化建筑纹理，保留清晰道路和水面层次。", "A low-noise light map with quiet buildings, legible roads, and calm water hierarchy."),
    location: localized("上海 · 中心城区", "Shanghai · City Center"),
    tags: [localized("浅色", "Light"), localized("城市", "Urban"), localized("通用", "General")],
    featured: true,
  }),
  createWork({
    id: "work-shanghai-swiss",
    slug: "bund-editorial-atlas",
    presetId: "swiss",
    title: localized("外滩 · 编辑地图", "The Bund · Editorial Atlas"),
    description: localized("纸张色底图、红色主路和清晰文字层级构成的编辑制图风格。", "An editorial map language built from paper tones, red primary roads, and disciplined hierarchy."),
    location: localized("上海 · 黄浦江两岸", "Shanghai · Huangpu River"),
    tags: [localized("编辑", "Editorial"), localized("瑞士", "Swiss"), localized("地图集", "Atlas")],
    featured: true,
  }),
  createWork({
    id: "work-shanghai-night-pulse",
    slug: "shanghai-night-pulse",
    presetId: "night-pulse",
    title: localized("上海 · 夜间脉络", "Shanghai · Night Pulse"),
    description: localized("霓虹主路与青色水系构成高对比夜间城市视觉。", "A high-contrast night map shaped by neon roads and cyan waterways."),
    location: localized("上海 · 外滩—陆家嘴", "Shanghai · Bund—Lujiazui"),
    tags: [localized("夜间", "Night"), localized("科技", "Technology"), localized("路网", "Roads")],
    featured: true,
  }),
  createWork({
    id: "work-shanghai-minimal-gray",
    slug: "shanghai-quiet-grid",
    presetId: "minimal-gray",
    title: localized("上海 · 安静网格", "Shanghai · Quiet Grid"),
    description: localized("低饱和灰阶地图，只留下必要道路、水系和城市结构。", "A desaturated map retaining only essential roads, water, and urban form."),
    location: localized("上海 · 中心城区", "Shanghai · City Center"),
    tags: [localized("极简", "Minimal"), localized("灰阶", "Monochrome"), localized("底图", "Basemap")],
    featured: false,
  }),
];

export function workText(value: LocalizedText, locale: AppLocale) {
  return value[locale];
}

export function findWork(workId: string | undefined) {
  return officialWorks.find((work) => work.id === workId || work.slug === workId);
}
