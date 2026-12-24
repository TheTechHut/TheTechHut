#!/usr/bin/env python3
"""Put one plain link to Aisha, our WhatsApp sales assistant, in the shared footer (<footer class="sitefoot">),
as the last item of the Employers column.

Safe to run again at any time: a footer that already has the link is left alone.

    python3 scripts/footer_aisha.py [--check]

--check changes nothing and exits 1 if a footer lacks the link or has it twice.
Covers every page, the layout the daily and reading-list builders use (blog/daily/_src/layout.html), the prompt page
shell (prompts/p/index.html) and the scheduled articles, one of which is the template for new ones."""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'https://aisha.thetechhut.co/whatsapp-chatbot-kenya'
LINK = '<li><a href="%s">WhatsApp chatbot for Kenyan businesses</a></li>' % URL
FOOTER = re.compile(r'<footer class="sitefoot".*?</footer>', re.S)
AFTER = re.compile(r'([ \t]*)<li>\s*<a\s+href="/recruiters/">Recruiters</a>\s*</li>(\r?\n)')
SKIP = re.compile(r'(^|/)(_to_delete|node_modules)/|_test(_\d+)?\.html$')


def add(page):
    """The page with the link in its shared footer. Unchanged if it has no such footer or already has the link."""
    def one(m):
        foot = m.group(0)
        if URL in foot:
            return foot
        return AFTER.sub(lambda r: r.group(0) + r.group(1) + LINK + r.group(2), foot, count=1)
    return FOOTER.sub(one, page)


def files(root=ROOT):
    out = subprocess.check_output(['git', '-C', root, 'ls-files', '-co', '--exclude-standard', '*.html'], text=True)
    return [f for f in out.split('\n') if f and not SKIP.search(f) and os.path.isfile(os.path.join(root, f))]


def main():
    check, total, changed, wrong = '--check' in sys.argv, 0, 0, []
    for f in files():
        path = os.path.join(ROOT, f)
        with open(path, encoding='utf-8', errors='surrogateescape', newline='') as h:
            old = h.read()
        if not FOOTER.search(old):
            continue
        total += 1
        new = old if check else add(old)
        if [x.count(LINK) for x in FOOTER.findall(new)] != [1]:
            wrong.append(f)
        if new != old:
            changed += 1
            with open(path, 'w', encoding='utf-8', errors='surrogateescape', newline='') as h:
                h.write(new)
    print('%d page(s) with the shared footer, %d changed, %d without exactly one link' % (total, changed, len(wrong)))
    for f in wrong:
        print('  ' + f)
    return 1 if wrong else 0


if __name__ == '__main__':
    sys.exit(main())
