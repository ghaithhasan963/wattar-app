/**
 * Wattar — بطاقة تحقق الجنس المشتركة بين الملف الشخصي والإعدادات.
 * التفاصيل وتدفق الكاميرا يبقيان داخل شاشة تعديل الملف.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BadgeCheck, Camera, ChevronLeft, Clock3, ShieldCheck } from 'lucide-react-native';
import { colors, radius, space } from '@/lib/theme';
import { describeGenderVerification } from '@/lib/genderVerification';
import { useGenderVerification } from '@/lib/useGenderVerification';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

const TONE_STYLES = {
  idle: { color: colors.gold, background: colors.goldSoft, border: colors.goldLine },
  pending: { color: colors.primary, background: colors.primarySoft, border: colors.borderStrong },
  success: { color: colors.teal, background: colors.tealSoft, border: colors.tealLine },
  retry: { color: colors.danger, background: colors.dangerSoft, border: colors.dangerLine },
} as const;

export function GenderVerificationCard({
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
  const Icon = view.tone === 'success' ? BadgeCheck : view.tone === 'pending' ? Clock3 : ShieldCheck;
  const showCameraIcon = view.tone === 'idle' || view.tone === 'retry';

  return (
    <Card padded style={[styles.card, style]} borderColor={tone.border}>
      <AppText variant="micro" color={colors.textMuted} align="right">تحقق الجنس بالكاميرا</AppText>
      <View style={styles.statusRow}>
        <View style={[styles.icon, { backgroundColor: tone.background, borderColor: tone.border }]}>
          <Icon size={19} color={tone.color} />
        </View>
        <View style={styles.copy}>
          <AppText variant="label" color={colors.text} align="right">{view.title}</AppText>
          <AppText variant="caption" color={colors.textSecondary} align="right">{view.caption}</AppText>
        </View>
      </View>
      <Button
        label={view.actionLabel}
        onPress={onPress}
        variant={view.tone === 'success' ? 'ghost' : view.tone === 'pending' ? 'ghost' : 'teal'}
        size="sm"
        fullWidth
        disabled={loading}
        icon={showCameraIcon ? <Camera size={14} color={colors.inkTeal} /> : <ChevronLeft size={14} color={colors.textSecondary} />}
        accessibilityLabel={view.actionLabel}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, borderRadius: radius.lg },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  copy: { flex: 1, gap: 2 },
});
