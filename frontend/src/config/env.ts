/**
 * Public client configuration. VITE_* values are baked into the bundle and are
 * PUBLIC — never put secrets here. Same-origin `/api/v1` keeps one build
 * reusable across environments.
 */
export const env = {
  apiBasePath: import.meta.env.VITE_API_BASE_PATH ?? "/api/v1",
} as const;
