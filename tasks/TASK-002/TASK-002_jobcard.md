# TASK-002: Thay owner/approver giả bằng tài khoản thật

| Mục | Nội dung |
|---|---|
| Người thực hiện | phamtruongan153 |
| Người giao / duyệt | phamtruongan153 |
| Branch | `scope-admin/TASK-002-real-owners` |
| Trạng thái | active |

## Mục tiêu
CODEOWNERS và `scope.config.json` đang dùng tên giả (`@leader`, `@db-owners`, `@devops`, `leader`, `db-owner`, `devops`). Thay bằng tài khoản GitHub thật `phamtruongan153` để "Require review from Code Owners" và kiểm tra `approved_by` có hiệu lực.

## Tiêu chí hoàn thành
- [ ] `.github/CODEOWNERS` không còn `@leader`, `@db-owners`, `@devops`
- [ ] `scope.config.json`: `defaultApprovers` và `approvers` dùng `phamtruongan153`
- [ ] `TASK-001_scope.json`: `approved_by` dùng `phamtruongan153`
- [ ] `make scope-test` và `make scope-check` pass

## Phạm vi được sửa (khớp với `TASK-002_scope.json`)
| Đường dẫn | Lý do |
|---|---|
| `.github/CODEOWNERS` | thay owner giả |
| `scope.config.json` | thay approvers |
| `tasks/TASK-001/TASK-001_scope.json` | `approved_by` cũ không còn khớp approvers |

## Vùng cấm (file / thư mục)
| Đường dẫn | Lý do |
|---|---|
| `backend/app/**`, `backend/migrations/**` | không liên quan |
| `frontend/**`, `infrastructure/**` | không liên quan |

## Vùng code bị khóa trong file được sửa (`locked_regions`)
Không có.

## File dùng chung (cần người duyệt mới được sửa)
- `backend/app/core/**`, `backend/app/shared/**`, `backend/app/db/**`, `backend/migrations/**`, `frontend/src/lib/**`, `frontend/src/components/**`

## Lịch sử thay đổi phạm vi
| Version | Ngày | Người yêu cầu | Người duyệt | Thay đổi | Lý do |
|---|---|---|---|---|---|
| 1 | 2026-12-08 | phamtruongan153 | phamtruongan153 | khởi tạo | tên giả làm Code Owner review không thỏa được |
