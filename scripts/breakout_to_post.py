#!/usr/bin/env python3
"""Turn a finished breakout draft into a scheduled blog article.

A breakout draft (blog/daily/_src/drafts/breakout/<date>-<slug>.md, front matter
`status: written`) becomes blog/_src/scheduled/<slug>/index.html, and an entry in
blog/_src/scheduled/schedule.json, so scripts/publish_scheduled.py releases it on
its date. The page reuses the chrome of an existing scheduled article (TEMPLATE),
so it looks like the rest of the blog.

The draft's markdown is a small subset: ## headings, paragraphs, - and 1. lists,
| tables |, **bold**, _italic_ and [links](url). A "## Quick answers" section of
**Question?** Answer paragraphs also becomes FAQPage JSON-LD, and a final
"**Sources:** [a](x) · [b](y)" paragraph becomes the source list.

    python3 scripts/breakout_to_post.py spec.json

spec.json: [{ "draft": "2026-11-25-hustler-fund-bridge-loan.md", "date": "2026-12-12",
              "title": "<= 60 characters for <title>", "description": "~150 characters",
              "standfirst": "one or two sentences under the headline",
              "category": "Fintech" | "Careers" | "AI" | "News", "label": "Fintech &middot; Loans",
              "image": "https://images.unsplash.com/photo-...", "alt": "...",
              "credit": { "name": "Photographer", "url": "https://unsplash.com/@..." },   (optional; required for Unsplash API photos)
              "related": ["blog-slug", ...],
              "sponsor": { "name": "PesaLens", "url": "https://pesalens.co.ke" } }]   (optional)
A "sponsor" makes it a paid article: it is labelled Sponsored above the headline,
on its blog card and at the end, links to other sites carry rel="sponsored", and
the JSON-LD names the sponsor. Editorial articles never have one.
An article already scheduled (its folder exists) is left alone unless --force.
"""
import html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRAFTS = os.path.join(ROOT, 'blog', 'daily', '_src', 'drafts', 'breakout')
SCHED = os.path.join(ROOT, 'blog', '_src', 'scheduled')
TEMPLATE = os.path.join(SCHED, 'remote-accounting-jobs-kenya', 'index.html')
SITE = 'https://thetechhut.co'
CTAS = {
    '/cv-pack': ('/cv-pack/', 'Get the free CV Pack'),
    '/remote': ('/remote/', 'See the Remote-From-Kenya list'),
    '/apprenticeship': ('/apprenticeship/', 'See the Apprenticeship'),
    '/jobs': ('/jobs/', 'See open tech jobs'),
    'whatsapp': ('https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H', 'Follow The Daily Savannah on WhatsApp'),
}
CAT_KEY = {'Careers': 'careers', 'Fintech': 'fintech', 'AI': 'ai', 'News': 'news'}
SPONSORED = {'on': False}      # set while building a paid article: outside links get rel="sponsored"


def inline(t):
    t = html.escape(t, quote=False).replace('\\*', '&#42;')
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', lambda m: '<a href="%s"%s>%s</a>' % (
        html.escape(m.group(2), quote=True),
        '' if m.group(2).startswith('/') or m.group(2).startswith(SITE) else
        (' rel="sponsored noopener"' if SPONSORED['on'] else ' rel="noopener"'), m.group(1)), t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w/])_(.+?)_(?![\w/])', r'<em>\1</em>', t)
    return t


def md(src):
    """-> (body html, faqs [(q, a)], sources html)"""
    out, faqs, sources, in_faq = [], [], '', False
    for block in re.split(r'\n\s*\n', src.strip()):
        lines = block.strip('\n').split('\n')
        first = lines[0]
        if first.startswith('## '):
            h = first[3:].strip()
            in_faq = h.lower() == 'quick answers'
            hid = re.sub(r'[^a-z0-9]+', '-', h.lower()).strip('-')[:40]
            out.append('<h2 id="%s">%s</h2>' % (hid, inline(h)))
            rest = '\n'.join(lines[1:]).strip()
            if rest:
                o, f, s = md(rest); out.append(o); faqs += f
            continue
        if first.startswith('**Sources:**'):
            items = [x.strip() for x in first[len('**Sources:**'):].split(' · ') if x.strip()]
            sources = '<h2 id="sources">Sources</h2>\n<ul class="srcs">\n' + '\n'.join('<li>%s</li>' % inline(i) for i in items) + '\n</ul>'
            continue
        if first.startswith('|'):
            rows = [[c.strip() for c in l.strip().strip('|').split('|')] for l in lines if not re.match(r'^\|\s*-', l)]
            out.append('<div class="tablewrap"><table>\n<thead><tr>%s</tr></thead>\n<tbody>\n%s\n</tbody>\n</table></div>' % (
                ''.join('<th>%s</th>' % inline(c) for c in rows[0]),
                '\n'.join('<tr>%s</tr>' % ''.join('<td>%s</td>' % inline(c) for c in r) for r in rows[1:])))
            continue
        if re.match(r'^(- |\d+\. )', first):
            tag = 'ol' if re.match(r'^\d+\. ', first) else 'ul'
            items, cur = [], None
            for l in lines:
                m = re.match(r'^(?:- |\d+\. )(.*)', l)
                if m: items.append(m.group(1))
                else: items[-1] += ' ' + l.strip()
            out.append('<%s>\n%s\n</%s>' % (tag, '\n'.join('<li>%s</li>' % inline(i) for i in items), tag))
            continue
        para = ' '.join(l.strip() for l in lines)
        m = re.match(r'^\*\*(.+?\?)\*\*\s*(.*)$', para)
        if in_faq and m:
            faqs.append((m.group(1), re.sub(r'\*\*|\[([^\]]+)\]\([^)]+\)', lambda x: x.group(1) or '', m.group(2))))
        if para.startswith('_') and para.endswith('_'):
            out.append('<p class="callout note">%s</p>' % inline(para[1:-1]))
        else:
            out.append('<p>%s</p>' % inline(para))
    return '\n'.join(out), faqs, sources


def parse_draft(path):
    s = open(path).read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', s, re.S)
    meta = {}
    for l in m.group(1).split('\n'):
        k, _, v = l.partition(': ')
        meta[k] = json.loads(v) if v.startswith(('"', '[')) else v
    body = m.group(2)
    body = re.sub(r'^# .*\n', '', body.lstrip(), count=1)
    orig = re.search(r'^_Originally reported in \[(.*?)\]\((.*?)\)\._\s*$', body, re.M)
    body = re.sub(r'^_Originally reported in .*\n', '', body, flags=re.M)
    return meta, body, orig


def build(spec, titles):
    meta, body, orig = parse_draft(os.path.join(DRAFTS, spec['draft']))
    if meta.get('status') != 'written':
        sys.exit('%s is not written yet' % spec['draft'])
    slug = meta['slug']
    url = '%s/blog/%s/' % (SITE, slug)
    sponsor = spec.get('sponsor') or None
    if sponsor and not (sponsor.get('name') and re.match(r'https?://', sponsor.get('url', ''))):
        sys.exit('%s: a sponsor needs a name and a url' % spec['draft'])
    SPONSORED['on'] = bool(sponsor)
    content, faqs, sources = md(body)
    tpl = open(TEMPLATE).read()
    head_tail = tpl[tpl.index('    <link rel="preconnect"'):tpl.index('</head>')]
    body_top = tpl[tpl.index('<body>'):tpl.index('<main id="main">')]
    foot = tpl[tpl.index('</main>') + len('</main>'):]
    key = CAT_KEY.get(spec['category'], 'careers')   # highlight this article's section in the blog bar
    body_top = body_top.replace('<a class="cat on" href="/blog/#c=', '<a class="cat" href="/blog/#c=').replace(
        '<a class="cat" href="/blog/#c=%s">' % key, '<a class="cat on" href="/blog/#c=%s">' % key)
    sep = '&' if '?' in spec['image'] else '?'          # Unsplash API URLs already carry ?ixid=...
    img = spec['image'] + sep + 'q=80&w=1200&auto=format&fit=crop'
    e = lambda x: html.escape(x, quote=True)
    ld = [{'@context': 'https://schema.org', '@type': 'BlogPosting', 'headline': meta['title'], 'description': spec['description'],
           'image': img, 'datePublished': '{{DATE_ISO}}', 'dateModified': '{{DATE_ISO}}',
           'author': {'@type': 'Organization', 'name': 'The Tech Hut', 'url': SITE + '/'},
           'publisher': {'@type': 'Organization', 'name': 'The Tech Hut', 'url': SITE + '/'},
           'mainEntityOfPage': {'@type': 'WebPage', '@id': url}, 'keywords': ', '.join(meta.get('target_keywords', []))}]
    if sponsor:
        ld[0]['sponsor'] = {'@type': 'Organization', 'name': sponsor['name'], 'url': sponsor['url']}
    if faqs:
        ld.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faqs]})
    head = ('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<title>%(t)s</title>\n<meta name="description" content="%(d)s">\n'
            '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" href="/assets/img/favicon-192.png" type="image/png" sizes="192x192">\n'
            '<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">\n<link rel="canonical" href="%(u)s">\n'
            '<meta name="author" content="The Tech Hut">\n<meta name="theme-color" content="#073B4C">\n'
            '<meta property="og:type" content="article">\n<meta property="og:title" content="%(t)s">\n<meta property="og:description" content="%(d)s">\n'
            '<meta property="og:url" content="%(u)s">\n<meta property="og:image" content="%(i)s">\n<meta property="og:image:width" content="1200">\n'
            '<meta property="og:image:height" content="800">\n<meta property="og:site_name" content="The Tech Hut">\n'
            '<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="%(t)s">\n'
            '<meta name="twitter:description" content="%(d)s">\n<meta name="twitter:image" content="%(i)s">\n') % {
        't': e(spec['title']), 'd': e(spec['description']), 'u': url, 'i': e(img)}
    if sponsor:
        head += '<meta name="tth:sponsored" content="%s">\n' % e(sponsor['name'])
    head += ''.join('<script type="application/ld+json">\n%s\n</script>\n' % json.dumps(o, ensure_ascii=False).replace('</', '<\\/') for o in ld)
    cta = CTAS.get(meta.get('recommended_cta_path'), CTAS['/jobs'])
    ext = cta[0].startswith('http')
    note = 'Figures were checked on %s and can change; the sources below have the latest.' % meta.get('written', '')
    tag = disclose = ''
    if sponsor:
        sl = '<a href="%s" target="_blank" rel="sponsored noopener">%s</a>' % (e(sponsor['url']), html.escape(sponsor['name']))
        tag = '      <p class="sponsored-tag"><b>Sponsored</b> &middot; Paid for by %s &middot; <a href="/advertise/#how-sponsored-works">What this means</a></p>\n' % sl
        disclose = ('<p class="callout sponsored-note"><b>Sponsored article.</b> %s paid for this article. The Tech Hut wrote it and checked '
                    'its facts; %s reviewed it for accuracy before it was published. Our news coverage is never paid for. '
                    '<a href="/advertise/#how-sponsored-works">How sponsored articles work</a>.</p>\n') % (sl, html.escape(sponsor['name']))
    if orig:
        note += ' First reported in <a href="%s">%s</a>.' % (e(orig.group(2).replace(SITE, '')), html.escape(orig.group(1)))
    related = ''.join('            <li data-sched-li="%s" hidden><a data-sched="%s">%s</a></li>\n' % (r, r, html.escape(titles[r]))
                      if r in titles else '            <li><a href="/blog/%s/">%s</a></li>\n' % (r, html.escape(live_title(r)))
                      for r in spec.get('related', []))
    main = '''<main id="main">
  <header class="art-hero">
    <figure class="pic"><img src="%(img)s" alt="%(alt)s" width="1200" height="800" fetchpriority="high" decoding="async" onerror="this.remove()"></figure>
    <div class="panel">
%(tag)s      <a class="cat" href="/blog/#c=%(ck)s">%(label)s</a>
      <h1>%(h1)s</h1>
      <p class="standfirst">%(sf)s</p>
      <p class="by"><b>The Tech Hut</b> &middot; <time datetime="{{DATE_ISO}}">{{DATE_LONG}}</time></p>
    </div>
  </header>
  <div class="wrap art-body">
  <article class="article">
    <div class="wrap">
      <div class="prose article-body">
%(content)s
<p><a class="btn mint" href="%(cu)s"%(cx)s>%(cl)s</a></p>
%(sources)s
%(disclose)s<p class="callout note">%(note)s %(credit)s</p>
      </div>
      <a class="backlink" href="/blog/">&larr; Back to the blog</a>
    </div>
  </article>
      <aside class="side">
        <div class="picks">
          <h2>More from the blog</h2>
          <ul>
%(related)s          </ul>
        </div>
        <div class="promo">
          <span class="label">Free, every evening</span>
          <h3>African tech news at 9 PM</h3>
          <p>The Daily Savannah: the day's tech, money and jobs news from Kenya, across Africa and the world, every story linked to its source.</p>
          <a class="btn" href="/blog/daily/">Read The Daily Savannah</a>
        </div>
      </aside>
  </div>
</main>''' % {'img': e(img), 'alt': e(spec['alt']), 'ck': CAT_KEY.get(spec['category'], 'careers'), 'label': spec['label'],
              'h1': html.escape(meta['title']), 'sf': html.escape(spec['standfirst']), 'content': content,
              'cu': cta[0], 'cx': ' target="_blank" rel="noopener"' if ext else '', 'cl': cta[1], 'sources': sources,
              'note': note, 'related': related, 'tag': tag, 'disclose': disclose,
              'credit': ('Photo: <a href="%s" target="_blank" rel="noopener">%s</a> on <a href="https://unsplash.com/?utm_source=the_tech_hut&amp;utm_medium=referral" target="_blank" rel="noopener">Unsplash</a>.'
                         % (e(spec['credit']['url']), html.escape(spec['credit']['name']))) if spec.get('credit') else 'Photo: Unsplash.'}
    return slug, head + head_tail + '</head>\n' + body_top + main + foot, meta


def live_title(slug):
    p = os.path.join(ROOT, 'blog', slug, 'index.html')
    m = re.search(r'<h1[^>]*>(.*?)</h1>', open(p).read(), re.S) if os.path.exists(p) else None
    if not m:
        sys.exit('related article %s is neither live nor in this batch' % slug)
    return html.unescape(re.sub(r'<[^>]+>', '', m.group(1)).strip())


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    force = '--force' in sys.argv
    specs = json.load(open(args[0]))
    titles = {}
    for s in specs:
        meta, _, _ = parse_draft(os.path.join(DRAFTS, s['draft']))
        titles[meta['slug']] = meta['title']
    sched_path = os.path.join(SCHED, 'schedule.json')
    schedule = json.load(open(sched_path))
    for x in schedule:                         # scheduled but not yet live: link once it is
        if not os.path.exists(os.path.join(ROOT, 'blog', x['slug'], 'index.html')):
            titles.setdefault(x['slug'], x['card']['title'])
    for s in specs:
        slug, page, meta = build(s, titles)
        d = os.path.join(SCHED, slug)
        if os.path.exists(d) and not force:
            print('already scheduled: %s' % slug); continue
        os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w').write(page)
        schedule = [x for x in schedule if x['slug'] != slug]
        schedule.append({'slug': slug, 'date': s['date'], 'card': {
            'title': meta['title'], 'excerpt': s['standfirst'], 'category': s['category'],
            'image': s['image'] + ('&' if '?' in s['image'] else '?') + 'q=80&w=800&auto=format&fit=crop'}})
        if s.get('sponsor'):
            schedule[-1]['card']['sponsored'] = s['sponsor']['name']
        print('scheduled %s for %s' % (slug, s['date']))
    schedule.sort(key=lambda x: x['date'])
    open(sched_path, 'w').write(json.dumps(schedule, indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
