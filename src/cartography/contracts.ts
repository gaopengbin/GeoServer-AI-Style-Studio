import type { Layer, StyleModel } from "@/types";

export type CartographyAccessMode = "ro" | "rw";
export type CartographyEnvironment = "dev" | "test" | "demo" | "prod";
export type CartographyStyleFormat = "sld-1.0.0" | "mapbox-style" | "qml" | "cesium-style";
export type CartographyRendererKind = "openlayers" | "wms-named-style" | "maplibre" | "qgis" | "cesium";

export interface CartographyAdapterCapabilities {
  sourceInspection: boolean;
  draftPreview: "named-style" | "inline-style" | "none";
  publishing: boolean;
  styleFormats: readonly CartographyStyleFormat[];
}

export interface CartographyWritePolicy {
  accessMode: CartographyAccessMode;
  environment: CartographyEnvironment;
  productionConfirmed: boolean;
  allowOverwrite: boolean;
  overwriteReason: string;
}

export interface CartographySession {
  adapterId: string;
  connection: unknown;
  writePolicy: CartographyWritePolicy;
}

export interface CartographyProbeResult {
  ok: boolean;
  status: number;
  latencyMs: number;
}

export interface CartographyLayerCollection {
  workspaces: string[];
  layers: Layer[];
}

export interface CartographyFeatureSchema {
  typeName: string;
  attributes: { name: string; type: string; nillable: boolean }[];
}

export interface CartographyStyleArtifact {
  format: CartographyStyleFormat;
  body: string;
}

export interface CartographyPreviewArtifact {
  adapterId: string;
  renderer: CartographyRendererKind;
  layerId: string;
  styleRef: string;
  transient: boolean;
}

export interface CartographyRenderScenario {
  id: string;
  label: string;
  projection: string;
  extent: [number, number, number, number];
  viewport: { width: number; height: number };
  background: string;
}

export interface CartographyRenderArtifact {
  id: string;
  adapterId: string;
  renderer: CartographyRendererKind;
  sourceRef: string;
  styleRef: string;
  scenario: CartographyRenderScenario;
  output: { kind: "interactive-map" | "image"; ref: string };
  contentHash: string;
  createdAt: string;
  reproducible: boolean;
  lineage?: {
    agentRunId?: string;
    intentRef?: string;
    openStyleSchemaVersion?: string;
    styleModelNames: string[];
    validator: string;
    compiler: string;
    capabilityNegotiation?: {
      adapterId: string;
      target: string;
      native: string[];
      emulated: string[];
    };
    sourceSnapshot: string;
  };
}

export type CartographyDraftPreviewResult =
  | { status: "ready"; preview: CartographyPreviewArtifact }
  | { status: "unavailable"; reason: "read-only" | "production-unconfirmed" | "unsupported" | "upload-failed"; detail?: string };

export interface CartographyPublishRequest {
  layer: Layer;
  styleName: string;
  artifact: CartographyStyleArtifact;
  overwriteExisting: boolean;
  overwriteReason?: string;
}

export interface CartographyPublishResult {
  adapterId: string;
  publishedStyle: string;
  boundLayer: string;
  overwritten: boolean;
}

export interface CartographyAdapterIdentity {
  readonly id: string;
  readonly displayName: string;
}

export interface CartographySourceAdapter extends CartographyAdapterIdentity {
  probe(session: CartographySession): Promise<CartographyProbeResult>;
  listLayers(session: CartographySession): Promise<CartographyLayerCollection>;
  describeLayer(session: CartographySession, layer: Layer): Promise<CartographyFeatureSchema>;
  fetchFeatureSamples(
    session: CartographySession,
    layer: Layer,
    limit?: number,
  ): Promise<Record<string, unknown>[]>;
}

export interface CartographyRendererAdapter extends CartographyAdapterIdentity {
  prepareDraftPreview(
    session: CartographySession,
    layer: Layer,
    artifact: CartographyStyleArtifact,
  ): Promise<CartographyDraftPreviewResult>;
}

export interface CartographyPublisherAdapter extends CartographyAdapterIdentity {
  styleExists(session: CartographySession, layer: Layer, styleName: string): Promise<boolean>;
  readStyle(session: CartographySession, layer: Layer, styleName: string): Promise<CartographyStyleArtifact>;
  publishStyle(session: CartographySession, request: CartographyPublishRequest): Promise<CartographyPublishResult>;
}

export interface CartographyAdapter
  extends CartographySourceAdapter,
    CartographyRendererAdapter,
    CartographyPublisherAdapter {
  readonly capabilities: CartographyAdapterCapabilities;
}

export interface StyleModelValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface CartographyCompilerAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly outputFormat: CartographyStyleFormat;
  validateModel(model: StyleModel): StyleModelValidationResult;
  compile(model: StyleModel): CartographyStyleArtifact;
}

export interface CartographyPipeline {
  source: { adapter: CartographySourceAdapter; session: CartographySession };
  renderer: { adapter: CartographyRendererAdapter; session: CartographySession };
  publisher: { adapter: CartographyPublisherAdapter; session: CartographySession };
  compiler: CartographyCompilerAdapter;
}
