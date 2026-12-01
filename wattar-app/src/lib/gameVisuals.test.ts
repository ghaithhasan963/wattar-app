import { describe, expect, it } from 'vitest';
import {
  buildReelStrip,
  DIE_FACE_PIPS,
  diePipCells,
  flightMultiplier,
  flightPoint,
  plinkoLayout,
  plinkoPathPoints,
  plinkoSlotCenter,
  wheelTargetRotation,
} from './gameVisuals';

describe('وجوه النرد', () => {
  it('لكل وجه 1..6 عدد نقاط صحيح ومتماثل', () => {
    for (let value = 1; value <= 6; value += 1) {
      const cells = diePipCells(value);
      expect(cells).toHaveLength(9);
      expect(cells.filter(Boolean)).toHaveLength(DIE_FACE_PIPS[value].length);
    }
    expect(diePipCells(1)).toEqual([false, false, false, false, true, false, false, false, false]);
    expect(diePipCells(6).filter(Boolean)).toHaveLength(6);
  });

  it('الوجه 6 يحمل نقاط العمودين دون الوسط', () => {
    const cells = diePipCells(6);
    expect(cells[0]).toBe(true);
    expect(cells[2]).toBe(true);
    expect(cells[3]).toBe(true);
    expect(cells[5]).toBe(true);
    expect(cells[6]).toBe(true);
    expect(cells[8]).toBe(true);
    expect(cells[4]).toBe(false);
  });

  it('القيمة الفارغة أو غير الصحيحة تعطي وجهاً بلا نقاط', () => {
    expect(diePipCells(null).filter(Boolean)).toHaveLength(0);
    expect(diePipCells(7).filter(Boolean)).toHaveLength(0);
  });
});

describe('دوران العجلة', () => {
  it('يضع مركز الخانة تحت المؤشر العلوي', () => {
    const count = 6;
    const segment = 360 / count;
    for (let index = 0; index < count; index += 1) {
      const rotation = wheelTargetRotation(0, index, count, 6);
      const center = index * segment + segment / 2;
      const pointerAngle = ((360 - rotation) % 360 + 360) % 360;
      expect(Math.abs(pointerAngle - center)).toBeLessThan(1e-9);
    }
  });

  it('يضيف دورات كاملة ويحافظ على الاستمرارية', () => {
    const first = wheelTargetRotation(0, 2, 6, 6);
    const second = wheelTargetRotation(first, 2, 6, 6);
    expect(second).toBeGreaterThan(first);
    expect((second - first) % 360).toBeCloseTo(0, 9);
  });
});

describe('تخطيط بلانغو', () => {
  it('كل صف يحمل r+2 مسماراً بتباعد ثابت', () => {
    const layout = plinkoLayout(12, 13);
    expect(layout.pegs).toHaveLength(2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13);
    for (let row = 0; row < 12; row += 1) {
      const pegs = layout.pegs.filter((peg) => peg.row === row);
      expect(pegs).toHaveLength(row + 2);
      for (let i = 1; i < pegs.length; i += 1) {
        expect(pegs[i].x - pegs[i - 1].x).toBeCloseTo(layout.pegGap, 9);
      }
    }
  });

  it('الكرة تهبط بين مسماري الصف التالي', () => {
    const rows = 12;
    const layout = plinkoLayout(rows, rows + 1);
    const path = Array.from({ length: rows }, (_, i) => (i % 2 === 0 ? 'R' : 'L')) as Array<'L' | 'R'>;
    const points = plinkoPathPoints(rows, path);
    expect(points).toHaveLength(rows + 1);
    // بعد كل خطوة (عدا الأخيرة) تكون الكرة بين مسماري الصف الذي تهبط نحوه.
    for (let step = 1; step < rows; step += 1) {
      const point = points[step];
      const pegs = layout.pegs.filter((peg) => peg.row === step);
      const nearest = pegs.reduce(
        (best, peg) => (Math.abs(peg.x - point.x) < Math.abs(best - point.x) ? peg.x : best),
        pegs[0].x,
      );
      expect(Math.abs(nearest - point.x)).toBeGreaterThanOrEqual(layout.pegGap / 2 - 1e-9);
    }
  });

  it('آخر نقطة تساوي مركز الخانة النهائية', () => {
    const rows = 12;
    const slotCount = rows + 1;
    const path: Array<'L' | 'R'> = ['R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'R'];
    const points = plinkoPathPoints(rows, path);
    const final = points[points.length - 1];
    expect(final.x).toBeCloseTo(plinkoSlotCenter(12, slotCount), 9);
    const left = plinkoPathPoints(rows, Array(rows).fill('L'));
    expect(left[left.length - 1].x).toBeCloseTo(plinkoSlotCenter(0, slotCount), 9);
  });

  it('الخانة الوسطى في المنتصف تماماً', () => {
    expect(plinkoSlotCenter(6, 13)).toBeCloseTo(0.5, 9);
    expect(plinkoSlotCenter(-4, 13)).toBeCloseTo(plinkoSlotCenter(0, 13), 9);
  });
});

describe('منحنى الطيارة', () => {
  it('يبدأ أسفل اليسار وينتهي أعلى اليمين', () => {
    expect(flightPoint(0)).toEqual({ x: 0, y: 1 });
    const end = flightPoint(1);
    expect(end.x).toBe(1);
    expect(end.y).toBeCloseTo(0, 9);
  });

  it('المضاعف يبدأ من 1 وينتهي عند الهدف', () => {
    expect(flightMultiplier(0, 10)).toBe(1);
    expect(flightMultiplier(1, 10)).toBeCloseTo(10, 9);
    expect(flightMultiplier(0.5, 10)).toBeGreaterThan(1);
    expect(flightMultiplier(0.5, 10)).toBeLessThan(10);
  });

  it('النمو متسارع: النصف الأول يعطي أقل من نصف المضاعف', () => {
    const half = flightMultiplier(0.5, 10);
    expect(half - 1).toBeLessThan((10 - 1) / 2);
  });
});

describe('شريط السلوت', () => {
  it('ينتهي دائماً بعمود النتيجة', () => {
    const final = ['🍒', '🔔', '⭐', '💎'];
    const strip = buildReelStrip(['🍋', '🍇'], final, 10);
    expect(strip).toHaveLength(10);
    expect(strip.slice(-4)).toEqual(final);
  });

  it('يطول حتى عند تمرير طول أقصر من الصفوف', () => {
    const final = ['A', 'B', 'C', 'D'];
    expect(buildReelStrip(['X'], final, 2)).toHaveLength(4);
  });
});
