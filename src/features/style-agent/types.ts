import type { ChatMessage } from "@/services/ai/client";

export type ToolState = "queued" | "running" | "done" | "error";
export type VersionState = "generated" | "published" | "failed";
export type PolicySeverity = "ok" | "warn" | "block";
export type DiagnosticState = "idle" | "running" | "ok" | "warn" | "error";

/**
 * 消息里嵌入的富块——按顺序渲染在文本上下。
 * - tool-call: 工具正在跑（有 inputPreview）
 * - tool-result: 工具跑完（有 outputSummary）
 * - tool-error: 工具报错
 * - approval: 需要用户确认才继续（有两个按钮）
 * approval 块的 status 会随用户点击变化，工具循环那侧 await 它。
 */
export type MessageBlock =
  | {
      type: "tool-call";
      id: string;
      toolName: string;
      inputPreview: string;
      state: "running" | "done" | "error";
      outputSummary?: string;
      errorMessage?: string;
    }
  | {
      type: "approval";
      id: string;
      title: string;
      /** 简短描述这次操作会做什么 */
      description: string;
      /** 更多可展开的细节，比如目标图层/样式名/是否覆盖 */
      details?: string[];
      /** 用户尚未决定 -> "pending"；点了按钮之后 -> "approved"/"denied" */
      status: "pending" | "approved" | "denied";
    };

export interface TimelineMessage extends ChatMessage {
  id: string;
  status?: "thinking" | "done" | "error";
  source?: "ai" | "system";
  reasoning?: string;
  /** 富块（工具调用卡片、确认卡片等）按顺序渲染在文本前后 */
  blocks?: MessageBlock[];
}

export interface ToolRun {
  id: string;
  name: string;
  description: string;
  state: ToolState;
  detail?: string;
  phase?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface RunSummary {
  id: string;
  title: string;
  target: string;
  status: "generated" | "published" | "failed";
  detail: string;
  startedAt: string;
  completedAt: string;
  toolRunIds: string[];
}

export interface VersionRecord {
  id: string;
  time: string;
  layer: string;
  style: string;
  state: VersionState;
  summary: string;
  sld?: string;
}

export interface PolicyIssue {
  id: string;
  severity: PolicySeverity;
  title: string;
  detail: string;
}

export interface DiagnosticResult {
  id: string;
  label: string;
  state: DiagnosticState;
  detail: string;
}
