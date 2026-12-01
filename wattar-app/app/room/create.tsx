import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, Globe, Lock, Mic, Plus, UsersRound } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, GlowBadge, IconButton, IconTile, PressableScale, Reveal } from '@/components/ui';

const CATEGORIES = [
  { id: 'chat', label: 'دردشة', icon: '💬' },
  { id: 'music', label: 'موسيقى', icon: '🎵' },
  { id: 'games', label: 'ألعاب', icon: '🎮' },
  { id: 'serious', label: 'جاد', icon: '🧠' },
  { id: 'sleep', label: 'نوم', icon: '😴' },
];

export default function CreateRoomScreen() {
  const router = useRouter();
  const { profile } = useAuthStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [seatOptions, setSeatOptions] = useState<number[]>([4, 8]);
  const [seatCount, setSeatCount] = useState<number>(8);
  const [isPrivate, setIsPrivate] = useState(false);
  const [password, setPassword] = useState('');
  const [category, setCategory] = useState('chat');
  const [loading, setLoading] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  useEffect(() => {
    supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'room_seat_options')
      .eq('is_public', true)
      .maybeSingle()
      .then(({ data }: { data: { value: unknown } | null }) => {
        const value = data?.value;
        if (Array.isArray(value)) {
          const options = value
            .map((v) => (typeof v === 'number' && Number.isInteger(v) ? v : Number(v)))
            .filter((n, i, arr) => Number.isInteger(n) && n >= 2 && n <= 16 && arr.indexOf(n) === i)
            .sort((a, b) => a - b);
          if (options.length > 0) {
            setSeatOptions(options);
            setSeatCount((current) => (options.includes(current) ? current : options[0]));
          }
        }
      });
  }, []);

  const handleCreate = async () => {
    if (loading) return;
    if (!profile?.id) {
      Alert.alert('تعذر إنشاء الغرفة', 'لم يكتمل تحميل حسابك. أعد فتح الصفحة وحاول مرة أخرى.');
      return;
    }
    if (!name.trim()) {
      Alert.alert('تنبيه', 'أدخل اسم الغرفة');
      return;
    }
    if (isPrivate && !password) {
      Alert.alert('تنبيه', 'أدخل كلمة مرور للغرفة الخاصة');
      return;
    }

    setLoading(true);
    try {
      const { data: roomId, error } = await supabase.rpc('create_wattar_room', {
        p_name: name.trim(),
        p_description: description.trim() || null,
        p_seat_count: seatCount,
        p_is_private: isPrivate,
        p_password: isPrivate ? password : null,
        p_category: category,
      });

      if (error) throw error;
      router.replace(`/room/${roomId}`);
    } catch (err: unknown) {
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذر إنشاء الغرفة.');
    } finally {
      setLoading(false);
    }
  };

  const activeCategory = CATEGORIES.find((item) => item.id === category);

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={22} color={colors.text} />
          </IconButton>
          <View style={styles.headerCopy}>
            <AppText variant="h1">غرفة جديدة</AppText>
            <AppText variant="caption" color={colors.textSecondary}>اختر التفاصيل وابدأ بثّك</AppText>
          </View>
        </View>

        <Animated.View style={[styles.body, entranceStyle]}>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Reveal index={0}>
              <Card padded radiusSize="xl" glowColor={colors.primaryGlow} style={styles.preview}>
                <LinearGradient
                  colors={gradients.hero}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
                <View style={styles.previewTop}>
                  <GlowBadge
                    label={isPrivate ? 'غرفة خاصة' : 'غرفة عامة'}
                    color={isPrivate ? colors.gold : colors.teal}
                    icon={isPrivate ? <Lock size={11} color={colors.gold} /> : <Globe size={11} color={colors.teal} />}
                  />
                  <IconTile color={colors.primary} size={42} radiusSize="sm">
                    <Mic size={20} color={colors.primary} />
                  </IconTile>
                </View>
                <AppText variant="h2" numberOfLines={2} style={styles.previewName}>
                  {name.trim() || 'غرفتك بانتظار اسم'}
                </AppText>
                <View style={styles.previewMeta}>
                  <View style={styles.metaPill}>
                    <UsersRound size={13} color={colors.textSecondary} />
                    <AppText variant="micro" color={colors.textSecondary}>{seatCount} مقاعد</AppText>
                  </View>
                  <View style={styles.metaPill}>
                    <AppText variant="micro" color={colors.textSecondary}>
                      {activeCategory ? `${activeCategory.icon} ${activeCategory.label}` : ''}
                    </AppText>
                  </View>
                </View>
              </Card>
            </Reveal>

            <Reveal index={1}>
              <Card padded radiusSize="xl" style={styles.formCard}>
                <SectionLabel label="المعلومات الأساسية" color={colors.primary} />

                <AppText variant="label" color={colors.textSecondary} style={styles.label}>اسم الغرفة *</AppText>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="مثال: جلسة مسائية"
                  placeholderTextColor={colors.textMuted}
                  maxLength={100}
                  editable={!loading}
                />

                <AppText variant="label" color={colors.textSecondary} style={styles.label}>الوصف (اختياري)</AppText>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="عن ماذا الغرفة؟"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={3}
                  maxLength={200}
                  editable={!loading}
                />

                <SectionLabel label="عدد المقاعد" color={colors.teal} />
                <View style={styles.seatRow}>
                  {seatOptions.map((count) => (
                    <SeatOption
                      key={count}
                      count={count}
                      active={seatCount === count}
                      onPress={() => setSeatCount(count)}
                    />
                  ))}
                </View>

                <SectionLabel label="التصنيف" color={colors.gold} />
                <View style={styles.categoryRow}>
                  {CATEGORIES.map((item) => {
                    const active = category === item.id;
                    return (
                      <PressableScale
                        key={item.id}
                        onPress={() => setCategory(item.id)}
                        accessibilityLabel={item.label}
                        style={styles.categorySlot}
                      >
                        <View style={[styles.category, active && styles.categoryActive]}>
                          {active ? (
                            <LinearGradient
                              colors={gradients.primarySoft}
                              start={{ x: 1, y: 0 }}
                              end={{ x: 0, y: 1 }}
                              style={StyleSheet.absoluteFill}
                              pointerEvents="none"
                            />
                          ) : null}
                          <AppText variant="body" align="center">{item.icon}</AppText>
                          <AppText
                            variant="micro"
                            color={active ? colors.text : colors.textSecondary}
                            align="center"
                            numberOfLines={1}
                          >
                            {item.label}
                          </AppText>
                        </View>
                      </PressableScale>
                    );
                  })}
                </View>

                <SectionLabel label="نوع الغرفة" color={colors.primaryLight} />
                <View style={styles.typeRow}>
                  <TypeOption
                    label="عامة"
                    caption="يستطيع الجميع الانضمام"
                    icon={<Globe size={17} color={!isPrivate ? colors.text : colors.textSecondary} />}
                    active={!isPrivate}
                    onPress={() => setIsPrivate(false)}
                  />
                  <TypeOption
                    label="خاصة"
                    caption="تحتاج كلمة مرور"
                    icon={<Lock size={17} color={isPrivate ? colors.gold : colors.textSecondary} />}
                    active={isPrivate}
                    onPress={() => setIsPrivate(true)}
                  />
                </View>

                {isPrivate ? (
                  <>
                    <AppText variant="label" color={colors.textSecondary} style={styles.label}>كلمة المرور</AppText>
                    <View style={styles.passwordShell}>
                      <Lock size={16} color={colors.textMuted} />
                      <TextInput
                        style={styles.passwordInput}
                        value={password}
                        onChangeText={setPassword}
                        placeholder="••••"
                        placeholderTextColor={colors.textMuted}
                        secureTextEntry
                        editable={!loading}
                      />
                    </View>
                  </>
                ) : null}

                <Button
                  label="إنشاء الغرفة"
                  icon={<Plus size={18} color={colors.text} />}
                  onPress={() => void handleCreate()}
                  disabled={loading}
                  loading={loading}
                  variant="primary"
                  size="lg"
                  fullWidth
                  style={styles.createButton}
                />
              </Card>
            </Reveal>
          </ScrollView>
        </Animated.View>
      </View>
    </Screen>
  );
}

function SectionLabel({ label, color }: { label: string; color: string }) {
  return (
    <View style={styles.sectionLabel}>
      <View style={[styles.sectionAccent, { backgroundColor: color }]} />
      <AppText variant="title" style={styles.sectionText}>{label}</AppText>
    </View>
  );
}

function SeatOption({ count, active, onPress }: { count: number; active: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`${count} مقاعد`}
      style={styles.seatSlot}
    >
      <View style={[styles.seat, active && styles.seatActive]}>
        {active ? (
          <LinearGradient
            colors={gradients.primarySoft}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ) : null}
        <Mic size={15} color={active ? colors.text : colors.textSecondary} />
        <AppText variant="micro" color={active ? colors.text : colors.textSecondary} numberOfLines={1}>
          {count}
        </AppText>
      </View>
    </PressableScale>
  );
}

function TypeOption({
  label,
  caption,
  icon,
  active,
  onPress,
}: {
  label: string;
  caption: string;
  icon: React.ReactNode;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} style={styles.typeSlot}>
      <View style={[styles.type, active && styles.typeActive]}>
        {active ? (
          <LinearGradient
            colors={gradients.primarySoft}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ) : null}
        {icon}
        <AppText variant="caption" color={active ? colors.text : colors.textSecondary} align="center">
          {label}
        </AppText>
        <AppText variant="micro" color={colors.textMuted} align="center" numberOfLines={2}>
          {caption}
        </AppText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: space.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  body: { flex: 1 },
  content: { paddingBottom: space.xxxl + 24, gap: space.md },
  preview: { overflow: 'hidden' },
  previewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewName: { marginTop: space.md },
  previewMeta: { flexDirection: 'row', gap: 6, marginTop: space.sm, flexWrap: 'wrap' },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  formCard: { gap: 2 },
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  sectionAccent: { width: 3, height: 16, borderRadius: 2 },
  sectionText: { flexShrink: 1 },
  label: { marginTop: space.sm, marginBottom: 6 },
  input: {
    minHeight: 50,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts.medium,
    textAlign: 'right',
  },
  textarea: { minHeight: 84, textAlignVertical: 'top' },
  seatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  seatSlot: { flexGrow: 1, flexBasis: '28%', minWidth: 64 },
  seat: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    overflow: 'hidden',
  },
  seatActive: { borderColor: colors.primary },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  categorySlot: { flexGrow: 1, flexBasis: '28%', minWidth: 68 },
  category: {
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    overflow: 'hidden',
  },
  categoryActive: { borderColor: colors.primary },
  typeRow: { flexDirection: 'row', gap: space.sm },
  typeSlot: { flex: 1, minWidth: 0 },
  type: {
    minHeight: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    overflow: 'hidden',
  },
  typeActive: { borderColor: colors.primary },
  passwordShell: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  passwordInput: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts.medium,
    paddingVertical: 10,
    textAlign: 'left',
  },
  createButton: { marginTop: space.xl },
});
