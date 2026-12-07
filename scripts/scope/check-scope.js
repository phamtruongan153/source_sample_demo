#!/usr/bin/env node
'use strict';
/**
 * Dùng cho pre-commit (chặn commit), CI (chặn merge) và chạy tay/Codex (kiểm tra working tree).
 *   --staged                 kiểm tra file đã stage
 *   --base <ref>             kiểm tra diff <ref>...HEAD (CI)
 *   --worktree               kiểm tra mọi thay đổi chưa commit (dùng khi AI không có hook, vd Codex)
 *   --files a b c            kiểm tra danh sách file chỉ định (không kiểm tra vùng khóa)
 *   --branch <name>          branch làm việc (mặc định: branch hiện tại), dùng để suy ra task
 *   --target-branch <name>   branch đích; luật theo nhánh (mode...) lấy theo branch này
 *   --trusted-ref <ref>      đọc scope.config.json + *_scope.json từ ref này (CI: nhánh đích) nếu có
 *   --task <id>              chỉ định task trực tiếp
 *   --warn-only              luôn exit 0 (chỉ để chạy thử bằng tay)
 *
 * Các loại vi phạm:
 *   - ngoài phạm vi (OUTSIDE/DENY/CLOSED/SHARED) và vùng code bị khóa (REGION): bị chặn khi mode là enforce/strict.
 *   - file khóa (LOCKED): hook, script, config, workflow, *_scope.json... chỉ đổi được trên branch admin. Chặn ở MỌI mode.
 * Luật theo nhánh xem lib.ruleFor.
 */
const lib = require('./lib');

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const has = (n) => argv.includes(n);

const root = lib.repoRoot();
const branch = opt('--branch') ?? lib.currentBranch(root);
const targetBranch = opt('--target-branch') ?? branch;
const trustedRef = opt('--trusted-ref');
const ctx = lib.buildContext(root, { branch, task: opt('--task'), trustedRef });
// Task suy ra từ branch làm việc, nhưng luật (mode...) theo nhánh đích.
const rule = lib.ruleFor(ctx.config, targetBranch);
const mode = rule.mode;
ctx.rule = rule;
if (ctx.noTask && rule.requireTask) { ctx.noTask = false; ctx.error = 'Chưa rõ thay đổi này thuộc task nào (nhánh đích yêu cầu có task). Hãy dùng task-create hoặc đặt tên branch feature/TASK-xxx-...'; }

let changes;
if (has('--staged')) changes = lib.changedStagedStatus(root);
else if (opt('--base')) changes = lib.changedSinceStatus(root, opt('--base'));
else if (has('--worktree')) changes = lib.changedWorktreeStatus(root);
else if (has('--files')) changes = argv.slice(argv.indexOf('--files') + 1).map((path) => ({ status: 'M', path }));
else { console.error('Thiếu --staged | --base <ref> | --worktree | --files ...'); process.exit(2); }

const VERB = { A: 'thêm', M: 'sửa', D: 'xóa', T: 'đổi kiểu' };
const admin = lib.isAdminBranch(ctx.config, branch);
const adminPattern = (ctx.config.adminBranches || []).join(', ') || '(chưa cấu hình)';
const locked = lib.lockedPatterns(ctx.config);

const violations = []; // { text, fatal, soft }
const notes = [];
const toCheck = [];

if (ctx.config.configError) violations.push({ fatal: true, text: ctx.config.configError });

for (const c of changes) {
  const verb = VERB[c.status[0]] || 'sửa';
  if (lib.matchAny(c.path, locked)) {
    if (!admin) violations.push({ fatal: true, text: `Bạn đang ${verb} file cơ chế bảo vệ: ${c.path}  [LOCKED]\n    File này chỉ được đổi trên branch ${adminPattern} và cần Leader duyệt.` });
    continue;
  }
  toCheck.push({ ...c, verb });
}

if (toCheck.length) {
  if (ctx.noTask) notes.push(`Nhánh "${targetBranch}" không bắt buộc task: bỏ qua kiểm tra phạm vi theo task.`);
  else if (ctx.error) violations.push({ fatal: false, text: ctx.error });
  else {
    const { warnings } = lib.effectiveAllow(ctx.scope, ctx.config);
    warnings.forEach((w) => (mode === 'strict' ? violations.push({ fatal: false, text: `Cấu hình phạm vi: ${w}` }) : notes.push(`Cảnh báo cấu hình phạm vi: ${w}`)));
    for (const { verb, path: f } of toCheck) {
      const r = lib.evaluate(f, ctx.scope, ctx.config, rule);
      if (!r.ok) violations.push({ fatal: false, soft: !!r.soft, text: `Bạn đang ${verb} file ngoài phạm vi: ${f}  [${r.code}]\n    ${r.message}` });
    }
  }
}

// Vùng code bị khóa: locked_regions của task + comment scope:lock-start/end (marker bỏ qua trên branch admin).
if (rule.regions !== 'off' && !has('--files')) {
  const specs = ctx.scope ? lib.regionSpecs(ctx.scope) : [];
  const markers = ctx.config.markerLock !== false && !admin;
  if (specs.length || markers) {
    for (const c of toCheck) {
      const o = c.status[0] === 'A' ? null : lib.showAt(root, c.oldRef, c.path);
      const n = c.status[0] === 'D' ? null : lib.showAt(root, c.newRef, c.path);
      for (const m of lib.regionViolations(c.path, o, n, specs, { markers }))
        violations.push({ fatal: false, soft: rule.regions === 'warn', text: `Bạn đang sửa vùng code bị khóa: ${m}  [REGION]` });
    }
  }
}
if (ctx.taskId && changes.some((c) => c.path === lib.scopePath(ctx.taskId)))
  notes.push(`Phạm vi của ${ctx.taskId} có thay đổi: reviewer/CODEOWNERS cần xem kỹ ${lib.scopePath(ctx.taskId)}.`);

const tag = `[scope-check] branch=${branch || '?'} task=${ctx.taskId || '?'} mode=${mode}${targetBranch !== branch ? ` (đích: ${targetBranch})` : ''}${admin ? ' (admin)' : ''}`;
notes.forEach((n) => console.log(`${tag}\n  ℹ ${n}`));
if (!violations.length) { console.log(`${tag}: OK (${changes.length} file)`); process.exit(0); }

console.error(`${tag}: ${violations.length} vi phạm`);
violations.forEach((v) => console.error(`  ${v.soft ? '⚠' : '✖'} ${v.text}`));
console.error('  → Cần sửa thêm hợp lệ? Nhờ Leader cập nhật phạm vi (task-update trên branch scope-admin/...), hoặc tách thay đổi ra PR riêng. Xem docs/scope-guard.md.');

const blocking = violations.filter((v) => !v.soft);
const block = !has('--warn-only') && (blocking.some((v) => v.fatal) || (blocking.length > 0 && (mode === 'enforce' || mode === 'strict')));
if (block) { console.error('  BỊ CHẶN (commit/PR không được chấp nhận).'); process.exit(1); }
console.error(`  (mode=${mode}${has('--warn-only') ? ', --warn-only' : ''}: chỉ cảnh báo, không chặn)`);
process.exit(0);
