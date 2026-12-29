#!/usr/bin/env python3
"""Build The Daily Savannah from source fragments.

Sources (the only files you edit):
  blog/daily/_src/layout.html          shared chrome: <style>, header, footer, script
  blog/daily/_src/editions/YYYY-MM-DD.html   one edition per file, e.g.
      <!-- date: Saturday, 29 August 2026 -->
      <!-- number: Edition Nº 3 -->
      <p class="edition-lede">One sentence framing the day.</p>
      <article class="lead"> ... </article>
      <div class="story-list"> ... </div>
      <div class="numbers"> ... </div>
      <script type="application/json" id="seo"> ... </script>   (optional, see SEO below)

SEO (optional, one JSON block at the end of an edition source):
  { "seo_title": "under 65 characters, ends | The Daily Savannah",
    "slug": "lowercase-words-from-the-title" (set once, then never change it),
    "meta_description": "145-155 characters naming the top 3 stories",
    "faqs": [ { "q": "a question a reader in Africa would type", "a": "40-50 words, **bold** key facts" } x3 ],
    "summary": "2 sentences naming The Tech Hut (thetechhut.co), The Daily Savannah, the date and key figures",
    "cta": "/cv-pack" | "/remote" | "/apprenticeship" | "/jobs" | "whatsapp",
    "breakout": [ 0-3 x { "slug", "search_intent", "proposed_title", "target_keywords": [3], "outline": [4], "recommended_cta_path" } ],
    "countries": ["RW", "NG"],   African countries in the edition (savannah_auto.py reads it to rotate countries)
    "feature": { "slug", "title", "target_keywords", "outline", "country", "region", "sources": [urls] } }   the day's longer article
  The page then uses seo_title and meta_description, shows "In short" (summary), "Quick answers"
  (faqs, also as FAQPage JSON-LD) and the CTA, and each breakout pitch is written once as a
  draft to blog/_src/drafts/breakout/ (never deployed; an existing draft is left alone).
  Every edition also gets NewsArticle and BreadcrumbList JSON-LD, SEO block or not.
  With a slug the edition lives at /blog/daily/YYYY-MM-DD-<slug>/. The old date-only address
  /blog/daily/YYYY-MM-DD/ keeps working: firebase.json gets a 301 redirect for it (regenerated
  on every build) and the old folder holds a small redirect page as a fallback. Changing a
  slug after it is published breaks links to it, so set it once.

Outputs (generated - do not hand-edit):
  blog/daily/index.html                listing of all editions
  blog/daily/YYYY-MM-DD-<slug>/index.html   one page per edition, with prev/next nav
  blog/daily/YYYY-MM-DD/index.html     redirect to the slug address (when the edition has a slug)
  firebase.json                        301 redirects /blog/daily/YYYY-MM-DD/ -> slug address

Run:  python3 scripts/build_daily.py
"""
import re, os, html, datetime, sys, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAILY = os.path.join(ROOT, 'blog', 'daily')
SRC = os.path.join(DAILY, '_src')
EDS = os.path.join(SRC, 'editions')
SITE = 'https://thetechhut.co'
FONTS = '  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&amp;family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,500&amp;family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&amp;display=swap" rel="stylesheet">\n  <link rel="stylesheet" href="/assets/css/thh.css?v=5">\n  <script src="/assets/js/motion.js?v=11"></script>\n  <link rel="stylesheet" href="/assets/css/blog.css?v=7">'

def section(layout, name, pattern):
    m = re.search(pattern, layout, re.S)
    if not m:
        sys.exit('build_daily.py: could not find %s in _src/layout.html' % name)
    return m.group(0)

layout = open(os.path.join(SRC, 'layout.html')).read()
STYLE  = section(layout, '<style>',  r'<style>.*?</style>')
HEADER = section(layout, 'header',   r'<a class="skip".*?(?=\n<!-- /HEADER -->)')
FOOTER = section(layout, 'footer',   r'<div class="pagefoot">.*?</footer>')
SCRIPT = section(layout, 'script',   r'<script>.*?</script>')
SIGNUP = section(layout, 'signup',   r'<aside class="subscribe".*?</aside>')
SIGNUP_JS = section(layout, 'signup script', r'<script id="signup-js">.*?</script>')

MONTHS = {m: i for i, m in enumerate(
    ['January','February','March','April','May','June','July','August','September',
     'October','November','December'], 1)}

def strip_tags(t):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', t)).strip()

CTAS = {
    '/cv-pack': ('/cv-pack/', 'Get the free CV Pack', 'Get your CV past Kenyan ATS software with our free CV Pack.'),
    '/remote': ('/remote/', 'Browse Remote-from-Kenya roles', 'Browse vetted tech roles you can do from Kenya, paid in dollars.'),
    '/apprenticeship': ('/apprenticeship/', 'See the Apprenticeship', 'Build real-world experience in The Tech Hut Apprenticeship: eight weeks on a real project with mentors.'),
    '/jobs': ('/jobs/', 'See open tech roles', 'Open tech roles in Kenya and across Africa, read from employers\' own hiring systems every few hours.'),
    'whatsapp': ('https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H', 'Follow on WhatsApp', 'Get The Daily Savannah at 9 PM on our WhatsApp channel.'),
}
DRAFTS = os.path.join(SRC, 'drafts', 'breakout')
seo_warnings = []

def md_bold(t, keep=True):
    """**bold** in an FAQ answer: <strong> on the page, plain text in JSON-LD."""
    t = html.escape(t, quote=False)
    return re.sub(r'\*\*(.+?)\*\*', (lambda m: '<strong>%s</strong>' % m.group(1)) if keep else (lambda m: m.group(1)), t)

def check_seo(slug, seo):
    w = lambda msg: seo_warnings.append('  %s: %s' % (slug, msg))
    t = seo.get('seo_title', '')
    if t and len(t) > 65: w('seo_title is %d characters (max 65)' % len(t))
    m = seo.get('meta_description', '')
    if m and not 140 <= len(m) <= 160: w('meta_description is %d characters (aim for 145-155)' % len(m))
    for f in seo.get('faqs', []):
        n = len(re.sub(r'\*\*', '', f.get('a', '')).split())
        if not 35 <= n <= 55: w('FAQ answer of %d words (aim for 40-50): %s' % (n, f.get('q', '')[:50]))
    if seo.get('faqs') and len(seo['faqs']) != 3: w('%d FAQs (expected 3)' % len(seo['faqs']))
    if seo.get('cta') and seo['cta'] not in CTAS: w('unknown cta %r' % seo['cta'])
    if len(seo.get('breakout', [])) > 3: w('more than 3 breakout stories')
    if 'slug' in seo and not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', seo['slug']): w('slug %r: use lowercase letters, digits and hyphens' % seo['slug'])

def write_breakouts(d):
    for b in d['seo'].get('breakout', [])[:3]:
        slug = re.sub(r'[^a-z0-9-]+', '-', str(b.get('slug', '')).lower()).strip('-')
        if not slug: continue
        path = os.path.join(DRAFTS, d['slug'] + '-' + slug + '.md')
        if os.path.exists(path): continue                      # never overwrite a draft being written
        os.makedirs(DRAFTS, exist_ok=True)
        cta = b.get('recommended_cta_path', '/jobs')
        lines = ['---', 'draft: true', 'title: ' + json.dumps(b.get('proposed_title', '')),
                 'slug: ' + slug, 'search_intent: ' + str(b.get('search_intent', '')),
                 'target_keywords: ' + json.dumps(b.get('target_keywords', [])),
                 'recommended_cta_path: ' + cta, 'source_edition: /blog/daily/%s/' % d['path'], '---', '',
                 '# ' + b.get('proposed_title', ''), '',
                 '_Originally reported in [The Daily Savannah, %s](https://thetechhut.co/blog/daily/%s/)._' % (d['datetext'], d['path']), '']
        for h in b.get('outline', []):
            lines += ['## ' + h, '', 'TODO', '']
        open(path, 'w').write('\n'.join(lines))
        print('Breakout draft: ' + os.path.relpath(path, ROOT))

def write_feature(d):
    """The brief for the day's longer article, written the same evening by breakout_auto.py --news."""
    f = d['seo'].get('feature') or {}
    if not f.get('slug') or not f.get('sources'): return
    path = os.path.join(DRAFTS, d['slug'] + '-' + f['slug'] + '.md')
    if os.path.exists(path): return
    os.makedirs(DRAFTS, exist_ok=True)
    lines = ['---', 'draft: true', 'kind: news', 'title: ' + json.dumps(f['title'], ensure_ascii=False), 'slug: ' + f['slug'],
             'search_intent: news', 'target_keywords: ' + json.dumps(f.get('target_keywords', []), ensure_ascii=False),
             'recommended_cta_path: ' + (d['seo'].get('cta') or '/jobs'), 'source_edition: /blog/daily/%s/' % d['path'],
             'country: ' + (f.get('country') or '-'), 'sources: ' + json.dumps(f['sources']), '---', '', '# ' + f['title'], '',
             '_Originally reported in [The Daily Savannah, %s](https://thetechhut.co/blog/daily/%s/)._' % (d['datetext'], d['path']), '']
    for h in f['outline']:
        lines += ['## ' + h, '', 'TODO', '']
    open(path, 'w').write('\n'.join(lines))
    print('News article brief: ' + os.path.relpath(path, ROOT))

def jsonld(d, url, title, desc):
    when = d['date'].isoformat() + 'T21:00:00+03:00'
    org = {'@type': 'Organization', 'name': 'The Tech Hut', 'url': SITE + '/', 'logo': {'@type': 'ImageObject', 'url': SITE + '/assets/img/favicon-192.png'}}
    art = {'@context': 'https://schema.org', '@type': 'NewsArticle', 'headline': title[:110], 'description': desc,
           'datePublished': when, 'dateModified': when, 'mainEntityOfPage': url, 'url': url,
           'author': org, 'publisher': org, 'inLanguage': 'en-KE',
           'isPartOf': {'@type': 'Periodical', 'name': 'The Daily Savannah', 'url': SITE + '/blog/daily/'},
           'articleSection': 'Africa tech news', 'about': [html.unescape(strip_tags(h)) for h in [d['lead_title']] + d['allheads']]}
    if d['img']:
        art['image'] = re.sub(r'w=\d+', 'w=1200', d['img'].replace('&amp;', '&'))
    crumbs = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Blog', 'item': SITE + '/blog/'},
        {'@type': 'ListItem', 'position': 2, 'name': 'The Daily Savannah', 'item': SITE + '/blog/daily/'},
        {'@type': 'ListItem', 'position': 3, 'name': d['datetext'], 'item': url}]}
    out = [art, crumbs]
    if d['seo'].get('faqs'):
        out.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': f['q'], 'acceptedAnswer': {'@type': 'Answer', 'text': html.unescape(md_bold(f['a'], False))}}
            for f in d['seo']['faqs']]})
    return ''.join('  <script type="application/ld+json">%s</script>\n' % json.dumps(o, ensure_ascii=False).replace('</', '<\\/') for o in out)

def extras(d):
    """In short, Quick answers and the CTA, below the numbers."""
    seo, out = d['seo'], ''
    if seo.get('summary'):
        out += '<section class="ed-short" aria-label="In short"><h2>In short</h2><p>%s</p></section>' % html.escape(seo['summary'], quote=False)
    if seo.get('faqs'):
        out += '<section class="ed-faq" aria-labelledby="faq-h"><h2 id="faq-h">Quick answers</h2>' + ''.join(
            '<details><summary>%s</summary><p>%s</p></details>' % (html.escape(f['q'], quote=False), md_bold(f['a']))
            for f in seo['faqs']) + '</section>'
    c = CTAS.get(seo.get('cta'))
    if c:
        ext = c[0].startswith('http')
        out += '<p class="ed-cta">%s <a href="%s"%s>%s &rarr;</a></p>' % (html.escape(c[2], quote=False), c[0],
               ' target="_blank" rel="noopener"' if ext else '', c[1])
    return out


def mixed(body):
    """The short stories' headlines, one from each section in turn, so a short list shows Africa and the
    world as well as Kenya. Editions without sections keep their order."""
    groups = [re.findall(r'<article class="story">.*?<h3>(.*?)</h3>', part, re.S) for part in re.split(r'<h2 class="ed-region"[^>]*>', body)]
    groups = [g for g in groups if g]
    return [g[i] for i in range(max(map(len, groups), default=0)) for g in groups if i < len(g)]

def load(slug):
    raw = open(os.path.join(EDS, slug + '.html')).read()
    d = {'slug': slug, 'date': datetime.date(*map(int, slug.split('-')))}
    m = re.search(r'<script type="application/json" id="seo">(.*?)</script>', raw, re.S)
    try:
        d['seo'] = json.loads(m.group(1)) if m else {}
    except ValueError as e:
        sys.exit('build_daily.py: the SEO block in %s.html is not valid JSON: %s' % (slug, e))
    if m:
        raw = raw.replace(m.group(0), '')
        check_seo(slug, d['seo'])
    d['path'] = slug + '-' + d['seo']['slug'] if re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', d['seo'].get('slug', '')) else slug
    m = re.search(r'<!--\s*date:\s*(.*?)\s*-->', raw)
    d['datetext'] = m.group(1) if m else d['date'].strftime('%A, %-d %B %Y')
    m = re.search(r'<!--\s*number:\s*(.*?)\s*-->', raw)
    d['no'] = m.group(1) if m else ''
    m = re.search(r'<p class="edition-lede">(.*?)</p>', raw, re.S)
    d['lede'] = m.group(1).strip() if m else ''
    stripped = re.sub(r'<!--.*?-->', '', raw, flags=re.S)   # comments must never leak into markup
    i = stripped.find('<article class="lead">')
    d['body'] = stripped[i:].strip() if i != -1 else ''
    m = re.search(r'<article class="lead">.*?<h3>(.*?)</h3>', d['body'], re.S)
    d['lead_title'] = m.group(1).strip() if m else d['datetext']
    m = re.search(r'<div class="pic"><img src="([^"]+)"[^>]*?alt="([^"]*)"', d['body'])
    d['img'], d['alt'] = (m.group(1), m.group(2)) if m else ('', 'The Daily Savannah')
    # Unsplash API photos must credit the photographer (scripts/savannah_auto.py adds data-credit)
    m = re.search(r'<div class="pic"><img [^>]*?data-credit="([^"]+)" data-credit-url="([^"]+)"', d['body'])
    d['credit'] = ('<figcaption>Photo: <a href="%s" target="_blank" rel="noopener">%s</a> on '
                   '<a href="https://unsplash.com/?utm_source=the_tech_hut&amp;utm_medium=referral" target="_blank" rel="noopener">Unsplash</a></figcaption>'
                   % (m.group(2), m.group(1))) if m else ''
    d['count'] = d['body'].count('<article class="story">') + (1 if d['body'] else 0)
    d['allheads'] = re.findall(r'<article class="story">.*?<h3>(.*?)</h3>', d['body'], re.S)
    d['heads'] = mixed(d['body'])[:3]
    m = re.search(r'<article class="lead">.*?<span class="kicker">(.*?)</span>', d['body'], re.S)
    d['kicker'] = re.sub(r'^\s*Featured\s*·\s*', '', strip_tags(m.group(1))) if m else ''
    if '<!--' in d['body'] or '<section' in d['body']:
        sys.exit('build_daily.py: malformed fragment %s.html' % d['slug'])
    return d

def head(title, desc, url, img, alt, og_type='article', ld=''):
    t = html.escape(strip_tags(title), quote=True)
    d = html.escape(strip_tags(desc)[:300], quote=True)
    big = html.escape(re.sub(r'w=\d+', 'w=1200', img.replace('&amp;', '&')), quote=True) if img else ''
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{t}</title>
  <meta name="description" content="{d}">
  <meta name="keywords" content="Africa tech news, African startups, Kenya tech news, Nigeria tech news, South Africa tech news, fintech Africa, global tech news, daily tech digest">
  <meta name="author" content="The Tech Hut">
  <meta name="robots" content="index, follow">
  <meta name="theme-color" content="#073B4C">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" href="/assets/img/favicon-192.png" type="image/png" sizes="192x192">
  <link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
  <link rel="canonical" href="{url}">
  <!-- Open Graph -->
  <meta property="og:type" content="{og_type}">
  <meta property="og:site_name" content="The Tech Hut">
  <meta property="og:title" content="{t}">
  <meta property="og:description" content="{d}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{big}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{html.escape(alt, quote=True)}">
  <meta property="og:locale" content="en_KE">
  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{t}">
  <meta name="twitter:description" content="{d}">
  <meta name="twitter:image" content="{big}">
{ld}{FONTS}
</head>
<body>'''

def redirect_page(url, title):
    """Fallback for /blog/daily/YYYY-MM-DD/ (firebase.json already answers it with a 301)."""
    u, t = html.escape(url, quote=True), html.escape(strip_tags(title), quote=False)
    path = url.replace(SITE, '')                                # relative, so a local preview stays local
    rel, js = html.escape(path, quote=True), json.dumps(path)
    return (f'<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>{t}</title>\n'
            f'  <link rel="canonical" href="{u}">\n  <meta name="robots" content="noindex, follow">\n'
            f'  <meta http-equiv="refresh" content="0; url={rel}">\n'
            f'  <script>location.replace({js} + location.search + location.hash)</script>\n'
            f'</head>\n<body>\n  <p>This edition has moved to <a href="{rel}">{u}</a>.</p>\n</body>\n</html>\n')

slugs = sorted(f[:-5] for f in os.listdir(EDS)
               if re.fullmatch(r'\d{4}-\d{2}-\d{2}\.html', f))
if not slugs:
    sys.exit('build_daily.py: no editions in _src/editions/')
eds = [load(s) for s in slugs]
eds.sort(key=lambda d: d['date'], reverse=True)   # newest first

# ---- lead-image reuse check -------------------------------------------------
# Every edition card on /blog/ and /blog/daily/ shows its lead image, so a
# repeated one reads as a duplicate post. Warn loudly; never silently ship it.
_seen = {}
_dupes = []
for _d in sorted(eds, key=lambda x: x['date']):
    _key = re.sub(r'\?.*$', '', _d['img'])
    if not _key:
        continue
    if _key in _seen:
        _dupes.append('  %s reuses the lead image of %s  (%s)'
                      % (_d['slug'], _seen[_key], _key.rsplit('/', 1)[-1]))
    else:
        _seen[_key] = _d['slug']
if _dupes:
    print('build_daily.py: WARNING - duplicate lead images:')
    print('\n'.join(_dupes))

# ---- per-edition pages ----
for i, d in enumerate(eds):
    newer = eds[i-1] if i > 0 else None
    older = eds[i+1] if i + 1 < len(eds) else None
    nav = ''
    if older:
        nav += (f'<a class="prev" href="/blog/daily/{older["path"]}/">'
                f'<small>Previous edition</small>&larr; {older["datetext"]}</a>')
    if newer:
        nav += (f'<a class="next" href="/blog/daily/{newer["path"]}/">'
                f'<small>Next edition</small>{newer["datetext"]} &rarr;</a>')
    nav = f'<div class="ed-nav">{nav}</div>' if nav else ''
    url = f'{SITE}/blog/daily/{d["path"]}/'
    lead_t = html.unescape(strip_tags(d['lead_title']))
    plus = '; '.join(html.unescape(strip_tags(h)) for h in d['heads'])
    seo_title = d['seo'].get('seo_title') or f'{lead_t} — The Daily Savannah, {d["datetext"]}'
    seo_desc = d['seo'].get('meta_description') or (f'{lead_t}. Plus: {plus}.' if plus else d['lede'])
    page = head(seo_title, seo_desc, url, d['img'], d['alt'], ld=jsonld(d, url, seo_title, strip_tags(seo_desc)))
    write_breakouts(d)
    write_feature(d)
    earlier = ''.join(
        f'<li><a href="/blog/daily/{e["path"]}/">{e["lead_title"]}</a><time>{e["datetext"]}</time></li>'
        for e in eds[i+1:i+6])
    page += f'''
{STYLE}

{HEADER}

<main id="main">
  <header class="art-hero">
    <figure class="pic"><img src="{d['img']}" alt="{html.escape(d['alt'], quote=True)}" fetchpriority="high" decoding="async" onerror="this.remove()">{d['credit']}</figure>
    <div class="panel">
      <a class="cat" href="/blog/daily/">The Daily Savannah &middot; {html.escape(d['no'])}</a>
      <h1>{d['lead_title']}</h1>
      <p class="by"><b>The Daily Savannah</b> &middot; <time datetime="{d['slug']}">{d['datetext']}</time> &middot; {d['count']} stories</p>
    </div>
  </header>

  <div class="wrap art-body">
    <section class="edition">
      <p class="lede">{d['lede']}</p>

      {d['body']}

      {extras(d)}

      {SIGNUP}

      {nav}
    </section>

    <aside class="side">
      <div class="picks"><h2>Earlier editions</h2><ul>{earlier}</ul></div>
      <div class="promo">
        <span class="label">About the Daily</span>
        <h3>African tech, every evening</h3>
        <p>Tech news from Kenya, the rest of Africa and the world at 9:00 PM Nairobi time. Every story links to its source.</p>
        <a class="link-arrow" href="/blog/daily/">All editions &rarr;</a>
      </div>
    </aside>
  </div>
</main>

{FOOTER}

{SIGNUP_JS}
{SCRIPT}
</body>
</html>
'''
    os.makedirs(os.path.join(DAILY, d['path']), exist_ok=True)
    open(os.path.join(DAILY, d['path'], 'index.html'), 'w').write(page)
    if d['path'] != d['slug']:                    # the old date-only address, for links already shared
        os.makedirs(os.path.join(DAILY, d['slug']), exist_ok=True)
        open(os.path.join(DAILY, d['slug'], 'index.html'), 'w').write(redirect_page(url, seo_title))

# ---- index listing ----
latest = eds[0]
def card(d):
    teasers = ''.join(f'<li>{t}</li>' for t in d['heads'])
    return f'''      <li>
        <a href="/blog/daily/{d['path']}/" tabindex="-1" aria-hidden="true"><img class="thumb" src="{d['img']}" alt="" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('span'),{{className:'thumb blank'}}))"></a>
        <div>
          <span class="cat">{html.escape(d['no'])} &middot; {d['count']} stories</span>
          <h3><a href="/blog/daily/{d['path']}/">{d['lead_title']}</a></h3>
          <ul class="heads">{teasers}</ul>
          <div class="by"><b>The Daily Savannah</b> &middot; {d['datetext']}</div>
        </div>
      </li>'''

def over(d, big=False):
    return (f'<a class="over{" big" if big else ""}" href="/blog/daily/{d["path"]}/">'
            f'<img src="{d["img"]}" alt="" decoding="async" onerror="this.remove()">'
            f'<span class="cap"><span class="cat">{html.escape(d["no"])} &middot; {html.escape(d["kicker"] or "Lead story")}</span>'
            f'<h3>{d["lead_title"]}</h3><span class="by">{d["datetext"]}</span></span></a>')

index = head('The Daily Savannah | The Tech Hut Blog',
             "Daily tech news from Kenya, across Africa and around the world: startups, fintech, "
             "policy, security and jobs. A fresh edition every evening at 9:00 PM EAT.",
             f'{SITE}/blog/daily/', f'{SITE}/assets/img/social/daily.jpg',
             'The Daily Savannah: African tech in one read', 'website')
tonight = ''.join(f'<li><a href="/blog/daily/{latest["path"]}/">{h}</a></li>' for h in mixed(latest['body'])[:8])
index += f'''
{STYLE}

{HEADER}

<main id="main">
  <div class="topband">
    <div class="wrap">
      <div class="plate"><h1>The Daily <em>Savannah</em></h1><small>Tech news from across Africa and the world, every evening at 9:00 PM EAT</small></div>
      <div class="top-grid">
        {over(latest, True)}
        <div class="top-stack">{''.join(over(e) for e in eds[1:3])}</div>
        <div class="top-heads"><h2>Also in {html.escape(latest['no'])}</h2><ul>{tonight}</ul></div>
      </div>
    </div>
  </div>

  <div class="wrap feedwrap">
    <section id="latest" aria-labelledby="all-h">
      <div class="feedhead"><h2 id="all-h">All editions</h2><span class="filter">{len(eds)} editions</span></div>
      <ul class="river">
{chr(10).join(card(d) for d in eds)}
      </ul>
    </section>

    <div class="side">
      {SIGNUP}
      <div class="picks">
        <h2>From the blog</h2>
        <ul>
          <li><a href="/blog/how-to-write-a-cv/">How to Write a CV in Kenya: 5 Steps, a Sample and ATS Tips</a></li>
          <li><a href="/blog/tech-jobs-kenya/">Tech Jobs in Kenya: 5 Best Places to Find Them in 2026</a></li>
          <li><a href="/blog/remote-jobs-kenya/">8 Best Places to Find Legit Remote Jobs in Kenya in 2026</a></li>
          <li><a href="/blog/dangote-ipo-fintech/">Fintechs Powering the Dangote IPO</a></li>
          <li><a href="/jobs/">Browse tech jobs in Kenya</a></li>
          <li><a href="/blog/ai_job_apocalypse/">The AI job apocalypse is coming. Are you prepared?</a></li>
          <li><a href="/blog/">Everything on the blog</a></li>
        </ul>
      </div>
    </div>
  </div>
</main>

{FOOTER}

{SIGNUP_JS}
</body>
</html>
'''
open(os.path.join(DAILY, 'index.html'), 'w').write(index)
print(f'Built {len(eds)} editions + index (latest: {latest["slug"]})')
for d in eds:
    print(f'  /blog/daily/{d["path"]}/  {d["no"]:<22} {d["count"]} stories')

# ---- inject recent editions into the main blog listing (/blog/) ----
MAX_ON_BLOG = 5          # how many daily editions appear on /blog/ alongside the articles
blog_index = os.path.join(ROOT, 'blog', 'index.html')
if os.path.exists(blog_index):
    import json as _json
    b = open(blog_index).read()
    START, END = '// DAILY:START', '// DAILY:END'
    if START in b and END in b:
        rows = []
        for d in eds[:MAX_ON_BLOG]:
            title = html.unescape(strip_tags(d['lead_title']))
            excerpt = html.unescape(strip_tags(d['lede']))
            img = html.unescape(re.sub(r'w=\d+', 'w=800', d['img']))
            rows.append(
                '                {\n'
                f'                    id: "daily-{d["slug"]}",\n'
                '                    category: "Daily Savannah",\n'
                f'                    title: {_json.dumps(title)},\n'
                f'                    excerpt: {_json.dumps(excerpt)},\n'
                f'                    author: {_json.dumps("The Daily Savannah")},\n'
                f'                    date: {_json.dumps(d["date"].strftime("%B %-d, %Y"))},\n'
                f'                    image: {_json.dumps(img)},\n'
                '                    likes: 0,\n'
                f'                    url: "/blog/daily/{d["path"]}/"\n'
                '                },'
            )
        head_i = b.index(START) + len(START)
        tail_i = b.index(END)
        b = (b[:head_i]
             + ' — generated by scripts/build_daily.py, do not edit by hand\n'
             + '\n'.join(rows) + '\n                '
             + b[tail_i:])
        open(blog_index, 'w').write(b)
        print(f'Injected {len(rows)} edition(s) into blog/index.html')
    else:
        print('NOTE: DAILY:START/END markers missing in blog/index.html - skipped')


# The latest editions on the home page (/) are written at every deploy: scripts/build_home.js.

# ---- regenerate sitemap.xml so every edition is discoverable -------------
# Static pages are listed explicitly; daily editions are derived from the
# fragments, so a new edition reaches the sitemap the moment it is built.
STATIC_PAGES = [
    ('/',                            '1.00', 'weekly'),
    ('/blog/',                       '0.90', 'daily'),
    ('/blog/daily/',                 '0.90', 'daily'),
    ('/blog/reading/',               '0.80', 'weekly'),
    ('/jobs/',                       '0.90', 'daily'),
    ('/jobs/daily/',                 '0.80', 'monthly'),
    ('/prompts/',         '0.80', 'daily'),
    ('/shop/',                       '0.90', 'weekly'),
    ('/cv-pack/',                    '0.85', 'monthly'),
    ('/cv-checker/',                 '0.85', 'monthly'),
    ('/remote/',                     '0.85', 'daily'),
    ('/ats-pass/',                   '0.75', 'monthly'),
    ('/tools/',                      '0.70', 'monthly'),
    ('/games/',                      '0.60', 'monthly'),
    ('/jobs-for-your-community/',    '0.60', 'monthly'),
    # Paid product pages. Both are root-level .html files, which is why they
    # never appeared here before the check below was fixed. Listed without .html, which redirects.
    ('/seo',                         '0.75', 'monthly'),
    ('/cv',                          '0.75', 'monthly'),
    ('/early-access/',               '0.75', 'monthly'),
    ('/advertise/',                  '0.70', 'monthly'),
    ('/blog/dangote-ipo-fintech/',   '0.70', 'monthly'),
    ('/blog/remote-jobs-kenya/',         '0.80', 'monthly'),
    ('/blog/tech-jobs-kenya/',           '0.80', 'monthly'),
    ('/blog/how-to-write-a-cv/',         '0.80', 'monthly'),
    ('/blog/hackathons-kenya/',          '0.80', 'monthly'),
    ('/blog/gta-6-kenya/',               '0.80', 'monthly'),
    ('/blog/remote-jobs-africa/', '0.75', 'monthly'),
    ('/blog/it-internships-nairobi/', '0.75', 'monthly'),
    ('/blog/apprenticeship-kenya/', '0.75', 'monthly'),
    ('/blog/online-jobs-kenya/', '0.75', 'monthly'),
    ('/blog/remote-customer-service-jobs-kenya/', '0.75', 'monthly'),
    ('/blog/ngo-remote-jobs-kenya/', '0.75', 'monthly'),
    ('/blog/remote-accounting-jobs-kenya/', '0.75', 'monthly'),
    ('/blog/graphic-design-jobs-nairobi/', '0.75', 'monthly'),
    ('/blog/graphic-design-internships-nairobi/', '0.75', 'monthly'),
    ('/blog/cv-format-sample/', '0.75', 'monthly'),
    ('/blog/cv-template/', '0.75', 'monthly'),
    ('/blog/student-cv/', '0.75', 'monthly'),
    ('/blog/job-application-letter-and-cv/', '0.75', 'monthly'),
    ('/apprenticeship/',             '0.80', 'monthly'),
    ('/events/',                     '0.70', 'weekly'),
    ('/stories/apprentices/',        '0.50', 'monthly'),
    ('/stories/community-spotlight/', '0.50', 'monthly'),
    ('/communities/',                '0.60', 'monthly'),
    ('/recruiters/',                 '0.60', 'monthly'),
    ('/afro-ip/',                    '0.50', 'monthly'),
    ('/entrepreneurial_challenge/',  '0.50', 'monthly'),
    ('/data_privacy_policy/',        '0.30', 'yearly'),
    ('/terms/',                      '0.30', 'yearly'),
    ('/data-deletion/',              '0.30', 'yearly'),
]
today = datetime.date.today().isoformat()
rows = []
for loc, pri, freq in STATIC_PAGES:
    # Never list a page that isn't on disk. A trailing-slash path is a directory
    # with an index.html; a path ending .html is the file itself -- the old check
    # only accepted directories, so root-level pages like /cv.html were silently
    # dropped from the sitemap however many times they were added here.
    if loc != '/':
        target = os.path.join(ROOT, loc.strip('/'))
        if not (os.path.isdir(target) or os.path.isfile(target) or os.path.isfile(target + '.html')):
            continue
    rows.append((loc, today, freq, pri))
# Articles released by scripts/publish_scheduled.py: list the live ones, or a
# rebuild of this sitemap would drop them until someone added them above.
_sched = os.path.join(ROOT, 'blog', '_src', 'scheduled', 'schedule.json')
if os.path.isfile(_sched):
    _listed = {r[0] for r in rows}
    for _e in sorted(json.load(open(_sched)), key=lambda x: x['date']):
        _loc = '/blog/%s/' % _e['slug']
        if _loc not in _listed and os.path.isfile(os.path.join(ROOT, 'blog', _e['slug'], 'index.html')):
            rows.append((_loc, _e['date'], 'monthly', '0.75'))
for d in eds:                                     # newest first, already sorted
    rows.append((f'/blog/daily/{d["path"]}/', d['slug'], 'never', '0.70'))
_reading = os.path.join(ROOT, 'blog', 'reading', '_src', 'issues')
if os.path.isdir(_reading):                       # The Reading List (scripts/build_reading.py)
    for _f in sorted(os.listdir(_reading), reverse=True):
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}\.html', _f) and os.path.isdir(os.path.join(ROOT, 'blog', 'reading', _f[:-5])):
            rows.append((f'/blog/reading/{_f[:-5]}/', _f[:-5], 'never', '0.60'))

xml = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for loc, mod, freq, pri in rows:
    xml += ['  <url>', f'    <loc>{SITE}{loc}</loc>', f'    <lastmod>{mod}</lastmod>',
            f'    <changefreq>{freq}</changefreq>', f'    <priority>{pri}</priority>', '  </url>']
xml.append('</urlset>')
open(os.path.join(ROOT, 'sitemap.xml'), 'w').write('\n'.join(xml) + '\n')
print(f'sitemap.xml: {len(rows)} URLs ({len(eds)} daily editions)')

# ---- 301s from the old date-only addresses (firebase.json) -----------------
# Every redirect whose source is /blog/daily/YYYY-MM-DD{,/} belongs to this script
# and is rebuilt from the editions; all other redirects are left as they are.
fb_path = os.path.join(ROOT, 'firebase.json')
if os.path.exists(fb_path):
    fb_raw = open(fb_path).read()
    fb = json.loads(fb_raw)
    hosting = fb['hosting']
    mine = re.compile(r'^/blog/daily/\d{4}-\d{2}-\d{2}\{,/\}$')
    keep = [r for r in hosting.get('redirects', []) if not mine.match(r.get('source', ''))]
    ours = [{'source': '/blog/daily/%s{,/}' % d['slug'], 'destination': '/blog/daily/%s/' % d['path'], 'type': 301}
            for d in sorted(eds, key=lambda x: x['date']) if d['path'] != d['slug']]
    hosting['redirects'] = keep + ours
    out = json.dumps(fb, indent=2, ensure_ascii=False) + '\n'
    if out != fb_raw:
        open(fb_path, 'w').write(out)
    print(f'firebase.json: {len(ours)} edition redirects')

if seo_warnings:
    print('build_daily.py: SEO block warnings:')
    print('\n'.join(seo_warnings))
