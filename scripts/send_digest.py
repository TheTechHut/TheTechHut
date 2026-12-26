#!/usr/bin/env python3
"""
The Monday openings digest, and the daily job alert (--daily).

Reads the daily snapshots in data/snapshots/, finds the roles in Africa that
appeared on the employer feeds in the last week, and sends them to the Brevo
list as one campaign. Each reader sees their own country's roles first: the email
carries a version per country and Brevo shows the one that fits the contact's
COUNTRY (a two-letter code the Worker saves at sign-up; without one, Kenya). Runs from .github/workflows/weekly-digest.yml.

What counts as "new": a role in Africa (scripts/places.py, the same list the
jobs board uses) whose apply URL was not in the snapshot from about a week
earlier, and whose posting date is not stale. Nothing is sent when there is
nothing new, and a week is never sent twice (the campaign name carries the
ISO week and is checked first).

The REMOTE list (roles that employ you from Nairobi on foreign payroll) is the
paid product and is deliberately never included here.

Environment (GitHub secrets):
  BREVO_API_KEY        v3 API key
  BREVO_LIST_ID        numeric list id (same one the Worker adds people to)
  BREVO_SENDER_EMAIL   a sender verified in Brevo
  BREVO_SENDER_NAME    optional, default "The Tech Hut"

Daily mode (--daily) sends the same kind of email every morning to the
daily jobs list (thetechhut.co/jobs/daily): roles that are new since the most
recent earlier snapshot, at most 3 days back. An employer whose feed did not
answer is left out that day; the others still go out. A newly added employer's
existing roles are not news: only what it posts after we first read it. It uses
BREVO_LIST_ID_JOBS instead of BREVO_LIST_ID, sends nothing on a day with no
new roles, and never sends the same date twice. Runs from
.github/workflows/daily-jobs.yml.

Usage:
  python3 scripts/send_digest.py --daily [--dry-run | --test EMAIL]
  python3 scripts/send_digest.py --dry-run             write digest-preview.html, send nothing
  python3 scripts/send_digest.py --test you@x.com      send ONE copy to that address only, as Brevo will show it to that contact
  python3 scripts/send_digest.py --dry-run --country NG   the preview as someone in Nigeria sees it
  python3 scripts/send_digest.py                       create and send the campaign
  python3 scripts/send_digest.py --force               send even if the week looks empty/duplicate

Standard library only, so a cron job never breaks on pip.
"""
import argparse
import datetime
import html
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import places

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SNAPS = os.path.join(ROOT, 'data', 'snapshots')
CHECKLIST_JS = os.path.join(ROOT, 'worker', 'src', 'checklist.js')
SITE = 'https://thetechhut.co'
BREVO = 'https://api.brevo.com/v3'

MIN_GAP_DAYS = 3          # a baseline closer than this makes "new" meaningless
BASELINE_TARGET_DAYS = 7
STALE_AFTER_DAYS = 30     # a role posted months ago that just re-entered a feed is not news
PER_FAMILY = 6
OVERALL_CAP = 30
DAILY_PER_FAMILY = 5      # kept short: the rest of the day's roles are one link away on the jobs board
DAILY_OVERALL_CAP = 20
ELSEWHERE_CAP = 8         # roles in other African countries, under the reader's own
WEEKLY_FEW = 5            # Mondays: other countries only when the reader's own has fewer than this

FAMILY_ORDER = ['engineering', 'data', 'product', 'design', 'ops']
# First match wins, so "Product Designer" is design and "Data Engineer" is data.
FAMILY_RULES = [
    ('design', r'\b(designer|design|ux|ui|graphic|illustrator)\b'),
    ('data', r'\b(data|analyst|analytics|machine learning|ml|scientist|bi)\b'),
    ('product', r'\b(product manager|product owner|product)\b'),
    ('engineering', r'\b(engineer|engineering|developer|software|backend|frontend|front-end|back-end|full[- ]?stack|devops|sre|qa|android|ios|mobile|platform|architect|cloud|security)\b'),
]


def load_checklist():
    """worker/src/checklist.js is the single source: valid JSON after `=`."""
    with open(CHECKLIST_JS, encoding='utf-8') as fh:
        src = fh.read()
    start = src.index('{', src.index('CHECKLIST'))
    end = src.rindex('}')
    return json.loads(src[start:end + 1])


def family_of(title):
    t = (title or '').lower()
    for fam, pat in FAMILY_RULES:
        if re.search(pat, t):
            return fam
    return 'ops'


def load_snapshots(snaps_dir):
    out = {}
    if not os.path.isdir(snaps_dir):
        return out
    for f in os.listdir(snaps_dir):
        m = re.fullmatch(r'(\d{4}-\d{2}-\d{2})\.json', f)
        if m:
            out[datetime.date.fromisoformat(m.group(1))] = os.path.join(snaps_dir, f)
    return out


def parse_posted(s):
    """ISO date/time, or a unix epoch in seconds or milliseconds (Lever sends
    milliseconds) -> date, or None."""
    if s is None or s == '' or isinstance(s, bool):
        return None
    if isinstance(s, (int, float)):
        try:
            secs = s / 1000.0 if s > 1e11 else s
            return datetime.datetime.fromtimestamp(secs, datetime.timezone.utc).date()
        except (OverflowError, OSError, ValueError):
            return None
    try:
        return datetime.datetime.fromisoformat(str(s).replace('Z', '+00:00')).date()
    except ValueError:
        return None


DAILY_MAX_GAP_DAYS = 3    # daily: compare with the previous day, never older than this
DAILY_MEMORY_DAYS = 7     # daily: a role seen on any day this past week is not new again
MAX_FAILED_FEEDS = 10     # more than this on one day is our problem, not an employer's: trust nothing from it


def _job_key(r):
    norm = lambda x: re.sub(r'\W+', ' ', (x or '').lower()).strip()
    return 'k:' + norm(r.get('company')) + '|' + norm(r.get('title')) + '|' + norm(r.get('location'))


def _load(path):
    with open(path, encoding='utf-8') as fh:
        return json.load(fh)


def failed_companies(snap):
    """The employers whose feed did not answer that day. Failures read
    'Name (platform/slug): reason'; the name is what matters here."""
    return {re.sub(r' \([\w-]+/[^()]*\): .*$', '', str(f), flags=re.S).strip() for f in snap.get('failures') or []}


NOT_FEEDS = ('himalayas', 'jobicy', 'remoteok', 'careers-page')


def answered_companies(snap):
    """The employers we read that day, including those with nothing open. Older
    snapshots do not say, so there it is the employers that had a role."""
    if 'answered' in snap:
        return set(snap['answered'])
    return {r.get('company') for r in snap.get('roles', []) if r.get('platform') not in NOT_FEEDS}


def find_new_roles(snaps_dir, today=None, daily=False):
    """-> (latest_date, baseline_date, [role, ...]) or raises ValueError with a plain reason."""
    snaps = load_snapshots(snaps_dir)
    if not snaps:
        raise ValueError('no snapshots found in ' + snaps_dir)
    latest = max(d for d in snaps if today is None or d <= today)
    if daily:
        if today is not None and latest != today:
            raise ValueError('no snapshot for %s yet (latest is %s)' % (today, latest))
        candidates = sorted((d for d in snaps if 1 <= (latest - d).days <= DAILY_MAX_GAP_DAYS
                             and len(failed_companies(_load(snaps[d]))) <= MAX_FAILED_FEEDS), reverse=True)
        if not candidates:
            raise ValueError('no usable snapshot in the %d days before %s' % (DAILY_MAX_GAP_DAYS, latest))
        baseline = candidates[0]
    else:
        candidates = [d for d in snaps if (latest - d).days >= MIN_GAP_DAYS]
        if not candidates:
            raise ValueError('not enough history: need a snapshot at least %d days older than %s' % (MIN_GAP_DAYS, latest))
        baseline = min(candidates, key=lambda d: abs((latest - d).days - BASELINE_TARGET_DAYS))

    now, before = _load(snaps[latest]), _load(snaps[baseline])
    if len(failed_companies(now)) > MAX_FAILED_FEEDS:
        raise ValueError('%d employer feeds did not answer on %s; refusing to guess what is new' % (len(failed_companies(now)), latest))
    # An employer we did not read on the baseline day, because its feed was down
    # or it was added since, would have every role look new. Until a day shows
    # what it already had, hold its roles. One that failed today has no roles.
    unknown = answered_companies(now) - answered_companies(before)
    extra_seen = set()
    if daily:
        # Some feeds drop a role for a day and bring it back; without this it
        # would be emailed as new each time it reappears.
        for d in snaps:
            if d != baseline and 1 <= (latest - d).days <= DAILY_MEMORY_DAYS:
                past = _load(snaps[d])
                extra_seen.update(r.get('url') for r in past.get('roles', []))
                extra_seen.update(_job_key(r) for r in past.get('roles', []))
                unknown -= answered_companies(past)
    # Weekly: what it had on the first day we read it is old, the rest is new.
    for d in sorted(x for x in snaps if baseline < x < latest) if unknown else ():
        past = _load(snaps[d])
        first = unknown & answered_companies(past)
        extra_seen.update(r.get('url') for r in past.get('roles', []) if r.get('company') in first)
        unknown -= first
    seen = {r.get('url') for r in before.get('roles', [])} | extra_seen
    if daily:
        # The same opening re-posted under a new link is not news either.
        seen |= {_job_key(r) for r in before.get('roles', [])}
    out, urls = [], set()
    for r in now.get('roles', []):
        # Himalayas rows link to Himalayas, not the employer, and the digest promises
        # employer links; they are also not feeds whose failure should matter here.
        if r.get('platform') in NOT_FEEDS[:3]:
            continue
        # Careers-page rows are skipped for now: a site that failed on the baseline
        # day would make every one of its roles look new. Revisit once a few
        # sources have a clean run history.
        if r.get('platform') == 'careers-page':
            continue
        # Roles in Africa only: a job in an office in San Francisco is no use to a reader
        # in Lagos. Those open to remote hires anywhere (reach 'global') are the paid list.
        if r.get('reach') == 'global':
            continue
        r['cc'] = places.of(r.get('location')) or (['KE'] if r.get('reach') == 'local' else [])
        if not r['cc']:
            continue
        if r.get('company') in unknown:
            continue
        if not r.get('url') or r['url'] in seen or r['url'] in urls:
            continue
        if daily and _job_key(r) in seen:
            continue
        posted = parse_posted(r.get('posted'))
        if posted and (latest - posted).days > STALE_AFTER_DAYS:
            continue
        urls.add(r['url'])
        out.append(r)
    out.sort(key=lambda r: (FAMILY_ORDER.index(family_of(r.get('title'))), r.get('reach') != 'local',
                            (r.get('company') or '').lower(), (r.get('title') or '').lower()))
    return latest, baseline, out


def esc(s):
    # Braces too: Brevo reads {{ }} and {% %} in the email, and an employer's title must never be read as code.
    return html.escape(str(s or ''), quote=True).replace('{', '&#123;').replace('}', '&#125;')


INK, MINT, GREEN, TEXT, MUTED, DIM, RULE, PAPER2 = '#073B4C', '#06D6A0', '#046B52', '#2D3B45', '#4A5568', '#5B6B7B', '#CFE0E6', '#F7FAFC'
SERIF = "Newsreader,Georgia,'Times New Roman',serif"
SANS = "'Source Sans 3','Segoe UI',Helvetica,Arial,sans-serif"
MONO = "'IBM Plex Mono',Menlo,Consolas,monospace"
REMOTE_SUMMARY = os.path.join(ROOT, 'data', 'remote-summary.json')


def remote_numbers():
    """Live counts for the Remote-From-Kenya List call to action, or None."""
    try:
        with open(REMOTE_SUMMARY, encoding='utf-8') as fh:
            d = json.load(fh)
        if int(d.get('role_count') or 0) > 0 and int(d.get('company_count') or 0) > 0:
            return int(d['role_count']), int(d['company_count'])
    except (OSError, ValueError, TypeError):
        pass
    return None


def _label(text, color=GREEN):
    return ('<p style="margin:0 0 8px;font-family:%s;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:%s">%s</p>'
            % (MONO, color, text))


def remote_cta(remote, daily):
    """The Remote-From-Kenya List, for readers in Kenya."""
    if not remote:
        return ''
    roles, cos = remote
    return (
        '<tr><td style="padding:8px 28px 8px" class="px">'
        '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:%s;border-radius:4px">'
        '<tr><td style="padding:22px 24px 24px">'
        '%s'
        '<p style="margin:0 0 10px;font-family:%s;font-size:24px;line-height:1.2;font-weight:700;color:#ffffff">'
        'Work from Nairobi, <em style="color:%s;font-weight:500">paid from abroad.</em></p>'
        '<p style="margin:0 0 18px;font-family:%s;font-size:16px;line-height:1.55;color:#CFE0E6">'
        '<b style="color:#ffffff">%s remote roles at %d companies</b> that hire from Kenya, in the Remote-From-Kenya List.</p>'
        '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:%s;border-radius:3px">'
        '<a href="%s/remote/?utm_source=email&amp;utm_medium=%s" style="display:inline-block;padding:13px 22px;font-family:%s;font-size:16px;font-weight:700;color:%s;text-decoration:none">'
        'Get the list for KES 500 &rarr;</a></td></tr></table>'
        '</td></tr></table></td></tr>'
    ) % (INK, _label('From The Tech Hut', MINT), SERIF, MINT, SANS, '{:,}'.format(roles), cos, MINT, SITE,
         'daily-alert' if daily else 'weekly-digest', SANS, INK)


def version(*, kicker, headline, intro, sections, cta=''):
    """What one country's readers see: heading, roles, the link to the board, and any offer."""
    return (
        '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0">'
        '<tr><td style="padding:30px 28px 22px;border-bottom:3px double %(ink)s" class="px">'
        '%(kicker)s'
        '<h1 class="h1" style="margin:0 0 12px;font-family:%(serif)s;font-size:36px;line-height:1.1;font-weight:700;color:%(ink)s">%(headline)s</h1>'
        '<p style="margin:0;font-family:%(sans)s;font-size:17px;line-height:1.55;color:%(muted)s">%(intro)s</p>'
        '</td></tr>'
        '%(sections)s'
        '<tr><td style="padding:14px 28px 22px" class="px">'
        '<a href="%(site)s/jobs/" style="font-family:%(sans)s;font-size:15px;font-weight:700;color:%(green)s">See every open role on the jobs board &rarr;</a>'
        '</td></tr>'
        '%(cta)s'
        '</table>'
    ) % {'kicker': _label(kicker), 'headline': esc(headline), 'intro': intro, 'sections': sections, 'cta': cta,    # kicker and intro are our own words, already HTML
         'site': SITE, 'ink': INK, 'green': GREEN, 'muted': MUTED, 'serif': SERIF, 'sans': SANS}


def choose(versions, other, default):
    """All versions as one piece of Brevo template: the contact's country's, `other` for a country
    with nothing new, and `default` for a contact whose country we do not know."""
    out = ''
    for i, code in enumerate(sorted(versions)):
        out += '{%% %s contact.COUNTRY == "%s" %%}%s' % ('elif' if i else 'if', code, versions[code])
    return out + '{%% %s contact.COUNTRY %%}%s{%% else %%}%s{%% endif %%}' % ('elif' if versions else 'if', other, default)


def render_email(*, title, body, why, change, preheader, luck='Good luck this week.'):
    """One self-contained, table-based HTML email around `body`.
    Inline styles throughout, so it holds up in Gmail, Outlook and phone mail apps."""
    return (
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">'
        '<title>%(title)s</title>'
        '<style>@media (max-width:620px){.px{padding-left:18px!important;padding-right:18px!important}.h1{font-size:30px!important}}</style>'
        '</head><body style="margin:0;padding:0;background:%(paper2)s">'
        '<div style="display:none;max-height:0;overflow:hidden;opacity:0">%(preheader)s</div>'
        '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:%(paper2)s"><tr><td align="center" style="padding:24px 10px">'
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%%;max-width:600px;background:#ffffff;border:1px solid %(rule)s">'

        # 1. header
        '<tr><td style="background:%(ink)s;padding:14px 28px" class="px">'
        '<span style="font-family:%(serif)s;font-size:22px;font-weight:700;color:#ffffff">The Tech Hut<span style="color:%(mint)s">.</span></span>'
        '</td></tr>'

        # 2. the reader's version, all inside one cell so the template tags sit in valid HTML
        '<tr><td>%(body)s</td></tr>'

        # 3. close
        '<tr><td style="padding:22px 28px 14px" class="px">'
        '<p style="margin:0;font-family:%(sans)s;font-size:15px;line-height:1.55;color:%(text)s">'
        '%(luck)s &mdash; <span style="font-family:%(serif)s;color:%(ink)s">The Tech Hut</span></p>'
        '</td></tr>'
        '<tr><td style="padding:16px 28px 20px;border-top:1px solid %(rule)s" class="px">'
        '<p style="margin:0;font-family:%(sans)s;font-size:12px;line-height:1.6;color:%(dim)s">'
        'You asked for this on %(why)s. Wrong country? <a href="%(change)s" style="color:%(dim)s">Fill in the form again with the right one</a>. '
        '<a href="{{ unsubscribe }}" style="color:%(dim)s">Unsubscribe</a> &middot; '
        '<a href="mailto:info@thetechhut.co" style="color:%(dim)s">info@thetechhut.co</a></p>'
        '</td></tr>'
        '</table></td></tr></table></body></html>'
    ) % {
        'title': esc(title), 'preheader': esc(preheader), 'body': body, 'why': esc(why), 'change': change, 'luck': esc(luck),
        'ink': INK, 'mint': MINT, 'text': TEXT, 'dim': DIM, 'rule': RULE, 'paper2': PAPER2, 'serif': SERIF, 'sans': SANS,
    }


WHATSAPP_PER_FAMILY = 4   # a channel post is read on a phone: short, with the rest one link away
WHATSAPP_OVERALL_CAP = 12


def whatsapp_post(roles, latest, checklist):
    """The day's new roles as one WhatsApp Channel post. WhatsApp has no way to post to a
    Channel from software, so this is text for a person to paste into the Channel.
    Kenya-based roles only; an empty post means nothing to share today. *bold* is WhatsApp's own markup; links on their own line get a preview."""
    roles = [r for r in roles if r.get('reach') == 'local']   # the Channel is for Kenyans: Kenya-based roles only
    if not roles:
        return ''
    n = len(roles)
    out = ['*%d new tech opening%s today* (%s)' % (n, '' if n == 1 else 's', latest.strftime('%a %-d %b')), '']
    shown = 0
    for f in FAMILY_ORDER:
        rows = [r for r in roles if family_of(r.get('title')) == f]
        rows = rows[:WHATSAPP_PER_FAMILY]
        if not rows or shown >= WHATSAPP_OVERALL_CAP:
            continue
        out.append('*%s*' % checklist['families'][f]['label'])
        for r in rows:
            if shown >= WHATSAPP_OVERALL_CAP:
                break
            shown += 1
            loc = r.get('location') or 'Location not listed'
            out.append('%s - %s, %s' % ((r.get('title') or '').strip(), (r.get('company') or '').strip(), loc))
            out.append(r['url'])
        out.append('')
    if n > shown:
        out.append('+ %d more on the jobs board' % (n - shown))
    out.append('All roles: %s/jobs/' % SITE)
    out.append('One email a day with new roles: %s/jobs/daily/' % SITE)
    return '\n'.join(out)


def build_digest(snaps_dir, today=None, checklist=None, daily=False):
    checklist = checklist or load_checklist()
    latest, baseline, roles = find_new_roles(snaps_dir, today, daily)
    n = len(roles)
    employers = len({r.get('company') for r in roles})
    iso = latest.isocalendar()
    week_label = '%d-W%02d' % (iso[0], iso[1])
    s_ = '' if n == 1 else 's'
    es = '' if employers == 1 else 's'
    if daily:
        kicker = 'Daily openings &middot; %s' % latest.strftime('%A %-d %B')
        since = 'since yesterday' if (latest - baseline).days == 1 else 'since %s' % baseline.strftime('%A')
        why, span, luck = 'thetechhut.co/jobs/daily', 'today', 'Good luck today.'
    else:
        kicker = 'Monday openings &middot; week of %s' % latest.strftime('%-d %B')
        since, why, span, luck = 'since last week', 'thetechhut.co/cv-pack', 'this week', 'Good luck this week.'
    subject = '%d new opening%s across Africa %s' % (n, s_, span)

    def rows_html(rows):
        return ''.join(
            '<tr><td style="padding:9px 0;border-bottom:1px solid %s">'
            '<a href="%s" style="font-family:%s;font-size:16px;line-height:1.3;font-weight:700;color:%s;text-decoration:none">%s</a>'
            '<p style="margin:2px 0 0;font-family:%s;font-size:14px;line-height:1.4;color:%s">'
            '<b style="color:%s">%s</b> &middot; %s</p>'
            '</td></tr>'
            % (RULE, esc(r['url']), SANS, INK, esc((r.get('title') or '').strip()), SANS, MUTED, TEXT,
               esc(r.get('company')), esc(r.get('location') or 'Location not listed')) for r in rows)

    def section(label, count, rows, more=''):
        return (
            '<tr><td style="padding:20px 28px 4px" class="px">'
            '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0"><tr>'
            '<td style="border-top:2px solid %s;padding-top:10px">'
            '<span style="font-family:%s;font-size:20px;font-weight:700;color:%s">%s</span>'
            '<span style="font-family:%s;font-size:13px;color:%s;margin-left:8px">%d new</span>'
            '</td></tr></table>'
            '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0">%s</table>%s'
            '</td></tr>' % (INK, SERIF, INK, esc(label), MONO, GREEN, count, rows_html(rows), more))

    def more_line(k, what):
        return ('<p style="margin:12px 0 0;font-family:%s;font-size:14px;color:%s">+ %d more %s on '
                '<a href="%s/jobs/" style="color:%s;font-weight:700">the jobs board</a></p>'
                % (SANS, MUTED, k, what, SITE, GREEN)) if k > 0 else ''

    def for_country(code):
        """One country's version. code None: a country with nothing new, which we cannot name here."""
        own = [r for r in roles if code and code in r['cc']]
        rest = sorted((r for r in roles if r not in own), key=lambda r: '*' not in r['cc'])      # open across Africa first
        sections, shown = [], 0
        for f in FAMILY_ORDER:
            rows = [r for r in own if family_of(r.get('title')) == f]
            take = rows[:min(DAILY_PER_FAMILY if daily else PER_FAMILY, (DAILY_OVERALL_CAP if daily else OVERALL_CAP) - shown)]
            if not take:
                continue
            shown += len(take)
            label = checklist['families'][f]['label']
            left = len(rows) - len(take)
            sections.append(section(label, len(rows), take, more_line(left, '%s role%s' % (esc(label).lower(), '' if left == 1 else 's'))))
        if rest and (daily or len(own) < WEEKLY_FEW):
            k = len(rest) - min(len(rest), ELSEWHERE_CAP)
            sections.append(section('Elsewhere in Africa' if own else 'New across Africa', len(rest), rest[:ELSEWHERE_CAP], more_line(k, 'elsewhere')))
        where = places.name(code) if code else 'your country'
        if own:
            cos = len({r.get('company') for r in own})
            headline = '%d new opening%s in %s %s' % (len(own), '' if len(own) == 1 else 's', where, span)
            intro = 'From %d employer%s, %s. Each link opens the employer\'s own application page.' % (cos, '' if cos == 1 else 's', since)
        else:
            headline = '%d new opening%s across Africa %s' % (len(rest), '' if len(rest) == 1 else 's', span)
            intro = 'Nothing new in %s %s. These opened in other African countries, %s. Each link opens the employer\'s own application page.' % (esc(where), span, since)
        return version(kicker=kicker, headline=headline, intro=intro, sections=''.join(sections),
                       cta=remote_cta(remote_numbers(), daily) if code == 'KE' else '')

    here = sorted({c for r in roles for c in r['cc'] if c != '*'} | {'KE'})
    versions = {c: for_country(c) for c in here}
    other = for_country(None)

    def wrap(body):
        return render_email(title=subject, body=body, why=why, change=SITE + ('/jobs/daily/#signup' if daily else '/cv-pack/#list'), luck=luck,
                            preheader='%d new role%s from %d employer%s, %s. Your country first.' % (n, s_, employers, es, since))

    return {
        'subject': subject, 'html': wrap(choose(versions, other, versions['KE'])), 'count': n, 'employers': employers,
        'for': lambda code: wrap(versions.get(code, other)), 'countries': here,
        'week': week_label, 'name': ('Daily openings ' + latest.isoformat()) if daily else ('Monday openings ' + week_label),
        'latest': latest, 'baseline': baseline, 'failed': sorted(failed_companies(_load(load_snapshots(snaps_dir)[latest]))),
        'whatsapp': whatsapp_post(roles, latest, checklist) if daily else '',
    }


def brevo(path, key, method='GET', payload=None):
    req = urllib.request.Request(
        BREVO + path, method=method,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={'api-key': key, 'Content-Type': 'application/json', 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read().decode() or '{}'
            return r.status, json.loads(raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode() or '{}'
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {'message': raw[:300]}


def send_whatsapp_post(d, key, sender):
    """Email the Channel post to WHATSAPP_POST_EMAIL so it can be pasted into the Channel from a
    phone. Runs only after the campaign went out, so a day is never posted twice; a failure here
    is reported but does not fail the alert, which has already been sent."""
    to = os.environ.get('WHATSAPP_POST_EMAIL', '').strip()
    if not (to and d.get('whatsapp')):
        return
    print('\n--- WhatsApp Channel post ---\n%s\n--- end ---' % d['whatsapp'])
    status, body = brevo('/smtp/email', key, 'POST', {
        'sender': sender, 'to': [{'email': to}],
        'subject': 'WhatsApp post for today: %d new role%s' % (d['count'], '' if d['count'] == 1 else 's'),
        'textContent': d['whatsapp'],
        'htmlContent': '<pre style="white-space:pre-wrap;font:15px/1.5 sans-serif">%s</pre>' % esc(d['whatsapp']),
        'tags': ['whatsapp-post']})
    print('digest: WhatsApp post', 'emailed to ' + to if status < 300 else 'NOT emailed: %s %s' % (status, body), file=sys.stderr if status >= 300 else sys.stdout)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--test', metavar='EMAIL')
    ap.add_argument('--country', default='KE', help='with --dry-run: whose version to preview, a code such as NG')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--daily', action='store_true', help='daily job alert to BREVO_LIST_ID_JOBS')
    ap.add_argument('--out', default=os.path.join(tempfile.gettempdir(), 'digest-preview.html'))
    a = ap.parse_args(argv)

    try:
        today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date() if a.daily else None
        d = build_digest(SNAPS, today=today, daily=a.daily)
    except ValueError as e:
        print('::warning::Digest: nothing sent -', e)      # '::warning::' puts it on the run's summary page
        return 0
    for name in d['failed']:
        print('::warning::%s: its job feed did not answer, so its roles are not in this email. If this repeats, the feed has moved.' % name)
    print('digest: %d new roles from %d employers (%s vs %s)' % (d['count'], d['employers'], d['latest'], d['baseline']))

    if a.dry_run:
        with open(a.out, 'w', encoding='utf-8') as fh:
            fh.write(d['for'](a.country.upper()).replace('{{ unsubscribe }}', '#'))
        print('digest: preview written to', a.out)
        if d['whatsapp']:
            print('\n--- WhatsApp Channel post ---\n%s\n--- end ---' % d['whatsapp'])
        return 0
    if d['count'] == 0 and not a.force:
        print('digest: no new roles, nothing sent')
        return 0

    key = os.environ.get('BREVO_API_KEY', '')
    sender = {'name': os.environ.get('BREVO_SENDER_NAME') or 'The Tech Hut', 'email': os.environ.get('BREVO_SENDER_EMAIL', '')}
    list_env = 'BREVO_LIST_ID_JOBS' if a.daily else 'BREVO_LIST_ID'
    list_id = os.environ.get(list_env, '')
    if not (key and sender['email'] and list_id.isdigit()):
        print('digest: BREVO_API_KEY, %s and BREVO_SENDER_EMAIL must all be set' % list_env, file=sys.stderr)
        return 1

    # The email asks Brevo for contact.COUNTRY, so the attribute has to exist; making it twice is an error we can ignore.
    brevo('/contacts/attributes/normal/COUNTRY', key, 'POST', {'type': 'text'})

    if a.test:
        status, body = brevo('/smtp/email', key, 'POST', {
            'sender': sender, 'to': [{'email': a.test}], 'subject': '[TEST] ' + d['subject'],
            'htmlContent': d['html'].replace('{{ unsubscribe }}', '#'), 'tags': ['digest-test']})
        print('digest: test email', 'sent to ' + a.test if status < 300 else 'FAILED %s %s' % (status, body))
        return 0 if status < 300 else 1

    status, body = brevo('/emailCampaigns?type=classic&limit=100&sort=desc', key)
    if status >= 300:
        print('digest: could not list campaigns: %s %s' % (status, body), file=sys.stderr)
        return 1
    if any(c.get('name') == d['name'] for c in body.get('campaigns', [])) and not a.force:
        print('digest: "%s" already exists, not sending twice' % d['name'])
        return 0

    status, body = brevo('/emailCampaigns', key, 'POST', {
        'name': d['name'], 'subject': d['subject'], 'sender': sender, 'type': 'classic',
        'htmlContent': d['html'], 'recipients': {'listIds': [int(list_id)]}})
    if status >= 300 or 'id' not in body:
        print('digest: could not create the campaign: %s %s' % (status, body), file=sys.stderr)
        return 1
    status, body2 = brevo('/emailCampaigns/%d/sendNow' % body['id'], key, 'POST')
    if status >= 300:
        print('digest: campaign %d created but sendNow failed: %s %s' % (body['id'], status, body2), file=sys.stderr)
        return 1
    print('digest: campaign %d sent' % body['id'])
    send_whatsapp_post(d, key, sender)
    return 0


if __name__ == '__main__':
    sys.exit(main())
