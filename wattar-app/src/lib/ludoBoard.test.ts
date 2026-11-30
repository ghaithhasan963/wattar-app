import { describe, expect, it } from 'vitest';
import {
  LUDO_BASE_SLOTS,
  LUDO_HOME_COLUMNS,
  LUDO_HOME_SPOT,
  LUDO_START_OFFSETS,
  LUDO_TRACK,
  isSafeRelativePosition,
  relativeTrackCell,
  tokenPoint,
  trackCell,
} from './ludoBoard';

describe('خريطة لوح اللودو', () => {
  it('المسار 52 خانة بلا تكرار', () => {
    expect(LUDO_TRACK).toHaveLength(52);
    const keys = new Set(LUDO_TRACK.map((cell) => `${cell.row}:${cell.col}`));
    expect(keys.size).toBe(52);
  });

  it('خانات الانطلاق في الزوايا الأربع الصحيحة', () => {
    expect(trackCell(0)).toEqual({ row: 6, col: 1 });
    expect(trackCell(13)).toEqual({ row: 1, col: 8 });
    expect(trackCell(26)).toEqual({ row: 8, col: 13 });
    expect(trackCell(39)).toEqual({ row: 13, col: 6 });
  });

  it('إزاحات الانطلاق تطابق محرك الخادم', () => {
    expect(LUDO_START_OFFSETS).toEqual({ 0: 0, 1: 13, 2: 26, 3: 39 });
    expect(relativeTrackCell(1, 0)).toEqual({ row: 1, col: 8 });
    expect(relativeTrackCell(2, 0)).toEqual({ row: 8, col: 13 });
    expect(relativeTrackCell(3, 0)).toEqual({ row: 13, col: 6 });
  });

  it('الالتفاف حول المسار يعود للبداية', () => {
    expect(relativeTrackCell(0, 52)).toEqual(trackCell(0));
    expect(relativeTrackCell(1, 39)).toEqual(trackCell(52 % 52));
  });

  it('ممر المنزل 5 خانات لكل مقعد', () => {
    for (const seat of [0, 1, 2, 3]) {
      expect(LUDO_HOME_COLUMNS[seat]).toHaveLength(5);
    }
  });

  it('القطعة في القاعدة تأخذ موضع قاعدة صالحاً', () => {
    const point = tokenPoint(0, -1, 2);
    expect(point.base).toBe(true);
    expect(point.home).toBe(false);
    const slot = LUDO_BASE_SLOTS[0][2];
    expect(point.x).toBe(slot.col);
    expect(point.y).toBe(slot.row);
  });

  it('القطعة على المسار تأخذ مركز خانة المسار', () => {
    expect(tokenPoint(0, 0)).toMatchObject({ x: 1.5, y: 6.5, base: false, home: false });
    expect(tokenPoint(0, 51)).toMatchObject({ x: 0.5, y: 6.5 });
  });

  it('ممر المنزل والمنزل النهائي', () => {
    expect(tokenPoint(0, 52)).toMatchObject({ x: 1.5, y: 7.5 });
    expect(tokenPoint(0, 56)).toMatchObject({ x: 5.5, y: 7.5 });
    const home = tokenPoint(0, 57);
    expect(home.home).toBe(true);
    expect(home.x).toBeCloseTo(LUDO_HOME_SPOT[0].col, 5);
    expect(home.y).toBeCloseTo(LUDO_HOME_SPOT[0].row, 5);
  });

  it('الخانات الآمنة تشمل الانطلاق وتستثني ما بعدها', () => {
    expect(isSafeRelativePosition(0, 0)).toBe(true);
    expect(isSafeRelativePosition(0, 1)).toBe(false);
    expect(isSafeRelativePosition(0, 8)).toBe(true);
    expect(isSafeRelativePosition(0, 57)).toBe(true);
  });

  it('يتعامل مع مؤشر خارج النطاق دون رمي', () => {
    expect(trackCell(-3)).toEqual(LUDO_TRACK[0]);
    expect(trackCell(99)).toEqual(LUDO_TRACK[0]);
  });
});
