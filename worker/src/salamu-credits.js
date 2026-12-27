/**
 * Adds paid credits to a Salamu account in its Firebase database. Only this Worker can: Salamu's rules
 * (LoveLetter repo, database.rules.json) stop browsers from raising a balance.
 *
 * It signs in with a Google service account, SALAMU_FIREBASE_KEY (the whole JSON key file), but asks the database
 * to treat it as the user "salamu-worker", so the rules still apply: it can create a purchase and raise a balance,
 * nothing else. A purchase can only be created once, and it is saved in the same step as the credits, so one
 * payment never counts twice even if the site and the webhook arrive together.
 */
const DB = 'https://baruayamapenzi-default-rtdb.europe-west1.firebasedatabase.app/';
const AS = 'auth_variable_override=' + encodeURIComponent(JSON.stringify({ uid: 'salamu-worker' }));
const SCOPES = 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database';
const TOKENS = 'https://oauth2.googleapis.com/token';

const b64url = (x) => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let held = null;                                                          // { token, until, from }: a token lasts an hour

async function token(env) {
  if (held && held.from === env.SALAMU_FIREBASE_KEY && Date.now() < held.until) return held.token;
  const { client_email, private_key } = JSON.parse(env.SALAMU_FIREBASE_KEY), now = Math.floor(Date.now() / 1000);
  const der = Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const claim = b64url('{"alg":"RS256","typ":"JWT"}') + '.' + b64url(JSON.stringify({ iss: client_email, scope: SCOPES, aud: TOKENS, iat: now, exp: now + 3600 }));
  const signed = claim + '.' + b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(claim)));
  const res = await fetch(TOKENS, { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }) });
  const reply = await res.json().catch(() => ({}));
  if (!res.ok || !reply.access_token) throw new Error('Google sign-in: ' + res.status);
  held = { token: reply.access_token, until: Date.now() + 50 * 60 * 1000, from: env.SALAMU_FIREBASE_KEY };
  return held.token;
}

const database = async (env, path, body) => fetch(`${DB}${path}.json?${AS}`, {
  method: body ? 'PATCH' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
  headers: { Authorization: 'Bearer ' + await token(env), 'Content-Type': 'application/json' },
});

/** True once the credits are in the account, now or from before. False if no key is set. Throws if the database could not be asked. */
export async function addCredits(env, { uid, reference, credits, amount }) {
  if (!env.SALAMU_FIREBASE_KEY) return false;
  const saved = await database(env, 'users/' + uid, {
    ['purchases/' + reference]: { credits, amountKES: amount, at: { '.sv': 'timestamp' }, ref: { amount, api_ref: reference, kind: credits === 1 ? 'single' : 'pack', provider: 'paystack' } },
    credits: { '.sv': { increment: credits } },
  });
  if (saved.ok) return true;
  const before = await database(env, `users/${uid}/purchases/${reference}`);   // refused: normally because it is already there
  if (before.ok && await before.json()) return true;
  throw new Error('Salamu database: ' + saved.status);
}

export async function databaseReady(env) {
  if (!env.SALAMU_FIREBASE_KEY) return false;
  const res = await database(env, 'admins/salamu-worker');                // may read its own (empty) entry, and only as itself
  if (!res.ok) throw new Error('Salamu database: ' + res.status);
  return true;
}
