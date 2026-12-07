/**
 * The single shared HTTP transport (typed by the generated OpenAPI schema).
 *
 * - same-origin cookie session (`credentials: "include"`), never tokens in storage;
 * - attaches X-CSRF-Token on unsafe methods and an X-Request-ID on every call;
 * - normalises failures into `ApiError`;
 * - reports 401 through a callback registered by the app composition layer,
 *   so this module never imports the auth feature.
 */
import createClient, { type Middleware } from "openapi-fetch";

import { ApiError } from "@/api/errors";
import type { paths } from "@/api/generated/schema";
import { env } from "@/config/env";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

let csrfToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

function requestId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
}

const transportMiddleware: Middleware = {
  onRequest({ request }) {
    request.headers.set("X-Request-ID", requestId());
    if (UNSAFE.has(request.method) && csrfToken) {
      request.headers.set("X-CSRF-Token", csrfToken);
    }
    return request;
  },
  async onResponse({ response, request }) {
    if (response.ok) return response;
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    const error = ApiError.fromResponse(response.status, body);
    const isAuthProbe = request.url.endsWith("/auth/login") || request.url.endsWith("/auth/me");
    if (response.status === 401 && !isAuthProbe) onUnauthorized?.();
    throw error;
  },
  onError({ error }) {
    if (error instanceof ApiError) return error;
    return new ApiError(
      0,
      "NETWORK_ERROR",
      error instanceof Error ? error.message : "Network error",
    );
  },
};

export const api = createClient<paths>({ baseUrl: env.apiBasePath, credentials: "include" });
api.use(transportMiddleware);

/**
 * Unwrap an openapi-fetch result. Errors are thrown by the middleware, so a
 * missing `data` here means an empty (204) response.
 */
export async function unwrap<T>(promise: Promise<{ data?: T; error?: unknown }>): Promise<T> {
  const { data } = await promise;
  return data as T;
}
