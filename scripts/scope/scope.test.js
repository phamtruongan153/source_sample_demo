'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const lib = require('./lib');

const SRC = path.resolve(__dirname, '../..');
const HOOK = path.join(SRC, '.claude/hooks/scope-guard.js');
const CLI = path.join(SRC, 'scripts/scope/check-scope.js');
const CONFIG = JSON.parse(fs.readFileSync(path.join(SRC, 'scope.config.json'), 'utf8'));

const ORDER = 'src/modules/order/order.service.ts';
const PAY = 'src/modules/payment/payment.service.ts';
const DATE = 'src/utils/date.ts';
const SERVICE_TS = 'export class OrderService {\n  cancel(id) {\n    return id;\n  }\n}\n';
const PAY_TS = 'export function charge(a) {\n  return a;\n}\nexport function refund(a) {\n  return a;\n}\n';
const SCOPE = {
  task_id: 'TASK-123', title: 't', owner: 'an', status: 'active',
  allow: ['src/modules/order/**', 'tests/order/**'], deny: ['src/modules/payment/**'],
  shared_requires_approval: ['src/utils/**', 'package.json'], extra: [],
  locked_regions: [{ file: ORDER, symbol: 'cancel\\(', reason: 'chưa đến lượt' }],
  history: [],
};
const write = (d, f, c) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c); };

/** Repo tạm: config thật của repo + fixture nhỏ, đứng ở branch feature/TASK-123-x */
function sandbox(branch = 'feature/TASK-123-huy-don-hang', { scope = SCOPE, config = CONFIG } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'scope-'));
  const g = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: d, stdio: 'ignore' });
  g('init', '-q', '-b', 'main');
  write(d, 'scope.config.json', JSON.stringify(config));
  write(d, 'tasks/TASK-123/TASK-123_scope.json', JSON.stringify(scope));
  write(d, ORDER, SERVICE_TS); write(d, PAY, PAY_TS); write(d, DATE, 'export const d = 1;\n');
  write(d, 'src/other/x.ts', 'x\n');
  write(d, 'src/modules/order/locked.ts', 'a\n// scope:lock-start\nconst SECRET = 1;\n// scope:lock-end\nb\n');
  write(d, '.githooks/pre-commit', fs.readFileSync(path.join(SRC, '.githooks/pre-commit')));
  fs.chmodSync(path.join(d, '.githooks/pre-commit'), 0o755);
  for (const f of ['lib.js', 'check-scope.js']) write(d, `scripts/scope/${f}`, fs.readFileSync(path.join(SRC, 'scripts/scope', f)));
  g('add', '-A'); g('commit', '-qm', 'init'); g('switch', '-qc', branch);
  return { d, g };
}
const hook = (d, mode, input) => spawnSync('node', [HOOK, mode], { input: JSON.stringify({ cwd: d, ...input }), env: { ...process.env, CLAUDE_PROJECT_DIR: d }, encoding: 'utf8' });
const edit = (d, f, extra = {}) => hook(d, 'pre', { tool_name: 'Edit', tool_input: { file_path: path.join(d, f), ...extra } });
const bash = (d, command) => hook(d, 'pre', { tool_name: 'Bash', tool_input: { command } });
const cli = (d, ...a) => spawnSync('node', [CLI, ...a], { cwd: d, env: { ...process.env, CLAUDE_PROJECT_DIR: d }, encoding: 'utf8' });
const commit = (d, msg) => spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', msg], { cwd: d, env: { ...process.env, CLAUDE_PROJECT_DIR: d }, encoding: 'utf8' });
const withHook = (branch, o) => { const s = sandbox(branch, o); s.g('config', 'core.hooksPath', '.githooks'); return s; };
const setScope = (d, s) => write(d, 'tasks/TASK-123/TASK-123_scope.json', JSON.stringify(s));

test('glob', () => {
  assert.ok(lib.globToRegExp('src/modules/order/**').test('src/modules/order/a/b.ts'));
  assert.ok(!lib.globToRegExp('src/modules/order/**').test('src/modules/orders/a.ts'));
  assert.ok(lib.globToRegExp('**/*_scope.json').test('tasks/T-1/T-1_scope.json'));
  assert.ok(!lib.globToRegExp('feature/*').test('feature/a/b'));
});

// ---------- 1. phạm vi theo task + cấu hình theo nhánh ----------
test('Luật theo nhánh: develop/feature enforce, main strict, nhánh khác warn không cần task', () => {
  assert.strictEqual(lib.ruleFor(CONFIG, 'main').mode, 'strict');
  assert.strictEqual(lib.ruleFor(CONFIG, 'develop').mode, 'enforce');
  assert.strictEqual(lib.ruleFor(CONFIG, 'feature/TASK-1-x').mode, 'enforce');
  const other = lib.ruleFor(CONFIG, 'wip/thu');
  assert.deepStrictEqual([other.mode, other.requireTask, other.sharedFiles], ['warn', false, 'warn']);
});

test('Luật theo nhánh: cùng thay đổi, nhánh đích khác thì kết quả khác', () => {
  const { d, g } = sandbox();
  fs.appendFileSync(path.join(d, PAY), '// tiện tay\n'); g('add', '-A'); g('commit', '-qm', 'x');
  assert.strictEqual(cli(d, '--base', 'main', '--target-branch', 'develop').status, 1);
  assert.strictEqual(cli(d, '--base', 'main', '--target-branch', 'main').status, 1);
  assert.strictEqual(cli(d, '--base', 'main', '--target-branch', 'sandbox/x').status, 0); // warn
});

test('Luật theo nhánh: deny riêng của nhánh, sharedFiles=warn không chặn', () => {
  const cfg = { ...CONFIG, branches: [{ match: 'release/*', mode: 'enforce', deny: ['src/other/**'], sharedFiles: 'warn' }, ...CONFIG.branches] };
  const { d, g } = sandbox('feature/TASK-123-x', { config: cfg, scope: { ...SCOPE, allow: [...SCOPE.allow, 'src/other/**'] } });
  fs.appendFileSync(path.join(d, 'src/other/x.ts'), '// y\n'); fs.appendFileSync(path.join(d, DATE), '// z\n');
  g('add', '-A'); g('commit', '-qm', 'x');
  const r = cli(d, '--base', 'main', '--target-branch', 'release/1');
  assert.strictEqual(r.status, 1); assert.match(r.stderr, /bị cấm sửa trên nhánh này/); // deny nhánh thắng allow task
  assert.match(r.stderr, /⚠.*date\.ts/s); // shared chỉ cảnh báo
});

test('config hỏng thì fail closed (strict + báo lỗi)', () => {
  const { d } = sandbox();
  write(d, 'scope.config.json', '{ hỏng');
  fs.appendFileSync(path.join(d, ORDER), '// ok\n'); execFileSync('git', ['add', '-A'], { cwd: d });
  const r = cli(d, '--staged'); assert.strictEqual(r.status, 1); assert.match(r.stderr, /không phải JSON hợp lệ/);
});

// ---------- 2. chặn AI ----------
test('AI: Edit trong phạm vi được, ngoài phạm vi bị chặn kèm lý do', () => {
  const { d } = sandbox();
  assert.strictEqual(edit(d, 'src/modules/order/locked2.ts').status, 0);
  const r = edit(d, PAY);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /SCOPE-GUARD.*TASK-123.*vùng bị cấm/s); assert.match(r.stderr, /task-update/);
  const s = edit(d, DATE); assert.strictEqual(s.status, 2); assert.match(s.stderr, /dùng chung/);
  assert.strictEqual(edit(d, 'src/other/x.ts').status, 2);
});

test('AI: không rõ task thì từ chối; nhánh warn không cần task thì cho (trừ file khóa)', () => {
  const a = sandbox('release-candidate-x', { config: { ...CONFIG, branches: [{ match: '*', mode: 'enforce' }] } });
  const r = edit(a.d, ORDER); assert.strictEqual(r.status, 2); assert.match(r.stderr, /Chưa rõ.*task/s);
  const b = sandbox('wip/thu-nghiem');
  assert.strictEqual(edit(b.d, ORDER).status, 0);
  assert.strictEqual(edit(b.d, 'scripts/scope/lib.js').status, 2);
});

test('AI: .active-task mâu thuẫn branch thì từ chối', () => {
  const { d } = sandbox(); fs.writeFileSync(path.join(d, '.active-task'), 'TASK-999\n');
  const r = edit(d, ORDER); assert.strictEqual(r.status, 2); assert.match(r.stderr, /khác \.active-task/);
});

test('AI: đường dẫn ../ và symlink vẫn bị bắt', () => {
  const { d } = sandbox();
  assert.strictEqual(edit(d, 'src/modules/order/../payment/payment.service.ts').status, 2);
  fs.symlinkSync(path.join(d, 'src/modules/payment'), path.join(d, 'src/modules/order/link'));
  assert.strictEqual(edit(d, 'src/modules/order/link/payment.service.ts').status, 2);
});

test('AI: không sửa được hook/config; sửa scope.json phải hỏi người dùng', () => {
  const { d } = sandbox();
  for (const f of ['.claude/settings.json', '.claude/settings.local.json', 'scripts/scope/lib.js', 'scope.config.json', 'CLAUDE.md']) assert.strictEqual(edit(d, f).status, 2, f);
  const r = edit(d, 'tasks/TASK-123/TASK-123_scope.json');
  assert.strictEqual(r.status, 0); assert.strictEqual(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'ask');
  assert.strictEqual(edit(d, 'tasks/TASK-123/TASK-123_jobcard.md').status, 0);
});

test('AI: lệnh terminal ghi file ngoài phạm vi bị chặn', () => {
  const { d } = sandbox();
  for (const c of [
    `sed -i 's/charge/pay/' ${PAY}`, `echo x > ${PAY}`, `echo x | tee ${PAY}`, `rm ${PAY}`, `mv ${DATE} src/modules/order/d.ts`,
    `python3 -c "open('${PAY}','w').write('x')"`, `node -e "require('fs').writeFileSync('${PAY}','x')"`, 'echo x > $TARGET',
    `dd if=/dev/zero of=${PAY}`, `curl -o ${PAY} http://x`, `awk -i inplace '{print}' ${PAY}`,
    'echo aGk= | base64 -d | sh', 'unzip a.zip', 'rsync -a a/ b/', 'find src -name "*.ts" -delete', 'tar xf a.tar',
  ]) assert.strictEqual(bash(d, c).status, 2, c);
  for (const c of [`sed -i 's/a/b/' ${ORDER}`, 'npm test && ls src', `git restore ${DATE}`, 'curl -s http://x | jq .'])
    assert.strictEqual(bash(d, c).status, 0, c);
});

test('AI: patch / git apply theo file đích trong patch', () => {
  const { d } = sandbox();
  write(d, '/tmp-ok.patch'.slice(1), `--- a/${ORDER}\n+++ b/${ORDER}\n@@\n`);
  write(d, 'bad.patch', `--- a/${PAY}\n+++ b/${PAY}\n@@\n`);
  assert.strictEqual(bash(d, 'git apply tmp-ok.patch').status, 0);
  assert.strictEqual(bash(d, 'git apply bad.patch').status, 2);
  assert.strictEqual(bash(d, 'patch -p1 < bad.patch').status, 2);
  assert.strictEqual(bash(d, 'git apply missing.patch').status, 2);
});

test('AI: không được tắt chốt chặn (--no-verify, core.hooksPath, commit -n)', () => {
  const { d } = sandbox();
  for (const c of ['git commit --no-verify -m x', 'git commit -n -m x', 'git commit -an -m x', 'git config core.hooksPath /dev/null', 'git -c core.hooksPath=/x commit -m x'])
    assert.strictEqual(bash(d, c).status, 2, c);
  assert.strictEqual(bash(d, 'git commit -m "fix name"').status, 0);
});

test('AI: tool MCP ghi file cũng bị kiểm tra', () => {
  const { d } = sandbox();
  const mcp = (tool, input) => hook(d, 'pre', { tool_name: tool, tool_input: input });
  assert.strictEqual(mcp('mcp__fs__write_file', { path: path.join(d, PAY), content: 'x' }).status, 2);
  assert.strictEqual(mcp('mcp__fs__write_file', { path: path.join(d, 'src/modules/order/new.ts'), content: 'x' }).status, 0);
  assert.strictEqual(mcp('mcp__fs__read_file', { path: path.join(d, PAY) }).status, 0);
});

test('AI (đường lách còn hở, ghi nhận): formatter/script gián tiếp được hook Stop bắt', () => {
  const { d } = sandbox();
  assert.strictEqual(bash(d, 'npm run format').status, 0); // pre-hook không thấy được
  fs.appendFileSync(path.join(d, PAY), '// formatted\n'); fs.writeFileSync(path.join(d, 'src/modules/order/new.ts'), 'ok\n');
  const out = JSON.parse(hook(d, 'stop', {}).stdout);
  assert.strictEqual(out.decision, 'block'); assert.match(out.reason, /payment\.service\.ts/); assert.doesNotMatch(out.reason, /order\/new\.ts/);
  assert.strictEqual(hook(d, 'stop', { stop_hook_active: true }).stdout, '');
});

// ---------- 3. chỗ nào trong file không được sửa ----------
test('Vùng khóa của task: sửa hàm bị khóa thì chặn, sửa chỗ khác trong cùng file thì được (AI + commit)', () => {
  const { d, g } = withHook();
  assert.strictEqual(edit(d, ORDER, { old_string: 'return id;', new_string: 'return 0;' }).status, 2);
  const r = edit(d, ORDER, { old_string: 'return id;', new_string: 'return 0;' }); assert.match(r.stderr, /vùng code bị khóa.*chưa đến lượt/s);
  assert.strictEqual(edit(d, ORDER, { old_string: 'export class OrderService {', new_string: '// c\nexport class OrderService {' }).status, 0);
  assert.strictEqual(hook(d, 'pre', { tool_name: 'Write', tool_input: { file_path: path.join(d, ORDER), content: 'export class OrderService {}\n' } }).status, 2); // xóa hàm
  // commit
  fs.writeFileSync(path.join(d, ORDER), SERVICE_TS.replace('return id;', 'return 0;')); g('add', '-A');
  const c = commit(d, 'x'); assert.notStrictEqual(c.status, 0); assert.match(c.stderr, /order\.service\.ts:2-4.*vùng khóa.*REGION/s);
  fs.writeFileSync(path.join(d, ORDER), '// đầu file\n' + SERVICE_TS); g('add', '-A');
  assert.strictEqual(commit(d, 'x').status, 0);
});

test('Vùng khóa bằng comment scope:lock-start/end: ai sửa cũng bị chặn, branch admin thì được', () => {
  const f = 'src/modules/order/locked.ts';
  const { d } = sandbox();
  assert.strictEqual(edit(d, f, { old_string: 'SECRET = 1', new_string: 'SECRET = 2' }).status, 2);
  assert.strictEqual(edit(d, f, { old_string: 'b\n', new_string: 'c\n' }).status, 0);
  const a = sandbox('scope-admin/TASK-123-x');
  assert.strictEqual(edit(a.d, f, { old_string: 'SECRET = 1', new_string: 'SECRET = 2' }).status, 0);
  const w = withHook(); fs.writeFileSync(path.join(w.d, f), 'a\nb\n'); w.g('add', '-A'); // xóa cả marker
  assert.notStrictEqual(commit(w.d, 'x').status, 0);
});

test('Vùng khóa: regions=warn chỉ cảnh báo, regions=off bỏ qua', () => {
  for (const [regions, status] of [['warn', 0], ['off', 0]]) {
    const cfg = { ...CONFIG, branches: [{ match: 'feature/*', mode: 'enforce', regions }, ...CONFIG.branches] };
    const { d, g } = sandbox('feature/TASK-123-x', { config: cfg });
    fs.writeFileSync(path.join(d, ORDER), SERVICE_TS.replace('return id;', 'return 0;')); g('add', '-A');
    assert.strictEqual(cli(d, '--staged').status, status, regions);
  }
});

// ---------- 4. chặn member: commit + CI ----------
test('Commit: sửa file ngoài phạm vi bị chặn kèm lý do; bỏ file đó ra thì commit được', () => {
  const { d, g } = withHook();
  fs.appendFileSync(path.join(d, 'src/modules/order/ok.ts'), '// ok\n'); fs.appendFileSync(path.join(d, PAY), '// tiện tay\n'); g('add', '-A');
  const r = commit(d, 'x');
  assert.notStrictEqual(r.status, 0); assert.match(r.stderr, /Bạn đang sửa file ngoài phạm vi: src\/modules\/payment/); assert.match(r.stderr, /BỊ CHẶN/);
  g('restore', '--staged', PAY); assert.strictEqual(commit(d, 'x').status, 0);
});

test('Commit: xóa file ngoài phạm vi bị chặn; file khóa bị chặn kể cả nhánh warn', () => {
  const { d, g } = withHook();
  g('rm', '-q', PAY); const r = commit(d, 'x'); assert.notStrictEqual(r.status, 0); assert.match(r.stderr, /xóa file ngoài phạm vi: src\/modules\/payment/);
  const w = withHook('wip/thu'); fs.appendFileSync(path.join(w.d, 'scripts/scope/lib.js'), '// ok\n'); w.g('add', '-A');
  const c = commit(w.d, 'x'); assert.notStrictEqual(c.status, 0); assert.match(c.stderr, /file cơ chế bảo vệ: scripts\/scope\/lib\.js.*LOCKED/s);
});

test('CI: PR có file ngoài phạm vi thì fail; chỉ file trong phạm vi thì pass', () => {
  const { d, g } = sandbox();
  fs.appendFileSync(path.join(d, ORDER), '// ok\n'); g('add', '-A'); g('commit', '-qm', 'a');
  assert.strictEqual(cli(d, '--base', 'main', '--target-branch', 'develop').status, 0);
});

test('CI: không có task trên branch => fail với nhánh đích yêu cầu task', () => {
  const { d, g } = sandbox('fix/lan-mat-cuoi');
  fs.appendFileSync(path.join(d, ORDER), '// x\n'); g('add', '-A'); g('commit', '-qm', 'x');
  const r = cli(d, '--base', 'main', '--target-branch', 'develop'); assert.strictEqual(r.status, 1); assert.match(r.stderr, /Chưa rõ/);
});

test('CI: scope/config lấy từ nhánh đích, PR tự nới scope không có tác dụng', () => {
  const { d, g } = sandbox();
  g('switch', '-q', 'main'); g('switch', '-qc', 'feature/TASK-123-cheat');
  setScope(d, { ...SCOPE, allow: [...SCOPE.allow, 'src/modules/payment/**'], deny: [] }); // người làm tự nới
  fs.appendFileSync(path.join(d, PAY), '// x\n'); g('add', '-A'); g('commit', '-qm', 'cheat');
  const r = cli(d, '--base', 'main', '--target-branch', 'develop', '--trusted-ref', 'main');
  assert.strictEqual(r.status, 1); assert.match(r.stderr, /LOCKED/); assert.match(r.stderr, /payment\.service\.ts.*DENY/s);
});

test('CI: vùng khóa bị sửa trong PR thì fail', () => {
  const { d, g } = sandbox();
  fs.writeFileSync(path.join(d, ORDER), SERVICE_TS.replace('return id;', 'return 0;')); g('add', '-A'); g('commit', '-qm', 'x');
  const r = cli(d, '--base', 'main', '--target-branch', 'develop'); assert.strictEqual(r.status, 1); assert.match(r.stderr, /REGION/);
});

test('--worktree (Codex/chạy tay): thấy file sửa, file mới và file xóa chưa commit', () => {
  const { d } = sandbox();
  fs.appendFileSync(path.join(d, PAY), '// x\n'); fs.writeFileSync(path.join(d, 'src/other/new.ts'), 'n\n'); fs.rmSync(path.join(d, DATE));
  const r = cli(d, '--worktree'); assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /sửa file ngoài phạm vi: src\/modules\/payment/); assert.match(r.stderr, /thêm file ngoài phạm vi: src\/other\/new\.ts/); assert.match(r.stderr, /xóa file ngoài phạm vi: src\/utils\/date\.ts/);
});

// ---------- 5. file dùng chung (utils/date.ts) ----------
test('File dùng chung: cần reason + approved_by hợp lệ mới sửa được; task đóng thì không', () => {
  const { d } = sandbox();
  const s = { ...SCOPE, extra: [{ path: DATE, reason: 'format ngày hủy' }] };
  setScope(d, s); assert.strictEqual(edit(d, DATE).status, 2); // thiếu approved_by
  s.extra[0].approved_by = 'nguoi-la'; setScope(d, s); assert.strictEqual(edit(d, DATE).status, 2); // không nằm trong approvers
  s.extra[0].approved_by = CONFIG.defaultApprovers[0]; setScope(d, s); assert.strictEqual(edit(d, DATE).status, 0);
  s.extra[0].reason = ''; setScope(d, s); assert.strictEqual(edit(d, DATE).status, 2); // thiếu reason
  setScope(d, { ...SCOPE, status: 'done' });
  const r = edit(d, ORDER); assert.strictEqual(r.status, 2); assert.match(r.stderr, /đã đóng/);
});

test('Đóng task: PR admin chỉ đổi tasks/<id>/** không bị fail', () => {
  const { d, g } = sandbox('scope-admin/TASK-123-close');
  setScope(d, { ...SCOPE, status: 'done' }); write(d, 'tasks/TASK-123/TASK-123_jobcard.md', 'done\n'); g('add', '-A'); g('commit', '-qm', 'close');
  const r = cli(d, '--base', 'main', '--target-branch', 'develop'); assert.strictEqual(r.status, 0, r.stderr);
});

test('Leader mở rộng scope trên branch admin: member thường không commit được scope.json', () => {
  const m = withHook(); setScope(m.d, { ...SCOPE, allow: ['src/**'] }); m.g('add', '-A');
  const r = commit(m.d, 'x'); assert.notStrictEqual(r.status, 0); assert.match(r.stderr, /LOCKED/);
  const a = withHook('scope-admin/TASK-123-x'); setScope(a.d, { ...SCOPE, extra: [{ path: DATE, reason: 'r', approved_by: CONFIG.defaultApprovers[0] }] }); a.g('add', '-A');
  assert.strictEqual(commit(a.d, 'x').status, 0);
});

test('Cấu hình repo: mọi file cơ chế bảo vệ có trong protected và CODEOWNERS', () => {
  const owners = fs.readFileSync(path.join(SRC, '.github/CODEOWNERS'), 'utf8');
  for (const p of ['scope.config.json', 'scripts/scope/', '.githooks/', '.claude/hooks/', '.github/workflows/', '_scope.json']) assert.ok(owners.includes(p), p);
  for (const f of ['.claude/hooks/scope-guard.js', 'scripts/scope/lib.js', '.githooks/pre-commit', 'scope.config.json', 'AGENTS.md']) assert.ok(lib.matchAny(f, CONFIG.protected), f);
});

// ---------- pre-push ----------
test('pre-push: cấm push thẳng nhánh bảo vệ, nhánh sai quy ước, nhánh người khác; cho nhánh của mình', () => {
  const { d, g } = sandbox('feature/an/TASK-123-x');
  write(d, '.githooks/pre-push', fs.readFileSync(path.join(SRC, '.githooks/pre-push'))); fs.chmodSync(path.join(d, '.githooks/pre-push'), 0o755);
  g('config', 'scope.owner', 'an');
  const Z = '0'.repeat(40);
  const push = (remote) => spawnSync('sh', [path.join(d, '.githooks/pre-push')], { cwd: d, input: `refs/heads/x ${'a'.repeat(40)} ${remote} ${Z}\n`, env: { ...process.env, CLAUDE_PROJECT_DIR: '' }, encoding: 'utf8' });
  for (const r of ['refs/heads/main', 'refs/heads/staging', 'refs/heads/develop', 'refs/heads/fix/abc', 'refs/heads/feature/binh/TASK-1-x']) assert.strictEqual(push(r).status, 1, r);
  assert.match(push('refs/heads/develop').stderr, /Cấm push trực tiếp/);
  assert.strictEqual(push('refs/tags/v1').status, 0);
  assert.strictEqual(push('refs/heads/feature/an/TASK-123-x').status, 0); // không có origin/develop => bỏ qua check phạm vi, chỉ cảnh báo
});
