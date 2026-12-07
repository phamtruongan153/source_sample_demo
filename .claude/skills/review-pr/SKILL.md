---
name: review-pr
description: Review a pull request against the template's architecture, contract, test and DoD rules. Use before Leader review.
---
# Review a PR

1. Scope: matches the RiseHub task; PR template filled (estimate/actual/evidence).
2. Architecture: `make check-architecture`; layering, transactions, public interfaces only.
3. Contract: endpoint permissions, error codes, `response_model`; `backend/openapi.json` + SDK regenerated.
4. DB: migration reviewed, reversible where safe, `alembic check` clean, no edited released migration.
5. Tests: positive/negative/permission cases present and passing in CI.
6. Docs: module README/ADR updated when behaviour changed.
Output findings ordered by severity with file:line and a concrete fix. Do not approve on behalf of the Leader.
