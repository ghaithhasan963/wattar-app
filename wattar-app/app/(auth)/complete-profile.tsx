import { useState } from 'react';
import {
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
import { LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react-native';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { useAuthStore } from '@/store/auth';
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

type Gender = 'female' | 'male' | 'other';
type Visibility = 'public' | 'friends';

const genderOptions: { value: Gender; label: string }[] = [
  { value: 'female', label: 'أنثى' },
  { value: 'male', label: 'ذكر' },
  { value: 'other', label: 'أفضل وصفًا آخر' },
];

export default function CompleteProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { completeOnboarding, signOut, loading } = useAuthStore();
  const [gender, setGender] = useState<Gender | null>(null);
  const [birthDate, setBirthDate] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!gender) {
      setError('اختر الجنس للمتابعة.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError('أدخل تاريخ الميلاد بصيغة سنة-شهر-يوم، مثل 2000-05-21.');
      return;
    }

    const [year, month, day] = birthDate.split('-').map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== birthDate) {
      setError('تاريخ الميلاد غير صحيح.');
      return;
    }

    setSaving(true);
    try {
      await completeOnboarding({ gender, birthDate, profileVisibility: visibility });
      router.replace('/(tabs)');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ بيانات الملف. حاول مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  const leave = async () => {
    await signOut();
    router.replace('/(auth)/login');
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={gradients.screen} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <AmbientBackdrop variant="default" />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <GlowBadge label="خطوة أخيرة" color={colors.teal} icon={<Sparkles size={12} color={colors.teal} />} />
              <AppText variant="h1" style={styles.title}>لنجهّز ملفك</AppText>
              <AppText variant="body" color={colors.textSecondary} style={styles.subtitle}>
                هذه المعلومات تساعدنا على حماية المجتمع وضبط خصوصية حسابك.
              </AppText>
            </View>
            <IconTile color={colors.primary} size={54} radiusSize="md">
              <ShieldCheck size={26} color={colors.primary} />
            </IconTile>
          </View>
        </Reveal>

        <Reveal index={1}>
          <Card padded radiusSize="xl" glowColor={colors.primaryGlow}>
            <LinearGradient
              colors={gradients.aurora}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.labelRow}>
              <AppText variant="label" color={colors.text}>الجنس</AppText>
              <AppText variant="micro" color={colors.gold}>مطلوب</AppText>
            </View>
            <View style={styles.optionRow}>
              {genderOptions.map((option) => {
                const selected = gender === option.value;
                return (
                  <PressableScale
                    key={option.value}
                    onPress={() => setGender(option.value)}
                    accessibilityLabel={option.label}
                    style={styles.optionSlot}
                  >
                    <View style={[styles.option, selected && styles.optionSelected]}>
                      {selected ? (
                        <LinearGradient
                          colors={gradients.primarySoft}
                          start={{ x: 1, y: 0 }}
                          end={{ x: 0, y: 1 }}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none"
                        />
                      ) : null}
                      <AppText
                        variant="caption"
                        color={selected ? colors.text : colors.textSecondary}
                        align="center"
                      >
                        {option.label}
                      </AppText>
                    </View>
                  </PressableScale>
                );
              })}
            </View>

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
              editable={!saving && !loading}
            />

            <AppText variant="label" color={colors.text} style={styles.label}>من يمكنه رؤية ملفك؟</AppText>
            <View style={styles.visibilityRow}>
              {([
                { value: 'public', label: 'عام', detail: 'يظهر للأعضاء' },
                { value: 'friends', label: 'الأصدقاء فقط', detail: 'إخفاء تفاصيل الملف' },
              ] as const).map((option) => {
                const selected = visibility === option.value;
                return (
                  <PressableScale
                    key={option.value}
                    onPress={() => setVisibility(option.value)}
                    accessibilityLabel={option.label}
                    style={styles.visibilitySlot}
                  >
                    <View style={[styles.visibilityOption, selected && styles.optionSelected]}>
                      {selected ? (
                        <LinearGradient
                          colors={gradients.primarySoft}
                          start={{ x: 1, y: 0 }}
                          end={{ x: 0, y: 1 }}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none"
                        />
                      ) : null}
                      {option.value === 'friends'
                        ? <LockKeyhole size={15} color={selected ? colors.primaryLight : colors.textSecondary} />
                        : <Sparkles size={15} color={selected ? colors.gold : colors.textSecondary} />}
                      <AppText variant="caption" color={selected ? colors.text : colors.textSecondary} align="center">
                        {option.label}
                      </AppText>
                      <AppText variant="micro" color={colors.textMuted} align="center" numberOfLines={1}>
                        {option.detail}
                      </AppText>
                    </View>
                  </PressableScale>
                );
              })}
            </View>

            <View style={styles.privacyNote}>
              <LockKeyhole size={15} color={colors.gold} />
              <AppText variant="micro" color={colors.textSecondary} style={styles.privacyText}>
                يُستخدم تاريخ ميلادك للتحقق من العمر دون مشاركته مع الآخرين.
              </AppText>
            </View>

            {error ? (
              <AppText accessibilityRole="alert" variant="caption" color={colors.danger} style={styles.error}>
                {error}
              </AppText>
            ) : null}

            <Button
              label="حفظ ومتابعة"
              onPress={submit}
              loading={saving || loading}
              disabled={saving || loading}
              fullWidth
              size="lg"
              style={styles.submitButton}
            />
          </Card>
        </Reveal>

        <Reveal index={2}>
          <PressableScale
            onPress={leave}
            disabled={saving}
            accessibilityLabel="تسجيل الخروج"
            style={styles.leaveButton}
          >
            <AppText variant="caption" color={colors.textMuted} align="center">تسجيل الخروج</AppText>
          </PressableScale>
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
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginBottom: space.lg,
  },
  headerCopy: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
  title: { marginTop: 2 },
  subtitle: { marginTop: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 },
  label: { marginTop: space.lg, marginBottom: 9 },
  optionRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 },
  // أساس نسبي: ثلاث شرائح في صف واحد على 320dp، والتسمية الطويلة تنزل لسطرين داخل الشريحة.
  optionSlot: { flexGrow: 1, flexBasis: '30%', minWidth: 72 },
  option: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surfaceGlass,
    overflow: 'hidden',
  },
  optionSelected: { borderColor: colors.primary },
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
  visibilityRow: { flexDirection: 'row', gap: 8 },
  visibilitySlot: { flex: 1, minWidth: 0 },
  visibilityOption: {
    minHeight: 82,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surfaceGlass,
    overflow: 'hidden',
  },
  privacyNote: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: 8,
    padding: space.sm,
    marginTop: space.lg,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  privacyText: { flex: 1, textAlign: 'right' },
  error: { marginTop: space.sm },
  submitButton: { marginTop: space.lg },
  leaveButton: { alignItems: 'center', paddingVertical: space.lg },
});
