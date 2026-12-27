import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import Feature from "ol/Feature.js";
import GeoJSON from "ol/format/GeoJSON.js";
import MVT from "ol/format/MVT.js";
import { createXYZ } from "ol/tilegrid.js";

const tileJsonUrl = "https://tiles.openfreemap.org/planet";
const tileJson = await fetch(tileJsonUrl).then((response) => {
  if (!response.ok) throw new Error(`TileJSON request failed: ${response.status}`);
  return response.json();
});
const template = tileJson.tiles[0];
const zoom = 14;
const xs = [13720, 13721, 13722];
const ys = [6693, 6694, 6695];
const outputRoot = resolve("public/demo-tiles");

for (const x of xs) {
  for (const y of ys) {
    const url = template
      .replace("{z}", String(zoom))
      .replace("{x}", String(x))
      .replace("{y}", String(y));
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Tile request failed: ${response.status} ${url}`);
    const outputDir = resolve(outputRoot, String(zoom), String(x));
    await mkdir(outputDir, { recursive: true });
    await writeFile(resolve(outputDir, `${y}.pbf`), Buffer.from(await response.arrayBuffer()));
    console.log(`Fetched ${zoom}/${x}/${y}`);
  }
}

await writeFile(resolve(outputRoot, "manifest.json"), `${JSON.stringify({
  id: "shanghai-center-openfreemap-20260816",
  label: "上海 · 外滩—陆家嘴真实地图",
  capturedAt: "2026-08-21",
  source: tileJsonUrl,
  tileVersion: template.match(/planet\/(.*?)\//)?.[1] ?? "unknown",
  attribution: "OpenFreeMap · © OpenMapTiles · Data from OpenStreetMap",
  licenseUrl: "https://www.openstreetmap.org/copyright",
  zoom,
  xs,
  ys,
}, null, 2)}\n`, "utf8");

console.log(`Wrote ${xs.length * ys.length} real vector tiles to ${outputRoot}`);

const tileGrid = createXYZ({ minZoom: zoom, maxZoom: zoom });
const format = new MVT({ featureClass: Feature });
const features = [];
for (const x of xs) {
  for (const y of ys) {
    const bytes = await readFile(resolve(outputRoot, String(zoom), String(x), `${y}.pbf`));
    features.push(...format.readFeatures(bytes, {
      extent: tileGrid.getTileCoordExtent([zoom, x, y]),
      featureProjection: "EPSG:3857",
    }));
  }
}

function evenlySample(items, maximum) {
  if (items.length <= maximum) return items;
  const step = items.length / maximum;
  return Array.from({ length: maximum }, (_, index) => items[Math.floor(index * step)]);
}

const byLayer = (layer) => features.filter((feature) => feature.get("layer") === layer);
const transportation = byLayer("transportation");
const majorRoads = transportation.filter((feature) => /motorway|trunk|primary|secondary|tertiary/.test(String(feature.get("class") ?? "")));
const minorRoads = evenlySample(transportation.filter((feature) => !majorRoads.includes(feature)), 500);
const selected = [
  ...evenlySample(byLayer("landcover"), 280),
  ...evenlySample(byLayer("landuse"), 280),
  ...byLayer("park"),
  ...byLayer("water"),
  ...byLayer("waterway"),
  ...evenlySample(byLayer("building"), 1200),
  ...minorRoads,
  ...evenlySample(majorRoads, 500),
  ...evenlySample(byLayer("transportation_name"), 320),
  ...byLayer("water_name"),
  ...evenlySample(byLayer("place"), 120),
  ...evenlySample(byLayer("poi"), 260),
];
for (const feature of selected) {
  const geometry = feature.getGeometry();
  if (geometry) feature.setGeometry(geometry.simplify(2));
}
const geojson = new GeoJSON().writeFeaturesObject(selected, {
  dataProjection: "EPSG:4326",
  featureProjection: "EPSG:3857",
});
const dataDir = resolve("public/demo-data");
await mkdir(dataDir, { recursive: true });
await writeFile(resolve(dataDir, "shanghai-center.geojson"), `${JSON.stringify(geojson)}\n`, "utf8");
console.log(`Wrote ${selected.length} real features to ${resolve(dataDir, "shanghai-center.geojson")}`);
