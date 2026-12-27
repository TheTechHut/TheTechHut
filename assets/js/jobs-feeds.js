/* The Tech Hut jobs board: where the roles come from and how they are read.
 *
 * Shared by the page (/jobs/), which falls back to reading the feeds live, and
 * by scripts/build_jobs_board.js, which reads them every few hours on GitHub
 * Actions and writes /data/jobs-board.json, the one small file the page loads
 * first. Plain ES5 with no DOM, so it runs in the browser and in Node 18+.
 *
 * Browser: <script src="/assets/js/places.js"></script>, then jobs-feeds.js -> window.TTHFeeds
 * Node:    var F = require('../assets/js/jobs-feeds.js')
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./places.js'));
  else root.TTHFeeds = factory(root.TTHPlaces);
})(this, function (PLACES) {
  // --- helpers -------------------------------------------------------------
  // External text is untrusted: strip markup entirely, decode the common entities.
  // No DOM here, so the same code runs in the browser and in Node.
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
  function decode(t) {
    return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e[0] === '#') {
        var n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return Object.prototype.hasOwnProperty.call(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
    });
  }
  function clean(s, max) {
    if (!s) return '';
    var t = String(s).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
    t = decode(decode(t)).replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    if (max) t = t.replace(/\[?https?:\/\/[^\s\]]+\.(?:png|jpe?g|gif|svg|webp)[^\s\]]*\]?/gi, ' ').replace(/\s+/g, ' ').trim();      // a picture's address is not a summary
    return max && t.length > max ? t.slice(0, max).replace(/\s\S*$/, '') + '…' : t;
  }
  // For .map(): map also passes the position, which clean() would take as the length to cut at.
  function plain(s) { return clean(s); }
  function titleCase(s) {
    return String(s || '').replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); }).trim();
  }
  function ago(iso) {
    var t = Date.parse(iso); if (isNaN(t)) return '';
    var m = Math.floor((Date.now() - t) / 60000);
    if (m < 60) return m <= 1 ? 'just now' : m + ' min ago';
    var h = Math.floor(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    var d = Math.floor(h / 24); if (d < 30) return d + (d === 1 ? ' day ago' : ' days ago');
    var mo = Math.floor(d / 30); return mo + (mo === 1 ? ' month ago' : ' months ago');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }

  // Remote OK's tags are unreliable (a retail role comes tagged "dev"), so roles are
  // classified on the job TITLE only, in three tiers: strong tech wins outright,
  // an explicit non-tech word rules a role out, otherwise a looser tech match decides.
  var STRONG = /(developer|engineer|engineering|software|programmer|devops|\bsre\b|full.?stack|front.?end|back.?end|data scien|data analyst|data engineer|machine learning|\bml\b|\bai\b|cyber ?security|infosec|\bqa\b|\bux\b|\bui\b|product design|product manager|web design|technical writer|solutions architect|cloud|database|sysadmin|systems? administrator|network admin|it support|help ?desk|scrum|technical support|systems analysis|applications? development)/i;
  var NONTECH = /(maintenance|janitor|cleaner|housekeep|store manager|retail|cashier|barista|waiter|waitress|chef|cook|nurse|caregiver|therapist|driver|delivery|warehouse|forklift|teacher|tutor|babysit|nanny|landscap|plumb|electrician|carpent|welder|mechanic|security guard|receptionist|dog |groom|business develop|relationship manager)/i;
  var TECH = /(develop|engineer|software|front.?end|back.?end|full.?stack|data|devops|cloud|security|mobile|\bios\b|android|python|javascript|typescript|react|node|\bjava\b|golang|\brust\b|\bruby\b|php|design|\bui\b|\bux\b|product|\bqa\b|machine.?learning|\bai\b|\bml\b|analyst|architect|sre|platform|\bapi\b|database|sql|\bit\b|\bict\b|cyber|scrum|webflow|wordpress)/i;
  // The same work in French and Portuguese, for Dakar, Abidjan, Kinshasa, Luanda or Maputo.
  var TECH_FR_PT = /(d[ée]veloppeu(r|se)|informatique|informaticien|logiciel|cyber ?-?s[ée]curit[ée]|num[ée]rique|base(s)? de donn[ée]es|gestion(naire)? de(s)? (donn[ée]es|l.information)|syst[èe]mes? d.information|syst[èe]mes? et r[ée]seaux?|r[ée]seaux? (et |& ?)?(syst|t[ée]l[ée]com|informati|telco|s[ée]curit|ip\b)|s[ée]curit[ée] (des? )?(si\b|cloud|r[ée]seaux?|syst|informati)|ing[ée]nieur (r[ée]seau|syst|logiciel|donn|data|devops|cloud)|inform[áa]tic[ao]|programador|desenvolvedor|(base|banco|analista|engenheiro|gestor|cientista) de dados|sistemas de informa[çc][ãa]o|t[ée]l[ée]comunica|telecomunica)/i;
  function isTechRole(title) {
    if (STRONG.test(title) || TECH_FR_PT.test(title)) return true;
    if (NONTECH.test(title)) return false;
    return TECH.test(title);
  }
  // Aid agencies and other employers whose jobs are mostly not in tech (field: true at COMPANIES).
  // There "engineer" is often water or roads, "security" is guards, "development" is aid and
  // "design" is a survey, so a title counts only when it names computing or data work itself.
  var FIELD_TECH = /(software|programmer|full.?stack|front.?end|back.?end|devops|\bsre\b|(web|apps?|applications?|mobile|java|python|php|\.net|solutions?|systems?|cloud|power ?bi|crm|erp|database|backend|frontend|android) (developer|engineer|architect|analyst|admin\w*)|developer\b(?! relations)|\bdata (analy|scien|engineer|manage|architect|assistant|officer|associate|specialist|quality|governance|visuali|system|base|entry|platform|and analytics|& analytics)|database|machine learning|artificial intelligence|\bai\b|cyber|info(rmation)? ?sec|\bict\b|information (and communications? )?technolog|information (management|systems?)|\bgis\b|geospatial|digital(?! (market|sales|content|media|communicat|fundrais|engage))|cloud|network (engineer|admin|technician|analyst|specialist|security)|telecom|\bux\b|\bui\b|\bm365\b|office 365|\berp\b|business intelligence|power ?bi|help ?desk|service ?desk|technical support|systems? (support|administ|integrat|interoperab|security|analy|develop|and data)|machine.?learning|product (manager|owner|designer)|technology (officer|manager|lead|specialist|associate|intern|assistant)|innovation and technology)/i;
  // "IT" and "TIC" in capitals only: "it" is also an English word.
  function isFieldTech(title) {
    title = String(title || '').replace(/\b(business|land|property|curriculum|content|training|partnerships?) developer/gi, '');
    return FIELD_TECH.test(title) || TECH_FR_PT.test(title) || /\b(IT|TIC|TI)\b/.test(title);
  }
  function fits(title, co) {
    return co && co.field ? isFieldTech(title) : isTechRole(title) || PROGRAMME.test(title);
  }
  // Where is the role? Kenya first, then the rest of Africa, then anywhere-remote.
  var KE = /(kenya|nairobi|mombasa|kisumu|eldoret|nakuru|nyeri|kakamega|thika|machakos|kilifi|rukanga|sagana|naivasha|malindi)/i;
  var RM = /(remote|anywhere|worldwide|distributed|global)/i;
  // Remote roles anyone can take, wherever they live (EMEA includes Africa).
  var RM_OPEN = /(anywhere|worldwide|world|global|distributed|emea|international)/i;
  // Words that go with "remote" without naming a place; whatever is left names one.
  var RM_WORDS = /\b(remote|remotely|fully|home|based|office|work|from|wfh|first|friendly|ok|only|in|the|your|any|hybrid|location|locations|role|position)\b/gi;
  var REGION_RANK = { 'Kenya': 0, 'Rest of Africa': 1, 'Remote': 2, 'Elsewhere': 3 };
  // A role posted in several places: show the main one, but say so when Kenya is among the
  // others, and sort it by every place it is open in (j.where).
  function placeLabel(main, others) {
    main = clean(main); others = (others || []).map(plain).filter(function (o) { return o && o !== main; });
    if (!main && others.length) main = others.shift();
    if (!others.length) return main;
    if (!KE.test(main)) {
      var ke = others.filter(function (o) { return KE.test(o); })[0];
      if (ke) return main + ' · also ' + ke;
    }
    return main + ' + ' + others.length + ' more';
  }
  // Early careers, from the title: internships and attachments, apprenticeships,
  // graduate and trainee schemes, and entry-level roles.
  var STAGES = [
    ['intern',     /\bintern(s|ship|ships)?\b|\battach(ment|ee)\b|industrial training|work[- ]study|placement student/i, 'Internship'],
    ['apprentice', /apprentic/i, 'Apprenticeship'],
    ['graduate',   /graduate|trainee|early[- ]careers?|\bgrad\b|young professional/i, 'Graduate scheme'],
    ['entry',      /junior|entry[- ]level|\bjr\b/i, 'Entry level']
  ];
  function stageOf(title, level) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i][1].test(title || '')) return STAGES[i][0];
    return /^entry/i.test(level || '') ? 'entry' : '';
  }
  function stageLabel(key) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i][0] === key) return STAGES[i][2];
    return '';
  }
  // A whole programme ("Graduate Programme 2027") is let through even without a tech word in it.
  // Universities (academic: true): teaching and research posts count when their subject is tech.
  var ACADEMIC = /(lecturer|faculty|professor|tutorial fellow|tutor|instructor|teaching|post.?doc|research (fellow|assistant|associate)|researcher|chair in)/i;
  var ACADEMIC_TOPIC = /(comput|software|information (systems|technology|science)|\bict\b|\bit\b|data|statistic|math|artificial intelligence|\bai\b|machine learning|cyber|network|electrical|electronic|engineering|informatics|digital|actuarial)/i;
  function isAcademicTech(title) { return ACADEMIC.test(title) && ACADEMIC_TOPIC.test(title); }
  var PROGRAMME = /(graduate|trainee|internship|apprenticeship|attachment)\s+(programme|program|scheme)|management trainee|graduate trainee/i;
  function regionOf(loc) {
    var l = loc || '', at = PLACES.of(l);        // the countries it names (places.js)
    if (at.indexOf('KE') >= 0) return 'Kenya';
    if (at.length) return 'Rest of Africa';
    if (/^[A-Z]{2}$/i.test(l.trim())) return 'Elsewhere';
    if (!RM.test(l)) return 'Elsewhere';
    if (RM_OPEN.test(l)) return 'Remote';
    // "Remote" beside a named place ("Seattle, San Francisco, Remote", "Remote - US",
    // "Dublin (remote)") is remote within that place, not open to Africa.
    return l.replace(RM_WORDS, ' ').replace(/[^a-z]+/gi, ' ').trim() ? 'Elsewhere' : 'Remote';
  }
  // A role in a named place outside Africa (not a missing location) is not shown:
  // the board is for people in Africa. africa: true also drops roles with no place.
  function abroad(j) { return j.region === 'Elsewhere' && !!j.location && !/^not stated$/i.test(j.location) && /[a-z]/i.test(j.location); }

  // Which field a role belongs to, from its title: one of match.js's CATS, or OTHER. "For you" and
  // the job emails show roles by field, so a field is given only when the title names that work: a
  // financial analyst is not Data & AI, and a civil engineer is not Software Engineering. OTHER
  // roles stay on the board, under a filter of their own.
  var OTHER = 'Other fields';
  // Work outside every field, even when the title names a product or a team ("Sales Engineer, Identity Security").
  var BUSINESS = /\b((pre-?)?sales|marketing|gtm|go-to-market|vice president|account (executive|manager|director|analyst)|(business|market|leadership|talent|people) development|learning (and|&) development|partnerships?|people partner|recruit\w*|talent acquisition|human resources|hr|buyer|procurement|copywriter|legal|counsel|audit|entrepreneurship|customer engineer\w*|(analyst|developer) relations|ai (\w+ )?(train(er|ing)|evaluat\w+))\b/i;
  // "Developer", "design" and "test" in trades that are not ours.
  var NOT_OURS = /\b(business|market|trade|publisher|property|land|real estate|curriculum|content|hw|hardware) develop+er\w*|\b(furniture|interior|fashion|floral|proposal|survey|curriculum|instructional|learning|mechanical|automotive|aerospace|eco-?) ?-?design\w*|\bswift ?ui\b|\bcritical infrastructure\b|\bquality assurance (&|and) food safety\b|\blinguistic tester\b/gi;
  // In this order: a "Data Product Manager" is product work, a "Cloud Security Engineer" is security.
  var FIELDS = [
    ['Cybersecurity', /cyber|info(rmation)? ?sec(urity)?\b|information systems? security|dev ?sec ?ops|pen(etration)?[- ]?test|\bgrc\b|\bsiem\b|(insider|cyber) threat|threat (intel|hunt|analy|detect)\w*|\bsoc\b|\biam\b|data (& ?|and )?(privacy|protection)|privacy engineer|\b(it|ict|network|cloud|product|app|application|data|platform|offensive)( (&|and))? security|security (software )?(engineer|analyst|architect|specialist|consultant|operations? (cent|engineer|analyst)|risk|research|compliance|technical|standards|& (sdwan|compliance))|s[ée]curit[ée] (cloud|l\d|des? (r[ée]seaux|syst|donn|l?.?info)|informati|si\b)|architecte s[ée]curit/i],
    ['QA & Testing', /\bqa\b(?!\/qc)|\bsdet\b|end-to-end test|quality assurance( (engineer|analyst|tester|automation|specialist|&|and)|$)|software quality|\b(tester|testing|test (engineer|analyst|automation|lead|manager)|(automation|technical|software) test\w*)\b/i],
    ['Product & Operations', /\bproduct (manager|owner|lead|management|operations|analyst|director|specialist)\b|\b(head|vp|svp|chief|director) (of )?product( officer)?\b(?! \w)|\bdigital products\b|\bpo\b|scrum master|agile (coach|delivery|lead)|delivery manager|\b(technical|software|digital|it|ict|data) (project|program(me)?) (manager|lead|coordinator)|(business|process|systems?|functional) analyst|business (and|&) systems? analysis/i],
    ['Data & AI', /\bdata\b(?! ?cent(er|re))|database|base de donn|donn[ée]es|\bdados\b|analytics|\b(ai|ia|ml|bi)\b|artificial intelligence|machine.?learning|mlops|\bllm|business intelligence|power ?bi|statistic|information management|\bgis\b|geospatial/i],
    ['Design', /\b(ux|ui)\b|user experience|\b(product|graphic|motion|visual|web|digital|communication|brand|interaction|service|game|3d) design|\bdesigner\b/i],
    ['Technical Support', /\b(technical|tech|it|ict|application|linux|cloud|desktop|product|user|systems?|software) support\b|support (engineer|technician|analyst)|help ?desk|service ?desk|customer success engineer/i],
    ['DevOps & Infrastructure', /devop'?s|finops|\binfra engineer|\bsre\b|site reliability|cloud|kubernetes|\b(platform|network|telecoms?|infrastructure|virtuali[sz]ation|containeri[sz]ation) (\w+ )?(engineer|administrator|architect|technician|specialist)|systems? admin|(it|technology|network|digital) infrastructure|r[ée]seaux|t[ée]l[ée]comunica|data ?cent(er|re)|\bdc (engineer|project|operations)|(atlassian|windows|linux|server) admin/i],
    ['Software Engineering', /software (engineer|develop|dev\b|architect|project)|programmer|programador|desenvolvedor|\bdevelopers?\b|d[ée]veloppeu(r|se)|full.?stack|front.?end|back.?end|\b(android|ios|java|javascript|typescript|python|php|golang|react|node|ruby|rust|scala|kotlin|flutter|servicenow|embedded|rpa|api|firmware|mobile|web) (\w+ )?(engineer|specialist|lead)|\.net\b|\b(solutions?|systems?|enterprise|applications?|software|technical) architect|architect - system|\b(integration|forward deploy(ed)?|distributed systems|solutions) engineer|\bengineering manager|\btech(nical)? lead\b|\b(kernel|sdk|microservices|product|ubuntu|linux( \w+)?) engineer|ruby on rails|software maintenance|(vp|director|head)( of)?,? engineering\b|engineering director|applications? development|algorithm|computer (science|systems)|ing[ée]nieur logiciel/i]
  ];
  function fieldIn(text) {
    for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i][1].test(text)) return FIELDS[i][0];
    return '';
  }
  // The first part of the title says what the work is, the rest often which team it is in ("Senior
  // Software Engineer, Security Platform"), so the rest is read only when the first part is silent.
  function catFromTitle(title) {
    var t = String(title || '').replace(NOT_OURS, ' '), first = t.split(/[,(\[:|]| [-\u2013\u2014] ?/)[0];
    if (/\bdata (analyst|scientist|engineer)/i.test(first)) return 'Data & AI';      // "Marketing Data Analyst" too
    if (/cyber/i.test(t)) return 'Cybersecurity';
    if (BUSINESS.test(first)) return OTHER;
    var field = fieldIn(first);
    if (field) return field;
    if (BUSINESS.test(t)) return OTHER;
    // IT and ICT officers and assistants. "IT" in capitals only: "it" is also an English word.
    return fieldIn(t) || (/\b(IT|ICT|TIC|TI)\b/.test(t) || /information (and|&) communications? technolog|information technology|informatique|inform[áa]tic/i.test(t) ? 'Technical Support' : OTHER);
  }

  // A source's own field names stay only where the title names none of ours, so "Data Science &
  // Analytics" is found under Data & AI like the rest.
  function catsOf(title, given) {
    var c = catFromTitle(title);
    return c === OTHER && given && given.length ? given : [c];
  }

  // salary, deadline and workplace are set only from a field the source fills in
  // itself, never read into a title or a "Remote" in the location text.
  // workplace: "On-site", "Hybrid" or "Remote", from each system's own spelling
  // ("OnSite", "on_site", "ORA_HYBRID", ...); '' for anything else.
  function workplaceOf(s) {
    s = String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    if (/hybrid/.test(s)) return 'Hybrid';
    if (/remote|telecommut/.test(s)) return 'Remote';
    if (/onsite|office/.test(s)) return 'On-site';
    return '';
  }
  // salary: "USD 160,000 – 200,000/year" from a range; '' without a number.
  function payOf(min, max, currency, per) {
    min = +min || 0; max = +max || 0;
    if (!min && !max) return '';
    var n = function (x) { return Math.round(x).toLocaleString('en-US'); };
    var amount = min && max && min !== max ? n(min) + ' – ' + n(max) : n(min || max);
    var p = /year|annual/i.test(per) ? '/year' : /month/i.test(per) ? '/month' : /week/i.test(per) ? '/week'
          : /day|daily/i.test(per) ? '/day' : /hour/i.test(per) ? '/hour' : '';
    return (currency ? clean(currency) + ' ' : '') + amount + p;
  }

  // --- sources -------------------------------------------------------------
  function fromJobicy(d) {
    return (d && d.jobs || []).map(function (j) {
      return {
        id: 'jobicy-' + j.id,
        title: clean(j.jobTitle),
        company: clean(j.companyName),
        logo: safeUrl(j.companyLogo),
        location: clean(j.jobGeo) || 'Anywhere',
        types: [].concat(j.jobType || []).map(plain).filter(Boolean),
        cats: catsOf(clean(j.jobTitle), [].concat(j.jobIndustry || []).map(plain).filter(Boolean)),
        level: clean(j.jobLevel),
        excerpt: clean(j.jobExcerpt, 190),
        url: safeUrl(j.url),
        date: j.pubDate,
        salary: payOf(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency, j.salaryPeriod || 'year'),
        workplace: 'Remote',            // Jobicy lists remote roles only
        source: 'Jobicy'
      };
    });
  }
  // We Work Remotely publishes an RSS feed per category. Each item names the region
  // the employer hires from; only roles open to someone in Africa are kept
  // (anywhere in the world, EMEA, or Africa only), and only tech titles.
  var WWR_CATS = ['remote-full-stack-programming-jobs', 'remote-back-end-programming-jobs',
    'remote-front-end-programming-jobs', 'remote-devops-sysadmin-jobs', 'remote-design-jobs', 'remote-programming-jobs'];
  var WWR_OPEN = /(anywhere|worldwide|africa|emea)/i;
  var WWR_DAYS = 45;          // the feed keeps old posts; past this they are likely filled
  // Many big US employers' roles come through tagged "Anywhere in the World" while the
  // title says otherwise ("Sales Engineer - Federal", "Senior Software Engineer (Mexico)",
  // "| USA | Remote"). A title naming a place or market outside Africa is left out.
  var WWR_ELSEWHERE = /\b(us|usa|u\.s\.|united states|north america|americas|canada|uk|uki|united kingdom|ireland|germany|german|spain|italy|france|french|nordics|swedish|benelux|dach|eea|western europe|eastern europe|bulgaria|turkey|mexico|colombia|chile|brazil|argentina|latam|el salvador|korea|japan|kansai|indonesia|southeast asia|northeast asia|apac|asia|australia|india|federal|fed|pubsec|public sector|sled|east coast|west coast|socal|chicago|bellevue|florida|new york|san francisco)\b/i;
  var WWR_PER_COMPANY = 2, WWR_MAX = 40;
  function fromWWR(xml) {
    var cutoff = Date.now() - WWR_DAYS * 864e5;
    return String(xml || '').split('<item>').slice(1).map(function (it) {
      function tag(t) {
        var m = new RegExp('<' + t + '>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</' + t + '>').exec(it);
        return m ? decode(m[1]).trim() : '';
      }
      var region = tag('region');
      if (!WWR_OPEN.test(region)) return null;
      var when = Date.parse(tag('pubDate'));
      if (when && when < cutoff) return null;
      // "Company: Job title"
      var full = tag('title'), cut = full.indexOf(': ');
      var company = cut > 0 ? clean(full.slice(0, cut)) : '', title = clean(cut > 0 ? full.slice(cut + 2) : full);
      if (!title || !isTechRole(title) || WWR_ELSEWHERE.test(title)) return null;
      var link = tag('guid') || tag('link').replace(/\?.*$/, '');
      var where = /africa/i.test(region) ? 'Remote (Africa only)' : /emea/i.test(region) ? 'Remote (EMEA)' : 'Remote (anywhere)';
      var logo = (/<media:content[^>]*url="([^"]+)"/.exec(it) || [])[1];
      return {
        id: 'wwr-' + link.split('/').pop(),
        title: title, company: company || 'Not stated', logo: safeUrl(logo || ''),
        location: where, region: 'Remote',
        types: [], cats: [catFromTitle(title)], level: '',
        excerpt: clean(tag('description').replace(/<[^>]*>/g, ' '), 190),
        url: safeUrl(link),
        date: when ? new Date(when).toISOString() : '',
        workplace: 'Remote',
        source: 'We Work Remotely'
      };
    }).filter(Boolean);
  }
  // The feeds answer a server but send no CORS header, so only the build reads them.
  // One category at a time, each tried twice: six large requests at once from a
  // build server were sometimes all refused, and the board then lost every WWR role.
  // keep: ids of WWR roles already on the board (see capWWR).
  function loadWWR(keep) {
    if (IN_BROWSER) return Promise.resolve([]);
    var lists = [], answered = 0;
    var one = function (c) {
      var url = 'https://weworkremotely.com/categories/' + c + '.rss';
      return getJSON(url, null, true)
        .then(function (x) { return x || new Promise(function (ok) { setTimeout(ok, 3000); }).then(function () { return getJSON(url, null, true); }); })
        .then(function (x) { if (x && x.indexOf('<item>') !== -1) answered++; lists.push(x ? fromWWR(x) : []); })
        .catch(function () { lists.push([]); });
    };
    return WWR_CATS.reduce(function (p, c) { return p.then(function () { return one(c); }); }, Promise.resolve())
      .then(function () {
        var out = capWWR(lists, keep);
        STATUS['We Work Remotely'] = { answered: answered > 0, raw: out.length };
        return out;
      });
  }
  // Africa-only and EMEA roles first, then the newest; at most two per company and
  // forty in all, so a handful of big employers' worldwide lists don't swamp the board.
  // A role already on the board (keep, an object of ids) stays while the feed still
  // lists it, whatever newer posts arrive: its page has been shared, and dropping it
  // for a newer post from the same employer would turn the link into "closed".
  function capWWR(lists, keep) {
    keep = keep || {};
    var seen = {}, per = {};
    var rank = function (j) { return /africa/i.test(j.location) ? 0 : /emea/i.test(j.location) ? 1 : 2; };
    var all = [].concat.apply([], lists)
      .filter(function (j) { if (seen[j.id]) return false; seen[j.id] = 1; return true; });
    var kept = all.filter(function (j) { return keep[j.id]; });
    kept.forEach(function (j) { var k = j.company.toLowerCase(); per[k] = (per[k] || 0) + 1; });
    var room = Math.max(0, WWR_MAX - kept.length);
    var fresh = all.filter(function (j) { return !keep[j.id]; })
      .sort(function (a, b) { return rank(a) - rank(b) || (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0); })
      .filter(function (j) { var k = j.company.toLowerCase(); per[k] = (per[k] || 0) + 1; return per[k] <= WWR_PER_COMPANY; })
      .slice(0, room);
    return kept.concat(fresh);
  }
  function fromRemoteOK(arr) {
    return (Array.isArray(arr) ? arr : []).filter(function (j) { return j && j.position; })
      .map(function (j) {
        var title = clean(j.position);
        return {
          id: 'rok-' + j.id,
          title: title,
          company: clean(j.company),
          logo: safeUrl(j.company_logo || j.logo),
          location: clean(j.location).replace(/,\s*$/, '') || 'Anywhere',
          types: [],
          cats: [catFromTitle(title)],
          level: '',
          excerpt: clean(j.description, 190),
          url: safeUrl(j.url || j.apply_url),
          date: j.date,
          // US dollars a year. Some posters type 21 or 114000000; those are left out.
          salary: j.salary_min >= 1000 && (j.salary_max || j.salary_min) <= 1e6 ? payOf(j.salary_min, j.salary_max, 'USD', 'year') : '',
          workplace: 'Remote',          // Remote OK lists remote roles only
          source: 'Remote OK',
          _tags: (j.tags || []).map(plain).filter(Boolean)
        };
      })
      .filter(function (j) { return isTechRole(j.title); });
  }

  // --- employer ATS boards --------------------------------------------------
  // Companies hiring into Kenya publish their openings through applicant tracking
  // systems whose job-board APIs are public, documented and CORS-enabled — so these
  // are read directly, not scraped. Add a company by putting its board slug here;
  // find the slug in the careers-page URL (jobs.ashbyhq.com/<slug>, etc).
  var COMPANIES = [
    { name: 'M-KOPA',            ats: 'ashby',      slug: 'm-kopa' },
    { name: 'Andela',            ats: 'ashby',      slug: 'andela' },
    { name: 'One Acre Fund',     ats: 'greenhouse', slug: 'oneacrefund' },
    { name: 'Jumia',             ats: 'greenhouse', slug: 'jumia' },
    { name: 'Zipline',           ats: 'greenhouse', slug: 'flyzipline' },
    { name: 'Tala',              ats: 'lever',      slug: 'tala' },
    { name: 'Apollo Agriculture', ats: 'lever',     slug: 'apolloagriculture' },
    { name: 'Sun King',          ats: 'pinpoint',   slug: 'sunking' },
    { name: 'GiveDirectly',      ats: 'greenhouse', slug: 'givedirectly' },
    { name: 'Canonical',         ats: 'greenhouse', slug: 'canonical' },
    // Moniepoint's board lives on Greenhouse's EU host (job-boards.eu.greenhouse.io),
    // but the public API at boards-api.greenhouse.io serves it like any other board.
    { name: 'Moniepoint',        ats: 'greenhouse', slug: 'moniepoint' },
    // SmartRecruiters' Posting API and Workable's job widget API are public, documented
    // and CORS-enabled, like the ATS feeds above. Standard Bank's list includes Stanbic.
    { name: 'Standard Bank Group', ats: 'smartrecruiters', slug: 'StandardBankGroup' },
    { name: 'Afreximbank',       ats: 'workable',   slug: 'afreximbank' },
    // Tech companies and insurers across Africa (checked 20 Oct 2026). Breezy publishes a
    // public JSON list of each company's open positions at <company>.breezy.hr/json.
    { name: 'Ajua',              ats: 'smartrecruiters', slug: 'Ajua' },
    { name: 'Watu',              ats: 'jazzhr', sub: 'watu', server: true },   // moved from SmartRecruiters, whose board still shows adverts from 2023 and 2024
    { name: 'Turaco',            ats: 'breezy',     slug: 'turaco' },
    // Removed 23 Dec 2026: Cellulant (careers page gone), Wasoko (hires by email since the
    // MaxAB merger), Gebeya (LinkedIn only): their boards had stayed empty since 11 Dec.
    { name: 'Ilara Health',      ats: 'workable',   slug: 'ilara-health' },
    { name: 'Irembo',            ats: 'greenhouse', slug: 'iremboltd' },
    { name: 'Yassir',            ats: 'lever',      slug: 'Yassir' },
    { name: 'FairMoney',         ats: 'workable',   slug: 'fairmoney' },
    // Checked 10 Dec 2026: apply.workable.com/access-bank is Access Bank PLC (Nigeria,
    // Ghana, Mozambique and its other subsidiaries); /renmoney is Renmoney, Lagos.
    { name: 'Access Bank',       ats: 'workable',   slug: 'access-bank' },
    { name: 'Renmoney',          ats: 'workable',   slug: 'renmoney' },
    { name: 'Taptap Send',       ats: 'ashby',      slug: 'taptapsend' },
    { name: 'LemFi',             ats: 'ashby',      slug: 'lemfi' },
    { name: 'Optasia',           ats: 'workable',   slug: 'optasia' },
    { name: 'Kuda',              ats: 'workable',   slug: 'kuda' },
    { name: 'Helium Health',     ats: 'workable',   slug: 'helium-health' },
    { name: 'Gozem',             ats: 'breezy',     slug: 'gozem' },
    { name: 'Djamo',             ats: 'breezy',     slug: 'djamo' },
    { name: 'Takealot',          ats: 'greenhouse', slug: 'takealotcom' },
    { name: 'Ozow',              ats: 'ashby',      slug: 'ozow' },   // moved from Greenhouse (board closed) to Ashby, Dec 2026
    { name: 'Luno',              ats: 'greenhouse', slug: 'luno' },
    { name: 'Entersekt',         ats: 'greenhouse', slug: 'entersekt' },
    { name: 'Mukuru',            ats: 'breezy',     slug: 'mukuru' },
    { name: 'Lula',              ats: 'breezy',     slug: 'lulalend' },
    { name: 'valU',              ats: 'smartrecruiters', slug: 'ValU1' },
    { name: 'Thndr',             ats: 'ashby',      slug: 'thndr' },
    { name: 'Notion',            ats: 'ashby',      slug: 'notion' },
    { name: 'OUTsurance',        ats: 'smartrecruiters', slug: 'OUTsurance' },
    // WordPress careers pages: posts in a named category, read through the site's
    // own public REST API. `site` is the host, `cat` the category id
    // (find it at /wp-json/wp/v2/categories?search=careers).
    { name: 'ACRE Africa',       ats: 'wordpress',  site: 'acreafrica.com', cat: 17 },
    // Big employers' enterprise systems. These answer a server but not a browser
    // (no CORS), so only the GitHub Actions build reads them (server: true);
    // the page's live fallback skips them.
    // Workday: `host` is <tenant>.wdN.myworkdayjobs.com, `site` the careers site in its URL.
    // Aid agencies, added 26 Dec 2026 (see the note above UNDP). First, because Workday is read one
    // employer at a time and these are short.
    { name: 'World Food Programme', ats: 'workday', host: 'wfp.wd3.myworkdayjobs.com', site: 'job_openings', field: true, africa: true, server: true },
    { name: 'UNHCR',             ats: 'workday', host: 'unhcr.wd3.myworkdayjobs.com', site: 'External', field: true, africa: true, server: true },
    { name: 'World Vision',      ats: 'workday', host: 'worldvision.wd1.myworkdayjobs.com', site: 'WorldVisionInternational', field: true, africa: true, server: true },
    { name: 'International Rescue Committee', ats: 'workday', host: 'theirc.wd1.myworkdayjobs.com', site: 'External_Careers', field: true, africa: true, server: true },
    { name: 'PATH',              ats: 'workday', host: 'path.wd1.myworkdayjobs.com', site: 'External', field: true, africa: true, server: true },
    { name: 'FHI 360',           ats: 'workday', host: 'fhi.wd1.myworkdayjobs.com', site: 'FHI_360_External_Career_Portal', field: true, africa: true, server: true },
    { name: 'Absa',              ats: 'workday',    host: 'absa.wd3.myworkdayjobs.com', site: 'ABSAcareersite', server: true },
    { name: 'Old Mutual',        ats: 'workday',    host: 'oldmutual.wd3.myworkdayjobs.com', site: 'Old_Mutual_Careers', server: true },
    { name: 'FirstRand / FNB',   ats: 'workday',    host: 'firstrand.wd3.myworkdayjobs.com', site: 'FRB', server: true },
    // A global employer: `search` reads only what its own search finds for each word,
    // so London and Delhi roles never come in. Diageo's African arms (EABL, Guinness
    // Nigeria and Ghana, Serengeti, UBL) all hire through this site.
    { name: 'Diageo',            ats: 'workday',    host: 'diageo.wd3.myworkdayjobs.com', site: 'Diageo_Careers',
      search: ['Kenya', 'Uganda', 'Tanzania', 'Nigeria', 'Ghana', 'South Africa', 'Cameroon', 'Ethiopia'], server: true },
    // Oracle Recruiting Cloud: `host` and `site` from .../hcmUI/CandidateExperience/en/sites/<site>/jobs
    { name: 'Safaricom',         ats: 'oracle',     host: 'egjd.fa.us6.oraclecloud.com', site: 'CX', server: true },
    { name: 'KCB Group',         ats: 'oracle',     host: 'eoin.fa.em3.oraclecloud.com', site: 'CX_3001', server: true },
    { name: 'Ecobank',           ats: 'oracle',     host: 'fa-emqf-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1004', server: true },
    // BambooHR: <slug>.bamboohr.com/careers
    { name: 'Pula',              ats: 'bamboohr',   slug: 'pula', server: true },
    { name: 'Peach Payments',    ats: 'bamboohr',   slug: 'peachpayments', server: true },
    { name: 'Aerobotics',        ats: 'bamboohr',   slug: 'aerobotics', server: true },
    // SAP SuccessFactors career sites that publish a job feed at /sitemap.xml
    { name: 'Nedbank',           ats: 'successfactors', host: 'jobs.nedbank.co.za', server: true },
    // ...and ones without the feed, read from their search results page (mode: 'search')
    { name: 'Capitec',           ats: 'successfactors', host: 'careers.capitecbank.co.za', mode: 'search', server: true },
    { name: 'Discovery',         ats: 'successfactors', host: 'careers.discovery.co.za', mode: 'search', server: true },
    // Taleo: `section` from .../careersection/<section>/jobsearch.ftl; `portal` is the
    // number in that page's source. `dates` says what the third column holds.
    { name: 'Equity Bank',       ats: 'taleo', host: 'equitybank.taleo.net', section: 'ext_new', portal: '12300100254', dates: 'closing', server: true },
    { name: 'Britam',            ats: 'taleo', host: 'britam.taleo.net', section: 'ke', portal: '101430233', dates: 'posted', server: true },
    // Zoho Recruit: the roles are a JSON list in the careers page itself
    { name: 'GTCO',              ats: 'zoho', host: 'gtcoplc.zohorecruit.com', page: 'Careers', server: true },
    // Adrenalin (myadrenalin.com) candidate microsite. `company` and `ou` are the
    // encoded ids its own page sends (seen in the browser's network panel).
    // Employers' own careers web pages, read from their HTML (ats: 'html') or from
    // the RSS feed WordPress publishes for them (ats: 'rss'). These break when a
    // site is redesigned: the employer then shows nothing until the pattern here
    // is updated (the build log lists it under "no tech roles today (or no answer)").
    //   url    the page that lists the openings
    //   link   pattern for the href of each opening's own link
    //   side   where its details sit relative to that link: 'before' (default) or 'after'
    //   title  pattern whose first group is the title, searched on that side;
    //          without one, the link's own text (unless it is "Read more" and the like)
    //   place  pattern for the location (else `location`, else Kenya)
    //   strip  pattern removed from titles; mdy: dates written month/day/year
    { name: 'Co-operative Bank', ats: 'html', url: 'https://www.co-opbank.co.ke/career_tax/co-op-bank/',
      link: '/careers/co-op-bank/[^/"]+/?$', title: 'text-2xl[^>]*>\\s*([^<]+)<', server: true },
    { name: 'Family Bank',       ats: 'html', url: 'https://familybank.co.ke/?page_id=2696',
      link: '/wp-content/uploads/[^"]*/JA-[^/"]+\\.pdf$', server: true },
    { name: 'Jubilee Insurance', ats: 'html', url: 'https://jubileeinsurance.com/ke/career-opportunities/',
      link: '/ke/career/[^/"]+/?$', title: '<h2[^>]*>([\\s\\S]*?)</h2>', server: true },
    { name: 'ICEA LION',         ats: 'html', url: 'https://icealion.co.ke/open-roles',
      link: 'open-role-description\\?jobId=\\d+', title: '<h6[^>]*>([\\s\\S]*?)</h6>', place: 'class="[^"]*country"[^>]*>([^<]+)<', server: true },
    { name: 'Madison Group',     ats: 'html', url: 'https://www.madison.co.ke/careers/',
      link: '/careers/[^/"]+/?$', title: 'careers-position[^>]*>([\\s\\S]*?)</h6>', place: 'Location:\\s*</span>\\s*<span[^>]*>([^<]+)<', server: true },
    { name: 'ZEP-RE',            ats: 'html', url: 'https://zep-re.com/about-us/careers-at-zep-re/',
      link: '/job/[^/"]+/?$', location: 'Nairobi, Kenya', server: true },
    { name: 'NCBA',              ats: 'html', url: 'https://ncbagroup.com/careers/join-our-team/', side: 'after',
      link: '/blog/job/[^/"]+/?$', title: '<h3[^>]*>([\\s\\S]*?)</h3>',
      place: '>\\s*(Kenya|Uganda|Rwanda|Tanzania)\\s*<', server: true },
    // CMA's HR portal (hrmis.cma.or.ke) stopped loading in Dec 2026; openings (often
    // student attachments) are posted as PDF adverts on the main site's Careers page.
    { name: 'Capital Markets Authority', ats: 'html', url: 'https://www.cma.or.ke/careers/',
      link: '/download/\\d+/careers/\\d+/[^"\']+\\.pdf$', strip: '^\\s*Advertisement[:\\s-]*', location: 'Nairobi, Kenya', server: true },
    { name: 'Zetech University', ats: 'html', url: 'https://careers.zetech.ac.ke/index.php?mod=vacancies', side: 'after',
      link: 'mod=vacancies&(amp;)?do=details&(amp;)?vacid=', strip: '\\s*\\[\\s*Ref\\b[^\\]]*\\]\\s*$', server: true, academic: true },
    // Universities across Africa. academic: true also keeps lecturer, faculty and research
    // roles in computing, IT, data, engineering and maths (see ACADEMIC/ACADEMIC_TOPIC);
    // their other vacancies (nursing, finance, chaplaincy...) are left out like any employer's.
    // `country` is added to a location that does not name it (Ashesi lists only the town).
    { name: 'African Leadership University', ats: 'greenhouse', slug: 'alu', academic: true },
    // SeamlessHiring (Kenyan ATS): the employer's public "View Jobs" board at <host>/h/advanced
    // reads <host>/v2/jobs/job-list, which answers a server but not another site's browser.
    { name: 'Strathmore University', ats: 'seamless', host: 'strathmore.seamlesshiring.com', location: 'Nairobi, Kenya', academic: true, server: true },
    { name: 'Ashesi University',  ats: 'bamboohr',   slug: 'ashesi', country: 'Ghana', academic: true, server: true },
    // AIMS dropped 23 Dec 2026: its Workable board is unused; vacancies go out as PDFs by email.
    { name: 'USIU-Africa',        ats: 'html', url: 'https://www.usiu.ac.ke/job-vacancies/', side: 'after',
      link: '/vacancies/[^/"]+/?$', closes: '(\\d{2}/\\d{2}/\\d{4})', location: 'Nairobi, Kenya', academic: true, server: true },
    { name: 'Aga Khan University', ats: 'html', url: 'https://www.aku.edu/vacancies/pages/search-jobs.aspx?loc=Kenya', side: 'after',
      link: 'job-detail\\.aspx\\?JobID=\\d+', hrefTitle: '[?&]Title=(.+)$', place: 'joblocation[^>]*>(?:\\s|<br\\s*/?>)*([^<]+?)\\s*<',
      location: 'Nairobi, Kenya', academic: true, server: true },
    { name: 'KCA University',     ats: 'rss', url: 'https://www.kcau.ac.ke/careers/feed/', location: 'Nairobi, Kenya', academic: true, server: true },
    { name: 'University of the Witwatersrand', ats: 'html', url: 'https://www.wits.ac.za/vacancies/',
      link: 'VisVacDispPG[^"]*p_svid=\\d+', closes: '<td>\\s*(\\d{1,2} [A-Za-z]{3,9} \\d{4})\\s*</td>', closesAfter: true, strip: '\\s*\\([A-Z]{2}\\.\\d{2}\\.\\d\\)\\s*$', location: 'Johannesburg, South Africa', academic: true, server: true },
    // UCT: the title sits before the advert link and the closing date after it.
    { name: 'University of Cape Town', ats: 'html', url: 'https://uct.ac.za/staff/general-vacancies',
      link: '/sites/default/files/[^"]*-id\\d+-[a-z0-9_-]+(?<!-jd)\\.pdf$', title: 'vacancy--title">\\s*([^<]+?)\\s*<',
      closes: 'class="datetime">\\s*([^<]+?)\\s*<', closesAfter: true, location: 'Cape Town, South Africa', academic: true, server: true },
    { name: 'CIC Insurance Group', ats: 'rss', url: 'https://careers.cicinsurancegroup.com/?feed=job_feed', server: true },
    { name: 'Craft Silicon',     ats: 'rss', url: 'https://www.craftsilicon.com/careers/feed/', maxAge: 75, server: true },
    { name: "Africa's Talking",  ats: 'bamboohr', slug: 'africastalking', server: true },
    // Government internship schemes. Every advert counts (all: true), not only tech
    // titles: they are internships open to graduates of any field, ICT included.
    { name: 'Public Service Commission', ats: 'psc', host: 'pscims.publicservice.go.ke', all: true, server: true },
    { name: 'Presidential Digital Talent Programme', ats: 'digitalent', host: 'recruitment.digitalent.go.ke', all: true, server: true },
    // JazzHR boards (<sub>.applytojob.com/apply): one plain list of openings with a
    // map-marker line for the place, read like the careers pages above (see jazzhr()).
    { name: 'Living Goods',      ats: 'jazzhr', sub: 'livinggoods', server: true },
    { name: 'BURN',              ats: 'jazzhr', sub: 'burnmanufacturing', server: true },
    { name: 'Sidian Bank',       ats: 'rss', url: 'https://sidianbank.co.ke/vacancy/feed/', maxAge: 30, server: true },
    { name: 'I&M Bank',          ats: 'adrenalin', host: 'imbank.myadrenalin.com', company: 'BQ6DBcTkVmYb2zG8XExn7A==', ou: 'vrr0nzxsgCyo6GkEF0XU1g==', server: true },
    // Added 23 Dec 2026 (each board checked live that day).
    { name: 'PawaPay',           ats: 'greenhouse', slug: 'pawapay' },
    { name: 'Copia',             ats: 'lever',      slug: 'copia' },
    { name: 'Turing',            ats: 'greenhouse', slug: 'turing' },
    // SunCulture's careers site (hrms.sunculture.io) publishes its openings as JSON.
    { name: 'SunCulture',        ats: 'jsonfeed',   url: 'https://hrms.sunculture.io/careers/jobs/jobs.json', server: true },
    // Mogo Kenya (Eleving Group) lists its openings on Sage HR's careers page.
    { name: 'Mogo',              ats: 'html', url: 'https://talent.sage.hr/31eacf63-d744-4422-9045-e015f302b895/vacancies',
      link: '/jobs/[0-9a-f-]{36}/?$', location: 'Nairobi, Kenya', server: true },
    // TotalEnergies' portal (Avature), filtered to every African country it lists (43 of them;
    // ids read from its Country filter on 23 Dec 2026). 20 roles a page, paged by jobOffset.
    { name: 'TotalEnergies',     ats: 'html', paged: { param: 'jobOffset', size: 20, max: 15 },
      url: 'https://jobs.totalenergies.com/en_US/careers/SearchJobs/?3834=%5B41576%2C41639%2C41659%2C41640%2C41590%2C41660%2C41684%2C41570%2C41571%2C41581%2C41645%2C41587%2C41665%2C41596%2C41582%2C41595%2C41621%2C41614%2C41648%2C41671%2C41610%2C41674%2C41611%2C41624%2C41649%2C41623%2C41601%2C41650%2C41677%2C41675%2C41591%2C41636%2C41680%2C41653%2C41616%2C41697%2C41689%2C41690%2C41682%2C41700%2C41705%2C41692%2C41698%5D&3834_format=3639&listFilterMode=1&jobRecordsPerPage=20',
      link: '/careers/JobDetail/[^/"]+/\\d+(?:[?#]|$)', side: 'after', place: 'list-item-jobCountry">([^<]+)<',
      posted: 'list-item-jobCreationDate">(\\d{2}-\\d{2}-\\d{4})<', server: true },
    // Global tech companies. africa: only their roles in Africa or open to remote work are kept,
    // so a 700-role board does not fill the page with London and San Francisco.
    { name: 'Anthropic',         ats: 'greenhouse', slug: 'anthropic', africa: true },
    { name: 'OpenAI',            ats: 'ashby',      slug: 'openai', africa: true },
    { name: 'Stripe (Paystack)', ats: 'greenhouse', slug: 'stripe', africa: true },
    { name: 'Cloudflare',        ats: 'greenhouse', slug: 'cloudflare', africa: true },
    { name: 'GitLab',            ats: 'greenhouse', slug: 'gitlab', africa: true },
    { name: 'Databricks',        ats: 'greenhouse', slug: 'databricks', africa: true },
    { name: 'Datadog',           ats: 'greenhouse', slug: 'datadog', africa: true },
    { name: 'Okta',              ats: 'greenhouse', slug: 'okta', africa: true },
    { name: 'Twilio',            ats: 'greenhouse', slug: 'twilio', africa: true },
    { name: 'Palantir',          ats: 'lever',      slug: 'palantir', africa: true },
    // Amazon and AWS: amazon.jobs' own search, one request per country.
    { name: 'Amazon (AWS)',      ats: 'amazon',     countries: ['KEN', 'ZAF', 'NGA', 'EGY', 'MAR', 'GHA', 'RWA'], server: true },
    // Microsoft's careers site search (apply.careers.microsoft.com), one request per country.
    { name: 'Microsoft',         ats: 'microsoft',  places: ['Kenya', 'Nigeria', 'South Africa', 'Egypt', 'Morocco'], server: true },
    // Added 23 Dec 2026, second batch.
    // MTN Group and Airtel Africa both hire through Oracle Recruiting Cloud (site CX_1), all their markets in one list.
    { name: 'MTN',               ats: 'oracle',     host: 'ehle.fa.em2.oraclecloud.com', site: 'CX_1', server: true },
    { name: 'Airtel Africa',     ats: 'oracle',     host: 'erey.fa.em3.oraclecloud.com', site: 'CX_1', server: true },
    // Vodafone's SuccessFactors site, searched for its African markets (Vodafone Egypt, Vodacom
    // Tanzania and DRC). Checked 23 Dec 2026: Vodacom South Africa no longer posts here (a search
    // for ZA, Midrand or South Africa finds nothing, and jobs.vodafone.com has 0 South African
    // roles) and vodacom.com's careers pages fail with a revoked certificate, so it is not read.
    { name: 'Vodacom / Vodafone', ats: 'successfactors', host: 'opportunities.vodafone.com', mode: 'search', locations: ['EG', 'TZ', 'CD', 'MZ', 'LS'], server: true },
    // Odoo lists jobs by country; Kenya (country_id 110, its Nairobi office) is its only African one.
    { name: 'Odoo',              ats: 'html', url: 'https://www.odoo.com/jobs?country_id=110', side: 'after',
      link: '^/jobs/[a-z0-9-]+-\\d+$', title: '<h3[^>]*>([^<]+)</h3>', location: 'Nairobi, Kenya', server: true },
    // Remote-first employers: only roles open to remote work or based in Africa are kept.
    { name: 'Automattic',        ats: 'greenhouse', slug: 'automatticcareers', africa: true },
    { name: 'Deel',              ats: 'ashby',      slug: 'deel', africa: true },
    // SimplifyJobs' internship tracker: one 14 MB file, so read on the build server only.
    { name: 'SimplifyJobs internships', ats: 'simplify', africa: true, server: true },
    // Added 23 Dec 2026, third batch (each board answered from a browser that day).
    // Flutterwave's careers page lists its BambooHR board (flutterwavego); BCX is Telkom's IT arm.
    { name: 'Flutterwave',       ats: 'bamboohr',   slug: 'flutterwavego', server: true },
    { name: 'BCX (Telkom)',      ats: 'smartrecruiters', slug: 'BCX' },
    { name: 'PalmPay',           ats: 'smartrecruiters', slug: 'PalmPay' },
    // Added 26 Dec 2026 for the 30 African countries the board had nothing in: employers that hire
    // where few others do (six more are with the Workday employers above). Each was read in a browser that day. Most are aid agencies with offices
    // in 10 to 40 African countries, so they are field: true (computing and data titles only) and
    // africa: true (their worldwide list, African offices only).
    { name: 'UNDP',              ats: 'oracle', host: 'estm.fa.em2.oraclecloud.com', site: 'CX_1', field: true, africa: true, server: true },
    { name: 'IOM',               ats: 'oracle', host: 'fa-evlj-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1001', field: true, africa: true, server: true },
    { name: 'Norwegian Refugee Council', ats: 'oracle', host: 'ekum.fa.em2.oraclecloud.com', site: 'CX_2019', field: true, africa: true, server: true },
    { name: 'Save the Children', ats: 'oracle', host: 'hcri.fa.em2.oraclecloud.com', site: 'CX_1', field: true, africa: true, server: true },
    { name: 'UNOPS',             ats: 'html', url: 'https://careers.unops.org/careersmarketplace/SearchJobs/?jobRecordsPerPage=6', paged: { param: 'jobOffset', size: 6, max: 25 },
      link: '/careersmarketplace/JobDetail/[^/"]+/\\d+$', side: 'after', place: 'Duty Station">([^<]+)<', closes: '>\\s*(\\d{2}-[A-Za-z]{3}-\\d{4})\\s*<', location: 'Not stated', field: true, africa: true, server: true },
    // UNICEF's own "Information Communication Technology" category, 5 a page; its robots.txt asks for 5 seconds between requests
    { name: 'UNICEF',            ats: 'html', url: 'https://jobs.unicef.org/jobs/search?category_uids%5B%5D=8d830d54a4897282c3ee5e6e867bb12e', paged: { param: 'page', size: 1, from: 1, max: 12, gap: 5000 },
      link: '^https://jobs\\.unicef\\.org/jobs/[a-z0-9-]{12,}$', side: 'after', place: 'location_icon_text[^>]*>\\s*([^<]+?)\\s*<', closes: 'Closing at:\\s*(\\d{1,2} [A-Za-z]{3} \\d{4})', location: 'Not stated', field: true, africa: true, server: true },
    { name: 'ICRC (Red Cross)',  ats: 'successfactors', mode: 'sitemap', host: 'careers.icrc.org', town: '^(.+?)-\\([A-Z0-9 ]+\\)-(.+)$', field: true, africa: true, server: true },
    { name: 'African Union',     ats: 'successfactors', mode: 'sitemap', host: 'jobs.au.int',
      town: '^(Addis-Ababa|Accra|Nairobi|Arusha|Banjul|Abuja|Lagos|Lusaka|Cairo|Yaound[eé]|Algiers|Niamey|Bamako|Tunis|Ouagadougou|Midrand|Johannesburg|Kampala|Gaborone|Dar-es-Salaam|Mogadishu|Juba|Khartoum|Tripoli|N.?Djamena|Libreville|Lilongwe|Bujumbura|Kinshasa|Dakar)-(.+)$',
      skip: '[éèçêô]|\\b(de|des|du|aux|la|le)\\b', field: true, africa: true, server: true },     // every advert is there twice, in English and French
    { name: 'Last Mile Health',  ats: 'jazzhr', sub: 'lastmilehealth', field: true, africa: true, server: true },
    { name: 'Educate!',          ats: 'greenhouse', slug: 'educate', field: true, africa: true },
    { name: 'IDinsight',         ats: 'ashby', slug: 'idinsight', field: true, africa: true },
    { name: 'Orange',            ats: 'phenom', host: 'orange.jobs', site: 'fr/fr', max: 50, africa: true, server: true },
    { name: 'IHS Towers',        ats: 'smartrecruiters', slug: 'IHSTowers' },
    { name: 'KoBold Metals',     ats: 'greenhouse', slug: 'zambold' },
    { name: 'RAPP',              ats: 'greenhouse', slug: 'rapp', africa: true },
    { name: 'OnTrac Solutions',  ats: 'breezy', slug: 'ontrac-solutions-llc', africa: true },
    { name: 'NetOne IT',         ats: 'zoho', host: 'netone.zohorecruit.com', page: 'Careers', maxAge: 90, server: true },
    { name: 'Lesotho PostBank',  ats: 'zoho', host: 'lpb.zohorecruit.com', page: 'Careers', maxAge: 90, server: true },
    { name: 'Botswana Harvard Health Partnership', ats: 'zoho', host: 'bhp.zohorecruit.com', page: 'Careers', maxAge: 90, field: true, server: true },
    { name: 'HRD Angola',        ats: 'zoho', host: 'hrdangola.zohorecruit.com', page: 'Careers', maxAge: 120, field: true, server: true },     // recruits for employers in Luanda
    { name: 'Jobberman placements', ats: 'zoho', host: 'jobberman.zohorecruit.com', page: 'careers', maxAge: 60, server: true },    // year-long placements in Nigeria, Ghana, Gambia, Sierra Leone and Liberia
    // Only the openings anyone may apply for: the rest carry a "Government Employees Only" badge.
    { name: 'Public Service Commission of Zimbabwe', ats: 'html', url: 'https://erecruitment.psc.gov.zw/', link: '^https://erecruitment\\.psc\\.gov\\.zw/jobs/\\d+$', side: 'after',
      idFrom: '/jobs/(\\d+)', closes: 'Closes\\s+([A-Z][a-z]{2} \\d{1,2})\\b', skip: 'Government Employees Only', location: 'Harare, Zimbabwe', server: true },
    { name: 'Unicaf University', ats: 'html', url: 'https://careers.unicaf.org/', link: '^/\\d{4,}/[a-z0-9-]+/?$', title: 'card-title[^>]*>([^<]+)</h5>', idFrom: '^/(\\d+)/',
      place: 'fa-map-marker-alt[^>]*></i>\\s*([^<]+?)\\s*<', closes: 'Expiration Date:\\s*(?:<[^>]*>\\s*)*(\\d{2}/\\d{2}/\\d{4})', location: 'Not stated', africa: true, server: true }
  ];
  var IN_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined';
  var PER_COMPANY = 25;          // one big global board must not swamp the page

  function fromGreenhouse(d, co) {
    return (d && d.jobs || []).map(function (j) {
      return {
        id: 'gh-' + co.slug + '-' + j.id,
        title: clean(j.title),
        company: co.name,
        logo: '',
        location: clean(j.location && j.location.name) || 'Not stated',
        types: [], cats: [catFromTitle(clean(j.title))], level: '', excerpt: clean(j.content, 190),
        body: IN_BROWSER ? '' : (j.content || ''),    // full text for the role pages, built on the runner only
        url: safeUrl(j.absolute_url),
        date: j.updated_at || j.first_published || '',
        deadline: j.application_deadline || '',
        source: co.name
      };
    });
  }
  // Lever sends the intro, then named lists (responsibilities, requirements), then a closing note.
  function leverBody(j) {
    return [j.description || ''].concat((j.lists || []).map(function (l) {
      return '<h3>' + (l.text || '') + '</h3><ul>' + (l.content || '') + '</ul>';
    })).concat([j.additional || '']).join('');
  }
  function fromLever(arr, co) {
    return (Array.isArray(arr) ? arr : []).map(function (j) {
      var c = j.categories || {};
      return {
        id: 'lv-' + co.slug + '-' + j.id,
        title: clean(j.text),
        company: co.name,
        logo: '',
        location: placeLabel(c.location, c.allLocations) || 'Not stated',
        where: [c.location].concat(c.allLocations || []).join('; '),
        types: c.commitment ? [clean(c.commitment)] : [],
        cats: [catFromTitle(clean(j.text))], level: '',
        excerpt: clean(j.descriptionPlain, 190),
        body: IN_BROWSER ? '' : leverBody(j),
        url: safeUrl(j.hostedUrl),
        date: j.createdAt ? new Date(j.createdAt).toISOString() : '',
        salary: j.salaryRange ? payOf(j.salaryRange.min, j.salaryRange.max, j.salaryRange.currency, j.salaryRange.interval) : '',
        workplace: workplaceOf(j.workplaceType),
        source: co.name
      };
    });
  }
  function fromAshby(d, co) {
    return (d && d.jobs || []).map(function (j) {
      return {
        id: 'ab-' + co.slug + '-' + (j.id || j.title),
        title: clean(j.title),
        company: co.name,
        logo: '',
        location: placeLabel(j.location, (j.secondaryLocations || []).map(function (x) { return x.location; })) +
                  (j.isRemote && !/remote/i.test(j.location || '') ? ' (remote)' : '') || 'Not stated',
        // not "Remote" itself: remote-from-North-America is not remote-from-Nairobi
        where: [j.location].concat((j.secondaryLocations || []).map(function (x) { return x.location; })).join('; '),
        types: j.employmentType ? [clean(j.employmentType)] : [],
        cats: [catFromTitle(clean(j.title))], level: '',
        excerpt: clean(j.descriptionPlain, 190),
        body: IN_BROWSER ? '' : (j.descriptionHtml || ''),
        url: safeUrl(j.jobUrl || j.applyUrl),
        date: j.publishedAt || j.updatedAt || '',
        // the employer's own summary ("€65K – €75K • Offers Equity"), only where it shows it on the posting
        salary: j.shouldDisplayCompensationOnJobPostings && j.compensation && j.compensation.compensationTierSummary
          ? clean(String(j.compensation.compensationTierSummary).split(' • ')[0]) : '',
        workplace: workplaceOf(j.workplaceType),
        source: co.name
      };
    });
  }
  function fromPinpoint(d, co) {
    return (d && d.data || []).map(function (j) {
      var loc = j.location || {};
      return {
        id: 'pp-' + co.slug + '-' + j.id,
        title: clean(j.title),
        company: co.name,
        logo: '',
        location: clean(loc.name || loc.city) || 'Not stated',
        types: j.employment_type_text ? [clean(j.employment_type_text)] : [],
        cats: [catFromTitle(clean(j.title))],
        level: '',
        excerpt: clean(String(j.description || '').replace(/<[^>]*>/g, ' '), 190),
        body: IN_BROWSER ? '' : String(j.description || ''),
        url: safeUrl(j.url),
        date: '',                       // Pinpoint's feed carries no posted date
        salary: !j.compensation_visible ? '' : (typeof j.compensation === 'string' && clean(j.compensation)) ||
          payOf(j.compensation_minimum, j.compensation_maximum, j.compensation_currency, j.compensation_frequency),
        deadline: j.deadline_at || '',
        workplace: workplaceOf(j.workplace_type),
        source: co.name
      };
    });
  }
  function fromSmartRecruiters(d, co) {
    return (d && d.content || []).map(function (j) {
      var loc = j.location || {};
      var place = clean(loc.fullLocation || [loc.city, loc.country].filter(Boolean).join(', ')).replace(/(,\s*)+,/g, ',');
      if (loc.remote) place = place ? 'Remote, ' + place : 'Remote';
      var slug = (j.company && j.company.identifier) || co.slug;
      return {
        id: 'sr-' + co.slug + '-' + j.id,
        title: clean(j.name),
        company: co.name,
        logo: '',
        location: place || 'Not stated',
        types: j.typeOfEmployment && j.typeOfEmployment.label ? [clean(j.typeOfEmployment.label)] : [],
        cats: [catFromTitle(clean(j.name))], level: '',
        excerpt: '',
        // the list has no text; build_jobs_board.js fetches this one posting for the role page
        detail: IN_BROWSER ? '' : 'https://api.smartrecruiters.com/v1/companies/' + encodeURIComponent(slug) + '/postings/' + encodeURIComponent(j.id),
        url: safeUrl('https://jobs.smartrecruiters.com/' + encodeURIComponent(slug) + '/' + encodeURIComponent(j.id)),
        date: j.releasedDate || '',
        workplace: loc.hybrid ? 'Hybrid' : loc.remote ? 'Remote' : '',   // both false is the default, not "on-site"
        source: co.name
      };
    });
  }
  function fromWorkable(d, co) {
    return (d && d.jobs || []).map(function (j) {
      var place = [j.city, j.country].filter(Boolean).join(', ');
      if (j.telecommuting) place = place ? 'Remote, ' + place : 'Remote';
      return {
        id: 'wk-' + co.slug + '-' + (j.shortcode || j.title),
        title: clean(j.title),
        company: co.name,
        logo: '',
        location: clean(place) || 'Not stated',
        types: j.employment_type ? [clean(j.employment_type)] : [],
        cats: [catFromTitle(clean(j.title))], level: '',
        excerpt: '',
        detail: IN_BROWSER || !j.shortcode ? '' : 'https://apply.workable.com/api/v2/accounts/' + encodeURIComponent(co.slug) + '/jobs/' + encodeURIComponent(j.shortcode),
        url: safeUrl(j.url || j.shortlink),
        date: j.published_on || j.created_at || '',
        workplace: j.telecommuting ? 'Remote' : '',   // the posting itself says on-site/hybrid; build_jobs_board.js reads it
        source: co.name
      };
    });
  }
  // SeamlessHiring's public job list: { data: { jobs: { data: [ ... ] } } }, 20 a page.
  function fromSeamless(d, co) {
    var today = new Date().toISOString().slice(0, 10);
    var rows = (d && d.data && d.data.jobs && d.data.jobs.data) || [];
    return rows.filter(function (j) {
      return j && j.title && (!j.status || j.status === 'ACTIVE') && !j.is_closed && !j.is_private &&
        !((j.expiry_date || j.closing_date) && String(j.expiry_date || j.closing_date).slice(0, 10) < today);
    }).map(function (j) {
      var title = clean(j.title);
      var deadline = String(j.expiry_date || j.closing_date || '').slice(0, 10);
      var place = clean(j.city || j.location) || co.location || 'Kenya';
      return {
        id: 'sh-' + co.host.split('.')[0] + '-' + j.id,
        title: title, company: co.name, logo: '',
        location: place, types: j.job_type ? [clean(String(j.job_type).replace(/-/g, ' '))] : [],
        cats: [catFromTitle(title)], level: '',
        excerpt: clean(j.summary || j.details, 190),
        body: IN_BROWSER ? '' : [j.summary, j.details, j.experience].filter(Boolean).join(''),
        url: safeUrl('https://' + co.host + '/job/view/' + encodeURIComponent(j.id)),
        date: String(j.post_date || '').slice(0, 10), deadline: deadline,
        workplace: workplaceOf(j.work_style || ''),
        source: co.name
      };
    });
  }
  function fromBreezy(arr, co) {
    return (Array.isArray(arr) ? arr : []).map(function (j) {
      var loc = j.location || {};
      var place = [loc.city, loc.country && loc.country.name].filter(Boolean).join(', ') || loc.name || '';
      if (loc.is_remote) place = place ? 'Remote, ' + place : 'Remote';
      return {
        id: 'bz-' + co.slug + '-' + (j.id || j.name),
        title: clean(j.name),
        company: co.name,
        logo: '',
        location: clean(place) || 'Not stated',
        types: j.type && j.type.name ? [clean(j.type.name)] : [],
        cats: [catFromTitle(clean(j.name))], level: '',
        excerpt: '',
        url: safeUrl(j.url),
        date: j.published_date || '',
        salary: clean(j.salary),
        workplace: loc.is_remote ? 'Remote' : '',
        source: co.name
      };
    });
  }
  // WordPress posts never expire the way an ATS requisition does, so anything
  // older than MAX_POST_AGE days is treated as a closed role and dropped.
  var MAX_POST_AGE = 120;
  function fromWordPress(arr, co) {
    var cutoff = Date.now() - MAX_POST_AGE * 864e5;
    return (Array.isArray(arr) ? arr : []).filter(function (p) {
      var t = Date.parse(p.modified || p.date);
      return !isNaN(t) && t >= cutoff;
    }).map(function (p) {
      var title = clean(String((p.title && p.title.rendered) || '').replace(/&amp;/g, '&'));
      return {
        id: 'wp-' + co.slug + '-' + p.id,
        title: title,
        company: co.name,
        logo: '',
        location: co.location || 'Kenya',
        types: [],
        cats: [catFromTitle(title)],
        level: '',
        excerpt: clean(String((p.excerpt && p.excerpt.rendered) || '').replace(/<[^>]*>/g, ' '), 190),
        url: safeUrl(p.link),
        date: p.date || '',
        source: co.name
      };
    });
  }
  // Workday: the list gives title and path; the role's own page gives the country,
  // the posting date and a description, so those are read for tech roles only.
  var WD_PAGES = 30;           // 20 roles a page; Old Mutual alone lists 500+
  // Workday answers HTTP 429 to bursts: all four employers share its servers, and
  // each read is up to 30 list pages plus one request per kept role. So Workday
  // employers are read one after another, and role details one at a time.
  var WD_QUEUE = Promise.resolve();
  var WD_GAP_MS = 1500;
  function pause(ms) { return new Promise(function (ok) { setTimeout(ok, IN_BROWSER ? 0 : ms); }); }
  function loadWorkday(co) {
    var run = WD_QUEUE.then(function () { return readWorkday(co); });
    WD_QUEUE = run.catch(function () {});
    return run;
  }
  function readWorkday(co) {
    var base = 'https://' + co.host + '/wday/cxs/' + co.host.split('.')[0] + '/' + co.site;
    var rows = [], seen = {}, answered = false, facets = {}, total = 0;
    function page(n, text, had, again) {
      var body = { method: 'POST', body: JSON.stringify({ limit: 20, offset: n * 20, searchText: text, appliedFacets: facets }) };
      // Pace the pages (WD_GAP_MS apart) and, when Workday still says "too many requests"
      // after getJSON's own retry, wait a full minute and try once more before giving up.
      return pause(n ? WD_GAP_MS : 0).then(function () { return getJSON(base + '/jobs', body); })
        .then(function (d) {
          if (!d && !again && !IN_BROWSER && /HTTP 429/.test(WHY[base + '/jobs'] || '')) {
            delete WHY[base + '/jobs'];
            return pause(60000).then(function () { return page(n, text, had, true); });
          }
          return d;
        })
        .then(function (d) {
          if (d === undefined) return;      // the retry above already handled this page
          if (!d) { if (!answered) co._why = WHY[base + '/jobs']; return; }
          answered = true;
          // A worldwide employer (africa: true): the first answer lists the site's own country
          // filter, so ask again for its African countries only. None there: no openings here.
          if (co.africa && !facets._) {
            var here = africanFacet(d.facets);
            if (here) { facets = here; if (!Object.keys(here).length) return; Object.defineProperty(facets, '_', { value: 1 }); return page(0, text, had); }
          }
          var got = d.jobPostings || [];
          got.forEach(function (j) { if (j.externalPath && !seen[j.externalPath]) { seen[j.externalPath] = 1; rows.push(j); } });
          // Workday counts the roles on the first page only; every later page says 0.
          if (!n) total = d.total || 0;
          if (got.length === 20 && n + 1 < WD_PAGES && had + (n + 1) * 20 < total) return page(n + 1, text, had);
        });
    }
    // co.search: words run one after another through the site's own search (see Diageo)
    var words = co.search || [''];
    return words.reduce(function (p, w) { return p.then(function () { return page(0, w, 0); }); }, Promise.resolve()).then(function () {
      if (!answered) return null;          // the search never answered: "no answer", not "no openings"
      var keep = rows.filter(function (j) {
        return j.externalPath && fits(clean(j.title), co);
      });
      keep = share(keep, PER_COMPANY * 2, function (j) { return PLACES.of(j.locationsText)[0] || ''; });
      var out = [];
      return keep.reduce(function (p, j) {
        return p.then(function () {
          return pause(WD_GAP_MS).then(function () { return getJSON(base + j.externalPath); }).then(function (d) { out.push(fromWorkday(j, d && d.jobPostingInfo, co)); });
        });
      }, Promise.resolve()).then(function () { return out; });
    });
  }
  // Workday's filters come nested ("Locations" holding "Country" and "City"). Returns the African
  // values of the country filter, or of the town filter where there is none, ready for
  // appliedFacets; {} when the filter has no African place; null when there is no such filter.
  function africanFacet(list) {
    var by = {};
    (function walk(l, param) {
      (l || []).forEach(function (f) {
        if (f.values) return walk(f.values, f.facetParameter || param);
        if (param && f.id) (by[param] = by[param] || []).push(f);
      });
    })(list, '');
    var names = Object.keys(by), key = names.filter(function (k) { return /country/i.test(k); })[0] || names.filter(function (k) { return /location/i.test(k); })[0];
    if (!key) return null;
    var ids = by[key].filter(function (v) { return PLACES.of(v.descriptor).length; }).map(function (v) { return v.id; }), out = {};
    if (ids.length) out[key] = ids;
    return out;
  }
  function fromWorkday(j, info, co) {
    info = info || {};
    var title = clean(info.title || j.title);
    var country = info.country && info.country.descriptor;
    var place = clean(info.location || j.locationsText);
    if (country && place.indexOf(country) === -1) place = place ? place + ', ' + country : country;
    // one role open in several offices: name the first African one, and count it in all of them
    var all = [place].concat((info.additionalLocations || []).map(plain));
    if (all.length > 1) {
      var near = all.filter(function (x) { return PLACES.of(x).length; });
      place = placeLabel(near[0] || place, all.filter(function (x) { return x !== (near[0] || place); }));
    }
    if (/remote/i.test(info.remoteType || '')) place = 'Remote, ' + place;
    return {
      where: all.length > 1 ? all.join('; ') : undefined,
      id: 'wd-' + co.host.split('.')[0] + '-' + (info.jobReqId || (j.bulletFields || [])[0] || j.externalPath),
      title: title, company: co.name, logo: '',
      location: place || 'Not stated',
      types: info.timeType ? [clean(info.timeType)] : [],
      cats: [catFromTitle(title)], level: '',
      excerpt: clean(String(info.jobDescription || '').replace(/<[^>]*>/g, ' '), 190),
      body: IN_BROWSER ? '' : String(info.jobDescription || ''),
      url: safeUrl(info.externalUrl || ('https://' + co.host + '/' + co.site + j.externalPath)),
      date: info.startDate || '',
      deadline: info.endDate || '',   // the day the posting comes down
      workplace: workplaceOf(info.remoteType),
      source: co.name
    };
  }
  // Oracle gives 100 roles at most in one answer; the big sites list more.
  var ORACLE_PAGES = 5;
  function oracleURL(co, from) {
    return 'https://' + co.host + '/hcmRestApi/resources/latest/recruitingCEJobRequisitions' +
      '?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=' + co.site + ',limit=100' +
      (from ? ',offset=' + from : '') + ',sortBy=POSTING_DATES_DESC';
  }
  function loadOracle(co) {
    var out = [], answered = false;
    function page(n) {
      var url = oracleURL(co, n * 100);
      return getJSON(url).then(function (d) {
        if (!d) { if (!answered) co._why = WHY[url]; return; }
        answered = true;
        var top = (d.items && d.items[0]) || {}, got = fromOracle(d, co);
        out = out.concat(got);
        if (got.length === 100 && (n + 1) * 100 < (top.TotalJobsCount || 0) && n + 1 < ORACLE_PAGES) return page(n + 1);
      });
    }
    return page(0).then(function () { return answered ? out : null; });
  }
  function fromOracle(d, co) {
    var list = (d && d.items && d.items[0] && d.items[0].requisitionList) || [];
    return list.map(function (j) {
      var title = clean(j.Title);
      var others = (j.secondaryLocations || []).map(function (x) { return x.Name || x.LocationName || ''; });
      var place = placeLabel(j.PrimaryLocation, others);
      if (/remote/i.test(j.WorkplaceType || '')) place = 'Remote, ' + place;
      return {
        id: 'or-' + co.host.split('.')[0] + '-' + j.Id,
        title: title, company: co.name, logo: '',
        location: place || 'Not stated',
        where: [j.PrimaryLocation].concat(others).join('; '),
        types: j.JobSchedule ? [clean(j.JobSchedule)] : [],
        cats: [catFromTitle(title)], level: '',
        excerpt: clean(j.ShortDescriptionStr, 190),
        url: safeUrl('https://' + co.host + '/hcmUI/CandidateExperience/en/sites/' + co.site + '/job/' + j.Id),
        date: j.PostedDate || '',
        deadline: j.PostingEndDate || '',
        workplace: workplaceOf(j.WorkplaceTypeCode || j.WorkplaceType),
        source: co.name
      };
    });
  }
  function fromBamboo(d, co) {
    return (d && d.result || []).map(function (j) {
      var title = clean(j.jobOpeningName);
      var loc = j.location || {}, ats = j.atsLocation || {};
      var place = [loc.city, loc.state || ats.province || ats.state, ats.country]
        .filter(function (x) { return x && x !== 'NA'; }).join(', ');
      if (j.isRemote || String(j.locationType) === '1') place = place ? 'Remote, ' + place : 'Remote';
      return {
        id: 'bh-' + co.slug + '-' + j.id,
        title: title, company: co.name, logo: '',
        location: clean(place) || 'Not stated',
        types: j.employmentStatusLabel ? [clean(j.employmentStatusLabel)] : [],
        cats: [catFromTitle(title)], level: '',
        excerpt: '',
        url: safeUrl('https://' + co.slug + '.bamboohr.com/careers/' + j.id),
        date: '',                       // the list carries no posted date
        // BambooHR's locationType: 0 in the office, 1 remote, 2 hybrid
        workplace: j.isRemote ? 'Remote' : ({ 0: 'On-site', 1: 'Remote', 2: 'Hybrid' })[j.locationType] || '',
        source: co.name
      };
    });
  }
  // SuccessFactors' Google-jobs feed is RSS; read with plain patterns, since the
  // build has no XML parser. Titles end "(City, CC)", which is dropped.
  var CC = { ZA: 'South Africa', NA: 'Namibia', BW: 'Botswana', LS: 'Lesotho', SZ: 'Eswatini', KE: 'Kenya',
             ZW: 'Zimbabwe', MZ: 'Mozambique', ZM: 'Zambia', MW: 'Malawi', UG: 'Uganda', TZ: 'Tanzania', GB: 'United Kingdom',
             EG: 'Egypt', CD: 'DR Congo', NG: 'Nigeria', GH: 'Ghana', RW: 'Rwanda', ET: 'Ethiopia', MA: 'Morocco' };
  function fromSuccessFactors(xml, co) {
    var items = String(xml || '').split('<item>').slice(1);
    function tag(it, t) {
      var m = new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>').exec(it);
      return m ? decode(m[1]).trim() : '';
    }
    return items.map(function (it) {
      var title = clean(tag(it, 'title').replace(/\s*\([^()]*,\s*[A-Z]{2}\)\s*$/, ''));
      var place = tag(it, 'g:location').replace(/,\s*([A-Z]{2})$/, function (m, c) { return ', ' + (CC[c] || c); });
      return {
        id: 'sf-' + co.host.split('.')[1] + '-' + (tag(it, 'g:id') || title),
        title: title, company: co.name, logo: '',
        location: clean(place) || 'Not stated',
        types: [], cats: [catFromTitle(title)], level: '',
        excerpt: '',
        url: safeUrl(tag(it, 'link')),
        date: '',
        source: co.name
      };
    });
  }

  // --- the "more work" systems ---------------------------------------------
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  // "Nov 9, 2026", "9 Nov 2026", "03-Nov-2026" or "27-10-2026" -> "2026-11-09" ('' if unreadable)
  function dayOf(t, mdy) {
    t = String(t || '').trim().replace(/(\d)(st|nd|rd|th)\b/gi, '$1'); var m, y, mo, d;
    if ((m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/.exec(t))) { mo = MON[m[1].toLowerCase()]; d = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{4})/.exec(t))) { d = +m[1]; mo = MON[m[2].toLowerCase()]; y = +m[3]; }
    else if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(t))) { d = +m[mdy ? 2 : 1]; mo = +m[mdy ? 1 : 2] - 1; y = +m[3]; }
    else if ((m = /^([A-Za-z]{3})[a-z]* (\d{1,2})$/.exec(t))) {      // "Jan 04": the next one, unless it has only just gone by
      mo = MON[m[1].toLowerCase()]; d = +m[2]; y = new Date().getUTCFullYear();
      if (mo !== undefined && Date.UTC(y, mo, d) < Date.now() - 60 * 864e5) y++;
    }
    if (mo === undefined || !y) return '';
    return y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
  }
  function capsTitle(t) {           // "ASSISTANT MANAGER, DATA SCIENTIST" -> "Assistant Manager, Data Scientist"
    t = clean(t);
    if (t !== t.toUpperCase()) return t;
    return t.toLowerCase().replace(/(^|[\s,(\/-])([a-z])/g, function (m, a, c) { return a + c.toUpperCase(); })
      .replace(/\b(Ict|It|Hr|Ai|Ui|Ux|Qa|Erp|Crm|Sme|Ceo|Cto|Cfo)\b/g, function (w) { return w.toUpperCase(); });
  }
  var COUNTRY = { KE: 'Kenya', UG: 'Uganda', TZ: 'Tanzania', RW: 'Rwanda', ET: 'Ethiopia', NG: 'Nigeria', GH: 'Ghana', ZA: 'South Africa',
                  ZM: 'Zambia', MW: 'Malawi', MZ: 'Mozambique', CI: "Côte d'Ivoire", SN: 'Senegal', EG: 'Egypt', MA: 'Morocco',
                  KEN: 'Kenya', ZAF: 'South Africa', NGA: 'Nigeria', EGY: 'Egypt', MAR: 'Morocco', GHA: 'Ghana', RWA: 'Rwanda' };
  // A careers site that publishes { jobs: [{ id, title, url, location: { name, city, country }, employmentType,
  // workMode, datePosted, validThrough }] } (SunCulture's hrms.sunculture.io/careers/jobs/jobs.json).
  function loadJSONFeed(co) {
    return getJSON(co.url).then(function (d) {
      if (!d) { co._why = WHY[co.url]; return null; }
      var today = new Date().toISOString().slice(0, 10);
      return (d.jobs || []).map(function (x) {
        var l = x.location || {}, country = COUNTRY[l.country] || l.country || '';
        var place = [l.city || l.name, country].filter(Boolean).join(', ');
        var closes = String(x.validThrough || '').slice(0, 10);
        if (closes && closes < today) return null;
        return job('jf', co, x.id, clean(x.title), place, String(x.datePosted || '').slice(0, 10), x.url,
          { deadline: closes, workplace: workplaceOf(x.workMode), types: x.employmentType ? [clean(String(x.employmentType).replace(/_/g, ' ').toLowerCase())] : [] });
      }).filter(Boolean);
    });
  }
  // SimplifyJobs' crowd-sourced internship tracker (github.com/SimplifyJobs/Summer<year>-Internships):
  // one JSON file of every listing. Mostly US roles; only listings with a place in Africa or open
  // anywhere are kept (africa: true drops the rest). The next summer's repo from July, this summer's
  // before; the other one if that is missing. Listings older than 90 days or marked inactive are left out.
  function simplifyYears(now) { var y = now.getUTCFullYear(); return now.getUTCMonth() >= 6 ? [y + 1, y] : [y, y + 1]; }
  function fromSimplify(d, co, now) {
    var since = now.getTime() / 1000 - 90 * 86400;
    return (Array.isArray(d) ? d : []).filter(function (x) { return x && x.active && x.is_visible !== false && x.url && (x.date_posted || 0) >= since; })
      .map(function (x) {
        var locs = (x.locations || []).map(function (l) { return clean(l); }).filter(Boolean);
        var near = locs.filter(function (l) { return regionOf(l) !== 'Elsewhere'; });
        return job('sj', co, x.id, clean(x.title), (near.length ? near : locs).join('; '),
          new Date((x.date_posted || 0) * 1000).toISOString().slice(0, 10), x.url,
          { company: clean(x.company_name), types: ['Internship'] });
      });
  }
  function loadSimplify(co) {
    var now = new Date(), years = simplifyYears(now);
    var url = function (y) { return 'https://raw.githubusercontent.com/SimplifyJobs/Summer' + y + '-Internships/dev/.github/scripts/listings.json'; };
    return getJSON(url(years[0])).then(function (d) { return d || getJSON(url(years[1])); })
      .then(function (d) { if (!d) { co._why = WHY[url(years[1])] || WHY[url(years[0])]; return null; } return fromSimplify(d, co, now); });
  }
  // amazon.jobs search, one request per country code (KEN, ZAF...); 100 roles each at most.
  function loadAmazon(co) {
    var answered = false, out = [];
    return (co.countries || []).reduce(function (p, c) {
      return p.then(function () {
        var url = 'https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=' + c + '&result_limit=100&sort=recent';
        return getJSON(url).then(function (d) {
          if (!d) { if (!answered) co._why = WHY[url]; return; }
          answered = true;
          (d.jobs || []).forEach(function (x) {
            var place = [x.city, COUNTRY[x.country_code] || x.country_code].filter(Boolean).join(', ');
            out.push(job('amz', co, x.id_icims || x.id, clean(x.title), place, '', 'https://www.amazon.jobs' + (x.job_path || ''),
              { excerpt: clean(String(x.description_short || x.description || '').replace(/<[^>]*>/g, ' '), 190) }));
          });
        });
      });
    }, Promise.resolve()).then(function () { return answered ? out : null; });
  }
  // Microsoft's careers search (Eightfold), one request per place.
  function loadMicrosoft(co) {
    var answered = false, out = [], seen = {};
    return (co.places || []).reduce(function (p, place) {
      return p.then(function () {
        var url = 'https://apply.careers.microsoft.com/api/pcsx/search?domain=microsoft.com&query=&location=' + encodeURIComponent(place) + '&start=0&sort_by=distance';
        return getJSON(url).then(function (d) {
          if (!d) { if (!answered) co._why = WHY[url]; return; }
          answered = true;
          ((d.data || d).positions || []).forEach(function (x) {
            if (seen[x.id]) return; seen[x.id] = 1;
            var locs = (x.locations || []).filter(function (l) { return l.indexOf(place) >= 0; });
            var where = (locs[0] || (x.locations || [])[0] || place).split(',').map(function (t) { return t.trim(); }).reverse().filter(function (t, i, a) { return a.indexOf(t) === i; }).join(', ');
            out.push(job('ms', co, x.id, clean(x.name), where, x.postedTs ? new Date(x.postedTs * 1000).toISOString().slice(0, 10) : '',
              'https://apply.careers.microsoft.com' + (x.positionUrl || '/careers/job/' + x.id), { workplace: workplaceOf(x.workLocationOption) }));
          });
        });
      });
    }, Promise.resolve()).then(function () { return answered ? out : null; });
  }
  // Phenom careers sites (Orange): the site's own search, asked first for its list of countries,
  // then for the roles in the African ones. The same title in the same town is listed once.
  function loadPhenom(co) {
    var url = 'https://' + co.host + '/widgets', out = [], seen = {};
    function ask(from, size, countries) {
      return getJSON(url, { method: 'POST', body: JSON.stringify({
        lang: co.site.split('/').reverse().join('_'), country: co.site.split('/')[0], deviceType: 'desktop', pageName: 'search-results', ddoKey: 'refineSearch',
        sortBy: '', subsearch: '', keywords: '', from: from, size: size, jobs: true, counts: true, all_fields: ['category', 'country', 'city'],
        clearAll: false, jdsource: 'facets', isSliderEnable: false, siteType: 'external', global: true, locationData: {},
        selected_fields: countries ? { country: countries } : {} }) }).then(function (d) { return d && d.refineSearch && d.refineSearch.data ? d.refineSearch : null; });
    }
    function page(n, countries) {
      return ask(n * 100, 100, countries).then(function (d) {
        var got = (d && d.data.jobs) || [];
        got.forEach(function (x) {
          var title = clean(x.title).replace(/\s+[FHMW]\/[FHMW](\/[A-Z])?$/, ''), place = [capsTitle(x.city), capsTitle(x.country)].filter(Boolean).join(', ');
          if (!x.jobSeqNo || seen[title + '|' + place]) return;
          seen[title + '|' + place] = 1;
          var many = (x.multi_location || []).map(plain);
          out.push(job('ph', co, x.jobId || x.jobSeqNo, title, place, String(x.dateCreated || x.postedDate || '').slice(0, 10),
            'https://' + co.host + '/' + co.site + '/job/' + encodeURIComponent(x.jobSeqNo) + '/',
            { excerpt: clean(x.descriptionTeaser, 190), where: many.length > 1 ? many.join('; ') : undefined }));
        });
        if (got.length === 100 && n < 4) return page(n + 1, countries);
      });
    }
    return ask(0, 1).then(function (d) {
      if (!d) { co._why = WHY[url] || 'the search gave no list'; return null; }
      var c = (d.data.aggregations || []).filter(function (a) { return a.field === 'country'; })[0];
      var here = Object.keys((c && c.value) || {}).filter(function (n) { return PLACES.of(n).length; });
      return here.length ? page(0, here).then(function () { return out; }) : out;
    });
  }
  // A SuccessFactors site whose search page is drawn by scripts: its sitemap still names every
  // opening, as /job/<Town>-<Title-with-hyphens>/<number>/. co.town: a pattern whose first group
  // is the town and second the title; co.skip drops the same advert in another language.
  function loadSFSitemap(co) {
    var url = 'https://' + co.host + '/sitemap.xml';
    return getJSON(url, null, true).then(function (xml) {
      if (xml === null) { co._why = WHY[url]; return null; }
      var town = new RegExp(co.town, 'i'), skip = co.skip ? new RegExp(co.skip, 'i') : null, seen = {};
      return String(xml).split('<loc>').slice(1).map(function (x) {
        var link = decode(x.split('</loc>')[0].trim()), m = /\/job\/([^\/]+)\/(\d+)\/?$/.exec(link);
        if (!m || seen[m[2]]) return null;
        seen[m[2]] = 1;
        var slug = m[1];
        try { slug = decodeURIComponent(slug); } catch (e) { /* as it is */ }
        var t = town.exec(slug);
        if (!t) return null;
        var title = clean(t[2].replace(/-\d{5,}(?=-|$)/g, '').replace(/-\(?\d{5,}\)?/g, '').replace(/-/g, ' '));
        if (skip && skip.test(title)) return null;
        return job('sf', co, m[2], title, t[1].replace(/-/g, ' '), String((/<lastmod>([^<]+)</.exec(x) || [])[1] || '').slice(0, 10), link);
      }).filter(Boolean);
    });
  }
  function job(prefix, co, id, title, place, date, url, extra) {
    var j = { id: prefix + '-' + co.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + id, title: title, company: co.name, logo: '',
      location: clean(place) || 'Not stated', types: [], cats: [catFromTitle(title)], level: '', excerpt: '',
      url: safeUrl(url), date: date || '', source: co.name };
    if (extra) Object.keys(extra).forEach(function (k) { j[k] = extra[k]; });
    return j;
  }
  // Taleo's own search screen calls this; 25 a page.
  function loadTaleo(co) {
    var base = 'https://' + co.host + '/careersection/';
    var today = new Date().toISOString().slice(0, 10), rows = [], answered = false;
    var search = base + 'rest/jobboard/searchjobs?lang=en&portal=' + co.portal;
    function page(n) {
      // Taleo answers 500 ("An Error Occurred in TEE") unless the request names a time zone.
      return getJSON(base + 'rest/jobboard/searchjobs?lang=en&portal=' + co.portal, { method: 'POST', headers: { tz: 'GMT+03:00' }, body: JSON.stringify({
        multilineEnabled: false, sortingSelection: { sortBySelectionParam: '3', ascendingSortingOrder: 'false' },
        fieldData: { fields: { KEYWORD: '', LOCATION: '' }, valid: true },
        filterSelectionParam: { searchFilterSelections: [] }, advancedSearchFiltersSelectionParam: { searchFilterSelections: [] },
        pageNo: n }) }).then(function (d) {
          if (!d) { if (!answered) co._why = WHY[search]; return; }
          answered = true;
          var got = d.requisitionList || [];
          rows = rows.concat(got);
          var total = (d && d.pagingData && d.pagingData.totalCount) || 0;
          if (got.length && rows.length < total && n < 6) return page(n + 1);
        });
    }
    return page(1).then(function () {
      if (!answered) return null;
      return rows.map(function (r) {
        var c = r.column || [], places = [];
        try { places = JSON.parse(c[1] || '[]'); } catch (e) { places = [c[1]]; }
        // "Kenya-Nairobi" -> "Nairobi, Kenya"
        places = places.map(function (p) { return String(p || '').replace(/, United Republic of/, '').split('-').map(function (x) { return x.trim(); }).filter(Boolean).reverse().join(', '); });
        var when = dayOf(c[2]);
        if (co.dates === 'closing' && when && when < today) return null;          // closed
        return job('tl', co, r.jobId || r.contestNo, clean(c[0]), placeLabel(places[0], places.slice(1)),
          co.dates === 'posted' ? when : '',
          base + co.section + '/jobdetail.ftl?job=' + encodeURIComponent(r.contestNo || r.jobId) + '&lang=en',
          { where: places.join('; '), deadline: co.dates === 'closing' ? when : '' });
      }).filter(Boolean);
    });
  }
  function fromZoho(html, co) {
    var m = /<input[^>]*value="([^"]*)"[^>]*id="jobs"/.exec(String(html || '')) ||
            /<input[^>]*id="jobs"[^>]*value="([^"]*)"/.exec(String(html || ''));
    var list = [];
    try { list = JSON.parse(decode(m ? m[1] : '[]')); } catch (e) { list = []; }
    var oldest = co.maxAge ? new Date(Date.now() - co.maxAge * 864e5).toISOString().slice(0, 10) : '';     // for boards that never take adverts down
    return list.filter(function (j) { return j && j.Posting_Title && j.Publish !== false && !(oldest && j.Date_Opened && j.Date_Opened < oldest); }).map(function (j) {
      var title = clean(j.Posting_Title);
      var place = [j.City, j.State, j.Country].filter(function (x) { return x && x !== 'null'; }).join(', ');
      if (j.Remote_Job) place = place ? 'Remote, ' + place : 'Remote';
      var o = job('zr', co, j.id, title, place, j.Date_Opened,
        'https://' + co.host + '/jobs/' + co.page + '/' + j.id + '/' + title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + '?source=CareerSite');
      if (j.Job_Type) o.types = [clean(j.Job_Type)];
      if (j.Remote_Job) o.workplace = 'Remote';
      return o;
    });
  }
  function loadAdrenalin(co) {
    return getJSON('https://' + co.host + '/CANDMICROSITE/CPVacancyDetails/GetVacancyInformationWithoutToken',
      { method: 'POST', body: JSON.stringify({ CompanyID: co.company, Flag: 'OP', OU_ID: co.ou, JOBID: '' }) })
      .then(function (d) {
        if (!d) { co._why = WHY['https://' + co.host + '/CANDMICROSITE/CPVacancyDetails/GetVacancyInformationWithoutToken']; return null; }
        var list = (d && d.Data && d.Data[0] && d.Data[0].VacancyInformation) || [];
        return list.map(function (v) {
          var o = job('ad', co, v.FUNCTION_ID, capsTitle(String(v.FUNCTION_NAME || '').replace(/_\d+\s*$/, '')),
            [v.CITY, 'Kenya'].filter(Boolean).join(', '), String(v.POSTED_ON || '').slice(0, 10),
            'https://' + co.host + '/CANDMICROSITE/#/search-results');
          o.excerpt = clean(v.FUNCTION_DESC, 190);
          return o;
        });
      });
  }
  // Public Service Commission internship adverts: one ASP.NET table. Its links are
  // postbacks, so every advert points at the table, where Apply sits beside it.
  function loadPSC(co) {
    var url = 'https://' + co.host + '/jobs/ActiveAdvertsInternsInternshipExt.aspx';
    var today = new Date().toISOString().slice(0, 10);
    return getJSON(url, null, true).then(function (html) {
      if (html === null) { co._why = WHY[url]; return null; }
      return String(html || '').split(/<tr[\s>]/i).slice(1).map(function (r) {
        var td = r.split(/<td[^>]*>/i).slice(1).map(function (c) { return clean(c.split(/<\/td>/i)[0]); });
        // # | advert no. | position | ministry | vacancies | advert date | close date | action
        if (td.length < 7 || !/^\d+\/\d{4}$/.test(td[1])) return null;
        var closes = dayOf(td[6]);
        if (closes && closes < today) return null;
        var o = job('psc', co, td[1].replace('/', '-'), td[2], 'Kenya', dayOf(td[5]), url);
        o.excerpt = (+td[4] ? Number(td[4]).toLocaleString('en-KE') + ' places' : 'Places') + ' in the ' + td[3] +
          '. Advert ' + td[1] + (closes ? ', closes ' + td[6] : '') + '. Apply on the Public Service Commission site.';
        o.types = ['Internship'];
        o.deadline = closes;
        return o;
      }).filter(Boolean);
    });
  }
  // The Digital Talent Programme recruits one cohort at a time. List it only
  // while its page shows an open deadline.
  function loadDigitalent(co) {
    var url = 'https://' + co.host + '/';
    return getJSON(url, null, true).then(function (html) {
      if (html === null) { co._why = WHY[url]; return null; }
      html = String(html || '');
      var dl = clean((/class="dl-date"[^>]*>([\s\S]*?)<\/div>/.exec(html) || [])[1]);
      var cohort = clean((/Call for Applications\s+(COHORT\s+[A-Z0-9]+)\s+is Open/i.exec(html) || [])[1]);
      if (!cohort || !dl || /closed/i.test(dl) || /Applications Closed/i.test(html)) return [];
      var o = job('pdtp', co, cohort.replace(/\s+/g, '-'), 'Presidential Digital Talent Programme: ' +
        'Cohort ' + cohort.split(/\s+/)[1] + ' (ICT internship)', 'Kenya', '', url);
      o.excerpt = 'Paid 12-month ICT internship in government for recent graduates. Applications close ' + dl + '.';
      o.types = ['Internship'];
      o.deadline = dayOf(dl);
      return [o];
    });
  }
  // A careers web page: every link matching co.link is one opening; its title, place
  // and dates come from the markup beside it (see the notes at COMPANIES).
  var CTA = /^(read more|learn more|tell me more|more details?|apply|view|details|explore|see more|click here|find out more)\b/i;
  var CLOSES = '(?:closing date|date closing|application deadline|deadline|closes|close date|apply by)\\s*:?\\s*(?:<[^>]*>\\s*)*([A-Za-z0-9 ,/.-]{5,24}?\\d{4})';
  var POSTED = '(?:date posted|posted on|posted)\\s*:?\\s*(?:<[^>]*>\\s*)*([A-Za-z0-9 ,/.-]{5,24}?\\d{4})';
  // A careers page split into pages (co.paged: { param, size, max }): read page after page
  // until one comes back empty, as one employer.
  function loadPagedHTML(co) {
    var out = [], answered = false, ids = {};
    function page(n) {
      var c = {}; Object.keys(co).forEach(function (k) { c[k] = co[k]; });
      c.url = co.url + (co.url.indexOf('?') < 0 ? '?' : '&') + co.paged.param + '=' + ((co.paged.from || 0) + n * co.paged.size);
      return loadHTML(c).then(function (rows) {
        if (rows === null) { if (!answered) co._why = c._why; return; }
        answered = true;
        var fresh = rows.filter(function (r) { if (ids[r.url]) return false; ids[r.url] = 1; return true; });
        out = out.concat(fresh);
        if (fresh.length && n + 1 < co.paged.max) return pause(co.paged.gap || 1000).then(function () { return page(n + 1); });
      });
    }
    return page(0).then(function () { return answered ? out : null; });
  }
  function loadHTML(co) {
    var today = new Date().toISOString().slice(0, 10);
    return getJSON(co.url, null, true).then(function (html) {
      if (html === null) { co._why = WHY[co.url]; return null; }
      html = String(html || '').replace(/<!--[\s\S]*?-->/g, '');
      var re = /<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>/gi, m, groups = [], by = {}, occ = [];
      var link = new RegExp(co.link, 'i');
      while ((m = re.exec(html))) {
        var href = decode(m[1]);
        if (!link.test(href)) continue;
        var close = html.indexOf('</a>', re.lastIndex);
        var text = clean(html.slice(re.lastIndex, close < 0 ? re.lastIndex : close));
        var g = by[href];
        if (!g) { g = by[href] = { href: href, at: occ.length, texts: [] }; groups.push(g); }
        g.texts.push(text);
        occ.push({ start: m.index, end: re.lastIndex });
      }
      function find(src, pat, last) {
        if (!pat) return '';
        var r = new RegExp(pat, 'gi'), mm, out = '';
        while ((mm = r.exec(src))) { out = mm[1]; if (!last) break; if (!mm[0].length) r.lastIndex++; }
        return clean(out);
      }
      // A page can repeat its list (desktop and phone layouts), so the details of an
      // opening are looked for between its first link and the job links either side of it.
      return groups.slice(0, 80).map(function (g) {
        var me = occ[g.at], prev = occ[g.at - 1], next = occ[g.at + 1], after = co.side === 'after';
        var win = after ? html.slice(me.end, next ? next.start : me.end + 5000)
                        : html.slice(prev ? prev.end : Math.max(0, me.start - 5000), me.start);
        var hrefT = co.hrefTitle ? (new RegExp(co.hrefTitle, 'i').exec(g.href) || [])[1] : '';
        if (hrefT) { try { hrefT = clean(decodeURIComponent(hrefT.replace(/\+/g, ' '))); } catch (e) { hrefT = clean(hrefT); } }
        var title = hrefT || find(win, co.title, !after) ||
          g.texts.filter(function (t) { return t && t.length < 260 && !CTA.test(t); })[0] || '';
        // skip: a notice on the opening itself, such as "Government Employees Only"
        if (co.skip && new RegExp(co.skip, 'i').test(clean(html.slice(prev ? prev.end : Math.max(0, me.start - 5000), me.start)))) return null;
        if (co.strip) title = title.replace(new RegExp(co.strip, 'i'), '');
        // \uFFFD: a dash the site saved in the wrong encoding
        title = capsTitle(title.replace(/\s*\uFFFD\s*/g, ' – ').replace(/\s+/g, ' ').trim());
        if (!title) return null;
        // closesAfter: the closing date follows the link even though the title comes before it
        var cwin = co.closesAfter && !after ? html.slice(me.end, next ? next.start : me.end + 5000) : win;
        var closes = dayOf(find(cwin, co.closes || CLOSES, !after && !co.closesAfter), co.mdy);
        if (closes && closes < today) return null;
        var posted = dayOf(find(win, co.posted || POSTED, !after), co.mdy);
        var url;
        try { url = new URL(g.href, co.url).href; } catch (e) { return null; }
        var qid = (co.idFrom ? new RegExp(co.idFrom).exec(g.href) : /[?&](?:jobId|vacid|id|p_svid)=([^&#]+)/i.exec(g.href) || [])[1];
        var o = job('pg', co, qid ? qid.slice(0, 32) : g.href.replace(/[?#].*$/, '').replace(/\/$/, '').split('/').pop().slice(-60),
          title, find(win, co.place, !after).replace(/^africa\s*\(([^)]+)\)$/i, '$1').replace(/\s*,\s*/g, ', ') || co.location || 'Kenya', posted && posted <= today ? posted : '', url);
        o.deadline = closes;
        if (closes) o.excerpt = 'Applications close ' + new Date(closes + 'T12:00:00Z')
          .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) + '.';
        return o;
      }).filter(Boolean);
    });
  }
  // A WordPress RSS feed of job posts (WP Job Manager's ?feed=job_feed, or a careers
  // post type's /feed/). Posts don't close themselves, so old ones are dropped.
  function fromRSS(xml, co) {
    var cutoff = new Date(Date.now() - (co.maxAge || 60) * 864e5).toISOString().slice(0, 10);
    var items = String(xml || '').split('<item>').slice(1);
    function tag(it, t) {
      var m = new RegExp('<' + t + '>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</' + t + '>').exec(it);
      return m ? decode(m[1]).trim() : '';
    }
    return items.map(function (it) {
      var title = capsTitle(tag(it, 'title'));
      var d = new Date(tag(it, 'pubDate')), date = isNaN(d) ? '' : d.toISOString().slice(0, 10);
      if (date && date < cutoff) return null;
      var o = job('rss', co, (/[?&]p=(\d+)/.exec(tag(it, 'guid')) || /([^\/]+)\/?$/.exec(tag(it, 'link')) || ['', title])[1],
        title, tag(it, 'job_listing:location') || co.location || 'Kenya', date, tag(it, 'link'));
      var type = tag(it, 'job_listing:job_type');
      if (type) o.types = [clean(type)];
      o.excerpt = clean(tag(it, 'description'), 190);
      return o;
    }).filter(Boolean);
  }
  // SuccessFactors search results, newest first, 25 rows a page.
  function loadSFSearch(co) {
    var rows = [];
    // co.locations: run the site's own location search once for each (a global site such as
    // Vodafone's, read only for its African markets); without it, the newest roles site-wide.
    function page(n, where) {
      return getJSON('https://' + co.host + '/search/?q=' + (where ? '&locationsearch=' + encodeURIComponent(where) : '') +
                     '&sortColumn=referencedate&sortDirection=desc&startrow=' + n * 25, null, true)
        .then(function (html) {
          var got = String(html || '').split('class="data-row').slice(1);
          rows = rows.concat(got);
          if (got.length === 25 && n < 7) return page(n + 1, where);
        });
    }
    return (co.locations || ['']).reduce(function (p, w) { return p.then(function () { return page(0, w); }); }, Promise.resolve()).then(function () {
      var seen = {};
      return rows.map(function (r) {
        var a = /<a[^>]*href="(\/job\/[^"]+)"[^>]*class="jobTitle-link"[^>]*>([^<]+)<|<a[^>]*class="jobTitle-link"[^>]*href="(\/job\/[^"]+)"[^>]*>([^<]+)</.exec(r);
        if (!a) return null;
        var href = a[1] || a[3], title = clean(a[2] || a[4]);
        var id = (/\/(\d+)\/?$/.exec(href) || [])[1] || href;
        if (seen[id]) return null; seen[id] = 1;
        var loc = (/class="jobLocation[^"]*">\s*([^<\s][^<]*)</.exec(r) || [])[1] || 'South Africa';
        loc = clean(loc).replace(/,\s*([A-Z]{2})$/, function (m, c) { return ', ' + (CC[c] || c); }).replace(/^([A-Z]{2})$/, function (m, c) { return CC[c] || c; });
        var date = dayOf((/class="jobDate[^"]*">\s*([^<]+)</.exec(r) || [])[1]);
        return job('sf', co, id, title, loc, date, 'https://' + co.host + decode(href));
      }).filter(Boolean);
    });
  }

  // JazzHR lists every opening as <h3><a href=".../apply/<code>/<Title>">Title</a></h3>
  // followed by a map-marker line with the place, so it is a careers page like any other.
  function jazzhr(co) {
    var o = {};
    for (var k in co) o[k] = co[k];
    o.url = 'https://' + co.sub + '.applytojob.com/apply';
    o.link = '^https://' + co.sub + '\\.applytojob\\.com/apply/[A-Za-z0-9]{6,}/[^/"]+$';
    o.side = 'after';
    o.idFrom = '/apply/([A-Za-z0-9]{6,})/';    // the opening's code, not its title (titles repeat across towns)
    o.place = 'fa-map-marker[^>]*></i>\\s*([^<]+?)\\s*<';
    o.location = o.location || 'Not stated';
    return o;
  }
  // What each employer's feed did on this run, for the admin dashboard's feed check
  // (scripts/build_jobs_board.js writes it to data/feeds-status.json):
  //   answered: false when the request failed or timed out;
  //   raw: openings read before the tech filter (0 can also mean a page we parse
  //   found nothing: its layout may have changed).
  var STATUS = {};
  // why: for a feed that did not answer, what went wrong (HTTP status, timeout or
  // network error), so the admin check can tell a blocked server from a dead one.
  function note(co, raw, why) {
    STATUS[co.name] = { answered: raw !== null, raw: raw ? raw.length : 0 };
    if (raw === null && why) STATUS[co.name].why = why;
    return raw || [];
  }
  function loadCompany(co) {
    if (co.server && IN_BROWSER) return Promise.resolve([]);
    var special = co.ats === 'taleo' ? loadTaleo : co.ats === 'adrenalin' ? loadAdrenalin
                : co.ats === 'psc' ? loadPSC : co.ats === 'digitalent' ? loadDigitalent
                : co.ats === 'html' ? (co.paged ? loadPagedHTML : loadHTML)
                : co.ats === 'amazon' ? loadAmazon : co.ats === 'simplify' ? loadSimplify : co.ats === 'microsoft' ? loadMicrosoft : co.ats === 'jsonfeed' ? loadJSONFeed
                : co.ats === 'jazzhr' ? function (c) { return loadHTML(jazzhr(c)); }
                : co.ats === 'oracle' ? loadOracle : co.ats === 'phenom' ? loadPhenom
                : co.ats === 'successfactors' && co.mode === 'search' ? loadSFSearch
                : co.ats === 'successfactors' && co.mode === 'sitemap' ? loadSFSitemap : null;
    // A loader returns null when its source did not answer at all, [] when it answered with nothing.
    var settle = function (j) { if (j === null) { note(co, null, co._why); return []; } return finish(note(co, j || []), co); };
    if (special) return special(co).then(settle).catch(function (e) { note(co, null, 'error: ' + String(e && e.message || e).slice(0, 60)); return []; });
    if (!co.slug) co.slug = String(co.site || co.name).replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    if (co.ats === 'workday') return loadWorkday(co).then(settle).catch(function (e) { note(co, null, 'error: ' + String(e && e.message || e).slice(0, 60)); return []; });
    var asText = co.ats === 'successfactors' || co.ats === 'zoho' || co.ats === 'rss';
    var url = co.ats === 'bamboohr'   ? 'https://' + co.slug + '.bamboohr.com/careers/list'
            : co.ats === 'successfactors' ? 'https://' + co.host + '/sitemap.xml'
            : co.ats === 'zoho'       ? 'https://' + co.host + '/jobs/' + co.page
            : co.ats === 'rss'        ? co.url
            : co.ats === 'greenhouse' ? 'https://boards-api.greenhouse.io/v1/boards/' + co.slug + '/jobs' + (IN_BROWSER ? '' : '?content=true')
            : co.ats === 'lever'      ? 'https://api.lever.co/v0/postings/' + co.slug + '?mode=json'
            : co.ats === 'pinpoint'   ? 'https://' + co.slug + '.pinpointhq.com/postings.json'
            : co.ats === 'smartrecruiters' ? 'https://api.smartrecruiters.com/v1/companies/' + co.slug + '/postings?limit=100'
            : co.ats === 'workable'   ? 'https://apply.workable.com/api/v1/widget/accounts/' + co.slug
            : co.ats === 'breezy'     ? 'https://' + co.slug + '.breezy.hr/json'
            : co.ats === 'seamless'   ? 'https://' + co.host + '/v2/jobs/job-list?search=&page=1'
            : co.ats === 'wordpress'  ? 'https://' + co.site + '/wp-json/wp/v2/posts?categories=' + co.cat +
                                        '&per_page=20&_fields=id,date,modified,link,title,excerpt'
            :                           'https://api.ashbyhq.com/posting-api/job-board/' + co.slug;
    return getJSON(url, null, asText).then(function (d) {
      if (!d) { note(co, null, WHY[url]); return []; }
      return note(co, co.ats === 'bamboohr'   ? fromBamboo(d, co)
           : co.ats === 'successfactors' ? fromSuccessFactors(d, co)
           : co.ats === 'zoho'       ? fromZoho(d, co)
           : co.ats === 'rss'        ? fromRSS(d, co)
           : co.ats === 'greenhouse' ? fromGreenhouse(d, co)
               : co.ats === 'lever'      ? fromLever(d, co)
               : co.ats === 'pinpoint'   ? fromPinpoint(d, co)
               : co.ats === 'smartrecruiters' ? fromSmartRecruiters(d, co)
               : co.ats === 'workable'   ? fromWorkable(d, co)
               : co.ats === 'breezy'     ? fromBreezy(d, co)
               : co.ats === 'seamless'   ? fromSeamless(d, co)
               : co.ats === 'wordpress'  ? fromWordPress(d, co)
               :                           fromAshby(d, co));
    }).then(function (j) { return finish(j, co); }).catch(function () { if (!STATUS[co.name]) note(co, null); return []; });
  }
  function finish(jobs, co) {
      var all = !!(co && co.all), academic = !!(co && co.academic);
      jobs = (jobs || []).filter(function (j) {
        return j.title && j.url && (all || fits(j.title, co) || (academic && isAcademicTech(j.title)));
      });
      // aid agencies leave some adverts up for years
      if (co && co.field) jobs = jobs.filter(function (j) { return !(Date.parse(j.date) < Date.now() - 365 * 864e5); });
      jobs.forEach(function (j) {
        if (co && co.country && j.location.toLowerCase().indexOf(co.country.toLowerCase()) < 0)
          j.location = (j.location && j.location !== 'Not stated' ? j.location + ', ' : '') + co.country;
        j.region = regionOf(j.where || j.location);
      });
      jobs = jobs.filter(function (j) { return co && co.africa ? j.region !== 'Elsewhere' : !abroad(j); });
      jobs.sort(function (a, b) { return REGION_RANK[a.region] - REGION_RANK[b.region]; });
      return share(jobs, (co && co.max) || PER_COMPANY, function (j) { return (PLACES.of(j.where || j.location)[0] || j.region); });
  }
  // The first `cap` of a long list, taking turns between countries, so an employer's 60 roles in
  // one country do not push its only role in another off the board. The order is kept.
  function share(list, cap, countryOf) {
    if (list.length <= cap) return list;
    var turn = {};
    return list.map(function (j, i) { var c = countryOf(j); turn[c] = (turn[c] || 0) + 1; return { j: j, i: i, turn: turn[c] }; })
      .sort(function (a, b) { return a.turn - b.turn || a.i - b.i; }).slice(0, cap)
      .sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.j; });
  }

  // One feed that hangs must not hold up the rest: each request gets TIMEOUT_MS.
  var TIMEOUT_MS = 12000, FETCH_HEADERS = null, WHY = {}, WAIT = {};   // WAIT: url -> seconds to wait before one retry (429, 503)   // WHY: url -> why it failed, this run
  // init: { method, body } for a POST (sent as JSON); asText: return the body as text.
  // On the build server a request is tried once more when the connection fails
  // outright (refused, reset, or no handshake in time: some employers' servers
  // answer GitHub's machines only some of the time) or the server says it is busy
  // (429 or 503), after the Retry-After it gives, up to 15 seconds.
  function getJSON(url, init, asText) {
    return getOnce(url, init, asText).then(function (d) {
      var busy = WAIT[url];
      if (d !== null || IN_BROWSER || !(busy || /^network error/.test(WHY[url] || ''))) return d;
      var first = WHY[url];
      delete WHY[url]; delete WAIT[url];
      return new Promise(function (ok) { setTimeout(ok, (busy || 3) * 1000); }).then(function () { return getOnce(url, init, asText); })
        .then(function (d2) { if (d2 === null) WHY[url] = (WHY[url] || first) + ' (tried twice)'; return d2; });
    });
  }
  function getOnce(url, init, asText) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer;
    var opts = ctrl ? { signal: ctrl.signal } : {};
    var headers = {};
    if (FETCH_HEADERS) Object.keys(FETCH_HEADERS).forEach(function (k) { headers[k] = FETCH_HEADERS[k]; });
    if (init && init.body) { opts.method = init.method || 'POST'; opts.body = init.body; headers['Content-Type'] = 'application/json'; }
    if (init && init.headers) Object.keys(init.headers).forEach(function (k) { headers[k] = init.headers[k]; });
    if (init || asText !== undefined) headers.Accept = asText ? 'application/xml, text/xml, */*' : 'application/json';
    if (Object.keys(headers).length) opts.headers = headers;
    // Race the request against the clock rather than trusting abort alone.
    var late = new Promise(function (resolve) {
      timer = setTimeout(function () { if (ctrl) ctrl.abort(); resolve(null); }, TIMEOUT_MS);
    });
    var got = fetch(url, opts).then(function (r) {
        if (!r.ok) {
          WHY[url] = 'HTTP ' + r.status;
          var ra = r.headers && r.headers.get && parseInt(r.headers.get('retry-after'), 10);
          if (r.status === 429 || r.status === 503) WAIT[url] = Math.min(isFinite(ra) && ra > 0 ? ra : 5, 15);
          return null;
        }
        var type = (r.headers && r.headers.get && r.headers.get('content-type') || '').split(';')[0];
        return (asText ? r.text() : r.json()).catch(function () {
          WHY[url] = 'not ' + (asText ? 'text' : 'JSON') + ' (HTTP ' + r.status + (type ? ', ' + type : '') + ')';
          return null;
        });
      })
      .catch(function (e) {
        var c = e && (e.cause && (e.cause.code || e.cause.message) || e.name || e.message);
        WHY[url] = WHY[url] || 'network error' + (c ? ': ' + String(c).slice(0, 60) : '');
        return null;
      });
    return Promise.race([got, late]).then(function (d) { clearTimeout(timer); if (d === null && !WHY[url]) WHY[url] = 'timed out after ' + Math.round(TIMEOUT_MS / 1000) + 's'; return d; });
  }

  function load(opts) {
    opts = opts || {};
    if (opts.timeoutMs) TIMEOUT_MS = opts.timeoutMs;
    if (opts.headers) FETCH_HEADERS = opts.headers;
    var jobicy = getJSON('https://jobicy.com/api/v2/remote-jobs?count=50&geo=anywhere')
      .then(function (d) { return note({ name: 'Jobicy' }, d ? fromJobicy(d) : null); }).catch(function () { return []; });
    var rok = getJSON('https://remoteok.com/api')
      .then(function (a) { return note({ name: 'Remote OK' }, Array.isArray(a) ? fromRemoteOK(a.slice(1)) : null); }).catch(function () { return []; });

    // opts.rest: employers not to read this run (their last good read is recent);
    // the build carries their roles over from the last board instead.
    var boards = COMPANIES.map(function (co) {
      if (opts.rest && opts.rest[co.name]) { STATUS[co.name] = { answered: true, raw: 0, rested: true }; return Promise.resolve([]); }
      return loadCompany(co);
    });
    var wwr = loadWWR(opts.keepIds).catch(function () { return []; });

    var sources = [jobicy, rok, wwr].concat(boards);

    // Roles arrive source by source: report each batch as it lands
    // (opts.onProgress(rolesSoFar, sourcesDone, sourcesTotal)) so a page can
    // show the first roles while slower feeds are still loading.
    var parts = [], done = 0;
    if (typeof opts.onProgress === 'function') {
      sources.forEach(function (p) {
        p.then(function (rows) {
          parts.push(rows || []);
          done++;
          try { opts.onProgress(merge(parts), done, sources.length); } catch (e) {}
        });
      });
    }
    return Promise.all(sources).then(merge);
  }

  // All sources' roles as one list: dropped if broken, de-duplicated when the
  // same role is listed on two boards, newest first.
  function merge(res) {
    var merged = [].concat.apply([], res).filter(function (j) { return j && j.title && j.url; });
    merged.forEach(function (j) { if (!j.region) j.region = regionOf(j.location); });
    merged = merged.filter(function (j) { return !abroad(j); });
    var seen = {};
    merged = merged.filter(function (j) {
      var k = (j.title + '|' + j.company).toLowerCase().replace(/[^a-z0-9|]/g, '');
      if (seen[k]) return false; seen[k] = 1; return true;
    });
    merged.sort(function (a, b) { return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0); });
    return merged;
  }

  return {
    COMPANIES: COMPANIES, load: load, clean: clean, esc: esc, ago: ago, safeUrl: safeUrl,
    regionOf: regionOf, stageOf: stageOf, stageLabel: stageLabel, catFromTitle: catFromTitle, catsOf: catsOf, OTHER: OTHER,
    isTechRole: isTechRole, isFieldTech: isFieldTech, _africanFacet: africanFacet, _share: share, workplaceOf: workplaceOf,
    feedStatus: function () { return STATUS; }, _fromSimplify: fromSimplify, _simplifyYears: simplifyYears, AGGREGATORS: ['We Work Remotely', 'Jobicy', 'Remote OK'], _fromWWR: fromWWR, _capWWR: capWWR,
    // for checking one employer's adapter by hand (also in a browser, on that site)
    _loadOne: function (co) { var c = {}; Object.keys(co).forEach(function (k) { c[k] = co[k]; }); c.server = false; return loadCompany(c); }
  };
});
