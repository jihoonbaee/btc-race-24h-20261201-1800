# Build report — btc-race-24h-20261201-1800

## Summary

The entry is a long-only cbBTC/USDC bot built on the kit's `bars-replay/v1` shim. All variants were graded with the kit's own official command:

```sh
node cli/makefun.mjs grade-local --kit . --bot <variant-dir> --driver process --worktree --json
```

Each `grade-local` run executes the bot twice; every selected grade reports `l1.reproduced: true`. Variant discovery used a tokenised copy of the proven 4h entry-2 design (`GRID_SELL_BPS`, `PACE_GATE_BPS`, `PACE_GAP`, `TREND_FAST/SLOW`, `CORE_*`, `CLIP_*`, `MAX_POS`, `PACE_HIGH/LOW`, `SLIPPAGE_BPS`). 278 graded variant snapshots are cached under `.work/variants/`.

Selection criteria, in order:

1. Dev net PnL above zero after every fee.
2. Fee-2x net PnL above zero.
3. Majority of the six 4-hour slices positive; for the 24h race, slice robustness was weighted above raw dev PnL.
4. Low maximum drawdown.
5. At least 20 trades.

## Selected configuration

`g_base` (installed at the workdir root as `main.ts`):

| Parameter | Value |
|---|---|
| Grid sell trigger | +0.63% above last fill |
| Grid buy trigger | -0.30% below last fill |
| Grid sell size | 110 USDC |
| Pace gate | 10-bar change > +8 bps |
| Pace gap | 32 bars |
| Pace band | high 950 / low 200 USDC |
| Trend lookbacks | 20 / 60 bars, core fast +10 bps, slow >0 |
| Efficiency filter | 60-bar, > 0.15 |
| Core target | 600 USDC |
| Core add | +30 bps, 100 USDC steps |
| Core trailing stop | 200 bps |
| Clip exit | +35 bps target / -25 bps stop / 12 bars |
| Max position | 950 USDC |
| Max slippage | 150 bps |

### Why this configuration

`g_base` is the only high-PnL family that is positive in **all six** 4-hour dev slices while keeping drawdown under 1% and trading 60 times. Higher raw-PnL variants were rejected: `h_gate5` (+27.125) and `g_clip35_30` (+26.735) each lose money in the fifth 4-hour slice and carry about 1.0% drawdown; `c2_gsellnot75` (+27.032) and `d_gsellnot75` (+26.835) have the best 2x-fee numbers but only 4/6 positive slices with a roughly -4.7 slice. For a 24-hour race, the 6/6 slice profile and 0.72% drawdown were preferred over a few extra dev dollars.

## Sweep table

All figures are dev-window USDC; `+4h` counts positive four-hour slices out of six.

| Variant | Key change | Net | Fee 2x | Trades | Max DD | +4h | Min 4h |
|---|---|---:|---:|---:|---:|---:|---:|
| `gap11` | starting 4h family | +3.661 | -2.678 | 135 | 2.034% | 4/6 | -13.467 |
| `clip35_25` | clip target 35 / stop 25 | +13.375 | +8.794 | 101 | 0.929% | 4/6 | -3.342 |
| `c2_gsellnot75` | gap 64, clip 35/25, trail 200, sell 75 | +27.032 | +25.011 | 41 | 1.581% | 4/6 | -4.533 |
| `d_gsellnot75` | gate 8, gap 64, clip 35/25, trail 200, sell 75 | +26.835 | +25.053 | 38 | 1.585% | 4/6 | -4.753 |
| `d_gap32` | gate 8, gap 32, clip 35/25, trail 200 | +21.291 | +18.232 | 64 | 0.930% | 5/6 | -1.710 |
| `f_base` | + pace band 950/200 | +24.361 | +21.539 | 60 | 0.724% | 6/6 | +0.638 |
| **`g_base`** | **+ grid sell 0.63%** | **+25.613** | **+22.791** | **60** | **0.724%** | **6/6** | **+0.632** |
| `g_clip35_30` | clip stop 30 instead of 25 | +26.735 | +23.673 | 64 | 0.997% | 5/6 | -0.712 |
| `h_gate5` | clip stop 30 + pace gate 5 | +27.125 | +24.063 | 64 | 0.997% | 5/6 | -0.712 |
| `f_max850` | position cap 850 | +18.097 | +15.120 | 61 | 0.668% | 4/6 | -0.818 |
| `f_max700` | position cap 700 | +14.444 | +11.630 | 58 | 0.568% | 3/6 | -1.109 |
| `f_core450` | core target 450 | +25.409 | +22.309 | 66 | 1.110% | 5/6 | -1.041 |
| `f_gsellnot75` | grid sell size 75 | +26.122 | +23.381 | 65 | 1.281% | 4/6 | -1.833 |
| `f_gsellnot150` | grid sell size 150 | +17.582 | +14.284 | 63 | 0.694% | 5/6 | -0.806 |
| `f_add50` | core add 50 bps | +19.261 | +16.444 | 58 | 0.683% | 4/6 | -2.013 |
| `f_trend40_120` | trend 40/120 | +20.944 | +18.126 | 59 | 0.688% | 5/6 | -0.482 |

## Grid-sell sweep (0.40–0.80%)

At the final family (clip 35/25, gap 32, gate 8, trail 200, band 950/200):

| Grid sell | Net | Fee 2x | Trades | Max DD | +4h | Min 4h |
|---:|---:|---:|---:|---:|---:|---:|
| 0.40% | +21.318 | +18.257 | 66 | 0.724% | 5/6 | -0.985 |
| 0.47% | +19.901 | +16.843 | 63 | 0.724% | 4/6 | -0.786 |
| 0.55% | +24.361 | +21.539 | 60 | 0.724% | 6/6 | +0.638 |
| **0.63%** | **+25.613** | **+22.791** | **60** | **0.724%** | **6/6** | **+0.632** |
| 0.70% | +22.041 | +19.063 | 61 | 0.724% | 4/6 | -1.136 |
| 0.80% | +22.172 | +19.195 | 61 | 0.724% | 4/6 | -1.137 |

## Pace gate and trend lengths

At the final family, pace gate 8 bps was the only gate that kept 6/6 positive slices. Gates -5, 0, 3, 5, 15 gave +22.212, +21.964, +21.342, +22.112 and +21.342 respectively, with 4-5/6 positive slices. Gate 10 at grid 0.63% also held 6/6 but scored +24.363, below gate 8.

Trend lookbacks 10/30, 20/60 and 30/90 were behaviourally identical at the final family (+24.361, 6/6). Lengthening to 40/120 reduced net to +20.944 and dropped one slice, so 20/60 was kept.

## Final official grade on the root workdir

Command:

```sh
node cli/makefun.mjs grade-local --kit . --bot /tmp/btc24-v1 --driver process --worktree --json
```

| Metric | Value |
|---|---|
| Status | `finished`, valid |
| Net PnL | **+25.613317 USDC** |
| Return | 0.025613317 |
| Fee-2x net PnL | **+22.791187 USDC** |
| Fees | 2.810825 USDC |
| Trades | 60 |
| Max drawdown | 0.7241% |
| Four-hour slices | +5.559, +4.868, +10.722, +2.974, +0.632, +0.858 (6/6) |
| Constraints | trades OK, drawdown OK, compliant |
| Reproducibility | `l1.reproduced: true` |
| `result_sha256` | `925824b0c635d710f4f13621aad3bce91b0c874001908161347dafbb2f790be9` |
| Snapshot | `1d00615b3f4b1c5f2e521fd6d588f5733fd726d3c67452cfe9ae243db082d562` |

Full grade JSON: `.work/final_grade.json`.

## Files and provenance

| File | SHA-256 |
|---|---|
| `main.ts` | `866dcc62fba5e475c57490da952b4116e03b22448314b5714656f1ba223fa834` |
| `vendor/makefun-bars.ts` | `9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8` |
| `PROGRESS.md` | checkpoint log |
| `README.md`, `LICENSE`, `BUILD-REPORT.md` | entry documentation |

Competition dataset identities: kit `dataset_sha256` `93c3a2c82e875ba479b9993b1a227de715f78d4d63c3eeaeb6643dd500b4ea4d`; bars NDJSON `387db2efe3cd539a3d4e65136a5d665eea06351fa35359a1766bfdb892591ef2` (1,440 bars, 0 gaps). The vendor shim is copied byte-for-byte from the kit SDK.

The local process driver ran Node v24.22.1 while the server's grader process names Node v26.13.1. This affects only the grader's own `result_sha256`, as the existing grades note; it does not change the entry's code or dev metrics. No commit was created in this session because `/tmp/btc24-v1` is not a git repository.
