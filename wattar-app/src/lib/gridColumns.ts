/**
 * Wattar — اختيار عدد أعمدة الشبكة من العرض المتاح.
 * دالة نقية لسهولة الاختبار؛ `useGridColumns` يمرّر عرض الجهاز إليها.
 */
export interface GridColumnsOptions {
  minColumnWidth?: number;
  gap?: number;
  maxColumns?: number;
  horizontalPadding?: number;
}

export function getGridColumns(
  width: number,
  {
    minColumnWidth = 140,
    gap = 12,
    maxColumns = 3,
    horizontalPadding = 16,
  }: GridColumnsOptions = {},
): number {
  const usableWidth = Math.max(0, width - horizontalPadding * 2);
  const columns = Math.floor((usableWidth + gap) / (minColumnWidth + gap));
  return Math.max(1, Math.min(maxColumns, columns));
}

/**
 * عرض البطاقة داخل الشبكة. يُستخدم في المكوّنات بدل حساب العرض يدوياً،
 * فيبقى الصف الأخير متوازناً ولا تفيض البطاقات على الشاشات الضيقة.
 */
export function getGridItemWidth(
  width: number,
  columns: number,
  { gap = 12, horizontalPadding = 16 }: Pick<GridColumnsOptions, 'gap' | 'horizontalPadding'> = {},
): number {
  const safeColumns = Math.max(1, Math.floor(columns));
  const usableWidth = Math.max(0, width - horizontalPadding * 2);
  return Math.max(0, (usableWidth - gap * (safeColumns - 1)) / safeColumns);
}
