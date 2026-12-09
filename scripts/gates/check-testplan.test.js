'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { check, changedTasks, problemsOf } = require('./check-testplan');

const GOOD = '# Test plan\n- [x] happy path\n- [x] negative\n\nKết quả: ĐẠT\n';
const write = (d, f, c) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c); };

/** Repo tạm: nhánh main có cấu hình miễn TASK-001, nhánh feature thêm file task. */
function sandbox(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'testplan-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: d, stdio: 'ignore' });
  g('init', '-q', '-b', 'main');
  write(d, 'scripts/gates/testplan.config.json', JSON.stringify({ exempt: ['TASK-001'] }));
  write(d, 'README.md', 'x\n');
  g('add', '-A'); g('commit', '-qm', 'init'); g('switch', '-qc', 'feature/x');
  for (const [f, c] of Object.entries(files)) write(d, f, c);
  g('add', '-A'); g('commit', '-qm', 'change');
  return d;
}

test('problemsOf: đạt khi đã tick hết và ghi Kết quả: ĐẠT', () => {
  assert.deepStrictEqual(problemsOf(GOOD), []);
});

test('problemsOf: thiếu file, mục chưa tick, chưa có kết quả đều là lỗi', () => {
  assert.deepStrictEqual(problemsOf(null), ['thiếu file Test plan']);
  assert.ok(problemsOf('- [x] a\n- [ ] b\nKết quả: ĐẠT\n').some((p) => /chưa tick/.test(p)));
  assert.ok(problemsOf('- [x] a\nKết quả: CHƯA ĐẠT\n').some((p) => /Kết quả: ĐẠT/.test(p)));
  assert.ok(problemsOf('Kết quả: ĐẠT\n').some((p) => /chưa có mục nào/.test(p)));
});

test('changedTasks: bỏ qua tasks/_template và file ngoài tasks/', () => {
  const d = sandbox({ 'tasks/TASK-005/TASK-005_scope.json': '{}', 'tasks/_template/x.md': 'x', 'src/a.ts': 'a' });
  assert.deepStrictEqual(changedTasks(d, 'main', 'HEAD'), ['TASK-005']);
});

test('check: task đổi trong PR mà thiếu Test plan thì lỗi', () => {
  const d = sandbox({ 'tasks/TASK-005/TASK-005_scope.json': '{}' });
  assert.deepStrictEqual(check(d, 'main'), ['tasks/TASK-005/TASK-005_testplan.md: thiếu file Test plan']);
});

test('check: có Test plan đạt thì qua; Test plan chưa đạt thì lỗi', () => {
  const ok = sandbox({ 'tasks/TASK-005/TASK-005_scope.json': '{}', 'tasks/TASK-005/TASK-005_testplan.md': GOOD });
  assert.deepStrictEqual(check(ok, 'main'), []);
  const bad = sandbox({ 'tasks/TASK-005/TASK-005_testplan.md': '- [ ] a\nKết quả: CHƯA ĐẠT\n' });
  assert.strictEqual(check(bad, 'main').length, 3); // còn mục chưa tick + chưa tick mục nào + thiếu Kết quả: ĐẠT
});

test('check: task trong danh sách miễn của nhánh đích thì bỏ qua', () => {
  const d = sandbox({ 'tasks/TASK-001/TASK-001_scope.json': '{}' });
  assert.deepStrictEqual(check(d, 'main'), []);
});

test('check: PR không đụng tasks/ thì không đòi Test plan', () => {
  const d = sandbox({ 'src/a.ts': 'a' });
  assert.deepStrictEqual(check(d, 'main'), []);
});

test('check: PR tự thêm mình vào danh sách miễn cũng vô hiệu (đọc từ nhánh đích)', () => {
  const d = sandbox({ 'tasks/TASK-005/TASK-005_scope.json': '{}', 'scripts/gates/testplan.config.json': JSON.stringify({ exempt: ['TASK-005'] }) });
  assert.strictEqual(check(d, 'main').length, 1);
});
