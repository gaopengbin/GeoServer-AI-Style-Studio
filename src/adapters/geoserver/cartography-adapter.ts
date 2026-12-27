import type {
  CartographyAdapter,
  CartographyDraftPreviewResult,
  CartographySession,
  CartographyStyleArtifact,
} from "@/cartography/contracts";
import { assertOverwriteAllowed, assertWriteAllowed, CartographyPolicyError } from "@/cartography/policy";
import {
  createStyle,
  describeFeatureType,
  fetchFeatureSamples,
  getStyleBody,
  listAllLayers,
  listStyles,
  putStyleBody,
  setLayerStyles,
} from "@/services/geoserver-api";
import { probe, type GeoServerCredential } from "@/services/geoserver";
import type { Layer } from "@/types";

const DRAFT_STYLE_PREFIX = "__draft_preview";

function credential(session: CartographySession): GeoServerCredential {
  if (session.adapterId !== "geoserver") {
    throw new Error(`GeoServer adapter cannot handle session ${session.adapterId}.`);
  }
  const value = session.connection as Partial<GeoServerCredential> | null;
  if (!value?.base_url || typeof value.base_url !== "string") {
    throw new Error("GeoServer connection is not configured.");
  }
  return {
    base_url: value.base_url,
    username: typeof value.username === "string" ? value.username : "",
    password: typeof value.password === "string" ? value.password : "",
  };
}

function draftStyleName(layer: Layer) {
  const suffix = `${layer.workspace}_${layer.name}`
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return `${DRAFT_STYLE_PREFIX}_${suffix || "layer"}`;
}

function ensureSld(artifact: CartographyStyleArtifact) {
  if (artifact.format !== "sld-1.0.0") {
    throw new Error(`GeoServer adapter does not support ${artifact.format}.`);
  }
  if (!artifact.body.trim()) throw new Error("SLD artifact is empty.");
}

async function geoServerStyleExists(session: CartographySession, layer: Layer, styleName: string) {
  const styles = await listStyles(credential(session), layer.workspace);
  return styles.some((style) => style.name === styleName);
}

function unavailableFromPolicy(error: CartographyPolicyError): CartographyDraftPreviewResult {
  if (error.code === "read-only" || error.code === "production-unconfirmed") {
    return { status: "unavailable", reason: error.code, detail: error.message };
  }
  return { status: "unavailable", reason: "upload-failed", detail: error.message };
}

export const geoServerCartographyAdapter: CartographyAdapter = {
  id: "geoserver",
  displayName: "GeoServer",
  capabilities: {
    sourceInspection: true,
    draftPreview: "named-style",
    publishing: true,
    styleFormats: ["sld-1.0.0"],
  },
  async probe(session) {
    const result = await probe(credential(session));
    return { ok: result.ok, status: result.status, latencyMs: result.latency_ms };
  },
  async listLayers(session) {
    const result = await listAllLayers(credential(session));
    return { workspaces: result.workspaces.map((workspace) => workspace.name), layers: result.layers };
  },
  describeLayer(session, layer) {
    return describeFeatureType(credential(session), layer.workspace, layer.name);
  },
  fetchFeatureSamples(session, layer, limit = 8) {
    return fetchFeatureSamples(credential(session), layer.workspace, layer.name, limit);
  },
  styleExists: geoServerStyleExists,
  async prepareDraftPreview(session, layer, artifact) {
    ensureSld(artifact);
    try {
      assertWriteAllowed(session.writePolicy, "draft-preview");
      const styleName = draftStyleName(layer);
      const exists = await geoServerStyleExists(session, layer, styleName);
      if (exists) await putStyleBody(credential(session), layer.workspace, styleName, artifact.body);
      else await createStyle(credential(session), layer.workspace, styleName, artifact.body);
      return {
        status: "ready",
        preview: {
          adapterId: "geoserver",
          renderer: "wms-named-style",
          layerId: layer.id,
          styleRef: `${layer.workspace}:${styleName}`,
          transient: true,
        },
      };
    } catch (error) {
      if (error instanceof CartographyPolicyError) return unavailableFromPolicy(error);
      return {
        status: "unavailable",
        reason: "upload-failed",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  },
  async readStyle(session, layer, styleName) {
    const cred = credential(session);
    try {
      return { format: "sld-1.0.0", body: await getStyleBody(cred, layer.workspace, styleName) };
    } catch {
      return { format: "sld-1.0.0", body: await getStyleBody(cred, undefined, styleName) };
    }
  },
  async publishStyle(session, request) {
    ensureSld(request.artifact);
    assertWriteAllowed(session.writePolicy, "publish-style");
    const cred = credential(session);
    const exists = await geoServerStyleExists(session, request.layer, request.styleName);
    if (exists) {
      assertOverwriteAllowed(session.writePolicy, request.overwriteExisting, request.overwriteReason);
      await putStyleBody(cred, request.layer.workspace, request.styleName, request.artifact.body);
    } else {
      await createStyle(cred, request.layer.workspace, request.styleName, request.artifact.body);
    }
    await setLayerStyles(cred, request.layer.workspace, request.layer.name, {
      name: request.styleName,
      workspace: request.layer.workspace,
    });
    return {
      adapterId: "geoserver",
      publishedStyle: `${request.layer.workspace}:${request.styleName}`,
      boundLayer: `${request.layer.workspace}:${request.layer.name}`,
      overwritten: exists,
    };
  },
};
