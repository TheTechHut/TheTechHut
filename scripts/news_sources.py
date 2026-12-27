"""Where the Daily Savannah reads its news, and which country each story is about.

Used by savannah_auto.py. Everything is read from public feeds: the WordPress posts API,
or the RSS feed named in `feed`. An outlet that is down or refuses is skipped and listed in
the run summary, so one dead feed never stops an edition.

Left out on purpose: outlets that block or charge automated readers (BBC, The Verge,
Ars Technica, The Guardian, The Register, IT News Africa).

To add an outlet, add one line to SOURCES:
  region   'kenya', 'africa' or 'global': where its stories usually belong
  home     two-letter country code, for an outlet that covers one country
  general  True for an outlet that covers all news: only its tech stories are kept
  lang     'fr' or 'pt' when it is not in English: numbers are rewritten the English way
Try it with:  python3 scripts/savannah_auto.py --research-only
"""
import re
import unicodedata

import places


def _s(name, base, region, feed='', home='', general=False, lang='en'):
    return dict(name=name, base=base, region=region, feed=feed, home=home, general=general, lang=lang)


SOURCES = [
    # Kenya
    _s('TechTrends', 'https://techtrendske.co.ke', 'kenya'),
    _s('Techweez', 'https://techweez.com', 'kenya'),
    _s('Tech-ish', 'https://tech-ish.com', 'kenya'),
    _s('Kenyan Wall Street', 'https://kenyanwallstreet.com', 'kenya'),
    _s('TechMoran', 'https://techmoran.com', 'kenya'),
    _s('Khusoko', 'https://khusoko.com', 'kenya'),
    _s('TechArena', 'https://www.techarena.co.ke', 'kenya'),
    _s('HapaKenya', 'https://hapakenya.com', 'kenya'),
    # All of Africa. The first two report daily on the countries few others cover.
    _s('Ecofin Agency', 'https://www.ecofinagency.com', 'africa', feed='https://www.ecofinagency.com/news-digital?format=feed'),
    _s('We Are Tech Africa', 'https://www.wearetech.africa', 'africa', feed='https://www.wearetech.africa/en/fils-uk/news/tech?format=feed'),
    _s('TechCabal', 'https://techcabal.com', 'africa'),
    _s('Techpoint Africa', 'https://techpoint.africa', 'africa'),
    _s('Disrupt Africa', 'https://disruptafrica.com', 'africa'),
    _s('Tech Africa News', 'https://techafricanews.com', 'africa'),
    _s('WeeTracker', 'https://weetracker.com', 'africa'),
    _s('ITWeb Africa', 'https://itweb.africa', 'africa', feed='https://itweb.africa/rss'),
    # One country each
    _s('Technext', 'https://technext24.com', 'africa', home='NG'),
    _s('Nairametrics', 'https://nairametrics.com', 'africa', feed='https://nairametrics.com/category/industries/tech-news/feed/', home='NG'),
    _s('TechCentral', 'https://techcentral.co.za', 'africa', home='ZA'),
    _s('Tech Labari', 'https://techlabari.com', 'africa', home='GH'),
    _s('Techzim', 'https://www.techzim.co.zw', 'africa', home='ZW'),
    _s('TechTrends Zambia', 'https://www.techtrends.co.zm', 'africa', home='ZM'),
    _s('PC Tech Magazine', 'https://pctechmag.com', 'africa', home='UG'),
    _s('KT Press', 'https://www.ktpress.rw', 'africa', home='RW', general=True),
    _s('Birr Metrics', 'https://birrmetrics.com', 'africa', home='ET', general=True),
    _s('Malawi24', 'https://malawi24.com', 'africa', home='MW', general=True),
    _s('Club of Mozambique', 'https://clubofmozambique.com', 'africa', home='MZ', general=True),
    _s('Menos Fios', 'https://www.menosfios.com', 'africa', home='AO', lang='pt'),
    _s('Socialnetlink', 'https://www.socialnetlink.org', 'africa', home='SN', lang='fr'),
    _s('Digital Business Africa', 'https://www.digitalbusiness.africa', 'africa', home='CM', lang='fr'),
    _s('THD', 'https://thd.tn', 'africa', home='TN', lang='fr'),
    _s('Hespress', 'https://en.hespress.com', 'africa', home='MA', general=True),
    _s('Libya Herald', 'https://libyaherald.com', 'africa', home='LY', general=True),
    _s('Daily News Egypt', 'https://www.dailynewsegypt.com', 'africa', home='EG', general=True),
    # The world
    _s('TechCrunch', 'https://techcrunch.com', 'global'),
    _s('Rest of World', 'https://restofworld.org', 'global', feed='https://restofworld.org/feed/latest/'),
    _s('BleepingComputer', 'https://www.bleepingcomputer.com', 'global'),
    _s('The Hacker News', 'https://thehackernews.com', 'global', feed='https://feeds.feedburner.com/TheHackersNews'),
    _s('The Record', 'https://therecord.media', 'global'),
    _s('SiliconANGLE', 'https://siliconangle.com', 'global'),
]

# Adjectives and big names the jobs board's place list does not need: "Nigerian", "ivoirien", "Sonatel".
DEMONYMS = {
    'DZ': r'algerian\w*|algerien\w*|algerie', 'AO': r'angolan\w*|angolano\w*|unitel', 'BJ': r'beninese|beninois\w*',
    'BW': r'botswanan?|batswana|bofinet', 'BF': r'burkinabe\w*|burkina', 'BI': r'burundian\w*|burundais\w*',
    'CV': r'cape verdean\w*|cabo verde|cap-vert', 'CM': r'cameroonian\w*|camerounais\w*|cameroun|camtel',
    'CF': r'central african republic|centrafricain\w*|centrafrique', 'TD': r'chadian\w*|tchadien\w*|tchad', 'KM': r'comorian\w*|comores',
    'CD': r'drc|dr congo|rdc|congolese|congolais\w*', 'CG': r'congo-brazzaville|republic of congo',
    'CI': r'ivorian\w*|ivoirien\w*|cote d.ivoire', 'DJ': r'djiboutian\w*', 'EG': r'egyptian\w*|egypte',
    'GQ': r'equatoguinean\w*|guinee equatoriale', 'ER': r'eritrean\w*', 'SZ': r'swazi|eswatini',
    'ET': r'ethiopian\w*|ethio telecom|safaricom ethiopia', 'GA': r'gabonese|gabonais\w*', 'GM': r'gambian\w*',
    'GH': r'ghanaian\w*|bank of ghana', 'GN': r'guinean\w*|guineen\w*', 'GW': r'bissau-guinean\w*',
    'LS': r'basotho|mosotho', 'LR': r'liberian\w*', 'LY': r'libyan\w*|libye', 'MG': r'malagasy|malgache\w*',
    'MW': r'malawian\w*|macra', 'ML': r'malian\w*|malien\w*', 'MR': r'mauritanian\w*|mauritanie\w*',
    'MU': r'mauritian\w*|ile maurice', 'MA': r'moroccan\w*|marocain\w*|maroc|anrt', 'MZ': r'mozambican\w*|mocambi\w*',
    'NA': r'namibian\w*', 'NE': r'nigerien\w*', 'NG': r'nigerian\w*|naira|cbn|nitda|nibss',
    'RW': r'rwandan\w*|rwandais\w*', 'ST': r'sao tome', 'SN': r'senegalese|senegalais\w*|sonatel|artp',
    'SC': r'seychellois', 'SL': r'sierra leonean\w*', 'SO': r'somali|somalian\w*', 'ZA': r'south african\w*|afrique du sud|icasa|popia|sarb',
    'SS': r'south sudanese', 'SD': r'sudanese', 'TZ': r'tanzanian\w*|tcra', 'TG': r'togolese|togolais\w*',
    'TN': r'tunisian\w*|tunisien\w*|tunisie', 'UG': r'ugandan\w*|ucc', 'ZM': r'zambian\w*|zicta', 'ZW': r'zimbabwean\w*|potraz|zimdollar|zig currency',
    'KE': r'kenyan\w*|safaricom|m-?pesa|kra|odpc|ecitizen',
}
_DEM = {c: re.compile(r'(?<![a-z])(?:%s)(?![a-z])' % p) for c, p in DEMONYMS.items()}
_CONT = re.compile(r'\bafri(?:ca|can|cans|que|cain\w*)\b', re.I)


def _plain(t):
    t = unicodedata.normalize('NFD', t or '')
    return ''.join(ch for ch in t if not '\u0300' <= ch <= '\u036f').lower().replace('\u2019', "'")


def countries(text):
    """African countries named in a text, most mentioned first: ['NG', 'GH']."""
    raw = re.sub(r'\bNiger Delta\b', 'Nigeria', text or '')
    low = _plain(raw)
    low = low.replace('safaricom ethiopia', 'ethio telecom')     # that company's news is Ethiopian news
    count = {}
    for part in re.split(r'(?<=[.!?;:])\s+|\n', raw):            # places.of() lists each country once: read it by sentence
        for c in places.of(part):
            count[c] = count.get(c, 0) + 1
    if 'SS' in count and 'SD' in count and not re.search(r'(?<!south )sudan', low): count.pop('SD')
    count.pop('*', None)
    for c, pat in _DEM.items():
        n = len(pat.findall(low))
        if c == 'SD': n = len(re.findall(r'(?<!south )sudanese', low))
        if n: count[c] = count.get(c, 0) + n
    count = {c: n for c, n in count.items() if c in places.COUNTRIES}
    return sorted(count, key=lambda c: -count[c])


def where(title, text, src):
    """(region, country code) of a story: ('africa', 'RW'), ('africa', '') for the whole continent, ('global', '')."""
    named = countries(title)
    if 'KE' in named and (len(named) == 1 or src['region'] == 'kenya'): return 'kenya', 'KE'
    if named: return 'africa', next(c for c in named if c != 'KE')
    top = countries(text[:1500])
    if src['region'] == 'global':                 # a passing mention of a country does not make it African news
        return ('africa', '') if _CONT.search(title) else ('global', '')
    if _CONT.search(title): return 'africa', ''
    if src['region'] == 'kenya':
        if 'KE' in top[:2] or 'KE' in countries(text): return 'kenya', 'KE'
        return ('africa', top[0]) if top else ('global', '')
    if src['home'] and (src['home'] in top or src['home'] in countries(text)): return 'africa', src['home']
    if top: return ('kenya', 'KE') if top[0] == 'KE' else ('africa', top[0])
    return ('africa', '') if _CONT.search(text[:1500]) else ('global', '')


def country_name(code):
    return places.COUNTRIES[code][1] if code in places.COUNTRIES else 'Africa'


TECH = re.compile(
    r"\b(tech\w*|digital\w*|numeri\w*|start-?ups?|fintech\w*|internet|broadband|fib(?:re|er)|telecom\w*|telco\w*|mobile money|mobile network|"
    r"5g|4g|sim cards?|spectrum|satellite|starlink|data cent(?:re|er)s?|data protection|cloud|cyber\w*|hack(?:ers?|ed|ing|athon)\w*|malware|"
    r"ransomware|artificial intelligence|ai|software|apps?|developers?|coding|e-?commerce|e-?government|e-?visa|digital id|blockchain|crypto\w*|"
    r"stablecoins?|online|platform|electric vehicles?|evs?|drones?|chips?|semiconductors?|robot\w*|smartphones?|social media|"
    r"payment (?:system|platform|service|switch)s?|instant payments?|ict|edtech|healthtech|agritech|innovation hub)\b", re.I)


def is_tech(title, text):
    """For outlets that cover everything: a tech word in the headline, or several in the opening."""
    return bool(TECH.search(title)) or len(TECH.findall(text[:1500])) >= 5


def english_numbers(t):
    """French and Portuguese figures written the English way, so the checker can compare them:
    '3,77 milliards de FCFA' -> '3.77 billion de FCFA', '24 000' -> '24000'."""
    t = re.sub(r'(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))', '', t)
    t = re.sub(r'(?<=\d)\.(?=\d{3}(?!\d))', '', t)
    t = re.sub(r'(\d),(\d{1,2})(?!\d)', r'\1.\2', t)
    t = re.sub(r'\bmil\s+milh(?:ões|oes)\b|\bmilliards?\b', 'billion', t, flags=re.I)
    return re.sub(r'\bmillions?\b|\bmilh(?:ões|oes|ão|ao)\b', 'million', t, flags=re.I)
