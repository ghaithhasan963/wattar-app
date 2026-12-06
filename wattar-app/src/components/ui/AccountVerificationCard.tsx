/**
 * Wattar — بطاقة توثيق الحساب.
 *
 * توثيق الحساب مسار واحد يشمل التحقق بالكاميرا، فلا توجد بطاقة منفصلة
 * لتحقق الجنس. الشاشة التفصيلية هي /profile/verification.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { colors, radius, space } from '@/lib/theme';
import { describeGenderVerification } from '@/lib/genderVerification';
import { useGenderVerification } from '@/lib/useGenderVerification';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { Icon3D } from './Icon3D';

const TONE_STYLES = {
  idle: { color: colors.gold, background: colors.goldSoft, border: colors.goldLine },
  pending: { color: colors.primary, background: colors.primarySoft, border: colors.borderStrong },
  success: { color: colors.teal, background: colors.tealSoft, border: colors.tealLine },
  retry: { color: colors.danger, background: colors.dangerSoft, border: colors.dangerLine },
} as const;

export function AccountVerificationCard({
  profileId,
  verifiedAt,
  onPress,
  style,
}: {
  profileId?: string | null;
  verifiedAt?: string | null;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { verification, loading } = useGenderVerification(profileId);
  const view = describeGenderVerification(verification, verifiedAt);
  const tone = TONE_STYLES[view.tone];
  const iconName = view.tone === 'success' ? 'verified' : view.tone === 'pending' ? 'star' : 'shield';
  const showCameraIcon = view.tone === 'idle' || view.tone === 'retry';

  return (
    <Card padded style={[styles.card, style]} borderColor={tone.border} glowColor={tone.color}>
      <View style={styles.headRow}>
        <AppText variant="micro" color={colors.textMuted} align="right">توثيق الحساب</AppText>
        <AppText variant="micro" color={colors.textMuted} align="right">بالكاميرا</AppText>
      </View>
      <View style={styles.statusRow}>
        <View style={[styles.icon, { backgroundColor: tone.background, borderColor: tone.border }]}>
          <Icon3D name={iconName} size={22} />
        </View>
        <View style={styles.copy}>
          <AppText variant="label" color={colors.text} align="right">{view.title}</AppText>
          <AppText variant="caption" color={colors.textSecondary} align="right">{view.caption}</AppText>
        </View>
      </View>
      <Button
        label={view.actionLabel}
        onPress={onPress}
        variant={view.tone === 'success' || view.tone === 'pending' ? 'ghost' : 'teal'}
        size="sm"
        fullWidth
        disabled={loading}
        icon={showCameraIcon ? <Icon3D name="scan" size={16} /> : <ChevronLeft size={14} color={colors.textSecondary} />}
        accessibilityLabel={view.actionLabel}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, borderRadius: radius.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  copy: { flex: 1, gap: 2, minWidth: 0 },
});
