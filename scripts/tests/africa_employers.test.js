#!/usr/bin/env node
/*
 * Checks the employers added on 26 December 2026 for the African countries the board had
 * nothing in, and the readers they need, against copies of their markup. No network.
 *
 *   node scripts/tests/africa_employers.test.js
 */
'use strict';
var assert = require('assert');
var F = require('../../assets/js/jobs-feeds.js');
var P = require('../../assets/js/places.js');

function reply(b) { return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return ''; } }, json: function () { return Promise.resolve(typeof b === 'string' ? JSON.parse(b) : b); }, text: function () { return Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b)); } }); }
var no = { ok: false, status: 404, headers: { get: function () { return ''; } } };
var answer = function () { return no; }, asked = [];
global.fetch = function (url, o) { var body = o && o.body ? JSON.parse(o.body) : null; asked.push({ url: url, body: body }); var a = answer(url, body); return a === no ? Promise.resolve(no) : reply(a); };
var realTimeout = global.setTimeout;       // the pauses between requests are not what is tested here
global.setTimeout = function (f, ms) { return ms >= 12000 ? realTimeout(function () {}, 0) : realTimeout(f, 0); };
function co(name) { var c = F.COMPANIES.find(function (x) { return x.name === name; }); assert.ok(c, name + ' is listed'); return c; }
function titles(j) { return j.map(function (x) { return x.title; }); }
function day(n) { return new Date(Date.now() + n * 864e5); }
function iso(n) { return day(n).toISOString().slice(0, 10); }
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function two(n) { return ('0' + n).slice(-2); }
var pass = 0, fail = 0;
async function t(name, fn) {
  asked = [];
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 6).join('\n       ')); fail++; }
}
(async function () {
  await t('employer names are unique (the feed check is kept by name)', function () {
    var n = F.COMPANIES.map(function (c) { return c.name; });
    assert.deepStrictEqual(n.filter(function (x, i) { return n.indexOf(x) !== i; }), []);
  });
  await t('aid agencies: computing and data titles only', function () {
    ['IT Operations Associate, SC6', 'Information Management Officer', 'Data Assistant', 'ICT Intern', 'Cloud Solutions Developer', 'Machine Learning Engineer (Ethiopia)',
      'Digital Systems and Data Analytics Specialist', 'Technicien informatique', 'Assistant TIC', 'Gestionnaire de base de données', 'Técnico Sénior de Telecomunicações', 'Programador'].forEach(function (x) { assert.ok(F.isFieldTech(x), x); });
    ['Civil Engineer', 'Regional Security Advisor', 'Early Childhood Development Specialist', 'Programme Policy Officer', 'Public Information Officer', 'Business Developer', 'Digital Sales Manager',
      'Design, Monitoring and Evaluation Officer', 'Let it grow: Farm Adviser', 'Clinical Laboratory Technologist', 'Child Protection Analyst'].forEach(function (x) { assert.ok(!F.isFieldTech(x), x); });
  });
  await t('French and Portuguese tech titles count for every employer', function () {
    ['Développeur Fullstack PHP/Symfony', 'Ingénieur Réseaux & Sécurité', 'Consultant Cybersécurité', 'Responsable informatique', 'Analista de dados', 'Técnico de Informática'].forEach(function (x) { assert.ok(F.isTechRole(x), x); });
    ['Contrôleur Interne Sénior', 'Responsable réseau d’agences', 'Motorista Profissional', 'Contabilista Sénior'].forEach(function (x) { assert.ok(!F.isTechRole(x), x); });
  });
  await t('Workday: asks for the African offices only, reads every page, and counts a role in each of its countries', async function () {
    var rows = []; for (var i = 0; i < 45; i++) rows.push({ title: i === 44 ? 'ICT Officer' : i === 3 ? 'Data Assistant' : 'Nurse ' + i, externalPath: '/job/x/' + i, locationsText: 'Juba, South Sudan' });
    answer = function (url, b) {
      if (/\/jobs$/.test(url)) {
        if (!Object.keys(b.appliedFacets).length) return { total: 300, jobPostings: [{ title: 'Software Engineer', externalPath: '/job/ny/1' }],
          facets: [{ facetParameter: 'timeType', values: [{ descriptor: 'Full time', id: 't1' }] },
            { facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locationCountry', values: [{ descriptor: 'South Sudan', id: 'ss' }, { descriptor: 'United States', id: 'us' }, { descriptor: 'Zimbabwe', id: 'zw' }] }, { facetParameter: 'locations', values: [{ descriptor: 'Harare', id: 'h' }] }] }] };
        // Workday counts on the first page only
        return { total: b.offset ? 0 : 45, jobPostings: rows.slice(b.offset, b.offset + 20) };
      }
      return { jobPostingInfo: /44$/.test(url) ? { title: 'ICT Officer', jobReqId: 'R44', location: 'Pasig City, Philippines', country: { descriptor: 'Philippines' }, additionalLocations: ['Harare, Zimbabwe', 'Lusaka, Zambia'], startDate: iso(-5) }
        : { title: 'Data Assistant', jobReqId: 'R3', location: 'Bentiu, South Sudan', country: { descriptor: 'South Sudan' }, startDate: iso(-3) } };
    };
    var j = await F._loadOne(co('World Food Programme'));
    assert.deepStrictEqual(asked.filter(function (a) { return a.body; }).map(function (a) { return JSON.stringify(a.body.appliedFacets) + a.body.offset; }),
      ['{}0', '{"locationCountry":["ss","zw"]}0', '{"locationCountry":["ss","zw"]}20', '{"locationCountry":["ss","zw"]}40']);
    assert.deepStrictEqual(titles(j).sort(), ['Data Assistant', 'ICT Officer']);
    var ict = j.find(function (x) { return x.title === 'ICT Officer'; });
    assert.deepStrictEqual(P.of(ict.where).sort(), ['ZM', 'ZW']);
    assert.ok(/^Harare, Zimbabwe/.test(ict.location), ict.location);
  });
  await t('Workday: an African employer’s whole list is read, past the second page', async function () {
    answer = function (url, b) { return /\/jobs$/.test(url) ? { total: b.offset ? 0 : 70, jobPostings: Array.from({ length: Math.min(20, 70 - b.offset) }, function (_, i) { return { title: 'Teller', externalPath: '/job/' + (b.offset + i) }; }) } : no; };
    await F._loadOne(co('Absa'));
    assert.deepStrictEqual(asked.map(function (a) { return a.body.offset; }), [0, 20, 40, 60]);
  });
  await t('Workday: town filter where there is no country filter; none in Africa means no openings', function () {
    assert.deepStrictEqual(F._africanFacet([{ facetParameter: 'locations', values: [{ descriptor: 'Bentiu, South Sudan', id: 'a' }, { descriptor: 'London, UK', id: 'b' }] }]), { locations: ['a'] });
    assert.deepStrictEqual(F._africanFacet([{ facetParameter: 'Country', values: [{ descriptor: 'Nepal', id: 'n' }] }]), {});
    assert.strictEqual(F._africanFacet([{ facetParameter: 'timeType', values: [{ descriptor: 'Full time', id: 't' }] }]), null);
  });
  await t('Oracle: reads past the first 100 roles, keeps the African ones', async function () {
    answer = function (url) {
      var from = +((/offset=(\d+)/.exec(url) || [])[1] || 0);
      return { items: [{ TotalJobsCount: 130, requisitionList: Array.from({ length: from ? 30 : 100 }, function (_, i) {
        var n = from + i; return { Id: String(n), Title: n === 120 ? 'ICT Officer (P)' : n === 5 ? 'Information Management System Consultant' : 'Driver', PrimaryLocation: n === 120 ? 'Yaounde, Cameroon' : 'Geneva, Switzerland', PostedDate: iso(-4) }; }) }] };
    };
    var j = await F._loadOne(co('IOM'));
    assert.strictEqual(asked.length, 2);
    assert.deepStrictEqual(titles(j), ['ICT Officer (P)']);
  });
  await t('Orange: African countries from the site’s own list, repeats of one advert shown once', async function () {
    answer = function (url, b) {
      var jobs = [{ title: 'OCD SOC - L2 Network Security Engineer', city: 'CAIRO', country: 'EGYPT', jobSeqNo: 'A1', jobId: '1', dateCreated: iso(-9) + 'T01:00:00.000+0000' },
        { title: 'OCD SOC - L2 Network Security Engineer', city: 'CAIRO', country: 'EGYPT', jobSeqNo: 'A2', jobId: '2' },
        { title: 'Architecte sécurité F/H', city: 'ABIDJAN', country: "CÔTE D'IVOIRE", jobSeqNo: 'A3', jobId: '3' }, { title: 'Chef de Département Core Offers F/H', city: 'ANTANANARIVO', country: 'MADAGASCAR', jobSeqNo: 'A4', jobId: '4' }];
      return { refineSearch: { totalHits: 800, data: { jobs: b.selected_fields.country ? jobs : [], aggregations: [{ field: 'country', value: { FRANCE: 381, EGYPT: 76, "CÔTE D'IVOIRE": 6 } }] } } };
    };
    var j = await F._loadOne(co('Orange'));
    assert.deepStrictEqual(asked[1].body.selected_fields.country, ['EGYPT', "CÔTE D'IVOIRE"]);
    assert.deepStrictEqual(titles(j).sort(), ['Architecte sécurité', 'OCD SOC - L2 Network Security Engineer']);
    assert.strictEqual(j[0].url, 'https://orange.jobs/fr/fr/job/A1/');
    assert.deepStrictEqual(j.map(function (x) { return P.of(x.location)[0]; }).sort(), ['CI', 'EG']);
  });
  await t('African Union and ICRC: titles and towns from the sitemap, French copies left out', async function () {
    answer = function (url) {
      var u = function (h, s) { return '<url><loc>https://' + h + '/job/' + s + '/</loc><lastmod>' + iso(-6) + '</lastmod></url>'; };
      return /au\.int/.test(url) ? '<urlset>' + u('jobs.au.int', 'Addis-Ababa-Senior-ICT-Officer%2C-Systems/1377817357') + u('jobs.au.int', "Addis-Ababa-Chargé-de-l&apos;informatique/1377817358") + u('jobs.au.int', 'Accra-Finance-Officer/1380226357') + '</urlset>'
        : '<urlset>' + u('careers.icrc.org', 'Malakal-%28MAL%29-Data-Assistant-34528/1466215133') + u('careers.icrc.org', 'Geneva-%28GVA%29-Senior-Data-Engineer-33800/1454598533') + '</urlset>';
    };
    var a = await F._loadOne(co('African Union'));
    assert.deepStrictEqual(a.map(function (x) { return x.title + ' @ ' + x.location; }), ['Senior ICT Officer, Systems @ Addis Ababa']);
    var i = await F._loadOne(co('ICRC (Red Cross)'));
    assert.deepStrictEqual(i.map(function (x) { return x.title + ' @ ' + x.location; }), ['Data Assistant @ Malakal']);
    assert.strictEqual(i[0].url, 'https://careers.icrc.org/job/Malakal-%28MAL%29-Data-Assistant-34528/1466215133/');
  });
  await t('UNOPS and UNICEF: page after page, town and closing date', async function () {
    var d = day(9), closes = two(d.getUTCDate()) + '-' + MON[d.getUTCMonth()] + '-' + d.getUTCFullYear();
    var card = function (id, title, town) { return '<h3 class="article__header__text__title"><a class="link" href="https://careers.unops.org/careersmarketplace/JobDetail/' + title.replace(/ /g, '-') + '/' + id + '"> ' + title + ' </a></h3><div class="article__header__text__subtitle"><span class="list-item-Duty Station">' + town + '</span><span class="separator">&nbsp;</span><span class="list-item-Seniority Level">Entry Level</span><span>' + closes + '</span></div>'; };
    answer = function (url) { return /jobOffset=0$/.test(url) ? card(1, 'ICT Intern', 'Maputo') + card(2, 'Data Engineer', 'Barcelona') : /jobOffset=6$/.test(url) ? card(3, 'Mechanic', 'Juba') : '<p>none</p>'; };
    var j = await F._loadOne(co('UNOPS'));
    assert.deepStrictEqual(j.map(function (x) { return x.title + ' @ ' + x.location + ' ' + x.deadline; }), ['ICT Intern @ Maputo ' + iso(9)]);
    assert.strictEqual(asked.length, 3);
    var uni = function (slug, title, place) { return '<h2><a id="link_job_title_2" href="https://jobs.unicef.org/jobs/' + slug + '">' + title + '</a></h2><span id="location_icon_text_ab1">\n ' + place + '\n </span><span>Closing at: ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ' - 23:55 CAT</span><a aria-label="Read more: ' + title + '" href="https://jobs.unicef.org/jobs/' + slug + '">Read more</a>'; };
    asked = [];
    answer = function (url) { return /page=1$/.test(url) ? uni('ict-officer-harare-1', 'ICT Officer, Harare', 'Zimbabwe') + uni('digital-impact-specialist-hanoi', 'Digital Impact Specialist', 'Viet Nam') : '<p></p>'; };
    j = await F._loadOne(co('UNICEF'));
    assert.deepStrictEqual(j.map(function (x) { return x.title + ' @ ' + x.location + ' ' + x.deadline; }), ['ICT Officer, Harare @ Zimbabwe ' + iso(9)]);
    assert.ok(/&page=1$/.test(asked[0].url));
  });
  await t('Zimbabwe’s Public Service Commission: openings for government employees only are left out', async function () {
    var d = day(9), closes = MON[d.getUTCMonth()] + ' ' + two(d.getUTCDate());
    var card = function (id, title, badge) { return '<div class="group"><div>Full-time</div><div> Ref: A/' + id + ' </div>' + (badge ? '<div>Government Employees Only</div>' : '') + '<h3><a href="https://erecruitment.psc.gov.zw/jobs/' + id + '" class="x"><span class="absolute"></span> ' + title + ' </a></h3><p>Public Service Commission (PSC)</p><div> Closes ' + closes + ' </div></div>'; };
    answer = function () { return card(283, 'Manager, Business And Systems Analysis') + card(284, 'ICT Technician', true) + card(285, 'Software Developer'); };
    var j = await F._loadOne(co('Public Service Commission of Zimbabwe'));
    assert.deepStrictEqual(titles(j), ['Manager, Business And Systems Analysis', 'Software Developer']);
    assert.strictEqual(j[0].location, 'Harare, Zimbabwe');
    assert.strictEqual(j[0].deadline, iso(9));
  });
  await t('Unicaf: one role counted in each country its card names, not in all of Africa', async function () {
    var d = day(20), closes = two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
    answer = function () { return '<h5 class="card-title mb-0">Senior Software Engineer</h5> <small>Full-Time</small><p><i class="fas fa-map-marker-alt me-1"></i>Africa (Malawi, Zambia,Nigeria, Zimbabwe) </p><p>Expiration Date: ' + closes + '</p><a href="/115690/senior-software-engineer" class="btn">View & Apply</a>'; };
    var j = await F._loadOne(co('Unicaf University'));
    assert.strictEqual(j.length, 1);
    assert.strictEqual(j[0].location, 'Malawi, Zambia, Nigeria, Zimbabwe');
    assert.deepStrictEqual(P.of(j[0].location).sort(), ['MW', 'NG', 'ZM', 'ZW']);
    assert.strictEqual(j[0].deadline, closes.split('/').reverse().join('-'));
  });
  await t('Zoho boards that never take adverts down: old ones are left out', async function () {
    var row = function (id, title, opened) { return { id: id, Posting_Title: title, City: 'Kanifing', Country: 'Gambia', Date_Opened: opened, Publish: true }; };
    answer = function () { return '<input type="hidden" value="' + JSON.stringify([row('1', 'Junior Software Developer', iso(-50)), row('2', 'IT/Media Associate', iso(-160))]).replace(/"/g, '&quot;') + '" id="jobs">'; };
    assert.deepStrictEqual(titles(await F._loadOne(co('Jobberman placements'))), ['Junior Software Developer']);
  });
  await t('a long list takes turns between countries, order kept', function () {
    var l = []; for (var i = 0; i < 30; i++) l.push({ c: 'ZA', n: i }); l.push({ c: 'NA', n: 30 }, { c: 'BW', n: 31 });
    var s = F._share(l, 10, function (x) { return x.c; });
    assert.strictEqual(s.length, 10);
    assert.deepStrictEqual(s.map(function (x) { return x.n; }), [0, 1, 2, 3, 4, 5, 6, 7, 30, 31]);
  });
  await t('a role open in several towns names Nairobi even when it is the last of them', async function () {
    answer = function () { return [{ id: '1', text: 'Data Engineer', hostedUrl: 'https://jobs.lever.co/wr/1', categories: { location: 'Geneva', allLocations: ['Geneva', 'Goma, DR Congo', 'Amman', 'Nairobi, Kenya'] } }]; };
    var j = await F._loadOne({ name: 'X', ats: 'lever', slug: 'x' });
    assert.strictEqual(j[0].location, 'Geneva · also Nairobi, Kenya');
  });
  await t('a summary never starts with the address of a banner picture (M-KOPA)', async function () {
    answer = function () { return { jobs: [{ id: '1', title: 'Senior Backend Engineer', location: 'Nairobi', jobUrl: 'https://jobs.ashbyhq.com/m-kopa/1', descriptionPlain: '[https://app.ashbyhq.com/api/images/user-content/1d98/B25.png] Join our expanding team.' }] }; };
    assert.strictEqual((await F._loadOne(co('M-KOPA')))[0].excerpt, 'Join our expanding team.');
    assert.ok(!F.isTechRole('Senior Associate, Bancassurance Business Developme'), 'a cut-off sales title');
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
