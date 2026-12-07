# ADR-0007: Copier cho vòng đời template; chưa tách shared packages ở v0.1

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

LiftSoft cần sinh nhiều dự án từ một template và, về sau, cập nhật nền tảng chung cho các dự án đã sinh mà
không ghi đè business code. Spec §16.1–§16.3 yêu cầu: input có validate, không đưa secret vào answers,
release SemVer, upgrade có diff và review, và chỉ tách shared package khi đã có ít nhất hai dự án dùng thực tế.

Bằng chứng trong repo:

- `copier.yml`: `_min_copier_version: "9.4"`, `_answers_file: .copier-answers.yml`, `_templates_suffix: .jinja`,
  `_skip_if_exists: [.env]`, `_exclude` (plans, spec, cache, `.env`), các input `project_name`, `project_slug`,
  `organization`, `default_locale`, `timezone`, `authentication` (chỉ `local`), `deployment_profile`
  (`local`|`gcp`), `gcp_region`.
- `_tasks` gọi `scripts/apply_project_identity.py` với argument list (không qua shell); script này validate
  input và chỉ ghi các vị trí identity được allowlist.
- `{{_copier_conf.answers_file}}.jinja`: template của file answers, không chứa secret.
- Lệnh chạy có `--trust` vì có task thực thi; ghi trong `copier.yml` và [template management](../template-management.md).

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. Cookiecutter | Phổ biến, đơn giản | Không có cơ chế update có diff/3-way merge cho dự án đã sinh | Không đáp ứng TPL-03 |
| B. GitHub template repository | Không cần công cụ | Không có đường nâng cấp; mỗi dự án tự kéo thay đổi | Không đáp ứng TPL-03 |
| C. Git subtree/submodule của framework | Cập nhật bằng git | Coupling chặt, khó tùy biến; xung đột khó đoán | Business code và framework lẫn trong một cây |
| D. Copier (được chọn) | Sinh và `copier update` có three-way merge; answers file; task có kiểm soát | Cần `--trust` và review task; phụ thuộc Copier | — |
| E. Shared Python/TS packages ngay từ v1 | Tái sử dụng sớm | Sớm tối ưu hóa; interface chưa ổn định | Spec §16.2: chỉ tách sau khi ≥2 dự án reuse và interface ổn định |

## Decision

- Template là một repo chạy được (`make setup`, `make dev`, `make check` trên chính nó).
- Identity của dự án (tên, slug, locale, timezone) được ghi bằng `scripts/apply_project_identity.py`, chỉ tại
  các vị trí allowlist: `backend/app/core/project.py`, `frontend/src/config/project.ts`, `.env.example`
  (APP_NAME, COMPOSE_PROJECT_NAME), `frontend/index.html` (title, lang), `README.md` (H1).
- Secret không bao giờ là Copier answer; `make setup` sinh secret cục bộ.
- v0.1 không có toggle `include_sample` và không có optional module; xem limitation trong
  [template management](../template-management.md).
- Shared packages: **chưa tách**. Chỉ xem xét sau khi có ít nhất hai dự án dùng thực tế và interface ổn định.
- Shared CI workflow: chưa có; CI nằm trong template và được cập nhật qua PR của dự án.

## Consequences and trade-offs

- Lợi ích: một nguồn sự thật cho nền tảng; dự án có `.copier-answers.yml` để biết template version.
- Chi phí: mỗi dự án phải chạy `copier update` và giải quyết conflict; dự án customize sâu cần áp patch thủ công
  theo release note.
- Rủi ro: `--trust` cho phép task chạy code; chỉ dùng với template đã review và tag đã ký/được duyệt.
- Chưa được xác minh: AC-11 (update giữa hai release trên generated sample) chưa thực hiện. Brief ghi nhận
  Copier update chưa chạy thực tế.

## Migration and rollback

- Nâng cấp dự án: `copier update --vcs-ref <tag>` trên branch sạch; review diff; chạy gates; merge sau review.
  Chi tiết trong [template management](../template-management.md#9-quy-trình-nâng-cấp-upgrade-procedure).
- Rollback: `copier update --vcs-ref <tag trước>` hoặc revert commit update. Dự án luôn có tag/commit trước update.
- Tách shared package về sau: ADR mới; generator thêm dependency pin, không đổi cấu trúc source đã sinh.

## References

- Spec §16.1 (Generator inputs), §16.2 (Template vs Shared Packages), §16.3 (Release and upgrade), §15.1 (AC-01, AC-11)
- `copier.yml`, `scripts/apply_project_identity.py`, `{{_copier_conf.answers_file}}.jinja`
- [Template management](../template-management.md)
