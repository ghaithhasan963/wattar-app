/**
 * Wattar — عقود الألعاب المشتركة (M9.4)
 * مصدر واحد لأنواع الألعاب العامة وتحويل إعدادات الخادم إلى نماذج عرض،
 * مع حسابات الاحتمالات المعلنة للتحقق من العدالة على العميل.
 *
 * كل القيم الحقيقية تأتي من get_public_games()؛ القيم الافتراضية هنا
 * للعرض فقط عند تعذّر التحميل، ولا تُستخدم في أي حساب مالي.
 */

import { colors } from './theme';

export type GameType = 'wheel' | 'dice' | 'aviator' | 'plinko' | 'slots' | 'ludo' | 'tictactoe';
export const GAME_TYPES: readonly GameType[] = ['wheel', 'dice', 'aviator', 'plinko', 'slots', 'ludo', 'tictactoe'];

/** الألعاب الجماعية/الثنائية تُدار عبر جلسة مباراة لا بجولة رهان واحدة. */
export type PartyGameType = 'ludo' | 'tictactoe';
export const PARTY_GAME_TYPES: readonly PartyGameType[] = ['ludo', 'tictactoe'];

export function isPartyGameType(value: unknown): value is PartyGameType {
  return typeof value === 'string' && (PARTY_GAME_TYPES as readonly string[]).includes(value);
}

export interface PartyGameConfig {
  winnerShare: number;
  turnSeconds: number;
  playersMin: number;
  playersMax: number;
  drawRefund: boolean;
  maxEntry: number;
}

/** إعدادات اللعبة الجماعية المعروضة (من settings + declared_odds) — للعرض فقط. */
export function toPartyGameConfig(game: PublicGame): PartyGameConfig {
  const odds = asRecord(game.declared_odds);
  const settings = asRecord(game.settings);
  // إكس-أو ثنائية دائماً؛ اللودو من 2 إلى 4.
  const maxAllowed = game.game_type === 'tictactoe' ? 2 : 4;
  const playersMax = Math.max(2, Math.min(maxAllowed, Math.trunc(asNumber(odds.players_max, maxAllowed))));
  return {
    winnerShare: Math.min(1, Math.max(0.5, asNumber(odds.winner_share ?? settings.winner_share, 0.95))),
    turnSeconds: Math.max(15, Math.min(180, Math.trunc(asNumber(odds.turn_seconds ?? settings.turn_seconds, 45)))),
    playersMin: 2,
    playersMax,
    drawRefund: odds.draw_refund === true || game.game_type === 'tictactoe',
    maxEntry: Math.max(1, Math.trunc(asNumber(game.max_bet, 1))),
  };
}

/** حصة الفائز من مجموع الرهانات كما ستُدفع فعلاً (للعرض قبل اللعب). */
export function partyPotPayout(entry: number, players: number, winnerShare: number): number {
  const pot = Math.max(0, Math.trunc(entry)) * Math.max(1, Math.trunc(players));
  const share = Math.min(1, Math.max(0, winnerShare));
  return Math.floor(pot * share);
}

export interface GameSegment {
  value: number;
  probability: number;
  color: string;
  label: string;
}

export interface GamePromo {
  multiplier: number;
  label: string | null;
  ends_at: string | null;
}

export interface PublicGame {
  game_type: GameType;
  display_name: string;
  description: string | null;
  icon: string;
  accent_color: string;
  sort_order: number;
  is_enabled: boolean;
  available: boolean;
  unavailable_reason: string | null;
  min_bet: number;
  max_bet: number;
  max_multiplier: number;
  default_rtp: number;
  declared_rtp: number;
  declared_odds: Record<string, unknown>;
  min_age: number;
  requires_adult: boolean;
  test_mode_enabled: boolean;
  rules: string | null;
  settings: Record<string, unknown>;
  promo: GamePromo | null;
}

export interface SlotsTier {
  symbol: string;
  multiplier: number;
  probability: number;
  /** عدد الرموز المتطابقة (3 أو 4) - اختياري للتوافق */
  count?: 3 | 4;
  /** نوع الجائزة: line = خط دفع، scatter = مبعثر، bonus = شراء بونص */
  kind?: 'line' | 'scatter' | 'bonus';
}

export interface SlotsBonusBuyConfig {
  enabled: boolean;
  costMultiplier: number;
  tiers: SlotsTier[];
}

export interface SlotsConfig {
  reels: number;
  rows: number;
  paylines: number[][];
  tiers: SlotsTier[];
  lossSymbols: string[];
  bonusBuy: SlotsBonusBuyConfig;
}

export interface PlinkoTable {
  rows: number;
  multipliers: number[];
}

export const DEFAULT_WHEEL_SEGMENTS: GameSegment[] = [
  { value: 0.66, probability: 0.45, color: colors.textMuted, label: 'x0.66' },
  { value: 1.2, probability: 0.25, color: colors.success, label: 'x1.2' },
  { value: 2, probability: 0.15, color: colors.primaryLight, label: 'x2' },
  { value: 3.75, probability: 0.08, color: colors.primary, label: 'x3.75' },
  { value: 6, probability: 0.05, color: colors.gold, label: 'x6' },
  { value: 15, probability: 0.02, color: colors.danger, label: 'x15' },
];

export const DEFAULT_PLINKO_TABLE: PlinkoTable = {
  rows: 12,
  multipliers: [10, 4, 1.5, 0.7, 0.3, 0.15, 0.05, 0.15, 0.3, 0.7, 1.5, 4, 10],
};

/** 10 خطوط دفع لـ 4 أعمدة × 4 صفوف (index=row 0 top..3 bottom لكل عمود) */
export const DEFAULT_SLOTS_PAYLINES: number[][] = [
  [1, 1, 1, 1], // middle
  [2, 2, 2, 2], // middle-low
  [0, 0, 0, 0], // top
  [3, 3, 3, 3], // bottom
  [0, 1, 2, 3], // diagonal down
  [3, 2, 1, 0], // diagonal up
  [1, 0, 0, 1], // V top
  [2, 3, 3, 2], // V bottom
  [0, 1, 1, 0], // zigzag top
  [3, 2, 2, 3], // zigzag bottom
];

export const DEFAULT_SLOTS_TIERS: SlotsTier[] = [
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
// RTP normal = sum(p*m) = 0.06+0.032+0.045+0.032+0.04+0.0225+0.03+0.018+0.015 = 0.2945 => 29.45% RTP (هامش منصة 70.55%).

export const DEFAULT_SLOTS_BONUS_BUY: SlotsBonusBuyConfig = {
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
// Bonus EV (مضاعفات على رهان الأساس): 1.28+1.6+1.575+1.44+1.0+0.64 = 7.535x bet.
// كلفة الشراء 60x => RTP شراء البونص = 7.535/60 = 12.56% (هامش منصة كبير جدًا وآمن). يمكن ضبطه من الإعدادات.

export const DEFAULT_SLOTS_LOSS_SYMBOLS = ['🍋', '🍇', '🍀', '🔷'];

const UNAVAILABLE_LABELS: Record<string, string> = {
  disabled: 'متوقفة مؤقتاً',
  region: 'غير متاحة في منطقتك',
  age: 'تتطلب تأكيد العمر',
  inactive: 'الحساب غير نشط',
  not_found: 'غير متاحة',
  invalid: 'طلب غير صالح',
};

export function gameUnavailableLabel(reason: string | null | undefined): string {
  if (!reason) return 'غير متاحة';
  return UNAVAILABLE_LABELS[reason] ?? 'غير متاحة';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown, fallback: number): number {
  const numeric = typeof value === 'string' ? Number(value) : value;
  return typeof numeric === 'number' && Number.isFinite(numeric) ? numeric : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

/** يتحقق من شكل رد get_public_games ويحوّله بأمان. */
export function parsePublicGames(data: unknown): PublicGame[] {
  if (!Array.isArray(data)) return [];
  const games: PublicGame[] = [];

  for (const raw of data) {
    const item = asRecord(raw);
    const gameType = item.game_type;
    if (typeof gameType !== 'string' || !GAME_TYPES.includes(gameType as GameType)) continue;

    const promoRaw = asRecord(item.promo);
    const hasPromo = typeof item.promo === 'object' && item.promo !== null
      && asNumber(promoRaw.multiplier, 1) > 1;

    games.push({
      game_type: gameType as GameType,
      display_name: asString(item.display_name, gameType),
      description: typeof item.description === 'string' ? item.description : null,
      icon: asString(item.icon, 'gamepad'),
      accent_color: asString(item.accent_color, colors.primary),
      sort_order: asNumber(item.sort_order, 0),
      is_enabled: item.is_enabled === true,
      available: item.available === true,
      unavailable_reason: typeof item.unavailable_reason === 'string' ? item.unavailable_reason : null,
      min_bet: Math.max(1, Math.trunc(asNumber(item.min_bet, 1))),
      max_bet: Math.max(1, Math.trunc(asNumber(item.max_bet, 1_000_000))),
      max_multiplier: asNumber(item.max_multiplier, 1000),
      default_rtp: asNumber(item.default_rtp, 0),
      declared_rtp: asNumber(item.declared_rtp, asNumber(item.default_rtp, 0)),
      declared_odds: asRecord(item.declared_odds),
      min_age: asNumber(item.min_age, 18),
      requires_adult: item.requires_adult !== false,
      test_mode_enabled: item.test_mode_enabled === true,
      rules: typeof item.rules === 'string' ? item.rules : null,
      settings: asRecord(item.settings),
      promo: hasPromo
        ? {
            multiplier: asNumber(promoRaw.multiplier, 1),
            label: typeof promoRaw.label === 'string' ? promoRaw.label : null,
            ends_at: typeof promoRaw.ends_at === 'string' ? promoRaw.ends_at : null,
          }
        : null,
    });
  }

  return games.sort((a, b) => a.sort_order - b.sort_order || a.game_type.localeCompare(b.game_type));
}

/** خانات العجلة من إعدادات الخادم (مع تحقق من المجموع). */
export function toWheelSegments(settings: Record<string, unknown>): GameSegment[] {
  const raw = settings.segments;
  if (!Array.isArray(raw) || raw.length < 2) return DEFAULT_WHEEL_SEGMENTS;

  const segments: GameSegment[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const value = asNumber(item.value, Number.NaN);
    const probability = asNumber(item.probability, Number.NaN);
    if (!Number.isFinite(value) || !Number.isFinite(probability) || probability <= 0) {
      return DEFAULT_WHEEL_SEGMENTS;
    }
    segments.push({
      value,
      probability,
      color: asString(item.color, colors.textMuted),
      label: asString(item.label, `x${value}`),
    });
  }
  return segments;
}

/** مضاعفات بلانغو لمستوى مخاطرة محدد. */
export function toPlinkoTable(
  settings: Record<string, unknown>,
  risk: 'low' | 'medium' | 'high',
): PlinkoTable {
  const rows = Math.trunc(asNumber(settings.rows, DEFAULT_PLINKO_TABLE.rows));
  const table = asRecord(settings.multipliers)[risk];
  if (!Array.isArray(table) || table.length !== rows + 1) {
    return { rows: DEFAULT_PLINKO_TABLE.rows, multipliers: [...DEFAULT_PLINKO_TABLE.multipliers] };
  }
  const multipliers = table.map((value) => asNumber(value, 0));
  if (multipliers.some((value) => !Number.isFinite(value) || value < 0)) {
    return { rows: DEFAULT_PLINKO_TABLE.rows, multipliers: [...DEFAULT_PLINKO_TABLE.multipliers] };
  }
  return { rows, multipliers };
}

function parseSlotsTiers(raw: unknown, fallback: SlotsTier[]): SlotsTier[] {
  if (!Array.isArray(raw)) return fallback;
  const tiers: SlotsTier[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const multiplier = asNumber(item.multiplier, Number.NaN);
    const probability = asNumber(item.probability, Number.NaN);
    const count = asNumber(item.count, 3);
    const kindRaw = typeof item.kind === 'string' ? item.kind : 'line';
    const kind: SlotsTier['kind'] = kindRaw === 'scatter' || kindRaw === 'bonus' ? kindRaw : 'line';
    if (typeof item.symbol !== 'string' || !Number.isFinite(multiplier)
      || !Number.isFinite(probability) || probability <= 0 || multiplier < 0) {
      continue;
    }
    tiers.push({
      symbol: item.symbol,
      multiplier,
      probability,
      count: count === 4 ? 4 : 3,
      kind,
    });
  }
  return tiers.length > 0 ? tiers : fallback;
}

/** إعدادات Slots 4×4 (صفوف/أعمدة/خطوط/جوائز/شراء بونص). */
export function toSlotsConfig(settings: Record<string, unknown>): SlotsConfig {
  const rawTiers = settings.tiers;
  const tiers = parseSlotsTiers(rawTiers, DEFAULT_SLOTS_TIERS);

  const lossRaw = settings.loss_symbols;
  const lossSymbols = Array.isArray(lossRaw)
    ? lossRaw.filter((symbol): symbol is string => typeof symbol === 'string')
    : [];

  const paylinesRaw = settings.paylines;
  const paylines = Array.isArray(paylinesRaw)
    ? paylinesRaw
        .filter((line): line is number[] => Array.isArray(line) && line.length === 4 && line.every((n) => Number.isInteger(n) && n >= 0 && n <= 3))
    : [];

  const bonusRaw = asRecord(settings.bonus_buy);
  const bonusBuy: SlotsBonusBuyConfig = {
    enabled: typeof bonusRaw.enabled === 'boolean' ? bonusRaw.enabled : DEFAULT_SLOTS_BONUS_BUY.enabled,
    costMultiplier: Math.max(1, asNumber(bonusRaw.cost_multiplier ?? bonusRaw.costMultiplier, DEFAULT_SLOTS_BONUS_BUY.costMultiplier)),
    tiers: parseSlotsTiers(bonusRaw.tiers, DEFAULT_SLOTS_BONUS_BUY.tiers),
  };

  return {
    reels: 4,
    rows: 4,
    paylines: paylines.length > 0 ? paylines : DEFAULT_SLOTS_PAYLINES,
    tiers,
    lossSymbols: lossSymbols.length >= 3 ? lossSymbols : DEFAULT_SLOTS_LOSS_SYMBOLS,
    bonusBuy,
  };
}

/** معامل ثنائي C(rows, k). */
export function binomialCoefficient(rows: number, k: number): number {
  if (!Number.isInteger(rows) || rows < 0 || k < 0 || k > rows) return 0;
  const smaller = Math.min(k, rows - k);
  let coefficient = 1;
  for (let i = 1; i <= smaller; i += 1) {
    coefficient = (coefficient * (rows - smaller + i)) / i;
  }
  return coefficient;
}

/** احتمال الوصول لخانة k في بلانغو (توزيع ثنائي p=0.5). */
export function binomialProbability(rows: number, k: number): number {
  if (!Number.isInteger(rows) || rows < 0 || k < 0 || k > rows) return 0;
  return binomialCoefficient(rows, k) / Math.pow(2, rows);
}

/** RTP العجلة المعلن = متوسط عائد الخانات (رهان موزّع بالتساوي). */
export function wheelRtp(segments: GameSegment[]): number {
  if (segments.length === 0) return 0;
  const expected = segments.reduce((sum, segment) => sum + segment.probability * segment.value, 0);
  return round2((expected / segments.length) * 100);
}

/** RTP بلانغو = Σ احتمال ثنائي × مضاعف. */
export function plinkoRtp(rows: number, multipliers: number[]): number {
  let expected = 0;
  for (let k = 0; k < multipliers.length; k += 1) {
    expected += binomialProbability(rows, k) * multipliers[k];
  }
  return round2(expected * 100);
}

/** RTP Slots = Σ احتمال × مضاعف. */
export function slotsRtp(tiers: SlotsTier[]): number {
  return round2(tiers.reduce((sum, tier) => sum + tier.probability * tier.multiplier, 0) * 100);
}

/** تسعير النرد المعلن — مطابق للخادم: المضاعف مقرّب للأسفل لخانتين
 *  حتى لا يتجاوز العرض ما يُدفع فعلاً. */
export function diceQuote(
  target: number,
  direction: 'over' | 'under',
  rtp: number,
): { pWin: number; multiplier: number } {
  const pWin = direction === 'over'
    ? (100 - target) / 100
    : (target - 1) / 100;
  if (pWin <= 0) return { pWin: 0, multiplier: 0 };
  const safeRtp = Math.max(0, Math.min(100, rtp));
  const raw = (1 / Math.max(pWin, 0.01)) * (safeRtp / 100);
  return {
    pWin,
    multiplier: Math.floor(raw * 100) / 100,
  };
}

/** احتمال أن تتجاوز الطيارة مضاعفاً معيناً: P(crash > x) = RTP / x. */
export function aviatorWinProbability(cashout: number, rtp: number): number {
  if (cashout <= 0) return 0;
  return Math.min(1, Math.max(0, rtp / 100 / cashout));
}

/** مفتاح منع تكرار صالح لسياسة الخادم ^[A-Za-z0-9._:-]{10,100}$ */
export function newIdempotencyKey(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 20) || 'game';
  const random = `${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}-${Date.now().toString(36)}-${random}`.slice(0, 100);
}

export function isIdempotencyKeyValid(key: string): boolean {
  return /^[A-Za-z0-9._:-]{10,100}$/.test(key);
}

/** حدود الرهان الفعلية مع مراعاة الرصيد. */
export function clampBet(value: number, min: number, max: number, balance: number): number | null {
  if (!Number.isSafeInteger(value) || value < 1) return null;
  const upper = Math.min(Math.max(1, Math.trunc(max)), Math.max(0, Math.trunc(balance)));
  const lower = Math.max(1, Math.trunc(min));
  if (upper < lower) return null;
  if (value < lower || value > upper) return null;
  return value;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}%`;
}
