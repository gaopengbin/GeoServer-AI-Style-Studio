import {
  MAX_LOCAL_FEATURES,
  MAX_LOCAL_GEOJSON_BYTES,
  parseGeoJsonText,
} from "./geojson-parser.ts";

export { parseGeoJsonText } from "./geojson-parser.ts";

const BACKGROUND_PARSE_THRESHOLD_BYTES = 4 * 1024 * 1024;
const BACKGROUND_PARSE_TIMEOUT_MS = 60_000;

export interface LocalGeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

export interface LocalGeoJsonFeature {
  type: "Feature";
  id?: string | number;
  geometry: LocalGeoJsonGeometry;
  properties: Record<string, unknown>;
}

export interface LocalGeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: LocalGeoJsonFeature[];
}

export interface InstantMapDataset {
  id: string;
  kind: "demo" | "uploaded-geojson";
  name: string;
  sourceRef: string;
  attribution: string;
  geojson?: LocalGeoJsonFeatureCollection;
  byteSize?: number;
  featureCount?: number;
  geometryTypes?: string[];
  fields?: string[];
  importedAt?: string;
}

export const demoMapDataset: InstantMapDataset = {
  id: "openfreemap-shanghai-center",
  kind: "demo",
  name: "上海 · 外滩—陆家嘴",
  sourceRef: "snapshot://openfreemap/shanghai-center-20260816",
  attribution: "© OpenMapTiles · Data from OpenStreetMap",
};

export async function readGeoJsonFile(file: File) {
  if (file.size > MAX_LOCAL_GEOJSON_BYTES) throw new Error("DATA_TOO_LARGE");
  if (typeof Worker !== "undefined" && file.size >= BACKGROUND_PARSE_THRESHOLD_BYTES) {
    return new Promise<InstantMapDataset>((resolve, reject) => {
      const worker = new Worker(new URL("./geojson-parser.worker.ts", import.meta.url), { type: "module" });
      const timeout = window.setTimeout(() => {
        worker.terminate();
        reject(new Error("DATA_IMPORT_TIMEOUT"));
      }, BACKGROUND_PARSE_TIMEOUT_MS);
      const finish = () => {
        window.clearTimeout(timeout);
        worker.terminate();
      };
      worker.onmessage = (event: MessageEvent<{ ok: true; dataset: InstantMapDataset } | { ok: false; error: string }>) => {
        finish();
        if (event.data.ok) resolve(event.data.dataset);
        else reject(new Error(event.data.error));
      };
      worker.onerror = () => {
        finish();
        reject(new Error("DATA_IMPORT_FAILED"));
      };
      worker.postMessage({ file });
    });
  }
  return parseGeoJsonText({ text: await file.text(), fileName: file.name });
}

export const localGeoJsonLimits = {
  maxBytes: MAX_LOCAL_GEOJSON_BYTES,
  maxFeatures: MAX_LOCAL_FEATURES,
  backgroundParseThresholdBytes: BACKGROUND_PARSE_THRESHOLD_BYTES,
} as const;
