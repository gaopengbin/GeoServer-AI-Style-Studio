<script setup lang="ts">
import { computed } from "vue";
import {
  darkTheme,
  lightTheme,
  NConfigProvider,
  NDialogProvider,
  NMessageProvider,
  NNotificationProvider,
  zhCN,
  dateZhCN,
} from "naive-ui";

import AppShell from "@/components/shell/AppShell.vue";
import { naiveDarkOverrides, naiveLightOverrides } from "@/plugins/naive";
import { useAppContext } from "@/stores/appContext";

const ctx = useAppContext();
const naiveTheme = computed(() => (ctx.isLight ? lightTheme : darkTheme));
const naiveOverrides = computed(() => (ctx.isLight ? naiveLightOverrides : naiveDarkOverrides));
</script>

<template>
  <NConfigProvider
    :theme="naiveTheme"
    :theme-overrides="naiveOverrides"
    :locale="zhCN"
    :date-locale="dateZhCN"
  >
    <NMessageProvider>
      <NDialogProvider>
        <NNotificationProvider>
          <AppShell />
        </NNotificationProvider>
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>
