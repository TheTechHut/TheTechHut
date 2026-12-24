# The Tech Hut — V2 site-wide rollout plan

**Project:** V2 motion-led redesign of `thetechhut.co`
**Approved visual prototype:** `test_v2.html` (this and the other `*_test.html` prototypes were removed on 24 December 2026, after the redesign went live)
**Start date:** 2026-12-23 (Africa/Nairobi)
**Working branch:** `chore/redesign`
**Maintenance preview:** `/maintenance` (`maintenance.html`), using `/assets/animations/tech-hut-maintenance.json`.

## Objective

Bring V2's polished design language to the existing site without sacrificing
working functionality, current visitors, search rankings, or business revenue.
This is an incremental upgrade, not a blank-slate framework rewrite.

## Preserve

- Existing paths, navigation destinations, canonical URLs, OG metadata,
  sitemaps, structured data, redirects, and indexability.
- Paystack checkout through Cloudflare Workers, product IDs, prices,
  antifraud checks, order fulfilment, and verified payment callbacks.
- Jobs search, feeds, listing pages, job details, and partner CV links.
- Community database purchase and access flows, prompt sign-in/seller
  tools, apprenticeship forms, content links, and game functionality.
- Live blog publishing, scheduled posts, image paths, event pages, and any
  existing analytics/integrations.

## Visual foundation

Use `test_v2.html` as approved reference for:
- Deep navy `#102c4f`, mint `#19af87`, gold `#f2bc52`, warm ivory `#f7f7f3`.
- Inter and Plus Jakarta Sans, editorial hierarchy, generous whitespace.
- Shared glass navigation, clean mobile drawer, rounded bento cards,
  focused gradients, spotlight effects, and micro-interactions.
- Native JS/CSS animations that support reduced motion and
  hoverless/touch devices. **Do not install React solely for animations.**
- Motion as progressive enhancement: core features must work with JS
  motion disabled.

## Rollout phases (apply to preview pages first)

1. **Foundation & baseline**
   - Screenshot existing pages at 1440, 768 and 390 px.
   - Audit core accessibility and functionality; record Lighthouse / Web
     Vitals baselines where tooling permits.
   - Extract tokens and reusable navbar, footer, card, button, and
     motion styles into shared static assets, without changing production.
2. **Primary user journeys**
   - Community variants (`communities_test*.html`), jobs board
     (`job_test.html`), apprenticeship (`apprenticeship_test.html`).
   - Shop (`shop_test.html`) and product checkout tests.
   - Prompt marketplace (`prompts_test.html`): preserve auth, forms,
     seller dashboard, payouts, and payment callbacks.
3. **Content & discovery**
   - Blog, Daily Savannah, events/hackathons, resource pages.
   - Games and interactive products: preserve performance and controls.
   - Shared mobile navigation, accessibility, and typography.
4. **Release readiness**
   - Test desktop, tablet, and mobile; keyboard and screen-reader
     navigation; `prefers-reduced-motion`.
   - Validate routes, redirects, CTAs, live data, checkout, and metadata.
   - Compare key page metrics, avoid CLS and oversized animations.
   - Release by group; monitor failures and keep rollback available.
   - Never replace active payments, jobs, or blog with maintenance by
     default. If downtime is unavoidable, arrange an intentional
     brief maintenance window with proper HTTP 503 and Retry-After at the
     edge. Static Firebase 200 redirects are not a proper maintenance
     status and can harm indexing.

## Maintenance landing

`maintenance.html` is a ready-to-activate branded page with an original
Lottie JSON animation and SVG fallback. The page deliberately stays
**unlinked and does not redirect all traffic**. It includes links to
currently available jobs, articles, and WhatsApp community and is
`noindex,nofollow`.

Do not globally enable maintenance without a separate explicit approval
of the downtime window and scope. An always-on 200 maintenance screen
across the site disrupts SEO and customer checkout.

## Completion criteria

- V2 appearance coherent throughout the site, including mobile.
- Existing functional user journeys unchanged or intentionally improved.
- Acceptable performance, no new obvious accessibility failures.
- Every released page verified on its actual public URL.
- Production rollout and rollback steps documented with commits.
