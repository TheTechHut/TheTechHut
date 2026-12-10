/* GOMYCODE demo board: which roles fit their graduates, and how they are
 * labelled. Shared by the board page (gomycodecasestudy/index.html) and the
 * role pages built for it (scripts/build_gomycode_pages.js), so both agree.
 */
(function (root) {
  // GOMYCODE's tracks, mapped from the board's categories and role titles.
  var AI = /\b(ai|a\.i\.|artificial intelligence|machine learning|ml|llm|deep learning|nlp|computer vision|generative|genai|prompt)\b/i;
  var SEC = /\b(security|cyber|soc|penetration|pentest|infosec|grc)\b/i;
  var DESIGN = /\b(ui|ux|product design(er)?|user experience|interaction design|visual design)\b/i;
  var DATA = /\b(data|analytics?|business intelligence|bi|insights?|sql|power bi|tableau|reporting analyst)\b/i;
  var TRACKS = [
    ['all', 'All tracks'],
    ['software', 'Software Development'],
    ['data', 'Data Analytics'],
    ['ai', 'AI'],
    ['cyber', 'Cybersecurity'],
    ['design', 'UI/UX Design']
  ];
  // Some employers' own categories are loose (a management trainee filed under engineering), so
  // titles that are clearly not one of the five tracks are left out.
  var NOT_TECH = /\b(management trainee|interpreter|tutorial fellow|lecturer|graphic designer|content designer|sales|marketing (manager|executive|officer)|accounts? (payable|receivable)|accountant|actuarial|financial analyst|credit analyst|tax|treasury|payroll|procurement|legal|compliance analyst|market developer|business develop(er|ment))\b/i;
  var TECH = /\b(software|developer|engineer|data|analyst|security|cyber|ui|ux|ai|machine learning|devops|cloud|qa|tester)\b/i;
  var SOFTWARE = /\b(software|developer|engineer(ing)?|devops|sre|cloud|platform|back[- ]?end|front[- ]?end|full[- ]?stack|mobile|android|ios|web|qa|test(er|ing)?|python|java|javascript|typescript|react|node|\.net|php|golang|programmer|architect|system administrator|sysadmin|network|it support|infrastructure)\b/i;
  function tracksOf(j) {
    var c = (j.cats || []).join('|'), t = j.title || '', out = [];
    if (NOT_TECH.test(t) && !TECH.test(t.replace(NOT_TECH, ''))) return out;
    if (/Cybersecurity/.test(c) || SEC.test(t)) out.push('cyber');
    if (/UI & UX/.test(c) || DESIGN.test(t)) out.push('design');
    if (AI.test(t)) out.push('ai');
    // Employers' own categories are only a hint: the title has to say it too.
    if (DATA.test(t) && out.indexOf('ai') < 0) out.push('data');
    else if (/Data Science/.test(c) && /\b(analyst|scientist|engineer)\b/i.test(t) && out.indexOf('ai') < 0) out.push('data');
    if (SOFTWARE.test(t) && out.indexOf('cyber') < 0 && out.indexOf('data') < 0) out.push('software');
    return out.filter(function (x, i) { return out.indexOf(x) === i; });
  }
  // Experience level from the employer's own field when it has one, else from the title.
  var ENTRY = /\b(intern|internship|graduate|grad|junior|jr|entry[- ]level|trainee|attach[eé]|attachment|apprentice(ship)?|fellow(ship)?|early careers?)\b/i;
  var SENIOR = /\b(senior|sr|lead|principal|staff|head|manager|director|architect|vp|chief|expert)\b/i;
  var LEVELS = [['all', 'All levels'], ['entry', 'Entry & internships'], ['mid', 'Mid-level or not stated'], ['senior', 'Senior & lead']];
  function levelOf(j) {
    var l = (j.level || '').toLowerCase(), t = j.title || '';
    if (/senior|director|lead|executive/.test(l)) return 'senior';
    if (ENTRY.test(t) && !SENIOR.test(t)) return 'entry';
    if (/entry|junior|intern|graduate/.test(l)) return 'entry';
    if (SENIOR.test(t)) return 'senior';
    return 'mid';
  }
  // GOMYCODE's African countries, found in each role's location (a role can list several).
  var COUNTRIES = [
    ['Kenya', /kenya|nairobi|mombasa|kisumu/i], ['Nigeria', /nigeria|lagos|abuja|ibadan/i], ['Egypt', /egypt|cairo|alexandria|giza/i],
    ['Morocco', /morocco|maroc|casablanca|rabat|marrakech|tangier/i], ['Tunisia', /tunisia|tunisie|\btunis\b|sfax|sousse/i],
    ['Algeria', /algeria|alg[eé]rie|algiers|\balger\b|\boran\b/i], ["Côte d'Ivoire", /ivoire|ivory coast|abidjan/i], ['Senegal', /senegal|s[eé]n[eé]gal|dakar/i]
  ];
  var WHERE = [['all', 'Everywhere']].concat(COUNTRIES.map(function (c) { return [c[0], c[0]]; })).concat([['Remote', 'Remote'], ['other', 'Other African countries']]);
  var REGION_RANK = { Kenya: 0, Remote: 1, 'Rest of Africa': 2 };
  function countriesOf(j) {
    var loc = (j.location || '') + ' ' + (j.where || ''), out = [];
    COUNTRIES.forEach(function (c) { if (c[1].test(loc) || (c[0] === 'Kenya' && j.region === 'Kenya')) out.push(c[0]); });
    return out;
  }
  function inWhere(j, v) {
    if (v === 'Remote') return j.region === 'Remote';
    if (v === 'other') return j.region === 'Rest of Africa' && !j._c.length;
    return j._c.indexOf(v) >= 0;
  }

  var TAG_NAMES = { software: 'Software', data: 'Data Analytics', ai: 'AI', cyber: 'Cybersecurity', design: 'UI/UX' };
  var LEVEL_NAMES = { entry: 'Entry-level', mid: 'Mid-level or not stated', senior: 'Senior & lead' };
  /** A role on the GOMYCODE board: open to their regions and in one of their tracks. Adds _t, _l, _c. */
  function prepare(j) {
    if (REGION_RANK[j.region] == null || !j.title || !j.url) return null;
    j._t = tracksOf(j); j._l = levelOf(j); j._c = countriesOf(j);
    return j._t.length ? j : null;
  }
  var api = { TRACKS: TRACKS, LEVELS: LEVELS, WHERE: WHERE, REGION_RANK: REGION_RANK, TAG_NAMES: TAG_NAMES, LEVEL_NAMES: LEVEL_NAMES,
              tracksOf: tracksOf, levelOf: levelOf, countriesOf: countriesOf, inWhere: inWhere, prepare: prepare,
              rolePath: function (j) { return '/gomycodecasestudy/role/' + j.page + '/'; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GMCBoard = api;
})(this);
