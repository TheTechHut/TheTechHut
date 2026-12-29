"""robots.txt: search and the three chosen AI companies get in, private pages stay out for everyone."""
import os, re, urllib.robotparser

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEXT = open(os.path.join(ROOT, 'robots.txt')).read()
BOTS = urllib.robotparser.RobotFileParser()
# Python's reader stops at the first rule that fits; Google and RFC 9309 use the longest one, so
# the Disallow lines go first here to get the same answer.
BOTS.parse([l for g in re.split(r'\n(?=User-agent: \S+\n(?:Content|Allow|Disallow|User))', TEXT)
            for l in g.split('\n') if not l.startswith('Allow')])
PRIVATE = ['/guide.html', '/remote/list/', '/admin/', '/scripts/x.py', '/blog/daily/_src/a', '/invoice.html',
           '/gomycodecasestudy/']


def test_public_pages_are_open():
    for bot in ('Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-User', 'PerplexityBot',
                'Google-Extended', 'GPTBot', 'ClaudeBot'):
        for path in ('/', '/jobs/', '/cv-pack/', '/cv-checker/', '/remote/'):
            assert BOTS.can_fetch(bot, path), (bot, path)


def test_private_pages_are_closed_to_all():
    for bot in ('Googlebot', 'Google-Extended', 'GPTBot', 'ClaudeBot', 'CCBot'):
        for path in PRIVATE:
            assert not BOTS.can_fetch(bot, path), (bot, path)


def test_other_training_bots_stay_out():
    for bot in ('CCBot', 'Bytespider', 'Amazonbot', 'meta-externalagent', 'Applebot-Extended'):
        assert not BOTS.can_fetch(bot, '/'), bot


def test_both_private_lists_match():
    groups = [re.findall(r'^Disallow: (/\S+)', g, re.M) for g in TEXT.split('Allow: /\n')[1:]]
    assert groups[0] and groups[0] == groups[1]
