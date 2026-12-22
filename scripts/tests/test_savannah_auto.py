"""Tests for scripts/savannah_auto.py: python3 -m unittest scripts/tests/test_savannah_auto.py"""
import datetime, json, os, re, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import savannah_auto as sa

DATE = datetime.date(2026, 12, 18)
SRCS = {
    'S1': dict(outlet='TechTrends', url='https://techtrendske.co.ke/a', title='Safaricom launches cross-border M-PESA',
               text='Safaricom says 1,250 merchants in Uganda and Tanzania can now accept M-PESA. "We want trade to be easier for small businesses" said the CEO.'),
    'S1a': dict(outlet='Techweez', url='https://techweez.com/a', title='M-PESA goes cross-border',
                text='Safaricom has opened M-PESA payments to 1,250 merchants.'),
    'S2': dict(outlet='Tech-ish', url='https://tech-ish.com/b', title='Kenya Power and TESPOK clean up fibre',
               text='Kenya Power and TESPOK will remove 300 kilometres of loose fibre cables from poles in Nairobi.'),
    'S3': dict(outlet='TechCabal', url='https://techcabal.com/c', title='Kenyan startup raises $4 million',
               text='Nairobi-based Lipa Later raised $4 million in a seed round led by 2 funds.'),
}
LEAD_DEK = ('Safaricom says 1,250 merchants in Uganda and Tanzania can now accept M-PESA from Kenyan customers. ' * 4 +
            'Why it matters here: if you build payments for traders, cross-border flows are now a feature you can plan for.')


def edition():
    return {
        'lede': 'Safaricom opens M-PESA to 1,250 merchants across the border; Kenya Power and TESPOK clear loose fibre in Nairobi; and Lipa Later raises $4 million in a seed round.',
        'lead': {'topic': 'Fintech', 'headline': 'Safaricom opens M-PESA payments to merchants in Uganda and Tanzania',
                 'dek': LEAD_DEK, 'sources': ['S1', 'S1a']},
        'stories': [
            {'topic': 'INFRASTRUCTURE', 'headline': 'Kenya Power and TESPOK will clear loose fibre cables',
             'text': 'Kenya Power and TESPOK plan to remove 300 kilometres of loose fibre cables from electricity poles in Nairobi, a long-running safety complaint.', 'sources': ['S2']},
            {'topic': 'FUNDING', 'headline': 'Lipa Later raises $4 million in a seed round',
             'text': 'Nairobi-based Lipa Later raised $4 million in a seed round led by two funds, money it will use to grow its buy-now-pay-later service.', 'sources': ['S3']},
        ],
        'numbers': [{'value': '1,250', 'label': 'merchants', 'source': 'S1'}, {'value': '300 km', 'label': 'fibre to clear', 'source': 'S2'},
                    {'value': '$4m', 'label': 'Lipa Later seed', 'source': 'S3'}, {'value': '2', 'label': 'funds led', 'source': 'S3'}],
        'seo': {'seo_title': 'Safaricom Takes M-PESA Across Borders | The Daily Savannah',
                'slug': 'safaricom-cross-border-mpesa',
                'meta_description': 'Safaricom opens M-PESA to 1,250 merchants in Uganda and Tanzania; Kenya Power and TESPOK clear fibre; Lipa Later raises $4 million in a seed round.',
                'faqs': [{'q': 'Can I pay with M-PESA in Uganda?', 'a': 'Yes, at some shops. Safaricom says **1,250 merchants** in Uganda and Tanzania can now accept M-PESA from Kenyan customers. Check with the shop before you pay and keep your receipt in case the payment needs to be traced later on.'}] * 3,
                'summary': 'The Daily Savannah from The Tech Hut (thetechhut.co) reported on 18 December 2026 that Safaricom opened M-PESA to 1,250 merchants. It also covered fibre clean-up and a seed round.',
                'cta': '/jobs', 'breakout': []},
    }


class Checks(unittest.TestCase):
    def test_clean_edition_passes(self):
        issues, _ = sa.check(edition(), SRCS, DATE, 99, set())
        self.assertEqual(issues, [])

    def test_invented_number_is_caught(self):
        ed = edition()
        ed['stories'][0]['text'] = ed['stories'][0]['text'].replace('300', '450')
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        self.assertTrue(any('450' in i for i in issues), issues)

    def test_number_from_another_story_is_caught(self):
        ed = edition()
        ed['stories'][1]['text'] += ' It follows 1,250 other deals.'
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        self.assertTrue(any('1250' in i for i in issues), issues)

    def test_invented_quote_is_caught(self):
        ed = edition()
        ed['lead']['dek'] = ed['lead']['dek'].replace('Why it matters', '"We will connect all of East Africa by March" said the CEO. Why it matters')
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        self.assertTrue(any('quote' in i for i in issues), issues)

    def test_real_quote_passes(self):
        ed = edition()
        ed['lead']['dek'] = ed['lead']['dek'].replace('Why it matters', '"We want trade to be easier for small businesses," the CEO said. Why it matters')
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        self.assertEqual(issues, [])

    def test_seo_rules(self):
        ed = edition()
        ed['seo']['seo_title'] = 'A very long title that goes on and on about M-PESA | The Daily Savannah'
        ed['seo']['slug'] = 'Bad Slug'
        ed['seo']['cta'] = '/nowhere'
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        joined = ' '.join(issues)
        for word in ('seo_title', 'slug', 'cta'):
            self.assertIn(word, joined)

    def test_used_slug_and_unknown_source(self):
        ed = edition()
        ed['stories'][0]['sources'] = ['S9']
        issues, _ = sa.check(ed, SRCS, DATE, 99, {'safaricom-cross-border-mpesa'})
        self.assertTrue(any('already used' in i for i in issues))
        self.assertTrue(any('unknown source S9' in i for i in issues))

    def test_same_story_twice_is_caught(self):
        ed = edition()
        ed['stories'][0]['sources'] = ['S1a']
        issues, _ = sa.check(ed, SRCS, DATE, 99, set())
        self.assertTrue(any('repeats a source' in i for i in issues), issues)

    def test_missing_field(self):
        issues, _ = sa.check({'lede': 'x'}, SRCS, DATE, 99, set())
        self.assertTrue(issues)


class Render(unittest.TestCase):
    def test_render_matches_the_edition_format(self):
        img = {'id': 'photo-1234567890-abcdef', 'alt': 'A phone showing a payment'}
        page = sa.render(edition(), SRCS, DATE, 99, img)
        self.assertIn('<!-- date: Friday, 18 December 2026 -->', page)
        self.assertIn('<!-- number: Edition Nº 99 -->', page)
        self.assertIn('<span class="kicker">Featured · Fintech</span>', page)
        self.assertEqual(page.count('<article class="story">'), 2)
        self.assertIn('<p class="story-src">Sources: <a href="https://techtrendske.co.ke/a"', page)
        self.assertIn('<div class="pic"><img src="https://images.unsplash.com/photo-1234567890-abcdef?', page)
        seo = json.loads(re.search(r'id="seo">(.*?)</script>', page, re.S).group(1))
        self.assertEqual(seo['slug'], 'safaricom-cross-border-mpesa')
        # comments other than date/number must not reach the page body (build_daily.py strips them)
        body = re.sub(r'<!--.*?-->', '', page, flags=re.S)
        self.assertNotIn('<!--', body)

    def test_text_is_escaped(self):
        ed = edition()
        ed['stories'][0]['headline'] = 'Fibre <script>alert(1)</script> clean-up'
        page = sa.render(ed, SRCS, DATE, 99, None)
        self.assertNotIn('<script>alert', page)
        self.assertNotIn('class="pic"', page)

    def test_whatsapp_post(self):
        t = sa.whatsapp(edition(), DATE)
        self.assertTrue(t.startswith('📰 The Daily Savannah, 18 December 2026: Safaricom opens'))
        self.assertIn('https://thetechhut.co/blog/daily/2026-12-18-safaricom-cross-border-mpesa/', t)


class Parsing(unittest.TestCase):
    def test_parse_json_with_fences_and_thinking(self):
        s = '<think>hmm {not json}</think>\nHere you go:\n```json\n{"a": 1}\n```'
        self.assertEqual(sa.parse_json(s), {'a': 1})

    def test_text_of_keeps_paragraphs_only(self):
        t = sa.text_of('<nav><p>Menu item that is long enough to count</p></nav><p>Safaricom said on Tuesday that it will expand.</p><script>var x=1</script>')
        self.assertEqual(t, 'Safaricom said on Tuesday that it will expand.')

    def test_similar_titles(self):
        self.assertGreater(sa.similar('Safaricom launches cross-border M-PESA payments', 'Safaricom cross-border M-PESA payments launch'), 0.6)
        self.assertLess(sa.similar('Safaricom launches cross-border M-PESA', 'Kenya Power cleans fibre'), 0.3)



class Retries(unittest.TestCase):
    def test_busy_model_is_retried_then_succeeds(self):
        import io, urllib.error
        calls = []
        def fake(url, **k):
            calls.append(url)
            if len(calls) < 3:
                raise urllib.error.HTTPError(url, 429, 'Too Many Requests', {}, io.BytesIO(b'{"error":{"message":"rate limited"}}'))
            return json.dumps({'choices': [{'message': {'content': '{"ok": 1}'}}]}).encode()
        saved = sa.fetch; sa.fetch = fake
        try:
            self.assertEqual(sa.chat('k', 'm:free', [], waits=(0, 0)), '{"ok": 1}')
            self.assertEqual(len(calls), 3)
        finally:
            sa.fetch = saved

    def test_error_message_is_kept(self):
        import io, urllib.error
        def fake(url, **k):
            raise urllib.error.HTTPError(url, 401, 'Unauthorized', {}, io.BytesIO(b'{"error":{"message":"No auth credentials found"}}'))
        saved = sa.fetch; sa.fetch = fake
        try:
            with self.assertRaises(RuntimeError) as c:
                sa.chat('k', 'm', [], waits=(0,))
            self.assertIn('No auth credentials found', str(c.exception))
        finally:
            sa.fetch = saved


class Models(unittest.TestCase):
    LIST = {'data': [
        {'id': 'google/gemma-4-31b-it:free', 'context_length': 128000, 'created': 5},
        {'id': 'google/gemma-4-26b-a4b-it:free', 'context_length': 128000, 'created': 4},
        {'id': 'qwen/qwen3-235b-a22b:free', 'context_length': 128000, 'created': 3},
        {'id': 'scaledown/toolcall-fast:free', 'context_length': 128000, 'created': 9},
        {'id': 'recursive/flint-v1.1:free', 'context_length': 128000, 'created': 9},
        {'id': 'meta-llama/llama-3.3-70b-instruct:free', 'context_length': 128000, 'created': 2},
        {'id': 'openai/gpt-4o', 'context_length': 128000, 'created': 9}]}

    def run_pick(self, env):
        saved, old = sa.fetch, dict(os.environ)
        sa.fetch = lambda url, **k: json.dumps(self.LIST if 'openrouter' in url else
                                               {'data': [{'id': 'models/gemini-2.5-flash'}, {'id': 'models/gemini-3.0-flash-preview'},
                                                         {'id': 'models/gemini-2.5-flash-lite'}]}).encode()
        for k in ('GEMINI_API_KEY', 'GEMINI_MODEL', 'OPENROUTER_MODEL', 'OPENROUTER_FALLBACK_MODEL'): os.environ.pop(k, None)
        os.environ.update(env)
        try:
            return sa.pick_models('k', log=lambda *a: None)
        finally:
            sa.fetch = saved; os.environ.clear(); os.environ.update(old)

    def test_only_general_models_one_per_family_first(self):
        m = self.run_pick({})
        self.assertEqual(m[:3], ['qwen/qwen3-235b-a22b:free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-4-31b-it:free'])
        self.assertNotIn('scaledown/toolcall-fast:free', m)
        self.assertNotIn('recursive/flint-v1.1:free', m)
        self.assertNotIn('openai/gpt-4o', m)

    def test_two_gemini_models_and_a_fallback_list(self):
        m = self.run_pick({'GEMINI_API_KEY': 'g'})
        self.assertEqual(m[:2], ['gemini:gemini-3.0-flash-preview', 'gemini:gemini-2.5-flash'])
        saved, old = sa.fetch, dict(os.environ)
        def down(url, **k): raise OSError('The read operation timed out')
        sa.fetch = down; saved_sleep = sa.time.sleep; sa.time.sleep = lambda s: None
        for k in ('GEMINI_API_KEY', 'GEMINI_MODEL', 'OPENROUTER_MODEL', 'OPENROUTER_FALLBACK_MODEL'): os.environ.pop(k, None)
        try:
            self.assertEqual(sa.pick_models('k', log=lambda *a: None)[0], sa.KNOWN_FREE[0])
        finally:
            sa.fetch = saved; sa.time.sleep = saved_sleep; os.environ.clear(); os.environ.update(old)

    def test_gemini_first_when_key_set(self):
        self.assertEqual(self.run_pick({'GEMINI_API_KEY': 'g'})[0], 'gemini:gemini-3.0-flash-preview')
        self.assertEqual(self.run_pick({'GEMINI_API_KEY': 'g', 'GEMINI_MODEL': 'gemini-2.5-pro'})[0], 'gemini:gemini-2.5-pro')

    def test_gemini_call_goes_to_google(self):
        seen = {}
        def fake(url, **k):
            seen['url'], seen['auth'], seen['body'] = url, k['headers']['Authorization'], json.loads(k['data'])
            return json.dumps({'choices': [{'message': {'content': 'hi'}}]}).encode()
        saved = sa.fetch; sa.fetch = fake; os.environ['GEMINI_API_KEY'] = 'g'
        try:
            self.assertEqual(sa.chat('or', 'gemini:gemini-2.5-flash', []), 'hi')
        finally:
            sa.fetch = saved; os.environ.pop('GEMINI_API_KEY')
        self.assertTrue(seen['url'].startswith('https://generativelanguage.googleapis.com/'))
        self.assertEqual(seen['auth'], 'Bearer g')
        self.assertEqual(seen['body']['model'], 'gemini-2.5-flash')


class RoundedNumbers(unittest.TestCase):
    def test_rounded_source_number_passes_invented_fails(self):
        vals = sa.values('The CA logged 2,696,335,021 events and 44,949,518 brute force attacks.')
        self.assertTrue(sa.rounded_from('2.7', 'billion', vals))
        self.assertTrue(sa.rounded_from('44.9', 'million', vals))
        self.assertFalse(sa.rounded_from('29', 'million', vals))
        self.assertFalse(sa.rounded_from('3', 'billion', vals))


if __name__ == '__main__':
    unittest.main()


class Unsplash(unittest.TestCase):
    RESULT = {'results': [
        {'premium': True, 'urls': {'raw': 'https://images.unsplash.com/photo-111-aaa?ixid=x'}},
        {'urls': {'raw': 'https://images.unsplash.com/photo-222-bbb?ixid=abc', 'small': 'https://images.unsplash.com/photo-222-bbb?w=400'},
         'alt_description': 'a person paying with a phone', 'user': {'name': 'Jane Doe', 'links': {'html': 'https://unsplash.com/@jane'}},
         'links': {'html': 'https://unsplash.com/photos/x', 'download_location': 'https://api.unsplash.com/photos/x/download?ixid=abc'}},
        {'urls': {'raw': 'https://images.unsplash.com/photo-333-ccc?ixid=def'}, 'alt_description': None,
         'user': {'name': 'Sam', 'links': {'html': 'https://unsplash.com/@sam'}},
         'links': {'html': 'https://unsplash.com/photos/y', 'download_location': 'https://api.unsplash.com/photos/y/download'}},
    ]}

    def setUp(self):
        import tempfile
        self.tmp = tempfile.mkdtemp()
        self.saved = (sa.fetch, sa.ROOT, sa.EDS, sa.PHOTOS)
        sa.ROOT = self.tmp
        sa.EDS = os.path.join(self.tmp, 'blog', 'daily', '_src', 'editions')
        sa.PHOTOS = os.path.join(self.tmp, 'blog', 'daily', '_src', 'photos')
        os.makedirs(sa.EDS); os.makedirs(sa.PHOTOS)
        self.calls = []

        def fake(url, **k):
            self.calls.append((url, k.get('headers', {})))
            return json.dumps(self.RESULT).encode()
        sa.fetch = fake

    def tearDown(self):
        sa.fetch, sa.ROOT, sa.EDS, sa.PHOTOS = self.saved

    def test_options_skip_premium_and_used(self):
        open(os.path.join(sa.EDS, '2026-12-01.html'), 'w').write('photo-333-ccc')
        opts = sa.unsplash_options('mobile money', 'KEY')
        self.assertEqual([o['id'] for o in opts], ['photo-222-bbb'])
        self.assertEqual(opts[0]['alt'], 'A person paying with a phone; a stock image')
        self.assertIn('utm_source=the_tech_hut', opts[0]['profile'])
        self.assertEqual(self.calls[0][1]['Authorization'], 'Client-ID KEY')

    def test_pic_keeps_api_url_and_credit(self):
        opt = sa.unsplash_options('x', 'KEY')[0]
        h = sa.pic_html(opt)
        self.assertIn('src="https://images.unsplash.com/photo-222-bbb?ixid=abc&amp;q=80', h)
        self.assertIn('data-credit="Jane Doe"', h)
        self.assertIn('data-credit-url="https://unsplash.com/@jane?utm_source=the_tech_hut&amp;utm_medium=referral"', h)

    def test_set_photo_switches_and_reports_use(self):
        opts = sa.unsplash_options('x', 'KEY')
        json.dump({'query': 'x', 'options': opts, 'chosen': 1}, open(os.path.join(sa.PHOTOS, '2026-12-18.json'), 'w'))
        page = sa.render(edition(), SRCS, DATE, 99, opts[0])
        open(os.path.join(sa.EDS, '2026-12-18.html'), 'w').write(page)
        self.calls.clear()
        sa.set_photo(DATE, 2, 'KEY')
        out = open(os.path.join(sa.EDS, '2026-12-18.html')).read()
        self.assertIn('photo-333-ccc', out)
        self.assertNotIn('photo-222-bbb', out)
        self.assertEqual(out.count('<div class="pic">'), 1)
        self.assertEqual(self.calls[0][0], 'https://api.unsplash.com/photos/y/download')
        self.assertEqual(json.load(open(os.path.join(sa.PHOTOS, '2026-12-18.json')))['chosen'], 2)

    def test_options_file_does_not_mark_photos_used(self):
        json.dump({'options': [{'id': 'photo-333-ccc'}]}, open(os.path.join(sa.PHOTOS, 'x.json'), 'w'))
        self.assertNotIn('photo-333-ccc', sa.used_photo_ids())


class AfricaRule(unittest.TestCase):
    def test_queries_always_name_africa(self):
        self.assertEqual(sa.africanise('mobile money payment'), 'African mobile money payment')
        self.assertEqual(sa.africanise('Nairobi traffic'), 'Nairobi traffic')
        self.assertEqual(sa.africanise('kenyan market'), 'kenyan market')
        self.assertEqual(sa.africanise('  fintech   Kenya '), 'fintech Kenya')

    def test_pool_photos_are_listed_once(self):
        pool = json.load(open(os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'savannah-images.json')))
        ids = [p['id'] for p in pool]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(p['alt'].endswith('; a stock image') for p in pool))
