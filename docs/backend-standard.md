# Backend standard

> Trạng thái: đối chiếu với `backend/app/**` ngày 2026-11-16. Vi phạm các quy tắc dưới đây sẽ bị `make check-architecture` hoặc `make check-backend` bắt.

Tài liệu này là quy ước viết code backend: layer nào làm gì, lỗi trả về thế nào, log ra sao, cấu hình đọc ở đâu, và cách thêm một domain mới. Kiến trúc tổng thể xem [architecture](architecture.md).

## Contents

- [Stack và công cụ](#stack-và-công-cụ)
- [Quy ước chung](#quy-ước-chung)
- [Trách nhiệm từng layer](#trách-nhiệm-từng-layer)
- [Lỗi và AppError](#lỗi-và-apperror)
- [Logging](#logging)
- [Cấu hình](#cấu-hình)
- [Health endpoints](#health-endpoints)
- [Integrations adapter pattern](#integrations-adapter-pattern)
- [Thêm một domain mới](#thêm-một-domain-mới)

## Stack và công cụ

| Thành phần | Phiên bản (`backend/uv.lock`) |
|---|---|
| Python | 3.12 |
| FastAPI | 0.163.1 |
| SQLAlchemy (async) | 2.1.8, driver asyncpg 0.32.0 |
| Alembic | 1.20.1 |
| Pydantic / pydantic-settings | 2.14.3 / 2.16.3 |
| argon2-cffi | 25.1.0 |
| aiosmtplib | 5.1.3 |

Công cụ kiểm tra: Ruff (format + lint), mypy `--strict` với plugin pydantic (`backend/pyproject.toml`, `exclude = ["migrations/"]`), pytest + pytest-cov. Lệnh: xem [code-standards](code-standards.md).

## Quy ước chung

- **Tên**: file, hàm, biến `snake_case`; class `PascalCase`; hằng số `UPPER_SNAKE_CASE`.
- **Type hint** bắt buộc cho public interface; mypy strict chạy trong CI.
- **Async xuyên suốt** cho I/O. Không gọi SDK blocking trong event loop.
- **Chỉ `core/config.py` đọc env** qua pydantic-settings, theo quy tắc BE-01 và `AGENTS.md`. Ngoại lệ đã biết: `app/cli.py` đọc `BOOTSTRAP_ADMIN_PASSWORD` qua `os.environ` (xem [configuration](configuration.md#ngoại-lệ-đã-biết)).
- **Không trả ORM object ra API**. Response dùng DTO Pydantic có field tường minh (`ORMReadModel` với `from_attributes=True`).
- **Không log secret, token, password hash**. Redaction được thực hiện tự động ở tầng logging (xem [Logging](#logging)).
- Event log dùng tên `snake_case` ngắn, ví dụ `rate_limited`, `permission_denied`, `unhandled_error`.

## Trách nhiệm từng layer

Ví dụ lấy từ domain `sample` (domain tham chiếu chuẩn).

| File | Làm | Ví dụ thực tế | Không làm |
|---|---|---|---|
| `router.py` | Khai báo route, guard, parse input, chọn status | `@router.post("", status_code=201)` với `require_permission("sample:create")` | Query DB, `commit()`, import `Product` |
| `service.py` | Nghiệp vụ, transaction, audit | `ProductService.create_product`, `SkuTakenError` | Import FastAPI, raise `HTTPException` |
| `repository.py` | SQLAlchemy query, `flush()` | `ProductRepository.search(...)` | Gọi service, `commit()` |
| `models.py` | Mapping + constraint | `Product` với `CheckConstraint("price >= 0")` | Logic HTTP |
| `schemas.py` | DTO vào/ra | `ProductCreate`, `ProductRead`, `DecimalString` | Trả secret |
| `dependencies.py` | Wiring `Depends` | `get_product_service(db)` | Nghiệp vụ |
| `__init__.py` | Public interface | `from app.domains.sample import ProductService` | Export nội bộ |

Router tham chiếu (rút gọn từ `backend/app/domains/sample/router.py`):

```python
@router.patch("/{product_id}", response_model=ProductRead)
async def update_product(
    product_id: uuid.UUID,
    data: ProductUpdate,
    actor: Annotated[Principal, Depends(require_permission("sample:update"))],
    service: Service,
) -> ProductRead:
    return await service.update_product(actor, product_id, data)
```

Router không biết về transaction hay bảng. Service không biết về HTTP. Repository không biết về nghiệp vụ.

Ví dụ phân trang và sort ở router (cùng file):

```python
field, descending = resolve_sort(sort, SORT_FIELDS, "-created_at")
```

`resolve_sort` (`app/shared/sorting.py`) chuyển `ValueError` của whitelist thành `422 VALIDATION_ERROR` với `details[0].code = "INVALID_SORT"`. Repository dùng dict `SORTABLE` để map tên field sang cột, nên client không bao giờ chọn cột SQL tùy ý.

## Lỗi và AppError

Service **raise** lớp con của `AppError` (`backend/app/core/exceptions.py`), không raise `HTTPException`. Handler đăng ký trong `register_exception_handlers` chuyển thành envelope chuẩn (xem [api-standard](api-standard.md#error-contract)).

| Lớp | `status_code` | `code` mặc định |
|---|---|---|
| `AppError` | 400 | `BAD_REQUEST` |
| `BadRequestError` | 400 | (kế thừa) |
| `UnauthenticatedError` | 401 | `UNAUTHENTICATED` |
| `PermissionDeniedError` | 403 | `FORBIDDEN` |
| `NotFoundError` | 404 | `NOT_FOUND` |
| `ConflictError` | 409 | `CONFLICT` |
| `RateLimitedError(retry_after)` | 429 | `RATE_LIMITED`, header `Retry-After` |
| `ServiceUnavailableError` | 503 | `SERVICE_UNAVAILABLE` (hiện chưa được raise ở đâu) |

Lớp lỗi riêng của domain kế thừa và ghi đè `code`/`message`, ví dụ:

```python
class SkuTakenError(ConflictError):
    code = "SKU_TAKEN"
    message = "Mã SKU đã tồn tại"

    def __init__(self) -> None:
        super().__init__(details=[{"field": "sku", "code": "SKU_TAKEN"}])
```

Quy tắc:

- `details` chỉ chứa `field`, `code`, `message` (và key bổ sung như `allowed` cho sort). **Không** echo input của người dùng, vì có thể chứa password.
- Message tiếng Việt, người dùng đọc được. Client localize theo `code`, không theo message.
- Lỗi không xác định → 500 `INTERNAL_ERROR`, log `unhandled_error` kèm `error_type`, **không** trả stack trace.
- Lỗi xác thực đăng nhập dùng message chung `INVALID_CREDENTIALS` cho cả email không tồn tại, sai mật khẩu và tài khoản bị khóa. Lý do thực sự chỉ ghi vào audit.

## Logging

Cấu hình tại `backend/app/core/logging.py` và `core/middleware.py`.

Mỗi dòng log là JSON với các trường: `timestamp` (UTC), `severity`, `service` (= `APP_NAME`), `environment` (= `APP_ENV`), `request_id`, `route`, `status`, `duration_ms`, cộng `extra` do code truyền vào.

Redaction theo key (regex không phân biệt hoa thường):

```text
password | passwd | secret | token | authorization | cookie | session | csrf | api[_-]?key | hash
```

Giá trị khớp được thay bằng `[REDACTED]`. E-mail trong message được mask. Không log body request mặc định.

Ví dụ gọi đúng:

```python
logger.warning("rate_limited", extra={"limiter": key.split(":", 1)[0]})
```

Không làm:

```python
logger.info(f"login for {email} password={password}")  # sai: PII và secret trong message
```

`X-Request-ID` đi kèm log và audit: xem [api-standard](api-standard.md#x-request-id).

## Cấu hình

- Mọi giá trị đi qua `Settings` (`core/config.py`). Lấy bằng `get_settings()` hoặc `Depends(get_settings)`.
- Không đọc `os.environ` trong service, router hay repository.
- Validator fail-fast khi `APP_ENV` là `staging` hoặc `production` và cấu hình không an toàn (xem [configuration](configuration.md#fail-fast-rules)).
- Bảng env đầy đủ: [configuration](configuration.md).

## Health endpoints

Mount ở root app (không nằm dưới `/api/v1`), `backend/app/api/health.py`:

| Endpoint | Hành vi | Ghi chú |
|---|---|---|
| `GET /health/live` | `{"status": "ok"}` | Không phụ thuộc DB |
| `GET /health/ready` | `SELECT 1` trong `asyncio.timeout(2)`; `{"status": "ok"}` hoặc 503 `{"status": "unavailable"}` | Không tiết lộ cấu hình |

Lưu ý: body 503 của `/health/ready` là `{"status": "unavailable"}`, **không** theo envelope lỗi `{"error": ...}`. Dockerfile dùng `/health/live` cho HEALTHCHECK; compose dùng `/health/ready`.

## Integrations adapter pattern

Ví dụ duy nhất hiện có là `backend/app/integrations/mail/client.py`.

Cấu trúc:

```text
integrations/mail/
├── __init__.py      # public: MailSender, MailMessage, MailDeliveryError, build_mail_sender
└── client.py        # Protocol + các implementation
```

- `MailSender` là `Protocol` với một method `send(message: MailMessage)`.
- Ba implementation:

| Provider (`MAIL_PROVIDER`) | Class | Dùng khi |
|---|---|---|
| `smtp` | `SmtpMailSender` (aiosmtplib, timeout 10 s, 2 retry mặc định) | Mailpit local, relay ở cloud |
| `console` | `ConsoleMailSender` (in ra stdout) | Chỉ local/test/development |
| `memory` | `MemoryMailSender` (outbox trong process) | Test |

- `build_mail_sender(settings)` chọn implementation. Với `console`, hàm raise `RuntimeError` nếu `APP_ENV` không thuộc local/test/development. Lớp dependency `get_mail_sender` (`auth/dependencies.py`) được cache bằng `lru_cache`.
- Lỗi gửi mail được map thành `MailDeliveryError`. Service bắt lỗi này và chỉ log `password_reset_mail_failed`. Request vẫn trả 204, để không lộ việc tồn tại của e-mail.
- **Thứ tự**: e-mail reset được gửi **sau** khi transaction đã commit. Gửi mail lỗi không làm rollback token.
- Test không gọi mail thật: dùng `MemoryMailSender` qua fixture `outbox`.

Quy tắc chung cho integration mới (BE-02): timeout rõ, retry chỉ với lỗi transient (network, 429, một số 5xx) kèm backoff và jitter, không retry POST không idempotent, credential lấy từ Secret Manager hoặc env, không log token của bên thứ ba. Các phần này chưa có ví dụ thứ hai trong repo.

## Thêm một domain mới

Repo có skill `create-domain` trong `.claude/skills/` (theo `CLAUDE.md`). Các bước thủ công tương đương:

1. **Tạo thư mục** `backend/app/domains/<name>/` với `__init__.py`, `router.py`, `service.py`, `repository.py`, `models.py`, `schemas.py`, `dependencies.py`.
2. **Khai báo permission** trong `backend/app/domains/roles/catalogue.py::PERMISSIONS`, theo định dạng `<resource>:<action>`. Code phải khớp với guard trong router.
3. **Viết model** kế thừa `Base`, `UUIDPrimaryKeyMixin`, `TimestampMixin` (xem [database-standard](database-standard.md)). Thêm constraint cho unique, check, FK.
4. **Đăng ký model** trong `backend/app/db/models_registry.py` để Alembic thấy metadata.
5. **Tạo migration**: `cd backend && uv run alembic revision --autogenerate -m "<mô tả>"`, sau đó review SQL và đổi revision id ổn định (xem [database-standard](database-standard.md#migrations-workflow)).
6. **Viết service** với `transactional()` và `AuditService.record()` cho mọi mutation.
7. **Viết router** với `require_permission(...)` cho mọi endpoint, kể cả GET. Mutation không cần khai báo CSRF riêng vì `get_principal` đã xử lý. Endpoint public không cần session nhưng phải dùng `require_trusted_origin` nếu là method unsafe.
8. **Gắn router** vào `backend/app/api/v1.py`.
9. **Export** public interface trong `__init__.py` (service, DTO cần cho domain khác). Không export repository.
10. **Test**: unit (service với fake repository), integration (query/constraint trên PostgreSQL thật), API (positive, 401, 403, validation). Xem [testing-standard](testing-standard.md).
11. **Cập nhật SDK**: `make generate-client`, commit `backend/openapi.json` và `frontend/src/api/generated/`.
12. **Chạy kiểm tra**: `make check-architecture` và `make check-backend`.
13. **Viết module guide** tại `docs/modules/<name>/README.md` theo mẫu `docs/modules/_template/`.

Domain tham chiếu đầy đủ: `backend/app/domains/sample` và `docs/modules/sample/`.

## Liên quan

- [Architecture](architecture.md) — layer, dependency graph
- [API standard](api-standard.md) — error contract, status code
- [Database standard](database-standard.md) — model, migration
- [Security](security.md) — auth, CSRF, redaction
- [Testing standard](testing-standard.md)
