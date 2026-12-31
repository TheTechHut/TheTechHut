"""Every sale goes through our own checkout (assets/js/pay.js and the Worker).

Paystack's hosted payment pages have no bot check and no limits, and card testers used one of ours
in October 2026. These tests fail if a page links to one again, or offers a product the checkout
does not know.
"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOSTED = re.compile(r"paystack\.(?:shop|com)/(?:pay|buy)/", re.I)


def pages():
    names = subprocess.run(["git", "ls-files", "*.html", "assets/js/*.js"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\n")
    return [ROOT / n for n in names if n and (ROOT / n).exists()]


def test_no_page_links_to_a_paystack_payment_page():
    found = [str(p.relative_to(ROOT)) for p in pages() if HOSTED.search(p.read_text(encoding="utf-8", errors="ignore"))]
    assert not found, found


def catalogue():
    text = (ROOT / "worker/src/index.js").read_text(encoding="utf-8")
    block = text.split("const PRODUCTS = {", 1)[1].split("\n};", 1)[0]
    return {k: int(v) for k, v in re.findall(r"'([\w-]+)':\s*\{[^}]*?kes:\s*(\d+)", block)}


def test_checkout_window_shows_the_price_the_worker_charges():
    text = (ROOT / "assets/js/pay.js").read_text(encoding="utf-8")
    block = text.split("var LABELS = {", 1)[1].split("\n    };", 1)[0]
    assert {k: int(v) for k, v in re.findall(r"'([\w-]+)':\s*\{[^}]*?kes:\s*(\d+)", block)} == catalogue()


def test_every_buy_button_names_a_product_we_sell_and_loads_the_checkout():
    known = catalogue()
    for page in pages():
        if page.suffix != ".html":
            continue
        text = page.read_text(encoding="utf-8", errors="ignore")
        keys = set(re.findall(r"""data-pay=["']([^"']+)["']""", text))
        if keys:
            assert keys <= set(known), (page, keys - set(known))
            assert "/assets/js/pay.js" in text, page
