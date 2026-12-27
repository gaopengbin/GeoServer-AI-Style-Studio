import { CartographyIntentSchema, type CartographyIntent } from "@openstyle/cartography";
import { compileOpenStyleToOpenLayers } from "@openstyle/openlayers";
import { StyleModelSchema, validateOpenStyle, type OpenStyle } from "@openstyle/schema";
import type { StyleFunction } from "ol/style/Style";

/**
 * Product metadata around the canonical whole-map OpenStyle root.
 * The rendering contract is inherited unchanged; intent remains a separate
 * workflow object and is linked through intentRef.
 */
export interface OpenStyleMapBundle extends OpenStyle {
  title: string;
  background: string;
  intent: CartographyIntent;
  createdBy: "baseline" | "preset" | "agent";
  presetId?: string;
  agentRunId?: string;
  requiredSourceLayers?: string[];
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

export function createInstantCartographyIntent(id: string, title: string, request: string, background: string): CartographyIntent {
  return CartographyIntentSchema.parse({
    schemaVersion: "1.0.0",
    id,
    title,
    request,
    medium: "interactive-map",
    audience: ["map viewers"],
    focusRoles: ["transportation", "water", "place"],
    labelDensity: "restrained",
    contrast: "medium",
    scaleStrategy: "overview-to-detail",
    paletteConstraints: { background },
  });
}

function layer(id: string, sourceLayers: string[], zIndex: number, style: OpenStyle["layers"][number]["style"]): OpenStyle["layers"][number] {
  return { id, selector: { sourceLayers, geometry: style.geom }, zIndex, style };
}

function createPreset(id: string, title: string, intent: string, palette: PresetPalette): InstantOpenStylePreset {
  const bundleId = `openstyle-preset-${id}-v1`;
  const bundle: OpenStyleMapBundle = {
    schemaVersion: "0.6.0",
    id: bundleId,
    name: id,
    title,
    intentRef: `cartography-intent://${bundleId}-intent`,
    intent: createInstantCartographyIntent(`${bundleId}-intent`, title, intent, palette.background),
    background: palette.background,
    createdBy: "preset",
    presetId: id,
    layers: [
      layer("land", ["landcover", "landuse", "park"], 1, { name: `${id}_land`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.land, stroke: palette.landStroke, strokeWidth: 0.5 } }),
      layer("water", ["water"], 2, { name: `${id}_water`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.water, stroke: palette.waterStroke, strokeWidth: 1 } }),
      layer("waterway", ["waterway"], 3, { name: `${id}_waterway`, geom: "line", symbolizer: { kind: "line", stroke: palette.waterStroke, strokeWidth: 1.6, linecap: "round" } }),
      layer("buildings", ["building"], 4, { name: `${id}_buildings`, geom: "polygon", symbolizer: { kind: "polygon", fill: palette.building, stroke: palette.buildingStroke, strokeWidth: 0.55 } }),
      layer("roads", ["transportation"], 7, {
          name: `${id}_roads`, geom: "line",
          classification: {
            field: "class",
            classes: [{ label: "major", filter: { op: "in", value: ["motorway", "trunk", "primary", "secondary", "tertiary"] }, symbolizer: { kind: "line", stroke: palette.majorRoad, strokeWidth: 3.5, linecap: "round", linejoin: "round" } }],
            fallback: { kind: "line", stroke: palette.minorRoad, strokeWidth: 1.1, linecap: "round", linejoin: "round" },
          },
      }),
      layer("road-labels", ["transportation_name"], 9, {
          name: `${id}_road_labels`, geom: "line",
          symbolizer: { kind: "line", stroke: "rgba(0,0,0,0)", strokeWidth: 0 },
          label: { field: "name", fontSize: 10.5, fontColor: palette.label, haloColor: palette.halo, haloWidth: 3, placement: { kind: "line", followLine: true, repeat: 190, spaceAround: 14 } },
      }),
      layer("places", ["place", "poi"], 10, {
          name: `${id}_places`, geom: "point",
          symbolizer: { kind: "point", shape: "circle", fill: palette.poi, stroke: palette.halo, strokeWidth: 1, size: 4 },
          label: { field: "name", fontSize: 10.5, fontColor: palette.label, haloColor: palette.halo, haloWidth: 3 },
      }),
    ],
  };
  return { id, title, bundle, swatches: [palette.background, palette.majorRoad, palette.water] };
}

export interface OpenStyleCompileEvidence {
  validator: "@openstyle/schema";
  compiler: "@openstyle/openlayers";
  modelNames: string[];
  adapterId: string;
  target: string;
  nativeCapabilities: string[];
  emulatedCapabilities: string[];
  warnings: string[];
}

export interface CompiledOpenStyleMap {
  styleFunction: StyleFunction;
  evidence: OpenStyleCompileEvidence;
}

export const rawOpenStyleBundle: OpenStyleMapBundle = {
  schemaVersion: "0.6.0",
  id: "openstyle-raw-shanghai-v1",
  name: "raw-shanghai",
  title: "原始制图基线",
  intentRef: "cartography-intent://openstyle-raw-shanghai-v1-intent",
  intent: createInstantCartographyIntent("openstyle-raw-shanghai-v1-intent", "原始制图基线", "中性 GIS 基线，用于和 Agent 输出进行同数据、同视域比较。", "#eef2f6"),
  background: "#eef2f6",
  createdBy: "baseline",
  layers: [
    layer("land", ["landcover", "landuse", "park"], 1, { name: "baseline_land", geom: "polygon", symbolizer: { kind: "polygon", fill: "#e7ebee", stroke: "#d7dde2", strokeWidth: 0.4 } }),
    layer("water", ["water"], 2, { name: "baseline_water", geom: "polygon", symbolizer: { kind: "polygon", fill: "#b8dce9", stroke: "#92c4d7", strokeWidth: 1 } }),
    layer("waterway", ["waterway"], 3, { name: "baseline_waterway", geom: "line", symbolizer: { kind: "line", stroke: "#92c4d7", strokeWidth: 1.4 } }),
    layer("buildings", ["building"], 4, { name: "baseline_buildings", geom: "polygon", symbolizer: { kind: "polygon", fill: "#d1d7dc", stroke: "#b9c2ca", strokeWidth: 0.6 } }),
    layer("roads", ["transportation"], 7, {
        name: "baseline_roads", geom: "line",
        classification: {
          field: "class",
          classes: [{ label: "主干道路", filter: { op: "in", value: ["motorway", "trunk", "primary", "secondary", "tertiary"] }, symbolizer: { kind: "line", stroke: "#ffffff", strokeWidth: 3.2 } }],
          fallback: { kind: "line", stroke: "#bcc6cf", strokeWidth: 1.1 },
        },
    }),
    layer("road-labels", ["transportation_name"], 9, {
        name: "baseline_road_labels", geom: "line",
        symbolizer: { kind: "line", stroke: "rgba(0,0,0,0)", strokeWidth: 0 },
        label: { field: "name", fontSize: 10, fontColor: "#586575", haloColor: "#ffffff", haloWidth: 3, placement: { kind: "line", followLine: true, repeat: 180 } },
    }),
    layer("places", ["place", "poi"], 10, {
        name: "baseline_places", geom: "point",
        symbolizer: { kind: "point", shape: "circle", fill: "#64748b", stroke: "#ffffff", strokeWidth: 1, size: 4 },
        label: { field: "name", fontSize: 10, fontColor: "#526173", haloColor: "#ffffff", haloWidth: 3 },
    }),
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

/** Upgrade the pre-0.6 Studio-local bundle shape stored in localStorage. */
export function migrateOpenStyleMapBundle(value: unknown): OpenStyleMapBundle {
  if (!value || typeof value !== "object") throw new Error("Invalid OpenStyle bundle");
  const source = value as Record<string, unknown>;
  const id = typeof source.id === "string" ? source.id : `openstyle-migrated-${Date.now()}`;
  const title = typeof source.title === "string" ? source.title : "Migrated map style";
  const background = typeof source.background === "string" ? source.background : "#eef2f6";
  const request = typeof source.intent === "string"
    ? source.intent
    : (source.intent && typeof source.intent === "object" && typeof (source.intent as { request?: unknown }).request === "string"
      ? String((source.intent as { request: string }).request)
      : title);
  const parsedIntent = CartographyIntentSchema.safeParse(source.intent);
  const intent = parsedIntent.success
    ? parsedIntent.data
    : createInstantCartographyIntent(`${id}-intent`, title, request, background);

  const rawLayers = Array.isArray(source.layers)
    ? source.layers
    : (Array.isArray(source.entries)
      ? source.entries.map((entry) => {
          const legacy = entry as { id?: unknown; sourceLayers?: unknown; zIndex?: unknown; model?: unknown };
          const style = StyleModelSchema.parse(legacy.model);
          return layer(
            String(legacy.id ?? style.name),
            Array.isArray(legacy.sourceLayers) ? legacy.sourceLayers.map(String) : [],
            typeof legacy.zIndex === "number" ? legacy.zIndex : 0,
            style,
          );
        })
      : []);

  const bundle: OpenStyleMapBundle = {
    schemaVersion: "0.6.0",
    id,
    name: typeof source.name === "string" ? source.name : id,
    title,
    ...(typeof source.description === "string" ? { description: source.description } : {}),
    background,
    intentRef: typeof source.intentRef === "string" ? source.intentRef : `cartography-intent://${intent.id}`,
    intent,
    createdBy: source.createdBy === "agent" || source.createdBy === "preset" ? source.createdBy : "baseline",
    ...(typeof source.presetId === "string" ? { presetId: source.presetId } : {}),
    ...(typeof source.agentRunId === "string" ? { agentRunId: source.agentRunId } : {}),
    ...(Array.isArray(source.requiredSourceLayers) ? { requiredSourceLayers: source.requiredSourceLayers.map(String) } : {}),
    ...(source.metadata && typeof source.metadata === "object" ? { metadata: source.metadata as Record<string, unknown> } : {}),
    ...(source.extensions && typeof source.extensions === "object" ? { extensions: source.extensions as OpenStyle["extensions"] } : {}),
    layers: rawLayers.map((rawLayer) => {
      const candidate = rawLayer as OpenStyle["layers"][number];
      return {
        ...candidate,
        selector: candidate.selector,
        style: StyleModelSchema.parse(candidate.style),
      };
    }),
  };
  const validation = validateOpenStyle(bundle);
  if (!validation.ok) throw new Error(validation.errors.join("; "));
  return bundle;
}

export function validateOpenStyleMapBundle(bundle: OpenStyleMapBundle) {
  const validation = validateOpenStyle(bundle);
  const errors = [...validation.errors];
  const warnings = [...validation.warnings];
  const intentValidation = CartographyIntentSchema.safeParse(bundle.intent);
  if (!intentValidation.success) errors.push(...intentValidation.error.issues.map((issue) => `intent.${issue.path.join(".")}: ${issue.message}`));
  const covered = new Set(bundle.layers.flatMap((item) => item.selector.sourceLayers ?? []));
  for (const sourceLayer of bundle.requiredSourceLayers ?? ["water", "building", "transportation"]) {
    if (!covered.has(sourceLayer)) errors.push(`Agent style is missing required source layer: ${sourceLayer}`);
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function compileOpenStyleMapBundle(bundle: OpenStyleMapBundle): CompiledOpenStyleMap {
  const validation = validateOpenStyleMapBundle(bundle);
  if (!validation.ok) throw new Error(validation.errors.join("; "));
  const compiled = compileOpenStyleToOpenLayers(bundle);
  return {
    styleFunction: compiled.styleFunction,
    evidence: {
      validator: "@openstyle/schema",
      compiler: "@openstyle/openlayers",
      modelNames: bundle.layers.map((item) => item.style.name),
      adapterId: compiled.negotiation.adapterId,
      target: compiled.negotiation.target,
      nativeCapabilities: compiled.negotiation.native,
      emulatedCapabilities: compiled.negotiation.emulated,
      warnings: [...validation.warnings, ...compiled.warnings],
    },
  };
}
