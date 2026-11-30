/**
 * Wattar — هيكل العرض الموحّد لشاشات اللعب.
 * يوفّر مسرحاً بصرياً ثابتاً، شريط نتيجة، وشريط أزرار، دون أي حساب للنتيجة.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppText } from '@/components/ui/AppText';
import { Button, type ButtonProps } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, gradients, radius, shadow, space } from '@/lib/theme';

export function GameStage({
  title,
  caption,
  badge,
  accent = colors.gold,
  children,
  style,
}: {
  title: string;
  caption?: string;
  badge?: string;
  accent?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card padded style={[styles.stage, style]} borderColor={colors.borderSoft} radiusSize="xl">
      <LinearGradient colors={gradients.stageFade} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <AppText variant="micro" color={accent}>{title}</AppText>
          {caption ? <AppText variant="caption" color={colors.textSecondary}>{caption}</AppText> : null}
        </View>
        {badge ? (
          <View style={[styles.badge, { borderColor: accent }]}>
            <AppText variant="micro" color={accent}>{badge}</AppText>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>{children}</View>
    </Card>
  );
}

export function GameResultBanner({
  won,
  title,
  detail,
  style,
}: {
  won: boolean;
  title: string;
  detail?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = won
    ? { gradient: gradients.teal, border: colors.tealLine, text: colors.teal }
    : { gradient: gradients.danger, border: colors.dangerLine, text: colors.danger };
  return (
    <View style={[styles.result, { borderColor: palette.border }, style]}>
      <LinearGradient colors={palette.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <AppText variant="title" color={colors.text} align="center">{title}</AppText>
      {detail ? <AppText variant="caption" color={colors.text} align="center">{detail}</AppText> : null}
      <View style={[styles.resultLine, { backgroundColor: palette.text }]} />
    </View>
  );
}

export function GameMetric({
  label,
  value,
  accent = colors.text,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <View style={styles.metric}>
      <AppText variant="micro" color={colors.textSecondary}>{label}</AppText>
      <AppText variant="numeric" color={accent} align="center">{value}</AppText>
    </View>
  );
}

export function GameActionButton(props: ButtonProps) {
  return <Button size="lg" fullWidth {...props} />;
}

const styles = StyleSheet.create({
  stage: {
    gap: space.md,
    overflow: 'hidden',
    ...shadow.card,
  },
  heading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  headingCopy: { flex: 1, gap: 2 },
  badge: {
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    backgroundColor: colors.surfaceGlass,
  },
  body: { gap: space.md },
  result: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: 3,
    overflow: 'hidden',
  },
  resultLine: { height: 2, width: 48, borderRadius: 2, alignSelf: 'center', marginTop: 4 },
  metric: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
});
