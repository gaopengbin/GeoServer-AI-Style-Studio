# GeoServer AI Style Studio

> This is the original GeoServer desktop workbench. The GeoStyle web platform is
> maintained in **gaopengbin/geostyle** (private); reusable libraries live in
> [OpenStyle](https://github.com/gaopengbin/openstyle).
> See [repository ownership](docs/repository-ownership.md).

**English** | [简体中文](README.zh-CN.md)

A desktop workbench for generating, previewing, validating, and publishing GeoServer SLD styles with an AI-assisted workflow.

GeoServer AI Style Studio is built for local GIS operators, cartographers, and GeoServer style authors. It connects to a real GeoServer instance, inspects layers and fields, asks an AI model to produce a structured StyleModel, compiles it into SLD, previews it through WMS, then runs publish checks before writing the style back to GeoServer.

![GeoServer AI Style Studio screenshot](docs/images/style-studio-current.png)

## Highlights

- Desktop-first UI: large map preview on the left, focused Agent conversation on the right.
- Real GeoServer integration: REST, WMS, WFS samples, style upload, layer style binding, and publish audit.
- AI style generation: supports Claude Messages, OpenAI-compatible chat routes, and local CC-Switch routing.
- OpenStyle pipeline: structured style model, SLD compilation, scale ranges, line-following labels, and preflight checks.
- Draft preview workflow: generated SLD is uploaded as `__draft_preview`, then previewed through standard GeoServer WMS.
- Publish safety: read-only mode, target confirmation, production confirmation, overwrite guard, overwrite reason, and local SLD validation.
- Runtime portability: export/import non-secret settings while keeping API keys and GeoServer passwords local.
- Editable artifact flow: inspect, format, copy, diff, and repair generated SLD before publishing.

## Current Status

This repository contains the React/Tauri rewrite of an earlier Vue prototype. The app is usable as a local development build, but it is still pre-release.

- Version: `0.1.0`
- Desktop shell: Tauri v2
- Frontend: React 19, Vite, Tailwind CSS
- GIS preview: OpenLayers
- AI runtime: Vercel AI SDK v7
- Style packages: `@openstyle/schema`, `@openstyle/compiler`, `@openstyle/ai`

Important dependency note:

The current `package.json` consumes local OpenStyle tarballs:

```text
../openstyle-tarballs/openstyle-schema-0.5.0.tgz
../openstyle-tarballs/openstyle-compiler-0.5.0.tgz
../openstyle-tarballs/openstyle-ai-0.5.0.tgz
```

Until OpenStyle is published to npm, a clean clone needs those tarballs beside this repository.

## Quick Start

Prerequisites:

- Node.js 22+
- pnpm 9+
- Rust stable toolchain
- A running GeoServer instance for real preview and publishing

Install dependencies:

```powershell
pnpm install
```

Start the web preview:

```powershell
pnpm dev
```

Open:

```text
http://127.0.0.1:1420/
```

Run the desktop app:

```powershell
pnpm tauri:dev
```

If `pnpm` blocks a non-interactive dependency refresh with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`, run:

```powershell
$env:CI = "true"
pnpm install
```

## Configuration

### GeoServer

Configure in the app:

- Base URL, for example `http://localhost:8080/geoserver`
- Username and password
- Target environment: `dev`, `test`, `demo`, or `prod`
- Access mode: `read/write` or `read-only`

The desktop app stores GeoServer passwords through the Tauri credential flow. The browser-only preview uses a local development fallback.

### AI Route

The app can call either:

```text
/v1/messages
/v1/chat/completions
```

For local CC-Switch routing, use:

```text
http://127.0.0.1:15721/v1
```

Choose the protocol that matches the route:

- `Claude Messages` for Anthropic-style `/v1/messages`
- `OpenAI Chat` for OpenAI-compatible `/v1/chat/completions`

The desktop app stores direct-route API keys through the local credential flow. If CC-Switch owns upstream credentials, the app route can use an empty placeholder key.

## Typical Workflow

1. Connect to GeoServer.
2. Load layers and select the target layer.
3. Fetch fields and optional WFS sample values.
4. Describe the desired cartographic style in chat.
5. Let the Agent generate a StyleModel and compile SLD.
6. Preview the draft through `__draft_preview`.
7. Review the SLD summary, diff, and publish checks.
8. Confirm the target and publish the style to GeoServer.

Example prompt:

```text
Create a clean professional road style. Use the road class field for scale-aware line widths, and show road names as labels following the line.
```

Useful chat commands:

```text
help
status
connect geoserver
list layers
switch layer workspace:name
fields
wfs samples
test ai
list models
preview draft
preview published
policy check
copy SLD
format SLD
publish
```

Chinese commands are also supported. Use `help` or `commands` inside the chat panel for the current command guide.

## Verification

Run the full local verification:

```powershell
pnpm verify
```

The verification script checks:

- TypeScript: `tsc --noEmit`
- Production frontend build
- Tauri/Rust backend: `cargo check`
- Optional dev server smoke test

To probe an already running development server:

```powershell
pnpm verify:dev
```

## Repository Layout

```text
src/app                  React app entry
src/features/style-agent Chat, map preview, tools, and Agent workflow
src/services             GeoServer, AI, config, credentials, audit
src/styles               Application styles
src-tauri                Tauri desktop shell and Rust commands
mcp/geoserver            GeoServer MCP helper
legacy-vue-src           Previous Vue prototype, kept for reference
docs/images              README and documentation images
```

## OpenStyle

The style generation path depends on the OpenStyle packages:

- `@openstyle/schema`: validated style model schema
- `@openstyle/compiler`: StyleModel to SLD compiler
- `@openstyle/ai`: prompts, model shaping, and AI-side rules

Current OpenStyle capabilities used by this app:

- scale-dependent styling
- SLD preflight validation
- line label placement with GeoServer vendor options
- intent checks so AI does not silently skip requested labels

## Roadmap

- Publish OpenStyle packages to npm and remove the local tarball dependency.
- Polish setup documentation for a clean external clone.
- Add richer Agent reasoning display.
- Add SLD diff cards in the conversation timeline.
- Show sub-step progress for long tool runs.
- Add quick reply chips for common follow-up actions.
- Clean remaining Chinese text and punctuation artifacts in the UI.

## License

No license has been declared yet. Treat the project as private/proprietary until a license is added.
