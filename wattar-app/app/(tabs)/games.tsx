/**
 * Wattar App — صفحة الألعاب
 * القائمة تُبنى من get_public_games(): الألعاب المفعّلة فقط تظهر، مع حالة
 * الإتاحة (إيقاف/منطقة/عمر)، RTP المعلن، والعروض الترويجية المعلنة.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Dice5, Gamepad2, Gem, Gift, Plane, Sparkles, Users } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { usePublicGames } from '@/hooks/usePublicGames';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { formatPercent, gameUnavailableLabel, PublicGame } from '@/lib/gameConfig';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

const GAME_ICONS: Record<string, typeof Gamepad2> = {
  disc: Sparkles,
  'dice-5': Dice5,
  plane: Plane,
  'chevrons-down': Gamepad2,
  gem: Gem,
  gamepad: Gamepad2,
};

function iconFor(game: PublicGame) {
  return GAME_ICONS[game.icon] ?? GAME_ICONS.gamepad;
}

export default function GamesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { profile } = useAuthStore();
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const { reduceMotion } = usePreferencesStore();
  const [claimingBonus, setClaimingBonus] = useState(false);
  const { games, loading, error, reload } = usePublicGames();

  // Entrance animation
  const entrance = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      entrance.value = 1;
      return;
    }
    entrance.value = withDelay(80, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [reduceMotion]);

  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 14 }],
  }));

  const claimDailyBonus = async () => {
    if (claimingBonus) return;
    setClaimingBonus(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('claim_daily_game_points');
      if (rpcError) throw rpcError;
      if (data?.claimed) {
        await loadProfile();
        Alert.alert('تمت الإضافة', `أضفنا ${Number(data.granted).toLocaleString()} Coin إلى رصيدك.`);
      } else {
        Alert.alert('تم استخدام المكافأة اليومية', 'يمكنك استلام مكافأة الدخول مرة أخرى بعد مرور 24 ساعة.');
      }
    } catch (caught: unknown) {
      Alert.alert('تعذرت المكافأة اليومية', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setClaimingBonus(false);
    }
  };

  const openGame = (game: PublicGame) => {
    if (!game.available) {
      Alert.alert(game.display_name, gameUnavailableLabel(game.unavailable_reason));
      return;
    }
    router.push(`/game/${game.game_type}` as never);
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <Reveal index={0}>
          <View style={styles.header}>
            <AppText variant="h1" style={styles.title}>الألعاب</AppText>
            <View style={styles.balanceCard}>
              <View style={styles.balanceHeading}>
                <CurrencyIcon currency="coin" size={28} />
                <AppText variant="label">رصيد Coin</AppText>
              </View>
              <AppText variant="numeric" color={colors.gold} style={styles.balanceValue}>
                {profile?.balance_gold?.toLocaleString() ?? 0}
              </AppText>
            </View>
          </View>
        </Reveal>

        <Reveal index={1}>
          <Button
            label={claimingBonus ? 'جاري الاستلام...' : 'استلام Coin اليومية'}
            onPress={claimDailyBonus}
            disabled={claimingBonus}
            variant="gold"
            size="md"
            fullWidth
            icon={claimingBonus ? null : <Gift size={18} color={colors.inkGold} />}
            style={styles.claimButton}
          />
          <AppText variant="caption" color={colors.textSecondary} style={styles.pointsNotice}>
            مكافأة يومية محدودة بالـCoin. الألعاب تُلعب برصيد Coin، والنتائج تُحسب على الخادم فقط.
          </AppText>
        </Reveal>

        <Reveal index={2}>
          <Card padded style={styles.communityCard} gradient={gradients.stageFade}>
            <View style={styles.communityContent}>
              <View style={styles.communityIcon}><Users size={22} color={colors.primary} /></View>
              <View style={styles.communityCopy}>
                <AppText variant="title">تحديات الأصدقاء</AppText>
                <AppText variant="caption" color={colors.textSecondary}>نرد مجاني لشخصين أو أربعة — بدون عملات</AppText>
              </View>
              <Button
                label="افتح"
                variant="primary"
                size="sm"
                onPress={() => router.push('/(tabs)/friends')}
                accessibilityLabel="افتح تحديات الأصدقاء"
                icon={<ArrowLeft size={18} color={colors.text} />}
                style={styles.communityButton}
              />
            </View>
          </Card>
        </Reveal>

        <Reveal index={3}>
          <SectionHeader
            title="اختر لعبتك"
            caption="جولات سريعة برصيد Coin فقط"
            accentColor={colors.teal}
            action={<AppText variant="micro" color={colors.teal} style={styles.gamesCount}>{games.length} ألعاب</AppText>}
          />
        </Reveal>

        {loading ? (
          <Reveal index={4}>
            <View style={styles.skeletonGrid}>
              {[...Array(4)].map((_, i) => (
                <Card key={i} padded style={styles.gameCardSkeleton}>
                  <Skeleton width={44} height={44} borderRadius={radius.lg} style={styles.skeletonIcon} />
                  <Skeleton width="80%" height={16} borderRadius={radius.xs} style={styles.skeletonLine} />
                  <Skeleton width="60%" height={12} borderRadius={radius.xs} style={styles.skeletonLine} />
                  <View style={styles.skeletonBadges}>
                    <Skeleton width={50} height={16} borderRadius={radius.pill} />
                    <Skeleton width={50} height={16} borderRadius={radius.pill} />
                  </View>
                </Card>
              ))}
            </View>
          </Reveal>
        ) : error ? (
          <Reveal index={4}>
            <Card padded style={styles.errorCard}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Button label="إعادة المحاولة" onPress={() => void reload()} variant="ghost" size="sm" style={styles.retryButton} />
            </Card>
          </Reveal>
        ) : games.length === 0 ? (
          <Reveal index={4}>
            <Card padded style={styles.emptyCard}>
              <EmptyState
                icon={<Gamepad2 size={28} color={colors.textSecondary} />}
                title="لا توجد ألعاب متاحة حالياً"
                caption="قد تكون جميع الألعاب معطلة أو غير متاحة في منطقتك."
              />
            </Card>
          </Reveal>
        ) : (
          <Reveal index={4}>
            <View style={styles.gamesGrid}>
              {games.map((game, index) => (
                <Reveal key={game.game_type} index={index % 4}>
                  <GameCard game={game} onPress={() => openGame(game)} />
                </Reveal>
              ))}
            </View>
          </Reveal>
        )}

        <Reveal index={5}>
          <Card padded style={styles.statsCard} gradient={gradients.stageFade}>
            <AppText variant="h2" color={colors.text}>العب بأمان</AppText>
            <AppText variant="body" color={colors.textSecondary} style={styles.pointsNotice}>
              النتائج تُحدد على الخادم بعشوائية آمنة، وكل جولة تُسجَّل بشكل مستقل. Coin لا تُسحب نقدًا؛ السحب متاح لأرباح Diamond فقط.
            </AppText>
          </Card>
        </Reveal>
      </Animated.View>
    </Screen>
  );
}

// ============================================================
// Game Card Component
// ============================================================
function GameCard({ game, onPress }: { game: PublicGame; onPress: () => void }) {
  const Icon = iconFor(game);
  const accent = game.accent_color || colors.primary;

  return (
    <Card
      padded
      onPress={game.available ? onPress : undefined}
      style={[styles.gameCard, { borderTopColor: accent }, !game.available && styles.gameCardDisabled]}
      accessibilityLabel={`افتح لعبة ${game.display_name}`}
    >
      <View style={styles.gameCardTop}>
        <View style={[styles.gameIconBg, { backgroundColor: `${accent}22` }]}>
          <Icon size={26} color={accent} />
        </View>
        <ArrowLeft size={17} color={colors.textSecondary} />
      </View>
      <View style={styles.gameInfo}>
        <AppText variant="title" color={colors.text} style={styles.gameName}>{game.display_name}</AppText>
        <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.gameDesc}>
          {game.description ?? 'جولة سريعة برصيد Coin.'}
        </AppText>
        <View style={styles.badgeRow}>
          <View style={styles.rtpPill}>
            <AppText variant="micro" color={colors.teal}>RTP {formatPercent(game.declared_rtp)}</AppText>
          </View>
          {game.promo ? (
            <View style={styles.promoPill}>
              <AppText variant="micro" color={colors.gold}>×{game.promo.multiplier} عرض</AppText>
            </View>
          ) : null}
          {game.test_mode_enabled ? (
            <View style={styles.testPill}>
              <AppText variant="micro" color={colors.primary}>محاكاة</AppText>
            </View>
          ) : null}
        </View>
        {!game.available ? (
          <AppText variant="label" color={colors.danger} style={styles.unavailableText}>
            {gameUnavailableLabel(game.unavailable_reason)}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg, paddingBottom: space.xxxl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  title: { flex: 1, textAlign: 'center' },
  balanceCard: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  balanceHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  balanceValue: { textAlign: 'right', marginTop: space.xs },
  claimButton: { marginTop: space.md, marginBottom: space.xs },
  pointsNotice: { textAlign: 'right', lineHeight: 22, marginTop: space.xs },
  communityCard: { marginBottom: space.lg },
  communityContent: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  communityIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  communityCopy: { flex: 1, gap: space.xs },
  communityButton: { minWidth: 40 },
  gamesCount: { textAlign: 'center' },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.lg },
  gameCardSkeleton: { flexGrow: 1, flexBasis: '46%', maxWidth: '49%', minWidth: 150, minHeight: 200 },
  skeletonIcon: { marginBottom: space.md },
  skeletonLine: { marginBottom: space.sm },
  skeletonBadges: { flexDirection: 'row', gap: space.sm },
  errorCard: { alignItems: 'center', marginBottom: space.lg },
  retryButton: { marginTop: space.md },
  emptyCard: { marginTop: space.lg },
  gamesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.lg },
  gameCard: {
    flexGrow: 1,
    flexBasis: '46%',
    maxWidth: '49%',
    minWidth: 150,
    minHeight: 200,
    borderTopWidth: 3,
  },
  gameCardDisabled: { opacity: 0.55 },
  gameCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gameIconBg: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameInfo: { flex: 1, justifyContent: 'flex-end', marginTop: space.md },
  gameName: { textAlign: 'right' },
  gameDesc: { textAlign: 'right', lineHeight: 18, marginTop: space.xs },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  rtpPill: {
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealEdge,
  },
  promoPill: {
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  testPill: {
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  unavailableText: { textAlign: 'right', marginTop: space.sm },
  statsCard: { marginTop: space.lg },
});