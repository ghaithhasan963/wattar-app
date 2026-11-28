import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Award, Flame, Sparkles, Trophy } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface LoyaltyBadge {
  days: number;
  key: string;
  label: string;
  gift_id?: string | null;
  gift_name?: string | null;
  gift_emoji?: string | null;
  gift_quantity?: number | null;
}

interface LoyaltyState {
  enabled: boolean;
  timezone: string;
  streak_days: number;
  best_streak: number;
  total_points: number;
  badge: string | null;
  badge_label: string | null;
  claimed_today: boolean;
  last_claim_date: string | null;
  next_streak_days: number;
  points_if_claimed_now: number;
  next_badge: LoyaltyBadge | null;
  badges: LoyaltyBadge[];
  note: string;
}

interface ClaimResult {
  status: 'claimed' | 'already_claimed' | 'disabled';
  points_awarded?: number;
  streak_days?: number;
  badge_label?: string | null;
  badge_awarded?: boolean;
  badge_gift_name?: string | null;
  badge_gift_emoji?: string | null;
}

export default function LoyaltyScreen() {
  const router = useRouter();
  const [state, setState] = useState<LoyaltyState | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 14 }],
  }));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('get_my_loyalty');
      if (rpcError) throw rpcError;
      setState(data as LoyaltyState);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل سلسلة الولاء.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const claim = async () => {
    setClaiming(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('claim_daily_loyalty');
      if (rpcError) throw rpcError;
      const result = data as ClaimResult;
      if (result.status === 'claimed') {
        const badgeLine = result.badge_awarded && result.badge_label ? `\nشارة جديدة: ${result.badge_label}` : '';
        const giftLine = result.badge_awarded && result.badge_gift_name
          ? `\nهدية إلى حقيبتك: ${result.badge_gift_emoji ?? '🎁'} ${result.badge_gift_name}`
          : '';
        Alert.alert(
          `سلسلة ${result.streak_days ?? 1} أيام`,
          `+${result.points_awarded ?? 0} نقطة ولاء` + badgeLine + giftLine,
        );
      } else if (result.status === 'already_claimed') {
        Alert.alert('سُجّل اليوم', 'عد غداً لمواصلة السلسلة.');
      } else {
        Alert.alert('الولاء متوقف مؤقتاً', 'نقاط الولاء غير مفعّلة حالياً.');
      }
      await load();
    } catch (caught: unknown) {
      Alert.alert('تعذر تسجيل الحضور', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setClaiming(false);
    }
  };

  const badges = state?.badges ?? [];
  const reached = state?.streak_days ?? 0;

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
          <AppText variant="h1" style={styles.title}>سلسلة الولاء</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.heroCard} gradient={gradients.hero}>
              <View style={styles.heroContent}>
                <View style={styles.heroIcon}><Flame size={26} color={colors.gold} /></View>
                <AppText variant="h2" color={colors.text} style={styles.heroTitle}>حضور يومي، نقاط وشارات</AppText>
                <AppText variant="caption" color={colors.textSecondary} style={styles.heroCopy}>
                  سجّل حضورك كل يوم لتزيد سلسلتك. النقاط تُحسب على الخادم حسب توقيت الإدارة، وهي للعرض والشارات فقط — لا تُحوَّل إلى رصيد أو Coin.
                </AppText>
              </View>
            </Card>
          </Reveal>

          {loading ? (
            <Reveal index={1}>
              <View style={styles.skeletonGrid}>
                {[...Array(3)].map((_, i) => (
                  <Card key={i} padded style={styles.statSkeleton}>
                    <Skeleton width={32} height={32} borderRadius={radius.md} />
                    <Skeleton width="60%" height={20} borderRadius={radius.xs} />
                    <Skeleton width="80%" height={10} borderRadius={radius.xs} />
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
          ) : state ? (
            <>
              <Reveal index={1}>
                <View style={styles.statsRow}>
                  <Card padded style={styles.statCard}>
                    <Flame size={18} color={colors.gold} />
                    <AppText variant="numeric" color={colors.text}>{state.streak_days}</AppText>
                    <AppText variant="micro" color={colors.textSecondary}>أيام متصلة</AppText>
                  </Card>
                  <Card padded style={styles.statCard}>
                    <Trophy size={18} color={colors.teal} />
                    <AppText variant="numeric" color={colors.text}>{state.best_streak}</AppText>
                    <AppText variant="micro" color={colors.textSecondary}>أفضل سلسلة</AppText>
                  </Card>
                  <Card padded style={styles.statCard}>
                    <Sparkles size={18} color={colors.primary} />
                    <AppText variant="numeric" color={colors.text}>{state.total_points.toLocaleString()}</AppText>
                    <AppText variant="micro" color={colors.textSecondary}>نقاط الولاء</AppText>
                  </Card>
                </View>
              </Reveal>

              {state.badge_label ? (
                <Reveal index={2}>
                  <Card padded style={styles.badgeCard}>
                    <View style={styles.badgeCardRow}>
                      <Award size={18} color={colors.gold} />
                      <AppText variant="bodyStrong" color={colors.gold} style={styles.badgeText}>شارتك الحالية: {state.badge_label}</AppText>
                    </View>
                  </Card>
                </Reveal>
              ) : null}

              <Reveal index={3}>
                <Button
                  label={
                    !state.enabled
                      ? 'نقاط الولاء غير مفعّلة'
                      : state.claimed_today
                        ? 'سجّلت حضورك اليوم — عد غداً'
                        : `سجّل حضور اليوم (+${state.points_if_claimed_now} نقطة)`
                  }
                  onPress={() => void claim()}
                  disabled={!state.enabled || state.claimed_today || claiming}
                  loading={claiming}
                  variant="gold"
                  size="lg"
                  fullWidth
                  style={styles.claimButton}
                />
              </Reveal>

              <Reveal index={4}>
                <SectionHeader title="الشارات" caption="عتبات الأيام تحددها إدارة Wattar" accentColor={colors.gold} />
              </Reveal>

              {badges.map((badge, index) => {
                const unlocked = reached >= badge.days || state.badge === badge.key;
                return (
                  <Reveal key={badge.key} index={Math.min(index + 5, 8)}>
                    <Card padded style={[styles.badgeRow, unlocked && styles.badgeRowUnlocked]}>
                      <View style={styles.badgeRowContent}>
                        <Award size={18} color={unlocked ? colors.gold : colors.textSecondary} />
                        <View style={styles.badgeCopy}>
                          <AppText variant="title" color={unlocked ? colors.text : colors.textSecondary} align="right">{badge.label}</AppText>
                          {badge.gift_name ? (
                            <AppText variant="micro" color={unlocked ? colors.gold : colors.textSecondary} align="right">
                              {badge.gift_emoji ?? '🎁'} هدية: {badge.gift_name}
                              {Number(badge.gift_quantity ?? 1) > 1 ? ` ×${badge.gift_quantity}` : ''}
                            </AppText>
                          ) : null}
                        </View>
                        <AppText variant="caption" color={colors.textSecondary}>{badge.days} أيام</AppText>
                      </View>
                    </Card>
                  </Reveal>
                );
              })}

              <Reveal index={7}>
                <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.nextHint}>
                  {state.next_badge
                    ? `التالية: ${state.next_badge.label} بعد ${Math.max(state.next_badge.days - reached, 1)} يوم متصل${state.next_badge.gift_name ? ` — مع ${state.next_badge.gift_emoji ?? '🎁'} ${state.next_badge.gift_name}` : ''}.`
                    : 'وصلت إلى أعلى شارة متاحة.'}
                </AppText>
                <AppText variant="micro" color={colors.textSecondary} align="center" style={styles.disclaimer}>
                  {state.note}
                </AppText>
              </Reveal>
            </>
          ) : null}
        </ScrollView>
      </Animated.View>
    </Screen>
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
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
  },
  heroTitle: { textAlign: 'center', marginTop: space.xs },
  heroCopy: { textAlign: 'center', lineHeight: 20, maxWidth: 320 },
  skeletonGrid: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  statSkeleton: { flex: 1, alignItems: 'center', gap: space.xs },
  errorCard: { alignItems: 'center', gap: space.md },
  retryButton: { marginTop: space.xs },
  statsRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  statCard: { flex: 1, alignItems: 'center', gap: space.xs },
  badgeCard: { marginBottom: space.md },
  badgeCardRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badgeText: { flex: 1, textAlign: 'right' },
  claimButton: { marginBottom: space.lg },
  badgeRow: { marginBottom: space.sm },
  badgeRowUnlocked: { borderColor: colors.goldLine },
  badgeRowContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badgeCopy: { flex: 1, gap: 2, alignItems: 'flex-end' },
  nextHint: { marginTop: space.sm, lineHeight: 20 },
  disclaimer: { marginTop: space.md, lineHeight: 18, paddingHorizontal: space.xs },
});