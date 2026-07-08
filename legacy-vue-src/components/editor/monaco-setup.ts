import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";
import type * as monaco from "monaco-editor";

let inited = false;

/**
 * 在 Vite 环境下，需要手动注册 Monaco 的 worker entry，
 * 否则会出现 "Could not create web worker" 报错。
 */
export function setupMonacoEnvironment(): void {
  if (inited) return;
  inited = true;
  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      switch (label) {
        case "json":
          return new jsonWorker();
        case "css":
        case "scss":
        case "less":
          return new cssWorker();
        case "html":
        case "handlebars":
        case "razor":
          return new htmlWorker();
        case "typescript":
        case "javascript":
          return new tsWorker();
        default:
          return new editorWorker();
      }
    },
  };
}

/**
 * Monaco 深色主题，配色与项目科技蓝 dark 风格统一。
 */
export const monacoDarkTheme: monaco.editor.IStandaloneThemeData = {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "tag", foreground: "ADBAC7" },
    { token: "attribute.name", foreground: "C9D1D9" },
    { token: "attribute.value", foreground: "D29922" },
    { token: "string", foreground: "D29922" },
    { token: "comment", foreground: "6E7681", fontStyle: "italic" },
    { token: "keyword", foreground: "BC8CFF" },
  ],
  colors: {
    "editor.background": "#0D1117",
    "editor.foreground": "#C9D1D9",
    "editor.lineHighlightBackground": "#161B22",
    "editor.selectionBackground": "#7D859055",
    "editorLineNumber.foreground": "#6E7681",
    "editorLineNumber.activeForeground": "#C9D1D9",
    "editorCursor.foreground": "#8B949E",
    "editorIndentGuide.background1": "#21262D",
  },
};

/**
 * Monaco 浅色主题，配色与项目浅色风格统一。
 */
export const monacoLightTheme: monaco.editor.IStandaloneThemeData = {
  base: "vs",
  inherit: true,
  rules: [
    { token: "tag", foreground: "0550AE" },
    { token: "attribute.name", foreground: "1677FF" },
    { token: "attribute.value", foreground: "B45309" },
    { token: "string", foreground: "B45309" },
    { token: "comment", foreground: "8a93a6", fontStyle: "italic" },
    { token: "keyword", foreground: "9333EA" },
  ],
  colors: {
    "editor.background": "#ffffff",
    "editor.foreground": "#1e293b",
    "editor.lineHighlightBackground": "#f1f5f9",
    "editor.selectionBackground": "#1677FF33",
    "editorLineNumber.foreground": "#94a3b8",
    "editorLineNumber.activeForeground": "#334155",
    "editorCursor.foreground": "#1677FF",
    "editorIndentGuide.background1": "#e2e8f0",
  },
};
