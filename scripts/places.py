"""Africa's 54 countries, for the job emails. The lists live in assets/js/places.js, which the
site and the Worker use too; this reads them from there, so all three always agree.

    of('Kigali, Rwanda; Nairobi') -> ['KE', 'RW']      of('Africa') -> ['*']      of('Berlin') -> []
"""
import json
import os
import re
import unicodedata

_SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'js', 'places.js')
with open(_SRC, encoding='utf-8') as fh:
    _js = fh.read()


def _list(name):
    return json.loads(re.search(r'var %s = (\[.*?\n  \]);' % name, _js, re.S).group(1))


COUNTRIES = {c[0]: c for c in _list('COUNTRIES')}
_WORDS = [(w[0].split(), re.compile(r'(^|[^a-z])(?:' + w[1] + r')(?![a-z])')) for w in _list('WORDS')]
_STATES = set(re.search(r"var STATES = '([^']+)'", _js).group(1).split())


def of(place):
    raw = str(place or '')
    if re.fullmatch(r'[A-Z]{2}', raw.strip()):
        return [raw.strip()] if raw.strip() in COUNTRIES and raw.strip() != 'NA' else []
    t = ''.join(ch for ch in unicodedata.normalize('NFD', raw) if not '\u0300' <= ch <= '\u036f').lower().replace('\u2019', "'").replace('\u2018', "'")
    out = []
    for codes, pat in _WORDS:
        t, n = pat.subn(r'\1#', t)
        out += [c for c in codes if c not in out] if n else []
    for c in re.findall(r',\s*([A-Z]{2})(?=\s*(?:[,;|]|$))', raw):
        if c in COUNTRIES and c not in _STATES and c != 'NA' and c not in out:
            out.append(c)
    return out


def name(code):
    """As it reads after "in" and "from": Kenya, the Comoros."""
    return COUNTRIES[code][2] or COUNTRIES[code][1]
