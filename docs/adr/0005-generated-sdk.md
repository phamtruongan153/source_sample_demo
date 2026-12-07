# ADR-0005: Generated TypeScript SDK từ OpenAPI (openapi-typescript + openapi-fetch), artifact được commit

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

Frontend gọi nhiều endpoint có request/response schema. Nếu viết tay type và client, contract giữa
backend và frontend sẽ lệch dần. Spec §6.3 (API-02) yêu cầu generated client và kiểm tra drift trong CI.

Hiện trạng (đã xác minh):

- Backend export OpenAPI: `python -m app.cli export-openapi --output openapi.json` (`backend/app/cli.py`),
  tạo ra `backend/openapi.json`.
- API là FastAPI sub-app mount tại `/api/v1` (`create_api_app` trong `backend/app/main.py`). Paths trong
  schema là tương đối (`/auth/login`), `servers: [{url: /api/v1}]`, operation ID = tên handler
  (`generate_unique_id_function`). Nhờ đó SDK không hard-code prefix.
- Frontend: `openapi-typescript` 7.13 sinh `frontend/src/api/generated/schema.d.ts`; `openapi-fetch` 0.17 là
  transport (`frontend/src/api/client.ts`); `frontend/src/api/index.ts` xuất `Schema<"Name">`.
- `make generate-client` chạy export rồi generate; `make check-frontend` và CI job `contract-drift` chạy
  `git diff --exit-code -- backend/openapi.json frontend/src/api/generated`.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. Viết tay type và fetch wrapper | Không phụ thuộc generator | Drift không bị phát hiện tự động | Không đạt API-02 |
| B. OpenAPI Generator (Java) | Nhiều ngôn ngữ, nhiều tùy chọn | Cần JVM trong toolchain; output nặng | Overhead không cần thiết cho một client TS |
| C. Generator khác (ví dụ hey-api, orval) | Có client đầy đủ | Chưa so sánh chi tiết trong repo | Chưa có bằng chứng so sánh; không ghi là đã đánh giá |
| D. openapi-typescript + openapi-fetch (được chọn) | Chỉ sinh type; client nhỏ; middleware dễ thêm (CSRF, request ID, lỗi) | Chỉ có type, không có runtime validation; phải tự viết helper unwrap | — |
| E. tRPC/GraphQL | Type end-to-end | Không phù hợp backend Python/FastAPI | Ngoài stack |

## Decision

- OpenAPI là nguồn contract. Artifact `backend/openapi.json` và `frontend/src/api/generated/` được **commit**.
- Frontend không viết type endpoint thủ công; dùng `Schema<"ProductRead">` hoặc `paths[...]` từ generated.
- Transport duy nhất là `api` (openapi-fetch) với `credentials: "include"`, middleware gắn `X-CSRF-Token`
  và `X-Request-ID`, và chuẩn hóa lỗi thành `ApiError`.
- Drift gate: PR fail nếu regenerate tạo khác biệt so với artifact đã commit.
- Paths trong SDK là tương đối với `/api/v1`; `VITE_API_BASE_PATH` (mặc định `/api/v1`) quyết định base URL.

## Consequences and trade-offs

- Lợi ích: thay đổi API gây lỗi type ở frontend lúc `pnpm typecheck`; code review thấy được thay đổi
  contract trong diff.
- Chi phí: diff của file generated có thể lớn; developer phải chạy `make generate-client` khi đổi schema
  (cần `uv` ở backend và `pnpm` ở frontend trên máy local).
- Giới hạn: type không đảm bảo runtime validation; API vẫn là nơi validate duy nhất.
- Operation ID đổi khi đổi tên handler → SDK đổi tên hàm. Đây là breaking change phía client cần ghi trong
  changelog.

## Migration and rollback

- Đổi generator: sửa script `generate-client` trong `frontend/package.json`, regenerate, cập nhật import
  `Schema<>` nếu tên type đổi. Chạy `make check`.
- Rollback: revert commit thay đổi schema và artifact tương ứng; artifact luôn được regenerate từ cùng
  commit backend nên không có trạng thái lệch giữa hai bên.

## References

- Spec §6.1 (Conventions), §6.3 (OpenAPI client API-02)
- `backend/app/main.py` (`create_api_app`, `_operation_id`), `backend/app/cli.py`
- `frontend/src/api/client.ts`, `frontend/src/api/index.ts`, `frontend/src/api/generated/schema.d.ts`
- `Makefile` (targets `generate-client`, `check-frontend`), `.github/workflows/ci.yml` (job `contract-drift`)
- [API standard](../api-standard.md)
