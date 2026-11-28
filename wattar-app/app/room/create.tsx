/**
 * Wattar App — صفحة إنشاء غرفة صوتية جديدة
 */
import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { supabase, callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { Mic, Lock, Globe } from 'lucide-react-native';
import { colors, fonts } from '@/lib/theme';

export default function CreateRoomScreen() {
  const insets = useSafeAreaInsets();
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

  useEffect(() => {
    // خيارات المقاعد يحددها الأدمن (M6.2) — القراءة من الإعدادات العامة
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
            .map(v => (typeof v === 'number' && Number.isInteger(v) ? v : Number(v)))
            .filter((n, i, arr) => Number.isInteger(n) && n >= 2 && n <= 16 && arr.indexOf(n) === i)
            .sort((a, b) => a - b);
          if (options.length > 0) {
            setSeatOptions(options);
            setSeatCount(current => (options.includes(current) ? current : options[0]));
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
      // M6.6: الإنشاء عبر دالة خادمية — كلمة المرور تُخزَّن مشفرة ولا تُرسل نصاً صريحاً للقاعدة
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
    } catch (err: any) {
      Alert.alert('خطأ', err.message);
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
    <ScrollView style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Text style={styles.title}>إنشاء غرفة جديدة</Text>
        <Text style={styles.subtitle}>أنشئ غرفتك وادعو أصدقاءك</Text>
      </View>

      <View style={styles.formCard}>
        <Text style={styles.label}>اسم الغرفة *</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="مثال: جلسة مسائية"
          placeholderTextColor={colors.textMuted}
          maxLength={100}
        />

        <Text style={styles.label}>الوصف (اختياري)</Text>
        <TextInput
          style={[styles.input, styles.textarea]}
          value={description}
          onChangeText={setDescription}
          placeholder="عن ماذا الغرفة؟"
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={3}
          maxLength={200}
        />

        <Text style={styles.label}>عدد المقاعد</Text>
        <View style={styles.seatsRow}>
          {seatOptions.map(n => (
            <TouchableOpacity
              key={n}
              style={[styles.seatBtn, seatCount === n && styles.seatBtnActive]}
              onPress={() => setSeatCount(n)}
            >
              <Mic size={18} color={seatCount === n ? colors.text : colors.textMuted} />
              <Text style={[styles.seatText, seatCount === n && styles.seatTextActive]}>{n} مقاعد</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>التصنيف</Text>
        <View style={styles.categoriesRow}>
          {categories.map(c => (
            <TouchableOpacity
              key={c.id}
              style={[styles.catBtn, category === c.id && styles.catBtnActive]}
              onPress={() => setCategory(c.id)}
            >
              <Text style={styles.catIcon}>{c.icon}</Text>
              <Text style={[styles.catText, category === c.id && styles.catTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>نوع الغرفة</Text>
        <View style={styles.typeRow}>
          <TouchableOpacity
            style={[styles.typeBtn, !isPrivate && styles.typeBtnActive]}
            onPress={() => setIsPrivate(false)}
          >
            <Globe size={18} color={!isPrivate ? colors.text : colors.textMuted} />
            <Text style={[styles.typeText, !isPrivate && styles.typeTextActive]}>عامة</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.typeBtn, isPrivate && styles.typeBtnActive]}
            onPress={() => setIsPrivate(true)}
          >
            <Lock size={18} color={isPrivate ? colors.text : colors.textMuted} />
            <Text style={[styles.typeText, isPrivate && styles.typeTextActive]}>خاصة</Text>
          </TouchableOpacity>
        </View>

        {isPrivate && (
          <>
            <Text style={styles.label}>كلمة المرور</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="••••"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
            />
          </>
        )}

        <TouchableOpacity
          style={[styles.createButton, loading && styles.createButtonDisabled]}
          onPress={handleCreate}
          disabled={loading}
        >
          <Text style={styles.createButtonText}>
            {loading ? 'جاري الإنشاء...' : 'إنشاء الغرفة'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { padding: 16, paddingTop: 60, paddingBottom: 24 },
  title: { color: colors.text, fontSize: 24, fontFamily: fonts.bold },
  subtitle: { color: colors.textSecondary, fontSize: 14, marginTop: 4 },
  formCard: { padding: 16, gap: 12 },
  label: { color: colors.textSecondary, fontSize: 13, marginBottom: 4 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 15,
  },
  textarea: { minHeight: 70, textAlignVertical: 'top' },
  seatsRow: { flexDirection: 'row', gap: 8 },
  seatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  seatBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  seatText: { color: colors.textSecondary, fontSize: 14 },
  seatTextActive: { color: colors.text, fontFamily: fonts.semibold },
  categoriesRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  catBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  catIcon: { fontSize: 14 },
  catText: { color: colors.textSecondary, fontSize: 12 },
  catTextActive: { color: colors.text },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  typeBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  typeText: { color: colors.textSecondary, fontSize: 14 },
  typeTextActive: { color: colors.text, fontFamily: fonts.semibold },
  createButton: {
    backgroundColor: colors.primary,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  createButtonDisabled: { opacity: 0.5 },
  createButtonText: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
});
