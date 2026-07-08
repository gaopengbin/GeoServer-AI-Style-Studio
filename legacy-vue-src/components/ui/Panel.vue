<script setup lang="ts">
import { NCard } from "naive-ui";
defineProps<{ title?: string; extra?: string; cls?: string }>();
</script>

<template>
  <NCard
    :class="['panel', cls]"
    :bordered="true"
    size="small"
    content-style="padding:0;"
    :segmented="{ content: false, footer: false, action: false }"
  >
    <template v-if="title || extra || $slots.title || $slots.extra" #header>
      <slot name="title">
        <span class="panel-title-text">{{ title }}</span>
      </slot>
    </template>
    <template v-if="extra || $slots.extra" #header-extra>
      <slot name="extra">
        <span v-if="extra" class="panel-extra-text" v-html="extra" />
      </slot>
    </template>
    <slot />
  </NCard>
</template>

<style lang="scss" scoped>
.panel {
  border-color: var(--ui-panel-border) !important;
  border-radius: 14px !important;
  background: var(--ui-panel-bg) !important;
  box-shadow: var(--ui-panel-shadow);
  overflow: hidden;
}
.panel :deep(.n-card-header) {
  min-height: 46px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line-soft);
  background: var(--ui-panel-head-grad);
}
.panel :deep(.n-card-header__main) {
  font-size: 14px;
  font-weight: 600;
}
.panel-title-text {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: .2px;
}
.panel-extra-text {
  color: var(--muted);
  font-size: 12px;
}
.panel-extra-text :deep(a) {
  color: var(--blue-2);
  text-decoration: none;
}
</style>
