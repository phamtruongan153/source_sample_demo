#!/usr/bin/env node
'use strict';
/**
 * Cổng "PM approve" cho PR vào staging/main.
 * Đọc danh sách review của PR (JSON từ `gh api --paginate repos/<repo>/pulls/<n>/reviews`) qua stdin.
 * Đạt khi ít nhất một PM có review mới nhất là APPROVED và gắn với commit cuối của PR (push mới làm approve cũ mất hiệu lực).
 *
 *   gh api --paginate repos/$REPO/pulls/$PR/reviews | node scripts/gates/check-pm-approval.js --pm trunght --sha $HEAD_SHA
 */

const STATES = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

/** `gh api --paginate` nối nhiều mảng JSON liền nhau ([...][...]); gộp lại thành một mảng. */
function parseReviews(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return JSON.parse(trimmed.replace(/\]\s*\[/g, ','));
}

/** Trả về login (chữ thường) của các PM đang approve commit `sha`. */
function approvedPms(reviews, pms, sha) {
  const latest = new Map(); // login -> review mới nhất thuộc APPROVED/CHANGES_REQUESTED/DISMISSED
  for (const r of reviews) {
    if (!STATES.has(r.state) || !r.user) continue;
    const who = r.user.login.toLowerCase();
    const cur = latest.get(who);
    if (!cur || r.submitted_at > cur.submitted_at) latest.set(who, r);
  }
  const wanted = pms.map((p) => p.trim().toLowerCase()).filter(Boolean);
  return wanted.filter((p) => latest.has(p) && latest.get(p).state === 'APPROVED' && latest.get(p).commit_id === sha);
}

module.exports = { parseReviews, approvedPms };

if (require.main === module) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const pms = (arg('--pm') || '').split(',');
  const sha = arg('--sha');
  if (!sha || !pms.some((p) => p.trim())) { process.stderr.write('Thiếu --pm <login[,login]> hoặc --sha <commit cuối>\n'); process.exit(1); }
  let raw = '';
  process.stdin.on('data', (d) => (raw += d)).on('end', () => {
    let ok;
    try { ok = approvedPms(parseReviews(raw), pms, sha); }
    catch (e) { process.stderr.write(`Không đọc được danh sách review: ${e.message}\n`); process.exit(1); }
    if (ok.length) { process.stdout.write(`✔ PM đã approve: ${ok.join(', ')}\n`); process.exit(0); }
    process.stderr.write(`✖ Chưa có PM (${pms.join(', ')}) approve commit cuối ${sha.slice(0, 7)} của PR này.\n`);
    process.exit(1);
  });
}
