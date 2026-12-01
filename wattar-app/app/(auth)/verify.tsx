/**
 * Wattar App — صفحة التحقق OTP
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, ShieldCheck } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { getPendingPhone, clearPendingPhone } from '@/lib/pending';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import {
  AmbientBackdrop,
  AppText,
  Button,
  Card,
  GlowBadge,
  IconTile,
  PressableScale,
  Reveal,
} from '@/components/ui';

const CODE_LENGTH = 6;

export default function VerifyScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { verifyOtp, loading, error } = useAuthStore();
  const [code, setCode] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [phone, setPhone] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const inputs = useRef<(TextInput | null)[]>([]);

  useEffect(() => {
    getPendingPhone().then(setPhone);
  }, []);

  const handleVerify = async (fullCode?: string) => {
    const codeStr = fullCode ?? code.join('');
    if (codeStr.length !== CODE_LENGTH || !phone) {
      if (!phone) Alert.alert('تعذر المتابعة', 'لم نجد رقم الهاتف، ارجع وأدخله من جديد.');
      return;
    }

    try {
      await verifyOtp(phone, codeStr);
      await clearPendingPhone();
      router.replace('/(tabs)');
    } catch {
      // الخطأ يظهر من المتجر.
    }
  };

  const handleCodeChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '');

    if (!digits) {
      const cleared = [...code];
      cleared[index] = '';
      setCode(cleared);
      return;
    }

    // لصق رمز كامل: نوزّعه على الخانات بدل تجاهله.
    if (digits.length > 1) {
      const filled = [...code];
      for (let offset = 0; offset < digits.length && index + offset < CODE_LENGTH; offset += 1) {
        filled[index + offset] = digits[offset];
      }
      setCode(filled);
      if (filled.every(Boolean)) void handleVerify(filled.join(''));
      else inputs.current[Math.min(index + digits.length, CODE_LENGTH - 1)]?.focus();
      return;
    }

    const next = [...code];
    next[index] = digits;
    setCode(next);

    if (index < CODE_LENGTH - 1) {
      inputs.current[index + 1]?.focus();
    }
    if (next.every(Boolean)) void handleVerify(next.join(''));
  };

  const handleResend = async () => {
    if (!phone || resending) return;
    const { signInWithPhone } = useAuthStore.getState();
    setResending(true);
    try {
      await signInWithPhone(phone);
      Alert.alert('تم الإرسال', 'أرسلنا رمزًا جديدًا إلى رقمك.');
    } catch (caught: unknown) {
      Alert.alert('تعذر الإرسال', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setResending(false);
    }
  };

  const incomplete = code.some((digit) => !digit);

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={gradients.screen} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <AmbientBackdrop variant="warm" />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <PressableScale
            onPress={() => router.replace('/(auth)/login')}
            accessibilityLabel="العودة إلى خيارات الدخول"
            style={styles.backButton}
          >
            <ChevronRight size={18} color={colors.textSecondary} />
            <AppText variant="caption" color={colors.textSecondary}>خيارات الدخول</AppText>
          </PressableScale>
        </Reveal>

        <Reveal index={1}>
          <View style={styles.header}>
            <IconTile color={colors.teal} size={58} radiusSize="md">
              <ShieldCheck size={28} color={colors.teal} />
            </IconTile>
            <GlowBadge label="التحقق بخطوتين" color={colors.teal} />
            <AppText variant="h1" align="center" style={styles.title}>رمز التحقق</AppText>
            <AppText variant="body" color={colors.textSecondary} align="center" style={styles.subtitle}>
              {phone ? `أرسلنا رمزًا مكوّنًا من ${CODE_LENGTH} أرقام إلى ${phone}` : 'أرسلنا رمزًا إلى رقم هاتفك.'}
            </AppText>
          </View>
        </Reveal>

        <Reveal index={2}>
          <Card padded radiusSize="xl" glowColor={colors.primaryGlow}>
            <LinearGradient
              colors={gradients.aurora}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            <View style={styles.codeRow}>
              {code.map((digit, index) => (
                <View key={index} style={[styles.codeCell, digit ? styles.codeCellFilled : null]}>
                  <TextInput
                    ref={(ref) => { inputs.current[index] = ref; }}
                    style={styles.codeInput}
                    value={digit}
                    onChangeText={(value) => handleCodeChange(index, value)}
                    keyboardType="number-pad"
                    maxLength={1}
                    autoFocus={index === 0}
                    autoComplete="sms-otp"
                    textContentType="oneTimeCode"
                    editable={!loading}
                    accessibilityLabel={`الرقم ${index + 1} من ${CODE_LENGTH}`}
                    selectTextOnFocus
                  />
                </View>
              ))}
            </View>

            {error ? (
              <AppText accessibilityRole="alert" variant="caption" color={colors.danger} align="center" style={styles.error}>
                {error}
              </AppText>
            ) : null}

            <Button
              label="تأكيد الرمز"
              onPress={() => void handleVerify()}
              loading={loading}
              disabled={incomplete || loading}
              fullWidth
              size="lg"
              style={styles.submit}
            />

            <View style={styles.footer}>
              <AppText variant="caption" color={colors.textSecondary}>لم يصلك الرمز؟</AppText>
              <PressableScale
                onPress={() => void handleResend()}
                disabled={resending || loading}
                accessibilityLabel="إعادة إرسال الرمز"
                style={styles.resendLink}
                hitSlop={8}
              >
                <AppText variant="caption" color={colors.primaryLight}>
                  {resending ? 'جارٍ الإرسال…' : 'إعادة الإرسال'}
                </AppText>
              </PressableScale>
            </View>
          </Card>
        </Reveal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundDeep },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    paddingBottom: space.xxl,
  },
  backButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
  },
  header: { alignItems: 'center', gap: 8, marginTop: space.sm, marginBottom: space.lg },
  title: { marginTop: 2 },
  subtitle: { maxWidth: 300 },
  codeRow: { flexDirection: 'row', gap: 6, marginBottom: space.lg },
  codeCell: {
    flex: 1,
    minWidth: 0,
    height: 58,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surfaceGlass,
    overflow: 'hidden',
  },
  codeCellFilled: { borderColor: colors.primary },
  codeInput: {
    flex: 1,
    color: colors.text,
    fontSize: 24,
    fontFamily: fonts.bold,
    textAlign: 'center',
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  error: { marginBottom: space.sm },
  submit: { marginTop: space.xs },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: space.sm,
  },
  resendLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 2 },
});
