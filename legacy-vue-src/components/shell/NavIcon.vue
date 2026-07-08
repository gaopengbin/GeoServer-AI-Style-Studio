<script setup lang="ts">
const props = defineProps<{ name: string }>();

// 旧的语义名 → 图标库精灵中的 symbol id
const symbolMap: Record<string, string> = {
  grid: "nav-dashboard",
  link: "nav-connection",
  layers: "nav-layers",
  ai: "nav-ai-style",
  brush: "nav-styles",
  image: "nav-icons",
  upload: "nav-publish",
  database: "nav-cache",
  gear: "nav-settings",
};

function symbolId(name: string): string {
  return symbolMap[name] ?? (name.startsWith("nav-") ? name : "nav-dashboard");
}
</script>

<template>
  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <use :href="`#${symbolId(props.name)}`" />
  </svg>
</template>

<style lang="scss" scoped>
.nav-icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}
</style>
