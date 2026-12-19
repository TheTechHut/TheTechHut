---
draft: true
title: "Android 18 Beta: Supported Phones and How to Install It"
slug: android-18-beta-how-to-install
search_intent: informational
target_keywords: ["android 18 beta", "android 18 pixel", "install android beta"]
recommended_cta_path: /jobs
source_edition: /blog/daily/2026-12-06-standard-chartered-app-back-31-hours/
status: written
written: 2026-12-19
---

# Android 18 Beta: Supported Phones and How to Install It

_Originally reported in [The Daily Savannah, Sunday, 6 December 2026](https://thetechhut.co/blog/daily/2026-12-06-standard-chartered-app-back-31-hours/)._

Google's first **Android 18 beta** arrived on **4 December 2026**, about **ten weeks earlier** than the Android 17 beta. It runs on **21 Pixel phones**, from the **Pixel 7 and newer**, plus the **Pixel Tablet**. Android 18 moves every app onto a **lock-free message queue**, which in Google's tests cut missed animation frames by **4%** in apps and **7.7%** on system screens.

## Which devices are supported

- **Pixel 7 and newer** phones, 21 models in all.
- **Pixel Tablet.**
- **Not supported:** Pixel 6, 6 Pro and 6a.

Other Android makers usually ship the final version later; most non-Pixel phones are expected to get Android 18 in the **second half of 2027**.

## What is new

- **Smoother apps**: every app gets the lock-free main-thread queue, not just apps targeting Android 17.
- **Fewer app reloads**: soft memory limits for apps running background services with no visible screen, and time-based garbage collection so idle apps release memory. Google saw fewer memory-related app closures on lower-RAM phones with no battery cost.
- **HEIF photos**: the Photo Picker adds a "Use supported format" option that gives apps a JPEG copy and leaves the original unchanged.

## How to join the beta

1. Check your Pixel is supported.
2. **Back up** your phone.
3. Sign up at **google.com/android/beta**.
4. Install the over-the-air update when it arrives.

If you are on **Android 17 QPR3** and want the finished release without wiping your phone, skip Beta 1. Leaving the beta later can require a **wipe**. Most Pixel owners should wait for the **Platform Stability** build, due in **February**, when app behaviour is largely final.

## What developers should test

- **Animations and UI responsiveness** under the new queue.
- **Background services**, which may hit the new memory limits.
- **App state after idle periods**, since memory is released on a timer.
- **Photo handling** with HEIF images and the Photo Picker change.
- **Behaviour on 4GB to 8GB RAM phones**, which most Kenyan users have.

Fix issues before your users update, and publish an update ahead of the stable release.

## Quick answers

**Which phones can install the Android 18 beta?** Pixel 7 and newer phones, 21 models in all, plus the Pixel Tablet.

**How do I join the Android 18 beta?** Sign up at google.com/android/beta on a supported Pixel and install the update.

**When will Android 18 reach other phones?** Most non-Pixel phones are expected to get it in the second half of 2027.

_Last checked 19 December 2026. Beta details change; check the sources below for the latest._

**Sources:** [Tech-ish](https://tech-ish.com/2026/12/06/googles-first-android-18-beta-is-out/)
