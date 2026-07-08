const navItems = [
  ["dashboard", "首页总览", "M4 4h6v6H4zM14 4h6v5h-6zM14 13h6v7h-6zM4 14h6v6H4z"],
  ["connections", "GeoServer连接", "M8 7.5h8M8 16.5h8M5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm14 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm14 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 9l10 6"],
  ["layers", "图层管理", "M12 3.5 20.5 8 12 12.5 3.5 8 12 3.5ZM5.5 11 12 14.5l6.5-3.5M5.5 15 12 18.5l6.5-3.5"],
  ["studio", "AI智能配图", "M8.8 4.5h6.4l3.3 3.3v8.4l-3.3 3.3H8.8l-3.3-3.3V7.8l3.3-3.3ZM9 12h6M12 9v6M18.5 4.5l1.3-2.2M21.7 7.8l-2.2 1.3M5.5 19.5l-1.3 2.2M2.3 16.2l2.2-1.3"],
  ["styles", "样式库", "M5 4h10.5L19 7.5V20H5V4ZM15.5 4v4H19M8 12h8M8 15h8M8 18h4"],
  ["icons", "图标库", "M4 4h6v6H4zM17 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM7 14l3.5 6h-7L7 14ZM15 14h5v5h-5z"],
  ["publish", "发布记录", "M12 15V4M8 8l4-4 4 4M5 13v5.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5V13"],
  ["cache", "缓存管理", "M19 8.5c0 2.2-3.1 4-7 4s-7-1.8-7-4 3.1-4 7-4 7 1.8 7 4ZM5 8.5v7c0 2.2 3.1 4 7 4s7-1.8 7-4v-7M5 12c0 2.2 3.1 4 7 4s7-1.8 7-4"],
  ["settings", "系统设置", "M10.2 4.2l.6-1.7h2.4l.6 1.7 1.8.8 1.6-.8 1.7 1.7-.8 1.6.8 1.8 1.7.6v2.4l-1.7.6-.8 1.8.8 1.6-1.7 1.7-1.6-.8-1.8.8-.6 1.7h-2.4l-.6-1.7-1.8-.8-1.6.8-1.7-1.7.8-1.6-.8-1.8-1.7-.6V9.9l1.7-.6.8-1.8-.8-1.6 1.7-1.7 1.6.8 1.8-.8ZM12 14.2a3.1 3.1 0 1 0 0-6.2 3.1 3.1 0 0 0 0 6.2Z"]
];

const fieldRows = [
  ["risk_level", "String", "风险等级", "高"],
  ["status", "String", "状态", "积水"],
  ["name", "String", "点位名称", "人民路积水点"],
  ["depth", "Double", "积水深度(m)", "0.35"],
  ["update_time", "Date", "更新时间", "2024-05-20 14:30"]
];

const layerRows = [
  ["waterlogging_point", "Point", "已发布"], ["waterlogging_line", "Line", "已发布"], ["waterlogging_area", "Polygon", "已发布"],
  ["rain_station", "Point", "已发布"], ["pump_station", "Point", "已停用"], ["river_line", "Line", "已发布"],
  ["lake_area", "Polygon", "已发布"], ["land_use", "Polygon", "已发布"], ["road_network", "Line", "已发布"],
  ["building_footprint", "Polygon", "已发布"], ["monitor_station", "Point", "草稿"], ["boundary_city", "Polygon", "已发布"],
  ["terrain_dem", "Raster", "已发布"], ["soil_type", "Polygon", "草稿"], ["hydro_station", "Point", "草稿"]
];

function pageFromHash() {
  const page = location.hash.replace("#/", "").replace("#", "");
  return navItems.some(([id]) => id === page) ? page : "studio";
}

let currentPage = pageFromHash();

function icon(path) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

function renderNav() {
  const nav = document.querySelector("#navList");
  nav.innerHTML = navItems.map(([id, label, path]) => `
    <button class="nav-item ${id === currentPage ? "active" : ""}" data-page="${id}">
      ${icon(path)}
      <span>${label}</span>
    </button>
  `).join("");
  nav.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentPage = btn.dataset.page;
      history.replaceState(null, "", `#/${currentPage}`);
      renderNav();
      renderPage();
    });
  });
}

function panel(title, body, extra = "") {
  return `<section class="panel ${extra}"><div class="panel-title"><h2>${title}</h2></div>${body}</section>`;
}

function mapPreview(kind = "points") {
  const points = Array.from({ length: kind === "dense" ? 42 : 26 }, (_, i) => {
    const risk = i % 7 === 0 ? "high" : i % 3 === 0 ? "mid" : "low";
    const x = 10 + ((i * 17) % 78);
    const y = 12 + ((i * 29) % 74);
    return `<span class="map-point ${risk}" style="left:${x}%;top:${y}%"></span>`;
  }).join("");
  return `
    <div class="map-preview">
      <div class="map-roads"></div>
      ${points}
      <div class="map-tools">
        <button>➤</button><button>＋</button><button>－</button><button>▣</button><button>◎</button>
      </div>
      <div class="map-toolbar">底图 <span>深色夜景</span>　透明度 <b>80%</b></div>
      <div class="legend-card">
        <b>风险等级图例</b>
        <p><i class="bullet high"></i>高风险（22px）</p>
        <p><i class="bullet mid"></i>中风险（16px）</p>
        <p><i class="bullet low"></i>低风险（10px）</p>
      </div>
      <div class="scale">2 km</div>
      <div class="coord">缩放: 12　中心点: 118.7676, 32.0603　BBox: 118.6281,31.9102,118.9071,32.2104</div>
    </div>`;
}

function renderStudio() {
  return `
    <div class="studio-grid">
      ${panel("图层信息", `
        <div class="info-list">
          <span>工作空间</span><b>drainage</b>
          <span>图层</span><b>waterlogging_point</b>
          <span>几何类型</span><b>Point</b>
          <span>当前样式</span><b class="blue">waterlogging_default ↗</b>
        </div>
        <div class="subhead">样式版本 <a>+ 新建版本</a></div>
        <div class="version-list">
          ${["v1.3.0（当前版本）|2024-05-20 14:32", "v1.2.0|2024-05-18 09:15", "v1.1.0|2024-05-15 16:40", "v1.0.0|2024-05-10 11:20"].map((v, i) => {
            const [name, time] = v.split("|");
            return `<div class="version ${i === 0 ? "active" : ""}"><b>${name}</b><span>${time}　管理员</span><em>⋮</em></div>`;
          }).join("")}
        </div>
        <div class="subhead">字段信息 <a>刷新</a></div>
        <table class="mini-table"><thead><tr><th>字段名</th><th>类型</th><th>别名</th><th>示例值</th></tr></thead><tbody>
          ${fieldRows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}
        </tbody></table>
        <div class="panel-foot">共 8 个字段 <a>查看全部</a></div>
      `, "left-info")}
      ${panel(`<span>地图预览</span><small>数据预览</small>`, mapPreview(), "map-panel")}
      ${panel("✦ AI 智能助手 <a>收起⌁</a>", `
        <label class="assist-label">自然语言描述您的配图需求</label>
        <div class="prompt-box">请根据风险等级进行分级展示：高风险用红色大号突出显示，中风险用橙色中等大小，低风险用蓝色小号弱化显示，并显示点位名称。</div>
        <div class="counter">54/200</div>
        <label class="assist-label">快捷风格方案</label>
        <div class="tag-row">${["政企科技蓝", "智慧排水大屏", "城市治理一张图", "移动巡检简洁风", "风险预警突出风", "浅色政务地图", "暗色领导驾驶舱"].map((t, i) => `<button class="${i === 1 ? "active" : ""}">${t}</button>`).join("")}</div>
        <label class="assist-label">AI 生成的配图规则</label>
        <div class="rule-list">
          <div><i class="bullet high"></i><b>高风险（risk_level = '高'）</b><span>突出</span><p>红色填充 + 白色描边，大小 22px，显示名称</p></div>
          <div><i class="bullet mid"></i><b>中风险（risk_level = '中'）</b><span class="warn">中等</span><p>橙色填充 + 白色描边，大小 16px，显示名称</p></div>
          <div><i class="bullet low"></i><b>低风险（risk_level = '低'）</b><span class="weak">弱化</span><p>蓝色填充 + 白色描边，大小 10px，名称弱化(透明度60%)</p></div>
        </div>
        <label class="assist-label">生成的 SLD 预览 <a>格式化</a> <a>复制</a></label>
        <pre class="code-box">&lt;?xml version="1.0" encoding="UTF-8"?&gt;
&lt;StyledLayerDescriptor version="1.0.0"&gt;
  &lt;NamedLayer&gt;
    &lt;Name&gt;waterlogging_point&lt;/Name&gt;
    &lt;UserStyle&gt;
      &lt;Name&gt;waterlogging_point_ai_dark_v3&lt;/Name&gt;
      &lt;FeatureTypeStyle&gt;
        &lt;Rule&gt;
          &lt;Name&gt;高风险&lt;/Name&gt;
          &lt;ogc:Filter&gt;risk_level = '高'&lt;/ogc:Filter&gt;
          &lt;PointSymbolizer&gt;
            &lt;Graphic&gt;&lt;Size&gt;22&lt;/Size&gt;&lt;/Graphic&gt;
          &lt;/PointSymbolizer&gt;
        &lt;/Rule&gt;
      &lt;/FeatureTypeStyle&gt;</pre>
        <div class="legend-strip"><i class="bullet high"></i>高风险（22px）<i class="bullet mid"></i>中风险（16px）<i class="bullet low"></i>低风险（10px）</div>
        <label class="assist-label">发布设置</label>
        <div class="publish-mode">
          ${["保存为新样式|默认", "发布为默认样式|推荐", "发布为备用样式|", "仅上传不绑定|", "生成预览样式|"].map((r, i) => {
            const [n, t] = r.split("|");
            return `<label class="${i === 1 ? "active" : ""}"><input type="radio" name="pubmode" ${i === 1 ? "checked" : ""}><b>${n}</b>${t ? `<em>${t}</em>` : ""}</label>`;
          }).join("")}
        </div>
        <div class="assist-actions"><button>分析图层</button><button>生成样式</button><button>预览</button><button class="primary">发布</button></div>
      `, "assistant-panel")}
    </div>
    <section class="log-panel">
      <div class="panel-title"><h2>运行日志</h2><span>清空日志　更多日志 ›</span></div>
      <div class="log-grid">
        ${[
          ["SLD校验通过", "SLD 语法检查成功，无错误"],
          ["字段 risk_level 存在", "字段类型：String，唯一值：[高, 中, 低]"],
          ["规则生成成功", "已生成 3 条样式规则"],
          ["WMS预览成功", "图层可正常渲染"],
          ["草稿已自动保存", "草稿已保存到服务器"]
        ].map((l, i) => `<div class="log-card"><b>${i === 4 ? "ℹ" : "✓"} ${l[0]}</b><span>2024-05-20 14:32:4${i + 3}</span><p>${l[1]}</p></div>`).join("")}
      </div>
    </section>`;
}

function renderDashboard() {
  const stats = [["GeoServer连接数", "12", "正常 11　异常 1", "link"], ["Workspace数量", "28", "较昨日 +2", "layers"], ["图层数量", "256", "较昨日 +18", "layers"], ["样式数量", "842", "较昨日 +36", "brush"], ["今日发布次数", "24", "较昨日 +8", "send"], ["异常任务数", "3", "较昨日 -1", "warn"]];
  return `
    <div class="page-head"><h1>首页总览</h1><p>整体监控与快速操作入口，全面掌握服务运行与发布状态</p></div>
    <div class="stats-grid">${stats.map((s, i) => `<div class="stat-card ${i === 5 ? "danger" : ""}"><div class="stat-icon">${s[3][0].toUpperCase()}</div><span>${s[0]}</span><b>${s[1]}<small>${i === 4 ? "次" : "个"}</small></b><p>${s[2]}</p></div>`).join("")}</div>
    <div class="dashboard-grid">
      ${panel("服务状态", `
        ${["GeoServer|2.23.2", "GeoWebCache|1.23.2", "AI服务|1.6.0"].map((s, i) => {
          const [name, ver] = s.split("|");
          return `<div class="service-row"><div class="service-logo">${i === 2 ? "AI" : "◆"}</div><b>${name}<span>运行中</span></b><em><span>版本</span><span class="val">${ver}</span></em><em><span>运行时长</span><span class="val">7天 12小时</span></em><em class="meters"><span class="meter-row"><label>CPU</label><span class="bar"><i style="width:${60 - i * 10}%"></i></span></span><span class="meter-row"><label>内存</label><span class="bar"><i style="width:${45 + i * 8}%"></i></span></span></em><strong>›</strong></div>`;
        }).join("")}
      `)}
      ${panel("最近发布动态 <a>查看全部</a>", `
        <div class="timeline">${["样式发布|样式 risk_level_分级_重色系 已发布到图层 risk_level", "图层发布|图层 waterlogging_area 发布成功", "缓存刷新|图层 drainage_line 缓存已清理", "AI配图生成|为图层 poi_point 生成样式方案（2套）"].map((t, i) => {
          const [a, b] = t.split("|");
          return `<div><i class="${i === 2 ? "ok" : "blue"}"></i><span>14:${32 + i * 6}</span><b>${a}</b><p>${b}</p><em>${i === 2 ? "系统任务" : "管理员"}</em></div>`;
        }).join("")}</div>
      `)}
      ${panel("近7天样式发布趋势 <button class='tiny'>近7天⌄</button>", `<div class="chart">${[12,18,15,27,22,31,24].map((n, i) => `<span style="height:${n * 3}px"><b>${n}</b></span>`).join("")}<p>05-14　05-15　05-16　05-17　05-18　05-19　05-20</p></div>`)}
      ${panel("活跃 Workspace TOP5 <a>查看全部</a>", `<table class="data-table"><thead><tr><th>排名</th><th>Workspace</th><th>图层数</th><th>样式数</th><th>最近更新时间</th></tr></thead><tbody>${["drainage|58|213", "water|42|128", "landuse|36|96", "transport|28|74", "environment|24|61"].map((r, i) => `<tr><td>${i + 1}</td>${r.split("|").map(c => `<td>${c}</td>`).join("")}<td>2024-05-20 14:${31 - i * 4}:09</td></tr>`).join("")}</tbody></table>`)}
      ${panel("快捷入口 <a>自定义 ⚙</a>", `<div class="quick-grid">${["新建连接|添加并管理 GeoServer 连接", "进入AI配图|AI智能生成地图样式方案", "样式库|浏览与复用样式资源", "缓存清理|清理图层缓存，加速生效"].map((q, i) => { const [a,b]=q.split("|"); return `<button><i>${["↗","AI","✓","⬇"][i]}</i><b>${a}</b><span>${b}</span></button>`}).join("")}</div>`)}
      ${panel("缓存任务状态 <a>缓存管理 ›</a>", `
        <div class="task-cards dashboard-tasks">
          ${["pump_station 重切缓存|68|运行中|admin", "waterlogging_line 清理缓存|100|完成|系统", "risk_area 重切缓存|42|运行中|张工", "boundary_city 清理缓存|100|完成|系统"].map((r) => {
            const [n, v, s, by] = r.split("|");
            return `<div><b>${n}</b><span>${s}</span><p class="progress"><i style="width:${v}%"></i></p><em>${v}% · 操作者 ${by}</em></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("最近失败任务 <a>查看全部</a>", `
        <div class="fail-list">
          ${["14:18|样式发布|rain_station_level|SLD 校验失败：字段 level 未定义", "11:42|缓存重切|pump_station|GridSet EPSG:900913 未配置", "10:05|样式上传|risk_area_dark|与现有样式名冲突", "09:21|发布绑定|drainage:pipe_line|REST 返回 401 鉴权失败"].map(r => {
            const [t, op, layer, msg] = r.split("|");
            return `<div><span>${t}</span><b>${op}<em>${layer}</em></b><p>${msg}</p><a>重试</a></div>`;
          }).join("")}
        </div>
      `)}
    </div>`;
}

function renderLayers() {
  return `
    <div class="layers-grid">
      ${panel("工作空间 / 存储仓库", `
        <div class="search">⌕ 搜索工作空间</div>
        <div class="tree">
          ${["drainage（默认）|waterlogging_point,waterlogging_line,waterlogging_area,rain_station,pump_station", "urban_planning|land_use,road_network,building_footprint", "environment|monitor_station,river_line,lake_area", "base_map|boundary_city,boundary_district,terrain_dem"].map((g, gi) => {
            const [name, children] = g.split("|");
            return `<div class="tree-group"><b>⌄ ◈ ${name}<span>${gi === 0 ? 5 : 3}</span></b>${children.split(",").map((c, i) => `<p class="${gi === 0 && i === 0 ? "active" : ""}">　• ${c}<span>${i + 1}</span></p>`).join("")}</div>`;
          }).join("")}
        </div><button class="bottom-btn">＋ 新建工作空间</button>
      `, "workspace-panel")}
      ${panel("图层列表 <span>共 18 个图层</span>", `
        <div class="search">⌕ 搜索图层名称、关键字</div>
        <div class="filter-row"><button>全部类型⌄</button><button>全部状态⌄</button><button>☷</button></div>
        <div class="layer-list">${layerRows.map((r, i) => `<div class="${i === 0 ? "active" : ""}"><b><i class="bullet ${r[1] === "Point" ? "low" : r[1] === "Line" ? "ok" : "mid"}"></i>${r[0]}</b><span class="type ${r[1].toLowerCase()}">${r[1]}</span><em class="${r[2] === "已停用" ? "off" : r[2] === "草稿" ? "draft" : ""}">${r[2]}</em></div>`).join("")}</div>
      `)}
      ${panel("图层详情", `
        <div class="detail-grid">
          <div class="kv">${["图层名称|waterlogging_point ✎", "工作空间|drainage", "数据源|waterlogging_point（PostGIS）", "几何类型|Point", "默认样式|● waterlogging_point_default　👁", "备用样式（2）|● waterlogging_point_heatmap　👁", "要素数量|12,842", "更新时间|2024-05-20 14:32:47", "发布状态|已发布", "坐标参考系|EPSG:4326 - WGS 84", "图层描述|城市内涝积水点观测数据，来源于物联感知设备与人工巡查上报。"].map(k => { const [a,b]=k.split("|"); return `<span>${a}</span><b>${b}</b>`}).join("")}</div>
          <div>${mapPreview("dense")}<div class="button-row"><button>👁 查看样式</button><button class="primary">➤ 进入AI配图</button><button>⇩ 下载SLD</button></div></div>
        </div>
      `, "layer-detail")}
      ${panel("关键字段", `<div class="key-fields">${["ID|id","类别|risk_level","积水深度(m)|depth","位置|geom","时间|occur_time"].map(v => { const [a,b]=v.split("|"); return `<p><span>${a}</span><b>${b}</b></p>`}).join("")}</div>`)}
      ${panel("字段信息（共 9 个字段）", `<table class="data-table"><thead><tr><th>字段名</th><th>类型</th><th>示例值</th><th>AI识别</th><th>可用于配图</th></tr></thead><tbody>${["id|Integer|102938|主键/ID|✓","risk_level|String|高|风险等级（高/中/低）|✓","depth|Double|0.65|数值（深度，单位：m）|✓","occur_time|DateTime|2024-05-20 14:30:12|时间|✓","source|String|IoT-Device-23|数据来源|×","address|String|天河区辅道大溢中|地址/位置描述|✓","remark|String|道路积水|文本备注|×","geom|Point|113.361243, 23.129876|空间位置（经纬度）|✓"].map(r => `<tr>${r.split("|").map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`)}
    </div>`;
}

function renderConnections() {
  return `
    <div class="page-head"><h1>GeoServer 连接管理</h1><p>管理多套 GeoServer 服务连接，支持测试连接、环境切换与默认工作空间配置</p></div>
    <div class="connections-grid">
      ${panel("连接列表 <a>+ 新建连接</a>", `
        <div class="search">⌕ 搜索连接名称、服务地址</div>
        <div class="connection-list">
          ${["本地开发环境|http://localhost:8080/geoserver|开发|正常|默认", "排水测试环境|https://gis-test.example.com/geoserver|测试|正常|当前", "城市治理演示|https://demo.example.com/geoserver|演示|正常|", "生产只读环境|https://gis.example.com/geoserver|生产|只读|保护", "旧版迁移环境|http://10.12.4.23:8080/geoserver|测试|异常|"].map((r, i) => {
            const [name, url, env, status, tag] = r.split("|");
            const envClass = env === "生产" ? "prod" : env === "测试" ? "test" : env === "演示" ? "demo" : "dev";
            return `<div class="${i === 1 ? "active" : ""}"><b>${name}${tag ? `<em class="tag-${tag === "当前" ? "current" : tag === "默认" ? "default" : "lock"}">${tag}</em>` : ""}</b><span>${url}</span><p><span class="env-tag env-${envClass}">${env}</span><i class="dot ${status === "异常" ? "" : "ok"}"></i>${status}</p></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("连接详情", `
        <div class="form-grid">
          ${["连接名称|排水测试环境", "服务地址|https://gis-test.example.com/geoserver", "用户名|admin", "密码|••••••••••••", "环境类型|测试环境", "默认 Workspace|drainage", "请求超时|15 秒", "连接模式|读写模式"].map((r) => {
            const [label, value] = r.split("|");
            return `<label><span>${label}</span><b>${value}</b></label>`;
          }).join("")}
        </div>
        <div class="button-row connection-actions"><button>测试连接</button><button>设为默认</button><button class="primary">保存配置</button></div>
      `)}
      ${panel("服务探测结果", `
        <div class="service-checks">
          ${["GeoServer REST API|2.23.2|186ms|正常", "Workspace 读取|28 个|242ms|正常", "Layer 读取|256 个|318ms|正常", "Style 读取|842 个|276ms|正常", "GeoWebCache|1.23.2|401ms|正常", "生产覆盖保护|已启用|-|通过"].map((r) => {
            const [name, value, ms, status] = r.split("|");
            return `<div><b>${name}</b><span>${value}</span><em>${ms}</em><strong>${status}</strong></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("安全策略", `
        <div class="policy-list">
          ${["生产环境默认禁止覆盖原样式", "密码和 API Key 需要本地加密保存", "发布操作必须生成审计日志", "支持只读连接模式，禁止发布和回滚", "发布前校验 Workspace、Layer 与字段引用"].map((t) => `<p><i class="bullet ok"></i>${t}</p>`).join("")}
        </div>
      `)}
    </div>`;
}

function renderStyles() {
  return `
    <div class="page-head"><h1>样式库</h1><p>统一管理 SLD / YSLD / CSS / MBStyle 样式，支持预览、编辑、复制、导出与绑定图层</p></div>
    <div class="styles-grid">
      ${panel("筛选条件", `
        <div class="filter-stack">
          ${["Workspace：drainage", "样式类型：SLD", "几何类型：Point / Line / Polygon", "来源：AI生成 / 人工 / 导入", "绑定状态：已绑定 / 未绑定"].map((t) => `<button>${t}⌄</button>`).join("")}
        </div>
        <div class="style-summary">
          <p><span>样式总数</span><b>842</b></p><p><span>AI 生成</span><b>316</b></p><p><span>本周新增</span><b>36</b></p>
        </div>
      `)}
      ${panel("样式列表 <a>导入样式</a>", `
        <table class="data-table"><thead><tr><th>样式名</th><th>类型</th><th>几何</th><th>来源</th><th>绑定图层</th><th>更新时间</th><th>操作</th></tr></thead><tbody>
          ${["waterlogging_point_ai_dark_v3|SLD|Point|AI生成|1|2024-05-20 14:32", "waterlogging_line_pipe_blue|SLD|Line|AI生成|3|2024-05-20 11:18", "risk_area_dark_screen|SLD|Polygon|人工优化|2|2024-05-19 17:42", "pump_station_icon_status|SLD|Point|导入|4|2024-05-19 10:25", "boundary_city_soft|SLD|Polygon|人工|6|2024-05-18 16:10", "rain_station_level|SLD|Point|AI生成|1|2024-05-18 09:35"].map((r, i) => `<tr class="${i === 0 ? "selected-row" : ""}">${r.split("|").map(c => `<td>${c}</td>`).join("")}<td><a>预览</a>　<a>编辑</a>　<a>发布</a></td></tr>`).join("")}
        </tbody></table>
      `)}
      ${panel("样式详情 / 代码编辑", `
        <div class="style-detail">
          <div class="kv">${["样式名称|waterlogging_point_ai_dark_v3", "样式标题|积水点风险等级深色大屏样式", "工作空间|drainage", "绑定图层|waterlogging_point", "当前版本|v1.3.0", "校验状态|SLD 校验通过"].map(k => { const [a,b]=k.split("|"); return `<span>${a}</span><b>${b}</b>`}).join("")}</div>
          <div class="style-editor">
            <div class="editor-toolbar">${["⌖ 格式化", "✓ 校验", "≣ 字段引用", "▣ 颜色", "✦ 图标", "⇩ 导出"].map((t, i) => `<button class="${i === 0 ? "active" : ""}">${t}</button>`).join("")}<span class="editor-meta">XML · UTF-8 · Ln 12, Col 18</span></div>
            <pre class="code-box style-code"><i class="line-no">1</i>&lt;Rule&gt;
<i class="line-no">2</i>  &lt;Name&gt;高风险积水点&lt;/Name&gt;
<i class="line-no">3</i>  &lt;ogc:Filter&gt;risk_level = '高'&lt;/ogc:Filter&gt;
<i class="line-no">4</i>  &lt;PointSymbolizer&gt;
<i class="line-no">5</i>    &lt;Graphic&gt;
<i class="line-no">6</i>      &lt;Mark&gt;
<i class="line-no">7</i>        &lt;WellKnownName&gt;circle&lt;/WellKnownName&gt;
<i class="line-no">8</i>        &lt;Fill&gt;&lt;CssParameter name="fill"&gt;#EF4444&lt;/CssParameter&gt;&lt;/Fill&gt;
<i class="line-no">9</i>        &lt;Stroke&gt;&lt;CssParameter name="stroke"&gt;#FFFFFF&lt;/CssParameter&gt;&lt;/Stroke&gt;
<i class="line-no">10</i>      &lt;/Mark&gt;
<i class="line-no">11</i>      &lt;Size&gt;22&lt;/Size&gt;
<i class="line-no">12</i>    &lt;/Graphic&gt;
<i class="line-no">13</i>  &lt;/PointSymbolizer&gt;
<i class="line-no">14</i>&lt;/Rule&gt;</pre>
            <div class="editor-status"><span class="ok">● 校验通过</span><span>字段 risk_level 存在</span><span>引用图标：0 个</span><span>规则：3 条</span></div>
          </div>
        </div>
      `)}
      ${panel("图例预览与绑定图层", `
        <div class="legend-preview">
          <p><i class="bullet high"></i><b>高风险</b><span>#EF4444 / 22px</span></p>
          <p><i class="bullet mid"></i><b>中风险</b><span>#F59E0B / 16px</span></p>
          <p><i class="bullet low"></i><b>低风险</b><span>#2F8CFF / 10px</span></p>
        </div>
        <div class="bound-layers">${["drainage:waterlogging_point", "drainage:monitor_station", "demo:waterlogging_point"].map((t) => `<span>${t}</span>`).join("")}</div>
      `)}
    </div>`;
}

function renderIcons() {
  return `
    <div class="page-head"><h1>图标库</h1><p>管理用于 PointSymbolizer 的 SVG / PNG 图标资源，支持分类、预览和 ExternalGraphic 引用</p></div>
    <div class="icons-grid">
      ${panel("图标分类", `
        <div class="icon-categories">
          ${["通用状态图标|36", "排水设施图标|48", "管网设施图标|27", "风险预警图标|19", "城市治理图标|42", "交通设施图标|31", "应急事件图标|16", "自定义项目图标|23"].map((r, i) => {
            const [name, count] = r.split("|");
            return `<button class="${i === 1 ? "active" : ""}"><b>${name}</b><span>${count}</span></button>`;
          }).join("")}
        </div>
      `)}
      ${panel("图标资产 <a>上传图标</a>", `
        <div class="icon-gallery">
          ${["泵站|pump_station.svg|在线", "闸门|gate.svg|在线", "排口|outlet.svg|告警", "雨量站|rain_station.svg|在线", "水位站|water_level.svg|离线", "积水点|waterlogging.svg|告警", "检查井|manhole.svg|在线", "管线异常|pipe_warning.svg|告警", "抢险点|emergency.svg|在线", "视频点|camera.svg|在线", "传感器|sensor.svg|离线", "巡检点|inspection.svg|在线"].map((r, i) => {
            const [name, file, status] = r.split("|");
            const cls = status === "告警" ? "high" : status === "离线" ? "off" : "ok";
            return `<div><i class="asset-icon ${cls}">${name.slice(0, 1)}</i><b>${name}</b><span>${file}</span><em>${status}</em></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("图标详情", `
        <div class="icon-detail">
          <div class="asset-icon large">泵</div>
          <div class="kv">${["图标名称|pump_station.svg", "分类|排水设施图标", "尺寸|64 x 64", "颜色|科技蓝 / 状态绿", "引用路径|styles/icons/pump_station.svg", "命名规范|pump_*  ✓"].map(k => { const [a,b]=k.split("|"); return `<span>${a}</span><b>${b}</b>`}).join("")}</div>
        </div>
        <div class="icon-preview-row">
          <div class="preview-tile dark"><i class="asset-icon">泵</i><span>深色底图</span></div>
          <div class="preview-tile light"><i class="asset-icon">泵</i><span>浅色底图</span></div>
          <div class="preview-tile trans"><i class="asset-icon">泵</i><span>透明背景</span></div>
        </div>
        <label class="assist-label">ExternalGraphic 引用</label>
        <pre class="code-box">&lt;ExternalGraphic&gt;
  &lt;OnlineResource xlink:href="styles/icons/pump_station.svg" /&gt;
  &lt;Format&gt;image/svg+xml&lt;/Format&gt;
&lt;/ExternalGraphic&gt;</pre>
        <label class="assist-label">被引用样式（4）</label>
        <div class="ref-list">
          ${["pump_station_icon_status|drainage|默认样式", "pump_status_dark|drainage|备用样式", "facility_overview|urban_planning|默认样式", "city_facility_demo|demo|预览样式"].map(r => {
            const [name, ws, kind] = r.split("|");
            return `<div><b>${name}</b><span>${ws}</span><em>${kind}</em></div>`;
          }).join("")}
        </div>
      `)}
    </div>`;
}

function renderPublish() {
  return `
    <div class="page-head"><h1>发布记录</h1><p>记录所有样式发布行为，支持审计、对比和一键回滚</p></div>
    <div class="publish-grid">
      ${panel("发布历史 <a>导出审计日志</a>", `
        <table class="data-table"><thead><tr><th>时间</th><th>图层</th><th>操作</th><th>原样式</th><th>新样式</th><th>操作者</th><th>环境</th><th>状态</th></tr></thead><tbody>
          ${["2024-05-20 14:32|drainage:waterlogging_point|设为默认样式|waterlogging_default|waterlogging_point_ai_dark_v3|管理员|测试|成功", "2024-05-20 13:16|drainage:pipe_line|发布备用样式|pipe_default|pipe_blue_v2|张工|测试|成功", "2024-05-19 17:42|urban:risk_area|设为默认样式|risk_area_v1|risk_area_dark_screen|管理员|演示|成功", "2024-05-19 11:08|drainage:pump_station|上传样式|无|pump_station_icon_status|李工|测试|成功", "2024-05-18 18:20|prod:boundary_city|回滚样式|boundary_soft_v2|boundary_soft_v1|管理员|生产|成功", "2024-05-18 09:35|drainage:rain_station|设为默认样式|rain_default|rain_station_level|张工|测试|失败"].map((r, i) => `<tr class="${i === 0 ? "selected-row" : ""}">${r.split("|").map((c, ci) => `<td>${ci === 7 ? `<span class="${c === "失败" ? "red-text" : "green"}">${c}</span>` : c}</td>`).join("")}</tr>`).join("")}
        </tbody></table>
      `)}
      ${panel("版本详情 <span>WMS 预览</span>", `
        <div class="version-detail">
          <div class="kv">${["操作时间|2024-05-20 14:32:47", "GeoServer|https://gis-test.example.com/geoserver", "Workspace|drainage", "Layer|waterlogging_point", "操作人|管理员", "发布方式|设为默认样式", "原样式|waterlogging_default", "新样式|waterlogging_point_ai_dark_v3"].map(k => { const [a,b]=k.split("|"); return `<span>${a}</span><b>${b}</b>`}).join("")}</div>
          <div class="wms-preview">
            <div class="wms-tile">${mapPreview("dense")}</div>
            <p>WMS GetMap · drainage:waterlogging_point · STYLE=waterlogging_point_ai_dark_v3</p>
          </div>
        </div>
        <div class="rollback-tip"><b>⚠ 生产环境回滚二次确认</b><p>当前操作将把图层 drainage:waterlogging_point 的默认样式从 waterlogging_point_ai_dark_v3 回滚为 waterlogging_default。是否继续？</p><div class="button-row"><button>取消</button><button class="primary">确认回滚</button></div></div>
        <div class="button-row"><button>查看 WMS 预览</button><button>下载 SLD</button><button>对比 Diff</button></div>
      `)}
      ${panel("SLD Diff 摘要", `
        <div class="diff-box">
          <p><del>- 点符号大小：12px</del></p>
          <p><ins>+ 高风险点符号大小：22px</ins></p>
          <p><ins>+ 新增 risk_level = '高' 过滤规则</ins></p>
          <p><ins>+ 新增名称标注 haloWidth = 2</ins></p>
        </div>
      `)}
      ${panel("发布日志", `
        <div class="timeline audit-timeline">
          ${["开始上传样式文件", "SLD XML 校验通过", "样式 waterlogging_point_ai_dark_v3 创建成功", "绑定默认样式完成", "发布记录写入成功"].map((t, i) => `<div><i class="ok"></i><span>14:32:${40 + i}</span><b>${t}</b><p>操作节点已完成</p><em>REST</em></div>`).join("")}
        </div>
      `)}
    </div>`;
}

function renderCache() {
  return `
    <div class="page-head"><h1>缓存管理</h1><p>统一处理 GeoWebCache 样式缓存，支持按图层、样式、GridSet、BBox 清理和重切</p></div>
    <div class="cache-grid">
      ${panel("图层缓存列表", `
        <div class="search">⌕ 搜索图层、GridSet、缓存状态</div>
        <div class="cache-list">
          ${["waterlogging_point|EPSG:3857|0-18|正常|12.4GB", "waterlogging_line|EPSG:3857|0-18|待清理|8.7GB", "waterlogging_area|EPSG:4326|0-16|正常|6.1GB", "pump_station|EPSG:3857|0-18|重切中|2.8GB", "boundary_city|EPSG:3857|0-12|正常|4.2GB"].map((r, i) => {
            const [name, grid, zoom, status, size] = r.split("|");
            return `<div class="${i === 1 ? "active" : ""}"><b>${name}</b><span>${grid}</span><em>Zoom ${zoom}</em><strong>${status}</strong><small>${size}</small></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("缓存操作", `
        <div class="form-grid cache-form">
          ${["目标图层|drainage:waterlogging_line", "样式名称|pipe_blue_v2", "GridSet|EPSG:3857", "Zoom 范围|8 - 16", "BBox|当前地图视图", "执行策略|清理并重切指定范围"].map((r) => {
            const [label, value] = r.split("|");
            return `<label><span>${label}</span><b>${value}</b></label>`;
          }).join("")}
        </div>
        <div class="button-row"><button>仅清理缓存</button><button>重切缓存</button><button class="primary">提交任务</button></div>
      `)}
      ${panel("任务进度", `
        <div class="task-cards">
          ${["pump_station 重切缓存|68|运行中", "waterlogging_line 清理缓存|100|完成", "risk_area 清理缓存|42|运行中", "boundary_city 重切缓存|100|完成"].map((r) => {
            const [name, value, status] = r.split("|");
            return `<div><b>${name}</b><span>${status}</span><p class="progress"><i style="width:${value}%"></i></p><em>${value}%</em></div>`;
          }).join("")}
        </div>
      `)}
      ${panel("缓存策略建议", `
        <div class="strategy-cards">
          ${[["不清理缓存", "适合未使用 WMTS 的图层", "low"], ["只清理当前图层缓存", "适合小范围样式修改", "mid"], ["清理并重切指定范围", "适合正式发布", "high"]].map(([t, d, lv], i) => `<div class="${i === 2 ? "active" : ""}"><i class="bullet ${lv}"></i><b>${t}</b><p>${d}</p></div>`).join("")}
        </div>
      `)}
      ${panel("任务日志 <a>清空</a>", `
        <div class="task-log">
          ${["14:32:47|INFO|开始重切 pump_station 缓存 GridSet=EPSG:3857 Zoom=8-16", "14:32:48|INFO|创建 seed 任务 ID=seed-2024-05-20-0067", "14:32:52|INFO|区块 14/206 完成", "14:33:10|WARN|区块 38 渲染超时，已自动重试", "14:33:25|INFO|区块 76/206 完成", "14:33:48|ERROR|区块 142 失败：上游 WMS 503 Service Unavailable", "14:34:02|INFO|失败区块加入重试队列", "14:34:21|INFO|区块 168/206 完成"].map(r => {
            const [t, lv, msg] = r.split("|");
            return `<p class="log-line ${lv.toLowerCase()}"><span>${t}</span><em>${lv}</em><b>${msg}</b></p>`;
          }).join("")}
        </div>
      `)}
    </div>`;
}

function renderSettings() {
  return `
    <div class="page-head"><h1>系统设置</h1><p>配置 AI 模型、代理、安全策略、主题与运行日志</p></div>
    <div class="settings-grid">
      ${panel("AI 模型配置", `
        <div class="form-grid">
          ${["模型供应商|OpenAI Compatible", "模型名称|gpt-4.1", "API 地址|https://api.example.com/v1", "API Key|sk-••••••••••••••••", "输出格式|StyleModel JSON", "温度参数|0.2"].map((r) => { const [a,b]=r.split("|"); return `<label><span>${a}</span><b>${b}</b></label>`}).join("")}
        </div>
        <div class="button-row"><button>测试模型</button><button class="primary">保存模型配置</button></div>
      `)}
      ${panel("发布安全策略", `
        <div class="switch-list">
          ${["生产环境二次确认|开启", "默认创建新版本样式|开启", "禁止直接覆盖原样式|开启", "发布前强制 WMS 预览|开启", "字段引用强校验|开启", "自动清理缓存|关闭"].map((r) => { const [a,b]=r.split("|"); return `<p><span>${a}</span><b class="${b === "开启" ? "green" : ""}">${b}</b></p>`}).join("")}
        </div>
      `)}
      ${panel("界面与代理", `
        <div class="form-grid">
          ${["主题模式|深色 GIS 工具台", "地图底图|深色夜景", "语言|简体中文", "HTTP 代理|http://127.0.0.1:7890", "日志级别|Info", "自动刷新|5 秒"].map((r) => { const [a,b]=r.split("|"); return `<label><span>${a}</span><b>${b}</b></label>`}).join("")}
        </div>
      `)}
      ${panel("角色与权限 <a>+ 新建角色</a>", `
        <table class="data-table role-table"><thead><tr><th>角色</th><th>查看图层/样式</th><th>生成样式</th><th>发布测试</th><th>发布生产</th><th>回滚</th><th>成员</th></tr></thead><tbody>
          ${[["查看者", "✓", "—", "—", "—", "—", "12"], ["制图员", "✓", "✓", "—", "—", "—", "8"], ["发布员", "✓", "✓", "✓", "—", "—", "4"], ["管理员", "✓", "✓", "✓", "✓", "✓", "2"]].map((r, i) => `<tr class="${i === 3 ? "selected-row" : ""}"><td><b>${r[0]}</b></td>${r.slice(1).map(c => `<td class="${c === "✓" ? "green" : ""}">${c}</td>`).join("")}</tr>`).join("")}
        </tbody></table>
      `)}
      ${panel("业务场景模板 <a>+ 新建模板</a>", `
        <div class="scene-grid">
          ${[["智慧排水积水点", "Point", "按风险等级分级，高风险红色突出，低风险弱化", "18"], ["排水管网", "Line", "按管径线宽，主干高亮，异常管线红色虚线", "12"], ["泵站/闸门/排口", "Point", "不同设施使用 SVG 图标，按在线状态着色", "9"], ["行政区/汇水区/风险区", "Polygon", "按风险等级分级设色，深色底图加强边界亮度", "14"]].map(([t, g, d, n]) => `<div><b>${t}<em class="type ${g.toLowerCase()}">${g}</em></b><p>${d}</p><span>关联样式 ${n} 个 · <a>预览</a> <a>编辑</a></span></div>`).join("")}
        </div>
      `)}
      ${panel("运行日志", `
        <div class="settings-log">
          ${["14:32:47 系统配置已加载", "14:32:45 AI 模型连通性检查通过", "14:31:20 GeoServer 测试环境连接成功", "14:30:16 发布安全策略已同步", "14:29:02 本地加密存储初始化完成"].map((t) => `<p>${t}</p>`).join("")}
        </div>
      `)}
    </div>`;
}

function renderPage() {
  const content = document.querySelector("#content");
  if (currentPage === "studio") content.innerHTML = renderStudio();
  else if (currentPage === "dashboard") content.innerHTML = renderDashboard();
  else if (currentPage === "layers") content.innerHTML = renderLayers();
  else if (currentPage === "connections") content.innerHTML = renderConnections();
  else if (currentPage === "styles") content.innerHTML = renderStyles();
  else if (currentPage === "icons") content.innerHTML = renderIcons();
  else if (currentPage === "publish") content.innerHTML = renderPublish();
  else if (currentPage === "cache") content.innerHTML = renderCache();
  else if (currentPage === "settings") content.innerHTML = renderSettings();
}

renderNav();
renderPage();

window.addEventListener("hashchange", () => {
  currentPage = pageFromHash();
  renderNav();
  renderPage();
});
