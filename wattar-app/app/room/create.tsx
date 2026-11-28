import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Globe, Lock, Mic } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, Reveal } from '@/components/ui';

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

  const categories = [
    { id: 'chat', label: 'دردشة', icon: '💬' },
    { id: 'music', label: 'موسيقى', icon: '🎵' },
    { id: 'games', label: 'ألعاب', icon: '🎮' },
    { id: 'serious', label: 'جاد', icon: '🧠' },
    { id: 'sleep', label: 'نوم', icon: '😴' },
  ];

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
          <View style={styles.headerCopy}>
            <AppText variant="h1" align="right">إنشاء غرفة جديدة</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right">أنشئ غرفتك وادعُ أصدقاءك</AppText>
          </View>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Reveal index={0}>
            <Card padded style={styles.formCard}>
              <AppText variant="label" color={colors.textSecondary} align="right" style={styles.label}>اسم الغرفة *</AppText>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="مثال: جلسة مسائية"
                placeholderTextColor={colors.textSecondary}
                maxLength={100}
              />

              <AppText variant="label" color={colors.textSecondary} align="right" style={styles.label}>الوصف (اختياري)</AppText>
              <TextInput
                style={[styles.input, styles.textarea]}
                value={description}
                onChangeText={setDescription}
                placeholder="عن ماذا الغرفة؟"
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                maxLength={200}
              />

              <SectionHeader title="عدد المقاعد" accentColor={colors.primary} />
              <View style={styles.seatsRow}>
                {seatOptions.map((n) => {
                  const active = seatCount === n;
                  return (
                    <Pressable
                      key={n}
                      style={[styles.seatBtn, active && styles.seatBtnActive]}
                      onPress={() => setSeatCount(n)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Mic size={18} color={active ? colors.text : colors.textSecondary} />
                      <AppText variant="label" color={active ? colors.text : colors.textSecondary}>{n} مقاعد</AppText>
                    </Pressable>
                  );
                })}
              </View>

              <SectionHeader title="التصنيف" accentColor={colors.teal} />
              <View style={styles.categoriesRow}>
                {categories.map((c) => {
                  const active = category === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      style={[styles.catBtn, active && styles.catBtnActive]}
                      onPress={() => setCategory(c.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <AppText variant="body">{c.icon}</AppText>
                      <AppText variant="caption" color={active ? colors.text : colors.textSecondary} style={active ? styles.catTextActive : undefined}>
                        {c.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              <SectionHeader title="نوع الغرفة" accentColor={colors.gold} />
              <View style={styles.typeRow}>
                <Pressable
                  style={[styles.typeBtn, !isPrivate && styles.typeBtnActive]}
                  onPress={() => setIsPrivate(false)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !isPrivate }}
                >
                  <Globe size={18} color={!isPrivate ? colors.text : colors.textSecondary} />
                  <AppText variant="label" color={!isPrivate ? colors.text : colors.textSecondary}>عامة</AppText>
                </Pressable>
                <Pressable
                  style={[styles.typeBtn, isPrivate && styles.typeBtnActive]}
                  onPress={() => setIsPrivate(true)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isPrivate }}
                >
                  <Lock size={18} color={isPrivate ? colors.text : colors.textSecondary} />
                  <AppText variant="label" color={isPrivate ? colors.text : colors.textSecondary}>خاصة</AppText>
                </Pressable>
              </View>

              {isPrivate ? (
                <>
                  <AppText variant="label" color={colors.textSecondary} align="right" style={styles.label}>كلمة المرور</AppText>
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••"
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry
                  />
                </>
              ) : null}

              <Button
                label={loading ? 'جارٍ الإنشاء...' : 'إنشاء الغرفة'}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  headerCopy: { flex: 1, gap: 2 },
  content: { paddingBottom: space.xxxl },
  formCard: { gap: space.xs },
  label: { marginTop: space.sm, marginBottom: space.xs },
  input: {
    minHeight: 50,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts.medium,
    textAlign: 'right',
  },
  textarea: { minHeight: 84, textAlignVertical: 'top' },
  seatsRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  seatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  seatBtnActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  categoriesRow: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginBottom: space.sm },
  catBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catBtnActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  catTextActive: { fontFamily: fonts.semibold },
  typeRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  typeBtnActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  createButton: { marginTop: space.lg },
});
