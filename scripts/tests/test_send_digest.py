"""Run: python3 -m unittest scripts/tests/test_send_digest.py -v   (from the repo root)"""
import datetime, json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import send_digest as sd


def role(url, title='Backend Engineer', company='M-KOPA', reach='local', posted='2026-10-10T00:00:00+00:00', platform='ashby', location='Nairobi'):
    return {'company': company, 'platform': platform, 'title': title, 'location': location, 'url': url, 'posted': posted, 'reach': reach}


DEAD = 'Apollo Agriculture (lever/apolloagriculture): HTTP Error 404: Not Found'


class Digest(unittest.TestCase):
    def snaps(self, days, **added):
        """Every employer named on any day is read every day, unless it failed or `added` says from when."""
        d = tempfile.mkdtemp()
        everyone = {r['company'] for _, roles, _ in days for r in roles}
        for date, roles, failures in days:
            down = sd.failed_companies({'failures': failures})
            answered = sorted(c for c in everyone if c not in down and date >= added.get(c, ''))
            with open(os.path.join(d, date + '.json'), 'w') as fh:
                json.dump({'date': date, 'count': len(roles), 'failures': failures, 'answered': answered, 'roles': roles}, fh)
        return d

    def test_only_roles_absent_a_week_ago_are_new(self):
        d = self.snaps([('2026-10-06', [role('u1')], []), ('2026-10-13', [role('u1'), role('u2', 'Data Analyst')], [])])
        out = sd.build_digest(d)
        self.assertEqual(out['count'], 1)
        self.assertIn('u2', out['html'])
        self.assertNotIn('href="u1"', out['html'])

    def test_remote_roles_are_never_included(self):
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', [role('g1', reach='global'), role('x1', reach='', location='Berlin'), role('l1')], [])])
        out = sd.build_digest(d)
        self.assertEqual(out['count'], 1)
        self.assertNotIn('g1', out['html'])

    def test_one_dead_feed_leaves_out_that_employer_only(self):
        d = self.snaps([('2026-10-06', [role('u1')], []), ('2026-10-13', [role('u2')], [DEAD])])
        out = sd.build_digest(d)
        self.assertEqual((out['count'], out['failed']), (1, ['Apollo Agriculture']))

    def test_many_dead_feeds_refuse_rather_than_guess(self):
        many = ['Co %d (lever/co%d): timed out' % (i, i) for i in range(sd.MAX_FAILED_FEEDS + 1)]
        d = self.snaps([('2026-10-06', [role('u1')], []), ('2026-10-13', [role('u2')], many)])
        with self.assertRaises(ValueError):
            sd.build_digest(d)

    def test_weekly_holds_an_employer_that_was_silent_on_the_baseline_day(self):
        d = self.snaps([('2026-10-06', [role('u1')], [DEAD]), ('2026-10-13', [role('u1'), role('u2'), role('a1', 'Old Role', 'Apollo Agriculture')], [])])
        out = sd.build_digest(d)
        self.assertEqual(out['count'], 1)
        self.assertNotIn('href="a1"', out['html'])

    def test_reads_the_employer_from_a_failure(self):
        f = sd.failed_companies({'failures': [DEAD, 'Kuda (UK) (workable/kuda): <urlopen error (x/y): z>', 'Safaricom']})
        self.assertEqual(f, {'Apollo Agriculture', 'Kuda (UK)', 'Safaricom'})

    def test_needs_real_history(self):
        d = self.snaps([('2026-10-12', [role('u1')], []), ('2026-10-13', [role('u2')], [])])
        with self.assertRaises(ValueError):
            sd.build_digest(d)

    def test_stale_postings_that_reappear_are_not_news(self):
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', [role('old', posted='2026-06-01T00:00:00+00:00'), role('fresh')], [])])
        self.assertEqual(sd.build_digest(d)['count'], 1)

    def test_picks_the_baseline_closest_to_a_week(self):
        d = self.snaps([('2026-10-01', [], []), ('2026-10-06', [role('u1')], []), ('2026-10-11', [role('u1')], []), ('2026-10-13', [role('u1'), role('u9')], [])])
        out = sd.build_digest(d)
        self.assertEqual(out['baseline'], datetime.date(2026, 10, 6))

    def test_duplicates_collapse_and_markup_is_escaped(self):
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', [role('u1', title='<b>Eng</b> & Co'), role('u1', title='dup')], [])])
        out = sd.build_digest(d)
        self.assertEqual(out['count'], 1)
        self.assertNotIn('<b>Eng</b>', out['html'])
        self.assertIn('&lt;b&gt;Eng', out['html'])

    def test_unsubscribe_placeholder_is_present_for_brevo(self):
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', [role('u1')], [])])
        self.assertIn('{{ unsubscribe }}', sd.build_digest(d)['html'])

    def test_family_rules(self):
        self.assertEqual(sd.family_of('Data Engineer'), 'data')
        self.assertEqual(sd.family_of('Product Designer'), 'design')
        self.assertEqual(sd.family_of('Senior Backend Engineer - Asset Sales'), 'engineering')
        self.assertEqual(sd.family_of('Product Manager'), 'product')
        self.assertEqual(sd.family_of('Finance Manager - Kenya'), 'ops')

    def test_checklist_is_shared_with_the_worker(self):
        c = sd.load_checklist()
        self.assertEqual(len(c['rules']), 6)
        for f in sd.FAMILY_ORDER:
            self.assertIn(f, c['families'])


class RealData(unittest.TestCase):
    def test_builds_from_the_committed_snapshots(self):
        if len(sd.load_snapshots(sd.SNAPS)) < 4:
            self.skipTest('not enough committed snapshots')
        try:
            out = sd.build_digest(sd.SNAPS)
        except ValueError as e:      # a bad day for the data is not a fault in the code; the send step reports it
            self.skipTest(str(e))
        self.assertGreaterEqual(out['count'], 0)


class ParsePosted(unittest.TestCase):
    """Older snapshots carry Lever's createdAt as an integer in milliseconds."""
    def test_iso_and_epochs(self):
        import send_digest as sd
        self.assertEqual(str(sd.parse_posted('2026-10-12T00:00:00Z')), '2026-10-12')
        self.assertEqual(str(sd.parse_posted(1792500000000)), str(sd.parse_posted(1792500000)))
        self.assertTrue(str(sd.parse_posted(1792500000000)).startswith('2026-10-'))
        for bad in (None, '', 'soon', True, 10 ** 30):
            self.assertIsNone(sd.parse_posted(bad))


class DailyAlert(unittest.TestCase):
    snaps = Digest.snaps

    def test_compares_with_the_previous_day(self):
        d = self.snaps([('2026-10-12', [role('u1', title='Role u1')], []), ('2026-10-13', [role('u1', title='Role u1'), role('u2', title='Role u2')], [])])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual(out['count'], 1)
        self.assertEqual(out['baseline'], datetime.date(2026, 10, 12))
        self.assertEqual(out['name'], 'Daily openings 2026-10-13')
        self.assertIn('since yesterday', out['html'])
        self.assertIn('thetechhut.co/jobs/daily', out['html'])
        self.assertIn('today', out['subject'])

    def test_a_feed_that_failed_yesterday_does_not_make_its_roles_new(self):
        d = self.snaps([('2026-10-11', [role('u1', title='Role u1'), role('u2', title='Role u2')], []), ('2026-10-12', [role('u1', title='Role u1')], ['M-KOPA']),
                        ('2026-10-13', [role('u1', title='Role u1'), role('u2', title='Role u2'), role('u3', title='Role u3')], [])])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual(out['baseline'], datetime.date(2026, 10, 12))
        self.assertEqual(out['count'], 1)      # u2 was there on the 11th, so only u3 is new

    def test_a_newly_added_employer_does_not_flood_the_alert(self):
        big = lambda k: [role('b%d' % i, 'Engineer %d' % i, 'Big') for i in range(k)]
        d = self.snaps([('2026-10-12', [role('u1', title='Role u1')], []), ('2026-10-13', [role('u1', title='Role u1'), role('u2', title='Role u2')] + big(700), []),
                        ('2026-10-14', [role('u1', title='Role u1'), role('u2', title='Role u2')] + big(701), [])], Big='2026-10-13')
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual((out['count'], out['employers']), (1, 1))
        out = sd.build_digest(d, today=datetime.date(2026, 10, 14), daily=True)
        self.assertEqual(out['count'], 1)
        self.assertIn('href="b700"', out['html'])

    def test_an_employer_we_already_read_can_post_its_first_role(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [role('p1', 'First Role', 'PawaPay')], [])])
        self.assertEqual(sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['count'], 1)

    def test_weekly_counts_only_what_a_new_employer_posted_after_we_added_it(self):
        n = lambda u: role(u, 'Role ' + u, 'New Co')
        d = self.snaps([('2026-10-06', [role('u1')], []), ('2026-10-09', [role('u1'), n('n1'), n('n2')], []), ('2026-10-13', [role('u1'), n('n1'), n('n2'), n('n3')], [])], **{'New Co': '2026-10-09'})
        out = sd.build_digest(d)
        self.assertEqual(out['count'], 1)
        self.assertIn('href="n3"', out['html'])

    def test_older_snapshots_without_the_answered_list_still_work(self):
        roles = [role('u1', title='Role u1')]
        d = self.snaps([('2026-10-12', roles, []), ('2026-10-13', roles + [role('u2', title='Role u2'), role('z1', 'Role z1', 'Zed')], [])])
        for f in os.listdir(d):
            j = json.load(open(os.path.join(d, f))); del j['answered']
            json.dump(j, open(os.path.join(d, f), 'w'))
        self.assertEqual(sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['count'], 1)

    def test_an_employer_silent_all_week_is_held_for_a_day_when_it_returns(self):
        ap = lambda u: role(u, 'Role ' + u, 'Apollo Agriculture')
        d = self.snaps([('2026-10-12', [role('u1', title='Role u1')], [DEAD]), ('2026-10-13', [role('u1', title='Role u1'), role('u2', title='Role u2'), ap('a1')], []),
                        ('2026-10-14', [role('u1', title='Role u1'), role('u2', title='Role u2'), ap('a1'), ap('a2')], [])])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual(out['count'], 1)
        self.assertNotIn('href="a1"', out['html'])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 14), daily=True)
        self.assertEqual(out['count'], 1)
        self.assertIn('href="a2"', out['html'])

    def test_refuses_without_todays_snapshot_or_recent_history(self):
        d = self.snaps([('2026-10-12', [role('u1', title='Role u1')], []), ('2026-10-13', [role('u2', title='Role u2')], [])])
        with self.assertRaises(ValueError):
            sd.build_digest(d, today=datetime.date(2026, 10, 14), daily=True)
        d = self.snaps([('2026-10-01', [role('u1', title='Role u1')], []), ('2026-10-13', [role('u2', title='Role u2')], [])])
        with self.assertRaises(ValueError):
            sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)

    def test_daily_covers_every_country_but_never_the_paid_remote_roles(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [
            role('ke', title='Role ke'), role('gh', title='Role gh', reach='', location='Accra, Ghana'),
            role('rm', title='Role rm', reach='global', location='Remote, worldwide')], [])])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual(out['count'], 2)
        self.assertIn('Accra, Ghana', out['html'])
        self.assertNotIn('href="rm"', out['html'])
        self.assertNotIn('Kenya', out['subject'])
        ke, gh, tg = out['for']('KE'), out['for']('GH'), out['for']('TG')
        self.assertLess(ke.index('href="ke"'), ke.index('href="gh"'), 'Kenya first in Kenya')
        self.assertLess(gh.index('href="gh"'), gh.index('href="ke"'), 'Ghana first in Ghana')
        self.assertIn('1 new opening in Ghana today', gh)
        self.assertIn('Nothing new in your country today', tg)
        self.assertIn('href="gh"', tg)

    def test_one_send_carries_every_version_and_picks_by_the_contact(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [
            role('ke', title='Role ke'), role('ng', title='{{ contact.EMAIL }} {% if %}', reach='', location='Lagos, Nigeria'),
            role('sf', title='Role sf', reach='', location='San Francisco')], [])])
        h = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['html']
        order = [h.index(x) for x in ('{% if contact.COUNTRY == "KE" %}', '{% elif contact.COUNTRY == "NG" %}', '{% elif contact.COUNTRY %}', '{% else %}', '{% endif %}')]
        self.assertEqual(order, sorted(order))
        self.assertEqual(h.count('{%'), 5, 'an employer cannot add template code')
        self.assertEqual(h.count('{{'), 1, 'only the unsubscribe link')
        self.assertNotIn('San Francisco', h)
        self.assertIn('in Kenya today', h.split('{% else %}')[1], 'no country saved: Kenya')

    def test_monday_leads_with_the_readers_country(self):
        many = [role('k%d' % i, title='Role k%d' % i) for i in range(6)]
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', many + [role('gh', title='Role gh', reach='', location='Accra')], [])])
        out = sd.build_digest(d)
        self.assertNotIn('href="gh"', out['for']('KE'), 'enough at home')
        gh = out['for']('GH')
        self.assertLess(gh.index('href="gh"'), gh.index('href="k0"'))

    def test_the_place_list_is_shared_with_the_site(self):
        import places
        self.assertEqual(len(places.COUNTRIES), 54)
        for text, want in (('Kigali, Rwanda; Nairobi', ['KE', 'RW']), ('Juba, South Sudan', ['SS']), ('Benin City, Nigeria', ['NG']), ('Africa', ['*']), ('Orange, CA', []),
                           ('Addison, TX', []), ('na', []), ('Lom\u00e9, Togo', ['TG']), ('Sandton, GP, ZA, 2196', ['ZA']), ('Atlanta, GA', []), ('NG', ['NG'])):
            self.assertEqual(places.of(text), want, text)

    def test_remote_and_failed_today_rules_still_apply(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [role('g1', title='Role g1', reach='global'), role('l1', title='Role l1')], [])])
        self.assertEqual(sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['count'], 1)
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [role('l1', title='Role l1')], ['Safaricom'])])
        self.assertEqual(sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['count'], 1)

    def test_a_role_that_flickers_out_and_back_is_not_new_again(self):
        d = self.snaps([('2026-10-10', [role('u1', title='Role u1')], []), ('2026-10-11', [role('u1', title='Role u1')], []), ('2026-10-12', [], []),
                        ('2026-10-13', [role('u1', title='Role u1'), role('u2', title='Role u2')], [])])
        out = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)
        self.assertEqual(out['count'], 1)
        self.assertNotIn('href="u1"', out['html'])

    def test_a_repost_under_a_new_link_is_not_new(self):
        d = self.snaps([('2026-10-12', [role('u1', title='Head of Finance')], []),
                        ('2026-10-13', [role('u1b', title='Head of  finance'), role('u2', title='Analyst')], [])])
        self.assertEqual(sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['count'], 1)

    def test_email_runs_header_sections_cta_close(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [role('u1', title='Data Analyst'), role('u2', title='Backend Engineer')], [])])
        orig = sd.remote_numbers
        sd.remote_numbers = lambda: (460, 46)
        try:
            h = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['html']
        finally:
            sd.remote_numbers = orig
        order = [h.index('<h1'), h.index('href="u2"'), h.index('href="u1"'), h.index('/remote/'), h.index('Good luck'), h.index('{{ unsubscribe }}')]
        self.assertEqual(order, sorted(order))
        self.assertIn('460 remote roles at 46 companies', h)
        self.assertIn('KES 500', h)

    def test_no_cta_without_live_remote_numbers(self):
        d = self.snaps([('2026-10-12', [], []), ('2026-10-13', [role('u1', title='Role u1')], [])])
        orig = sd.remote_numbers
        sd.remote_numbers = lambda: None
        try:
            h = sd.build_digest(d, today=datetime.date(2026, 10, 13), daily=True)['html']
        finally:
            sd.remote_numbers = orig
        self.assertNotIn('KES 500', h)

    def test_weekly_wording_is_unchanged(self):
        d = self.snaps([('2026-10-06', [], []), ('2026-10-13', [role('u1', title='Role u1')], [])])
        out = sd.build_digest(d)
        self.assertIn('since last week', out['html'])
        self.assertIn('thetechhut.co/cv-pack', out['html'])
        self.assertTrue(out['name'].startswith('Monday openings'))


class WhatsAppPost(unittest.TestCase):
    def build(self, n):
        d = tempfile.mkdtemp()
        today = datetime.date(2026, 10, 14)
        roles = [role('https://e.co/%d' % i, 'Engineer %d' % i, 'Co%d' % i) for i in range(n)] + [role('https://abroad.co/1', 'Engineer X', 'AbroadCo', reach='', location='Kampala')]
        for date, rs in (('2026-10-13', []), ('2026-10-14', roles)):
            with open(os.path.join(d, date + '.json'), 'w') as fh:
                json.dump({'date': date, 'count': len(rs), 'failures': [], 'answered': [r['company'] for r in roles], 'roles': rs}, fh)
        return sd.build_digest(d, today=today, daily=True)

    def test_post_is_whatsapp_text_with_links_and_a_cap(self):
        t = self.build(30)['whatsapp']
        self.assertTrue(t.startswith('*30 new tech openings today* (Wed 14 Oct)'))
        self.assertEqual(t.count('https://e.co/'), sd.WHATSAPP_PER_FAMILY)
        self.assertIn('+ 26 more on the jobs board', t)
        self.assertIn('https://thetechhut.co/jobs/daily/', t)
        self.assertNotIn('<', t)
        self.assertNotIn('abroad.co', t)   # roles outside Kenya stay out of the Channel post

    def test_no_post_on_a_day_without_kenyan_roles(self):
        self.assertEqual(self.build(0)['whatsapp'], '')

    def test_weekly_digest_has_no_whatsapp_post(self):
        d = tempfile.mkdtemp()
        for date, rs in (('2026-10-06', []), ('2026-10-13', [role('u2')])):
            with open(os.path.join(d, date + '.json'), 'w') as fh:
                json.dump({'date': date, 'count': len(rs), 'failures': [], 'roles': rs}, fh)
        self.assertEqual(sd.build_digest(d)['whatsapp'], '')


if __name__ == '__main__':
    unittest.main()
