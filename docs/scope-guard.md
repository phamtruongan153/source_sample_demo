# Scope guard — giới hạn phạm vi sửa code theo task

Mỗi task có một phạm vi sửa. AI (Claude, Codex) và member không sửa được ngoài phạm vi đó. Cả hook Claude, pre-commit và CI đều gọi chung `scripts/scope/lib.js`, nên kết quả giống nhau.

```
tasks/TASK-123/TASK-123_scope.json   máy đọc (allow / deny / shared / extra / locked_regions)
tasks/TASK-123/TASK-123_jobcard.md   người đọc

Claude sửa file / chạy lệnh -> hook chặn ngay          (.claude/hooks/scope-guard.js)
Codex / tool khác           -> make scope-check + pre-commit + CI
git commit                  -> pre-commit chặn          (.githooks/pre-commit)
mở PR                       -> CI fail, không merge     (.github/workflows/scope-check.yml)
```

Task lấy từ tên branch (`feature/TASK-123-huy-don-hang` → `TASK-123`), đối chiếu với `.active-task`. Mâu thuẫn hoặc không xác định được task thì bị từ chối (trừ nhánh đặt `requireTask: false`).

## 1. File phạm vi

```json
{
  "task_id": "TASK-123", "status": "active",
  "allow": ["backend/app/domains/orders/**", "backend/tests/**/orders/**"],
  "deny": ["backend/app/domains/auth/**"],
  "shared_requires_approval": ["backend/app/core/**", "frontend/src/lib/**", "backend/migrations/**"],
  "extra": [{ "path": "frontend/src/lib/date.ts", "reason": "...", "approved_by": "leader" }],
  "locked_regions": [{ "file": "backend/app/domains/orders/service.py", "symbol": "def charge\\(", "reason": "logic tính tiền" }]
}
```

Thứ tự xét một file: `alwaysAllowed` (`tasks/<id>/**`) → task đã đóng (từ chối) → `deny` của nhánh → `deny` của task → `allow` + `extra` → `shared_requires_approval` (cần người duyệt) → ngoài phạm vi (từ chối).

### Chỉ định "chỗ nào trong file không được sửa"
- `locked_regions` trong scope: `{file, symbol}` khóa nguyên khối hàm/class (theo thụt lề Python hoặc ngoặc `{}`), hoặc `{file, start, end}` khóa từ dòng khớp `start` tới dòng khớp `end` (regex). `file` có thể là glob.
- Comment trong code: mọi đoạn nằm giữa `scope:lock-start` và `scope:lock-end` bị khóa với mọi task. Chỉ branch `scope-admin/*` đổi được.
- Một vùng bị coi là vi phạm nếu nội dung cũ của nó không còn nguyên trong bản mới (sửa, xóa, đổi tên, xóa cả file). Sửa các dòng khác trong cùng file thì được. Thêm file mới không bị ảnh hưởng.

## 2. Cấu hình theo nhánh (`scope.config.json` → `branches`)

Khớp đầu tiên thắng. Mỗi dòng đặt được: `mode`, `requireTask`, `sharedFiles`, `regions`, `deny`.

| Nhánh | mode | Ý nghĩa |
|---|---|---|
| `main`, `staging` | strict | chặn mọi vi phạm; cấu hình `extra` sai (thiếu reason/approved_by) cũng là vi phạm |
| `develop`, `hotfix/*`, `feature/*`, `scope-admin/*` | enforce | chặn file ngoài phạm vi, vùng khóa, file khóa |
| còn lại (`*`) | warn | chỉ cảnh báo; không bắt buộc task (`requireTask:false`); file dùng chung và vùng khóa chỉ cảnh báo |

- Lúc commit, luật theo **nhánh hiện tại**; ở CI, luật theo **nhánh đích của PR**. Feature merge vào `main` luôn bị xét theo `main`.
- `sharedFiles: "warn"`, `regions: "warn" | "off"`, `deny: ["glob"]` đặt riêng cho một nhánh, ví dụ cấm `backend/migrations/**` trên `staging`.
- **File khóa không cấu hình theo nhánh được**: hook, script, config, workflow, CODEOWNERS, `CLAUDE.md`, `AGENTS.md` (`protected`) và `*_scope.json` (`adminOnly`) bị chặn ở mọi mode; chỉ đổi được trên `scope-admin/*` và cần Leader duyệt.
- Config hỏng (JSON lỗi) thì mọi nhánh coi là strict và báo lỗi.
- CI đọc `scope.config.json`, `*_scope.json` và chạy script **từ nhánh đích**, nên PR tự sửa luật không có tác dụng.

## 3. Chặn AI

| Lớp | Chặn gì |
|---|---|
| `PreToolUse` (Edit/Write/MultiEdit/NotebookEdit) | file ngoài phạm vi, vùng khóa (dựng nội dung sau khi sửa để so), file bảo vệ; sửa `*_scope.json` / `.active-task` phải hỏi người dùng |
| `PreToolUse` (Bash) | `>`/`>>`, `tee`, `rm`, `mv`, `cp`, `sed -i`, `awk -i inplace`, `dd of=`, `curl -o`, `patch`/`git apply` (đọc file đích trong patch), `git rm/mv`; từ chối lệnh không biết đích (`eval`, pipe vào shell, `unzip`, `tar x`, `rsync`, `find -delete/-exec`, `python -c`/`node -e` có ghi file, biến `$X`) |
| `PreToolUse` (Bash) | lệnh tắt chốt chặn: `--no-verify`, `git commit -n`, `core.hooksPath`, `disableAllHooks` |
| `PreToolUse` (`mcp__*` ghi file) | đường dẫn trong tham số của tool MCP có tên write/edit/create/move/delete... |
| `Stop`, `SubagentStop` | so `git status` với phạm vi sau mỗi lượt, bắt file bị sửa gián tiếp, bảo Claude hoàn tác |

Lý do chặn được in ra kèm gợi ý "dừng và nhờ `task-update`". Hook lỗi thì từ chối (fail closed).

### Các cách AI vẫn lách được (đã biết)

| Cách lách | Có bị chặn ngay? | Chốt phía sau |
|---|---|---|
| Lệnh terminal ghi file thông dụng (`echo > f`, `sed -i`, `rm`...) | Có | — |
| Ghi bằng code (`python -c`, `node -e`) | Có (từ chối vì không rõ đích) | — |
| Chạy script/formatter/generator sửa nhiều file (`npm run format`, `make generate-client`, `pnpm lint --fix`) | **Không** | Stop hook, pre-commit, CI |
| Viết script vào file trong phạm vi rồi chạy `python script.py` | **Không** | Stop hook, pre-commit, CI |
| Mã hóa/che lệnh (`base64`, nối chuỗi, alias) mà heuristic không bắt | Một phần | Stop hook, pre-commit, CI |
| `git checkout <nhánh khác> -- file`, `git stash pop`, `git merge` kéo file ngoài phạm vi vào | **Không** (revert hợp lệ được cho qua) | Stop hook, pre-commit, CI |
| Tool MCP lạ đặt tên tham số khác `path/file/dest/...` | **Không** | Stop hook, pre-commit, CI |
| Người dùng tắt hook (`disableAllHooks`, `claude --settings`, sửa `.claude/settings.local.json` thủ công) | **Không** | pre-commit, CI |
| Codex / agent khác không có hook | **Không** | `AGENTS.md` (chỉ dẫn mềm), `make scope-check`, pre-commit, CI |
| `git commit --no-verify`, đổi `core.hooksPath`, xóa `.githooks` trên máy | Với AI: có. Với người: **không** | CI (chốt cuối) |
| Đặt tên branch `scope-admin/...` để được đổi file khóa | **Không** (chỉ là quy ước tên) | CODEOWNERS + Require review from Code Owners |
| Push thẳng lên nhánh chính, bỏ qua PR | **Không** | Branch protection |
| Sửa trên GitHub web / máy khác không cài hook | **Không** | CI |

Kết luận: chốt chặn tuyệt đối chỉ có **CI + branch protection + CODEOWNERS**; hook và pre-commit là lớp phản hồi sớm.

## 4. Chặn member

- **Commit**: `.githooks/pre-commit` chạy `check-scope.js --staged`. Thông báo mẫu: `Bạn đang sửa file ngoài phạm vi: backend/app/domains/auth/service.py [DENY]`. Chặn cả thêm/xóa file, vùng khóa và file khóa. Bật bằng `make hooks` (đã nằm trong `make setup`).
- **Push**: `.githooks/pre-push` cấm push thẳng vào `main`/`staging`/`develop`, chỉ cho nhánh `feature/*`, `hotfix/*`, `scope-admin/*`, chặn nhánh `feature/<login>/…` của người khác khi đặt `git config scope.owner <login>`, rồi chạy check phạm vi so với `origin/develop` (hotfix: `origin/main`). Bỏ qua được bằng `--no-verify`; chốt chặn thật là ruleset GitHub.
- **PR**: job `scope` chạy `check-scope.js --base origin/<đích> --target-branch <đích> --trusted-ref origin/<đích>`. Fail thì PR không merge được khi job là required check.
- Chạy tay / dùng với Codex: `make scope-check` (xét mọi thay đổi chưa commit), `make scope-test`.

## 5. Làm xong mới thấy phải sửa file dùng chung (ví dụ `frontend/src/lib/date.ts`)

1. Member **dừng**, không sửa file đó. Báo Leader: file cần sửa, lý do, vì sao không tránh được. Nếu thay đổi lớn hoặc ảnh hưởng nhiều module thì tách thành task riêng.
2. Leader (hoặc chủ module, theo `approvers` trong `scope.config.json`) tạo branch `scope-admin/TASK-123-date`, chạy `task-update` để thêm vào `extra`: `{path, reason, approved_by}`; tăng `version`, ghi `history`.
3. Mở PR riêng chỉ chứa `tasks/TASK-123/**`. CODEOWNERS bắt buộc Leader duyệt. `approved_by` phải nằm trong danh sách người duyệt, nếu không mục `extra` bị bỏ qua và cảnh báo (strict thì fail).
4. Sau khi merge vào nhánh đích, member rebase/merge nhánh đích vào branch của mình, rồi mới sửa file đó. File chung còn nằm trong CODEOWNERS nên PR code vẫn cần người sở hữu duyệt.
5. Ghi chú: `approved_by` chỉ là chữ trong file; việc xác nhận thật là review Code Owners trên GitHub.

## 6. Đóng task và thiết lập một lần

- Đóng task: `"status": "done"` (PR admin chỉ đổi `tasks/<id>/**`). Task đã đóng không sửa được code nào.
- Bật **Require review from Code Owners**, đặt job `scope` làm **required status check**, chặn push thẳng vào `main`/`staging`/`develop`.
- Thay `@leader`, `@db-owners`, `@devops` trong `.github/CODEOWNERS` và tên trong `approvers` bằng người/team thật.
- Mỗi member chạy `make hooks` một lần (hoặc `make setup`).

## 7. Chưa làm được

- AI chỉ verify, không code trên `develop`/`staging`: chưa có cờ này trong hook. Hiện hai nhánh chỉ được bảo vệ bằng ruleset (không ai push thẳng), không có chốt riêng cho AI trên máy.
- PM approve chỉ được kiểm bằng job `pm-approval` (`gate-checks.yml`), không nằm trong CODEOWNERS: CODEOWNERS chỉ đòi một trong các owner duyệt nên không ép được PM.

- Không xác minh được người dùng là ai; `owner`, `approved_by` chỉ là chữ.
- Chưa kiểm tra hook áp dụng thế nào cho subagent; Codex chưa có hook tương đương.
- Vùng khóa kiểu `symbol` dựa vào heuristic thụt lề / ngoặc nhọn, có thể sai với code lạ (chuỗi chứa `{`/`}`, hàm một dòng); khi cần chính xác hãy dùng `start`/`end` hoặc marker.
