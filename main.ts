/**
 * BTC 24h strategy.
 *
 * Core trend hold + clip scalping + grid/pace sell.
 *
 * Params:
 *   - grid sell 0.63%
 *   - pace gate +8bps
 *   - pace gap 32
 *   - core 600
 *   - trail 200bps
 *   - clip 35/25/12
 *   - band 950/200
 *   - max pos 950
 *   - slippage 150
 */
import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const QUOTE_SCALE = 6n;
const USDC = 1_000_000n;
const MIN_ORDER = 100n * USDC;
const BPS = 10_000;
const BPS_BIG = BigInt(BPS);

const GRID_SELL_BPS = 63;
const GRID_BUY_BPS = 30;
const PACE_GATE_BPS = 8;
const PACE_GAP = 32;
const TREND_FAST = 20;
const TREND_SLOW = 60;
const CORE_FAST_BPS = 10;
const CORE_SLOW_BPS = 0;
const EFF_WINDOW = 60;
const EFF_MIN = 0.15;
const CORE_TARGET = 600n * USDC;
const CORE_ADD_BPS = 30;
const CORE_TRAIL_BPS = 200;
const CORE_COOLDOWN = 0;
const CLIP_TARGET_BPS = 35;
const CLIP_STOP_BPS = 25;
const CLIP_TIME = 12;
const MAX_POS = 950n * USDC;
const GRID_SELL_NOTIONAL = 110n * USDC;
const GRID_MIN_POS = 500n * USDC;
const GRID_EFF_MAX = 0.3;
const GRID_ANCHOR_AGE = 5;
const PACE_HIGH = 950n * USDC;
const PACE_LOW = 200n * USDC;
const SLIPPAGE_BPS = 150;
const RET_SHORT = 10;
const CLOSES_CAP = 181;
const CORE_EXIT_SEQ_INIT = -1_000_000;

type PendingKind = 'core-start' | 'core-add' | 'core-exit' | 'grid-buy' | 'grid-sell' | 'pace-buy' | 'pace-sell' | 'clip-exit';

interface Clip {
  qty: bigint;
  entryPrice: bigint;
  entrySeq: number;
}

class Strategy {
  private readonly closes: bigint[] = [];
  private readonly pending = new Map<string, PendingKind>();
  private serial = 0;
  private lastTradeSeq = 0;
  private anchorPrice = 0n;
  private anchorSeq = 0;
  private coreActive = false;
  private corePeak = 0n;
  private lastCoreAdd = 0n;
  private coreExitSeq = CORE_EXIT_SEQ_INIT;
  private clip: Clip | null = null;

  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    const bar = batch.bars.find((item) => item.symbol === SYMBOL);
    if (bar === undefined) {
      this.processFills(batch);
      return [];
    }

    if (this.closes.length === 0) {
      this.lastTradeSeq = batch.seq;
    }
    const close = BigInt(bar.c);
    this.closes.push(close);
    if (this.closes.length > CLOSES_CAP) this.closes.shift();

    this.processFills(batch);
    const pos = state.positions.get(SYMBOL);
    const qty = pos?.qty ?? 0n;
    const positionValue = state.value(SYMBOL, qty, close);
    const ret10 = this.change(RET_SHORT);
    const retFast = this.change(TREND_FAST);
    const retSlow = this.change(TREND_SLOW);
    const efficiency = this.efficiencyRatio();

    if (this.coreActive && close > this.corePeak) this.corePeak = close;
    if (this.pending.size > 0) return [];

    if (this.coreActive && qty > 0n && this.corePeak > 0n &&
        close * BPS_BIG <= this.corePeak * BigInt(BPS - CORE_TRAIL_BPS)) {
      return [this.sellAll(state, qty, 'core-exit')];
    }

    if (this.clip !== null && qty > 0n) {
      const targetHit = close * BPS_BIG >= this.clip.entryPrice * BigInt(BPS + CLIP_TARGET_BPS);
      const stopHit = close * BPS_BIG <= this.clip.entryPrice * BigInt(BPS - CLIP_STOP_BPS);
      const timeHit = batch.seq - this.clip.entrySeq >= CLIP_TIME;
      if (targetHit || stopHit || timeHit) return [this.sellClip(state, qty)];
    }

    const coreReady = !this.coreActive && batch.seq - this.coreExitSeq >= CORE_COOLDOWN &&
      retFast !== null && retSlow !== null && efficiency !== null &&
      efficiency > EFF_MIN &&
      close * BPS_BIG > retFast * BigInt(BPS + CORE_FAST_BPS) &&
      close * BPS_BIG > retSlow * BigInt(BPS + CORE_SLOW_BPS);
    if (coreReady) {
      const gap = CORE_TARGET > positionValue ? CORE_TARGET - positionValue : 0n;
      if (gap >= MIN_ORDER) {
        const amount = this.buyAmount(state, positionValue, gap);
        if (amount >= MIN_ORDER) return [this.buy(amount, 'core-start')];
      }
      if (qty > 0n) {
        this.coreActive = true;
        this.corePeak = close;
        this.lastCoreAdd = close;
      }
    }

    if (this.coreActive && this.lastCoreAdd > 0n &&
        close * BPS_BIG >= this.lastCoreAdd * BigInt(BPS + CORE_ADD_BPS) &&
        positionValue + MIN_ORDER <= MAX_POS) {
      const amount = this.buyAmount(state, positionValue, MIN_ORDER);
      if (amount >= MIN_ORDER) return [this.buy(amount, 'core-add')];
    }

    if (this.coreActive && efficiency !== null && this.anchorPrice > 0n) {
      const anchorAge = batch.seq - this.anchorSeq;
      if (close * BPS_BIG >= this.anchorPrice * BigInt(BPS + GRID_SELL_BPS) &&
          positionValue > GRID_MIN_POS && efficiency < GRID_EFF_MAX && anchorAge >= GRID_ANCHOR_AGE) {
        return [this.sellNotional(state, qty, GRID_SELL_NOTIONAL, 'grid-sell')];
      }
      if (close * BPS_BIG <= this.anchorPrice * BigInt(BPS - GRID_BUY_BPS) &&
          positionValue + MIN_ORDER <= MAX_POS) {
        const amount = this.buyAmount(state, positionValue, MIN_ORDER);
        if (amount >= MIN_ORDER) return [this.buy(amount, 'grid-buy')];
      }
    }

    if (batch.seq - this.lastTradeSeq >= PACE_GAP) {
      if (positionValue > PACE_HIGH) {
        return [this.sellNotional(state, qty, GRID_SELL_NOTIONAL, 'pace-sell')];
      }
      if (positionValue < MAX_POS && ret10 !== null &&
          close * BPS_BIG > ret10 * BigInt(BPS + PACE_GATE_BPS)) {
        const amount = this.buyAmount(state, positionValue, MIN_ORDER);
        if (amount >= MIN_ORDER) return [this.buy(amount, 'pace-buy')];
      } else if (positionValue > PACE_LOW) {
        return [this.sellNotional(state, qty, GRID_SELL_NOTIONAL, 'pace-sell')];
      }
    }

    return [];
  }

  private processFills(batch: Batch): void {
    for (const fill of batch.fills) {
      const kind = this.pending.get(fill.client_id);
      if (kind === undefined) continue;
      this.pending.delete(fill.client_id);
      if (fill.status !== 'filled') continue;

      const price = BigInt(fill.price);
      const filledQty = BigInt(fill.qty);
      this.lastTradeSeq = batch.seq;
      this.anchorPrice = price;
      this.anchorSeq = batch.seq;

      if (kind === 'core-start') {
        this.coreActive = true;
        this.corePeak = price;
        this.lastCoreAdd = price;
      } else if (kind === 'core-add') {
        this.coreActive = true;
        this.lastCoreAdd = price;
      } else if (kind === 'core-exit') {
        this.coreActive = false;
        this.corePeak = 0n;
        this.lastCoreAdd = 0n;
        this.coreExitSeq = batch.seq;
        this.clip = null;
      } else if (kind === 'pace-buy') {
        this.clip = { qty: filledQty, entryPrice: price, entrySeq: batch.seq };
      } else if (kind === 'clip-exit') {
        this.clip = null;
      } else if ((kind === 'grid-sell' || kind === 'pace-sell') && this.clip !== null) {
        this.clip.qty = this.clip.qty > filledQty ? this.clip.qty - filledQty : 0n;
        if (this.clip.qty === 0n) this.clip = null;
      }
    }
  }

  private change(bars: number): bigint | null {
    const n = this.closes.length;
    if (n <= bars) return null;
    return this.closes[n - 1 - bars]!;
  }

  private efficiencyRatio(): number | null {
    if (this.closes.length < EFF_WINDOW + 1) return null;
    let path = 0;
    for (let i = this.closes.length - EFF_WINDOW; i < this.closes.length; i++) {
      path += Math.abs(Number(this.closes[i]!) - Number(this.closes[i - 1]!));
    }
    if (path === 0) return 0;
    const net = Math.abs(Number(this.closes[this.closes.length - 1]!) - Number(this.closes[this.closes.length - 1 - EFF_WINDOW]!));
    return net / path;
  }

  private buyAmount(state: BarsState, positionValue: bigint, desired: bigint): bigint {
    const room = MAX_POS > positionValue ? MAX_POS - positionValue : 0n;
    const weightRoom = state.weightRoom(SYMBOL);
    return [desired, state.cash, room, weightRoom].reduce((minimum, value) => value < minimum ? value : minimum);
  }

  private buy(amount: bigint, kind: PendingKind): OrderInput {
    return {
      side: 'buy',
      symbol: SYMBOL,
      notional_quote_units: amount,
      max_slippage_bps: SLIPPAGE_BPS,
      client_id: this.clientId(kind),
    };
  }

  private sellNotional(state: BarsState, positionQty: bigint, notional: bigint, kind: PendingKind): OrderInput {
    const qty = this.quantityForNotional(state, notional);
    return this.sellQty(positionQty, qty, kind);
  }

  private sellAll(_state: BarsState, positionQty: bigint, kind: PendingKind): OrderInput {
    return this.sellQty(positionQty, positionQty, kind);
  }

  private sellClip(state: BarsState, positionQty: bigint): OrderInput {
    if (this.clip === null || this.clip.qty === 0n || this.clip.qty >= positionQty) {
      return this.sellQty(positionQty, positionQty, 'clip-exit');
    }
    const targetQty = this.quantityForNotional(state, GRID_SELL_NOTIONAL);
    return this.sellQty(positionQty, targetQty, 'clip-exit');
  }

  private sellQty(positionQty: bigint, requestedQty: bigint, kind: PendingKind): OrderInput {
    const qty = requestedQty >= positionQty ? positionQty : requestedQty;
    return {
      side: 'sell',
      symbol: SYMBOL,
      qty,
      max_slippage_bps: SLIPPAGE_BPS,
      client_id: this.clientId(kind),
    };
  }

  private quantityForNotional(state: BarsState, notional: bigint): bigint {
    const price = state.close(SYMBOL);
    const symbol = state.symbols.get(SYMBOL);
    if (price === null || symbol === undefined || price <= 0n) return 0n;
    const numerator = notional * 10n ** BigInt(symbol.qty_scale + symbol.price_scale);
    const denominator = price * 10n ** QUOTE_SCALE;
    return (numerator + denominator - 1n) / denominator;
  }

  private clientId(kind: PendingKind): string {
    const id = `${kind}-${this.serial++}`;
    this.pending.set(id, kind);
    return id;
  }
}

const strategy = new Strategy();
await runBars({ onBatch: (state, batch) => strategy.onBatch(state, batch) });
