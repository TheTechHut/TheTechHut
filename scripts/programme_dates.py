#!/usr/bin/env python3
"""Keep the application dates of the internships and fellowships in data/programmes.json current.

Run every week (GitHub Actions: employer-scout.yml). Nobody edits the dates by hand:

  reader "ai"            The programme's own page is read and an AI model (the same free models as the
                         Daily Savannah: Gemini first if GEMINI_API_KEY is set, then OpenRouter) returns the
                         application window of the current or next round, with the exact words of the
                         page that give each date. Code then checks them: each quote must be on the page,
                         the date must be the one in the quote, and a quote without a year only counts if
                         that year is written on the page. A reply that fails is thrown away and the next
                         model is asked; if none passes, the dates stay as they were.
  reader "lfx"           CNCF's LFX Mentorship term pages on GitHub (one card per term), read by code.
  reader "codeforafrica" Every call on Code for Africa's fellowship page not marked [CLOSED], with the
                         deadline its own post gives, read by code.

New programmes come from two curated GitHub lists (tapaswenipathak/Open-Source-Programs and
deepanshu1422/List-Of-Open-Source-Internships-Programs), used only for names and links. Each one is judged
on its own official page: it must say it is paid, remote, still running and open to people in Africa,
with the page's own words quoted and checked. One that passes on PASSES_TO_ADD weekly runs in a row is
added to data/programmes.json; one that fails is tried again after RETRY_DAYS.

The jobs board (scripts/programmes.js, used by build_jobs_board.js) shows a programme only while
today is inside a checked window, so a closed round disappears by itself.

  OPENROUTER_API_KEY / GEMINI_API_KEY   at least one, as GitHub secrets
  python3 scripts/programme_dates.py [--only ID] [--dry-run]
"""
import argparse, datetime, html, json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import savannah_auto as sa

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'programmes.json')
UA = 'TheTechHutBot/1.0 (+https://thetechhut.co/jobs/)'
MONTHS = {m: i + 1 for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july',
                                          'august', 'september', 'october', 'november', 'december'])}
MON = r'(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?'


def month(s):
    s = s.lower().rstrip('.')
    return next(v for k, v in MONTHS.items() if k.startswith(s[:3]))


def get(url, accept='*/*'):
    h = {'User-Agent': UA, 'Accept': accept}
    if url.startswith('https://api.github.com/') and os.environ.get('GITHUB_TOKEN'):
        h['Authorization'] = 'Bearer ' + os.environ['GITHUB_TOKEN']      # Actions' own token: GitHub's API limit per repo, not per shared IP
    return sa.fetch(url, timeout=30, headers=h).decode('utf-8', 'replace')


def flat(t):
    return re.sub(r'\s+', ' ', html.unescape(t or '')).strip().lower()


def page_text(markup):
    """All visible text of a page (tables and timelines included), one space between words."""
    markup = re.sub(r'(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>', ' ', markup)
    markup = re.sub(r'(?i)<(br|/p|/li|/tr|/td|/th|/h\d|/div)[^>]*>', '\n', markup)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', markup))
    return re.sub(r'[ \t\r\f\v]+', ' ', re.sub(r'\n\s*\n+', '\n', t)).strip()


def dates_in(s):
    """(year or None, month, day) for every date written in s: 'February 15, 2026', '14 January 2027',
    'Wed, Feb 3', '2027-01-14', '3/02/2027' is not read (ambiguous)."""
    out, s = [], s.lower()
    for y, m, d in re.findall(r'\b(20\d\d)-(\d\d)-(\d\d)\b', s):
        out.append((int(y), int(m), int(d)))
    for mo, d, y in re.findall(r'\b' + MON + r'\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d\d))?', s):
        out.append((int(y) if y else None, month(mo), int(d)))
    for d, mo, y in re.findall(r'\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?' + MON + r'\b(?:,?\s+(20\d\d))?', s):
        out.append((int(y) if y else None, month(mo), int(d)))
    return out


def iso(v):
    if not isinstance(v, str) or not re.match(r'^\d{4}-\d{2}-\d{2}$', v): return None
    try:
        datetime.date.fromisoformat(v)
        return v
    except ValueError:
        return None


def verify(text, ans, today):
    """The window from a model's answer, or (None, reason). Each date needs a quote from the page that states it."""
    low = flat(text)
    win = {}
    for k in ('opens', 'closes'):
        d = iso(ans.get(k))
        if not d: continue
        q = flat(ans.get(k + '_quote') or '')
        if len(q) < 6: return None, '%s has no quote' % k
        if q not in low: return None, '%s quote is not on the page: %r' % (k, q[:80])
        y, m, dd = int(d[:4]), int(d[5:7]), int(d[8:])
        found = dates_in(q)
        if not any(fm == m and fd == dd and (fy == y or (fy is None and str(y) in low)) for fy, fm, fd in found):
            return None, '%s %s is not the date in its quote %r' % (k, d, q[:80])
        win[k] = d
        win[k + '_quote'] = ans.get(k + '_quote').strip()[:200]
    if not win.get('closes'): return None, 'no closing date found'
    t = datetime.date.fromisoformat(today)
    c = datetime.date.fromisoformat(win['closes'])
    if win.get('opens') and win['opens'] > win['closes']: return None, 'opens after it closes'
    if not (t - datetime.timedelta(days=400) <= c <= t + datetime.timedelta(days=550)):
        return None, 'closing date %s is too far from today' % win['closes']
    return win, ''


PROMPT = """Today is %(today)s. Below is the text of the official page of "%(name)s".
Find the APPLICATION window for applicants (students, interns, contributors or fellows, not mentors or
organisations) of the current round, or of the next round if the current one has closed.

Return only this JSON object:
{"opens": "YYYY-MM-DD or null", "opens_quote": "the exact words on the page that give that date",
 "closes": "YYYY-MM-DD or null", "closes_quote": "the exact words on the page that give the deadline"}

Rules: copy each quote exactly as written on the page, 6 to 25 words, including the date. If the page
gives no applicant deadline, or only dates of past rounds, use null. Never guess a year the page does not show.

PAGE TEXT:
%(text)s"""


def read_ai(p, today, key, models, log):
    text = page_text(get(p['datesUrl']))[:14000]
    if len(text) < 200: return None, 'the page has almost no text'
    why = ''
    for model in models:
        try:
            reply = sa.chat(key, model, [{'role': 'user', 'content': PROMPT % {'today': today, 'name': p['name'], 'text': text}}], waits=(20,))
            ans = sa.parse_json(reply)
        except Exception as e:
            why = '%s: %s' % (model, str(e)[:120]); log('    ' + why); continue
        win, why = verify(text, ans, today)
        if win: return win, ''
        log('    %s: %s' % (model, why))
    return None, why or 'no model answered'


def lfx_terms(readme, url):
    """LFX term README -> {'title', 'opens', 'closes'} from its 'Mentee Applications Open' row."""
    t = re.sub(r'\s+', ' ', readme)
    y = re.search(r'Dates \((20\d\d)\)', t) or re.search(r'Term \d+ - (20\d\d)', t)
    row = re.search(r'Mentee Applications Open\s*\|?\s*([^|]+?)\s+-\s+([^|]+?)\s*(?:\||$)', t)
    name = re.search(r'#\s*(Term \d+ - 20\d\d [A-Za-z]+ - [A-Za-z]+)', t) or re.search(r'(Term \d+ - 20\d\d [A-Za-z]+ - [A-Za-z]+)', t)
    if not (y and row): return None
    year = int(y.group(1))
    a, b = dates_in(row.group(1)), dates_in(row.group(2))
    if not (a and b): return None
    o = datetime.date(a[0][0] or year, a[0][1], a[0][2])
    c = datetime.date(b[0][0] or year, b[0][1], b[0][2])
    if c < o: c = datetime.date(c.year + 1, c.month, c.day)       # a window that runs over New Year
    return {'title': name.group(1) if name else '', 'opens': o.isoformat(), 'closes': c.isoformat(), 'url': url}


def read_lfx(p, today, log):
    api = 'https://api.github.com/repos/cncf/mentoring/contents/programs/lfx-mentorship'
    y0 = int(today[:4])
    calls = []
    for year in (y0, y0 + 1):
        try:
            terms = json.loads(get('%s/%d' % (api, year), 'application/vnd.github+json'))
        except Exception:
            continue
        for d in terms:
            if d.get('type') != 'dir': continue
            raw = 'https://raw.githubusercontent.com/cncf/mentoring/main/programs/lfx-mentorship/%d/%s/README.md' % (year, d['name'])
            try:
                t = lfx_terms(get(raw), d.get('html_url') or p['url'])
            except Exception as e:
                log('    %s: %s' % (d['name'], e)); continue
            if t:
                t['id'] = '%d-%s' % (year, d['name'].lower())
                t['title'] = 'LFX Mentorship %s remote open-source internship (paid)' % (t['title'] or d['name'])
                calls.append(t)
    return calls


def read_codeforafrica(p, today, log):
    listing = get(p['datesUrl'])
    calls = []
    for href, title in re.findall(r'<h2[^>]*>\s*<a href="(https://opportunities\.codeforafrica\.org/20\d\d/[^"]+)"[^>]*>(.*?)</a>', listing, re.S):
        title = sa.strip_tags(title)
        if re.search(r'\[\s*closed\s*\]|appel', title, re.I): continue          # closed, or the French copy of a call
        try:
            post = page_text(get(href))
        except Exception as e:
            log('    %s: %s' % (href, e)); continue
        m = re.search(r'deadline for (?:the )?applications? is ([^.\n]{6,40})', post, re.I)
        d = dates_in(m.group(1)) if m else []
        if not (d and d[0][0]): continue
        closes = datetime.date(*d[0]).isoformat()
        title = re.sub(r'^(call for applications( for)?( the)?:?\s*)', '', title, flags=re.I).strip()
        slug = href.rstrip('/').rsplit('/', 1)[-1][:60]
        calls.append({'id': slug, 'title': 'Code for Africa: ' + title, 'closes': closes, 'url': href})
    return calls


# --- finding new programmes ----------------------------------------------------------------------
# Two curated GitHub lists name open-source internships and link to their sites. They are used only
# to find names: every programme is judged on its own official page, never on the list's words.
LISTS = [
    'https://raw.githubusercontent.com/tapaswenipathak/Open-Source-Programs/master/README.md',
    'https://raw.githubusercontent.com/deepanshu1422/List-Of-Open-Source-Internships-Programs/master/README.md',
]
NEW_PER_RUN = 8          # official pages judged per run
PASSES_TO_ADD = 2        # weekly runs in a row a programme must pass before it is added
RETRY_DAYS = 180         # a programme that failed is judged again after this


def listed(md):
    """(name, url) for every table row '| [Name](url) | Yes | ...' marked as paid (stipend Yes)."""
    out = []
    for name, url, stipend in re.findall(r'^\|\s*\[([^\]]+)\]\((https?://[^)\s]+)\)\)?\s*\|\s*([^|]*)\|', md, re.M):
        if re.match(r'\s*yes', stipend, re.I):
            out.append((name.strip(), url.strip()))
    return out


def host(u):
    return re.sub(r'^www\.', '', (re.match(r'https?://([^/]+)', u or '') or [None, ''])[1].lower())


def pkey(name):
    n = re.sub(r'\(.*?\)', ' ', name.lower())
    return re.sub(r'[^a-z0-9]+', '', n)


PROFILE = """Below is the text of a web page that should be the official page of "%(name)s", a programme listed
as a paid open-source internship or fellowship. Today is %(today)s.

Return only this JSON object:
{"is_programme": true/false (is this page the programme's own official page?),
 "still_running": true/false (false if the page says it ended, was cancelled, sunset or paused),
 "official_name": "its name as the page writes it", "org": "who runs it",
 "kind": "internship" or "fellowship",
 "paid": true/false, "pay": "under 12 words, e.g. 'US$3,000 stipend'", "pay_quote": "exact words from the page about the pay",
 "remote": true/false, "remote_quote": "exact words from the page saying it is remote or online",
 "open_to_africa": true/false (false if only people in certain non-African countries or universities may apply),
 "who": "under 15 words: who can apply", "who_quote": "exact words from the page about who can apply"}

Copy every quote exactly as written on the page, 4 to 30 words. Use false when the page does not say.

PAGE TEXT:
%(text)s"""


def judge(name, url, today, key, models, log):
    """A programme record if its own page shows a paid, remote programme open to people in Africa; else (None, why)."""
    text = page_text(get(url))[:14000]
    if len(text) < 200: return None, 'page has almost no text'
    low, why = flat(text), ''
    for model in models:
        try:
            a = sa.parse_json(sa.chat(key, model, [{'role': 'user', 'content': PROFILE % {'name': name, 'today': today, 'text': text}}], waits=(20,)))
        except Exception as e:
            why = '%s: %s' % (model, str(e)[:100]); continue
        if not a.get('is_programme'): return None, 'not the programme\'s own page'
        if not a.get('still_running'): return None, 'the page says it has ended'
        if not (a.get('paid') and a.get('remote') and a.get('open_to_africa')):
            return None, 'not paid, remote and open to people in Africa'
        bad = [k for k in ('pay_quote', 'remote_quote', 'who_quote') if len(flat(a.get(k))) < 4 or flat(a.get(k)) not in low]
        if bad: why = '%s: quotes not on the page (%s)' % (model, ', '.join(bad)); log('    ' + why); continue
        nums = re.findall(r'\d[\d,.]*', a.get('pay') or '')
        if any(n.rstrip('.,') not in flat(a['pay_quote']) for n in nums):
            why = '%s: the pay summary has a number its quote does not' % model; log('    ' + why); continue
        kind = 'fellowship' if a.get('kind') == 'fellowship' else 'internship'
        nm = (a.get('official_name') or name).strip()[:80]
        return {'name': nm, 'org': (a.get('org') or nm).strip()[:80], 'kind': kind,
                'title': '%s remote open-source %s (paid)' % (nm, kind), 'url': url, 'datesUrl': url, 'reader': 'ai',
                'pay': (a.get('pay') or '').strip()[:80], 'who': (a.get('who') or '').strip()[:100] + '; remote',
                'location': 'Remote', 'quotes': {k: a[k][:200] for k in ('pay_quote', 'remote_quote', 'who_quote')}}, ''
    return None, why or 'no model answered'


def discover(data, today, key, models, log):
    """Find programmes in the GitHub lists, judge their pages, and add those that pass PASSES_TO_ADD weeks running."""
    shared = {'github.com', 'docs.google.com', 'sites.google.com', 'medium.com', 'gitlab.com', 'wiki.mozilla.org'}
    known_hosts = ({host(p.get('url')) for p in data['programmes']} | {host(p.get('datesUrl')) for p in data['programmes']}) - shared
    known_keys = {pkey(p['name']) for p in data['programmes']}
    cand = data.setdefault('candidates', {})
    rej = data.setdefault('rejected', {})
    found = []
    for u in LISTS:
        try:
            found += listed(get(u))
        except Exception as e:
            log('  could not read %s: %s' % (u, e))
    seen, todo = set(), []
    for name, url in found:
        k = pkey(name)
        if not k or k in seen or k in known_keys or host(url) in known_hosts: continue
        seen.add(k)
        r = rej.get(k)
        if r and (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(r['date'])).days < RETRY_DAYS: continue
        c = cand.get(k)
        if c and (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(c['last'])).days < 5: continue
        todo.append((k, name, url))
    todo.sort(key=lambda t: (t[0] not in cand, t[0]))       # programmes on probation first
    added, notes = [], []
    for k, name, url in todo[:NEW_PER_RUN]:
        try:
            rec, why = judge(name, url, today, key, models, log)
        except Exception as e:
            rec, why = None, 'page did not load: %s' % str(e)[:80]
        if not rec:
            cand.pop(k, None); rej[k] = {'name': name, 'url': url, 'date': today, 'why': why}
            notes.append('%s: left out (%s)' % (name, why)); continue
        c = cand.get(k) or {'first': today, 'passes': 0}
        c.update({'name': name, 'url': url, 'last': today, 'passes': c['passes'] + 1, 'record': rec})
        cand[k] = c
        if c['passes'] >= PASSES_TO_ADD:
            if pkey(rec['name']) in {pkey(p['name']) for p in data['programmes']}:     # two list entries, one programme
                cand.pop(k); notes.append('%s: already listed as %s' % (name, rec['name'])); continue
            rec = dict(rec); rec.pop('quotes', None)
            rec['id'] = re.sub(r'[^a-z0-9]+', '-', rec['name'].lower()).strip('-')[:40] or k
            rec['added'] = today
            data['programmes'].append(rec); cand.pop(k)
            added.append(rec); notes.append('%s: ADDED (passed %d weeks running)' % (rec['name'], PASSES_TO_ADD))
        else:
            notes.append('%s: passed (%d of %d weeks)' % (name, c['passes'], PASSES_TO_ADD))
    return added, notes


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--only'); ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--today')
    ap.add_argument('--no-discover', action='store_true', help='do not look for new programmes in the GitHub lists')
    a = ap.parse_args(argv)
    today = a.today or datetime.date.today().isoformat()
    data = json.load(open(DATA))
    key = os.environ.get('OPENROUTER_API_KEY', '')
    models = sa.pick_models(key) if (key or os.environ.get('GEMINI_API_KEY')) else []
    lines = ['## Internship and fellowship dates, %s' % today, '', '| Programme | Applications | Result |', '|---|---|---|']
    for p in data['programmes']:
        if a.only and p['id'] != a.only: continue
        print(p['name'])
        try:
            if p['reader'] == 'ai':
                if not models: raise RuntimeError('no AI key set')
                win, why = read_ai(p, today, key, models, print)
                if win:
                    win['checked'] = today; p['window'] = win; p.pop('problem', None)
                    res = 'ok'
                else:
                    p['problem'] = why; res = 'kept the last dates: ' + why
            else:
                calls = (read_lfx if p['reader'] == 'lfx' else read_codeforafrica)(p, today, print)
                p['calls'] = calls; p['checked'] = today; p.pop('problem', None)
                res = '%d call(s) read' % len(calls)
        except Exception as e:
            p['problem'] = str(e)[:200]; res = 'kept the last dates: ' + p['problem']
        w = p.get('window') or {}
        span = ', '.join('%s to %s' % (c.get('opens', '?'), c['closes']) for c in p.get('calls', [])) if 'calls' in p else \
               ('%s to %s' % (w.get('opens', '?'), w['closes']) if w.get('closes') else 'not known')
        print('  ' + res + ' | ' + span)
        lines.append('| %s | %s | %s |' % (p['name'], span, res))
    if models and not a.only and not a.no_discover:
        print('Looking for new programmes in the GitHub lists')
        added, notes = discover(data, today, key, models, print)
        for n in notes: print('  ' + n)
        lines += ['', '**New programmes:** ' + (', '.join(p['name'] for p in added) if added else 'none added this run')]
        lines += ['- ' + n for n in notes]
        for p in added:                                  # dates for the newcomers straight away
            win, why = read_ai(p, today, key, models, print)
            if win: win['checked'] = today; p['window'] = win
    data['updated'] = today
    if not a.dry_run:
        with open(DATA, 'w') as f:
            json.dump(data, f, indent=1, ensure_ascii=False); f.write('\n')
    md = '\n'.join(lines) + '\n'
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        open(os.environ['GITHUB_STEP_SUMMARY'], 'a').write(md)
    return 0


if __name__ == '__main__':
    sys.exit(main())
