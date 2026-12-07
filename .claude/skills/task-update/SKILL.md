---
name: task-update
description: Mở rộng/thu hẹp phạm vi sửa code của task, thêm file dùng chung (vd frontend/src/lib/date.ts) kèm người duyệt, thêm/bỏ vùng code khóa, hoặc đóng task. Dùng khi hook scope-guard từ chối mà việc sửa là cần thiết, hoặc khi người dùng nói "thêm quyền sửa", "mở rộng phạm vi", "cập nhật scope", "đóng task".
---

# task-update

Chỉ dùng khi **người dùng (Leader)** yêu cầu hoặc đồng ý. AI không tự gọi skill này để vượt rào sau khi bị từ chối. Chạy trên branch `scope-admin/<task_id>-<slug>`.

## Đầu vào bắt buộc
1. `task_id` (mặc định `.active-task`)
2. Đường dẫn cần thêm/bỏ (đúng file, không glob rộng)
3. **Lý do** (ghi vào lịch sử và PR)
4. Nếu thuộc `shared_requires_approval`: **tên người duyệt** nằm trong `defaultApprovers`/`approvers` của `scope.config.json`, và người đó đã đồng ý.

## Các bước
1. Đọc `tasks/<task_id>/<task_id>_scope.json`.
2. Đề xuất thay đổi tối thiểu. Thay đổi lớn hoặc không liên quan task thì đề nghị tách task/PR riêng và dừng.
3. Thêm vào `extra`: `{ "path": "frontend/src/lib/date.ts", "reason": "...", "approved_by": "leader", "at": "YYYY-MM-DD" }`. Thiếu `reason`, thiếu `approved_by` hoặc người duyệt không hợp lệ thì mục bị bỏ qua.
4. Tăng `version`, thêm dòng `history`, cập nhật bảng trong `*_jobcard.md`.
5. Ghi file (hệ thống hỏi người dùng xác nhận). PR chỉ chứa thay đổi `tasks/<task_id>/**`; CODEOWNERS yêu cầu Leader duyệt.
6. Sau khi PR merge vào nhánh đích, member rebase/merge nhánh đích vào branch của mình rồi mới sửa file vừa được cấp.

## Đóng task
Đặt `"status": "done"` (PR admin chỉ đổi `tasks/<task_id>/**`). Task đã đóng không còn sửa được code nào.
