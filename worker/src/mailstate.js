/**
 * Can we send email right now? Sign-in uses it: while Brevo is down the site offers Google
 * only, and email comes back by itself once Brevo answers again.
 *
 * Two signals, kept in the PayGuard object (payguard.js, op `mail`) so every visitor shares them:
 *   - real emails: one that fails closes email sign-in for HOLD; one that goes out opens it
 *   - a check: otherwise GET /v3/account on Brevo, at most once every CHECK_EVERY however
 *     many people ask. It sends nothing and uses no email credits.
 * If the store cannot be read, email stays on: a broken check must not lock anyone out.
 */
import { guard } from './payguard.js';

const BREVO = 'https://api.brevo.com/v3';
export const HOLD = 5 * 60 * 1000, CHECK_EVERY = 60 * 1000;
export const PAUSED = 'Email sign-in is paused: the service that sends our emails is down. Continue with Google for now. Email comes back by itself.';

/** After every email we try to send. A 400 is about that one address or message, not about Brevo. */
export async function noteMail(env, status) {
  if (status === 400) return;
  await guard(env, { op: 'mail', sent: status >= 200 && status < 300 });
}

export async function mailUp(env, now = Date.now()) {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return false;
  const s = await guard(env, { op: 'mail' });
  if (!s || s.error) return true;
  if (s.bad && now - s.bad < HOLD) return false;
  if (s.ok && now - s.ok < CHECK_EVERY) return true;
  if (s.check && now - s.check.at < CHECK_EVERY) return s.check.up;
  let up = false;
  try {
    const r = await fetch(BREVO + '/account', { headers: { 'api-key': env.BREVO_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    up = r.ok;
  } catch (e) { /* no answer: down */ }
  await guard(env, { op: 'mail', check: up });
  return up;
}
