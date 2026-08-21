import type { CartographyWritePolicy } from "./contracts";

export type CartographyWriteOperation = "draft-preview" | "publish-style";

export class CartographyPolicyError extends Error {
  constructor(
    readonly code: "read-only" | "production-unconfirmed" | "overwrite-disabled" | "overwrite-reason-missing",
    message: string,
  ) {
    super(message);
    this.name = "CartographyPolicyError";
  }
}

export function assertWriteAllowed(policy: CartographyWritePolicy, operation: CartographyWriteOperation) {
  if (policy.accessMode === "ro") {
    throw new CartographyPolicyError("read-only", `当前适配器会话为只读模式，不能执行 ${operation}。`);
  }
  if (policy.environment === "prod" && !policy.productionConfirmed) {
    throw new CartographyPolicyError(
      "production-unconfirmed",
      `生产环境尚未确认，不能执行 ${operation}。`,
    );
  }
}

export function assertOverwriteAllowed(
  policy: CartographyWritePolicy,
  overwriteExisting: boolean,
  overwriteReason?: string,
) {
  if (!overwriteExisting || !policy.allowOverwrite) {
    throw new CartographyPolicyError("overwrite-disabled", "目标样式已存在，但当前未允许覆盖。" );
  }
  if (!(overwriteReason ?? policy.overwriteReason).trim()) {
    throw new CartographyPolicyError("overwrite-reason-missing", "覆盖已有样式前必须填写覆盖原因。" );
  }
}
