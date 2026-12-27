#!/usr/bin/env node
/*
 * Delete the preview copies of pull requests that are closed.
 *
 * Every pull request gets a preview: a full copy of the site on Firebase Hosting (channel
 * "pr18-branch-name"), kept for 7 days. Enough of them fill the project's storage, and then
 * Firebase refuses to update the live site as well. .github/workflows/delete-previews.yml runs
 * this each time a pull request closes.
 *
 * It looks at every preview, not only the one just closed, so a copy missed once is caught the
 * next time. A copy is deleted only when GitHub says its pull request is closed. The live site and
 * any channel not named "pr<number>-..." are never touched.
 *
 *   FIREBASE_SERVICE_ACCOUNT='{...}' GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/delete_previews.js [--dry-run]
 */
'use strict';
var crypto = require('crypto');

var SITE = 'ai-study-pal', API = 'https://firebasehosting.googleapis.com/v1beta1/';

// The pull request a channel belongs to, or 0: "sites/x/channels/pr18-claude-project-threa" is 18.
function prOf(name) {
  var m = /\/channels\/pr(\d+)-[^/]+$/.exec(name || '');
  return m ? +m[1] : 0;
}

async function ask(url, init, what) {
  var r = await fetch(url, Object.assign({ signal: AbortSignal.timeout(30000) }, init));
  if (!r.ok) throw new Error(what + ': HTTP ' + r.status);      // never the answer itself: this log is public
  return r.json();
}

// A short-lived Google token from the service account the deploys already use.
async function googleToken(account) {
  var b64 = function (x) { return Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url'); };
  var now = Math.floor(Date.now() / 1000), aud = 'https://oauth2.googleapis.com/token';
  var claim = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase', aud: aud, iat: now, exp: now + 600 });
  var jwt = claim + '.' + crypto.sign('RSA-SHA256', Buffer.from(claim), account.private_key).toString('base64url');
  var r = await ask(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) }, 'signing in to Google');
  return r.access_token;
}

async function run(env, dry) {
  var google = { Authorization: 'Bearer ' + await googleToken(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)) };
  var github = { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'delete-previews' };
  var names = [], page = '';
  do {
    var d = await ask(API + 'sites/' + SITE + '/channels?pageSize=100' + (page ? '&pageToken=' + encodeURIComponent(page) : ''), { headers: google }, 'listing the previews');
    (d.channels || []).forEach(function (c) { if (prOf(c.name)) names.push(c.name); });
    page = d.nextPageToken || '';
  } while (page);

  var gone = [], kept = [], failed = [];
  for (var i = 0; i < names.length; i++) {
    var id = names[i].split('/').pop();
    try {
      var pr = await ask('https://api.github.com/repos/' + env.GITHUB_REPOSITORY + '/pulls/' + prOf(names[i]), { headers: github }, 'reading its pull request');
      if (pr.state !== 'closed') { kept.push(id); continue; }
      if (!dry) await ask(API + names[i], { method: 'DELETE', headers: google }, 'deleting it');
      gone.push(id);
    } catch (e) { failed.push(id + ' (' + e.message + ')'); }      // the others still get their turn
  }
  console.log((dry ? 'would delete: ' : 'deleted: ') + (gone.join(', ') || 'none'));
  console.log('kept, still open: ' + (kept.join(', ') || 'none'));
  if (failed.length) throw new Error('not deleted: ' + failed.join(', '));
  return { gone: gone, kept: kept };
}

if (require.main === module) {
  run(process.env, process.argv.indexOf('--dry-run') > 0).catch(function (e) { console.error(e.message); process.exit(1); });
}
module.exports = { run: run, prOf: prOf };
