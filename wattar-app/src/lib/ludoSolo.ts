/**
 * Wattar — محرّك لودو المحلي للوضع المجاني (أنت ضد البرنامج).
 *
 * نسخة مطابقة لقواعد الخادم (wattar-functions/_shared/party-engine.ts) لتشغيل
 * مباراة تدريبية محلية بالكامل: بلا خادم، بلا رصيد، بلا أي حركة مالية.
 * مباريات الرهان الحقيقية تعمل حصراً عبر الخادم — هذا المحرك للوضع المجاني فقط.
 */

/** معرّف مباراة الوضع المجاني الثابت (لا يمسّ قاعدة البيانات). */
export const SOLO_MATCH_ID = 'solo';

const BASE = -1;
const HOME = 57;
const TRACK = 52;
const STARTS: Record<number, number> = { 0: 0, 1: 13, 2: 26, 3: 39 };
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];

export interface LudoLocalState {
  seats: number[];
  turn: number;
  phase: 'roll' | 'move' | 'finished';
  die: number | null;
  sixStreak: number;
  tokens: Record<string, number[]>;
  winner: number | null;
  message: string;
}

/** توافق قديم مع اسم النوع في نسخة المعاينة. */
export type PLudoState = LudoLocalState;

/** حالة جديدة: لاعب صفر + خصم واحد في الزاوية المقابلة (مباراة ثنائية). */
export function createSoloState(playerSeat = 0, botSeat = 2): LudoLocalState {
  const seats = [playerSeat, botSeat];
  const tokens: Record<string, number[]> = {};
  for (const seat of seats) tokens[String(seat)] = [BASE, BASE, BASE, BASE];
  return {
    seats,
    turn: playerSeat,
    phase: 'roll',
    die: null,
    sixStreak: 0,
    tokens,
    winner: null,
    message: '',
  };
}

export function publicState(s: LudoLocalState): Record<string, unknown> {
  return {
    seats: [...s.seats], turn: s.turn, phase: s.phase, die: s.die,
    sixStreak: s.sixStreak, tokens: s.tokens, winner: s.winner, message: s.message,
  };
}

export function absoluteCell(seat: number, position: number): number {
  return ((STARTS[seat] ?? 0) + position) % TRACK;
}

export function legalMoves(s: LudoLocalState, seat: number): number[] {
  if (s.phase !== 'move' || s.die === null || s.turn !== seat) return [];
  const die = s.die;
  const row = s.tokens[String(seat)] ?? [];
  const moves: number[] = [];
  for (let t = 0; t < row.length; t += 1) {
    const pos = row[t];
    if (pos === HOME) continue;
    if (pos === BASE) {
      if (die === 6) moves.push(t);
      continue;
    }
    if (pos + die <= HOME) moves.push(t);
  }
  return moves;
}

function nextSeat(seats: number[], current: number): number {
  const i = seats.indexOf(current);
  return seats[(i + 1) % seats.length] ?? seats[0];
}

function endTurn(s: LudoLocalState): LudoLocalState {
  return { ...s, turn: nextSeat(s.seats, s.turn), phase: 'roll', die: null, sixStreak: 0 };
}

export function roll(s: LudoLocalState, die: number): LudoLocalState {
  if (s.phase !== 'roll') return s;
  const streak = die === 6 ? s.sixStreak + 1 : 0;
  if (streak >= 3) return { ...endTurn({ ...s, die, sixStreak: streak }), message: 'ثلاث ستّات: يُلغى الدور' };
  const next: LudoLocalState = { ...s, die, sixStreak: streak, phase: 'move', message: '' };
  if (legalMoves(next, next.turn).length === 0) return { ...endTurn(next), message: 'لا حركة متاحة' };
  return next;
}

export function move(s: LudoLocalState, token: number): LudoLocalState {
  if (s.phase !== 'move' || s.die === null) return s;
  if (!legalMoves(s, s.turn).includes(token)) return s;
  const die = s.die;
  const seat = s.turn;
  const tokens: Record<string, number[]> = { ...s.tokens };
  const row = [...(tokens[String(seat)] ?? [])];
  const from = row[token];
  const to = from === BASE ? 0 : from + die;
  row[token] = to;
  tokens[String(seat)] = row;

  let captured = false;
  if (to <= 51 && !SAFE.includes(absoluteCell(seat, to))) {
    const cell = absoluteCell(seat, to);
    for (const other of s.seats) {
      if (other === seat) continue;
      const otherRow = tokens[String(other)];
      if (!otherRow) continue;
      let hit = false;
      const updated = otherRow.map((pos) => {
        if (pos >= 0 && pos <= 51 && absoluteCell(other, pos) === cell) {
          hit = true;
          return BASE;
        }
        return pos;
      });
      if (hit) { tokens[String(other)] = updated; captured = true; }
    }
  }

  const finished = row.every((p) => p === HOME);
  if (finished) {
    return { ...s, tokens, die: null, phase: 'finished', winner: seat, message: 'وصلت كل القطع إلى المنزل' };
  }
  const base: LudoLocalState = {
    ...s, tokens, die: null,
    message: captured ? 'قبض على قطعة خصم!' : `تحرّكت القطعة ${token + 1} بمقدار ${die}`,
  };
  if (die === 6 || captured) return { ...base, phase: 'roll', turn: seat };
  return { ...endTurn(base), sixStreak: 0 };
}

export function pass(s: LudoLocalState): LudoLocalState {
  if (s.phase === 'finished') return s;
  return { ...endTurn(s), message: 'انتهت المهلة: تمرير الدور' };
}

/**
 * اختيار حركة البرنامج (نفس أولويات بوت الخادم):
 * قبض على خصم > إخراج قطعة من القاعدة > الوصول للمنزل > دخول ممر المنزل > خانة آمنة > الأبعد.
 */
export function pickBotToken(s: LudoLocalState, seat: number, legal: number[]): number {
  if (legal.length === 0) return -1;
  const die = s.die ?? 0;
  const row = s.tokens[String(seat)] ?? [];
  let best = legal[0];
  let bestScore = -Infinity;
  for (const token of legal) {
    const from = row[token];
    const to = from === BASE ? 0 : from + die;
    let score = to; // الأبعد أولاً
    if (to === HOME) score += 1000; // الوصول للمنزل
    if (from === BASE) score += 500; // إخراج قطعة جديدة
    if (to <= 51) {
      const cell = absoluteCell(seat, to);
      const captures = s.seats.some((other) => {
        if (other === seat) return false;
        const otherRow = s.tokens[String(other)] ?? [];
        return otherRow.some((pos) => pos >= 0 && pos <= 51 && absoluteCell(other, pos) === cell);
      });
      if (captures && !SAFE.includes(cell)) score += 2000; // قبض
      if (SAFE.includes(cell)) score += 200; // أمان
      if (to >= 52) score += 300; // ممر المنزل (محتمي)
    }
    if (score > bestScore) { bestScore = score; best = token; }
  }
  return best;
}
