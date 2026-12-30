# Naive and atomic holds compared

Output of `npm run compare`, run on 30 December 2026.

```
Measured on 30/12/2026, 3:58:50 am: 50 rounds, 5 users per seat, Node v22.20.0

                                  naive   atomic
Seats tried                          50       50
Hold requests                       250      250
Successful holds                    248       50
Seats with a double hold             50        0
Seats nobody got                      0        0
Refused: SEAT_UNAVAILABLE             2      200
Refused: HOLD_LIMIT                   0        0
Unexpected errors                     0        0
Median time (ms)                    135      174
95% finished within (ms)            343      374
```

**Note.** This ran from one laptop to MongoDB Atlas. It is not the k6 load test (M11), so do not compare these times with the targets in section 13 of the project brief.
