# Kanak (कनक)

The government has already built help for paddy straw: subsidised machines at custom hiring centres, Haryana's ₹1,200-an-acre incentive, and straw buyers. Kanak gets that help to each farmer before their wheat-sowing deadline.

How it works:
1. Predict which fields are most likely to burn in the next 72 hours.
2. Message those farmers first, in Hindi.
3. Book them the nearest machine or buyer.
4. Let a Sentinel-2 check confirm the field was not burnt, which releases the incentive.

## Run it

```
npm install
npm run dev:web      # http://localhost:5173
```

## Where things are

- `data-pipeline/`: fetches real data (OpenStreetMap today; NASA FIRMS, Open-Meteo and Sentinel-2 next).
- `data/`: the fetched data, with sources.
- `src/core/`: the world, the season simulation, the risk score and the messages. Pure TypeScript, also used by scripts.
- `src/map/`: the canvas survey-map renderer.
- `src/screens/`, `src/ui/`: the screens.
- `docs/plan.md`: the build plan. `docs/DECISIONS.md` records every ruling.

Villages, canals, roads, the state line and the Verbio plant are real. Farms, owners, machines and replies are simulated.
