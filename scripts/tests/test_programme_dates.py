"""Checks scripts/programme_dates.py with saved page text; no network, no model.
   python3 -m unittest scripts/tests/test_programme_dates.py"""
import json, os, sys, tempfile, unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import programme_dates as pd

KDE = ('Season of KDE START OF SEASON OF KDE 2027 2026-12-15 DEADLINE FOR THE CONTRIBUTORS APPLICATIONS 2027-01-14 '
       'PROJECTS ANNOUNCED 2027-01-21 START OF WORK 2027-01-23 END OF WORK 2027-03-20 ' + 'Season of KDE is an outreach program. ' * 10)
GSOC = ('Google Summer of Code 2027 Timeline. March 15 - 18:00 UTC GSoC contributor application period begins '
        'March 30 - 18:00 UTC GSoC contributor application deadline ' + 'More about the program. ' * 10)
LFX = """# Term 01 - 2027 March - May
Status: Planning
| Activity | Dates (2027) |
|---|---|
| Project Proposals Open | Wed, Jan 6 - Wed, Jan 27, 18:00 UTC |
| Mentee Applications Open | Wed, Feb 3, 00:00 UTC - Tue, Feb 16, 23:59 UTC |
| Application Review Period | Wed, Feb 17 - Tue, Mar 2, 18:00 UTC |"""


class Dates(unittest.TestCase):
    def test_formats(self):
        self.assertIn((2026, 2, 15), pd.dates_in('Last date to apply is February 15, 2026.'))
        self.assertIn((2026, 12, 18), pd.dates_in('Final deadline 18 December 2026'))
        self.assertIn((None, 2, 3), pd.dates_in('Wed, Feb 3, 00:00 UTC'))
        self.assertIn((2027, 1, 14), pd.dates_in('applications 2027-01-14'))
        self.assertEqual(pd.dates_in('3 months, 30 h a week'), [])


class Verify(unittest.TestCase):
    def test_good_answer(self):
        w, why = pd.verify(KDE, {'opens': '2026-12-15', 'opens_quote': 'START OF SEASON OF KDE 2027 2026-12-15',
                                 'closes': '2027-01-14', 'closes_quote': 'DEADLINE FOR THE CONTRIBUTORS APPLICATIONS 2027-01-14'}, '2026-12-23')
        self.assertEqual((w['opens'], w['closes']), ('2026-12-15', '2027-01-14'), why)

    def test_quote_must_be_on_the_page(self):
        w, why = pd.verify(KDE, {'closes': '2027-01-14', 'closes_quote': 'Applications close on 14 January 2027'}, '2026-12-23')
        self.assertIsNone(w); self.assertIn('not on the page', why)

    def test_date_must_match_its_quote(self):
        w, why = pd.verify(KDE, {'closes': '2027-01-21', 'closes_quote': 'DEADLINE FOR THE CONTRIBUTORS APPLICATIONS 2027-01-14'}, '2026-12-23')
        self.assertIsNone(w); self.assertIn('not the date', why)

    def test_year_without_quote_year_must_be_on_the_page(self):
        ok, _ = pd.verify(GSOC, {'closes': '2027-03-30', 'closes_quote': 'March 30 - 18:00 UTC GSoC contributor application deadline'}, '2026-12-23')
        self.assertEqual(ok['closes'], '2027-03-30')
        bad, why = pd.verify(GSOC, {'closes': '2028-03-30', 'closes_quote': 'March 30 - 18:00 UTC GSoC contributor application deadline'}, '2026-12-23')
        self.assertIsNone(bad)

    def test_no_deadline_no_window(self):
        w, why = pd.verify(KDE, {'opens': None, 'closes': None}, '2026-12-23')
        self.assertIsNone(w)


class Readers(unittest.TestCase):
    def test_lfx_term(self):
        t = pd.lfx_terms(LFX, 'https://github.com/x')
        self.assertEqual((t['opens'], t['closes']), ('2027-02-03', '2027-02-16'))
        self.assertIn('Term 01 - 2027 March - May', t['title'])

    def test_codeforafrica_open_calls_only(self):
        listing = ('<h2 class="entry-title"><a href="https://opportunities.codeforafrica.org/2026/12/01/call-for-applications-data-fellowship/">'
                   'Call for Applications: Data Fellowship in Kenya</a></h2>'
                   '<h2 class="entry-title"><a href="https://opportunities.codeforafrica.org/2026/06/05/old/">[CLOSED]Call for Applications: Old</a></h2>')
        post = '<p>The deadline for applications is 15 January 2027.</p>'
        with mock.patch.object(pd, 'get', side_effect=lambda u, *a: listing if 'category' in u else post):
            calls = pd.read_codeforafrica({'datesUrl': 'https://opportunities.codeforafrica.org/category/fellowship/'}, '2026-12-23', print)
        self.assertEqual([(c['title'], c['closes']) for c in calls], [('Code for Africa: Data Fellowship in Kenya', '2027-01-15')])

    def test_run_keeps_old_dates_when_no_model_passes(self):
        data = {'programmes': [{'id': 'season-of-kde', 'name': 'Season of KDE', 'reader': 'ai', 'datesUrl': 'https://x/',
                                'window': {'opens': '2025-12-15', 'closes': '2026-01-14'}}]}
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            json.dump(data, f)
        with mock.patch.object(pd, 'DATA', f.name), mock.patch.object(pd, 'get', return_value='<p>' + KDE + '</p>'), \
             mock.patch.object(pd.sa, 'pick_models', return_value=['m1']), \
             mock.patch.object(pd.sa, 'chat', return_value='{"closes": "2027-01-14", "closes_quote": "made up words 2027-01-14"}'), \
             mock.patch.dict(os.environ, {'OPENROUTER_API_KEY': 'k'}):
            pd.main(['--today', '2026-12-23'])
        p = json.load(open(f.name))['programmes'][0]
        self.assertEqual(p['window']['closes'], '2026-01-14')
        self.assertIn('not on the page', p['problem'])

    def test_run_saves_checked_dates(self):
        data = {'programmes': [{'id': 'season-of-kde', 'name': 'Season of KDE', 'reader': 'ai', 'datesUrl': 'https://x/'}]}
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            json.dump(data, f)
        good = json.dumps({'opens': '2026-12-15', 'opens_quote': 'START OF SEASON OF KDE 2027 2026-12-15',
                           'closes': '2027-01-14', 'closes_quote': 'DEADLINE FOR THE CONTRIBUTORS APPLICATIONS 2027-01-14'})
        with mock.patch.object(pd, 'DATA', f.name), mock.patch.object(pd, 'get', return_value='<p>' + KDE + '</p>'), \
             mock.patch.object(pd.sa, 'pick_models', return_value=['m1']), mock.patch.object(pd.sa, 'chat', return_value=good), \
             mock.patch.dict(os.environ, {'OPENROUTER_API_KEY': 'k'}):
            pd.main(['--today', '2026-12-23'])
        p = json.load(open(f.name))['programmes'][0]
        self.assertEqual((p['window']['closes'], p['window']['checked']), ('2027-01-14', '2026-12-23'))


LIST_MD = """| Name | Stipend | Timeline |
|---|---|---|
| [Outreachy](https://www.outreachy.org/)) | Yes | [timeline](https://www.outreachy.org/) |
| [Season of KDE](https://season.kde.org)) | No | [timeline](https://x) |
| [FOSS Fellowship](https://fossfellows.example.org/) | Yes | Summer |
"""
FOSS = ('FOSS Fellowship 2027. Fellows receive a US$3,000 stipend for 12 weeks. The fellowship is fully remote and online. '
        'Open to anyone aged 18 or over, anywhere in the world. Applications close March 1, 2027. ' + 'About the fellowship. ' * 12)
GOOD = json.dumps({'is_programme': True, 'still_running': True, 'official_name': 'FOSS Fellowship', 'org': 'FOSS Foundation',
                   'kind': 'fellowship', 'paid': True, 'pay': 'US$3,000 stipend', 'pay_quote': 'Fellows receive a US$3,000 stipend for 12 weeks',
                   'remote': True, 'remote_quote': 'The fellowship is fully remote and online', 'open_to_africa': True,
                   'who': 'Anyone 18 or over, anywhere', 'who_quote': 'Open to anyone aged 18 or over, anywhere in the world'})


class Discover(unittest.TestCase):
    def run_week(self, data, today, reply):
        pages = lambda u, *a: LIST_MD if 'raw.githubusercontent' in u else '<p>' + FOSS + '</p>'
        with mock.patch.object(pd, 'get', side_effect=pages), mock.patch.object(pd.sa, 'chat', return_value=reply):
            return pd.discover(data, today, 'k', ['m1'], lambda *a: None)

    def test_paid_rows_only_and_known_programmes_skipped(self):
        self.assertEqual([n for n, u in pd.listed(LIST_MD)], ['Outreachy', 'FOSS Fellowship'])
        data = {'programmes': [{'id': 'outreachy', 'name': 'Outreachy', 'url': 'https://www.outreachy.org/', 'datesUrl': 'https://www.outreachy.org/docs/applicant/'}]}
        added, notes = self.run_week(data, '2026-12-28', GOOD)
        self.assertEqual(added, []); self.assertEqual(list(data['candidates']), ['fossfellowship'])

    def test_added_after_two_weeks_in_a_row(self):
        data = {'programmes': []}
        self.run_week(data, '2026-12-28', GOOD)
        self.run_week(data, '2026-12-30', GOOD)            # same week: not counted again
        self.assertEqual(data['candidates']['fossfellowship']['passes'], 1)
        added, _ = self.run_week(data, '2027-01-04', GOOD)
        self.assertEqual([p['name'] for p in added], ['FOSS Fellowship'])
        p = data['programmes'][0]
        self.assertEqual((p['kind'], p['reader'], p['pay'], p['location']), ('fellowship', 'ai', 'US$3,000 stipend', 'Remote'))
        self.assertNotIn('fossfellowship', data['candidates'])

    def test_made_up_quote_or_number_is_rejected(self):
        bad = json.loads(GOOD); bad['pay'] = 'US$5,000 stipend'
        data = {'programmes': []}
        self.run_week(data, '2026-12-28', json.dumps(bad))
        self.assertIn('fossfellowship', data['rejected'])
        bad = json.loads(GOOD); bad['remote_quote'] = 'work from anywhere you like'
        data = {'programmes': []}
        self.run_week(data, '2026-12-28', json.dumps(bad))
        self.assertIn('quotes not on the page', data['rejected']['fossfellowship']['why'])

    def test_unpaid_or_country_only_is_left_out(self):
        bad = json.loads(GOOD); bad['open_to_africa'] = False
        data = {'programmes': []}
        self.run_week(data, '2026-12-28', json.dumps(bad))
        self.assertIn('open to people in Africa', data['rejected']['fossfellowship']['why'])


if __name__ == '__main__':
    unittest.main()
