---
draft: true
title: "Chrome Put a 4GB AI Model on Your Laptop: How to Turn It Off"
slug: chrome-ai-model-disk-space
search_intent: informational
target_keywords: ["chrome ai model", "chrome 4gb", "free disk space chrome"]
recommended_cta_path: whatsapp
source_edition: /blog/daily/2026-10-20-world-bank-rent-gpus-african-states/
status: written
written: 2026-12-19
---

# Chrome Put a 4GB AI Model on Your Laptop: How to Turn It Off

_Originally reported in [The Daily Savannah, Tuesday, 20 October 2026](https://thetechhut.co/blog/daily/2026-10-20-world-bank-rent-gpus-african-states/)._

**Google Chrome** downloads an **on-device AI model**, reported at **more than 4GB**, to computers it thinks can run it. 9to5Google identifies it as **Gemini Nano**. It powers writing help, page summaries, tab organising and scam warnings locally. Chrome does not ask first, and the download can happen on a **metered connection**. To stop it, turn off **on-device AI** in Chrome's settings; **deleting the folder alone does not work**.

## What the model is

Gemini Nano is a small AI model that runs on your own computer instead of Google's servers. Chrome has offered it since **2024**, and its size can change with updates. Google says prompts sent to the on-device model are **not sent to Google**, though some other Chrome AI features do use Google's servers.

To see whether you have it, type **chrome://on-device-internals** in the address bar.

## Why deleting the folder fails

Chrome checks for the model and downloads it again if it is missing. In Techweez's test, a deleted model **came back within minutes**. You have to tell Chrome you do not want it.

## Turning it off properly

1. Open Chrome **Settings**.
2. Go to **System**.
3. Turn off **on-device AI**. In some versions it sits under **AI Innovations**.

Google says the model then stops downloading and updating. In May 2026, 9to5Google could not find the setting on a Mac running Chrome 147, though it was on Windows.

If the model keeps coming back:

1. Type **chrome://flags** in the address bar.
2. Search for the **optimization guide on-device** setting.
3. Set it to **Disabled** and relaunch Chrome.

Check again after major Chrome updates, as settings can change.

## Freeing space on older laptops

- **Turn off on-device AI** as above, then remove the model folder.
- **Clear Chrome's cache** under Settings > Privacy and security > Delete browsing data.
- **Remove old downloads** and duplicate files.
- **Uninstall apps** you no longer use.
- **Set your connection as metered** in Windows Wi-Fi settings, so large downloads wait.

## Quick answers

**Why is Chrome using so much storage?** It may have downloaded Gemini Nano, an on-device AI model reported at more than 4GB.

**How do I stop Chrome downloading the AI model?** Go to Settings, then System, and turn off on-device AI. If it returns, disable the optimization guide on-device setting in chrome://flags.

**Does Chrome's on-device AI send my data to Google?** Google says prompts to the on-device model are not sent to Google, though some other Chrome AI features use its servers.

_Last checked 19 December 2026. Chrome changes often; check the sources below for the latest._

**Sources:** [Techweez](https://techweez.com/2026/10/19/chrome-ai-model-storage-space/) · [9to5Google](https://9to5google.com/2026/05/06/google-chrome-4gb-storage-ai-details/)
