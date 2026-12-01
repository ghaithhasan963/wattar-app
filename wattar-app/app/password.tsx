import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, KeyRound } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { useAuthStore } from '@/store/auth';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, GlowBadge, IconButton, IconTile, Reveal } from '@/components/ui';

export default function PasswordScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const emailIdentity = user?.identities?.some((identity) => identity.provider === 'email') ?? false;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const savePassword = async () => {
    if (newPassword.length < 8) {
      Alert.alert('كلمة المرور قصيرة', 'استخدم 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('كلمتا المرور غير متطابقتين', 'تحقق من كلمة المرور الجديدة.');
      return;
    }
    if (emailIdentity && (!user?.email || !currentPassword)) {
      Alert.alert('تحقق من كلمة المرور الحالية', 'أدخل كلمة المرور الحالية للمتابعة.');
      return;
    }

    setLoading(true);
    try {
      if (emailIdentity && user?.email) {
        const { error: verificationError } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });
        if (verificationError) throw new Error('كلمة المرور الحالية غير صحيحة.');
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      Alert.alert('تم التحديث', 'تم تحديث كلمة المرور بنجاح.', [{ text: 'حسنًا', onPress: () => router.back() }]);
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث كلمة المرور', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.title}>كلمة المرور</AppText>
          <View style={styles.headerSpacer} />
        </View>

        <Reveal index={0}>
          <Card padded style={styles.card} glowColor={colors.primaryGlow}>
            <LinearGradient
              colors={gradients.cardGlow}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={styles.cardGlow}
              pointerEvents="none"
            />
            <GlowBadge label="الأمان" color={colors.primary} />
            <IconTile color={colors.primary} size={48} radiusSize="sm" style={styles.icon}>
              <KeyRound size={22} color={colors.primary} />
            </IconTile>
            <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.description}>
              استخدم كلمة مرور قوية لا تقل عن 8 أحرف.
            </AppText>

            {emailIdentity ? (
              <TextInput
                style={styles.input}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="كلمة المرور الحالية"
                placeholderTextColor={colors.textSecondary}
                secureTextEntry
                textAlign="right"
                autoCapitalize="none"
              />
            ) : null}

            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="كلمة المرور الجديدة"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
              textAlign="right"
              autoCapitalize="none"
            />

            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="تأكيد كلمة المرور الجديدة"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
              textAlign="right"
              autoCapitalize="none"
            />

            <Button
              label={loading ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}
              onPress={() => void savePassword()}
              disabled={loading}
              loading={loading}
              variant="primary"
              size="lg"
              fullWidth
              style={styles.submitButton}
            />
          </Card>
        </Reveal>
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  headerSpacer: { width: 40 },
  title: { flex: 1, minWidth: 0, textAlign: 'center' },
  card: { gap: space.sm, overflow: 'hidden' },
  cardGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 100, opacity: 0.7 },
  icon: { alignSelf: 'flex-end', marginTop: space.xs },
  description: { marginBottom: space.sm, lineHeight: 20 },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.md,
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts.medium,
    marginBottom: space.sm,
  },
  submitButton: { marginTop: space.sm },
});
