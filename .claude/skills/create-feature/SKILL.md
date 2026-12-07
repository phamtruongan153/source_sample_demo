---
name: create-feature
description: Scaffold a frontend feature (api hooks, components, pages, index.ts, route, navigation, tests) mirroring features/sample. Use when adding UI for a backend domain.
---
# Create a frontend feature

Reference: `frontend/src/features/sample`. Read `docs/frontend-standard.md`, `docs/design-system.md`, `docs/ui-quality.md`.

1. Ensure the SDK is current: `make generate-client`; use `Schema<"...">` types from `@/api`.
2. `features/<name>/api/*-api.ts`: query keys (resource + filters), `useQuery`/`useMutation`, invalidation; export a zod URL search schema for list pages.
3. Components with React Hook Form + Zod and `applyServerErrors`; pages handle loading/empty/error/forbidden states and use `ConfirmDialog` for destructive actions.
4. `features/<name>/index.ts` exports pages + search schema only.
5. Wire routes in `src/app/router.tsx` with `RequirePermission`, add the nav entry in `src/app/navigation.ts`.
6. Tests next to code (`*.test.tsx`), E2E flow in `frontend/e2e/`. Run `pnpm lint && pnpm typecheck && pnpm test`.
