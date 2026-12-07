#!/usr/bin/env node
'use strict';
/**
 * Hook Claude Code.
 *   scope-guard.js pre   -> PreToolUse (Edit|Write|MultiEdit|NotebookEdit|Bash|mcp__*): chặn trước khi ghi
 *   scope-guard.js stop  -> Stop/SubagentStop: đối chiếu git diff, bắt các đường lách (script, formatter...)
 * deny: exit 2 + stderr (Claude đọc được lý do). ask: JSON để hỏi người dùng.
 * Lỗi bất ngờ => từ chối (fail closed).
 */
const lib = require('../../scripts/scope/lib');

const mode = process.argv[2] || 'pre';
let raw = '';
process.stdin.on('data', (d) => (raw += d)).on('end', () => {
  let input = {}; try { input = JSON.parse(raw); } catch { /* ignore */ }
  try { mode === 'stop' ? stop(input) : pre(input); }
  catch (e) { process.stderr.write(`[SCOPE-GUARD] Lỗi hook, từ chối để an toàn: ${e.message}\n`); process.exit(2); }
});

const deny = (msg) => { process.stderr.write(msg + '\n'); process.exit(2); };
const ask = (msg) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: msg } }));
  process.exit(0);
};

function pre(input) {
  const root = lib.repoRoot(input.cwd);
  const ctx = lib.buildContext(root);
  const ti = input.tool_input || {};
  const targets = []; // { path, input? }
  if (input.tool_name === 'Bash') {
    const { paths, opaque, bypass } = lib.bashTargets(ti.command || '', input.cwd);
    if (bypass) deny(lib.denyText(ctx.taskId, 'Lệnh này tìm cách bỏ qua/tắt các chốt chặn phạm vi (--no-verify, core.hooksPath, ...). AI không được làm vậy.'));
    if (opaque) deny(lib.denyText(ctx.taskId, 'Lệnh ghi file bằng code/biến/giải nén/pipe vào shell không xác định được đích. Hãy dùng công cụ Edit/Write để sửa file.'));
    paths.forEach((p) => targets.push({ path: p }));
  } else if (/^mcp__/.test(input.tool_name || '')) {
    lib.mcpTargets(input.tool_name, ti).forEach((p) => targets.push({ path: p }));
  } else {
    const p = ti.file_path || ti.notebook_path;
    if (p) targets.push({ path: p, input: ti });
  }
  let asking = null;
  for (const t of targets) {
    const rel = lib.toRel(root, t.path, input.cwd);
    const r = lib.guardPath(ctx, rel, t.input);
    if (r.decision === 'deny') deny(lib.denyText(ctx.taskId, r.message));
    if (r.decision === 'ask') asking = r.message;
  }
  if (asking) ask(asking);
  process.exit(0);
}

function stop(input) {
  const root = lib.repoRoot(input.cwd);
  const ctx = lib.buildContext(root);
  const bad = [];
  const markers = ctx.config.markerLock !== false && !lib.isAdminBranch(ctx.config, ctx.branch);
  for (const c of lib.changedWorktreeStatus(root)) {
    const r = lib.guardPath(ctx, c.path);
    if (r.decision === 'deny') { bad.push(`${c.path}: ${r.message}`); continue; }
    if (ctx.rule.regions === 'off') continue;
    const o = c.status === 'A' ? null : lib.showAt(root, c.oldRef, c.path);
    const n = c.status === 'D' ? null : lib.showAt(root, c.newRef, c.path);
    lib.regionViolations(c.path, o, n, lib.regionSpecs(ctx.scope), { markers }).forEach((m) => bad.push(m));
  }
  if (!bad.length) process.exit(0);
  const reason = `[SCOPE-GUARD] Phát hiện thay đổi ngoài phạm vi${ctx.taskId ? ` của ${ctx.taskId}` : ''}:\n- ${bad.join('\n- ')}\n` +
    'Hãy hoàn tác các file này (git restore <file> hoặc git clean -f -- <file> cho file mới), rồi thông báo cho người dùng. Cần sửa hợp lệ thì đề nghị chạy task-update.';
  if (input.stop_hook_active) { process.stderr.write(reason + '\n(đã nhắc 1 lần, không chặn tiếp để tránh vòng lặp)\n'); process.exit(0); }
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  process.exit(0);
}
