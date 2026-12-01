/**
 * Wattar — توثيق الحساب (شاشة واحدة).
 *
 * توثيق الحساب = تحقق واحد بالكاميرا يغطي الهوية والجنس معاً، فلا يوجد
 * مساران منفصلان. كل الحالات تأتي من الخادم؛ الشاشة تعرض وترسل الطلب فقط.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ArrowLeft, BadgeCheck, Camera, Clock3, ShieldCheck, User } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAuthStore } from '@/store/auth';
import { supabase, uploadPrivateMedia } from '@/lib/supabase';
import { colors, motion, radius, space } from '@/lib/theme';
import { describeGenderVerification } from '@/lib/genderVerification';
import { useGenderVerification } from '@/lib/useGenderVerification';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, Reveal } from '@/components/ui';

const GENDER_OPTIONS = [
  { value: 'female', label: 'أنثى' },
  { value: 'male', label: 'ذكر' },
  { value: 'other', label: 'آخر' },
] as const;
type Gender = typeof GENDER_OPTIONS[number]['value'];

const VERIFICATION_CHALLENGES = [
  { code: 'two_fingers', prompt: 'ارفع إصبعين بيدك اليمنى بجانب وجهك' },
  { code: 'thumb_up', prompt: 'ارفع إبهامك للأعلى بجانب وجهك' },
  { code: 'peace', prompt: 'اصنع علامة السلام (✌️) بيدك اليسرى' },
  { code: 'hand_cheek', prompt: 'ضع يدك اليمنى على خدك' },
  { code: 'three_fingers', prompt: 'ارفع ثلاث أصابع بيدك اليسرى' },
  { code: 'ok_sign', prompt: 'اصنع علامة OK بيدك اليمنى بجانب وجهك' },
] as const;

export default function AccountVerificationScreen() {
  const router = useRouter();
  const { profile, user, loadProfile } = useAuthStore();
  const { verification, loading, refresh } = useGenderVerification(profile?.id);
  const [gender, setGender] = useState<Gender | null>((profile?.gender as Gender | null) ?? null);
  const [busy, setBusy] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  useEffect(() => {
    setGender((profile?.gender as Gender | null) ?? null);
  }, [profile?.gender]);

  const view = describeGenderVerification(verification, profile?.gender_verified_at);
  const isVerified = view.tone === 'success';
  const isPending = view.tone === 'pending';
  const canStart = !isVerified && !isPending;

  const startVerification = useCallback(async () => {
    if (Platform.OS === 'web') {
      Alert.alert('الكاميرا غير متاحة هنا', 'أكمل توثيق الحساب من تطبيق أندرويد.');
      return;
    }
    if (!user?.id) return;
    if (!gender) {
      Alert.alert('حدد الجنس أولًا', 'اختر جنس حسابك ثم ابدأ التوثيق.');
      return;
    }

    const challenge = VERIFICATION_CHALLENGES[Math.floor(Math.random() * VERIFICATION_CHALLENGES.length)];
    Alert.alert(
      'التقط سيلفي التحقق',
      `المطلوب: ${challenge.prompt}\n\nافتح الكاميرا والتقط الصورة الآن.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'فتح الكاميرا',
          onPress: async () => {
            try {
              const permission = await ImagePicker.requestCameraPermissionsAsync();
              if (permission.status !== 'granted') {
                Alert.alert('الإذن مطلوب', 'يرجى السماح بالوصول للكاميرا لإكمال التوثيق.');
                return;
              }
              const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                allowsEditing: false,
                quality: 0.85,
                cameraType: ImagePicker.CameraType.front,
              });
              if (result.canceled || !result.assets?.[0]?.uri) return;

              setBusy(true);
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

              await refresh();
              await loadProfile();
              Alert.alert('تم إرسال الطلب', 'وصل طلبك للمراجعة. ستتحدث الحالة هنا تلقائيًا.');
            } catch (err) {
              Alert.alert('تعذر إرسال الطلب', err instanceof Error ? err.message : 'حاول مرة أخرى.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  }, [gender, loadProfile, refresh, user?.id]);

  const StatusIcon = isVerified ? BadgeCheck : isPending ? Clock3 : ShieldCheck;
  const statusColor = isVerified ? colors.teal : isPending ? colors.primary : colors.gold;

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
            accessibilityLabel="رجوع"
            icon={<ArrowLeft size={20} color={colors.text} />}
          />
          <AppText variant="h1" style={styles.headerTitle}>توثيق الحساب</AppText>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.statusCard}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusIcon,
                    {
                      backgroundColor: isVerified ? colors.tealSoft : isPending ? colors.primarySoft : colors.goldSoft,
                      borderColor: isVerified ? colors.tealLine : isPending ? colors.borderStrong : colors.goldLine,
                    },
                  ]}
                >
                  <StatusIcon size={24} color={statusColor} />
                </View>
                <View style={styles.statusCopy}>
                  <AppText variant="label" color={colors.textSecondary} align="right">حالة التوثيق</AppText>
                  <AppText variant="h2" color={colors.text} align="right">{view.title}</AppText>
                  <AppText variant="caption" color={colors.textSecondary} align="right">{view.caption}</AppText>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.metaRow}>
                <AppText variant="micro" color={colors.textSecondary} align="right">جنس الحساب</AppText>
                <View style={styles.metaValue}>
                  <User size={13} color={colors.textSecondary} />
                  <AppText variant="caption" color={colors.text} align="right">
                    {profile?.gender === 'female' ? 'أنثى' : profile?.gender === 'male' ? 'ذكر' : profile?.gender === 'other' ? 'آخر' : 'غير محدد'}
                  </AppText>
                </View>
              </View>
            </Card>
          </Reveal>

          {canStart ? (
            <Reveal index={1}>
              <Card padded style={styles.sectionCard}>
                <SectionHeader title="جنس الحساب" caption="اختر الجنس المطابق لهويتك قبل التصوير." />
                <View style={styles.optionRow}>
                  {GENDER_OPTIONS.map((option) => {
                    const selected = gender === option.value;
                    return (
                      <TouchableOpacity
                        key={option.value}
                        style={[styles.optionChip, selected && styles.optionChipSelected]}
                        onPress={() => setGender(option.value)}
                        disabled={busy}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                      >
                        <AppText variant="caption" color={selected ? colors.text : colors.textSecondary}>
                          {option.label}
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </Card>
            </Reveal>
          ) : null}

          {canStart ? (
            <Reveal index={2}>
              <Card padded style={styles.sectionCard}>
                <SectionHeader title="السيلفي المطلوب" caption="صورة واحدة من الكاميرا الأمامية." />
                <View style={styles.steps}>
                  <Step index={1} text="اختر جنس الحساب." />
                  <Step index={2} text="افتح الكاميرا والتقط سيلفي واضحًا في إضاءة جيدة." />
                  <Step index={3} text="انتظر مراجعة الطلب؛ تتحدث الحالة هنا." />
                </View>
                <Button
                  label={busy ? 'جارٍ الإرسال…' : view.actionLabel}
                  onPress={() => void startVerification()}
                  disabled={busy || loading}
                  loading={busy}
                  variant="teal"
                  size="lg"
                  fullWidth
                  icon={<Camera size={18} color={colors.inkTeal} />}
                />
              </Card>
            </Reveal>
          ) : null}

          {isPending && verification.created_at ? (
            <Reveal index={2}>
              <Card padded style={styles.sectionCard}>
                <View style={styles.noteRow}>
                  <Clock3 size={16} color={colors.primary} />
                  <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.noteText}>
                    أُرسل الطلب بتاريخ {new Date(verification.created_at).toLocaleDateString('ar-EG')}. لا حاجة لإرسال صورة جديدة.
                  </AppText>
                </View>
              </Card>
            </Reveal>
          ) : null}

          {!isVerified && !isPending && verification.status === 'rejected' && verification.review_note ? (
            <Reveal index={3}>
              <Card padded style={styles.sectionCard}>
                <AppText variant="label" color={colors.danger} align="right">ملاحظة المراجعة</AppText>
                <AppText variant="caption" color={colors.textSecondary} align="right">{verification.review_note}</AppText>
              </Card>
            </Reveal>
          ) : null}

          {isVerified ? (
            <Reveal index={2}>
              <Card padded style={styles.sectionCard}>
                <View style={styles.noteRow}>
                  <BadgeCheck size={16} color={colors.teal} />
                  <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.noteText}>
                    حسابك موثّق. لا تحتاج إلى أي خطوة إضافية.
                  </AppText>
                </View>
              </Card>
            </Reveal>
          ) : null}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

function Step({ index, text }: { index: number; text: string }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepIndex}>
        <AppText variant="micro" color={colors.gold} align="center">{index}</AppText>
      </View>
      <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.stepText}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  headerTitle: { flex: 1, textAlign: 'center' },
  headerSpacer: { width: 76 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxxl, gap: space.md },
  statusCard: { gap: space.md },
  statusRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.md },
  statusIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  statusCopy: { flex: 1, gap: 2, minWidth: 0 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSoft },
  metaRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  metaValue: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.xs },
  sectionCard: { gap: space.md },
  optionRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: space.sm },
  optionChip: {
    minHeight: 44,
    minWidth: 88,
    flexGrow: 1,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  steps: { gap: space.sm },
  stepRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: space.sm },
  stepIndex: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  stepText: { flex: 1, lineHeight: 19 },
  noteRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: space.sm },
  noteText: { flex: 1, lineHeight: 19 },
});
