---
name: review-security
description: Security review of changes touching auth, RBAC, input handling, secrets, logging or integrations. Use for security-sensitive PRs and before releases.
---
# Security review

Check against `docs/security.md` and spec §9:
- AuthN/session/CSRF untouched or strengthened; new mutations go through `get_principal`.
- Every endpoint guarded by a catalogue permission; object-level checks where data is scoped; no privilege escalation paths.
- Input whitelisting (sort/filter/page size), no raw SQL string building, no SSRF via user URLs.
- No secrets/tokens/PII in code, logs, audit metadata, errors, fixtures.
- Dependencies/images scanned (CI security job).
Report findings with severity, exploit scenario and fix; mark plausible-but-unproven items separately.
