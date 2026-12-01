/**
 * Wattar App — صفحة الألعاب
 * القائمة تُبنى من get_public_games(): الألعاب المفعّلة فقط تظهر، مع حالة
 * الإتاحة وRTP المعلن والعروض، بنصوص مختصرة تخدم اللاعب فقط.
 */
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Dice5, Dices, Gamepad2, Gem, Gift, Grid3x3, Plane, Sparkles, Users } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { usePublicGames } from '@/hooks/usePublicGames';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, motion, gradients } from '@/lib/theme';
import { useGridColumns } from '@/lib/useGridColumns';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { formatPercent, gameUnavailableLabel, PublicGame } from '@/lib/gameConfig';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, GlowBadge, IconTile, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

const GAME_ICONS: Record<string, typeof Gamepad2> = {
  disc: Sparkles,
  'dice-5': Dice5,
  plane: Plane,
  'chevrons-down': Gamepad2,
  gem: Gem,
  gamepad: Gamepad2,
  dices: Dices,
  'grid-3x3': Grid3x3,
};

function iconFor(game: PublicGame) {
  return GAME_ICONS[game.icon] ?? GAME_ICONS.gamepad;
}

export default function GamesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile } = useAuthStore();
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const { reduceMotion } = usePreferencesStore();
  const [claimingBonus, setClaimingBonus] = useState(false);
  const { games, loading, error, reload } = usePublicGames();

  const gap = space.md;
  const columns = useGridColumns({ minColumnWidth: 140, gap, maxColumns: 2 });
  const cardWidth = (width - space.lg * 2 - gap * (columns - 1)) / columns;

  const entrance = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      entrance.value = 1;
      return;
    }
    entrance.value = withDelay(80, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance, reduceMotion]);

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
        Alert.alert('مكافأة اليوم', 'استلمت مكافأة اليوم بالفعل. عد غدًا لمكافأة جديدة.');
      }
    } catch (caught: unknown) {
      Alert.alert('تعذرت المكافأة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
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
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <Reveal index={0}>
            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <GlowBadge label="جولات فورية" color={colors.teal} />
                <AppText variant="h1" style={styles.headerTitle}>الألعاب</AppText>
                <AppText variant="caption" color={colors.textSecondary}>اختر لعبتك وابدأ الجولة</AppText>
              </View>
              <Card
                padded={false}
                radiusSize="md"
                gradient={gradients.gold}
                sheen
                style={styles.balanceCard}
              >
                <View style={styles.balanceInner}>
                  <CurrencyIcon currency="coin" size={20} />
                  <AppText variant="micro" color={colors.inkGold}>رصيدك</AppText>
                  <AppText
                    variant="numeric"
                    color={colors.inkGold}
                    style={styles.balanceValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {Number(profile?.balance_gold ?? 0).toLocaleString()}
                  </AppText>
                </View>
              </Card>
            </View>
          </Reveal>

          <Reveal index={1}>
            <Button
              label={claimingBonus ? 'جاري الاستلام...' : 'استلام مكافأة اليوم'}
              onPress={claimDailyBonus}
              disabled={claimingBonus}
              variant="gold"
              size="md"
              fullWidth
              icon={claimingBonus ? null : <Gift size={18} color={colors.inkGold} />}
              style={styles.claimButton}
            />
          </Reveal>

          <Reveal index={2}>
            <Card padded style={styles.communityCard} gradient={gradients.stageFade}>
              <View style={styles.communityContent}>
                <IconTile color={colors.primary} size={42} radiusSize="md">
                  <Users size={21} color={colors.primary} />
                </IconTile>
                <View style={styles.communityCopy}>
                  <AppText variant="title">تحديات الأصدقاء</AppText>
                  <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
                    نرد جماعي مع أصدقائك
                  </AppText>
                </View>
                <Button
                  label="افتح"
                  variant="primary"
                  size="sm"
                  onPress={() => router.push('/(tabs)/friends')}
                  accessibilityLabel="افتح تحديات الأصدقاء"
                  icon={<ArrowLeft size={17} color={colors.text} />}
                  style={styles.communityButton}
                />
              </View>
            </Card>
          </Reveal>

          <Reveal index={3}>
            <SectionHeader
              title="اختر لعبتك"
              caption="العب برصيد Coin"
              accentColor={colors.teal}
              padded={false}
              action={<AppText variant="micro" color={colors.teal}>{games.length} ألعاب</AppText>}
            />
          </Reveal>

          {loading ? (
            <Reveal index={4}>
              <View style={styles.grid}>
                {[...Array(4)].map((_, i) => (
                  <Card key={i} padded style={[styles.skeletonCard, { width: cardWidth }]}>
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
                  caption="ستظهر الألعاب هنا عند تفعيلها."
                />
              </Card>
            </Reveal>
          ) : (
            <View style={styles.grid}>
              {games.map((game, index) => (
                <Reveal key={game.game_type} index={Math.min(index, 5)} style={{ width: cardWidth }}>
                  <GameCard game={game} onPress={() => openGame(game)} />
                </Reveal>
              ))}
            </View>
          )}

        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

function GameCard({ game, onPress }: { game: PublicGame; onPress: () => void }) {
  const Icon = iconFor(game);
  const accent = game.accent_color || colors.primary;

  return (
    <Card
      padded
      onPress={game.available ? onPress : undefined}
      glowColor={game.available ? `${accent}66` : undefined}
      style={[styles.gameCard, !game.available && styles.gameCardDisabled]}
      accessibilityLabel={`افتح لعبة ${game.display_name}`}
    >
      <View style={[styles.gameAccent, { backgroundColor: accent }]} pointerEvents="none" />
      <LinearGradient
        colors={[`${accent}26`, 'rgba(0,0,0,0)']}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.1, y: 0.8 }}
        style={styles.gameCornerGlow}
        pointerEvents="none"
      />
      <View style={styles.gameCardTop}>
        <IconTile color={accent} size={46} radiusSize="md">
          <Icon size={24} color={accent} />
        </IconTile>
        <View style={[styles.gameArrow, { borderColor: `${accent}44`, backgroundColor: `${accent}16` }]}>
          <ArrowLeft size={15} color={accent} />
        </View>
      </View>
      <View style={styles.gameInfo}>
        <AppText variant="title" style={styles.gameName} numberOfLines={1}>{game.display_name}</AppText>
        <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.gameDesc}>
          {game.description ?? 'جولة سريعة.'}
        </AppText>
        <View style={styles.badgeRow}>
          <View style={styles.rtpPill}>
            <AppText variant="micro" color={colors.teal}>RTP {formatPercent(game.declared_rtp)}</AppText>
          </View>
          {game.promo ? (
            <View style={styles.promoPill}>
              <AppText variant="micro" color={colors.gold}>×{game.promo.multiplier}</AppText>
            </View>
          ) : null}
          {game.test_mode_enabled ? (
            <View style={styles.testPill}>
              <AppText variant="micro" color={colors.primary}>تجربة</AppText>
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
  container: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: 118 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  headerCopy: { flex: 1, minWidth: 0, gap: 3 },
  headerTitle: { marginTop: 4 },
  balanceCard: { width: 124 },
  balanceInner: { paddingHorizontal: 12, paddingVertical: 10, gap: 1 },
  balanceValue: { textAlign: 'right', marginTop: 1 },
  claimButton: { marginBottom: space.sm },
  communityCard: { marginBottom: space.lg },
  communityContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  communityCopy: { flex: 1, minWidth: 0, gap: 2 },
  communityButton: { minWidth: 64 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.lg },
  skeletonCard: { minHeight: 196 },
  skeletonIcon: { marginBottom: space.md },
  skeletonLine: { marginBottom: space.sm },
  skeletonBadges: { flexDirection: 'row', gap: space.sm },
  errorCard: { alignItems: 'center', marginBottom: space.lg },
  retryButton: { marginTop: space.md },
  emptyCard: { marginBottom: space.lg },
  gameCard: { minHeight: 196, overflow: 'hidden' },
  gameCardDisabled: { opacity: 0.55 },
  gameAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    opacity: 0.9,
  },
  gameCornerGlow: {
    position: 'absolute',
    top: -30,
    right: -20,
    width: 130,
    height: 130,
    borderRadius: 65,
  },
  gameCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gameArrow: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameInfo: { flex: 1, justifyContent: 'flex-end', marginTop: space.md },
  gameName: { textAlign: 'right' },
  gameDesc: { textAlign: 'right', lineHeight: 18, marginTop: 2, minHeight: 36 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  rtpPill: {
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealLine,
  },
  promoPill: {
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  testPill: {
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  unavailableText: { textAlign: 'right', marginTop: space.sm },
  safeCard: { marginTop: 0 },
  safeCopy: { lineHeight: 20, marginTop: space.xs },
});
