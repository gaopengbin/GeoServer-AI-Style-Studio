import { compileToOpenLayers, validateStyleModel } from "@openstyle/openlayers";
import type { StyleModel } from "@openstyle/schema";
import type { FeatureLike } from "ol/Feature";
import type { StyleFunction } from "ol/style/Style";

export interface OpenStyleLayerEntry {
  id: string;
  sourceLayers: string[];
  zIndex: number;
  model: StyleModel;
}

export interface OpenStyleMapBundle {
  id: string;
  title: string;
  intent: string;
  background: string;
  createdBy: "baseline" | "preset" | "agent";
  presetId?: string;
  agentRunId?: string;
  requiredSourceLayers?: string[];
  entries: OpenStyleLayerEntry[];
}

export interface InstantOpenStylePreset {
  id: string;
  title: string;
  bundle: OpenStyleMapBundle;
  swatches: [string, string, string];
}

interface PresetPalette {
  background: string;
  land: string;
  landStroke: string;
  water: string;
  waterStroke: string;
  building: string;
  buildingStroke: string;
  majorRoad: string;
  minorRoad: string;
  label: string;
  halo: string;
  poi: string;
}

function createPreset(id: string, title: string, intent: string, palette: PresetPalette): InstantOpenStylePreset {
  const bundle: OpenStyleMapBundle = {
    id: `openstyle-preset-${id}-v1`,
    title,
    intent,
    background: palette.background,
    createdBy: "preset",
    presetId: id,
    entries: [
      { id: "land", sourceLayers: ["landcover", "landuse", "park"], zIndex: 1, model: { name: `${id}_land`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.land, stroke: palette.landStroke, strokeWidth: 0.5 } } },
      { id: "water", sourceLayers: ["water"], zIndex: 2, model: { name: `${id}_water`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.water, stroke: palette.waterStroke, strokeWidth: 1 } } },
      { id: "waterway", sourceLayers: ["waterway"], zIndex: 3, model: { name: `${id}_waterway`, geom: "line", symbolizer: { kind: "line", stroke: palette.waterStroke, strokeWidth: 1.6, linecap: "round" } } },
      { id: "buildings", sourceLayers: ["building"], zIndex: 4, model: { name: `${id}_buildings`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.building, stroke: palette.buildingStroke, strokeWidth: 0.55 } } },
      {
        id: "roads", sourceLayers: ["transportation"], zIndex: 7,
        model: {
          name: `${id}_roads`, geom: "line",
          classification: {
            field: "class",
            classes: [{ label: "major", filter: { op: "in", value: ["motorway", "trunk", "primary", "secondary", "tertiary"] }, symbolizer: { kind: "line", stroke: palette.majorRoad, strokeWidth: 3.5, linecap: "round", linejoin: "round" } }],
            fallback: { kind: "line", stroke: palette.minorRoad, strokeWidth: 1.1, linecap: "round", linejoin: "round" },
          },
        },
      },
      {
        id: "road-labels", sourceLayers: ["transportation_name"], zIndex: 9,
        model: {
          name: `${id}_road_labels`, geom: "line",
          symbolizer: { kind: "line", stroke: "rgba(0,0,0,0)", strokeWidth: 0 },
          label: { field: "name", fontSize: 10.5, fontColor: palette.label, haloColor: palette.halo, haloWidth: 3, placement: { kind: "line", followLine: true, repeat: 190, spaceAround: 14 } },
        },
      },
      {
        id: "places", sourceLayers: ["place", "poi"], zIndex: 10,
        model: {
          name: `${id}_places`, geom: "point",
          symbolizer: { kind: "point", shape: "circle", fill: palette.poi, stroke: palette.halo, strokeWidth: 1, size: 4 },
          label: { field: "name", fontSize: 10.5, fontColor: palette.label, haloColor: palette.halo, haloWidth: 3 },
        },
      },
    ],
  };
  return { id, title, bundle, swatches: [palette.background, palette.majorRoad, palette.water] };
}

export interface OpenStyleCompileEvidence {
  validator: "@openstyle/schema";
  compiler: "@openstyle/openlayers";
  modelNames: string[];
  warnings: string[];
}

export interface CompiledOpenStyleMap {
  styleFunction: StyleFunction;
  evidence: OpenStyleCompileEvidence;
}

export const rawOpenStyleBundle: OpenStyleMapBundle = {
  id: "openstyle-raw-shanghai-v1",
  title: "原始制图基线",
  intent: "中性 GIS 基线，用于和 Agent 输出进行同数据、同视域比较。",
  background: "#eef2f6",
  createdBy: "baseline",
  entries: [
    { id: "land", sourceLayers: ["landcover", "landuse", "park"], zIndex: 1, model: { name: "baseline_land", geom: "polygon", symbolizer: { kind: "polygon", fill: "#e7ebee", stroke: "#d7dde2", strokeWidth: 0.4 } } },
    { id: "water", sourceLayers: ["water"], zIndex: 2, model: { name: "baseline_water", geom: "polygon", symbolizer: { kind: "polygon", fill: "#b8dce9", stroke: "#92c4d7", strokeWidth: 1 } } },
    { id: "waterway", sourceLayers: ["waterway"], zIndex: 3, model: { name: "baseline_waterway", geom: "line", symbolizer: { kind: "line", stroke: "#92c4d7", strokeWidth: 1.4 } } },
    { id: "buildings", sourceLayers: ["building"], zIndex: 4, model: { name: "baseline_buildings", geom: "polygon", symbolizer: { kind: "polygon", fill: "#d1d7dc", stroke: "#b9c2ca", strokeWidth: 0.6 } } },
    {
      id: "roads", sourceLayers: ["transportation"], zIndex: 7,
      model: {
        name: "baseline_roads", geom: "line",
        classification: {
          field: "class",
          classes: [{ label: "主干道路", filter: { op: "in", value: ["motorway", "trunk", "primary", "secondary", "tertiary"] }, symbolizer: { kind: "line", stroke: "#ffffff", strokeWidth: 3.2 } }],
          fallback: { kind: "line", stroke: "#bcc6cf", strokeWidth: 1.1 },
        },
      },
    },
    {
      id: "road-labels", sourceLayers: ["transportation_name"], zIndex: 9,
      model: {
        name: "baseline_road_labels", geom: "line",
        symbolizer: { kind: "line", stroke: "rgba(0,0,0,0)", strokeWidth: 0 },
        label: { field: "name", fontSize: 10, fontColor: "#586575", haloColor: "#ffffff", haloWidth: 3, placement: { kind: "line", followLine: true, repeat: 180 } },
      },
    },
    {
      id: "places", sourceLayers: ["place", "poi"], zIndex: 10,
      model: {
        name: "baseline_places", geom: "point",
        symbolizer: { kind: "point", shape: "circle", fill: "#64748b", stroke: "#ffffff", strokeWidth: 1, size: 4 },
        label: { field: "name", fontSize: 10, fontColor: "#526173", haloColor: "#ffffff", haloWidth: 3 },
      },
    },
  ],
};

export const instantOpenStylePresets: InstantOpenStylePreset[] = [
  createPreset("government", "Government Dashboard", "克制的政务大屏风格，突出主干道与水系，保持高可读性。", {
    background: "#091525", land: "#11233a", landStroke: "#1c3450", water: "#0d5876", waterStroke: "#38bdf8", building: "#1a3048", buildingStroke: "#294560", majorRoad: "#f8c15c", minorRoad: "#405a73", label: "#dbeafe", halo: "#091525", poi: "#67e8f9",
  }),
  createPreset("apple-light", "Calm Light", "明亮、克制、低噪声的消费级地图视觉，突出道路与水面。", {
    background: "#f4f6f2", land: "#edf2e7", landStroke: "#dce6d5", water: "#a8d8f0", waterStroke: "#7fc2e4", building: "#e4e6e1", buildingStroke: "#d1d5cf", majorRoad: "#ffffff", minorRoad: "#d7dad6", label: "#4b5563", halo: "#ffffff", poi: "#f59e0b",
  }),
  createPreset("swiss", "Swiss Editorial", "瑞士制图启发的纸张色、红色主路和清晰文字层级。", {
    background: "#f5f0e6", land: "#eee7d7", landStroke: "#ddd2bd", water: "#a7d8e8", waterStroke: "#69b7d1", building: "#d8c8b5", buildingStroke: "#bfae9a", majorRoad: "#d94b3d", minorRoad: "#ead9ad", label: "#3f3a33", halo: "#fffaf0", poi: "#b91c1c",
  }),
  createPreset("night-pulse", "Night Pulse", "深色夜间科技风格，使用青色水系与高亮道路建立视觉焦点。", {
    background: "#070b17", land: "#0d1424", landStroke: "#17223a", water: "#092f45", waterStroke: "#22d3ee", building: "#151d30", buildingStroke: "#24304a", majorRoad: "#f472b6", minorRoad: "#33415f", label: "#dbeafe", halo: "#070b17", poi: "#67e8f9",
  }),
  createPreset("minimal-gray", "Minimal Gray", "低饱和灰阶风格，只保留关键道路、地名和水系层次。", {
    background: "#f3f4f6", land: "#e9ebee", landStroke: "#dadde2", water: "#d7e5ef", waterStroke: "#b4ccdc", building: "#d5d8dd", buildingStroke: "#c3c7ce", majorRoad: "#ffffff", minorRoad: "#c8ccd3", label: "#525866", halo: "#f8fafc", poi: "#6b7280",
  }),
];

export function validateOpenStyleMapBundle(bundle: OpenStyleMapBundle) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const covered = new Set(bundle.entries.flatMap((entry) => entry.sourceLayers));
  for (const layer of bundle.requiredSourceLayers ?? ["water", "building", "transportation"]) {
    if (!covered.has(layer)) errors.push(`Agent style is missing required source layer: ${layer}`);
  }
  for (const entry of bundle.entries) {
    const result = validateStyleModel(entry.model);
    errors.push(...result.errors.map((error) => `${entry.id}: ${error}`));
    warnings.push(...result.warnings.map((warning) => `${entry.id}: ${warning}`));
  }
  return { ok: errors.length === 0, errors, warnings };
}

function featureGeometryKind(feature: FeatureLike) {
  const type = feature.getGeometry()?.getType();
  if (type === "Point" || type === "MultiPoint") return "point";
  if (type === "LineString" || type === "MultiLineString") return "line";
  return "polygon";
}

export function compileOpenStyleMapBundle(bundle: OpenStyleMapBundle): CompiledOpenStyleMap {
  const validation = validateOpenStyleMapBundle(bundle);
  if (!validation.ok) throw new Error(validation.errors.join("; "));
  const compiled = bundle.entries.map((entry) => ({ entry, result: compileToOpenLayers(entry.model) }));
  const compiledBySourceLayer = new Map<string, typeof compiled>();
  for (const item of compiled) {
    for (const sourceLayer of item.entry.sourceLayers) {
      const candidates = compiledBySourceLayer.get(sourceLayer) ?? [];
      candidates.push(item);
      compiledBySourceLayer.set(sourceLayer, candidates);
    }
  }
  const zIndexedStyles = new WeakSet<object>();
  const styleFunction: StyleFunction = (feature, resolution) => {
    const sourceLayer = String(feature.get("layer") ?? "");
    const geometryKind = featureGeometryKind(feature);
    for (const item of compiledBySourceLayer.get(sourceLayer) ?? []) {
      if (item.entry.model.geom !== geometryKind) continue;
      const style = item.result.styleFunction(feature, resolution);
      const styles = style == null ? [] : Array.isArray(style) ? style : [style];
      for (const renderedStyle of styles) {
        if (zIndexedStyles.has(renderedStyle)) continue;
        renderedStyle.setZIndex(item.entry.zIndex);
        zIndexedStyles.add(renderedStyle);
      }
      if (styles.length > 0) return styles;
    }
    return undefined;
  };
  return {
    styleFunction,
    evidence: {
      validator: "@openstyle/schema",
      compiler: "@openstyle/openlayers",
      modelNames: bundle.entries.map((entry) => entry.model.name),
      warnings: [...validation.warnings, ...compiled.flatMap(({ entry, result }) => result.warnings.map((warning) => `${entry.id}: ${warning}`))],
    },
  };
}
