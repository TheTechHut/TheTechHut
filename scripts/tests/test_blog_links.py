"""Run: python3 -m pytest scripts/tests/test_blog_links.py   (from the repo root)"""
import os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import blog_links as bl

CARD = '''                {
                    id: "%s",
                    category: "%s",
                    title: %s,
                    date: "%s",
                    url: "%s"
                },
'''


class Links(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        cards = (CARD % ('d', 'Daily Savannah', '"An edition"', 'December 20, 2026', '/blog/daily/2026-12-20/')
                 + CARD % ('old', 'Careers', r'"Old \"one\" & more"', 'November 1, 2026', '/blog/old/')
                 + CARD % ('new', 'Careers', '"New one"', 'December 1, 2026', '/blog/new/')
                 + CARD % ('hid', 'AI', '"Hidden"', 'December 2, 2026', '/blog/hidden/')
                 + CARD % ('gone', 'AI', '"Not written yet"', 'December 3, 2026', '/blog/gone/'))
        for slug, head in (('old', ''), ('new', ''), ('hidden', '<meta name="robots" content="noindex, follow">')):
            os.makedirs(os.path.join(self.root, 'blog', slug))
            open(os.path.join(self.root, 'blog', slug, 'index.html'), 'w').write(head)
        self.page = os.path.join(self.root, 'blog', 'index.html')
        open(self.page, 'w').write('<main>\n%s\n%s\n</main>\nconst blogPosts = [\n%s];\n' % (bl.START, bl.END, cards))

    def test_links_ready_articles_newest_first(self):
        self.assertEqual(bl.update(self.root), 2)
        html = open(self.page).read().split('const blogPosts')[0]
        self.assertLess(html.index('href="/blog/new/"'), html.index('href="/blog/old/"'))
        self.assertIn('Old "one" &amp; more</a>', html)
        for missing in ('/blog/hidden/', '/blog/gone/', '/blog/daily/'):
            self.assertNotIn(missing, html)

    def test_second_run_changes_nothing(self):
        bl.update(self.root); a = open(self.page).read()
        bl.update(self.root); self.assertEqual(open(self.page).read(), a)

    def test_page_without_markers_is_left_alone(self):
        open(self.page, 'w').write('x')
        self.assertIsNone(bl.update(self.root))
        self.assertEqual(open(self.page).read(), 'x')

    def test_the_real_page_links_every_live_article(self):
        root = os.path.join(os.path.dirname(__file__), '..', '..')
        page = open(os.path.join(root, 'blog', 'index.html'), encoding='utf-8').read()
        self.assertIn(bl.START, page); self.assertIn(bl.END, page)
        self.assertGreater(len(bl.posts(page)), 40)


if __name__ == '__main__':
    unittest.main()
