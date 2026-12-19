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


if __name__ == '__main__':
    unittest.main()
