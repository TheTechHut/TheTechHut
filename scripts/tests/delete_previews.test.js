#!/usr/bin/env node
/*
 * Which preview copies are deleted when a pull request closes (scripts/delete_previews.js),
 * against a pretend Firebase and GitHub. No network.
 *
 *   node scripts/tests/delete_previews.test.js
 */
'use strict';
var assert = require('assert'), crypto = require('crypto');
var P = require('../delete_previews.js');

var S = 'projects/1/sites/ai-study-pal/channels/';
assert.strictEqual(P.prOf(S + 'pr18-claude-project-threa'), 18);
['live', 'pr-notes', 'pr18', 'staging-pr18-x', 'preview'].forEach(function (id) { assert.strictEqual(P.prOf(S + id), 0, id); });

var key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), deleted, broken;
var STATE = { 17: 'closed', 18: 'closed', 20: 'open', 180: 'open' };
var PAGES = { '': { channels: [{ name: S + 'live' }, { name: S + 'pr17-a' }, { name: S + 'pr18-b' }, { name: S + 'staging' }], nextPageToken: 'two' },
  two: { channels: [{ name: S + 'pr20-c' }, { name: S + 'pr180-d' }, { name: S + 'pr99-unknown' }] } };
global.fetch = async function (url, init) {
  url = String(url); init = init || {};
  if (url === 'https://oauth2.googleapis.com/token') {
    var p = String(init.body.get('assertion')).split('.');
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(p[0] + '.' + p[1]), key.publicKey, Buffer.from(p[2], 'base64url')), 'signed with the account key');
    return Response.json({ access_token: 'g' });
  }
  if (url.startsWith('https://api.github.com/repos/o/r/pulls/')) {
    assert.strictEqual(init.headers.Authorization, 'Bearer h');
    var st = STATE[url.split('/').pop()];
    return st ? Response.json({ state: st }) : new Response('{}', { status: 404 });
  }
  assert.strictEqual(init.headers.Authorization, 'Bearer g');
  if (init.method === 'DELETE') { if (broken && url.endsWith(broken)) return new Response('{}', { status: 500 }); deleted.push(url.split('/').pop()); return Response.json({}); }
  return Response.json(PAGES[new URL(url).searchParams.get('pageToken') || '']);
};
var ENV = { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'a@b', private_key: key.privateKey.export({ type: 'pkcs8', format: 'pem' }) }), GITHUB_TOKEN: 'h', GITHUB_REPOSITORY: 'o/r' };
console.log = function () {};

(async function () {
  // A pull request GitHub cannot show is left alone, and the run says so.
  deleted = []; await assert.rejects(P.run(ENV), /pr99-unknown \(reading its pull request: HTTP 404\)/);
  assert.deepStrictEqual(deleted, ['pr17-a', 'pr18-b'], 'closed ones only: not live, not staging, not 20 or 180');
  PAGES.two.channels.pop();
  deleted = []; assert.deepStrictEqual(await P.run(ENV, true), { gone: ['pr17-a', 'pr18-b'], kept: ['pr20-c', 'pr180-d'] }); assert.deepStrictEqual(deleted, [], 'a dry run deletes nothing');
  // One that will not go does not stop the rest.
  broken = 'pr17-a'; deleted = []; await assert.rejects(P.run(ENV), /pr17-a \(deleting it: HTTP 500\)/); assert.deepStrictEqual(deleted, ['pr18-b']);
  process.stdout.write('delete previews: closed pull requests only\n');
})().catch(function (e) { console.error(e); process.exit(1); });
