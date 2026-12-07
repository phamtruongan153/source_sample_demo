export { api, setCsrfToken, setUnauthorizedHandler, unwrap } from "@/api/client";
export { ApiError, isApiError } from "@/api/errors";
export type { components, paths } from "@/api/generated/schema";

import type { components } from "@/api/generated/schema";

/** Shorthand for generated schema types: `Schema<"ProductRead">`. */
export type Schema<Name extends keyof components["schemas"]> = components["schemas"][Name];
