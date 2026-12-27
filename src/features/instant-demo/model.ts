import type { CartographyRenderArtifact } from "@/cartography/contracts";
import type { InstantMapDataset } from "./dataset";
import type { OpenStyleCompileEvidence, OpenStyleMapBundle } from "./openstyle-map";

export interface InstantRenderThumbnail {
  dataUrl: string;
  width: number;
  height: number;
  bundleId: string;
  sourceRef: string;
  styleRef: string;
  contentHash: string;
  renderer: "openlayers";
  createdAt: string;
}

export const instantDemoExtent: [number, number, number, number] = [121.474, 31.224, 121.51, 31.246];
export const instantDemoDataSummary = {
  id: "openfreemap-shanghai-center",
  label: "上海 · 外滩—陆家嘴真实地图",
  source: "OpenFreeMap / OpenMapTiles / OpenStreetMap",
  attribution: "© OpenMapTiles · Data from OpenStreetMap",
  snapshot: "snapshot://openfreemap/shanghai-center-20260816",
} as const;
export const instantDemoIntent = "做成深色智慧城市大屏风格，突出主干道和水系，弱化建筑与支路，只保留重要地标。";

function hashText(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function createInstantRenderArtifact(input: { bundle: OpenStyleMapBundle; evidence: OpenStyleCompileEvidence; viewport: { width: number; height: number }; dataset?: InstantMapDataset; extent?: [number, number, number, number]; createdAt?: string }): CartographyRenderArtifact {
  const sourceRef = input.dataset?.sourceRef ?? instantDemoDataSummary.snapshot;
  const extent = input.extent ?? instantDemoExtent;
  const label = input.dataset?.name ?? "上海中心城区概览";
  const signature = JSON.stringify({ source: sourceRef, bundle: input.bundle, extent, viewport: input.viewport, validator: input.evidence.validator, compiler: input.evidence.compiler });
  const contentHash = `fnv1a-${hashText(signature)}`;
  return {
    id: `render-${input.bundle.id}-${contentHash.slice(-8)}`,
    adapterId: input.evidence.adapterId,
    renderer: "openlayers",
    sourceRef,
    styleRef: `openstyle://${input.bundle.id}`,
    scenario: { id: `instant-map-${input.dataset?.id ?? "demo"}`, label, projection: "EPSG:4326", extent: [...extent], viewport: { ...input.viewport }, background: input.bundle.background },
    output: { kind: "interactive-map", ref: `dom://instant-demo/${input.bundle.id}` },
    contentHash,
    createdAt: input.createdAt ?? new Date().toISOString(),
    reproducible: true,
    lineage: {
      agentRunId: input.bundle.agentRunId,
      intentRef: input.bundle.intentRef,
      openStyleSchemaVersion: input.bundle.schemaVersion,
      styleModelNames: [...input.evidence.modelNames],
      validator: input.evidence.validator,
      compiler: input.evidence.compiler,
      capabilityNegotiation: {
        adapterId: input.evidence.adapterId,
        target: input.evidence.target,
        native: [...input.evidence.nativeCapabilities],
        emulated: [...input.evidence.emulatedCapabilities],
      },
      sourceSnapshot: sourceRef,
    },
  };
}
