'use strict';
/**
 * Lõi kiểm tra phạm vi. Hook của AI, pre-commit và CI đều gọi vào đây,
 * nên logic "file nào / đoạn nào thuộc phạm vi nào" chỉ tồn tại ở MỘT nơi.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// ---------- glob ----------
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}
const matchAny = (rel, patterns = []) => patterns.some((p) => globToRegExp(p).test(rel));

// ---------- git / path ----------
function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}
function repoRoot(cwd) {
  if (process.env.CLAUDE_PROJECT_DIR) return process.env.CLAUDE_PROJECT_DIR;
  try { return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: cwd || process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return cwd || process.cwd(); }
}
function currentBranch(root) {
  if (process.env.SCOPE_BRANCH) return process.env.SCOPE_BRANCH;
  try { return git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { return ''; }
}
function realpathLoose(p) {
  let cur = p; const rest = [];
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) break;
    rest.unshift(path.basename(cur)); cur = parent;
  }
  let real; try { real = fs.realpathSync(cur); } catch { real = cur; }
  return path.join(real, ...rest);
}
/** Chuẩn hóa về đường dẫn tương đối so với root (xử lý ../ và symlink). null = nằm ngoài repo. */
function toRel(root, p, cwd) {
  const abs = path.resolve(cwd || root, p);
  const rel = path.relative(fs.realpathSync(root), realpathLoose(abs));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return (rel || '.').split(path.sep).join('/');
}
/** Đọc nội dung file tại một "nơi": 'WORKTREE' (đĩa), ':' (index), hoặc ref git. null nếu không tồn tại. */
function showAt(root, ref, rel) {
  try {
    if (ref === 'WORKTREE') return fs.readFileSync(path.join(root, rel), 'utf8');
    return git(root, ['show', ref === ':' ? `:${rel}` : `${ref}:${rel}`]);
  } catch { return null; }
}

// ---------- config / branch rule ----------
const DEFAULT_CONFIG = {
  taskIdPattern: '[A-Z][A-Z0-9]+-\\d+', branches: [{ match: '*', mode: 'warn' }], alwaysAllowed: ['tasks/{task}/**'],
  protected: [], adminOnly: [], adminBranches: [], approvalRequiredForAI: [], approvers: [], defaultApprovers: [], markerLock: true,
};
/** trustedRef: đọc config từ ref này (nhánh đích) nếu có, để người làm không tự nới rule trong PR. */
function loadConfig(root, trustedRef) {
  let text = trustedRef ? showAt(root, trustedRef, 'scope.config.json') : null;
  if (text === null) text = showAt(root, 'WORKTREE', 'scope.config.json');
  if (text === null) return { ...DEFAULT_CONFIG };
  try { return { ...DEFAULT_CONFIG, ...JSON.parse(text) }; }
  catch (e) { // fail closed: config hỏng thì coi mọi nhánh là strict
    return { ...DEFAULT_CONFIG, branches: [{ match: '*', mode: 'strict' }], configError: `scope.config.json không phải JSON hợp lệ: ${e.message}` };
  }
}
const RULE_DEFAULTS = { mode: 'warn', requireTask: true, sharedFiles: 'block', regions: 'block', deny: [] };
/**
 * Luật theo nhánh (khớp đầu tiên thắng). Mỗi dòng trong `branches` có thể đặt:
 *   mode        warn | enforce | strict
 *   requireTask false = nhánh này không bắt buộc có task (vẫn chặn file khóa)
 *   sharedFiles block | warn   (file dùng chung chưa được duyệt)
 *   regions     block | warn | off (vùng code bị khóa)
 *   deny        glob cấm thêm trên nhánh này, ngoài deny của task
 */
function ruleFor(config, branch) {
  for (const b of config.branches) if (b.match === '*' || globToRegExp(b.match).test(branch || '')) // '*' = mọi nhánh, kể cả có dấu /
    return { ...RULE_DEFAULTS, ...b };
  return { ...RULE_DEFAULTS };
}
const modeFor = (config, branch) => ruleFor(config, branch).mode;

// ---------- task / scope ----------
const scopePath = (taskId) => `tasks/${taskId}/${taskId}_scope.json`;
/** Xác định task từ tên branch và/hoặc .active-task. Mâu thuẫn hoặc thiếu thì trả error (hoặc missing=true). */
function resolveTask(root, config, { branch, task } = {}) {
  if (task) return { taskId: task };
  const m = (branch || '').match(new RegExp(config.taskIdPattern));
  const fromBranch = m ? m[0] : null;
  let fromActive = null;
  try { fromActive = fs.readFileSync(path.join(root, '.active-task'), 'utf8').trim() || null; } catch { /* none */ }
  if (fromBranch && fromActive && fromBranch !== fromActive)
    return { error: `Task trên branch (${fromBranch}) khác .active-task (${fromActive}). Hãy chuyển đúng branch hoặc chạy lại task-create.` };
  const taskId = fromBranch || fromActive;
  if (!taskId) return { missing: true, error: 'Chưa rõ thay đổi này thuộc task nào. Hãy dùng skill task-create để tạo task (hoặc checkout đúng branch feature/TASK-xxx-...).' };
  return { taskId };
}
const CLOSED = new Set(['done', 'closed']);
function loadScope(root, taskId, trustedRef) {
  let text = trustedRef ? showAt(root, trustedRef, scopePath(taskId)) : null;
  if (text === null) text = showAt(root, 'WORKTREE', scopePath(taskId));
  if (text === null) return { error: `Không tìm thấy ${scopePath(taskId)}. Hãy chạy task-create cho ${taskId}.` };
  let scope;
  try { scope = JSON.parse(text); } catch (e) { return { error: `${scopePath(taskId)} không phải JSON hợp lệ: ${e.message}` }; }
  if (CLOSED.has(scope.status)) return { scope: { ...scope, closed: true } };
  if (scope.status !== 'active') return { error: `${taskId} đang ở trạng thái "${scope.status}", không phải "active".` };
  return { scope };
}

function approversFor(config, p) {
  for (const a of config.approvers || []) if (matchAny(p, [a.match])) return a.users || [];
  return config.defaultApprovers || [];
}
/** extra[] là phạm vi mở rộng; mọi extra cần reason; file dùng chung cần approved_by nằm trong danh sách người duyệt. */
function effectiveAllow(scope, config = DEFAULT_CONFIG) {
  const shared = scope.shared_requires_approval || [];
  const warnings = []; const allow = [...(scope.allow || [])];
  for (const e of scope.extra || []) {
    const isShared = matchAny(e.path, shared) || shared.includes(e.path);
    if (!e.reason) { warnings.push(`extra "${e.path}" thiếu reason, bị bỏ qua`); continue; }
    if (isShared) {
      if (!e.approved_by) { warnings.push(`extra "${e.path}" thuộc file dùng chung nhưng chưa có approved_by, bị bỏ qua`); continue; }
      const ok = approversFor(config, e.path);
      if (ok.length && !ok.includes(e.approved_by)) { warnings.push(`extra "${e.path}": "${e.approved_by}" không nằm trong danh sách người duyệt (${ok.join(', ')}), bị bỏ qua`); continue; }
    }
    allow.push(e.path);
  }
  return { allow, warnings };
}

/** Quy tắc so khớp: alwaysAllowed > (task đã đóng) > deny nhánh > deny task > allow(+extra) > shared > ngoài phạm vi */
function evaluate(rel, scope, config, rule = RULE_DEFAULTS) {
  const taskId = scope.task_id;
  if (matchAny(rel, (config.alwaysAllowed || []).map((p) => p.replace('{task}', taskId)))) return { ok: true };
  if (scope.closed) return { ok: false, code: 'CLOSED', message: `${taskId} đã đóng (${scope.status}), không được sửa code của task này nữa.` };
  if (matchAny(rel, rule.deny)) return { ok: false, code: 'DENY', message: `${rel} bị cấm sửa trên nhánh này (cấu hình theo nhánh trong scope.config.json).` };
  if (matchAny(rel, scope.deny)) return { ok: false, code: 'DENY', message: `${rel} nằm trong vùng bị cấm của ${taskId} (deny).` };
  if (matchAny(rel, effectiveAllow(scope, config).allow)) return { ok: true };
  if (matchAny(rel, scope.shared_requires_approval))
    return { ok: false, code: 'SHARED', soft: rule.sharedFiles === 'warn', message: `${rel} là file dùng chung, cần người duyệt (Leader/chủ module) mới được thêm vào phạm vi của ${taskId}.` };
  return { ok: false, code: 'OUTSIDE', message: `${rel} nằm ngoài phạm vi được phép của ${taskId}.` };
}

/**
 * ctx: { root, config, branch, rule, taskId?, scope?, error?, noTask? }
 * opts.trustedRef: đọc config + scope từ ref này (CI: nhánh đích) nếu file có ở đó.
 */
function buildContext(root, opts = {}) {
  const config = loadConfig(root, opts.trustedRef);
  const branch = opts.branch !== undefined ? opts.branch : currentBranch(root);
  const rule = ruleFor(config, branch);
  const t = resolveTask(root, config, { branch, task: opts.task });
  if (t.error) return t.missing && !rule.requireTask ? { root, config, branch, rule, noTask: true } : { root, config, branch, rule, error: t.error };
  const s = loadScope(root, t.taskId, opts.trustedRef);
  if (s.error) return { root, config, branch, rule, taskId: t.taskId, error: s.error };
  return { root, config, branch, rule, taskId: t.taskId, scope: s.scope };
}

// ---------- vùng code bị khóa ("sửa chỗ nào thì không được") ----------
const norm = (s) => s.replace(/\r\n/g, '\n');
const indentOf = (l) => l.match(/^\s*/)[0].length;

function blockEnd(lines, i) {
  if (/:\s*(#.*)?$/.test(lines[i])) { // kiểu Python: theo thụt lề
    const base = indentOf(lines[i]); let last = i;
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].trim()) continue;
      if (indentOf(lines[j]) > base) last = j; else break;
    }
    return last;
  }
  let depth = 0, started = false; // kiểu ngoặc nhọn
  for (let j = i; j < lines.length; j++) {
    for (const ch of lines[j]) {
      if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--;
    }
    if (started && depth <= 0) return j;
    if (!started && /;\s*$/.test(lines[j])) return j;
  }
  return lines.length - 1;
}
/** spec: {symbol} (khối bắt đầu ở dòng khớp regex) | {start,end} (từ dòng khớp start tới dòng khớp end). Trả [{from,to,text}]. */
function findRegions(text, spec) {
  const lines = norm(text).split('\n'); const out = [];
  if (spec.symbol) {
    const re = new RegExp(spec.symbol);
    lines.forEach((l, i) => { if (re.test(l)) { const to = blockEnd(lines, i); out.push({ from: i + 1, to: to + 1, text: lines.slice(i, to + 1).join('\n') }); } });
  } else if (spec.start) {
    const s = new RegExp(spec.start), e = new RegExp(spec.end || spec.start);
    for (let i = 0; i < lines.length; i++) {
      if (!s.test(lines[i])) continue;
      let j = i + 1; while (j < lines.length && !e.test(lines[j])) j++;
      j = Math.min(j, lines.length - 1);
      out.push({ from: i + 1, to: j + 1, text: lines.slice(i, j + 1).join('\n') }); i = j;
    }
  }
  return out;
}
const MARKER = { start: 'scope:lock-start', end: 'scope:lock-end', label: 'scope:lock', reason: 'đoạn code được khóa bằng comment scope:lock-start/scope:lock-end' };

/**
 * Vùng khóa của một file bị vi phạm nếu nội dung vùng cũ không còn nguyên trong bản mới.
 * specs: locked_regions của task (+ marker toàn cục nếu markers=true). Trả mảng thông báo.
 */
function regionViolations(rel, oldText, newText, specs = [], { markers = false } = {}) {
  if (oldText === null || oldText === undefined) return []; // file mới: chưa có gì để khóa
  const all = specs.filter((s) => matchAny(rel, [s.file]));
  if (markers && oldText.includes(MARKER.start)) all.push({ ...MARKER, file: rel });
  const out = [];
  for (const spec of all) {
    const olds = findRegions(oldText, spec);
    const news = newText === null || newText === undefined ? [] : findRegions(newText, spec).map((r) => r.text);
    for (const o of olds) {
      if (news.includes(o.text)) continue;
      const what = newText === null || newText === undefined ? 'bị xóa cùng file' : 'bị sửa/xóa';
      out.push(`${rel}:${o.from}-${o.to} nằm trong vùng khóa "${spec.label || spec.symbol || spec.start}" (${what})${spec.reason ? ` — ${spec.reason}` : ''}`);
    }
  }
  return out;
}
const regionSpecs = (scope) => (scope && scope.locked_regions) || [];

/** AI định ghi file: dựng nội dung sau khi sửa (Edit/MultiEdit/Write) để kiểm tra vùng khóa. null = không dựng được. */
function simulateWrite(root, rel, input = {}) {
  const cur = showAt(root, 'WORKTREE', rel);
  if (typeof input.content === 'string') return { oldText: cur, newText: input.content };
  const edits = Array.isArray(input.edits) ? input.edits : (typeof input.old_string === 'string' ? [{ old_string: input.old_string, new_string: input.new_string || '', replace_all: input.replace_all }] : null);
  if (!edits || cur === null) return null;
  let next = cur;
  for (const e of edits) {
    if (typeof e.old_string !== 'string' || !next.includes(e.old_string)) return null; // công cụ sẽ tự báo lỗi
    next = e.replace_all ? next.split(e.old_string).join(e.new_string || '') : next.replace(e.old_string, () => e.new_string || '');
  }
  return { oldText: cur, newText: next };
}

/** Quyết định cho MỘT đường dẫn AI định ghi. -> {decision: allow|ask|deny, message} */
function guardPath(ctx, rel, input) {
  if (rel === null) return { decision: 'allow' }; // ngoài repo (vd /tmp)
  const { config } = ctx;
  if (matchAny(rel, config.approvalRequiredForAI))
    return { decision: 'ask', message: `AI muốn thay đổi "${rel}" (cấu hình phạm vi). Chỉ đồng ý nếu bạn vừa yêu cầu task-create / task-update và nội dung đúng ý bạn.` };
  if (matchAny(rel, config.protected))
    return { decision: 'deny', message: `${rel} là cơ chế bảo vệ phạm vi, AI không được sửa. Nếu thật sự cần, hãy nhờ người có quyền sửa thủ công qua PR.` };
  if (ctx.error) {
    if (rel.startsWith('tasks/')) return { decision: 'allow' }; // bootstrap cho skill tạo job card
    return { decision: 'deny', message: ctx.error };
  }
  if (!ctx.noTask) {
    const r = evaluate(rel, ctx.scope, config, ctx.rule);
    if (!r.ok) return { decision: 'deny', message: r.message };
  }
  if (ctx.rule.regions !== 'off' && input) {
    const sim = simulateWrite(ctx.root, rel, input);
    if (sim) {
      const v = regionViolations(rel, sim.oldText, sim.newText, regionSpecs(ctx.scope), { markers: config.markerLock !== false && !isAdminBranch(config, ctx.branch) });
      if (v.length) return { decision: 'deny', message: `Thay đổi này chạm vùng code bị khóa: ${v.join('; ')}` };
    }
  }
  return { decision: 'allow' };
}

const NEXT_STEP = 'Không tìm cách sửa file này bằng đường khác (terminal, script, tool khác). Hãy dừng và đề nghị người dùng chạy task-update để mở rộng phạm vi (kèm lý do).';
const denyText = (taskId, msg) => `[SCOPE-GUARD]${taskId ? ` (${taskId})` : ''} Từ chối: ${msg}\n${NEXT_STEP}`;

// ---------- Bash heuristic ----------
const WRITE_CMDS = new Set(['rm', 'mv', 'cp', 'touch', 'mkdir', 'rmdir', 'ln', 'install', 'truncate', 'tee', 'unlink', 'shred']);
const OPAQUE_CMDS = new Set(['rsync', 'unzip']);
const INTERPRETERS = /\b(python3?|node|ruby|perl|php|deno|bun)\b/;
const WRITE_API = /writeFile|appendFile|createWriteStream|\bopen\s*\(|write_text|write_bytes|\.write\(|\bfs\.|File\.write|file_put_contents|rename|unlink|rmSync|rmdir|shutil|os\.(remove|rename|replace)/;
const looksLikePath = (t) => /^[\w.\-/@~+]+$/.test(t) && !/^s[/|#,]/.test(t) && !/^\d*[ydp]$/.test(t);
/** Lệnh nhằm tắt/bỏ qua các lớp kiểm tra (không phải "ghi file" nhưng vô hiệu hóa chốt chặn). */
const BYPASS = /--no-verify\b|core\.hooksPath|disableAllHooks|git\s+commit\b[^;&|\n]*\s-[a-zA-Z]*n[a-zA-Z]*(\s|$)|SCOPE_BRANCH\s*=|CLAUDE_PROJECT_DIR\s*=/;

function patchTargets(file, cwd) {
  try {
    const txt = fs.readFileSync(path.resolve(cwd || process.cwd(), file), 'utf8');
    return [...txt.matchAll(/^\+\+\+ (?:[ab]\/)?(\S+)/gm)].map((m) => m[1]).filter((p) => p !== '/dev/null');
  } catch { return null; }
}
/** Đoán các file mà lệnh shell sẽ ghi. Chỉ giảm rủi ro, không thể triệt để (xem docs/scope-guard.md). */
function bashTargets(cmd, cwd) {
  const paths = new Set(); let opaque = false; let bypass = BYPASS.test(cmd);
  const add = (p) => { if (/[$`]/.test(p)) opaque = true; else paths.add(p); };
  for (const m of cmd.matchAll(/(?<![<>&\d])\d?>>?\s*(["']?)([^\s"'|;&<>()]+)\1/g)) if (m[2] !== '/dev/null') add(m[2]);
  if (/\|\s*(sudo\s+)?(ba|z|da)?sh\b|\beval\b|\bsource\s+<\(|\bxargs\b.*\b(rm|mv|cp|tee|sed|truncate)\b|\bfind\b.*(-delete|-exec)/.test(cmd)) opaque = true;
  for (const seg of cmd.split(/&&|\|\||;|\||\n/)) {
    const toks = (seg.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((t) => t.replace(/^["']|["']$/g, ''));
    let i = 0;
    while (i < toks.length && (/^\w+=/.test(toks[i]) || ['sudo', 'env', 'command', 'time', 'nohup'].includes(toks[i]))) i++;
    const name = path.basename(toks[i] || ''); const args = toks.slice(i + 1);
    const files = args.filter((a) => !a.startsWith('-') && !a.startsWith('>'));
    if (WRITE_CMDS.has(name)) files.forEach(add);
    else if (OPAQUE_CMDS.has(name)) opaque = true;
    else if ((name === 'sed' || name === 'perl') && args.some((a) => /^-[a-zA-Z]*i/.test(a) || a.startsWith('--in-place'))) files.filter(looksLikePath).forEach(add);
    else if ((name === 'awk' || name === 'gawk') && args.some((a, k) => a === '-i' && args[k + 1] === 'inplace')) files.filter(looksLikePath).forEach(add);
    else if (name === 'dd') args.filter((a) => a.startsWith('of=')).forEach((a) => add(a.slice(3)));
    else if (name === 'curl' || name === 'wget') {
      const k = args.findIndex((a) => (name === 'curl' ? /^(-o|--output)$/ : /^(-O|--output-document)$/).test(a));
      if (k >= 0) add(args[k + 1] || '$');
      else if (name === 'wget' || args.some((a) => a === '-O' || a === '--remote-name')) opaque = true; // ghi theo tên file từ xa
    } else if (name === 'tar' && args.some((a) => /^-?[a-zA-Z]*x/.test(a) && !a.startsWith('--'))) opaque = true;
    else if (name === 'patch' || (name === 'git' && args[0] === 'apply')) {
      const pf = [...files.slice(name === 'git' ? 1 : 0), ...[...seg.matchAll(/<\s*(\S+)/g)].map((m) => m[1])];
      const found = pf.map((f) => patchTargets(f, cwd));
      if (!pf.length || found.some((x) => x === null)) opaque = true; else found.flat().forEach(add);
    } else if (name === 'git') {
      const sub = args.find((a) => !a.startsWith('-')); const rest = files.slice(files.indexOf(sub) + 1);
      if (sub === 'rm' || sub === 'mv') rest.forEach(add);
      // checkout/restore/clean/stash/merge...: cho qua (revert là hợp lệ), hook Stop đối chiếu git diff sau đó
    }
  }
  if (INTERPRETERS.test(cmd) && /<<|\s-[ce]\s|--eval/.test(cmd) && WRITE_API.test(cmd)) opaque = true;
  return { paths: [...paths], opaque, bypass };
}

// ---------- tool MCP ghi file ----------
const MCP_WRITE = /(write|edit|create|move|rename|delete|remove|patch|replace|append)/i;
function mcpTargets(toolName, input) {
  if (!/^mcp__/.test(toolName || '') || !MCP_WRITE.test(toolName.split('__').slice(2).join('__'))) return [];
  const out = [];
  const walk = (o, key) => {
    if (typeof o === 'string') { if (/path|file|dest|target|source|directory|dir/i.test(key || '')) out.push(o); }
    else if (Array.isArray(o)) o.forEach((x) => walk(x, key));
    else if (o && typeof o === 'object') Object.entries(o).forEach(([k, v]) => walk(v, k));
  };
  walk(input);
  return out;
}

// ---------- file khóa + branch admin ----------
const isAdminBranch = (config, branch) => (config.adminBranches || []).some((p) => globToRegExp(p).test(branch || ''));
/** File cơ chế bảo vệ: chỉ được đổi trên branch admin (người thường không được sửa/xóa/thêm). */
const lockedPatterns = (config) => [...(config.protected || []), ...(config.adminOnly || [])];

// ---------- danh sách file thay đổi ----------
const splitZ = (s) => s.split('\0').filter(Boolean);
function changedStaged(root) { return splitZ(git(root, ['diff', '--cached', '--name-only', '--no-renames', '-z'])); }
function changedSince(root, base) { return splitZ(git(root, ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`])); }
function parseNameStatus(out) {
  const t = splitZ(out); const r = [];
  for (let i = 0; i + 1 < t.length; i += 2) r.push({ status: t[i], path: t[i + 1] });
  return r;
}
/** Mỗi thay đổi kèm oldRef/newRef để so nội dung (vùng khóa). A thêm, M sửa, D xóa. */
function changedStagedStatus(root) { return parseNameStatus(git(root, ['diff', '--cached', '--name-status', '--no-renames', '-z'])).map((c) => ({ ...c, oldRef: 'HEAD', newRef: ':' })); }
function changedSinceStatus(root, base) {
  let mb = base; try { mb = git(root, ['merge-base', base, 'HEAD']).trim(); } catch { /* dùng base */ }
  return parseNameStatus(git(root, ['diff', '--name-status', '--no-renames', '-z', `${base}...HEAD`])).map((c) => ({ ...c, oldRef: mb, newRef: 'HEAD' }));
}
/** Thay đổi trong working tree so với HEAD (đã stage, chưa stage, file mới chưa track). */
function changedWorktreeStatus(root) {
  const out = splitZ(git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']));
  const r = [];
  for (let i = 0; i < out.length; i++) {
    const e = out[i]; const xy = e.slice(0, 2); const p = e.slice(3);
    if (/[RC]/.test(xy)) { const old = out[++i]; r.push({ status: 'A', path: p }); if (xy[0] === 'R') r.push({ status: 'D', path: old }); continue; }
    r.push({ status: xy === '??' || xy.includes('A') ? 'A' : xy.includes('D') ? 'D' : 'M', path: p });
  }
  return r.map((c) => ({ ...c, oldRef: 'HEAD', newRef: 'WORKTREE' }));
}
const changedWorktree = (root) => changedWorktreeStatus(root).map((c) => c.path);

module.exports = {
  isAdminBranch, lockedPatterns, changedStagedStatus, changedSinceStatus, changedWorktreeStatus,
  globToRegExp, matchAny, repoRoot, currentBranch, toRel, showAt, loadConfig, ruleFor, modeFor, resolveTask, scopePath,
  loadScope, effectiveAllow, approversFor, evaluate, buildContext, guardPath, denyText, bashTargets, mcpTargets,
  findRegions, regionViolations, regionSpecs, simulateWrite, MARKER,
  changedStaged, changedSince, changedWorktree,
};
