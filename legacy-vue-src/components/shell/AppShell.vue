<script setup lang="ts">
import { darkTheme, NConfigProvider, NScrollbar } from "naive-ui";
import { naiveDarkOverrides } from "@/plugins/naive";
import { useAppContext } from "@/stores/appContext";
import AppTitlebar from "./AppTitlebar.vue";
import AppSidebar from "./AppSidebar.vue";
import AppTopbar from "./AppTopbar.vue";
import AppStatusbar from "./AppStatusbar.vue";
import IconSprite from "./IconSprite.vue";

const ctx = useAppContext();

function toggleSidebar() {
  ctx.toggleSidebar();
}
</script>

<template>
  <div class="app-shell" :class="{ 'shell-sidebar-collapsed': ctx.sidebarCollapsed }">
    <IconSprite />
    <header class="shell-titlebar"><AppTitlebar /></header>

    <div class="shell-body">
      <aside class="shell-sider">
        <div class="sider-body">
          <NConfigProvider :theme="darkTheme" :theme-overrides="naiveDarkOverrides">
            <AppSidebar :collapsed="ctx.sidebarCollapsed" @toggle="toggleSidebar" />
          </NConfigProvider>
        </div>
      </aside>

      <div class="shell-content">
        <header class="shell-topbar"><AppTopbar /></header>
        <main class="shell-main">
          <NScrollbar>
            <div class="shell-main-inner"><RouterView /></div>
          </NScrollbar>
        </main>
      </div>
    </div>

    <footer class="shell-statusbar"><AppStatusbar /></footer>
  </div>
</template>

<style lang="scss" scoped>
.app-shell {
  height: 100vh;
  width: 100vw;
  display: flex;
  flex-direction: column;
  background: var(--bg);
  color: var(--text);
  overflow: hidden;
}

.shell-titlebar {
  flex: 0 0 var(--titlebar-h);
  min-width: 0;
  background: var(--sider-bg);
  border-bottom: 1px solid var(--line-soft);
}

.shell-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: stretch;
}

.shell-sider {
  flex-grow: 0;
  flex-shrink: 0;
  flex-basis: var(--sidebar-w);
  width: var(--sidebar-w);
  max-width: var(--sidebar-w);
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--sider-bg);
  border-right: 1px solid var(--line-soft);
  overflow: hidden;
  min-width: 0;
  transition: width .18s ease, flex-basis .18s ease;
}
.shell-sidebar-collapsed .shell-sider {
  flex-basis: var(--sidebar-w-collapsed);
  width: var(--sidebar-w-collapsed);
  max-width: var(--sidebar-w-collapsed);
  border-right-color: var(--line-soft);
}

.sider-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  padding-top: 8px;
}
.sider-body::-webkit-scrollbar { width: 6px; }
.sider-body::-webkit-scrollbar-thumb { background: var(--scroll-thumb); border-radius: 3px; }

.shell-content {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.shell-topbar {
  flex: 0 0 auto;
  min-width: 0;
  min-height: var(--topbar-h);
  border-bottom: 1px solid var(--line-soft);
  background: var(--bar-glass);
  display: flex;
  align-items: stretch;
  position: relative;
  z-index: 5;
}

.shell-main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  position: relative;
}
.shell-main :deep(.n-scrollbar-content) {
  width: 100%;
  box-sizing: border-box;
}
.shell-main-inner {
  padding: calc(var(--content-pad) - 4px) var(--content-pad) var(--content-pad);
}

.shell-statusbar {
  flex: 0 0 var(--statusbar-h);
  min-width: 0;
  border-top: 1px solid var(--line-soft);
  background: var(--bar-glass);
  display: flex;
  align-items: stretch;
}
</style>
