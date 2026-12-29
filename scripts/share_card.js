/*
 * The 1200x630 share image (og:image) for a product page: its name and price beside
 * a real screenshot of the page.
 *
 *   python3 -m http.server 8911          in the site folder, so pages load with their CSS
 *   node scripts/share_card.js cv-blueprint
 *
 * It stops, and writes nothing, if the page's stylesheets did not load. The CV Blueprint's
 * image was once a picture of a page with no CSS. Needs Playwright.
 * After a new image, raise ?v= in the page's og:image and twitter:image: WhatsApp and
 * Facebook keep the old picture for as long as its address stays the same.
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');

const CARDS = {
  'cv-blueprint': { page: '/cv.html', shown: 'thetechhut.co/cv', title: 'The CV Blueprint', line: 'How to write a tech CV that gets past the filter, with ready-to-edit templates.', price: 'KSh 250' },
  'cv-checker': { page: '/cv-checker/', shown: 'thetechhut.co/cv-checker', title: 'Free CV checker', line: 'Paste your CV and the job advert. See the missing keywords in a second.', price: 'Free' },
};
const BASE = process.env.SITE_URL || 'http://localhost:8911';

(async () => {
  const name = process.argv[2], card = CARDS[name];
  if (!card) { console.error('Which card? ' + Object.keys(CARDS).join(', ')); process.exit(1); }
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1240, height: 1000 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
  await p.goto(BASE + card.page, { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  const styled = await p.evaluate(() => {
    const own = [...document.querySelectorAll('link[rel=stylesheet]')].filter((l) => new URL(l.href).origin === location.origin);
    const h1 = document.querySelector('h1');
    return own.length > 0 && own.every((l) => l.sheet && l.sheet.cssRules.length) && !!h1 && !/times|^serif/i.test(getComputedStyle(h1).fontFamily);
  });
  if (!styled) { console.error('The page loaded without its CSS. Nothing written.'); await b.close(); process.exit(1); }
  await p.evaluate(() => document.querySelectorAll('[class*=tour]').forEach((e) => e.remove()));
  const shot = (await p.screenshot({ type: 'jpeg', quality: 92 })).toString('base64');

  const c = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await c.goto(BASE + '/404.html');                    // same origin, so the site's own fonts and logo load
  await c.setContent(`<!doctype html><link rel="stylesheet" href="${BASE}/assets/css/thh.css"><link rel="stylesheet" href="${BASE}/assets/css/pages-v2.css"><style>
    *{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#102c4f!important;color:#fff;font-family:'Plus Jakarta Sans',Inter,sans-serif;position:relative}
    .sun{position:absolute;right:-120px;top:-160px;width:620px;height:620px;border-radius:50%;background:#0f9d78}.gold{position:absolute;right:250px;bottom:-190px;width:380px;height:380px;border-radius:50%;background:#fbb91e}
    .l{position:absolute;left:64px;top:56px;width:470px;height:518px;display:flex;flex-direction:column}
    .b{display:flex;gap:14px;align-items:center;font-weight:800;font-size:20px;line-height:1.2}.b img{width:60px;height:60px;border-radius:14px}.b small{display:block;font-weight:500;font-size:15px;color:#cfe0ec}
    h1{font-size:74px!important;line-height:1!important;letter-spacing:-.045em!important;font-weight:800!important;color:#fff!important;margin:62px 0 20px!important;font-family:'Plus Jakarta Sans',Inter,sans-serif!important;max-width:none!important}
    p{font-size:25px;line-height:1.4;color:#dbe7f0;font-weight:500}.k{margin-top:auto;align-self:flex-start;background:#fbb91e;color:#102c4f;font-weight:800;font-size:30px;border-radius:99px;padding:13px 30px;letter-spacing:-.02em}
    .w{position:absolute;left:570px;top:74px;width:820px;border-radius:20px;overflow:hidden;box-shadow:0 30px 70px rgba(4,16,34,.5);background:#fff}.w i{display:flex;height:44px;background:#e6edf0;align-items:center;gap:9px;padding:0 18px;font:600 16px Inter,sans-serif;color:#526579}
    .w i b{width:12px;height:12px;border-radius:50%;background:#b6c4cd}.w i span{background:#fff;border-radius:8px;padding:4px 14px;margin-left:10px}.w img{display:block;width:100%}</style>
    <div class="sun"></div><div class="gold"></div><div class="l"><div class="b"><img src="${BASE}/assets/img/favicon-192.png"><span>THE TECH HUT<small>A home for tech people.</small></span></div><h1>${card.title}</h1><p>${card.line}</p><div class="k">${card.price}</div></div>
    <div class="w"><i><b></b><b></b><b></b><span>${card.shown}</span></i><img src="data:image/jpeg;base64,${shot}"></div>`, { waitUntil: 'load' });
  await c.evaluate(() => document.fonts.ready); await c.waitForTimeout(500);
  const out = path.join(__dirname, '..', 'assets/img/social', name + '.jpg');
  await c.screenshot({ path: out, type: 'jpeg', quality: 88 });
  console.log('Wrote ' + out);
  await b.close();
})();
