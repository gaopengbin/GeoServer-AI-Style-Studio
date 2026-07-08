<script setup lang="ts">
// 轻量 ECharts 封装：按需引入图表/组件，自动随主题切换 + 容器自适应。
import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
  DatasetComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  TransformComponent,
} from "echarts/components";
import { use } from "echarts/core";
import { LabelLayout, UniversalTransition } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { computed } from "vue";
import VChart from "vue-echarts";

import { useAppContext } from "@/stores/appContext";

use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  TitleComponent,
  LegendComponent,
  DatasetComponent,
  TransformComponent,
  LabelLayout,
  UniversalTransition,
  CanvasRenderer,
]);

const props = withDefaults(
  defineProps<{
    option: EChartsOption;
    height?: string;
  }>(),
  { height: "240px" },
);

const ctx = useAppContext();

// 仅控制坐标轴/文字等"外壳"配色随主题变化，series 颜色由各页面在 option 内自定。
const themedOption = computed<EChartsOption>(() => {
  const light = ctx.isLight;
  const axisLine = light ? "rgba(15,40,70,.16)" : "rgba(148,163,184,.12)";
  const splitLine = light ? "rgba(15,40,70,.08)" : "rgba(148,163,184,.10)";
  const label = light ? "#5b6b80" : "#718096";
  const tooltipBg = light ? "#ffffff" : "#0E1B2A";
  const tooltipBorder = light ? "rgba(15,40,70,.12)" : "rgba(148,163,184,.12)";
  const tooltipText = light ? "#1c2b3c" : "#EAF2FF";

  return {
    backgroundColor: "transparent",
    textStyle: { color: label, fontSize: 12 },
    ...props.option,
    tooltip: {
      backgroundColor: tooltipBg,
      borderColor: tooltipBorder,
      borderWidth: 1,
      textStyle: { color: tooltipText, fontSize: 12 },
      ...(props.option.tooltip as object),
    },
    // 把主题色注入用户传入的坐标轴配置（保留用户其余设置）
    xAxis: mergeAxis(props.option.xAxis, axisLine, splitLine, label) as EChartsOption["xAxis"],
    yAxis: mergeAxis(props.option.yAxis, axisLine, splitLine, label) as EChartsOption["yAxis"],
  };
});

type AxisLike = Record<string, unknown> & {
  axisLine?: Record<string, unknown>;
  axisLabel?: Record<string, unknown>;
  splitLine?: Record<string, unknown>;
  axisTick?: Record<string, unknown>;
};

function mergeAxis(
  axis: EChartsOption["xAxis"] | EChartsOption["yAxis"],
  axisLineColor: string,
  splitLineColor: string,
  labelColor: string,
): unknown {
  if (!axis) return axis;
  const apply = (a: AxisLike): AxisLike => ({
    ...a,
    axisLine: { lineStyle: { color: axisLineColor }, ...(a.axisLine ?? {}) },
    axisTick: { show: false, ...(a.axisTick ?? {}) },
    axisLabel: { color: labelColor, ...(a.axisLabel ?? {}) },
    splitLine: { lineStyle: { color: splitLineColor }, ...(a.splitLine ?? {}) },
  });
  return Array.isArray(axis) ? axis.map((a) => apply(a as AxisLike)) : apply(axis as AxisLike);
}
</script>

<template>
  <VChart
    class="echart"
    :option="themedOption"
    :style="{ height }"
    :autoresize="{ throttle: 120 }"
  />
</template>

<style scoped>
.echart {
  width: 100%;
}
</style>
