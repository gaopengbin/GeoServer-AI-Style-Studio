import { createRouter, createWebHashHistory, type RouteRecordRaw } from "vue-router";

export type NavKey =
  | "dashboard"
  | "agentbridge"
  | "connections"
  | "layers"
  | "studio"
  | "styles"
  | "icons"
  | "publish"
  | "cache"
  | "settings";

export interface NavItem {
  key: NavKey;
  label: string;
  icon: string;
  path: string;
}

export const navItems: NavItem[] = [
  { key: "dashboard", label: "首页总览", icon: "grid", path: "/dashboard" },
  { key: "agentbridge", label: "AgentBridge", icon: "ai", path: "/agentbridge" },
  { key: "connections", label: "GeoServer 连接", icon: "link", path: "/connections" },
  { key: "layers", label: "图层管理", icon: "layers", path: "/layers" },
  { key: "studio", label: "AI 智能配图", icon: "ai", path: "/studio" },
  { key: "styles", label: "样式库", icon: "brush", path: "/styles" },
  { key: "icons", label: "图标库", icon: "image", path: "/icons" },
  { key: "publish", label: "发布记录", icon: "upload", path: "/publish" },
  { key: "cache", label: "缓存管理", icon: "database", path: "/cache" },
  { key: "settings", label: "系统设置", icon: "gear", path: "/settings" },
];

const routes: RouteRecordRaw[] = [
  { path: "/", redirect: "/dashboard" },
  { path: "/dashboard", name: "dashboard", component: () => import("@/views/DashboardView.vue") },
  { path: "/agentbridge", name: "agentbridge", component: () => import("@/views/AgentBridgeView.vue") },
  { path: "/connections", name: "connections", component: () => import("@/views/ConnectionsView.vue") },
  { path: "/layers", name: "layers", component: () => import("@/views/LayersView.vue") },
  { path: "/studio", name: "studio", component: () => import("@/views/StudioView.vue") },
  { path: "/styles", name: "styles", component: () => import("@/views/StylesView.vue") },
  { path: "/icons", name: "icons", component: () => import("@/views/IconsView.vue") },
  { path: "/publish", name: "publish", component: () => import("@/views/PublishView.vue") },
  { path: "/cache", name: "cache", component: () => import("@/views/CacheView.vue") },
  { path: "/settings", name: "settings", component: () => import("@/views/SettingsView.vue") },
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
});
