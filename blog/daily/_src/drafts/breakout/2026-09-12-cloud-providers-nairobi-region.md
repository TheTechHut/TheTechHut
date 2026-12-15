---
draft: true
title: "Cloud Regions and Zones in Nairobi: Who Offers What"
slug: cloud-providers-nairobi-region
search_intent: informational
target_keywords: ["cloud nairobi", "local cloud kenya", "data residency kenya"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-09-12-why-iphone-duo-costs-1999-screen/
status: written
written: 2026-12-15
---

# Cloud Regions and Zones in Nairobi: Who Offers What

_Originally reported in [The Daily Savannah, Saturday, 12 September 2026](https://thetechhut.co/blog/daily/2026-09-12-why-iphone-duo-costs-1999-screen/)._

As of late 2026, **none of the big global cloud providers runs a full cloud region in Kenya**. Their nearest regions are in **Johannesburg and Cape Town**, about 60–70 milliseconds away. **Oracle** is preparing a Nairobi region with **iXAfrica**, **AWS** has announced a Nairobi **Local Zone**, and the **Microsoft and G42** project has stalled. Meanwhile smaller providers have switched on in Nairobi, including Nigeria's **Nobus Cloud**, which opened its first East African zone in September 2026.

## Why local zones matter

- **Speed:** a server in Nairobi answers Kenyan users in a few milliseconds instead of 60 or more. That matters for payments, gaming, video and real-time apps.
- **Data residency:** some data, especially in banking, health and government, is expected to stay in Kenya.
- **Cost in shillings:** local providers bill in KES, which avoids currency swings.
- **Resilience:** traffic that stays in Kenya does not depend on undersea cables, which have been cut more than once.

## Providers with Nairobi zones

| Provider | What is in Nairobi | Status (December 2026) |
| --- | --- | --- |
| **Oracle Cloud (OCI)** | Public cloud region, hosted at iXAfrica | Being prepared; not yet live |
| **AWS** | Local Zone (a small extension of a bigger region) | Announced |
| **Microsoft Azure** | Region planned with G42 | Stalled |
| **Google Cloud** | No Kenyan region | Nearest in Johannesburg |
| **Nobus Cloud** | Availability zone **Nobus-EA-AZ1** | Live since September 2026; free credits for startups through its Catalyst Programme |
| **Local providers and data centres** | Virtual servers, colocation, private cloud (Safaricom, iXAfrica, Digital Realty and others) | Live |

"Live" does not mean "full". A new zone may offer fewer services than a mature region, so check that the database, storage and managed services you need are there.

## Data protection rules

Kenya's **Data Protection Act, 2019** applies wherever your servers are:

- **Personal data may go abroad** only with safeguards, such as adequate protection in the destination country, contracts, or the person's consent.
- **Some processing must stay in Kenya**, under rules from the Data Commissioner (ODPC), including certain government and "strategic" data, such as some health and financial records.
- **Sector regulators** (CBK for banks, IRA for insurers) can add their own requirements.
- **Register with the ODPC** as a data controller or processor if you meet the thresholds.

Ask a data protection lawyer which rules apply to your data before choosing a location.

## Choosing a provider

1. **List what you need:** databases, storage, AI services, managed Kubernetes. Check each provider offers them locally.
2. **Check where your users are.** If they are in Kenya, test latency from Nairobi.
3. **Check compliance needs** with your sector regulator.
4. **Compare total cost:** compute, storage, **data transfer (egress)**, support, and currency.
5. **Plan for failure:** keep backups in a second location, which can be a hyperscaler region abroad, within the data protection rules.
6. **Start small and test.** Use free credits from providers to trial before you commit.

## Quick answers

**Is there an AWS or Azure region in Kenya?** Not yet. AWS has announced a Nairobi Local Zone, and Microsoft's planned region with G42 has stalled. The nearest full regions are in South Africa.

**Which cloud providers have servers in Nairobi?** Local data centre operators, Safaricom, and newer providers such as Nobus Cloud. Oracle is preparing a public region at iXAfrica.

**Must Kenyan companies keep data in Kenya?** Some data must, under ODPC rules and sector regulations; other personal data can go abroad with safeguards.

_Last checked 15 December 2026. Cloud availability changes quickly; check each provider's region page._

**Sources:** [CIO Africa](https://cioafrica.co/nobus-opens-nairobi-availability-zone/) · [Lineserve: cloud providers in Kenya](https://www.lineserve.net/blog/cloud-providers-in-kenya) · [Capacity: iXAfrica and Oracle](https://capacityglobal.com/news/ixafrica-to-host-oracles-first-public-cloud-region-in-kenya/) · [Inflect](https://inflect.com/datacenters/kenya) · [ODPC](https://www.odpc.go.ke)
