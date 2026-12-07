---
paths: ["**/*"]
---
# Security rules

- No secrets, tokens, real credentials or production data anywhere in the repo, tests, logs or Copier answers.
- Default deny: new endpoints require a catalogue permission; check object ownership in services when data is user-scoped.
- Keep CSRF (token + Origin), session expiry/rotation, rate limiting, Argon2id hashing and audit redaction intact.
- Validate and whitelist all client input (sort/filter fields, page size, outbound URLs). Never echo secrets in errors.
- Security-sensitive changes need docs/security.md updates and a Leader review.
