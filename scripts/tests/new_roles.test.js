// node scripts/tests/new_roles.test.js
'use strict';
var assert = require('assert');
var B = require('../build_jobs_board.js');
var now = new Date('2026-12-23T06:00:00Z');
var prev = { jobs: [{ id: 'old' }, { id: 'recent', added: '2026-12-22T18:00:00Z' }, { id: 'aged', added: '2026-12-20T00:00:00Z' }] };
var jobs = ['old', 'recent', 'aged', 'fresh'].map(function (id) { return { id: id, title: 'Junior Dev', region: 'Kenya', url: 'https://x.test/' + id }; });
B.markSeen(prev, jobs, now);
assert.deepStrictEqual(jobs.map(function (j) { return j.added; }), [undefined, '2026-12-22T18:00:00Z', '2026-12-20T00:00:00Z', now.toISOString()]);
assert.deepStrictEqual(B.newRoles(jobs, now).map(function (j) { return j.id; }), ['recent', 'fresh']);
assert.strictEqual(B.newRoles(jobs, now)[0].stage, 'entry');
// With no earlier board to compare to, nothing is announced as new.
var first = [{ id: 'a', title: 'x' }]; B.markSeen(null, first, now); assert.strictEqual(first[0].added, undefined);
console.log('ok - only roles missing from the last board are new, for 36 hours');
