# Module Sample Product (module mẫu — reference implementation)

> Đây là module **mẫu đầy đủ** để dev và AI học cách thêm module. Không phải nghiệp vụ bán hàng thật.

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/sample/`, `frontend/src/features/sample/` |
| Trạng thái | Implemented; API/unit/integration/E2E chạy xanh local (2026-11-16) |
| Owner | BE Owner (API/DB); FE Owner (UI) |
| ADR liên quan | [ADR-0001](../../adr/0001-modular-monolith.md), [ADR-0002](../../adr/0002-async-sqlalchemy-vs-sqlmodel.md), [ADR-0005](../../adr/0005-generated-sdk.md), [ADR-0008](../../adr/0008-security-tenant-policy.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Cung cấp CRUD đầy đủ cho `sample_products` để minh họa: layer backend (router → service → repository), schema
tách khỏi model, optimistic locking, audit trong transaction, generated SDK, feature frontend, và test ở mọi lớp.
Mục đích duy nhất: reference cho DEV/AI (spec §10.7).

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| List/search/sort/filter/pagination | Kho hàng, giá khuyến mãi, tiền tệ, thuế |
| Create, detail, update có version, delete có điều kiện | Ảnh sản phẩm, upload file |
| Audit cho mọi mutation | Import/export hàng loạt |
| Seed chỉ local/test (qua module chung) | Multi-tenant |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Người xem | Tìm kiếm, lọc, sắp xếp, phân trang danh sách | `sample:read` |
| UC-02 | Người xem | Xem chi tiết | `sample:read` |
| UC-03 | Người tạo | Tạo sản phẩm với SKU duy nhất | `sample:create` |
| UC-04 | Người sửa | Sửa thông tin với version (optimistic locking) | `sample:update` |
| UC-05 | Người xóa | Xóa sản phẩm đã ngừng kinh doanh | `sample:delete` |

## 4. Business rules

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | `sku`: cắt khoảng trắng, chuyển in hoa, 2–64 ký tự, pattern `^[A-Za-z0-9._-]+$`, duy nhất | 422 `VALIDATION_ERROR` (field `sku`); 409 `SKU_TAKEN` |
| BR-02 | `name`: 1–200 ký tự, bắt buộc | 422 |
| BR-03 | `description`: tùy chọn, tối đa 2000 ký tự | 422 |
| BR-04 | `status`: `active` hoặc `inactive`; mặc định `active` khi tạo | 422 |
| BR-05 | `price`: decimal không âm, tối đa 12 chữ số tổng, 2 chữ số thập phân; trên wire là **chuỗi** | 422 |
| BR-06 | `PATCH` bắt buộc `version` (≥ 1); lệch version → 409 | 409 `STALE_VERSION` |
| BR-07 | Chỉ xóa khi `status = inactive` | 409 `PRODUCT_ACTIVE` |
| BR-08 | Sort whitelist `sku`, `name`, `price`, `created_at`; prefix `-` = giảm dần; mặc định `-created_at` | 422 `INVALID_SORT` |
| BR-09 | `page_size` mặc định 20, tối đa 100 | 422 |
| BR-10 | Mọi mutation ghi audit `sample.product_created/updated/deleted` với snapshot before/after, cùng transaction | — |
| BR-11 | Ràng buộc DB: `sku` unique và uppercase; `price >= 0`; `status` thuộc tập cho phép | Integrity error → lỗi nghiệp vụ |

## 5. Permissions

| Permission | Endpoint |
|---|---|
| `sample:read` | `GET /sample/products`, `GET /sample/products/{product_id}` |
| `sample:create` | `POST /sample/products` |
| `sample:update` | `PATCH /sample/products/{product_id}` |
| `sample:delete` | `DELETE /sample/products/{product_id}` |

## 6. Schema / ERD

Bảng `sample_products`: `id` (UUID PK), `sku` (String 64, unique, CHECK `sku = upper(sku)`), `name` (String 200, index),
`description` (Text, nullable), `status` (String 20, CHECK in `active`,`inactive`), `price` (Numeric 12,2, CHECK ≥ 0),
`version` (Integer, optimistic lock), `created_at`, `updated_at`.

Nguồn: `backend/app/domains/sample/models.py`; migration `backend/migrations/versions/20261116_0001_initial_schema.py`.

```mermaid
erDiagram
    SAMPLE_PRODUCTS {
        uuid id PK
        string sku UK
        string name
        text description
        string status
        numeric price
        int version
        timestamptz created_at
        timestamptz updated_at
    }
```

Cơ chế version: `__mapper_args__ = {"version_id_col": version}` làm SQLAlchemy thêm `WHERE version = :old` khi UPDATE.

## 7. API

Path tương đối `/api/v1`. Router: `backend/app/domains/sample/router.py`. Prefix: `/sample/products`.

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/sample/products` | `sample:read` | 200 `Page[ProductRead]` | 422 `INVALID_SORT`, 401, 403 |
| GET | `/sample/products/{product_id}` | `sample:read` | 200 `ProductRead` | 404 `PRODUCT_NOT_FOUND`, 422 (UUID sai) |
| POST | `/sample/products` | `sample:create` | 201 `ProductRead` | 409 `SKU_TAKEN`, 422, 403 |
| PATCH | `/sample/products/{product_id}` | `sample:update` | 200 `ProductRead` | 409 `STALE_VERSION`, 409 `SKU_TAKEN`, 404, 422 |
| DELETE | `/sample/products/{product_id}` | `sample:delete` | 204 | 409 `PRODUCT_ACTIVE`, 404 |

Query list: `q` (≤100, tìm theo SKU hoặc tên), `status` (`active`|`inactive`), `sort`, `page`, `page_size`.

Mẫu tạo (đúng `ProductCreate`):

```json
{ "sku": "kb-001", "name": "Bàn phím cơ", "description": "", "status": "active", "price": "1250000.00" }
```

Kết quả: `sku` trả về `KB-001`. `price` là chuỗi `"1250000.00"`.

Mẫu PATCH (đúng `ProductUpdate`, `version` bắt buộc):

```json
{ "version": 1, "status": "inactive", "price": "10.00" }
```

Mẫu `ProductRead`: `id`, `sku`, `name`, `description`, `status`, `price` (chuỗi), `version`, `created_at`, `updated_at`.

Mẫu lỗi trùng SKU: `409` với `details` chứa `field: "sku"` (theo mô tả docs-brief); frontend ánh xạ lên field.

## 8. UI states

| Route | Mô tả | Permission hiển thị |
|---|---|---|
| `/sample/products` | Danh sách, tìm kiếm (`q` trên URL), lọc status, sắp xếp, phân trang | `sample:read` |
| `/sample/products/new` | Form tạo | `sample:create` |
| `/sample/products/$productId` | Chi tiết; nút Sửa/Xóa theo quyền | `sample:read` |
| `/sample/products/$productId/edit` | Form sửa với `version` hiện tại | `sample:update` |

| Trạng thái | Danh sách | Chi tiết/Form |
|---|---|---|
| Loading | Skeleton (`LoadingState`) | `LoadingState` |
| Empty | "Chưa có dữ liệu" | — |
| Error | `ErrorState` + Thử lại | `ErrorState` |
| Forbidden | `ForbiddenState` (gọi trực tiếp URL) | `ForbiddenState` |
| Not found | — | `NotFoundState` |
| Duplicate SKU | — | Lỗi gắn vào field SKU ("Mã SKU đã tồn tại") |
| Stale version | — | Toast/refetch: "Dữ liệu đã được người khác cập nhật" |
| Delete | — | `ConfirmDialog` nêu rõ SKU và tên; nút Xóa chỉ bật khi `inactive` |

Form (`product-form.tsx`): SKU, Tên sản phẩm, Giá, Trạng thái, Mô tả; validation client mirror API; lỗi server
ánh xạ qua `applyServerErrors`.

## 9. Error cases

| Tình huống | Mã | HTTP |
|---|---|---|
| SKU trùng | `SKU_TAKEN` | 409 |
| Version cũ khi sửa | `STALE_VERSION` | 409 |
| Xóa khi đang active | `PRODUCT_ACTIVE` | 409 |
| Không tồn tại | `PRODUCT_NOT_FOUND` | 404 |
| Sort không hợp lệ | `INVALID_SORT` (trong `VALIDATION_ERROR`) | 422 |
| Giá âm / sai định dạng | `VALIDATION_ERROR` | 422 |
| Không có quyền | `FORBIDDEN` | 403 |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_sample_products_api.py` | `test_full_crud_flow_with_audit`, `test_duplicate_sku_conflict`, `test_invalid_price_and_fields`, `test_stale_version_conflict`, `test_active_product_cannot_be_deleted`, `test_sort_filter_and_pagination`, `test_unauthorized_read_and_mutation`, `test_empty_list` |
| Unit | `backend/tests/unit/test_sample_service_unit.py` | `test_schema_normalises_sku_and_rejects_negative_price`, `test_create_records_audit_and_commits`, `test_duplicate_sku_rolls_back`, `test_update_requires_current_version`, `test_delete_only_inactive`, `test_missing_product` |
| Integration | `backend/tests/integration/test_persistence_integration.py` | `test_db_rejects_negative_price_and_lowercase_sku`, `test_db_enforces_unique_sku` |
| FE component | `frontend/src/features/sample/components/product-form.test.tsx` | `validates required fields and price format before submitting`, `submits valid values`, `maps server field errors onto inputs`, `shows a form-level message for non-field errors` |
| FE unit | `frontend/src/lib/format.test.ts` | `formats decimal strings without float rounding` |
| E2E | `frontend/e2e/sample-products.spec.ts` | `sample product: create → search → detail → update → delete, with audit`; `a viewer cannot mutate products (UI hides actions, direct URL is forbidden)` |
| Contract | `make check-frontend` | SDK drift (`git diff --exit-code`) |

## 11. Acceptance criteria (spec §10.7)

- [x] Create → list/search → detail → update → delete → `sample product: create → search…` (E2E desktop)
- [x] Duplicate SKU conflict → `test_duplicate_sku_conflict`; E2E hiển thị lỗi trên field
- [x] Invalid price → `test_invalid_price_and_fields`
- [x] Unauthorized read/mutation → `test_unauthorized_read_and_mutation`; E2E viewer
- [x] Audit khớp → `test_full_crud_flow_with_audit`; E2E tìm `sample.product_deleted`
- [x] Empty/error/loading → `test_empty_list` (API), `DataTable` tests (`data-table.test.tsx`)
- [x] Generated SDK khớp API → `make check-frontend` (chạy local; chưa có GitHub Actions run)

## 12. ADR liên quan

- [ADR-0001 Modular monolith](../../adr/0001-modular-monolith.md)
- [ADR-0002 SQLAlchemy async](../../adr/0002-async-sqlalchemy-vs-sqlmodel.md)
- [ADR-0005 Generated SDK](../../adr/0005-generated-sdk.md)
- [ADR-0008 Security/tenant](../../adr/0008-security-tenant-policy.md)

## 13. Hướng dẫn dùng module này làm mẫu

Đọc theo thứ tự: `schemas.py` → `models.py` → `repository.py` → `service.py` → `router.py` → `dependencies.py` →
`__init__.py` (backend); `api/products-api.ts` → `components/product-form.tsx` → `pages/` → `index.ts` (frontend).
Xem [tutorial tạo module đầu tiên](../../getting-started.md#5-tutorial-tạo-module-đầu-tiên) để làm lại các bước tương tự.

## 14. Giới hạn đã biết

- Không có danh mục, tồn kho, hay quyền theo từng sản phẩm.
- Chuỗi UI của trang sample còn inline tiếng Việt, chưa có trong `lib/i18n.ts`.
- Bảng `sample_products` không có `deleted_at`; xóa là hard delete khi inactive.
