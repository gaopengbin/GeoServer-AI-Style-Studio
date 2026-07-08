<script setup lang="ts">
defineProps<{ title: string; desc?: string }>();
</script>

<template>
  <div class="page-head">
    <div class="page-head-text">
      <h1>{{ title }}</h1>
      <p v-if="desc">{{ desc }}</p>
    </div>
    <div class="extra"><slot name="extra" /></div>
  </div>
</template>

<style scoped lang="scss">
.page-head {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  padding: 2px 0 16px;
  flex-wrap: wrap;
}
.page-head-text {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.page-head .extra {
  margin-left: auto;
}
.page-head h1 {
  margin: 0;
  color: var(--title);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.18;
  letter-spacing: .1px;
}
.page-head p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}
@media (max-width: 720px) {
  .page-head h1 { font-size: 18px; }
}
</style>
