"""Tests for scripts/breakout_auto.py: python3 -m unittest scripts/tests/test_breakout_auto.py"""
import datetime, json, os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import breakout_auto as ba

TODAY = datetime.date(2026, 12, 19)
SRCS = {
    'S1': dict(outlet='Techweez', url='https://techweez.com/a', title='Lipa Kama Kawaida',
               text='Customers dial *840#, choose Lipa na M-PESA Abroad and pick Uganda, Rwanda or Tanzania. '
                    'M-PESA shows the exchange rate and fees before the PIN. In the UAE the merchant sends an STK push.'),
    'S2': dict(outlet='Tech-ish', url='https://tech-ish.com/b', title='M-PESA abroad',
               text='Safaricom has not announced fees. It works at participating shops only.'),
}
DRAFT = {'file': '2026-12-17-pay-with-mpesa-abroad.md', 'outline': ['Where it works', 'Paying step by step'],
         'meta': {'title': 'How to Pay With M-PESA in Uganda', 'target_keywords': ['mpesa in uganda']}}
BODY = ('Kenyan M-PESA users can now pay participating shops in Uganda, Rwanda and Tanzania by dialling **\\*840#**. '
        'The service shows the exchange rate and the fee before you enter your PIN, so you can check the cost first. ') * 14


def article():
    return {
        'seo_title': 'How to Pay With M-PESA in Uganda and Rwanda',
        'description': 'Pay shops in Uganda, Rwanda and Tanzania with M-PESA: dial *840#, pick the country and check the rate and fee before your PIN. Here is how.',
        'standfirst': 'Lipa Kama Kawaida lets Kenyans pay participating shops abroad from M-PESA.',
        'category': 'Fintech', 'label': 'Fintech &middot; Payments',
        'intro': 'You can pay participating shops in Uganda, Rwanda and Tanzania from your Kenyan **M-PESA** wallet.',
        'sections': [{'heading': 'Where it works', 'markdown': BODY},
                     {'heading': 'Paying step by step', 'markdown': '1. Dial *840#.\n2. Choose Lipa na M-PESA Abroad.\n3. Pick the country. [Details](https://techweez.com/a)'}],
        'quick_answers': [{'q': 'Can I use M-PESA in Uganda?', 'a': 'Yes, at participating shops.'}] * 3,
        'sources': ['S1', 'S2'], 'photo_query': 'African woman mobile money', 'alt': 'A woman paying by phone'}


class Checks(unittest.TestCase):
    def test_clean_article_passes(self):
        issues, warns = ba.check(article(), DRAFT, SRCS, TODAY)
        self.assertEqual(issues, [], issues)

    def test_invented_number_and_link_are_caught(self):
        a = article()
        a['sections'][1]['markdown'] += ' It costs KES 35. See [this](https://example.com/x).'
        issues, _ = ba.check(a, DRAFT, SRCS, TODAY)
        self.assertTrue(any('35' in i for i in issues), issues)
        self.assertTrue(any('example.com' in i for i in issues), issues)

    def test_todo_html_and_short_article(self):
        a = article()
        a['sections'][0]['markdown'] = 'TODO <b>x</b>'
        issues, _ = ba.check(a, DRAFT, SRCS, TODAY)
        self.assertTrue(any('TODO' in i for i in issues))
        self.assertTrue(any('HTML' in i for i in issues))
        self.assertTrue(any('words' in i for i in issues))

    def test_seo_and_category(self):
        a = article()
        a['seo_title'] = 'x' * 70
        a['category'] = 'Sports'
        issues, _ = ba.check(a, DRAFT, SRCS, TODAY)
        self.assertTrue(any('seo_title' in i for i in issues))
        self.assertTrue(any('category' in i for i in issues))


class Markdown(unittest.TestCase):
    def test_markdown_matches_the_draft_format(self):
        md = ba.to_markdown(article(), SRCS, TODAY)
        self.assertIn('## Where it works', md)
        self.assertIn('## Quick answers', md)
        self.assertIn('**Can I use M-PESA in Uganda?** Yes, at participating shops.', md)
        self.assertIn('_Last checked 19 December 2026.', md)
        self.assertTrue(md.rstrip().endswith('[Tech-ish](https://tech-ish.com/b)'))
        self.assertIn('**Sources:** [Techweez](https://techweez.com/a) · [Tech-ish]', md)



class Scheduling(unittest.TestCase):
    def test_next_date_fills_days_to_three(self):
        import tempfile
        tmp = tempfile.mkdtemp(); saved = ba.SCHED; ba.SCHED = tmp
        try:
            sched = [{'slug': 'a%d' % i, 'date': '2026-12-20'} for i in range(3)] + [{'slug': 'b', 'date': '2026-12-21'}]
            json.dump(sched, open(os.path.join(tmp, 'schedule.json'), 'w'))
            self.assertEqual(ba.next_date(TODAY), datetime.date(2026, 12, 21))
            sched += [{'slug': 'c%d' % i, 'date': '2026-12-21'} for i in range(2)]
            json.dump(sched, open(os.path.join(tmp, 'schedule.json'), 'w'))
            self.assertEqual(ba.next_date(TODAY), datetime.date(2026, 12, 22))
        finally:
            ba.SCHED = saved


class FailedChecks(unittest.TestCase):
    def test_failed_draft_is_skipped_unless_named(self):
        import tempfile, datetime
        tmp = tempfile.mkdtemp(); sched = tempfile.mkdtemp()
        saved = ba.DRAFTS, ba.SCHED, ba.ROOT
        ba.DRAFTS, ba.SCHED, ba.ROOT = tmp, sched, tmp
        json.dump([], open(os.path.join(sched, 'schedule.json'), 'w'))
        for f in ('2026-12-01-a.md', '2026-12-02-b.md'):
            open(os.path.join(tmp, f), 'w').write('---\ntitle: "T"\nslug: %s\nstatus: draft\n---\n\n# T\n\n## One\n' % f[11:-3])
        try:
            ba.mark_failed({'file': '2026-12-01-a.md'}, datetime.date(2026, 12, 21))
            body = open(os.path.join(tmp, '2026-12-01-a.md')).read()
            self.assertIn('status: failed-checks', body)
            self.assertIn('failed: 2026-12-21', body)
            self.assertIn('## One', body)
            self.assertEqual([d['file'] for d in ba.pending()], ['2026-12-02-b.md'])
            self.assertEqual([d['file'] for d in ba.pending(only='2026-12-01-a.md')], ['2026-12-01-a.md', '2026-12-02-b.md'])
        finally:
            ba.DRAFTS, ba.SCHED, ba.ROOT = saved

    def test_strict_only_in_auto_mode(self):
        old = os.environ.get('BREAKOUT_AUTO_PUBLISH')
        try:
            os.environ['BREAKOUT_AUTO_PUBLISH'] = 'true'; self.assertTrue(ba.STRICT())
            os.environ['BREAKOUT_AUTO_PUBLISH'] = 'false'; self.assertFalse(ba.STRICT())
        finally:
            if old is None: os.environ.pop('BREAKOUT_AUTO_PUBLISH', None)
            else: os.environ['BREAKOUT_AUTO_PUBLISH'] = old


class RoundedNumbers(unittest.TestCase):
    VALS = ba.values('Kenya logged 2,696,335,021 threat events, 27,435,527 web attacks, a rise of 85.4%, and 2.7bn in total.')

    def test_rounded_forms_pass(self):
        for n, w in [('2.69', 'billion'), ('2.7', 'billion'), ('27.4', 'million'), ('85', ''), ('2.70', 'bn')]:
            self.assertTrue(ba.rounded_from(n, w, self.VALS), (n, w))

    def test_invented_or_coarse_numbers_fail(self):
        for n, w in [('29', 'million'), ('3', 'billion'), ('2.5', 'billion'), ('86', ''), ('2.68', 'billion')]:
            self.assertFalse(ba.rounded_from(n, w, self.VALS), (n, w))


if __name__ == '__main__':
    unittest.main()


class WiderResearch(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.tmp = tempfile.mkdtemp()
        self.saved = (ba.sa.EDS, ba.ROOT, ba.sa.fetch)
        eds = os.path.join(self.tmp, 'eds'); os.makedirs(eds)
        open(os.path.join(eds, '2026-11-01.html'), 'w').write(
            '<article class="story"><h3>HELB funding gap hits student loans</h3><p>HELB says it is KES 86.7 billion short and '
            '380,000 students have no loans; TEFA will take over student loans.</p>'
            '<p class="story-src"><a href="https://example.com/helb">Example</a></p></article>'
            '<script type="application/json" id="seo">{"slug": "helb-gap"}</script>')
        open(os.path.join(eds, '2026-12-17.html'), 'w').write('<article class="lead"><h3>HELB TEFA student loans</h3></article>')
        ba.sa.EDS = eds
        os.makedirs(os.path.join(self.tmp, 'data', 'snapshots'))
        roles = [{'company': 'Kenya Power', 'title': 'Electrical Engineer', 'location': 'Nairobi, Kenya'},
                 {'company': 'Kenya Power', 'title': 'Electrical Engineer II', 'location': 'Kisumu'},
                 {'company': 'Safaricom', 'title': 'Senior Electrical Engineer', 'location': 'Nairobi'},
                 {'company': 'Acme', 'title': 'Accountant', 'location': 'Nairobi'}]
        json.dump({'date': '2026-12-18', 'count': 4, 'roles': roles}, open(os.path.join(self.tmp, 'data', 'snapshots', '2026-12-18.json'), 'w'))
        ba.ROOT = self.tmp
        ba.sa.fetch = lambda url, **k: b'<p>' + (b'The article says HELB and TEFA rules apply to all new student loans from January. ' * 8) + b'</p>'

    def tearDown(self):
        ba.sa.EDS, ba.ROOT, ba.sa.fetch = self.saved

    def test_archive_finds_earlier_editions_on_the_topic(self):
        d = {'file': '2026-12-17-helb-to-tefa.md', 'outline': ['What TEFA is'], 'meta': {'title': 'HELB Is Now TEFA: Student Loans', 'target_keywords': ['helb student loans']}}
        out = ba.archive_sources(d, log=lambda *a: None)
        self.assertEqual(out[0]['outlet'], 'The Daily Savannah, 2026-11-01')
        self.assertIn('/blog/daily/2026-11-01-helb-gap/', out[0]['url'])
        self.assertIn('86.7', out[0]['text'])
        self.assertEqual(out[1]['url'], 'https://example.com/helb')

    def test_own_data_counts_matching_roles(self):
        d = {'file': 'x.md', 'outline': [], 'meta': {'title': 'Electrical Engineer Jobs at Kenya Power', 'target_keywords': ['electrical engineer jobs kenya']}}
        out = ba.own_data(d, TODAY)
        self.assertEqual(len(out), 1)
        self.assertIn('3 of those roles', out[0]['text'])
        self.assertIn('Kenya Power (2)', out[0]['text'])

    def test_gaps_and_source_instructions_in_summary(self):
        md = ba.summary_md([{'draft': 'x.md', 'title': 'T', 'status': 'review', 'issues': [], 'warnings': [],
                             'gaps': ['Bolt Plus cancellation fees']}])
        self.assertIn('Bolt Plus cancellation fees', md)
        self.assertIn('/source', md)

class NewsArticle(unittest.TestCase):
    """The day's longer article on an African or global story (--news)."""
    def setUp(self):
        import tempfile
        self.tmp = tempfile.mkdtemp()
        self.saved = (ba.DRAFTS, ba.SCHED, ba.ROOT, ba.fetch_text, ba.archive_sources)
        ba.DRAFTS, ba.SCHED, ba.ROOT = (os.path.join(self.tmp, x) for x in ('drafts', 'sched', ''))
        os.makedirs(ba.DRAFTS); os.makedirs(ba.SCHED)
        with open(os.path.join(ba.SCHED, 'schedule.json'), 'w') as f: f.write('[]')
        ba.archive_sources = lambda d, n=4, log=print: []

    def tearDown(self):
        ba.DRAFTS, ba.SCHED, ba.ROOT, ba.fetch_text, ba.archive_sources = self.saved

    def draft(self, date, slug, kind='news'):
        name = '%s-%s.md' % (date, slug)
        with open(os.path.join(ba.DRAFTS, name), 'w') as f:
            f.write('---\ndraft: true\n%stitle: "T"\nslug: %s\ntarget_keywords: ["a"]\ncountry: SN\n'
                    'sources: ["https://www.socialnetlink.org/a", "https://www.ecofinagency.com/b"]\n---\n\n# T\n\n## What happened\n\nTODO\n'
                    % ('kind: news\n' if kind == 'news' else '', slug))
        return name

    def test_only_the_days_brief_is_taken_and_the_queue_skips_it(self):
        self.draft('2026-12-10', 'old-news'); self.draft('2026-12-19', 'todays-news'); self.draft('2026-12-01', 'evergreen', kind='')
        self.assertEqual(ba.news_draft(TODAY)['meta']['slug'], 'todays-news')
        self.assertEqual([d['meta']['slug'] for d in ba.pending()], ['evergreen'])
        self.assertIsNone(ba.news_draft(TODAY + datetime.timedelta(days=5)))
        # written after midnight: yesterday's brief still counts
        self.assertEqual(ba.news_draft(TODAY + datetime.timedelta(days=1))['meta']['slug'], 'todays-news')

    def test_one_readable_outlet_is_not_enough(self):
        self.draft('2026-12-19', 'todays-news')
        ba.fetch_text = lambda u, log=print, limit=5000: 'Une amende de 3,77 milliards de FCFA. ' * 20 if 'socialnetlink' in u else ''
        d = ba.news_draft(TODAY)
        srcs, outlets = ba.news_research(d, log=lambda *a: None)
        self.assertEqual(outlets, 1)
        self.assertIn('3.77 billion', srcs['S1']['text'])                 # French figures are readable by the checker
        rep = ba.write_one(d, 'k', '', TODAY, log=lambda *a: None)
        self.assertEqual(rep['status'], 'skipped')
        self.assertIn('skipped today (news article)', ba.summary_md([rep]))

    def test_news_category_and_copying(self):
        d = {'file': 'x.md', 'outline': DRAFT['outline'], 'meta': dict(DRAFT['meta'], kind='news')}
        a = article(); a['category'] = 'News'
        self.assertEqual(ba.check(a, d, SRCS, TODAY)[0], [])
        self.assertTrue(any('category' in i for i in ba.check(a, DRAFT, SRCS, TODAY)[0]))
        a['sections'][0]['markdown'] += ' ' + SRCS['S1']['text']
        self.assertTrue(any('word for word' in i for i in ba.check(a, d, SRCS, TODAY)[0]))


if __name__ == '__main__':
    unittest.main()
