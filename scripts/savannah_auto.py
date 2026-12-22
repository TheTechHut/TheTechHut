#!/usr/bin/env python3
"""Write a Daily Savannah edition automatically (GitHub Actions: daily-savannah.yml).

Three steps, and only the middle one uses an AI model:

  1. Research (code). Read the latest posts from the Kenyan tech outlets the
     Savannah already cites (WordPress API first, RSS as a fallback), keep the
     ones from the last ~30 hours, drop stories already covered, and keep the
     article text so every fact can be checked later.
  2. Write (free model on OpenRouter). The model gets the stories and returns
     the edition as JSON: lede, lead story, 2-4 short stories, 4 numbers and the
     SEO block. It never writes HTML, so it cannot break the page.
  3. Check (code). Every number and quote must appear in the cited source text,
     sources must be real and new, lengths and SEO rules must pass. Problems go
     back to the model once to fix; anything left is listed for a human.

Output:
  blog/daily/_src/editions/YYYY-MM-DD.html   the edition source (build_daily.py builds it)
  --report FILE                              JSON: status ok | review | exists, issues, warnings,
                                             the WhatsApp post text and the sources used

Secrets / settings (never commit them):
  OPENROUTER_API_KEY   required, a GitHub Actions secret
  UNSPLASH_ACCESS_KEY  optional: suggests 3 lead photos from the Unsplash API for review (Unsplash's
                       guidelines ask for non-automated use, so photos are only taken from the API
                       when a person reviews the edition; auto-published editions use data/savannah-images.json)
  GEMINI_API_KEY       optional, a GitHub Actions secret: a free Google AI Studio key (aistudio.google.com/apikey).
                       Gemini is then tried first; it is far less often busy than OpenRouter's free models.
  GEMINI_MODEL         optional: the Gemini model (default: the newest gemini-X-flash the key can use)
  OPENROUTER_FALLBACK_MODEL  optional: a paid model tried only when every free model is busy or failing
  OPENROUTER_MODEL     optional: comma-separated model ids to try first (e.g. "qwen/qwen3-235b-a22b:free").
                       Without it the newest free Qwen model is used, then other free models.

Run locally:  OPENROUTER_API_KEY=... python3 scripts/savannah_auto.py --report /tmp/r.json
Switch the lead photo to option 2 of 3:  python3 scripts/savannah_auto.py --date 2026-12-18 --set-photo 2
Dry run without a model (prints the research only):  python3 scripts/savannah_auto.py --research-only
"""
import argparse, datetime, email.utils, html, json, os, re, sys, time
import urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDS = os.path.join(ROOT, 'blog', 'daily', '_src', 'editions')
POOL = os.path.join(ROOT, 'data', 'savannah-images.json')   # only photos of African people/places or neutral objects
PHOTOS = os.path.join(ROOT, 'blog', 'daily', '_src', 'photos')   # Unsplash options per edition (never deployed)
UTM = 'utm_source=the_tech_hut&utm_medium=referral'
EAT = datetime.timezone(datetime.timedelta(hours=3))
UA = 'TheTechHutBot/1.0 (+https://thetechhut.co/blog/daily/; The Daily Savannah news digest)'
SUFFIX = ' | The Daily Savannah'
SITE = 'https://thetechhut.co'

# (name shown on the page, site, Kenyan outlet?). Pan-African outlets only count when the story is about Kenya.
SOURCES = [
    ('TechTrends', 'https://techtrendske.co.ke', True),
    ('Techweez', 'https://techweez.com', True),
    ('Tech-ish', 'https://tech-ish.com', True),
    ('TechCabal', 'https://techcabal.com', False),
    ('Kenyan Wall Street', 'https://kenyanwallstreet.com', True),
    ('TechMoran', 'https://techmoran.com', True),
    ('Khusoko', 'https://khusoko.com', True),
    ('TechArena', 'https://www.techarena.co.ke', True),
    ('HapaKenya', 'https://hapakenya.com', True),
    ('Disrupt Africa', 'https://disruptafrica.com', False),
    ('Tech Africa News', 'https://techafricanews.com', False),
    ('Techpoint Africa', 'https://techpoint.africa', False),
    ('WeeTracker', 'https://weetracker.com', False),
]
KENYA = re.compile(r'\b(Kenya\w*|Nairobi|Mombasa|Kisumu|Nakuru|Eldoret|Konza|Safaricom|M-?PESA|KRA|Ruto|ODPC|'
                   r'Communications Authority|eCitizen|Kabogo|KICC|Equity Bank|KCB|NCBA|East Africa\w*)\b', re.I)
SKIP_TITLE = re.compile(r'\b(review|price in kenya|prices in kenya|how to|explained|best \w+ phones|deals?|'
                        r'giveaway|horoscope|sponsored|partner content|results? 20\d\d)\b', re.I)
TOPICS = ['AI', 'FINTECH', 'POLICY', 'STARTUPS', 'TELCOS', 'INFRASTRUCTURE', 'SECURITY', 'GOVERNMENT', 'PAYMENTS',
          'FUNDING', 'MARKETS', 'GADGETS', 'SKILLS', 'CAREERS', 'MOBILITY', 'HEALTH', 'CRYPTO', 'BANKING', 'MEDIA',
          'EVENTS', 'WORLD', 'TAX', 'JOBS', 'ENERGY', 'AGRITECH', 'EDTECH', 'ECOMMERCE']
CTAS = ['/cv-pack', '/remote', '/apprenticeship', '/jobs', 'whatsapp']
BANNED = ['game-changer', 'game changer', 'revolutioni', 'delve', 'in conclusion', 'landscape of', 'ever-evolving',
          'cutting-edge', 'seamless', 'unlock the', 'in today\'s', 'buckle up', 'groundbreaking']


# ---------------------------------------------------------------- research

def fetch(url, timeout=25, data=None, headers=None):
    h = {'User-Agent': UA, 'Accept': '*/*'}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


class _Text(HTMLParser):
    """Paragraph text of an article; skips scripts, styles, navigation and figure captions."""
    SKIP = {'script', 'style', 'nav', 'footer', 'header', 'aside', 'figcaption', 'form', 'noscript'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.cur, self.depth, self.inp = [], [], 0, 0

    def handle_starttag(self, tag, a):
        if tag in self.SKIP: self.depth += 1
        if tag in ('p', 'li', 'h2', 'h3', 'blockquote'): self.inp += 1

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.depth: self.depth -= 1
        if tag in ('p', 'li', 'h2', 'h3', 'blockquote') and self.inp:
            self.inp -= 1
            t = re.sub(r'\s+', ' ', ''.join(self.cur)).strip()
            if len(t) > 30: self.out.append(t)
            self.cur = []

    def handle_data(self, d):
        if self.inp and not self.depth: self.cur.append(d)


def text_of(markup, limit=6000):
    p = _Text()
    try:
        p.feed(markup)
    except Exception:
        pass
    t = '\n'.join(p.out)
    if not t:
        t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html.unescape(markup))).strip()
    return t[:limit]


def strip_tags(t):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', t or ''))).strip()


def wp_posts(name, base, kenyan):
    raw = fetch(base + '/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content')
    out = []
    for p in json.loads(raw):
        d = datetime.datetime.fromisoformat(p['date_gmt']).replace(tzinfo=datetime.timezone.utc)
        out.append(dict(outlet=name, kenyan=kenyan, url=p['link'], title=strip_tags(p['title']['rendered']),
                        date=d, text=text_of(p['content']['rendered'])))
    return out


def rss_posts(name, base, kenyan):
    root = ET.fromstring(fetch(base + '/feed/'))
    out = []
    for it in root.iter('item'):
        try:
            d = email.utils.parsedate_to_datetime(it.findtext('pubDate')).astimezone(datetime.timezone.utc)
        except Exception:
            continue
        out.append(dict(outlet=name, kenyan=kenyan, url=(it.findtext('link') or '').strip(),
                        title=strip_tags(it.findtext('title')), date=d,
                        text=strip_tags(it.findtext('description')), needs_text=True))
    return out


def past_editions(n=None):
    files = sorted(f for f in os.listdir(EDS) if re.fullmatch(r'\d{4}-\d\d-\d\d\.html', f))
    return [os.path.join(EDS, f) for f in (files if n is None else files[-n:])]


def used_urls():
    s = set()
    for p in past_editions():
        s.update(norm_url(u) for u in re.findall(r'href="(https?://[^"]+)"', open(p).read()))
    return s


def norm_url(u):
    return re.sub(r'[?#].*$', '', u).rstrip('/').lower().replace('://www.', '://')


def words(t):
    return {w for w in re.findall(r'[a-z0-9]+', t.lower()) if len(w) > 3}


def similar(a, b):
    wa, wb = words(a), words(b)
    return len(wa & wb) / max(1, min(len(wa), len(wb)))


def gather(end, hours=30, log=print):
    start = end - datetime.timedelta(hours=hours)
    seen, recent_heads = used_urls(), []
    for p in past_editions(4):
        recent_heads += [strip_tags(h) for h in re.findall(r'<h3>(.*?)</h3>', open(p).read(), re.S)]
    posts, status = [], {}
    for name, base, kenyan in SOURCES:
        got = None
        for how in (wp_posts, rss_posts):
            try:
                got = how(name, base, kenyan)
                status[name] = '%s: %d posts' % (how.__name__[:-6], len(got))
                break
            except Exception as e:
                status[name] = 'failed (%s)' % (str(e)[:60] or type(e).__name__)
        posts += got or []
    cands = []
    for p in posts:
        if not (start <= p['date'] <= end): continue
        if not p['url'] or norm_url(p['url']) in seen: continue
        if SKIP_TITLE.search(p['title']): continue
        hits = len(KENYA.findall(p['title'] + ' ' + p['text'][:3000]))
        if not p['kenyan'] and hits == 0: continue
        if any(similar(p['title'], h) > 0.6 for h in recent_heads): continue
        p['score'] = hits + (3 if p['kenyan'] else 0) + (2 if KENYA.search(p['title']) else 0)
        cands.append(p)
    cands.sort(key=lambda p: (-p['score'], -p['date'].timestamp()))
    keep = []
    for p in cands:                                   # one story, several outlets: keep them together
        twin = next((k for k in keep if similar(p['title'], k['title']) > 0.5), None)
        if twin:
            twin.setdefault('also', []).append(p)
        elif len(keep) < 14:
            keep.append(p)
    for p in keep + [a for k in keep for a in k.get('also', [])]:
        if p.pop('needs_text', False):
            try:
                p['text'] = text_of(fetch(p['url']).decode('utf-8', 'replace'))
            except Exception:
                pass
    for name, st in status.items(): log('  %-18s %s' % (name, st))
    return keep, status


# ---------------------------------------------------------------- the model

# Free OpenRouter models from general-purpose families. Others (tool-call routers, tiny or
# experimental models) cannot write the edition's JSON and only waste a turn.
FAMILIES = ['qwen', 'deepseek', 'llama', 'gpt-oss', 'glm', 'kimi', 'mistral', 'gemma']
GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/'


def gemini_models(log=print):
    """Gemini models to try through Google AI Studio's free tier, newest first: [] without GEMINI_API_KEY.
    Two of them, because Google runs out of capacity one model at a time (HTTP 503 "high demand")."""
    gkey = os.environ.get('GEMINI_API_KEY', '').strip()
    if not gkey: return []
    if os.environ.get('GEMINI_MODEL', '').strip():
        return [m.strip() for m in os.environ['GEMINI_MODEL'].split(',') if m.strip()]
    ids = []
    for attempt in range(2):
        try:
            data = json.loads(fetch(GEMINI + 'models', timeout=45, headers={'Authorization': 'Bearer ' + gkey}))
            ids = [m['id'].split('/')[-1] for m in data.get('data', [])]
            break
        except Exception as e:
            log('Could not list Gemini models (try %d): %s' % (attempt + 1, e))
    ok = [i for i in ids if re.fullmatch(r'gemini-[\d.]+-flash(-preview)?', i)]
    ver = lambda i: [float(x) for x in re.findall(r'[\d.]+', i)[:1]] + [0 if 'preview' in i else 1]
    ok.sort(key=ver, reverse=True)
    out = []
    for m in ok:                            # one model per version: 3.8-flash, then 3.5-flash, not two 3.8s
        if not any(re.findall(r'[\d.]+', m)[:1] == re.findall(r'[\d.]+', x)[:1] for x in out): out.append(m)
    return out[:2] or ['gemini-2.5-flash']


def gemini_model(log=print):
    m = gemini_models(log)
    return m[0] if m else ''


# Free OpenRouter models that have worked here, used when the model list cannot be fetched.
KNOWN_FREE = ['qwen/qwen3-235b-a22b:free', 'deepseek/deepseek-chat-v3.1:free', 'meta-llama/llama-3.3-70b-instruct:free',
              'z-ai/glm-5.3:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free']


def pick_models(key, log=print):
    """Models to try in order: OPENROUTER_MODEL, Gemini (if GEMINI_API_KEY is set), the best free
    OpenRouter model of each family (so one busy provider does not sink them all), then the paid fallback."""
    first = [m.strip() for m in os.environ.get('OPENROUTER_MODEL', '').split(',') if m.strip()]
    first += ['gemini:' + g for g in gemini_models(log)]
    free = []
    if key:
        for attempt in range(3):            # the list is large and sometimes slow: a timeout once cost a whole run
            try:
                data = json.loads(fetch('https://openrouter.ai/api/v1/models', timeout=45, headers={'Authorization': 'Bearer ' + key}))
                for m in data.get('data', []):
                    if m['id'].endswith(':free') and (m.get('context_length') or 0) >= 32000:
                        free.append((m['id'], m.get('created', 0)))
                break
            except Exception as e:
                log('Could not list OpenRouter models (try %d): %s' % (attempt + 1, e))
                time.sleep(5)
        else:
            log('Using the built-in list of free OpenRouter models')
            free = [(m, -i) for i, m in enumerate(KNOWN_FREE)]
    family = lambda mid: next((i for i, k in enumerate(FAMILIES) if k in mid.lower()), None)
    free = [f for f in free if family(f[0]) is not None]
    free.sort(key=lambda x: (family(x[0]), -x[1]))
    seen, lead, rest = set(), [], []
    for m, _ in free:                       # newest of each family first, then the others
        (rest if family(m) in seen else lead).append(m); seen.add(family(m))
    out = []
    for m in first + lead + rest:
        if m not in out: out.append(m)
    out = out[:len(first) + 6]
    # Optional paid model, tried only after every free one failed (free models are often rate-limited).
    fallback = os.environ.get('OPENROUTER_FALLBACK_MODEL', '').strip()
    if fallback and fallback not in out: out.append(fallback)
    return out


RETRY_WAITS = (20, 45)     # seconds to wait before retrying a busy free model (HTTP 429/502/503)


def chat(key, model, messages, waits=None):
    if model.startswith('gemini:'):        # Google AI Studio, through its OpenAI-compatible endpoint
        url, who = GEMINI + 'chat/completions', 'Gemini'
        auth = os.environ.get('GEMINI_API_KEY', '').strip()
        body = {'model': model[7:], 'messages': messages, 'temperature': 0.3, 'max_tokens': 16000}
    else:
        url, who, auth = 'https://openrouter.ai/api/v1/chat/completions', 'OpenRouter', key
        body = {'model': model, 'messages': messages, 'temperature': 0.3, 'max_tokens': 7000}
    body = json.dumps(body).encode()
    waits = RETRY_WAITS if waits is None else waits
    for attempt in range(len(waits) + 1):
        try:
            raw = fetch(url, timeout=240, data=body, headers={
                'Authorization': 'Bearer ' + auth, 'Content-Type': 'application/json',
                'HTTP-Referer': SITE, 'X-Title': 'The Daily Savannah'})
            break
        except urllib.error.HTTPError as e:            # OpenRouter explains the problem in the body; keep it
            detail = e.read().decode('utf-8', 'replace')
            try:
                detail = json.loads(detail)
                if isinstance(detail, list): detail = detail[0]
                detail = detail['error']['message']
            except Exception:
                pass
            if e.code in (429, 502, 503) and attempt < len(waits):
                wait = waits[attempt]
                try:
                    wait = max(wait, min(120, int(e.headers.get('Retry-After') or 0)))
                except Exception:
                    pass
                print('  %s is busy (HTTP %s); retrying in %ds' % (model, e.code, wait))
                time.sleep(wait)
                continue
            raise RuntimeError('HTTP %s from %s: %s' % (e.code, who, str(detail)[:300]))
    r = json.loads(raw)
    if 'error' in r: raise RuntimeError(str(r['error'])[:200])
    return r['choices'][0]['message']['content'] or ''


def parse_json(s):
    s = re.sub(r'<think>.*?</think>', '', s, flags=re.S)
    i, j = s.find('{'), s.rfind('}')
    if i == -1 or j == -1: raise ValueError('no JSON object in the reply')
    return json.loads(s[i:j + 1])


STYLE = """You write The Daily Savannah, a short daily briefing on Kenyan tech for The Tech Hut (thetechhut.co).
Readers are Kenyan developers, students and tech workers reading on a phone.

Rules:
- Use ONLY facts found in the source texts you are given. Never add numbers, names, dates or quotes that are not in them.
- Copy every number exactly as the source gives it (you may add thousands commas). Do not convert currencies or round.
- Attribute claims ("Safaricom says", "the group claims"). Mark anything unconfirmed as unconfirmed.
- Plain words, UK spelling, short sentences, one idea per sentence. No hype, no exclamation marks, no emojis.
- Never use: game-changer, revolutionise, delve, landscape, seamless, cutting-edge, groundbreaking.
- Pick the most useful story for a Kenyan tech worker as the lead (policy, jobs, money, security beat gadgets).
- The lead dek is 90-180 words and ends with a sentence that starts "Why it matters here:".
- Each short story is 30-80 words. Headlines are sentence case, 6-14 words, and state what happened.
- Do not repeat a story listed under "Already covered" unless there is real news since.
- Write in your own words. Never copy more than 8 words in a row from a source, except inside a short attributed quote.
- Photos must reflect Africa: African people, African places, or neutral objects. The photo_query must name Africa,
  Kenya or a Kenyan place (e.g. "African woman mobile money", "Nairobi traffic", "Kenyan market").
Return only one JSON object, no other text."""

SCHEMA = """{
 "lede": "one sentence, 35-70 words, naming the lead and two other stories, joined with semicolons",
 "lead": {"topic": "one of TOPICS", "headline": "...", "dek": "...", "sources": ["S1", "S4"],
          "photo_query": "2-5 plain words for a stock photo that shows Africa; no people's names or brands (e.g. 'African woman mobile money', 'Nairobi traffic')"},
 "stories": [ {"topic": "...", "headline": "...", "text": "...", "sources": ["S2"]} ],   // 2 to 4 stories
 "numbers": [ {"value": "116,116", "label": "under 6 words", "source": "S2"} ],          // exactly 4
 "seo": {
   "seo_title": "max 65 characters INCLUDING the ending ' | The Daily Savannah'",
   "slug": "3-7 lowercase words joined by hyphens, from the lead",
   "meta_description": "145-155 characters naming the top 3 stories",
   "faqs": [ {"q": "a question a Kenyan would type into Google", "a": "40-50 words, **bold** 2-3 key facts"} ],  // exactly 3
   "summary": "2 sentences: 'The Daily Savannah from The Tech Hut (thetechhut.co) reported on <date> that ...'",
   "cta": "one of /jobs, /remote, /cv-pack, /apprenticeship, whatsapp",
   "breakout": [ {"slug": "...", "search_intent": "informational|commercial", "proposed_title": "...",
                  "target_keywords": ["three", "search", "phrases"], "outline": ["four", "section", "headings", "here"],
                  "recommended_cta_path": "/jobs"} ]   // 1 or 2 evergreen article ideas for Kenyan searchers
 }
}"""


def prompt(date, number, cands, recent):
    lines = []
    for i, c in enumerate(cands, 1):
        group = [c] + c.get('also', [])
        for j, p in enumerate(group):
            sid = 'S%d' % i if j == 0 else 'S%d%s' % (i, 'abcdefgh'[j - 1])
            p['sid'] = sid
            lines.append('### %s | %s | %s\n%s\n%s' % (sid, p['outlet'], p['date'].astimezone(EAT).strftime('%a %d %b %H:%M EAT'),
                                                       p['title'], p['text'][:2600]))
    return ('Edition date: %s. Edition number: Nº %d.\nTOPICS: %s\n\nAlready covered in the last editions:\n- %s\n\n'
            'JSON shape:\n%s\n\nSource stories (cite them by id; ids with a letter are other outlets reporting the same story):\n\n%s'
            % (date.strftime('%A, %-d %B %Y'), number, ', '.join(TOPICS), '\n- '.join(recent[:18]), SCHEMA, '\n\n'.join(lines)))


# ---------------------------------------------------------------- checks

def _num(t):
    return re.sub(r'(?<=\d),(?=\d{3})', '', t)


NUM = re.compile(r'\d+(?:\.\d+)?')


SCALE = {'thousand': 1e3, 'k': 1e3, 'million': 1e6, 'mn': 1e6, 'm': 1e6, 'billion': 1e9, 'bn': 1e9, 'b': 1e9,
         'trillion': 1e12, 'tn': 1e12}
VAL = re.compile(r'(\d+(?:\.\d+)?)(?:\s*(thousand|million|billion|trillion|mn|bn|tn|k|m|b)\b)?', re.I)


def values(text):
    """Every number in a text as a value, with its scale word applied: '2.7 billion' -> 2.7e9."""
    return [float(n) * SCALE.get((w or '').lower(), 1) for n, w in VAL.findall(_num(text))]


def rounded_from(n, word, vals):
    """True when n (with its scale word) is a source number rounded or cut short: '2.69 billion' or '2.7 billion'
    for 2,696,335,021, or '85%' for 85.4%. It must keep at least two significant digits, so
    '3 billion' or a number worked out from the sources ('29 million a day') still fails."""
    if len(n.replace('.', '').lstrip('0')) < 2:
        return False
    scale = SCALE.get((word or '').lower(), 1)
    step = 10 ** -(len(n.split('.')[1]) if '.' in n else 0) * scale      # the size of the last digit
    v = float(n) * scale
    eps = step * 1e-9
    return any(-step / 2 - eps <= x - v < step + eps for x in vals)     # rounded, or cut off ('over 2.69 billion')


def check(ed, srcs, date, number, existing_slugs):
    """Return (issues, warnings). Issues block automatic publishing."""
    issues, warns = [], []
    I, W = issues.append, warns.append
    try:
        lead, stories, nums, seo = ed['lead'], ed['stories'], ed['numbers'], ed['seo']
        lede = ed['lede']
    except (KeyError, TypeError) as e:
        return ['missing field %s' % e], []
    allowed_free = {str(date.year), str(date.day), str(number), '2026', '2027'}
    every = ' '.join(s['text'] + ' ' + s['title'] for s in srcs.values())

    def facts(text, ids, where):
        pool = ' '.join(srcs[i]['text'] + ' ' + srcs[i]['title'] for i in ids if i in srcs) if ids else every
        pool_n = _num(pool)
        vals = values(pool)
        for n, word in VAL.findall(_num(text)):
            if n in allowed_free or n in pool_n or rounded_from(n, word, vals): continue
            I('%s: the number %s is not in its sources' % (where, n))
        for q in re.findall(r'[“"]([^”"]{25,})[”"]', text):
            if re.sub(r'\W+', ' ', q).lower().strip() not in re.sub(r'\W+', ' ', pool).lower():
                I('%s: quote not found in its sources: "%s"' % (where, q[:60]))
        low = text.lower()
        for b in BANNED:
            if b in low: W('%s: avoid "%s"' % (where, b))

    def ids_ok(ids, where):
        if not ids: I('%s: no sources' % where)
        for i in ids:
            if i not in srcs: I('%s: unknown source %s' % (where, i))

    if not 120 <= len(lede) <= 520: W('lede is %d characters' % len(lede))
    facts(lede, None, 'lede')
    ids_ok(lead.get('sources'), 'lead')
    if lead.get('topic', '').upper() not in TOPICS: W('lead topic %r is not a known topic' % lead.get('topic'))
    if not 25 <= len(lead.get('headline', '')) <= 130: I('lead headline is %d characters' % len(lead.get('headline', '')))
    nw = len(lead.get('dek', '').split())
    if not 70 <= nw <= 220: I('lead dek is %d words (aim for 90-180)' % nw)
    if 'Why it matters here:' not in lead.get('dek', ''): W('lead dek has no "Why it matters here:" sentence')
    facts(lead.get('headline', '') + ' ' + lead.get('dek', ''), lead.get('sources'), 'lead')
    if not 2 <= len(stories) <= 4: I('%d short stories (need 2-4)' % len(stories))
    used = set(lead.get('sources') or [])
    for k, s in enumerate(stories, 1):
        ids_ok(s.get('sources'), 'story %d' % k)
        nw = len(s.get('text', '').split())
        if not 20 <= nw <= 110: I('story %d is %d words (aim for 30-80)' % (k, nw))
        if not 20 <= len(s.get('headline', '')) <= 130: I('story %d headline is %d characters' % (k, len(s.get('headline', ''))))
        facts(s.get('headline', '') + ' ' + s.get('text', ''), s.get('sources'), 'story %d' % k)
        base = {re.sub(r'[a-h]$', '', i) for i in s.get('sources') or []}
        if base & {re.sub(r'[a-h]$', '', i) for i in used}: I('story %d repeats a source already used above' % k)
        used |= set(s.get('sources') or [])
    if len(nums) != 4: I('%d numbers (need 4)' % len(nums))
    for k, n in enumerate(nums, 1):
        ids_ok([n.get('source')] if n.get('source') else [], 'number %d' % k)
        facts(n.get('value', ''), [n.get('source')], 'number %d' % k)
    t = seo.get('seo_title', '')
    if not t.endswith(SUFFIX): I('seo_title must end with "%s"' % SUFFIX)
    if len(t) > 65: I('seo_title is %d characters (max 65)' % len(t))
    m = seo.get('meta_description', '')
    if not 130 <= len(m) <= 165: I('meta_description is %d characters (aim for 145-155)' % len(m))
    sl = seo.get('slug', '')
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+){1,8}', sl) or len(sl) > 60: I('slug %r is not 2-9 lowercase words' % sl)
    if sl in existing_slugs: I('slug %r is already used' % sl)
    faqs = seo.get('faqs', [])
    if len(faqs) != 3: I('%d FAQs (need 3)' % len(faqs))
    for f in faqs:
        n = len(re.sub(r'\*\*', '', f.get('a', '')).split())
        if not 30 <= n <= 65: W('FAQ answer of %d words: %s' % (n, f.get('q', '')[:50]))
        facts(f.get('a', ''), None, 'FAQ')
    facts(m + ' ' + seo.get('summary', ''), None, 'SEO text')
    if seo.get('cta') not in CTAS: I('cta %r is not one of %s' % (seo.get('cta'), ', '.join(CTAS)))
    if 'The Tech Hut' not in seo.get('summary', ''): W('summary does not name The Tech Hut')
    return issues, warns


# ---------------------------------------------------------------- render

def esc(t):
    return html.escape(str(t), quote=False)


def links(ids, srcs):
    out = []
    for i in ids:
        s = srcs[i]
        out.append('<a href="%s" target="_blank" rel="noopener">%s</a>' % (html.escape(s['url'], quote=True), esc(s['outlet'])))
    return ' · '.join(out)


def render(ed, srcs, date, number, img):
    lead = ed['lead']
    pic = ''
    if img:
        pic = '\n      ' + pic_html(img)
    kicker = lead.get('topic', 'News').upper()
    kicker = 'AI' if kicker == 'AI' else kicker.title()
    lids = [i for i in lead['sources'] if i in srcs]
    out = ['<!-- date: %s -->' % date.strftime('%A, %-d %B %Y'),
           '<!-- number: Edition Nº %d -->' % number,
           '<!-- written by scripts/savannah_auto.py; check it before it goes out -->',
           '<p class="edition-lede">%s</p>' % esc(ed['lede']), '',
           '<article class="lead">\n      <div class="txt">',
           '        <span class="kicker">Featured · %s</span>' % esc(kicker),
           '        <h3>%s</h3>' % esc(lead['headline']),
           '        <p class="dek">%s</p>' % esc(lead['dek']),
           '        <p class="story-src">%s: %s</p>' % ('Sources' if len(lids) > 1 else 'Source', links(lids, srcs)),
           '      </div>%s\n    </article>' % pic, '', '    <div class="story-list">']
    for s in ed['stories']:
        top = s.get('topic', '').upper()
        out += ['      <article class="story">',
                '        <div class="thumb">%s</div>' % esc(top if top in TOPICS else 'NEWS'),
                '        <div class="txt">',
                '          <h3>%s</h3>' % esc(s['headline']),
                '          <p>%s</p>' % esc(s['text']),
                '          <p class="story-src">%s</p>' % links([i for i in s['sources'] if i in srcs], srcs),
                '        </div>', '      </article>', '']
    out += ['    </div>', '', '    <div class="numbers">']
    for n in ed['numbers']:
        out.append('      <div class="num"><b>%s</b><span>%s</span></div>' % (esc(n['value']), esc(n['label'])))
    out += ['    </div>', '', '<script type="application/json" id="seo">',
            json.dumps(ed['seo'], ensure_ascii=False, indent=1), '</script>', '']
    return '\n'.join(out)


def pic_html(img):
    """The lead photo. Unsplash API photos keep the URL the API returned (with its ixid) and carry a credit."""
    size = 'q=80&w=1200&h=750&auto=format&fit=crop'
    src = img['src'] + ('&' if '?' in img['src'] else '?') + size if img.get('src') else 'https://images.unsplash.com/%s?%s' % (img['id'], size)
    credit = ''
    if img.get('name'):
        credit = ' data-credit="%s" data-credit-url="%s"' % (html.escape(img['name'], quote=True), html.escape(img['profile'], quote=True))
    return ('<div class="pic"><img src="%s" alt="%s"%s fetchpriority="high" decoding="async" onerror="this.remove()"></div>'
            % (html.escape(src, quote=True), html.escape(img['alt'], quote=True), credit))


AFRICA = re.compile(r'afric|kenya|nairobi|mombasa|kisumu|nakuru|eldoret|lagos|accra|kampala|kigali|dar es salaam', re.I)


def africanise(q):
    """House rule: blog photos reflect Africa, so every Unsplash search names it."""
    q = re.sub(r'\s+', ' ', q or '').strip()
    return q if AFRICA.search(q) else ('African ' + q).strip()


def unsplash_options(query, key, n=3):
    """Up to n free, unused landscape photos for the query, from the Unsplash API."""
    url = 'https://api.unsplash.com/search/photos?' + urllib.parse.urlencode(
        {'query': query, 'orientation': 'landscape', 'per_page': 20, 'content_filter': 'high'})
    data = json.loads(fetch(url, headers={'Authorization': 'Client-ID ' + key, 'Accept-Version': 'v1'}))
    used, out = used_photo_ids(), []
    for p in data.get('results', []):
        if p.get('premium') or p.get('plus'): continue          # Unsplash+ photos are not free to use
        raw = p.get('urls', {}).get('raw', '')
        m = re.search(r'(photo-[0-9]+-[0-9a-f]+)', raw)
        if not m or m.group(1) in used: continue
        alt = (p.get('alt_description') or query).strip().rstrip('.')
        out.append(dict(id=m.group(1), src=raw, alt=alt[:1].upper() + alt[1:] + '; a stock image',
                        name=p['user']['name'], profile=p['user']['links']['html'] + '?' + UTM,
                        page=p['links']['html'] + '?' + UTM, download=p['links']['download_location'],
                        thumb=p['urls'].get('small', raw)))
        if len(out) == n: break
    return out


def track_download(opt, key):
    """Unsplash asks to be told each time an API photo is used."""
    if not (opt and opt.get('download') and key): return
    try:
        fetch(opt['download'], headers={'Authorization': 'Client-ID ' + key, 'Accept-Version': 'v1'})
    except Exception as e:
        print('Could not report the photo use to Unsplash: %s' % e)


def set_photo(date, n, key):
    """Put option n of the saved Unsplash options into the edition (the /photo N comment on a pull request)."""
    opts = json.load(open(os.path.join(PHOTOS, date.isoformat() + '.json')))
    if not 1 <= n <= len(opts['options']): sys.exit('There are %d photo options.' % len(opts['options']))
    path = os.path.join(EDS, date.isoformat() + '.html')
    page, opt = open(path).read(), opts['options'][n - 1]
    new = pic_html(opt)
    if '<div class="pic">' in page:
        page = re.sub(r'<div class="pic">.*?</div>', lambda m: new, page, count=1, flags=re.S)
    else:
        page = page.replace('      </div>\n    </article>', '      </div>\n      %s\n    </article>' % new, 1)
    open(path, 'w').write(page)
    track_download(opt, key)
    opts['chosen'] = n
    with open(os.path.join(PHOTOS, date.isoformat() + '.json'), 'w') as f:
        json.dump(opts, f, indent=1)
    print('Lead photo is now option %d: %s by %s' % (n, opt['id'], opt['name']))


def used_photo_ids():
    ids = set()
    for d, _, files in os.walk(os.path.join(ROOT, 'blog')):
        if os.path.abspath(d).startswith(os.path.abspath(PHOTOS)): continue   # unchosen options stay available
        for f in files:
            if f.endswith(('.html', '.md', '.json')):
                try:
                    ids.update(re.findall(r'photo-[0-9]+-[0-9a-f]+', open(os.path.join(d, f), errors='ignore').read()))
                except OSError:
                    pass
    return ids


def pick_image(topic):
    try:
        pool = json.load(open(POOL))
    except (OSError, ValueError):
        return None
    used = used_photo_ids()
    free = [p for p in pool if p['id'] not in used]
    match = [p for p in free if topic.upper() in [t.upper() for t in p.get('topics', [])]]
    return (match or free or [None])[0]


def whatsapp(ed, date):
    heads = '; '.join(s['headline'] for s in ed['stories'][:3])
    return ('📰 The Daily Savannah, %s: %s\n\nPlus: %s\n\nRead it on The Tech Hut 👇\n%s/blog/daily/%s-%s/'
            % (date.strftime('%-d %B %Y'), ed['lead']['headline'], heads, SITE, date.isoformat(), ed['seo']['slug']))


# ---------------------------------------------------------------- main

def last_number():
    for p in reversed(past_editions()):
        m = re.search(r'Edition Nº\s*(\d+)', open(p).read())
        if m: return int(m.group(1))
    return 0


def existing_slugs():
    out = set()
    for p in past_editions():
        m = re.search(r'"slug":\s*"([a-z0-9-]+)"', open(p).read())
        if m: out.add(m.group(1))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', default='', help='YYYY-MM-DD (default: today in Nairobi)')
    ap.add_argument('--report', default='')
    ap.add_argument('--summary', default='', help='append a Markdown summary here (GITHUB_STEP_SUMMARY)')
    ap.add_argument('--force', action='store_true', help='replace an existing edition for the date')
    ap.add_argument('--research-only', action='store_true')
    ap.add_argument('--set-photo', type=int, default=0, help='use Unsplash option N for the edition of --date')
    a = ap.parse_args(argv)
    now = datetime.datetime.now(EAT)
    date = datetime.date.fromisoformat(a.date) if a.date else now.date()
    end = min(now, datetime.datetime.combine(date, datetime.time(20, 0), EAT)).astimezone(datetime.timezone.utc)
    path = os.path.join(EDS, date.isoformat() + '.html')
    if a.set_photo:
        set_photo(date, a.set_photo, os.environ.get('UNSPLASH_ACCESS_KEY', ''))
        return 0
    report = {'date': date.isoformat(), 'status': 'failed', 'issues': [], 'warnings': []}

    def done(code):
        if a.report:
            json.dump(report, open(a.report, 'w'), ensure_ascii=False, indent=1, default=str)
        if a.summary:
            with open(a.summary, 'a') as f:
                f.write(summary_md(report))
        return code

    if os.path.exists(path) and not a.force and not a.research_only:
        print('An edition for %s already exists; nothing to do.' % date)
        report['status'] = 'exists'
        return done(0)
    print('Research: stories from %s to %s' % ((end - datetime.timedelta(hours=30)).astimezone(EAT).strftime('%d %b %H:%M'),
                                               end.astimezone(EAT).strftime('%d %b %H:%M EAT')))
    cands, report['feeds'] = gather(end)
    print('%d candidate stories' % len(cands))
    for c in cands: print('  [%d] %s: %s' % (c['score'], c['outlet'], c['title']))
    if a.research_only: return 0
    if len(cands) < 3:
        report['issues'] = ['only %d new stories found; no edition written' % len(cands)]
        return done(1)
    key = os.environ.get('OPENROUTER_API_KEY', '')
    if not key and not os.environ.get('GEMINI_API_KEY'):
        report['issues'] = ['neither OPENROUTER_API_KEY nor GEMINI_API_KEY is set']
        return done(1)
    number = last_number() + 1
    recent = []
    for p in past_editions(3):
        recent += [strip_tags(h) for h in re.findall(r'<h3>(.*?)</h3>', open(p).read(), re.S)]
    msgs = [{'role': 'system', 'content': STYLE}, {'role': 'user', 'content': prompt(date, number, cands, recent)}]
    srcs = {p['sid']: p for c in cands for p in [c] + c.get('also', [])}
    slugs = existing_slugs()
    best, errors = None, []
    models = pick_models(key)
    if not models:
        errors.append('no model found (set GEMINI_API_KEY or the OPENROUTER_MODEL variable)')
    for model in models:
        convo = list(msgs)
        for attempt in (1, 2):
            try:
                reply = chat(key, model, convo)
                ed = parse_json(reply)
            except Exception as e:
                print('%s attempt %d failed: %s' % (model, attempt, e))
                errors.append('%s: %s' % (model, e))
                time.sleep(5)
                break
            issues, warns = check(ed, srcs, date, number, slugs)
            print('%s attempt %d: %d issues, %d warnings' % (model, attempt, len(issues), len(warns)))
            if best is None or len(issues) < len(best[1]):
                best = (ed, issues, warns, model)
            if not issues: break
            convo += [{'role': 'assistant', 'content': reply},
                      {'role': 'user', 'content': 'The checker found these problems. Fix every one using only the '
                       'source texts, and return the whole corrected JSON object:\n- ' + '\n- '.join(issues)}]
        if best and not best[1]: break
    if not best:
        report['issues'] = ['no model returned a usable edition'] + errors[:6]
        return done(1)
    ed, issues, warns, model = best
    options, img = [], None
    ukey = os.environ.get('UNSPLASH_ACCESS_KEY', '')
    auto = os.environ.get('SAVANNAH_AUTO_PUBLISH', '') == 'true' and not issues
    if auto:                           # nobody reviews: prefer the curated African pool
        img = pick_image(ed['lead'].get('topic', ''))
    if ukey and not img:               # review mode, or the pool is used up
        topic = ed['lead'].get('topic', '')
        for q in (ed['lead'].get('photo_query') or '', '%s Kenya' % topic.lower(), '%s Africa' % topic.lower(), 'Nairobi'):
            q = africanise(q)
            if q == 'African': continue
            try:
                options = unsplash_options(q, ukey)
            except Exception as e:
                warns.append('Unsplash search failed: %s' % e)
                break
            if options: break
        if options:
            img = options[0]
            track_download(img, ukey)
            os.makedirs(PHOTOS, exist_ok=True)
            with open(os.path.join(PHOTOS, date.isoformat() + '.json'), 'w') as f:
                json.dump({'query': q, 'options': options, 'chosen': 1}, f, indent=1)
    try:
        if not img:
            img = pick_image(ed['lead'].get('topic', ''))
        if not img: warns.append('no unused photo left in data/savannah-images.json: the edition has no lead image')
        page = render(ed, srcs, date, number, img)
    except Exception as e:
        report['issues'] = issues + ['could not render the edition: %s' % e]
        return done(1)
    open(path, 'w').write(page)
    print('Wrote ' + os.path.relpath(path, ROOT))
    cited = set(ed['lead'].get('sources', [])) | {i for s in ed['stories'] for i in s.get('sources', [])}
    report.update(status='ok' if not issues else 'review', issues=issues, warnings=warns, model=model, number=number,
                  slug=ed['seo'].get('slug', ''), headline=ed['lead'].get('headline', ''), whatsapp=whatsapp(ed, date),
                  sources=[{'id': i, 'outlet': srcs[i]['outlet'], 'title': srcs[i]['title'], 'url': srcs[i]['url']}
                           for i in sorted(cited) if i in srcs],
                  image=(img or {}).get('id', ''),
                  photos=[{k: o[k] for k in ('id', 'name', 'page', 'thumb')} for o in options])
    return done(0)


def summary_md(r):
    out = ['## Daily Savannah, %s: %s' % (r['date'], {'ok': 'checks passed', 'review': 'needs a look',
                                                      'exists': 'already written', 'failed': 'not written'}[r['status']]), '']
    if r.get('headline'): out += ['**Lead:** %s' % r['headline'], '', 'Model: `%s`' % r.get('model', ''), '']
    if r['issues']: out += ['### Problems to fix', ''] + ['- ' + i for i in r['issues']] + ['']
    if r['warnings']: out += ['### Worth a look', ''] + ['- ' + w for w in r['warnings']] + ['']
    if r.get('sources'): out += ['### Sources used', ''] + ['- %s: [%s](%s)' % (s['outlet'], s['title'], s['url']) for s in r['sources']] + ['']
    if r.get('photos'):
        out += ['### Lead photo', '', 'Option 1 is in the edition. To switch, comment `/photo 2` or `/photo 3` on this pull request.', '']
        out += ['%d. [![option %d](%s)](%s) by %s' % (i, i, p['thumb'], p['page'], p['name']) for i, p in enumerate(r['photos'], 1)] + ['']
    if r.get('whatsapp'): out += ['### WhatsApp post', '', '```', r['whatsapp'], '```', '']
    if r.get('feeds'): out += ['<details><summary>Feeds</summary>', ''] + ['- %s: %s' % kv for kv in r['feeds'].items()] + ['', '</details>', '']
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    sys.exit(main())
