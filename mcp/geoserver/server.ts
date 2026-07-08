#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

const credentialSchema = {
  baseUrl: z.string().url().optional().describe("GeoServer base URL, for example http://127.0.0.1:8080/geoserver"),
  username: z.string().optional().describe("GeoServer username. Defaults to GEOSERVER_USER."),
  password: z.string().optional().describe("GeoServer password. Defaults to GEOSERVER_PASSWORD."),
};

type CredentialInput = {
  baseUrl?: string;
  username?: string;
  password?: string;
};

type RequestOptions = {
  body?: unknown;
  headers?: Record<string, string>;
  method?: string;
  query?: Record<string, string | number | boolean | undefined>;
  rawBody?: string;
};

function credential(input: CredentialInput = {}) {
  const baseUrl = (input.baseUrl ?? process.env.GEOSERVER_URL ?? "").replace(/\/+$/, "");
  const username = input.username ?? process.env.GEOSERVER_USER ?? "admin";
  const password = input.password ?? process.env.GEOSERVER_PASSWORD ?? "geoserver";
  if (!baseUrl) {
    throw new Error("GeoServer baseUrl is required. Set GEOSERVER_URL or pass baseUrl.");
  }
  return { baseUrl, username, password };
}

function authHeader(username: string, password: string) {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

function buildUrl(baseUrl: string, path: string, query?: RequestOptions["query"]) {
  const url = new URL(path.startsWith("http") ? path : `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url;
}

async function geoserverRequest<T = unknown>(
  input: CredentialInput,
  path: string,
  options: RequestOptions = {},
): Promise<{ body: T; contentType: string; status: number }> {
  const cred = credential(input);
  const url = buildUrl(cred.baseUrl, path, options.query);
  const headers: Record<string, string> = {
    Authorization: authHeader(cred.username, cred.password),
    Accept: "application/json,text/plain,*/*",
    ...options.headers,
  };
  const init: RequestInit = {
    method: options.method ?? "GET",
    headers,
  };
  if (options.rawBody !== undefined) {
    init.body = options.rawBody;
  } else if (options.body !== undefined) {
    headers["Content-Type"] ??= "application/json";
    init.body = JSON.stringify(options.body);
  }

  const response = await fetch(url, init);
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`GeoServer ${init.method} ${url.pathname} failed: HTTP ${response.status}\n${text.slice(0, 600)}`);
  }
  if (contentType.includes("application/json") && text.trim()) {
    return { body: JSON.parse(text) as T, contentType, status: response.status };
  }
  return { body: text as T, contentType, status: response.status };
}

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function workspacePath(workspace?: string) {
  return workspace ? `/rest/workspaces/${encodeURIComponent(workspace)}` : "/rest";
}

const server = new McpServer({
  name: "geoserver-ai-style-studio",
  version: "0.1.0",
});

server.registerTool(
  "geoserver_probe",
  {
    title: "Probe GeoServer",
    description: "Check whether GeoServer REST API is reachable.",
    inputSchema: credentialSchema,
  },
  async (input) => {
    const started = Date.now();
    const result = await geoserverRequest(input, "/rest/about/version.json");
    return text({
      ok: true,
      latencyMs: Date.now() - started,
      status: result.status,
      version: result.body,
    });
  },
);

server.registerTool(
  "geoserver_list_workspaces",
  {
    title: "List Workspaces",
    description: "List GeoServer workspaces.",
    inputSchema: credentialSchema,
  },
  async (input) => {
    const { body } = await geoserverRequest<{ workspaces?: { workspace?: Array<{ name: string; href: string }> | { name: string; href: string } } }>(
      input,
      "/rest/workspaces.json",
    );
    return text(asArray(body.workspaces?.workspace).map((item) => ({ name: item.name, href: item.href })));
  },
);

server.registerTool(
  "geoserver_list_layers",
  {
    title: "List Layers",
    description: "List layers in one workspace or all published layers.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().optional().describe("Workspace name. If omitted, lists all layers."),
    },
  },
  async (input) => {
    const path = input.workspace
      ? `/rest/workspaces/${encodeURIComponent(input.workspace)}/layers.json`
      : "/rest/layers.json";
    const { body } = await geoserverRequest<{ layers?: { layer?: Array<{ name: string; href: string }> | { name: string; href: string } } }>(
      input,
      path,
    );
    return text(asArray(body.layers?.layer).map((item) => ({ name: item.name, href: item.href })));
  },
);

server.registerTool(
  "geoserver_describe_layer",
  {
    title: "Describe Layer",
    description: "Read a layer's metadata, default style, alternate styles, resource link, CRS, bbox, and attributes where available.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().describe("Workspace name."),
      layer: z.string().describe("Layer name without workspace prefix."),
    },
  },
  async (input) => {
    const { body } = await geoserverRequest<{
      layer?: {
        defaultStyle?: { name?: string };
        name?: string;
        resource?: { href?: string; name?: string };
        styles?: { style?: Array<{ name: string }> | { name: string } };
        type?: string;
      };
    }>(input, `/rest/workspaces/${encodeURIComponent(input.workspace)}/layers/${encodeURIComponent(input.layer)}.json`);

    let resource: unknown = undefined;
    const href = body.layer?.resource?.href;
    const match = href?.match(/\/rest\/[^?#]+/);
    if (match) {
      const resourcePath = match[0].replace(/\.xml$/, ".json").replace(/(?<!\.json)$/, ".json");
      try {
        resource = (await geoserverRequest(input, resourcePath)).body;
      } catch (error) {
        resource = { error: error instanceof Error ? error.message : String(error) };
      }
    }

    return text({
      layer: body.layer,
      resource,
      styles: asArray(body.layer?.styles?.style),
    });
  },
);

server.registerTool(
  "geoserver_fetch_feature_samples",
  {
    title: "Fetch Feature Samples",
    description: "Fetch a small WFS sample set for AI style generation context.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().describe("Workspace name."),
      layer: z.string().describe("Layer name without workspace prefix."),
      count: z.number().int().min(1).max(50).default(8).describe("Maximum feature count."),
    },
  },
  async (input) => {
    const { body } = await geoserverRequest<{ features?: Array<{ properties?: Record<string, unknown> }> }>(input, "/wfs", {
      query: {
        service: "WFS",
        version: "2.0.0",
        request: "GetFeature",
        typeNames: `${input.workspace}:${input.layer}`,
        count: input.count,
        outputFormat: "application/json",
      },
    });
    return text((body.features ?? []).map((feature) => feature.properties ?? {}));
  },
);

server.registerTool(
  "geoserver_get_style",
  {
    title: "Get Style SLD",
    description: "Read a GeoServer style body as SLD XML.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().optional().describe("Workspace name. Omit for global style."),
      style: z.string().describe("Style name."),
    },
  },
  async (input) => {
    const path = `${workspacePath(input.workspace)}/styles/${encodeURIComponent(input.style)}.sld`;
    const { body } = await geoserverRequest<string>(input, path, {
      headers: { Accept: "application/vnd.ogc.sld+xml,text/xml,*/*" },
    });
    return text(body);
  },
);

server.registerTool(
  "geoserver_create_or_update_style",
  {
    title: "Create Or Update Style",
    description: "Create a GeoServer style if missing, then upload/replace its SLD body. Does not bind it to a layer.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().optional().describe("Workspace name. Omit for global style."),
      style: z.string().describe("Style name."),
      sld: z.string().min(1).describe("SLD XML body."),
    },
  },
  async (input) => {
    const stylePath = `${workspacePath(input.workspace)}/styles/${encodeURIComponent(input.style)}`;
    const createPath = `${workspacePath(input.workspace)}/styles`;
    let created = false;
    try {
      await geoserverRequest(input, `${stylePath}.json`);
    } catch {
      await geoserverRequest(input, createPath, {
        method: "POST",
        rawBody: `<style><name>${input.style}</name><filename>${input.style}.sld</filename></style>`,
        headers: { "Content-Type": "application/xml", Accept: "text/plain,*/*" },
      });
      created = true;
    }
    await geoserverRequest(input, stylePath, {
      method: "PUT",
      rawBody: input.sld,
      headers: { "Content-Type": "application/vnd.ogc.sld+xml", Accept: "text/plain,*/*" },
    });
    return text({ ok: true, style: input.style, workspace: input.workspace ?? "", created });
  },
);

server.registerTool(
  "geoserver_bind_layer_style",
  {
    title: "Bind Layer Style",
    description: "Set the default style for a GeoServer layer.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().describe("Layer workspace name."),
      layer: z.string().describe("Layer name without workspace prefix."),
      style: z.string().describe("Style name."),
      styleWorkspace: z.string().optional().describe("Style workspace. Omit when the style is global or same-workspace style name is accepted."),
    },
  },
  async (input) => {
    const styleName = input.styleWorkspace ? `${input.styleWorkspace}:${input.style}` : input.style;
    await geoserverRequest(input, `/rest/workspaces/${encodeURIComponent(input.workspace)}/layers/${encodeURIComponent(input.layer)}`, {
      method: "PUT",
      body: {
        layer: {
          defaultStyle: { name: styleName },
        },
      },
    });
    return text({ ok: true, layer: `${input.workspace}:${input.layer}`, defaultStyle: styleName });
  },
);

server.registerTool(
  "geoserver_wms_preview_url",
  {
    title: "Build WMS Preview URL",
    description: "Build a WMS GetMap URL for previewing a layer/style. The URL may still require credentials in the client.",
    inputSchema: {
      ...credentialSchema,
      workspace: z.string().describe("Layer workspace name."),
      layer: z.string().describe("Layer name without workspace prefix."),
      style: z.string().optional().describe("Optional style name."),
      bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional().describe("BBox in EPSG:4326."),
      width: z.number().int().min(64).max(4096).default(1200),
      height: z.number().int().min(64).max(4096).default(800),
    },
  },
  async (input) => {
    const cred = credential(input);
    const url = buildUrl(cred.baseUrl, "/wms", {
      service: "WMS",
      version: "1.1.1",
      request: "GetMap",
      layers: `${input.workspace}:${input.layer}`,
      styles: input.style,
      bbox: (input.bbox ?? [-180, -90, 180, 90]).join(","),
      width: input.width,
      height: input.height,
      srs: "EPSG:4326",
      format: "image/png",
      transparent: true,
    });
    return text({ url: url.toString() });
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("GeoServer AI Style Studio MCP server running on stdio");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
