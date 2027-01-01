/**
 * Tests for the parts that lose money if they are wrong.
 *
 * Runs against the real Worker module with fetch() stubbed, so no network and
 * no Paystack account needed:  npm test
 */
import worker, { deliveryFor, receiptEmail } from '../src/index.js';
import assert from 'node:assert';

const SECRET = 'sk_test_fake_for_tests';
const env = {
  PAYSTACK_SECRET_KEY: SECRET,
  REMOTE_LIST_KEY: 'Kfake_key_for_tests_only_0123456789abcdefgh',
  // RESEND_API_KEY deliberately unset: receipts must be optional
};

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); fail++; }
}

const realFetch = globalThis.fetch;
function stubPaystack(handler) { globalThis.fetch = handler; }
function restore() { globalThis.fetch = realFetch; }

const post = (path, body, headers = {}) => new Request('https://api.test' + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://thetechhut.co', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

async function hmac512Hex(key, message) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const verifyPayload = (over = {}) => ({
  status: true,
  data: {
    status: 'success', currency: 'KES', amount: 50000, reference: 'ref_abc123',
    customer: { email: 'buyer@example.com' },
    metadata: { product: 'remote-list' },
    ...over,
  },
});

console.log('\nprice is set by the server, never the client');
await t('initialize sends the catalogue price, ignoring any amount the client sends', async () => {
  let sentBody = null;
  stubPaystack(async (url, init) => {
    sentBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ status: true, data: { access_code: 'ac_1', reference: 'ref_1' } }), { status: 200 });
  });
  const r = await worker.fetch(post('/initialize', {
    product: 'bundle', email: 'a@b.com', whatsapp: '0712 345 678', amount: 1, kes: 1, price: 1,
  }), env);
  restore();
  assert.equal(r.status, 200);
  assert.equal(sentBody.amount, 150000, 'bundle must be KES 1,500 in subunits');
  assert.equal(sentBody.currency, 'KES');
});

await t('the CV Blueprint and the SEO kit go through our own checkout, and hand over what they sell', async () => {
  for (const [product, amount, opens] of [['cv-blueprint', 25000, '/guide.html'], ['seo-kit', 450000, '/seo-guide.html']]) {
    let sent = null;
    stubPaystack(async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ status: true, data: { access_code: 'ac_1', reference: 'ref_1' } }), { status: 200 }); });
    assert.equal((await worker.fetch(post('/initialize', { product, email: 'a@b.com', whatsapp: '0712345678', amount: 1 }), env)).status, 200, product);
    assert.equal(sent.amount, amount); assert.equal(sent.metadata.product, product);
    stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount, metadata: { product } })), { status: 200 }));
    const got = await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json();
    assert.equal(got.paid, true); assert.equal(got.delivery.url, 'https://thetechhut.co' + opens);
    stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: amount - 100, metadata: { product } })), { status: 200 }));
    assert.equal((await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json()).reason, 'underpaid');
    restore();
  }
  const mail = receiptEmail('seo-kit', deliveryFor('seo-kit', env), 'REF9', 'Ann');
  for (const body of [mail.text, mail.html]) assert(body.includes('/seo-guide.html') && /wa\.me\/254115017058\?text=[^"\s]*REF9/.test(body) && /JSON-LD templates/.test(body));
});

await t('initialize rejects an unknown product', async () => {
  const r = await worker.fetch(post('/initialize', { product: 'free-stuff', email: 'a@b.com' }), env);
  assert.equal(r.status, 400);
});

await t('initialize rejects a malformed email', async () => {
  const r = await worker.fetch(post('/initialize', { product: 'bundle', email: 'nope' }), env);
  assert.equal(r.status, 400);
});

console.log('\nthe WhatsApp number is required, normalised, and travels with the payment');
await t('initialize refuses a missing or junk WhatsApp number', async () => {
  for (const w of [undefined, '', 'abc', '12345', '+254 71', '0612345678', '<script>']) {
    const r = await worker.fetch(post('/initialize', { product: 'bundle', email: 'a@b.com', whatsapp: w }), env);
    assert.equal(r.status, 400, 'should reject ' + JSON.stringify(w));
  }
});

await t('Kenyan local formats are normalised to +254 and stored on the transaction', async () => {
  const cases = { '0712345678': '+254712345678', '0112 345 678': '+254112345678', '712345678': '+254712345678',
                  '254712345678': '+254712345678', '+254 712-345-678': '+254712345678', '+256 772 123456': '+256772123456' };
  for (const [input, want] of Object.entries(cases)) {
    let sent = null;
    stubPaystack(async (url, init) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ status: true, data: { access_code: 'ac_1', reference: 'ref_1' } }), { status: 200 });
    });
    const r = await worker.fetch(post('/initialize', { product: 'early-monthly', email: 'a@b.com', whatsapp: input }), env);
    restore();
    assert.equal(r.status, 200, input);
    assert.equal(sent.metadata.whatsapp, want, input);
    const f = sent.metadata.custom_fields.find((x) => x.variable_name === 'whatsapp');
    assert.equal(f.value, want, 'dashboard custom field for ' + input);
  }
});

console.log('\nverify refuses anything that is not a real, full payment');
await t('a successful full-price payment is accepted and returns the link', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload()), { status: 200 }));
  const r = await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env);
  const b = await r.json(); restore();
  assert.equal(b.paid, true);
  assert.equal(b.amount, 500);
  assert.equal(b.delivery.kind, 'link');
  assert.ok(b.delivery.url.endsWith('#Kfake_key_for_tests_only_0123456789abcdefgh'), 'token must come from env, not the client');
  assert.equal(b.emailed, false, 'no RESEND_API_KEY set, so no email — but the sale still completes');
});

await t('underpayment is refused (the KES 1 attack)', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: 100 })), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json();
  restore();
  assert.equal(b.paid, false);
  assert.equal(b.reason, 'underpaid');
});

await t('a failed transaction is refused', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ status: 'abandoned' })), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json();
  restore();
  assert.equal(b.paid, false);
});

await t('payment in another currency is refused', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ currency: 'NGN', amount: 50000 })), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json();
  restore();
  assert.equal(b.paid, false);
  assert.equal(b.reason, 'wrong currency');
});

await t('a reference with no product in its metadata is refused', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ metadata: {} })), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_abc123' }), env)).json();
  restore();
  assert.equal(b.paid, false);
});

await t('a junk reference never reaches Paystack', async () => {
  let called = false;
  stubPaystack(async () => { called = true; return new Response('{}', { status: 200 }); });
  const r = await worker.fetch(post('/verify', { reference: '../../etc/passwd' }), env);
  restore();
  assert.equal(r.status, 400);
  assert.equal(called, false);
});

console.log('\nthe Early Access invite is shown only after a verified payment, and only if it is real');
const INVITE = 'https://chat.whatsapp.com/FAKEINVITE12345';
const paid = (product, e) => worker.fetch(post('/verify', { reference: 'ref_early_1' }), e || { ...env, EARLY_ACCESS_INVITE: INVITE });
await t('an Early Access payment returns the group invite', async () => {
  for (const [product, amount] of [['early-monthly', 25000], ['early-quarter', 60000], ['early-annual', 200000]]) {
    stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount, metadata: { product } })), { status: 200 }));
    const b = await (await paid(product)).json(); restore();
    assert.equal(b.paid, true, product);
    assert.equal(b.delivery.kind, 'link', product);
    assert.equal(b.delivery.url, INVITE, product);
  }
});
await t('the bundle returns the list AND the group invite', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: 150000, metadata: { product: 'bundle' } })), { status: 200 }));
  const b = await (await paid('bundle')).json(); restore();
  assert.match(b.delivery.url, /\/remote\/list\/#/);
  assert.equal(b.delivery.also[0].url, INVITE);
});
await t('without the invite secret, Early Access falls back to the WhatsApp message', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: 25000, metadata: { product: 'early-monthly' } })), { status: 200 }));
  const b = await (await paid('early-monthly', env)).json(); restore();
  assert.equal(b.delivery.kind, 'whatsapp');
});
await t('a malformed invite secret is ignored rather than shown to buyers', async () => {
  for (const bad of ['javascript:alert(1)', 'https://evil.example/x', 'http://chat.whatsapp.com/ABCDEFGHIJ12', '']) {
    stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: 25000, metadata: { product: 'early-monthly' } })), { status: 200 }));
    const b = await (await paid('early-monthly', { ...env, EARLY_ACCESS_INVITE: bad })).json(); restore();
    assert.equal(b.delivery.kind, 'whatsapp', 'should ignore ' + bad);
  }
});
await t('the invite is never revealed for a payment that was not completed or was underpaid', async () => {
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ status: 'abandoned', amount: 25000, metadata: { product: 'early-monthly' } })), { status: 200 }));
  let b = await (await paid('early-monthly')).json(); restore();
  assert.equal(b.paid, false); assert.ok(!JSON.stringify(b).includes('chat.whatsapp.com'));
  stubPaystack(async () => new Response(JSON.stringify(verifyPayload({ amount: 100, metadata: { product: 'early-monthly' } })), { status: 200 }));
  b = await (await paid('early-monthly')).json(); restore();
  assert.equal(b.paid, false); assert.ok(!JSON.stringify(b).includes('chat.whatsapp.com'));
});

console.log('\nwebhook trusts the signature and nothing else');
await t('a correctly signed charge.success is accepted', async () => {
  const body = JSON.stringify({ event: 'charge.success', data: verifyPayload().data });
  const sig = await hmac512Hex(SECRET, body);
  const r = await worker.fetch(post('/webhook', body, { 'x-paystack-signature': sig }), env);
  assert.equal(r.status, 200);
});

await t('a forged signature is rejected', async () => {
  const body = JSON.stringify({ event: 'charge.success', data: verifyPayload().data });
  const r = await worker.fetch(post('/webhook', body, { 'x-paystack-signature': 'f'.repeat(128) }), env);
  assert.equal(r.status, 401);
});

await t('an unsigned webhook is rejected', async () => {
  const body = JSON.stringify({ event: 'charge.success', data: {} });
  const r = await worker.fetch(post('/webhook', body), env);
  assert.equal(r.status, 401);
});

await t('a signature for different content is rejected', async () => {
  const sig = await hmac512Hex(SECRET, JSON.stringify({ event: 'charge.success', data: { amount: 1 } }));
  const body = JSON.stringify({ event: 'charge.success', data: verifyPayload().data });
  const r = await worker.fetch(post('/webhook', body, { 'x-paystack-signature': sig }), env);
  assert.equal(r.status, 401);
});

console.log('\ncors and configuration');
await t('an unknown origin is answered as the canonical site, not echoed back', async () => {
  const r = await worker.fetch(new Request('https://api.test/health', {
    headers: { Origin: 'https://evil.example' },
  }), env);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://thetechhut.co');
});

await t('a missing secret key fails closed', async () => {
  const r = await worker.fetch(post('/initialize', { product: 'bundle', email: 'a@b.com', whatsapp: '0712345678' }), {});
  assert.equal(r.status, 500);
});

console.log('\nthe community database is emailed to buyers');
const DB = 'https://example-workspace.notion.site/Test-Database-0000';
const BREVO_ENV = { ...env, COMMUNITIES_URL: DB, BREVO_API_KEY: 'xkeysib-fake', BREVO_SENDER_EMAIL: 'info@thetechhut.co' };
const communitiesPaid = verifyPayload({ amount: 25000, reference: 'ref_comm_1', metadata: { product: 'communities' } });

await t('a paid communities order gets the database link on the page and by Brevo email', async () => {
  const mails = [];
  stubPaystack(async (url, init) => {
    if (String(url).includes('api.brevo.com')) { mails.push(JSON.parse(init.body)); return new Response('{"messageId":"m"}', { status: 201 }); }
    return new Response(JSON.stringify(communitiesPaid), { status: 200 });
  });
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), BREVO_ENV)).json();
  restore();
  assert.equal(b.paid, true);
  assert.equal(b.delivery.kind, 'link'); assert.equal(b.delivery.url, DB);
  assert.equal(b.emailed, true);
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, [{ email: 'buyer@example.com' }]);
  assert.ok(mails[0].htmlContent.includes(DB) && mails[0].textContent.includes(DB));
  assert.equal(mails[0].subject, 'African Tech Community Database \u2014 your access');
});

await t('the remote list email greets the buyer, gives the link and says what to do first', async () => {
  const key = 'k'.repeat(43), mails = [];
  const paid = verifyPayload({ amount: 50000, reference: 'ref_list_1', metadata: { product: 'remote-list', customer_name: 'Asha <b>Njeri' } });
  stubPaystack(async (url, init) => {
    if (String(url).includes('api.brevo.com')) { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
    return new Response(JSON.stringify(paid), { status: 200 });
  });
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_list_1' }), { ...BREVO_ENV, REMOTE_LIST_KEY: key })).json();
  restore();
  assert.equal(b.delivery.url, 'https://thetechhut.co/remote/list/#' + key);
  const m = mails[0];
  assert.equal(m.subject, 'Your Remote-From-Kenya List is ready');
  assert.ok(m.textContent.startsWith('Hi Asha,'));
  for (const c of [m.textContent, m.htmlContent]) for (const x of [key, 'What to do first', 'KSh 500', 'ref_list_1']) assert.ok(c.includes(x), x);
  assert.ok(!m.htmlContent.includes('<b>Njeri'));
});

await t('a product set up on WhatsApp gets a link that already carries the reference', async () => {
  const { receiptEmail, deliveryFor } = await import('../src/index.js');
  const m = receiptEmail('ats-pass', deliveryFor('ats-pass', {}), 'ref_ats_1', '');
  assert.ok(m.text.startsWith('Hi,') && m.text.includes('Reference%3A%20ref_ats_1'));
  assert.ok(m.html.includes('Message us on WhatsApp'));
});

await t('the webhook emails the link too (buyer closed the tab before M-Pesa confirmed)', async () => {
  const mails = [];
  stubPaystack(async (url, init) => { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); });
  const body = JSON.stringify({ event: 'charge.success', data: communitiesPaid.data });
  const sig = await hmac512Hex(SECRET, body);
  const r = await worker.fetch(post('/webhook', body, { 'x-paystack-signature': sig }), BREVO_ENV);
  restore();
  assert.equal(r.status, 200); assert.equal(mails.length, 1); assert.ok(mails[0].textContent.includes(DB));
});

await t('without COMMUNITIES_URL buyers are sent to WhatsApp, never shown a broken link', async () => {
  stubPaystack(async () => new Response(JSON.stringify(communitiesPaid), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), env)).json();
  restore();
  assert.equal(b.paid, true); assert.equal(b.delivery.kind, 'whatsapp');
});

await t('the members page link with its key is delivered as is', async () => {
  const link = 'https://thetechhut.co/communities/db/#' + 'A'.repeat(43);
  stubPaystack(async () => new Response(JSON.stringify(communitiesPaid), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), { ...env, COMMUNITIES_URL: link })).json();
  const short = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), { ...env, COMMUNITIES_URL: link.slice(0, -1) })).json();
  restore();
  assert.equal(b.delivery.url, link); assert.equal(short.delivery.kind, 'whatsapp');
});

await t('a COMMUNITIES_URL that is not a Notion page is ignored', async () => {
  stubPaystack(async () => new Response(JSON.stringify(communitiesPaid), { status: 200 }));
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), { ...env, COMMUNITIES_URL: 'https://evil.example/db' })).json();
  restore();
  assert.equal(b.delivery.kind, 'whatsapp');
});

await t('an underpaid communities order gets no link and no email', async () => {
  let mailed = 0;
  stubPaystack(async (url) => { if (String(url).includes('brevo')) mailed++; return new Response(JSON.stringify(verifyPayload({ amount: 100, metadata: { product: 'communities' } })), { status: 200 }); });
  const b = await (await worker.fetch(post('/verify', { reference: 'ref_comm_1' }), BREVO_ENV)).json();
  restore();
  assert.equal(b.paid, false); assert.equal(mailed, 0); assert.ok(!JSON.stringify(b).includes('notion'));
});

console.log('\n' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
