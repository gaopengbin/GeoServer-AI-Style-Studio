# GeoServer AI Studio 企业级 GIS + DevOps Dashboard 重设计

## 设计目标

将首页从普通后台总览升级为企业级 GIS 运维工作台，参考 Linear、Grafana、Vercel、ArcGIS Enterprise、GitHub Dark 的信息密度和专业感。

避免方向：

- 不做普通 Admin Template。
- 不做大屏风格。
- 不做赛博朋克高饱和发光。
- 不用装饰性假数据替代真实状态。

核心关键词：深色专业、高信息密度、极简高级、强运维感、真实可开发。

## 信息架构

### 顶部栏

目标：全局操作与上下文选择。

包含：

- 环境切换：当前 GeoServer 连接，显示 env + name。
- Workspace：当前工作空间，支持全部。
- 全局搜索：搜索图层、样式、Workspace。
- 右侧动作：Sync、Notification、User、唯一主按钮「发布图层」。

实现约定：

- 在当前 Vue 实现中位于 `src/components/shell/AppTopbar.vue`。
- React + Tailwind + shadcn/ui 可映射为：`Select` + `Input` + `Button` + `Tooltip`。
- 顶栏在 1180px 以上保持一行；760px 以下才允许搜索框换行。
- 不在顶栏堆叠预览、保存、主题切换等次级按钮，避免回到普通后台工具栏。

### 左侧导航

目标：从平铺导航改为企业级分组导航。

分组：

- Overview：首页总览
- Connections：GeoServer 连接
- Data：图层管理、样式库、图标库
- Publish：发布记录、缓存管理
- AI：AI 智能配图
- System：系统设置

实现约定：

- 当前 Vue 实现位于 `src/components/shell/AppSidebar.vue`。
- React + Tailwind + shadcn/ui 可映射为：`nav` + `Button` variant ghost/secondary + Lucide icons。
- 选中态使用蓝色渐变和轻阴影，但避免霓虹。

## 主体布局

宽屏布局建议基准：1440×900。

结构：

1. Header：产品名 + 描述 + 健康状态，避免放过多操作按钮。
2. KPI：4 个主指标 + 2 个次指标堆叠，不再使用 6 个完全等宽卡片。
3. 首屏核心区：服务状态中心 / AI 智能配图 / Mini GIS Preview。
4. 次级分析区：发布动态 Timeline / 7 日趋势图 / Workspace TOP5。

当前实现：`src/components/dashboard/EnterpriseDashboard.vue`。

React + Tailwind + shadcn/ui 映射：

- 主容器：`grid grid-cols-12 gap-2`。
- KPI：`grid grid-cols-6 gap-2`，小于 1260px 改 3 列。
- 卡片：`Card` + `CardHeader` + `CardContent`。
- 图表：`echarts-for-react` 或 `recharts`，当前项目沿用 ECharts。
- 表格：`Table` 或 TanStack Table + shadcn table primitives。
- 地图：OpenLayers 容器保留，作为独立 `MapPreview`。

## 模块定义

### KPI 卡片

KPI 不采用 6 个等宽卡片，改为 4 个主指标 + 2 个次指标：

- 主指标：GeoServer 连接、图层总数、发布成功、发布失败。
- 次指标：缓存命中率、Workspace。

主指标包含：

- 线性 SVG icon。
- 主指标数值。
- 单位。
- 短趋势 sparkline。
- 一行状态说明。
- 底部 2px 语义色条。

次指标采用更紧凑的堆叠卡，作为系统补充信息，降低重复感。

语义色：

- 蓝：连接 / 基础服务
- 绿：图层 / 成功 / 正常
- 青：发布成功 / 实时
- 紫：缓存 / 模型 / JVM
- 橙：Workspace / 告警
- 红：失败 / 异常

### 服务状态中心

包含：

- GeoServer 主服务状态。
- GeoWebCache 状态。
- JVM 指标。
- CPU / 内存 / 磁盘条。
- 请求吞吐。
- 缓存命中率。

数据来源：

- `system` store 的 Tauri 本机指标。
- GeoServer `/rest/about/version.json`。
- GeoServer `/rest/about/system-status.json`。
- GWC REST 列表和任务状态。

注意：本地 GeoServer 的 system-status 指标可能返回 `N/A` 或未安装 monitor 插件，因此 UI 必须真实显示 N/A，而不是伪造数值。

### 发布动态 Timeline

包含：

- 最近发布成功/失败记录。
- 时间、状态、图层、样式、操作者。
- 空态显示暂无发布审计记录。

数据来源：`publish` store，桌面端以 SQLite 审计为准。

### 7 日趋势图

包含：

- 成功发布趋势线。
- 失败发布趋势线。
- 真实发布记录按日期聚合。

数据来源：`publish.state.items`。

### Workspace TOP5

包含：

- 排名。
- Workspace。
- 图层数。
- 样式数。
- 最近更新。

数据来源：`layers.state.workspaces`、`layers.state.items`、`styles.state.items`。

### AI 能力卡

定位：核心能力模块，不是普通快捷入口。

包含：

- 模型接入状态。
- SLD 生成状态。
- 当前图层字段理解数量。
- 发布守卫策略启用状态。
- 今日生成数量。
- 成功率。
- 最近 AI 任务。
- 推荐样式。
- 进入 AI Studio 的主操作。

数据来源：`settings`、`layers`、策略配置。

### Mini GIS Preview

包含：

- Dark basemap。
- Workspace distribution markers。
- Layer heatmap。
- Status markers。
- Operational Scope 信息。
- 保留 OpenLayers 地图引擎。

数据来源：`layers.activeLayer`、`topWsData`、当前连接 default workspace、发布失败数和缓存任务数。无图层时展示当前连接/Workspace 的运维范围，而不是“未选择图层”占位。

## 二次优化约定

- Header 减负：左侧 Logo/Environment/Workspace，中间 Global Search，右侧 Sync/Notification/User 和唯一主按钮「发布图层」。
- 不在 Header 堆预览、保存、主题切换等工具按钮，避免工具栏后台感。
- 服务状态中心是首屏最大主面板，但不能挤掉 AI 与 Mini GIS Preview。
- 减少硬边框：卡片边框透明度控制在 0.055 左右，内部 tile 尽量用 surface hierarchy 和 soft shadow 区分。
- 首屏优先级：服务状态中心、AI 智能配图、Mini GIS Preview 高于 Timeline / Trend / Workspace 表格。

## 视觉 Token

建议 Tailwind token 映射：

- `page-background`: `#07111C`
- `sidebar`: `#081522`
- `header`: `#07111C`
- `card-surface`: `#0E1B2A`
- `inner-surface`: `#0A1624`
- `card-hover`: `#12243A`
- `panel-border`: `rgba(148, 163, 184, .12)`
- `text-primary`: `#EAF2FF`
- `text-secondary`: `#A8B7C8`
- `text-muted`: `#718096`
- `primary-blue`: `#3B82F6`
- `cyan`: `#22D3EE`
- `success`: `#22C55E`
- `warning`: `#F59E0B`
- `danger`: `#EF4444`
- `purple`: `#8B5CF6`
- `radius-card`: `14px`

## 视觉系统精修约定

- 卡片 surface 使用半透明深色背景，不使用纯色块：`radial-gradient` + `linear-gradient` 叠加。
- 边框只作为极弱分隔，控制在 `rgba(148, 163, 184, .12)` 附近，内部 tile 尽量不再画边框。
- 层级通过 soft shadow、顶部微亮、底部微暗、局部 accent glow 表达，不使用夸张霓虹。
- Typography scale：页面标题 26px / 700；模块标题 15px / 600；指标数字 30px / 700；正文 13px；辅助文字 12px。
- 文本层级：主文字 `#EAF2FF`，次文字 `#A8B7C8`，弱文字 `#718096`，减少纯白。
- KPI 卡包含 icon tile、large metric、delta badge、mini sparkline、semantic accent 和 subtle glow background。
- 语义色不要平均铺满页面：蓝代表 GeoServer，绿代表健康/成功，红代表失败/异常，紫代表 AI/缓存，青代表发布/图层，橙代表 Workspace/告警。
- 图表采用 Grafana-like 风格：弱网格、隐藏粗轴线、平滑曲线、柔和面积渐变、轻量 legend、虚线 axis pointer。
- Mini GIS Preview 使用 dark basemap、heat spots、status markers、map controls、legend 与 active workspace info；不能出现白底 placeholder 感。
- AI 卡使用紫蓝 subtle accent，突出模型状态、今日生成、成功率、最近任务和推荐样式，保持核心能力感。

## Graphite Navy 落地范围

- 全局 token：`src/styles/partials/_variables.scss`。
- 壳层背景、侧栏、顶栏、状态栏：`_shell.scss`、`_topbar.scss`、`AppTopbar.vue`、`AppSidebar.vue`、`AppStatusbar.vue`。
- Dashboard 卡片、KPI、服务中心、AI 卡、Mini GIS、趋势图、Workspace 表：`EnterpriseDashboard.vue`。
- ECharts 暗色 tooltip / axis 默认值：`src/components/ui/EChart.vue`。

## 当前落地文件

- `src/components/dashboard/EnterpriseDashboard.vue`
- `src/views/DashboardView.vue`
- `src/components/shell/AppTopbar.vue`
- `src/components/shell/AppSidebar.vue`
- `src/styles/partials/_variables.scss`

## 验证标准

- 1440×900 下：4 个主 KPI + 2 个次 KPI 堆叠；服务状态中心、AI 智能配图、Mini GIS Preview 均在首屏。
- 1024 左右下：KPI 为 3 列，主体逐步降为两列/单列，不遮挡。
- 无真实数据时：显示 N/A、未同步、空态，不伪造指标。
- 构建与类型检查必须通过。
