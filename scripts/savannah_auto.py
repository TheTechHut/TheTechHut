#!/usr/bin/env python3
"""Write a Daily Savannah edition automatically (GitHub Actions: daily-savannah.yml).

Three steps, and only the middle one uses an AI model:

  1. Research (code). Read the latest posts from the outlets in news_sources.py
     (WordPress API first, RSS as a fallback), sort each story into Kenya, Around
     Africa or Global tech, note its country, drop stories already covered, and keep
     the article text so every fact can be checked later. African countries the
     Savannah has not covered lately go to the front of the queue.
  2. Write (free model on OpenRouter). The model gets the stories and returns
     the edition as JSON: lede, lead story, up to 12 short stories in the three
     sections, 4 numbers and the SEO block. It never writes HTML, so it cannot break the page.
  3. Check (code). Every number and quote must appear in the cited source text,
     sources must be real and new, lengths and SEO rules must pass. Problems go
     back to the model once to fix. A short story that still fails is left out; if the
     lead, the numbers or the SEO text still fail, the edition is listed for a human.
  4. The day's biggest story from another African country or the wider world, when at
     least two outlets report it, is handed to breakout_auto.py --news, which writes
     a longer article about it the same evening.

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
import argparse, concurrent.futures, datetime, email.utils, html, json, os, re, sys, time
import urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import news_sources as ns

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDS = os.path.join(ROOT, 'blog', 'daily', '_src', 'editions')
POOL = os.path.join(ROOT, 'data', 'savannah-images.json')   # only photos of African people/places or neutral objects
PHOTOS = os.path.join(ROOT, 'blog', 'daily', '_src', 'photos')   # Unsplash options per edition (never deployed)
UTM = 'utm_source=the_tech_hut&utm_medium=referral'
EAT = datetime.timezone(datetime.timedelta(hours=3))
UA = 'TheTechHutBot/1.0 (+https://thetechhut.co/blog/daily/; The Daily Savannah news digest)'
SUFFIX = ' | The Daily Savannah'
SITE = 'https://thetechhut.co'

SOURCES = ns.SOURCES          # the outlets, and how a story gets its region and country: scripts/news_sources.py
REGIONS = ('kenya', 'africa', 'global')
SECTION = {'kenya': 'Kenya', 'africa': 'Around Africa', 'global': 'Global tech'}
LETTER = {'kenya': 'K', 'africa': 'A', 'global': 'G'}
HOURS = {'kenya': 30, 'africa': 54, 'global': 30}      # smaller African outlets do not publish every day
MAX_CANDS = {'kenya': 8, 'africa': 13, 'global': 7}    # stories shown to the model
SHORTS = {'kenya': (2, 4), 'africa': (3, 5), 'global': (2, 3)}   # short stories per section, when there is enough news
PER_COUNTRY = 2                                        # so one big country cannot fill "Around Africa"
KENYA = re.compile(r'\b(Kenya\w*|Nairobi|Mombasa|Kisumu|Nakuru|Eldoret|Konza|Safaricom|M-?PESA|KRA|Ruto|ODPC|'
                   r'Communications Authority|eCitizen|Kabogo|KICC|Equity Bank|KCB|NCBA|East Africa\w*)\b', re.I)
BIG = re.compile(r'\b(ai|openai|anthropic|google|microsoft|apple|meta|amazon|nvidia|spacex|starlink|layoffs?|jobs?|hir(?:es|ing)|breach\w*|'
                 r'hack\w*|vulnerabilit\w*|zero-day|ban\w*|court|law|regulat\w*|outage|open.?source|visa|remote work|acqui\w*|billion)\b', re.I)
SKIP_TITLE = re.compile(r'\b(review|price in kenya|prices in kenya|how to|explained|best \w+ phones|deals?|'
                        r'giveaway|horoscope|sponsored|partner content|results? 20\d\d|battlefield|coupons?|promo codes?|webinar|podcast|'
                        r'gift guide|hands-on|how we|opinion|op-ed)\b', re.I)
TOPICS = ['AI', 'FINTECH', 'POLICY', 'STARTUPS', 'TELCOS', 'INFRASTRUCTURE', 'SECURITY', 'GOVERNMENT', 'PAYMENTS',
          'FUNDING', 'MARKETS', 'GADGETS', 'SKILLS', 'CAREERS', 'MOBILITY', 'HEALTH', 'CRYPTO', 'BANKING', 'MEDIA',
          'EVENTS', 'WORLD', 'TAX', 'JOBS', 'ENERGY', 'AGRITECH', 'EDTECH', 'ECOMMERCE']
CTAS = ['/cv-pack', '/remote', '/apprenticeship', '/jobs', 'whatsapp']
BANNED = ['game-changer', 'game changer', 'revolutioni', 'delve', 'in conclusion', 'landscape of', 'ever-evolving',
          'cutting-edge', 'seamless', 'unlock the', 'in today\'s', 'buckle up', 'groundbreaking']


# ---------------------------------------------------------------- research

def fetch(url, timeout=25, data=None, headers=None, limit=None):
    """The body of a page. `timeout` is the longest silence allowed; `limit` caps the whole answer, for
    replies that arrive piece by piece."""
    h = {'User-Agent': UA, 'Accept': '*/*'}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        if not limit: return r.read()
        start, out = time.monotonic(), []
        while True:
            piece = r.read1(65536)
            if not piece: return b''.join(out)
            out.append(piece)
            if time.monotonic() - start > limit: raise TimeoutError('no complete answer after %d seconds' % limit)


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


def clean_url(u):
    """The article's address without the utm_ tags some feeds add."""
    u = (u or '').strip()
    base, _, q = u.partition('?')
    keep = [x for x in q.split('&') if x and not x.lower().startswith('utm_')]
    return base + ('?' + '&'.join(keep) if keep else '')


def _post(src, url, title, date, text, **k):
    if src['lang'] != 'en': title, text = ns.english_numbers(title), ns.english_numbers(text)
    return dict(outlet=src['name'], src=src, url=clean_url(url), title=title, date=date, text=text, **k)


def wp_posts(src):
    raw = fetch(src['base'] + '/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content')
    out = []
    for p in json.loads(raw):
        d = datetime.datetime.fromisoformat(p['date_gmt']).replace(tzinfo=datetime.timezone.utc)
        out.append(_post(src, p['link'], strip_tags(p['title']['rendered']), d, text_of(p['content']['rendered'])))
    return out


def rss_posts(src):
    root = ET.fromstring(fetch(src['feed'] or src['base'] + '/feed/').strip())
    out = []
    for it in root.iter('item'):
        try:
            d = email.utils.parsedate_to_datetime(it.findtext('pubDate')).astimezone(datetime.timezone.utc)
        except Exception:
            continue
        full = it.findtext('{http://purl.org/rss/1.0/modules/content/}encoded') or it.findtext('description') or ''
        text = text_of(full)
        out.append(_post(src, it.findtext('link'), strip_tags(it.findtext('title')), d, text, needs_text=len(text) < 700))
    return out


def read_source(src):
    """(posts, status line) of one outlet; never raises."""
    why = ''
    for how in ((rss_posts,) if src['feed'] else (wp_posts, rss_posts)):
        try:
            got = how(src)
            return got, '%s: %d posts' % (how.__name__[:-6], len(got))
        except Exception as e:
            why = 'failed (%s)' % (str(e)[:60] or type(e).__name__)
    return [], why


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


def last_covered(before, n=45):
    """{country code: days since the Savannah last had a story from it}, from the editions' SEO blocks."""
    out = {}
    for p in past_editions(n):
        m = re.search(r'"countries":\s*\[([^\]]*)\]', open(p).read())
        days = (before - datetime.date.fromisoformat(os.path.basename(p)[:10])).days
        for c in re.findall(r'"([A-Z]{2})"', m.group(1) if m else ''):
            if days > 0: out[c] = min(days, out.get(c, days))
    return out


def score(p, covered):
    """How much a story deserves a place. Being reported by several outlets counts in pick()."""
    head = p['title']
    if p['region'] == 'kenya':
        return len(KENYA.findall(head + ' ' + p['text'][:3000])) + (3 if p['src']['region'] == 'kenya' else 0) + (2 if KENYA.search(head) else 0)
    s = 2 * min(2, len(ns.TECH.findall(head))) + min(3, len(BIG.findall(head)))
    if p['region'] == 'africa' and p['country']:
        s += min(5, covered.get(p['country'], 99) // 3)      # a country not covered for two weeks or more: +5
    return s


def same_story(a, b):
    """Two outlets on one event. Across languages the headlines share only names, so two of those are enough
    when the country is the same: 'Maroc Telecom acquiert ... Dataprotect' and 'Maroc Telecom to Buy Dataprotect'."""
    if similar(a['title'], b['title']) > 0.5: return True
    if a['src']['lang'] == b['src']['lang'] or a['country'] != b['country']: return False
    return len({w for w in words(a['title']) & words(b['title']) if not ns.countries(w)}) >= 2


def pick(posts, covered):
    """The candidates, at most MAX_CANDS a region and PER_COUNTRY a country (Kenya aside)."""
    groups = []
    for p in sorted(posts, key=lambda p: (-p['score'], -p['date'].timestamp())):
        twin = next((k for k in groups if same_story(p, k)), None)
        if twin:                                      # one story, several outlets: keep them together
            twin.setdefault('also', []).append(p)
        else:
            groups.append(p)
    for i, g in enumerate(groups):                    # an English report leads its group: it is easier to check against
        if g['src']['lang'] != 'en' and any(x['src']['lang'] == 'en' for x in g.get('also', [])):
            both = sorted([g] + g.pop('also'), key=lambda x: x['src']['lang'] != 'en')
            groups[i] = dict(both[0], also=both[1:], score=g['score'])
    for g in groups:
        g['outlets'] = len({x['outlet'] for x in [g] + g.get('also', [])})
        g['score'] += 3 * (g['outlets'] - 1)
    groups.sort(key=lambda p: (-p['score'], -p['date'].timestamp()))
    keep, per = [], {}
    for r in REGIONS:
        n = 0
        for g in groups:
            if g['region'] != r or n >= MAX_CANDS[r]: continue
            c = g['country'] if r == 'africa' else ''
            if c and per.get(c, 0) >= PER_COUNTRY: continue
            per[c] = per.get(c, 0) + 1
            keep.append(g); n += 1
    return keep


def gather(end, log=print):
    """(candidates in region order, {outlet: status})"""
    seen, recent_heads = used_urls(), []
    for p in past_editions(4):
        recent_heads += [strip_tags(h) for h in re.findall(r'<h3>(.*?)</h3>', open(p).read(), re.S)]
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        got = list(ex.map(read_source, SOURCES))
    status = {s['name']: st for s, (_, st) in zip(SOURCES, got)}
    fresh = []
    for p in (p for posts, _ in got for p in posts):
        if not p['url'] or norm_url(p['url']) in seen or not p['title']: continue
        if not (end - datetime.timedelta(hours=HOURS[p['src']['region']]) <= p['date'] <= end): continue
        if SKIP_TITLE.search(p['title']): continue
        if p['src']['general'] and not ns.is_tech(p['title'], p['text']): continue
        if any(similar(p['title'], h) > 0.6 for h in recent_heads): continue
        seen.add(norm_url(p['url']))
        p['region'], p['country'] = ns.where(p['title'], p['text'], p['src'])
        fresh.append(p)
    covered = last_covered(end.astimezone(EAT).date())
    for p in fresh: p['score'] = score(p, covered)
    keep = pick(fresh, covered)

    def full(p):                                      # excerpts only in the feed: read the article itself
        if not p.pop('needs_text', False): return
        try:
            t = text_of(fetch(p['url']).decode('utf-8', 'replace'))
            if p['src']['lang'] != 'en': t = ns.english_numbers(t)
            if len(t) > len(p['text']): p['text'] = t
        except Exception:
            pass
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        list(ex.map(full, [x for k in keep for x in [k] + k.get('also', [])]))
    keep = [k for k in keep if len(k['text']) >= 200]      # too little to write or check anything from
    for name, st in status.items(): log('  %-22s %s' % (name, st))
    return keep, status


def feature_options(cands):
    """Stories big enough for the day's longer article: not Kenyan, and reported by two or more outlets."""
    return [c['sid'] for c in sorted(cands, key=lambda c: -c['score'])
            if c['region'] != 'kenya' and c.get('outlets', 1) >= 2 and sum(len(x['text']) for x in [c] + c.get('also', [])) >= 2500][:5]


# ---------------------------------------------------------------- the model

# Free OpenRouter models from general-purpose families. Others (tool-call routers, tiny or
# experimental models) cannot write the edition's JSON and only waste a turn.
FAMILIES = ['qwen', 'deepseek', 'llama', 'gpt-oss', 'glm', 'kimi', 'mistral', 'gemma']
GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/'


def gemini_models(log=print):
    """Gemini models to try through Google AI Studio's free tier, newest first: [] without GEMINI_API_KEY.
    Two Flash models and the newest Flash-Lite, because Google runs out of capacity one model at a time
    (HTTP 503 "high demand", or no answer at all)."""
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
    lite = sorted((i for i in ids if re.fullmatch(r'gemini-[\d.]+-flash-lite', i)), key=ver, reverse=True)
    return (out[:2] or ['gemini-2.5-flash']) + lite[:1]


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


def rounds(models, done, pause=240, budget=1320):
    """The models to try, in order; if none gave a usable answer, the best four once more after a pause.
    Free models are often all busy at the same moment, and are free again a few minutes later."""
    start = time.monotonic()
    yield from models
    if models and not done() and time.monotonic() - start < budget:
        print('Every model was busy or failed; trying again in %d minutes' % (pause // 60))
        time.sleep(pause)
        yield from models[:4]


def answer_text(raw):
    """The text of a chat reply, sent whole (JSON) or piece by piece (server-sent events)."""
    raw = raw.decode('utf-8', 'replace').strip()
    if raw.startswith(('{', '[')):
        r = json.loads(raw)
        if isinstance(r, list): r = r[0]
        if 'error' in r: raise RuntimeError(str(r['error'])[:200])
        return r['choices'][0]['message']['content'] or ''
    out = []
    for line in raw.splitlines():
        if not line.startswith('data:') or line[5:].strip() in ('', '[DONE]'): continue
        r = json.loads(line[5:])
        if 'error' in r: raise RuntimeError(str(r['error'])[:200])
        for c in r.get('choices') or []:
            out.append((c.get('delta') or {}).get('content') or '')
    return ''.join(out)


RETRY_WAITS = (20, 45)     # seconds to wait before retrying a busy free model (HTTP 429/502/503)


def chat(key, model, messages, waits=None):
    if model.startswith('gemini:'):        # Google AI Studio, through its OpenAI-compatible endpoint
        url, who = GEMINI + 'chat/completions', 'Gemini'
        auth = os.environ.get('GEMINI_API_KEY', '').strip()
        body = {'model': model[7:], 'messages': messages, 'temperature': 0.3, 'max_tokens': 16000,
                'reasoning_effort': 'low'}      # its long "thinking" took more than four minutes and timed out
    else:
        url, who, auth = 'https://openrouter.ai/api/v1/chat/completions', 'OpenRouter', key
        body = {'model': model, 'messages': messages, 'temperature': 0.3, 'max_tokens': 10000}
    body['stream'] = True          # pieces arrive as they are written, so a slow answer is not cut off
    waits = RETRY_WAITS if waits is None else waits
    for attempt in range(len(waits) + 1):
        try:
            raw = fetch(url, timeout=150, limit=360, data=json.dumps(body).encode(), headers={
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
            if e.code == 400 and body.pop('reasoning_effort', None) and attempt < len(waits):
                continue                               # a model that does not know the setting: ask without it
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
    return answer_text(raw)


def parse_json(s):
    s = re.sub(r'<think>.*?</think>', '', s, flags=re.S)
    i, j = s.find('{'), s.rfind('}')
    if i == -1 or j == -1: raise ValueError('no JSON object in the reply')
    return json.loads(s[i:j + 1])


STYLE = """You write The Daily Savannah, a daily briefing on tech in Africa for The Tech Hut (thetechhut.co).
Readers are developers, students and tech workers across Africa, many of them in Kenya, reading on a phone.

Rules:
- Use ONLY facts found in the source texts you are given. Never add numbers, names, dates or quotes that are not in them.
- Copy every number exactly as the source gives it (you may add thousands commas). Do not convert currencies or round.
- Attribute claims ("Safaricom says", "the group claims"). Mark anything unconfirmed as unconfirmed.
- A person who is accused or arrested has not been found guilty: say "accused of" or "police allege".
- Plain words, UK spelling, short sentences, one idea per sentence. No hype, no exclamation marks, no emojis.
- Never use: game-changer, revolutionise, delve, landscape, seamless, cutting-edge, groundbreaking.
- The lead is the most useful story of the day for tech workers anywhere in Africa (policy, jobs, money and security
  beat gadgets). It is a K or an A story. Kenya leads only when it has the bigger story. Never lead with a G story.
- The lead dek is 90-180 words and ends with a sentence that starts "Why it matters here:", where "here" is Africa.
- Each short story is 30-80 words. Headlines are sentence case, 6-14 words, and state what happened.
- Name the country in every A story, in the headline or the first sentence: most readers live somewhere else.
- Around Africa covers as many different countries as it can, and prefers those named first in the list of stories.
- End every G story with one plain sentence on what it means for tech workers in Africa. Add no new facts in it.
- Some sources are in French or Portuguese. Write in English, and never put a translated sentence in quotation marks.
- Do not repeat a story listed under "Already covered" unless there is real news since.
- Write in your own words. Never copy more than 8 words in a row from a source, except inside a short attributed quote.
- Photos must reflect Africa: African people, African places, or neutral objects. The photo_query must name Africa,
  or the lead's African country or city (e.g. "African woman mobile money", "Kigali street", "Lagos market").
Return only one JSON object, no other text."""

SCHEMA = """{
 "lede": "one sentence, 35-70 words, naming the lead and two other stories from other sections, joined with semicolons",
 "lead": {"topic": "one of TOPICS", "headline": "...", "dek": "...", "sources": ["A1", "A1a"],
          "photo_query": "2-5 plain words for a stock photo that shows Africa; no people's names or brands (e.g. 'African woman mobile money', 'Kigali street')"},
 "stories": [ {"topic": "...", "headline": "...", "text": "...", "sources": ["K2"]} ],   // %(shorts)s; each story cites sources of one number only
 "numbers": [ {"value": "116,116", "label": "under 6 words", "source": "A2"} ],          // exactly 4, from stories in this edition, not all from one country
 "seo": {
   "seo_title": "max 65 characters INCLUDING the ending ' | The Daily Savannah'",
   "slug": "3-7 lowercase words joined by hyphens, from the lead",
   "meta_description": "145-155 characters naming the top 3 stories",
   "faqs": [ {"q": "a question a reader in Africa would type into Google", "a": "40-50 words, **bold** 2-3 key facts"} ],  // exactly 3
   "summary": "2 sentences: 'The Daily Savannah from The Tech Hut (thetechhut.co) reported on <date> that ...'",
   "cta": "one of /jobs, /remote, /cv-pack, /apprenticeship, whatsapp",
   "breakout": [ {"slug": "...", "search_intent": "informational|commercial", "proposed_title": "...",
                  "target_keywords": ["three", "search", "phrases"], "outline": ["four", "section", "headings", "here"],
                  "recommended_cta_path": "/jobs"} ]   // 1 or 2 evergreen article ideas for Kenyan searchers
 },
 "feature": %(feature)s
}"""
FEATURE = """{"source": "one id from: %s", "slug": "3-7 lowercase words joined by hyphens", "title": "a headline of 6-14 words for a longer article on that one story",
             "target_keywords": ["three", "search", "phrases"], "outline": ["three or four section headings: what happened, the background, what it means for people in Africa"]}"""


def wanted(cands):
    """{section: (fewest, most)} short stories, given how much news there is today. The lead uses up one story."""
    have = {r: sum(c['region'] == r for c in cands) for r in REGIONS}
    if have['kenya'] + have['africa']:               # the lead comes from the fuller of the two
        have['kenya' if have['kenya'] - SHORTS['kenya'][0] > have['africa'] - SHORTS['africa'][0] else 'africa'] -= 1
    return {r: (min(lo, max(0, have[r] - 1)), hi) for r, (lo, hi) in SHORTS.items()}


def number_sources(cands):
    """Give every source an id: K1, A1, G1, and A1a, A1b for other outlets on the same story. -> {id: post}"""
    n, srcs = {}, {}
    for c in cands:
        l = LETTER[c['region']]
        n[l] = n.get(l, 0) + 1
        for j, p in enumerate(([c] + c.get('also', []))[:9]):
            p['sid'] = '%s%d%s' % (l, n[l], '' if j == 0 else 'abcdefgh'[j - 1])
            p['region'], p['country'] = c['region'], c['country']      # one story, one section
            srcs[p['sid']] = p
    return srcs


def prompt(date, number, cands, recent):
    if any('sid' not in c for c in cands): number_sources(cands)
    lines = []
    for r in REGIONS:
        group = [c for c in cands if c['region'] == r]
        if group: lines.append('## %s (%s stories)' % (SECTION[r], LETTER[r]))
        for c in group:
            for j, p in enumerate(([c] + c.get('also', []))[:3]):
                place = ' | ' + (ns.country_name(c['country']) if c['country'] else 'Africa-wide') if r == 'africa' else ''
                lines.append('### %s%s | %s | %s\n%s\n%s' % (p['sid'], place, p['outlet'], p['date'].astimezone(EAT).strftime('%a %d %b %H:%M EAT'),
                                                            p['title'], p['text'][:1900 if j == 0 else 700]))
    want = wanted(cands)
    shorts = ', '.join('%s %s' % ('%d to %d' % want[r] if want[r][0] else 'up to %d' % want[r][1], SECTION[r]) for r in REGIONS
                       if any(c['region'] == r for c in cands))
    opts = feature_options(cands)
    schema = SCHEMA % {'shorts': shorts + ' stories, not counting the lead', 'feature': FEATURE % ', '.join(opts) if opts else 'null'}
    return ('Edition date: %s. Edition number: Nº %d.\nTOPICS: %s\n\nAlready covered in the last editions:\n- %s\n\n'
            'JSON shape:\n%s\n\nSource stories (cite them by id; ids with a letter at the end are other outlets reporting the same story):\n\n%s'
            % (date.strftime('%A, %-d %B %Y'), number, ', '.join(TOPICS), '\n- '.join(recent[:30]), schema, '\n\n'.join(lines)))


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


def base_id(i):
    """A1b -> A1: other outlets on the same story count as the same source."""
    return re.sub(r'[a-h]$', '', i)


def section_of(story, srcs):
    ids = [i for i in story.get('sources') or [] if i in srcs]
    return srcs[ids[0]].get('region', 'kenya') if ids else 'kenya'


def country_of(story, srcs):
    ids = [i for i in story.get('sources') or [] if i in srcs]
    return srcs[ids[0]].get('country', '') if ids else ''


def lifted(text, pool, n=16):
    """The first run of n words copied from a source outside quotation marks, or ''."""
    own = re.sub(r'[“"][^”"]*[”"]', ' | ', text)
    flat = ' ' + ' '.join(re.findall(r'[a-z0-9]+', pool.lower())) + ' '
    for part in own.split('|'):
        w = re.findall(r'[a-z0-9]+', part.lower())
        for i in range(len(w) - n + 1):
            if ' ' + ' '.join(w[i:i + n]) + ' ' in flat: return ' '.join(w[i:i + n])
    return ''


def check(ed, srcs, date, number, existing_slugs, want=None):
    """Return (issues, warnings). Issues block automatic publishing. `want` is wanted(cands)."""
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
        copied = lifted(text, pool) if ids else ''
        if copied: I('%s: copies its source word for word ("%s..."); say it in your own words' % (where, copied[:70]))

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
    if section_of(lead, srcs) == 'global' and any(x.get('region') in ('kenya', 'africa') for x in srcs.values()):
        I('the lead must be a K or an A story, not a G story')
    want = want or {r: (0, hi) for r, (lo, hi) in SHORTS.items()}
    for r in REGIONS:
        n, (lo, hi) = sum(section_of(x, srcs) == r for x in stories), want[r]
        if not lo <= n <= hi + 1: I('%d %s stories (need %d-%d)' % (n, SECTION[r], lo, hi))
    if len(stories) < 2: I('%d short stories (need at least 2)' % len(stories))
    places_in = [country_of(x, srcs) for x in stories if section_of(x, srcs) == 'africa']
    if len(places_in) >= 3 and len(set(places_in)) < 3: W('Around Africa covers only %d countries' % len(set(places_in)))
    used, told = set(lead.get('sources') or []), [lead.get('headline', '')]
    for k, s in enumerate(stories, 1):
        ids_ok(s.get('sources'), 'story %d' % k)
        nw = len(s.get('text', '').split())
        if not 20 <= nw <= 110: I('story %d is %d words (aim for 30-80)' % (k, nw))
        if not 20 <= len(s.get('headline', '')) <= 130: I('story %d headline is %d characters' % (k, len(s.get('headline', ''))))
        facts(s.get('headline', '') + ' ' + s.get('text', ''), s.get('sources'), 'story %d' % k)
        base = {base_id(i) for i in s.get('sources') or []}
        if len({i[:1] for i in base}) > 1: I('story %d mixes sources from different sections' % k)
        if base & {base_id(i) for i in used}: I('story %d repeats a source already used above' % k)
        used |= set(s.get('sources') or [])
        if any(similar(s.get('headline', ''), h) > 0.7 for h in told): I('story %d tells the same story as another one above' % k)
        told.append(s.get('headline', ''))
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


def _has(n, word, src):
    t = src['text'] + ' ' + src['title']
    return n in _num(t) or rounded_from(n, word, values(t))


def cite_siblings(ed, srcs):
    """A figure taken from another outlet on the same story (A1a) while only A1 is cited: cite that outlet too."""
    try:
        for s in [ed['lead']] + ed['stories']:
            ids = [i for i in s.get('sources') or [] if i in srcs]
            near = [i for i in srcs if i not in ids and base_id(i) in {base_id(x) for x in ids}]
            for n, word in VAL.findall(_num(' '.join(str(s.get(k, '')) for k in ('headline', 'dek', 'text')))):
                if ids and not any(_has(n, word, srcs[i]) for i in ids):
                    hit = next((i for i in near if _has(n, word, srcs[i])), None)
                    if hit: ids.append(hit); near.remove(hit); s['sources'] = ids
        for x in ed['numbers']:
            i, found = x.get('source'), VAL.findall(_num(str(x.get('value', ''))))
            if i in srcs and found and not all(_has(n, w, srcs[i]) for n, w in found):
                x['source'] = next((j for j in srcs if base_id(j) == base_id(i) and all(_has(n, w, srcs[j]) for n, w in found)), i)
    except (KeyError, TypeError, AttributeError):
        pass                                                  # a malformed reply: check() reports it
    return ed


def prune(ed, srcs, *args):
    """Leave out short stories that still fail a check, as long as the edition stays complete: one bad
    figure in story 9 should not hold back the other eleven. -> (edition, issues, warnings, left out)"""
    issues, warns = check(ed, srcs, *args)
    out, dropped = ed, []
    while True:
        bad = sorted({int(m.group(1)) for m in (re.match(r'story (\d+)\b', i) for i in issues) if m}, reverse=True)
        if not bad: break
        s = out['stories'][bad[0] - 1]
        base = {base_id(i) for i in s.get('sources') or []}
        if any(base_id(n.get('source') or '') in base for n in out['numbers']): break       # its figure is in the numbers
        if similar(s.get('headline', ''), out['lede'] + ' ' + out['seo'].get('meta_description', '')) > 0.5: break   # and the lede promises it
        trial = dict(out, stories=[x for x in out['stories'] if x is not s])
        i2, w2 = check(trial, srcs, *args)
        if len(i2) >= len(issues): break
        out, issues, warns = trial, i2, w2
        dropped.append(s.get('headline', ''))
    return out, issues, warns, dropped


def tidy_feature(ed, srcs, cands, existing=()):
    """The longer article's brief with its sources' links, or None. Never blocks the edition."""
    f = ed.get('feature')
    if not isinstance(f, dict) or f.get('source') not in feature_options(cands): return None
    slug, title = str(f.get('slug', '')), str(f.get('title', '')).strip()
    heads = [str(h).strip() for h in f.get('outline') or [] if str(h).strip()][:4]
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+){1,8}', slug) or len(slug) > 60 or not 20 <= len(title) <= 110 or len(heads) < 3: return None
    if slug in existing or os.path.isdir(os.path.join(ROOT, 'blog', slug)) or os.path.isdir(os.path.join(ROOT, 'blog', '_src', 'scheduled', slug)): return None
    ids = [i for i in srcs if base_id(i) == f['source']]
    return {'slug': slug, 'title': title, 'target_keywords': [str(k) for k in f.get('target_keywords') or []][:3], 'outline': heads,
            'country': srcs[f['source']].get('country', ''), 'region': srcs[f['source']]['region'],
            'sources': [srcs[i]['url'] for i in ids]}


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
    if section_of(lead, srcs) == 'africa':
        kicker += ' · ' + (ns.country_name(country_of(lead, srcs)) if country_of(lead, srcs) else 'Africa')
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
    for r in REGIONS:
        group = [s for s in ed['stories'] if section_of(s, srcs) == r]
        if not group: continue
        out.append('      <h2 class="ed-region" id="%s">%s</h2>' % (SECTION[r].lower().replace(' ', '-'), SECTION[r]))
        for s in group:
            top = s.get('topic', '').upper()
            code = country_of(s, srcs)
            place = '' if r != 'africa' else ' &middot; ' + esc(ns.country_name(code) if code else 'Africa')
            out += ['      <article class="story">',
                    '        <div class="thumb">%s%s</div>' % (esc(top if top in TOPICS else 'NEWS'), place),
                    '        <div class="txt">',
                    '          <h3>%s</h3>' % esc(s['headline']),
                    '          <p>%s</p>' % esc(s['text']),
                    '          <p class="story-src">%s</p>' % links([i for i in s['sources'] if i in srcs], srcs),
                    '        </div>', '      </article>', '']
    out += ['    </div>', '', '    <div class="numbers">']
    for n in ed['numbers']:
        out.append('      <div class="num"><b>%s</b><span>%s</span></div>' % (esc(n['value']), esc(n['label'])))
    seen = [country_of(x, srcs) for x in [lead] + ed['stories']]
    seo = dict(ed['seo'], countries=sorted({c for c in seen if c}))       # read back by last_covered()
    if ed.get('feature'): seo['feature'] = ed['feature']                  # build_daily.py writes its draft
    out += ['    </div>', '', '<script type="application/json" id="seo">',
            json.dumps(seo, ensure_ascii=False, indent=1), '</script>', '']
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
    return q if AFRICA.search(q) or ns.countries(q) else ('African ' + q).strip()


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


def pick_image(topic, country='KE'):
    """A curated photo not used yet. A story from another country never gets a photo of Nairobi."""
    try:
        pool = json.load(open(POOL))
    except (OSError, ValueError):
        return None
    used = used_photo_ids()
    free = [p for p in pool if p['id'] not in used and (country == 'KE' or not KENYA.search(p['alt']))]
    match = [p for p in free if topic.upper() in [t.upper() for t in p.get('topics', [])]]
    return (match or free or [None])[0]


def whatsapp(ed, date, srcs={}):
    first = []                                         # one headline from each section, then fill up to three
    for r in ('africa', 'kenya', 'global'):
        first += [s for s in ed['stories'] if section_of(s, srcs) == r][:1]
    first += [s for s in ed['stories'] if s not in first]
    heads = '; '.join(s['headline'] for s in first[:3])
    return ('📰 The Daily Savannah, %s: %s\n\nPlus: %s\n\nRead it on The Tech Hut 👇\n%s/blog/daily/%s-%s/'
            % (date.strftime('%-d %B %Y'), ed['lead']['headline'], heads, SITE, date.isoformat(), ed['seo']['slug']))


# ---------------------------------------------------------------- main

def edition_date(now):
    """The day an edition belongs to. GitHub often starts the evening run hours late, after midnight: until
    05:00 it is still yesterday's edition. Dating it today made the next evening's runs think they were done."""
    return (now - datetime.timedelta(hours=5)).date()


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
    date = datetime.date.fromisoformat(a.date) if a.date else edition_date(now)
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
    print('Research: stories up to %s (Kenya and global: last %d hours, the rest of Africa: last %d)' % (
        end.astimezone(EAT).strftime('%d %b %H:%M EAT'), HOURS['kenya'], HOURS['africa']))
    cands, report['feeds'] = gather(end)
    srcs = number_sources(cands)
    print('%d candidate stories: %s' % (len(cands), ', '.join('%s %d' % (SECTION[r], sum(c['region'] == r for c in cands)) for r in REGIONS)))
    for c in cands: print('  %-4s [%d] %-24s %s: %s' % (c['sid'], c['score'], ns.country_name(c['country']) if c['region'] != 'global' else 'World', c['outlet'], c['title']))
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
    for p in past_editions(3)[::-1]:
        recent += [strip_tags(h) for h in re.findall(r'<h3>(.*?)</h3>', open(p).read(), re.S)]
    msgs = [{'role': 'system', 'content': STYLE}, {'role': 'user', 'content': prompt(date, number, cands, recent)}]
    slugs, want = existing_slugs(), wanted(cands)
    best, errors, dropped = None, [], []
    models = pick_models(key)
    if not models:
        errors.append('no model found (set GEMINI_API_KEY or the OPENROUTER_MODEL variable)')
    for model in rounds(models, lambda: best):
        convo = list(msgs)
        for attempt in (1, 2):
            try:
                reply = chat(key, model, convo)
                ed = cite_siblings(parse_json(reply), srcs)
            except Exception as e:
                print('%s attempt %d failed: %s' % (model, attempt, e))
                errors.append('%s: %s' % (model, e))
                time.sleep(5)
                break
            issues, warns = check(ed, srcs, date, number, slugs, want)
            left = []
            if issues and attempt == 2: ed, issues, warns, left = prune(ed, srcs, date, number, slugs, want)
            print('%s attempt %d: %d issues, %d warnings' % (model, attempt, len(issues), len(warns)))
            if best is None or len(issues) < len(best[1]):
                best, dropped = (ed, issues, warns, model), left
            if not issues: break
            convo += [{'role': 'assistant', 'content': reply},
                      {'role': 'user', 'content': 'The checker found these problems. Fix every one using only the '
                       'source texts, and return the whole corrected JSON object:\n- ' + '\n- '.join(issues)}]
        if best and not best[1]: break
    if not best:
        report['issues'] = ['no model returned a usable edition'] + errors[:6]
        return done(1)
    ed, issues, warns, model = best
    warns += ['left out a story that failed its checks: ' + h for h in dropped]
    ed['feature'] = tidy_feature(ed, srcs, cands, slugs)
    where = country_of(ed['lead'], srcs) or ('KE' if section_of(ed['lead'], srcs) == 'kenya' else '')
    options, img = [], None
    ukey = os.environ.get('UNSPLASH_ACCESS_KEY', '')
    auto = os.environ.get('SAVANNAH_AUTO_PUBLISH', '') == 'true' and not issues
    if auto:                           # nobody reviews: prefer the curated African pool
        img = pick_image(ed['lead'].get('topic', ''), where)
    if ukey and not img:               # review mode, or the pool is used up
        topic = ed['lead'].get('topic', '')
        for q in (ed['lead'].get('photo_query') or '', '%s %s' % (ns.country_name(where), topic.lower()), '%s Africa' % topic.lower(),
                  'Nairobi' if where == 'KE' else 'African city'):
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
            img = pick_image(ed['lead'].get('topic', ''), where)
        if not img: warns.append('no unused photo left in data/savannah-images.json: the edition has no lead image')
        page = render(ed, srcs, date, number, img)
    except Exception as e:
        report['issues'] = issues + ['could not render the edition: %s' % e]
        return done(1)
    open(path, 'w').write(page)
    print('Wrote ' + os.path.relpath(path, ROOT))
    cited = set(ed['lead'].get('sources', [])) | {i for s in ed['stories'] for i in s.get('sources', [])}
    report.update(status='ok' if not issues else 'review', issues=issues, warnings=warns, model=model, number=number,
                  slug=ed['seo'].get('slug', ''), headline=ed['lead'].get('headline', ''), whatsapp=whatsapp(ed, date, srcs), feature=(ed.get('feature') or {}).get('title', ''),
                  counts={SECTION[r]: sum(section_of(s, srcs) == r for s in ed['stories']) for r in REGIONS},
                  countries=[ns.country_name(c) for c in sorted({country_of(s, srcs) for s in [ed['lead']] + ed['stories']} - {''})],
                  sources=[{'id': i, 'outlet': srcs[i]['outlet'], 'title': srcs[i]['title'], 'url': srcs[i]['url']}
                           for i in sorted(cited) if i in srcs],
                  image=(img or {}).get('id', ''),
                  photos=[{k: o[k] for k in ('id', 'name', 'page', 'thumb')} for o in options])
    return done(0)


def summary_md(r):
    out = ['## Daily Savannah, %s: %s' % (r['date'], {'ok': 'checks passed', 'review': 'needs a look',
                                                      'exists': 'already written', 'failed': 'not written'}[r['status']]), '']
    if r.get('headline'): out += ['**Lead:** %s' % r['headline'], '', 'Model: `%s`' % r.get('model', ''), '']
    if r.get('counts'): out += ['**Stories:** %s, plus the lead' % ', '.join('%s %d' % kv for kv in r['counts'].items()), '',
                                '**African countries:** ' + (', '.join(r['countries']) or 'none'), '']
    if r.get('feature'): out += ['**Longer article to follow:** ' + r['feature'], '']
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
