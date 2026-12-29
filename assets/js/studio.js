/* The prompt side of /account/: post a prompt, my prompts, bought, payouts. Started by account-page.js.
 *
 * Talks to the marketplace API (worker/src/market.js) with the site's own session. A prompt being
 * written is kept in this browser (tthPromptDraft) until it is published, so nobody loses one to a
 * closed tab. Example images are shrunk here first, which also strips the location from phone photos.
 */
(function () {
  var API = 'https://api.thetechhut.co/market/', KEY = 'tthMarketSession', DRAFT = 'tthPromptDraft', SITE = 'https://thetechhut.co';
  var CATS = [['writing', 'Writing'], ['coding', 'Coding'], ['career', 'Career & CVs'], ['marketing', 'Marketing'], ['data', 'Data & analysis'], ['images', 'Images'], ['video', 'Video'], ['business', 'Business'], ['learning', 'Learning'], ['other', 'Other']];
  var MODELS = [['any', 'Any AI'], ['chatgpt', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini'], ['copilot', 'Copilot'], ['midjourney', 'Midjourney'], ['other', 'Other']];
  var MIN = 50, MAX = 20000, SHARE = 0.9, PICTURES = 3, STEPS = 4;
  var $ = function (id) { return document.getElementById(id); }, D = null, A = null, data = null, loading = null;
  var draft = blank(), step = 1, busy = 0, live = null;

  function blank() { return { id: '', title: '', desc: '', cat: '', model: 'any', price: 0, paid: false, preview: '', body: '', media: [], youtube: '' }; }
  function name(list, id) { var x = list.filter(function (c) { return c[0] === id; })[0]; return x ? x[1] : ''; }
  function kes(n) { return n > 0 ? 'KES ' + Number(n).toLocaleString('en-KE') : 'Free'; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function read(r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); }
  function post(path, body) {
    body = body || {}; body.session = get(KEY);
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(read, function () { throw new Error('Could not reach the server. Check your connection.'); })
      .then(function (j) { if (j._status === 401) { A.refresh().catch(function () {}); throw new Error('Your sign-in has ended. Sign in again.'); } return j; });
  }

  /* ---------- my prompts, bought, payouts ---------- */
  function load() {
    if (!A.signedIn()) { data = null; return Promise.resolve(); }
    if (loading) return loading;
    return (loading = post('me').then(function (j) { loading = null; if (j.user) { data = { user: j.user, mine: j.mine || [], bought: j.bought || [] }; drawLists(); drawPrice(); } })
      .catch(function (e) { loading = null; if (!data) $('mineNote').textContent = $('boughtNote').textContent = e.message; }));
  }
  function drawLists() { drawMine(); drawBought(); drawPayout(); }
  function thumb(p) {
    var t = D.el('span', 'ps-thumb', name(CATS, p.cat).charAt(0) || 'P'), src = p.media && p.media[0] ? API + 'media/' + p.media[0] : p.yt ? 'https://i.ytimg.com/vi/' + p.yt + '/mqdefault.jpg' : '';
    t.setAttribute('aria-hidden', 'true');
    if (src) { var i = D.el('img'); i.alt = ''; i.loading = 'lazy'; i.src = src; i.onerror = function () { i.remove(); }; t.appendChild(i); }
    return t;
  }
  function act(label, what, press, href) {
    var b = D.el(href ? 'a' : 'button', 'jsave', label); if (href) b.href = href; else { b.type = 'button'; b.onclick = press; }
    b.setAttribute('aria-label', label + ': ' + what); return b;
  }
  function drawMine() {
    var list = data ? data.mine : [], ul = $('mineList'), box = $('mineTiles'), up = list.filter(function (p) { return !p.hidden; });
    var sold = list.reduce(function (n, p) { return n + (p.sales || 0); }, 0);
    D.count('mine', up.length); ul.innerHTML = ''; box.innerHTML = '';
    $('mineNote').textContent = !data ? 'Loading\u2026' : ''; $('mineEmpty').hidden = !data || !!list.length; ul.closest('.panel').hidden = !list.length;
    if (list.length) [[up.length, up.length === 1 ? 'prompt live' : 'prompts live'], [sold, sold === 1 ? 'copy sold' : 'copies sold'], [up.filter(function (p) { return !(p.price > 0); }).length, 'shared for free']].forEach(function (x) { box.appendChild(D.tile(x[0], x[1])); });
    list = list.slice().sort(function (a, b) { return (b.updated || b.created || 0) - (a.updated || a.created || 0); });
    D.pageOf('mine', list, drawMine).forEach(function (p) {
      var li = D.el('li', 'ps-row'), d = D.el('div'), t = D.el(p.hidden ? 'b' : 'a', null, p.title), acts = D.el('div', 'ps-acts');
      if (!p.hidden) t.href = p.path;
      d.appendChild(t); d.appendChild(D.el('small', null, [name(CATS, p.cat) || 'Other', kes(p.price)].concat(p.sales ? p.sales + ' sold' : []).join(' \u00b7 ')));
      if (p.hidden) d.appendChild(D.el('span', 'ps-off', 'Not on the marketplace. People who bought it still have it.'));
      li.appendChild(thumb(p)); li.appendChild(d);
      acts.appendChild(act('Edit', p.title, function () { edit(p); }));
      if (!p.hidden) { acts.appendChild(act('Copy link', p.title, function () { copy(SITE + p.path, 'Link copied. Paste it where people ask you for help.'); })); acts.appendChild(act('Remove', p.title, function () { askRemove(p); })); }
      li.appendChild(acts); ul.appendChild(li);
    });
  }
  function drawBought() {
    var list = data ? data.bought : [], ul = $('boughtList'); shop = D.orders(); D.count('bought', list.length + shop); ul.innerHTML = '';
    $('boughtNote').textContent = !data ? 'Loading\u2026' : ''; $('boughtEmpty').hidden = !data || !!list.length || !!shop; ul.closest('.panel').hidden = !list.length;
    D.pageOf('bought', list.slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); }), drawBought).forEach(function (p) {
      var li = D.el('li'), d = D.el('div'), a = D.el('a', null, p.title), acts = D.el('div', 'ps-acts'); a.href = p.path; d.appendChild(a);
      d.appendChild(D.el('small', null, [name(MODELS, p.model) || 'Any AI'].concat(p.amount ? kes(p.amount) : [], p.at ? new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : []).join(' \u00b7 ')));
      acts.appendChild(act('Copy prompt', p.title, function () { copy(p.body, 'Copied. Paste it into your AI tool.'); })); acts.appendChild(act('Open', p.title, null, p.path));
      li.appendChild(d); li.appendChild(acts); ul.appendChild(li);
    });
  }
  function payout() { return (data && data.user.payout) || (A.me() && A.me().user.payout) || null; }
  function drawPayout() {
    var p = payout(); $('payCard').classList.toggle('none', !p);
    $('payBank').textContent = p ? p.bank : 'No bank account yet'; $('payNo').textContent = p ? '\u2022\u2022\u2022\u2022 ' + p.last4 : '\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022'; $('payWho').textContent = p ? p.holder || 'Your account' : 'Add one to sell. Free prompts never need it.';
    $('payTitle').textContent = p ? 'Change your account' : 'Add your account'; $('payBtn').textContent = p ? 'Save new account' : 'Save account';
  }
  var banks = false;
  function loadBanks() {
    if (banks) return; banks = true;
    var s = $('paySel');
    fetch(API + 'banks').then(read).catch(function () { return {}; }).then(function (j) {
      var list = j.banks || []; s.innerHTML = ''; banks = !!list.length;
      [{ code: '', name: list.length ? 'Choose your bank' : 'Banks could not load. Reload to try again.' }].concat(list).forEach(function (b) { var o = D.el('option', null, b.name); o.value = b.code; s.appendChild(o); });
    });
  }
  function copy(text, done) {
    var no = function () { A.note('Your browser blocked copying. Open the prompt and copy it from there.', true); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { A.note(done); }, no); else no();
  }
  var going = null;
  function askRemove(p) { going = p; $('rmWhy').textContent = '\u201c' + p.title + '\u201d leaves the marketplace straight away.' + (p.sales ? ' People who bought it keep their copy.' : ' Nobody has bought it, so it is deleted for good.'); $('rmMsg').textContent = ''; $('rmDlg').showModal(); }

  /* ---------- the composer ---------- */
  function keep() { set(DRAFT, touched() ? JSON.stringify({ uid: A.me() && A.me().user.id, step: step, d: draft }) : null); $('psOver').hidden = !touched(); }
  function touched() { return !!(draft.id || draft.title || draft.desc || draft.body || draft.preview || draft.youtube || draft.media.length); }
  function restore() {
    var s = null; try { s = JSON.parse(get(DRAFT) || 'null'); } catch (e) {}
    if (!s || !s.d) return;
    if (!A.me() || s.uid !== A.me().user.id) { set(DRAFT, null); return; }
    draft = blank(); Object.keys(draft).forEach(function (k) { if (typeof s.d[k] === typeof draft[k]) draft[k] = s.d[k]; });
    draft.media = (Array.isArray(s.d.media) ? s.d.media : []).slice(0, PICTURES); step = Math.min(STEPS, Math.max(1, +s.step || 1));
  }
  function edit(p) {
    draft = { id: p.id, title: p.title, desc: p.desc, cat: p.cat, model: p.model || 'any', price: p.price || 0, paid: p.price > 0, preview: p.preview || '', body: p.body || '', media: (p.media || []).slice(), youtube: p.yt ? 'https://youtu.be/' + p.yt : '' };
    step = 1; live = null; fill(); keep(); location.hash = '#sell';
  }
  function clear() { draft = blank(); step = 1; live = null; keep(); fill(); }

  // What is still missing, by step. The Worker checks all of this again.
  function wrong() {
    var y = draft.youtube.trim();
    return [
      draft.body.trim().length < 30 && [1, 'psBody', 'Paste the full prompt. It needs at least 30 characters.'],
      draft.title.trim().length < 5 && [2, 'psTitle', 'Give it a title of at least 5 characters.'],
      draft.desc.trim().length < 20 && [2, 'psDesc', 'Say what it does in at least 20 characters.'],
      !draft.cat && [2, 'psCats', 'Choose a category so buyers can find it.'],
      y && !/^(https?:\/\/)?([a-z]+\.)?(youtube\.com|youtu\.be)\//i.test(y) && [3, 'psYt', 'That is not a YouTube link. Paste the one from the video\u2019s Share button, or leave it empty.'],
      draft.paid && !(draft.price >= MIN && draft.price <= MAX) && [4, 'psPrice', 'Choose a price from ' + kes(MIN) + ' to ' + kes(MAX) + '.'],
      draft.paid && !payout() && [4, 'psBank', 'Add the bank account your earnings go to, or make this one free.'],
    ].filter(Boolean);
  }
  function say(text, ok) { var m = $('psMsg'); m.textContent = text || ''; m.className = 'status' + (text && !ok ? ' bad' : ''); }
  function flag(x) {
    [].forEach.call($('psForm').querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
    if (!x) { say(''); return; }
    say(x[2]); var n = $(x[1]); n.setAttribute('aria-invalid', 'true'); (n.matches('input,textarea,button,a') ? n : n.querySelector('input,a') || n).focus();
  }
  function go(to, quiet) {
    step = Math.min(STEPS, Math.max(1, to)); keep(); drawStep(); say('');
    if (quiet) return;
    var top = $('psForm').getBoundingClientRect().top; if (top < 70) window.scrollBy(0, top - 150);
    $('psStep' + step).querySelector('h2').focus({ preventScroll: true });
  }
  function drawStep() {
    var bad = wrong();
    for (var i = 1; i <= STEPS; i++) {
      $('psStep' + i).hidden = i !== step;
      var b = $('psRail').children[i - 1].firstElementChild, ok = !bad.some(function (x) { return x[0] === i; }) && (i < 3 || (i === 3 ? !!(draft.preview || draft.media.length || draft.youtube) : draft.paid || step === 4 || !!draft.id));
      b.classList.toggle('ok', ok); if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.querySelector('.sr-only').textContent = ok ? ', done' : '';
    }
    $('psBack').hidden = step === 1; $('psNext').hidden = step === STEPS; $('psGo').hidden = step !== STEPS;
    $('psGo').textContent = draft.id ? 'Save changes' : draft.paid && draft.price ? 'Publish for ' + kes(draft.price) : 'Publish for free';
    $('psGo').disabled = busy > 0; $('psNext').textContent = step === 3 && !(draft.preview || draft.media.length || draft.youtube) ? 'Skip this for now' : 'Next';
  }
  function fill() {
    $('psBody').value = draft.body; $('psTitle').value = draft.title; $('psDesc').value = draft.desc; $('psPreview').value = draft.preview; $('psYt').value = draft.youtube; $('psPrice').value = draft.price || '';
    [['cat', 'psCats'], ['model', 'psModels']].forEach(function (x) { [].forEach.call($(x[1]).querySelectorAll('input'), function (r) { r.checked = r.value === draft[x[0]]; }); });
    $('psFree').checked = !draft.paid; $('psPaid').checked = draft.paid;
    $('h-sell').textContent = draft.id ? 'Edit your prompt' : 'Post a prompt'; $('psSub').textContent = live ? '' : draft.id ? 'Changes go live as soon as you save.' : 'Four short steps. Your draft stays on this device while you write.';
    $('psOver').textContent = draft.id ? 'Stop editing' : 'Start over'; $('psOver').hidden = !touched();
    $('psWork').hidden = !!live; $('psDone').hidden = !live;
    drawBody(); drawCounts(); drawMedia(); drawPrice(); drawCard(); drawStep(); say('');
  }
  var BLANK = /\{[^{}\n]{1,60}\}/g;
  function drawBody() {
    // The same words behind the box, with the parts buyers fill in picked out.
    var hl = $('psHl'), at = 0, seen = [], m; hl.textContent = ''; BLANK.lastIndex = 0;
    while ((m = BLANK.exec(draft.body))) {
      hl.appendChild(document.createTextNode(draft.body.slice(at, m.index))); hl.appendChild(D.el('mark', null, m[0])); at = m.index + m[0].length;
      var k = m[0].slice(1, -1).trim(); if (k && seen.indexOf(k) < 0) seen.push(k);
    }
    hl.appendChild(document.createTextNode(draft.body.slice(at) + '\n '));
    var box = $('psBlanks'); box.innerHTML = '';
    box.appendChild(D.el('b', null, seen.length ? 'Buyers fill in' : 'Nothing to fill in yet.'));
    if (!seen.length) box.appendChild(document.createTextNode(' Select a part that should change, like a company name, and press \u201cMark as a blank\u201d.'));
    seen.slice(0, 12).forEach(function (k) { box.appendChild(D.el('span', null, k)); });
    if (seen.length > 12) box.appendChild(document.createTextNode(' and ' + (seen.length - 12) + ' more'));
  }
  function drawCounts() { [['psBody', 12000], ['psTitle', 90], ['psDesc', 600], ['psPreview', 400]].forEach(function (x) { $(x[0] + 'N').textContent = $(x[0]).value.length.toLocaleString('en-KE') + ' / ' + x[1].toLocaleString('en-KE'); }); }
  function drawPrice() {
    var p = draft.price, fine = p >= MIN && p <= MAX; $('psPay').hidden = !draft.paid;
    $('psKeep').textContent = fine ? kes(Math.round(p * SHARE)) : '\u2013'; $('psFee').textContent = fine ? kes(p - Math.round(p * SHARE)) : '\u2013';
    [].forEach.call($('psQuick').children, function (b) { b.setAttribute('aria-pressed', String(+b.value === p)); });
    $('psBank').hidden = !draft.paid || !!payout(); drawStep();
  }
  function drawCard() {
    var box = $('psCard'); box.innerHTML = '';
    var yt = /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([A-Za-z0-9_-]{11})/.exec(draft.youtube), src = draft.media[0] ? API + 'media/' + draft.media[0] : yt ? 'https://i.ytimg.com/vi/' + yt[1] + '/hqdefault.jpg' : '';
    if (src) { var i = D.el('img'); i.alt = ''; i.src = src; i.onerror = function () { i.remove(); }; box.appendChild(i); }
    var top = D.el('div', 'top'); top.appendChild(D.el('span', null, name(CATS, draft.cat) || 'Category')); top.appendChild(D.el('em', null, kes(draft.paid ? draft.price : 0))); box.appendChild(top);
    box.appendChild(D.el('h3', draft.title ? null : 'ghost', draft.title || 'Your title goes here')); box.appendChild(D.el('p', draft.desc ? null : 'ghost', draft.desc || 'What it does, in your words. This is what makes people open it.'));
    box.appendChild(D.el('small', null, 'by ' + (A.me() ? A.me().user.name : 'you') + ' \u00b7 ' + (name(MODELS, draft.model) || 'Any AI')));
  }
  function drawMedia() {
    var box = $('psPics'); box.innerHTML = '';
    draft.media.forEach(function (k, n) {
      var f = D.el('figure'), i = D.el('img'), x = D.el('button', null, '\u00d7'); i.src = API + 'media/' + k; i.alt = 'Example image ' + (n + 1); x.type = 'button'; x.setAttribute('aria-label', 'Remove example image ' + (n + 1));
      x.onclick = function () { draft.media.splice(n, 1); changed(); drawMedia(); }; f.appendChild(i); f.appendChild(x);
      if (!n) f.appendChild(D.el('figcaption', null, 'On the card')); box.appendChild(f);
    });
    for (var u = 0; u < busy; u++) box.appendChild(D.el('figure', 'busy', 'Uploading\u2026'));
    $('psDrop').hidden = draft.media.length + busy >= PICTURES;
  }
  function changed() { live = null; keep(); drawCard(); drawStep(); }

  function shrink(file) {
    return new Promise(function (yes, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b && b.type === 'image/webp') return yes(b); c.toBlob(function (j) { j ? yes(j) : no(new Error('')); }, 'image/jpeg', 0.85); }, 'image/webp', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('')); }; img.src = url;
    });
  }
  function pictures(files) {
    var target = draft; say('');
    files = [].filter.call(files || [], function (f) { return /^image\//.test(f.type); }).slice(0, Math.max(0, PICTURES - draft.media.length - busy));
    busy += files.length; drawMedia(); drawStep();
    files.reduce(function (p, f) {
      return p.then(function () {
        return shrink(f).catch(function () { throw new Error('Could not read that image. Try a JPG or PNG.'); }).then(function (b) {
          var fd = new FormData(); fd.append('session', get(KEY) || ''); fd.append('file', b, 'image');
          return fetch(API + 'upload', { method: 'POST', body: fd }).then(read, function () { throw new Error('Could not reach the server. Check your connection.'); });
        }).then(function (j) { if (!j.key) throw new Error(j.error === 'signin' ? 'Your sign-in has ended. Sign in again.' : j.error || 'Could not upload that image.'); if (target === draft && draft.media.length < PICTURES) draft.media.push(j.key); })
          .catch(function (e) { say(e.message); }).then(function () { busy--; keep(); drawMedia(); drawCard(); drawStep(); });
      });
    }, Promise.resolve());
  }

  function publish() {
    var x = wrong()[0]; if (x) { go(x[0], true); flag(x); return; }
    var b = $('psGo'), was = b.textContent, isNew = !draft.id; b.disabled = true; b.textContent = isNew ? 'Publishing\u2026' : 'Saving\u2026'; say('');
    var body = { title: draft.title, desc: draft.desc, cat: draft.cat, model: draft.model, preview: draft.preview, body: draft.body, price: draft.paid ? draft.price : 0, media: draft.media, youtube: draft.youtube };
    if (draft.id) body.id = draft.id;
    post('save', body).then(function (j) {
      b.disabled = false; b.textContent = was;
      if (j.error === 'payout') { say(j.message); $('psBank').hidden = false; return; }
      if (!j.prompt) { say(j.error || 'Could not save. Try again.'); return; }
      var p = j.prompt; clear(); live = p; fill();
      $('doneTitle').textContent = isNew ? 'It\u2019s live.' : 'Changes saved.'; $('psShare').hidden = $('doneView').hidden = !!p.hidden; $('doneWhat').textContent = p.hidden ? 'People who bought \u201c' + p.title + '\u201d see your changes. It is still off the marketplace.' : '\u201c' + p.title + '\u201d is on the marketplace' + (isNew ? '. We have emailed you the link too.' : ' with your changes.');
      var url = SITE + p.path, text = p.title + (p.price > 0 ? '' : ' (free)') + ': an AI prompt I made on The Tech Hut'; $('doneUrl').value = url; $('doneView').href = p.path;
      $('doneWa').href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url); $('doneX').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url); $('doneIn').href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url);
      window.scrollTo(0, 0); $('doneTitle').focus({ preventScroll: true }); load();
    }).catch(function (e) { b.disabled = false; b.textContent = was; say(e.message); });
  }

  function pills(id, group, list) {
    list.forEach(function (c) { var l = D.el('label'), r = D.el('input'); r.type = 'radio'; r.name = group; r.value = c[0]; l.appendChild(r); l.appendChild(D.el('span', null, c[1])); $(id).appendChild(l); });
    $(id).addEventListener('change', function (e) { draft[group === 'psCat' ? 'cat' : 'model'] = e.target.value; $(id).removeAttribute('aria-invalid'); changed(); say(''); });
  }
  function init(d) {
    D = d; A = d.A;
    pills('psCats', 'psCat', CATS); pills('psModels', 'psModel', MODELS);
    [['psBody', 'body'], ['psTitle', 'title'], ['psDesc', 'desc'], ['psPreview', 'preview'], ['psYt', 'youtube']].forEach(function (x) {
      $(x[0]).addEventListener('input', function () { draft[x[1]] = this.value; this.removeAttribute('aria-invalid'); if (x[1] === 'body') drawBody(); drawCounts(); changed(); say(''); });
    });
    $('psMark').onclick = function () {
      var t = $('psBody'), a = t.selectionStart, z = t.selectionEnd, words = t.value.slice(a, z), clean = words.trim().replace(/[{}\n]+/g, ' ').slice(0, 60) || 'your detail', put = words.replace(words.trim(), '') === words ? '{' + clean + '}' : words.replace(words.trim(), function () { return '{' + clean + '}'; });
      t.focus(); t.setRangeText(put, a, z, 'select'); a += put.indexOf('{') + 1; t.setSelectionRange(a, a + clean.length);      // ready to be renamed
      t.dispatchEvent(new Event('input', { bubbles: true }));
    };
    $('psFirst').onclick = function () {
      var s = draft.body.trim().slice(0, 260); if (!s) { say('Paste your prompt in step 1 first.'); return; }
      if (draft.body.trim().length > 260) s = s.replace(/\s+\S*$/, '') + '\u2026';
      $('psPreview').value = s; $('psPreview').dispatchEvent(new Event('input')); $('psPreview').focus(); $('psPreview').setSelectionRange(0, 0); $('psPreview').scrollTop = 0;
    };
    $('psFiles').addEventListener('change', function () { var f = [].slice.call(this.files); this.value = ''; pictures(f); });
    var drop = $('psDrop');
    ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('over'); if (n === 'drop') pictures(e.dataTransfer.files); }); });
    [100, 250, 500, 1000].forEach(function (n) { var b = D.el('button', null, kes(n)); b.type = 'button'; b.value = n; b.onclick = function () { draft.price = n; $('psPrice').value = n; $('psPrice').removeAttribute('aria-invalid'); drawPrice(); changed(); }; $('psQuick').appendChild(b); });
    $('psPrice').addEventListener('input', function () { draft.price = Math.round(Number(this.value)) || 0; this.removeAttribute('aria-invalid'); drawPrice(); changed(); say(''); });
    [['psFree', false], ['psPaid', true]].forEach(function (x) { $(x[0]).addEventListener('change', function () { draft.paid = x[1]; if (x[1] && !draft.price) { draft.price = 250; $('psPrice').value = 250; } say(''); drawPrice(); changed(); }); });
    [].forEach.call($('psRail').children, function (li, i) { li.firstElementChild.onclick = function () { go(i + 1); }; });
    $('psBack').onclick = function () { go(step - 1); };
    $('psForm').addEventListener('submit', function (e) {        // Next, Publish, or Enter in a box
      e.preventDefault(); if (step === STEPS) { publish(); return; }
      var x = wrong().filter(function (w) { return w[0] === step; })[0]; flag(x); if (!x) go(step + 1);
    });
    $('psOver').onclick = function () { var was = draft.id; if (!was && !window.confirm('Clear this draft and start again?')) return; clear(); if (was) location.hash = '#mine'; };
    $('doneCopy').onclick = function () { copy($('doneUrl').value, 'Link copied.'); }; $('doneMore').onclick = function () { clear(); $('h-sell').focus(); };
    $('rmNo').onclick = function () { $('rmDlg').close(); };
    $('rmForm').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('rmYes'); b.disabled = true;
      post('delete', { id: going.id }).then(function (j) { b.disabled = false; if (!j.ok) { $('rmMsg').textContent = j.error || 'Could not remove it. Try again.'; return; } $('rmDlg').close(); if (draft.id === going.id) clear(); A.note('Removed from the marketplace.'); load(); }, function (x) { b.disabled = false; $('rmMsg').textContent = x.message; });
    });
    $('payForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, b = $('payBtn'); b.disabled = true; D.status('payMsg', 'Checking the account with Paystack\u2026');
      post('payout', { bank: f.bank.value, account: f.account.value }).then(function (j) {
        b.disabled = false; if (!j.user) { D.status('payMsg', j.error || 'Could not save that account.', true); return; }
        f.account.value = ''; if (data) data.user = j.user; drawPayout(); drawPrice(); D.status('payMsg', 'Saved. You can sell paid prompts now.'); $('payBackTo').hidden = !(touched() && draft.paid); A.refresh().catch(function () {});
      }, function (x) { b.disabled = false; D.status('payMsg', x.message, true); });
    });
  }
  window.TTHStudio = {
    init: init, load: load, bought: function () { drawBought(); },
    // Called when a member is on screen, and again whenever a section opens.
    ready: function () { restore(); fill(); drawLists(); load(); },
    shown: function (v) { if (v === 'payouts') { loadBanks(); $('payBackTo').hidden = true; } if (v === 'mine' || v === 'bought') load(); if (v === 'sell') { if (live) live = null; fill(); } },
    gone: function () { data = null; draft = blank(); step = 1; live = null; },     // the kept draft stays: a sign-in that ends must not cost them their writing
    wipe: function () { set(DRAFT, null); },
  };
})();
