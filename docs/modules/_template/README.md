# Module `<tên-module>`

> Skeleton theo spec §18. Copy thư mục `docs/modules/_template/` thành `docs/modules/<domain>/README.md`
> rồi điền. Xóa hướng dẫn in nghiêng sau khi điền. Mỗi mục phải có nội dung thật hoặc ghi rõ
> "chưa có" — không để placeholder.

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/<domain>/`, `frontend/src/features/<domain>/` |
| Trạng thái | Draft \| Implemented \| Verified (ghi bằng bằng chứng test) |
| Owner | *(ví dụ: BE Owner / FE Owner)* |
| ADR liên quan | *(liệt kê link tới `docs/adr/`)* |
| Cập nhật lần cuối | YYYY-MM-DD |

## 1. Mục tiêu

*Module giải quyết vấn đề gì, cho ai. 2–3 câu.*

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi (out of scope) |
|---|---|
| | |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | | | |

## 4. Business rules

*Đánh số (BR-01…). Mỗi rule có mã lỗi tương ứng nếu vi phạm.*

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | | |

## 5. Permissions

| Permission | Endpoint/hành động | Ghi chú |
|---|---|---|
| `<resource>:<action>` | | |

Nguồn sự thật: `backend/app/domains/roles/catalogue.py`.

## 6. Schema / ERD

*Liệt kê bảng, ràng buộc (UNIQUE, CHECK, FK, index) và migration. Thêm ERD mermaid nếu có quan hệ.*

```mermaid
erDiagram
```

## 7. API

Path tương đối với `/api/v1`. Theo [API standard](../../api-standard.md).

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/...` | `...:read` | 200 | 401, 403, 422 |

## 8. UI states

| Màn hình/route | Loading | Empty | Error | Forbidden | Success |
|---|---|---|---|---|---|
| `/...` | | | | | |

Checklist đầy đủ: [UI quality](../../ui-quality.md).

## 9. Error cases

| Mã lỗi | HTTP | Khi nào | Hiển thị cho người dùng |
|---|---|---|---|
| `...` | | | |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_<domain>_api.py` | |
| Unit | `backend/tests/unit/` | |
| Integration | `backend/tests/integration/` | |
| E2E | `frontend/e2e/` | |

## 11. Acceptance criteria

*Mỗi tiêu chí là một điều kiện kiểm chứng được, ánh xạ tới test ở mục 10.*

- [ ] AC-01: ... → `test_...`
- [ ] Negative: thiếu permission trả 403 → `test_...`
- [ ] Audit: mutation ghi đúng actor/action/resource → `test_...`

## 12. ADR liên quan

- ADR-NNNN (thay bằng link `../../adr/NNNN-slug.md` khi có ADR thật)

## Checklist trước khi đánh dấu Verified

- [ ] Mọi path, permission và mã lỗi trong tài liệu có trong code (grep được)
- [ ] Mỗi mục acceptance có test tương ứng đã chạy xanh
- [ ] Mutation có audit; response không lộ password/hash/token
- [ ] Frontend: đủ state loading/empty/error/forbidden/success; viewport 375 px kiểm tra
- [ ] Module không import internals domain khác (checker BE5/FE2 xanh)
- [ ] Liên kết trong tài liệu đều trỏ tới file tồn tại
