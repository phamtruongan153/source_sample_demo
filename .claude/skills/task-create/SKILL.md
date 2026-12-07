---
name: task-create
description: Tạo task mới (job card + file phạm vi {task_id}_scope.json + .active-task), gồm file được sửa, vùng cấm và đoạn code bị khóa. Bắt buộc dùng khi bắt đầu một task, thay cho prompt tự do. Dùng khi người dùng nói "tạo task", "làm task mới", "bắt đầu task TASK-xxx".
---

# task-create

Mọi thay đổi code phải thuộc một task có phạm vi rõ ràng. Hook `scope-guard` từ chối sửa file nếu chưa có task hoặc file ngoài `allow`. Chi tiết: `docs/scope-guard.md`.

## Đầu vào (hỏi lại nếu thiếu, không tự đoán)
1. `task_id` dạng `TASK-123`; tiêu đề, mô tả ngắn
2. Người thực hiện (owner) và Leader duyệt

## Các bước
1. Đọc cấu trúc repo và mô tả task, **đề xuất**:
   - `allow`: module chính + test liên quan, dạng glob (vd `backend/app/domains/orders/**`, `frontend/src/features/orders/**`, test tương ứng). Nếu đổi API: thêm `backend/openapi.json`, `frontend/src/api/generated/**`.
   - `deny`: module nhạy cảm không liên quan (vd `backend/app/domains/auth/**`).
   - `shared_requires_approval`: giữ mặc định trong `tasks/_template/scope.template.json`.
   - `locked_regions` (nếu cần): đoạn code trong file được sửa mà task KHÔNG được đụng: `{ "file", "symbol": "<regex dòng mở hàm/class>", "reason" }` hoặc `{ "file", "start": "<regex>", "end": "<regex>", "reason" }`.
2. **Hiển thị đề xuất và chờ người dùng xác nhận/chỉnh.** Phạm vi càng hẹp càng tốt; không dùng `**` hay `backend/**`.
3. Tạo `tasks/<task_id>/<task_id>_jobcard.md` theo `tasks/_template/jobcard.template.md`.
4. Ghi `tasks/<task_id>/<task_id>_scope.json` theo `tasks/_template/scope.template.json` (hệ thống hỏi người dùng xác nhận khi ghi file này, đó là bước duyệt).
5. Ghi `.active-task` chứa đúng `<task_id>`.
6. Tóm tắt phạm vi, vùng cấm, vùng khóa và cách xin mở rộng (`task-update`).

## Branch
`*_scope.json` bị pre-commit và CI khóa với người thường. Tạo task chỉ commit được trên `scope-admin/<task_id>-<slug>`, mở PR riêng để Leader duyệt và merge **trước** khi member làm trên `feature/<task_id>-<slug>`.

## Không làm
- Không sửa file ngoài `tasks/<task_id>/` và `.active-task` trong skill này.
- Không đặt `allow` rộng.
