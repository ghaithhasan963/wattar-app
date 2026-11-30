import { describe, expect, it } from 'vitest';
import { getGridColumns, getGridItemWidth } from './gridColumns';

const gamesGrid = { minColumnWidth: 140, gap: 12, maxColumns: 2, horizontalPadding: 16 };
const profileGrid = { minColumnWidth: 132, gap: 12, maxColumns: 3, horizontalPadding: 16 };

describe('اختيار أعمدة الشبكة', () => {
  it('يعطي عموداً واحداً على 320dp في شبكة الألعاب والمتجر', () => {
    expect(getGridColumns(320, gamesGrid)).toBe(1);
  });

  it('يعطي عمودين على 360dp و390dp في شبكة الألعاب والمتجر', () => {
    expect(getGridColumns(360, gamesGrid)).toBe(2);
    expect(getGridColumns(390, gamesGrid)).toBe(2);
  });

  it('يبقي إجراءات الملف الشخصي عمودين على المقاسات الثلاثة', () => {
    expect(getGridColumns(320, profileGrid)).toBe(2);
    expect(getGridColumns(360, profileGrid)).toBe(2);
    expect(getGridColumns(390, profileGrid)).toBe(2);
  });

  it('لا ينزل عن عمود واحد حتى مع عرض صفري أو سالب', () => {
    expect(getGridColumns(0)).toBe(1);
    expect(getGridColumns(-100)).toBe(1);
  });

  it('يحترم الحد الأعلى للأعمدة على الشاشات العريضة', () => {
    expect(getGridColumns(1200, gamesGrid)).toBe(2);
    expect(getGridColumns(1200)).toBe(3);
  });

  it('يتعامل مع فجوة صفرية دون قسمة على صفر', () => {
    expect(getGridColumns(320, { minColumnWidth: 140, gap: 0, maxColumns: 2 })).toBe(2);
  });
});

describe('عرض بطاقات الشبكة', () => {
  it("يوزّع أزرار الملف الشخصي بالتساوي على المقاسات الثلاثة", () => {
    const options = { gap: 8, horizontalPadding: 16 };
    for (const width of [320, 360, 390]) {
      const columns = getGridColumns(width, { ...profileGrid, gap: options.gap });
      const itemWidth = getGridItemWidth(width, columns, options);
      const total = itemWidth * columns + options.gap * (columns - 1);
      expect(total).toBeCloseTo(width - options.horizontalPadding * 2, 5);
      expect(itemWidth).toBeGreaterThan(100);
    }
  });

  it('يمنع العرض السالب عند عرض صغير جداً', () => {
    expect(getGridItemWidth(24, 3, { gap: 12, horizontalPadding: 16 })).toBe(0);
  });
});
