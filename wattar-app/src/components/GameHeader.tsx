/**
 * Wattar — ترويسة موحّدة لشاشات الألعاب.
 * تبقى العرض فقط؛ الرصيد يأتي من متجر الجلسة ولا يُعدّل هنا.
 */
import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, Gamepad2 } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { AppText } from '@/components/ui/AppText';
import { colors, gradients, radius, shadow, space } from '@/lib/theme';

interface GameHeaderProps {
  title: string;
  subtitle: string;
  balance: number;
  accent?: string;
  badge?: string;
  style?: StyleProp<ViewStyle>;
}

export function GameHeader({
  title,
  subtitle,
  balance,
  accent = colors.gold,
  badge,
  style,
}: GameHeaderProps) {
  const router = useRouter();
  const coinBalance = Number.isFinite(balance) ? Math.max(0, Math.trunc(balance)) : 0;

  return (
    <View style={[styles.container, style]}>
      <LinearGradient colors={gradients.hero} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.topRow}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="العودة إلى الألعاب"
        >
          <ArrowRight size={19} color={colors.text} />
        </Pressable>
        <View style={styles.titleCopy}>
          <View style={styles.eyebrowRow}>
            <Gamepad2 size={12} color={accent} />
            <AppText variant="micro" color={accent}>WATTAR · ألعاب COIN</AppText>
          </View>
          <AppText variant="h2" color={colors.text} numberOfLines={1}>{title}</AppText>
        </View>
        <View style={styles.balanceCard} accessibilityLabel={`رصيد Coin ${coinBalance.toLocaleString('ar')}`}>
          <CurrencyIcon currency="coin" size={32} />
          <View style={styles.balanceCopy}>
            <AppText variant="micro" color={colors.textSecondary}>Coin</AppText>
            <AppText variant="label" color={colors.gold}>{coinBalance.toLocaleString('ar')}</AppText>
          </View>
        </View>
      </View>
      <View style={styles.bottomRow}>
        <AppText variant="caption" color={colors.textSecondary} style={styles.subtitle}>{subtitle}</AppText>
        {badge ? (
          <View style={[styles.badge, { borderColor: accent }]}>
            <AppText variant="micro" color={accent}>{badge}</AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: space.lg,
    gap: space.md,
    overflow: 'hidden',
    ...shadow.card,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  titleCopy: { flex: 1, minWidth: 0, gap: 2 },
  eyebrowRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  balanceCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 0,
  },
  balanceCopy: { alignItems: 'flex-end', gap: 1 },
  bottomRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  subtitle: { flex: 1, lineHeight: 18 },
  badge: {
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    backgroundColor: colors.surfaceGlass,
    flexShrink: 0,
  },
});
