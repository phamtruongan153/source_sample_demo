# TASK-003: Test plan

## Phạm vi kiểm thử
- Môi trường: DB trống, migrate từ đầu (job `fresh-db-migrate`)
- Cổng mới: `testplan`, `pm-approval`, `fresh-db-migrate`, `e2e` bắt buộc cho develop

## Ca kiểm thử
- [x] `node --test scripts/gates/*.test.js` (15 test) pass cục bộ
- [x] Các bước của `fresh-db-migrate` chạy trong Docker (Python 3.12, uv 0.11.19, Postgres 17 trống): upgrade, alembic check, seed hai lần (lần hai tạo 0), downgrade base, upgrade, check đều thành công
- [x] `actionlint` không báo lỗi trên `ci.yml` và `gate-checks.yml`; `node --test scripts/gates/*.test.js` pass 15/15 trên Node 22
- [x] `check-testplan.js` chạy trên bản sao có commit thật so với `origin/develop`: chặn khi Test plan chưa đạt, qua khi đạt
- [x] `check-pm-approval.js` với review thật của PR #5: exit 1 vì chưa có `trunght` approve
- [x] CI: `fresh-db-migrate` pass trên GitHub Actions với PR có đích `main` (27 giây, run 48228196868); với đích `develop` được bỏ qua đúng thiết kế
- [x] CI: `testplan` chạy được và fail đúng lý do khi Test plan còn mục chưa tick (run 48228197079). Chưa quan sát trường hợp pass trên GitHub
- [x] CI: `pm-approval` chạy được và fail đúng lý do khi `trunght` chưa approve (run 48228197079). Chưa quan sát trường hợp pass sau khi PM approve commit cuối
- [ ] `pm-approval` chạy lại và cập nhật khi có review mới (sự kiện `pull_request_review`)
- [ ] Hook `ai: verify-only` chặn AI trên develop/staging (cần áp thay đổi trong file khóa trước)
- [ ] Ruleset đã áp lên GitHub, `gh api repos/{owner}/{repo}/rulesets` khớp file trong repo

## Bằng chứng
- CI run: PR #7 (đích develop) pass đủ `scope`, `backend`, `frontend`, `contract-drift`, `security`, `structure-architecture`, `e2e`. Các job cổng mới được quan sát qua PR #6 (đích main, đã đóng)
- Ghi chú: các mục chưa tick cần quan sát được trên PR thật trước khi đổi kết quả

Kết quả: CHƯA ĐẠT
