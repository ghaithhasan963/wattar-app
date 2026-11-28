import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Sparkles, Trophy } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space } from '@/lib/theme';

interface AchievementRow {
  key: string;
  title: string;
  description: string;
  emoji: string;
  metric: string;
  target: number;
  current_value: number;
  unlocked: boolean;
  sort_order: number;
}

export default function AchievementsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [items, setItems] = useState<AchievementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('get_my_achievements');
      if (rpcError) throw rpcError;
      setItems((data as AchievementRow[] | null) ?? []);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل الإنجازات.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const unlocked = items.filter((item) => item.unlocked);
  const locked = items
    .filter((item) => !item.unlocked)
    .sort((a, b) => b.current_value / b.target - a.current_value / a.target);
  const total = items.length;
  const ratio = total ? unlocked.length / total : 0;

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityLabel="رجوع">
          <ArrowLeft size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>الإنجازات</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}><Trophy size={26} color={colors.gold} /></View>
          <Text style={styles.heroTitle}>
            {total ? `${unlocked.length} من ${total} إنجاز` : 'إنجازاتك في Wattar'}
          </Text>
          <Text style={styles.heroCopy}>
            إنجازاتك تُحسب تلقائياً من نشاطك: الهدايا، المستوى، القصص، الغرف، المتابعون،
            VIP والولاء. لا تُشترى ولا تُحوَّل إلى رصيد.
          </Text>
          <View style={styles.heroTrack}>
            <View style={[styles.heroFill, { width: `${Math.round(ratio * 100)}%` }]} />
          </View>
        </View>

        {loading ? (
          <View style={styles.state}><ActivityIndicator color={colors.primary} /></View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={() => void load()}><Text style={styles.retry}>إعادة المحاولة</Text></TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>المفتوحة</Text>
              <Text style={styles.sectionSubtitle}>{unlocked.length} إنجاز</Text>
            </View>

            {unlocked.length ? (
              unlocked.map((item) => <AchievementCard key={item.key} item={item} />)
            ) : (
              <View style={styles.emptyCard}>
                <Sparkles size={18} color={colors.textSecondary} />
                <Text style={styles.emptyText}>لم تفتح إنجازاً بعد — ابدأ بإرسال هدية أو نشر قصة.</Text>
              </View>
            )}

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>قيد التقدم</Text>
              <Text style={styles.sectionSubtitle}>{locked.length} إنجاز</Text>
            </View>

            {locked.map((item) => <AchievementCard key={item.key} item={item} />)}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function AchievementCard({ item }: { item: AchievementRow }) {
  const progress = item.target > 0 ? Math.max(0, Math.min(1, item.current_value / item.target)) : 0;
  return (
    <View style={[styles.card, item.unlocked && styles.cardUnlocked]}>
      <View style={[styles.emojiWrap, item.unlocked && styles.emojiWrapUnlocked]}>
        <Text style={styles.emoji}>{item.emoji}</Text>
      </View>
      <View style={styles.cardCopy}>
        <Text style={[styles.cardTitle, item.unlocked && styles.cardTitleUnlocked]}>{item.title}</Text>
        <Text style={styles.cardDescription}>{item.description}</Text>
        <View style={styles.progressRow}>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                item.unlocked ? styles.fillUnlocked : null,
                { width: `${Math.round(progress * 100)}%` },
              ]}
            />
          </View>
          <Text style={[styles.progressText, item.unlocked && styles.progressTextUnlocked]}>
            {item.unlocked
              ? 'مفتوح'
              : `${Math.min(item.current_value, item.target).toLocaleString()}/${item.target.toLocaleString()}`}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  backButton: { width: 38, height: 38, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.bold },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  hero: { alignItems: 'center', padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong, marginBottom: 18 },
  heroIcon: { width: 56, height: 56, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.goldLine },
  heroTitle: { color: colors.text, fontSize: 17, fontFamily: fonts.bold, marginTop: 12 },
  heroCopy: { color: colors.textSecondary, fontSize: 11, lineHeight: 18, textAlign: 'center', marginTop: 8, maxWidth: 300 },
  heroTrack: { width: '100%', height: 7, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden', marginTop: 14 },
  heroFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.gold },
  state: { paddingVertical: 40, alignItems: 'center' },
  errorCard: { padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerLine, gap: 8 },
  errorText: { color: colors.danger, fontSize: 12, textAlign: 'right' },
  retry: { color: colors.primaryLight, fontSize: 12, fontFamily: fonts.semibold, textAlign: 'right' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 10 },
  sectionTitle: { color: colors.text, fontSize: 15, fontFamily: fonts.bold, textAlign: 'right' },
  sectionSubtitle: { color: colors.textSecondary, fontSize: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, marginBottom: 9, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardUnlocked: { backgroundColor: colors.goldSoft, borderColor: colors.goldLine },
  emojiWrap: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted },
  emojiWrapUnlocked: { backgroundColor: colors.goldHaze, borderWidth: 1, borderColor: colors.goldEdge },
  emoji: { fontSize: 21 },
  cardCopy: { flex: 1, gap: 3 },
  cardTitle: { color: colors.textSecondary, fontSize: 13, fontFamily: fonts.semibold, textAlign: 'right' },
  cardTitleUnlocked: { color: colors.gold },
  cardDescription: { color: colors.textMuted, fontSize: 10, lineHeight: 15, textAlign: 'right' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  track: { flex: 1, height: 5, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  fillUnlocked: { backgroundColor: colors.gold },
  progressText: { color: colors.textSecondary, fontSize: 9, fontFamily: fonts.semibold },
  progressTextUnlocked: { color: colors.gold },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyText: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 17, textAlign: 'right' },
});
