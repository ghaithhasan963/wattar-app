/**
 * Wattar — تخطيط شبكي متجاوب.
 * يختار عدد الأعمدة من العرض الفعلي للجهاز بدل قيم ثابتة قد تفيض على الشاشات الصغيرة.
 */
import { useWindowDimensions } from 'react-native';
import { getGridColumns, type GridColumnsOptions } from './gridColumns';

export function useGridColumns(options: GridColumnsOptions = {}): number {
  const { width } = useWindowDimensions();
  return getGridColumns(width, options);
}
