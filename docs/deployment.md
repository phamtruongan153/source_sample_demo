# Deployment

> Cập nhật: 2026-11-16.
>
> **Trạng thái quan trọng:**
> - Staging deploy **chưa được thực hiện**. Không có bằng chứng deploy, migration hay smoke test trên GCP.
> - GitHub Actions run **chưa được xác nhận** trên remote (chỉ đã kiểm tra cấu hình).
> - Docker image build và compose stack đang được xác minh riêng; xem `plans/261116-1555-liftsoft-fullstack-template/verification-notes.md` nếu có.
> - Topology routing (load balancer hay gateway) là **Proposed** trong [ADR-0006](./adr/0006-gcp-topology.md).
> - Backup/restore RPO/RTO **chưa được dự án duyệt**. Không có số liệu đo được.

Tài liệu này mô tả cái đã có trong repo và các việc còn phải làm. Mọi lệnh GCP trong đây là **tham chiếu**;
chưa chạy trên hạ tầng thật.

## 1. Môi trường

| Môi trường | Mục đích | Trạng thái |
|---|---|---|
| `local` | Phát triển, `make dev` (compose + gateway :8080) | Dùng được; đã kiểm tra |
| `test` | `make e2e`, CI: compose test stack, production images, DB tmpfs, cổng 18080 | Dùng được local; CI run chưa xác nhận |
| `staging` | Kiểm tra trước production (migration + smoke + QA) | **Chưa triển khai** |
| `production` | Khách hàng thật | **Chưa triển khai**; cần approval và RPO/RTO |

`APP_ENV` hợp lệ: `local`, `test`, `development`, `staging`, `production`. Với `staging` và `production`, config
fail-fast nếu: `SESSION_SECRET` là placeholder hoặc < 32 ký tự, `DATABASE_URL` chứa `CHANGE_ME`,
`COOKIE_SECURE=false`, `APP_BASE_URL` không phải https, hoặc `MAIL_PROVIDER` là `console`/`memory`
(`backend/app/core/config.py`). Chi tiết biến: [configuration](./configuration.md).

## 2. Image

| Image | Dockerfile | Target | Nội dung |
|---|---|---|---|
| Backend | `backend/Dockerfile` | `dev` | Hot reload (`uvicorn --reload`), dev dependencies — chỉ local |
| Backend | `backend/Dockerfile` | `runtime` | Python 3.12-slim, user không root `app`, không build tool, `uv sync --no-dev` (lock đóng băng), `CMD` đọc `$PORT`, `FORWARDED_ALLOW_IPS` (mặc định `127.0.0.1`), graceful shutdown 20 s, HEALTHCHECK `/health/live` |
| Frontend | `frontend/Dockerfile` | `dev` | Vite dev server :5173 |
| Frontend | `frontend/Dockerfile` | `runtime` | Build tĩnh (`pnpm build`) → Nginx 1.27-alpine, port 8080, SPA fallback, `/healthz`, CSP, immutable cho `/assets/` |

Quy tắc: runtime image không chứa secret; `VITE_*` build arg chỉ là giá trị công khai (`VITE_API_BASE_PATH`).
Image được build **một lần** và promote theo digest (xem mục 8).

## 3. Pipeline: CI vs Cloud Build

Có hai pipeline với vai trò tách bạch. **Chỉ có một đường deploy: Cloud Build.**

| Pipeline | File | Vai trò | Deploy? |
|---|---|---|---|
| GitHub Actions | `.github/workflows/ci.yml` | PR gate: structure + architecture, backend (ruff, mypy, pytest `--cov-fail-under=80`, `alembic check`), frontend (format, lint, typecheck, test, build), contract drift, e2e (compose test + Playwright, artifact 14 ngày), security (gitleaks, pip-audit, pnpm audit high, Trivy critical/high) | **Không** |
| Cloud Build | `infrastructure/cloudbuild/cloudbuild.yaml` | Build image → push Artifact Registry → migrate job → deploy API → deploy web → smoke | **Có** (reference) |

Hai chỗ chưa khớp cần biết:

- CI dùng action pin theo major tag (`@v4`, `@v6`); spec và chính sách công ty yêu cầu pin SHA. **Chưa làm** (TODO).
- Cloud Build chưa được chạy trên GCP thật.

Thứ tự trong `cloudbuild.yaml`:

1. `build-api`, `build-web`: `docker build --target runtime`.
2. `push`: đẩy hai image theo `$SHORT_SHA`.
3. `migrate`: cập nhật Cloud Run **job** `<service>-migrate-<env>` chạy `alembic upgrade head && python -m app.cli seed-system`, rồi `gcloud run jobs execute --wait`.
4. `deploy-api`: `<service>-api-<env>`, `--ingress=internal-and-cloud-load-balancing`, `--no-allow-unauthenticated`, `--concurrency=40`, `--max-instances=10`.
5. `deploy-web`: `<service>-web-<env>`, `--port=8080`.
6. `smoke`: `GET /health/ready`, `GET /api/v1/settings/public`, trang `/` có `<div id="root">`.

Lệnh (tham chiếu, chưa chạy):

```bash
gcloud builds submit --config infrastructure/cloudbuild/cloudbuild.yaml \
  --substitutions=_ENV=staging,_REGION=asia-southeast1,_AR_REPO=apps,_SERVICE=<slug>,_SQL_INSTANCE=<PROJECT:REGION:INSTANCE>,_APP_BASE_URL=https://staging.example.com
```

Các substitution có mặc định trong file (`_ENV`, `_REGION`, `_AR_REPO`, `_SERVICE`, `_SQL_INSTANCE` và `_APP_BASE_URL` để rỗng).

## 4. Kiến trúc tham chiếu

Theo spec §14.1, với routing **chưa xác nhận** (ADR-0006):

```mermaid
flowchart TD
    U[Browser] --> L["HTTPS entry point<br/>(LB hoặc gateway, Proposed)"]
    L -->|"/ và asset"| F[Cloud Run: web - Nginx static]
    L -->|"/api/*, /health/*"| B[Cloud Run: api - FastAPI]
    B --> D[(Cloud SQL PostgreSQL 17)]
    B --> S[Secret Manager]
    B --> X[SMTP relay / external services]
    M[Cloud Run job: migrate] --> D
```

Cloud Run API và web có `--ingress=internal-and-cloud-load-balancing`; nghĩa là traffic công khai chỉ đi qua
LB. Cách cấp quyền invoke cho LB (IAM) **chưa được xác minh**.

## 5. Service account và IAM

Quy ước tên (từ `cloudbuild.yaml` và `gcp-bootstrap.sh`):

| Identity | Tên | Quyền (theo script) | Ghi chú |
|---|---|---|---|
| API runtime | `<service>-api-<env>@<project>.iam.gserviceaccount.com` | `roles/cloudsql.client`; `secretAccessor` trên `database-url`, `session-secret`, `smtp-password` | |
| Migration job | `<service>-migrate-<env>@…` | `roles/cloudsql.client`; `secretAccessor` trên `database-url-migrate`, `session-secret` | Dùng role DB có quyền DDL |
| Web runtime | `<service>-web-<env>@…` | Không quyền DB/secret | Chỉ phục vụ file tĩnh |
| CI | — | — | Dùng Workload Identity Federation khi khả thi; **không** lưu SA key trong repo |

Việc còn lại trước staging: tách role DB — app dùng role DML, migrate dùng role DDL (`gcp-bootstrap.sh` nhắc tạo, chưa tự động).

## 6. Secret Manager

Tên secret theo mẫu `<service>-<env>-<name>` (xem `gcp-bootstrap.sh`):

| Secret | Dùng bởi | Ghi chú |
|---|---|---|
| `<service>-<env>-database-url` | API (`DATABASE_URL`) | Role DML |
| `<service>-<env>-database-url-migrate` | Migration job | Role DDL |
| `<service>-<env>-session-secret` | API, migrate (`SESSION_SECRET`) | ≥ 32 ký tự; đổi = đăng xuất toàn bộ |
| `<service>-<env>-smtp-password` | API (`SMTP_PASSWORD`) | |

Quy tắc:

- Script tạo secret **rỗng**; giá trị do operator thêm bằng `gcloud secrets versions add`, không commit.
- Không đưa secret vào Copier answers, `.env.example`, compose, hay log.
- Runtime đọc bằng `--set-secrets` (version `latest`). Cân nhắc pin version khi cần kiểm soát rotate.

## 7. Cấu hình runtime khi deploy

`cloudbuild.yaml` set cho API: `APP_ENV`, `APP_BASE_URL`, `COOKIE_SECURE=true`, `MAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_TLS=true`, `MAIL_FROM`, `FORWARDED_ALLOW_IPS` (qua substitutions `_SMTP_HOST`, `_SMTP_PORT`, `_MAIL_FROM`, `_FORWARDED_ALLOW_IPS`) và secret `DATABASE_URL`, `SESSION_SECRET`, `SMTP_PASSWORD`.

| Biến | Lưu ý |
|---|---|
| `SMTP_HOST` | Bắt buộc đặt `_SMTP_HOST`; config **fail-fast** nếu vẫn là `mailpit` ở staging/production |
| `SMTP_USERNAME` | Thêm vào `--set-env-vars` nếu relay yêu cầu |
| `FORWARDED_ALLOW_IPS` | Mặc định substitution `*` (Cloud Run chỉ nhận traffic qua LB khi ingress = internal-and-cloud-load-balancing); thu hẹp theo ADR-0006 |
| `CORS_ORIGINS` | Chỉ cần nếu có origin khác ngoài `APP_BASE_URL` |
| `DOCS_ENABLED` | Swagger ở môi trường deploy, mặc định tắt |

## 8. Migration và promotion

Quy tắc:

- Migration chạy **một lần** trước khi revision API mới nhận traffic (job riêng, `--max-retries 0`).
- Migration phải tương thích với revision API đang chạy (expand/contract cho thay đổi phá vỡ).
- Không chạy migration trong startup của API.
- Seed: `seed-system` chạy trong job; `seed-demo` **không** chạy ngoài local/test (lệnh tự từ chối).

Promotion:

- Image staging được tag theo `$SHORT_SHA` và có digest. Production deploy **lại đúng digest** đã được staging duyệt;
  không build lại.
- Quy trình: staging (migrate → rollout → smoke → QA) → approval → production (verify backup/compatibility → deploy → smoke).

## 9. Rollback

### 9.1 Rollback ứng dụng

Chuyển traffic về revision trước đã biết là tốt:

```bash
# Liệt kê revision (tham chiếu)
gcloud run revisions list --service <service>-api-<env> --region <region>
# Chuyển 100% traffic về revision cũ
gcloud run services update-traffic <service>-api-<env> --region <region> \
  --to-revisions <revision-cũ>=100
```

Sau rollback: chạy smoke (mục 10), kiểm tra error rate. Nếu routing LB đã đổi, hoàn tác URL map.

### 9.2 Rollback database

- Ưu tiên **forward fix**: migration mới sửa lỗi, không downgrade trên production.
- Downgrade chỉ khi migration đã được review là an toàn và có backup/restore đã kiểm chứng.
- Test từ DB trống: `downgrade base` → `upgrade head` đã được chạy trong session phát triển (docs-brief), nhưng **không** đảm bảo an toàn cho dữ liệu production.
- Trước migration rủi ro: `cloudsql-export-backup.yaml` (dry-run mặc định) cho logical export.

### 9.3 Rollback secret

Đổi `SESSION_SECRET` là thao tác đăng xuất toàn bộ người dùng. Chỉ làm khi có kế hoạch. Xem [runbook rotate secret](#runbook-secret-rotation).

## 10. Smoke checks

| Kiểm tra | Lệnh (tham chiếu) | Kỳ vọng |
|---|---|---|
| Readiness API | `curl -fsS $APP_BASE_URL/health/ready` | `{"status":"ok"}`; 503 khi DB không sẵn sàng |
| Public settings | `curl -fsS $APP_BASE_URL/api/v1/settings/public` | JSON có `display_name`, `default_timezone`, `default_locale` |
| Trang chủ | `curl -fsS $APP_BASE_URL/ \| grep -q '<div id="root">'` | Có root |
| Header bảo mật | `curl -sI $APP_BASE_URL/api/v1/settings/public` | `X-Content-Type-Options`, `Cache-Control: no-store`, HSTS khi https |
| Đăng nhập (thủ công, tài khoản test) | Đăng nhập, `/auth/me` | 200; cookie `HttpOnly` |

Smoke trong `cloudbuild.yaml` chỉ bao phủ ba mục đầu. Đăng nhập và CRUD cần kiểm bằng tài khoản staging riêng,
không dùng dữ liệu production.

## 11. Monitoring, alert, logging

Theo spec §14.3. **Repo chưa có cấu hình dashboard hay alert nào.** Đây là việc của DevOps Owner.

| Tín hiệu | Nguồn | Trạng thái |
|---|---|---|
| Request count, error rate, p95 latency | Cloud Run metrics / LB | Chưa cấu hình |
| DB connection và lỗi | Cloud SQL metrics | Chưa cấu hình |
| Auth failure và rate limit | Log JSON `rate_limited`, audit `auth.login` outcome `failure` | Có log; chưa có alert |
| Log correlation | Field `request_id` trong JSON log | Có |

Log JSON có: timestamp UTC, severity, service, environment, request_id, route, status, duration_ms. Redaction theo key
(`password|secret|token|authorization|cookie|session|csrf|api_key|hash`) và mask email.

Ngưỡng alert, owner và escalation: **do dự án quyết định**, chưa có giá trị trong tài liệu này.

## 12. Backup và restore

- Cloud SQL automated backup và PITR: cấu hình trong `gcp-bootstrap.sh` cho instance mới (`--backup`,
  `--enable-point-in-time-recovery`). Chưa xác minh trên instance thật.
- Logical export: `infrastructure/gcp-workflows/cloudsql-export-backup.yaml`, mặc định `dry_run: true`. Có service
  account riêng cần `roles/cloudsql.viewer` + quyền export và ghi bucket.
- **RPO/RTO: chưa được project owner duyệt.** Không công bố SLA khi chưa đo. Spec §14.3 yêu cầu kiểm chứng restore
  trên môi trường cô lập và ghi evidence. **Chưa có restore drill nào được ghi lại.**

## 13. Runbook

### Runbook: deploy failure

1. Xác định bước lỗi trong Cloud Build log (build, push, migrate job, deploy, smoke).
2. Nếu lỗi ở **migrate**: không deploy API mới. Xem log job; sửa migration bằng forward fix; chạy lại.
3. Nếu lỗi ở **deploy-api/web** (thiếu quyền secret, SA, biến môi trường): sửa IAM/config; chạy lại build.
4. Nếu lỗi ở **smoke** sau khi đã deploy: rollback traffic về revision cũ (mục 9.1), rồi điều tra.
5. Ghi lại incident owner, thời điểm, digest image lỗi.

### Runbook: DB outage

1. Kiểm tra `/health/ready`: trả 503 khi DB không phản hồi trong 2 s.
2. Kiểm tra Cloud SQL instance status, connection limit, và `DATABASE_URL` secret.
3. Không restart hàng loạt Cloud Run; nó không sửa được DB. Giới hạn pool: `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` (mặc định 5 + 5 mỗi instance).
4. Nếu DB mất dữ liệu: dừng ghi, đánh giá restore từ backup theo RPO/RTO đã duyệt (mục 12).

### Runbook: external API outage (SMTP và dịch vụ ngoài)

1. Reset password không gửi được email: mail sender lỗi ở tầng integration. Xác nhận từ log.
2. Forgot-password vẫn trả 204 (không lộ trạng thái). Người dùng không nhận được email: kiểm tra SMTP relay.
3. Không retry tự động vô hạn; thông báo owner của dịch vụ ngoài. Adapter mới phải có timeout và retry policy (spec §11).

### Runbook: secret rotation

Áp dụng cho `SESSION_SECRET`, `DATABASE_URL` password, `SMTP_PASSWORD`.

1. Tạo version secret mới trong Secret Manager (không ghi vào repo, log, hay chat).
2. **`SESSION_SECRET`**: đổi làm mọi session và CSRF token hết hiệu lực; người dùng phải đăng nhập lại.
   Lên lịch, thông báo trước.
3. **DB password**: tạo password mới cho role; cập nhật secret `database-url` (và `database-url-migrate`); deploy
   revision mới để nhận version; sau khi xác nhận, vô hiệu hóa password cũ.
4. **SMTP**: cập nhật `smtp-password` và redeploy.
5. Kiểm tra smoke và đăng nhập thử. Ghi lại thời điểm rotate trong ticket.

### Runbook: incident triage

1. **Phân loại**: ảnh hưởng (toàn bộ, một module, một nhóm user), có dữ liệu bị lộ không.
2. **Thu thập**: `request_id` từ báo cáo người dùng → tìm trong log JSON → audit log (`request_id` được lưu cùng event).
3. **Bảo mật nghi ngờ bị tấn công**: khóa user liên quan qua `PATCH /users/{id}` (`status=disabled`) — tự động revoke session;
   review `auth.login` failures trong audit; không xóa log.
4. **Giảm tác động**: rollback (mục 9.1), tắt tính năng nếu có cờ, hoặc chặn ở LB.
5. **Đóng**: viết postmortem ngắn, tạo task cho các việc còn lại, cập nhật runbook nếu thiếu bước.

Không có kênh on-call hay số liên hệ trong repo; ghi ở tài liệu vận hành của dự án.

## 14. Checklist trước staging

- [ ] ADR-0006 chuyển sang Accepted (LB/gateway, IAM invoker đã xác nhận)
- [ ] `FORWARDED_ALLOW_IPS` và các biến SMTP có trong lệnh deploy
- [ ] SA riêng cho web; secretAccessor đủ cho mọi secret dùng
- [ ] Role DB app (DML) và migrate (DDL) đã tạo
- [ ] Secret có giá trị thật, không phải placeholder (config sẽ fail-fast)
- [ ] `COOKIE_SECURE=true`, `APP_BASE_URL` https
- [ ] Staging deploy và smoke đã chạy, có evidence (AC-10 trong spec §15.1)
- [ ] Rollback app đã diễn tập (AC-10)
- [ ] RPO/RTO được project owner duyệt; restore drill có evidence
- [ ] Dashboard và alert có owner

## Liên quan

- [Configuration](./configuration.md) — biến môi trường
- [Security](./security.md) — rate limit, secret handling
- [ADR-0006](./adr/0006-gcp-topology.md) — topology GCP (Proposed)
- [Getting started](./getting-started.md) — chạy local
- [Troubleshooting](./troubleshooting.md)
