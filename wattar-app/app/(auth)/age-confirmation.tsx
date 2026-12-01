import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ShieldCheck, Sparkles } from 'lucide-react-native';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { useAuthStore } from '@/store/auth';
import {
  AppText,
  Button,
  Card,
  GlowBadge,
  IconTile,
  PressableScale,
  Screen,
} from '@/components/ui';

export default function AgeConfirmationScreen() {
  const router = useRouter();
  const { completeOnboarding, profile, signOut } = useAuthStore();
  const [confirmed, setConfirmed] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const continueToApp = async () => {
    if (!confirmed || loading) return;
    if (!profile?.gender) {
      router.replace('/(auth)/complete-profile');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError('أدخل تاريخ الميلاد بصيغة سنة-شهر-يوم.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await completeOnboarding({
        gender: profile.gender,
        birthDate,
        profileVisibility: profile.profile_visibility,
      });
      router.replace('/(tabs)');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ التأكيد. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  const leaveApp = async () => {
    await signOut();
    router.replace('/(auth)/login');
  };

  return (
    <Screen ambientVariant="warm">
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <IconTile color={colors.primary} size={58} radiusSize="md">
            <ShieldCheck size={28} color={colors.primary} />
          </IconTile>
          <GlowBadge label="مجتمع آمن" color={colors.gold} icon={<Sparkles size={12} color={colors.gold} />} />
          <AppText variant="h1" align="center" style={styles.title}>تأكيد العمر</AppText>
          <AppText variant="body" color={colors.textSecondary} align="center" style={styles.subtitle}>
            استخدام وتر متاح لمن هم في الثامنة عشرة أو أكثر. يُستخدم تاريخ ميلادك للتحقق فقط، ولا يظهر للآخرين.
          </AppText>
        </View>

        <Card padded radiusSize="xl" glowColor={colors.primaryGlow}>
          <LinearGradient
            colors={gradients.aurora}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <AppText variant="label" color={colors.text} style={styles.label}>تاريخ الميلاد</AppText>
          <TextInput
            style={styles.input}
            value={birthDate}
            onChangeText={(value) => { setBirthDate(value); setError(null); }}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            keyboardType="numbers-and-punctuation"
            autoComplete="birthdate-full"
            textContentType="birthdate"
            maxLength={10}
            textAlign="left"
            editable={!loading}
          />

          <Pressable
            style={({ pressed }) => [styles.confirmRow, pressed && styles.confirmRowPressed]}
            onPress={() => setConfirmed((value) => !value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
            accessibilityLabel="أؤكد أن تاريخ الميلاد الذي أدخلته صحيح"
          >
            <View style={[styles.checkbox, confirmed && styles.checkboxChecked]}>
              {confirmed ? <AppText variant="micro" color={colors.backgroundDeep} style={styles.checkmark}>✓</AppText> : null}
            </View>
            <AppText variant="caption" color={colors.text} style={styles.confirmText}>
              أؤكد أن تاريخ الميلاد الذي أدخلته صحيح
            </AppText>
          </Pressable>

          {error ? (
            <AppText accessibilityRole="alert" variant="caption" color={colors.danger} style={styles.error}>
              {error}
            </AppText>
          ) : null}

          <Button
            label="متابعة"
            onPress={() => void continueToApp()}
            loading={loading}
            disabled={!confirmed || loading}
            fullWidth
            size="lg"
            style={styles.submit}
          />
        </Card>

        <PressableScale
          onPress={() => void leaveApp()}
          disabled={loading}
          accessibilityLabel="تسجيل الخروج"
          style={styles.leaveButton}
        >
          <AppText variant="caption" color={colors.textSecondary} align="center">
            لا أستطيع التأكيد — تسجيل الخروج
          </AppText>
        </PressableScale>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.xxl,
  },
  header: { alignItems: 'center', gap: 8, marginBottom: space.lg },
  title: { marginTop: 2 },
  subtitle: { maxWidth: 320 },
  label: { marginBottom: 9 },
  input: {
    minHeight: 52,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceGlass,
    textAlign: 'left',
  },
  confirmRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xl,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  confirmRowPressed: { opacity: 0.85 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: radius.xs,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceGlass,
  },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primaryLight },
  checkmark: { fontSize: 16, lineHeight: 20 },
  confirmText: { flex: 1, color: colors.text, fontFamily: fonts.semibold },
  error: { marginTop: space.md },
  submit: { marginTop: space.xl },
  leaveButton: { alignItems: 'center', paddingVertical: space.lg },
});
