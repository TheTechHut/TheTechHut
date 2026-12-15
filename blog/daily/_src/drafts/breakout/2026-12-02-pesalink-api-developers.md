---
draft: true
title: "Pesalink API: What Developers Can Build"
slug: pesalink-api-developers
search_intent: informational
target_keywords: ["pesalink api", "bank payments api kenya", "fintech api kenya"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-12-02-sending-data-foreign-ai-transfer/
status: written
written: 2026-12-15
---

# Pesalink API: What Developers Can Build

_Originally reported in [The Daily Savannah, Wednesday, 2 December 2026](https://thetechhut.co/blog/daily/2026-12-02-sending-data-foreign-ai-transfer/)._

**PesaLink** is opening an **API** so apps can **send money straight to bank and Sacco accounts**, and collect from them, without going through M-PESA first. It was announced at the **PesaLink Awards on 2 December 2026**. For developers, it is a **second payment rail** to build on, in the way Safaricom's **Daraja API** put "pay with M-PESA" in almost every Kenyan app.

## What the API does

PesaLink, run by **Integrated Payment Services Limited (IPSL)** for the **Kenya Bankers Association**, connects more than **190** banks, Saccos, microfinance banks and wallets. The API is meant to let licensed fintechs and businesses:

- **pay out** to bank and Sacco accounts in near real time;
- **collect** payments from customers' bank accounts;
- **look up** the account holder's name before sending, reducing mistakes.

**Costs:** most banks on PesaLink now charge **nothing under KES 1,000** and a flat **KES 20** up to **KES 999,999** per transfer. API pricing for businesses had not been published at announcement.

## How it compares with Daraja

| | PesaLink API | M-PESA Daraja |
| --- | --- | --- |
| **Moves money between** | Bank, Sacco and wallet accounts | M-PESA wallets, Tills and Paybills |
| **Typical use** | Larger payments, salaries, supplier payouts, loan disbursements to banks | Everyday consumer payments, STK push checkout |
| **Per-transfer limit** | Up to KES 999,999 | Lower (M-PESA limits) |
| **Who gets access** | Partners approved by IPSL (details to come) | Businesses with a Till or Paybill, via Safaricom's developer portal |

Most apps will want **both**: M-PESA for consumers, PesaLink for bank-to-bank and larger amounts.

## Use cases

- **Payroll and gig payouts** straight to workers' bank or Sacco accounts.
- **Loan disbursements** by lenders and Saccos.
- **Supplier and B2B payments** above M-PESA limits.
- **E-commerce refunds** to bank accounts.
- **Savings and investment apps** that move money between bank accounts and funds.
- **Sacco apps** that let members deposit and withdraw instantly.

## Getting access

PesaLink had **not published full onboarding details** at announcement. Expect:

1. **An application** to IPSL or through a **sponsoring bank**.
2. **Regulatory checks**: a CBK licence or partnership with a licensed institution is likely to be required to move customer money.
3. **Security and compliance reviews**, including data protection and fraud controls.
4. **A sandbox** for testing, then production keys.

Watch **PesaLink's website** and the **Kenya Bankers Association** for documentation. For developers, payments integration with both M-PESA and bank rails is a skill Kenyan fintechs hire for.

## Quick answers

**What is the PesaLink API?** An interface that lets approved apps send money to and collect from accounts at more than 190 Kenyan banks, Saccos and wallets, announced in December 2026.

**How is PesaLink different from M-PESA Daraja?** Daraja works with M-PESA wallets and Paybills; PesaLink moves money between bank and Sacco accounts, with a higher limit of up to KES 999,999.

**How do I get access to the PesaLink API?** Onboarding details had not been published at announcement; check PesaLink's website. Expect an application, regulatory checks and a sandbox.

_Last checked 15 December 2026._

**Sources:** [tech-ish](https://tech-ish.com/2026/12/02/pesalink-opens-api-to-fintechs/) · [Techweez](https://techweez.com/2026/12/02/pesalink-awards-2026-16-institutions/) · [PesaLink](https://www.pesalink.co.ke)
