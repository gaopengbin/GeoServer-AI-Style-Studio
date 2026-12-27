import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

import { compileOpenStyleMapBundle } from "../src/features/instant-demo/openstyle-map.ts";
import { localGeoJsonLimits, parseGeoJsonText } from "../src/features/instant-demo/dataset.ts";
import { officialWorks } from "../src/works/catalog.ts";

assert.equal(officialWorks.length, 5, "P1 must start with five real official works");
assert.equal(new Set(officialWorks.map((work) => work.id)).size, officialWorks.length, "Work ids must be unique");
assert.equal(new Set(officialWorks.map((work) => work.slug)).size, officialWorks.length, "Work slugs must be unique");

for (const work of officialWorks) {
  assert.equal(work.author.kind, "official", `${work.id} must not masquerade as a community work`);
  assert.equal(work.bundle.createdBy, "preset", `${work.id} must reference a real OpenStyle preset`);
  assert.equal(work.thumbnail.styleRef, `openstyle://${work.bundle.id}`);
  assert.equal(work.thumbnail.datasetRef.startsWith("osm://"), true);
  assert.equal(work.thumbnail.after.endsWith(".webp"), true, "Gallery cards must serve compact static renders");
  const compiled = compileOpenStyleMapBundle(work.bundle);
  assert.equal(compiled.evidence.compiler, "@openstyle/openlayers");
  const thumbnailPath = resolve("public", work.thumbnail.after.replace(/^\//, ""));
  assert.equal((await stat(thumbnailPath)).size > 10_000, true, `${work.id} thumbnail must be non-empty`);
  const header = await readFile(thumbnailPath);
  assert.equal(header.subarray(0, 4).toString("ascii"), "RIFF", `${work.id} thumbnail must be a real WebP file`);
}

const appSource = await readFile(new URL("../src/app/App.tsx", import.meta.url), "utf8");
const gallerySource = await readFile(new URL("../src/features/gallery/GalleryPage.tsx", import.meta.url), "utf8");
const detailSource = await readFile(new URL("../src/features/gallery/WorkDetailPage.tsx", import.meta.url), "utf8");
const routeSource = await readFile(new URL("../src/app/routes.ts", import.meta.url), "utf8");
const generatorSource = await readFile(new URL("./generate-work-thumbnails.mjs", import.meta.url), "utf8");
const workspaceSource = await readFile(new URL("../src/features/instant-demo/InstantDemoWorkspace.tsx", import.meta.url), "utf8");
const instantMapSource = await readFile(new URL("../src/features/instant-demo/InstantDemoMap.tsx", import.meta.url), "utf8");
const datasetSource = await readFile(new URL("../src/features/instant-demo/dataset.ts", import.meta.url), "utf8");
const projectsSource = await readFile(new URL("../src/features/projects/ProjectsPage.tsx", import.meta.url), "utf8");
const projectStoreSource = await readFile(new URL("../src/features/projects/local-projects.ts", import.meta.url), "utf8");

assert.equal(appSource.includes("GalleryPage"), true, "Gallery must be a first-class app route");
assert.equal(appSource.includes("WorkDetailPage"), true, "Work detail must be a first-class app route");
assert.equal(appSource.includes("ProjectsPage"), true, "My maps must be a first-class app route");
assert.equal(appSource.includes("sourceWorkTitle"), true, "Remix provenance must reach the creation page");
assert.equal(routeSource.includes('name: "gallery"'), true);
assert.equal(routeSource.includes('/works/'), true);
assert.equal(routeSource.includes('name: "projects"'), true);
assert.equal(projectsSource.includes("Generation history") && projectsSource.includes("生成历史"), true, "My maps must expose bilingual generation history");
assert.equal(projectStoreSource.includes("listLocalProjects") && projectStoreSource.includes("generations"), true, "Local projects must be enumerable and versioned");
assert.equal(instantMapSource.includes('toDataURL("image/webp"') && instantMapSource.includes("contentHash"), true, "Project thumbnails must be captured from a traceable OpenLayers render artifact");
assert.equal(projectsSource.includes("<img") && projectsSource.includes("data-content-hash"), true, "My maps must display persisted render thumbnails with evidence metadata");
assert.equal(projectsSource.includes("projectColors") || projectsSource.includes("ProjectStyleProof"), false, "Style-color strips must never masquerade as map thumbnails");
assert.equal(projectStoreSource.includes("thumbnail?.bundleId ===") && projectStoreSource.includes("InstantRenderThumbnail"), true, "Persisted thumbnails must stay bound to their exact OpenStyle bundle");
assert.equal(gallerySource.includes("InstantDemoMap"), false, "Gallery cards must not instantiate live maps");
assert.equal(detailSource.includes("InstantDemoMap"), true, "Work detail must use a real interactive map");
assert.equal(generatorSource.includes("shanghai-center.geojson"), true, "Thumbnails must derive from the real demo dataset");
assert.equal(generatorSource.includes("compileOpenStyleMapBundle"), true, "Thumbnail generation must validate the same OpenStyle bundles");
assert.equal(gallerySource.includes("readGeoJsonFile"), true, "Gallery must expose a real local GIS data import");
assert.equal(workspaceSource.includes("readGeoJsonFile"), true, "Creation workspace must allow replacing the active dataset");
assert.equal(localGeoJsonLimits.maxBytes, 64 * 1024 * 1024, "Instant creation must accept practical GeoJSON files, not a demo-only 3 MB ceiling");
assert.equal(localGeoJsonLimits.maxFeatures, 100_000, "Instant creation must accept up to 100,000 features");
assert.equal(datasetSource.includes("geojson-parser.worker.ts"), true, "Large GeoJSON parsing must run outside the UI thread");

const uploaded = parseGeoJsonText({
  fileName: "my-map.geojson",
  text: JSON.stringify({
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { title: "A road" }, geometry: { type: "LineString", coordinates: [[121.49, 31.23], [121.5, 31.24]] } },
      { type: "Feature", properties: { name: "A district" }, geometry: { type: "Polygon", coordinates: [[[121.49, 31.23], [121.5, 31.23], [121.5, 31.24], [121.49, 31.23]]] } },
    ],
  }),
});
assert.equal(uploaded.kind, "uploaded-geojson");
assert.equal(uploaded.featureCount, 2);
assert.deepEqual(uploaded.geojson.features.map((feature) => feature.properties.layer), ["transportation", "landuse"]);
assert.equal(uploaded.geojson.features[0].properties.name, "A road");

console.log(`PLATFORM_OK works=${officialWorks.length} routes=gallery+detail+projects+create+professional remix=local-project generations=versioned data-import=geojson thumbnails=render-artifact-webp`);
