# Sleep Micro Tools

Nine small, free, 100% client-side micro-tools for better nights, plus a small Guides section (long-form how-to articles that link into the tools) — static HTML, CSS and vanilla JS served from GitHub Pages. No backend, no accounts, no tracking. The only third-party request the site itself makes is a single cookieless Cloudflare Web Analytics beacon (no cookies, no personal data).

Live: <https://sleepmicrotools.github.io/sleep-micro-tools/>

## Tools

| Tool | English | 日本語 |
| --- | --- | --- |
| Bedroom humidity, dew point & dehumidifier cost calculator | `en/humidity-calc.html` | `ja/humidity-calc.html` |
| Humidifier run time & water need calculator | `en/humidifier-runtime.html` | `ja/humidifier-runtime.html` |
| Winter air-out timer (how long to air out a room) | `en/airout-timer.html` | `ja/airout-timer.html` |
| Baby wake window & nap calculator | `en/wake-window.html` | `ja/wake-window.html` |
| Jet lag planner — light & sleep schedule | `en/jet-lag.html` | `ja/jet-lag.html` |
| Bedroom light planner — sunrise, sunset, moon & UV | `en/light-timing.html` | `ja/light-timing.html` |
| 1-minute sleep & burnout type quiz | `en/sleep-type.html` | `ja/sleep-type.html` |
| Sleep cycle & bedtime calculator | `en/sleep-cycle.html` | `ja/sleep-cycle.html` |
| Caffeine half-life & bedtime cutoff calculator | `en/caffeine-cutoff.html` | `ja/caffeine-cutoff.html` |

### Guides (EN / JA)

| Guide | English | 日本語 |
| --- | --- | --- |
| Baby wake windows by age (0–24 months) — chart, next-nap formula, day example | `en/baby-wake-windows-guide.html` | `ja/baby-wake-windows-guide.html` |
| When to stop drinking coffee before bed — caffeine half-life math | `en/caffeine-cutoff-sleep-guide.html` | `ja/caffeine-cutoff-sleep-guide.html` |

Each guide is a static article page (no calculator script): same head contract as the tool pages (canonical, hreflang en/ja/x-default, OG, inline SVG favicon, Cloudflare beacon), a visible FAQ that matches its `FAQPage` JSON-LD, a not-medical-advice disclaimer, and a cross-link card that points back into the matching calculator. The two hub pages carry a quiet `Guides` list of two links at the bottom; `wake-window.html` and `caffeine-cutoff.html` (EN + JA) link back to their guide.

Landing pages: `index.html` (English; first-time Japanese-language visitors are sent to `ja/` automatically) and `ja/index.html`. A privacy policy for the Sleep Cycle New Tab Chrome extension lives at `privacy/`.

### Paid kit link (optional)

One optional outbound link points to the paid **Sleep Reset Kit ($14)** on Gumroad (`https://sleepmicrotools.gumroad.com/l/sleep-reset-kit`). Since 2027-01-02 every result-screen link carries the unified direct-upsell tracking `utm_source=sleepmicrotools&utm_medium=tool_result&utm_campaign=kit14_mvp&utm_content=<tool slug>`:

| Where | `utm_medium` | `utm_campaign` | `utm_content` |
| --- | --- | --- | --- |
| One result-matched quiet line + `See the $14 kit →` / `$14キットを見る →` button at the end of the results card, directly below the $0 checklist line — 15 calculator tool pages (`sleep-cycle`, `caffeine-cutoff`, `humidifier-runtime`, `airout-timer`, `wake-window`, `jet-lag`, `light-timing` EN + JA; `humidity-calc` JA only) | `tool_result` | `kit14_mvp` | tool slug (e.g. `sleep-cycle`) |
| JA quiz result card (inside `#view-result`, `ja/sleep-type.html`) | `tool_result` | `kit14_mvp` | `sleep-type` |
| Landing-page strip below the free tool grid (EN + JA hub) | `hub_card` | `sleep_reset_kit_v1_1` | — |
| Kit email pilot reveal block `#kit-pilot-link` on the 2 EN pilot pages (`en/sleep-type.html`, `en/humidity-calc.html`) — shown only after the Kit email form is submitted (E1, 2027-01-02) | `kit_pilot` | `kit14_mvp` | tool slug (`sleep-type`, `humidity-calc`) |
| One quiet line at the end of the cross-link card on the caffeine cutoff guide (EN + JA `caffeine-cutoff-sleep-guide.html` only; the wake-window guides carry no promo link) | `guide_cta` | `sleep_reset_kit_v1_1` | — |

All 18 tool pages now carry exactly one $14 kit anchor (15 results-slot lines + the JA quiz card + the 2 hidden post-submit reveal lines on the EN Kit email pilot pages). On the 2 EN pilot pages (`en/sleep-type.html`, `en/humidity-calc.html`) the single pre-submit CTA is still the Kit email form and no $14 link is visible before submit; the revealed block after submit shows the $0 checklist link plus one `Want the 30-day version? See the $14 Sleep Reset Kit →` line (see `notes/sleepmicrotools_kit_pilot_2026-12-29.md`). `privacy/` carries no $14 kit link. `verify.py` allow-lists only this exact product URL + these UTMs; every other external anchor remains forbidden.

One quiet footer line (`p.footer-more`, `More tools & guides`) on the two hubs only links the **Field Ops Automation Blueprint** (Korean edition, `https://sleepmicrotools.gumroad.com/l/field-ops-automation-blueprint`, tagged `utm_source=sleepmicrotools&utm_medium=footer_more&utm_campaign=field_ops_blueprint`). It never appears in the sleep tool results or the cross-link cards (different audience).

### Free $0 checklist (lead magnet)

The second approved outbound link is the free **1-Page Sleep & Bedroom Quick Checklist** on Gumroad (`https://sleepmicrotools.gumroad.com/l/sleep-checklist`, $0+ pay-what-you-want, 1-page A4 PDF, email delivery). One quiet line (`.free-checklist`) sits on:

| Where | `utm_medium` |
| --- | --- |
| Landing pages below the quiet Guides list (EN + JA hub) | `lead_magnet` |
| Bottom of the results card, directly below the result panel — all 14 calculator tool pages (EN + JA; `humidity-calc`, `humidifier-runtime`, `airout-timer`, `wake-window`, `jet-lag`, `sleep-cycle`, `caffeine-cutoff`) | `lead_magnet` |
| Inside the quiz result card `#view-result`, after the $14 Kit CTA (`sleep-type.html`, EN + JA) | `lead_magnet` |

Every checklist link carries `utm_source=sleepmicrotools&utm_medium=lead_magnet&utm_campaign=free_checklist` and `target="_blank" rel="noopener noreferrer"`. Guides and `privacy/` carry no checklist link. (Before 2026-12-27 only 13 pages carried it and most sat in the cross-link card; P1 moved it into the results slot on all 16 tool pages.)

### Next tools + share links (P1, 2026-12-27)

- Every tool page ends its results card with a compact **Next tools** block (`nav.next-tools`, 3 contextually related tools, same language EN↔EN / JA↔JA, 44px rows): e.g. humidity-calc → airout-timer / humidifier-runtime / wake-window; sleep-cycle → caffeine-cutoff / jet-lag / sleep-type; wake-window → sleep-cycle / humidity-calc / airout-timer; jet-lag → sleep-cycle / caffeine-cutoff / wake-window.
- **Share links + Copy link button** on `humidity-calc`, `sleep-cycle` and `caffeine-cutoff` (EN + JA): an `.action-row` with `#btn-copy-link` (Clipboard API + `execCommand` textarea fallback, 46px primary button, `.copy-feedback` toast + visible `.copy-fallback` box on failure) and `#share-x`.
  - humidity-calc: `?t={indoor}&rh={rh}&out={outdoor}&w={watt}&h={hours}&r={rate}` + `&u=f` when °F is selected (EN only). Invalid/out-of-range values are ignored, so the page keeps its defaults.
  - sleep-cycle: `?wake=HH:MM&lat={min}&cyc={min}`; in "If I sleep now…" mode `?m=now&now=HH:MM&wake=HH:MM&lat=&cyc=`.
  - caffeine-cutoff: `?bed=HH:MM&hl={half-life}&d1={type},{mg},HH:MM&d2=…&d3=…` (`none` for an empty row; an edited preset is stored as `custom`).
  - Copy helpers are DOM-free and tested: `HumidityCalc.buildShareQuery/parseShareQuery`, `SleepCycleCalc.buildShareQuery/parseShareQuery`, `CaffeineCalc.buildShareQuery/parseShareQuery`.

### Installable (PWA)

- `manifest.webmanifest` (name `Sleep Micro Tools`, `display: standalone`, `start_url` / `scope` `/sleep-micro-tools/`, theme `#4f46e5`, icons 192/512 + maskable 512 from the inline SVG favicon's moon mark). All 25 pages link it plus `assets/apple-touch-icon.png` (180×180).
- One quiet line (`.a2hs-note`) at the bottom of the footer on the 2 hubs + 18 tool pages: in the browser menu choose “Add to Home screen” (or “Install app”); Japanese pages mirror it with 「ホーム画面に追加」／「アプリをインストール」. Guides and `privacy/` carry no hint line. No popups, banners or install prompts exist on the site.

## How it works

- **Jet lag planner (Tool #8)** — `diff = arrival UTC offset − departure UTC offset`, wrapped into (−12 h, +12 h] (positive = eastbound / advance, negative = westbound / delay, 0 = no shift). Pace = 1 h per day earlier eastbound, 1.5 h per day later westbound; days to adjust = ⌈shift ÷ pace⌉. Plan days run from −min(days until departure, 3) to +3 (day 0 = departure day); on the i-th shown day applied = min(shift, i × pace). Before departure (days < 0) target bedtime/wake = usual − applied in home time; from departure day on, target = usual + (diff − applied) in destination local time. Light windows are 2 h anchored to that day's target sleep times: eastbound seek [wake, wake + 2 h] and avoid [bed − 2 h, bed]; westbound seek [bed − 2 h, bed] and avoid [wake, wake + 2 h]. Inputs: departure time zone (`#from-tz`, major cities as standard UTC offsets), arrival time zone (`#to-tz`), usual bedtime (`type=time`, default 23:00), usual wake-up time (default 07:00) and days until departure (0–7, default 3). Outputs: direction + shift, destination clock note (with the shorter-way note when |diff| > 12 h), pace, days to adjust, departure-day bedtime and wake-up, a 7-day timeline, Copy result (Clipboard API + `execCommand` fallback) and Share on X. Share link carries `?from=&to=&bed=&wake=&days=`. The page carries `WebApplication` + `FAQPage` JSON-LD. General reference only, not medical advice — no medicines or supplements are mentioned.
- **Baby wake window & nap calculator** — 10 age bands from 0–1 month to 18–24 months, each with a wake-window range (low / high / mid-range typical window), a typical nap length and typical naps per day: 0–1m 35–60 min · 1–2m 45–75 · 2–3m 60–90 · 3–4m 75–120 · 4–6m 105–150 · 6–8m 150–180 · 8–10m 180–210 · 10–12m 180–240 · 12–18m 240–360 · 18–24m 270–360. Inputs: age band, last wake-up time (`type=time`, default 07:00) and optional naps done today (0–6). Next nap window = last wake-up + low end .. + high end (typical start = + mid-range window); remaining naps = max(0, typical naps − naps done); each nap runs mid-range window after the previous wake time for a typical nap length; bedtime = end of the last remaining nap (or the last wake-up) + mid-range window, with a range from + low end to + high end; estimated morning wake-up = last wake-up − naps done × (mid-range window + typical nap length); typical awake time = (typical naps + 1) × mid-range window. Under 3 months (`roundTheClock`) sleep is spread over 24 hours, so the next three sleep windows are listed and no bedtime is estimated. Results: wake-window range, next nap window, a day timeline, typical naps / nap length / bedtime / awake time, a one-tap Copy result button (Clipboard API + `execCommand` fallback, textarea fallback) and a Share on X link. Share link carries `?age=&wake=&naps=`. General reference only, not medical advice — the visible disclaimer, FAQ and notes say so.
- **Winter air-out timer** — well-mixed decay `C(t) = C_out + (C_in − C_out) · e^(−ACH·t)` with the same Magnus saturation vapour pressure and absolute humidity as the humidifier tool. CO₂ time = `ln((1500 − 420)/(800 − 420)) / ACH` h; humidity time = `ln((AH_in − AH_out)/(AH_goal − AH_out)) / ACH` h down to 40% RH; recommended time = the larger, rounded up and capped at 60 minutes (marked slow above 30). After airing it shows RH (once the room is back at the indoor temperature), dew point before/after, window condensation risk (estimated glass temperature `outdoor + 0.55 × (indoor − outdoor)`, high ≤ 0°C margin, moderate ≤ 2.5°C), CO₂ after, moisture removed (L) and heat going out (kWh, reference only). A countdown timer runs on an absolute `Date.now()` deadline (250 ms tick, accurate while the tab is hidden) with WebAudio beeps and `navigator.vibrate` at zero; inputs keep the running timer length until Reset. Inputs: area (m² / sq ft, or ㎡ / 畳 in Japanese), ceiling height, indoor/outdoor temperature (EN has °C/°F), indoor/outdoor humidity, window opening presets 2 / 5 / 12 ACH + custom (0.5–30). Share link carries `?area=&h=&tin=&rh=&tout=&rhout=&ach=`; the result links to the humidifier tool with `?area=&height=&temp=&rh=<after>&target=45&out=250&ach=0.5`.
- **Humidifier run time & water need calculator** — Magnus saturation vapour pressure `es(T) = 6.112 × exp(17.62·T/(243.12+T))` hPa and absolute humidity `AH = 216.7 × (RH/100 × es) / (273.15 + T)` g/m³. Boost water = (AH target − AH now) × area × ceiling height ÷ 1000 L, boost minutes = litres ÷ output × 60; maintenance load = (AH target − AH now) × ACH × area × ceiling height ÷ 1000 L/h, minutes per hour = maintenance L/h ÷ output × 60; tank runtime = tank litres ÷ maintenance L/h with an 8-hour overnight badge. Inputs: area (m² / sq ft, or ㎡ / 畳 in Japanese), ceiling height, room temperature (EN has °C/°F), current and target RH (warning badge above 60%), output presets (ultrasonic 250, evaporative 300, warm mist 400 mL/h + custom), ventilation 0.3 / 0.5 / 1.0 ACH and a 1.0–6.0 L tank slider. Share link carries `?area=&height=&temp=&rh=&target=&out=&ach=&tank=`.
- **Humidity calculator** — Magnus dew-point formula (Alduchov & Eskridge, 1996), an estimated inner window-glass temperature of `outdoor + 0.55 × (indoor − outdoor)` for typical double glazing, mold thresholds (55% / 65% RH), a 40–50% target-humidity band, and dehumidifier running cost from wattage × hours × electricity rate (30 days/month, 365 days/year). Share link `?t=&rh=&out=&w=&h=&r=[&u=f]` with Copy link + Share on X.
- **Sleep type quiz** — 8 multiple-choice questions, 4 archetypes (Owl Strategist, Restless Sprinter, Deep Hibernator, Twilight Drifter; localized in Japanese). The share link carries only the result type (`?r=owl`) — never individual answers. A "Copy result & share link" button uses the Clipboard API with a `execCommand` fallback for webviews.
- **Sleep cycle calculator** — `bedtime = wake-up time − (cycles × cycle length + fall-asleep latency)`; `wake-up = bedtime + latency + cycles × cycle length`. Defaults: 90-minute cycles (80–110), 15-minute latency (0–60), 6/5/4/3 cycles for a set wake time and 4/5/6 cycles for "sleep now". Each bedtime is marked next / upcoming / passed against the current time. Share link `?wake=&lat=&cyc=` (or `?m=now&now=…`) with Copy link + Share on X.
- **Caffeine cutoff calculator** — first-order decay `C(t) = C₀ × 0.5^(t / t½)` with an adjustable 3–7 h half-life (default 5 h), up to three drinks from presets (coffee 95 mg, espresso 75, green tea 30, black tea 50, energy drink 80, cola 35, decaf 5) or a custom mg amount, remaining mg at bedtime, a "mostly cleared" 30 mg threshold (low < 30 ≤ moderate < 60 ≤ high), the recommended cutoff time (`t½ × log₂(total / 30)` hours before bed) and an inline SVG decay curve with intake markers. Share link `?bed=&hl=&d1..d3=` with Copy link + Share on X.
- Pure calculation helpers are exposed on `globalThis.HumidityCalc`, `globalThis.HumidifierRuntime`, `globalThis.AiroutTimer`, `globalThis.WakeWindowCalc`, `globalThis.JetLagCalc`, `globalThis.LightTimingCalc`, `globalThis.SleepTypeQuiz`, `globalThis.SleepCycleCalc` and `globalThis.CaffeineCalc` so they can be tested outside the browser.
- New tool pages include visible FAQ sections with matching `FAQPage` JSON-LD. The English hub (`index.html`) and the English sleep-type quiz (`en/sleep-type.html`) also carry a short 3-question FAQ with matching JSON-LD, and the 3 CTR-tuned pages (`index.html`, `en/sleep-type.html`, `en/wake-window.html`) open with a 2-line core answer (`.quick-answer`) right under the h1.

## Structure

```
index.html                  English landing (auto language switch → ja/)
ja/index.html               Japanese landing
en/humidity-calc.html       Tool #1 — English
ja/humidity-calc.html       Tool #1 — Japanese
en/humidifier-runtime.html  Tool #5 — English
ja/humidifier-runtime.html  Tool #5 — Japanese
en/airout-timer.html        Tool #6 — English
ja/airout-timer.html        Tool #6 — Japanese
en/wake-window.html         Tool #7 — English
ja/wake-window.html         Tool #7 — Japanese
en/jet-lag.html             Tool #8 — English
ja/jet-lag.html             Tool #8 — Japanese
en/light-timing.html        Tool #9 — English
ja/light-timing.html        Tool #9 — Japanese
en/sleep-type.html          Tool #2 — English
ja/sleep-type.html          Tool #2 — Japanese
en/sleep-cycle.html         Tool #3 — English
ja/sleep-cycle.html         Tool #3 — Japanese
en/caffeine-cutoff.html     Tool #4 — English
ja/caffeine-cutoff.html     Tool #4 — Japanese
en/baby-wake-windows-guide.html        Guide — baby wake windows (EN)
ja/baby-wake-windows-guide.html        Guide — baby wake windows (JA)
en/caffeine-cutoff-sleep-guide.html    Guide — caffeine cutoff (EN)
ja/caffeine-cutoff-sleep-guide.html    Guide — caffeine cutoff (JA)
privacy/index.html          Privacy policy — Sleep Cycle New Tab extension
assets/style.css            Shared styles (light + dark via prefers-color-scheme)
assets/humidity-calc.js     Tool #1 logic + UI glue
assets/humidifier-runtime.js Tool #5 logic + UI glue
assets/airout-timer.js      Tool #6 logic + countdown timer + UI glue
assets/wake-window.js       Tool #7 logic + day timeline + copy/share + UI glue
assets/jet-lag.js           Tool #8 logic + 7-day light & sleep plan + copy/share + UI glue
assets/light-timing.js      Tool #9 logic + NOAA sun / moon / UV maths + timeline + copy/share + UI glue
assets/sleep-type.js        Tool #2 quiz data, scoring + UI glue
assets/sleep-cycle.js       Tool #3 logic + UI glue
assets/caffeine-cutoff.js   Tool #4 logic + chart + UI glue
assets/lang.js              Remembers the visitor's EN / 日本語 choice
assets/og.png               Social preview image (1200×630)
assets/icon-192.png         PWA icon (192×192)
assets/icon-512.png         PWA icon (512×512)
assets/icon-maskable-512.png PWA maskable icon (512×512, full-bleed)
assets/apple-touch-icon.png apple-touch-icon (180×180, full-bleed)
manifest.webmanifest        Web App Manifest (standalone, /sleep-micro-tools/)
sitemap.xml, robots.txt     Technical SEO
indexnow key .txt file      IndexNow key file (search-engine ping)
.github/workflows/ci.yml    GitHub Actions: static checks + IndexNow ping on push to main
scripts/ci_check.py         Self-contained static checks (Python stdlib only)
scripts/indexnow_ping.py    Submits sitemap.xml URLs to IndexNow (public key, best effort)
```

## Run locally

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

## CI (GitHub Actions)

`.github/workflows/ci.yml` runs on every push and pull request to `main`, and on manual dispatch (`.github/workflows/ci.yml` -> Run workflow). No secrets are used anywhere.

- `node --check` on every `assets/*.js`
- `python3 scripts/ci_check.py`: forbidden strings = 0 hits, zero Korean Hangul characters, every `sitemap.xml` URL maps to an existing file and carries the Cloudflare Web Analytics beacon token, HTML structure (lang, title, single h1, balanced tags), JSON-LD parses, inline `<script>` blocks pass `node --check`
- On a push to `main` only (after the checks job passes): a best-effort IndexNow ping (`python3 scripts/indexnow_ping.py || true`) with every URL in `sitemap.xml` and the public key file `081660d612715aa3580f50b8fec8deb4.txt`

## Disclaimer

General comfort guidance, planning and entertainment only — an educational wellness calculator, not medical advice or a diagnosis.
