# GeoServer AI Style Studio

> This is the original GeoServer desktop workbench. The GeoStyle web platform is
> maintained in **gaopengbin/geostyle** (private); reusable libraries live in
> [OpenStyle](https://github.com/gaopengbin/openstyle).
> See [repository ownership](docs/repository-ownership.md).

> The default entry is now the **GeoStyle Agent Gallery**: five official, real-data OpenStyle works rendered as static WebP thumbnails, with live map rendering deferred to the work detail and creation routes. Upload a local GeoJSON/JSON dataset or Remix an official work into a persistent local project, then continue in Instant Creation or the professional GeoServer workspace. The preset path requires no GeoServer account or AI API key.

**English** | [简体中文](README.zh-CN.md)

A desktop workbench for generating, previewing, validating, and publishing map styles with a Cartography Agent. GeoServer is the first complete adapter and reference workflow, not the boundary of the core architecture.

GeoServer AI Style Studio is built for local GIS operators, cartographers, and GeoServer style authors. It connects to a real GeoServer instance, inspects layers and fields, asks an AI model to produce a structured StyleModel, compiles it into SLD, previews it through WMS, then runs publish checks before writing the style back to GeoServer.

The screenshot below shows the professional GeoServer workspace retained behind the Gallery and Instant Creation routes.

![GeoServer AI Style Studio professional workspace](docs/images/style-studio-current.png)

## Highlights

- Desktop-first UI: large map preview on the left, focused Agent conversation on the right.
- Real GeoServer integration: REST, WMS, WFS samples, style upload, layer style binding, and publish audit.
- AI style generation: supports Claude Messages, OpenAI-compatible chat routes, and local CC-Switch routing.
- OpenStyle pipeline: structured style model, SLD compilation, scale ranges, line-following labels, and preflight checks.
- Adapter-first core: the Agent depends on source, preview, publish, and compiler contracts instead of calling GeoServer APIs directly.
- Draft preview workflow: the GeoServer adapter materializes a layer-scoped `__draft_preview_*` style, then previews it through standard WMS.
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

The repository vendors the exact OpenStyle integration tarballs used by the app:

```text
vendor/openstyle/openstyle-schema-0.6.0.tgz
vendor/openstyle/openstyle-adapter-0.6.0.tgz
vendor/openstyle/openstyle-cartography-0.6.0.tgz
vendor/openstyle/openstyle-openlayers-0.6.0.tgz
```

They are built from the canonical OpenStyle monorepo and make a clean clone/CI install self-contained until the packages are published to npm.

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
6. Let the active adapter materialize and render a draft preview.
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
src/cartography          Engine-neutral contracts, write policy, and compiler adapters
src/adapters/geoserver   First source/render/publish adapter implementation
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

- `@openstyle/schema`: whole-map `OpenStyle` and layer-level `StyleModel` schemas
- `@openstyle/cartography`: data profile, intent, review, and repair contracts
- `@openstyle/adapter`: explicit native/emulated/unsupported capability negotiation
- `@openstyle/compiler`: StyleModel to SLD compiler
- `@openstyle/openlayers`: deterministic whole-map renderer compiler
- `@openstyle/ai`: prompts, model shaping, and AI-side rules

The Instant Creation path now uses:

- provenance-aware `LayerProfile` inspection
- a separate `CartographyIntent` linked through `intentRef`
- one canonical OpenStyle 0.6 whole-map root
- capability negotiation before OpenLayers compilation
- render lineage containing schema, adapter, target, and negotiated capabilities

## Cartography Adapter Architecture

The product core is intentionally broader than GeoServer:

```text
Data source / map engine
        ↓
CartographyAdapter
        ↓
Cartography Agent
        ↓
OpenStyle 0.6 whole-map root
        ↓
CompilerAdapter + RendererAdapter + PublisherAdapter
```

The current GeoServer adapter implements real layer inspection, WFS samples, scoped draft preview, published-style reads, and guarded SLD publishing. OpenStyle now also includes whole-map OpenLayers and MapLibre compilers. The professional GeoServer workspace still uses its compatible layer-level `StyleModel → SLD` route and will migrate incrementally rather than pretending the workflows are already identical.

Write policy is enforced at the adapter boundary. Read-only sessions, unconfirmed production sessions, and unapproved overwrites cannot write even if a model attempts to call a publish tool directly.

See [GeoStyle Agent × OpenStyle 0.6 integration boundaries](docs/architecture/openstyle-0.6-integration.md) for the implemented chain, legacy-project migration, and the remaining professional-workspace boundary.

## Roadmap

- Publish OpenStyle packages to npm and remove the local tarball dependency.
- Split render, critique, and repair into engine-neutral Agent tools.
- Migrate the professional GeoServer workspace from layer-only state to the canonical whole-map root.
- Add QGIS and Cesium adapters through the same explicit capability contract.
- Polish setup documentation for a clean external clone.
- Add richer Agent reasoning display.
- Add SLD diff cards in the conversation timeline.
- Show sub-step progress for long tool runs.
- Add quick reply chips for common follow-up actions.
- Clean remaining Chinese text and punctuation artifacts in the UI.

## License

No license has been declared yet. Treat the project as private/proprietary until a license is added.
