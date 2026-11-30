/**
 * Wattar — خريطة لوح اللودو للعرض فقط.
 *
 * هذا الملف **بلا منطق لعب**: يحوّل موضعاً منطقياً (من محرك الخادم)
 * إلى إحداثيات خانة على شبكة 15×15 لعرضها. لا يُستخدم في أي حساب.
 *
 * منطق اللعب الحقيقي في `wattar-functions/functions/_shared/party-engine.ts`.
 */

export interface BoardCell {
  /** صف الشبكة (0..14)، يقبل الكسور لمواضع القطع داخل القواعد. */
  row: number;
  /** عمود الشبكة (0..14). */
  col: number;
}

/** عدد خانات الشبكة في كل اتجاه. */
export const LUDO_BOARD_SIZE = 15;

/**
 * مسار اللودو المكوّن من 52 خانة على شبكة 15×15 (باتجاه الأسهم).
 * الموضع 0 هو خانة انطلاق اللاعب صاحب الإزاحة 0.
 */
export const LUDO_TRACK: readonly BoardCell[] = [
  { row: 6, col: 1 }, { row: 6, col: 2 }, { row: 6, col: 3 }, { row: 6, col: 4 }, { row: 6, col: 5 },
  { row: 5, col: 6 }, { row: 4, col: 6 }, { row: 3, col: 6 }, { row: 2, col: 6 }, { row: 1, col: 6 },
  { row: 0, col: 6 }, { row: 0, col: 7 }, { row: 0, col: 8 }, { row: 1, col: 8 }, { row: 2, col: 8 },
  { row: 3, col: 8 }, { row: 4, col: 8 }, { row: 5, col: 8 }, { row: 6, col: 9 }, { row: 6, col: 10 },
  { row: 6, col: 11 }, { row: 6, col: 12 }, { row: 6, col: 13 }, { row: 6, col: 14 }, { row: 7, col: 14 },
  { row: 8, col: 14 }, { row: 8, col: 13 }, { row: 8, col: 12 }, { row: 8, col: 11 }, { row: 8, col: 10 },
  { row: 8, col: 9 }, { row: 9, col: 8 }, { row: 10, col: 8 }, { row: 11, col: 8 }, { row: 12, col: 8 },
  { row: 13, col: 8 }, { row: 14, col: 8 }, { row: 14, col: 7 }, { row: 14, col: 6 }, { row: 13, col: 6 },
  { row: 12, col: 6 }, { row: 11, col: 6 }, { row: 10, col: 6 }, { row: 9, col: 6 }, { row: 8, col: 5 },
  { row: 8, col: 4 }, { row: 8, col: 3 }, { row: 8, col: 2 }, { row: 8, col: 1 }, { row: 8, col: 0 },
  { row: 7, col: 0 }, { row: 6, col: 0 },
] as const;

/** ممر المنزل لكل مقعد (5 خانات، الأقرب للمنزل أخيراً). */
export const LUDO_HOME_COLUMNS: Record<number, readonly BoardCell[]> = {
  0: [{ row: 7, col: 1 }, { row: 7, col: 2 }, { row: 7, col: 3 }, { row: 7, col: 4 }, { row: 7, col: 5 }],
  1: [{ row: 1, col: 7 }, { row: 2, col: 7 }, { row: 3, col: 7 }, { row: 4, col: 7 }, { row: 5, col: 7 }],
  2: [{ row: 7, col: 13 }, { row: 7, col: 12 }, { row: 7, col: 11 }, { row: 7, col: 10 }, { row: 7, col: 9 }],
  3: [{ row: 13, col: 7 }, { row: 12, col: 7 }, { row: 11, col: 7 }, { row: 10, col: 7 }, { row: 9, col: 7 }],
};

/** مواضع القطع الأربع داخل قاعدة كل مقعد. */
export const LUDO_BASE_SLOTS: Record<number, readonly BoardCell[]> = {
  0: [{ row: 1.6, col: 1.6 }, { row: 1.6, col: 3.4 }, { row: 3.4, col: 1.6 }, { row: 3.4, col: 3.4 }],
  1: [{ row: 1.6, col: 10.6 }, { row: 1.6, col: 12.4 }, { row: 3.4, col: 10.6 }, { row: 3.4, col: 12.4 }],
  2: [{ row: 10.6, col: 10.6 }, { row: 10.6, col: 12.4 }, { row: 12.4, col: 10.6 }, { row: 12.4, col: 12.4 }],
  3: [{ row: 10.6, col: 1.6 }, { row: 10.6, col: 3.4 }, { row: 12.4, col: 1.6 }, { row: 12.4, col: 3.4 }],
};

/** موضع القطعة الواصلة للمنزل داخل مركز اللوح (بحسب المقعد). */
export const LUDO_HOME_SPOT: Record<number, BoardCell> = {
  0: { row: 7, col: 6.55 },
  1: { row: 6.55, col: 7 },
  2: { row: 7, col: 7.45 },
  3: { row: 7.45, col: 7 },
};

/** مناطق القواعد الأربع على الشبكة (صف/عمود البداية، بالخانات). */
export const LUDO_BASE_ORIGIN: Record<number, BoardCell> = {
  0: { row: 0, col: 0 },
  1: { row: 0, col: 9 },
  2: { row: 9, col: 9 },
  3: { row: 9, col: 0 },
};

/** الخانات الآمنة (نفس مجموعة الخادم) لتمييزها بصرياً. */
export const LUDO_SAFE_TRACK_INDEXES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

/** إزاحة انطلاق كل مقعد على المسار (نفس محرك الخادم). */
export const LUDO_START_OFFSETS: Record<number, number> = { 0: 0, 1: 13, 2: 26, 3: 39 };

/** خانة المسار عند مؤشر منطقي 0..51. */
export function trackCell(index: number): BoardCell {
  if (!Number.isInteger(index) || index < 0 || index >= LUDO_TRACK.length) return LUDO_TRACK[0];
  return LUDO_TRACK[index];
}

/** خانة الخصم/اللاعب على المسار من موضعه الداخلي (0..51). */
export function relativeTrackCell(seat: number, position: number): BoardCell {
  const offset = LUDO_START_OFFSETS[seat];
  if (offset === undefined) return LUDO_TRACK[0];
  return trackCell((offset + position) % LUDO_TRACK.length);
}

/** هل الخانة المنطقية آمنة (للتلوين فقط)؟ */
export function isSafeRelativePosition(seat: number, position: number): boolean {
  if (position < 0 || position > 51) return true;
  const absolute = (LUDO_START_OFFSETS[seat] + position) % LUDO_TRACK.length;
  return LUDO_SAFE_TRACK_INDEXES.includes(absolute);
}

export interface TokenPoint {
  /** إحداثي أفقي في وحدات الشبكة (0..15) لمركز القطعة. */
  x: number;
  /** إحداثي رأسي في وحدات الشبكة (0..15) لمركز القطعة. */
  y: number;
  /** true عندما تكون القطعة في المنزل النهائي. */
  home: boolean;
  /** true عندما تكون القطعة في قاعدتها. */
  base: boolean;
}

/**
 * يحوّل موضع قطعة منطقياً إلى مركز على اللوح بوحدات الشبكة.
 * المواضع المنطقية: -1 = القاعدة، 0..51 = المسار، 52..56 = ممر المنزل، 57 = المنزل.
 */
export function tokenPoint(seat: number, position: number, tokenIndex = 0): TokenPoint {
  if (position === 57) {
    const spot = LUDO_HOME_SPOT[seat] ?? LUDO_HOME_SPOT[0];
    const shift = (tokenIndex % 2 === 0 ? -1 : 1) * 0.1 * Math.floor(tokenIndex / 2);
    return { x: spot.col + shift, y: spot.row + shift, home: true, base: false };
  }
  if (position < 0) {
    const slots = LUDO_BASE_SLOTS[seat] ?? LUDO_BASE_SLOTS[0];
    const slot = slots[tokenIndex % slots.length];
    return { x: slot.col, y: slot.row, home: false, base: true };
  }
  if (position <= 51) {
    const cell = relativeTrackCell(seat, position);
    return { x: cell.col + 0.5, y: cell.row + 0.5, home: false, base: false };
  }
  const column = LUDO_HOME_COLUMNS[seat] ?? LUDO_HOME_COLUMNS[0];
  const cell = column[Math.min(position - 52, column.length - 1)];
  return { x: cell.col + 0.5, y: cell.row + 0.5, home: false, base: false };
}

/** لون كل مقعد (يطابق ترتيب theme). */
export const LUDO_SEAT_COLORS: Record<number, string> = {
  0: '#F4BD55',
  1: '#58D6C1',
  2: '#A947F5',
  3: '#FF718E',
};

/** الاسم المختصر لكل مقعد. */
export const LUDO_SEAT_LABELS: Record<number, string> = {
  0: 'الأصفر',
  1: 'الأخضر',
  2: 'البنفسجي',
  3: 'الوردي',
};
