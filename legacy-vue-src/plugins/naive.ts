import type { GlobalThemeOverrides } from "naive-ui";

/**
 * Naive UI 深色主题 override，与项目原型科技蓝 + 深色 GIS 工具台保持一致。
 */
export const naiveDarkOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: "#5E6670",
    primaryColorHover: "#727B85",
    primaryColorPressed: "#4A515A",
    primaryColorSuppl: "#5E6670",
    infoColor: "#8B949E",
    successColor: "#22C55E",
    warningColor: "#F59E0B",
    errorColor: "#EF4444",
    borderRadius: "8px",
    borderRadiusSmall: "6px",
    fontFamily:
      '"PingFang SC","Microsoft YaHei",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    bodyColor: "#0D1117",
    cardColor: "#161B22",
    modalColor: "#161B22",
    popoverColor: "#161B22",
    tableColor: "#0D1117",
    inputColor: "#0D1117",
    inputColorDisabled: "rgba(13, 17, 23, .58)",
    textColorBase: "#C9D1D9",
    textColor1: "#F0F6FC",
    textColor2: "#C9D1D9",
    textColor3: "#8B949E",
    dividerColor: "rgba(148, 163, 184, 0.12)",
    borderColor: "rgba(148, 163, 184, 0.12)",
    closeIconColor: "#C9D1D9",
    placeholderColor: "#6E7681",
  },
  Card: {
    borderColor: "rgba(148, 163, 184, 0.12)",
    titleTextColor: "#F0F6FC",
  },
  DataTable: {
    thColor: "#0D1117",
    tdColor: "rgba(13, 17, 23, .44)",
    tdColorHover: "#1C2128",
    borderColor: "rgba(148, 163, 184, 0.12)",
  },
  Dialog: {
    titleTextColor: "#F0F6FC",
  },
  Form: {
    labelTextColor: "#C9D1D9",
  },
  Button: {
    textColor: "#F0F6FC",
    textColorHover: "#F0F6FC",
    borderRadiusMedium: "8px",
    borderRadiusSmall: "7px",
  },
  Input: {
    border: "1px solid rgba(148, 163, 184, 0.12)",
    borderHover: "1px solid rgba(139, 148, 158, 0.4)",
    borderFocus: "1px solid rgba(139, 148, 158, 0.62)",
    boxShadowFocus: "0 0 0 2px rgba(139, 148, 158, 0.12)",
  },
  Select: {
    peers: {
      InternalSelection: {
        border: "1px solid rgba(148, 163, 184, 0.12)",
        borderRadius: "8px",
      },
    },
  },
};

/**
 * Naive UI 亮色主题 override，对齐《UI 设计规范 v1.0》第 4 章亮色主题色板。
 * 用于后台管理/配置中心/办公场景：白底灰面、蓝色主色、清爽专业。
 */
export const naiveLightOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: "#1677FF",
    primaryColorHover: "#4096FF",
    primaryColorPressed: "#0F5FD7",
    primaryColorSuppl: "#1677FF",
    infoColor: "#0284C7",
    successColor: "#16A34A",
    warningColor: "#D97706",
    errorColor: "#DC2626",
    borderRadius: "6px",
    borderRadiusSmall: "4px",
    fontFamily:
      '"PingFang SC","Microsoft YaHei",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    bodyColor: "#f5f7fb",
    cardColor: "#ffffff",
    modalColor: "#ffffff",
    popoverColor: "#ffffff",
    tableColor: "#ffffff",
    tableHeaderColor: "#f1f5f9",
    inputColor: "#ffffff",
    inputColorDisabled: "#f1f5f9",
    textColorBase: "#334155",
    textColor1: "#0f172a",
    textColor2: "#334155",
    textColor3: "#64748b",
    dividerColor: "#eef2f7",
    borderColor: "#e2e8f0",
    closeIconColor: "#64748b",
    placeholderColor: "#94a3b8",
  },
  Card: {
    borderColor: "#e2e8f0",
    titleTextColor: "#0f172a",
  },
  Dialog: {
    titleTextColor: "#0f172a",
  },
  Form: {
    labelTextColor: "#334155",
  },
  Button: {
    textColor: "#334155",
    textColorHover: "#1677FF",
  },
  Input: {
    border: "1px solid #cbd5e1",
    borderHover: "1px solid #4096ff",
    borderFocus: "1px solid #1677ff",
    boxShadowFocus: "0 0 0 2px rgba(22, 119, 255, 0.12)",
  },
  Select: {
    peers: {
      InternalSelection: {
        border: "1px solid #cbd5e1",
      },
    },
  },
};
