# Demo script (3 minutes)

## Before you present

- [ ] `npm run dev` is running (web on :5173, API on :8787). Open http://localhost:5173 in a full-screen window at 1920 × 1080.
- [ ] Load the page once and wait for the map (about 3 s while 2.5 lakh killas and two seasons are built).
- [ ] Check http://localhost:5173/api/health shows `llm: true`. Without internet the chat still works on the keyword parser.
- [ ] Language: English. The season clock is at 25 Oct, with "With Kanak" on.
- [ ] Have `docs/judge-faq.md` open in another window.

## The run

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00 | Map | Nothing yet. | "This is a real 45 by 24 km stretch across the Punjab–Haryana border: Lehragaga and Khanauri in Sangrur, Guhla in Kaithal. Every village, canal and road is from OpenStreetMap, and each one-acre killa is drawn on its village's own grid." |
| 0:20 | Map | Switch to **Without Kanak**, drag the clock to **4 Nov**. | "This is 2025 as it really happened. Harvest dates and burn scars come from 33 Sentinel-2 passes. The black fields burned; the red marks are NASA's VIIRS fire detections. Note the burning in the west, around Moonak." |
| 0:40 | Map | Switch to **With Kanak**. | "Same farms, same machines, same season. The government already has the machines, the incentive and the buyer. Kanak gets them to the right field before the match." |
| 0:55 | Map | Click the top name in **Call first**. | "Every morning Kanak ranks every field: a model trained on five seasons of fire and weather data, plus what only Kanak knows: straw lying, no machine, sowing date close." |
| 1:10 | Map | **Message farmer**. Type `सुपर सीडर कितने का पड़ेगा? परसों भेज सकते हो?` and send. (Or **Book machine**, which opens the thread with the Super Seeder already chosen, as a field officer booking on the farmer's behalf.) | "The farmer gets a plain WhatsApp message in Hindi and can just write back. A language model reads it in about a second, answers only from the scheme's facts (subsidised, not free), and books the slot." |
| 1:35 | Dispatch | Click the top centre. | "Machines go to the highest priority first. Each machine works its own sector; here is the job sheet for one custom hiring centre." |
| 1:55 | Verify | Pick **Manjit Singh Gill** (burnt), then a **Clean** Haryana field. | "These are real Sentinel-2 images. This field burned on 2 November: you can see the scar sitting on the plots. This one stayed clean on two clear passes, so Haryana's ₹1,200 an acre is released. Cloud means it waits for the next pass; it never guesses." |
| 2:25 | Ledger | Drag the clock to **30 Nov**. | "In this window 28,345 acres really burned. Replaying the season with Kanak, its message, call or machine reaches 14,349 of those acres first. That part is simulated, and the screen says so. The model card is measured: on 2025, which it never saw, the top 5 % of areas held 28 % of the next three days' fires, 5.7 times random." |
| 2:50 | Any | Close. | "Kanak doesn't stop farmers from burning. It makes sure the help arrives before they have to." |

## If something goes wrong

- **The map is slow to appear.** Wait; the build runs once per load. Don't reload during the demo.
- **The chat says "Read offline by keyword".** The language model is unreachable or out of free quota. Use the quick-reply buttons (1, 2, 3); the booking and satellite messages still follow.
- **No internet at all.** Everything except the language model works offline: all data ships with the app.
- **A judge asks for live fires.** http://localhost:5173/api/fires/today returns today's VIIRS detections over the window (needs internet and the FIRMS key).
