#!/bin/sh
# Tạo/cập nhật các ruleset trong thư mục này lên repo GitHub.
# Cần: gh đã đăng nhập (gh auth login) với quyền admin repo.
# Dùng:  sh .github/rulesets/apply.sh [owner/repo]     (mặc định: repo của thư mục hiện tại)
set -e
cd "$(dirname "$0")"
REPO=${1:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}
echo "Repo: $REPO"
for f in protect-develop protect-staging-main branch-naming; do
  name=$(python3 -c "import json;print(json.load(open('$f.json'))['name'])")
  id=$(gh api "repos/$REPO/rulesets" --jq ".[] | select(.name==\"$name\") | .id")
  if [ -n "$id" ]; then
    echo "PUT  $name (id=$id)"; gh api -X PUT "repos/$REPO/rulesets/$id" --input "$f.json" >/dev/null
  else
    echo "POST $name"; gh api -X POST "repos/$REPO/rulesets" --input "$f.json" >/dev/null
  fi
done
echo "Xong. Kiểm tra: GitHub → Settings → Rules → Rulesets"
