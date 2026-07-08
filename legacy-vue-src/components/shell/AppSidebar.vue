<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";

import { navItems, type NavItem } from "@/router";
import NavIcon from "./NavIcon.vue";

defineProps<{ collapsed?: boolean }>();
const emit = defineEmits<{ (e: "toggle"): void }>();

const route = useRoute();

const navByKey = Object.fromEntries(navItems.map((it) => [it.key, it])) as Record<NavItem["key"], NavItem>;

const navGroups = [
  { title: "总览", items: [navByKey.dashboard, navByKey.agentbridge] },
  { title: "连接", items: [navByKey.connections] },
  { title: "数据", items: [navByKey.layers, navByKey.styles, navByKey.icons] },
  { title: "发布", items: [navByKey.publish, navByKey.cache] },
  { title: "智能", items: [navByKey.studio] },
  { title: "系统", items: [navByKey.settings] },
];

const selectedKey = computed(() => route.path);
</script>

<template>
  <nav class="app-nav" aria-label="主导航">
    <header class="nav-head">
      <button
        class="nav-collapse"
        type="button"
        :title="collapsed ? '展开侧栏' : '折叠侧栏'"
        :aria-label="collapsed ? '展开侧栏' : '折叠侧栏'"
        @click="emit('toggle')"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </header>
    <section v-for="group in navGroups" :key="group.title" class="nav-group">
      <p class="nav-group-title">{{ group.title }}</p>
      <RouterLink
        v-for="item in group.items"
        :key="item.path"
        :to="item.path"
        class="nav-item"
        :class="{ active: selectedKey === item.path }"
        :title="collapsed ? item.label : undefined"
      >
        <NavIcon :name="item.icon" />
        <span class="nav-label">{{ item.label }}</span>
      </RouterLink>
    </section>
  </nav>
</template>

<style lang="scss" scoped>
.app-nav {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  padding: 0 8px 18px;
  background: transparent;
}
.nav-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: 34px;
  margin: 0 -8px 6px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line-soft);
}
.nav-collapse {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background .14s ease, color .14s ease;
}
.nav-collapse svg {
  width: 15px;
  height: 15px;
}
.nav-collapse:hover {
  background: var(--hover);
  color: var(--title);
}
.nav-group + .nav-group {
  margin-top: 12px;
}
.nav-group-title {
  margin: 0 0 4px 8px;
  color: var(--muted-2, #6E7681);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .07em;
  text-transform: uppercase;
}
.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  height: 32px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--text);
  text-decoration: none;
  transition: background .14s ease, color .14s ease;
}
.nav-item :deep(.nav-icon) {
  width: var(--nav-ico, 16px);
  height: var(--nav-ico, 16px);
  color: var(--muted);
}
.nav-item:hover {
  background: var(--hover);
  color: var(--title);
}
.nav-item:hover :deep(.nav-icon) {
  color: var(--text);
}
.nav-item.active {
  background: var(--active);
  color: var(--title);
}
.nav-item.active :deep(.nav-icon) {
  color: var(--blue-2, var(--blue));
}
.nav-item.active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 2px;
  height: 16px;
  border-radius: 0 2px 2px 0;
  background: var(--blue);
}
.nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 550;
}
</style>
