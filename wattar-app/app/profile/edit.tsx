import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BadgeCheck, Camera, ChevronRight, Save, ShieldCheck, User } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { supabase, uploadImage, uploadPrivateMedia } from '@/lib/supabase';
import { colors, fonts, radius, space, motion } from '@/lib/theme';
import { describeGenderVerification } from '@/lib/genderVerification';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, Avatar } from '@/components/ui';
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

const VERIFICATION_CHALLENGES = [
  { code: 'two_fingers', prompt: 'ارفع إصبعين بيدك اليمنى بجانب وجهك' },
  { code: 'thumb_up', prompt: 'ارفع إبهامك للأعلى بجانب وجهك' },
  { code: 'peace', prompt: 'اصنع علامة السلام (✌️) بيدك اليسرى' },
  { code: 'hand_cheek', prompt: 'ضع يدك اليمنى على خدك' },
  { code: 'three_fingers', prompt: 'ارفع ثلاث أصابع بيدك اليسرى' },
  { code: 'ok_sign', prompt: 'اصنع علامة OK بيدك اليمنى بجانب وجهك' },
] as const;

type VerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';
interface GenderVerificationState {
  status: VerificationStatus;
  review_note?: string | null;
  created_at?: string | null;
}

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
  const [verification, setVerification] = useState<GenderVerificationState>({ status: 'none' });
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);

  const scrollRef = React.useRef<ScrollView>(null);
  const verificationY = React.useRef(0);
  const didScrollToVerification = React.useRef(false);
  const params = useLocalSearchParams<{ focus?: string }>();
  const focusParam = Array.isArray(params.focus) ? params.focus[0] : params.focus;
  const focusVerification = focusParam === 'verification';
  const verificationView = describeGenderVerification(verification, profile?.gender_verified_at);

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

  const loadVerification = useCallback(async () => {
    if (!profile?.id) return;
    setVerificationLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_my_gender_verification');
      if (error) throw error;
      const row = (data ?? { status: 'none' }) as GenderVerificationState;
      setVerification({ status: (row.status as VerificationStatus) || 'none', review_note: row.review_note ?? null, created_at: row.created_at ?? null });
    } catch {
      // لا نمنع تعديل الملف إذا تعذر تحميل حالة التوثيق
    } finally {
      setVerificationLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => { void loadVerification(); }, [loadVerification]);

  const startGenderVerification = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('الكاميرا غير متاحة هنا', 'أكمل تحقق الجنس من تطبيق أندرويد.');
      return;
    }
    if (!user?.id || !profile) return;
    if (!gender) {
      Alert.alert('حدد الجنس أولًا', 'اختر جنس حسابك ثم ابدأ التحقق.');
      return;
    }
    if (profile.gender_verified_at) {
      Alert.alert('تم التحقق', 'حسابك موثّق بالفعل.');
      return;
    }
    if (verification.status === 'pending') {
      Alert.alert('طلب قيد المراجعة', 'لديك طلب قيد المراجعة حاليًا.');
      return;
    }

    const challenge = VERIFICATION_CHALLENGES[Math.floor(Math.random() * VERIFICATION_CHALLENGES.length)];
    Alert.alert(
      'تحقق الحساب بالكاميرا',
      `التقط سيلفي من الكاميرا الآن.\n\nالمطلوب: ${challenge.prompt}\n\nسيُستخدم السيلفي لإكمال التحقق.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'فتح الكاميرا',
          onPress: async () => {
            try {
              const permission = await ImagePicker.requestCameraPermissionsAsync();
              if (permission.status !== 'granted') {
                Alert.alert('الإذن مطلوب', 'يرجى السماح بالوصول للكاميرا لإكمال التحقق.');
                return;
              }
              const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                allowsEditing: false,
                quality: 0.85,
                cameraType: ImagePicker.CameraType.front,
              });
              if (result.canceled || !result.assets?.[0]?.uri) return;

              setVerificationBusy(true);
              const asset = result.assets[0];
              const ext = (asset.uri.split('.').pop() || 'jpg').toLowerCase().replace('jpeg', 'jpg');
              const safeExt = ['jpg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
              const mime = safeExt === 'png' ? 'image/png' : safeExt === 'webp' ? 'image/webp' : 'image/jpeg';
              const path = `${user.id}/${Date.now()}_${challenge.code}.${safeExt}`;

              await uploadPrivateMedia(asset.uri, 'gender-verification', path, mime, 6 * 1024 * 1024);
              const { error } = await supabase.rpc('submit_gender_verification', {
                p_claimed_gender: gender,
                p_challenge_code: challenge.code,
                p_challenge_prompt_ar: challenge.prompt,
                p_image_path: path,
              });
              if (error) throw error;
              await loadVerification();
              Alert.alert('تم إرسال الطلب', 'أُرسل السيلفي بنجاح. سيظهر لك تحديث الحالة هنا.');
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'تعذر إرسال الطلب.';
              Alert.alert('تعذر التحقق', msg);
            } finally {
              setVerificationBusy(false);
            }
          },
        },
      ],
    );
  };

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
        <SectionHeader
          title="تعديل الملف الشخصي"
          caption="غيّر صورتك واسمك ونبذتك — تُحدّث فوراً."
        />

        <Card padded style={[styles.avatarCard, containerStyle] as any}>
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
                ringColor={colors.primary}
                ringWidth={2}
              />
              <View style={styles.cameraBadge}>
                <Camera size={18} color={colors.text} />
              </View>
            </TouchableOpacity>
            <AppText variant="caption" color={colors.primary} style={styles.avatarHint}>
              تغيير الصورة
            </AppText>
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

        <View
          onLayout={(event) => {
            verificationY.current = event.nativeEvent.layout.y;
            if (focusVerification && !didScrollToVerification.current) {
              didScrollToVerification.current = true;
              scrollRef.current?.scrollTo({ y: Math.max(0, verificationY.current - 24), animated: true });
            }
          }}
        >
          <Card style={[styles.formCard, containerStyle] as any}>
            <View style={styles.formSection}>
              <SectionHeader title="تحقق الحساب" caption="خطوة واحدة لإتمام التحقق" />
              <View style={styles.verificationBox}>
                <View style={styles.verificationStatusRow}>
                  {verificationView.tone === 'success' ? (
                    <BadgeCheck size={20} color={colors.teal} />
                  ) : (
                    <ShieldCheck size={20} color={colors.gold} />
                  )}
                  <View style={{ flex: 1 }}>
                    <AppText variant="label" color={colors.text}>{verificationView.title}</AppText>
                    <AppText variant="caption" color={colors.textSecondary}>{verificationView.caption}</AppText>
                  </View>
                </View>
                {verificationView.tone === 'idle' || verificationView.tone === 'retry' ? (
                  <Button
                    label={verificationBusy ? 'جارٍ الإرسال...' : verificationView.actionLabel}
                    onPress={startGenderVerification}
                    disabled={verificationBusy || verificationLoading}
                    loading={verificationBusy}
                    variant="teal"
                    size="md"
                    fullWidth
                    icon={<Camera size={16} color={colors.inkTeal} />}
                  />
                ) : null}
              </View>
            </View>
          </Card>
        </View>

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
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  avatarCard: { marginTop: space.md, marginBottom: space.md },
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
  formSection: { gap: space.md },
  form: { gap: space.md },
  field: { gap: space.xs },
  input: {
    minHeight: 52,
    color: colors.text,
    fontSize: 15,
    fontFamily: fonts.regular,
    backgroundColor: colors.surface,
    borderColor: colors.border,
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
    minHeight: 42,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zodiacChip: { minWidth: 58, paddingHorizontal: space.sm, flexShrink: 1 },
  optionChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  verificationBox: { gap: space.md },
  verificationStatusRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: space.sm },
  saveButton: { marginTop: space.lg },
});