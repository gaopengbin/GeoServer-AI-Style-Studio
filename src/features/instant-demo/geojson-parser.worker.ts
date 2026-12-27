import { parseGeoJsonText } from "./geojson-parser.ts";

self.onmessage = async (event: MessageEvent<{ file: File }>) => {
  try {
    const file = event.data.file;
    const dataset = parseGeoJsonText({ text: await file.text(), fileName: file.name });
    self.postMessage({ ok: true, dataset });
  } catch (reason) {
    self.postMessage({
      ok: false,
      error: reason instanceof Error ? reason.message : "DATA_IMPORT_FAILED",
    });
  }
};
