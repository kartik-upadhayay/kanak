# Backtest: the 72-hour burn-risk model

Trained on the 2021, 2022, 2023, 2024 seasons; tested on 2025, which the model never saw. Unit: a 0.02° cell (about 2 × 2 km) on one day, 1 Oct to 56 days later. A cell counts as burning if VIIRS sees at least one fire in it within the next 72 hours (detections thinned to one per 375 m pixel per day).

Every day the 22,343 farmed cells of the belt are ranked and the top 5 % are flagged. Recall is the share of all burning cells that were flagged; precision is the share of flagged cells that burned.

| Ranking | Recall, top 5 % | Precision, top 5 % | Recall in the demo window |
|---|---|---|---|
| Kanak model | 28.4 % | 24.9 % | 25.8 % |
| Past seasons' totals only | 10.7 % | 9.4 % | 30.0 % |
| Same days in past seasons only | 17.6 % | 15.4 % | 29.0 % |
| Fires in the last 3 days only | 27.4 % | 24.0 % | 13.9 % |

Model AUC on 2025: 0.795 (sampled pairs).

Weights (standardised features):

- hist: 0.357
- histNbr: -0.330
- histNow: 0.336
- histNowNbr: 0.463
- rec1: 0.207
- rec3: 0.130
- recNbr3: 0.648
- recWide7: 0.318
- cum: 0.089
- t: 0.759
- t2: -0.884
- rainPast3: 0.040
- rainNext3: -0.211
- rhNext3: -0.133
- windNext3: -0.018

Caveat: the test uses the weather that actually happened in place of a forecast, so the weather terms are a little better than they would be live.
