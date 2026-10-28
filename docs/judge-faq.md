# Judge FAQ

**Where does all the straw go? There aren't enough buyers.**
Where a buyer has room, the straw is baled and sold. Here that is the Verbio CBG plant at Bhutal Kalan, built for about 300 t of straw a day. Everywhere else Kanak books a Super Seeder, so the straw goes back into the soil. Either way the field doesn't burn. In the demo the buyer is full by early November and most fields go to Super Seeders, which is the real picture.

**Doesn't the government already have an app for this?**
Yes. i-Khet and Unnat Kisan list machines; CEEW found about 1 % of farmers use i-Khet. A2P runs a Punjabi chatbot; BiofuelCircle and KisanDeals connect straw sellers and buyers. Kanak doesn't replace any of them. What's new is the combination:
- reaching the farmer first, ranked by who is about to run out of time
- in their language, on WhatsApp
- booking whatever facility is nearest
- a satellite check that releases the incentive

**Is the satellite data free? Can anyone use it?**
Yes. NASA FIRMS needs only a free key sent to an email. Sentinel-2 is open through Copernicus; we read it from Earth Search on AWS with no key. Weather comes from Open-Meteo, maps from OpenStreetMap. The whole demo runs on free data.

**FIRMS misses evening fires. How do you know a field didn't burn?**
VIIRS passes at about 1:30 pm and many fields are lit around 5 pm, so fire counts undercount. The incentive check doesn't use fire counts. It uses Sentinel-2 burn scars at 20 m, which stay visible whatever time the field burned.

In this window, 280 of the 321 VIIRS fires of 2025 had a scar mapped within 190 m. The scar rule was tuned on burns VIIRS confirmed against ploughed fields with no fire near them: char is dark right across the infrared, while soil stays bright in SWIR1.

**A farmer can burn and plough the same day. Then what?**
That is the honest limit. A scar ploughed in within two or three days can be missed on a 2–5 day revisit. Kanak checks every pass, cross-checks VIIRS, and waits ("can't tell yet") rather than guessing. A farmer who burns and hides it is no worse off than today; one who manages the straw gets paid.

**How good is the prediction, really?**
It was tested on the 2025 season, which it never saw. Each day it flags the top 5 % of 2 km areas, and those held 28.4 % of the areas that burned in the next 72 hours: 5.7 times what a random 5 % would catch. AUC is 0.79.

It beats "same days in past seasons" (17.6 %) and "past seasons' totals" (10.7 %). It only just beats "fires in the last three days" (27.4 %), because fire spreads through a neighbourhood and that signal is strong.

Inside the small demo window, the past-totals rule did better on 2025's few fires. We say so on the Ledger. The full table is in `eval/backtest.md`.

**Is the "14,349 acres saved" real?**
The 28,345 acres that burned without Kanak is real: Sentinel-2, 2025, this window.

What Kanak would have reached is a simulation on top of that. It assumes:
- 85 % of farmers get the message, and 75 % of those take up a booking
- a field officer makes 25 calls a day per centre, and half of those calls get accepted
- machine capacity is fixed

A burn only counts as prevented if a machine reached that field before its real burn day. Change the assumptions and the number changes; the method stays the same.

**Why Hindi and not Punjabi?**
Hindi reaches farmers on both sides of the border in this window. The message layer is template- and model-driven, so adding Punjabi (Gurmukhi) is a translation job, not a rebuild.

**What does Kanak cost a farmer?**
Nothing. Kanak is a messaging and booking layer. The machine is rented at the custom hiring centre's subsidised rate. Haryana pays ₹1,200 an acre for straw managed without burning, and Kanak's satellite check is the proof for it. Punjab has no cash incentive today; there Kanak issues a no-burn record ready for one.

**Who runs it?**
The state agriculture department, or the district's paddy-straw cell. They already run the hiring centres, the incentive and the farmer registration. Kanak needs their farmer list (Haryana's Meri Fasal Mera Byora already holds it), machine availability from the hiring centres, and a WhatsApp Business number.

**What's real in the demo and what's simulated?**
- **Real:**
  - villages, roads, canals and the state line
  - the buyer
  - fire detections, 2020–2026
  - weather
  - the 2025 harvest and burn of each patch of land from Sentinel-2
  - the risk model and its test
  - the satellite checks on the Verify screen
- **Simulated:**
  - farm boundaries and owners
  - machine centres
  - who answers a message, and when the machine reaches each field

The How it works screen lists each one with its source.
