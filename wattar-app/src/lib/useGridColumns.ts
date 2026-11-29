/**
 * Wattar — تخطيط شبكي متجاوب.
 * يختار عدد الأعمدة من العرض الفعلي للجهاز بدل قيم ثابتة قد تفيض على الشاشات الصغيرة.
 */
import { useWindowDimensions } from 'react-native';

interface GridColumnsOptions {
  minColumnWidth?: number;
  gap?: number;
  maxColumns?: number;
  horizontalPadding?: number;
}

export function useGridColumns({
  minColumnWidth = 140,
  gap = 12,
  maxColumns = 3,
  horizontalPadding = 16,
}: GridColumnsOptions = {}): number {
  const { width } = useWindowDimensions();
  const usableWidth = Math.max(0, width - horizontalPadding * 2);
  const columns = Math.floor((usableWidth + gap) / (minColumnWidth + gap));
  return Math.max(1, Math.min(maxColumns, columns));
}
