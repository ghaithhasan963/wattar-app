import { describe, expect, it } from 'vitest';
import { getGridColumns } from './gridColumns';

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
