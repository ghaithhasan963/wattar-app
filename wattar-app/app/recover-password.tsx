import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { LockKeyhole, ShieldAlert } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { describeAuthError } from '@/lib/authMessages';
import {
  clearSessionMark,
  isRecoverySessionFresh,
  readSessionMark,
  validateNewPassword,
} from '@/lib/recovery';
import { Screen } from '@/components/ui/Screen';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AppText, GlowBadge, IconTile } from '@/components/ui';

type Gate = 'checking' | 'ready' | 'blocked';

export default function RecoverPasswordScreen() {
  const router = useRouter();
  const [gate, setGate] = useState<Gate>('checking');
  const [gateMessage, setGateMessage] = useState('جارٍ التحقق من رابط الاستعادة...');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  // بوابة إلزامية: لا تُقبل إعادة التعيين إلا من رابط استعادة حديث لنفس المستخدم.
  useEffect(() => {
    let active = true;
    const verify = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const session = data.session;
        if (!session?.user) {
          if (active) {
            setGate('blocked');
            setGateMessage('لا توجد جلسة استعادة. افتح رابط إعادة التعيين الذي وصلك بالبريد، أو اطلب رابطاً جديداً.');
          }
          return;
        }
        const mark = await readSessionMark(AsyncStorage);
        if (!isRecoverySessionFresh(mark, Date.now()) || mark.userId !== session.user.id) {
          if (active) {
            setGate('blocked');
            setGateMessage('هذه الشاشة تُفتح من رابط إعادة التعيين فقط. اطلب رابطاً جديداً للمتابعة.');
          }
          return;
        }
        if (active) setGate('ready');
      } catch (caught: unknown) {
        if (active) {
          setGate('blocked');
          setGateMessage(describeAuthError(caught, 'تعذر التحقق من جلسة الاستعادة. حاول من جديد.'));
        }
      }
    };
    void verify();
    return () => {
      active = false;
    };
  }, []);

  const updatePassword = async () => {
    const validation = validateNewPassword(password, confirmation);
    if (!validation.ok) {
      setError(validation.message);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      await clearSessionMark(AsyncStorage).catch(() => undefined);
      Alert.alert('تم تحديث كلمة المرور', 'يمكنك الآن المتابعة باستخدام كلمة المرور الجديدة.');
      router.replace('/(tabs)');
    } catch (caught: unknown) {
      setError(describeAuthError(caught));
    } finally {
      setLoading(false);
    }
  };

  if (gate === 'checking') {
    return (
      <Screen style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.center, styles.centerScroll]} keyboardShouldPersistTaps="handled">
          <Card padded style={styles.card}>
            <AppText variant="body" color={colors.textSecondary} align="center">{gateMessage}</AppText>
          </Card>
        </ScrollView>
      </Screen>
    );
  }

  if (gate === 'blocked') {
    return (
      <Screen style={styles.screen}>
        <Animated.ScrollView contentContainerStyle={[styles.center, styles.centerScroll]} style={entranceStyle} keyboardShouldPersistTaps="handled">
          <Card padded style={styles.card}>
            <LinearGradient
              colors={gradients.cardGlow}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={styles.cardGlow}
              pointerEvents="none"
            />
            <IconTile color={colors.danger} size={52} radiusSize="sm" style={styles.icon}>
              <ShieldAlert size={24} color={colors.danger} />
            </IconTile>
            <GlowBadge label="رابط غير صالح" color={colors.danger} style={styles.badge} />
            <AppText variant="h2" align="right" style={styles.title}>رابط إعادة التعيين غير صالح</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.description}>{gateMessage}</AppText>
            <Button
              label="طلب رابط جديد"
              onPress={() => router.replace('/(auth)/email')}
              variant="primary"
              size="lg"
              fullWidth
            />
          </Card>
        </Animated.ScrollView>
      </Screen>
    );
  }

  return (
    <Screen style={styles.screen}>
      <Animated.ScrollView contentContainerStyle={[styles.center, styles.centerScroll]} style={entranceStyle} keyboardShouldPersistTaps="handled">
        <Card padded style={styles.card} glowColor={colors.primaryGlow}>
          <LinearGradient
            colors={gradients.cardGlow}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.cardGlow}
            pointerEvents="none"
          />
          <IconTile color={colors.primary} size={52} radiusSize="sm" style={styles.icon}>
            <LockKeyhole size={24} color={colors.primary} />
          </IconTile>
          <GlowBadge label="استعادة آمنة" color={colors.primary} style={styles.badge} />
          <AppText variant="h2" align="right" style={styles.title}>اختيار كلمة مرور جديدة</AppText>
          <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.description}>
            أنشئ كلمة مرور قوية لا تقل عن 8 أحرف.
          </AppText>

          <TextInput
            style={styles.input}
            value={password}
            onChangeText={(value) => { setPassword(value); setError(null); }}
            placeholder="كلمة المرور الجديدة"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!loading}
          />
          <TextInput
            style={styles.input}
            value={confirmation}
            onChangeText={(value) => { setConfirmation(value); setError(null); }}
            placeholder="تأكيد كلمة المرور"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!loading}
          />
          {error ? <AppText variant="caption" color={colors.danger} align="right" style={styles.error}>{error}</AppText> : null}
          <Button
            label={loading ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}
            onPress={() => void updatePassword()}
            disabled={loading}
            loading={loading}
            variant="primary"
            size="lg"
            fullWidth
          />
        </Card>
      </Animated.ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { justifyContent: 'center', paddingHorizontal: space.lg, paddingBottom: space.xxl },
  centerScroll: { flexGrow: 1 },
  card: { gap: space.sm, overflow: 'hidden' },
  cardGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 120, opacity: 0.7 },
  icon: { alignSelf: 'flex-end', marginTop: space.xs },
  badge: { alignSelf: 'flex-end' },
  iconDanger: { backgroundColor: colors.dangerHaze },
  title: { marginBottom: space.xs },
  description: { lineHeight: 20, marginBottom: space.sm },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.md,
    color: colors.text,
    fontSize: 15,
    fontFamily: fonts.medium,
    marginBottom: space.sm,
    textAlign: 'right',
  },
  error: { marginBottom: space.sm },
});
