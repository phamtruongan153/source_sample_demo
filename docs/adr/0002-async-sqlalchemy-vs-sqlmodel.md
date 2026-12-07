# ADR-0002: SQLAlchemy 2.x async (declarative) thay vì SQLModel

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

Backend là FastAPI bất đồng bộ, dùng PostgreSQL 17 qua `asyncpg`. Cần lựa chọn ORM/data layer cho:
async session, transaction rõ ràng, constraint ở DB (CHECK, UNIQUE), optimistic locking, và migration
bằng Alembic. Spec §5.2 và §5.3 yêu cầu async SQLAlchemy queries và migration trên PostgreSQL thật.

Hiện trạng trong repo (đã xác minh):

- `backend/app/db/base.py`: `DeclarativeBase` của SQLAlchemy 2.x, naming convention cố định cho
  constraint, `__mapper_args__ = {"eager_defaults": True}` để timestamp/version lấy qua RETURNING
  (không lazy load trong async).
- `backend/app/domains/sample/models.py`: `Mapped[...]` + `mapped_column`, `CheckConstraint` cho
  `price >= 0`, `status`, `sku = upper(sku)`; `version_id_col` cho optimistic locking.
- Schema API tách riêng bằng Pydantic v2 (`schemas.py`, `ORMReadModel` trong `app/shared/schemas.py`).
- Versions khóa: SQLAlchemy 2.1.8, asyncpg 0.32, Alembic 1.20.1 (`backend/uv.lock`).

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. SQLModel | Một class vừa là ORM model vừa là Pydantic schema; ít boilerplate | Gắn schema API với model DB; kiểm soát loading/async và constraint kém tường minh hơn; phụ thuộc thêm một lớp trên SQLAlchemy | Repo chưa đánh giá đầy đủ SQLModel trên async + optimistic locking; tách model/schema giữ API contract ổn định khi DB đổi |
| B. SQLAlchemy 2.x declarative + Pydantic riêng (được chọn) | Kiểm soát đầy đủ; constraint khai báo rõ; tách DB model và API contract | Nhiều code hơn (schema và model) | — |
| C. Sync SQLAlchemy / psycopg | Đơn giản, nhiều tài liệu | Chặn event loop trong FastAPI; không khớp kiến trúc async | Không phù hợp với stack async |
| D. Query builder thuần (SQL string) | Không ORM | Tự quản mapping, transaction, migration | Tăng chi phí bảo trì |

Ghi chú: đánh giá SQLModel ở đây dựa trên các ràng buộc của repo; chưa có benchmark hoặc PoC riêng so sánh.

## Decision

- ORM: SQLAlchemy 2.x declarative (`Mapped[]`, `mapped_column`) chạy async với `asyncpg`.
- Mọi model dùng `Base` của `app/db/base.py` (naming convention + eager defaults).
- Constraint quan trọng nằm ở DB (UNIQUE, CHECK, FK), không chỉ ở Pydantic/service.
- Schema API (Pydantic) tách khỏi model; response dùng `ORMReadModel` để map từ ORM.
- Migration: Alembic; `alembic check` là gate CI để bắt drift giữa model và migration.
- Optimistic locking: `version_id_col` trên bảng có cập nhật đồng thời (hiện là `sample_products`).

## Consequences and trade-offs

- Lợi ích: đường đi của SQL và transaction rõ ràng; migration và constraint kiểm chứng được bằng
  integration test trên PostgreSQL thật (`backend/tests/integration/`).
- Chi phí: mỗi entity có hai lớp (model + schema) và cần mapping; dev mới phải hiểu `eager_defaults` và
  không dùng lazy loading trong async.
- Rủi ro: quên `await session.refresh` hoặc truy cập relationship chưa load gây lỗi `MissingGreenlet`;
  cần review khi thêm relationship.

## Migration and rollback

- Nếu chuyển sang SQLModel về sau: model phải viết lại, nhưng migration Alembic giữ nguyên vì schema DB
  không đổi. Cần ADR mới và chạy `alembic check` trước/sau.
- Rollback không liên quan dữ liệu: đây là quyết định code-level; hoàn tác bằng revert commit kèm test
  integration xanh.

## References

- Spec §5.1–§5.3 (Backend & Database Standards)
- `backend/app/db/base.py`, `backend/app/db/session.py`, `backend/app/db/mixins.py`
- `backend/app/domains/sample/models.py`, `backend/app/shared/schemas.py`
- `backend/migrations/versions/20261116_0001_initial_schema.py`
- [Database standard](../database-standard.md)
