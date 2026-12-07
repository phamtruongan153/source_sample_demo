# ADR-0006: Kiến trúc triển khai GCP tham chiếu (Cloud Run + Cloud SQL + Secret Manager + HTTPS load balancer)

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead (xác nhận với DevOps Owner) |

> Trạng thái: **Proposed**. Topology routing (load balancer hay gateway) và IAM chưa được xác minh trên
> hạ tầng thật. Không coi đây là đã duyệt cho production. Staging deploy **chưa được thực hiện**.

## Context

Spec §14.1 đưa ra topology tham chiếu: browser → HTTPS gateway → frontend container (UI) và FastAPI (API)
trên Cloud Run; API kết nối Cloud SQL PostgreSQL và Secret Manager; migration chạy như job riêng. Spec yêu cầu
FE và BE deploy độc lập nhưng cùng origin, và routing thực tế phải được xác minh và ghi ADR theo hạ tầng khách
hàng.

Bằng chứng trong repo:

- `infrastructure/cloudbuild/cloudbuild.yaml`: build hai image (`runtime` target), push Artifact Registry,
  chạy Cloud Run **job** `…-migrate-<env>` một lần, deploy service `…-api-<env>` và `…-web-<env>` với
  `--ingress=internal-and-cloud-load-balancing`; API có `--no-allow-unauthenticated`.
- `infrastructure/nginx/gateway.conf.template`: gateway cục bộ/test: `/api/*`, `/health/*` → API; còn lại → web.
- `frontend/nginx.conf`: static SPA với fallback, không proxy `/api`. Nghĩa là routing `/api` phải do tầng
  trước (LB/gateway) đảm nhận.
- `infrastructure/provision/gcp-bootstrap.sh`: dry-run mặc định; ghi chú "configure the HTTPS load balancer
  (/api -> api service, / -> web service)" như bước thủ công chưa tự động.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do chưa chọn / trạng thái |
|---|---|---|---|
| A. Hai domain/service riêng (UI và API khác origin) | Không cần LB | Cần CORS với credentials; cookie session và Origin check phức tạp hơn; spec ưu tiên same-origin | Không được chọn làm mặc định |
| B. Một container phục vụ cả UI lẫn API | Một service | Ghép FE/BE deploy; khác với thiết kế hai image | Không phù hợp spec §14.1 |
| C. GKE (Kubernetes) | Kiểm soát cao | Chi phí vận hành lớn | Ngoài phạm vi template v1 |
| D. Cloud Run + HTTPS LB với serverless NEG (đề xuất) | Same-origin; URL map đơn giản; rollback bằng đổi routing | Cần cấu hình LB, cert, IAM invoker | **Cần xác nhận** |
| E. Cloud Run làm gateway (Nginx) trước hai service | Giống gateway cục bộ | Thêm một service phải vận hành; cần IAM service-to-service | **Cần xác nhận** |

## Decision (đề xuất, chờ xác nhận)

- Browser chỉ gọi một origin HTTPS. Routing: `/api/*` và `/health/*` → Cloud Run API; các path còn lại → Cloud
  Run web. Phương án cụ thể (D hoặc E) do DevOps Owner chốt.
- Cloud Run: stateless; API `--concurrency=40`, `--max-instances=10`, `--cpu=1`, `--memory=512Mi` là giá trị
  khởi điểm trong cloudbuild, **chưa đo bằng load test**.
- Cloud SQL PostgreSQL 17: kết nối qua `--set-cloudsql-instances`; hai role: app (DML) và migrate (DDL).
- Secret Manager: `DATABASE_URL`, `SESSION_SECRET`, `SMTP_PASSWORD` cấp vào runtime bằng `--set-secrets`.
- Một pipeline deploy duy nhất là Cloud Build; GitHub Actions chỉ chạy CI (xem [deployment](../deployment.md)).

## Consequences and trade-offs

- Same-origin giữ cookie `SameSite=Lax` đơn giản và không cần CORS credentials.
- Phải cấu hình đúng `FORWARDED_ALLOW_IPS` cho backend sau LB; mặc định runtime image là `127.0.0.1`
  (`backend/Dockerfile`). Nếu không, `request.client.host` là IP của proxy và rate limit theo IP bị gộp
  thành một bucket. Cloudbuild hiện **không** set biến này (cần xác minh).
- Rate limiter in-memory là theo từng instance Cloud Run; với `--max-instances=10` giới hạn thực tế
  lớn hơn cấu hình. Cần limiter ở LB/Cloud Armor hoặc shared store trước production.
- Chi phí LB và cert là chi phí cố định, cần đưa vào ước tính của dự án.

## Migration and rollback

- Traffic: Cloud Run hỗ trợ chuyển traffic về revision trước (xem [rollback](../deployment.md#91-rollback-ứng-dụng)).
- Routing LB: đổi URL map để trỏ lại service/revision cũ nếu routing mới lỗi.
- Migration DB: chạy trước deploy; rollback DB ưu tiên forward fix (xem deployment).
- Nếu chọn phương án A hoặc E: ADR mới đánh dấu ADR này `Superseded by` và cập nhật CORS/cookie/Origin config.

## Open items (phải đóng trước khi chuyển Accepted)

1. Chọn LB (D) hay gateway service (E); xác định IAM invoker cho LB → Cloud Run.
2. Cấu hình `FORWARDED_ALLOW_IPS` cho API trên Cloud Run và kiểm tra client IP trong log.
3. Service account cho `…-web-<env>`: cloudbuild không chỉ định `--service-account` nên dùng mặc định. Cần gán SA riêng, tối thiểu quyền.
4. `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` chưa có trong lệnh deploy; mặc định `SMTP_HOST=mailpit` không dùng được ngoài local.
5. Load test để chốt concurrency/instances/DB pool (spec §14.1).

## References

- Spec §14.1 (kiến trúc tham chiếu), §14.2 (CI/CD), §14.3 (Operability)
- `infrastructure/cloudbuild/cloudbuild.yaml`, `infrastructure/provision/gcp-bootstrap.sh`,
  `infrastructure/gcp-workflows/cloudsql-export-backup.yaml`
- `infrastructure/nginx/gateway.conf.template`, `frontend/nginx.conf`, `backend/Dockerfile`
- [Deployment](../deployment.md)
- ADR liên quan: [ADR-0003](./0003-session-vs-jwt-sso.md), [ADR-0008](./0008-security-tenant-policy.md)
