import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChevronRight, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { describeAuthError, describeRecoveryRequestError, RECOVERY_EMAIL_SENT_MESSAGE } from '@/lib/authMessages';
import { checkRecoveryAllowance, describeRecoveryWait, readAttempts, recordAttempt } from '@/lib/recovery';
import {
  AmbientBackdrop,
  AppText,
  Button,
  Card,
  GlowBadge,
  GradientBorder,
  PressableScale,
  Reveal,
} from '@/components/ui';

type EmailMode = 'sign-in' | 'sign-up';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EmailAuthScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { mode: requestedMode } = useLocalSearchParams<{ mode?: string }>();
  const { signInWithEmail, signUpWithEmail, loading } = useAuthStore();
  const [mode, setMode] = useState<EmailMode>(requestedMode === 'sign-up' ? 'sign-up' : 'sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSending, setResetSending] = useState(false);

  useEffect(() => {
    setMode(requestedMode === 'sign-up' ? 'sign-up' : 'sign-in');
  }, [requestedMode]);

  const submit = async () => {
    setError(null);
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('أدخل بريدًا إلكترونيًا صحيحًا.');
      return;
    }
    if (!password) {
      setError('أدخل كلمة المرور للمتابعة.');
      return;
    }
    if (mode === 'sign-up' && (password.length < 8 || password.length > 128)) {
      setError('استخدم كلمة مرور من 8 إلى 128 حرفًا لزيادة أمان حسابك.');
      return;
    }
    if (mode === 'sign-up' && password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    try {
      if (mode === 'sign-in') {
        await signInWithEmail(normalizedEmail, password);
        const profile = useAuthStore.getState().profile;
        router.replace(
          !profile?.onboarding_completed_at
            ? '/(auth)/complete-profile'
            : !profile.adult_confirmed_at
              ? '/(auth)/age-confirmation'
              : '/(tabs)',
        );
        return;
      }

      const emailConfirmationRequired = await signUpWithEmail(normalizedEmail, password);
      if (emailConfirmationRequired) {
        Alert.alert(
          'باقي خطوة واحدة',
          'أرسلنا رابط تأكيد إلى بريدك الإلكتروني. افتحه للعودة إلى التطبيق ومتابعة إعداد حسابك.',
          [{ text: 'حسنًا', onPress: () => setMode('sign-in') }],
        );
        return;
      }
      router.replace('/(auth)/complete-profile');
    } catch (submitError: unknown) {
      setError(describeAuthError(submitError));
    }
  };

  const switchMode = (nextMode: EmailMode) => {
    setMode(nextMode);
    setError(null);
    setConfirmPassword('');
  };

  const sendPasswordReset = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('أدخل بريدك الإلكتروني أولًا لإرسال رابط إعادة التعيين.');
      return;
    }

    setError(null);

    // حدّ محاولات محلي (يُكمله حدّ Supabase على الخادم).
    const requestedAt = Date.now();
    try {
      const allowance = checkRecoveryAllowance(await readAttempts(AsyncStorage, requestedAt), requestedAt);
      if (!allowance.allowed) {
        setError(describeRecoveryWait(allowance.reason ?? 'cooldown', allowance.retryAfterMs));
        return;
      }
    } catch {
      // تعذّر قراءة التخزين المحلي: نكمل، والخادم يفرض حدّه.
    }

    setResetSending(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: Linking.createURL('callback', { queryParams: { flow: 'recovery' } }),
      });
      if (resetError) throw resetError;
      // رسالة محايدة: لا تكشف إن كان البريد مسجّلاً.
      Alert.alert('تحقق من بريدك', RECOVERY_EMAIL_SENT_MESSAGE);
    } catch (resetError: unknown) {
      setError(describeRecoveryRequestError(resetError));
    } finally {
      try {
        await recordAttempt(AsyncStorage, Date.now());
      } catch {
        // لا نُفشل الطلب بسبب التخزين المحلي.
      }
      setResetSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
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
          <View style={styles.brand}>
            <GradientBorder
              radiusSize="lg"
              borderGradient={gradients.rimGold}
              style={styles.logoFrame}
              innerStyle={styles.logoInner}
            >
              <Image source={require('../../assets/wattar-icon.png')} style={styles.logo} />
            </GradientBorder>
            <GlowBadge
              label="أهلاً بك في وتر"
              color={colors.gold}
              icon={<Sparkles size={12} color={colors.gold} />}
            />
            <AppText variant="h1" align="center" style={styles.title}>
              {mode === 'sign-in' ? 'سعداء بعودتك' : 'مكانك بيننا'}
            </AppText>
            <AppText variant="body" color={colors.textSecondary} align="center" style={styles.subtitle}>
              {mode === 'sign-in' ? 'سجّل دخولك وتابع عالمك الصوتي.' : 'أنشئ حسابك وابدأ حكايتك بصوتك.'}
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

            <View style={styles.modeSwitch}>
              {(['sign-in', 'sign-up'] as const).map((key) => {
                const active = mode === key;
                const label = key === 'sign-in' ? 'تسجيل الدخول' : 'حساب جديد';
                return (
                  <PressableScale
                    key={key}
                    onPress={() => switchMode(key)}
                    disabled={loading}
                    accessibilityLabel={label}
                    style={styles.modeChip}
                  >
                    {active ? (
                      <LinearGradient
                        colors={gradients.primary}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.modeTab}
                      >
                        <AppText variant="label" color={colors.text} align="center">{label}</AppText>
                      </LinearGradient>
                    ) : (
                      <View style={[styles.modeTab, styles.modeTabIdle]}>
                        <AppText variant="label" color={colors.textSecondary} align="center">{label}</AppText>
                      </View>
                    )}
                  </PressableScale>
                );
              })}
            </View>

            <AppText variant="label" color={colors.text} style={styles.label}>البريد الإلكتروني</AppText>
            <View style={styles.inputWrap}>
              <Mail size={18} color={colors.textMuted} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={(value) => { setEmail(value); setError(null); }}
                placeholder="name@example.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                editable={!loading}
              />
            </View>

            <AppText variant="label" color={colors.text} style={styles.label}>كلمة المرور</AppText>
            <View style={styles.inputWrap}>
              <Lock size={18} color={colors.textMuted} />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={(value) => { setPassword(value); setError(null); }}
                placeholder={mode === 'sign-up' ? '8 أحرف على الأقل' : 'أدخل كلمة المرور'}
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!passwordVisible}
                autoCapitalize="none"
                autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
                textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
                returnKeyType={mode === 'sign-up' ? 'next' : 'go'}
                onSubmitEditing={mode === 'sign-in' ? submit : undefined}
                editable={!loading}
              />
              <PressableScale
                onPress={() => setPasswordVisible((visible) => !visible)}
                accessibilityLabel={passwordVisible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                style={styles.eyeToggle}
                hitSlop={8}
              >
                {passwordVisible
                  ? <EyeOff size={18} color={colors.textSecondary} />
                  : <Eye size={18} color={colors.textSecondary} />}
              </PressableScale>
            </View>

            {mode === 'sign-up' && (
              <>
                <AppText variant="label" color={colors.text} style={styles.label}>تأكيد كلمة المرور</AppText>
                <View style={styles.inputWrap}>
                  <ShieldCheck size={18} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    value={confirmPassword}
                    onChangeText={(value) => { setConfirmPassword(value); setError(null); }}
                    placeholder="أعد كتابة كلمة المرور"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!passwordVisible}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="go"
                    onSubmitEditing={submit}
                    editable={!loading}
                  />
                </View>
              </>
            )}

            {error && (
              <AppText accessibilityRole="alert" variant="caption" color={colors.danger} style={styles.error}>
                {error}
              </AppText>
            )}

            {mode === 'sign-in' && (
              <PressableScale
                onPress={() => void sendPasswordReset()}
                disabled={loading || resetSending}
                accessibilityLabel="نسيت كلمة المرور"
                style={styles.forgotPassword}
              >
                <AppText variant="caption" color={colors.primaryLight}>
                  {resetSending ? 'جارٍ إرسال الرابط...' : 'نسيت كلمة المرور؟'}
                </AppText>
              </PressableScale>
            )}

            <Button
              label={mode === 'sign-in' ? 'تسجيل الدخول' : 'إنشاء حسابي'}
              onPress={submit}
              loading={loading}
              disabled={loading}
              fullWidth
              size="lg"
              style={styles.submitButton}
            />

            <View style={styles.footer}>
              <AppText variant="caption" color={colors.textSecondary}>
                {mode === 'sign-in' ? 'ليس لديك حساب؟' : 'لديك حساب بالفعل؟'}
              </AppText>
              <PressableScale
                onPress={() => switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
                disabled={loading}
                accessibilityLabel={mode === 'sign-in' ? 'إنشاء حساب' : 'تسجيل الدخول'}
                style={styles.footerLink}
                hitSlop={8}
              >
                <AppText variant="caption" color={colors.primaryLight}>
                  {mode === 'sign-in' ? 'إنشاء حساب' : 'تسجيل الدخول'}
                </AppText>
              </PressableScale>
            </View>
          </Card>
        </Reveal>

        <Reveal index={3}>
          <AppText variant="micro" color={colors.textMuted} align="center" style={styles.terms}>
            بياناتك محفوظة بأمان. بالمتابعة، أنت توافق على شروط الاستخدام وسياسة الخصوصية.
          </AppText>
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
  brand: { alignItems: 'center', gap: 8, marginTop: space.sm, marginBottom: space.lg },
  logoFrame: { marginBottom: 6 },
  logoInner: { width: 68, height: 68, borderRadius: radius.lg - 1 },
  logo: { width: '100%', height: '100%' },
  title: { marginTop: 2 },
  subtitle: { maxWidth: 300 },
  modeSwitch: {
    flexDirection: 'row-reverse',
    gap: space.xs,
    padding: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    marginBottom: space.lg,
  },
  modeChip: { flex: 1, minWidth: 0 },
  modeTab: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
  },
  modeTabIdle: { backgroundColor: 'transparent' },
  label: { marginBottom: 7 },
  inputWrap: {
    minHeight: 54,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginBottom: space.md,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 14,
    paddingVertical: 12,
    textAlign: 'right',
  },
  error: { marginBottom: space.sm },
  eyeToggle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.sm,
  },
  forgotPassword: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  submitButton: { marginTop: space.xs },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: space.sm,
  },
  footerLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 2 },
  terms: { maxWidth: 320, alignSelf: 'center', marginTop: space.lg },
});
