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
