# {{TASK_ID}}: Test plan

Lưu thành `tasks/{{TASK_ID}}/{{TASK_ID}}_testplan.md`. PR vào `staging` và `main` bị chặn nếu thiếu file này,
còn mục chưa tick, hoặc không có dòng `Kết quả: ĐẠT`.

## Phạm vi kiểm thử
- Môi trường: DB trống, migrate từ đầu
- Chức năng thuộc task: ...

## Ca kiểm thử
- [ ] Happy path: ... (lệnh/bước, kết quả mong đợi)
- [ ] Negative path: ...
- [ ] Phân quyền (nếu áp dụng): ...
- [ ] Migration lên/xuống trên DB trống (nếu có đổi schema)

## Bằng chứng
- CI run: ...
- Ghi chú: ...

Kết quả: CHƯA ĐẠT
