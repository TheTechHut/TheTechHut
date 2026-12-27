/**
 * Salamu (baruayamapenzi.web.app): starting and confirming its card payments, on the Tech Hut's Paystack account.
 *
 *   POST /salamu/start { credits, email, uid }  ->  { reference, access_code, amount }
 *   POST /salamu/check { reference, uid }       ->  { status, credits, amount, credited }   status: paid, waiting, open or failed
 *   POST /salamu/ready {}                       ->  { ready }   can this Worker reach Salamu's database?
 *
 * A paid checkout's credits are added to the buyer's account here (salamu-credits.js), when the site asks and when
 * Paystack's webhook arrives, whichever is first. `credited` says they are there. The uid goes into Paystack's
 * metadata at the start; the one sent to /check only serves checkouts opened before that.
 *
 * Only Salamu's own site may call these. Its payments carry metadata.product = 'salamu', which is not in
 * PRODUCTS, so the webhook sends no Tech Hut receipt; abandoned.js leaves them out of the reminders.
 */
import { guard, sha256Hex } from './payguard.js';
import { addCredits, databaseReady } from './salamu-credits.js';

export const SALAMU = 'salamu';
const MIN = 60 * 1000;
const PRICES = { 1: 99, 5: 400, 20: 1500, 50: 3000 };                    // credits: KES. The page can't choose its own price
const SITES = ['https://baruayamapenzi.web.app', 'https://baruayamapenzi.firebaseapp.com'];
const STATUS = { success: 'paid', ongoing: 'waiting', pending: 'waiting', processing: 'waiting', queued: 'waiting', failed: 'failed', reversed: 'failed' };

const paystack = async (env, path, body) => {
  const res = await fetch(`https://api.paystack.co/transaction/${path}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' },
  });
  const reply = await res.json().catch(() => null);
  if (!res.ok || !reply?.status) throw new Error(`Paystack ${path.split('/')[0]}: ${res.status} ${reply?.message || ''}`);
  return reply.data;
};

const tooMany = async (env, keys) => (await guard(env, { op: 'hit', keys }))?.ok === false;

const isUid = (uid) => typeof uid === 'string' && /^[A-Za-z0-9]{20,40}$/.test(uid);

async function start(env, { credits, email, uid }, ip) {
  if (!Object.hasOwn(PRICES, credits) || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (await tooMany(env, [
    { k: 'salamu-ip:' + ip, limit: 20, window: 10 * MIN },
    { k: 'salamu-em:' + await sha256Hex(email.toLowerCase()), limit: 10, window: 24 * 60 * MIN },
    { k: 'salamu-all', limit: 200, window: 60 * MIN },
  ])) return 'busy';
  const amount = PRICES[credits], reference = `salamu-${crypto.randomUUID()}`;
  const { access_code } = await paystack(env, 'initialize', {
    email, amount: amount * 100, currency: 'KES', reference, channels: ['mobile_money', 'card'], metadata: { product: SALAMU, credits: Number(credits), ...(isUid(uid) && { uid }) },
  });
  return { reference, access_code, amount };
}

/** What a Paystack record says about a Salamu checkout: { status, credits, amount }. */
function judge(t, reference) {
  const credits = Number(t.metadata?.credits), amount = PRICES[credits];
  let status = STATUS[t.status] || 'open';                                // "abandoned" only means not paid yet
  if (status === 'paid' && !(t.reference === reference && t.currency === 'KES' && amount && t.amount >= amount * 100)) status = 'failed';
  return { status, credits, amount };
}

async function check(env, { reference, uid }, ip) {
  if (typeof reference !== 'string' || !/^salamu-[0-9a-f-]{36}$/.test(reference)) return null;
  if (await tooMany(env, [{ k: 'salamu-check:' + ip, limit: 240, window: 10 * MIN }])) return 'busy';   // the site asks every 5 seconds while it waits
  const t = await paystack(env, `verify/${reference}`);
  const said = judge(t, reference);
  if (said.status !== 'paid') return said;
  const buyer = [t.metadata.uid, uid].find(isUid);
  return { ...said, credited: !!buyer && await addCredits(env, { uid: buyer, reference, ...said }) };
}

/** Paystack's webhook, already checked for its signature. Throws if the credits could not be added, so Paystack sends it again. */
export async function salamuPaid(env, t) {
  const reference = String(t.reference || ''), said = judge(t, reference), uid = t.metadata.uid;
  if (said.status === 'paid' && /^salamu-[0-9a-f-]{36}$/.test(reference) && isUid(uid)) await addCredits(env, { uid, reference, ...said });
}

async function ready(env, _, ip) {
  if (await tooMany(env, [{ k: 'salamu-ready:' + ip, limit: 20, window: 10 * MIN }])) return 'busy';
  return { ready: await databaseReady(env) };
}

export async function handleSalamu(request, env, url) {
  const origin = request.headers.get('Origin'), route = { '/salamu/start': start, '/salamu/check': check, '/salamu/ready': ready }[url.pathname];
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(SITES.includes(origin) && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' }) };
  const say = (code, body) => new Response(body && JSON.stringify(body), { status: code, headers });
  if (!route) return say(404, { error: 'not found' });
  if (!SITES.includes(origin)) return say(403, { error: 'not allowed' });
  if (request.method === 'OPTIONS') return say(204);
  if (request.method !== 'POST') return say(405, { error: 'use POST' });
  const body = await request.json().catch(() => null);
  try {
    const result = body && typeof body === 'object' ? await route(env, body, request.headers.get('CF-Connecting-IP') || '') : null;
    if (result === 'busy') return say(429, { error: 'too many tries, wait a few minutes' });
    return result ? say(200, result) : say(400, { error: 'bad request' });
  } catch (e) {
    console.error('salamu', e.message);                                   // Paystack's reason, never the person's details
    return say(502, { error: 'payment service unavailable' });
  }
}
