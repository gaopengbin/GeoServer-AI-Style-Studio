# GeoServer AI Style Studio

> 本仓库保留原 GeoServer 桌面工作台及历史。GeoStyle Web 平台已独立到
> **gaopengbin/geostyle（私有）**；公共基础库位于
> [OpenStyle](https://github.com/gaopengbin/openstyle)。详见[仓库归属](docs/repository-ownership.md)。

> 默认入口现已切换为 **GeoStyle Agent 作品广场**：5 个官方作品均基于真实数据和 OpenStyle 生成，并使用静态 WebP 缩略图；只有进入作品详情或创作页后才启动实时地图渲染。用户可以上传本地 GeoJSON/JSON 数据，或将官方作品一键 Remix 为可持久化的本地项目，再进入即时创作或 GeoServer 专业工作台。Preset 路径无需 GeoServer 或 AI API Key。

[English](README.md) | **简体中文**

本地桌面端 Cartography Agent 工作台，用 AI 辅助完成地图样式生成、预览、校验与发布。GeoServer 是第一个完整适配器和参考工作流，不是核心架构的唯一接入点。

GeoServer AI Style Studio 面向本地 GIS 运维人员、地图制图人员和 GeoServer 样式作者。它可以连接真实 GeoServer，读取图层、字段和样本数据，让 AI 生成结构化 StyleModel，再编译成 SLD，通过 WMS 预览，最后经过发布检查后写回 GeoServer。

下图展示的是作品广场与即时创作入口之后保留的 GeoServer 专业工作台。

![GeoServer AI Style Studio 专业工作台](docs/images/style-studio-current.png)

## 功能亮点

- 桌面端优先：左侧大地图预览，右侧聚焦 Agent 对话。
- 真实 GeoServer 集成：REST、WMS、WFS 样本、样式上传、图层样式绑定和发布审计。
- AI 样式生成：支持 Claude Messages、OpenAI-compatible Chat 和本地 CC-Switch 路由。
- OpenStyle 管线：结构化样式模型、SLD 编译、比例尺分层、沿线标注和预检规则。
- 适配器优先：Agent 依赖数据源、预览、发布和编译契约，不再直接调用 GeoServer API。
- 草稿预览：GeoServer 适配器会生成图层级 `__draft_preview_*` 临时样式，再通过标准 WMS 预览。
- 发布安全：只读模式、发布目标确认、生产环境确认、覆盖保护、覆盖原因和本地 SLD 校验。
- 配置可迁移：导入/导出非敏感运行配置，API Key 和 GeoServer 密码保留在本机。
- 可编辑制品：发布前可以查看、格式化、复制、diff 和手工修复生成的 SLD。

## 当前状态

当前仓库是早期 Vue 原型之后的 React/Tauri 重写版。应用已经可以作为本地开发版本使用，但仍处于预发布阶段。

- 版本：`0.1.0`
- 桌面壳：Tauri v2
- 前端：React 19, Vite, Tailwind CSS
- 地图预览：OpenLayers
- AI 运行时：Vercel AI SDK v7
- 样式包：`@openstyle/schema`, `@openstyle/compiler`, `@openstyle/ai`

依赖说明：

仓库内置应用实际使用的 OpenStyle 精确 tarball：

```text
vendor/openstyle/openstyle-schema-0.6.0.tgz
vendor/openstyle/openstyle-adapter-0.6.0.tgz
vendor/openstyle/openstyle-cartography-0.6.0.tgz
vendor/openstyle/openstyle-openlayers-0.6.0.tgz
```

这些文件从 OpenStyle 主仓构建，使干净 clone 和 CI 在包发布到 npm 前也能自包含安装。

## 快速开始

环境要求：

- Node.js 22+
- pnpm 9+
- Rust stable toolchain
- 用于真实预览和发布的 GeoServer 实例

安装依赖：

```powershell
pnpm install
```

启动 Web 预览：

```powershell
pnpm dev
```

打开：

```text
http://127.0.0.1:1420/
```

启动桌面端：

```powershell
pnpm tauri:dev
```

如果 `pnpm` 在非交互环境中因为 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` 中断，可以执行：

```powershell
$env:CI = "true"
pnpm install
```

## 配置

### GeoServer

在应用中配置：

- 基础地址，例如 `http://localhost:8080/geoserver`
- 用户名和密码
- 目标环境：`dev`, `test`, `demo`, `prod`
- 访问模式：`read/write` 或 `read-only`

桌面端通过 Tauri 本地凭据流程保存 GeoServer 密码。浏览器预览模式只使用本地开发 fallback。

### AI 路由

应用可以调用：

```text
/v1/messages
/v1/chat/completions
```

本地 CC-Switch 路由默认使用：

```text
http://127.0.0.1:15721/v1
```

按路由选择协议：

- `Claude Messages`：Anthropic-style `/v1/messages`
- `OpenAI Chat`：OpenAI-compatible `/v1/chat/completions`

桌面端会通过本地凭据流程保存直连 API Key。如果 CC-Switch 已经托管上游凭据，应用侧可以使用空占位 key。

## 典型流程

1. 连接 GeoServer。
2. 加载图层并选择目标图层。
3. 读取字段和可选 WFS 样本。
4. 在对话中描述想要的地图风格。
5. 让 Agent 生成 StyleModel 并编译 SLD。
6. 由当前适配器生成并渲染草稿预览。
7. 检查 SLD 摘要、diff 和发布策略。
8. 确认目标并发布到 GeoServer。

示例 prompt：

```text
Create a clean professional road style. Use the road class field for scale-aware line widths, and show road names as labels following the line.
```

常用命令：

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

应用内也支持中文命令。可以在对话面板输入 `help` 或 `commands` 查看当前命令指南。

## 验证

运行完整本地验证：

```powershell
pnpm verify
```

验证内容：

- TypeScript：`tsc --noEmit`
- 生产前端构建
- Tauri/Rust 后端：`cargo check`
- 可选开发服务 smoke test

检查已运行的开发服务：

```powershell
pnpm verify:dev
```

## 仓库结构

```text
src/app                  React app 入口
src/cartography          引擎无关的契约、写策略和编译器适配器
src/adapters/geoserver   首个数据源、渲染和发布适配器
src/features/style-agent 对话、地图预览、工具和 Agent 工作流
src/services             GeoServer、AI、配置、凭据和审计服务
src/styles               应用样式
src-tauri                Tauri 桌面壳和 Rust 命令
mcp/geoserver            GeoServer MCP 辅助服务
legacy-vue-src           旧 Vue 原型，保留作参考
docs/images              README 和文档图片
```

## OpenStyle

样式生成链路依赖 OpenStyle 包：

- `@openstyle/schema`：整图 `OpenStyle` 与图层级 `StyleModel` schema
- `@openstyle/cartography`：数据画像、意图、评审和修正契约
- `@openstyle/adapter`：原生/模拟/不支持能力的显式协商
- `@openstyle/compiler`：StyleModel 到 SLD 编译器
- `@openstyle/openlayers`：整图确定性渲染编译器
- `@openstyle/ai`：prompt、模型约束和 AI 侧规则

即刻创作链路当前使用：

- 带来源证据的 `LayerProfile` 数据检查
- 独立保存并通过 `intentRef` 关联的 `CartographyIntent`
- 唯一的 OpenStyle 0.6 整图根对象
- OpenLayers 编译前的能力协商
- 记录 schema、适配器、目标和协商能力的渲染血缘

## Cartography Adapter 架构

产品核心不以 GeoServer 为边界：

```text
数据源 / 地图引擎
        ↓
CartographyAdapter
        ↓
Cartography Agent
        ↓
OpenStyle 0.6 整图根对象
        ↓
CompilerAdapter + RendererAdapter + PublisherAdapter
```

当前 GeoServer 适配器已经实现真实图层读取、WFS 样本、图层级草稿预览、已发布样式读取和受保护的 SLD 发布。OpenStyle 现在也已有整图 OpenLayers 与 MapLibre 编译器。专业 GeoServer 工作台仍保留兼容的图层级 `StyleModel → SLD` 路径，后续会逐步迁移，不能描述成两条工作流已经完全统一。

写策略在适配器边界强制执行。即使模型直接尝试调用发布工具，只读会话、未确认的生产会话和未授权覆盖也无法写入。

已实现链路、历史项目迁移和专业工作台剩余边界见 [GeoStyle Agent × OpenStyle 0.6 集成边界](docs/architecture/openstyle-0.6-integration.md)。

## 路线图

- 发布 OpenStyle npm 包并移除本地 tarball 依赖。
- 把渲染、评价和修正拆成引擎无关的 Agent 工具。
- 把专业 GeoServer 工作台从单图层状态迁移到正式整图根对象。
- 通过同一能力契约增加 QGIS 与 Cesium 适配器。
- 完善干净 clone 的安装说明。
- 增强 Agent reasoning 展示。
- 在对话时间线中加入 SLD diff 卡片。
- 展示长工具调用的子步骤进度。
- 增加快捷回复 chips。
- 清理 UI 中剩余的中文文本和标点残留。

## 许可证

暂未声明许可证。在添加 license 之前，请将本项目视为私有/专有项目。
