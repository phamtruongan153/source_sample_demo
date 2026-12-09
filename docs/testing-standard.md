# Testing standard

> Trạng thái: số liệu đối chiếu với code và `pytest --collect-only`, `vitest list`, `playwright test --list` ngày 2026-11-16. Trạng thái acceptance lấy từ báo cáo xác minh `plans/261116-1555-liftsoft-fullstack-template/verification-notes.md` (cùng ngày).

Tài liệu này quy định các tầng test, cách viết và chạy, fixture, quality gate và ma trận nghiệm thu AC-01..AC-12. Mọi trạng thái trong ma trận được ghi đúng mức bằng chứng hiện có, không làm tròn lên.

## Contents

- [Tháp test và số liệu](#tháp-test-và-số-liệu)
- [Fixture và dữ liệu test](#fixture-và-dữ-liệu-test)
- [Quy ước đặt tên](#quy-ước-đặt-tên)
- [Cách chạy từng tầng](#cách-chạy-từng-tầng)
- [E2E conventions](#e2e-conventions)
- [Quality gate](#quality-gate)
- [Release acceptance matrix](#release-acceptance-matrix)

## Tháp test và số liệu

| Tầng (spec §15) | Phạm vi | Công cụ | Vị trí | Số lượng hiện tại |
|---|---|---|---|---|
| BE unit | Quy tắc service, validation, logic phân quyền bằng fake repository | pytest | `backend/tests/unit/` | 19 |
| BE integration | Query SQLAlchemy async, constraint, transaction, migration trên PostgreSQL thật | pytest | `backend/tests/integration/` | 7 |
| API | Request/response, envelope lỗi, auth, RBAC, negative security | pytest + httpx (`ASGITransport`) | `backend/tests/api/` | 59 |
| FE unit/component | Form, UI theo quyền, trạng thái, xử lý lỗi | Vitest + Testing Library | `frontend/src/**/*.test.ts(x)` | 27 test case |
| FE E2E | Đăng nhập, CRUD, quyền, phiên hết hạn | Playwright | `frontend/e2e/` | 5 test × desktop, 1 test `@mobile` × mobile = 6 lần chạy |
| Architecture | Import boundary BE/FE | `scripts/check_architecture.py` + unittest | `scripts/tests/` | 14 self-test |
| Contract | Drift OpenAPI và SDK | `make generate-client` + `git diff --exit-code` | CI job `contract-drift` | Kiểm tra diff, không có test case |
| Security | Scan secret, dependency, container | gitleaks, pip-audit, pnpm audit, Trivy | CI job `security` | Xem [security](security.md#quét-bảo-mật-trong-ci) |

Tổng backend: **85 test** (19 + 7 + 59), đã xác nhận bằng `uv run pytest --collect-only -q`.

Ghi chú số liệu:

- **Vitest**: `pnpm test` chạy 27 test case trong 6 file (một `it.each` sinh 6 case nên `vitest list` đếm ít hơn).
- **Playwright**: 5 khai báo `test()` ở `auth.spec.ts` và `sample-products.spec.ts`. Project `mobile` chỉ chạy test có tag `@mobile`, nên tổng là 6 lần chạy (`playwright test --list`).
- **Coverage**: báo cáo xác minh ghi 85 % line coverage với PostgreSQL 15 cục bộ. CI đặt ngưỡng `--cov-fail-under=80`. Con số 85 % chưa được chạy lại trong tài liệu này.

Quy tắc tầng (spec §15):

- Logic nghiệp vụ mới phải có unit test với fake repository. Nếu test đó cần DB để kiểm tra constraint, đẩy xuống integration.
- Mọi endpoint mới có ít nhất: happy path, 401 khi không có session, 403 khi thiếu quyền, và validation (422) khi có input sai.
- Auth, RBAC và transaction là nơi bắt buộc có positive và negative test, bất kể coverage.

## Fixture và dữ liệu test

Test chạy trên **PostgreSQL thật**, không mock DB (`backend/tests/conftest.py`):

| Fixture | Scope | Làm gì |
|---|---|---|
| `engine` | session, autouse | Tạo engine tới `TEST_DATABASE_URL`; schema được tạo qua migration |
| `clean_db` | function, autouse | `TRUNCATE` mọi bảng với `RESTART IDENTITY CASCADE`, rồi seed catalogue permission |
| `db` | function | `AsyncSession` cho test integration |
| `outbox` | function | `MemoryMailSender`: đọc e-mail đã gửi (reset mật khẩu) |
| `app` | session | FastAPI app của template |
| `client` | function | `httpx.AsyncClient` với `ASGITransport` |
| `make_client` | function | Factory tạo client độc lập (nhiều phiên đăng nhập) |
| `create_user`, `login` | helper | Tạo user với mật khẩu test; đăng nhập và trả cookie hoặc token |
| `admin` | function | User có role `admin` sẵn sàng dùng |

Nguyên tắc:

- **Deterministic**: mỗi test bắt đầu từ bảng rỗng và catalogue đã seed. Không phụ thuộc thứ tự chạy.
- **Không dùng production data, credential hay live external API**. Mail đi qua `MemoryMailSender`.
- Mật khẩu test là chuỗi hằng số trong test, không phải secret.
- Schema tạo bằng migration từ DB rỗng (xem [database-standard](database-standard.md#migrations-workflow)). Test không dùng `create_all()`.

Môi trường DB test:

- Mặc định `TEST_DATABASE_URL` = `postgresql+asyncpg://$USER@localhost:5432/lift_one_test` (dòng trong `conftest.py`).
- Trong `compose.test.yml`, service `db` dùng `tmpfs` và `postgres:17-alpine`, nên mỗi lần chạy là DB mới.

Frontend:

- Test component dùng dữ liệu cục bộ và mock hook/transport trong test. Không gọi backend thật.
- Setup chung: `frontend/src/test-setup.ts` (jest-dom).

## Quy ước đặt tên

| Phía | Quy tắc | Ví dụ |
|---|---|---|
| Python file | `test_<chủ đề>.py`, `_api` cho API test | `test_sample_products_api.py`, `test_core_unit.py` |
| Python function | `test_<hành vi mong đợi>` | `test_login_rejects_unknown_email_with_generic_message` |
| TS file | cạnh component, `<name>.test.tsx` | `product-form.test.tsx`, `format.test.ts` |
| TS case | Mô tả hành vi bằng tiếng Việt hoặc Anh, nhất quán trong file | `submits valid values`, `maps server field errors onto inputs` |
| E2E file | `<feature>.spec.ts` trong `frontend/e2e/` | `auth.spec.ts`, `sample-products.spec.ts` |

Không đặt mã phase, mã finding hay tên audit vào tên test. Tên phải mô tả hành vi.

## Cách chạy từng tầng

Chạy trong container (đúng môi trường CI, cần Docker):

```bash
make test-backend     # pytest trên PostgreSQL 17 tmpfs, dọn volume sau khi xong
make test-frontend    # Vitest trong container
make test             # cả hai
make e2e              # dựng stack test (port 18080), chạy Playwright, dọn volume
make check-architecture
```

Chạy trực tiếp (nhanh hơn khi lặp):

```bash
# Backend: cần PostgreSQL đang chạy và TEST_DATABASE_URL trỏ tới nó
cd backend && TEST_DATABASE_URL=postgresql+asyncpg://app:<pw>@localhost:5432/lift_one_test uv run pytest -q

# Frontend
cd frontend && pnpm test                 # Vitest một lần
cd frontend && pnpm exec vitest          # watch mode

# Chạy một file hoặc một test
cd backend && uv run pytest tests/api/test_sample_products_api.py -q
cd frontend && pnpm exec vitest run src/features/sample/components/product-form.test.tsx

# E2E vào một stack đã chạy
cd frontend && E2E_BASE_URL=http://localhost:8080 E2E_ADMIN_PASSWORD='<pw>' pnpm exec playwright test
```

Coverage backend: `cd backend && uv run pytest --cov --cov-report=term-missing:skip-covered`. Ngưỡng CI: `--cov-fail-under=80`. `app/cli.py` bị loại khỏi coverage (`pyproject.toml`).

Khi chạy test ngoài Docker, phải có PostgreSQL đúng phiên bản để kết quả tương đương CI (PostgreSQL 17 theo compose). Báo cáo xác minh ghi nhận lần chạy cục bộ trên PostgreSQL 15; con số đó không thay thế lần chạy trong container.

## E2E conventions

Cấu hình: `frontend/playwright.config.ts`.

| Thiết lập | Giá trị | Lý do |
|---|---|---|
| `testDir` | `./e2e` | — |
| `retries` | `0` | Flaky test phải được sửa, không được retry che lỗi (spec §15) |
| `workers` | `1`, `fullyParallel: false` | Stack dùng chung một DB và một tài khoản admin |
| `forbidOnly` | bật khi `CI` | Ngăn `test.only` lọt vào CI |
| `trace` | `retain-on-failure` | Giữ trace khi lỗi |
| `screenshot` | `only-on-failure` | Giữ ảnh khi lỗi |
| `locale`, `timezoneId` | `vi-VN`, `Asia/Ho_Chi_Minh` | Khớp mặc định của dự án |
| Project `desktop` | Desktop Chrome | Mọi test |
| Project `mobile` | Pixel 7, `grep: /@mobile/` | Chỉ test được gắn `@mobile` |

Quy tắc viết:

- **Locator theo role và label** trước: `getByRole`, `getByLabel`. `data-testid` chỉ khi không có cách nào khác.
- **Web-first assertion**: `expect(locator).toBeVisible()`, `toHaveURL`. Không dùng `waitForTimeout` hay `sleep`.
- **Không retry** trong test. Nếu test flaky, tìm nguyên nhân (thường là thiếu chờ một trạng thái).
- Đăng nhập qua helper `login` trong `frontend/e2e/support.ts`. Helper đọc `E2E_ADMIN_EMAIL` và `E2E_ADMIN_PASSWORD`, và ném lỗi rõ ràng nếu thiếu mật khẩu.
- Test không tự tạo tài khoản admin. Tài khoản bootstrap do stack test cung cấp.

Các luồng hiện có:

| File | Test | Kiểm tra |
|---|---|---|
| `auth.spec.ts` | Sai mật khẩu | Thông báo chung, không lộ thông tin |
| `auth.spec.ts` | Chuyển hướng sau đăng nhập + đăng xuất `@mobile` | Redirect giữ đường dẫn, logout thu hồi session |
| `auth.spec.ts` | Phiên hết hạn | Quay về login |
| `sample-products.spec.ts` | CRUD sản phẩm | Tạo → tìm kiếm → chi tiết → sửa → xóa, kèm trùng SKU và bản ghi audit |
| `sample-products.spec.ts` | Viewer không sửa được | Ẩn nút, truy cập trực tiếp URL bị 403 |

Chưa có E2E tự động cho luồng reset mật khẩu qua browser và cho các màn Users, Roles, Audit, Settings (đã kiểm tra thủ công; xem ma trận).

## Quality gate

Các cổng bắt buộc (spec §15, `Makefile`, CI):

| Cổng | Lệnh | Điều kiện pass |
|---|---|---|
| Format backend | `ruff format --check .` | Không khác biệt |
| Lint backend | `ruff check .` | Không lỗi |
| Type backend | `mypy app` (strict) | Không lỗi |
| Migration | `alembic check` | Không drift |
| Test backend | `pytest --cov --cov-fail-under=80` | Tất cả pass, coverage ≥ 80 % |
| Format/lint/type frontend | `prettier --check .`, `pnpm lint`, `pnpm typecheck` | Không lỗi |
| Test frontend | `pnpm test` | Tất cả pass |
| Build frontend | `pnpm build` (CI) | Build thành công |
| Contract | `make generate-client` + `git diff --exit-code` | Không drift |
| Architecture | `check_architecture.py` + self-test | Không vi phạm; mọi self-test pass |
| E2E | `make e2e` | Tất cả pass trên desktop và mobile |

Quy tắc không được vi phạm (spec §15):

- Không giảm ngưỡng coverage để PR pass. Ngoại lệ phải được phê duyệt.
- Không skip hay xóa test bảo mật, test authorization.
- Không đánh dấu pass khi chưa quan sát được. Nếu môi trường không cho chạy, báo **BLOCKED** kèm lý do và bằng chứng.

### Điều kiện ĐẠT theo nhánh

Cấu hình trong `.github/rulesets/*.json` (áp bằng `sh .github/rulesets/apply.sh`) và các workflow `ci.yml`, `scope-check.yml`, `gate-checks.yml`. Check bị bỏ qua vì không áp dụng cho nhánh đích được GitHub coi là đạt.

| Merge vào | Check bắt buộc | Duyệt |
|---|---|---|
| `develop` | `scope`, `structure-architecture`, `backend` (unit + integration + API), `frontend`, `contract-drift`, `security`, `e2e` | 1 approval, Code Owner (Leader) |
| `staging` và `main` | Tất cả check của `develop`, thêm `fresh-db-migrate` (DB trống, migrate từ đầu, seed, hạ về base rồi lên lại), `testplan`, `pm-approval` | 2 approval, Code Owner, và PM (`trunght`) approve commit cuối |

**Test plan**: mỗi task có file đổi trong PR vào `staging`/`main` phải có `tasks/<id>/<id>_testplan.md` (mẫu: `tasks/_template/testplan.template.md`), tick hết mục và ghi `Kết quả: ĐẠT`. Task cũ chưa có Test plan được miễn trong `scripts/gates/testplan.config.json` (đọc từ nhánh đích). Chạy thử cục bộ: `node scripts/gates/check-testplan.js --base origin/staging`.

**Giới hạn đã biết**: `testplan` chỉ xét task có file đổi dưới `tasks/<ID>/`. PR không đụng `tasks/` thì check pass; việc buộc mọi PR có task do job `scope` (strict ở staging/main). File Test plan nằm trong PR nên người làm tự ghi kết quả, `pm-approval` là lớp kiểm độc lập. `e2e` và `fresh-db-migrate` chạy trên DB do CI dựng mới, không phải bản sao dữ liệu Live. Chưa có bước restore dữ liệu Live vào staging.

## Release acceptance matrix

Ma trận spec §15.1. Trạng thái dựa trên báo cáo xác minh ngày 2026-11-16. Ba mức được dùng:

- **Đã xác minh**: có kết quả chạy được ghi nhận.
- **Một phần**: có một phần bằng chứng; phần còn lại ghi rõ.
- **Chưa xác minh**: chưa có bằng chứng, hoặc đã bị chặn.

| ID | Nghiệm thu | Bằng chứng yêu cầu | Trạng thái | Chi tiết hiện tại |
|---|---|---|---|---|
| AC-01 | Generate 2 project khác tên/config từ template, không hardcode | Generator log + diff | **Đã xác minh** | Copier trên git snapshot: 2 project khác identity, chỉ 6 file identity khác nhau. Project sinh ra (en, Asia/Tokyo) pass 83 test backend và architecture check |
| AC-02 | Fresh setup theo README ≤ 30 phút | Thời gian và log trên máy DEV | **Chưa xác minh** | Chặn bởi Docker (token Docker Hub hết hạn, mọi lần pull base image đều 401). Chưa có thời gian đo |
| AC-03 | Migrate DB rỗng và bản release trước; seed chạy hai lần không trùng | Log migration và test | **Một phần** | Đã xác minh: migrate từ DB rỗng (`downgrade base` → `upgrade head`), `alembic check` sạch, seed hai lần idempotent. Chưa có bản release trước để kiểm tra nâng cấp |
| AC-04 | Login, reset, logout, revoke, CSRF hoạt động; deny đúng | API + E2E report | **Một phần** | API test bao phủ login, reset, logout, revoke, CSRF, 401/403. E2E đã pass: sai mật khẩu, redirect + logout, phiên hết hạn. Luồng reset qua browser chưa có E2E |
| AC-05 | Users, Roles, Audit, Settings chạy end-to-end; không leo thang quyền | Test + screenshot | **Một phần** | API test có cho các màn này. Đã kiểm tra thủ công trên browser (tất cả màn, cả mobile). Chưa có E2E tự động cho các màn này |
| AC-06 | Sample CRUD đầy đủ; SDK khớp API; audit đúng | API/FE/E2E evidence | **Một phần** | E2E CRUD, trùng SKU, audit pass trên môi trường cục bộ. Drift SDK pass qua `make check-frontend` cục bộ. CI chưa chạy |
| AC-07 | Checker BE/FE phát hiện import cấm có chủ đích | Test/log | **Đã xác minh** | Checker sạch; 14 self-test chứng minh checker fail khi có vi phạm |
| AC-08 | `make check`, `make test`, `make e2e`, build image pass | CI run | **Một phần** | Đã pass riêng lẻ: ruff, mypy, pytest (85), ESLint, tsc, Prettier, Vitest, vite build, `make check-architecture`. **Chưa** chạy `make test`, `make e2e`, build image trong container (BLOCKED bởi Docker) |
| AC-09 | Không lộ secret; scan xử lý theo policy | Báo cáo scanner | **Chưa xác minh** | Chưa có báo cáo gitleaks, pip-audit, pnpm audit, Trivy. `.env` đã được git-ignore (kiểm tra cấu hình, không phải scan) |
| AC-10 | Deploy staging, migration, smoke thành công; rollback app đã diễn tập | Bằng chứng deploy và rollback | **Chưa xác minh** | NOT RUN: chưa có GCP project |
| AC-11 | Cập nhật template từ v0.1 sang release kế tiếp trên sample | PR diff + test | **Chưa xác minh** | NOT RUN: cần release thứ hai có tag |
| AC-12 | Docs/ADR/README/module guide/AI rules đầy đủ, không mâu thuẫn | Leader review | **Chưa xác minh** | Đang ở bước viết tài liệu; chưa có Leader review |

Các mục NOT RUN khác: GitHub Actions CI (chưa có remote repository). Các mục này không được ghi là đã pass trong bất kỳ báo cáo nào.

Việc cần làm để đóng các mục BLOCKED: đăng nhập lại Docker Desktop, rồi chạy `make setup && make dev`, `make test`, `make e2e`. Sau đó cập nhật bảng này bằng kết quả thực tế.

## Liên quan

- [Code standards](code-standards.md) — lệnh bắt buộc và Definition of Done
- [Backend standard](backend-standard.md) — layer cần test gì
- [Frontend standard](frontend-standard.md) — test component và E2E
- [Database standard](database-standard.md) — migration test
- [Security](security.md) — negative test, release gate
- [Getting started](getting-started.md) — setup và chạy test
- [Troubleshooting](troubleshooting.md) — lỗi thường gặp khi chạy test
