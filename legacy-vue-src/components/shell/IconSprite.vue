<script setup lang="ts">
// 内联图标库精灵（来自 design/icons/geoai-icon-sprite.svg）。
// 在应用根部挂载一次，其它组件通过 <use href="#symbol-id"> 引用。
</script>

<template>
  <svg class="icon-sprite" aria-hidden="true" focusable="false">
    <symbol id="nav-dashboard" viewBox="0 0 24 24">
      <rect class="gi-line" x="3.5" y="4" width="7" height="7" rx="1.4" />
      <rect class="gi-line" x="13.5" y="4" width="7" height="5" rx="1.4" />
      <rect class="gi-line" x="13.5" y="12" width="7" height="8" rx="1.4" />
      <rect class="gi-line" x="3.5" y="14" width="7" height="6" rx="1.4" />
    </symbol>

    <symbol id="nav-connection" viewBox="0 0 24 24">
      <path class="gi-line" d="M8 7.5h8M8 16.5h8" />
      <circle class="gi-line" cx="5" cy="7.5" r="2" />
      <circle class="gi-line" cx="19" cy="7.5" r="2" />
      <circle class="gi-line" cx="5" cy="16.5" r="2" />
      <circle class="gi-line" cx="19" cy="16.5" r="2" />
      <path class="gi-line" d="M7 9l10 6" />
    </symbol>

    <symbol id="nav-layers" viewBox="0 0 24 24">
      <path class="gi-line" d="M12 3.5l8.5 4.4L12 12.3 3.5 7.9 12 3.5z" />
      <path class="gi-line" d="M5.6 11l6.4 3.3 6.4-3.3" />
      <path class="gi-line" d="M5.6 15l6.4 3.3 6.4-3.3" />
    </symbol>

    <symbol id="nav-ai-style" viewBox="0 0 24 24">
      <path class="gi-line" d="M8.8 4.5h6.4l3.3 3.3v8.4l-3.3 3.3H8.8l-3.3-3.3V7.8l3.3-3.3z" />
      <path class="gi-line" d="M9 12h6M12 9v6" />
      <path class="gi-line" d="M18.5 4.5l1.3-2.2M21.7 7.8l-2.2 1.3M5.5 19.5l-1.3 2.2M2.3 16.2l2.2-1.3" />
    </symbol>

    <symbol id="nav-styles" viewBox="0 0 24 24">
      <path class="gi-line" d="M5 4h10.5L19 7.5V20H5V4z" />
      <path class="gi-line" d="M15.5 4v4H19" />
      <path class="gi-line" d="M8 12h8M8 15h8M8 18h4" />
    </symbol>

    <symbol id="nav-icons" viewBox="0 0 24 24">
      <rect class="gi-line" x="4" y="4" width="6" height="6" rx="1.3" />
      <circle class="gi-line" cx="17" cy="7" r="3" />
      <path class="gi-line" d="M7 14l3.5 6H3.5L7 14z" />
      <path class="gi-line" d="M15 14h5v5h-5z" />
    </symbol>

    <symbol id="nav-publish" viewBox="0 0 24 24">
      <path class="gi-line" d="M12 15V4" />
      <path class="gi-line" d="M8 8l4-4 4 4" />
      <path class="gi-line" d="M5 13v5.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5V13" />
    </symbol>

    <symbol id="nav-cache" viewBox="0 0 24 24">
      <path class="gi-line" d="M19 8.5c0 2.2-3.1 4-7 4s-7-1.8-7-4 3.1-4 7-4 7 1.8 7 4z" />
      <path class="gi-line" d="M5 8.5v7c0 2.2 3.1 4 7 4s7-1.8 7-4v-7" />
      <path class="gi-line" d="M5 12c0 2.2 3.1 4 7 4s7-1.8 7-4" />
    </symbol>

    <symbol id="nav-settings" viewBox="0 0 24 24">
      <path class="gi-line" d="M10.2 4.2l.6-1.7h2.4l.6 1.7 1.8.8 1.6-.8 1.7 1.7-.8 1.6.8 1.8 1.7.6v2.4l-1.7.6-.8 1.8.8 1.6-1.7 1.7-1.6-.8-1.8.8-.6 1.7h-2.4l-.6-1.7-1.8-.8-1.6.8-1.7-1.7.8-1.6-.8-1.8-1.7-.6V9.9l1.7-.6.8-1.8-.8-1.6 1.7-1.7 1.6.8 1.8-.8z" />
      <circle class="gi-line" cx="12" cy="11.1" r="3.1" />
    </symbol>
  </svg>
</template>

<style lang="scss" scoped>
.icon-sprite {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}
</style>
