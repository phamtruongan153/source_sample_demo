---
name: generate-tests
description: Generate or extend backend/frontend tests for a change, covering happy path, negative path, permissions and audit. Use after implementing or when coverage gaps are found.
---
# Generate tests

Read `docs/testing-standard.md`. For each changed behaviour list: happy path, validation (422), conflict (409), unauthenticated (401), forbidden (403), audit event, transaction rollback if relevant.

- Backend API tests use fixtures from `backend/tests/conftest.py` (`client`, `admin`, `create_user(permissions=...)`, `login`, `make_client`, `outbox`).
- Unit tests use fake repositories (see `tests/unit/test_sample_service_unit.py`).
- Frontend: Testing Library with roles/labels; stub `api` methods with `vi.spyOn`.
- Run the suites and report real results; never weaken assertions to make them pass.
