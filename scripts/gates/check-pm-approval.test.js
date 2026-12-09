'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { parseReviews, approvedPms } = require('./check-pm-approval');

const CLI = path.join(__dirname, 'check-pm-approval.js');
const rv = (login, state, commit_id, submitted_at) => ({ user: { login }, state, commit_id, submitted_at });

test('PM approve đúng commit cuối thì đạt, không phân biệt hoa thường', () => {
  assert.deepStrictEqual(approvedPms([rv('TrungHT', 'APPROVED', 'abc', '2026-01-01')], ['trunght'], 'abc'), ['trunght']);
});

test('approve của commit cũ mất hiệu lực sau khi có push mới', () => {
  assert.deepStrictEqual(approvedPms([rv('trunght', 'APPROVED', 'old', '2026-01-01')], ['trunght'], 'new'), []);
});

test('review mới nhất của PM quyết định: sau approve mà yêu cầu sửa/bị dismiss thì không đạt', () => {
  const a = rv('trunght', 'APPROVED', 'abc', '2026-01-01');
  assert.deepStrictEqual(approvedPms([a, rv('trunght', 'CHANGES_REQUESTED', 'abc', '2026-01-02')], ['trunght'], 'abc'), []);
  assert.deepStrictEqual(approvedPms([a, rv('trunght', 'DISMISSED', 'abc', '2026-01-02')], ['trunght'], 'abc'), []);
});

test('COMMENTED không làm mất approve trước đó', () => {
  const list = [rv('trunght', 'APPROVED', 'abc', '2026-01-01'), rv('trunght', 'COMMENTED', 'abc', '2026-01-02')];
  assert.deepStrictEqual(approvedPms(list, ['trunght'], 'abc'), ['trunght']);
});

test('người khác approve không thay được PM', () => {
  assert.deepStrictEqual(approvedPms([rv('leader', 'APPROVED', 'abc', '2026-01-01')], ['trunght'], 'abc'), []);
});

test('parseReviews: gộp nhiều trang JSON liền nhau và chấp nhận rỗng', () => {
  assert.strictEqual(parseReviews('[{"a":1}]\n[{"a":2}]').length, 2);
  assert.deepStrictEqual(parseReviews('  '), []);
});

test('CLI: mã thoát 0 khi có PM approve, 1 khi chưa', () => {
  const run = (reviews) => spawnSync('node', [CLI, '--pm', 'trunght', '--sha', 'abc'], { input: JSON.stringify(reviews), encoding: 'utf8' });
  assert.strictEqual(run([rv('trunght', 'APPROVED', 'abc', '2026-01-01')]).status, 0);
  const r = run([]); assert.strictEqual(r.status, 1); assert.match(r.stderr, /Chưa có PM/);
  assert.strictEqual(spawnSync('node', [CLI], { input: '[]', encoding: 'utf8' }).status, 1); // thiếu tham số
});
