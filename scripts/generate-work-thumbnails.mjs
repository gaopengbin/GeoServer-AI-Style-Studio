import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { compileOpenStyleMapBundle, instantOpenStylePresets, rawOpenStyleBundle } from "../src/features/instant-demo/openstyle-map.ts";

const width = 960;
const height = 600;
const padding = 0;
const datasetPath = resolve("public/demo-data/shanghai-center.geojson");
const outputDir = resolve("public/work-thumbnails");
const geojson = JSON.parse(await readFile(datasetPath, "utf8"));
const require = createRequire(import.meta.url);
const sharp = process.env.GEOSTYLE_SHARP_PATH ? require(process.env.GEOSTYLE_SHARP_PATH) : null;

function visitCoordinates(coordinates, visit) {
  if (!Array.isArray(coordinates)) return;
  if (coordinates.length >= 2 && typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
    visit(coordinates);
    return;
  }
  for (const child of coordinates) visitCoordinates(child, visit);
}

const fullExtent = [Infinity, Infinity, -Infinity, -Infinity];
const featureCenters = [];
for (const feature of geojson.features) {
  const featureExtent = [Infinity, Infinity, -Infinity, -Infinity];
  visitCoordinates(feature.geometry?.coordinates, ([x, y]) => {
    fullExtent[0] = Math.min(fullExtent[0], x);
    fullExtent[1] = Math.min(fullExtent[1], y);
    fullExtent[2] = Math.max(fullExtent[2], x);
    fullExtent[3] = Math.max(fullExtent[3], y);
    featureExtent[0] = Math.min(featureExtent[0], x);
    featureExtent[1] = Math.min(featureExtent[1], y);
    featureExtent[2] = Math.max(featureExtent[2], x);
    featureExtent[3] = Math.max(featureExtent[3], y);
  });
  if (Number.isFinite(featureExtent[0])) featureCenters.push([(featureExtent[0] + featureExtent[2]) / 2, (featureExtent[1] + featureExtent[3]) / 2]);
}

function percentile(values, ratio) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio)))];
}

const centerXs = featureCenters.map(([x]) => x);
const centerYs = featureCenters.map(([, y]) => y);
const coreExtent = featureCenters.length > 100
  ? [percentile(centerXs, 0.04), percentile(centerYs, 0.04), percentile(centerXs, 0.96), percentile(centerYs, 0.96)]
  : fullExtent;
const corePadX = (coreExtent[2] - coreExtent[0]) * 0.02;
const corePadY = (coreExtent[3] - coreExtent[1]) * 0.02;
const extent = [coreExtent[0] - corePadX, coreExtent[1] - corePadY, coreExtent[2] + corePadX, coreExtent[3] + corePadY];

const dataWidth = extent[2] - extent[0];
const dataHeight = extent[3] - extent[1];
// Gallery cards use a fixed 16:10 frame. Crop the outer fringe so the real
// cartography fills that frame instead of floating in a large empty field.
const scale = Math.max((width - padding * 2) / dataWidth, (height - padding * 2) / dataHeight);
const offsetX = (width - dataWidth * scale) / 2;
const offsetY = (height - dataHeight * scale) / 2;

function project([x, y]) {
  return [offsetX + (x - extent[0]) * scale, height - offsetY - (y - extent[1]) * scale];
}

function pointText(point) {
  const [x, y] = project(point);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

function linePath(line) {
  if (!line?.length) return "";
  const projected = line.map(project);
  const points = [projected[0]];
  let previous = projected[0];
  const toleranceSquared = 1.35 ** 2;
  for (let index = 1; index < projected.length - 1; index += 1) {
    const point = projected[index];
    const dx = point[0] - previous[0];
    const dy = point[1] - previous[1];
    if (dx * dx + dy * dy < toleranceSquared) continue;
    points.push(point);
    previous = point;
  }
  if (projected.length > 1) points.push(projected.at(-1));
  return points.map(([x, y], index) => `${index ? "L" : "M"}${Math.round(x)},${Math.round(y)}`).join("");
}

function geometryPath(geometry) {
  if (!geometry) return "";
  if (geometry.type === "LineString") return linePath(geometry.coordinates);
  if (geometry.type === "MultiLineString") return geometry.coordinates.map(linePath).join(" ");
  if (geometry.type === "Polygon") return geometry.coordinates.map((ring) => `${linePath(ring)} Z`).join(" ");
  if (geometry.type === "MultiPolygon") return geometry.coordinates.flatMap((polygon) => polygon.map((ring) => `${linePath(ring)} Z`)).join(" ");
  return "";
}

function escapeXml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function filterMatches(filter, feature) {
  if (!filter) return false;
  const value = feature.properties?.[filter.field ?? "class"] ?? feature.properties?.class;
  if (filter.op === "in") return filter.value.includes(value);
  if (filter.op === "eq") return value === filter.value;
  return false;
}

function symbolizerFor(entry, feature) {
  const model = entry.model;
  if (!model.classification) return model.symbolizer;
  const rule = model.classification.classes.find((candidate) => filterMatches(candidate.filter, feature));
  return rule?.symbolizer ?? model.classification.fallback;
}

function renderShape(feature, symbolizer) {
  if (!symbolizer) return "";
  const path = geometryPath(feature.geometry);
  if (symbolizer.kind === "polygon" && path) {
    return `<path d="${path}" fill="${symbolizer.fill}" stroke="${symbolizer.stroke ?? "none"}" stroke-width="${symbolizer.strokeWidth ?? 0}" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>`;
  }
  if (symbolizer.kind === "line" && path) {
    return `<path d="${path}" fill="none" stroke="${symbolizer.stroke}" stroke-width="${symbolizer.strokeWidth ?? 1}" stroke-linecap="${symbolizer.linecap ?? "round"}" stroke-linejoin="${symbolizer.linejoin ?? "round"}" vector-effect="non-scaling-stroke"/>`;
  }
  if (symbolizer.kind === "point" && feature.geometry?.type === "Point") {
    const [x, y] = project(feature.geometry.coordinates);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(1.3, (symbolizer.size ?? 4) / 2)}" fill="${symbolizer.fill}" stroke="${symbolizer.stroke ?? "none"}" stroke-width="${symbolizer.strokeWidth ?? 0}"/>`;
  }
  return "";
}

function renderLabels(bundle) {
  const labelEntry = bundle.entries.find((entry) => entry.id === "places");
  if (!labelEntry?.model.label) return "";
  const label = labelEntry.model.label;
  const candidates = geojson.features.filter((feature) => ["place", "poi"].includes(feature.properties?.layer) && feature.geometry?.type === "Point" && feature.properties?.name).slice(0, 34);
  return candidates.map((feature, index) => {
    if (index % 2 && feature.properties.layer === "poi") return "";
    const [x, y] = project(feature.geometry.coordinates);
    return `<text x="${(x + 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" font-family="Inter,Arial,sans-serif" font-size="${label.fontSize ?? 10.5}" font-weight="650" fill="${label.fontColor}" stroke="${label.haloColor ?? "#fff"}" stroke-width="${(label.haloWidth ?? 2) * 1.3}" paint-order="stroke" stroke-linejoin="round">${escapeXml(feature.properties.name)}</text>`;
  }).join("");
}

async function renderBundle(fileName, bundle) {
  const evidence = compileOpenStyleMapBundle(bundle).evidence;
  const featureGroups = new Map();
  for (const feature of geojson.features) {
    const layer = feature.properties?.layer;
    const list = featureGroups.get(layer) ?? [];
    list.push(feature);
    featureGroups.set(layer, list);
  }
  const shapes = [];
  for (const entry of [...bundle.entries].sort((a, b) => a.zIndex - b.zIndex)) {
    if (entry.model.label && entry.id !== "places") continue;
    for (const sourceLayer of entry.sourceLayers) {
      for (const feature of featureGroups.get(sourceLayer) ?? []) {
        shapes.push(renderShape(feature, symbolizerFor(entry, feature)));
      }
    }
  }
  const styleHash = createHash("sha256").update(JSON.stringify(bundle)).digest("hex").slice(0, 16);
  const datasetHash = createHash("sha256").update(JSON.stringify({ name: geojson.name, count: geojson.features.length, extent })).digest("hex").slice(0, 16);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(bundle.title)}">
<!-- renderer=${evidence.compiler}; validator=${evidence.validator}; style=${bundle.id}; styleHash=${styleHash}; datasetHash=${datasetHash}; features=${geojson.features.length} -->
<rect width="${width}" height="${height}" fill="${bundle.background}"/>
<g>${shapes.join("")}</g>
<g>${renderLabels(bundle)}</g>
</svg>`;
  await writeFile(resolve(outputDir, `${fileName}.svg`), svg, "utf8");
  if (sharp) await sharp(Buffer.from(svg)).resize({ width: 960 }).webp({ quality: 88 }).toFile(resolve(outputDir, `${fileName}.webp`));
}

await mkdir(outputDir, { recursive: true });
await renderBundle("shanghai-baseline", rawOpenStyleBundle);
for (const preset of instantOpenStylePresets) await renderBundle(preset.id, preset.bundle);
console.log(`WORK_THUMBNAILS_OK files=${instantOpenStylePresets.length + 1} renderer=@openstyle/openlayers datasetFeatures=${geojson.features.length} webp=${Boolean(sharp)}`);
