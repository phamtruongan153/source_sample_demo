#!/usr/bin/env node
'use strict';
/**
 * Cổng Test plan cho PR vào staging/main.
 * Mỗi task có file thay đổi trong PR phải có tasks/<id>/<id>_testplan.md, tick hết checklist và ghi "Kết quả: ĐẠT".
 *
 *   node scripts/gates/check-testplan.js --base origin/staging [--head HEAD]
 *
 * Danh sách task được miễn (task cũ chưa có Test plan) đọc từ scripts/gates/testplan.config.json của nhánh đích,
 * nên PR không tự nới luật được. Thoát 0 = đạt, 1 = vi phạm.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const TASK_DIR = /^tasks\/([A-Z][A-Z0-9]+-\d+)\//;
const CONFIG_PATH = 'scripts/gates/testplan.config.json';
const RESULT_OK = /^\s*Kết quả:\s*ĐẠT\s*$/m;

// stderr của git bị bỏ: `git show` file chưa có ở nhánh đích là trường hợp bình thường, không phải lỗi.
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function loadExempt(root, base) {
  let text = null;
  try { text = git(root, ['show', `${base}:${CONFIG_PATH}`]); } catch { /* nhánh đích chưa có file */ }
  if (text === null) { try { text = fs.readFileSync(path.join(root, CONFIG_PATH), 'utf8'); } catch { return []; } }
  try { return JSON.parse(text).exempt || []; } catch { return []; }
}

/** Danh sách task có file đổi trong khoảng base...head (không tính tasks/_template). */
function changedTasks(root, base, head) {
  const names = git(root, ['diff', '--name-only', '--no-renames', `${base}...${head}`, '--', 'tasks/']).split('\n');
  return [...new Set(names.map((n) => (TASK_DIR.exec(n) || [])[1]).filter(Boolean))].sort();
}

/** Trả về danh sách lỗi của một Test plan; rỗng nghĩa là đạt. */
function problemsOf(text) {
  if (text === null) return ['thiếu file Test plan'];
  const problems = [];
  if (/^\s*[-*]\s*\[ \]/m.test(text)) problems.push('còn mục chưa tick (- [ ])');
  if (!/^\s*[-*]\s*\[[xX]\]/m.test(text)) problems.push('chưa có mục nào được tick (- [x])');
  if (!RESULT_OK.test(text)) problems.push('thiếu dòng "Kết quả: ĐẠT"');
  return problems;
}

function check(root, base, head = 'HEAD') {
  const exempt = new Set(loadExempt(root, base));
  const errors = [];
  for (const id of changedTasks(root, base, head)) {
    if (exempt.has(id)) continue;
    const file = `tasks/${id}/${id}_testplan.md`;
    let text = null;
    try { text = fs.readFileSync(path.join(root, file), 'utf8'); } catch { /* thiếu file */ }
    problemsOf(text).forEach((p) => errors.push(`${file}: ${p}`));
  }
  return errors;
}

module.exports = { check, changedTasks, problemsOf };

if (require.main === module) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const base = arg('--base');
  if (!base) { process.stderr.write('Thiếu --base <ref nhánh đích>\n'); process.exit(1); }
  const errors = check(process.cwd(), base, arg('--head') || 'HEAD');
  if (!errors.length) { process.stdout.write('✔ Test plan: đạt\n'); process.exit(0); }
  process.stderr.write(`✖ Test plan chưa đạt:\n${errors.map((e) => `  - ${e}`).join('\n')}\n` +
    '  → Tạo từ tasks/_template/testplan.template.md, tick hết mục, ghi "Kết quả: ĐẠT".\n');
  process.exit(1);
}
