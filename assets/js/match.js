/* Matching jobs and games to a member's profile.
 *
 * One set of rules, used by the pages (/jobs/, /account/, /games/) and by the Worker's
 * daily email (worker/src/account.js), so the email and the site always agree.
 * Which country a role is in comes from places.js, so load that first. Plain ES5, no DOM.   Browser: window.TTHMatch   Node/Worker: import M from '…/match.js'
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./places.js'));
  else root.TTHMatch = factory(root.TTHPlaces);
})(typeof self !== 'undefined' ? self : this, function (PLACES) {
  var CATS = ['Software Engineering', 'Data & AI', 'DevOps & Infrastructure', 'Cybersecurity', 'Design', 'Product & Operations', 'QA & Testing', 'Technical Support'];
  // Home is the member's own country (profile.country). 'Kenya' is what it was called before members had one.
  var REGIONS = ['Home', 'Kenya', 'Rest of Africa', 'Remote'];
  // A level someone picks -> the stages (jobs-feeds.js stageOf) that suit them. '' is a role with no early-career wording.
  var LEVELS = { intern: ['intern', 'apprentice'], graduate: ['graduate', 'entry'], entry: ['entry', 'graduate'], experienced: [''] };

  function has(text, word) {       // whole words, so "Java" does not match "JavaScript" and "Go" does not match "Google"
    var w = String(word).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !!w && new RegExp('(^|[^a-z0-9+#])' + w + '(?![a-z0-9+#])').test(String(text || '').toLowerCase());
  }
  function wants(p) { return !!(p && ((p.cats || []).length || (p.skills || []).length || (p.regions || []).length || p.level)); }

  function homeOf(p) { return p.country === undefined ? 'KE' : p.country; }
  function local(p, j) { return PLACES.isIn(j, homeOf(p)); }
  function inPlace(p, j) {
    var r = p.regions || [], at = PLACES.ofJob(j), home = homeOf(p);
    if (!r.length) return true;
    if (r.indexOf('Remote') >= 0 && j.region === 'Remote') return true;
    if (r.indexOf('Home') >= 0 && PLACES.isIn(j, home)) return true;
    if (r.indexOf('Kenya') >= 0 && PLACES.isIn(j, 'KE')) return true;
    return r.indexOf('Rest of Africa') >= 0 && at.some(function (c) { return c !== home; });
  }
  /** null when the job does not fit; otherwise { score, why: [words that matched] }. */
  function job(p, j, now) {
    if (!wants(p) || !j) return null;
    if (!inPlace(p, j)) return null;
    if (p.level && LEVELS[p.level] && LEVELS[p.level].indexOf(j.stage || '') < 0) return null;
    var score = 1, why = [], hit = false, more = (j._tags || j.tags || []).join(' ') + ' ' + (j.excerpt || '');
    (p.skills || []).forEach(function (s) {
      if (has(j.title, s)) { score += 4; why.push(s); hit = true; }
      else if (has(more, s)) { score += 2; why.push(s); hit = true; }
    });
    (p.cats || []).forEach(function (c) { if ((j.cats || []).indexOf(c) >= 0) { score += 3; why.push(c); hit = true; } });
    if (((p.cats || []).length || (p.skills || []).length) && !hit) return null;
    var age = ((now || Date.now()) - Date.parse(j.date || '')) / 864e5;
    if (age <= 3) score += 1;
    if (p.country && local(p, j)) score += 2;          // their own country first
    return { score: score, why: why };
  }
  /** Best first, newest first among equals: [{ job, score, why }]. */
  function jobs(p, list, now) {
    var out = [];
    (list || []).forEach(function (j) { var m = job(p, j, now); if (m) out.push({ job: j, score: m.score, why: m.why }); });
    return out.sort(function (a, b) { return b.score - a.score || (Date.parse(b.job.date) || 0) - (Date.parse(a.job.date) || 0); });
  }

  /** Games to try next: kinds they picked, then kinds they already play, never one they have played. */
  function games(list, o, n) {
    o = o || {};
    var played = o.played || [], likes = o.likes || [], weight = {}, top = o.popular || [];
    likes.forEach(function (c) { weight[c] = (weight[c] || 0) + 3; });
    (list || []).forEach(function (g) { if (played.indexOf(g.slug) >= 0) weight[g.cat] = (weight[g.cat] || 0) + 1; });
    var used = {};
    return (list || []).filter(function (g) { return weight[g.cat] && played.indexOf(g.slug) < 0 && !(o.phone && !g.phone); })
      .map(function (g, i) {
        var pop = top.indexOf(g.slug);
        return { game: g, liked: likes.indexOf(g.cat) >= 0, s: weight[g.cat] + (g.embed ? 1 : 0) + (pop >= 0 ? 1 - pop / (top.length || 1) : 0), i: i };
      })
      .sort(function (a, b) { return b.s - a.s || a.i - b.i; })
      .filter(function (x) { used[x.game.cat] = (used[x.game.cat] || 0) + 1; return used[x.game.cat] <= 2; })     // a mix, not four of one kind
      .slice(0, n || 4);
  }
  return { CATS: CATS, REGIONS: REGIONS, LEVELS: LEVELS, wants: wants, local: local, job: job, jobs: jobs, games: games, has: has };
});
