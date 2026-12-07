# Template management (Copier)

> Cập nhật: 2026-11-16. Trạng thái: **v0.1, chưa có release tag chính thức**. AC-01 (generate hai dự án) và
> AC-11 (update giữa hai release) **chưa được thực hiện đầy đủ**; xem mục [Trạng thái xác minh](#11-trạng-thái-xác-minh).

## 1. Mục đích

Sinh một dự án mới từ template (`copier copy`) và sau này cập nhật nền tảng chung (`copier update`) mà không ghi đè
business code. Thiết kế chi tiết và lý do chọn: [ADR-0007](./adr/0007-copier-and-shared-packages.md).

## 2. Thiết kế

### 2.1 Template là repo chạy được

Repo template có thể tự chạy: `make setup`, `make dev`, `make check`. Mọi file source là file thật, không phải file
`.jinja` chỉ để render. Chỉ những file cần thay giá trị theo dự án mới dùng Jinja.

### 2.2 Vì sao không dùng `.jinja` cho toàn bộ file

Copier loại trừ file theo `_exclude` trước khi render. Thử nghiệm đã xác nhận (theo docs-brief): **một file nằm trong
`_exclude` thì cả bản `.jinja` tương ứng của nó cũng bị loại**. Vì vậy các file không cần render được giữ là file
thường và không đặt trong `_exclude` (trừ khi cần loại trừ hẳn, như `.env`).

Hệ quả: đổi một file thành `.jinja` chỉ để render có thể làm nó biến mất khỏi output nếu file đó cũng nằm trong `_exclude`.
Khi thêm file mới, kiểm tra cả hai dạng (có và không có `.jinja`) trong output.

### 2.3 Identity task

`copier.yml` khai báo `_tasks` chạy `scripts/apply_project_identity.py` với **argument list** (không qua shell):

```bash
python3 scripts/apply_project_identity.py --name "<project_name>" --slug "<project_slug>" \
  --locale "<default_locale>" --timezone "<timezone>"
```

Script này:

- Validate input (slug kebab-case ≤ 50 ký tự; tên 1–100 ký tự, không có `"`, `\`, `<`, `>`, `` ` ``, `$`, xuống dòng;
  locale thuộc `vi|en`; timezone là IANA hợp lệ). Sai thì thoát với thông báo lỗi.
- Chỉ ghi các vị trí được allowlist:
  - `backend/app/core/project.py`
  - `frontend/src/config/project.ts`
  - `.env.example`: `APP_NAME`, `COMPOSE_PROJECT_NAME`
  - `frontend/index.html`: `<title>`, `<html lang>`
  - `README.md`: dòng H1
- Idempotent: chạy hai lần cho kết quả giống nhau.
- Không đụng business code.

Copier chạy task cần `--trust`. Chỉ dùng `--trust` với template đã được review và tag xác định.

### 2.4 Answers file

`.copier-answers.yml` (tạo từ `{{_copier_conf.answers_file}}.jinja`) lưu input và phiên bản template. **Không chứa
secret**. Mật khẩu và secret không bao giờ là Copier answer; `make setup` sinh chúng cục bộ.

`copier.yml` có `_skip_if_exists: [.env]` và `.env` nằm trong `_exclude`, nên `.env` cục bộ không bị ghi đè.

## 3. Inputs

Nguồn: `copier.yml`.

| Input | Bắt buộc / mặc định | Kiểu / lựa chọn | Quy tắc |
|---|---|---|---|
| `project_name` | Bắt buộc | str, 1–100 ký tự | Tên hiển thị |
| `project_slug` | Mặc định: `project_name` lowercase, space → `-` | str, kebab-case | Regex `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`; dùng cho compose project, `APP_NAME`, tên service |
| `organization` | `LIFT-SOFTWARE-VIETNAM` | str | Chỉ dùng trong tài liệu, không hard-code trong pipeline |
| `default_locale` | `vi` | `vi` \| `en` | Locale mặc định UI |
| `timezone` | `Asia/Ho_Chi_Minh` | IANA | Múi giờ hiển thị mặc định |
| `authentication` | `local` | `local` (duy nhất) | SSO chưa được chọn ở v0.1 |
| `deployment_profile` | `local` | `local` \| `gcp` | Profile tài liệu/pipeline tham chiếu |
| `gcp_region` | `asia-southeast1` | str | Chỉ hỏi khi `deployment_profile == gcp`; không chứa credential |

Không có input cho: `include_sample`, optional modules, password, secret, project ID, service account key.

Yêu cầu phiên bản Copier: `_min_copier_version: "9.4"`.

## 4. Lệnh

### 4.1 Sinh dự án mới

Lệnh tham chiếu (cần release tag thực; hiện chưa có tag):

```bash
uvx copier copy --trust --vcs-ref vX.Y.Z \
  gh:LIFT-SOFTWARE-VIETNAM/liftsoft-fullstack-template ./my-project
cd my-project
make setup
make dev
```

Khi chạy, Copier sẽ hỏi các input ở mục 3. Đường dẫn `gh:<org>/<repo>` cần thay bằng repo thật của tổ chức.

Chạy từ đường dẫn cục bộ để thử nghiệm template chưa push:

```bash
uvx copier copy --trust --vcs-ref HEAD /path/to/liftsoft-fullstack-template /tmp/scratch-project
```

Ghi chú: khi thử nghiệm, dùng thư mục scratch ngoài repo, không ghi vào repo làm việc.

### 4.2 Cập nhật dự án đã sinh

```bash
cd my-project
git switch -c chore/template-update-vX.Y.Z   # branch sạch
git tag pre-template-update-$(date +%Y%m%d)   # điểm quay lui
uvx copier update --trust --vcs-ref vX.Y.Z
git diff --stat
# review diff và conflict, chạy gates
make check && make test && make e2e
```

Xem [quy trình nâng cấp](#9-quy-trình-nâng-cấp-upgrade-procedure) cho chi tiết.

## 5. Release, tag, SemVer, changelog

| Thành phần | Quy ước |
|---|---|
| Tag | `vMAJOR.MINOR.PATCH` trên commit đã qua CI |
| SemVer | MAJOR: thay đổi phá vỡ (contract, cấu trúc, input Copier); MINOR: tính năng tương thích ngược; PATCH: fix và security |
| Changelog | Nhóm `Added`, `Changed`, `Fixed`, `Security`, `Breaking` theo release |
| Compatibility matrix | Bảng template version ↔ version Python/Node/Postgres/Copier (mục 6) |
| Owner duyệt release | Template Owner/Tech Lead |

Hiện trạng: **chưa có CHANGELOG.md ở repo root** và **chưa có tag**. `scripts/check-structure.sh` yêu cầu
`CHANGELOG.md` và `README.md`; hai file này còn thiếu, nên `make check-structure` sẽ báo lỗi cho đến khi được thêm.

## 6. Compatibility matrix (v0.1)

Nguồn: `backend/pyproject.toml`, `backend/uv.lock`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, `compose.yml`.

| Thành phần | Phiên bản | Ghi chú |
|---|---|---|
| Python | 3.12 | `python:3.12-slim` (backend Dockerfile) |
| uv | 0.11.19 | `UV_VERSION` trong CI và Dockerfile |
| FastAPI | 0.163.1 | |
| SQLAlchemy / asyncpg / Alembic | 2.1.8 / 0.32 / 1.20.1 | |
| PostgreSQL | 17 | `postgres:17-alpine` |
| Node.js | 22 | CI `NODE_VERSION`; Dockerfile `node:22-alpine` |
| pnpm | 11.22.0 | `packageManager` trong `package.json` |
| React / Vite / TypeScript | 19.3 / 8.3 / ~6.0.3 (lock 6.0.3) | TS pin major 6 — xem ADR-0004 |
| Nginx | 1.27 | Gateway và frontend runtime |
| Copier | ≥ 9.4 | `_min_copier_version` |

## 7. Shared packages policy (spec §16.2)

| Loại | Trạng thái v0.1 | Điều kiện để tách |
|---|---|---|
| Template (scaffold, module, docs) | Có | — |
| Shared Python package | **Chưa tách** | ≥ 2 dự án dùng thực tế; interface ổn định; semver |
| Shared TS package (tokens, util) | **Chưa tách** | Như trên; không chứa business feature |
| Shared CI workflow | **Chưa có** | Pin ref đã duyệt; cập nhật qua PR |

Mỗi dự án pin phiên bản shared tương thích; không tự động nâng khi release template mới. Quyết định: ADR-0007.

## 8. Owners

| Vai trò | Trách nhiệm (theo spec §20) |
|---|---|
| Template Owner/Tech Lead | Kiến trúc, ADR, dependency và security, phê duyệt release |
| BE Owner | Backend domain, DB, security implementation |
| FE Owner | Frontend, design system, SDK integration |
| QA Lead | Ma trận nghiệm thu, test gate, pilot/regression |
| DevOps Owner | Profile GCP, IAM, CI/CD, migration, monitoring, restore |
| Project Owner | Chọn phiên bản adopt, cấu hình riêng, phê duyệt rollout |

## 9. Quy trình nâng cấp (upgrade procedure)

Áp dụng cho dự án đã sinh từ template. Thực hiện trên branch sạch.

1. **Đọc release note** của phiên bản đích: Breaking, Migration guide, Security.
2. **Backup điểm hiện tại**: commit sạch và tag `pre-template-update-<date>`.
3. **Chạy update**: `uvx copier update --trust --vcs-ref vX.Y.Z`. Copier sẽ merge thay đổi của template với thay đổi
   của dự án (three-way merge) và đánh dấu conflict.
4. **Review diff**: đặc biệt `copier.yml`, `scripts/`, `infrastructure/`, `.github/workflows/`, `backend/migrations/`.
   Không chấp nhận merge tự động trên file business (`features/`, `domains/` đã customize).
5. **Xử lý conflict** thủ công; giữ business code của dự án.
6. **Chạy gates**: `make check`, `make test`, `make e2e`, và build image runtime. Migration mới phải chạy được trên DB
   đã có dữ liệu (migrate từ release trước).
7. **Đính kèm evidence** vào PR: diff summary, log các gate.
8. **Leader review** rồi merge. Không tự update production ngoài approval.

Dự án đã customize sâu: áp patch thủ công theo release note thay vì `copier update` toàn bộ.

Rollback: revert commit update, hoặc `copier update --vcs-ref <tag trước>` và kiểm tra lại gates.

Security patch: áp dụng theo mức độ nghiêm trọng, có advisory. Không đợi release lớn.

## 10. Limitations (v0.1)

| Giới hạn | Hệ quả | Hướng xử lý |
|---|---|---|
| Không có toggle `include_sample` | Dự án không cần sample vẫn có module sample | Xóa thủ công theo hướng dẫn: gỡ `backend/app/domains/sample/`, `frontend/src/features/sample/`, migration/seed liên quan, route và nav; chạy `make check` |
| Không có optional modules | Không chọn được module tùy chọn | Thêm extension khi đã release và test tương thích; không để stub giả chạy |
| `authentication` chỉ `local` | Không có SSO trong generator | Extension theo ADR-0003 |
| Chưa có release tag | Không thể pin version chính thức | Tag sau khi AC-01, AC-08 có evidence |
| AC-11 chưa chạy | Chưa kiểm chứng update giữa hai release | Thực hiện trước khi công bố v1.0 |
| Identity task rewrite file theo regex | Thay đổi cấu trúc file identity có thể làm task báo lỗi "anchor not found" | Giữ nguyên định dạng các dòng được allowlist |
| `--trust` bắt buộc | Chạy task có code | Review template trước khi dùng |

## 11. Trạng thái xác minh

| Mục | Trạng thái (2026-11-16) |
|---|---|
| Identity script validate và ghi file | Đã kiểm trong quá trình phát triển (theo docs-brief); chạy lại trước release |
| Excluded plain file không sinh bản `.jinja` | Đã xác nhận bằng thử nghiệm (docs-brief) |
| Copier copy từ tag | **Chưa** (chưa có tag) |
| Copier update giữa hai release (AC-11) | **Chưa thực hiện** |
| Generate hai dự án khác tên/config (AC-01) | **Chưa thực hiện** đầy đủ |
| GitHub Actions run | **Chưa xác nhận** trên remote |

## Liên quan

- [ADR-0007](./adr/0007-copier-and-shared-packages.md)
- [Getting started](./getting-started.md)
- [Deployment](./deployment.md)
- Spec §16 (Project generator) và §15.1 (AC-01, AC-11)
