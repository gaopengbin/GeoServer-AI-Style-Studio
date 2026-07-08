<script setup lang="ts">
import "ol/ol.css";

import { defaults as defaultControls } from "ol/control";
import { getCenter, type Extent } from "ol/extent";
import type ImageWrapper from "ol/Image";
import type { LoadFunction } from "ol/Image";
import ImageLayer from "ol/layer/Image";
import TileLayer from "ol/layer/Tile";
import Map from "ol/Map";
import { transformExtent } from "ol/proj";
import ImageWMS from "ol/source/ImageWMS";
import OSM from "ol/source/OSM";
import View from "ol/View";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { buildWmsGetMapUrl } from "@/services/geoserver-api";
import { requestBinary } from "@/services/geoserver";
import { isTauri } from "@/services/tauri";
import { useConnectionsStore } from "@/stores/connections";

const props = withDefaults(
  defineProps<{
    /** "ws:name"，传入即尝试渲染真实 WMS */
    layer?: string;
    /** "ws:name" 或 "name"，可选样式 */
    style?: string;
    /** WGS84 BBox：[minX, minY, maxX, maxY] */
    bbox?: [number, number, number, number];
    /** 占位假地图密度（无 layer 时使用） */
    kind?: "points" | "dense";
  }>(),
  { kind: "points" },
);

const connections = useConnectionsStore();

/**
 * OpenLayers 地图预览：
 * - 当前先接 WMS ImageLayer，后续可扩展 TileWMS / WMTS / XYZ / VectorTile(MVT)
 * - Tauri 桌面端通过 Rust 后端带同一套凭据代理 WMS 图片，避免认证/CORS/ORB 问题
 * - 连接源必须与图层数据源（REST）一致：优先用户当前选中的 activeConnection
 */
const wmsOptions = computed(() => ({
  style: props.style,
  bbox: props.bbox,
  // 透明叠加在 OSM 真实底图之上，点/线/面图层都能看到地理上下文。
  transparent: true,
}));

const wmsUrl = computed<string | null>(() => {
  if (!props.layer) return null;
  const conn = connections.activeConnection ?? connections.currentConnection;
  if (!conn) return null;
  return buildWmsGetMapUrl(conn.baseUrl, props.layer, {
    ...wmsOptions.value,
    width: 1000,
    height: 600,
  });
});

const wmsBaseUrl = computed(() => {
  const conn = connections.activeConnection ?? connections.currentConnection;
  return conn?.baseUrl.replace(/\/+$/, "") ?? null;
});

const wmsParams = computed<Record<string, string> | null>(() => {
  if (!props.layer) return null;
  return {
    LAYERS: props.layer,
    STYLES: props.style ?? "",
    FORMAT: "image/png",
    TRANSPARENT: String(wmsOptions.value.transparent),
    VERSION: "1.1.1",
  };
});

const mapEl = ref<HTMLDivElement | null>(null);
const mapLoading = ref(false);
const mapError = ref(false);
let map: Map | null = null;
let wmsLayer: ImageLayer<ImageWMS> | null = null;
let loadSeq = 0;
const objectUrls = new Set<string>();

const transparentPixel =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

function revokeObjectUrls() {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.clear();
}

function base64ToBlob(base64: string, contentType: string) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: contentType });
}

function fitToLayer() {
  if (!map) return;
  const view = map.getView();
  if (props.bbox) {
    const extent = transformExtent(props.bbox as Extent, "EPSG:4326", "EPSG:3857");
    view.fit(extent, {
      padding: [24, 24, 24, 24],
      maxZoom: 12,
      duration: 180,
    });
    return;
  }
  view.setCenter(getCenter([-20037508, -12000000, 20037508, 12000000]));
  view.setZoom(2);
}

async function loadImageViaTauri(imageEl: HTMLImageElement, src: string, seq: number) {
  try {
    const url = new URL(src);
    const query = Object.fromEntries(url.searchParams.entries());
    const credential = await connections.buildCredential();
    const resp = await requestBinary({
      credential,
      method: "GET",
      path: "/wms",
      query,
      headers: { Accept: "image/png,*/*" },
      timeout_ms: 30_000,
    });
    if (seq !== loadSeq) return;

    const contentType = resp.content_type ?? "";
    if (!resp.ok || !contentType.startsWith("image/")) {
      throw new Error(`WMS 返回 HTTP ${resp.status} / ${contentType || "未知类型"}`);
    }

    const objectUrl = URL.createObjectURL(base64ToBlob(resp.body_base64, contentType));
    objectUrls.add(objectUrl);
    imageEl.addEventListener(
      "load",
      () => {
        objectUrls.delete(objectUrl);
        URL.revokeObjectURL(objectUrl);
      },
      { once: true },
    );
    imageEl.src = objectUrl;
  } catch (e) {
    if (seq !== loadSeq) return;
    mapError.value = true;
    mapLoading.value = false;
    imageEl.src = transparentPixel;
    // eslint-disable-next-line no-console
    console.error("[MapPreview] OpenLayers WMS 加载失败：", wmsUrl.value ?? src, e);
  }
}

function createImageLoadFunction(seq: number): LoadFunction {
  return (image: ImageWrapper, src: string) => {
    const imageEl = image.getImage();
    if (!(imageEl instanceof HTMLImageElement)) return;
    if (!isTauri) {
      imageEl.src = src;
      return;
    }
    void loadImageViaTauri(imageEl, src, seq);
  };
}

function updateWmsLayer() {
  if (!map) return;
  loadSeq += 1;
  revokeObjectUrls();
  mapError.value = false;

  if (wmsLayer) {
    map.removeLayer(wmsLayer);
    wmsLayer = null;
  }

  const baseUrl = wmsBaseUrl.value;
  const params = wmsParams.value;
  if (!props.layer || !baseUrl || !params) {
    mapLoading.value = false;
    return;
  }

  const seq = loadSeq;
  mapLoading.value = true;
  const source = new ImageWMS({
    url: `${baseUrl}/wms`,
    params,
    ratio: 1,
    serverType: "geoserver",
    imageLoadFunction: createImageLoadFunction(seq),
  });

  source.on("imageloadstart", () => {
    if (seq === loadSeq) mapLoading.value = true;
  });
  source.on("imageloadend", () => {
    if (seq === loadSeq) mapLoading.value = false;
  });
  source.on("imageloaderror", () => {
    if (seq !== loadSeq) return;
    mapError.value = true;
    mapLoading.value = false;
    // eslint-disable-next-line no-console
    console.error("[MapPreview] OpenLayers WMS 图片解码失败：", wmsUrl.value);
  });

  wmsLayer = new ImageLayer({ source });
  map.addLayer(wmsLayer);
  fitToLayer();
  void nextTick(() => map?.updateSize());
}

function initMap() {
  if (!mapEl.value || map) return;
  map = new Map({
    target: mapEl.value,
    layers: [new TileLayer({ source: new OSM(), className: "ol-basemap" })],
    controls: defaultControls({ zoom: false, rotate: false, attribution: false }),
    view: new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    }),
  });
  updateWmsLayer();
  void nextTick(() => map?.updateSize());
}

function zoomIn() {
  const view = map?.getView();
  if (!view) return;
  view.animate({ zoom: (view.getZoom() ?? 2) + 1, duration: 120 });
}

function zoomOut() {
  const view = map?.getView();
  if (!view) return;
  view.animate({ zoom: (view.getZoom() ?? 2) - 1, duration: 120 });
}

onMounted(initMap);

watch(
  [wmsBaseUrl, wmsParams, () => props.bbox],
  () => updateWmsLayer(),
  { deep: true },
);

onBeforeUnmount(() => {
  loadSeq += 1;
  revokeObjectUrls();
  map?.setTarget(undefined);
  map?.dispose();
  map = null;
});

const bboxLabel = computed(() => {
  const b = props.bbox;
  return b ? `${b[0].toFixed(4)},${b[1].toFixed(4)},${b[2].toFixed(4)},${b[3].toFixed(4)}` : "—";
});
</script>

<template>
  <div class="map-preview">
    <div ref="mapEl" class="ol-map" />
    <div v-if="layer && mapError" class="wms-overlay error">
      WMS 加载失败：图层 {{ layer }} 不可访问或样式无效
    </div>
    <div v-else-if="!layer" class="wms-overlay subtle">未选择图层，仅显示底图</div>
    <div v-if="layer && mapLoading && !mapError" class="wms-overlay">WMS 加载中…</div>
    <div class="map-tools">
      <button title="OpenLayers 默认支持拖拽平移" type="button" disabled>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h20M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button title="放大" type="button" @click="zoomIn">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 8v6M8 11h6M20 20l-4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button title="缩小" type="button" @click="zoomOut">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 11h6M20 20l-4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button title="全图" type="button" @click="fitToLayer">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button title="标注图层暂未启用" type="button" disabled>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>
      </button>
    </div>
    <div class="map-toolbar" v-if="!layer">引擎 <span>OpenLayers</span>　底图 <b>OSM</b></div>
    <div class="coord">{{ layer ? `图层 ${layer}` : "底图 OSM" }}　BBox: {{ bboxLabel }}</div>
  </div>
</template>

<style scoped lang="scss">
.ol-map {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  background: #161c24;
}
.ol-map :deep(.ol-viewport) {
  border-radius: inherit;
}
.wms-overlay {
  position: absolute;
  z-index: 5;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 8px 16px;
  border: 1px solid var(--map-chip-border);
  border-radius: 4px;
  background: var(--map-chip-bg);
  box-shadow: var(--map-chip-shadow);
  color: var(--map-chip-text);
  font-size: 12px;
  pointer-events: none;
}
.wms-overlay.error {
  border-color: rgba(239, 68, 68, 0.6);
  color: #ffb4ad;
}
.wms-overlay.subtle {
  top: auto;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  padding: 5px 12px;
  font-size: 11px;
  opacity: .85;
}
</style>
