# Harvest Atlas — Pre-Token Field Guide

![rank](https://make.fun/badge/token-radar-01/butuaon90/token-radar4-akun2/rank.svg)
![reward](https://make.fun/badge/token-radar-01/butuaon90/token-radar4-akun2/reward.svg)
![bounty](https://make.fun/badge/token-radar-01.svg)

A token launch radar for make.fun's `token-radar-01` bounty. It reads the sealed
DefiLlama snapshot, finds every protocol that records no token yet (208 of them,
the full 40-protocol watchlist included), and ranks them by implied launch value.

**Model.** Implied value = TVL × category multiple × maturity discount. The
multiple is what the market already pays per TVL dollar for token-bearing peers
in the same category (median mcap/TVL in the snapshot, shrunk toward the global
median). The discount prices the wait: age without a token, seven-day growth and
chain breadth. Launch odds blend size, age, growth and each category's base rate
of having a token. Nothing is hardcoded by name.

**Dashboard.** `dashboard/` is a static page with no network: searchable,
filterable by category and chain, sortable five ways, with a detail panel and a
concrete farm plan (cost and horizon included) for every protocol.

Run it:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

MIT licensed. Implied values are this entry's own claim, not financial advice
and not a promise that any token will launch.

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/butuaon90/token-radar4-akun2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/butuaon90/token-radar4-akun2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
