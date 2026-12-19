---
draft: true
title: "PHP2Shell: How to Check and Patch Your PHP Server"
slug: php2shell-patch-guide
search_intent: informational
target_keywords: ["php2shell", "php vulnerability patch", "php update guide"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-10-21-php2shell-update-php-now-fix-two-flaws/
status: written
written: 2026-12-19
---

# PHP2Shell: How to Check and Patch Your PHP Server

_Originally reported in [The Daily Savannah, Wednesday, 21 October 2026](https://thetechhut.co/blog/daily/2026-10-21-php2shell-update-php-now-fix-two-flaws/)._

**PHP2Shell** is the name for two critical vulnerabilities in **PHP itself**, **CVE-2026-109618** and **CVE-2026-109619**, each rated **9.2 out of 10** (CVSS v4.0). The PHP project fixed them in versions **8.5.12, 8.4.27, 8.3.36 and 8.2.35** in October 2026. If your website runs on PHP, including **WordPress, Drupal, Joomla or Laravel**, update PHP now.

## What the two flaws do

- **CVE-2026-109618**: out-of-memory handling can interrupt PHP while request data is half set up, so cleanup treats bad data as good.
- **CVE-2026-109619**: internal state from one request can outlive its memory, so the next request on the same worker can use it.

Researchers showed an **unauthenticated request** can trigger an attack **before any application code runs**, and that the flaws can **leak a worker's memory**, including passwords, tokens and keys from other visitors' requests. The bugs were found by **Wiz Research**, **Calif** and **OpenAI's Codex Security** team, and had been in PHP for more than a decade, back to version **5.4**.

## Which PHP versions are affected

- **Every setup that serves web pages**: PHP-FPM, Apache's **mod_php**, php-cgi, FrankenPHP and LiteSpeed. PHP rates **mod_php** the highest risk.
- **Fixed releases**: 8.5.12, 8.4.27, 8.3.36 and 8.2.35.
- **Older, unsupported branches** will not get fixes. If you run one, plan an upgrade urgently.

## Patching step by step

1. **Check your version**: run `php -v` on the server, or look in your hosting control panel.
2. **Back up** your site files and database.
3. **Update PHP** to the fixed release for your branch through your package manager or hosting panel. On shared hosting, ask your host to confirm they have patched.
4. **Restart** PHP-FPM, Apache or your web server so workers load the new version.
5. **Confirm** with `php -v` and a page that shows the PHP version to admins only.
6. **Test your site**: logins, forms and payments.

## Checking for compromise

Details leaked publicly before the planned disclosure, so attacks may have started early.

- **Rotate secrets**: database passwords, API keys and session secrets, since memory could leak.
- **Review logs** for unusual requests, errors and new admin accounts.
- **Look for new or changed files**, especially PHP files in upload folders.
- **Scan with your security tools** or your host's malware scanner.
- **Force password resets** for admin users if you see anything suspicious.

## Quick answers

**What is PHP2Shell?** Two critical PHP vulnerabilities, CVE-2026-109618 and CVE-2026-109619, that can let attackers take over a web server.

**Which PHP versions fix PHP2Shell?** 8.5.12, 8.4.27, 8.3.36 and 8.2.35.

**Is my WordPress site affected by PHP2Shell?** If it runs on an unpatched PHP version, yes. The flaws are in PHP itself, not WordPress code.

_Last checked 19 December 2026. Security advice changes; check the sources below for the latest._

**Sources:** [PHP](https://www.php.net/archive/2026.php) · [The Hacker News](https://thehackernews.com/2026/10/php-issues-emergency-patches-for-two.html) · [Wiz](https://www.wiz.io/blog/php2shell-php-rce) · [Qualys](https://blog.qualys.com/vulnerabilities-threat-research/2026/10/20/php-announces-critical-security-release-for-two-vulnerabilities)
