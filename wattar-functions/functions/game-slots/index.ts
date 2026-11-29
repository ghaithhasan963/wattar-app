/**
 * Wattar Edge Function — game-slots (Slots 4x4)
 *
 * POST /functions/v1/game-slots
 * Body: { "bet_amount": number, "buy_bonus"?: boolean, "test_mode"?: boolean }
 *
 * 4 أعمدة × 4 صفوف، خطوط دفع، شراء بونص اختياري.
 * النتيجة تُحدد من جداول احتمالات مُعلنة على الخادم (RTP آمن للمنصة).
 */
import {
  authenticate,
  errorResponse,
  getSupabaseAdmin,
  HttpError,
  jsonResponse,
  parseBody,
  rateLimitByUser,
  requireIdempotencyKey,
  requireNotMaintenance,
} from '../_shared/supabase.ts';
import {
  GameContext,
  GameResult,
  assertGameAvailable,
  checkForcedOutcome,
  determineRTP,
  getBalanceGold,
  getGameConfig,
  getUserGameState,
  placeBetAndSettle,
  readTestMode,
  secureRandom,
  secureRandomInt,
  validateBetAmount,
} from '../_shared/game-engine.ts';

interface SlotsBody {
  bet_amount: number;
  buy_bonus?: boolean;
  test_mode?: boolean;
}

interface PayoutTier {
  symbol: string;
  multiplier: number;
  probability: number;
  count?: 3 | 4;
  kind?: 'line' | 'scatter' | 'bonus';
}

interface BonusBuyConfig {
  enabled: boolean;
  costMultiplier: number;
  tiers: PayoutTier[];
}

const DEFAULT_PAYLINES: number[][] = [
  [1,1,1,1],[2,2,2,2],[0,0,0,0],[3,3,3,3],[0,1,2,3],[3,2,1,0],[1,0,0,1],[2,3,3,2],[0,1,1,0],[3,2,2,3],
];
const DEFAULT_TIERS: PayoutTier[] = [
  { symbol: '🍒', multiplier: 1.5, probability: 0.04, count: 3, kind: 'line' },
  { symbol: '🍒', multiplier: 4, probability: 0.008, count: 4, kind: 'line' },
  { symbol: '🔔', multiplier: 3, probability: 0.015, count: 3, kind: 'line' },
  { symbol: '🔔', multiplier: 8, probability: 0.004, count: 4, kind: 'line' },
  { symbol: '⭐', multiplier: 5, probability: 0.008, count: 3, kind: 'line' },
  { symbol: '⭐', multiplier: 15, probability: 0.0015, count: 4, kind: 'line' },
  { symbol: '💎', multiplier: 10, probability: 0.003, count: 3, kind: 'line' },
  { symbol: '💎', multiplier: 30, probability: 0.0006, count: 4, kind: 'line' },
  { symbol: '🃏', multiplier: 5, probability: 0.003, count: 3, kind: 'scatter' },
];
const DEFAULT_BONUS: BonusBuyConfig = {
  enabled: true,
  costMultiplier: 60,
  tiers: [
    { symbol: '🍒', multiplier: 8, probability: 0.16, count: 4, kind: 'bonus' },
    { symbol: '🔔', multiplier: 20, probability: 0.08, count: 4, kind: 'bonus' },
    { symbol: '⭐', multiplier: 45, probability: 0.035, count: 4, kind: 'bonus' },
    { symbol: '💎', multiplier: 120, probability: 0.012, count: 4, kind: 'bonus' },
    { symbol: '🃏', multiplier: 25, probability: 0.04, count: 3, kind: 'scatter' },
    { symbol: '🃏', multiplier: 80, probability: 0.008, count: 4, kind: 'scatter' },
  ],
};
const DEFAULT_LOSS = ['🍋', '🍇', '🍀', '🔷'];

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return jsonResponse({}, 200);
  if (req.method !== 'POST') return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);

  try {
    const ctx = await authenticate(req);
    await requireNotMaintenance(ctx);
    await rateLimitByUser(ctx, 'place_bet', 5, 1000);
    const idempotencyKey = requireIdempotencyKey(req);
    const body = await parseBody<SlotsBody>(req);

    const supabase = getSupabaseAdmin();
    const gate = await assertGameAvailable(supabase, ctx.user_id, 'slots');
    const config = await getGameConfig(supabase, 'slots');
    const testMode = readTestMode(body, gate);

    const tiers = parseTiers(config.settings?.tiers, DEFAULT_TIERS);
    const bonusBuy = parseBonus(config.settings?.bonus_buy);
    const lossSymbols = Array.isArray(config.settings?.loss_symbols)
      ? config.settings.loss_symbols.filter((s: unknown): s is string => typeof s === 'string')
      : DEFAULT_LOSS;
    const paylines = parsePaylines(config.settings?.paylines);

    const userState = await getUserGameState(supabase, ctx.user_id);
    validateBetAmount(body.bet_amount, config, userState.bet_limit_override);

    const buyBonus = body.buy_bonus === true;
    if (buyBonus && !bonusBuy.enabled) {
      throw new HttpError(400, 'BONUS_BUY_DISABLED', 'شراء البونص غير متاح حاليًا');
    }

    const costMultiplier = buyBonus ? bonusBuy.costMultiplier : 1;
    const actualCost = Math.floor(body.bet_amount * costMultiplier);
    if (actualCost < 1) throw new HttpError(400, 'INVALID_BET', 'تكلفة الجولة غير صالحة');
    if (!testMode && userState.balance_gold < actualCost) {
      throw new HttpError(400, 'INSUFFICIENT_BALANCE', 'رصيد Coin غير كافٍ لهذه الجولة');
    }

    const activeTiers = buyBonus ? bonusBuy.tiers : tiers;
    const rtp = determineRTP(userState, config);
    const forced = buyBonus ? null : checkForcedOutcome(userState);

    let tier: PayoutTier | null = null;
    if (forced === 'win') {
      tier = pickTierByWeight(activeTiers);
    } else {
      tier = drawTier(activeTiers);
    }

    const grid = buildGrid(tier, paylines, lossSymbols);
    const winInfo = evaluateGrid(grid, paylines, tier);
    const multiplier = winInfo.totalMultiplier;
    const payout = Math.floor(body.bet_amount * multiplier);

    const gameContext: GameContext = {
      user_id: ctx.user_id,
      game_type: 'slots',
      idempotency_key: idempotencyKey,
      request_data: { buy_bonus: buyBonus, cost_multiplier: costMultiplier },
      bet_amount: actualCost,
      bet_data: { grid, paylines: winInfo.winningPaylines, buy_bonus: buyBonus, base_bet: body.bet_amount },
      test_mode: testMode,
    };
    const result: GameResult = {
      round_id: '',
      is_win: multiplier > 0,
      multiplier,
      payout,
      result: {
        grid,
        reels: grid.map((col) => col[0]), // توافق قديم
        symbol: tier?.symbol ?? null,
        buy_bonus: buyBonus,
        cost_multiplier: costMultiplier,
        winning_paylines: winInfo.winningPaylines,
        rtp_target: rtp,
      },
      forced_outcome: forced,
      rtp_applied: rtp,
    };

    const settled = await placeBetAndSettle(supabase, gameContext, result);
    const settledGrid = normalizeGrid(settled.result.grid) ?? grid;
    const settledWins = Array.isArray(settled.result.winning_paylines)
      ? settled.result.winning_paylines
      : winInfo.winningPaylines;

    const normalRtp = rtpFromTiers(tiers);
    const bonusRtp = bonusBuy.costMultiplier > 0 ? rtpFromTiers(bonusBuy.tiers) / bonusBuy.costMultiplier * 100 : 0;

    return jsonResponse({
      success: true,
      test_mode: settled.test_mode,
      round_id: settled.round_id,
      bet_id: settled.bet_id,
      grid: settledGrid,
      reels: settledGrid.map((col) => col[0]), // توافق قديم
      is_win: settled.is_win,
      multiplier: settled.multiplier,
      payout: settled.payout,
      net: settled.payout - actualCost,
      buy_bonus: buyBonus,
      cost_multiplier: costMultiplier,
      actual_cost: actualCost,
      winning_paylines: settledWins,
      promo_reward: forced === 'win',
      declared_rtp: rtp,
      odds: {
        reels: 4,
        rows: 4,
        paylines: paylines.length,
        hit_rate: round4(tiers.reduce((s, t) => s + Math.max(0, t.probability), 0)),
        tiers: tiers.map((t) => ({ symbol: t.symbol, multiplier: t.multiplier, probability: t.probability, count: t.count ?? 3, kind: t.kind ?? 'line' })),
        bonus_buy: {
          enabled: bonusBuy.enabled,
          cost_multiplier: bonusBuy.costMultiplier,
          hit_rate: round4(bonusBuy.tiers.reduce((s, t) => s + Math.max(0, t.probability), 0)),
          tiers: bonusBuy.tiers.map((t) => ({ symbol: t.symbol, multiplier: t.multiplier, probability: t.probability, count: t.count ?? 3, kind: t.kind ?? 'line' })),
          theoretical_rtp: round4(bonusRtp),
        },
        theoretical_rtp: round4(normalRtp),
        rtp,
      },
      balance_gold: await getBalanceGold(supabase, ctx.user_id),
    });
  } catch (error) {
    return errorResponse(error);
  }
});

function parseTiers(raw: unknown, fallback: PayoutTier[]): PayoutTier[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const tiers: PayoutTier[] = [];
  for (const entry of raw) {
    const t = (entry ?? {}) as Record<string, unknown>;
    const mult = Number(t.multiplier);
    const prob = Number(t.probability);
    const count = Number(t.count ?? 3);
    const kind = t.kind === 'scatter' || t.kind === 'bonus' ? t.kind : 'line';
    if (typeof t.symbol !== 'string' || !Number.isFinite(mult) || !Number.isFinite(prob) || prob <= 0 || mult < 0) continue;
    tiers.push({ symbol: t.symbol, multiplier: mult, probability: prob, count: count === 4 ? 4 : 3, kind });
  }
  return tiers.length > 0 ? tiers : fallback;
}

function parseBonus(raw: unknown): BonusBuyConfig {
  const b = (raw ?? {}) as Record<string, unknown>;
  return {
    enabled: typeof b.enabled === 'boolean' ? b.enabled : DEFAULT_BONUS.enabled,
    costMultiplier: Math.max(1, Number(b.cost_multiplier ?? b.costMultiplier ?? DEFAULT_BONUS.costMultiplier)),
    tiers: parseTiers(b.tiers, DEFAULT_BONUS.tiers),
  };
}

function parsePaylines(raw: unknown): number[][] {
  if (!Array.isArray(raw)) return DEFAULT_PAYLINES;
  const lines = raw.filter((l): l is number[] => Array.isArray(l) && l.length === 4 && l.every((n) => Number.isInteger(n) && n >= 0 && n <= 3));
  return lines.length > 0 ? lines : DEFAULT_PAYLINES;
}

function drawTier(tiers: PayoutTier[]): PayoutTier | null {
  const roll = secureRandom();
  let cumulative = 0;
  for (const tier of tiers) {
    cumulative += Math.max(0, tier.probability);
    if (roll < cumulative) return tier;
  }
  return null;
}

function pickTierByWeight(tiers: PayoutTier[]): PayoutTier {
  const total = tiers.reduce((s, t) => s + Math.max(0, t.probability), 0);
  if (total <= 0) return tiers[secureRandomInt(0, tiers.length - 1)];
  let ticket = secureRandom() * total;
  for (const tier of tiers) {
    ticket -= Math.max(0, tier.probability);
    if (ticket <= 0) return tier;
  }
  return tiers[tiers.length - 1];
}

function rtpFromTiers(tiers: PayoutTier[]): number {
  return tiers.reduce((s, t) => s + Math.max(0, t.probability) * Math.max(0, t.multiplier), 0) * 100;
}

function round4(n: number): number { return Math.round(n * 10000) / 10000; }

function randomSymbol(pool: string[]): string {
  return pool[secureRandomInt(0, pool.length - 1)] ?? '🍋';
}

function buildGrid(tier: PayoutTier | null, paylines: number[][], lossSymbols: string[]): string[][] {
  const pool = lossSymbols.length >= 4 ? lossSymbols : DEFAULT_LOSS;
  // grid[col][row]
  const grid: string[][] = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => randomSymbol(pool)));

  if (!tier) {
    sanitizeLosingGrid(grid, paylines, pool);
    return grid;
  }

  if (tier.kind === 'scatter') {
    const count = tier.count === 4 ? 4 : 3;
    placeScatters(grid, tier.symbol, count, pool);
    sanitizeLosingGrid(grid, paylines, pool, tier.symbol); // لا خطوط فائزة إضافية عشوائية
    // إعادة وضع السكترز بعد التنظيف (التنظيف قد يغير خلايا غير سكتر فقط)
    placeScatters(grid, tier.symbol, count, pool, true);
    return grid;
  }

  // line/bonus win: ضع الرمز على خط دفع عشوائي
  const lineIdx = secureRandomInt(0, Math.max(0, paylines.length - 1));
  const line = paylines[lineIdx] ?? [1,1,1,1];
  const count = tier.count === 4 ? 4 : 3;
  for (let c = 0; c < count; c++) grid[c][line[c]] = tier.symbol;
  if (count < 4) {
    // تأكد أن العمود الرابع يكسر الخط
    const breakRow = line[3];
    let guard = 0;
    while (grid[3][breakRow] === tier.symbol && guard++ < 20) grid[3][breakRow] = randomSymbol(pool.filter(s => s !== tier.symbol));
    if (grid[3][breakRow] === tier.symbol) grid[3][breakRow] = pool.find(s => s !== tier.symbol) ?? '🍋';
  }
  // منع سكترز عرضية تعطي فوزًا غير مقصود
  removeExtraScatters(grid, '🃏', 2, pool);
  return grid;
}

function placeScatters(grid: string[][], symbol: string, count: number, pool: string[], force = false) {
  const positions: Array<[number, number]> = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) positions.push([c, r]);
  // shuffle
  for (let i = positions.length - 1; i > 0; i--) {
    const j = secureRandomInt(0, i);
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  let placed = 0;
  if (force) {
    // احسب الموجود
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) if (grid[c][r] === symbol) placed++;
  }
  for (const [c, r] of positions) {
    if (placed >= count) break;
    if (grid[c][r] === symbol) continue;
    grid[c][r] = symbol;
    placed++;
  }
}

function removeExtraScatters(grid: string[][], symbol: string, maxAllowed: number, pool: string[]) {
  let found: Array<[number, number]> = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) if (grid[c][r] === symbol) found.push([c,r]);
  for (let i = maxAllowed; i < found.length; i++) {
    const [c, r] = found[i];
    grid[c][r] = randomSymbol(pool.filter(s => s !== symbol));
  }
}

function sanitizeLosingGrid(grid: string[][], paylines: number[][], pool: string[], preserveSymbol?: string) {
  // تأكد ألا يوجد أي خط بـ3+ من اليسار بنفس الرمز، ولا 3+ سكترز
  removeExtraScatters(grid, '🃏', 2, pool);
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const line of paylines) {
      const s0 = grid[0][line[0]];
      const s1 = grid[1][line[1]];
      const s2 = grid[2][line[2]];
      if (s0 && s0 === s1 && s1 === s2 && s0 !== '🃏' && s0 !== preserveSymbol) {
        // اكسر العمود الثالث
        const alternatives = pool.filter(s => s !== s0 && s !== '🃏');
        grid[2][line[2]] = randomSymbol(alternatives.length ? alternatives : ['🍋', '🍇', '🍀', '🔷']);
        changed = true;
      }
    }
    if (!changed) break;
  }
  removeExtraScatters(grid, '🃏', 2, pool);
}

function evaluateGrid(grid: string[][], paylines: number[][], tier: PayoutTier | null) {
  // outcome is authoritative from tier; evaluation returns display info
  const winningPaylines: Array<{ line: number; symbol: string; count: number; multiplier: number; kind: string }> = [];
  let totalMultiplier = 0;
  if (tier) {
    const count = tier.count === 4 ? 4 : 3;
    if (tier.kind === 'scatter') {
      winningPaylines.push({ line: -1, symbol: tier.symbol, count, multiplier: tier.multiplier, kind: 'scatter' });
      totalMultiplier += tier.multiplier;
    } else {
      // find which line matches (first match)
      let foundLine = 0;
      for (let i = 0; i < paylines.length; i++) {
        const line = paylines[i];
        const symbols = line.map((row, col) => grid[col][row]);
        const matchCount = leftMatchCount(symbols, tier.symbol);
        if (matchCount >= count) { foundLine = i; break; }
      }
      winningPaylines.push({ line: foundLine, symbol: tier.symbol, count, multiplier: tier.multiplier, kind: tier.kind ?? 'line' });
      totalMultiplier += tier.multiplier;
    }
  }
  return { totalMultiplier, winningPaylines };
}

function leftMatchCount(symbols: string[], target: string): number {
  let count = 0;
  for (const s of symbols) {
    if (s === target || s === 'WILD') count++;
    else break;
  }
  return count;
}

function normalizeGrid(raw: unknown): string[][] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const grid: string[][] = [];
  for (const col of raw) {
    if (!Array.isArray(col) || col.length !== 4 || col.some((s) => typeof s !== 'string')) return null;
    grid.push(col as string[]);
  }
  return grid;
}
