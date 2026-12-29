/* The free CV checker (/cv-checker/). Everything happens in the browser: the CV and the advert are
   never sent anywhere, never stored and never logged. Keep it that way: the page promises it.
   check(cv, advert) is also run by scripts/tests/cv_check.test.js. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else { root.CVCheck = make(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Name | other spellings. "=" first: only counts with this capital letter in an advert, because
     the small word means something else (excel, react, express). */
  var SKILLS = ('JavaScript|JS|Java Script\nTypeScript|TS\nPython\nJava\nKotlin\n=Swift\nPHP\nLaravel\nC++|CPP\nC#|C Sharp\n.NET|dotnet|ASP.NET|.NET Core\n' +
    'Ruby on Rails|Rails\n=Ruby\nGolang\n=Rust\n=Scala\n=Dart\n=Flutter\nReact Native|React-Native\n=React|React.js|ReactJS\nNext.js|NextJS\nVue.js|Vue|VueJS\nAngular|AngularJS\n' +
    '=Svelte\nNode.js|NodeJS|Node JS|=Node\nExpress.js|ExpressJS|=Express\nNestJS|Nest.js\nDjango\n=Flask\nFastAPI\nSpring Boot|=Spring\nHTML|HTML5\nCSS|CSS3\nTailwind CSS|Tailwind|TailwindCSS\nBootstrap\njQuery\n' +
    'WordPress|Word Press\nShopify\nGraphQL\nREST API|REST APIs|RESTful|RESTful APIs|RESTful API|=REST\nMicroservices|Micro-services|Microservice\nPostgreSQL|Postgres|PostGres SQL\nMySQL|My SQL\nMongoDB|Mongo\nRedis\nSQL Server|MSSQL|MS SQL|T-SQL\nSQLite\nNoSQL\nSQL\n' +
    'Firebase\nSupabase\nElasticsearch|Elastic Search\nKafka\nRabbitMQ\nAWS|Amazon Web Services\nAzure\nGoogle Cloud|GCP|Google Cloud Platform\nDocker\nKubernetes|K8s\nTerraform\nAnsible\nJenkins\nGitHub Actions\nGitLab CI|GitLab CI/CD\n' +
    'CI/CD|CICD|CI CD|continuous integration\nGit\nGitHub\nGitLab\nLinux\nBash|shell scripting\nPrometheus\nGrafana\nDatadog\nDevOps\nM-Pesa Daraja|Daraja|Daraja API|M-Pesa API\nM-Pesa|Mpesa|M Pesa\nUSSD\nAPI integration|API integrations\n' +
    'Machine learning|ML\nDeep learning\nTensorFlow\nPyTorch\nscikit-learn|sklearn\nPandas\nNumPy\nNLP|natural language processing\nLLM|LLMs|large language models\nGenerative AI|GenAI|Gen AI\nPrompt engineering\n=AI|artificial intelligence\n' +
    'Data analysis|data analytics\nData engineering\nData science\nData visualisation|data visualization\nETL|ELT\nSnowflake\nBigQuery|Big Query\nDatabricks\n=Spark|Apache Spark|PySpark\nAirflow|Apache Airflow\ndbt\nPower BI|PowerBI\nTableau\nLooker|Looker Studio|Data Studio\n=Excel|Microsoft Excel|MS Excel\nGoogle Sheets\nSPSS\n=Stata\n' +
    'Statistics\nKoboToolbox|Kobo Toolbox|Kobo\nODK\nMonitoring and evaluation|M&E|MEAL|monitoring & evaluation\nFigma\nAdobe XD\nPhotoshop|Adobe Photoshop\nIllustrator|Adobe Illustrator\nInDesign|Adobe InDesign\nCanva\nUX|user experience\nUI|user interface\nUI/UX|UX/UI\n' +
    'User research|UX research\nUsability testing\nWireframes|wireframing|wireframe\nPrototyping|prototypes\nDesign systems|design system\nAccessibility|WCAG\nProduct management\nProduct strategy\nRoadmap|roadmaps|roadmapping\nA/B testing|AB testing|A/B tests\nAgile\nScrum\nKanban\n=Jira\n=Confluence\nTrello\n=Asana\n' +
    'Project management\nPMP\nPRINCE2|Prince 2\nStakeholder management|stakeholder engagement\nUnit testing|unit tests\nTest automation|automated testing|automation testing\nSelenium\nCypress\nPlaywright\nJest\nPostman\nQuality assurance|QA\nObject-oriented programming|OOP|object oriented programming\nData structures\nSystem design\n' +
    'Cybersecurity|cyber security\nInformation security|InfoSec\nPenetration testing|pen testing|pentesting\nSIEM\nSOC\nISO 27001|ISO27001\nCISSP\nCISA\nCISM\nCEH\nSecurity+|Security Plus\nCCNA\nCCNP\nCompTIA A+|A+\nNetworking\nTCP/IP\nFirewalls|firewall\nActive Directory\nVMware\nWindows Server\nTechnical support|tech support\nHelp desk|helpdesk|service desk\nITIL\nTroubleshooting\n' +
    '=Oracle\nSAP\nERP\nCRM\nSalesforce\nHubSpot\n=Odoo\nZendesk\nFreshdesk\nIntercom\n=Dynamics 365|Microsoft Dynamics\n=Navision\nQuickBooks|Quick Books\n=Sage\nCustomer support|customer service\nCustomer success\nBusiness development\nLead generation\nAccount management\nCold calling\nNegotiation\n' +
    'Digital marketing\nSEO|search engine optimisation|search engine optimization\nSEM\nGoogle Ads|AdWords\nMeta Ads|Facebook Ads\nGoogle Analytics|GA4\nContent marketing\nCopywriting|copy writing\nSocial media\nEmail marketing\nCommunity management\n' +
    'Financial modelling|financial modeling\nBudgeting\nForecasting\nReconciliation|reconciliations\nIFRS\nCPA|CPA(K)\nACCA\nAuditing|audit\nTax\nPayroll\nProcurement\nSupply chain\nLogistics\nRisk management\nCompliance\nKYC\nAML|anti-money laundering\nData protection|GDPR|Data Protection Act\n' +
    'Research\nReport writing|reporting\nPresentation skills|presentations\nCommunication skills|communication\nProblem solving|problem-solving\nTeamwork|collaboration|team player\nLeadership\nMentoring|mentorship\nTime management\nAttention to detail|detail-oriented\nEnglish\nSwahili|Kiswahili\nFrench\nArabic\nPortuguese\n' +
    'Computer Science\nBachelor\'s degree|Bachelor|BSc|Bachelors|Bachelor’s degree\nMaster\'s degree|MSc|MBA|Masters degree|Master’s degree\nDiploma').split('\n').map(function (l) {
      var w = l.split('|'), strict = {};
      w = w.map(function (x) { if (x[0] === '=') { x = x.slice(1); strict[x] = 1; } return x; });
      return { name: w[0], words: w, strict: strict };
    });

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'); }
  var B = '(^|[^A-Za-z0-9+#.])', E = '(?![A-Za-z0-9+#])';
  function find(text, word, strict) {
    // "Excel in a busy team" is not the spreadsheet
    var tail = strict ? '(?!\\s+(?:in|at|to|under)\\b)' : '';
    var m = new RegExp(B + '(' + esc(word) + ')' + E + tail, strict ? 'm' : 'im').exec(text);
    return m ? m[2] : null;
  }
  // one-letter and everyday-word languages, only where they stand in a list of tools
  function listed(text, w) {
    return new RegExp('(?:[,/(;•]|\\b(?:in|and|or|with|using|like))\\s*' + w + '(?=\\s*(?:[,/);.]|$|\\n|\\b(?:and|or|programming)\\b))', 'm').test(text) ||
      new RegExp('(?:^|[^\\w&-])' + w + '(?:\\s*[,/]|\\s*$)', 'm').test(text);
  }

  // for these any wording will do; for tools and languages the advert's own spelling matters
  var LOOSE = ["Bachelor's degree", "Master's degree", 'Communication skills', 'Teamwork', 'Problem solving', 'Attention to detail', 'Report writing',
    'Presentation skills', 'Mentoring', 'AI', 'Auditing', 'Swahili'];
  function same(a, b) { return a.toLowerCase().replace(/s$/, '') === b.toLowerCase().replace(/s$/, ''); }

  function terms(advert, cv) {
    var out = [], taken = advert;
    SKILLS.forEach(function (s) {
      var said = null;
      s.words.some(function (w) { said = find(taken, w, s.strict[w]); return said; });
      if (s.name === 'Golang' && !said && listed(advert, 'Go')) said = 'Go';
      if (!said) return;
      // "React Native" must not also count as "React", nor "SQL Server" as "SQL"
      s.words.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (w) {
        if (/[ .+#/&-]/.test(w)) taken = taken.replace(new RegExp(B + esc(w) + E, s.strict[w] ? 'g' : 'gi'), '$1 ');
      });
      var exact = find(cv, said, false), other = null;
      if (!exact) s.words.some(function (w) { other = find(cv, w, false); return other; });
      if (!exact && !other && s.name === 'Golang' && listed(cv, 'Go')) other = 'Go';
      out.push({ name: said, have: !!(exact || other), wrote: !exact && other && LOOSE.indexOf(s.name) < 0 && !same(other, said) ? other : '' });
    });
    if (listed(advert, 'R')) out.push({ name: 'R', have: listed(cv, 'R'), wrote: '' });
    return out;
  }

  var COMMON = ('about above across after again along already also although among another around based because become been before being below best between both bring build building business candidate candidates career change client clients closely company country create culture current customer customers daily day days degree deliver description develop development different directly during each effective ensure ensuring environment equal every excellent experience experienced field first following from good great growing growth have help high highly ideal include including industry information into join just know knowledge large lead least level like looking maintain make manage management many more most must need needs never open operations opportunity other over part people perform plus position practices preferred process processes product products professional project projects proven provide qualifications quality related relevant remote required requirements responsibilities responsible role roles salary service services should similar skills some solutions strong such support system systems take team teams technical technologies technology that their them then there these they this those through time tools understanding until using very want well what when where which while will with within work working would write years your yourself apply application applicants applications office nairobi kenya africa location full-time part-time contract permanent').split(' ');

  function repeated(advert, cv, found) {
    var count = {}, known = found.map(function (t) { return t.name.toLowerCase(); }).join(' ');
    (advert.match(/\b[a-z][a-z-]{4,}\b/g) || []).forEach(function (w) { count[w] = (count[w] || 0) + 1; });
    return Object.keys(count).filter(function (w) {
      return count[w] >= 3 && COMMON.indexOf(w) < 0 && known.indexOf(w) < 0 && !find(cv, w, false) &&
        !find(cv, w.replace(/(?:s|ing|ed)$/, ''), false);
    }).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 6);
  }

  var HEAD = {
    Experience: /^(?:work |professional |relevant |employment |career )?(?:experience|history|employment)(?: history)?$/i,
    Education: /^(?:education|academic (?:background|qualifications)|education (?:and|&) (?:training|certifications?))$/i,
    Skills: /^(?:(?:technical |key |core |professional )?(?:skills|competencies)|skills (?:and|&) (?:tools|technologies))$/i
  };
  var DATE = {
    'MM/YYYY': /\b(?:0?[1-9]|1[0-2])\/(?:19|20)\d\d\b/g,
    'Month YYYY': /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?,? (?:19|20)\d\d\b/gi,
    'DD/MM/YYYY': /\b\d{1,2}[\/.]\d{1,2}[\/.](?:19|20)\d\d\b/g
  };
  var DATED = /(?:19|20)\d\d|present|current|to date/i;

  function layout(cv) {
    var lines = cv.split(/\r?\n/).map(function (l) { return l.replace(/\s+$/, ''); }).filter(function (l) { return l.trim(); });
    var words = (cv.match(/[A-Za-z0-9][^\s]*/g) || []).length, out = [];
    function add(state, title, say) { out.push({ state: state, title: title, say: say }); }

    if (words < 80) add('fix', 'Very little text came through', 'We can read ' + words + ' words. If your CV is longer than that, it is probably a scan or a picture, and hiring software sees the same thing. Export it again from Word or Google Docs.');
    else if (words < 180) add('look', words + ' words', 'That is short for a CV. Check that nothing was left behind when you copied it, then add detail to your latest role or project.');
    else if (words > 1100) add('look', words + ' words', 'That is long: about three pages or more. Cut older and unrelated work first.');
    else add('ok', words + ' words', 'A normal length for one or two pages.');

    var mail = /[\w.+-]+@[\w-]+\.[\w.-]+/.test(cv), phone = /(?:\+?\d[\s().-]*){9,14}/.test(cv.replace(/\b(?:19|20)\d\d\s*[-–]\s*(?:19|20)\d\d\b/g, ''));
    if (mail && phone) add('ok', 'Email and phone are readable', 'Keep them as plain text in the body, not in the page header or beside icons.');
    else add('fix', (mail ? 'No phone number' : phone ? 'No email address' : 'No email address or phone number') + ' in the text', 'If you can see it on the page but it is missing here, it sits in a header, a text box or an image. Type it as plain text under your name.');

    var bare = lines.map(function (l) { return l.trim().replace(/[:.\s]+$/, ''); });
    var gone = Object.keys(HEAD).filter(function (h) { return !bare.some(function (l) { return HEAD[h].test(l); }); });
    if (!gone.length) add('ok', 'The three headings software looks for are there', 'Experience, Education and Skills.');
    else add('fix', 'No “' + gone.join('” or “') + '” heading found', 'Use the plain words, each on its own line. If you use another name, such as “My journey”, that section may not be filed.');

    var odd = cv.match(/[\uE000-\uF8FF\uFFFD★☆●○◉◯■□▪▫✆☎✉]/g) || [], solid = odd.filter(function (c) { return !/[●○■□▪▫]/.test(c); });
    var bars = lines.filter(function (l) { return /[●○★☆■□]{3,}/.test(l.replace(/\s/g, '')); }).length;
    if (bars) add('fix', 'Skill bars or star ratings', 'Software cannot read a rating. Replace each one with the skill’s name, and show the level in a bullet about what you built.');
    else if (solid.length) add('fix', 'Icons in the text', 'We found ' + solid.length + ' icon' + (solid.length > 1 ? 's' : '') + ' that came through as symbols. Replace each with a word, such as “Phone”.');
    else add('ok', 'No icons or skill bars', 'Nothing came through as a strange symbol.');

    var side = lines.filter(function (l) {
      var p = l.trim().split(/\t+| {4,}/);
      return p.length > 1 && !DATED.test(l) && p[0].length > 2 && p[p.length - 1].length > 2 && !/^[-•*]$/.test(p[0].trim());
    }).length, spaced = lines.filter(function (l) { return /^(?:[A-Z] ){4,}[A-Z]\b/.test(l.trim()); }).length;
    if (side >= 3) add('fix', 'This looks like two columns or a table', side + ' lines have two separate pieces of text side by side. Many systems read straight across and mix them together. Move everything into one column.');
    else if (spaced) add('fix', 'Headings with spaced-out letters', 'A heading typed as “S K I L L S” is not read as a word. Type it normally.');
    else add('ok', 'Reads as one column', 'No sign of columns or a table. Read the pasted text once from top to bottom to be sure the order is right.');

    var used = Object.keys(DATE).filter(function (k) { return (cv.match(DATE[k]) || []).length; });
    if (!used.length) add(/\b(?:19|20)\d\d\b/.test(cv) ? 'look' : 'fix', /\b(?:19|20)\d\d\b/.test(cv) ? 'Dates have years but no months' : 'No dates found', 'Software works out your years of experience from dates. Use one style for all of them, such as 03/2024 – Present.');
    else if (used.length > 1) add('look', 'Dates are written in different ways', 'You use ' + used.join(' and ') + '. Pick one, such as 03/2024 – Present.');
    else add('ok', 'Dates use one style', used[0] + ' throughout.');

    var dots = lines.filter(function (l) { return /^\s*[-•*▪●–]\s*\S/.test(l); }), nums = dots.filter(function (l) { return /\d/.test(l); }).length;
    if (dots.length < 3) add('look', 'Few or no bullet points', 'Put what you did in short bullets under each role or project, starting with the action.');
    else if (nums < dots.length / 3) add('look', nums + ' of ' + dots.length + ' bullets have a number', 'Add real ones where you have them: users, shillings, hours, records, team size. Never invent one.');
    else add('ok', nums + ' of ' + dots.length + ' bullets have a number', 'Good. Be ready to explain each one in an interview.');
    return out;
  }

  function check(cv, advert) {
    cv = String(cv || '').replace(/\u00a0/g, ' '); advert = String(advert || '').replace(/\u00a0/g, ' ');
    var t = advert.trim() ? terms(advert, cv) : [];
    return { layout: layout(cv), terms: t, repeated: advert.trim() ? repeated(advert, cv, t) : [] };
  }

  /* ---- the page ---- */
  function page() {
    var form = document.getElementById('cvForm'); if (!form) return;
    var cv = document.getElementById('cvText'), ad = document.getElementById('adText'), out = document.getElementById('cvResult'), msg = document.getElementById('cvMsg');
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
    function chips(list, cls) { var u = el('ul', 'cvc-chips ' + cls); list.forEach(function (x) { u.appendChild(el('li', '', x)); }); return u; }
    function part(title, say) { var s = el('div', 'cvc-part'); s.appendChild(el('h3', '', title)); if (say) s.appendChild(el('p', '', say)); return s; }

    function show(r) {
      out.textContent = '';
      var fix = r.layout.filter(function (x) { return x.state === 'fix'; }).length, look = r.layout.filter(function (x) { return x.state === 'look'; }).length;
      var miss = r.terms.filter(function (t) { return !t.have; }), have = r.terms.filter(function (t) { return t.have && !t.wrote; }), swap = r.terms.filter(function (t) { return t.wrote; });
      var h = el('h2', '', fix ? fix + (fix > 1 ? ' things' : ' thing') + ' to fix before you apply' : look ? 'Readable, with ' + look + (look > 1 ? ' things' : ' thing') + ' to improve' : 'Your CV reads cleanly');
      h.tabIndex = -1; out.appendChild(h);
      if (r.terms.length) out.appendChild(el('p', 'cvc-sum', 'Your CV has ' + (r.terms.length - miss.length) + ' of the ' + r.terms.length + ' skills and qualifications we found in the advert.'));
      else if (ad.value.trim()) out.appendChild(el('p', 'cvc-sum', 'We found no skills we recognise in that advert. Paste the full text, requirements included, or compare it by eye.'));
      else out.appendChild(el('p', 'cvc-sum', 'Paste a job advert as well to see which of its words your CV is missing.'));

      var f = part('Can the software read it?'), ul = el('ul', 'cvc-list'), word = { fix: 'Fix', look: 'Improve', ok: 'Fine' };
      function row(state, title, say) {
        var li = el('li', state), body = el('div'); li.appendChild(el('span', 'cvc-tag', word[state]));
        body.appendChild(el('b', '', title)); body.appendChild(el('p', '', say)); li.appendChild(body); ul.appendChild(li);
      }
      ['fix', 'look'].forEach(function (s) { r.layout.forEach(function (x) { if (x.state === s) row(s, x.title, x.say); }); });
      var fine = r.layout.filter(function (x) { return x.state === 'ok'; });
      if (fine.length) row('ok', fine.length + ' of ' + r.layout.length + ' checks passed', fine.map(function (x) { return x.title; }).join('. ') + '.');
      f.appendChild(ul); out.appendChild(f);

      if (miss.length) { var a = part('In the advert, not in your CV', 'Add the ones that are true for you, spelled exactly like this: once under Skills and once in the bullet where you used it. Leave out the rest.'); a.appendChild(chips(miss.map(function (t) { return t.name; }), 'miss')); out.appendChild(a); }
      if (swap.length) { var b = part('Spelled differently', 'Use the advert’s spelling, because a recruiter searches for that.'); b.appendChild(chips(swap.map(function (t) { return 'You: ' + t.wrote + '. Advert: ' + t.name; }), 'swap')); out.appendChild(b); }
      if (have.length) { var c = part('Already in your CV'); c.appendChild(chips(have.map(function (t) { return t.name; }), 'have')); out.appendChild(c); }
      if (r.repeated.length) { var d = part('Words this advert keeps repeating', 'Not skills as such, but worth using where they fit.'); d.appendChild(chips(r.repeated, 'swap')); out.appendChild(d); }

      out.hidden = false; document.getElementById('cvNext').hidden = false;
      h.focus({ preventScroll: true });
      out.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cv.value.trim().length < 40) { msg.textContent = 'Paste the text of your CV first.'; cv.focus(); return; }
      msg.textContent = ''; show(check(cv.value, ad.value));
    });
    document.getElementById('cvExample').addEventListener('click', function () {
      cv.value = document.getElementById('exampleCv').textContent.trim(); ad.value = document.getElementById('exampleAd').textContent.trim();
      msg.textContent = 'This is a made-up CV and advert.'; show(check(cv.value, ad.value));
    });
    document.getElementById('cvClear').addEventListener('click', function () {
      cv.value = ad.value = ''; msg.textContent = ''; out.hidden = true; document.getElementById('cvNext').hidden = true; cv.focus();
    });
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', page); else page(); }
  return { check: check };
});
