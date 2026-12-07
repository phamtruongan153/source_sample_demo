# TASK-001: Bootstrap scope guard (rulesets, docs, template)

| Mục | Nội dung |
|---|---|
| Người thực hiện | AnPNT |
| Người giao / duyệt | leader |
| Branch | `scope-admin/TASK-001-AnPNT-scope-guard` |
| Trạng thái | active |

## Mục tiêu
Đưa cơ chế scope guard vào repo: hook, pre-commit, pre-push, CI `scope-check`, ruleset GitHub, docs và template task.

## Tiêu chí hoàn thành
- [ ] PR được Leader duyệt qua CODEOWNERS
- [ ] Ruleset trong `.github/rulesets/` đã áp dụng (evaluate rồi active)
- [ ] `make scope-test` pass

## Phạm vi được sửa
| Đường dẫn | Lý do |
|---|---|
| `.github/rulesets/**` | Ruleset GitHub cho develop, staging/main, tên nhánh |
| `docs/scope-guard.md` | Tài liệu quy trình |
| `Makefile`, `.gitignore` | Target `hooks`, `scope-test`, `scope-check`; bỏ qua `.active-task` |
| `tasks/_template/**` | Template task |

## Vùng cấm
| Đường dẫn | Lý do |
|---|---|
| `backend/**`, `frontend/**`, `infrastructure/**` | Không liên quan task này |

## Lịch sử thay đổi phạm vi
| Version | Ngày | Người yêu cầu | Người duyệt | Thay đổi | Lý do |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | AnPNT | leader | khởi tạo | đưa cơ chế scope guard vào repo |
