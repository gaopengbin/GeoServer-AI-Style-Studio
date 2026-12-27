import { useEffect, useRef } from "react";
import GeoJSON from "ol/format/GeoJSON";
import OLMap from "ol/Map";
import View from "ol/View";
import { defaults as defaultControls } from "ol/control/defaults";
import { defaults as defaultInteractions } from "ol/interaction/defaults";
import VectorImageLayer from "ol/layer/VectorImage";
import { fromLonLat, transformExtent } from "ol/proj";
import VectorSource from "ol/source/Vector";

import type { CartographyRenderArtifact } from "@/cartography/contracts";
import type { InstantDataLayerProfile, InstantDataProfile, InstantRenderObservation } from "./instant-agent";
import { demoMapDataset, type InstantMapDataset } from "./dataset";
import { createInstantRenderArtifact, type InstantRenderThumbnail } from "./model";
import { compileOpenStyleMapBundle, type OpenStyleMapBundle } from "./openstyle-map";

const SHANGHAI_CENTER = fromLonLat([121.4937, 31.2373]);
// At the default view this is below half a CSS pixel, but it removes needless
// building vertices before the OpenStyle renderer builds its replay canvas.
const BUILDING_SIMPLIFY_TOLERANCE_METERS = 4;

const sourceCache = new Map<string, { source: VectorSource; ready: Promise<VectorSource> }>();

function percentile(values: number[], ratio: number) {
  const index = Math.max(0, Math.min(values.length - 1, Math.floor((values.length - 1) * ratio)));
  return values[index];
}

function meaningfulFocusExtent(source: VectorSource, dataset: InstantMapDataset) {
  const fullExtent = source.getExtent();
  if (!fullExtent) return null;
  if (dataset.kind !== "demo") return [...fullExtent];
  const centers = source.getFeatures().flatMap((feature) => {
    const extent = feature.getGeometry()?.getExtent();
    if (!extent || extent.some((value) => !Number.isFinite(value))) return [];
    return [[(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2] as const];
  });
  if (centers.length < 100) return [...fullExtent];
  const xs = centers.map(([x]) => x).sort((a, b) => a - b);
  const ys = centers.map(([, y]) => y).sort((a, b) => a - b);
  const minX = percentile(xs, 0.04);
  const minY = percentile(ys, 0.04);
  const maxX = percentile(xs, 0.96);
  const maxY = percentile(ys, 0.96);
  const padX = Math.max(1, (maxX - minX) * 0.02);
  const padY = Math.max(1, (maxY - minY) * 0.02);
  return [minX - padX, minY - padY, maxX + padX, maxY + padY];
}

function instantMapSource(dataset: InstantMapDataset) {
  const cached = sourceCache.get(dataset.id);
  if (cached) return cached;
  const source = new VectorSource({ wrapX: false });
  const format = new GeoJSON();
  const geojsonReady = dataset.kind === "uploaded-geojson"
    ? Promise.resolve(dataset.geojson)
    : fetch("/demo-data/shanghai-center.geojson").then((response) => {
        if (!response.ok) throw new Error(`Demo GeoJSON request failed: HTTP ${response.status}`);
        return response.json();
      });
  const ready = geojsonReady
    .then((geojson) => {
      if (!geojson) throw new Error("The local GeoJSON payload is unavailable.");
      const features = format.readFeatures(geojson, {
        dataProjection: "EPSG:4326",
        featureProjection: "EPSG:3857",
      });
      for (const feature of features) {
        if (feature.get("layer") !== "building") continue;
        const geometry = feature.getGeometry();
        if (geometry) feature.setGeometry(geometry.simplify(BUILDING_SIMPLIFY_TOLERANCE_METERS));
      }
      source.addFeatures(features);
      return source;
    });
  const entry = { source, ready };
  sourceCache.set(dataset.id, entry);
  return entry;
}

export class InstantDemoMapGroup {
  readonly view = new View({ center: SHANGHAI_CENTER, zoom: 14.15, minZoom: 1, maxZoom: 20, constrainResolution: false });
  private focusedDatasetId = "";
  private focusedArea = 0;
  private resetExtent: number[] | null = null;
  private resetSize: [number, number] = [1000, 720];
  private resetPadding: [number, number, number, number] = [40, 40, 40, 40];
  private resetZoomBoost = 0;
  zoomBy(delta: number) { this.view.animate({ zoom: Math.max(1, Math.min(20, (this.view.getZoom() ?? 14.15) + delta)), duration: 180 }); }
  focus(datasetId: string, extent: number[], size: [number, number], focusForCreation = false) {
    const area = size[0] * size[1];
    if ((this.focusedDatasetId === datasetId && area <= this.focusedArea) || extent.some((value) => !Number.isFinite(value))) return;
    this.focusedDatasetId = datasetId;
    this.focusedArea = area;
    this.resetExtent = [...extent];
    this.resetSize = [...size];
    const coveredBottom = focusForCreation ? Math.round(Math.min(310, Math.max(230, size[1] * 0.4))) : 40;
    this.resetPadding = [40, 40, coveredBottom, 40];
    this.view.fit(extent, { padding: this.resetPadding, maxZoom: 16.5, size });
    this.resetZoomBoost = focusForCreation ? 1.2 : 0;
    if (this.resetZoomBoost) this.view.setZoom(Math.min(16.5, (this.view.getZoom() ?? 14.15) + this.resetZoomBoost));
  }
  reset() {
    if (this.resetExtent) {
      this.view.fit(this.resetExtent, { padding: this.resetPadding, maxZoom: 16.5, size: this.resetSize });
      if (this.resetZoomBoost) this.view.setZoom(Math.min(16.5, (this.view.getZoom() ?? 14.15) + this.resetZoomBoost));
    }
    else this.view.animate({ center: SHANGHAI_CENTER, zoom: 14.15, duration: 260 });
  }
}

function geometryKind(type: string | undefined): InstantDataLayerProfile["geometry"] {
  if (type === "Point" || type === "MultiPoint") return "point";
  if (type === "LineString" || type === "MultiLineString") return "line";
  return "polygon";
}

export function profileVectorSource(source: VectorSource, dataset: InstantMapDataset = demoMapDataset): InstantDataProfile {
  const features = source.getFeatures();
  const capturedAt = new Date().toISOString();
  const groups = new Map<string, {
    geometry: InstantDataLayerProfile["geometry"];
    count: number;
    fields: Map<string, { types: Set<string>; samples: Set<string | number | boolean | null> }>;
    classes: Set<string>;
    names: Set<string>;
  }>();
  for (const feature of features) {
    const id = String(feature.get("layer") ?? "unknown");
    const current = groups.get(id) ?? { geometry: geometryKind(feature.getGeometry()?.getType()), count: 0, fields: new Map(), classes: new Set<string>(), names: new Set<string>() };
    current.count += 1;
    for (const key of feature.getKeys()) {
      if (key === "geometry" || key === "layer") continue;
      const value = feature.get(key);
      const field = current.fields.get(key) ?? { types: new Set<string>(), samples: new Set<string | number | boolean | null>() };
      field.types.add(value === null ? "null" : Array.isArray(value) ? "array" : typeof value);
      if (field.samples.size < 8) {
        field.samples.add(value == null || ["string", "number", "boolean"].includes(typeof value) ? value ?? null : JSON.stringify(value));
      }
      current.fields.set(key, field);
    }
    const classValue = feature.get("class");
    if (classValue != null && current.classes.size < 16) current.classes.add(String(classValue));
    const name = feature.get("name");
    if (name && current.names.size < 8) current.names.add(String(name));
    groups.set(id, current);
  }
  return {
    sourceId: dataset.sourceRef,
    location: dataset.name,
    totalFeatures: features.length,
    layers: [...groups.entries()].map(([id, group]) => ({
      id,
      sourceRef: dataset.sourceRef,
      role: id,
      geometry: group.geometry,
      crs: "EPSG:3857",
      featureCount: group.count,
      fields: [...group.fields.entries()].map(([name, field]) => ({
        name,
        type: [...field.types].sort().join(" | ") || "unknown",
        sampleValues: [...field.samples],
      })).sort((left, right) => left.name.localeCompare(right.name)),
      sampleSize: group.count,
      confidence: 1,
      provenance: { method: "statistics" as const, localOnly: true, capturedAt },
      classValues: [...group.classes].sort(),
      sampleNames: [...group.names],
    })).sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function captureRenderedMapThumbnail(
  map: OLMap | null,
  viewportElement: HTMLDivElement,
  bundle: OpenStyleMapBundle,
  artifact: CartographyRenderArtifact,
): InstantRenderThumbnail | null {
  const size = map?.getSize();
  if (!map || !size || size[0] <= 0 || size[1] <= 0) return null;
  const layerCanvases = viewportElement.querySelectorAll<HTMLCanvasElement>(".ol-layer canvas, canvas.ol-layer");
  if (!layerCanvases.length) return null;

  const composite = document.createElement("canvas");
  composite.width = size[0];
  composite.height = size[1];
  const context = composite.getContext("2d");
  if (!context) return null;
  context.fillStyle = bundle.background;
  context.fillRect(0, 0, composite.width, composite.height);

  for (const canvas of layerCanvases) {
    if (!canvas.width || !canvas.height) continue;
    const parent = canvas.parentElement;
    const opacity = Number(canvas.style.opacity || parent?.style.opacity || 1);
    context.globalAlpha = Number.isFinite(opacity) ? opacity : 1;
    const matrix = canvas.style.transform.match(/^matrix\(([^)]+)\)$/)?.[1].split(",").map(Number);
    if (matrix?.length === 6 && matrix.every(Number.isFinite)) {
      context.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
    } else {
      context.setTransform(composite.width / canvas.width, 0, 0, composite.height / canvas.height, 0, 0);
    }
    context.drawImage(canvas, 0, 0);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;

  const targetWidth = 640;
  const targetHeight = 360;
  const targetRatio = targetWidth / targetHeight;
  const sourceRatio = composite.width / composite.height;
  const sourceWidth = sourceRatio > targetRatio ? composite.height * targetRatio : composite.width;
  const sourceHeight = sourceRatio > targetRatio ? composite.height : composite.width / targetRatio;
  const sourceX = (composite.width - sourceWidth) / 2;
  const sourceY = (composite.height - sourceHeight) / 2;
  const thumbnailCanvas = document.createElement("canvas");
  thumbnailCanvas.width = targetWidth;
  thumbnailCanvas.height = targetHeight;
  const thumbnailContext = thumbnailCanvas.getContext("2d");
  if (!thumbnailContext) return null;
  thumbnailContext.drawImage(composite, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, targetWidth, targetHeight);

  try {
    return {
      dataUrl: thumbnailCanvas.toDataURL("image/webp", 0.82),
      width: targetWidth,
      height: targetHeight,
      bundleId: bundle.id,
      sourceRef: artifact.sourceRef,
      styleRef: artifact.styleRef,
      contentHash: artifact.contentHash,
      renderer: "openlayers",
      createdAt: artifact.createdAt,
    };
  } catch {
    return null;
  }
}

export function InstantDemoMap(props: {
  label: string;
  bundle: OpenStyleMapBundle;
  group: InstantDemoMapGroup;
  dataset?: InstantMapDataset;
  interactive?: boolean;
  focusForCreation?: boolean;
  onArtifact?: (artifact: CartographyRenderArtifact) => void;
  onThumbnail?: (thumbnail: InstantRenderThumbnail) => void;
  onDataProfile?: (profile: InstantDataProfile) => void;
  onRenderObservation?: (observation: InstantRenderObservation) => void;
}) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OLMap | null>(null);
  const layerRef = useRef<VectorImageLayer<VectorSource> | null>(null);
  const sourceRef = useRef<VectorSource | null>(null);
  const callbacksRef = useRef({ onArtifact: props.onArtifact, onThumbnail: props.onThumbnail, onDataProfile: props.onDataProfile, onRenderObservation: props.onRenderObservation });
  const bundleRef = useRef(props.bundle);
  const dataset = props.dataset ?? demoMapDataset;

  useEffect(() => {
    callbacksRef.current = { onArtifact: props.onArtifact, onThumbnail: props.onThumbnail, onDataProfile: props.onDataProfile, onRenderObservation: props.onRenderObservation };
  }, [props.onArtifact, props.onDataProfile, props.onRenderObservation, props.onThumbnail]);

  const emitRenderEvidence = (bundle: OpenStyleMapBundle) => {
    const element = elementRef.current;
    const source = sourceRef.current;
    if (!element || !source) return;
    const compiled = compileOpenStyleMapBundle(bundle);
    const rect = element.getBoundingClientRect();
    const viewport = { width: Math.round(rect.width), height: Math.round(rect.height) };
    const mapExtent = source.getExtent();
    if (!mapExtent) return;
    const geographicExtent = transformExtent(mapExtent, "EPSG:3857", "EPSG:4326") as [number, number, number, number];
    const artifact = createInstantRenderArtifact({ bundle, evidence: compiled.evidence, viewport, dataset, extent: geographicExtent });
    callbacksRef.current.onArtifact?.(artifact);
    const thumbnail = captureRenderedMapThumbnail(mapRef.current, element, bundle, artifact);
    if (thumbnail) callbacksRef.current.onThumbnail?.(thumbnail);
    callbacksRef.current.onRenderObservation?.({ bundleId: bundle.id, renderedFeatures: source.getFeatures().length, modelNames: compiled.evidence.modelNames, warnings: compiled.evidence.warnings, viewport });
  };

  useEffect(() => {
    if (!elementRef.current || mapRef.current) return;
    const { source, ready } = instantMapSource(dataset);
    sourceRef.current = source;
    const compiled = compileOpenStyleMapBundle(bundleRef.current);
    const layer = new VectorImageLayer({
      source,
      style: compiled.styleFunction,
      declutter: true,
      imageRatio: 1,
      renderBuffer: 32,
    });
    layerRef.current = layer;
    const map = new OLMap({ controls: defaultControls({ attribution: false, rotate: false, zoom: false }), interactions: props.interactive === false ? [] : defaultInteractions({ altShiftDragRotate: false, pinchRotate: false }), layers: [layer], target: elementRef.current, view: props.group.view });
    mapRef.current = map;
    elementRef.current.style.background = bundleRef.current.background;
    elementRef.current.dataset.renderMode = "vector-image-cache";
    elementRef.current.dataset.sharedSource = "true";

    void ready.then(() => {
      if (mapRef.current !== map) return;
      if (elementRef.current) elementRef.current.dataset.loadedFeatures = String(source.getFeatures().length);
      map.updateSize();
      const size = map.getSize();
      const extent = meaningfulFocusExtent(source, dataset);
      if (size && extent) props.group.focus(dataset.id, extent, [size[0], size[1]], props.focusForCreation);
      callbacksRef.current.onDataProfile?.(profileVectorSource(source, dataset));
      map.once("rendercomplete", () => emitRenderEvidence(bundleRef.current));
      map.render();
    }).catch((error) => console.error("[instant-demo] failed to load shared source", error));
    const resizeObserver = new ResizeObserver(() => map.updateSize());
    resizeObserver.observe(elementRef.current);
    return () => {
      resizeObserver.disconnect();
      map.setTarget(undefined);
      mapRef.current = null;
      layerRef.current = null;
      sourceRef.current = null;
    };
  }, [dataset.id, props.group]);

  useEffect(() => {
    bundleRef.current = props.bundle;
    const map = mapRef.current;
    const layer = layerRef.current;
    const element = elementRef.current;
    if (!map || !layer || !element) return;
    const compiled = compileOpenStyleMapBundle(props.bundle);
    layer.setStyle(compiled.styleFunction);
    element.style.background = props.bundle.background;
    map.once("rendercomplete", () => emitRenderEvidence(props.bundle));
    map.render();
  }, [props.bundle]);

  return <div ref={elementRef} className="instant-map-viewport" aria-label={props.label} data-style-bundle={props.bundle.id} />;
}
