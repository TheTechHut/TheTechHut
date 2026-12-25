---
draft: true
title: "How CBK Rules on Automated Decision-Making Affect Kenyan Fintechs"
slug: cbk-mobile-money-ai-regulations-kenya
search_intent: informational
target_keywords: ["CBK mobile money guidelines", "AI regulation Kenya fintech", "Data Protection Act Kenya automated decisions"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-12-25-cbk-bans-ai-only-mobile-money-approvals/
status: written
written: 2026-12-26
---

# How CBK Rules on Automated Decision-Making Affect Kenyan Fintechs

_Originally reported in [The Daily Savannah, Friday, 25 December 2026](https://thetechhut.co/blog/daily/2026-12-25-cbk-bans-ai-only-mobile-money-approvals/)._

The Central Bank of Kenya has introduced new rules that prohibit payment service providers from relying purely on artificial intelligence to approve customer accounts or merchant tills. Under a **December 2026 CBK directive**, companies like Safaricom and Airtel Money must ensure **human staff actively oversee algorithmic decisions** and handle any rejected onboarding requests. Furthermore, users gain the right to **refuse facial or fingerprint scans**, while fintechs must ensure automated merchant monitoring includes mandatory staff oversight before taking adverse action.

## Understanding the CBK December 2026 Payment Directive

The Central Bank of Kenya issued a regulatory directive in December 2026 targeting licensed payment service providers. According to [Tech-ish](https://tech-ish.com/2026/12/23/cbk-ai-mobile-money-account/), the directive applies to mobile money platforms such as M-PESA and Airtel Money rather than standard commercial bank accounts.

The regulator stated that compliance with the directive will be mandatory. However, the CBK has not yet set a formal implementation deadline. Until that date arrives, providers may not yet have adjusted their active onboarding workflows.

The directive aims to stop automated algorithms from acting as the sole arbiters of financial access. While the Kenyan Senate rejected a standalone Artificial Intelligence Bill in October 2026, sector regulators are using their existing statutory powers to enforce algorithmic accountability across critical payment systems.

## Human-in-the-Loop Requirements for Account and Till Approvals

Fintech platforms do not have to abandon automated software entirely. Providers can continue using automated tools to scan identity documents, assess customer risk ratings, and detect fraud patterns. 

However, [The Daily Savannah](https://thetechhut.co/blog/daily/2026-12-25-cbk-bans-ai-only-mobile-money-approvals/) reports that firms must assign human staff to supervise automated workflows. Staff must personally review any onboarding application that is rejected or disputed by the customer. A human officer must also step in when automated fraud monitoring flags an existing merchant till as suspicious, before the provider can restrict or penalise the business.

Under the directive, providers cannot activate an account if they fail to verify an applicant's identity, cannot confirm document authenticity, or find unresolved fraud alerts. Additionally, all merchant till settlements must route exclusively to a verified bank or wallet account registered in the exact name of the trader or legal business entity.

## Biometric Consent and Data Protection Act Rights

The directive introduces clear biometric limits. Customers can decline automated facial recognition or fingerprint scans during registration. If an applicant opts out, the provider must offer an alternative verification option, including physical, in-person checks where necessary.

These provisions reinforce rights already established under Kenya's Data Protection Act 2019. When an automated system makes a decision that significantly affects a person, the company must notify them in writing. The affected person can demand an explanation of how the algorithm functions and request a human review.

If a payment provider refuses to reconsider an automated rejection, applicants can file a complaint with the [Office of the Data Protection Commissioner](https://www.odpc.go.ke/). As reported by [HapaKenya](https://hapakenya.com/2026/12/24/kenyan-companies-must-report-data-breaches-within-72-hours-or-face-hefty-fines-from-odpc/), the ODPC has handled over 9,000 complaints, issuing penalties of up to KES 5 million or 1% of annual turnover for statutory violations.

## Compliance Checklist for Kenyan Fintech Developers

Engineering and product teams building payment flows in Kenya must update their onboarding architecture to meet regulatory requirements:

- **Manual review triggers**: Create administrative queues for staff to re-evaluate every rejected mobile money account or merchant till application.
- **Biometric opt-out flows**: Build fallback pathways that allow applicants to skip facial or fingerprint capture in favour of manual or in-person verification.
- **KYC data validation**: Ensure customer registration forms capture identity numbers, physical addresses, and income ranges. Sole-proprietor till applications must also capture business permits, registration certificates, bank details, and projected transaction volumes.
- **Till payout controls**: Restrict till settlement endpoints so funds route only to accounts matching the verified legal name of the merchant.
- **Automated decision alerts**: Send written notices explaining system logic whenever software makes an automated eligibility determination.
- **72-hour breach reporting**: Ensure internal security tooling can flag and report personal data breaches to the ODPC within 72 hours.

## Quick answers

**Can Kenyan mobile money providers reject accounts using AI alone?** No. Under the CBK December 2026 directive, payment providers must assign human staff to review all rejected or disputed account and till applications.

**Can I refuse facial recognition scans when opening a mobile money account?** Yes. The CBK directive allows applicants to opt out of biometric checks, requiring providers to provide alternative methods such as in-person verification.

**Where must money from a merchant till be deposited under new CBK rules?** Till funds must be paid directly into a verified account held in the legal name of the individual trader or company that owns the till.

_Last checked 26 December 2026. Figures can change; check the sources below for the latest._

**Sources:** [Tech-ish](https://tech-ish.com/2026/12/23/cbk-ai-mobile-money-account/) · [HapaKenya](https://hapakenya.com/2026/12/24/kenyan-companies-must-report-data-breaches-within-72-hours-or-face-hefty-fines-from-odpc/) · [The Daily Savannah](https://thetechhut.co/blog/daily/2026-12-25-cbk-bans-ai-only-mobile-money-approvals/) · [Official: odpc.go.ke](https://www.odpc.go.ke/)
