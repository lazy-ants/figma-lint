export type ErrorCode =
  | "invalid_file"
  | "invalid_config"
  | "invalid_input"
  | "api_error"
  | "rate_limited"
  | "too_large";

/** An expected failure with a stable code, safe to show to users. */
export class LintError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "LintError";
    this.code = code;
  }
}
