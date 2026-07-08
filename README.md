# GeoServer AI Style Studio

React + Tauri desktop workspace for generating, previewing, validating, and publishing GeoServer SLD styles with a chat-first AI workflow.

## Current Product Path

- React/Tauri desktop shell with left map preview and right chat/control panel, backed by local AI Elements-style conversation and prompt input components.
- Focus mode defaults to a clean left preview + right conversation layout, with advanced GeoServer/AI/SLD panels available on demand.
- Agent run log records GeoServer, WFS, AI, SLD, diagnostics, and publish steps with phase labels and timing.
- Run summaries group each generation or publish attempt into a replayable outcome with target, status, timing, and related tool steps.
- Real GeoServer integration through Tauri commands for REST, WMS, credentials, and publishing.
- AI style generation through selectable Claude Messages `/v1/messages` or OpenAI Chat `/v1/chat/completions` protocols.
- CC-Switch routing preset at `http://127.0.0.1:15721/v1`.
- Authenticated WMS preview in the desktop app, with browser preview fallback.
- Publish policy checks, local SLD preflight validation, SLD diff, version history, publish audit, and runtime diagnostics.
- Runtime config import/export for moving GeoServer and AI route settings between environments without exporting secrets.
- Editable SLD artifact workflow with format/copy utilities for manually repairing generated styles before policy check and publish.
- Manual WMS preview refresh with cache-busting for external GeoServer or style changes.
- Startup restore for saved runtime settings: after local secrets are restored, the app can reconnect GeoServer, refresh AI models, and test the configured AI route automatically.
- Chat-driven operations for connecting GeoServer, switching layers, testing AI routes, refreshing models, running diagnostics, and publishing.

## Development

```powershell
pnpm install
pnpm dev
```

Open the Vite preview at:

```text
http://127.0.0.1:1420/
```

For real GeoServer and credential-backed AI calls, run the Tauri desktop app:

```powershell
pnpm tauri:dev
```

If pnpm script approval blocks the Tauri CLI in a local environment, use the local binary directly:

```powershell
node_modules\.bin\tauri dev
```

## Verification

Run the full repeatable verification:

```powershell
pnpm verify
```

Also probe an already running dev server:

```powershell
pnpm verify:dev
```

If no Vite server is already running, `verify:dev` starts a temporary server on `127.0.0.1:1420`, probes it, and then stops it.

The verification checks:

- TypeScript with `tsc --noEmit`
- Vite production build
- Rust/Tauri backend with `cargo check`
- Optional local dev server smoke test at `http://127.0.0.1:1420/`

## Runtime Setup

Saved runtime settings are restored on startup. After the Tauri credential service restores local secrets, the app attempts a one-time reconnect using the saved GeoServer URL and AI route:

- GeoServer reconnect loads real layers and restores the active map preview workflow.
- AI route restore refreshes `/v1/models`.
- If a model is already configured, the app also runs a lightweight route ping using the selected protocol.
- Focus / Advanced view mode is remembered locally, so the workspace opens in the last mode you used.

### GeoServer

Configure the connection strip in the app:

- GeoServer base URL, for example `http://localhost:8080/geoserver`
- Username and password
- Target environment: `dev`, `test`, `demo`, or `prod`
- Access mode: `read/write` or `read-only`

The desktop app stores the GeoServer password through the Tauri credential service. Browser preview uses a localStorage dev fallback only.

### AI / CC-Switch

Use the AI route panel:

- Choose `CC-Switch` for local routing.
- Use local route preset: `http://127.0.0.1:15721/v1`.
- Set the model name as routed by CC-Switch, then choose `Claude Messages` for Claude routes or `OpenAI Chat` for OpenAI-compatible routes.
- Enter the API key expected by the route, or leave it empty when CC-Switch owns the upstream provider credentials.
- Use `Refresh models` to read `/v1/models` from CC-Switch or any OpenAI-compatible route, then pick or type the routed model name.

The app calls one of:

```text
/v1/messages
/v1/chat/completions
```

The desktop app stores the AI key through the Tauri credential service. Browser preview uses a localStorage dev fallback only.

## Chat Workflow

The right-side conversation panel accepts both normal style prompts and operation commands.

Use style prompts to generate SLD for the selected layer, for example:

```text
Create a clean professional polygon style with a blue fill, white outline, and labels from NAME.
```

Use operation prompts to drive the real runtime workflow:

- `连接 GeoServer` or `Connect GeoServer` loads real GeoServer layers.
- `设置 GeoServer http://localhost:8080/geoserver` or `set GeoServer https://host/geoserver` updates the GeoServer base URL.
- `设置 GeoServer 用户 admin` or `set GeoServer user admin` updates the GeoServer username. Enter passwords in Advanced setup so they stay in the secure credential flow.
- `设置 GeoServer 环境 prod` or `set GeoServer env test` changes the publish target classification: `dev`, `test`, `demo`, or `prod`.
- `设置 GeoServer read-only` or `set GeoServer read/write` changes whether publishing is blocked or allowed by policy checks.
- `图层列表`, `layers`, or `list layers` lists the real GeoServer layers currently loaded in chat, including geometry type, CRS, field count, default style, and active layer marker.
- `切换图层 workspace:name` or `switch layer workspace:name` changes the active target layer and refreshes the preview.
- `字段列表`, `schema`, or `fields` shows the selected layer's real GeoServer field schema, CRS, bbox, styles, and field examples used by AI style generation.
- `样本值`, `samples`, or `wfs samples` fetches real WFS feature property samples for the selected layer and lists representative values in chat before AI style generation.
- `设置样式名 roads_dark_v1`, `set style name roads_dark_v1`, or `/style roads_dark_v1` changes the publish style name and clears the previous publish confirmation.
- `发布检查`, `ready`, or `preflight` shows a non-writing readiness summary for style generation and publishing, including AI route, selected layer, SLD artifact, write access, target confirmations, and local SLD preflight checks.
- `确认生产发布` or `confirm production publish` confirms an intentional production target write.
- `确认发布目标` or `confirm publish target` confirms the current layer/style target before publishing.
- `允许覆盖` or `allow overwrite` enables overwriting an existing GeoServer style; `禁止覆盖` or `disable overwrite` turns it back off.
- `覆盖原因 approved style update` or `overwrite reason approved style update` records the required overwrite reason.
- `测试 AI` or `Test CC-Switch` checks the current selected AI route protocol.
- `设置 AI 路由 http://127.0.0.1:15721/v1` or `set AI route https://host/v1` updates the AI-compatible base URL.
- `刷新模型`, `模型列表`, `models`, or `list models` reads `/v1/models` from CC-Switch or the configured OpenAI-compatible endpoint, then lists the returned model IDs in chat.
- `切换到 CC-Switch`, `使用 OpenAI-compatible`, or `switch to OpenAI-compatible` changes the AI route mode from chat.
- `切换模型 claude-sonnet-4-6`, `切换模型 gpt-4.1`, or `use model routed-model-name` changes the AI model used for the next route test or style generation.
- `状态`, `当前状态`, `status`, or `summary` returns the current workspace summary: GeoServer target, loaded layers, active layer, WMS preview state, AI route/model, style target, publish confirmations, policy state, and audit status.
- `run summaries`, `session summary`, or `recent runs` shows the latest generation/publish outcomes in chat, including target, status, timing, and related tool step count.
- `帮助`, `help`, or `commands` shows the chat command guide, including real GeoServer setup, CC-Switch routing, model selection, diagnostics, and publish safety commands.
- `credentials`, `password`, `API key`, or `设置密码` opens Advanced setup and redacts the typed secret in chat. GeoServer passwords and direct-route API keys must be entered through the password fields so they stay in the local credential flow.
- `诊断` or `Diagnostics` runs GeoServer, AI route, WMS preview, and publish policy checks.
- `发布` or `Publish` writes the current SLD to GeoServer and binds it as the layer style.

- `policy check` or `publish policy` runs the full publish policy check from chat, including GeoServer style-name conflict detection when a layer/style target is available.
- `SLD` or `style artifact` summarizes the current SLD artifact, rule/symbolizer counts, local preflight state, and server diff state.
- `copy SLD` copies the current SLD XML to the clipboard; `format SLD` formats the editable SLD artifact and clears stale publish confirmation.
- `review generated style` summarizes the latest generated StyleModel and SLD before publishing; `confirm generated style` confirms the current layer/style target and immediately runs the publish policy check.

- `preview server`, `preview draft`, or `preview published` switches the left preview between the current GeoServer style, the local generated SLD draft state, and the most recently published style.
- `setup guide`, `connection guide`, or `quick start` shows the chat-first setup guide for real GeoServer, credentials, layer selection, CC-Switch/OpenAI-compatible AI routing, generation, preview, and publish checks.

Quick action chips under the message list trigger the same operations without typing the command text.

## Runtime Config Portability

Use `Export config` to copy non-sensitive runtime settings to the clipboard, including GeoServer URL, environment, access mode, AI route mode, model, and API base URL.

Secrets are intentionally excluded:

- AI API keys
- GeoServer passwords

Use `Import config` to paste the exported JSON into another environment. Existing local secrets are preserved and must be configured on each machine.

## Legacy Vue Source

The previous Vue/Pinia/Naive implementation has been moved out of the active React/Tauri source tree into:

```text
legacy-vue-src/
```

The active app source is under:

```text
src/app
src/features
src/services
src/styles
src/types
src/utils
```
