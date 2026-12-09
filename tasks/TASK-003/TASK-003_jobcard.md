# TASK-003: Nâng điều kiện ĐẠT cho develop/staging/main

| Mục | Nội dung |
|---|---|
| Người thực hiện | phamtruongan153 |
| Người giao / duyệt | phamtruongan153 |
| Branch | `scope-admin/TASK-003-pass-gates` |
| Trạng thái | active |

## Mục tiêu
Đủ điều kiện ĐẠT theo từng nhánh: PM (`trunght`) approve ở staging/main, Test plan bắt buộc (`tasks/<id>/<id>_testplan.md`) kèm check CI, job dựng DB trống + migrate từ đầu + e2e cho staging/main, e2e bắt buộc cho develop, hook chặn AI sửa code trên develop/staging, áp ruleset lên GitHub.

## Tiêu chí hoàn thành
- [ ] `CODEOWNERS` có `@trunght` cạnh `@phamtruongan153` cho phần staging/main
- [ ] Mẫu `tasks/_template/testplan.template.md` và job CI kiểm tra Test plan cho PR vào staging/main
- [ ] Job CI dựng DB trống, chạy migration từ đầu, e2e cho PR vào staging/main
- [ ] `protect-develop.json` bắt buộc `e2e`
- [ ] Hook `scope-guard` từ chối AI sửa code khi đứng trên develop/staging
- [ ] Ruleset đã áp lên GitHub bằng `apply.sh`, kiểm tra lại bằng `gh api`
- [ ] `docs/scope-guard.md`, `docs/testing-standard.md` cập nhật theo

## Phạm vi được sửa (khớp với `TASK-003_scope.json`)
| Đường dẫn | Lý do |
|---|---|
| `.github/CODEOWNERS` | thêm PM |
| `.github/rulesets/**` | e2e cho develop, luật approval |
| `.github/workflows/**` | check Test plan, job DB trống |
| `.github/pull_request_template.md` | mục Test plan |
| `scope.config.json`, `.claude/hooks/scope-guard.js`, `scripts/scope/**` | chặn AI code trên develop/staging |
| `tasks/_template/**` | mẫu Test plan |
| `docs/scope-guard.md`, `docs/testing-standard.md` | cập nhật tài liệu |

## Vùng cấm (file / thư mục)
| Đường dẫn | Lý do |
|---|---|
| `backend/app/**`, `backend/migrations/**` | không thuộc task |
| `frontend/**` | không thuộc task |
| `infrastructure/**` | không thuộc task |

## Vùng code bị khóa trong file được sửa (`locked_regions`)
Không có.

## File dùng chung (cần người duyệt mới được sửa)
- `backend/app/core/**`, `backend/app/shared/**`, `backend/app/db/**`, `backend/migrations/**`, `frontend/src/lib/**`, `frontend/src/components/**`

## Lịch sử thay đổi phạm vi
| Version | Ngày | Người yêu cầu | Người duyệt | Thay đổi | Lý do |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | phamtruongan153 | phamtruongan153 | khởi tạo | thiếu vai PM, Test plan, DB trống cho staging/main, e2e cho develop |
