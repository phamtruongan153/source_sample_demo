---
paths: ["frontend/src/**"]
---
# Frontend rules

- Features export through `index.ts`; never import another feature's internals or `@/app`. Shared code never imports features.
- Server state via TanStack Query (keys = resource + filters); invalidate after mutations; no copying server data into global state.
- HTTP only through `@/api` (generated types). Never hand-edit `src/api/generated/`; run `make generate-client`.
- Forms: React Hook Form + Zod; map server field errors with `applyServerErrors`. Disable submit while pending.
- Every data screen handles loading, empty, error (with retry), forbidden and success states; destructive actions use `ConfirmDialog` naming the object.
- Accessible first: labels via `FormField`, icon buttons need `aria-label`, test with roles/labels. TypeScript strict, no `any`.
