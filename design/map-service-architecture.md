# 地图服务接入架构设计

## 目标

`MapPreview` 不再只是 WMS 图片预览，而是作为统一地图容器，逐步支持：

- WMS：动态地图图片，适合样式预览与低频交互。
- TileWMS：切片化 WMS，适合平移缩放时提升体验。
- WMTS：标准瓦片服务，适合 GeoWebCache / 外部缓存服务。
- XYZ：通用瓦片底图或业务瓦片。
- MVT：矢量切片，适合大规模矢量数据、前端动态样式和拾取交互。

地图引擎采用 OpenLayers，因为它对 GeoServer/OGC 服务支持最完整，且可在同一个 `Map` 容器内切换不同 Source/Layer。

## 分层设计

```mermaid
flowchart TD
  UI[MapPreview / Studio / LayersView] --> Model[MapServiceConfig]
  Model --> Factory[map-source factory]
  Factory --> OL[OpenLayers Layer/Source]
  OL --> Loader[load function]
  Loader --> Tauri{Tauri?}
  Tauri -->|是| Proxy[Tauri geoserver_request_binary]
  Tauri -->|否| Direct[Browser direct URL]
  Proxy --> GeoServer[GeoServer / GWC]
  Direct --> GeoServer
```

## 服务配置模型

建议新增统一类型 `MapServiceConfig`，不要把服务类型散落在各个 View 里。

```ts
export type MapServiceKind = "wms" | "tileWms" | "wmts" | "xyz" | "mvt";

export interface MapServiceConfigBase {
  id: string;
  title: string;
  kind: MapServiceKind;
  baseUrl: string;
  opacity?: number;
  visible?: boolean;
  attribution?: string;
  projection?: "EPSG:3857" | "EPSG:4326" | string;
  bbox?: [number, number, number, number];
}

export interface WmsServiceConfig extends MapServiceConfigBase {
  kind: "wms";
  layer: string;
  style?: string;
  format?: "image/png" | "image/jpeg";
  transparent?: boolean;
}

export interface TileWmsServiceConfig extends MapServiceConfigBase {
  kind: "tileWms";
  layer: string;
  style?: string;
  format?: "image/png" | "image/jpeg";
  transparent?: boolean;
  tileSize?: number;
}

export interface WmtsServiceConfig extends MapServiceConfigBase {
  kind: "wmts";
  layer: string;
  matrixSet: string;
  style?: string;
  format?: string;
  tileGrid?: "capabilities" | "epsg3857";
  capabilitiesUrl?: string;
}

export interface XyzServiceConfig extends MapServiceConfigBase {
  kind: "xyz";
  urlTemplate: string; // 如 https://host/tiles/{z}/{x}/{y}.png
  minZoom?: number;
  maxZoom?: number;
}

export interface MvtServiceConfig extends MapServiceConfigBase {
  kind: "mvt";
  urlTemplate: string; // 如 /gwc/service/tms/1.0.0/ws:layer@EPSG:900913@pbf/{z}/{x}/{-y}.pbf
  layerName?: string;
  minZoom?: number;
  maxZoom?: number;
  styleMode?: "default" | "sld-derived" | "mapbox-style";
}

export type MapServiceConfig =
  | WmsServiceConfig
  | TileWmsServiceConfig
  | WmtsServiceConfig
  | XyzServiceConfig
  | MvtServiceConfig;
```

## OpenLayers Source 映射

| 服务类型 | OpenLayers Layer | OpenLayers Source | 典型用途 |
| --- | --- | --- | --- |
| `wms` | `ImageLayer` | `ImageWMS` | 当前图层样式预览、单图请求 |
| `tileWms` | `TileLayer` | `TileWMS` | WMS 切片化，平移缩放更顺滑 |
| `wmts` | `TileLayer` | `WMTS` | GeoWebCache / 标准缓存瓦片 |
| `xyz` | `TileLayer` | `XYZ` | 底图、第三方瓦片、简单业务瓦片 |
| `mvt` | `VectorTileLayer` | `VectorTile` + `MVT` | 矢量切片、前端高亮、点击拾取、动态样式 |

## 加载策略

### WMS / TileWMS / WMTS / XYZ

这些最终都加载图片瓦片或图片，Tauri 下建议统一使用代理加载：

- WMS：`imageLoadFunction`
- TileWMS / WMTS / XYZ：`tileLoadFunction`

加载过程：

1. OpenLayers 生成图片 URL。
2. 自定义 load function 拦截 URL。
3. 解析 URL path/query。
4. 调 `geoserver_request_binary`。
5. 后端带当前连接凭据请求 GeoServer。
6. 返回 base64。
7. 前端转 object URL。
8. 设置到 image/tile 元素。

这样可以统一处理认证、CORS、ORB、内网地址、HTTPS 自签名等问题。

### MVT

MVT 是二进制 PBF，不是图片。建议后端新增通用二进制代理能力复用 `geoserver_request_binary`，前端有两种可选策略：

1. **直接 URL 模式**：匿名可访问时，`VectorTile` 直接请求 PBF。
2. **代理 URL 模式**：需要认证时，提供 Tauri 本地协议或自定义 loader，把 PBF bytes 交给 OpenLayers。

第一阶段可以先支持匿名/GWC MVT；第二阶段再做代理 loader。

## GeoServer / GWC URL 约定

### WMS

```text
/geoserver/wms?service=WMS&request=GetMap&layers=workspace:layer&styles=style&format=image/png
```

### TileWMS

```text
/geoserver/wms?service=WMS&request=GetMap&tiled=true&layers=workspace:layer
```

### WMTS

```text
/geoserver/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&LAYER=workspace:layer&STYLE=&TILEMATRIXSET=EPSG:900913
```

### XYZ / TMS

```text
/geoserver/gwc/service/tms/1.0.0/workspace:layer@EPSG:900913@png/{z}/{x}/{-y}.png
```

### MVT

```text
/geoserver/gwc/service/tms/1.0.0/workspace:layer@EPSG:900913@pbf/{z}/{x}/{-y}.pbf
```

具体 URL 需以当前 GeoServer/GWC 配置为准，可通过 capabilities 或 GWC layer endpoint 自动发现。

## MapPreview 组件演进

当前 `MapPreview` 已完成：

- OpenLayers Map 容器。
- WMS `ImageWMS` 图层。
- Tauri WMS 图片代理。
- bbox fit。

下一步建议拆成：

```text
src/components/ui/MapPreview.vue         // 容器 + UI 控件
src/services/map-service-types.ts        // MapServiceConfig 类型
src/services/map-layer-factory.ts        // config -> OpenLayers layer/source
src/services/map-loaders.ts              // image/tile/vector 代理加载器
```

拆分后 `MapPreview` 只负责：

- 初始化 `Map/View`。
- 接收 `MapServiceConfig[]`。
- 调 factory 创建/更新图层。
- 暴露 zoom/fit/identify 等 UI 行为。

## 实施顺序

1. **抽类型**：新增 `MapServiceConfig` 系列类型。
2. **抽加载器**：把当前 WMS `imageLoadFunction` 移到 `map-loaders.ts`。
3. **抽工厂**：实现 `createMapLayer(config)`，先支持 `wms`。
4. **TileWMS**：接入 `TileLayer + TileWMS + tileLoadFunction`。
5. **XYZ**：接入 `TileLayer + XYZ + tileLoadFunction`。
6. **WMTS**：先手工 matrixSet，后续支持 capabilities 自动解析。
7. **MVT**：接入 `VectorTileLayer + VectorTile + MVT`，先匿名 URL，后续代理 PBF。
8. **图层面板**：支持多图层顺序、显隐、透明度。
9. **拾取能力**：MVT/WFS 支持 feature identify，WMS 支持 GetFeatureInfo。

## 注意事项

- 所有真实请求必须使用同一个连接源：`connections.activeConnection`。
- Tauri 下优先走后端代理，浏览器开发模式可直连或 mock。
- OpenLayers 默认视图为 EPSG:3857；REST 返回 bbox 多为 EPSG:4326，fit 前必须 `transformExtent`。
- WMTS/MVT 的 `{y}` 和 `{-y}` 方向要按 GeoServer GWC 实际服务类型校验。
- object URL 用完必须 revoke，避免长时间预览内存泄漏。
- 如果未来做 Mapbox Style 渲染，可考虑 `ol-mapbox-style`，不要直接把 MapLibre 混进主地图容器。
