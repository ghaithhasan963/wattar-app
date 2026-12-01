/**
 * Wattar — هندسة العرض للألعاب (نقية، بلا React ولا أي حساب نتائج).
 *
 * كل الدوال هنا تحوّل أرقاماً قادمة من الخادم إلى إحداثيات/أشكال للعرض فقط.
 * لا تُستخدم في تحديد فائز أو ربح أو مضاعف؛ المصدر الوحيد لذلك هو الخادم.
 */

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

// ============================================================================
// 1) النرد — مواضع النقاط على وجه 3×3
// ============================================================================

/** فهارس النقاط (0..8) لكل وجه نرد تقليدي. */
export const DIE_FACE_PIPS: Record<number, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** شبكة 3×3 تقول أي خانات تحمل نقطة للوجه المعطى. */
export function diePipCells(value: number | null | undefined): boolean[] {
  const cells = Array.from({ length: 9 }, () => false);
  if (!Number.isInteger(value)) return cells;
  const pips = DIE_FACE_PIPS[value as number] ?? [];
  for (const index of pips) cells[index] = true;
  return cells;
}

// ============================================================================
// 2) العجلة — زاوية الدوران التي تُوقف الخانة عند المؤشر
// ============================================================================

/**
 * الزاوية الجديدة (بالدرجات) بعد دوران كامل يضع مركز الخانة تحت المؤشر العلوي.
 * تُضاف دورات كاملة كي يبدو الدوران طبيعياً، ثم تُحسب أقرب زاوية مطابقة.
 */
export function wheelTargetRotation(
  currentDegrees: number,
  segmentIndex: number,
  segmentCount: number,
  extraSpins = 6,
): number {
  const count = Math.max(1, Math.trunc(segmentCount));
  const index = Math.min(count - 1, Math.max(0, Math.trunc(segmentIndex)));
  const segmentAngle = 360 / count;
  const targetAngle = (360 - (index * segmentAngle + segmentAngle / 2)) % 360;
  const current = ((Number.isFinite(currentDegrees) ? currentDegrees : 0) % 360 + 360) % 360;
  const delta = (targetAngle - current + 360) % 360;
  return currentDegrees + Math.max(1, Math.trunc(extraSpins)) * 360 + delta;
}

// ============================================================================
// 3) بلانغو — شبكة المسامير ومسار الكرة
// ============================================================================

export interface PlinkoPeg {
  row: number;
  /** إحداثي أفقي مطبَّع 0..1. */
  x: number;
  /** إحداثي رأسي بوحدات الصفوف (صف r عند r + 0.5). */
  y: number;
}

export interface PlinkoPoint {
  x: number;
  y: number;
}

export interface PlinkoLayout {
  rows: number;
  slotCount: number;
  /** المسافة بين مسمارين متجاورين مطبَّعة على العرض. */
  pegGap: number;
  pegs: PlinkoPeg[];
  /** مراكز الخانات أسفل اللوح (x مطبَّع). */
  slots: Array<{ index: number; x: number }>;
}

/**
 * تخطيط لوح بلانغو: كل صف r يحمل r+2 مسماراً بتباعد ثابت g = 1/slotCount،
 * والصفوف متبادلة الإزاحة، فتقع الكرة دائماً بين مسمارين بعد كل خطوة.
 */
export function plinkoLayout(rows: number, slotCount: number): PlinkoLayout {
  const safeRows = Math.max(1, Math.trunc(rows));
  const safeSlots = Math.max(2, Math.trunc(slotCount));
  const gap = 1 / safeSlots;
  const center = 0.5;
  const pegs: PlinkoPeg[] = [];

  for (let row = 0; row < safeRows; row += 1) {
    const count = row + 2;
    for (let index = 0; index < count; index += 1) {
      pegs.push({
        row,
        x: center + (index - (count - 1) / 2) * gap,
        y: row + 0.5,
      });
    }
  }

  return {
    rows: safeRows,
    slotCount: safeSlots,
    pegGap: gap,
    pegs,
    slots: Array.from({ length: safeSlots }, (_, index) => ({
      index,
      x: (index + 0.5) / safeSlots,
    })),
  };
}

/**
 * نقاط الكرة بعد كل خطوة من مسار الخادم.
 * النقطة 0 هي نقطة الإسقاط أعلى اللوح، ثم نقطة لكل خطوة.
 */
export function plinkoPathPoints(rows: number, path: ReadonlyArray<'L' | 'R'>): PlinkoPoint[] {
  const safeRows = Math.max(1, Math.trunc(rows));
  const slotCount = safeRows + 1;
  const gap = 1 / slotCount;
  const points: PlinkoPoint[] = [{ x: 0.5, y: 0 }];
  let rights = 0;

  for (let step = 0; step < safeRows; step += 1) {
    if (path[step] === 'R') rights += 1;
    const decided = step + 1;
    points.push({
      x: 0.5 + ((2 * rights - decided) * gap) / 2,
      y: decided + 0.1,
    });
  }

  return points;
}

/** مركز الخانة k مطبَّعاً على عرض اللوح. */
export function plinkoSlotCenter(index: number, slotCount: number): number {
  const safeSlots = Math.max(1, Math.trunc(slotCount));
  const safeIndex = Math.min(safeSlots - 1, Math.max(0, Math.trunc(index)));
  return (safeIndex + 0.5) / safeSlots;
}

// ============================================================================
// 4) الطيارة — منحنى الرحلة والمضاعف المعروض
// ============================================================================

export interface FlightPoint {
  /** 0..1 من اليسار لليمين. */
  x: number;
  /** 0..1 من الأسفل للأعلى. */
  y: number;
}

/** نقطة على منحنى صعود متسارع (p=0 أسفل اليسار، p=1 أعلى اليمين). */
export function flightPoint(progress: number, rise = 1.45): FlightPoint {
  const p = clamp01(progress);
  return { x: p, y: 1 - Math.pow(p, Math.max(0.4, rise)) };
}

/**
 * المضاعف المعروض عند تقدم p نحو المضاعف النهائي.
 * يبدأ من 1 وينمو متسارعاً كي يبدو كطيران حقيقي لا كخط مستقيم.
 */
export function flightMultiplier(progress: number, targetMultiplier: number, curve = 2.4): number {
  const p = clamp01(progress);
  const target = Math.max(1, Number.isFinite(targetMultiplier) ? targetMultiplier : 1);
  return 1 + (target - 1) * Math.pow(p, Math.max(0.4, curve));
}

// ============================================================================
// 5) السلوت — بناء شريط البكرة
// ============================================================================

/**
 * شريط بكرة ينتهي بالعمود النهائي القادم من الخادم.
 * الجزء العلوي مجرد رموز تعبئة من المجموعة، والنتيجة تبقى آخر `rows` رمزاً.
 */
export function buildReelStrip(
  pool: ReadonlyArray<string>,
  finalColumn: ReadonlyArray<string>,
  length: number,
): string[] {
  const symbols = pool.length > 0 ? pool : ['🍋'];
  const rows = finalColumn.length;
  const safeLength = Math.max(rows, Math.trunc(length));
  const strip: string[] = [];
  for (let index = 0; index < safeLength - rows; index += 1) {
    strip.push(symbols[index % symbols.length]);
  }
  strip.push(...finalColumn);
  return strip;
}
