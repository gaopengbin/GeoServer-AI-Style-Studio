import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const policySource = await readFile(new URL("../src/cartography/policy.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(policySource, {
  compilerOptions: {
    module: ts.ModuleKind.ES2022,
    target: ts.ScriptTarget.ES2022,
    strict: true,
  },
}).outputText;
const policy = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(compiled)}`);

const base = {
  accessMode: "rw",
  environment: "dev",
  productionConfirmed: false,
  allowOverwrite: false,
  overwriteReason: "",
};

assert.doesNotThrow(() => policy.assertWriteAllowed(base, "publish-style"));
assert.throws(
  () => policy.assertWriteAllowed({ ...base, accessMode: "ro" }, "draft-preview"),
  (error) => error?.code === "read-only",
);
assert.throws(
  () => policy.assertWriteAllowed({ ...base, environment: "prod" }, "publish-style"),
  (error) => error?.code === "production-unconfirmed",
);
assert.doesNotThrow(() =>
  policy.assertWriteAllowed({ ...base, environment: "prod", productionConfirmed: true }, "publish-style"),
);
assert.throws(
  () => policy.assertOverwriteAllowed(base, true, "approved update"),
  (error) => error?.code === "overwrite-disabled",
);
assert.throws(
  () => policy.assertOverwriteAllowed({ ...base, allowOverwrite: true }, true),
  (error) => error?.code === "overwrite-reason-missing",
);
assert.doesNotThrow(() =>
  policy.assertOverwriteAllowed({ ...base, allowOverwrite: true }, true, "approved update"),
);

const runtimeSource = await readFile(
  new URL("../src/features/style-agent/agent-runtime.ts", import.meta.url),
  "utf8",
);
assert.equal(runtimeSource.includes('@/services/geoserver"'), false, "Agent runtime must not import GeoServer service");
assert.equal(runtimeSource.includes('@/services/geoserver-api"'), false, "Agent runtime must not import GeoServer API");
for (const role of ["source", "renderer", "publisher", "compiler"]) {
  assert.equal(
    runtimeSource.includes(`cartography.${role}`),
    true,
    `Agent runtime must use the Cartography ${role} boundary`,
  );
}

console.log("CARTOGRAPHY_POLICY_OK cases=7 pipeline_roles=4 adapter_boundary=ok");
