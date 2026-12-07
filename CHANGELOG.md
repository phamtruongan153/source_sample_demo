# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/) với các nhóm Added / Changed / Fixed / Security / Breaking. Phiên bản theo SemVer; tag `vX.Y.Z` (xem docs/template-management.md).

## [Unreleased] — 0.1.0

### Added
- Backend FastAPI modular monolith: core (config fail-fast, JSON logging có redaction, request id, security headers, body limit, error contract), async SQLAlchemy + Alembic (migration khởi tạo), health live/ready.
- Module: auth (session cookie + CSRF, đổi/đặt lại mật khẩu, rate limit), users, roles & permissions (RBAC, chống leo thang quyền, bảo vệ admin cuối), audit log (append-only, redaction), system settings (allowlist), sample products (CRUD, optimistic locking).
- Frontend React + TypeScript: AppShell/AuthLayout, DataTable, form có validate, các trạng thái loading/empty/error/forbidden, i18n VI/EN cho chuỗi dùng chung, SDK sinh từ OpenAPI.
- Kiểm thử: 85 test backend, 27 test Vitest, 6 kịch bản Playwright, 14 self-test cho bộ kiểm tra kiến trúc.
- DX/Ops: Docker Compose (dev + test), Nginx gateway, Makefile, `scripts/setup-local.sh`, CI GitHub Actions, Cloud Build/Cloud Run tham chiếu, Copier generator, AGENTS.md/CLAUDE.md, `.claude` rules/skills/hook, PR template.

### Security
- Mật khẩu Argon2id; token phiên/đặt lại chỉ lưu SHA-256; cookie HttpOnly + SameSite=Lax; CSRF synchronizer token + kiểm tra Origin.
