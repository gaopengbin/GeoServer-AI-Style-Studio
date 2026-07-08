use std::collections::HashMap;
use std::time::Duration;

use base64::Engine;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT, AUTHORIZATION, CONTENT_TYPE};
use reqwest::{Method, StatusCode};
use serde::{Deserialize, Serialize};
use url::Url;

use crate::error::{AppError, AppResult};

#[derive(Debug, Deserialize)]
pub struct GeoServerCredential {
    pub base_url: String,
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub insecure: bool,
}

#[derive(Debug, Deserialize)]
pub struct GeoServerRequest {
    pub credential: GeoServerCredential,
    pub method: String,
    pub path: String,
    #[serde(default)]
    pub query: HashMap<String, String>,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body: Option<serde_json::Value>,
    #[serde(default)]
    pub raw_body: Option<String>,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct GeoServerResponse {
    pub status: u16,
    pub ok: bool,
    pub content_type: Option<String>,
    pub body: String,
}

#[derive(Debug, Serialize)]
pub struct GeoServerBinaryResponse {
    pub status: u16,
    pub ok: bool,
    pub content_type: Option<String>,
    pub body_base64: String,
}

#[derive(Debug, Serialize)]
pub struct ProbeResult {
    pub ok: bool,
    pub status: u16,
    pub latency_ms: u128,
    pub version: Option<String>,
    pub message: Option<String>,
}

fn build_client(credential: &GeoServerCredential, timeout: Duration) -> AppResult<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .timeout(timeout)
        .user_agent("GeoServerAIStyleStudio/0.1");

    if credential.insecure {
        builder = builder.danger_accept_invalid_certs(true);
    }
    Ok(builder.build()?)
}

fn build_url(base: &str, path: &str, query: &HashMap<String, String>) -> AppResult<Url> {
    let base = base.trim_end_matches('/');
    let path = path.trim_start_matches('/');
    let mut url = Url::parse(&format!("{base}/{path}"))?;
    if !query.is_empty() {
        let mut pairs = url.query_pairs_mut();
        for (k, v) in query.iter() {
            pairs.append_pair(k, v);
        }
    }
    Ok(url)
}

fn basic_auth_header(username: &str, password: &str) -> String {
    let token = base64::engine::general_purpose::STANDARD
        .encode(format!("{username}:{password}"));
    format!("Basic {token}")
}

fn merge_headers(
    credential: &GeoServerCredential,
    extra: &HashMap<String, String>,
    expect_json: bool,
) -> AppResult<HeaderMap> {
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&basic_auth_header(&credential.username, &credential.password))
            .map_err(|e| AppError::InvalidArg(format!("auth header: {e}")))?,
    );
    if expect_json {
        headers.insert(ACCEPT, HeaderValue::from_static("application/json"));
    }
    for (k, v) in extra.iter() {
        let name = HeaderName::from_bytes(k.as_bytes())
            .map_err(|e| AppError::InvalidArg(format!("header name {k}: {e}")))?;
        let value = HeaderValue::from_str(v)
            .map_err(|e| AppError::InvalidArg(format!("header value for {k}: {e}")))?;
        headers.insert(name, value);
    }
    Ok(headers)
}

#[tauri::command]
pub async fn geoserver_probe(credential: GeoServerCredential) -> AppResult<ProbeResult> {
    let timeout = Duration::from_secs(8);
    let client = build_client(&credential, timeout)?;
    let url = build_url(&credential.base_url, "/rest/about/version.json", &HashMap::new())?;
    let headers = merge_headers(&credential, &HashMap::new(), true)?;

    let started = std::time::Instant::now();
    let resp = client.get(url.clone()).headers(headers).send().await;
    let latency_ms = started.elapsed().as_millis();
    eprintln!("[geoserver_probe] GET {url} ({latency_ms}ms)");

    match resp {
        Ok(r) => {
            let status = r.status();
            let body = r.text().await.unwrap_or_default();
            let version = serde_json::from_str::<serde_json::Value>(&body)
                .ok()
                .and_then(|v| {
                    v.get("about")?
                        .get("resource")?
                        .as_array()?
                        .iter()
                        .find_map(|r| {
                            if r.get("@name")?.as_str()? == "GeoServer" {
                                r.get("Version")?.as_str().map(|s| s.to_string())
                            } else {
                                None
                            }
                        })
                });
            Ok(ProbeResult {
                ok: status.is_success(),
                status: status.as_u16(),
                latency_ms,
                version,
                message: if status.is_success() {
                    None
                } else {
                    Some(format!("HTTP {status}"))
                },
            })
        }
        Err(e) => Ok(ProbeResult {
            ok: false,
            status: 0,
            latency_ms,
            version: None,
            message: Some(e.to_string()),
        }),
    }
}

#[tauri::command]
pub async fn geoserver_request(req: GeoServerRequest) -> AppResult<GeoServerResponse> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(20_000));
    let client = build_client(&req.credential, timeout)?;
    let url = build_url(&req.credential.base_url, &req.path, &req.query)?;
    let url_for_log = url.clone();
    let method = Method::from_bytes(req.method.to_ascii_uppercase().as_bytes())
        .map_err(|e| AppError::InvalidArg(format!("method: {e}")))?;

    let expect_json = req.body.is_some();
    let mut headers = merge_headers(&req.credential, &req.headers, expect_json)?;
    let mut request = client.request(method, url);

    if let Some(json) = req.body {
        headers
            .entry(CONTENT_TYPE)
            .or_insert(HeaderValue::from_static("application/json"));
        request = request.json(&json);
    } else if let Some(text) = req.raw_body {
        request = request.body(text);
    }

    let response = request.headers(headers).send().await?;
    let status: StatusCode = response.status();
    eprintln!("[geoserver_request] {} {} -> {}", req.method.to_ascii_uppercase(), url_for_log, status.as_u16());
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let body = response.text().await.unwrap_or_default();

    Ok(GeoServerResponse {
        ok: status.is_success(),
        status: status.as_u16(),
        content_type,
        body,
    })
}

#[tauri::command]
pub async fn geoserver_request_binary(req: GeoServerRequest) -> AppResult<GeoServerBinaryResponse> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(20_000));
    let client = build_client(&req.credential, timeout)?;
    let url = build_url(&req.credential.base_url, &req.path, &req.query)?;
    let url_for_log = url.clone();
    let method = Method::from_bytes(req.method.to_ascii_uppercase().as_bytes())
        .map_err(|e| AppError::InvalidArg(format!("method: {e}")))?;

    let expect_json = req.body.is_some();
    let mut headers = merge_headers(&req.credential, &req.headers, expect_json)?;
    let mut request = client.request(method, url);

    if let Some(json) = req.body {
        headers
            .entry(CONTENT_TYPE)
            .or_insert(HeaderValue::from_static("application/json"));
        request = request.json(&json);
    } else if let Some(text) = req.raw_body {
        request = request.body(text);
    }

    let response = request.headers(headers).send().await?;
    let status: StatusCode = response.status();
    eprintln!(
        "[geoserver_request_binary] {} {} -> {}",
        req.method.to_ascii_uppercase(),
        url_for_log,
        status.as_u16()
    );
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let bytes = response.bytes().await?;
    let body_base64 = base64::engine::general_purpose::STANDARD.encode(bytes);

    Ok(GeoServerBinaryResponse {
        ok: status.is_success(),
        status: status.as_u16(),
        content_type,
        body_base64,
    })
}

#[derive(Debug, Deserialize)]
pub struct GeoServerUploadRequest {
    pub credential: GeoServerCredential,
    /// REST 路径，例如 /rest/resource/workspaces/drainage/styles/pump_station.svg
    pub path: String,
    /// 本地文件绝对路径
    pub local_path: String,
    /// Content-Type，例如 image/svg+xml / image/png
    pub content_type: String,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct GeoServerRenameResourceRequest {
    pub credential: GeoServerCredential,
    /// 旧 REST 资源路径，例如 /rest/resource/workspaces/topp/styles/icons/a.svg
    pub old_path: String,
    /// 新 REST 资源路径，例如 /rest/resource/workspaces/topp/styles/icons/b.svg
    pub new_path: String,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

/**
 * 上传本地文件到 GeoServer Resource API（PUT 原始字节）。
 * - 用于上传 SVG/PNG/SLD 等图标或样式静态资源
 * - 不走 raw_body 走 reqwest::Body::from(Vec<u8>) 以支持二进制
 */
#[tauri::command]
pub async fn geoserver_upload_resource(
    req: GeoServerUploadRequest,
) -> AppResult<GeoServerResponse> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(60_000));
    let client = build_client(&req.credential, timeout)?;
    let url = build_url(&req.credential.base_url, &req.path, &HashMap::new())?;

    let bytes = tokio::fs::read(&req.local_path).await?;

    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&basic_auth_header(&req.credential.username, &req.credential.password))
            .map_err(|e| AppError::InvalidArg(format!("auth header: {e}")))?,
    );
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_str(&req.content_type)
            .map_err(|e| AppError::InvalidArg(format!("content-type: {e}")))?,
    );

    let response = client.put(url).headers(headers).body(bytes).send().await?;
    let status: StatusCode = response.status();
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let body = response.text().await.unwrap_or_default();

    Ok(GeoServerResponse {
        ok: status.is_success(),
        status: status.as_u16(),
        content_type,
        body,
    })
}

/**
 * 重命名/移动 GeoServer Resource：GET 旧资源字节 → PUT 到新路径 → DELETE 旧路径。
 * GeoServer Resource API 没有稳定的跨版本 rename JSON 接口，用后端中转可保留 PNG/JPG/SVG 等二进制内容。
 */
#[tauri::command]
pub async fn geoserver_rename_resource(
    req: GeoServerRenameResourceRequest,
) -> AppResult<GeoServerResponse> {
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(60_000));
    let client = build_client(&req.credential, timeout)?;
    let old_url = build_url(&req.credential.base_url, &req.old_path, &HashMap::new())?;
    let new_url = build_url(&req.credential.base_url, &req.new_path, &HashMap::new())?;

    let mut auth_headers = HeaderMap::new();
    auth_headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&basic_auth_header(&req.credential.username, &req.credential.password))
            .map_err(|e| AppError::InvalidArg(format!("auth header: {e}")))?,
    );

    let get_resp = client.get(old_url.clone()).headers(auth_headers.clone()).send().await?;
    let get_status = get_resp.status();
    if !get_status.is_success() {
        let body = get_resp.text().await.unwrap_or_default();
        return Ok(GeoServerResponse {
            ok: false,
            status: get_status.as_u16(),
            content_type: None,
            body,
        });
    }
    let content_type = get_resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "application/octet-stream".to_string());
    let bytes = get_resp.bytes().await?;

    let mut put_headers = auth_headers.clone();
    put_headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_str(&content_type)
            .map_err(|e| AppError::InvalidArg(format!("content-type: {e}")))?,
    );
    let put_resp = client.put(new_url.clone()).headers(put_headers).body(bytes).send().await?;
    let put_status = put_resp.status();
    if !put_status.is_success() {
        let body = put_resp.text().await.unwrap_or_default();
        return Ok(GeoServerResponse {
            ok: false,
            status: put_status.as_u16(),
            content_type: Some(content_type),
            body,
        });
    }

    let delete_resp = client.delete(old_url.clone()).headers(auth_headers).send().await?;
    let delete_status = delete_resp.status();
    let body = delete_resp.text().await.unwrap_or_default();
    eprintln!(
        "[geoserver_rename_resource] {} -> {} (delete {})",
        old_url,
        new_url,
        delete_status.as_u16()
    );

    Ok(GeoServerResponse {
        ok: delete_status.is_success(),
        status: delete_status.as_u16(),
        content_type: Some(content_type),
        body,
    })
}
