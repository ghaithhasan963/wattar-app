import React, { useState } from 'react';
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
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowLeft, Gamepad2, Mail, Mic2, Phone, Sparkles, UsersRound } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { setPendingPhone } from '@/lib/pending';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import {
  AmbientBackdrop,
  AppText,
  Button,
  Card,
  GlowBadge,
  GradientBorder,
  IconTile,
  PressableScale,
  Reveal,
} from '@/components/ui';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    signInWithPhone,
    signInWithGoogle,
    loading,
    error,
  } = useAuthStore();
  const [phone, setPhone] = useState('');
  const [showPhoneForm, setShowPhoneForm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSendOtp = async () => {
    if (!phone.trim()) {
      setLocalError('أدخل رقم هاتفك للمتابعة.');
      return;
    }
    setLocalError(null);
    try {
      await signInWithPhone(phone.trim());
      await setPendingPhone(phone.trim());
      router.push('/(auth)/verify');
    } catch (caught: unknown) {
      setLocalError(caught instanceof Error ? caught.message : 'تعذر إرسال رمز التحقق.');
    }
  };

  const handleSocialSignIn = async (provider: 'google' | 'facebook') => {
    if (provider === 'facebook') {
      setLocalError(null);
      useAuthStore.setState({ error: null });
      Alert.alert('Facebook غير متاح حاليًا', 'سنفعّل تسجيل الدخول عبر Facebook بعد إكمال إعداد الخدمة.');
      return;
    }
    setLocalError(null);
    await signInWithGoogle();
    const { session, profile, error: authError } = useAuthStore.getState();
    if (session && profile) {
      router.replace(profile.onboarding_completed_at ? '/(tabs)' : '/(auth)/complete-profile');
    }
    else if (authError) setLocalError(authError);
  };

  const goToEmail = (mode: 'sign-in' | 'sign-up') => {
    setLocalError(null);
    router.push({ pathname: '/(auth)/email', params: { mode } });
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient colors={gradients.screen} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <AmbientBackdrop variant="warm" />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <View style={styles.brand}>
            <GradientBorder
              radiusSize="xl"
              borderGradient={gradients.rimGold}
              style={styles.logoFrame}
              innerStyle={styles.logoInner}
            >
              <Image source={require('../../assets/wattar-icon.png')} style={styles.logo} />
            </GradientBorder>
            <GlowBadge
              label="مجتمعك الصوتي العربي"
              color={colors.gold}
              icon={<Sparkles size={12} color={colors.gold} />}
            />
            <AppText variant="display" align="center" style={styles.title}>صوتك يقرّبنا</AppText>
            <AppText variant="body" color={colors.textSecondary} align="center" style={styles.subtitle}>
              غرف حية، أصدقاء جدد، ولحظات تستحق المشاركة.
            </AppText>
          </View>
        </Reveal>

        <Reveal index={1}>
          <View style={styles.features}>
            <Feature icon={Mic2} label="غرف صوتية" color={colors.primary} />
            <Feature icon={UsersRound} label="مجتمع وأصدقاء" color={colors.teal} />
            <Feature icon={Gamepad2} label="ألعاب وتحديات" color={colors.gold} />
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
            <AppText variant="h2">{showPhoneForm ? 'الدخول برقم الهاتف' : 'أهلًا بك في وتر'}</AppText>
            <AppText variant="caption" color={colors.textSecondary} style={styles.cardSubtitle}>
              {showPhoneForm
                ? 'سنرسل لك رمز تحقق لمرة واحدة.'
                : 'سجّل دخولك أو أنشئ حسابك وابدأ المشاركة.'}
            </AppText>

            {showPhoneForm ? (
              <View style={styles.phoneForm}>
                <View style={styles.phoneShell}>
                  <Phone size={18} color={colors.textMuted} />
                  <TextInput
                    style={styles.phoneInput}
                    value={phone}
                    onChangeText={(value) => {
                      setPhone(value);
                      setLocalError(null);
                    }}
                    placeholder="+963 9XX XXX XXX"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textAlign="left"
                    editable={!loading}
                  />
                </View>
                <Button
                  label="إرسال رمز التحقق"
                  icon={<ArrowLeft size={18} color={colors.text} />}
                  onPress={handleSendOtp}
                  loading={loading}
                  disabled={loading}
                  fullWidth
                  size="lg"
                />
                <PressableScale
                  onPress={() => setShowPhoneForm(false)}
                  disabled={loading}
                  accessibilityLabel="العودة إلى خيارات الدخول"
                  style={styles.centeredLink}
                >
                  <AppText variant="caption" color={colors.textSecondary} align="center">
                    العودة إلى خيارات الدخول
                  </AppText>
                </PressableScale>
              </View>
            ) : (
              <>
                <Button
                  label="المتابعة برقم الهاتف"
                  icon={<Phone size={19} color={colors.text} />}
                  onPress={() => {
                    setLocalError(null);
                    setShowPhoneForm(true);
                  }}
                  disabled={loading}
                  fullWidth
                  size="lg"
                />

                <Button
                  label="الدخول بالبريد الإلكتروني"
                  icon={<Mail size={18} color={colors.text} />}
                  onPress={() => goToEmail('sign-in')}
                  disabled={loading}
                  variant="ghost"
                  fullWidth
                  style={styles.secondaryButton}
                />

                <View style={styles.divider}>
                  <View style={styles.dividerLine} />
                  <AppText variant="micro" color={colors.textMuted}>أو تابع باستخدام</AppText>
                  <View style={styles.dividerLine} />
                </View>

                <View style={styles.socialRow}>
                  <Button
                    label="Google"
                    onPress={() => handleSocialSignIn('google')}
                    disabled={loading}
                    variant="ghost"
                    fullWidth
                    style={styles.socialButton}
                  />
                  <Button
                    label="Facebook"
                    onPress={() => handleSocialSignIn('facebook')}
                    disabled={loading}
                    variant="ghost"
                    fullWidth
                    style={styles.socialButton}
                  />
                </View>
              </>
            )}

            {(localError || error) && (
              <AppText
                accessibilityRole="alert"
                variant="caption"
                color={colors.danger}
                align="center"
                style={styles.errorText}
              >
                {localError || error}
              </AppText>
            )}
          </Card>
        </Reveal>

        <Reveal index={3}>
          <PressableScale
            onPress={() => goToEmail('sign-up')}
            disabled={loading}
            accessibilityLabel="إنشاء حساب جديد"
            style={styles.signupPrompt}
          >
            <AppText variant="caption" color={colors.textSecondary} align="center">
              جديد في وتر؟ <AppText variant="caption" color={colors.primaryLight}>أنشئ حسابك الآن</AppText>
            </AppText>
          </PressableScale>

          <AppText variant="micro" color={colors.textMuted} align="center" style={styles.terms}>
            بالمتابعة، أنت توافق على شروط الاستخدام وسياسة الخصوصية.
          </AppText>
        </Reveal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Feature({
  icon: Icon,
  label,
  color,
}: {
  icon: typeof Mic2;
  label: string;
  color: string;
}) {
  return (
    <Card padded={false} radiusSize="md" sheen={false} style={styles.feature} borderColor={colors.borderSoft}>
      <View style={styles.featureInner}>
        <IconTile color={color} size={34} radiusSize="sm">
          <Icon size={17} color={color} />
        </IconTile>
        <AppText variant="micro" color={colors.textSecondary} align="center" numberOfLines={2}>
          {label}
        </AppText>
      </View>
    </Card>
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
  brand: { alignItems: 'center', gap: 8, marginBottom: space.xl },
  logoFrame: { marginBottom: 10 },
  logoInner: { width: 84, height: 84, borderRadius: radius.xl - 1 },
  logo: { width: '100%', height: '100%' },
  title: { marginTop: 2 },
  subtitle: { maxWidth: 310, marginTop: 2 },
  features: { flexDirection: 'row-reverse', gap: space.sm, marginBottom: space.lg },
  feature: { flex: 1, minWidth: 0 },
  featureInner: {
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 6,
    paddingVertical: space.sm,
  },
  cardSubtitle: { marginTop: 4, marginBottom: space.lg },
  phoneForm: { gap: space.sm },
  phoneShell: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  phoneInput: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 16,
    fontFamily: fonts.medium,
    paddingVertical: 12,
    textAlign: 'left',
  },
  secondaryButton: { marginTop: space.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: space.md },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.glassEdge },
  socialRow: { flexDirection: 'row', gap: space.sm },
  socialButton: { flex: 1 },
  centeredLink: { alignItems: 'center', paddingVertical: 6 },
  errorText: { marginTop: space.sm },
  signupPrompt: { alignItems: 'center', paddingVertical: space.lg },
  terms: { maxWidth: 320, alignSelf: 'center' },
});
