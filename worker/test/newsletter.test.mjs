/**
 * CV Pack signup: double opt-in through Brevo. fetch() is stubbed, so no
 * network and no Brevo account are needed:  npm test
 */
import worker from '../src/index.js';
import { signToken, verifyToken } from '../src/newsletter.js';
import assert from 'node:assert';

const env = {
  BREVO_API_KEY: 'xkeysib-fake',
  BREVO_LIST_ID: '7',
  BREVO_SENDER_EMAIL: 'hello@thetechhut.co',
  SUBSCRIBE_SECRET: 'a-long-random-test-secret',
  // PAYSTACK_SECRET_KEY deliberately unset: signup must not need it
};

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); fail++; }
}
const realFetch = globalThis.fetch;
const restore = () => { globalThis.fetch = realFetch; };

const post = (path, body) => new Request('https://api.test' + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://thetechhut.co' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

/** records every Brevo call; `handler(path, body)` can override the answer */
function stubBrevo(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url).replace('https://api.brevo.com/v3', '');
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ path, body, headers: init && init.headers });
    const r = handler ? handler(path, body, calls.length) : null;
    if (r) return r;
    return new Response(path === '/contacts' ? JSON.stringify({ id: 1 }) : JSON.stringify({ messageId: '<x>' }), { status: path === '/contacts' ? 201 : 201 });
  };
  return calls;
}

const tokenFrom = (calls) => {
  const html = calls.find((c) => c.path === '/smtp/email').body.htmlContent;
  const m = html.match(/#t=([^"]+)"/);
  return m && m[1];
};

console.log('\nsubscribe');
await t('sends one confirmation email and adds nobody to the list yet', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'Jane@Example.com', name: 'Jane', role: 'backend' }), env);
  restore();
  assert.strictEqual(r.status, 200);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].path, '/smtp/email');
  assert.strictEqual(calls[0].body.to[0].email, 'jane@example.com');
  assert.strictEqual(calls[0].headers['api-key'], 'xkeysib-fake');
  assert.ok(calls[0].body.htmlContent.includes('https://thetechhut.co/cv-pack/welcome/#t='));
  assert.ok(!calls.some((c) => c.path === '/contacts'), 'no list add before confirmation');
});

await t('the confirmation link is in the #fragment, never a server-visible query string', async () => {
  const calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'a@b.co' }), env);
  restore();
  const html = calls[0].body.htmlContent;
  assert.ok(html.includes('/cv-pack/welcome/#t='));
  assert.ok(!html.includes('?t='));
});

await t('rejects a bad email without calling Brevo', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'not-an-email' }), env);
  restore();
  assert.strictEqual(r.status, 400);
  assert.strictEqual(calls.length, 0);
});

await t('honeypot: a filled hidden field looks like success but sends nothing', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'bot@example.com', website: 'http://spam' }), env);
  restore();
  assert.strictEqual(r.status, 200);
  assert.strictEqual(calls.length, 0);
});

await t('answers 503, not a crash, when Brevo is not configured yet', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'a@b.co' }), { ...env, BREVO_API_KEY: '' });
  restore();
  assert.strictEqual(r.status, 503);
  assert.strictEqual(calls.length, 0);
});

await t('does not need the Paystack secret to be set', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'a@b.co' }), env);
  restore();
  assert.notStrictEqual(r.status, 500);
});

await t('a Brevo failure is reported, so the page can say it did not go through', async () => {
  stubBrevo(() => new Response('{"message":"nope"}', { status: 401 }));
  const r = await worker.fetch(post('/subscribe', { email: 'a@b.co' }), env);
  restore();
  assert.strictEqual(r.status, 502);
});

await t('markup in the name cannot reach the email HTML', async () => {
  const calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'a@b.co', name: '<script>alert(1)</script>Jo' }), env);
  restore();
  assert.ok(!calls[0].body.htmlContent.includes('<script>'));
});

console.log('\nconfirm');
await t('a valid token adds the contact to the list, re-enables an unsubscribed one, and sends the welcome', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'jane@example.com', name: 'Jane', role: 'backend' }), env);
  const token = tokenFrom(calls);
  restore();

  calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 200);
  const add = calls.find((c) => c.path === '/contacts');
  assert.deepStrictEqual(add.body.listIds, [7]);
  assert.strictEqual(add.body.email, 'jane@example.com');
  assert.strictEqual(add.body.updateEnabled, true);
  assert.strictEqual(add.body.emailBlacklisted, false);
  assert.strictEqual(add.body.attributes.FIRSTNAME, 'Jane');
  assert.strictEqual(add.body.attributes.ROLE, 'backend');
  const welcome = calls.find((c) => c.path === '/smtp/email');
  assert.ok(welcome.body.htmlContent.includes('Six rules'));
  assert.ok(welcome.body.textContent.includes('One column. Always.'));
});

await t('a tampered token is refused', async () => {
  const token = await signToken({ e: 'a@b.co', n: '', r: '', s: 'cv-pack', x: Date.now() + 1e6 }, env.SUBSCRIBE_SECRET);
  const bad = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: bad }), env);
  restore();
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await r.json()).error, 'invalid');
  assert.strictEqual(calls.length, 0);
});

await t('a token signed with a different secret is refused', async () => {
  const token = await signToken({ e: 'a@b.co', n: '', r: '', s: 'cv-pack', x: Date.now() + 1e6 }, 'someone-elses-secret');
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 400);
  assert.strictEqual(calls.length, 0);
});

await t('an expired token is refused with a distinct reason', async () => {
  const token = await signToken({ e: 'a@b.co', n: '', r: '', s: 'cv-pack', x: Date.now() - 1000 }, env.SUBSCRIBE_SECRET);
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await r.json()).error, 'expired');
  assert.strictEqual(calls.length, 0);
});

await t('garbage and missing tokens are refused', async () => {
  const calls = stubBrevo();
  for (const t of ['', 'abc', '....', undefined, null, 12345]) {
    const r = await worker.fetch(post('/confirm', { t }), env);
    assert.strictEqual(r.status, 400, 'token ' + String(t));
  }
  restore();
  assert.strictEqual(calls.length, 0);
});

await t('if the custom attributes do not exist in Brevo, the contact is still added', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'jane@example.com', name: 'Jane', role: 'backend' }), env);
  const token = tokenFrom(calls);
  restore();

  let contactCalls = 0;
  calls = stubBrevo((path) => {
    if (path === '/contacts') {
      contactCalls++;
      if (contactCalls < 3) return new Response('{"code":"invalid_parameter","message":"Invalid attribute ROLE"}', { status: 400 });
    }
    return null;
  });
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 200);
  const adds = calls.filter((c) => c.path === '/contacts');
  assert.strictEqual(adds.length, 3);
  assert.ok(calls.some((c) => c.path === '/contacts/attributes/normal/COUNTRY'), 'tries to make them first');
  assert.deepStrictEqual(Object.keys(adds[2].body.attributes), ['FIRSTNAME']);
});

await t('the country they pick is saved, else the one they connect from, and only an African one', async () => {
  const saved = async (body, from) => {
    let calls = stubBrevo();
    const req = post('/subscribe', { email: 'jane@example.com', product: 'jobs', ...body });
    if (from) req.headers.set('CF-IPCountry', from);
    const e = { ...env, BREVO_LIST_ID_JOBS: '9' };
    await worker.fetch(req, e);
    const token = calls.find((c) => c.path === '/smtp/email').body.htmlContent.match(/#t=([^"]+)"/)[1];
    calls = stubBrevo(); await worker.fetch(post('/confirm', { t: token }), e); restore();
    const mail = calls.find((c) => c.path === '/smtp/email').body.textContent;
    return [calls.find((c) => c.path === '/contacts').body.attributes.COUNTRY, /those in (.+?) first/.exec(mail)?.[1]];
  };
  assert.deepStrictEqual(await saved({ country: 'NG' }, 'KE'), ['NG', 'Nigeria']);
  assert.deepStrictEqual(await saved({}, 'GH'), ['GH', 'Ghana']);
  assert.deepStrictEqual(await saved({ country: 'US' }, 'FR'), [undefined, undefined]);
});

await t('/where answers with the African country of the connection, or nothing', async () => {
  const at = async (c) => (await (await worker.fetch(new Request('https://api.test/where', { headers: { Origin: 'https://thetechhut.co', 'CF-IPCountry': c } }), {})).json()).country;
  assert.deepStrictEqual([await at('RW'), await at('US'), await at('XX')], ['RW', '', '']);
});

await t('if saving to Brevo fails the page is told, and no welcome is sent', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'jane@example.com' }), env);
  const token = tokenFrom(calls);
  restore();
  calls = stubBrevo((path) => (path === '/contacts' ? new Response('{}', { status: 500 }) : null));
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 502);
  assert.ok(!calls.some((c) => c.path === '/smtp/email'));
});

await t('a failed welcome email does not undo a successful signup', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'jane@example.com' }), env);
  const token = tokenFrom(calls);
  restore();
  stubBrevo((path) => (path === '/smtp/email' ? new Response('{}', { status: 500 }) : null));
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 200);
});

console.log('\ntokens');
await t('verifyToken round-trips', async () => {
  const token = await signToken({ e: 'a@b.co', x: 2000 }, 's');
  const ok = await verifyToken(token, 's', 1000, (a, b) => a === b);
  assert.ok(ok.ok);
  assert.strictEqual(ok.payload.e, 'a@b.co');
});

await t('/health reports whether the signup is configured, without leaking values', async () => {
  const r1 = await worker.fetch(new Request('https://api.test/health'), env);
  const b1 = await r1.json();
  const r2 = await worker.fetch(new Request('https://api.test/health'), {});
  const b2 = await r2.json();
  assert.strictEqual(b1.newsletter, true);
  assert.strictEqual(b2.newsletter, false);
  assert.ok(!JSON.stringify(b1).includes('xkeysib'));
});

console.log('\nseveral products, one Worker');
const envBoth = { ...env, BREVO_LIST_ID_DAILY: '9' };

await t('daily: the confirmation link points at the Daily Savannah page and names the product', async () => {
  const calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'a@b.co', name: 'Ana', product: 'daily', role: 'ignored' }), envBoth);
  restore();
  assert.strictEqual(r.status, 200);
  const mail = calls[0].body;
  assert.ok(mail.htmlContent.includes('https://thetechhut.co/blog/daily/welcome/#t='));
  assert.ok(mail.subject.includes('Daily Savannah'));
  assert.deepStrictEqual(mail.tags, ['daily-confirm']);
  assert.ok(!mail.htmlContent.includes('CV checklist'));
});

await t('daily: confirming adds the contact to the DAILY list only, with its own welcome', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'a@b.co', name: 'Ana', product: 'daily' }), envBoth);
  const token = tokenFrom(calls);
  restore();
  calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), envBoth);
  restore();
  assert.strictEqual(r.status, 200);
  const add = calls.find((c) => c.path === '/contacts');
  assert.deepStrictEqual(add.body.listIds, [9]);
  assert.strictEqual(add.body.attributes.SOURCE, 'daily');
  assert.strictEqual(add.body.attributes.ROLE, undefined);
  const welcome = calls.find((c) => c.path === '/smtp/email').body;
  assert.ok(welcome.subject.includes('Daily Savannah'));
  assert.ok(!welcome.htmlContent.includes('Six rules'));
  assert.deepStrictEqual(welcome.tags, ['daily-welcome']);
});

await t('jobs: the daily job alert has its own page, list, role and wording', async () => {
  const envJobs = { ...envBoth, BREVO_LIST_ID_JOBS: '11' };
  let calls = stubBrevo();
  const r = await worker.fetch(post('/subscribe', { email: 'a@b.co', name: 'Ana', product: 'jobs', role: 'Data analyst' }), envJobs);
  const mail = calls[0].body;
  const token = tokenFrom(calls);
  restore();
  assert.strictEqual(r.status, 200);
  assert.ok(mail.htmlContent.includes('https://thetechhut.co/jobs/daily/welcome/#t='));
  assert.ok(mail.subject.includes('daily job alert'));
  assert.deepStrictEqual(mail.tags, ['jobs-confirm']);
  calls = stubBrevo();
  await worker.fetch(post('/confirm', { t: token }), envJobs);
  restore();
  const add = calls.find((c) => c.path === '/contacts').body;
  assert.deepStrictEqual(add.listIds, [11]);
  assert.strictEqual(add.attributes.ROLE, 'Data analyst');
  assert.strictEqual(add.attributes.SOURCE, 'jobs');
  const welcome = calls.find((c) => c.path === '/smtp/email').body;
  assert.deepStrictEqual(welcome.tags, ['jobs-welcome']);
  assert.ok(welcome.htmlContent.includes('nothing new, we send nothing'));
  calls = stubBrevo();
  const off = await worker.fetch(post('/subscribe', { email: 'a@b.co', product: 'jobs' }), envBoth);   // no BREVO_LIST_ID_JOBS
  restore();
  assert.strictEqual(off.status, 503);
});

await t('cv-pack still goes to its own list when both are configured', async () => {
  let calls = stubBrevo();
  await worker.fetch(post('/subscribe', { email: 'a@b.co' }), envBoth);   // no product: the old form
  const token = tokenFrom(calls);
  restore();
  calls = stubBrevo();
  await worker.fetch(post('/confirm', { t: token }), envBoth);
  restore();
  assert.deepStrictEqual(calls.find((c) => c.path === '/contacts').body.listIds, [7]);
});

await t('a link issued before there were products (no s) is treated as cv-pack', async () => {
  const token = await signToken({ e: 'old@b.co', n: '', r: '', x: Date.now() + 1e6 }, envBoth.SUBSCRIBE_SECRET);
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), envBoth);
  restore();
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(calls.find((c) => c.path === '/contacts').body.listIds, [7]);
});

await t('daily is 503 until its own list id is set, while cv-pack keeps working', async () => {
  let calls = stubBrevo();
  const r1 = await worker.fetch(post('/subscribe', { email: 'a@b.co', product: 'daily' }), env);   // env has no BREVO_LIST_ID_DAILY
  const r2 = await worker.fetch(post('/subscribe', { email: 'a@b.co', product: 'cv-pack' }), env);
  restore();
  assert.strictEqual(r1.status, 503);
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(calls.length, 1);
});

await t('a daily token cannot be confirmed into the daily list if that list is not configured', async () => {
  const token = await signToken({ e: 'a@b.co', n: '', r: '', s: 'daily', x: Date.now() + 1e6 }, env.SUBSCRIBE_SECRET);
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), env);
  restore();
  assert.strictEqual(r.status, 503);
  assert.strictEqual(calls.length, 0);
});

await t('an unknown product is refused, including inherited object keys', async () => {
  const calls = stubBrevo();
  const results = [];
  for (const product of ['nope', '__proto__', 'constructor', 'toString', 42, {}]) {
    results.push((await worker.fetch(post('/subscribe', { email: 'a@b.co', product }), envBoth)).status);
  }
  restore();
  assert.deepStrictEqual(results, [400, 400, 400, 400, 400, 400]);
  assert.strictEqual(calls.length, 0);
});

await t('a token whose s is an inherited key falls back to cv-pack rather than crashing', async () => {
  const token = await signToken({ e: 'a@b.co', n: '', r: '', s: 'constructor', x: Date.now() + 1e6 }, envBoth.SUBSCRIBE_SECRET);
  const calls = stubBrevo();
  const r = await worker.fetch(post('/confirm', { t: token }), envBoth);
  restore();
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(calls.find((c) => c.path === '/contacts').body.listIds, [7]);
});

await t('/health reports each list separately', async () => {
  const b1 = await (await worker.fetch(new Request('https://api.test/health'), envBoth)).json();
  const b2 = await (await worker.fetch(new Request('https://api.test/health'), env)).json();
  assert.strictEqual(b1.newsletter, true);
  assert.strictEqual(b1.newsletterDaily, true);
  assert.strictEqual(b2.newsletter, true);
  assert.strictEqual(b2.newsletterDaily, false);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
