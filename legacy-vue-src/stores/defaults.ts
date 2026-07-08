import type { AppSettings } from "@/types";

export const defaultSettings: AppSettings = {
  ai: {
    vendor: "OpenAI Compatible",
    model: "",
    apiUrl: "",
    apiKeySaved: false,
    output: "StyleModel JSON",
    temperature: 0.2,
  },
  ui: {
    theme: "深色 GIS 工具台",
    baseMap: "深色夜景",
    locale: "简体中文",
    proxy: "http://127.0.0.1:7890",
    logLevel: "Info",
    refreshSec: 5,
  },
  policies: [
    { key: "prod_confirm", label: "生产环境二次确认", on: true },
    { key: "always_new_version", label: "默认创建新版本样式", on: true },
    { key: "no_overwrite", label: "禁止直接覆盖原样式", on: true },
    { key: "wms_preview", label: "发布前强制 WMS 预览", on: true },
    { key: "field_check", label: "字段引用强校验", on: true },
    { key: "auto_clear_cache", label: "自动清理缓存", on: false },
  ],
  roles: [
    { name: "查看者", view: true, gen: false, test: false, prod: false, rollback: false, members: 0 },
    { name: "制图员", view: true, gen: true, test: false, prod: false, rollback: false, members: 0 },
    { name: "发布员", view: true, gen: true, test: true, prod: false, rollback: false, members: 0 },
    { name: "管理员", view: true, gen: true, test: true, prod: true, rollback: true, members: 0 },
  ],
  scenes: [],
};
