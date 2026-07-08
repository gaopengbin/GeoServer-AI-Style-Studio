use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCompleteArgs {
    /// AI base URL，例如 https://api.openai.com/v1 或 http://127.0.0.1:15721/v1
    pub api_url: String,
    pub api_key: Option<String>,
    #[serde(default)]
    pub api_format: Option<String>,
    pub model: String,
    pub messages: Vec<AiMessage>,
    #[serde(default)]
    pub temperature: Option<f32>,
    /// OpenAI Chat JSON mode only. Claude Messages uses prompt instructions instead.
    #[serde(default)]
    pub json_mode: bool,
    #[serde(default)]
    pub timeout_sec: Option<u64>,
    /// 额外透传给请求 body 的字段（高级用户）
    #[serde(default)]
    pub extra: Option<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCompleteResult {
    pub content: String,
    pub model: String,
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub total_tokens: Option<u64>,
    pub finish_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiListModelsArgs {
    pub api_url: String,
    pub api_key: Option<String>,
    #[serde(default)]
    pub api_format: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelInfo {
    pub id: String,
    pub owned_by: Option<String>,
}

fn join_url(base: &str, path: &str) -> String {
    let b = base.trim_end_matches('/');
    let p = path.trim_start_matches('/');
    format!("{}/{}", b, p)
}

fn attach_bearer(
    request: reqwest::RequestBuilder,
    api_key: Option<&str>,
) -> reqwest::RequestBuilder {
    if let Some(api_key) = api_key.map(str::trim).filter(|s| !s.is_empty()) {
        request.bearer_auth(api_key)
    } else {
        request
    }
}

fn attach_anthropic_headers(
    request: reqwest::RequestBuilder,
    api_key: Option<&str>,
) -> reqwest::RequestBuilder {
    let request = request.header("anthropic-version", "2023-06-01");
    if let Some(api_key) = api_key.map(str::trim).filter(|s| !s.is_empty()) {
        request.header("x-api-key", api_key)
    } else {
        request.header("x-api-key", "local-proxy")
    }
}

fn is_anthropic_format(format: Option<&str>) -> bool {
    matches!(format, Some("anthropic-messages") | Some("claude-messages"))
}

#[tauri::command]
pub async fn ai_complete(args: AiCompleteArgs) -> AppResult<AiCompleteResult> {
    if args.api_url.trim().is_empty() {
        return Err(AppError::InvalidArg("apiUrl 不能为空".into()));
    }
    if args.model.trim().is_empty() {
        return Err(AppError::InvalidArg("model 不能为空".into()));
    }

    let timeout = Duration::from_secs(args.timeout_sec.unwrap_or(120));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .danger_accept_invalid_certs(true)
        .build()?;

    let anthropic = is_anthropic_format(args.api_format.as_deref());
    let mut body = if anthropic {
        let system_prompt = args
            .messages
            .iter()
            .filter(|m| m.role == "system")
            .map(|m| m.content.as_str())
            .collect::<Vec<_>>()
            .join("\n\n");
        let messages = args
            .messages
            .iter()
            .filter(|m| m.role != "system")
            .map(|m| {
                json!({
                    "role": m.role,
                    "content": m.content,
                })
            })
            .collect::<Vec<_>>();

        let mut body = json!({
            "model": args.model,
            "max_tokens": 4096,
            "messages": messages,
        });
        if !system_prompt.is_empty() {
            body["system"] = json!(system_prompt);
        }
        body
    } else {
        json!({
            "model": args.model,
            "messages": args.messages.iter().map(|m| json!({
                "role": m.role,
                "content": m.content,
            })).collect::<Vec<_>>(),
        })
    };

    if let Some(t) = args.temperature {
        body["temperature"] = json!(t);
    }
    if args.json_mode && !anthropic {
        body["response_format"] = json!({ "type": "json_object" });
    }
    if let Some(Value::Object(extra)) = args.extra {
        if let Value::Object(ref mut obj) = body {
            for (k, v) in extra {
                obj.insert(k, v);
            }
        }
    }

    let url = join_url(
        &args.api_url,
        if anthropic {
            "messages"
        } else {
            "chat/completions"
        },
    );
    let request = if anthropic {
        attach_anthropic_headers(client.post(&url).json(&body), args.api_key.as_deref())
    } else {
        attach_bearer(client.post(&url).json(&body), args.api_key.as_deref())
    };
    let resp = request.send().await?;

    let status = resp.status();
    let text = resp.text().await?;
    if !status.is_success() {
        return Err(AppError::InvalidArg(format!(
            "AI 请求失败 {}: {}",
            status.as_u16(),
            text
        )));
    }

    let v: Value = serde_json::from_str(&text)?;
    let (content, finish_reason, prompt_tokens, completion_tokens, total_tokens) = if anthropic {
        let content = v
            .get("content")
            .and_then(|content| content.as_array())
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| item.get("text").and_then(|text| text.as_str()))
                    .collect::<Vec<_>>()
                    .join("")
            })
            .unwrap_or_default();
        let finish_reason = v
            .get("stop_reason")
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let usage = v.get("usage");
        let prompt_tokens = usage.and_then(|u| u.get("input_tokens")).and_then(|x| x.as_u64());
        let completion_tokens = usage
            .and_then(|u| u.get("output_tokens"))
            .and_then(|x| x.as_u64());
        let total_tokens = match (prompt_tokens, completion_tokens) {
            (Some(input), Some(output)) => Some(input + output),
            _ => None,
        };
        (
            content,
            finish_reason,
            prompt_tokens,
            completion_tokens,
            total_tokens,
        )
    } else {
        let choice = v
            .get("choices")
            .and_then(|c| c.get(0))
            .ok_or_else(|| AppError::InvalidArg(format!("AI 返回缺少 choices: {}", text)))?;

        let content = choice
            .get("message")
            .and_then(|m| m.get("content"))
            .and_then(|c| c.as_str())
            .unwrap_or("")
            .to_string();
        let finish_reason = choice
            .get("finish_reason")
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let usage = v.get("usage");
        let prompt_tokens = usage.and_then(|u| u.get("prompt_tokens")).and_then(|x| x.as_u64());
        let completion_tokens = usage
            .and_then(|u| u.get("completion_tokens"))
            .and_then(|x| x.as_u64());
        let total_tokens = usage
            .and_then(|u| u.get("total_tokens"))
            .and_then(|x| x.as_u64());
        (
            content,
            finish_reason,
            prompt_tokens,
            completion_tokens,
            total_tokens,
        )
    };
    let model = v
        .get("model")
        .and_then(|s| s.as_str())
        .unwrap_or(&args.model)
        .to_string();

    Ok(AiCompleteResult {
        content,
        model,
        prompt_tokens,
        completion_tokens,
        total_tokens,
        finish_reason,
    })
}

#[tauri::command]
pub async fn ai_list_models(args: AiListModelsArgs) -> AppResult<Vec<AiModelInfo>> {
    if args.api_url.trim().is_empty() {
        return Err(AppError::InvalidArg("apiUrl 不能为空".into()));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .danger_accept_invalid_certs(true)
        .build()?;

    let anthropic = is_anthropic_format(args.api_format.as_deref());
    let url = join_url(&args.api_url, "models");
    let request = if anthropic {
        attach_anthropic_headers(client.get(&url), args.api_key.as_deref())
    } else {
        attach_bearer(client.get(&url), args.api_key.as_deref())
    };
    let resp = request.send().await?;
    let status = resp.status();
    let text = resp.text().await?;

    if !status.is_success() {
        return Err(AppError::InvalidArg(format!(
            "AI models 请求失败 {}: {}",
            status.as_u16(),
            text
        )));
    }

    let v: Value = serde_json::from_str(&text)?;
    let data = v
        .get("data")
        .or_else(|| v.get("models"))
        .and_then(|data| data.as_array())
        .ok_or_else(|| AppError::InvalidArg(format!("AI models 返回缺少 data/models: {}", text)))?;

    let models = data
        .iter()
        .filter_map(|item| {
            let id = item
                .get("id")
                .or_else(|| item.get("model"))
                .and_then(|value| value.as_str())?
                .to_string();
            let owned_by = item
                .get("owned_by")
                .or_else(|| item.get("ownedBy"))
                .and_then(|value| value.as_str())
                .map(|value| value.to_string());
            Some(AiModelInfo { id, owned_by })
        })
        .collect::<Vec<_>>();

    Ok(models)
}
