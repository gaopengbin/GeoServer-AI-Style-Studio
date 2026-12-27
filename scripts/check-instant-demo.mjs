import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Feature from "ol/Feature.js";
import GeoJSON from "ol/format/GeoJSON.js";
import LineString from "ol/geom/LineString.js";

const model = await import("../src/features/instant-demo/model.ts");
const openstyle = await import("../src/features/instant-demo/openstyle-map.ts");
const { instantCopy } = await import("../src/features/instant-demo/instant-copy.ts");
const { describeAgentFailure } = await import("../src/services/ai/agent-error.ts");

assert.equal(instantCopy["zh-CN"].run, "运行制图 Agent");
assert.equal(instantCopy["en-US"].run, "Run Cartography Agent");
assert.notEqual(instantCopy["zh-CN"].defaultPrompt, instantCopy["en-US"].defaultPrompt);

const compiled = openstyle.compileOpenStyleMapBundle(openstyle.rawOpenStyleBundle);
assert.equal(compiled.evidence.validator, "@openstyle/schema");
assert.equal(compiled.evidence.compiler, "@openstyle/openlayers");
assert.equal(compiled.evidence.adapterId, "openlayers");
assert.equal(compiled.evidence.target, "openlayers-style-function");
assert.equal(compiled.evidence.emulatedCapabilities.length, 0);
assert.equal(compiled.evidence.modelNames.length >= 6, true);
assert.equal(openstyle.instantOpenStylePresets.length, 5, "Magic Mode must ship five real no-model OpenStyle presets");
for (const preset of openstyle.instantOpenStylePresets) {
  const presetCompile = openstyle.compileOpenStyleMapBundle(preset.bundle);
  assert.equal(presetCompile.evidence.modelNames.length >= 6, true, `${preset.id} must compile through @openstyle/openlayers`);
  assert.equal(preset.bundle.createdBy, "preset");
}

const road = new Feature(new LineString([[0, 0], [10, 10]]));
road.setProperties({ layer: "transportation", class: "primary", name: "测试主路" });
const rendered = compiled.styleFunction(road, 10);
assert.ok(rendered, "OpenStyle compiler must produce an OpenLayers style for a real classified road");
const unmatchedRoad = road.clone();
unmatchedRoad.set("layer", "not-a-real-source-layer");
assert.equal(compiled.styleFunction(unmatchedRoad, 10), undefined, "Whole-map OpenStyle routing must reject unmatched source layers");

const fixedInput = {
  bundle: openstyle.rawOpenStyleBundle,
  evidence: compiled.evidence,
  viewport: { width: 640, height: 480 },
  createdAt: "2026-08-21T00:00:00.000Z",
};
const first = model.createInstantRenderArtifact(fixedInput);
const second = model.createInstantRenderArtifact(fixedInput);
const resized = model.createInstantRenderArtifact({ ...fixedInput, viewport: { width: 800, height: 480 } });
assert.deepEqual(first, second, "Fixed input should produce a reproducible artifact");
assert.equal(first.styleRef, `openstyle://${openstyle.rawOpenStyleBundle.id}`);
assert.equal(first.lineage.validator, "@openstyle/schema");
assert.equal(first.lineage.compiler, "@openstyle/openlayers");
assert.equal(first.lineage.openStyleSchemaVersion, "0.6.0");
assert.equal(first.lineage.capabilityNegotiation.adapterId, "openlayers");
assert.equal(first.reproducible, true);
assert.match(first.contentHash, /^fnv1a-[0-9a-f]{8}$/);
assert.notEqual(first.contentHash, resized.contentHash, "Viewport changes must change the artifact hash");

const mapSource = await readFile(new URL("../src/features/instant-demo/InstantDemoMap.tsx", import.meta.url), "utf8");
const workspaceSource = await readFile(new URL("../src/features/instant-demo/InstantDemoWorkspace.tsx", import.meta.url), "utf8");
const instantCss = await readFile(new URL("../src/features/instant-demo/instant-demo.css", import.meta.url), "utf8");
assert.equal(mapSource.includes("createRealMapStyleFunction"), false, "Hand-written map styling must not return");
assert.equal(mapSource.includes("VectorImageLayer"), true, "Interactive comparison maps must reuse an OpenLayers image cache while moving");
assert.equal(mapSource.includes("const sourceCache = new Map"), true, "Comparison maps must share one parsed vector source per dataset");
assert.equal(mapSource.includes("BUILDING_SIMPLIFY_TOLERANCE_METERS = 4"), true, "Dense buildings must be generalized below pixel scale at the default view");
assert.equal(mapSource.includes('featureProjection: "EPSG:3857"'), true, "Shared GeoJSON loading must project WGS84 data into the map view");
assert.equal(mapSource.includes("imageRatio: 1"), true, "The image cache must not render an oversized offscreen canvas");
assert.equal(openstyle.rawOpenStyleBundle.layers.every((layer) => layer.selector.sourceLayers?.length), true, "Every instant layer must use canonical source selectors");

const demoGeojson = JSON.parse(await readFile(new URL("../public/demo-data/shanghai-center.geojson", import.meta.url), "utf8"));
const projectedDemoFeatures = new GeoJSON().readFeatures(demoGeojson, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
const projectedExtent = projectedDemoFeatures[0].getGeometry().getExtent();
assert.equal(projectedExtent[0] > 10_000_000 && projectedExtent[1] > 3_000_000, true, "Demo geometries must land inside the Web Mercator Shanghai view");
assert.equal(workspaceSource.includes("preset-"), false, "Preset switching must not masquerade as Agent output");
assert.equal(workspaceSource.includes("runInstantCartographyAgent"), true, "Workspace must invoke the real Agent runtime");
assert.equal(workspaceSource.includes("magic-map-shell"), true, "After must be the full primary map canvas");
assert.equal(workspaceSource.includes('className={`before-preview'), true, "Before must remain an auxiliary expandable preview");
assert.equal(workspaceSource.includes("referenceImage"), true, "Magic Mode must expose a real reference-image input");
assert.equal(workspaceSource.includes("runtime.ai.apiUrl"), false, "Magic Mode must not expose model routing internals");
const agentSource = await readFile(new URL("../src/features/instant-demo/instant-agent.ts", import.meta.url), "utf8");
assert.equal(agentSource.includes('{ type: "image", image: input.referenceImage.dataUrl'), true, "Reference maps must be sent to the real multimodal Agent request");
assert.equal(agentSource.includes("maxRetries: 0"), true, "Deterministic route failures must surface immediately instead of being hidden behind three SDK attempts");
assert.equal(workspaceSource.includes("checkModelSettings"), true, "Agent failures must provide a path to model settings");
const routeFailure = describeAgentFailure({
  reason: new Error("Internal Server Error"),
  locale: "zh-CN",
  model: "claude-sonnet-4-6",
  debug: {
    status: 503,
    statusText: "Service Unavailable",
    responseBodyPreview: JSON.stringify({ error: { code: "model_not_found", message: "分组下模型 claude-sonnet-5 无可用渠道" } }),
    error: null,
  },
});
assert.equal(routeFailure.kind, "route-unavailable");
assert.equal(routeFailure.title, "模型路由暂无可用通道");
assert.match(routeFailure.message, /claude-sonnet-4-6/);
assert.match(routeFailure.detail, /claude-sonnet-5/);
const fixedPixelFontSizes = [...instantCss.matchAll(/font-size:\s*([0-9.]+)px/g)].map((match) => Number(match[1]));
assert.equal(Math.min(...fixedPixelFontSizes) >= 10.5, true, "Instant demo interface text must remain readable at native desktop scale");

console.log("INSTANT_DEMO_OK agent=tool-loop openstyle=whole-map-0.6 renderer=openlayers capability=negotiated artifact=traceable performance=vector-image-cache+shared-source");
