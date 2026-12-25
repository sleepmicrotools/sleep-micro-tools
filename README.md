# Sleep Micro Tools

Two small, free, 100% client-side micro-tools for better nights — static HTML, CSS and vanilla JS served from GitHub Pages. No backend, no accounts, no tracking. The only third-party request is a single cookieless Cloudflare Web Analytics beacon (no cookies, no personal data).

Live: <https://sleepmicrotools.github.io/sleep-micro-tools/>

## Tools

| Tool | English | 日本語 |
| --- | --- | --- |
| Bedroom humidity, dew point & dehumidifier cost calculator | `en/humidity-calc.html` | `ja/humidity-calc.html` |
| 1-minute sleep & burnout type quiz | `en/sleep-type.html` | `ja/sleep-type.html` |

Landing pages: `index.html` (English; first-time Japanese-language visitors are sent to `ja/` automatically) and `ja/index.html`.

## How it works

- **Humidity calculator** — Magnus dew-point formula (Alduchov & Eskridge, 1996), an estimated inner window-glass temperature of `outdoor + 0.55 × (indoor − outdoor)` for typical double glazing, mold thresholds (55% / 65% RH), a 40–50% target-humidity band, and dehumidifier running cost from wattage × hours × electricity rate (30 days/month, 365 days/year).
- **Sleep type quiz** — 8 multiple-choice questions, 4 archetypes (Owl Strategist, Restless Sprinter, Deep Hibernator, Twilight Drifter; localized in Japanese). The share link carries only the result type (`?r=owl`) — never individual answers. A "Copy result & share link" button uses the Clipboard API with a `execCommand` fallback for webviews.
- Pure calculation helpers are exposed on `globalThis.HumidityCalc` and `globalThis.SleepTypeQuiz` so they can be tested outside the browser.

## Structure

```
index.html                English landing (auto language switch → ja/)
ja/index.html             Japanese landing
en/humidity-calc.html     Track A — English
ja/humidity-calc.html     Track A — Japanese
en/sleep-type.html        Track B — English
ja/sleep-type.html        Track B — Japanese
assets/style.css          Shared styles (light + dark via prefers-color-scheme)
assets/humidity-calc.js   Calculator logic + UI glue
assets/sleep-type.js      Quiz data, scoring + UI glue
assets/lang.js            Remembers the visitor's EN / 日本語 choice
assets/og.png             Social preview image (1200×630)
sitemap.xml, robots.txt   Technical SEO
indexnow key .txt file    IndexNow key file (search-engine ping)
```

## Run locally

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

## Disclaimer

General comfort guidance and entertainment only — not medical advice or a diagnosis.
