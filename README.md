# Kanak (कनक)

![Kanak's map of fields at risk of burning, with the farmers to call first](docs/screenshot.jpg)

The government has already built help for paddy straw: subsidised machines at custom hiring centres, Haryana's ₹1,200-an-acre incentive, and straw buyers. Kanak gets that help to each farmer before their wheat-sowing deadline.

How it works:
1. Rank every field by how likely it is to burn in the next 72 hours.
2. Message those farmers first, in Hindi on WhatsApp, and read their replies.
3. Book the nearest machine or buyer.
4. Release the incentive only when Sentinel-2 shows no burn scar.

## Run it

```
npm install
npm run dev          # web on http://localhost:5173, API on :8787
```

The API reads `.env.local`; see `.env.example`.
- **Without the language-model keys:** the chat uses the keyword parser.
- **Without the FIRMS key:** only the live-fires endpoint is off.

## Numbers that hold (2025 season, demo window)

| | | Source |
|---|---|---|
| Acres that burned | 28,345 | Sentinel-2 burn scars, 33 passes ([data/s2/scan-2025.json](data/s2/scan-2025.json)) |
| VIIRS fires with a mapped scar within 190 m | 280 of 321 | same |
| Top 5 % of 2 km areas, share of next-72 h burning areas caught | 28.4 % (5.7× random) | [eval/backtest.md](eval/backtest.md) |
| Farmer replies read correctly by the language model | 39 of 40, days 11 of 11 | [eval/replies.md](eval/replies.md) |
| Acres Kanak would have reached first | 14,349 | simulation on the real season (see [docs/judge-faq.md](docs/judge-faq.md)) |

## Where things are

- **`data-pipeline/`:** fetches and processes real data:
  - OpenStreetMap
  - NASA FIRMS
  - Open-Meteo
  - Sentinel-2 cache, burn scan and field checks
  - model training
- **`data/`:** the processed data the app ships with. Raw FIRMS files and the Sentinel-2 band cache are re-fetchable and are not committed.
- **`src/core/`:** shared by the app and the scripts:
  - the world
  - the season
  - risk
  - satellite rules
  - messages
- **`src/map/`:** the canvas survey map.
- **`src/screens/`, `src/ui/`:** the six screens.
- **`server/`:** the Hono API (reply reader, today's fires).
- **`docs/`:**
  - `DECISIONS.md`
  - `demo-script.md`
  - `judge-faq.md`
- **`tests/`:** `npm test` (unit, Vitest) and `npm run test:e2e` (the demo's golden path in Chrome, Playwright; needs the dev servers or starts them).

## Licence

Copyright (c) 2026 Kartik Upadhayay. All rights reserved. This code is public for viewing and evaluation only; see [LICENSE](LICENSE). Please ask before reusing any part of it.
