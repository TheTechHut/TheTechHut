/* ============================================================================
   The Tech Hut — checkout.

   Paystack's popup opens on the page, so nobody leaves the site to pay.

   TWO VALUES TO SET
   -----------------
   PUBLIC_KEY  your pk_test_… key while testing, pk_live_… when you go live.
               This one is meant to be public; it is safe in this file.
   API_BASE    the Worker URL from `wrangler deploy`, e.g.
               https://thetechhut-pay.<subdomain>.workers.dev
               or https://api.thetechhut.co once the custom domain is set up.

   TURNSTILE_SITE_KEY  optional: the site key of a Cloudflare Turnstile widget
               (Cloudflare dashboard -> Turnstile -> Add widget, hostnames
               thetechhut.co and www.thetechhut.co, mode "Managed"). Public by
               design. Its secret key goes into the Worker:
                 cd worker && npx wrangler secret put TURNSTILE_SECRET
               Deploy the site with the site key FIRST, then set the secret:
               the Worker only demands the check once it has the secret.

   Leave PUBLIC_KEY or API_BASE blank and every buy button falls back to WhatsApp with the
   product and price already written into the message. Nothing is ever broken;
   it just costs you a message instead of being automatic.

   WHAT THIS FILE DELIBERATELY DOES NOT DO
   ---------------------------------------
   It never decides a price, and it never decides that a payment succeeded.
   Both of those come from the Worker, which is the only thing holding the
   secret key. Everything here is presentation — if someone edits it in the
   console, the worst they get is a different-looking popup.
   ============================================================================ */
(function () {
    'use strict';

    var PUBLIC_KEY = 'pk_live_0ea0b49d018982026271a8d153bc6b5d3955b895';
    var API_BASE = 'https://api.thetechhut.co';
    var TURNSTILE_SITE_KEY = '0x4AAAAAAFyY5bhNlGvl9AIr';
    var TURNSTILE_JS = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

    var WHATSAPP = '254115017058';
    var INLINE_JS = 'https://js.paystack.co/v2/inline.js';

    /* How each product reaches the buyer, said before they pay. Same as deliveryFor() in the Worker. */
    var LINK = 'Your link shows here as soon as you pay, and we email it too. We use your WhatsApp number only if something goes wrong.',
        CHAT = 'We email your receipt and set you up on WhatsApp.',
        GROUP = 'Your link to join the group shows here and in your email. We approve you by your WhatsApp number.',
        KIT = 'The playbook opens here as soon as you pay, and we email the link too. We send the templates and add you to the builder group on WhatsApp.',
        BOTH = 'Your list shows here as soon as you pay, and we email it too. We send the rest of the bundle on WhatsApp.';

    /* Display only. The Worker charges from its own list; if these ever
       disagree, the Worker wins and the page is the thing that is wrong. */
    var LABELS = {
        'remote-list':   { name: 'The Remote-From-Kenya List',  kes: 500, how: LINK },
        'ats-pass':      { name: 'ATS Pass',                    kes: 1000, how: CHAT },
        'bundle':        { name: 'The Job Hunt Bundle',         kes: 1500, how: BOTH },
        'early-monthly': { name: 'Early Access — one month',    kes: 250, how: GROUP },
        'early-quarter': { name: 'Early Access — three months', kes: 600, how: GROUP },
        'early-annual':  { name: 'Early Access — one year',     kes: 2000, how: GROUP },
        'cv-blueprint':  { name: 'The CV Blueprint',            kes: 250, how: LINK },
        'communities':   { name: 'African Tech Community Database', kes: 250, how: LINK },
        'seo-kit':       { name: 'SEO Automation Kit',          kes: 4500, how: KIT }
    };

    var configured = function () { return !!(PUBLIC_KEY && API_BASE); };

    function waLink(key) {
        var p = LABELS[key] || { name: key, kes: 0 };
        return 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(
            'Hi, I would like to buy ' + p.name + (p.kes ? ' (KSh ' + p.kes.toLocaleString('en-KE') + ')' : '') + '.');
    }

    /* ---------------------------------------------------------------- modal */

    var CSS = [
        '.tthpay-veil{position:fixed;inset:0;background:rgba(7,59,76,.55);z-index:9998;',
        'display:flex;align-items:center;justify-content:center;padding:20px}',
        '.tthpay{background:#fff;border-radius:0;border-top:4px solid #06D6A0;max-width:440px;width:100%;padding:26px 28px;',
        'box-shadow:none;font-family:"Source Sans 3",system-ui,sans-serif;position:relative}',
        '.tthpay h3{font-family:"Newsreader",Georgia,serif;font-weight:600;color:#073B4C;font-size:24px;line-height:1.15;margin:0 0 8px}',
        '.tthpay p{color:#2D3B45;font-size:16px;margin:0 0 16px;line-height:1.55}',
        '.tthpay label{display:block;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:12px;font-weight:500;letter-spacing:.06em;',
        'text-transform:uppercase;color:#5b6b7b;margin:0 0 5px}',
        '.tthpay input{width:100%;box-sizing:border-box;border:1px solid #9FBAC4;border-radius:3px;',
        'padding:11px 12px;font:inherit;font-size:16px;color:#073B4C;margin:0 0 14px;background:#fff}',
        '.tthpay input:focus{outline:2px solid #073B4C;outline-offset:0;border-color:#073B4C}',
        '.tthpay .row{display:flex;gap:10px;align-items:center;margin-top:4px}',
        '.tthpay button{font-family:"Source Sans 3",system-ui,sans-serif;font-weight:700;font-size:15px;',
        'border:0;border-radius:3px;padding:12px 20px;cursor:pointer}',
        '.tthpay .go{background:#06D6A0;color:#073B4C;flex:1}',
        '.tthpay .go:hover{background:#05b384;color:#073B4C}',
        '.tthpay .go[disabled]{opacity:.6;cursor:default}',
        '.tthpay .x{background:transparent;color:#073B4C;padding:12px 14px;text-decoration:underline}',
        '.tthpay .err{color:#9b2020;font-size:13px;font-weight:600;margin:0 0 12px;display:none}',
        '.tthpay .amt{font-family:"IBM Plex Mono",ui-monospace,monospace;color:#073B4C;font-weight:600}',
        '.tthpay .ok{background:#F7FAFC;border:0;border-left:3px solid #06D6A0;',
        'border-radius:0;padding:12px 14px;margin:0 0 14px;word-break:break-all}',
        '.tthpay .ok a{color:#046b52;font-weight:700}',
        '.tthpay .hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}',
        '.tthpay .ts{margin:0 0 12px;min-height:0}'
    ].join('');

    function styles() {
        if (document.getElementById('tthpay-css')) return;
        var s = document.createElement('style');
        s.id = 'tthpay-css';
        s.textContent = CSS;
        document.head.appendChild(s);
    }

    function close(veil) {
        if (veil && veil.parentNode) veil.parentNode.removeChild(veil);
        document.removeEventListener('keydown', onEsc);
    }
    var current = null;
    function onEsc(e) { if (e.key === 'Escape') close(current); }

    function modal(html) {
        styles();
        close(current);
        var veil = document.createElement('div');
        veil.className = 'tthpay-veil';
        veil.innerHTML = '<div class="tthpay" role="dialog" aria-modal="true">' + html + '</div>';
        veil.addEventListener('click', function (e) { if (e.target === veil) close(veil); });
        document.body.appendChild(veil);
        current = veil;
        document.addEventListener('keydown', onEsc);
        return veil;
    }

    /* ------------------------------------------------------------- paystack */

    var loading = null;
    function loadInline() {
        if (window.PaystackPop) return Promise.resolve();
        if (loading) return loading;
        loading = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = INLINE_JS;
            s.onload = resolve;
            s.onerror = function () { reject(new Error('could not load Paystack')); };
            document.head.appendChild(s);
        });
        return loading;
    }

    function api(path, body) {
        return fetch(API_BASE.replace(/\/$/, '') + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (b) { b._status = r.status; return b; });
        });
    }

    /* ------------------------------------------------------------ turnstile */

    /* Cloudflare's bot check. "Managed" mode shows nothing to most people and a
       one-click box to a few. A token works once, so the widget is reset after
       each attempt. Without a site key this does nothing and resolves ''. */
    var tsLoading = null;
    function loadTurnstile() {
        if (window.turnstile) return Promise.resolve();
        if (tsLoading) return tsLoading;
        tsLoading = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = TURNSTILE_JS;
            s.async = true;
            s.onload = function () { resolve(); };
            s.onerror = function () { tsLoading = null; reject(new Error('could not load the check')); };
            document.head.appendChild(s);
        });
        return tsLoading;
    }
    function botCheck(box) {
        var state = { id: null, token: '', waiters: [] };
        if (!TURNSTILE_SITE_KEY) return { token: function () { return Promise.resolve(''); }, reset: function () {} };
        function settle(t) { state.token = t || ''; var w = state.waiters; state.waiters = []; w.forEach(function (f) { f(state.token); }); }
        loadTurnstile().then(function () {
            state.id = window.turnstile.render(box, {
                sitekey: TURNSTILE_SITE_KEY,
                action: 'checkout',
                size: 'flexible',
                appearance: 'interaction-only',
                callback: function (t) { settle(t); },
                'expired-callback': function () { state.token = ''; },
                'error-callback': function () { settle(''); }
            });
        }).catch(function () { settle(''); });
        return {
            token: function () {
                if (state.token) return Promise.resolve(state.token);
                return new Promise(function (resolve) {
                    state.waiters.push(resolve);
                    setTimeout(function () { resolve(state.token); }, 20000);
                });
            },
            reset: function () {
                state.token = '';
                if (state.id !== null && window.turnstile) { try { window.turnstile.reset(state.id); } catch (e) {} }
            }
        };
    }

    /* The popup's callback shape has changed between InlineJS versions, so the
       reference we got from /initialize is what we trust, not the callback's
       payload. Whichever way the popup closes, we ask the Worker. */
    function openPopup(accessCode) {
        return loadInline().then(function () {
            return new Promise(function (resolve) {
                var popup = new window.PaystackPop();
                var done = false;
                var finish = function (how) { if (!done) { done = true; resolve(how); } };
                var cbs = {
                    onSuccess: function () { finish('success'); },
                    onCancel: function () { finish('cancel'); },
                    onClose: function () { finish('cancel'); },
                    onError: function () { finish('error'); }
                };
                if (typeof popup.resumeTransaction === 'function') {
                    popup.resumeTransaction(accessCode, cbs);
                } else if (typeof popup.newTransaction === 'function') {
                    popup.newTransaction(Object.assign({ key: PUBLIC_KEY, accessCode: accessCode }, cbs));
                } else {
                    finish('error');
                }
            });
        });
    }

    /* Same rules as the Worker, which has the final say. Returns +E.164 or ''. */
    function cleanWhatsApp(raw) {
        var n = String(raw || '').replace(/[\s().-]/g, '');
        if (/^0[17]\d{8}$/.test(n)) n = '+254' + n.slice(1);
        else if (/^[17]\d{8}$/.test(n)) n = '+254' + n;
        else if (/^254[17]\d{8}$/.test(n)) n = '+' + n;
        else if (/^00\d{8,15}$/.test(n)) n = '+' + n.slice(2);
        return /^\+[1-9]\d{7,14}$/.test(n) ? n : '';
    }

    /* One delivery block. Link text is the button label when the Worker sends one
       (the group invite), otherwise the URL itself (the list link). */
    function deliveryHtml(d, ref) {
        if (d.kind === 'link') {
            return '<div class="ok"><strong>' + d.label + '</strong><br><a href="' + d.url +
                '" target="_blank" rel="noopener">' + (d.cta || d.url) + '</a></div><p>' + (d.note || '') + '</p>';
        }
        return '<div class="ok"><strong>' + d.label + '</strong>' + (d.url ? '<br><a href="' + d.url + encodeURIComponent(ref || '') +
            '" target="_blank" rel="noopener">Message us on WhatsApp</a>' : '') + '</div><p>' + (d.note || '') + '</p>';
    }

    /* ---------------------------------------------- after the popup closes */

    /* M-Pesa can confirm minutes later, on a tab that was closed or reloaded. The reference is kept in this
       browser for a day, so coming back to any page with a buy button finishes the job. It is not a secret:
       only the Worker can say it was paid. */
    var KEEP = 'tth-pay-pending', DAY = 864e5;
    function pending() {
        try { var v = JSON.parse(localStorage.getItem(KEEP)); return v && v.ref && Date.now() - v.at < DAY ? v : null; } catch (e) { return null; }
    }
    function remember(ref, key) { try { localStorage.setItem(KEEP, JSON.stringify({ ref: ref, key: key, at: Date.now() })); } catch (e) {} }
    function forget() { try { localStorage.removeItem(KEEP); } catch (e) {} }

    function thanks(key, res) {
        var p = LABELS[key] || { name: res.product_name || key }, d = res.delivery || {};
        var v = pending(); if (v && v.ref === res.reference) forget();
        var veil = modal([
            '<h3>Thank you. Your payment went through.</h3>',
            '<p>' + p.name + ', KSh ' + Number(res.amount).toLocaleString('en-KE') + '.',
            res.emailed ? ' We have emailed you a copy. Not there in a few minutes? Look in spam or promotions.' : ' Save the link below now.',
            '</p>',
            deliveryHtml(d, res.reference),
            (d.also || []).map(function (x) { return deliveryHtml(x, res.reference); }).join(''),
            res.account ? '<p>It is also in <a href="/account/#bought" style="color:#046b52;font-weight:700">your Tech Hut account</a>. Sign in with the email you paid with.</p>' : '',
            '<p style="font-size:12px;color:#5b6b7b">Reference ' + res.reference + '</p>',
            '<div class="row"><button class="go" id="tthDone">Done</button></div>'
        ].join(''));
        veil.querySelector('#tthDone').addEventListener('click', function () { close(veil); });
    }

    /* Ask the Worker up to `tries` times, a few seconds apart. Resolves with its last answer, or null if
       we could not reach it. */
    function check(ref, tries, gap) {
        return api('/verify', { reference: ref }).catch(function () { return null; }).then(function (res) {
            if (res && (res.paid || res.reason === 'underpaid' || res.reason === 'rate')) return res;
            if (tries <= 1) return res;
            return new Promise(function (go) { setTimeout(go, gap || 4000); }).then(function () { return check(ref, tries - 1, gap); });
        });
    }

    /* Not confirmed yet. Never says "nothing was charged": we do not know that. */
    function waiting(ref, key, res) {
        var help = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent('Hi, I paid for ' + (LABELS[key] || { name: key }).name + ' but it has not come through. Reference: ' + ref);
        var under = res && res.reason === 'underpaid';
        var veil = modal([
            '<h3>' + (under ? 'That payment was less than the price' : 'We have not seen your payment yet') + '</h3>',
            '<p>' + (under ? 'Message us and we will sort it out.'
                : (!res ? 'We could not reach our server to check. ' : '') +
                  '<b>If you entered your PIN or card details, please do not pay again.</b> M-Pesa can take a few minutes. We email your access as soon as the payment arrives, even if you close this page.') + '</p>',
            '<p class="err" id="tthErr"></p>',
            '<p style="font-size:12px;color:#5b6b7b">Reference ' + ref + '</p>',
            '<div class="row">' + (under ? '' : '<button class="go" id="tthAgain">Check again</button>') +
            '<button class="x" id="tthNew">' + (under ? 'Close' : 'I did not pay') + '</button></div>',
            '<p style="margin:14px 0 0"><a href="' + help + '" target="_blank" rel="noopener">Message us on WhatsApp</a></p>'
        ].join(''));
        if (under) forget();
        var again = veil.querySelector('#tthAgain'), err = veil.querySelector('#tthErr');
        if (again) again.addEventListener('click', function () {
            again.disabled = true; again.textContent = 'Checking\u2026'; err.style.display = 'none';
            check(ref, 3).then(function (r) {
                if (current !== veil) return;                 // closed meanwhile: the reference is still kept
                if (r && r.paid) { thanks(key, r); return; }
                if (r && r.reason === 'underpaid') { waiting(ref, key, r); return; }
                again.disabled = false; again.textContent = 'Check again';
                err.textContent = r && r.reason === 'rate' ? r.error : r ? 'Still not confirmed. Try again in a minute.' : 'We could not reach our server. Check your connection and try again.';
                err.style.display = 'block';
            });
        });
        veil.querySelector('#tthNew').addEventListener('click', function () { forget(); close(veil); });
    }

    /* A payment left open earlier, in this browser: show it if it has arrived, say nothing if not. */
    function resume(tries) {
        var v = pending();
        if (v && configured()) check(v.ref, tries, 6000).then(function (r) { var now = pending(); if (r && r.paid && now && now.ref === v.ref) thanks(v.key, r); });
    }

    function buy(key) {
        var p = LABELS[key] || { name: key, kes: 0 };
        if (!configured()) { window.open(waLink(key), '_blank', 'noopener'); return; }

        var veil = modal([
            '<h3>' + p.name + '</h3>',
            '<p>KSh <span class="amt">' + p.kes.toLocaleString('en-KE') + '</span> — one payment, by M-Pesa or card.',
            ' ' + (p.how || CHAT) + ' We do not share your email or your number.</p>',
            window.TTHAccount && window.TTHAccount.me() ? '' : '<p style="font-size:14px;color:#5b6b7b">We save it in a free Tech Hut account for this email, so you can find it again. No password, and you can delete it any time.</p>',
            '<p class="err" id="tthErr"></p>',
            '<label for="tthName">Your name</label>',
            '<input id="tthName" type="text" autocomplete="given-name" placeholder="First name">',
            '<label for="tthEmail">Email</label>',
            '<input id="tthEmail" type="email" autocomplete="email" placeholder="you@email.com">',
            '<label for="tthWa">WhatsApp number</label>',
            '<input id="tthWa" type="tel" inputmode="tel" autocomplete="tel" placeholder="0712 345 678">',
            /* left empty by people; bots fill every field they find */
            '<div class="hp" aria-hidden="true"><label for="tthSite">Website</label>',
            '<input id="tthSite" type="text" tabindex="-1" autocomplete="off"></div>',
            '<div class="ts" id="tthTs"></div>',
            '<div class="row"><button class="go" id="tthGo">Pay KSh ' + p.kes.toLocaleString('en-KE') + '</button>',
            '<button class="x" id="tthX">Cancel</button></div>'
        ].join(''));

        resume(1);                                             // paid already, in another try? then show it instead

        var err = veil.querySelector('#tthErr');
        var go = veil.querySelector('#tthGo');
        var email = veil.querySelector('#tthEmail');
        var name = veil.querySelector('#tthName');
        var member = window.TTHAccount && window.TTHAccount.me();
        if (member) email.value = member.user.email;          // signed in: filled in, still theirs to change
        var wa = veil.querySelector('#tthWa');
        var site = veil.querySelector('#tthSite');
        var bot = botCheck(veil.querySelector('#tthTs'));
        veil.querySelector('#tthX').addEventListener('click', function () { close(veil); });
        setTimeout(function () { name.focus(); }, 30);

        function fail(msg) {
            err.textContent = msg;
            err.style.display = 'block';
            go.disabled = false;
            go.textContent = 'Try again';
        }

        go.addEventListener('click', function () {
            var e = (email.value || '').trim();
            if (e.indexOf('@') < 1 || e.indexOf('.') < 2) { fail('That email does not look right.'); return; }
            var w = cleanWhatsApp(wa.value);
            if (!w) { fail('Enter the WhatsApp number we can reach you on, e.g. 0712 345 678 (or +256… from abroad).'); return; }
            err.style.display = 'none';
            go.disabled = true;
            go.textContent = 'Opening…';

            bot.token()
                .then(function (token) {
                    return api('/initialize', { product: key, email: e, whatsapp: w, name: (name.value || '').trim(),
                        website: site.value || '', turnstile: token });
                })
                .then(function (init) {
                    bot.reset();                         // a token is good for one attempt
                    if (!init.access_code) {
                        var why = init.reason === 'rate' ? (init.error || 'Too many attempts. Wait a few minutes and try again.')
                            : init.reason === 'turnstile' ? 'We could not confirm you are not a bot. Tick the box above if it shows, then try again.'
                            : init.reason === 'email' ? 'That email address cannot receive mail. Check the part after the @.'
                            : init._status === 400 && init.error ? init.error.charAt(0).toUpperCase() + init.error.slice(1) + '.'
                            : '';
                        if (why) { var stop = new Error(why); stop.shown = true; throw stop; }
                        throw new Error(init.error || 'could not start the payment');
                    }
                    remember(init.reference, key);
                    return openPopup(init.access_code).then(function (how) {
                        go.textContent = 'Checking\u2026';
                        return check(init.reference, how === 'success' ? 5 : 2).then(function (res) {
                            if (res && res.paid) thanks(key, res);
                            else waiting(init.reference, key, res);
                        });
                    });
                })
                .catch(function (x) {                          // only before the popup opened, so no money has moved
                    bot.reset();
                    forget();
                    fail(x && x.shown ? x.message
                        : 'Something went wrong on our side before the payment started. Nothing has been charged. Try again, or message us on WhatsApp.');
                });
        });

        wa.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go.click(); });
    }

    /* ---------------------------------------------------------------- wiring */

    function wire() {
        Array.prototype.forEach.call(document.querySelectorAll('[data-pay]'), function (el) {
            var key = el.getAttribute('data-pay');
            if (!configured()) {
                el.setAttribute('href', waLink(key));
                el.setAttribute('target', '_blank');
                el.setAttribute('rel', 'noopener');
                return;
            }
            el.setAttribute('href', '#');
            el.removeAttribute('target');
            el.addEventListener('click', function (ev) { ev.preventDefault(); buy(key); });
        });
        resume(3);
    }

    window.TTH_PAY = {
        buy: buy,
        isLive: configured,
        whatsapp: waLink,
        checkout: function (key) { return configured() ? '#' : waLink(key); },
        link: function (key) { return configured() ? '#' : ''; }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wire);
    } else {
        wire();
    }
})();
