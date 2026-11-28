# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zengyuyan9527/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zengyuyan9527/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks the pre-token protocols of a sealed DefiLlama snapshot by what their launch would be worth, and tells a reader how to farm each one. It reads the snapshot, fits its own value model from the snapshot's live protocols, and writes a static dashboard: the board, a detail view for every protocol, and the steps to farm it.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

`main.ts` (Node 22, standard library only) reads `snapshot.json`, writes `board.json` and `data.js` to the output directory, copies `dashboard/` and `screenshots/`, and writes `dossier.json` with the vendored make.fun library. It runs twice and writes the same bytes both times. Open `out/dashboard/index.html` to see the board.

## The model (radar-2)

Implied value is an expected value, fitted from the snapshot itself — no protocol name is special-cased:

- **FDV** = exp(a + b × ln(TVL) + category shift), where a and b are the least-squares fit of ln(market cap) on ln(TVL) over the live protocols that record a market cap, and the category shift is each category's median residual, shrunk toward zero.
- **growth** = 1 + clamp(change_7d, −60, 120) / 100 × 0.5.
- **odds** = P(launch), the share of protocols that record a token, by category and age bucket, shrunk up the ladder cell → category → age → whole snapshot.
- **implied** = round(FDV × growth × odds).

The board covers every protocol the snapshot's own watchlist rule keeps: the 40 watchlist protocols plus every other pre-token protocol below the floor that is not a wrapped, staked or bridged product of a token that already trades — 198 rows in all. The live-token protocols (416) are set aside with their market caps, and the 144 excluded pre-token protocols are listed with their reasons, so all 758 protocols in the snapshot are accounted for.

## Validation

The fit, the category shifts and the odds are re-derived leaving one live protocol out at a time, and the predicted market cap is scored against the real one, over all 128 live protocols that record a market cap. The dashboard states the result next to the flat 0.25× TVL baseline it is compared with. TVL alone explains about a fifth of the variation in token values, which is why the board is a ranking, not a price target.

## Farm plans

Each protocol gets six concrete steps with what they cost and how long they take, plus its economics: the capital deployed, the gas burned, the hours spent, the expected airdrop value for one farmer, and the net dollars per hour, with a FARM / THIN / SKIP verdict. The economics assume a launch airdrops 5% of its value to farmers and the farmer base grows with TVL at about $10,000 of TVL per farmer; the arithmetic is shown for every protocol, so the verdict can be re-derived. A large protocol can rank high on implied value and still be SKIP: its farmer base is large, so one farmer's share is small and the gas eats it.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
