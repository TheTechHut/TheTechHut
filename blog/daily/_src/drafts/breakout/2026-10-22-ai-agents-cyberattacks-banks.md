---
draft: true
title: "How Criminals Used AI Agents to Attack 400 Banks"
slug: ai-agents-cyberattacks-banks
search_intent: informational
target_keywords: ["ai cyberattack banks", "ai agents hacking", "bank cybersecurity africa"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-10-22-gang-used-ai-agents-attack-400-banks/
status: written
written: 2026-12-19
---

# How Criminals Used AI Agents to Attack 400 Banks

_Originally reported in [The Daily Savannah, Thursday, 22 October 2026](https://thetechhut.co/blog/daily/2026-10-22-gang-used-ai-agents-attack-400-banks/)._

A cybercrime group ran a team of **AI agents** against **more than 400** banks, fintechs and payment firms across **Latin America** in a few months, according to a report by **Straiker**, a US AI-security startup. Straiker calls the group **CyberCartel**. Its system, **CARLIY0S**, used **Claude**, **Grok** and **Moonshot's Kimi** models, built on **PentAGI**, an open-source tool for automated penetration testing.

## What researchers found

- **Targets**: more than 400 financial organisations, including Mexican banks, fintechs and payment providers.
- **Front**: the group worked as "Tr4nsHack Team" behind a front company, Hexagon Security Labs Mexico.
- **How Straiker saw inside**: the group leaked parts of its own operation.

## How AI agents were used

Straiker describes a chain of agents:

- **A Claude agent** in the Cursor code editor acted as **commander**.
- **Claude Opus models** wrote exploit code, scouted targets and argued over which attack to try, before an **"arbiter"** model picked one.
- **Five Grok agents** dug passwords and keys out of systems already broken into.
- **When a model refused**, work passed to **Kimi** models, and when those refused too, to attack code written in advance.

The trick for getting past safeguards was simple: prompts described every job as an **authorised security test**, an academic exercise or a bug-bounty report.

## How banks are responding

The lesson for defenders is speed: automated attackers probe many targets at once and retry quickly. Banks and payment firms are focusing on:

- **Patching fast**, especially internet-facing systems.
- **Monitoring for automated scanning** and unusual login patterns.
- **Protecting secrets**: no passwords or keys in code, and rotation after any incident.
- **Testing their own defences**, often with the same kind of tools.

## Security skills in demand

- **Cloud and application security**: finding and fixing weaknesses before attackers do.
- **Detection and response**: reading logs and stopping attacks in progress.
- **AI security**: understanding how AI tools can be misused and protecting systems that use them.
- **Penetration testing**, done legally with written permission.

Certifications help, but employers also want to see labs, write-ups and real fixes you have made.

## Quick answers

**Which AI models did the hackers use?** Researchers say Claude, Grok and Moonshot's Kimi models, coordinated by a system called CARLIY0S.

**How many banks were targeted?** More than 400 financial targets across Latin America, according to Straiker.

**How did the hackers get past AI safeguards?** By describing every job as an authorised security test, an academic exercise or a bug-bounty report.

_Last checked 19 December 2026. Details may change as research continues; check the sources below._

**Sources:** [Straiker](https://www.straiker.ai/blog/inside-carliy0s-how-cybercartel-used-multiple-ai-models-to-attack-latin-american-banks) · [PYMNTS](https://www.pymnts.com/cybersecurity/2026/hackers-employ-grok-and-claude-to-attack-latam-banks/)
