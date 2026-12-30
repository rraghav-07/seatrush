# Live seat updates measured

From the `Measured:` line of `npm test` (`server/test/m7.test.js`). Both runs were recorded on 30 December 2026: the first after group C, the second after group D.

One user held a seat in each of 30 events, one after another. A second user's connection was watching. Each time runs from sending the hold request until the `seat:update` message arrived.

| | Run 1 | Run 2 |
|---|---|---|
| Holds sent | 30 | 30 |
| Updates received | 30 | 30 |
| Timed out (over 2000 ms) | 0 | 0 |
| Median | 198 ms | 208 ms |
| 95th percentile | 210 ms | 237 ms |
| Slowest | 232 ms | 240 ms |

**Note.** Both runs were from one laptop to MongoDB Atlas. The times include the hold request itself. The target is 200 ms. The median was just under it in run 1 and slightly above it in run 2. The 95th percentile and the slowest update were above it in both. This is not a load test (M11): there was only one hold at a time.
