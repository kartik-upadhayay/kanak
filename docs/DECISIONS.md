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
