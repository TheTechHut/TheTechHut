#!/usr/bin/env python3
"""Help readers find their way through an article, and on to the next one.

For every live guide (blog/<slug>/index.html) this writes, in the page's own HTML:

  - "On this page": a short contents list after the opening paragraph, linking to the article's sections, with
    the reading time. Skipped when an article has fewer than three sections.
  - "Read next": three related guides at the end of the article, where a reader used to find only "Back to the blog".
  - the "More from the blog" box beside the article, topped up to three guides. Its links to articles that are still
    scheduled stay hidden until those are out, which left the box short or empty on some pages.
  - table cells carry their column's name (data-label), because on phones a row becomes a stack without the header row.

Related guides are picked by how many telling words two articles share. A pick stays as it is for as long as its
article is live, so a daily run changes only the pages that need it. Use --refresh to choose all of them again.

publish_scheduled.py runs this on every deploy and every morning, so new articles get it on the day they go out.
Safe to run any number of times. The parts it writes sit between CONTENTS, NEXT and PICKS comments: do not edit
those by hand.

    python3 scripts/article_extras.py [--refresh]
"""
import collections
import html
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS_VERSION = 9                 # of assets/css/blog.css, where these blocks are styled
WANTED = 3
WORDS_A_MINUTE = 220
SKIP_SECTIONS = {'sources'}
# A guide that names one company is suggested only beside these, never beside guides on fraud or data breaches it has no part in.
ONLY_BESIDE = {'remotespring-legit': {'online-jobs-kenya', 'remote-jobs-kenya', 'remote-customer-service-jobs-kenya', 'best-job-sites-kenya'}}
MARK = {k: ('<!-- %s:START written by scripts/article_extras.py -->' % k, '<!-- %s:END -->' % k) for k in ('CONTENTS', 'NEXT', 'PICKS')}
STOP = set('''a about after all also an and any are as at be been before but by can do does every for from get has have how if in into is it
its just like may more most need new no not of on one only or our out over own per same see so some than that the their them then there these they
this to two up use uses was way we what when where which who why will with without work works you your kenya kenyan kenyans kenya's
nairobi says say said year years day days month months people 2025 2026 2027 january november december first last checked token tokens'''.split())


def text_of(fragment):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', fragment))).strip()


def strip_blocks(page):
    """The page without the parts this script writes."""
    for a, b in MARK.values():
        page = re.sub(r'\n?' + re.escape(a) + r'.*?' + re.escape(b), '', page, flags=re.S)
    return page


def body_of(page):
    m = re.search(r'<div class="prose article-body">(.*?)<a class="backlink"', page, re.S)
    return m.group(1) if m else ''


def articles(root):
    """{slug: page} for the live guides meant for search engines."""
    out, blog = {}, os.path.join(root, 'blog')
    for name in sorted(os.listdir(blog)):
        f = os.path.join(blog, name, 'index.html')
        if name.startswith('_') or name in ('daily', 'reading') or not os.path.isfile(f):
            continue
        page = open(f, encoding='utf-8').read()
        if re.search(r'<meta\s+name="robots"\s+content="[^"]*noindex', page) or not body_of(page):
            continue
        out[name] = page
    return out


def facts(page):
    """What the picks are chosen and labelled by."""
    page = strip_blocks(page)
    grab = lambda pat: text_of((re.search(pat, page, re.S) or [None, ''])[1])
    title, stand = grab(r'<h1[^>]*>(.*?)</h1>'), grab(r'<p class="standfirst">(.*?)</p>')
    heads = ' '.join(text_of(h) for h in re.findall(r'<h2[^>]*>(.*?)</h2>', body_of(page), re.S))
    words = collections.Counter()
    for weight, part in ((5, title), (2, stand), (2, heads), (1, text_of(body_of(page)))):
        for w in re.findall(r"[a-z][a-z0-9'-]{2,}", part.lower().replace('’', "'")):
            if w not in STOP:
                words[w] += weight
    cat = re.search(r'<a class="cat" href="/blog/#c=([a-z]+)">(?!AI<|Fintech<|Careers<)', page)
    return {'title': title, 'stand': stand, 'words': words, 'cat': cat.group(1) if cat else '',
            'links': set(re.findall(r'href="/blog/([a-z0-9_-]+)/"', body_of(page)))}


def rankings(info):
    """{slug: [other slugs, most related first]}"""
    df = collections.Counter(w for f in info.values() for w in f['words'])
    n = float(len(info))
    vec = {}
    for s, f in info.items():
        v = {w: (1 + math.log(c)) * math.log(n / df[w]) for w, c in f['words'].items() if 1 < df[w] < n * .5}
        size = math.sqrt(sum(x * x for x in v.values())) or 1
        vec[s] = {w: x / size for w, x in v.items()}
    out = {}
    for s in info:
        def score(o):
            same = sum(x * vec[o].get(w, 0) for w, x in vec[s].items())
            linked = (o in info[s]['links']) + (s in info[o]['links'])
            return same + .06 * linked + (.05 if info[s]['cat'] and info[s]['cat'] == info[o]['cat'] else 0)
        out[s] = sorted((o for o in info if o != s and s in ONLY_BESIDE.get(o, {s})), key=lambda o: (-round(score(o), 6), o))
    return out


def contents(body):
    """The "On this page" block, or '' for a short article."""
    heads = [(i, text_of(t)) for i, t in re.findall(r'<h2[^>]*\bid="([^"]+)"[^>]*>(.*?)</h2>', body, re.S) if i not in SKIP_SECTIONS]
    if len(heads) < 3:
        return ''
    article = re.split(r'<h2[^>]*\bid="sources"', body)[0]
    minutes = max(1, int(round(len(text_of(article).split()) / float(WORDS_A_MINUTE))))
    items = ''.join('<li><a href="#%s">%s</a></li>' % (html.escape(i), html.escape(t, quote=False)) for i, t in heads)
    return '<nav class="onpage" aria-label="On this page"><p><b>On this page</b> <span>%d min read</span></p><ul>%s</ul></nav>' % (minutes, items)


def label_tables(page):
    """Give each cell after the first its column's name, which the stylesheet shows on phones. Two columns read well without."""
    def one(m):
        table = m.group(0)
        head = re.search(r'<thead[^>]*>(.*?)</thead>', table, re.S)
        names = [text_of(h) for h in re.findall(r'<th\b[^>]*>(.*?)</th>', head.group(1), re.S)] if head else []
        if len(names) < 3 or re.search(r'\b(?:col|row)span=', table):
            return table

        def row(r):
            at = iter(range(len(names)))

            def cell(c):
                i = next(at, None)
                attrs = re.sub(r'\s+data-label="[^"]*"', '', c.group(2))
                label = ' data-label="%s"' % html.escape(names[i]) if i and names[i] else ''
                return '<%s%s%s>' % (c.group(1), attrs, label)
            return re.sub(r'<(td|th)\b([^>]*)>', cell, r.group(0))
        return table[:head.end()] + re.sub(r'<tr\b.*?</tr>', row, table[head.end():], flags=re.S)
    return re.sub(r'<table\b.*?</table>', one, page, flags=re.S)


def put(page, key, block, at):
    """Write a block between its markers at position `at`."""
    if not block:
        return page
    a, b = MARK[key]
    return page[:at] + '\n' + a + block + b + page[at:]


def visible_picks(page):
    box = re.search(r'<div class="picks">.*?</ul>', page, re.S)
    return re.findall(r'<li>\s*<a href="/blog/([a-z0-9_-]+)/">', box.group(0)) if box else []


def build(page, slug, info, ranked, refresh=False):
    old = {k: re.findall(r'href="/blog/([a-z0-9_-]+)/"', (re.search(re.escape(MARK[k][0]) + r'(.*?)' + re.escape(MARK[k][1]), page, re.S) or [None, ''])[1])
           for k in ('NEXT', 'PICKS')}
    page = strip_blocks(page)
    page = re.sub(r'(/assets/css/blog\.css\?v=)\d+', r'\g<1>%d' % CSS_VERSION, page)
    page = label_tables(page)
    own, beside = body_of(page), visible_picks(page)

    def choose(key, count, taken):
        keep = [] if refresh else [s for s in old[key] if s in info and s != slug and s not in taken][:count]
        return (keep + [s for s in ranked if s not in taken and s not in keep])[:count]
    nxt = choose('NEXT', WANTED, set(beside) - {'daily'})
    more = choose('PICKS', max(0, WANTED - len(beside)), set(beside) | set(nxt))

    if nxt:
        block = '<section class="readnext" aria-labelledby="readnext-h"><h2 id="readnext-h">Read next</h2><ul>%s</ul></section>' % ''.join(
            '<li><a href="/blog/%s/"><b>%s</b><span>%s</span></a></li>' % (
                s, html.escape(info[s]['title'], quote=False), html.escape(info[s]['stand'], quote=False)) for s in nxt)
        m = re.search(r'\n[ \t]*<a class="backlink"', page)
        page = put(page, 'NEXT', block, m.start())
    if more:
        m = re.search(r'<div class="picks">.*?(\n[ \t]*</ul>)', page, re.S)
        if m:
            page = put(page, 'PICKS', ''.join('<li><a href="/blog/%s/">%s</a></li>' % (s, html.escape(info[s]['title'], quote=False)) for s in more), m.start(1))
    start = page.index('<div class="prose article-body">')
    first = page.index('</p>', start) + len('</p>')          # after the opening paragraph: the answer comes first
    return put(page, 'CONTENTS', contents(own), first)


def update(root=ROOT, refresh=False):
    """Rewrite the guides that need it. Returns their slugs."""
    pages = articles(root)
    info = {s: facts(p) for s, p in pages.items()}
    ranked, changed = rankings(info), []
    for s, page in pages.items():
        try:
            new = build(page, s, info, ranked[s], refresh)
        except (ValueError, AttributeError) as e:            # an unusual page is left as it is; the rest still publish
            print('article extras: %s skipped (%s)' % (s, e))
            continue
        if new != page:
            with open(os.path.join(root, 'blog', s, 'index.html'), 'w', encoding='utf-8') as f:
                f.write(new)
            changed.append(s)
    return changed


if __name__ == '__main__':
    done = update(refresh='--refresh' in sys.argv)
    print('article extras: %d page%s updated' % (len(done), '' if len(done) == 1 else 's'))
