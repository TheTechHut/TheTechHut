/* The free CV checker: node scripts/tests/cv_check.test.js */
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { check } = require('../../assets/js/cv-check.js');
const root = path.join(__dirname, '..', '..');

const skeleton = fs.readFileSync(path.join(root, 'cv-pack/index.html'), 'utf8').match(/id="skel">([\s\S]*?)<\/pre>/)[1]
  .replace(/&amp;/g, '&').replace('+254 7XX XXX XXX', '+254 712 345 678');
const names = (r) => r.terms.map((t) => t.name);
const missing = (r) => r.terms.filter((t) => !t.have).map((t) => t.name);
const states = (r) => r.layout.map((x) => x.state);

// our own free template must pass our own checker, for layout
let r = check(skeleton, '');
assert.deepStrictEqual(states(r).filter((s) => s === 'fix'), [], JSON.stringify(r.layout.filter((x) => x.state === 'fix')));
assert.deepStrictEqual(r.terms, []);

// keywords: missing, spelled differently, already there
r = check(skeleton, 'We need Node.js, PostgreSQL, Kubernetes and Terraform. Experience with React Native, C# and CI/CD. Go, Rust or Python.');
assert.deepStrictEqual(missing(r).sort(), ['C#', 'CI/CD', 'Go', 'Kubernetes', 'React Native', 'Rust', 'Terraform'].sort());
assert(!names(r).includes('React'), 'React Native is not also React');
r = check('Skills\nNodeJS, Postgres, React.js', 'Must know Node.js, PostgreSQL and React');
assert.deepStrictEqual(r.terms.map((t) => t.wrote).filter(Boolean).sort(), ['NodeJS', 'Postgres'], 'React.js already contains the word React');

r = check('BSc in IT. APIs. Built a REST API', "Bachelor's degree. REST APIs. Kiswahili");
assert.deepStrictEqual(r.terms.map((x) => [x.have, x.wrote]), [[true, ''], [false, ''], [true, '']], JSON.stringify(r.terms));

// everyday words are not skills
r = check(skeleton, 'You excel in a busy team, react to change, express ideas and go the extra mile. Excel in a fast team. R&D is a plus. The rest of the team is swift.');
assert.deepStrictEqual(names(r), []);
r = check(skeleton, 'Strong Excel, R and SQL. JavaScript required.');
assert.deepStrictEqual(names(r).sort(), ['Excel', 'JavaScript', 'R', 'SQL']);
assert(!names(check('', 'Experience in JavaScript')).includes('Java'));
assert.deepStrictEqual(names(check('', 'SQL Server administration')), ['SQL Server']);

// layout problems
const bad = 'Jane Doe\nWHO I AM              WHAT I DO\nDesigner              Figma skills\nNairobi               Sketching\nLoves tea             Branding\nJavaScript ★★★★☆\n';
const t = check(bad, '').layout.filter((x) => x.state === 'fix').map((x) => x.title).join('|');
for (const want of [/little text/, /email address or phone/, /heading found/, /Skill bars/, /two columns/, /No dates/]) assert(want.test(t), want + ' in ' + t);
r = check(skeleton.replace('01/2022 - 02/2024', 'Jan 2022 - Feb 2024'), '');
assert(r.layout.some((x) => /different ways/.test(x.title)));
assert(check('2019 - 2021 2021 - 2023 worked', '').layout.some((x) => /phone/.test(x.title)), 'year ranges are not a phone number');

// words the advert repeats, but not the filler
r = check(skeleton, 'You will own onboarding. Our onboarding team improves onboarding for the company, the company and the company.');
assert.deepStrictEqual(r.repeated, ['onboarding']);

// the promise on the page: nothing leaves the browser
const js = fs.readFileSync(path.join(root, 'assets/js/cv-check.js'), 'utf8');
assert(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|innerHTML|document\.cookie/.test(js));
const page = fs.readFileSync(path.join(root, 'cv-checker/index.html'), 'utf8');
for (const src of page.match(/<script[^>]*src="[^"]*"/g)) assert(/src="\/assets\/js\//.test(src), 'outside script on the checker page: ' + src);
assert(!/clarity|gtag|analytics/i.test(page), 'no session recorder or analytics on this page');
assert.strictEqual(JSON.parse(page.match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'][0]['@type'], 'WebApplication');
console.log('cv checker: all passed');
