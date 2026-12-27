import type { InstantMapDataset, LocalGeoJsonFeature } from "./dataset.ts";

export const MAX_LOCAL_GEOJSON_BYTES = 64 * 1024 * 1024;
export const MAX_LOCAL_FEATURES = 100_000;

const supportedGeometryTypes = new Set([
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
]);

const knownSourceLayers = new Set([
  "landcover",
  "landuse",
  "park",
  "water",
  "waterway",
  "building",
  "transportation",
  "transportation_name",
  "water_name",
  "place",
  "poi",
]);

function sourceLayerForFeature(geometryType: string, properties: Record<string, unknown>) {
  const supplied = String(properties.layer ?? properties.sourceLayer ?? properties.source_layer ?? "");
  if (knownSourceLayers.has(supplied)) return supplied;
  if (geometryType === "Point" || geometryType === "MultiPoint") return "poi";
  if (geometryType === "LineString" || geometryType === "MultiLineString") return "transportation";
  return "landuse";
}

function normalizedName(properties: Record<string, unknown>) {
  for (const key of ["name", "title", "label", "Name", "NAME"]) {
    const value = properties[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

export function parseGeoJsonText(input: { text: string; fileName: string }): InstantMapDataset {
  const byteSize = new TextEncoder().encode(input.text).byteLength;
  if (byteSize > MAX_LOCAL_GEOJSON_BYTES) throw new Error("DATA_TOO_LARGE");

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.text);
  } catch {
    throw new Error("DATA_INVALID_JSON");
  }

  const root = parsed as { type?: unknown; features?: unknown };
  const candidates = root?.type === "FeatureCollection" && Array.isArray(root.features)
    ? root.features
    : root?.type === "Feature"
      ? [root]
      : null;
  if (!candidates) throw new Error("DATA_NOT_GEOJSON");
  if (candidates.length === 0) throw new Error("DATA_EMPTY");
  if (candidates.length > MAX_LOCAL_FEATURES) throw new Error("DATA_TOO_MANY_FEATURES");

  const fields = new Set<string>();
  const geometryTypes = new Set<string>();
  const features: LocalGeoJsonFeature[] = [];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const feature = candidate as { type?: unknown; id?: unknown; geometry?: unknown; properties?: unknown };
    const geometry = feature.geometry as { type?: unknown; coordinates?: unknown } | null;
    if (feature.type !== "Feature" || !geometry || typeof geometry.type !== "string" || !supportedGeometryTypes.has(geometry.type)) continue;
    const properties = feature.properties && typeof feature.properties === "object" && !Array.isArray(feature.properties)
      ? { ...(feature.properties as Record<string, unknown>) }
      : {};
    for (const key of Object.keys(properties)) fields.add(key);
    const suppliedLayer = properties.layer ?? properties.sourceLayer ?? properties.source_layer;
    if (suppliedLayer != null) properties._sourceLayer = String(suppliedLayer);
    properties.layer = sourceLayerForFeature(geometry.type, properties);
    if ((geometry.type === "LineString" || geometry.type === "MultiLineString") && properties.class == null) properties.class = "road";
    const name = normalizedName(properties);
    if (name) properties.name = name;
    geometryTypes.add(geometry.type);
    features.push({
      type: "Feature",
      ...(typeof feature.id === "string" || typeof feature.id === "number" ? { id: feature.id } : {}),
      geometry: { type: geometry.type, coordinates: geometry.coordinates },
      properties,
    });
  }
  if (features.length === 0) throw new Error("DATA_NO_SUPPORTED_GEOMETRY");

  const baseName = input.fileName.replace(/\.(geo)?json$/i, "").trim() || "Local dataset";
  const id = `geojson-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    kind: "uploaded-geojson",
    name: baseName,
    sourceRef: `local://geojson/${id}`,
    attribution: `Local GeoJSON · ${input.fileName}`,
    geojson: { type: "FeatureCollection", features },
    byteSize,
    featureCount: features.length,
    geometryTypes: [...geometryTypes].sort(),
    fields: [...fields].sort(),
    importedAt: new Date().toISOString(),
  };
}
