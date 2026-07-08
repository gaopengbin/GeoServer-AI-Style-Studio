# 工作记录

## 全量组件化（方案 B：表格 + 卡片 + 列表）

将 9 个 View 中手写的 HTML 表格 / 卡片 / 列表统一替换为 Naive UI 组件，与既有双主题体系保持一致。

### 完成范围

| View | 改造要点 |
| --- | --- |
| DashboardView | 卡片 → NCard |
| SettingsView | 表单 → NSelect/NInput/NSwitch/NInputNumber；角色表 → NDataTable；场景卡 → NCard |
| PublishView | 发布历史 → NDataTable（h() 渲染状态色 + row-props 选中）；按钮 → NButton；diff/timeline 保留 |
| StylesView | 过滤器 → NInput/NSelect；样式列表 → NDataTable（行操作 NButton text + stopPropagation） |
| StudioView | 字段表 → NDataTable；操作按钮 → NButton；日志卡 → NCard |
| ConnectionsView | 搜索 → NInput；连接列表/策略列表 → NList/NListItem；探测项 → NDataTable |
| CacheView | 搜索 → NInput；缓存列表 → NDataTable；任务卡 → NCard + NProgress；策略卡 → NCard；按钮 → NButton；任务日志保留 |
| IconsView | 分类/被引用样式 → NList/NListItem；图标资产 → NCard 网格；preview-tile 色板按设计保留硬编码 |
| LayersView | 工作空间树（按组）与图层列表 → NList/NListItem（自定义内层 div 承载 dot + 名称 + NTag，点击选中）；已有 NDataTable/NInput/NSelect/NTag/NTabs/NEmpty/NScrollbar/NButton/NPopconfirm 保留 |

### 关键约定

- `<table>` → NDataTable：`interface XRow` + `DataTableColumns<XRow>` + `h()` 渲染单元格色 + `data/computed` + `row-props`（行点击/选中）。
- 卡片 div → NCard `:bordered="false"` + `content-style` 内边距 + 背景用 `!important` 覆盖 Naive 默认。
- 扁平列表 → NList/NListItem `:show-divider="false"` + `:deep(.n-list-item){padding:0;border:none!important}` + `:deep(.n-list-item__main){width:100%}`，自定义内层 div 承载布局与点击。
- 进度条 → NProgress `type="line" :show-indicator="false"`。
- 表单 → NInput(`v-model:value`) / NSelect(`:options` 为 `{label,value}[]`) / NInputNumber / NSwitch。
- 语义状态色（绿/红/青）保持硬编码；时间线、对比框、preview 色板、日志查看器等非表格可视化保留手写。

### 主题一致性

- Naive 组件主题由 `App.vue` 的 NConfigProvider 统一根据 `ctx.isLight` 切 light/dark theme。
- 既定设计：浅色主题下页面背景与侧栏走浅色，内容面板仍为深色玻璃卡 + 浅色表单控件（与 SettingsView 既有风格一致）。AI 工作台 / 地图 / 侧栏保持深色。

### 验证

- 全量 `vue-tsc --noEmit` 通过（EXIT=0）。
- 逐页浏览器渲染验证；Cache / Icons 在深色与浅色主题下与既有页面表现一致。

## 总览页 KPI 卡片返工

- 问题：6 个 KPI 卡片在窗口 ≤1024px 时被 `_responsive.scss` 的 `!important` 强制成 2 列，加上卡片内部用 `float` 布局，导致每张卡又宽又高、右侧大片留白，观感很差。
- 修复：
  - `_responsive.scss` 移除针对 `.stats-grid` 的三处强制列数覆盖（repeat(3)/repeat(2)/repeat(2,minmax)）。
  - `DashboardView` 的 `.stats-grid` 改为 `repeat(auto-fill, minmax(188px, 1fr))`，任意宽度自动换行并保持紧凑；删除 1400px 断点的 scoped 覆盖。
  - 卡片内部弃用 `float`，改用 flex 纵向布局：`.stat-head`（图标 + 标签同行）→ `.stat-value`（大号数字 + 单位）→ `.stat-delta`（顶部分隔的增量说明）。NCard content 改 flex column、padding 16/18。
- 结果：929px 窗口下呈 3 列紧凑卡片，深/浅主题均一致；`vue-tsc --noEmit` EXIT=0。

## 缓存页"框套框"修复

- 问题 1（缓存操作区）：6 个字段沿用全局 `.form-grid label`（自带边框 + 背景 + padding），在 ≤1024px 被 `_responsive.scss` 强制成单列后，6 个厚方框竖排成长条，观感像"无限嵌套"。
  - 修复：`CacheView` 缓存操作区改用轻量定义列表（`dl.cache-form > .cache-form-row > dt/dd`），标签左、值右、细分隔线，去掉每行的边框/背景。
- 问题 2（任务进度卡）：全局 `_shared.scss` 的 `.task-cards div` 泛后代选择器给任务卡内**所有 div**（含 NProgress 内部 4 层 div）加了边框 + 背景 + 圆角 + padding → 进度条外层层叠叠"框套框"。
  - 修复：删除 `_shared.scss` 里的 `.task-cards div / span / em` 规则（仅保留 `.task-cards` 网格布局），卡片外观交由各 View 的 `NCard.task-card` scoped 样式负责；并在 `DashboardView` 补回 `.task-card > span`（状态右上角）和 `.task-card em`（百分比/操作者）的 scoped 样式。
- 结果：缓存操作区清爽、任务进度卡只剩"标题 + 状态 + 细进度条 + 百分比"，框套框消除；`vue-tsc --noEmit` EXIT=0。
- 教训：禁止使用 `.task-cards div` 这类无层级限定的泛后代选择器——会污染 Naive 组件（NProgress/NCard）内部的多层 div。

## 总览页图表升级为 ECharts

- 起因："这什么屌柱子，不应该用 echart 之类的图表吗？"——趋势图是手搓 div 柱子（叠双重数字标签），服务 CPU/内存是 NProgress 条。
- 依赖：`pnpm add echarts vue-echarts`（echarts 6.1 + vue-echarts 8），按需 `use([...])` 引入 BarChart/LineChart/Grid/Tooltip/Title/Legend/CanvasRenderer 控制体积。
- 新增封装 `src/components/ui/EChart.vue`：
  - props `option`（EChartsOption）+ `height`；内部 `VChart autoresize` 容器自适应。
  - 主题联动：从 `useAppContext().isLight` 取色，给坐标轴线/分隔线/标签/tooltip 注入深浅两套配色；series 颜色仍由各页面在 option 内自定。
  - 注意展开顺序：`...props.option` 在前，主题化的 `tooltip/xAxis/yAxis` 在后覆盖，否则主题色被原始 option 覆盖掉。
  - `mergeAxis` 返回值用 `as EChartsOption["xAxis"]` 收口类型（unknown 会报 TS2769）。
- `DashboardView` 改动：
  - 近7天趋势 → `trendOption` 柱状图（蓝色线性渐变 #4ea0ff→#0a52c2、圆角 [6,6,0,0]、tooltip axis shadow、Y 轴 minInterval:1）。
  - 服务 CPU/内存 → `resourceOption(cpu,mem)` 紧凑横向条形（轨道 + CPU 蓝 #2f8cff / 内存青 #22c1d6 + 右侧百分比 label），替换原 NProgress meter。
  - 删除旧 `.chart` 手搓柱子样式与 `.service-row em.meters` 系列样式；`chartLabels` 由字符串改数组。
- 验证：`vue-tsc --noEmit` EXIT=0；浏览器确认趋势图柱状渲染（坐标轴/网格/渐变柱齐全）、服务条形 CPU 60%/内存 49% 正常，深色 Panel 下配色协调。

## 总览页假数据接入真实数据源

- 起因："总览页还有很多假的东西，都实现一下"——多处硬编码 mock + 空操作按钮。
- 改动（`DashboardView`）：
  - 近7天趋势：原硬编码 `[12,18,...]` → 基于 `publish.state.items` 的 `time` 字段按天聚合真实发布数；7 天内无真实记录时回退示例曲线避免空图。
  - 活跃 Workspace TOP5：原硬编码 sizes 数组 → 遍历 `layers.state.workspaces`，统计每个 ws 的真实图层数（`layers.items` 按 workspace 过滤）/样式数（`styles.items` 按 workspace 过滤）/最近更新（取图层+样式 `updatedAt` 最大值），按图层数降序取前 5。
  - 最近失败任务：原硬编码 4 条 → 从 `publish.state.items` 过滤 `status==='failed'` 生成；"查看"按钮调 `publish.select(id)` + 跳转 `/publish`；为空显示 `NEmpty`。
  - 快捷入口：原 `@click="() => {}"` 空操作 → 每项带 `to` 路由，点击 `router.push`（新建连接→/connections、AI配图→/studio、样式库→/styles、缓存清理→/cache）。
  - 缓存任务卡为空时显示 `NEmpty`。
- 验证：`vue-tsc --noEmit` EXIT=0；浏览器实测 TOP5 真实聚合（drainage 5图层4样式…按图层降序）、快捷入口跳转生效、失败任务显示真实 failed 记录。

## 底部状态栏：6px 条 → ECharts 迷你环形图 + 接真实数据

- 起因：状态栏 CPU/内存/磁盘 用手写 6px `<i>` 进度条且数值硬编码（24/49/38）。
- 改动：
  - `EChart` 封装新增 `PieChart` 按需引入（`use([... PieChart ...])`）。
  - `AppStatusbar` 接入 `useSystemStore`：系统状态/告警/任务队列/CPU/内存/磁盘全部读 `system.state` 真实值（不再硬编码）。
  - CPU/内存/磁盘改用 `EChart` 迷你环形图（`type:'pie'` radius `['62%','92%']`，占用值主色填充 + 剩余半透明轨道，轨道色随主题切换；CPU #2f8cff / 内存 #22c1d6 / 磁盘 #7c5cff），22px 高度。
  - metric 用 `v-for` 渲染，`.metric .ring{width:22px;flex:0 0 22px}`；窄屏 `nth-child(n+5)` 隐藏规则仍成立（系统状态/告警/队列 + 3 环 = 第4/5/6 子元素）。
- 验证：`vue-tsc --noEmit` EXIT=0；浏览器深色/亮色下环形图均清晰，数值与 store 一致。

## 服务状态"运行中"标签接真实状态

- 起因：服务卡片状态标签在模板写死 `<span>运行中</span>`，未读 `ServiceState.status`。
- 改动（`DashboardView`）：
  - `services` computed 透传 `status`（versions 同步模式恒为 `running`，本地 mock 模式取 `s.status`）。
  - 新增 `serviceStatusMeta` 映射：`running→{运行中, ok}` / `warn→{告警, warn}` / `down→{已停止, down}`。
  - 模板改 `<span :class="serviceStatusMeta[svc.status].cls">{{ ...label }}</span>`。
  - 样式补 `.service-row b span.warn`（黄 #f4b740）/ `.down`（红 #ff6b6b），默认 running 仍绿。
- 验证：`vue-tsc --noEmit` EXIT=0；浏览器三服务均"运行中/ok"绿标，状态变更将自动切换文案与配色。

## 全项目假数据真实化（逐页清理）

- 起因："所有假数据都改成真实的"——用户本地已有可连接的 GeoServer，允许走真实 REST。逐页清除剩余硬编码与空操作。

### ConnectionsView 服务探测表
- 移除写死的 28个/256个/842个/1.23.2 等假统计。
- 新增 `ProbeStats` + `loadProbeStats(id)`：testActive 成功后并发 `listWorkspaces / listStyles / getGeoServerVersion`，逐 ws `listLayersOfWorkspace` 累加真实图层数，正则匹配 gwc 版本。
- `checks` computed 改读 `lastProbe`（版本/延迟，未探测显"未探测"）+ probeStats（工作空间/图层/样式数，加载中显"统计中…"），生产覆盖保护按 `env==='prod'` 判定。

### IconsView 引用样式
- `detailKv` 去掉假"颜色 科技蓝/状态绿"，换真实"状态"。
- `refStyles`：优先用 `asset.refStyles`，否则扫描 `styles.items` 按图标 file/id 在 SLD `code` 中出现来匹配真实引用；无引用显 `NEmpty`。
- 图标缩略仍为首字母块（design/icons 目录为空，无真实图标文件，待补素材后替换）。

### StudioView 快捷风格 / 规则 / 图例 / 版本
- 快捷风格由纯字符串改 `{name, prompt}` 预设，点击 `applyQuickStyle` 真实把风格基调注入自然语言描述框（影响 AI 生成），并切高亮 + toast。
- `rules` computed 去掉假"高/中/低风险"兜底 → 无真实规则返回 `[]`，模板加 `.rule-empty` 空态。
- 新增 `legendItems` 由真实 `style.rules` 的颜色/尺寸生成；`legend-strip` 由写死三段改为 `v-for` 真实图例。
- `versions` 去掉假 `v1.0.0` 兜底，无样式返回 `[]`。

### SettingsView 角色权限 / 业务场景
- 角色矩阵与场景模板从视图内写死常量迁入 `settings` store（`AppSettings.roles/scenes` 新类型 `RoleDef/SceneTemplate`，随 persistRef 持久化）。
- store 新增 `addRole/removeRole/addScene/removeScene`；"+ 新建角色 / + 新建模板"死链改为 `#extra` 插槽绑真实 `addRole/addScene`，权限单元格按布尔渲染 ✓/—。

### CacheView 操作表单 / 三按钮
- `opForm` 去掉假 `drainage:` 前缀 / `pipe_blue_v2` 样式名 / 写死 Zoom 8 / "当前地图视图" BBox，改读真实 `layer/gridSet/zoomRange/size/status`。
- "仅清理缓存 / 重切缓存 / 提交任务"原共用一个 `onTruncate` → 现分别传 `clear/rebuild/undefined` 策略，skip 策略直接提示跳过，日志按"清理/清理并重切"区分；按钮在未选条目时禁用。

### StylesView 编辑器状态条
- "字段 risk_level 存在 / 引用图标：0 个"写死 → 新增 `statusInfo` computed：用既有 `extractFields/extractIcons` 实时解析当前 SLD，显示真实引用字段列表、真实图标引用数、真实规则条数与校验状态。

### PublishView 导出审计日志
- "导出审计日志"死链 → `onExportAudit` 真实把 `publish.items` 全量导出为带 BOM 的 UTF-8 CSV（时间/图层/操作/原样式/新样式/操作者/环境/状态），浏览器下载；无记录时提示。
- diff 摘要与审计日志本就基于真实记录字段，保留。

### 验证
- 每页改完单独 `vue-tsc --noEmit` 均 EXIT=0；全量复跑 EXIT=0。
- 类型扩展：`AppSettings` 增 `roles: RoleDef[]` / `scenes: SceneTemplate[]`，mockSettings 提供初值。

## 图层管理 WMS 预览真实化修复

- 现象：图层管理/AI 配图里的地图预览长期空白；浏览器网络面板可见 WMS 请求，但界面不渲染。
- 根因组合：
  - GeoServer REST JSON 在单元素列表时会返回对象而非数组，`styles.style.map(...)` / `attributes.attribute.find(...)` 抛错，导致部分图层详情和 bbox 解析失败。
  - 连接 store 里 `activeConnection` 与 `currentConnection` 优先级不一致，顶栏显示的连接与 REST/WMS 实际使用连接可能错位，旧持久化还会保留 fake `example.com` current。
  - WebView 直接用 `<img src="http://localhost:8080/geoserver/wms?...">` 匿名拉 WMS，遇到需要认证或返回 XML 异常时会被 ORB/图片解码拦截，后端也无法记录这类请求。
  - 前端布局还有一个真正的显示层问题：Naive UI 实际内容区类名是 `.n-card-content`，旧 CSS 写成 `.n-card__content`，导致 Panel 内容区没有变成 flex 容器，图层管理里的 `.map-preview` 高度塌成 `0px`。图片已请求到也无法显示。
- 修复：
  - `geoserver-api.ts` 新增 `asArray`，统一归一化 `workspaces.workspace / layers.layer / attributes.attribute / layer.styles.style / styles.style`。
  - `connections.ts` 统一真实请求以 `activeConnection` 为准；默认本地连接改为 `current`，默认 workspace 改 `topp`，并迁移旧 localStorage 里指向 `example.com`/`10.12.4.23` 的 active/current。
  - Tauri 后端新增 `geoserver_request_binary`，返回 `body_base64`；`MapPreview.vue` 在 Tauri 下通过该命令带凭据代理 WMS PNG，再转 blob URL 渲染，避免 CORS/ORB/匿名认证问题。
  - `MapPreview` 的 WMS 预览关闭透明背景（`transparent=false`）并使用白色底，避免点/线图层在深色背景上被误判为空白；真实刷新后优先选 `topp:states` 或面图层作为默认预览。
  - 修正 `LayersView / DashboardView / IconsView / StudioView` 中错误的 `.n-card__content` 选择器为 `.n-card-content`，恢复 Panel 内部高度链；浏览器复查 `.map-preview` 从 `0px` 恢复到 `516px`。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - `cargo check` EXIT=0。
  - Tauri 日志出现 `geoserver_request_binary GET http://localhost:8080/geoserver/wms?...layers=ne:countries... -> 200`，说明预览已走后端代理真实 WMS 图片链路。
  - 浏览器层叠验证：注入真实 `topp:states` WMS 图片后，图片尺寸等于 `.map-preview` 容器尺寸，`elementFromPoint` 命中 IMG，确认不再被遮挡。

### 地图引擎升级为 OpenLayers

- 背景：后续需要加载更多服务类型（WMS / WMTS / XYZ / 矢量切片 MVT 等），单纯 `<img>` 只能做静态预览，不适合作为地图底座。
- 选型：采用 `ol`（OpenLayers 10.9）。原因：GeoServer/OGC 服务支持完整，`ImageWMS / TileWMS / WMTS / VectorTile` 都是一等能力，比 Leaflet 更适合复杂 GeoServer 管理工具，也比 MapLibre 更适合传统 OGC 服务接入。
- 改动：
  - `MapPreview.vue` 改为 OpenLayers `Map + View + ImageLayer(ImageWMS)`。
  - 保留 Tauri 后端代理：通过 OpenLayers `imageLoadFunction` 拦截 WMS 图片 URL，在 Tauri 下调用 `geoserver_request_binary`，将返回的 base64 PNG 转为 object URL，再交给 OpenLayers 渲染。
  - 支持地图缩放、全图按钮；bbox 从 EPSG:4326 转 EPSG:3857 后 `view.fit()`。
  - 后续接入 WMTS/XYZ/MVT 时在同一组件内按服务类型切换 Layer/Source，不再重写容器。
- 验证：
  - `pnpm add ol` 安装 `ol 10.9.0`。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。
  - Tauri 日志出现 OpenLayers 生成的 WMS 请求参数（`BBOX/WIDTH/HEIGHT/SRS=EPSG:3857`）并通过 `geoserver_request_binary` 返回 200。

### WMTS / XYZ / MVT 服务接入设计

- 新增设计文档：`design/map-service-architecture.md`。
- 设计统一 `MapServiceConfig` 模型，覆盖 `wms / tileWms / wmts / xyz / mvt`。
- 规划 `MapPreview.vue` 后续拆分为容器、类型、OpenLayers layer factory、Tauri loader 四层。
- 加载策略：WMS 用 `imageLoadFunction`，TileWMS/WMTS/XYZ 用 `tileLoadFunction`，MVT 用 `VectorTile + MVT`，需要认证时后续扩展二进制代理 loader。
- 实施顺序：先抽类型/加载器/工厂，再按 TileWMS → XYZ → WMTS → MVT 增量接入。

### AI 配图预览链路对接

- 问题：`StudioView` 之前只把 `previewStyle` 传给 `MapPreview` 的 WMS `STYLES` 参数；但 AI 生成后的 SLD 只写在本地 `style.code`，未在预览前同步到 GeoServer，导致 WMS 可能找不到或仍使用旧样式。
- 修复：
  - `styles` store 新增 `saveActiveBody()`：只 PUT 当前样式 SLD 到 GeoServer，不写发布记录，用于预览前同步草稿。
  - `publishActive()` 改为复用 `saveActiveBody()`，再写发布记录。
  - `StudioView.onGenerate()`：AI 生成 SLD 后，创建远端样式时直接带 `initialSld`；若样式已存在则 `saveActiveBody()` 更新远端 SLD；随后设置 `previewStyle = ws:name`，触发 OpenLayers WMS 刷新。
  - `StudioView.onPreview()`：点击预览前若当前样式有 `code`，先 `saveActiveBody()` 同步到 GeoServer，再更新 `previewStyle`。
- 结果：AI 生成/编辑后的样式会先真实写入 GeoServer，再由 `MapPreview` 通过 OpenLayers `ImageWMS` 的 `STYLES` 参数加载预览。
- 验证：`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。

### AI 模型接入真实化

- 当前能力：AI 主链路已接入 OpenAI-compatible Chat Completions。
  - 前端 `src/services/ai.ts` 从设置读取 `apiUrl / model / temperature`，从本地凭据库读取 API Key。
  - Tauri 后端 `src-tauri/src/ai.rs` 通过 `ai_complete` 调用 `{apiUrl}/chat/completions`，支持 Bearer Key、JSON mode、temperature 和 extra 参数。
  - 设置页 `SettingsView` 提供模型供应商、模型名、API 地址、API Key 保存/删除、测试模型入口。
  - 智能配图页 `StudioView` 调 `ai.generateStyleModel()`，把真实图层字段和用户描述发送给模型，返回 StyleModel 后编译为 SLD 并同步到 GeoServer 预览。
- 修复：默认设置中移除 `https://api.example.com/v1` 和 `apiKeySaved: true` 假状态；`settings` store 初始化时会迁移旧 localStorage 中的假 AI 配置。
- 验证：`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。

### AI 智能配图页单屏布局优化

- 问题：配图页右侧助手面板内容过高，底部操作按钮和下方运行日志需要滚动才能看到，影响生成/预览/发布闭环操作。
- 修复：
  - `StudioView` 增加 `studio-page` 容器，使用 `grid-template-rows: minmax(0, 1fr) + 日志固定高度`，把主工作区和运行日志纳入同一视口高度。
  - 右侧助手面板拆成 `assistant-body` 和底部 `assist-actions`，操作按钮固定在面板底部，不再被 prompt、SLD 编辑器或发布设置挤出视口。
  - 压缩 prompt、快捷标签、规则列表、SLD 预览和发布模式项高度；发布设置改为两列紧凑布局。
  - 900px 以上保持三列单屏布局；720px-899px 采用更紧凑三列布局；更窄屏才降级滚动。
- 验证：浏览器实测主滚动容器 `scrollHeight == clientHeight`，操作按钮和运行日志均在视口内；`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。

### AI 智能配图页布局二次优化

- 问题：右侧 SLD 预览框固定高度过短，未吃掉助手面板剩余空间；底部运行日志卡片高度不足，标题/时间/描述展示不完整。
- 修复：
  - `CodeEditor` 的 SLD 预览高度改为 `100%`，由 `.assistant-body` flex 布局分配剩余高度。
  - `.assistant-body` 改为纵向 flex，`.sld-preview-editor` 设置 `flex: 1 1 150px` 和 `min-height: 120px`，让 SLD 预览填充 prompt/规则/发布设置之间的剩余空间。
  - 底部日志行高度提升，日志网格增加 `grid-auto-rows: minmax(0, 1fr)`，日志卡片和内容区限制在面板内，避免卡片越界裁切。
  - 日志卡片标题、时间、描述重新排版：标题与时间同一行，描述支持两行展示。
- 验证：浏览器实测 SLD 预览随剩余空间扩展，日志卡片完整落在日志面板内；`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。

### 真实功能缺口盘点

- 已真实对接：Tauri GeoServer/AI/凭据后端、GeoServer REST/WMS/GWC 服务层、连接测试、图层同步、样式同步/CRUD/绑定、AI 配图生成到 SLD、WMS 预览、GWC truncate、图标上传、发布回滚/SLD 下载、AI Key 保存和模型测试。
- 部分真实但仍有缺口：
  - 连接管理：仍有 `defaultConnections` 示例连接和 localStorage-only 配置。
  - 图层管理：真实同步可用，但初始仍来自 `mockLayers/mockWorkspaces`；`featureCount/status/updatedAt/字段示例` 仍有前端补值。
  - 样式库：真实样式操作可用，但初始来自 `mockStyles`；同步后的 `geom/source/version/validated` 是前端默认值。
  - 智能配图：生成/预览/发布真实；`onAnalyze`、快捷风格、运行日志、部分发布模式仍是前端逻辑。
  - 发布记录：发布/回滚会写记录，但记录存 localStorage，初始来自 `mockPublishRecords`，无服务端审计和真实 SLD diff。
  - 缓存管理：GWC 列表和 truncate 真实；缓存大小、任务进度、seed/reseed 仍未真实化。
  - 首页总览：版本/status 同步真实；默认服务状态、CPU/内存/磁盘、趋势回退、缓存任务仍有 mock。
  - 系统设置：AI 配置真实；策略、角色、场景模板未接权限/后端，策略也未强制作用于发布流程。
  - 图标库：上传真实；分类/列表/缩略图/删除/重命名/远端同步仍是 mock 或未实现。
  - 顶栏/若干页面链接：`预览/保存/发布/管理员`、`格式化/复制/更多日志/查看全部/场景预览编辑` 等仍是 UI 壳或未绑定真实动作。
- 完全 mock/占位：`src/stores/system.ts` 系统状态、`src/stores/icons.ts` 图标目录、`src/services/tauri.ts` 浏览器 dev mockInvoke、`src/stores/mocks.ts` 全局示例数据源、部分设置策略/角色/场景。
- 推荐优先级：P0 清理误导性 mock（系统状态、默认连接、浏览器 mock 标识、发布记录本地审计）；P1 补安全策略发布约束、GWC seed/reseed 和真实任务、图层/样式元数据；P2 接上 UI 壳按钮和地图工具；P3 图标库远端资源管理与本地 SQLite/文件持久化。

### 系统状态和状态栏真实化

- 起因：`src/stores/system.ts` 仍使用硬编码 `alerts/cpu/mem/disk/statusText` 和 mock 服务状态；状态栏显示“5s 自动刷新”但没有真实轮询。
- 后端改动：
  - `src-tauri/Cargo.toml` 新增 `sysinfo`。
  - 新增 `src-tauri/src/system.rs`，提供 `system_snapshot` Tauri command，在桌面端读取本机 CPU、内存、磁盘使用率及容量数据。
  - `src-tauri/src/lib.rs` 注册 `system::system_snapshot`。
- 前端改动：
  - 新增 `src/services/system.ts` 封装 `getSystemSnapshot()`；浏览器开发模式返回空快照并由 store 明确标识为“浏览器调试”，不伪装为真实桌面指标。
  - `src/stores/system.ts` 移除 `mockServices`，新增 `refresh()` 轮询：桌面端读取本机 CPU/内存/磁盘，调用 GeoServer `/rest/about/version.json`、`/rest/about/system-status.json` 和 GWC REST 检测服务状态，AI 状态根据设置是否保存 API Key/模型/API 地址判断。
  - `alerts` 改由非 running 服务数推导，`queue` 暂无真实任务源时置 0，不再硬编码 2。
  - `AppStatusbar` 在挂载后立即刷新并每 5 秒刷新一次，状态点按 `正常/有提醒/异常/浏览器调试` 变色，右侧显示最后同步时间。
  - `DashboardView` 服务资源条去掉 mock 时代的 `cpu * 2.5` 放大系数，并静默触发系统状态刷新。
- 注意：GeoServer 的 `system-status.json` 在本地很多 JVM/CPU/MEM/DISK 指标返回 `NOT AVAILABLE`，因此本机 CPU/内存/磁盘以 Tauri `sysinfo` 为主源，GeoServer metrics 只作为服务侧补充。
- 验证：`npx vue-tsc --noEmit` EXIT=0；`cd src-tauri && cargo check` EXIT=0；`pnpm build` EXIT=0。

### 默认连接和 mock 数据源清理

- 起因：首启仍存在多套 example/演示/旧版默认连接，多个 store 仍从 `src/stores/mocks.ts` 注入示例图层、样式、缓存、图标、发布记录；浏览器开发模式还会模拟 GeoServer REST 响应，容易让 UI 看起来“已真实接入”。
- 连接清理：
  - `connections` store 默认连接只保留 `conn-local-dev`（`http://localhost:8080/geoserver`）作为真实本地入口。
  - 移除 `gis-test.example.com`、`demo.example.com`、`gis.example.com`、`10.12.4.23` 等占位连接。
  - 新增 `unknown` 连接状态，新建/默认连接未测试前显示“未探测”，只有真实探测成功后才显示“正常/只读”。
  - `normalizePersistedConnections()` 会过滤旧 localStorage 中的 example/legacy 占位连接，并确保本地连接存在且为 current。
- 数据源清理：
  - `layers/styles/cache/publish/icons` store 首启均改为空数据，不再从示例数组填充。
  - 删除 `src/stores/mocks.ts`，避免后续误用全局 mock 数据源。
  - `publish` store 迁移清理旧版本持久化的 `pub-001` 至 `pub-006` 示例审计记录。
  - `icons` store 仅保留“未分类”作为真实上传入口，上传成功后持久化真实上传元数据并更新分类计数。
  - `DashboardView` 的 7 天发布趋势无真实发布记录时显示 0，不再回退示例曲线。
  - `LayersView/StylesView/CacheView/IconsView` 增加或调整空态文案，引导用户同步真实数据或上传真实资源。
- 浏览器模式清理：
  - `services/tauri.ts` 移除 `mockInvoke/mockGeoServerRequest`，普通浏览器模式会明确报错“请运行 Tauri 应用”，不再返回模拟 GeoServer 数据。
- 保留说明：
  - `settings` 中保留策略/角色默认配置，但不再从 `mocks.ts` 引入；它们是可编辑应用配置，不作为 GeoServer 业务数据源。
  - `settings` 仍保留对旧 `https://api.example.com/v1` 的迁移清理逻辑，用于清除历史持久化假 AI 配置。
- 验证：`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示，无编译错误。

### 顶栏和剩余 UI 壳按钮清理

- 起因：顶栏 `预览 / 保存 / 发布 / 管理员` 只是按钮外观，没有绑定真实动作；Dashboard、Studio、Settings、MapPreview 中还有若干 header 链接或工具按钮看起来可点但没有行为。
- 顶栏改动（`AppTopbar.vue`）：
  - `预览`：有当前图层时跳转到图层管理页；未选图层则提示先同步并选择图层。
  - `保存`：保存当前选中样式 SLD 到 GeoServer（调用 `styles.saveActiveBody()`）；无样式内容时提示。
  - `发布`：发布当前样式并写入发布记录（调用 `styles.publishActive()`），成功后跳转发布记录页。
  - `管理员`：跳转系统设置页。
- Dashboard 改动：
  - 将 `Panel extra` 中通过 `v-html` 写死的 `查看全部 / 缓存管理` 链接改为真实 `NButton` slot。
  - 最近发布动态/失败任务跳转 `/publish`，Workspace TOP5 跳转 `/layers`，缓存任务跳转 `/cache`。
  - “近7天”从假按钮改为静态范围标签。
- Studio 改动：
  - `+ 新建版本`：基于当前样式 SLD 在 GeoServer 新建一个版本样式。
  - 字段 `刷新 / 查看全部`：刷新真实图层字段，或跳转图层管理页查看完整字段。
  - AI 助手 `收起/展开`：真实控制右侧助手内容显示。
  - SLD `格式化 / 复制`：分别格式化当前 SLD、复制到剪贴板。
  - 运行日志 `更多日志` 替换为 `导出日志`，将当前日志导出为 txt；清空日志仍保留。
- Settings 改动：
  - 业务场景模板 `预览 / 编辑` 改为真实本地配置操作：预览写系统日志并提示摘要，编辑可更新标题和描述。
- MapPreview 改动：
  - 暂未单独实现的“平移/标注”工具按钮改为显式 disabled，并补充禁用态样式；缩放和全图按钮保持真实可用。
- 验证：`npx vue-tsc --noEmit` EXIT=0；`pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。

### 图标库远端资源同步 / 删除 / 重命名

- 起因：图标库之前只能把本地文件上传到 GeoServer Resource API，并在前端 store 里写一条本地元数据；刷新应用或远端已有资源时无法同步，删除/重命名也仍是缺口。
- GeoServer Resource API 行为确认：本地 GeoServer 的 `/rest/resource/.../styles/icons` 目录读取返回 HTML 目录页而不是 JSON；不存在目录返回 404。因此前端按真实 HTML 中的子资源链接解析图标文件，404 视为空目录。
- 后端改动：
  - `src-tauri/src/geoserver.rs` 新增 `geoserver_rename_resource`：通过 `GET` 旧资源二进制 → `PUT` 新资源路径 → `DELETE` 旧资源实现重命名/移动，支持 SVG/PNG/JPG/GIF/WebP 等二进制图标，不依赖不稳定的 rename REST 扩展。
  - `src-tauri/src/lib.rs` 注册新命令；`src/services/geoserver.ts` 新增 `renameResource()` 封装。
- 前端服务改动：
  - `src/services/geoserver-api.ts` 新增 `iconResourcePath / listIconResources / deleteIconResource / renameIconResource`。
  - 列表同步会扫描全局 `styles/icons` 和当前连接默认 workspace 的 `styles/icons`，只纳入图标扩展名资源。
- Store/UI 改动：
  - `src/stores/icons.ts` 从本地空列表升级为远端状态 store，新增 `loading / lastError / lastSyncAt` 和 `refresh / deleteIcon / renameIcon`。
  - 图标分类改为真实远端范围：`全局 styles/icons` 与 `{workspace} / styles/icons`。
  - `src/views/IconsView.vue` 增加“同步远端 / 重命名 / 删除”操作；删除使用确认弹层；上传会写入当前选中远端范围。
  - 图标缩略和详情预览通过 `geoserver_request_binary` 拉取真实远端图片转 data URL，不再只显示首字母占位；预览失败不影响资源管理。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - `cd src-tauri; cargo check` 通过；Windows 增量编译目录偶发占用只产生 warning，不影响结果。
  - `pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。

#### 图标库远端资源收尾增强

- Store 改动：
  - `icons` store 不再把远端 `categories/items` 持久化到 localStorage，只保留 `activeCategory/activeIcon` 选择状态，避免启动后短暂展示旧本地图标列表。
  - `refresh()` 从只扫描全局目录和当前默认 workspace，升级为扫描全局 `styles/icons` + GeoServer 所有 workspace 的 `styles/icons` 目录；若 workspace 列表请求失败，则回退到当前连接的默认 workspace。
- UI 改动：
  - `IconsView` 的重命名从 `window.prompt` 改为 Naive UI 应用内弹窗，便于后续增加文件名校验和统一交互。
  - 图标预览通过 `geoserver_request_binary` 拉取真实远端图片后，根据 base64 字节长度回填文件大小，详情中的“尺寸”不再只能显示 `—`。
  - 重命名成功后会清理旧预览缓存，避免旧 id 的 data URL 残留。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。

### GWC seed / reseed 任务进度真实化

- 起因：缓存管理页之前只有 `truncateLayerCache()`，无论“仅清理缓存”还是“重切缓存”实际都只提交 truncate；`state.tasks` 没有真实写入者，首页和缓存页的任务进度长期为空。
- 服务层改动：
  - `src/services/geoserver-api.ts` 新增 `submitGwcSeedTask()`，统一提交 GeoWebCache `seedRequest` XML，支持 `seed / reseed / truncate` 三类任务。
  - 保留 `truncateLayerCache()` 兼容旧调用，并新增 `seedLayerCache()`、`reseedLayerCache()` 包装。
  - 新增 `getGwcSeedTasks()` 解析 GWC `GET /gwc/rest/seed[/layer].json` 返回的 `long-array-array`；字段映射为 processed、total、remainingSeconds、taskId、statusCode。
  - 新增 `killGwcSeedTasks()`，通过 `POST /gwc/rest/seed[/layer]` + `kill_all=all|running|pending` 取消任务。
  - seed XML 增加转义处理，避免 GridSet、format、参数中的特殊字符破坏 XML。
- 数据模型改动：
  - `CacheItem` 增加 `layerFq / workspace / bareLayer / zoomStart / zoomStop / format / formats / enabled / message`，同步 GWC 图层详情时保留真实可提交参数。
  - `CacheTask` 增加 `type / layer / layerFq / gridSet / format / processed / total / remainingSeconds / gwcTaskIds / rawStatus / startedAt / updatedAt / message`，保留原 `title / percent / status / operator` 以兼容首页展示。
- Store 改动：
  - `src/stores/cache.ts` 的 `refresh()` 会把 GWC 的 `gridSubsets` 和 `mimeFormats` 展开成可提交缓存条目；无 GridSet 的图层标记为不可提交，不再把 `(default)` 传给 GWC。
  - 新增 `submitActiveTask()`：`clear` 映射 `truncate`，`seed` 映射 `seed`，`rebuild` 映射 `reseed`。
  - 提交任务后创建本地 `CacheTask`，并启动 2 秒轮询；同一图层存在运行中任务时阻止重复提交。
  - 新增 `pollTasks()` 聚合 GWC 多线程任务行，计算 percent、processed/total、ETA 和状态；任务提交后短时间内返回空数组会先保持“等待注册”，超过等待窗口仍为空则判定完成。
  - 新增 `cancelTask()`，发送 GWC kill 请求并把本地任务标记为失败/已取消。
- UI 改动：
  - `CacheView` 增加“预切缓存”按钮；“重切缓存”现在真实调用 GWC `reseed`，不再伪装成 truncate。
  - 缓存操作区展示瓦片格式、可用格式和是否可提交；不可提交条目按钮禁用并显示原因。
  - 任务进度卡展示任务类型、GridSet、format、Zoom、processed/total、ETA、GWC Task ID 和取消按钮。
  - `DashboardView` 的缓存任务卡复用真实 `cache.state.tasks`，展示任务类型、图层、进度和 ETA，并启动 store 轮询。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - 本地 `GET http://localhost:8080/geoserver/gwc/rest/seed.json` 返回 200，响应含真实 `long-array-array`。
  - `pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。
  - `cd src-tauri; cargo check` EXIT=0。
- 边界说明：
  - 第一版暂不传 BBox，避免图层 WGS84 bbox 与 GridSet 坐标系不一致导致错误。
  - 第一版不伪造每图层缓存大小，仍显示 `—`；真实大小统计需要单独设计 BlobStore/disk quota 方案。

### 侧栏收缩按钮视觉优化

- 问题：侧栏收缩按钮原本位于侧栏中线，容易和当前选中的菜单项重叠；按钮为窄矩形外露，视觉上像卡在菜单边缘，不够精致。
- 修复：
  - `AppShell.vue` 中将 `.sider-toggle` 从居中外露矩形改为品牌栏下方的圆形浮动按钮，避开导航项选中态。
  - 增加边框、阴影、hover/focus-visible 状态和 aria-label，深色侧栏下保持清晰但不抢主菜单焦点。
- 验证：`npx vue-tsc --noEmit` EXIT=0。

### 发布审计 SQLite / 后端持久化

- 起因：发布记录之前只保存在 `publish` store + localStorage 中，属于前端本地状态；应用重装、清理浏览器数据或多窗口使用时审计链路不够可靠。
- 后端改动：
  - `src-tauri/Cargo.toml` 新增 `rusqlite`（bundled SQLite）。
  - 新增 `src-tauri/src/audit.rs`，在 Tauri app data 目录创建 `publish-audit.sqlite3`。
  - 新增 `publish_audit_list / publish_audit_append / publish_audit_import` 三个 Tauri command。
  - SQLite 表 `publish_audit_records` 保存 id、time、layer、action、old_style、new_style、operator、env、status，并带 created_at/updated_at。
- 前端改动：
  - 新增 `src/services/publish-audit.ts`，封装审计记录 list/save/import 调用。
  - `src/stores/publish.ts` 改为 SQLite 优先：启动时从后端读取审计记录，写入发布记录时异步 upsert 到 SQLite。
  - localStorage 不再持久化 `items`，仅保留 `activeId`；旧 `gisai:publish.items` 会在首次 Tauri 启动时导入 SQLite，实现历史记录迁移。
  - `PublishView` 增加“同步审计库”操作，表格 loading 绑定后端同步状态；导出 CSV 仍基于当前 SQLite 同步后的记录集。
- 兼容说明：
  - 普通浏览器模式无法访问 Tauri SQLite，仍只保留当前内存/旧 localStorage 记录用于调试，不再伪装为真实后端审计。
  - `publish.record()` 保持同步返回，避免破坏现有发布链路；SQLite 写入在后台执行，失败会写入 `lastError` 并在控制台提示。
- 验证：
  - `cd src-tauri; cargo check` EXIT=0。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。

### 全局假数据残留复盘

- 复盘结论：项目中已没有全局 mock 数据源和浏览器伪 GeoServer 响应，GeoServer REST/WMS/GWC、AI、凭据、系统状态、发布审计等主链路均已接真实后端；剩余问题集中在“真实数据不足时前端补占位值”“策略配置未强制执行”“少量 UI 文案超前于实现”。
- P0/P1 高优先级：
  - `settings` 中的策略、角色、场景模板仍是本地配置：`生产环境二次确认`、`禁止直接覆盖原样式`、`发布前强制 WMS 预览`、`字段引用强校验`、`自动清理缓存` 未统一拦截发布、保存、回滚、删除、上传、缓存任务等写操作；连接的只读模式也主要影响状态展示。
  - `StudioView` 发布模式存在语义不完整：只有“发布为默认样式”“发布为备用样式”有清晰绑定分支，“保存为新样式”“生成预览样式”等文案容易让用户误判为独立发布流程。
  - 图层元数据仍有占位：`getLayerDetail()` 中 `featureCount: 0`、`updatedAt` 使用当前时间、字段 `example/desc` 为 `—`、`status: published` 默认值；其中字段示例会进入 AI prompt。
  - 样式列表元数据仍有前端合成：`geom: Point`、`source: Import/Human`、`version: v1.0.0`、`updatedAt` 为同步/创建时间，并非 GeoServer 原生元数据。
- P1/P2 中优先级：
  - `system` store 的 AI 状态只根据 apiUrl/model/API Key 是否配置判断，尚未做真实健康检查；`queue` 仍为 0，未接缓存任务或后台队列。
  - `PublishView` 的“SLD Diff 摘要”只是原样式/新样式/操作摘要，不是实际 SLD 内容级 diff。
  - `MapPreview` 无图层或 WMS 失败时仍显示占位道路/点位地图，虽有文字提示，但容易造成“有真实底图”的错觉；标注工具按钮明确禁用，属于未实现功能。
  - `StylesView` 行内“预览”只是选中样式并提示去智能配图预览，未在样式库本页直接展示 WMS 预览。
  - `StylesView.onCreateStyle()` 无初始 SLD 时只创建远端样式壳，建议生成最小合法 SLD 或要求输入初始内容。
- P2/P3 低优先级：
  - GWC 图层列表、seed/reseed/truncate 和任务轮询真实，但每图层缓存大小仍显示 `—`；真实大小统计需另行设计 BlobStore/disk quota 方案。
  - 图标资源同步/上传/删除/重命名/预览真实，但图标 size 仍为 `—`，`refStyles` 依赖已加载样式代码扫描，可能漏报；`icons` store 仍持久化列表，启动后刷新前可能短暂显示旧本地缓存。
  - `SettingsView.editScene()`、`StylesView.onCreateStyle()`、`IconsView.onRename()` 仍使用浏览器 `window.prompt`，不是假数据，但需要替换为应用内表单以便校验和统一体验。
  - `publish` store 的浏览器模式和旧 `gisai:publish` 仅作为调试/迁移 fallback；Tauri 桌面端已以 SQLite 为准。
- 推荐后续顺序：
  1. 策略/角色/只读连接统一写操作守卫，并修正 Studio 发布模式语义。
  2. 图层元数据真实化：featureCount 用 WFS hits 或显示未知；字段示例通过 WFS 样本值懒加载；不要把 `—` 传给 AI。
  3. 样式元数据和样式库本页预览真实化。
  4. AI 健康检查、任务队列统计、真实 SLD diff。
  5. GWC 缓存大小、图标 size/refStyles 全量扫描、prompt 表单替换。

### 设置策略与只读连接写操作守卫

- 起因：设置页中的安全策略和连接只读模式之前主要是 UI 配置/状态展示，没有统一参与 GeoServer 写操作拦截。
- 集中守卫：
  - 新增 `src/stores/writeGuard.ts`。
  - 提供 `assertCanMutateGeoServer()`，统一读取当前连接；当连接 `mode === "ro"` 时，阻止写 GeoServer 的操作并给出明确错误。
  - 提供 `policyEnabled()`、`requirePreviewBeforePublish()`、`requiresProductionConfirm()`，作为设置策略的统一读取入口。
- 只读连接拦截范围：
  - 样式：保存 SLD、创建样式、删除样式。
  - 图层：修改默认/备用样式绑定。
  - GWC：提交 seed/reseed/truncate 任务、取消 GWC 任务。
  - 图标：上传、删除、重命名远端图标资源。
  - 发布回滚通过 `layers.bindStyle()` 间接受守卫保护。
- 策略接入：
  - 顶栏“发布”尊重 `发布前强制 WMS 预览`：开启时不再直接发布，提示进入智能配图页预览后再发布。
  - 发布记录页生产回滚尊重 `生产环境二次确认`：只有策略开启且记录环境为 prod 时弹二次确认。
  - Studio 发布尊重：
    - `发布前强制 WMS 预览`：未点击“预览”或样式/图层内容变化后，会阻止发布。
    - `生产环境二次确认`：生产连接发布前弹确认框。
    - `禁止直接覆盖原样式` + `默认创建新版本样式`：发布时自动创建新样式版本，再执行绑定/上传流程，降低覆盖原样式风险。
- Studio 发布模式收敛：
  - 删除语义不完整的“保存为新样式”“生成预览样式”。
  - 保留并实现 3 种真实发布行为：`发布为默认样式`、`发布为备用样式`、`仅上传不绑定`。
  - 备用样式绑定现在也写入发布审计记录。
- 验证：
  - 文件级诊断无错误。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仍只有既有 chunk size 提示。

### 界面风格首轮优化

- 起因：当前界面整体偏“深蓝重卡片”，顶栏控件在窄宽度下换行并覆盖页面标题，首页品牌感和细节质感不足。
- 壳层与顶栏：
  - `AppShell` 顶栏行改为可随内容增高的 `minmax(var(--topbar-h), auto)`，避免顶部控件换行后压住主内容。
  - `AppTopbar` 改为上下文选择区 + 操作按钮区的双胶囊布局，窄屏时安全换行，按钮组可横向滚动。
  - 顶栏增加 z-index 与更清晰的间距，PageHead 不再被覆盖。
- 侧栏与品牌：
  - 侧栏宽度从 180px 提升到 208px（小屏 196px），减少品牌和菜单文字截断。
  - 品牌改为双行 `GeoServer AI / Style Studio`，比原“GeoServer AI 智能配图”单行省空间且更像产品标识。
  - 侧栏菜单统一 42px 行高、12px 圆角、选中态柔和阴影。
- 首页总览：
  - 去掉 `DashboardView` 中对 `.stats-grid/.dashboard-grid` 的额外 24px 内边距，避免与壳层 padding 叠加。
  - KPI 卡片改为更柔和的径向高光 + 14px 圆角 + hover 微动效。
  - KPI 图标从字母占位（L/B/S/W）替换为真实 SVG 线性图标，减少廉价感。
  - 服务状态和卡片布局增加窄屏断点，避免多列信息硬挤。
- 通用组件与主题：
  - `PageHead` 改为标题/描述纵向分层，标题字号提升，页面层次更清楚。
  - `Panel` 改为更克制的玻璃卡片背景、46px header、柔和阴影。
  - Naive 深色主题圆角从 4px 提升到 8px，并补充 DataTable/Button/Select 细节覆盖。
  - 基础样式中 `button` 改为 `font-family: inherit`，避免 `font` 短写潜在覆盖字号/行高。
- 验证：
  - 文件级诊断无错误。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仅有既有 Monaco / SLD compiler chunk size warning。

### 企业级 GIS + DevOps Dashboard 重设计

- 起因：用户明确要求按 Linear + Grafana + Vercel + ArcGIS Enterprise + GitHub Dark 方向重设计「GeoServer AI Studio」企业级 GIS + DevOps Dashboard，避免普通 Admin Template、大屏风和赛博朋克风格。
- 新增设计文档：`design/enterprise-dashboard-redesign.md`，记录信息架构、模块定义、视觉 token、React + Tailwind + shadcn/ui 映射方式和验证标准。
- 顶部栏：
  - `AppTopbar.vue` 改为环境切换、Workspace、全局搜索和发布动作组合。
  - 搜索支持按已同步图层/样式命中后跳转到对应页面。
  - 1180px 以上尽量保持一行，高密度桌面窗口不再轻易拆成多行。
- 左侧导航：
  - `AppSidebar.vue` 从平铺 `NMenu` 改为手写分组导航。
  - 分组为 Overview / Connections / Data / Publish / AI / System。
  - 折叠侧栏时隐藏分组标题和文字，只保留图标。
- Dashboard 主体：
  - 新增 `src/components/dashboard/EnterpriseDashboard.vue`。
  - `DashboardView.vue` 改为加载该组件。
  - 宽屏布局为 6 个 KPI 一行：GeoServer 连接、图层总数、发布成功、发布失败、缓存命中率、Workspace。
  - 主体上排为服务状态中心、发布动态 Timeline、7 日趋势图。
  - 主体下排为 Workspace TOP5、AI 能力卡、轻量地图预览。
  - 数据全部接已有真实 store 和服务：connections/layers/styles/publish/cache/system/settings；无真实指标时显示 N/A / 未同步 / 空态，不伪造数据。
- 响应式策略：
  - 1440×900 使用高密度宽屏布局。
  - 1260px 以下 KPI 变 3 列并逐步降级。
  - 820px 左右仍保持 3 列 KPI，避免首屏只看到单列卡片。
- 视觉调整：
  - 侧栏宽度回收至 188px，小屏 184px，给主工作台更多横向空间。
  - 卡片风格改为低饱和深色玻璃面、细描边、语义色条和短 sparkline。
  - 服务状态中心压缩 CPU/内存/磁盘条和六宫格指标，更接近 Grafana 运维面板密度。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仅保留既有 chunk size warning。
  - 浏览器分别以当前 Tauri 窄窗口和 1440×900 截图验证：窄窗口保持可读，1440 下恢复 6 KPI 一行 + 三栏运维面板。

### Enterprise GIS Ops Console 二次优化

- 起因：用户要求在不推翻现有 Dashboard 架构的前提下，从“高级 Admin 后台”继续升级为“企业级 GIS Ops Console”，重点减负 Header、重构 KPI、强化服务状态中心、减少硬边框、增强 Mini GIS Preview 和 AI 核心能力。
- Header 减负：
  - `AppTopbar.vue` 从工具栏堆按钮改为三段结构：左侧 Logo + Environment + Workspace，中间 Global Search，右侧 Sync / Notification / User + 唯一主按钮「发布图层」。
  - 移除 Header 中的预览、保存、主题切换等次要工具按钮，避免后台工具栏感。
  - Sync 调用真实 `system.refresh()`；Notification 使用真实 `system.state.alerts`。
- KPI 重构：
  - `EnterpriseDashboard.vue` 从 6 个完全等宽 KPI 改为 4 个主指标 + 2 个次指标堆叠。
  - 主指标保留 semantic color、sparkline、delta change；次指标作为补充信息，降低重复感。
- 服务状态中心：
  - 保持最大主面板，继续展示 GeoServer / GeoWebCache / JVM / CPU / Memory / Request Throughput / Cache Hit Rate。
  - 去掉更多内部硬边框，改用 surface hierarchy 与 soft shadow 分层。
  - Dashboard 挂载时会静默同步 GeoServer version/system-status 和本机系统状态，不再只停留在浏览器调试初始态。
- 首屏信息优先级：
  - 首屏第一排改为服务状态中心 + AI 智能配图 + Mini GIS Preview。
  - Timeline / 7 日趋势 / Workspace TOP5 下移为次级分析区。
- Mini GIS Preview：
  - 不再使用 MapPreview 的“未选择图层”占位态作为主展示。
  - 改为 dark basemap + layer heatmap + workspace distribution markers + status legend + operational scope。
  - 无图层时基于当前连接/default workspace 展示运维范围，不再出现强占位感。
- AI 模块增强：
  - 展示模型状态、今日生成、成功率、字段理解、发布守卫。
  - 增加最近 AI 任务和推荐样式区，让 AI 更像核心产品能力而不是普通入口。
- 验证：
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仅保留既有 chunk size warning。
  - 浏览器 1440×900 截图验证：Header 减负、KPI 主次层级、服务/AI/Mini GIS 首屏可见。

### Dashboard 高级 SaaS 视觉系统精修

- 起因：用户要求在当前 Dashboard 信息架构上继续精修视觉质感，参考 Linear Dark、Grafana Cloud、Vercel Dashboard、GitHub Dark、ArcGIS Enterprise，减少硬边框和普通 Admin Template 感。
- Surface 系统：
  - `EnterpriseDashboard.vue` 增加 Dashboard 局部视觉 token：`#EAF2FF / #9FB2C8 / #64748B` 文本层级、极弱 `surface-border`、soft dark shadow、accent rgb。
  - 卡片背景从单层深色块升级为 `radial-gradient + linear-gradient` 组合：顶部微亮、底部微暗、局部语义色 glow。
  - 卡片边框进一步降低到约 `rgba(148, 163, 184, .075)`，内部 tile 基本去边框，用 surface hierarchy 和 inset highlight 区分层级。
- KPI 高级化：
  - 主指标数字提升到 30px / 700，模块标题和辅助文字按 15/13/12px 层级整理。
  - KPI icon tile 增加轻微 radial highlight、弱边框和 soft shadow。
  - delta 文案从普通文本改为 subtle badge。
  - sparkline 增加淡面积填充和轻微语义色 glow。
- 图表产品化：
  - 发布趋势 ECharts 配置改为 Grafana-like：隐藏粗轴线、弱网格线、平滑曲线、柔和面积渐变、轻量 legend、虚线 axis pointer。
  - 保留真实发布记录聚合，不伪造趋势数据。
- Mini GIS Preview：
  - 继续保持 dark basemap，但补充地图控件 `+ / − / FIT`、更弱的网格、subtle route lines、heat spots、marker glow、legend 和 Operational Scope 卡片层级。
  - 明确 z-index，避免装饰线覆盖控件、图例和信息卡。
- AI 卡片：
  - 使用紫蓝 subtle accent 的 AI core surface，能力指标和 insights tile 去硬边框，改用轻 gradient 和 inset highlight。
  - 保持模型状态、今日生成、成功率、最近任务、推荐样式展示，强化核心产品能力感。
- 验证：
  - 文件级诊断无错误。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仅保留既有 Monaco / SLD compiler chunk size warning。
  - 浏览器截图验证：Dashboard 首屏保持原信息架构，视觉更接近高级企业 SaaS 运维控制台。

### Graphite Navy Dashboard 色板收敛

- 起因：用户要求继续精修当前 Dashboard，但不重排整体结构；目标风格收敛为 Graphite Navy 深灰蓝企业 SaaS，避免霓虹蓝、赛博朋克、大屏风和普通 Admin Template。
- 全局色板：
  - `src/styles/partials/_variables.scss` 按指定值更新：page background `#07111C`、sidebar `#081522`、header `#07111C`、card surface `#0E1B2A`、inner surface `#0A1624`、hover `#12243A`、border `rgba(148,163,184,.12)`。
  - 文本层级改为 primary `#EAF2FF`、secondary `#A8B7C8`、muted `#718096`。
  - 语义色收敛为 blue `#3B82F6`、cyan `#22D3EE`、success `#22C55E`、warning `#F59E0B`、danger `#EF4444`、purple `#8B5CF6`。
- 壳层：
  - `_shell.scss`、`_topbar.scss`、`AppTopbar.vue`、`AppSidebar.vue` 将侧栏、顶栏、导航选中态和按钮 hover 收敛为低饱和深灰蓝；移除偏强蓝色发光。
  - `AppStatusbar.vue` 同步底部运维状态栏 ring 色值、轨道、状态点和背景层级。
- Dashboard：
  - `EnterpriseDashboard.vue` 的卡片 surface 改为 Graphite Navy 下的 subtle radial gradient + linear gradient，边框保持弱分隔，阴影柔和。
  - KPI 语义色重新映射：GeoServer 蓝、图层青、发布成功绿、发布失败红、缓存紫、Workspace 橙。
  - 服务状态中心、AI 卡片、Mini GIS Preview、Workspace 表格、发布趋势图全部统一到指定色板。
  - Mini GIS 在低数据状态下提升热区可读性，但控制 opacity 与 shadow，避免强发光。
  - `EChart.vue` 默认暗色 tooltip、axis、split line 同步 Graphite Navy。
- 验证：
  - 文件级诊断无错误。
  - `npx vue-tsc --noEmit` EXIT=0。
  - `pnpm build` EXIT=0。生产构建仅保留既有 Monaco / SLD compiler chunk size warning。
  - 浏览器截图验证：当前首屏维持原 Dashboard 信息结构，整体更接近真实可上线的 Enterprise GIS + DevOps + AI Console。
