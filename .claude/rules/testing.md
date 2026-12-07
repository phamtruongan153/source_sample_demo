---
paths: ["backend/tests/**", "frontend/src/**/*.test.*", "frontend/e2e/**"]
---
# Testing rules

- Backend: unit (fake repositories), integration (real PostgreSQL), API (HTTPX ASGI). Every endpoint gets positive, 401, 403 and validation/conflict cases.
- Frontend: Vitest + Testing Library next to the code (`*.test.tsx`); stub at the transport boundary (`vi.spyOn(api, ...)`).
- E2E: Playwright, role/label locators, web-first assertions, no sleeps, no retries to hide flakiness.
- Never skip or weaken security/authorization tests. Report NOT RUN/BLOCKED with the reason if a suite cannot run.
