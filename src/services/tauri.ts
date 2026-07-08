/**
 * Tauri invoke 封装。
 * - 在 Tauri 桌面环境：调用真实 Rust 命令
 * - 在普通浏览器（vite dev）：明确报错，避免 mock 数据伪装成真实 GeoServer 响应
 */
export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type InvokeArgs = Record<string, unknown> | undefined;

export async function safeInvoke<T>(cmd: string, args?: InvokeArgs): Promise<T> {
  if (!isTauri) {
    void args;
    throw new Error(`Tauri 命令 ${cmd} 仅桌面端可用；请运行 Tauri 应用以访问真实 GeoServer/凭据/系统能力`);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}
