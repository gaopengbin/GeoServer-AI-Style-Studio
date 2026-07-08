<script setup lang="ts">
type Tone = "blue" | "green" | "purple" | "orange" | "red" | "muted";

interface KpiItem {
  title: string;
  value: string;
  unit: string;
  delta: string;
  trend: string;
  tone: Tone;
  points: string;
}

interface WorkspaceItem {
  name: string;
  members: number;
  phase: string;
  progress: number;
  updated: string;
  tone: Tone;
}

interface AgentRow {
  name: string;
  runtime: string;
  path: string;
  status: "运行中" | "空闲";
  activeAt: string;
  role: string;
}

const kpis: KpiItem[] = [
  { title: "已注册项目 Agent", value: "18", unit: "个", delta: "+2", trend: "12.5%", tone: "blue", points: "0,30 34,20 68,23 102,10 136,14 170,6 204,11" },
  { title: "活跃协作工作区", value: "6", unit: "个", delta: "+1", trend: "20.0%", tone: "green", points: "0,28 34,27 68,19 102,21 136,12 170,14 204,5" },
  { title: "今日执行任务", value: "42", unit: "个", delta: "+8", trend: "23.5%", tone: "purple", points: "0,31 34,18 68,20 102,13 136,16 170,8 204,4" },
  { title: "待处理问题", value: "7", unit: "个", delta: "-3", trend: "-30.0%", tone: "orange", points: "0,7 34,10 68,15 102,13 136,21 170,25 204,29" },
];

const quickStarts = [
  { title: "添加项目 Agent", desc: "连接现有项目的 Coding Agent，纳入平台统一管理。", icon: "+" },
  { title: "接管已有会话", desc: "接管任意 Agent 的运行会话，继续或协同完成任务。", icon: "↗" },
  { title: "创建协作工作区", desc: "创建跨项目协作空间，规划任务与分工。", icon: "◎" },
];

const workspaces: WorkspaceItem[] = [
  { name: "用户管理模块联调", members: 5, phase: "联调验证", progress: 68, updated: "10 分钟前", tone: "green" },
  { name: "地图服务对接", members: 4, phase: "协议联调", progress: 45, updated: "1 小时前", tone: "blue" },
  { name: "插件接入主系统", members: 3, phase: "开发中", progress: 32, updated: "2 小时前", tone: "purple" },
];

const agents: AgentRow[] = [
  { name: "web-admin-agent", runtime: "Claude Code", path: "/projects/web-admin", status: "运行中", activeAt: "2 分钟前", role: "前端开发" },
  { name: "api-server-agent", runtime: "Codex", path: "/projects/api-server", status: "运行中", activeAt: "1 分钟前", role: "后端开发" },
  { name: "geo-service-agent", runtime: "Claude Code", path: "/projects/geo-service", status: "空闲", activeAt: "15 分钟前", role: "地图服务" },
  { name: "screen-app-agent", runtime: "Codex", path: "/projects/screen-app", status: "运行中", activeAt: "3 分钟前", role: "移动端开发" },
];

const events = [
  ["10:33", "api-server-agent 完成任务"],
  ["10:24", "web-admin-agent 提交代码"],
  ["10:15", "用户管理模块联调阶段更新"],
  ["10:02", "发现新问题 #321"],
  ["09:48", "geo-service-agent 加入工作区"],
];

const reports = [
  ["用户管理模块联调验收报告", "通过", "green"],
  ["地图服务对接联调报告", "通过", "green"],
  ["插件接入主系统联调报告", "待复核", "muted"],
] as const;

const queue = [
  ["同步 API 契约变更到 web-admin-agent", "高优先级", "进行中"],
  ["汇总用户管理模块联调日志", "自动报告", "排队中"],
  ["触发 geo-service-agent 地图瓦片回归测试", "MCP 调度", "待执行"],
];

const protocols = [
  ["API 协议", 86],
  ["MCP 工具", 72],
  ["联调用例", 64],
  ["报告归档", 91],
];
</script>

<template>
  <section class="agentbridge-page">
    <header class="ab-hero">
      <div>
        <div class="ab-eyebrow">AgentBridge</div>
        <h1>工作台总览</h1>
        <p>连接现有 Coding Agent，发起跨项目协作</p>
      </div>
      <div class="ab-actions">
        <button class="ab-button primary" type="button">新建协作工作区</button>
        <button class="ab-button" type="button">添加项目 Agent</button>
      </div>
    </header>

    <div class="ab-grid">
      <main class="ab-main">
        <section class="kpi-grid" aria-label="AgentBridge KPI">
          <article v-for="item in kpis" :key="item.title" class="ab-card kpi-card" :class="`tone-${item.tone}`">
            <div class="card-title">
              <span>{{ item.title }}</span>
              <i>{{ item.value.slice(0, 1) }}</i>
            </div>
            <div class="metric">
              <strong>{{ item.value }}</strong>
              <span>{{ item.unit }}</span>
            </div>
            <div class="delta" :class="{ down: item.delta.startsWith('-') }">
              较昨日 {{ item.delta }} · {{ item.trend }}
            </div>
            <svg class="spark" viewBox="0 0 204 34" aria-hidden="true">
              <polyline :points="item.points" />
            </svg>
          </article>
        </section>

        <section class="block">
          <div class="section-head">
            <h2>快速开始</h2>
            <span>将本地 CLI 会话纳入统一协作空间</span>
          </div>
          <div class="quick-grid">
            <article v-for="item in quickStarts" :key="item.title" class="ab-card quick-card">
              <b>{{ item.icon }}</b>
              <h3>{{ item.title }}</h3>
              <p>{{ item.desc }}</p>
            </article>
          </div>
        </section>

        <section class="block">
          <div class="section-head">
            <h2>最近工作区</h2>
            <span>按最新更新排序</span>
          </div>
          <div class="workspace-grid">
            <article v-for="item in workspaces" :key="item.name" class="ab-card workspace-card">
              <h3>{{ item.name }}</h3>
              <div class="badges">
                <span>成员 {{ item.members }} 人</span>
                <span :class="`tone-${item.tone}`">{{ item.phase }}</span>
              </div>
              <div class="progress">
                <i :style="{ width: `${item.progress}%` }"></i>
              </div>
              <footer>
                <span>完成进度 {{ item.progress }}% · {{ item.updated }}</span>
                <button type="button">进入工作区</button>
              </footer>
            </article>
          </div>
        </section>

        <section class="ab-card table-card">
          <div class="section-head">
            <h2>已注册项目 Agent</h2>
            <span>4 个正在展示</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Agent 名称</th>
                <th>运行时类型</th>
                <th>项目路径</th>
                <th>状态</th>
                <th>最近活跃</th>
                <th>角色</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="agent in agents" :key="agent.name">
                <td><strong>{{ agent.name }}</strong></td>
                <td>{{ agent.runtime }}</td>
                <td class="path">{{ agent.path }}</td>
                <td><span class="status" :class="{ idle: agent.status === '空闲' }">{{ agent.status }}</span></td>
                <td>{{ agent.activeAt }}</td>
                <td>{{ agent.role }}</td>
              </tr>
            </tbody>
          </table>

          <div class="ops-grid">
            <section class="mini-panel">
              <h3>主 Agent 协调队列</h3>
              <div v-for="item in queue" :key="item[0]" class="queue-row">
                <strong>{{ item[0] }}</strong>
                <span>{{ item[1] }}</span>
                <em>{{ item[2] }}</em>
              </div>
            </section>
            <section class="mini-panel">
              <h3>跨项目协议覆盖</h3>
              <div v-for="item in protocols" :key="item[0]" class="protocol-row">
                <span>{{ item[0] }}</span>
                <i><b :style="{ width: `${item[1]}%` }"></b></i>
                <strong>{{ item[1] }}%</strong>
              </div>
            </section>
          </div>
        </section>
      </main>

      <aside class="ab-rail">
        <section class="ab-card rail-card">
          <div class="section-head">
            <h2>最近事件</h2>
            <span>实时同步</span>
          </div>
          <div class="timeline">
            <div v-for="event in events" :key="event[0] + event[1]" class="event-row">
              <span class="event-time">{{ event[0] }}</span>
              <span>{{ event[1] }}</span>
            </div>
          </div>
        </section>

        <section class="ab-card rail-card">
          <div class="section-head">
            <h2>联调报告</h2>
            <span>3 份</span>
          </div>
          <div class="report-list">
            <div v-for="report in reports" :key="report[0]" class="report-row">
              <span>{{ report[0] }}</span>
              <b :class="`tone-${report[2]}`">{{ report[1] }}</b>
            </div>
          </div>
        </section>
      </aside>
    </div>

    <footer class="health-strip">
      <div><span>本地运行时</span><strong>正常</strong></div>
      <div><span>MCP / Bridge 服务</span><strong>正常 · 延迟 24ms · 连接 3</strong></div>
      <div><span>Claude Code CLI</span><strong>可用</strong></div>
      <div><span>Codex CLI</span><strong>可用</strong></div>
    </footer>
  </section>
</template>

<style scoped lang="scss">
.agentbridge-page {
  min-height: calc(100vh - var(--topbar-h) - var(--statusbar-h) - 40px);
  padding: 8px;
  color: #142033;
  background:
    radial-gradient(circle at 82% 0%, rgba(47, 128, 255, .13), transparent 30%),
    linear-gradient(135deg, #f8fbff 0%, #edf4fb 100%);
  border-radius: 12px;
}

.ab-hero,
.ab-grid,
.health-strip {
  max-width: 1880px;
  margin: 0 auto;
}

.ab-hero {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 4px 22px;

  h1 {
    margin: 2px 0 6px;
    color: #101b2c;
    font-size: 32px;
    line-height: 1.15;
  }

  p {
    margin: 0;
    color: #607086;
    font-size: 14px;
  }
}

.ab-eyebrow {
  color: #2f80ff;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: .08em;
  text-transform: uppercase;
}

.ab-actions {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.ab-button {
  height: 38px;
  padding: 0 16px;
  border: 1px solid #d8e2ef;
  border-radius: 10px;
  background: #fff;
  color: #25405f;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(31, 54, 85, .08);

  &.primary {
    border-color: transparent;
    background: linear-gradient(135deg, #2f80ff, #1c67dd);
    color: white;
  }
}

.ab-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
}

.ab-main {
  display: grid;
  gap: 18px;
}

.ab-card {
  border: 1px solid #e2e9f2;
  border-radius: 16px;
  background: rgba(255, 255, 255, .95);
  box-shadow: 0 18px 45px rgba(23, 45, 80, .08);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.kpi-card {
  min-height: 142px;
  padding: 18px;
}

.card-title,
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.card-title {
  color: #65758b;
  font-size: 13px;
  font-weight: 800;

  i {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 11px;
    background: #2f80ff;
    color: white;
    font-style: normal;
  }
}

.tone-green .card-title i,
.tone-green {
  --tone: #23c7aa;
}

.tone-purple .card-title i,
.tone-purple {
  --tone: #7b61ff;
}

.tone-orange .card-title i,
.tone-orange {
  --tone: #ff9d42;
}

.tone-blue {
  --tone: #2f80ff;
}

.tone-muted {
  --tone: #8a98aa;
}

.card-title i,
.quick-card b {
  background: var(--tone, #2f80ff);
}

.metric {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-top: 12px;

  strong {
    color: #101b2c;
    font-size: 31px;
    line-height: 1;
  }

  span {
    color: #65758b;
  }
}

.delta {
  margin-top: 8px;
  color: #12a57d;
  font-size: 12px;
  font-weight: 900;

  &.down {
    color: #e36b65;
  }
}

.spark {
  width: 100%;
  height: 30px;
  margin-top: 8px;

  polyline {
    fill: none;
    stroke: var(--tone, #2f80ff);
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.block {
  min-width: 0;
}

.section-head {
  margin-bottom: 12px;

  h2 {
    margin: 0;
    color: #18253a;
    font-size: 20px;
  }

  span {
    color: #7a899b;
    font-size: 12px;
  }
}

.quick-grid,
.workspace-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.quick-card {
  min-height: 138px;
  padding: 18px;

  b {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 12px;
    color: white;
  }

  h3,
  p {
    margin: 12px 0 0;
  }

  h3 {
    color: #142033;
    font-size: 17px;
  }

  p {
    color: #64758b;
    font-size: 13px;
    line-height: 1.55;
  }
}

.workspace-card {
  padding: 18px;

  h3 {
    margin: 0;
    color: #142033;
    font-size: 17px;
  }

  footer {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    color: #7b899a;
    font-size: 12px;
  }

  button {
    border: 0;
    border-radius: 9px;
    background: #eef5ff;
    color: #2566d9;
    font-weight: 800;
    cursor: pointer;
  }
}

.badges {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 13px 0;

  span {
    border-radius: 999px;
    padding: 5px 9px;
    background: #eff5fb;
    color: #53667d;
    font-size: 12px;
    font-weight: 800;

    &[class^="tone-"] {
      background: color-mix(in srgb, var(--tone) 15%, white);
      color: var(--tone);
    }
  }
}

.progress,
.protocol-row i {
  height: 9px;
  border-radius: 999px;
  background: #edf2f7;
  overflow: hidden;
}

.progress {
  margin: 16px 0 12px;

  i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #2f80ff, #23d3b5);
  }
}

.table-card {
  padding: 18px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

th {
  height: 38px;
  border-bottom: 1px solid #e6edf5;
  color: #6c7b8f;
  text-align: left;
}

td {
  height: 48px;
  border-bottom: 1px solid #edf2f7;
  color: #20314a;
}

.path {
  color: #6c7b8f;
  font-family: Consolas, monospace;
}

.status {
  display: inline-flex;
  border-radius: 999px;
  padding: 5px 9px;
  background: #dcfbef;
  color: #07956d;
  font-size: 12px;
  font-weight: 900;

  &.idle {
    background: #f3f6fa;
    color: #69798c;
  }
}

.ops-grid {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 16px;
  margin-top: 18px;
}

.mini-panel {
  border: 1px solid #e5edf6;
  border-radius: 14px;
  padding: 16px;
  background: linear-gradient(180deg, #fbfdff, #f8fbff);

  h3 {
    margin: 0 0 12px;
    color: #17243a;
    font-size: 16px;
  }
}

.queue-row {
  display: grid;
  grid-template-columns: 1fr 86px 74px;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid #e8eff7;
  border-radius: 12px;
  background: #fff;
  color: #6b7b8f;
  font-size: 12px;

  + .queue-row {
    margin-top: 10px;
  }

  strong {
    color: #23344d;
  }

  em {
    justify-self: end;
    color: #089b75;
    font-style: normal;
    font-weight: 800;
  }
}

.protocol-row {
  display: grid;
  grid-template-columns: 86px 1fr 44px;
  gap: 10px;
  align-items: center;
  color: #33445d;
  font-size: 13px;

  + .protocol-row {
    margin-top: 12px;
  }

  i b {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #2f80ff, #23d3b5);
  }
}

.ab-rail {
  display: grid;
  align-content: start;
  gap: 16px;
}

.rail-card {
  padding: 18px;
}

.timeline {
  display: grid;
  gap: 10px;
}

.event-row {
  display: grid;
  grid-template-columns: 48px 1fr;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid #e8eff7;
  border-radius: 12px;
  background: #fbfdff;
  color: #2a3a52;
  font-size: 13px;

  .event-time {
    color: #2d74e4;
    font-weight: 900;
  }
}

.report-list {
  display: grid;
  gap: 10px;
}

.report-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  padding: 12px;
  border: 1px solid #e5edf6;
  border-radius: 12px;
  background: #fbfdff;
  color: #26364c;
  font-size: 13px;
  font-weight: 800;

  b {
    color: var(--tone);
  }
}

.health-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  margin-top: 20px;
  overflow: hidden;
  border: 1px solid #e1e9f4;
  border-radius: 16px;
  background: rgba(255, 255, 255, .94);
  box-shadow: 0 18px 45px rgba(23, 45, 80, .08);

  div {
    padding: 16px 20px;
    background: linear-gradient(180deg, #fff, #fbfdff);
  }

  span {
    display: block;
    margin-bottom: 8px;
    color: #6d7d91;
    font-size: 12px;
  }

  strong {
    color: #17243a;
    font-size: 15px;
  }
}

@media (max-width: 1300px) {
  .ab-grid {
    grid-template-columns: 1fr;
  }

  .ab-rail {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 980px) {
  .kpi-grid,
  .quick-grid,
  .workspace-grid,
  .ops-grid,
  .health-strip,
  .ab-rail {
    grid-template-columns: 1fr;
  }

  .ab-hero {
    flex-direction: column;
  }
}
</style>
