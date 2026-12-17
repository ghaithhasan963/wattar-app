import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Sparkles, Trophy } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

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

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);

  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 16 }],
  }));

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
          <AppText variant="h1" style={styles.title}>الإنجازات</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
        >
          <Reveal index={0}>
            <Card padded style={styles.heroCard} gradient={gradients.hero}>
              <View style={styles.heroContent}>
                <View style={styles.heroIcon}><Trophy size={26} color={colors.gold} /></View>
                <AppText variant="h2" color={colors.text} style={styles.heroTitle}>
                  {total ? `${unlocked.length} من ${total} إنجاز` : 'إنجازاتك في Wattar'}
                </AppText>
                <AppText variant="caption" color={colors.textSecondary} style={styles.heroCopy}>
                  إنجازاتك تُحسب تلقائياً من نشاطك: الهدايا، المستوى، اللحظات، الغرف، المتابعون، VIP والولاء. لا تُشترى ولا تُحوَّل إلى رصيد.
                </AppText>
                <View style={styles.heroTrack}>
                  <View style={[styles.heroFill, { width: `${Math.round(ratio * 100)}%` }]} />
                </View>
              </View>
            </Card>
          </Reveal>

          {loading ? (
            <Reveal index={1}>
              <View style={styles.skeletonList}>
                {[...Array(4)].map((_, i) => (
                  <Card key={i} padded style={styles.skeletonCard}>
                    <View style={styles.skeletonRow}>
                      <Skeleton width={44} height={44} borderRadius={radius.md} />
                      <View style={styles.skeletonLines}>
                        <Skeleton width="70%" height={14} borderRadius={radius.xs} />
                        <Skeleton width="90%" height={10} borderRadius={radius.xs} />
                        <Skeleton width="100%" height={6} borderRadius={radius.pill} />
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            </Reveal>
          ) : error ? (
            <Reveal index={1}>
              <Card padded style={styles.errorCard}>
                <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
                <Button label="إعادة المحاولة" onPress={() => void load()} variant="ghost" size="sm" style={styles.retryButton} />
              </Card>
            </Reveal>
          ) : (
            <>
              <Reveal index={1}>
                <SectionHeader
                  title="المفتوحة"
                  caption={`${unlocked.length} إنجاز`}
                  accentColor={colors.gold}
                  padded={false}
                />
              </Reveal>

              {unlocked.length ? (
                unlocked.map((item, index) => (
                  <Reveal key={item.key} index={Math.min(index + 2, 8)}>
                    <AchievementCard item={item} />
                  </Reveal>
                ))
              ) : (
                <Reveal index={2}>
                  <Card padded style={styles.emptyCard}>
                    <EmptyState
                      icon={<Sparkles size={24} color={colors.textSecondary} />}
                      title="لم تفتح إنجازاً بعد"
                      caption="ابدأ بإرسال هدية أو نشر لحظة لفتح أول إنجاز."
                    />
                  </Card>
                </Reveal>
              )}

              <Reveal index={3}>
                <SectionHeader
                  title="قيد التقدم"
                  caption={`${locked.length} إنجاز`}
                  accentColor={colors.primary}
                  padded={false}
                  style={styles.sectionSpacing}
                />
              </Reveal>

              {locked.map((item, index) => (
                <Reveal key={item.key} index={Math.min(index + 4, 8)}>
                  <AchievementCard item={item} />
                </Reveal>
              ))}
            </>
          )}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

function AchievementCard({ item }: { item: AchievementRow }) {
  const progress = item.target > 0 ? Math.max(0, Math.min(1, item.current_value / item.target)) : 0;
  return (
    <Card
      padded
      style={[styles.card, item.unlocked && styles.cardUnlocked]}
      glowColor={item.unlocked ? colors.goldGlow : undefined}
    >
      <View style={styles.cardRow}>
        <View style={[styles.emojiWrap, item.unlocked && styles.emojiWrapUnlocked]}>
          <AppText style={styles.emoji}>{item.emoji}</AppText>
        </View>
        <View style={styles.cardCopy}>
          <AppText variant="title" color={item.unlocked ? colors.gold : colors.textSecondary} align="right">
            {item.title}
          </AppText>
          <AppText variant="caption" color={colors.textMuted} align="right" style={styles.cardDescription}>
            {item.description}
          </AppText>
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
            <AppText variant="micro" color={item.unlocked ? colors.gold : colors.textSecondary}>
              {item.unlocked
                ? 'مفتوح'
                : `${Math.min(item.current_value, item.target).toLocaleString()}/${item.target.toLocaleString()}`}
            </AppText>
          </View>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  title: { flex: 1, textAlign: 'center' },
  content: { paddingBottom: space.xxxl },
  heroCard: { marginBottom: space.lg, borderRadius: radius.xl },
  heroContent: { alignItems: 'center', gap: space.sm },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  heroTitle: { textAlign: 'center', marginTop: space.xs },
  heroCopy: { textAlign: 'center', lineHeight: 20, maxWidth: 300 },
  heroTrack: { width: '100%', height: 7, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden', marginTop: space.sm },
  heroFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.gold },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: space.sm },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletonLines: { flex: 1, gap: space.xs },
  errorCard: { alignItems: 'center', gap: space.md },
  retryButton: { marginTop: space.xs },
  emptyCard: { marginBottom: space.md },
  sectionSpacing: { marginTop: space.md },
  card: { marginBottom: space.sm },
  cardUnlocked: { borderColor: colors.goldLine },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emojiWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  emojiWrapUnlocked: { backgroundColor: colors.goldHaze, borderWidth: 1, borderColor: colors.goldEdge },
  emoji: { fontSize: 21, lineHeight: 28 },
  cardCopy: { flex: 1, gap: 2 },
  cardDescription: { lineHeight: 16 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  track: { flex: 1, height: 5, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  fillUnlocked: { backgroundColor: colors.gold },
});