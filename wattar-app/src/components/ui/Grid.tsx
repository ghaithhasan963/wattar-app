/**
 * Wattar — شبكة أزرار/بطاقات متجاوبة.
 *
 * تحسب الأعمدة من عرض الجهاز، ثم تجمع العناصر في صفوف كاملة وتوسّط الصف
 * الأخير؛ بهذا لا يبقى زر يتيم على اليسار ولا تفيض البطاقات على 320dp.
 */
import React from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { getGridColumns, getGridItemWidth } from '@/lib/gridColumns';
import { space } from '@/lib/theme';

export interface ResponsiveGridProps {
  children: React.ReactNode;
  minColumnWidth?: number;
  gap?: number;
  maxColumns?: number;
  horizontalPadding?: number;
  /** عرض الحاوية الفعلي عندما تكون الشبكة داخل بطاقة ذات حشوة خاصة. */
  containerWidth?: number;
  style?: StyleProp<ViewStyle>;
  rowStyle?: StyleProp<ViewStyle>;
  itemStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function ResponsiveGrid({
  children,
  minColumnWidth = 140,
  gap = space.sm,
  maxColumns = 3,
  horizontalPadding = space.lg,
  containerWidth,
  style,
  rowStyle,
  itemStyle,
  accessibilityLabel,
}: ResponsiveGridProps) {
  const { width: windowWidth } = useWindowDimensions();
  const width = containerWidth ?? windowWidth;
  const columns = getGridColumns(width, { minColumnWidth, gap, maxColumns, horizontalPadding });
  const itemWidth = getGridItemWidth(width, columns, { gap, horizontalPadding });
  const items = React.Children.toArray(children);

  const rows: React.ReactNode[][] = [];
  for (let index = 0; index < items.length; index += columns) {
    rows.push(items.slice(index, index + columns));
  }

  return (
    <View style={[styles.grid, style]} accessibilityLabel={accessibilityLabel}>
      {rows.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={[styles.row, { gap }, rowStyle]}>
          {row.map((item, itemIndex) => (
            <View key={`cell-${rowIndex}-${itemIndex}`} style={[{ width: itemWidth }, itemStyle]}>
              {item}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { width: '100%' },
  row: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'center' },
});
