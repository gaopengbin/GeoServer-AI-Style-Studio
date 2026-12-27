import assert from "node:assert/strict";

import {
  compileOpenStyleMapBundle,
  instantOpenStylePresets,
  migrateOpenStyleMapBundle,
} from "../src/features/instant-demo/openstyle-map.ts";

const legacy = {
  id: "legacy-test",
  title: "Legacy project",
  intent: "Keep the roads clear",
  background: "#ffffff",
  createdBy: "agent",
  entries: [{
    id: "roads",
    sourceLayers: ["transportation"],
    zIndex: 7,
    model: {
      name: "legacy_roads",
      geom: "line",
      symbolizer: { kind: "line", stroke: "#111111", strokeWidth: 2 },
    },
  }],
};

const migrated = migrateOpenStyleMapBundle(legacy);
assert.equal(migrated.schemaVersion, "0.6.0");
assert.equal(migrated.layers.length, 1);
assert.deepEqual(migrated.layers[0]?.selector.sourceLayers, ["transportation"]);
assert.equal(migrated.layers[0]?.style.name, "legacy_roads");
assert.equal(migrated.intent.request, legacy.intent);
assert.equal("entries" in migrated, false, "legacy entries must not survive beside canonical layers");

const compiledLegacy = compileOpenStyleMapBundle({
  ...migrated,
  requiredSourceLayers: ["transportation"],
});
assert.equal(compiledLegacy.evidence.adapterId, "openlayers");
assert.equal(compiledLegacy.evidence.target, "openlayers-style-function");
assert.equal(compiledLegacy.evidence.emulatedCapabilities.length, 0);
assert.ok(compiledLegacy.evidence.nativeCapabilities.includes("map.layer-order"));

for (const preset of instantOpenStylePresets) {
  const compiled = compileOpenStyleMapBundle(preset.bundle);
  assert.equal(preset.bundle.schemaVersion, "0.6.0");
  assert.equal(preset.bundle.intentRef, `cartography-intent://${preset.bundle.intent.id}`);
  assert.equal(compiled.evidence.adapterId, "openlayers");
  assert.equal(compiled.evidence.emulatedCapabilities.length, 0);
}

console.log(JSON.stringify({
  legacyMigration: "passed",
  presetsCompiled: instantOpenStylePresets.length,
  adapter: compiledLegacy.evidence.adapterId,
  target: compiledLegacy.evidence.target,
  schemaVersion: migrated.schemaVersion,
}));
