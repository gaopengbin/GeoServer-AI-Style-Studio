import type { CartographyCompilerAdapter } from "./contracts";
import { compileToSld, formatSld, validateStyleModel } from "@/utils/sld-compiler";

export const openStyleSldCompiler: CartographyCompilerAdapter = {
  id: "openstyle-sld",
  displayName: "OpenStyle SLD 1.0 Compiler",
  outputFormat: "sld-1.0.0",
  validateModel(model) {
    return validateStyleModel(model);
  },
  compile(model) {
    return {
      format: "sld-1.0.0",
      body: formatSld(compileToSld(model)),
    };
  },
};
