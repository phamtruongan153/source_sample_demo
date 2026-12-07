import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import { isApiError } from "@/api";

/**
 * Map server field errors (error.details[].field) onto react-hook-form fields.
 * Returns the message for a form-level banner when the error is not field-specific.
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (!isApiError(error)) return error instanceof Error ? error.message : String(error);
  let mapped = false;
  for (const [field, message] of Object.entries(error.fieldErrors)) {
    if ((fields as readonly string[]).includes(field)) {
      setError(field as Path<T>, { type: "server", message });
      mapped = true;
    }
  }
  return mapped ? null : error.userMessage;
}

export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.userMessage;
  return error instanceof Error ? error.message : String(error);
}
