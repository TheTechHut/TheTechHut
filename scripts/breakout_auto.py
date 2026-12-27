#!/usr/bin/env python3
"""Write breakout articles automatically (GitHub Actions: breakout-articles.yml).

The Daily Savannah leaves a breakout draft for each evergreen article idea
(blog/daily/_src/drafts/breakout/<date>-<slug>.md: a title, keywords and an
outline of headings with TODO under each). This script turns the oldest-pending
drafts into finished, scheduled articles:

  1. Research (code). Read the sources the edition cited, plus the edition itself,
     and keep their text so every fact can be checked.
  2. Write (free model on OpenRouter). The model returns JSON: SEO fields, an intro,
     one section per outline heading, three quick answers and the sources it used.
  3. Check (code). Every number and quote must be in the source text, links must be
     to sources or to thetechhut.co, lengths must fit. Problems go back once.
  4. Schedule. The draft is marked written, scripts/breakout_to_post.py builds the
     page, and it is dated on the first day with room (ARTICLES_PER_DAY, default 3).

With --news it first writes the day's news article: the Savannah's biggest story from another
African country or the wider world (a draft with `kind: news`, left by today's edition). It needs
at least two outlets that can be read, it goes live the same evening instead of joining the
queue, and a news draft that was not written on its day is never picked up later.

Photos follow the house rule: Africa. With UNSPLASH_ACCESS_KEY the Unsplash API
suggests 3 photos (search always names Africa) and the article credits the
photographer; otherwise data/savannah-images.json is used.

    OPENROUTER_API_KEY=... python3 scripts/breakout_auto.py --count 1 --report /tmp/r.json
    python3 scripts/breakout_auto.py --news --count 1    # today's news article, then one from the queue
    python3 scripts/breakout_auto.py --list            # show the pending drafts, write nothing
"""
import argparse, datetime, html, json, os, re, subprocess, sys, tempfile, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import publish_scheduled
import savannah_auto as sa

ROOT = sa.ROOT
DRAFTS = os.path.join(ROOT, 'blog', 'daily', '_src', 'drafts', 'breakout')
SCHED = os.path.join(ROOT, 'blog', '_src', 'scheduled')
EDS = sa.EDS
CATS = {'Fintech': 'Fintech', 'Careers': 'Careers', 'AI': 'AI'}
NEWS_CATS = dict(CATS, News='News')
PHOTO_TOPIC = {'Fintech': 'FINTECH', 'AI': 'AI', 'Careers': 'CAREERS', 'News': 'WORLD'}
SMALL = {str(i) for i in range(0, 11)}

STYLE = """You write evergreen explainers for The Tech Hut (thetechhut.co), read by Kenyan developers, students and
tech workers on their phones.

Rules:
- Use ONLY facts in the source texts you are given. Never add numbers, prices, dates, names, phone codes or quotes
  that are not in them. If a source does not say something the outline asks for, say plainly that it is not public yet.
- Copy numbers exactly as the source gives them. Attribute claims ("Safaricom says").
- Plain words, UK spelling, short sentences, one idea per sentence. No hype, no exclamation marks, no emojis.
- Never use: game-changer, revolutionise, delve, landscape, seamless, cutting-edge, groundbreaking, in today's.
- Write in your own words. Never copy more than 8 words in a row from a source except a short attributed quote.
- Markdown only: paragraphs, "- " lists, "1. " lists, | tables |, **bold** for key facts, [text](url) links.
  No headings inside sections, no HTML, no images.
- Link only to the source URLs given or to thetechhut.co pages.
- Photos must reflect Africa: the photo_query names Africa, Kenya or a Kenyan place.
- Prefer official sources for rules, fees and how-to steps. Use The Tech Hut's own data (jobs board, remote scan,
  hackathon list) where it fits: it is original and readers cannot find it elsewhere. Say it is The Tech Hut's data.
- List in "gaps" every fact the outline needs that no source gives. Do not fill a gap from memory.
- Never tell the reader what the sources leave out ("the reports do not detail...", "no figures were
  published for..."). Put that in "gaps" only, and write the article around what the sources do say.
Return only one JSON object, no other text."""

SCHEMA = """{
 "seo_title": "max 60 characters, for the browser tab",
 "description": "140-160 characters for search results",
 "standfirst": "one or two sentences under the headline, max 220 characters",
 "category": "Fintech | Careers | AI",
 "label": "category, a short topic, e.g. 'Fintech &middot; Payments'",
 "intro": "one paragraph of 50-90 words answering the headline directly, with 2-4 **bold** key facts",
 "sections": [ {"heading": "the outline heading", "markdown": "80-250 words"} ],   // one per outline heading, same order
 "quick_answers": [ {"q": "a question Kenyans search for?", "a": "one or two sentences"} ],   // exactly 3
 "sources": ["S1", "S3"],          // the ids you used
 "photo_query": "2-5 words for a stock photo that shows Africa",
 "alt": "what a good photo for this article would show, max 90 characters",
 "gaps": ["each fact a reader would need that NO source gives, e.g. 'Bolt Plus cancellation fees'"]
}"""


NEWS_STYLE = """You write the longer news article of the day for The Tech Hut (thetechhut.co). Readers are developers,
students and tech workers across Africa, reading on their phones.

Rules:
- Use ONLY facts in the source texts you are given. Never add numbers, dates, names or quotes that are not in them.
- Start with what happened, who did it, where and when. Then the background, then what it means for people in Africa.
- Compare the outlets: where they give different figures, say so and name them. Do not follow one source's order.
- Copy numbers exactly as the source gives them. Attribute claims ("the regulator says", "TechCabal reports").
- A person who is accused or arrested has not been found guilty: say "accused of" or "police allege".
- Plain words, UK spelling, short sentences, one idea per sentence. No hype, no exclamation marks, no emojis.
- Never use: game-changer, revolutionise, delve, landscape, seamless, cutting-edge, groundbreaking, in today's.
- Write in your own words. Never copy more than 8 words in a row from a source except a short attributed quote.
- Some sources are in French or Portuguese. Write in English, and never put a translated sentence in quotation marks.
- Markdown only: paragraphs, "- " lists, "1. " lists, | tables |, **bold** for key facts, [text](url) links.
  No headings inside sections, no HTML, no images. Link only to the source URLs given or to thetechhut.co pages.
- Photos must reflect Africa: the photo_query names Africa or the African country or city in the story.
- List in "gaps" every fact a reader would want that no source gives. Do not fill a gap from memory, and never tell
  the reader what the sources leave out.
Return only one JSON object, no other text."""


def is_news(d):
    return d['meta'].get('kind') == 'news'


def news_draft(today):
    """Today's news brief, or yesterday's if the edition went out around midnight; None when there is none to write."""
    days = {today.isoformat(), (today - datetime.timedelta(days=1)).isoformat()}
    todo = [d for d in pending(news=True) if is_news(d) and d['file'][:10] in days]
    return todo[-1] if todo else None


def news_research(d, log=print):
    """The outlets that reported the story, then earlier editions on the same topic for background."""
    srcs = []
    for u in d['meta'].get('sources') or []:
        t = fetch_text(u, log, limit=8000)
        src = next((s for s in sa.SOURCES if s['base'].split('//')[1].replace('www.', '') in u), None)
        if src and src['lang'] != 'en': t = sa.ns.english_numbers(t)
        if len(t) >= 300:
            srcs.append(dict(outlet=src['name'] if src else re.sub(r'^https?://(www\.)?', '', u).split('/')[0], url=u, title=d['meta'].get('title', ''), text=t))
    outlets = len({s['outlet'] for s in srcs})
    seen = {s['url'] for s in srcs}
    srcs += [s for s in archive_sources(d, n=2, log=log) if s['url'] not in seen]
    for i, s in enumerate(srcs[:8], 1): s['sid'] = 'S%d' % i
    return {s['sid']: s for s in srcs[:8]}, outlets


def front(path):
    s = open(path).read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', s, re.S)
    meta = {}
    for l in m.group(1).split('\n'):
        k, _, v = l.partition(': ')
        meta[k] = json.loads(v) if v.startswith(('"', '[')) else v
    return meta, m.group(1), m.group(2)


def pending(rewrite='', only='', news=False):
    """Drafts still to write. With rewrite=<file>, that draft even if written (a /source rewrite),
    as long as its article is not live yet. Drafts that failed their checks (status: failed-checks)
    are skipped, so one bad draft does not block the queue, unless named with only=<file>.
    News briefs (kind: news) are for their own day, so the queue leaves them out unless news=True or named."""
    sched = {x['slug'] for x in json.load(open(os.path.join(SCHED, 'schedule.json')))}
    out = []
    for f in sorted(os.listdir(DRAFTS)):
        if not f.endswith('.md'): continue
        meta, _, body = front(os.path.join(DRAFTS, f))
        live = os.path.exists(os.path.join(ROOT, 'blog', meta.get('slug', '_'), 'index.html'))
        if f == rewrite:
            if live: continue
        elif meta.get('status') == 'written' or meta.get('slug') in sched or live:
            continue
        elif meta.get('status') == 'failed-checks' and f != only:
            continue
        elif meta.get('kind') == 'news' and not news and f != only:
            continue
        outline = [h for h in re.findall(r'^## (.+)$', body, re.M) if h.strip().lower() != 'quick answers']
        out.append(dict(file=f, meta=meta, outline=outline))
    return out


STOP = {'kenya', 'kenyan', 'kenyans', 'with', 'what', 'your', 'from', 'that', 'this', 'how', 'and', 'the', 'for', 'jobs',
        'explained', 'guide', 'apply', 'means', 'what', 'into', 'about', '2026', '2027', 'more', 'does', 'they'}


def topic_words(d):
    m = d['meta']
    return sa.words(m.get('title', '') + ' ' + ' '.join(m.get('target_keywords', [])) + ' ' + ' '.join(d['outline'])) - STOP


def fetch_text(url, log=print, limit=5000):
    try:
        return sa.text_of(sa.fetch(url).decode('utf-8', 'replace'), limit=limit)
    except Exception as e:
        log('  could not read %s: %s' % (url, e))
        return ''


def archive_sources(d, n=4, log=print):
    """The same topic in earlier Daily Savannah editions: the edition's own summary plus the article it cited."""
    own = d['file'][:10]
    kw = topic_words(d)
    hits = []
    for path in sa.past_editions():
        date = os.path.basename(path)[:10]
        if date == own: continue
        ed = re.sub(r'<script.*?</script>', '', open(path).read(), flags=re.S)
        slug = re.search(r'"slug":\s*"([a-z0-9-]+)"', open(path).read())
        page = '%s/blog/daily/%s/' % (sa.SITE, date + ('-' + slug.group(1) if slug else ''))
        for block in re.findall(r'<article class="(?:lead|story)">(.*?)</article>', ed, re.S):
            text = sa.strip_tags(block)
            score = len(kw & sa.words(text))
            if score >= 3:
                links = re.findall(r'<a href="(https?://[^"]+)"[^>]*>([^<]+)</a>', block)
                hits.append((score, date, page, text, links))
    hits.sort(key=lambda h: (-h[0], h[1]))
    out, seen = [], set()
    for score, date, page, text, links in hits:
        if date in seen: continue
        seen.add(date)
        out.append(dict(outlet='The Daily Savannah, %s' % date, url=page, title='The Daily Savannah, %s' % date, text=text))
        if links and len(out) < n * 2:
            url, outlet = links[0]
            t = fetch_text(url, log)
            if len(t) >= 300:
                out.append(dict(outlet=html.unescape(outlet), url=url, title=outlet, text=t))
        if len(seen) >= n: break
    return out


def own_data(d, today):
    """Numbers only The Tech Hut has: the jobs board, the remote scan and the hackathon list."""
    out = []
    text = (d['meta'].get('title', '') + ' ' + ' '.join(d['meta'].get('target_keywords', []))).lower()
    kw = sa.words(text) - STOP          # title and keywords only: outline words are too generic for job titles
    snaps = sorted(f for f in os.listdir(os.path.join(ROOT, 'data', 'snapshots')) if f.endswith('.json')) \
        if os.path.isdir(os.path.join(ROOT, 'data', 'snapshots')) else []
    if snaps:
        snap = json.load(open(os.path.join(ROOT, 'data', 'snapshots', snaps[-1])))
        roles = snap.get('roles', [])
        match = [r for r in roles if kw & sa.words(r.get('title', ''))]
        if len(match) >= 3:
            ke = [r for r in match if re.search(r'kenya|nairobi|mombasa|kisumu', r.get('location', ''), re.I)]
            top = {}
            for r in match: top[r['company']] = top.get(r['company'], 0) + 1
            lines = ['The Tech Hut jobs board snapshot for %s read %d open roles from employers\' own hiring systems.'
                     % (snap.get('date'), snap.get('count', len(roles))),
                     '%d of those roles have titles matching this topic; %d of them are based in Kenya.' % (len(match), len(ke)),
                     'Employers with the most matching roles: %s.' % ', '.join('%s (%d)' % kv for kv in sorted(top.items(), key=lambda x: -x[1])[:5]),
                     'Examples: %s.' % '; '.join('%s at %s (%s)' % (r['title'].strip(), r['company'], (r.get('location') or '')[:40]) for r in (ke or match)[:5])]
            out.append(dict(outlet='The Tech Hut jobs board', url=sa.SITE + '/jobs/', title='Jobs board snapshot %s' % snap.get('date'),
                            text=' '.join(lines)))
    rs = os.path.join(ROOT, 'data', 'remote-summary.json')
    if 'remote' in text and os.path.exists(rs):
        r = json.load(open(rs))
        out.append(dict(outlet='The Tech Hut remote scan', url=sa.SITE + '/remote/', title='Remote roles open to Kenya',
                        text='On %s The Tech Hut scanned %d remote roles and found %d open to people in Kenya, at %d companies. '
                             'Companies with the most eligible roles: %s.' % (
                                 r.get('updated'), r.get('roles_scanned', 0), r.get('role_count', 0), r.get('company_count', 0),
                                 ', '.join('%s (%d)' % (c['company'], c.get('eligible', 0)) for c in r.get('companies', [])[:5]))))
    hk = os.path.join(ROOT, 'data', 'hackathons.json')
    if re.search(r'hackathon|prize|pitch|startup', text) and os.path.exists(hk):
        h = json.load(open(hk))
        live = [x for x in h.get('hackathons', []) if (x.get('deadline') or '') >= today.isoformat()]
        out.append(dict(outlet='The Tech Hut hackathon list', url=sa.SITE + '/hackathons/', title='Open hackathons',
                        text='The Tech Hut lists %d hackathons still open on %s. Examples: %s.' % (
                            len(live), today.isoformat(),
                            '; '.join('%s (%s, closes %s)' % (x.get('title', ''), x.get('prize') or 'no cash prize listed', x.get('deadline'))
                                      for x in sorted(live, key=lambda x: x.get('deadline', ''))[:5]))))
    return out


# Official pages read when a draft's topic matches. Homepages and how-to pages of the bodies that set the rules.
OFFICIAL = [
    (r'\bkra\b|etims|itax|\btax', ['https://www.kra.go.ke/']),
    (r'helb|tefa|student loan', ['https://www.helb.co.ke/']),
    (r'internship|public service|\bpsc\b|kmtc', ['https://www.publicservice.go.ke/']),
    (r'kenya power|kplc|power rationing', ['https://www.kplc.co.ke/careers']),
    (r'\bcbk\b|central bank|digital lender|payment bill', ['https://www.centralbank.go.ke/']),
    (r'\bcma\b|money market|unit trust|\bnse\b|shares|\bipo\b|\betf\b', ['https://www.cma.or.ke/']),
    (r'data protection|odpc|privacy|personal data|age verification', ['https://www.odpc.go.ke/']),
    (r'safaricom|m-pesa|mpesa|fuliza', ['https://www.safaricom.co.ke/']),
    (r'communications authority|broadband|home internet|internet bill', ['https://www.ca.go.ke/']),
    (r'kenic|\.ke domain', ['https://kenic.or.ke/']),
]


def official_sources(d, log=print):
    text = (d['meta'].get('title', '') + ' ' + ' '.join(d['meta'].get('target_keywords', [])) + ' ' + ' '.join(d['outline'])).lower()
    out = []
    for pat, urls in OFFICIAL:
        if re.search(pat, text):
            for u in urls:
                t = fetch_text(u, log)
                if len(t) >= 300:
                    out.append(dict(outlet='Official: ' + re.sub(r'^https?://(www\.)?', '', u).split('/')[0], url=u, title=u, text=t))
    return out[:3]


def research(d, log=print, extra=(), today=None):
    """Sources, in order: the stories the edition cited, the edition, any URLs you supplied, official pages,
    the same topic in earlier editions, and The Tech Hut's own data."""
    date = d['file'][:10]
    path = os.path.join(EDS, date + '.html')
    srcs = []
    if os.path.exists(path):
        ed = open(path).read()
        seen = set()
        links = re.findall(r'<a href="(https?://[^"]+)"[^>]*>([^<]+)</a>', ed)
        kw = sa.words(d['meta'].get('title', '') + ' ' + ' '.join(d['meta'].get('target_keywords', [])))
        # stories closest to the breakout's topic first
        def score(u):
            block = ed[max(0, ed.find(u) - 1500):ed.find(u)]
            return -len(kw & sa.words(block))
        for url, outlet in sorted(links, key=lambda x: score(x[0])):
            if url in seen or len(srcs) >= 6: continue
            seen.add(url)
            try:
                text = sa.text_of(sa.fetch(url).decode('utf-8', 'replace'), limit=5000)
            except Exception as e:
                log('  could not read %s: %s' % (url, e)); continue
            if len(text) < 300: continue
            srcs.append(dict(outlet=html.unescape(outlet), url=url, title=outlet, text=text))
        edition_text = sa.strip_tags(re.sub(r'<script.*?</script>', '', ed, flags=re.S))
        srcs.append(dict(outlet='The Daily Savannah', url=sa.SITE + d['meta'].get('source_edition', '/blog/daily/'),
                         title='The Daily Savannah, %s' % date, text=edition_text[:5000]))
    for u in extra:
        t = fetch_text(u, log, limit=8000)
        if len(t) >= 200:
            srcs.append(dict(outlet=re.sub(r'^https?://(www\.)?', '', u).split('/')[0], url=u, title=u, text=t, supplied=True))
        else:
            log('  supplied source %s gave no readable text' % u)
    srcs += official_sources(d, log)
    srcs += archive_sources(d, log=log)
    srcs += own_data(d, today or datetime.date.today())
    seen, uniq = set(), []
    for s in srcs:
        if s['url'] in seen and not s['url'].startswith(sa.SITE): continue
        seen.add(s['url']); uniq.append(s)
    srcs = uniq[:14]
    for i, s in enumerate(srcs, 1):
        s['sid'] = 'S%d' % i
    return {s['sid']: s for s in srcs}


def prompt(d, srcs, today):
    m = d['meta']
    schema = SCHEMA
    if is_news(d):
        schema = (SCHEMA.replace('"Fintech | Careers | AI"', '"News | Fintech | Careers | AI"').replace("'Fintech &middot; Payments'", "'News &middot; Nigeria'")
                  .replace('80-250 words', '80-280 words').replace('Kenyans search for', 'readers in Africa search for'))
    lines = ['### %s | %s | %s\n%s' % (k, s['outlet'], s['url'], s['text'][:3500]) for k, s in srcs.items()]
    return ('Article title: %s\nSearch intent: %s\nTarget keywords: %s\nOutline headings (keep them, in order): %s\n'
            'Today: %s\n\nJSON shape:\n%s\n\nSources (cite by id; link with their URL):\n\n%s'
            % (m.get('title'), m.get('search_intent'), ', '.join(m.get('target_keywords', [])),
               ' | '.join(d['outline']), today.strftime('%-d %B %Y'), schema, '\n\n'.join(lines)))


# Rounded numbers: shared with the Daily Savannah checker (savannah_auto.py).
SCALE, VAL, values, rounded_from = sa.SCALE, sa.VAL, sa.values, sa.rounded_from


def check(art, d, srcs, today):
    issues, warns = [], []
    I, W = issues.append, warns.append
    try:
        secs, qa = art['sections'], art['quick_answers']
    except (KeyError, TypeError) as e:
        return ['missing field %s' % e], []
    pool = sa._num(' '.join(s['text'] + ' ' + s['title'] for s in srcs.values()))
    lowpool = re.sub(r'\W+', ' ', ' '.join(s['text'] for s in srcs.values())).lower()
    free = SMALL | {str(today.year), str(today.year + 1), str(today.year - 1)}
    vals = values(' '.join(s['text'] + ' ' + s['title'] for s in srcs.values()))
    urls = {s['url'] for s in srcs.values()}
    texts = [('intro', art.get('intro', ''))] + [('section "%s"' % x.get('heading', '?'), x.get('markdown', '')) for x in secs] + \
            [('quick answer', q.get('q', '') + ' ' + q.get('a', '')) for q in qa] + \
            [('description', art.get('description', '')), ('standfirst', art.get('standfirst', ''))]
    for where, t in texts:
        plain = re.sub(r'\]\([^)]*\)', ']', t)                       # numbers inside link URLs don't count
        for n, word in VAL.findall(sa._num(plain)):
            if n not in free and n not in pool and not rounded_from(n, word, vals):
                I('%s: the number %s is not in the sources' % (where, n))
        for q in re.findall(r'[“"]([^”"]{25,})[”"]', plain):
            if re.sub(r'\W+', ' ', q).lower().strip() not in lowpool:
                I('%s: quote not found in the sources: "%s"' % (where, q[:60]))
        for u in re.findall(r'\]\(([^)\s]+)\)', t):
            if not (u in urls or u.startswith('/') or u.startswith(sa.SITE)):
                I('%s: link to %s is not one of the sources' % (where, u))
        if re.search(r'<[a-z/][^>]*>|^#', t, re.M): I('%s: contains HTML or a heading' % where)
        if 'TODO' in t: I('%s: still says TODO' % where)
        for b in sa.BANNED:
            if b in t.lower(): W('%s: avoid "%s"' % (where, b))
    heads = [x.get('heading', '').strip().lower() for x in secs]
    want = [h.strip().lower() for h in d['outline']]
    if heads != want: W('section headings differ from the outline: %s' % ' | '.join(x.get('heading', '') for x in secs))
    words = sum(len(t.split()) for _, t in texts[:len(secs) + 1])
    news = is_news(d)
    if news:
        reports = ' '.join(s['text'] for s in srcs.values() if not s['url'].startswith(sa.SITE))
        for where, t in texts[:len(secs) + 1]:
            copied = sa.lifted(re.sub(r'\]\([^)]*\)', ']', t), reports)
            if copied: I('%s: copies a source word for word ("%s..."); say it in your own words' % (where, copied[:70]))
    if news and not 400 <= words <= 1400: I('the article is %d words (aim for 500-1000)' % words)
    if not news and not 500 <= words <= 1900: I('the article is %d words (aim for 700-1500)' % words)
    if len(qa) != 3: I('%d quick answers (need 3)' % len(qa))
    if len(art.get('seo_title', '')) > 62: I('seo_title is %d characters (max 60)' % len(art.get('seo_title', '')))
    if not 120 <= len(art.get('description', '')) <= 170: I('description is %d characters (aim 140-160)' % len(art.get('description', '')))
    if len(art.get('standfirst', '')) > 260: W('standfirst is long')
    cats = NEWS_CATS if news else CATS
    if art.get('category') not in cats: I('category %r is not one of %s' % (art.get('category'), ', '.join(cats)))
    if not [s for s in art.get('sources', []) if s in srcs]: I('no valid sources listed')
    return issues, warns


def to_markdown(art, srcs, today):
    out = [art['intro'].strip(), '']
    for x in art['sections']:
        out += ['## ' + x['heading'].strip(), '', x['markdown'].strip(), '']
    out += ['## Quick answers', '']
    for q in art['quick_answers']:
        qq = q['q'].strip()
        out += ['**%s** %s' % (qq if qq.endswith('?') else qq + '?', q['a'].strip()), '']
    out += ['_Last checked %s. Figures can change; check the sources below for the latest._' % today.strftime('%-d %B %Y'), '']
    used = [srcs[s] for s in art.get('sources', []) if s in srcs]
    out += ['**Sources:** ' + ' · '.join('[%s](%s)' % (s['outlet'], s['url']) for s in used), '']
    return '\n'.join(out)


def mark_written(d, md_body, today):
    path = os.path.join(DRAFTS, d['file'])
    meta, raw_front, body = front(path)
    head = re.match(r'\s*(# .*\n\s*\n_Originally reported in .*?\n)', body)
    top = head.group(1) if head else '# %s\n\n' % meta.get('title', '')
    raw_front = re.sub(r'\n(status|written): .*', '', raw_front) + '\nstatus: written\nwritten: %s' % today.isoformat()
    open(path, 'w').write('---\n%s\n---\n\n%s\n%s' % (raw_front.strip('\n'), top.strip('\n') + '\n', md_body))


STRICT = lambda: os.environ.get('BREAKOUT_AUTO_PUBLISH', '') == 'true'   # auto mode: failed checks block publishing


def mark_failed(d, today):
    """Mark a draft whose article failed its checks, so later runs skip it until it is rerun by name."""
    path = os.path.join(DRAFTS, d['file'])
    meta, raw_front, body = front(path)
    raw_front = re.sub(r'\n(status|failed): .*', '', raw_front) + '\nstatus: failed-checks\nfailed: %s' % today.isoformat()
    open(path, 'w').write('---\n%s\n---\n%s' % (raw_front.strip('\n'), body))


PER_DAY = int(os.environ.get('ARTICLES_PER_DAY', '3') or 3)   # blog articles released per day


def next_date(today):
    """The first day after today that still has room for an article (PER_DAY a day)."""
    count = {}
    for x in json.load(open(os.path.join(SCHED, 'schedule.json'))):
        count[x['date']] = count.get(x['date'], 0) + 1
    d = today + datetime.timedelta(days=1)
    while count.get(d.isoformat(), 0) >= PER_DAY:
        d += datetime.timedelta(days=1)
    return d


def related(d, n=3):
    kw = sa.words(d['meta'].get('title', '') + ' ' + ' '.join(d['meta'].get('target_keywords', [])))
    cands = []
    for x in json.load(open(os.path.join(SCHED, 'schedule.json'))):
        if x['slug'] == d['meta'].get('slug'): continue
        cands.append((len(kw & sa.words(x['card']['title'])), x['slug']))
    cands.sort(reverse=True)
    return [s for score, s in cands[:n] if score > 0]


def photo(art, ukey, country='KE'):
    """-> (image dict for the article, list of options). Unsplash first, then the pool."""
    options = []
    auto = os.environ.get('BREAKOUT_AUTO_PUBLISH', '') == 'true'
    if auto:                       # no one picks a photo in auto mode: use the curated African pool first
        p = sa.pick_image(PHOTO_TOPIC.get(art.get('category'), ''), country)
        if p: return p, []
    if ukey:
        for q in (art.get('photo_query') or '', '%s %s' % (sa.ns.country_name(country), art.get('category', '')),
                  'Nairobi' if country == 'KE' else 'African city'):
            q = sa.africanise(q)
            if q == 'African': continue
            try:
                options = sa.unsplash_options(q, ukey)
            except Exception as e:
                print('Unsplash search failed: %s' % e); break
            if options: break
    if options:
        return options[0], options
    p = sa.pick_image(PHOTO_TOPIC.get(art.get('category'), ''), country)
    return p, []


def existing(slug):
    """For a rewrite: the scheduled date, image and credit already chosen for this article."""
    for x in json.load(open(os.path.join(SCHED, 'schedule.json'))):
        if x['slug'] == slug:
            img = re.sub(r'[?&]q=80&w=800&auto=format&fit=crop$', '', x['card']['image'])
            page = os.path.join(SCHED, slug, 'index.html')
            s = open(page).read() if os.path.exists(page) else ''
            alt = re.search(r'<figure class="pic"><img [^>]*alt="([^"]*)"', s)
            cred = re.search(r'Photo: <a href="([^"]+)"[^>]*>([^<]+)</a> on <a', s)
            return dict(date=x['date'], image=img, alt=html.unescape(alt.group(1)) if alt else '',
                        credit={'name': html.unescape(cred.group(2)), 'url': html.unescape(cred.group(1))} if cred else None)
    return None


def write_one(d, key, ukey, today, log=print, extra=(), rewrite=False):
    rep = {'draft': d['file'], 'slug': d['meta'].get('slug'), 'title': d['meta'].get('title'), 'status': 'failed',
           'issues': [], 'warnings': []}
    news, country = is_news(d), 'KE'
    if news:
        rep['news'], country = True, d['meta'].get('country', '').strip('-')
        if extra: d = dict(d, meta=dict(d['meta'], sources=list(d['meta'].get('sources') or []) + list(extra)))
        srcs, outlets = news_research(d, log)
        if outlets < 2:             # one outlet is not enough for a longer article of our own
            rep.update(status='skipped', issues=['only %d of the outlets that reported it could be read, and two are needed' % outlets])
            return rep
    else:
        srcs = research(d, log, extra=extra, today=today)
    rep['sources'] = [{'outlet': s['outlet'], 'url': s['url']} for s in srcs.values()]
    if len(srcs) < 2:
        rep['issues'] = ['only %d readable sources; skipped' % len(srcs)]
        return rep
    msgs = [{'role': 'system', 'content': NEWS_STYLE if news else STYLE}, {'role': 'user', 'content': prompt(d, srcs, today)}]
    best, errors = None, []
    for model in sa.rounds(sa.pick_models(key), lambda: best):
        convo = list(msgs)
        for attempt in (1, 2):
            try:
                reply = sa.chat(key, model, convo)
                art = sa.parse_json(reply)
            except Exception as e:
                log('%s attempt %d failed: %s' % (model, attempt, e)); errors.append('%s: %s' % (model, e)); time.sleep(5); break
            issues, warns = check(art, d, srcs, today)
            log('%s attempt %d: %d issues, %d warnings' % (model, attempt, len(issues), len(warns)))
            if best is None or len(issues) < len(best[1]):
                best = (art, issues, warns, model)
            if not issues: break
            convo += [{'role': 'assistant', 'content': reply},
                      {'role': 'user', 'content': 'The checker found these problems. Fix every one using only the source '
                       'texts, and return the whole corrected JSON object:\n- ' + '\n- '.join(issues)}]
        if best and not best[1]: break
    if not best:
        rep['issues'] = ['no model returned a usable article'] + errors[:6]
        return rep
    art, issues, warns, model = best
    if issues and STRICT():
        # Auto mode publishes without review, so an article that still fails a check after every
        # model's retries is not published. The draft is set aside to fix and rerun by name.
        mark_failed(d, today)
        rep.update(issues=issues, warnings=warns, model=model, failed_checks=True,
                   gaps=[g for g in art.get('gaps', []) if isinstance(g, str) and g.strip()][:10])
        return rep
    try:
        md_body = to_markdown(art, srcs, today)
    except Exception as e:
        rep['issues'] = issues + ['could not assemble the article: %s' % e]
        return rep
    keep = existing(d['meta'].get('slug')) if rewrite else None
    img, options = ({'src': keep['image'], 'alt': keep['alt'], 'id': ''}, []) if keep else photo(art, ukey, country)
    if not img:
        rep['issues'] = issues + ['no photo available (set UNSPLASH_ACCESS_KEY or add African photos to data/savannah-images.json)']
        return rep
    mark_written(d, md_body, today)
    date = datetime.date.fromisoformat(keep['date']) if keep else today if news else next_date(today)
    spec = {'draft': d['file'], 'date': date.isoformat(), 'title': art.get('seo_title') or d['meta']['title'],
            'description': art['description'], 'standfirst': art['standfirst'], 'category': art['category'],
            'label': art.get('label') or art['category'],
            'image': img.get('src') or 'https://images.unsplash.com/' + img['id'],
            'alt': (img.get('alt') or art.get('alt') or '').replace('; a stock image', ''), 'related': related(d)}
    if keep and keep.get('credit'):
        spec['credit'] = keep['credit']
    elif img.get('name'):
        spec['credit'] = {'name': img['name'], 'url': img['profile']}
        sa.track_download(img, ukey)
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
        json.dump([spec], f, indent=1)
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'breakout_to_post.py'), f.name] + (['--force'] if rewrite else []),
                       capture_output=True, text=True)
    os.remove(f.name)
    if r.returncode:
        rep['issues'] = issues + ['breakout_to_post.py failed: %s' % (r.stderr or r.stdout)[-300:]]
        return rep
    if news and not issues:         # live with the deploy this run starts, not tomorrow morning
        publish_scheduled.publish(ROOT, date.isoformat())
        rep['whatsapp'] = '📰 %s\n\n%s\n\nRead it on The Tech Hut 👇\n%s/blog/%s/' % (d['meta']['title'], art['standfirst'].strip(), sa.SITE, d['meta']['slug'])
    rep.update(status='ok' if not issues else 'review', issues=issues, warnings=warns, model=model, date=date.isoformat(),
               photos=[{k: o[k] for k in ('id', 'name', 'page', 'thumb')} for o in options],
               gaps=[g for g in art.get('gaps', []) if isinstance(g, str) and g.strip()][:10],
               used=sorted({srcs[s]['outlet'].split(',')[0] for s in art.get('sources', []) if s in srcs}),
               sources=[{'outlet': srcs[s]['outlet'], 'url': srcs[s]['url']} for s in art.get('sources', []) if s in srcs])
    return rep


def summary_md(reports):
    out = []
    for r in reports:
        st = {'ok': 'checks passed', 'review': 'needs a look', 'failed': 'not written', 'skipped': 'skipped today'}[r['status']]
        if r.get('news'): st += ' (news article)'
        if r.get('failed_checks'): st = 'failed its checks, not published'
        out += ['## %s: %s' % (r.get('title', r['draft']), st), '']
        if r.get('whatsapp'): out += ['Live this evening at `/blog/%s/`. Model: `%s`' % (r['slug'], r.get('model', '')), '',
                                      '### WhatsApp post', '', '```', r['whatsapp'], '```', '']
        elif r.get('date'): out += ['Scheduled for **%s** at `/blog/%s/`. Model: `%s`' % (r['date'], r['slug'], r.get('model', '')), '']
        if r['issues']: out += ['### Problems to fix', ''] + ['- ' + i for i in r['issues']] + ['']
        if r.get('failed_checks'):
            out += ['The draft is marked `status: failed-checks`, so later runs skip it. To try again, run '
                    '**Actions → Breakout articles → Run workflow** with draft `%s`, or fix or remove the draft.' % r['draft'], '']
        if r['warnings']: out += ['### Worth a look', ''] + ['- ' + w for w in r['warnings']] + ['']
        if r.get('gaps'):
            out += ['### Missing facts', '', 'No source covered these, so the article says they are not public:', '']
            out += ['- ' + g for g in r['gaps']]
            out += ['', 'To fill one, comment `/source <link>` on this pull request with a page that has the fact '
                    '(add the article\'s slug first if this pull request has more than one article). '
                    'The article is rewritten with that page as an extra source and re-checked.', '']
        if r.get('photos'):
            out += ['### Photo options', '', 'Option 1 is used. To change it, replace the image URL in the article and in schedule.json.', '']
            out += ['%d. [![option %d](%s)](%s) by %s (`%s`)' % (i, i, p['thumb'], p['page'], p['name'], p['id']) for i, p in enumerate(r['photos'], 1)] + ['']
        if r.get('sources'): out += ['### Sources', ''] + ['- [%s](%s)' % (s['outlet'], s['url']) for s in r['sources']] + ['']
    return '\n'.join(out) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--count', type=int, default=1)
    ap.add_argument('--news', action='store_true', help="write today's news article first")
    ap.add_argument('--draft', default='', help='write this draft file instead of the oldest pending ones')
    ap.add_argument('--report', default='')
    ap.add_argument('--summary', default='')
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--source', action='append', default=[], help='an extra source URL (repeatable); with --draft, rewrites it')
    a = ap.parse_args(argv)
    for u in a.source:
        if not re.match(r'https?://[^\s<>"]+$', u): print('Not a link: %s' % u); return 1
    rewrite = bool(a.source and a.draft)
    todo = pending(rewrite=a.draft if rewrite else '', only=a.draft or '')
    if a.draft: todo = [d for d in todo if d['file'] == a.draft]
    if a.list:
        for d in todo: print('%s  %s' % (d['file'], d['meta'].get('title')))
        print('%d pending' % len(todo)); return 0
    key = os.environ.get('OPENROUTER_API_KEY', '')
    if not key and not os.environ.get('GEMINI_API_KEY'):
        print('neither OPENROUTER_API_KEY nor GEMINI_API_KEY is set'); return 1
    today = datetime.datetime.now(sa.EAT).date()
    reports, todo = [], todo[:a.count]
    if a.news and not a.draft:
        first = news_draft(today)
        if first: todo.insert(0, first)
        else: print('No news article today: no story was reported by two outlets, or it is already written.')
    for d in todo:
        print('Writing %s' % d['file'])
        reports.append(write_one(d, key, os.environ.get('UNSPLASH_ACCESS_KEY', ''), today, extra=a.source, rewrite=rewrite))
    ran = [r for r in reports if r['status'] != 'skipped']
    status = 'none' if not ran else ('ok' if all(r['status'] == 'ok' for r in ran) else
                                         'review' if any(r['status'] in ('ok', 'review') for r in ran) else 'failed')
    if a.report:
        json.dump({'status': status, 'articles': reports, 'failed': sum(r['status'] == 'failed' for r in reports),
                   'live': [r['slug'] for r in reports if r.get('whatsapp')]},
                  open(a.report, 'w'), indent=1, ensure_ascii=False)
    if a.summary:
        with open(a.summary, 'a') as f: f.write(summary_md(reports) if reports else 'No pending breakout drafts.\n')
    return 1 if any(r['status'] == 'failed' for r in reports) else 0


if __name__ == '__main__':
    sys.exit(main())
