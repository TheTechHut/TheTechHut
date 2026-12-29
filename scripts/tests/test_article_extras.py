"""Run: python3 -m unittest scripts/tests/test_article_extras.py -v   (from the repo root)"""
import os, re, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import article_extras as ax

PAGE = '''<head>%(robots)s<link rel="stylesheet" href="/assets/css/blog.css?v=7"></head><h1>%(title)s</h1><p class="standfirst">About %(topic)s &amp; more.</p>
<div class="prose article-body">
<p>The answer about %(topic)s.</p>
%(heads)s
<h2 id="sources">Sources</h2><ul class="srcs"><li>x</li></ul>
      </div>
      <a class="backlink" href="/blog/">Back</a>
<div class="picks">
          <h2>More from the blog</h2>
          <ul>
%(picks)s          </ul>
</div>'''
HEADS = '<h2 id="a">What &amp; why</h2><p>x</p><h2 id="b">How it works</h2><p>x</p><h2 id="c">Quick answers</h2><p>x</p>'
HIDDEN = '            <li data-sched-li="later" hidden><a data-sched="later">Later</a></li>\n'


class Extras(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        for slug, topic in (('cv-one', 'curriculum vitae layout'), ('cv-two', 'curriculum vitae layout'), ('cv-three', 'curriculum vitae layout'),
                            ('cv-four', 'curriculum vitae layout'), ('loan-one', 'mobile loan interest'), ('loan-two', 'mobile loan interest'),
                            ('loan-three', 'mobile loan interest'), ('loan-four', 'mobile loan interest'),
                            ('game-one', 'football console'), ('game-two', 'football console')):
            self.page(slug, title=slug.replace('-', ' ') + ' ' + topic, topic=topic)

    def page(self, slug, **kw):
        v = dict(robots='', heads=HEADS, picks=HIDDEN, title=slug, topic='x'); v.update(kw)
        os.makedirs(os.path.join(self.root, 'blog', slug), exist_ok=True)
        open(os.path.join(self.root, 'blog', slug, 'index.html'), 'w').write(PAGE % v)

    def read(self, slug):
        return open(os.path.join(self.root, 'blog', slug, 'index.html')).read()

    def part(self, slug, key):
        a, b = ax.MARK[key]
        p = self.read(slug)
        return p[p.index(a):p.index(b)] if a in p else ''

    def test_contents_follow_the_answer_and_leave_out_sources(self):
        ax.update(self.root)
        p = self.read('cv-one')
        self.assertLess(p.index('The answer about'), p.index('class="onpage"'))
        self.assertLess(p.index('class="onpage"'), p.index('<h2 id="a">'))
        self.assertIn('<a href="#a">What &amp; why</a>', p)
        self.assertNotIn('href="#sources"', p)
        self.assertIn('min read', p)
        self.assertNotIn('#readnext-h', p, 'the block at the end is not one of the article\'s sections')

    def test_short_articles_get_no_contents(self):
        self.page('short', heads='<h2 id="a">One</h2><h2 id="b">Two</h2>')
        ax.update(self.root)
        self.assertEqual(self.part('short', 'CONTENTS'), '')
        self.assertTrue(self.part('short', 'NEXT'))

    def test_read_next_is_related_and_never_itself(self):
        ax.update(self.root)
        for s in ('cv-one', 'loan-two'):
            got = re.findall(r'href="/blog/([^/]+)/"', self.part(s, 'NEXT'))
            self.assertEqual(len(got), 3)
            self.assertNotIn(s, got)
            self.assertTrue(all(g.split('-')[0] == s.split('-')[0] for g in got), got)

    def test_an_empty_box_is_topped_up_without_repeating_read_next(self):
        ax.update(self.root)
        more = re.findall(r'href="/blog/([^/]+)/"', self.part('cv-one', 'PICKS'))
        self.assertEqual(len(more), 3)
        self.assertFalse(set(more) & set(re.findall(r'href="/blog/([^/]+)/"', self.part('cv-one', 'NEXT'))))
        self.assertIn('data-sched-li="later" hidden', self.read('cv-one'), 'the scheduled link stays hidden')

    def test_a_full_box_is_left_alone(self):
        self.page('full', picks=''.join('            <li><a href="/blog/%s/">x</a></li>\n' % s for s in ('cv-one', 'cv-two', 'loan-one')))
        ax.update(self.root)
        self.assertEqual(self.part('full', 'PICKS'), '')
        self.assertFalse({'cv-one', 'cv-two', 'loan-one'} & set(re.findall(r'href="/blog/([^/]+)/"', self.part('full', 'NEXT'))))

    def test_running_again_changes_nothing_and_a_new_article_leaves_picks_as_they_are(self):
        self.assertEqual(len(ax.update(self.root)), 10)
        self.assertEqual(ax.update(self.root), [])
        self.page('cv-five', title='cv five curriculum vitae layout', topic='curriculum vitae layout')
        self.assertEqual(ax.update(self.root), ['cv-five'])

    def test_noindex_pages_are_neither_changed_nor_linked(self):
        self.page('hidden', robots='<meta name="robots" content="noindex, follow">', title='curriculum vitae layout', topic='curriculum vitae layout')
        ax.update(self.root)
        self.assertNotIn('onpage', self.read('hidden'))
        self.assertNotIn('/blog/hidden/', self.read('cv-one'))

    def test_table_cells_carry_their_column_name(self):
        table = '<table>\n<thead><tr><th>Shop</th><th>Price &amp; VAT</th><th>Edition</th></tr></thead>\n<tbody><tr><td>One</td><td class="n">5</td><td>Standard</td></tr></tbody></table>'
        self.page('prices', heads=HEADS + table)
        ax.update(self.root)
        p = self.read('prices')
        self.assertIn('<td>One</td><td class="n" data-label="Price &amp; VAT">5</td><td data-label="Edition">Standard</td>', p)
        self.assertIn('<th>Shop</th>', p)
        self.assertNotIn('prices', ax.update(self.root))
        for left in ('<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>', table.replace('class="n"', 'colspan="2"')):
            self.assertEqual(ax.label_tables(left), left)

    def test_the_stylesheet_version_moves_with_it(self):
        ax.update(self.root)
        self.assertIn('blog.css?v=%d"' % ax.CSS_VERSION, self.read('cv-one'))


if __name__ == '__main__':
    unittest.main()
