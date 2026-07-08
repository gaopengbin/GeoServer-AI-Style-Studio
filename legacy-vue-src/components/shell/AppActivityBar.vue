<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";

import { navItems, type NavItem } from "@/router";
import { useAppContext } from "@/stores/appContext";
import NavIcon from "./NavIcon.vue";

const route = useRoute();
const ctx = useAppContext();

const byKey = Object.fromEntries(navItems.map((it) => [it.key, it])) as Record<NavItem["key"], NavItem>;

// 顶部主图标轨（设置固定在底部）
const railItems = computed<NavItem[]>(() => [
  byKey.dashboard,
  byKey.connections,
  byKey.layers,
  byKey.styles,
  byKey.icons,
  byKey.studio,
  byKey.publish,
  byKey.cache,
]);

const settingsItem = byKey.settings;
const activePath = computed(() => route.path);
</script>

<template>
  <nav class="activitybar" aria-label="活动栏">
    <div class="ab-top">
      <RouterLink
        v-for="item in railItems"
        :key="item.path"
        :to="item.path"
        class="ab-item"
        :class="{ active: activePath === item.path }"
        :title="item.label"
        :aria-label="item.label"
      >
        <NavIcon :name="item.icon" />
      </RouterLink>
    </div>
    <div class="ab-bottom">
      <button
        class="ab-item"
        type="button"
        :title="ctx.isLight ? '切换深色' : '切换浅色'"
        :aria-label="ctx.isLight ? '切换深色' : '切换浅色'"
        @click="ctx.toggleTheme()"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" />
        </svg>
      </button>
      <RouterLink
        :to="settingsItem.path"
        class="ab-item"
        :class="{ active: activePath === settingsItem.path }"
        :title="settingsItem.label"
        :aria-label="settingsItem.label"
      >
        <NavIcon :name="settingsItem.icon" />
      </RouterLink>
    </div>
  </nav>
</template>

<style lang="scss" scoped>
.activitybar {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
  padding: 8px 0;
}
.ab-top,
.ab-bottom {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.ab-item {
  position: relative;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  text-decoration: none;
  transition: background .14s ease, color .14s ease;
}
.ab-item :deep(.nav-icon) {
  width: 20px;
  height: 20px;
}
.ab-item:hover {
  background: var(--hover);
  color: var(--title);
}
.ab-item.active {
  background: var(--active);
  color: var(--blue-2, var(--blue));
}
.ab-item.active::before {
  content: "";
  position: absolute;
  left: -8px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  border-radius: 0 3px 3px 0;
  background: var(--blue);
}
</style>
