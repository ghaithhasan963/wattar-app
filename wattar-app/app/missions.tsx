import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check, Clock3, Sparkles, Target } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';

interface DailyMission {
  mission_id: string;
  mission_key: string;
  title: string;
  description: string;
  event_type: string;
  target_count: number;
  current_progress: number;
  reward_gold: number;
  reward_xp: number;
  reward_gift_id: string | null;
  reward_gift_name: string | null;
  reward_gift_emoji: string | null;
  reward_gift_quantity: number | null;
  is_claimed: boolean;
  coin_awarded: number;
  xp_awarded: number;
}

export default function MissionsScreen() {
  const router = useRouter();
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const [missions, setMissions] = useState<DailyMission[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyMission, setBusyMission] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadMissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: loadError } = await supabase.rpc('list_daily_missions');
      if (loadError) throw loadError;
      setMissions((data ?? []) as DailyMission[]);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل المهمات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMissions();
  }, [loadMissions]);

  const claimMission = async (mission: DailyMission) => {
    setBusyMission(mission.mission_id);
    setNotice(null);
    setError(null);
    try {
      const { data, error: claimError } = await supabase.rpc('claim_daily_mission', {
        p_mission_id: mission.mission_id,
      });
      if (claimError) throw claimError;
      const result = data as {
        coin_awarded?: number;
        xp_awarded?: number;
        gift_awarded?: boolean;
        gift_name?: string | null;
        gift_emoji?: string | null;
        gift_quantity?: number | null;
      } | null;
      const coins = Number(result?.coin_awarded ?? 0);
      const xp = Number(result?.xp_awarded ?? 0);
      const parts: string[] = [];
      if (coins > 0) parts.push(`${coins.toLocaleString()} Coin`);
      if (xp > 0) parts.push(`${xp.toLocaleString()} XP`);
      if (result?.gift_awarded && result.gift_name) {
        const qty = Number(result.gift_quantity ?? 1);
        parts.push(`${result.gift_emoji ?? '🎁'} ${result.gift_name}${qty > 1 ? ` ×${qty}` : ''} إلى حقيبتك`);
      }
      setNotice(`تم استلام المكافأة: ${parts.length ? parts.join(' + ') : 'تم التسجيل'}.`);
      await Promise.all([loadMissions(), loadProfile()]);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر استلام مكافأة المهمة.');
    } finally {
      setBusyMission(null);
    }
  };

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
          <AppText variant="h1" style={styles.title}>مهمات اليوم</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={loadMissions} tintColor={colors.gold} />}
        >
          <Reveal index={0}>
            <Card padded style={styles.hero}>
              <View style={styles.heroIcon}><Target size={24} color={colors.gold} /></View>
              <AppText variant="h2" align="right">تقدّم والعب مجانًا</AppText>
              <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.heroCopy}>
                أكمل أهدافًا مجتمعية واستلم Coin وXP. كل مهمة تعطي حتى 100 Coin مجانًا، والـCoin عملة اللعب والهدايا داخل التطبيق.
              </AppText>
            </Card>
          </Reveal>

          {notice ? (
            <Reveal index={1}>
              <Card padded style={styles.noticeCard}>
                <AppText variant="label" color={colors.success} align="right">{notice}</AppText>
              </Card>
            </Reveal>
          ) : null}

          {error ? (
            <Reveal index={1}>
              <Card padded style={styles.errorCard}>
                <AppText variant="caption" color={colors.danger} align="right">{error}</AppText>
                <Button label="إعادة المحاولة" onPress={() => void loadMissions()} variant="ghost" size="sm" />
              </Card>
            </Reveal>
          ) : null}

          {loading && missions.length === 0 ? (
            <Card padded style={styles.skeletonCard}>
              <Skeleton width="70%" height={16} borderRadius={radius.xs} />
              <Skeleton width="100%" height={10} borderRadius={radius.xs} style={{ marginTop: space.md }} />
              <Skeleton width="100%" height={8} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
            </Card>
          ) : missions.length === 0 && !error ? (
            <Reveal index={2}>
              <Card padded>
                <EmptyState
                  icon={<Sparkles size={24} color={colors.primary} />}
                  title="لا توجد مهمات نشطة الآن"
                  caption="ارجع لاحقًا لاكتشاف أهداف جديدة."
                />
              </Card>
            </Reveal>
          ) : missions.map((mission, index) => {
            const progress = Math.min(mission.current_progress, mission.target_count);
            const completed = progress >= mission.target_count;
            const pct = Math.min(100, (progress / mission.target_count) * 100);
            return (
              <Reveal key={mission.mission_id} index={Math.min(index + 2, 8)}>
                <Card padded style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={[styles.missionIcon, mission.is_claimed && styles.missionIconDone]}>
                      {mission.is_claimed ? <Check size={18} color={colors.success} /> : <Clock3 size={18} color={colors.primary} />}
                    </View>
                    <View style={styles.missionCopy}>
                      <AppText variant="label" color={colors.text} align="right">{mission.title}</AppText>
                      <AppText variant="caption" color={colors.textSecondary} align="right">{mission.description}</AppText>
                    </View>
                  </View>

                  <View style={styles.progressRow}>
                    <AppText variant="micro" color={colors.textSecondary}>التقدم</AppText>
                    <AppText variant="micro" color={colors.text}>{progress} / {mission.target_count}</AppText>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${pct}%` }, completed && styles.progressFillDone]} />
                  </View>

                  <View style={styles.rewardRow}>
                    <AppText variant="micro" color={colors.textSecondary}>المكافأة</AppText>
                    <AppText variant="micro" color={colors.gold}>
                      {[
                        mission.reward_gold > 0 ? `${mission.reward_gold.toLocaleString()} Coin` : null,
                        mission.reward_xp > 0 ? `${mission.reward_xp.toLocaleString()} XP` : null,
                      ].filter(Boolean).join(' · ') || '—'}
                    </AppText>
                  </View>

                  {mission.reward_gift_name ? (
                    <View style={styles.giftRow}>
                      <AppText variant="caption">{mission.reward_gift_emoji ?? '🎁'}</AppText>
                      <AppText variant="micro" color={colors.primaryLight} align="right" style={styles.giftText}>
                        هدية رمزية إلى حقيبتك: {mission.reward_gift_name}
                        {Number(mission.reward_gift_quantity ?? 1) > 1 ? ` ×${mission.reward_gift_quantity}` : ''}
                      </AppText>
                    </View>
                  ) : null}

                  <Button
                    label={mission.is_claimed ? 'تم الاستلام اليوم' : completed ? 'استلام المكافأة' : 'أكمل المهمة أولًا'}
                    onPress={() => void claimMission(mission)}
                    disabled={!completed || mission.is_claimed || busyMission === mission.mission_id}
                    loading={busyMission === mission.mission_id}
                    variant={completed && !mission.is_claimed ? 'gold' : 'ghost'}
                    size="md"
                    fullWidth
                    style={styles.claimButton}
                  />
                </Card>
              </Reveal>
            );
          })}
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
  content: { paddingBottom: space.xxxl, gap: space.md },
  hero: { gap: space.sm },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  heroCopy: { lineHeight: 20 },
  noticeCard: { backgroundColor: colors.successSoft, borderColor: colors.successLine },
  errorCard: { gap: space.sm },
  skeletonCard: { gap: 0 },
  card: { gap: 0 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  missionIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missionIconDone: { backgroundColor: colors.successSoft },
  missionCopy: { flex: 1, gap: 4 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md, marginBottom: space.xs },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 4 },
  progressFillDone: { backgroundColor: colors.success },
  rewardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
  giftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  giftText: { flex: 1, lineHeight: 17 },
  claimButton: { marginTop: space.md },
});
