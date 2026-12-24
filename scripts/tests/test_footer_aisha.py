"""Run: python3 -m pytest scripts/tests/test_footer_aisha.py   (from the repo root)"""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import footer_aisha as fa

PAGE = ('<nav><ul>\n  <li><a href="/recruiters/">Recruiters</a></li>\n</ul></nav>\n'
        '<footer class="sitefoot">\n    <ul>\n        <li><a href="/recruiters/">Recruiters</a></li>\n    </ul>\n</footer>\n')


class Footer(unittest.TestCase):
    def test_added_once_in_the_footer_only(self):
        new = fa.add(PAGE)
        self.assertEqual(new.count(fa.LINK), 1)
        self.assertGreater(new.index(fa.LINK), new.index('<footer'))
        self.assertIn('\n        ' + fa.LINK + '\n    </ul>', new)

    def test_second_run_changes_nothing(self):
        once = fa.add(PAGE)
        self.assertEqual(fa.add(once), once)

    def test_an_article_link_does_not_stop_the_footer_link(self):
        self.assertEqual(fa.add('<p><a href="%s">x</a></p>' % fa.URL + PAGE).count(fa.LINK), 1)

    def test_other_footers_are_left_alone(self):
        other = '<footer><a href="/recruiters/">Recruiters</a></footer>'
        self.assertEqual(fa.add(other), other)

    def test_every_page_and_scheduled_article_has_it_once(self):
        bad, n = [], 0
        for f in fa.files():
            page = open(os.path.join(fa.ROOT, f), encoding='utf-8', errors='replace').read()
            for foot in fa.FOOTER.findall(page):
                n += 1
                if foot.count(fa.LINK) != 1:
                    bad.append(f)
        self.assertEqual(bad, [], 'run: python3 scripts/footer_aisha.py')
        self.assertGreater(n, 300)


if __name__ == '__main__':
    unittest.main()
