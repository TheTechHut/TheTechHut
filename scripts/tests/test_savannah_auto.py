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
for _s in SRCS.values(): _s.update(region='kenya', country='KE')
LEAD_DEK = ('Shops in Uganda and Tanzania can take M-PESA from Kenyan customers, and Safaricom counts 1,250 merchants so far. ' * 4 +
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


class SlowModels(unittest.TestCase):
    def test_answer_in_pieces_and_whole(self):
        sse = b': ping\n\ndata: {"choices":[{"delta":{"content":"{\\"a\\""}}]}\n\ndata: {"choices":[{"delta":{"content":": 1}"}}]}\n\ndata: {"choices":[],"usage":{}}\n\ndata: [DONE]\n'
        self.assertEqual(sa.answer_text(sse), '{"a": 1}')
        self.assertEqual(sa.answer_text(b'{"choices":[{"message":{"content":"hi"}}]}'), 'hi')
        with self.assertRaises(RuntimeError): sa.answer_text(b'data: {"error":{"message":"overloaded"}}\n')

    def test_a_real_server_that_writes_slowly(self):
        import http.server, threading, time
        class H(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(200); self.end_headers()
                for w in ('one ', 'two ', 'three'):
                    self.wfile.write(('data: %s\n\n' % json.dumps({'choices': [{'delta': {'content': w}}]})).encode()); self.wfile.flush(); time.sleep(0.3)
            def log_message(self, *a): pass
        srv = http.server.HTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        url = 'http://127.0.0.1:%d/' % srv.server_port
        try:                                   # longer in all than the silence allowed, and still read to the end
            self.assertEqual(sa.answer_text(sa.fetch(url, timeout=0.6, data=b'{}', limit=5)), 'one two three')
            with self.assertRaises(TimeoutError): sa.fetch(url, timeout=0.6, data=b'{}', limit=0.1)
        finally:
            srv.shutdown(); srv.server_close()

    def test_unknown_thinking_setting_is_dropped(self):
        import io, urllib.error
        seen = []
        def fake(url, **k):
            seen.append(json.loads(k['data']))
            if len(seen) == 1: raise urllib.error.HTTPError(url, 400, 'Bad', {}, io.BytesIO(b'{"error":{"message":"Invalid reasoning_effort"}}'))
            return b'{"choices":[{"message":{"content":"ok"}}]}'
        saved = sa.fetch; sa.fetch = fake
        try:
            self.assertEqual(sa.chat('k', 'gemini:gemini-9-flash', [], waits=(0,)), 'ok')
        finally:
            sa.fetch = saved
        self.assertEqual((seen[0]['reasoning_effort'], 'reasoning_effort' in seen[1], seen[0]['stream']), ('low', False, True))

    def test_second_round_only_when_nothing_worked(self):
        saved, slept = sa.time.sleep, []
        sa.time.sleep = slept.append
        try:
            self.assertEqual(list(sa.rounds(list('abcdef'), lambda: None)), list('abcdefabcd'))
            self.assertEqual(slept, [240])
            self.assertEqual(list(sa.rounds(list('abc'), lambda: 'an edition')), list('abc'))
        finally:
            sa.time.sleep = saved

    def test_a_run_after_midnight_is_still_yesterdays_edition(self):
        at = lambda *x: sa.edition_date(datetime.datetime(*x, tzinfo=sa.EAT)).isoformat()
        self.assertEqual(at(2026, 12, 26, 0, 20), '2026-12-25')
        self.assertEqual(at(2026, 12, 26, 22, 21), '2026-12-26')
        self.assertEqual(at(2026, 12, 26, 16, 41), '2026-12-26')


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
        self.assertEqual(m[:3], ['gemini:gemini-3.0-flash-preview', 'gemini:gemini-2.5-flash', 'gemini:gemini-2.5-flash-lite'])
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


def post(outlet, title, hours=5, text='', url=''):
    src = next(x for x in sa.SOURCES if x['name'] == outlet)
    now = datetime.datetime(2026, 12, 18, 14, 0, tzinfo=datetime.timezone.utc)
    p = dict(outlet=outlet, src=src, title=title, text=(title + '. ' + text).strip(), url=url or 'https://x.test/' + re.sub(r'\W+', '-', title.lower()),
             date=now - datetime.timedelta(hours=hours))
    p['region'], p['country'] = sa.ns.where(p['title'], p['text'], src)
    p['score'] = sa.score(p, {})
    return p


class Places(unittest.TestCase):
    def test_every_outlet_line_is_usable(self):
        names = [x['name'] for x in sa.SOURCES]
        self.assertEqual(len(names), len(set(names)))
        for x in sa.SOURCES:
            self.assertIn(x['region'], sa.REGIONS)
            self.assertTrue(x['base'].startswith('https://') and not x['base'].endswith('/'))
            self.assertTrue(not x['home'] or x['home'] in sa.ns.places.COUNTRIES)

    def test_all_54_countries_are_recognised_by_name(self):
        for code, c in sa.ns.places.COUNTRIES.items():
            self.assertIn(code, sa.ns.countries('%s launches a digital ID' % c[1]), c[1])
        self.assertEqual(sa.ns.countries('Nigerian startups raise money'), ['NG'])
        self.assertEqual(sa.ns.countries('A Niger Delta fibre cut'), ['NG'])
        self.assertEqual(sa.ns.countries('Meta pays Ivorian creators'), ['CI'])
        self.assertEqual(sa.ns.countries('Apple opens a shop in Berlin'), [])

    def test_region_follows_the_story_not_the_outlet(self):
        at = lambda o, t, x='': (post(o, t, text=x)['region'], post(o, t, text=x)['country'])
        self.assertEqual(at('Technext', 'Police in Nairobi hold a founder'), ('kenya', 'KE'))
        self.assertEqual(at('Tech-ish', 'OpenAI releases a new model', 'The model is out today.'), ('global', ''))
        self.assertEqual(at('Techweez', 'Uganda bans imported SIM cards'), ('africa', 'UG'))
        self.assertEqual(at('Ecofin Agency', 'Rwanda to ease carrier switching'), ('africa', 'RW'))
        self.assertEqual(at('ITWeb Africa', 'Africans turn to stablecoins'), ('africa', ''))
        self.assertEqual(at('TechCrunch', 'Crypto hacks rise', 'One victim was in South Africa.'), ('global', ''))
        self.assertEqual(at('TechCabal', 'Safaricom Ethiopia passes 12 million users'), ('africa', 'ET'))

    def test_general_outlets_keep_only_tech(self):
        self.assertFalse(sa.ns.is_tech('Mayor invitations face new rules', 'The council said the mayor must reply.'))
        self.assertTrue(sa.ns.is_tech('Rwanda opens a drone hub', ''))

    def test_french_and_portuguese_figures(self):
        self.assertEqual(sa.ns.english_numbers('3,77 milliards de FCFA et 24 000 clients'), '3.77 billion de FCFA et 24000 clients')
        self.assertEqual(sa.ns.english_numbers('1.234.567 utilizadores, 2 mil milhões'), '1234567 utilizadores, 2 billion')

    def test_utm_tags_are_removed(self):
        self.assertEqual(sa.clean_url('https://thd.tn/a/?utm_source=rss&utm_medium=rss'), 'https://thd.tn/a/')
        self.assertEqual(sa.clean_url('https://x.test/a?id=5&utm_source=rss'), 'https://x.test/a?id=5')


class Picking(unittest.TestCase):
    def test_one_country_cannot_fill_the_section_and_outlets_are_grouped(self):
        titles = ['Nigeria opens a cloud region', 'Nigerian telecom fees go up again', 'Lagos startups get new tax rules', 'Abuja court rules on crypto app']
        posts = [post('TechCabal', t) for t in titles] + [post('Ecofin Agency', 'Togo starts a drone programme'),
                 post('BleepingComputer', 'Coinbase confirms Christmas exploit after withdrawals'), post('The Record', 'Coinbase confirms exploit after crypto withdrawals')]
        keep = sa.pick(posts, {})
        self.assertEqual(sum(p['country'] == 'NG' for p in keep), sa.PER_COUNTRY)
        self.assertTrue(any(p['country'] == 'TG' for p in keep))
        g = [p for p in keep if p['region'] == 'global']
        self.assertEqual((len(g), g[0]['outlets']), (1, 2))
        self.assertEqual([p['region'] for p in keep], sorted((p['region'] for p in keep), key=sa.REGIONS.index))

    def test_one_event_in_two_languages_is_one_story(self):
        fr = post('THD', 'Maroc Telecom acquiert 75 % de Dataprotect, cybersécurité', hours=2)
        en = post('Ecofin Agency', 'Maroc Telecom to Buy Dataprotect in African Cybersecurity Push', hours=9)
        keep = sa.pick([fr, en, post('Ecofin Agency', 'Morocco opens an AI school')], {})
        self.assertEqual(len(keep), 2)
        g = next(k for k in keep if k['outlets'] == 2)
        self.assertEqual((g['outlet'], g['also'][0]['outlet']), ('Ecofin Agency', 'THD'))

    def test_a_country_not_covered_lately_comes_first(self):
        a, b = post('Ecofin Agency', 'Ghana digital ID plan'), post('Ecofin Agency', 'Burundi digital ID plan')
        a['score'], b['score'] = sa.score(a, {'GH': 1}), sa.score(b, {'GH': 1})
        self.assertGreater(b['score'], a['score'])

    def test_ids_and_article_options(self):
        long = 'The regulator said the plan covers every operator in the country. ' * 25
        c = post('Ecofin Agency', 'Togo starts a drone programme', text=long); c['also'] = [post('We Are Tech Africa', 'Togo drone programme starts', text=long)]
        c['outlets'] = 2
        k = post('Techweez', 'Kenya opens a data centre', text=long); k['also'] = [post('Tech-ish', 'Kenya data centre opens', text=long)]; k['outlets'] = 2
        srcs = sa.number_sources([k, c, post('TechCrunch', 'A new chip')])
        self.assertEqual(sorted(srcs), ['A1', 'A1a', 'G1', 'K1', 'K1a'])
        self.assertEqual(srcs['A1a']['country'], 'TG')
        self.assertEqual(sa.feature_options([k, c]), ['A1'])          # never the Kenyan one
        text = sa.prompt(DATE, 99, [k, c], ['Old headline'])
        self.assertIn('### A1 | Togo | Ecofin Agency', text)
        self.assertIn('"source": "one id from: A1"', text)


def wide():
    """An edition with all three sections, and its sources."""
    srcs = {k: dict(v) for k, v in SRCS.items()}
    srcs = {{'S1': 'A1', 'S1a': 'A1a', 'S2': 'K1', 'S3': 'K2'}[k]: v for k, v in srcs.items()}
    srcs['A1'].update(region='africa', country='UG'); srcs['A1a'].update(region='africa', country='UG')
    more = {'A2': ('RW', 'Rwanda to ease carrier switching', 'Rwanda will let customers keep their number when they change operator from March.'),
            'A3': ('TG', 'Togo starts a drone programme', 'Togo and Poland signed a $27.8 million deal to build drones in Lome.'),
            'A4': ('SN', 'Regulator fines Sonatel', 'The Senegalese regulator fined Sonatel CFA 3.77 billion over a data offer.')}
    for k, (c, t, x) in more.items(): srcs[k] = dict(outlet='Ecofin Agency', url='https://e.test/' + k, title=t, text=x, region='africa', country=c)
    srcs['G1'] = dict(outlet='TechCrunch', url='https://t.test/1', title='Chipmaker opens its design tools', text='The company said its chip design tools are now free for 50,000 students.', region='global', country='')
    srcs['G2'] = dict(outlet='The Record', url='https://t.test/2', title='Settlement after a cyberattack', text='MoneyGram will pay $5 million to settle claims over a 2024 cyberattack.', region='global', country='')
    ed = edition()
    ed['lead']['sources'] = ['A1', 'A1a']
    ed['stories'][0]['sources'], ed['stories'][1]['sources'] = ['K1'], ['K2']
    for x, i in zip(ed['numbers'], ('A1', 'K1', 'K2', 'K2')): x['source'] = i
    ed['stories'] += [
        {'topic': 'TELCOS', 'headline': 'Rwanda will let phone users keep their number', 'sources': ['A2'],
         'text': 'People in Rwanda can move to another mobile operator from March without losing their phone number, a change meant to make switching easier.'},
        {'topic': 'STARTUPS', 'headline': 'Togo and Poland agree a $27.8 million drone deal', 'sources': ['A3'],
         'text': 'Togo has signed a $27.8 million agreement with Poland that would bring drone manufacturing to Lome, the capital, according to Ecofin Agency.'},
        {'topic': 'POLICY', 'headline': 'Senegal fines Sonatel CFA 3.77 billion over a data offer', 'sources': ['A4'],
         'text': 'Senegal has fined its biggest operator, Sonatel, CFA 3.77 billion because of a data bundle that the telecoms regulator objected to this year.'},
        {'topic': 'AI', 'headline': 'Chip design tools become free for 50,000 students', 'sources': ['G1'],
         'text': 'A chipmaker has made its design software free for 50,000 students. Learners in Africa can use tools that were priced for companies until now.'},
        {'topic': 'SECURITY', 'headline': 'MoneyGram pays $5 million after a 2024 cyberattack', 'sources': ['G2'],
         'text': 'MoneyGram has agreed to a $5 million settlement over the 2024 cyberattack. Many families in Africa receive money through services like it.'}]
    return ed, srcs


class ThreeSections(unittest.TestCase):
    WANT = {'kenya': (2, 4), 'africa': (3, 5), 'global': (2, 3)}

    def test_full_edition_passes_and_renders_in_order(self):
        ed, srcs = wide()
        issues, warns = sa.check(ed, srcs, DATE, 99, set(), self.WANT)
        self.assertEqual((issues, [w for w in warns if 'Africa' in w]), ([], []))
        page = sa.render(ed, srcs, DATE, 99, None)
        self.assertEqual(re.findall(r'<h2 class="ed-region" id="([a-z-]+)">', page), ['kenya', 'around-africa', 'global-tech'])
        self.assertIn('<div class="thumb">TELCOS &middot; Rwanda</div>', page)
        self.assertIn('Featured · Fintech · Uganda', page)
        seo = json.loads(re.search(r'id="seo">(.*?)</script>', page, re.S).group(1))
        self.assertEqual(seo['countries'], ['KE', 'RW', 'SN', 'TG', 'UG'])
        self.assertIn('Rwanda will let phone users', sa.whatsapp(ed, DATE, srcs))
        self.assertIn('Chip design tools', sa.whatsapp(ed, DATE, srcs))

    def test_figure_from_a_second_outlet_gets_cited(self):
        ed, srcs = wide()
        srcs['A2a'] = dict(srcs['A2'], outlet='KT Press', text='MTN holds 65% of the market in Rwanda.')
        ed['stories'][2]['text'] += ' MTN holds 65% of the market.'
        self.assertTrue(sa.check(ed, srcs, DATE, 99, set(), self.WANT)[0])
        sa.cite_siblings(ed, srcs)
        self.assertEqual(ed['stories'][2]['sources'], ['A2', 'A2a'])
        self.assertEqual(sa.check(ed, srcs, DATE, 99, set(), self.WANT)[0], [])

    def test_missing_section_and_global_lead_are_caught(self):
        ed, srcs = wide()
        ed['stories'] = [s for s in ed['stories'] if s['sources'][0][0] != 'G']
        ed['lead']['sources'] = ['G1']
        joined = ' '.join(sa.check(ed, srcs, DATE, 99, set(), self.WANT)[0])
        self.assertIn('0 Global tech stories', joined)
        self.assertIn('not a G story', joined)

    def test_one_bad_story_is_left_out(self):
        ed, srcs = wide()
        ed['stories'].append({'topic': 'AI', 'headline': 'An extra story about satellites over the Sahel', 'sources': ['A2a'],
                              'text': 'This extra story carries the invented figure of 987654 satellites, which no outlet in the list has ever reported at all.'})
        srcs['A2a'] = dict(srcs['A2'])
        srcs['A5'] = dict(srcs['A2'], country='ML', title='Mali news', text='Mali will test satellites.')
        ed['stories'][-1]['sources'] = ['A5']
        out, issues, _, left = sa.prune(ed, srcs, DATE, 99, set(), self.WANT)
        self.assertEqual((issues, len(out['stories']), len(left)), ([], 7, 1))
        self.assertEqual(len(ed['stories']), 8)                        # the original is untouched

    def test_a_broken_lead_is_never_hidden(self):
        ed, srcs = wide()
        ed['lead']['dek'] = ed['lead']['dek'].replace('1,250', '9,999')
        self.assertTrue(sa.prune(ed, srcs, DATE, 99, set(), self.WANT)[1])

    def test_copied_sentence_is_caught_but_a_quote_is_not(self):
        src = 'The minister told reporters that every new phone sold in the country must support the national emergency alert system by June.'
        self.assertTrue(sa.lifted('Officials confirmed it. ' + src, src))
        self.assertEqual(sa.lifted('He said: "%s"' % src, src), '')

    def test_feature_brief(self):
        ed, srcs = wide()
        text = 'x ' * 1500
        cand = dict(srcs['A1'], sid='A1', outlets=2, score=9, text=text, also=[srcs['A1a']])
        ed['feature'] = {'source': 'A1', 'slug': 'mpesa-uganda-tanzania-merchants', 'title': 'M-PESA reaches shops in Uganda and Tanzania',
                         'target_keywords': ['a', 'b', 'c'], 'outline': ['What happened', 'The background', 'What it means']}
        f = sa.tidy_feature(ed, srcs, [cand])
        self.assertEqual((f['country'], len(f['sources'])), ('UG', 2))
        ed['feature']['source'] = 'K1'
        self.assertIsNone(sa.tidy_feature(ed, srcs, [cand]))
        ed['feature'] = None
        self.assertIsNone(sa.tidy_feature(ed, srcs, [cand]))

    def test_quiet_day_lowers_the_minimum(self):
        c = [dict(region='kenya')] * 5 + [dict(region='africa')] * 2
        self.assertEqual(sa.wanted(c)['global'][0], 0)
        self.assertLessEqual(sa.wanted(c)['africa'][0], 1)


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


if __name__ == '__main__':
    unittest.main()
