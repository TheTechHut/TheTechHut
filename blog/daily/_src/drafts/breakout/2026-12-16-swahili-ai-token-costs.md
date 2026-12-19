---
draft: true
title: "Why Swahili AI Costs More: Tokens, Pricing and How Kenyan Builders Can Cut the Bill"
slug: swahili-ai-token-costs
search_intent: informational
target_keywords: ["swahili ai", "ai token cost", "swahili chatbot kenya"]
recommended_cta_path: whatsapp
source_edition: /blog/daily/2026-12-16-kenya-ai-training-data-fines/
status: written
written: 2026-12-19
---

# Why Swahili AI Costs More: Tokens, Pricing and How Kenyan Builders Can Cut the Bill

_Originally reported in [The Daily Savannah, Wednesday, 16 December 2026](https://thetechhut.co/blog/daily/2026-12-16-kenya-ai-training-data-fines/)._

The same AI message needs about **48% more tokens in Swahili** than in English on OpenAI's tokenizer, according to a December 2026 paper by **Ndimi**, a language project run by Nairobi's **Qhala**. At the same price per token, a chat line costing **KES 100,000** a month in English would cost about **KES 148,000** in Swahili, and about **KES 588,000** in **Amharic**.

## What a token is

AI models do not read words; they read **tokens**, small chunks of text. Common English words are often one token each. Words in languages the model saw less of during training are split into more pieces. Because AI services charge **per token**, more tokens mean a bigger bill and slower replies.

## What Qhala measured

Qhala ran **997** translated sentences through **OpenAI's tokenizer**, used for GPT-4o and GPT-5. Average tokens per sentence:

| Language | Tokens | Versus English |
| --- | --- | --- |
| English | 25.6 | 1x |
| Swahili | 38.0 | 1.48x |
| Luganda | 42.4 | 1.65x |
| Yoruba | 55.8 | 2.18x |
| Ewe | 60.6 | 2.37x |
| Amharic | 150.5 | 5.88x |

It is improving: in the GPT-3 era, Swahili needed **2.13x** and Amharic **7.81x**. Other models differ: on **Gemma 4**, Swahili was **1.63x**; on **GLM-5** and **Qwen3**, **1.93x**.

The **20 authors**, led by Qhala CEO **Dr Shikoh Gitau**, propose that no priority language should need more than **1.5x** English. The paper is **not peer reviewed**.

## How much more a Swahili product costs

- **Your bill scales with tokens**, so a Swahili chatbot costs roughly 1.5 to 2 times the English version, depending on the model.
- **Replies are slower**, since generating more tokens takes longer.
- **Context fills faster**, so long conversations hit limits sooner.

## Ways to cut token costs

- **Compare models** on your own Swahili text; token counts vary a lot.
- **Keep prompts short**: move long instructions into a cached system prompt where the API allows it.
- **Cache common answers** instead of generating them every time.
- **Limit reply length** in your settings.
- **Summarise history** instead of sending whole conversations each turn.
- **Use smaller models** for simple tasks, and bigger ones only when needed.

## Quick answers

**Why does AI cost more in Swahili?** AI models split Swahili into more tokens than English, and services charge per token. Qhala found Swahili needs about 1.48 times as many tokens on OpenAI's tokenizer.

**What is a token in AI?** A small chunk of text that AI models read and charge for.

**How can I reduce AI costs for a Swahili chatbot?** Compare models' token counts, keep prompts short, cache common answers and limit reply length.

_Last checked 19 December 2026. Figures change as models change; check the sources below for the latest._

**Sources:** [Tech-ish](https://tech-ish.com/2026/12/16/swahili-ai-tokens-cost-more-than-english-qhala/)
