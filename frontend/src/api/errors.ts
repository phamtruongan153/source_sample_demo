import type { components } from "@/api/generated/schema";
import { t, tOr } from "@/lib/i18n";

export type ErrorResponse = components["schemas"]["ErrorResponse"];
export type ErrorDetail = components["schemas"]["ErrorDetail"];

/** Normalised API failure. Every transport error becomes an ApiError. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: ErrorDetail[] = [],
    requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  static fromResponse(status: number, body: unknown): ApiError {
    if (isErrorResponse(body)) {
      const { code, message, details, request_id } = body.error;
      return new ApiError(status, code, message, details, request_id ?? null);
    }
    return new ApiError(status, status >= 500 ? "INTERNAL_ERROR" : "UNKNOWN", `HTTP ${status}`);
  }

  /** Localised message by error code; falls back to the server text. */
  get userMessage(): string {
    return tOr(`error.${this.code}`, this.message || t("error.UNKNOWN"));
  }

  /** Field-level errors keyed by field name (for mapping into forms). */
  get fieldErrors(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const detail of this.details) {
      if (detail.field && !(detail.field in result)) {
        const code = detail.code ?? "INVALID";
        result[detail.field] = tOr(`field.${code}`, detail.message ?? t("field.INVALID"));
      }
    }
    return result;
  }
}

function isErrorResponse(body: unknown): body is ErrorResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof (body as { error: unknown }).error === "object"
  );
}

export function isApiError(error: unknown, status?: number): error is ApiError {
  return error instanceof ApiError && (status === undefined || error.status === status);
}
