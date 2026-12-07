# ADR-0001: Modular monolith cho backend và frontend

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

Template phục vụ nhiều dự án nội bộ LiftSoft. Mỗi dự án cần một khởi đầu có ranh giới domain rõ
(auth, users, roles, audit, settings, sample) nhưng chưa có lý do vận hành để tách microservice:
một database, một đội nhỏ, một pipeline deploy. Spec §3 và §4 yêu cầu layer boundaries và cross-domain
chỉ đi qua public interface.

Hiện trạng trong repo:

- Backend: `backend/app/domains/<domain>/` với `__init__.py` (public interface), `router.py`,
  `service.py`, `repository.py`, `models.py`, `schemas.py`, `dependencies.py`.
- Một FastAPI app (`backend/app/main.py`) mount sub-app `/api/v1`; một image backend, một image frontend.
- Ranh giới được kiểm tra tự động bởi `scripts/check_architecture.py` (rule BE1–BE6, FE1–FE3) và có
  self-test trong `scripts/tests/`.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. Microservices theo domain | Deploy và scale độc lập | Chi phí vận hành, distributed transaction, nhiều pipeline; không có nhu cầu scale tách biệt | Vượt quy mô template v1 |
| B. Monolith phẳng (không có ranh giới domain) | Ít file, khởi đầu nhanh | Coupling tăng dần, khó kiểm soát quyền và audit theo module | Không đạt mục tiêu "module có thể copy/extend" |
| C. Modular monolith (được chọn) | Một deploy, một transaction boundary; ranh giới rõ; có đường tách sau | Cần kỷ luật import; ranh giới phải được enforce bằng tool | — |

## Decision

Dùng modular monolith:

- Mỗi domain backend là một package có public interface ở `__init__.py`. Code bên ngoài domain chỉ import
  từ package root (rule BE5); không import internals (BE6).
- Dependency direction: `audit` ← `roles` ← `users` ← `auth`; `settings` → `audit`; `sample` → `audit`.
- Frontend: `features/<name>/` có `index.ts` làm public interface; feature không import feature khác ngoài
  public index (FE2); `layouts/` và `components/` không import feature (FE1, FE3).
- Enforce bằng `make check-architecture` (`scripts/check_architecture.py`). Allowlist
  `scripts/architecture-allowlist.txt` hiện rỗng; mỗi ngoại lệ phải tham chiếu một ADR.

## Consequences and trade-offs

- Lợi ích: một image, một migration chain, một transaction cho mutation + audit; onboarding bằng cách
  copy một domain theo mẫu `sample`.
- Chi phí: ranh giới chỉ mạnh khi checker chạy trong CI (`check-structure`, `check-architecture`); code
  review vẫn cần để bắt các vi phạm ngữ nghĩa mà checker không thấy.
- Scale: toàn bộ API scale cùng nhau. Chấp nhận trong v1; cần load test trước khi kết luận (spec §14.1).
- Không có worker/queue trong core v1; module nào cần background job phải đưa ADR riêng.

## Migration and rollback

- Thêm domain mới: làm theo [hướng dẫn tạo module](../getting-started.md#5-tutorial-tạo-module-đầu-tiên).
- Tách service sau này: quyết định mới, ADR mới đánh dấu ADR này `Superseded by`. Public interface của
  domain là điểm cắt tự nhiên.
- Không có thay đổi runtime để rollback; nếu checker gây false positive, sửa rule hoặc thêm allowlist
  kèm ADR, không tắt checker.

## References

- Spec §3 (source tree), §4 (architecture rules), §18 (ADR list)
- `scripts/check_architecture.py`, `scripts/architecture-allowlist.txt`, `scripts/tests/test_check_architecture.py`
- `backend/app/domains/__init__.py`, `backend/app/api/v1.py`
- [Kiến trúc hệ thống](../architecture.md)
