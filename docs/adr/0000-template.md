# ADR-NNNN: <Tiêu đề quyết định ngắn gọn>

| Trường | Giá trị |
|---|---|
| Status | Proposed \| Accepted \| Superseded by ADR-XXXX \| Deprecated |
| Date | YYYY-MM-DD |
| Owner | <Vai trò hoặc người chịu trách nhiệm, ví dụ: Template Owner/Tech Lead> |

## Context

Vấn đề cần quyết định, ràng buộc (kỹ thuật, bảo mật, vận hành, thời gian), và bằng chứng trong repo
(đường dẫn file, số liệu đo được). Chỉ ghi những gì xác minh được.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. ... | | | |
| B. ... | | | |

## Decision

Quyết định được chọn, viết ở dạng khẳng định. Nêu rõ phạm vi áp dụng (backend, frontend, infra, template).

## Consequences and trade-offs

- Lợi ích:
- Chi phí / rủi ro chấp nhận:
- Việc phải làm kèm theo (test, tài liệu, gate CI):

## Migration and rollback

- Cách chuyển sang quyết định này (nếu thay thế hiện trạng).
- Cách hoàn tác nếu quyết định gây vấn đề, và điều kiện kích hoạt.

## References

- Spec: `LiftSoft_Fullstack_Master_Technical_Specification_v1.0.md` (mục liên quan)
- Code/config: đường dẫn tương đối từ repo root
- ADR liên quan: ADR-NNNN (đặt tên `NNNN-slug.md`, ví dụ `0009-ten-quyet-dinh.md`)

---

Quy tắc: một file = một quyết định. ADR không sửa lịch sử; thay đổi quyết định phải tạo ADR mới và
đánh dấu ADR cũ là `Superseded by`. Số thứ tự tăng dần, không tái sử dụng.
