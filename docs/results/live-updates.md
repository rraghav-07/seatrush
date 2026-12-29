# Live seat updates measured

From the `Measured:` line of `npm test` (`server/test/m7.test.js`), recorded on 30 December 2026.

One user held a seat in each of 30 events, one after another. A second user's connection was watching. Each time runs from sending the hold request until the `seat:update` message arrived.

| | |
|---|---|
| Holds sent | 30 |
| Updates received | 30 |
| Timed out (over 2000 ms) | 0 |
| Median | 198 ms |
| 95th percentile | 210 ms |
| Slowest | 232 ms |

**Note.** This ran from one laptop to MongoDB Atlas. The times include the hold request itself. The median is just under the 200 ms target. The 95th percentile and the slowest update are slightly above it. This is not a load test (M11): there was only one hold at a time.
