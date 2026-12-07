# Database standard

> Trạng thái: đối chiếu với `backend/app/db/**`, `backend/app/domains/*/models.py` và `backend/migrations/versions/20261116_0001_initial_schema.py` ngày 2026-11-16. `alembic check` không báo drift.

Tài liệu này mô tả schema, ràng buộc, quy tắc đặt tên, migration và seed. Mọi thay đổi schema phải đi qua Alembic và tuân theo mục [Migrations workflow](#migrations-workflow).

## Contents

- [Nguyên tắc](#nguyên-tắc)
- [Quy tắc đặt tên](#quy-tắc-đặt-tên)
- [Kiểu dữ liệu](#kiểu-dữ-liệu)
- [Data model](#data-model)
- [ERD](#erd)
- [Ràng buộc và index](#ràng-buộc-và-index)
- [Optimistic locking](#optimistic-locking)
- [Migrations workflow](#migrations-workflow)
- [Expand, backfill, contract](#expand-backfill-contract)
- [Seeds](#seeds)
- [Chính sách dữ liệu và retention](#chính-sách-dữ-liệu-và-retention)

## Nguyên tắc

- PostgreSQL 17 (`postgres:17-alpine` trong compose). Một database riêng cho mỗi project và môi trường.
- Schema **chỉ** do Alembic quản lý. Không `create_all()` ở production. Test tạo schema bằng migration từ DB rỗng.
- Repository chỉ `flush()`; transaction do service sở hữu (xem [architecture](architecture.md#transaction-và-audit)).
- Ràng buộc (unique, FK, check) nằm trong DB. Service kiểm tra trước để báo lỗi đẹp, nhưng DB constraint là lớp bảo vệ cuối cùng, và race condition được xử lý bằng `IntegrityError`.

## Quy tắc đặt tên

Quy ước đặt tên constraint, định nghĩa trong `backend/app/db/base.py::NAMING_CONVENTION`:

| Loại | Mẫu | Ví dụ thực tế |
|---|---|---|
| Index | `ix_%(column_0_label)s` | `ix_sample_products_name`, `ix_sessions_user_id` |
| Unique | `uq_%(table_name)s_%(column_0_N_name)s` | `uq_users_email`, `uq_sessions_token_hash` |
| Check | `ck_%(table_name)s_%(constraint_name)s` | `ck_users_email_lowercase`, `ck_sample_products_price_non_negative` |
| FK | `fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s` | `fk_user_roles_role_id_roles` |
| PK | `pk_%(table_name)s` | `pk_users` |

Quy tắc bảng và cột:

- Tên bảng **số nhiều**, `snake_case` (`users`, `sample_products`).
- Cột `snake_case`. Khóa ngoại dạng `<singular>_id` (`user_id`, `role_id`).
- Enum lưu dạng chuỗi có check constraint (ví dụ `status in ('active', 'disabled')`), không dùng PostgreSQL ENUM type.

## Kiểu dữ liệu

| Mục đích | Kiểu | Ghi chú |
|---|---|---|
| Khóa chính | `UUID` (`uuid.uuid4` ở app) | Mixin `UUIDPrimaryKeyMixin` |
| Thời điểm | `timestamptz` (`DateTime(timezone=True)`) | UTC trong DB; hiển thị theo timezone người dùng ở frontend |
| `created_at`, `updated_at` | `server_default=now()`, `updated_at` có `onupdate` | Mixin `TimestampMixin` |
| Tiền | `NUMERIC(12,2)` → `Decimal` | Không dùng float. API trả chuỗi (`DecimalString`) |
| Version | `INTEGER` | Optimistic locking |
| Payload audit | `JSONB` | `metadata_redacted` |
| Email | `VARCHAR` + check lowercase | Chuẩn hóa ở app và DB |

## Data model

Migration khởi tạo: `backend/migrations/versions/20261116_0001_initial_schema.py`. Có 10 bảng.

| Bảng | Cột chính | Ràng buộc và index | Ghi chú |
|---|---|---|---|
| `users` | `id`, `email`, `full_name`, `password_hash`, `status`, `last_login_at`, `created_at`, `updated_at` | UQ `email`; CK `email = lower(email)`; CK `status in ('active','disabled')` | Không xóa cứng; khóa bằng `status` |
| `roles` | `id`, `code`, `name`, `description`, `is_system`, timestamps | UQ `code` | Role hệ thống (`is_system`) chỉ sửa qua seed |
| `permissions` | `id`, `code`, `description` | UQ `code` | Seed từ `roles/catalogue.py` |
| `role_permissions` | `role_id`, `permission_id` | PK (`role_id`, `permission_id`); FK CASCADE | Bảng nối N-N |
| `user_roles` | `user_id`, `role_id` | PK (`user_id`, `role_id`); FK `user_id` CASCADE; FK `role_id` **RESTRICT**; index `role_id` | Role đang gán không xóa được (`ROLE_IN_USE`) |
| `sessions` | `id`, `token_hash`, `user_id`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at` | UQ `token_hash`; index `user_id`, `expires_at`; FK `user_id` CASCADE | Chỉ lưu SHA-256 của token |
| `password_reset_tokens` | `id`, `token_hash`, `user_id`, `expires_at`, `consumed_at` | UQ `token_hash`; index theo user; FK CASCADE | Token một lần |
| `audit_logs` | `id`, `actor_id`, `actor_email`, `action`, `resource_type`, `resource_id`, `outcome`, `request_id`, `occurred_at`, `metadata_redacted` (JSONB) | FK `actor_id` **SET NULL**; index `action`, `actor_id`, `(resource_type, resource_id)`, `(occurred_at, id)` | `outcome` là `VARCHAR(20)` không có CHECK ở DB; giá trị `success`/`failure`/`denied` chỉ được ràng buộc ở enum `AuditOutcome`. Chỉ ghi thêm, không sửa, không xóa qua API |
| `system_settings` | `key` (PK), `value_json` (JSONB), `updated_by`, `updated_at` | FK `updated_by` SET NULL | Chỉ lưu key có trong registry |
| `sample_products` | `id`, `sku`, `name`, `description`, `status`, `price`, `version`, timestamps | UQ `sku`; index `name`; CK `price >= 0`; CK `status in ('active','inactive')`; CK `sku = upper(sku)` | Entity mẫu; xem `docs/modules/sample/` |

Ghi chú cột `audit_logs.actor_email`: là bản snapshot, còn lại sau khi user bị xóa hoặc đổi email. Đây là lý do `actor_id` dùng SET NULL thay vì CASCADE.

## ERD

```mermaid
erDiagram
    users ||--o{ user_roles : "gán"
    roles ||--o{ user_roles : "được gán"
    roles ||--o{ role_permissions : "có"
    permissions ||--o{ role_permissions : "thuộc"
    users ||--o{ sessions : "sở hữu"
    users ||--o{ password_reset_tokens : "yêu cầu"
    users ||--o{ audit_logs : "là actor"
    users ||--o{ system_settings : "cập nhật"
    sample_products {
        uuid id PK
        varchar sku UK
        varchar name
        numeric price
        int version
    }
    users {
        uuid id PK
        varchar email UK
        varchar status
    }
    roles {
        uuid id PK
        varchar code UK
        bool is_system
    }
    permissions {
        uuid id PK
        varchar code UK
    }
    sessions {
        uuid id PK
        varchar token_hash UK
        timestamptz expires_at
    }
    audit_logs {
        uuid id PK
        varchar action
        jsonb metadata_redacted
    }
    system_settings {
        varchar key PK
        jsonb value_json
    }
```

`sample_products` không có quan hệ FK với bảng khác. Các quan hệ `system_settings` và `audit_logs` đến `users` là FK tùy chọn (có thể NULL).

## Ràng buộc và index

Nguyên tắc (DB-01):

- Mọi invariant nghiệp vụ có thể biểu diễn bằng constraint thì đặt ở DB. Ví dụ: giá không âm, SKU viết hoa, email viết thường.
- Index cho mọi FK và cho các cột lọc, sort thường dùng: `sample_products.name`, `audit_logs(occurred_at, id)`, `sessions.expires_at`.
- Với unique có khả năng race condition (SKU, email, role code), service bắt `IntegrityError` và chuyển thành `ConflictError` tương ứng (`SKU_TAKEN`, `EMAIL_TAKEN`, `ROLE_CODE_TAKEN`).

Ví dụ rút gọn từ `sample/service.py`:

```python
try:
    await self.repository.add(product)
except IntegrityError:
    raise SkuTakenError from None
```

## Optimistic locking

`Product` dùng cột `version` và `version_id_col` của SQLAlchemy (`backend/app/domains/sample/models.py`):

- Mỗi UPDATE có `WHERE version = :old`. Nếu không khớp, SQLAlchemy raise `StaleDataError`.
- Client phải gửi `version` trong `PATCH /sample/products/{id}`. Service so sánh trước, rồi bắt `StaleDataError` và trả `409 STALE_VERSION`.
- Pattern này là chuẩn cho entity có thể bị sửa đồng thời. Entity mới nên copy cách làm này.

## Eager defaults

`Base.__mapper_args__ = {"eager_defaults": True}` (`backend/app/db/base.py`) bắt SQLAlchemy lấy giá trị server-generated (timestamp, version) bằng `RETURNING` ngay khi INSERT/UPDATE. Lý do: trong async session, lazy load ngoài context sẽ lỗi. Không cần `refresh()` cho các cột này, nhưng `sample/service.py` vẫn gọi `session.refresh(product)` sau khi cập nhật để đọc lại các giá trị đã đổi.

## Migrations workflow

Quy trình bắt buộc (DB-02):

1. **Sửa model** trong `models.py` và đảm bảo domain đã được import qua `db/models_registry.py`.
2. **Sinh migration**:
   ```bash
   cd backend && uv run alembic revision --autogenerate -m "add product category"
   ```
   `alembic.ini` đặt `file_template = %%(year)d%%(month).2d%%(day).2d_%%(rev)s_%%(slug)s`, nên file có dạng `YYYYMMDD_<rev>_<slug>.py`.
3. **Review SQL** sinh ra: kiểm tra tên constraint theo naming convention, `NOT NULL` trên bảng có dữ liệu, `server_default` khi thêm cột bắt buộc, và `ondelete` của FK.
4. **Đặt revision id ổn định**: revision id phải là chuỗi cố định, có thứ tự (ví dụ `0002`), không để autogenerate tự sinh hash, vì file đã phát hành không được đổi tên hoặc id.
5. **Test từ DB rỗng**:
   ```bash
   cd backend && uv run alembic downgrade base && uv run alembic upgrade head
   ```
   Quy trình test cũng làm việc này mỗi phiên (theo báo cáo xác minh).
6. **Kiểm tra drift**: `cd backend && uv run alembic check` phải không báo lỗi. Lệnh này nằm trong `make check-backend` và CI.
7. **Chạy**: `make migrate` (local, qua service `migrate`). Ở cloud, migration chạy một lần bằng job riêng, **không** chạy khi mỗi instance khởi động (DB-02).

Quy tắc không được vi phạm:

- Không sửa migration đã phát hành. Thêm revision mới.
- Không tự downgrade migration destructive khi rollback app. Ưu tiên forward fix.
- `backend/migrations/` được loại khỏi mypy (`exclude`), nên review thủ công là bắt buộc.

## Expand, backfill, contract

Thay đổi phá vỡ tương thích (đổi tên cột, đổi kiểu, thêm `NOT NULL` lên bảng có dữ liệu) làm theo ba pha:

| Pha | Việc làm | Ví dụ đổi tên cột `name` → `title` |
|---|---|---|
| Expand | Thêm cột/bảng mới, app ghi cả hai | Thêm `title`, app ghi `name` và `title` |
| Backfill | Copy dữ liệu cũ sang mới, có batch và idempotent | `UPDATE ... SET title = name WHERE title IS NULL` |
| Contract | Chỉ đọc cột mới, sau đó xóa cột cũ ở release sau | Xóa `name` khi không còn code đọc |

Mỗi pha là một migration riêng. Trước khi contract, phải có backup và kế hoạch rollback (spec §5.3).

## Seeds

Ba lệnh CLI trong `backend/app/cli.py`:

| Lệnh | Làm gì | Môi trường |
|---|---|---|
| `python -m app.cli seed-system` | Đồng bộ catalogue permission và role hệ thống (`RoleService.sync_catalogue`). Role `admin` được cập nhật lại mỗi lần chạy | Mọi môi trường |
| `python -m app.cli seed-demo` | Tạo role demo `editor`, `auditor`, `viewer` và 5 sản phẩm `DEMO-00x` | Chỉ khi `APP_ENV` là `local` hoặc `test`; còn lại `sys.exit` |
| `python -m app.cli bootstrap-admin --email ... --full-name ...` | Tạo admin đầu tiên, chỉ khi chưa có admin nào | Mọi môi trường, cần xác thực |

Tính chất:

- Seed idempotent: chạy hai lần không tạo bản sao (theo báo cáo xác minh).
- Demo data tách khỏi system data. Demo không xuất hiện ở production (spec §5.3).
- `bootstrap-admin` nhận mật khẩu từ `BOOTSTRAP_ADMIN_PASSWORD` hoặc prompt tương tác (`getpass`). Mật khẩu phải qua `ensure_password_policy`. Không có mật khẩu mặc định. Nếu đã có admin, lệnh in thông báo và thoát.
- `make setup` (`scripts/setup-local.sh`) tự sinh mật khẩu admin nếu chưa đặt và in ra một lần.

## Chính sách dữ liệu và retention

| Dữ liệu | Hiện trạng | Ghi chú |
|---|---|---|
| `users` | Không xóa cứng. Khóa bằng `status = disabled` | Không có endpoint xóa user |
| `sample_products` | Xóa cứng, chỉ khi `status = inactive` (`PRODUCT_ACTIVE`) | Không dùng soft delete |
| `sessions` | Hết hạn (`expires_at`) hoặc bị revoke (`revoked_at`) nhưng **chưa có job dọn dẹp** | Gap, xem bên dưới |
| `password_reset_tokens` | Đánh dấu `consumed_at`, **chưa có job dọn dẹp** | Gap |
| `audit_logs` | Chỉ ghi thêm qua API. **Chưa định nghĩa retention** | Cần quyết định theo yêu cầu dự án |

Soft delete: repo hiện không dùng `deleted_at`. Spec yêu cầu chỉ thêm soft delete khi nghiệp vụ cần, và phải ghi rõ filter mặc định, unique constraint và retention.

**TODO (quyết định mở)**: retention cho `sessions`, `password_reset_tokens` và `audit_logs`. Cần chủ dự án quyết định thời hạn và cơ chế (job định kỳ có khóa chống chạy trùng, theo BE-02). Cho đến khi có quyết định, các bảng này tăng trưởng không giới hạn.

## Liên quan

- [Backend standard](backend-standard.md) — repository và transaction
- [API standard](api-standard.md) — DTO và sort whitelist
- [Testing standard](testing-standard.md) — test migration và integration
- [Security](security.md) — hash token, audit redaction
- [Configuration](configuration.md) — `DATABASE_URL`, pool
