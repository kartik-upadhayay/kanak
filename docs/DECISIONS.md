# Decisions

Every ruling that shapes Kanak, newest last. The plan is in [plan.md](plan.md).

## 28 Oct 2026: set-up and the first screens

### Decided by Kartik
- **Name: Kanak.** It means wheat (kanak) in Punjabi and Haryanvi, and कनक means gold in Hindi, so the story is "straw into gold".
- **Look: Hallmark's Furrow theme.** No navy, no dark UI, no Inter, no teal.
- **Language: Hindi and English.** The farmer's messages default to Hindi.
- **Schedule:** no hackathon date yet. Build it fully, then make the submission kit (PDF, deck, video).

### Decided by me
These are open to his override.

**The demo window: Lehragaga and Khanauri (Sangrur, Punjab) across the state line to the Guhla–Kaithal side (Haryana).**
- Box: 29.78–30.00° N, 75.84–76.32° E.
- It holds 152 OpenStreetMap villages: 107 in Punjab and 45 in Haryana.
- The west edge was widened to take in a real straw buyer: the Verbio CBG plant at Bhutal Kalan. Its design intake is about 300 t of straw a day ([Tribune](https://www.tribuneindia.com/news/indias-biggest-bio-energy-plant-begins-ops-tomorrow-in-lehragaga-441962), [Renewable Watch](https://renewablewatch.in/2024/01/30/taking-action-cbg-helps-address-the-issue-of-stubble-burning-in-punjab/)). That figure is a design figure, not the current rate, and the UI says "built for".
- The window is provisional until the 2024–25 VIIRS fire counts confirm it (needs the FIRMS key).

**Both states, honestly.**
- Haryana fields show the real ₹1,200/acre incentive.
- Punjab fields show a "no-burn record", because Punjab has no cash incentive today.

**Real versus simulated.**
- Real: villages, canals, roads, rail and the state line (OSM), and the buyer.
- Simulated: farms, owners, machines and replies. Names are random pairings of common regional names, so nobody is a real person.
- The map says this in a note under the rail.

**The killa grid.** Each village gets its own consolidation grid:
- A killa is 67 × 60 m, one acre (40 × 36 karam). A murabba is 5 × 5 killas.
- Each grid is rotated ±14°, clipped to the area nearer that village than any other, and kept off village cores, rivers, canals and main roads.
- Result: 256,984 killas and 96,726 farms, with a median holding of about 2.2 acres (0.9 ha). It builds in about 0.2–0.4 s.

**The season simulation.** Day 0 is 1 Oct 2025, and the sowing deadline is day 45 (15 Nov, from PAU). Both policies run on the same draws:
- **Without Kanak:** farmers who already use machines book them first-come-first-served. The rest burn once their patience runs out.
- **With Kanak:**
  - every farmer is messaged at harvest (85% reach, 75% accept)
  - the call-first list gets a phone call the day before a likely burn (50% accept)
  - machines go to the nearest deadline first

  At the current settings, 14.7% of acres burn without Kanak and 2.7% with it. These are **simulated** figures. Phase 1 calibrates the without-Kanak rate against the area actually burnt in 2025 before any number goes into a pitch.

**The risk score, v0, is rule-based on what Kanak can observe:**
- how long the straw has lain
- days left to sow
- whether a machine is booked
- the village's burn history

  The history term is simulated until the FIRMS counts arrive. The UI marks it "(sim)".

**No Supabase.** The world is built in the browser from about 670 KB of OSM JSON, so there is no free-tier pause before a demo.

### Hallmark run
- Theme Furrow at app scope (`theme.mjs scaffold furrow --scope app`).
- sloplint static tier: 0 FAIL, 0 REFLEX, 0 WARN across 10 files.
- The render tier has not run, because puppeteer-core is not installed.
- The skill's files came with Windows line endings, which broke its header parser; they were converted to LF.

## 28 Oct 2026 (later): real data in, and what it showed

**NASA FIRMS key received.**
- VIIRS detections fetched for the belt (73.8–77.6 E, 28.8–32.6 N), 25 Sep–30 Nov of 2020–2025, plus 2026 to date. Archive data for past seasons, near-real-time for 2026.
- Thinned to one detection per 375 m pixel per day. The belt totals (168k in 2020, 182k in 2021, then 29k in 2025) follow the official decline.
- Official state counts (Punjab 5,114 in 2025) are lower because CREAMS counts differently. Never quote our counts as "official fires".

**The window stays.**
- It ranks 195 of 775 same-size border windows by 2024–25 detections: 1,329 against a median of 579.
- The top windows are wholly inside Punjab, so this window is the strongest one that also crosses the state line.

**The 72-hour model is modest, and that is how it gets pitched.**
- Logistic regression on 2 km cells, trained on 2021–24 and tested on 2025.
- Top-5% recall: 28.4%, against 27.4% for "fires in the last 3 days", 17.6% for "same days in past seasons" and 10.7% for "past totals". AUC is 0.795.
- The pitch line is "5.7× better than random at the same effort", not "AI predicts fires". Inside the window the past-totals baseline does better on 2025's few fires (324); the Ledger says so.

**Sentinel-2 burn scars.**
- The first rule (an NBR drop to ≤ 0.03 with dark NIR) mistook ploughed fields for burns: 81,000 "burnt" acres on 2 Nov alone.
- Probing VIIRS-confirmed burns against collapses with no fire nearby separated them clearly:
  - burns: NIR 0.09, NBR −0.27, flat SWIR (SWIR1 − SWIR2 ≈ 0.01)
  - ploughed or watered soil: NIR 0.23, NBR −0.04, SWIR gap 0.04
- The rule is now drop ≥ 0.15, NBR ≤ −0.10, NIR ≤ 0.16 and SWIR gap ≤ 0.03 (`src/core/verify/rules.ts`).
- 2 Nov still adds about 27,000 acres after an 8-day cloud gap. Crops show green fields turning to dark-maroon scars, VIIRS saw 128 detections in those days, and VIIRS misses evening burns. So I read it as the real late-October peak.
- Earth Search flags `boa_offset_applied`. Applying the −0.1 offset again makes dark pixels negative, so the reader skips it.

**The seasons are grounded on that truth.**
- Each farm takes its real harvest day, and burns if 35% or more of its land scarred.
- "Without Kanak" therefore is 2025 as the satellite saw it.
- "With Kanak" replays the season. A real burner is saved only if Kanak's message (85% reach, 75% accept) or call (25 calls per centre per day, chosen by Kanak's own priority, 50% accept) gets them a machine before the real burn day.
- Where the cut and the burn fall between two looks, the cut is placed midway.

**Emission factors** vary widely between studies. The Ledger uses 1,460 kg CO₂ and 8.3 kg PM2.5 per tonne of straw and labels both rows as estimates.

**New screens.**
- Dispatch: one sector per machine, so routes stay compact.
- Ledger: chart colours validated with the dataviz script. The green/ochre pair passes CVD; its contrast WARN is covered by end labels and the table.
- How it works.
- Verify: real Sentinel-2 checks, with verdicts that follow the season clock.

## 28 Oct 2026 (evening): grounding, kit and clean-up

- **Burn rule tightened** after November crops showed ploughed brown soil passing the first three tests: a SWIR1 ceiling of 0.19 was added (char is dark across the whole infrared; soil stays bright in SWIR1). Window result: 27,947 scar acres of 145,340 harvested; 280 of 321 VIIRS fires have a scar within 190 m.
- **Grounded seasons.** Without Kanak is 2025 as Sentinel-2 saw it (28,345 acres burnt by farm count). With Kanak, a real burner is saved only if a message or a priority-ranked call gets a machine there before the real burn day: 13,996 acres burnt, 14,349 reached first. Machines are never the bottleneck in this window; the saving comes from reach, so the reach assumptions (85 % / 75 % / 25 calls a day / 50 %) are stated wherever the number appears.
- **Reply reader** evaluated on 40 replies: 39/40 choices, 11/11 days, median 1.1 s (Gemini); the keyword parser scores 30/40 offline. Gemini's free tier allows about 15 requests a minute, so the eval runs at a 4.5 s pace.
- **Verify screen** shows nine real field checks with true-colour chips; the verdict follows the season clock and never guesses through cloud.
- **Kit built** in `Startup/submission/Kanak`: 4-page PDF, 9-slide deck with notes, 55.2 s video, with sources and a README in `_src`.
- **Book machine** now opens the farmer's thread with the Super Seeder already chosen; the card itself stays as the replay computed it.
- **Vercel files** (`api/index.ts`, `vercel.json`) are prepared; nothing is deployed until Kartik says so.
- Phone-width overflow on Ledger and How fixed (content grids sized to their widest child); the chart drops end labels under 560 px.
