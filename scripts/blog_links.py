#!/usr/bin/env python3
"""Plain links to every article, in the HTML of /blog/.

The cards on /blog/ are drawn by JavaScript from the blogPosts list in that page, so a reader (or a search or AI
crawler) that does not run JavaScript saw no links to the articles at all. This writes them, grouped by category and
newest first, between ARTICLES:START and ARTICLES:END. The section is on the page for everyone.

publish_scheduled.py runs it on every deploy and every morning. After adding an article to blogPosts by hand:

    python3 scripts/blog_links.py
"""
import datetime
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
START, END = '<!-- ARTICLES:START written by scripts/blog_links.py, do not edit by hand -->', '<!-- ARTICLES:END -->'
ORDER = ['Careers', 'Fintech', 'AI', 'Guides']


def posts(page):
    """[{title, category, url, date}] for the articles in blogPosts (not editions or reading lists)."""
    out, seen = [], set()
    for m in re.finditer(r'\{\s*id:.*?\n\s*\}(?=,|\s*\])', page, re.S):
        block, p = m.group(0), {}
        for k in ('title', 'category', 'url', 'date'):
            v = re.search(r'^\s*%s:\s*("(?:[^"\\]|\\.)*")' % k, block, re.M)
            p[k] = json.loads(v.group(1)) if v else ''
        if not re.fullmatch(r'/blog/(?!daily/|reading/)[A-Za-z0-9_-]+/', p['url']) or p['url'] in seen:
            continue
        seen.add(p['url'])
        out.append(p)
    return out


def _when(p):
    try:
        return datetime.datetime.strptime(p['date'], '%B %d, %Y')
    except ValueError:
        return datetime.datetime.min


def section(items):
    groups = {}
    for p in sorted(items, key=_when, reverse=True):
        groups.setdefault(p['category'] or 'Guides', []).append(p)
    names = sorted(groups, key=lambda c: (ORDER.index(c) if c in ORDER else len(ORDER), c))
    cols = ''.join('<div><h3>%s</h3><ul>%s</ul></div>\n' % (html.escape(c), ''.join(
        '<li><a href="%s">%s</a></li>' % (html.escape(p['url']), html.escape(p['title'], quote=False)) for p in groups[c])) for c in names)
    return ('<section class="allposts" id="all" aria-labelledby="all-h"><div class="wrap"><h2 id="all-h">All our guides</h2>\n'
            '<div class="ap-grid">%s</div></div></section>' % cols)


def update(root=ROOT):
    """Rewrite the section. Returns how many articles it links to, or None if the page has no markers."""
    path = os.path.join(root, 'blog', 'index.html')
    if not os.path.isfile(path):
        return None
    page = open(path, encoding='utf-8').read()
    if START not in page or END not in page:
        return None

    def ready(p):               # on disk, and meant for search engines
        f = os.path.join(root, p['url'].strip('/'), 'index.html')
        return os.path.isfile(f) and not re.search(r'<meta\s+name="robots"\s+content="[^"]*noindex', open(f, encoding='utf-8').read())
    items = [p for p in posts(page) if ready(p)]
    a, b = page.index(START) + len(START), page.index(END)
    new = page[:a] + '\n' + section(items) + '\n' + page[b:]
    if new != page:
        open(path, 'w', encoding='utf-8').write(new)
    return len(items)


if __name__ == '__main__':
    print('blog/index.html: plain links to %s articles' % update())
