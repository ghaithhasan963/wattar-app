import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BadgeCheck, Camera, ChevronRight, Save } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { uploadImage } from '@/lib/supabase';
import { colors, fonts, gradients, radius, space, motion } from '@/lib/theme';
import { useGenderVerification } from '@/lib/useGenderVerification';
import { describeGenderVerification } from '@/lib/genderVerification';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, Avatar, GlowBadge, IconButton, PressableScale } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;
const GENDER_OPTIONS = [
  { value: 'female', label: 'أنثى' },
  { value: 'male', label: 'ذكر' },
  { value: 'other', label: 'آخر' },
] as const;
const ZODIAC_OPTIONS = [
  { value: 'aries', label: 'الحمل' },
  { value: 'taurus', label: 'الثور' },
  { value: 'gemini', label: 'الجوزاء' },
  { value: 'cancer', label: 'السرطان' },
  { value: 'leo', label: 'الأسد' },
  { value: 'virgo', label: 'العذراء' },
  { value: 'libra', label: 'الميزان' },
  { value: 'scorpio', label: 'العقرب' },
  { value: 'sagittarius', label: 'القوس' },
  { value: 'capricorn', label: 'الجدي' },
  { value: 'aquarius', label: 'الدلو' },
  { value: 'pisces', label: 'الحوت' },
] as const;
type Gender = typeof GENDER_OPTIONS[number]['value'];
type ZodiacSign = typeof ZODIAC_OPTIONS[number]['value'];

export default function EditProfileScreen() {
  const router = useRouter();
  const { profile, user, updateProfile } = useAuthStore();
  const [username, setUsername] = useState(profile?.username ?? '');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatarUri, setAvatarUri] = useState<string | null>(profile?.avatar_url ?? null);
  const [localAvatarUri, setLocalAvatarUri] = useState<string | null>(null);
  const [gender, setGender] = useState<Gender | null>((profile?.gender as Gender | null) ?? null);
  const [zodiacSign, setZodiacSign] = useState<ZodiacSign | null>((profile?.zodiac_sign as ZodiacSign | null) ?? null);
  const [saving, setSaving] = useState(false);
  const { verification, loading: verificationLoading } = useGenderVerification(profile?.id);
  const verificationView = describeGenderVerification(verification, profile?.gender_verified_at);

  const scrollRef = React.useRef<ScrollView>(null);

  // Entrance animation
  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(80, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);

  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 20 }],
  }));

  useEffect(() => {
    setUsername(profile?.username ?? '');
    setDisplayName(profile?.display_name ?? '');
    setBio(profile?.bio ?? '');
    setAvatarUri(profile?.avatar_url ?? null);
    setGender((profile?.gender as Gender | null) ?? null);
    setZodiacSign((profile?.zodiac_sign as ZodiacSign | null) ?? null);
  }, [profile]);

  const pickAvatar = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled) {
        setLocalAvatarUri(result.assets[0].uri);
      }
    } catch (error: unknown) {
      Alert.alert('تعذر فتح الصور', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const save = async () => {
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedDisplayName = displayName.trim();
    const normalizedBio = bio.trim();

    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      Alert.alert('اسم مستخدم غير صالح', 'استخدم 3 إلى 30 حرفًا أو رقمًا أو شرطة سفلية فقط.');
      return;
    }
    if (normalizedDisplayName.length > 80) {
      Alert.alert('الاسم طويل', 'يجب ألا يتجاوز الاسم 80 حرفًا.');
      return;
    }
    if (normalizedBio.length > 160) {
      Alert.alert('النبذة طويلة', 'يجب ألا تتجاوز النبذة 160 حرفًا.');
      return;
    }
    if (!user?.id) {
      Alert.alert('تعذر الحفظ', 'انتهت جلسة تسجيل الدخول. سجّل الدخول مجددًا.');
      return;
    }

    setSaving(true);
    try {
      let nextAvatarUrl = avatarUri;
      if (localAvatarUri) {
        nextAvatarUrl = await uploadImage(localAvatarUri, 'avatars', `${user.id}/avatar`);
      }

      await updateProfile({
        username: normalizedUsername,
        displayName: normalizedDisplayName,
        bio: normalizedBio,
        avatarUrl: nextAvatarUrl,
        gender,
        zodiacSign,
      });
      router.back();
    } catch (error: unknown) {
      Alert.alert(
        'تعذر حفظ الملف الشخصي',
        error instanceof Error ? error.message : 'تحقق من اتصال الإنترنت وحاول مجددًا.',
      );
    } finally {
      setSaving(false);
    }
  };

  const displayedAvatar = localAvatarUri ?? avatarUri;

  const containerStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 20 }],
  }));

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, containerStyle] as any}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.headerTitle}>تعديل الملف</AppText>
          <View style={styles.headerSpacer} />
        </View>

        <SectionHeader
          title="تعديل الملف الشخصي"
          caption="غيّر صورتك واسمك ونبذتك — تُحدّث فوراً."
          padded={false}
        />

        <Card padded style={[styles.avatarCard, containerStyle] as any} glowColor={colors.primaryGlow}>
          <LinearGradient
            colors={gradients.cardGlow}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.avatarBanner}
            pointerEvents="none"
          />
          <View style={styles.avatarWrapper}>
            <TouchableOpacity
              onPress={pickAvatar}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="اختيار صورة شخصية"
              style={styles.avatarButton}
            >
              <Avatar
                uri={displayedAvatar}
                name={displayName ?? username}
                size={104}
                ringColor={colors.primaryGlow}
                ringWidth={2}
              />
              <View style={styles.cameraBadge}>
                <Camera size={18} color={colors.text} />
              </View>
            </TouchableOpacity>
            <AppText variant="caption" color={colors.primary} style={styles.avatarHint}>
              تغيير الصورة
            </AppText>
            {verificationView.tone === 'success' ? (
              <GlowBadge
                label="موثّق"
                color={colors.teal}
                icon={<BadgeCheck size={12} color={colors.teal} />}
              />
            ) : null}
          </View>
        </Card>

        <Card padded style={[styles.formCard, containerStyle] as any}>
          <View style={styles.form}>

            <View style={styles.field}>
              <AppText variant="label">الاسم الظاهر</AppText>
              <TextInput
                style={styles.input}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="اكتب الاسم الذي يظهر للآخرين"
                placeholderTextColor={colors.textSecondary}
                maxLength={80}
                editable={!saving}
                returnKeyType="next"
                autoCapitalize="words"
              />
            </View>

            <View style={styles.field}>
              <AppText variant="label">اسم المستخدم</AppText>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={(value) => setUsername(value.replace(/\s/g, '').toLowerCase())}
                placeholder="username"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={30}
                editable={!saving}
                returnKeyType="next"
              />
              <AppText variant="caption" color={colors.textSecondary} style={styles.helper}>
                3 إلى 30 حرفًا، أرقام أو شرطة سفلية فقط.
              </AppText>
            </View>

            <View style={styles.field}>
              <AppText variant="label">نبذة عنك</AppText>
              <TextInput
                style={[styles.input, styles.bioInput]}
                value={bio}
                onChangeText={setBio}
                placeholder="اكتب نبذة قصيرة عنك"
                placeholderTextColor={colors.textSecondary}
                multiline
                maxLength={160}
                editable={!saving}
                textAlignVertical="top"
              />
              <AppText variant="micro" color={colors.textSecondary} style={styles.counter}>
                {bio.length}/160
              </AppText>
            </View>

            <View style={styles.field}>
              <AppText variant="label">الجنس</AppText>
              <View style={styles.optionRow}>
                {GENDER_OPTIONS.map((option) => {
                  const selected = gender === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      style={[styles.optionChip, selected && styles.optionChipSelected]}
                      onPress={() => setGender(option.value)}
                      disabled={saving}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      {selected ? (
                        <LinearGradient
                          colors={gradients.primarySoft}
                          start={{ x: 1, y: 0 }}
                          end={{ x: 0, y: 1 }}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none"
                        />
                      ) : null}
                      <AppText variant="caption" color={selected ? colors.text : colors.textSecondary}>{option.label}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <AppText variant="label">البرج (اختياري)</AppText>
              <View style={styles.optionRowWrap}>
                {ZODIAC_OPTIONS.map((option) => {
                  const selected = zodiacSign === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      style={[styles.optionChip, styles.zodiacChip, selected && styles.optionChipSelected]}
                      onPress={() => setZodiacSign(selected ? null : option.value)}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <AppText variant="micro" color={selected ? colors.text : colors.textSecondary}>{option.label}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <AppText variant="caption" color={colors.textSecondary} style={styles.helper}>اضغط مرة أخرى لإزالة الاختيار.</AppText>
            </View>

          </View>
        </Card>

        <PressableScale
          style={[styles.verificationLink, containerStyle] as any}
          onPress={() => router.push('/profile/verification')}
          accessibilityLabel="توثيق الحساب"
        >
          <View style={styles.verificationLinkIcon}>
            {verificationView.tone === 'success' ? (
              <BadgeCheck size={19} color={colors.teal} />
            ) : (
              <Camera size={19} color={colors.gold} />
            )}
          </View>
          <View style={styles.verificationLinkCopy}>
            <AppText variant="label" color={colors.text} align="right">توثيق الحساب</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={2}>
              {verificationLoading ? 'جارٍ تحميل الحالة…' : verificationView.title}
            </AppText>
          </View>
          <ChevronRight size={17} color={colors.textSecondary} />
        </PressableScale>

        <Button
          label="حفظ التغييرات"
          onPress={save}
          disabled={saving}
          loading={saving}
          variant="primary"
          size="lg"
          fullWidth
          icon={<Save size={18} color={colors.text} />}
          style={[styles.saveButton, containerStyle] as any}
        />
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  headerTitle: { flex: 1, minWidth: 0, textAlign: 'center' },
  headerSpacer: { width: 40 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  avatarCard: { marginTop: space.md, marginBottom: space.md, overflow: 'hidden' },
  avatarBanner: { position: 'absolute', top: 0, left: 0, right: 0, height: 110, opacity: 0.7 },
  avatarWrapper: { alignItems: 'center', gap: space.sm },
  avatarButton: { position: 'relative' },
  cameraBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
    shadowColor: colors.primaryGlow,
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  avatarHint: { fontFamily: fonts.semibold },
  formCard: { marginBottom: space.lg },
  form: { gap: space.md },
  field: { gap: space.xs },
  input: {
    minHeight: 52,
    color: colors.text,
    fontSize: 15,
    fontFamily: fonts.regular,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  bioInput: { minHeight: 120, paddingTop: space.sm },
  helper: { marginTop: -space.xs },
  counter: { textAlign: 'left', marginTop: -space.xs },
  optionRow: { flexDirection: 'row-reverse', gap: space.sm },
  optionRowWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: space.sm },
  optionChip: {
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  zodiacChip: { minWidth: 58, paddingHorizontal: space.sm, flexShrink: 1 },
  optionChipSelected: { borderColor: colors.primary },
  verificationLink: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: space.lg,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  verificationLinkIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  verificationLinkCopy: { flex: 1, gap: 2, minWidth: 0 },
  saveButton: { marginTop: space.lg },
});