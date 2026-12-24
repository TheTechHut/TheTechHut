#!/usr/bin/env python3
"""Put the logo, THE TECH HUT and its tagline in the header of every page, and point every page at the
current version of the shared CSS and JS (browsers keep those files for a day or more, so a page
without the version tag can load with the old look).

Safe to run again at any time: python3 scripts/brand_header.py [--check]
--check changes nothing and exits 1 if a page is out of date. After editing one of the files in
VERSIONS, raise its number and run this once."""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERSIONS = {'css/thh.css': 5, 'css/blog.css': 6, 'css/home-v2.css': 9, 'css/pages-v2.css': 7,
            'js/motion.js': 11, 'js/home-v2.js': 4, 'js/sell.js': 1, 'js/water.js': 1,
            'css/arcade.css': 6, 'js/arcade.js': 6, 'js/arcade-launch.js': 1, 'js/arcade-scenes.js': 1}
OLD = '<a class="wordmark" href="/">The Tech Hut<span class="dot">.</span></a>'
BRAND = '<a class="wordmark" href="/"><span>THE TECH HUT<small>A home for tech people.</small></span></a>'
CODE = ['scripts/build_daily.py', 'scripts/build_reading.py', 'scripts/build_hackathon_pages.js',
        'scripts/build_job_pages.js', 'scripts/hackathons_ended.js']


def update(s):
    # the header only: the footer keeps its own wordmark
    for start in ('class="masthead-main', 'class="wrap masthead-main', '<div class="pbar'):
        for m in list(re.finditer(re.escape(start), s))[::-1]:
            i = s.find(OLD, m.end(), m.end() + 700)
            if i >= 0: s = s[:i] + BRAND + s[i + len(OLD):]
    s = re.sub(r'(<a class="sub"\s+href="[^"]*">)\s*Weekly email\s*(</a>)', r'\1Newsletter\2', s)      # the blog's section bar
    for f, v in VERSIONS.items():
        s = re.sub(r'(/assets/%s)(?:\?v=\w+)?(?=["\'])' % re.escape(f), r'\1?v=%d' % v, s)
    return s


def main():
    check = '--check' in sys.argv
    files = [f for f in subprocess.check_output(['git', '-C', ROOT, 'ls-files', '*.html'], text=True).split('\n')
             if f and not re.search(r'(^|/)test\w*\.html$|_test(_\d)?\.html$', f)] + CODE
    n = 0
    for f in files:
        p = os.path.join(ROOT, f)
        if not os.path.exists(p): continue
        with open(p, encoding='utf-8', newline='') as h: a = h.read()
        b = update(a)
        if a == b: continue
        n += 1
        if check: print('out of date: ' + f)
        else:
            with open(p, 'w', encoding='utf-8', newline='') as h: h.write(b)
    print('%d file(s) %s' % (n, 'out of date' if check else 'updated'))
    return 1 if check and n else 0


if __name__ == '__main__':
    sys.exit(main())
