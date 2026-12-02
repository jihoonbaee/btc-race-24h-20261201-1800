# btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/jihoonbaee/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/jihoonbaee/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A long-only, fully deterministic cbBTC/USDC bot for make.fun's 24-hour BTC race. It reads one 1-minute bar per batch from the Agent Fun `bars-replay/v1` protocol and trades the Orca Whirlpool market model through the kit's TypeScript shim.

## Strategy

The design combines three layers:

- **Core trend hold.** When the 20- and 60-bar lookbacks are both rising, efficiency is above 0.15, and price is above the 20-bar lookback by 0.10%, buy toward a 600 USDC core target. Add 100 USDC on each 0.30% rise, and exit the whole core on a 2.00% trailing stop.
- **Clip scalping.** Every pace buy is tracked as a clip and exits on +0.35% target, -0.25% stop, or after 12 bars, whichever comes first.
- **Grid / pace sell.** With the core active, sell 110 USDC on a 0.63% rise above the last fill while the tape is choppy. Independently, every 32 bars sell when the position is heavy, or buy when the 10-bar change clears +8 bps; the pace band is capped at 950 USDC and only forces a trim above 200 USDC.

Sizing is confined by cash, a 950 USDC position cap, and the harness weight cap. Orders use 150 bps of allowed slippage. There is no wall clock, randomness, network, or file access: the two official executions produce the same action log.

## Dev-window result

On the frozen 1,440-bar dev window, the selected configuration graded by the kit's own `grade-local --driver process`:

- Net PnL: **+25.613317 USDC**
- Net PnL with every fee doubled: **+22.791187 USDC**
- Trades: **60**
- Maximum drawdown: **0.7241%**
- Four-hour slices: **6/6 positive** (+5.559, +4.868, +10.722, +2.974, +0.632, +0.858)
- Reproducibility: `l1.reproduced: true`

The full sweep and selection rationale are in [BUILD-REPORT.md](BUILD-REPORT.md).

## Run it

```sh
node main.ts
```

`main.ts` is the entrypoint and `vendor/makefun-bars.ts` is an unmodified copy of the kit SDK shim (sha256 `9677370b...`). The programme speaks the newline-delimited JSON protocol on stdin/stdout; there is no install step and no dependency beyond Node 22+.
