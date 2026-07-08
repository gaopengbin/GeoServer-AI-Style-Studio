# Desktop GIS Ops Console UI Skill

## Purpose

Use this skill to design and implement high-fidelity UI for **GeoServer AI Studio**, a local desktop client for GeoServer / GeoWebCache / GIS layer publishing / AI-assisted cartography.

This product is **not a SaaS web dashboard**.  
It is a **professional desktop workstation app** built with Tauri, React, Tailwind CSS, shadcn/ui, lucide-react, and Recharts.

The target feeling is:

> VS Code + Docker Desktop + Postman + ArcGIS Pro + QGIS + JetBrains IDE  
> with a graphite navy shadcn/ui visual system.

---

## Product Positioning

GeoServer AI Studio is a local desktop workbench for:

- GeoServer connection management
- GeoWebCache monitoring
- Workspace management
- Layer management
- Style Studio / SLD management
- AI cartography / AI style generation
- Symbol library
- Publish jobs
- Cache management
- Logs
- System settings

The UI should feel like a **GIS DevTools Console**, not a cloud admin panel.

---

## Core Design Principles

### 1. Desktop Client First

Design like a native desktop tool.

Use:

- Window titlebar feel
- Compact toolbar
- Activity bar
- Secondary sidebar
- Multi-panel workbench
- Status bar
- Log console
- Resizable panels
- Command palette search
- Dense controls

Avoid:

- Marketing SaaS layout
- Overly spacious web dashboard
- Landing-page aesthetics
- Pure KPI-only admin dashboards

### 2. Professional GIS Workbench

The UI should feel credible to GIS engineers, DevOps engineers, and geospatial data operators.

Include real GIS / GeoServer concepts:

- GeoServer REST
- GeoWebCache
- Workspace
- Layer
- Style / SLD
- WMS / WFS / WMTS
- Tile cache
- Publish jobs
- BBOX
- CRS / projection
- Layer preview
- Logs and errors

### 3. High Information Density

This is a professional tool, not a consumer app.

Use compact but readable UI:

- Dense tables
- Small badges
- Compact cards
- Toolbar controls
- Metric groups
- Split panels
- Inline status indicators
- Log rows

Do not waste space.

### 4. Low-Saturation Graphite Navy Theme

The interface should be dark, gray-blue, muted, and trustworthy.

Avoid:

- Neon blue
- Cyberpunk glow
- Pure black backgrounds
- Bright gradients
- Big-screen visualization style
- Overly saturated colors

---

## Visual Style Keywords

Use these keywords when prompting or designing:

```txt
Desktop Workbench
GIS Studio
GeoServer Console
DevTools Console
Graphite Navy
Slate Dark
Low Saturation
High Density
Soft Border
Muted Blue
Compact Toolbar
Status Bar
Resizable Panels
Command Palette
Log Console
Professional GIS Tool
Tauri Desktop Client
```

Avoid these keywords:

```txt
SaaS Dashboard
Marketing Dashboard
Cyberpunk
Neon
Big Screen
Data Visualization Wall
Landing Page
Ant Design Admin Template
Overly Rounded
Overly Spacious
```

---

## Visual References

Use as inspiration:

- VS Code
- JetBrains IDE / IntelliJ
- Docker Desktop
- Postman
- ArcGIS Pro
- QGIS
- TablePlus
- Grafana Cloud dark panels
- GitHub Dark
- shadcn/ui dark mode

Do **not** copy these products directly. Use them as style direction.

---

## Color System

### Base Backgrounds

```css
:root {
  --window-bg: #07111C;
  --titlebar-bg: #08111D;
  --activitybar-bg: #06101B;
  --sidebar-bg: #081522;
  --toolbar-bg: #0B1726;

  --panel-bg: #0E1B2A;
  --panel-bg-hover: #12243A;
  --panel-inner-bg: #0A1624;
  --panel-deep-bg: #07111C;

  --input-bg: #081827;
  --statusbar-bg: #06101B;
}
```

### Borders

```css
:root {
  --border-soft: rgba(148, 163, 184, 0.08);
  --border-default: rgba(148, 163, 184, 0.12);
  --border-strong: rgba(148, 163, 184, 0.18);
  --border-active: rgba(59, 130, 246, 0.35);
}
```

Guidance:

- Borders should be subtle.
- Do not draw every component with heavy outlines.
- Use shadows, background contrast, and spacing to create hierarchy.

### Text

```css
:root {
  --text-primary: #EAF2FF;
  --text-secondary: #A8B7C8;
  --text-muted: #718096;
  --text-disabled: #4B5563;
}
```

Usage:

- Page title: `--text-primary`
- Panel title: `--text-primary`
- Body text: `--text-secondary`
- Labels and helper text: `--text-muted`
- Disabled state: `--text-disabled`

### Semantic Colors

```css
:root {
  --primary: #3B82F6;
  --primary-soft: rgba(59, 130, 246, 0.16);

  --cyan: #22D3EE;
  --cyan-soft: rgba(34, 211, 238, 0.14);

  --success: #22C55E;
  --success-soft: rgba(34, 197, 94, 0.14);

  --warning: #F59E0B;
  --warning-soft: rgba(245, 158, 11, 0.14);

  --danger: #EF4444;
  --danger-soft: rgba(239, 68, 68, 0.14);

  --purple: #8B5CF6;
  --purple-soft: rgba(139, 92, 246, 0.16);
}
```

### Semantic Mapping

```txt
Blue     = GeoServer / primary action / active navigation
Cyan     = publishing / realtime process / flow
Green    = healthy / success / available
Orange   = warning / pending / cache jobs
Red      = failed / error / alert
Purple   = AI / model / style generation
Gray     = neutral infrastructure data
```

---

## Typography

Use:

```css
font-family:
  Inter,
  "SF Pro Display",
  "SF Pro Text",
  "PingFang SC",
  "Microsoft YaHei",
  sans-serif;
```

Recommended scale:

```txt
Window title / app name:       14px / 650
Page title:                    24px / 700
Page subtitle:                 13px / 400
Section label:                 11px / 700 / letter-spacing 0.08em
Panel title:                   15px / 650
Card label:                    12px / 500
Body text:                     13px / 400
Helper text:                   12px / 400
Metric number:                 28px / 700
Small metric:                  18px / 650
Badge text:                    11px / 600
Table text:                    13px / 400
Log text:                      12px / 400 / monospace optional
```

Avoid using pure white for all text.

---

## Layout System

### Desktop Window

The page should feel like a desktop application window.

Recommended dimensions for design mockups:

```txt
Canvas: 1600 × 1000 or 1440 × 900
Titlebar height: 40px
Toolbar height: 56px
Activity bar width: 48px
Secondary sidebar width: 176px
Status bar height: 32px
Main padding: 16px
Panel gap: 10px - 14px
Panel radius: 10px - 14px
```

---

## Recommended App Shell

### Structure

```txt
┌─────────────────────────────────────────────────────────────┐
│ Titlebar                                                    │
├──────┬──────────────┬───────────────────────────────────────┤
│      │              │ Toolbar                               │
│ Act. │ Secondary    ├───────────────────────────────────────┤
│ Bar  │ Sidebar      │ Main Workbench                        │
│      │              │                                       │
│      │              │                                       │
├──────┴──────────────┴───────────────────────────────────────┤
│ Status Bar                                                  │
└─────────────────────────────────────────────────────────────┘
```

### Titlebar

Use a custom Tauri-like titlebar feel.

Contains:

- Small app icon
- `GeoServer AI Studio`
- Window control area feel
- Optional current project name

Do not make it look like a website header.

### Toolbar

Contains compact controls:

- Environment selector: `[DEV] 本地开发环境`
- Workspace selector: `sf`
- Current layer selector: `archsites`
- Command palette search: `搜索 (Ctrl+K)`
- Preview button
- Save button
- Publish Layer primary button
- Sync status
- Notification
- Settings

### Activity Bar

Narrow vertical icon rail similar to VS Code.

Recommended icons:

- Overview
- Server
- Layers
- Style Studio
- AI Cartography
- Publish Jobs
- Cache Manager
- Logs
- Settings

### Secondary Sidebar

Shows current module navigation.

Example:

```txt
Overview

Connections
- GeoServer Connections
- Service Status
- Logs

Data
- Workspace Manager
- Layer Manager
- Style Studio
- Symbol Library

Publish
- Publish Jobs
- Cache Manager

AI
- AI Cartography
- AI Style Generation
- AI Toolbox

System
- Settings
- User Permissions
- Operation Logs
```

### Status Bar

Fixed bottom desktop-style status bar.

Contains:

- System health
- Alerts
- Task queue count
- CPU
- Memory
- Disk
- Sync time
- Current workspace / layer
- Connection state

---

## Main Workbench Layout

Use a multi-panel professional workbench layout.

Recommended layout:

```txt
Top summary strip:
- Current connection
- GeoServer version
- GeoWebCache version
- Workspace
- Layer count
- Style count
- Publish success
- Publish failed

Middle grid:
Left:  Service Status
Center: Publish Activity / Job Queue
Center-right: AI Cartography
Right: Mini GIS Preview

Bottom grid:
Left: Workspace Manager table
Center: Publish Trend chart
Right: Log Output
```

This layout should feel like a tool workspace, not a marketing dashboard.

---

## Required Panels

### 1. Current Connection Strip

Show:

- GeoServer endpoint
- Running state
- GeoServer version
- GeoWebCache version
- Workspace
- Layer count
- Style count
- Publish success
- Publish failed

Style:

- Compact horizontal strip
- Small icon tiles
- Inline metric groups
- Weak dividers

### 2. Service Status Panel

Must include:

GeoServer:

- Version
- Running state
- CPU
- Memory
- Disk

JVM:

- Runtime
- Heap memory
- Non-heap memory
- Thread count
- Start time
- Uptime

GeoWebCache:

- Cache hit rate
- Disk usage
- Tile layers
- Tile count
- Storage path

Operational metrics:

- REST latency
- WMS requests/min
- GWC hit rate
- Error rate

Style:

- Compact metric rows
- Progress bars
- Small status badges
- No huge empty space

### 3. Publish Activity / Job Queue

Show recent events:

- Publish layer
- Publish style
- Cache update
- Failed publish
- Retry publish

Each row should show:

- Event icon
- Title
- Workspace
- Status
- Timestamp
- Optional error reason

Status examples:

- Success
- Failed
- Running
- Pending
- Retrying

### 4. AI Cartography Panel

AI should feel like a core capability, not an add-on.

Show:

- Model name: `deepseek-v4-pro`
- Pipeline: `Style generation pipeline`
- Running / ready state
- Generated today
- Success rate
- Average latency
- Publish guard status
- Recent AI tasks
- Recommended style thumbnails
- CTA: `进入 AI Cartography Studio`

Use purple/blue subtle accents.

Avoid a generic “AI feature card” look.

### 5. Mini GIS Preview

Must look like a real GIS preview, not a decorative image.

Include:

- Dark basemap
- Layer markers / clusters
- Workspace tag
- Map controls
- Layer status legend
- BBOX info
- Optional CRS / projection
- Active layer name

Style:

- Muted dark vector map feel
- Subtle roads / boundaries
- Low-saturation markers
- No white map background
- No exaggerated glow

### 6. Workspace Manager Table

Columns:

- Name
- Layer count
- Style count
- Created at
- Updated at
- Status

Rows:

- sf
- ne
- topp
- nurc
- tiger

Use compact table styling.

### 7. Publish Trend Chart

Use Recharts-like style.

Show:

- Success
- Failed

Chart style:

```txt
Grid: rgba(148,163,184,0.10)
Axis: #718096
Success line: #22C55E
Failed line: #EF4444
Line width: 2px
Smooth curve
Subtle area gradient
Small legend
Compact tooltip
```

Avoid default chart appearance.

### 8. Log Output Panel

Show desktop-tool style logs.

Rows:

- timestamp
- level badge
- message

Levels:

- INFO
- WARN
- ERROR

Example messages:

```txt
15:14:42 INFO  Layer 'archsites' published successfully
15:14:42 INFO  Style 'archsites_style' published successfully
15:08:21 INFO  GeoWebCache cache updated for layer 'archsites'
14:57:13 ERROR Failed to publish layer 'buildings': Layer already exists
14:57:13 WARN  Retrying to publish layer 'buildings'
```

---

## Component System

Preferred stack:

```txt
React
Tailwind CSS
shadcn/ui
lucide-react
Recharts
Tauri
```

Use shadcn/ui components:

- Card
- Button
- Badge
- Input
- Select
- Table
- Avatar
- Separator
- Progress
- ScrollArea
- Tabs
- Tooltip
- DropdownMenu
- Resizable panels if available

Use lucide-react icons.

---

## Icon Guidelines

Use `lucide-react`.

Recommended icon mapping:

```txt
App / Logo              → Box, Boxes, Cuboid, Hexagon
Overview                → LayoutDashboard
GeoServer Connections   → Cable, PlugZap, Server
Service Status          → Activity, MonitorDot
Logs                    → ScrollText, Terminal
Workspace Manager       → PanelsTopLeft, FolderTree
Layer Manager           → Layers, Layers3
Style Studio            → Palette, Brush, PenTool
Symbol Library          → Image, GalleryHorizontal
Resource Storage        → Database, HardDrive
Publish Jobs            → UploadCloud, Send, ListChecks
Cache Manager           → DatabaseZap, Archive
AI Cartography          → Bot, Sparkles, BrainCircuit
AI Style Generation     → WandSparkles, Palette
AI Toolbox              → Wrench, Boxes
Settings                → Settings
User Permissions        → Users, ShieldCheck
Operation Logs          → FileClock
Search                  → Search, Command
Sync                    → RefreshCw
Preview                 → Eye
Save                    → Save
Publish Layer           → UploadCloud, Rocket, Send
Healthy                 → CheckCircle2
Failed                  → XCircle
Warning                 → AlertTriangle
Running                 → CircleDot
Map Preview             → Map, MapPinned, Crosshair
```

Icon sizing:

```txt
Activity bar icon: 20px
Sidebar icon: 16px
Toolbar icon: 16px
Panel icon: 16px
Metric icon tile: 20px
```

---

## Card / Panel Styling

### Standard Panel

```css
.panel {
  background:
    radial-gradient(circle at top left, rgba(59, 130, 246, 0.06), transparent 34%),
    linear-gradient(180deg, rgba(15, 29, 45, 0.96), rgba(9, 20, 33, 0.96));
  border: 1px solid rgba(148, 163, 184, 0.12);
  border-radius: 12px;
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.22),
    inset 0 1px 0 rgba(255, 255, 255, 0.03);
}
```

### Inner Panel

```css
.inner-panel {
  background: rgba(8, 22, 36, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.08);
  border-radius: 10px;
}
```

### Toolbar Control

```css
.toolbar-control {
  height: 32px;
  border-radius: 8px;
  background: #081827;
  border: 1px solid rgba(148, 163, 184, 0.12);
  color: #A8B7C8;
}
```

### Primary Button

```css
.primary-button {
  background: #3B82F6;
  color: white;
  border-radius: 8px;
  box-shadow: 0 8px 18px rgba(59, 130, 246, 0.22);
}
```

Avoid very large border radius. This is a professional desktop tool.

---

## Interaction Guidelines

Design for tool usage:

- Hover states should be subtle.
- Active navigation should be clearly visible.
- Selected workspace/layer should be obvious.
- Use command palette search (`Ctrl+K`) for desktop feel.
- Panels should appear resizable.
- Logs should be scrollable.
- Tables should support dense information.
- Buttons should be compact.
- Primary action should be clear but not oversized.

---

## Prompt Template: Generate UI Image

Use this prompt when generating an image mockup:

```txt
Design a high-fidelity desktop client UI for "GeoServer AI Studio".

This is not a SaaS web dashboard. It is a Tauri desktop application and professional GIS workbench for GeoServer, GeoWebCache, layer publishing, cache management, logs, and AI cartography.

Style:
VS Code + Docker Desktop + Postman + ArcGIS Pro + QGIS + JetBrains IDE + shadcn/ui dark.
Graphite navy dark theme, low saturation, compact, high-density, professional desktop tool UI.

Use colors:
window background #07111C
titlebar #08111D
activity bar #06101B
sidebar #081522
toolbar #0B1726
panel surface #0E1B2A
inner panel #0A1624
border rgba(148,163,184,0.12)
primary #3B82F6
success #22C55E
warning #F59E0B
danger #EF4444
purple #8B5CF6
text primary #EAF2FF
text secondary #A8B7C8
text muted #718096

Layout:
custom desktop titlebar, compact toolbar, left activity bar, secondary sidebar, multi-panel workbench, bottom status bar.

Toolbar:
environment selector [DEV] 本地开发环境, Workspace sf, Layer archsites, command palette search Ctrl+K, Preview, Save, Publish Layer, Sync status, notifications, settings.

Main panels:
current connection strip,
service status panel with GeoServer / JVM / GeoWebCache / CPU / memory / disk / REST latency / WMS requests,
publish activity job queue,
AI Cartography panel with deepseek-v4-pro, generated today, success rate, average latency, recent AI tasks, recommended styles,
Mini GIS Preview with dark basemap, map controls, markers, BBOX, legend,
Workspace Manager table,
Publish Trend chart,
Log Output console.

Use shadcn/ui-like cards, subtle borders, soft shadows, compact controls, lucide-react style line icons, Recharts-like charts.

Avoid:
SaaS dashboard feel, marketing UI, cyberpunk, neon glow, big-screen visualization, pure black background, oversized cards, excessive rounded corners.

The result should look like a real production-ready desktop GIS DevOps console.
```

---

## Prompt Template: Generate React Code

Use this prompt when generating implementation code:

```txt
Create a complete React single-file component for a Tauri desktop app UI named "GeoServer AI Studio".

Important:
This is not a SaaS web dashboard. It must feel like a desktop GIS workbench, similar to VS Code + Docker Desktop + ArcGIS Pro + shadcn/ui dark.

Use:
React
Tailwind CSS
shadcn/ui components
lucide-react icons
Recharts

Implement:
custom app shell with titlebar feel,
top compact toolbar,
left activity bar,
secondary sidebar,
main multi-panel workbench,
bottom status bar.

Use the following color tokens:
window background #07111C
titlebar #08111D
activitybar #06101B
sidebar #081522
toolbar #0B1726
panel #0E1B2A
inner panel #0A1624
border rgba(148,163,184,0.12)
primary #3B82F6
success #22C55E
warning #F59E0B
danger #EF4444
purple #8B5CF6
text primary #EAF2FF
text secondary #A8B7C8
text muted #718096

Panels:
1. Current connection strip
2. Service status
3. Publish activity
4. AI Cartography
5. Mini GIS Preview mock
6. Workspace table
7. Publish trend chart
8. Log output console

Use realistic mock data:
GeoServer 2.28.4
GeoWebCache 1.22.1
Workspace sf
Layer archsites
24 layers
36 styles
128 publish success
0 publish failed
deepseek-v4-pro
128 generated today
100% success rate
18.6s average latency

Use lucide-react icons.
Use compact controls.
Use subtle borders and soft shadows.
Do not use Ant Design style.
Do not make it look like a SaaS dashboard.
Return only the code.
```

---

## Quality Checklist

Before finalizing a design, verify:

- [ ] Does it look like a desktop client, not a SaaS dashboard?
- [ ] Does it have a titlebar / toolbar / activity bar / status bar?
- [ ] Is the UI compact and high-density?
- [ ] Are GIS concepts visible and credible?
- [ ] Is AI shown as a core capability?
- [ ] Is the Mini GIS Preview dark and functional-looking?
- [ ] Are logs included?
- [ ] Are colors low-saturation graphite navy?
- [ ] Are borders subtle, not heavy?
- [ ] Is the primary action clear?
- [ ] Are charts not default-looking?
- [ ] Are icons consistent and line-based?
- [ ] Is there enough contrast for readability?
- [ ] Is the result realistic to implement with React + Tailwind + shadcn/ui?

---

## Common Mistakes To Avoid

1. Making it look like a SaaS analytics dashboard.
2. Removing desktop app structure.
3. Overusing huge KPI cards.
4. Using bright neon gradients.
5. Using pure black background.
6. Making Mini GIS Preview a decorative fake image.
7. Making AI look like an afterthought.
8. Using too much empty space.
9. Ignoring logs and status bar.
10. Making it look like a marketing landing page.
11. Using heavy borders everywhere.
12. Using generic admin-template navigation.
13. Making charts too large and too empty.
14. Using random icons from mixed icon sets.
15. Losing GeoServer / GIS domain language.

---

## One-Line Style Summary

```txt
A compact graphite-navy desktop GIS DevOps workbench for GeoServer, GeoWebCache, publishing, cache, logs, and AI cartography — closer to VS Code + Docker Desktop + ArcGIS Pro than to a SaaS dashboard.
```
