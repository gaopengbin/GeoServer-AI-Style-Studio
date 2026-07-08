import { safeInvoke } from "./tauri";

export interface GeoServerCredential {
  base_url: string;
  username: string;
  password: string;
  insecure?: boolean;
}

export interface ProbeResult {
  ok: boolean;
  status: number;
  latency_ms: number;
  version: string | null;
  message: string | null;
}

export interface GeoServerResponse {
  ok: boolean;
  status: number;
  content_type: string | null;
  body: string;
}

export interface GeoServerBinaryResponse {
  ok: boolean;
  status: number;
  content_type: string | null;
  body_base64: string;
}

export interface GeoServerRequestArgs {
  credential: GeoServerCredential;
  method: string;
  path: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
  raw_body?: string;
  timeout_ms?: number;
}

export function probe(credential: GeoServerCredential) {
  return safeInvoke<ProbeResult>("geoserver_probe", { credential });
}

export function request(args: GeoServerRequestArgs) {
  return safeInvoke<GeoServerResponse>("geoserver_request", { req: args });
}

export function requestBinary(args: GeoServerRequestArgs) {
  return safeInvoke<GeoServerBinaryResponse>("geoserver_request_binary", { req: args });
}

export interface GeoServerUploadArgs {
  credential: GeoServerCredential;
  path: string;
  local_path: string;
  content_type: string;
  timeout_ms?: number;
}

export function uploadResource(args: GeoServerUploadArgs) {
  return safeInvoke<GeoServerResponse>("geoserver_upload_resource", { req: args });
}

export interface GeoServerRenameResourceArgs {
  credential: GeoServerCredential;
  old_path: string;
  new_path: string;
  timeout_ms?: number;
}

export function renameResource(args: GeoServerRenameResourceArgs) {
  return safeInvoke<GeoServerResponse>("geoserver_rename_resource", { req: args });
}
