/**
 * Wattar App — صفحة الألعاب
 * القائمة تُبنى من get_public_games(): الألعاب المفعّلة فقط تظهر، مع حالة
 * الإتاحة وRTP المعلن والعروض، بنصوص مختصرة تخدم اللاعب فقط.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { usePublicGames } from '@/hooks/usePublicGames';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, motion, gradients } from '@/lib/theme';
import { useGridColumns } from '@/lib/useGridColumns';
import { formatPercent, gameUnavailableLabel, PublicGame } from '@/lib/gameConfig';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Card } from '@/components/ui/Card';
import { NotificationBell } from '@/components/NotificationBell';
import { AmbientBackdrop, AppText, EmptyState, Icon3D, Reveal, Skeleton } from '@/components/ui';
import type { Icon3DName } from '@/components/ui';

const GAME_ICONS: Record<string, Icon3DName> = {
  disc: 'star',
  'dice-5': 'gamepad',
  plane: 'gamepad',
  'chevrons-down': 'gamepad',
  gem: 'gem',
  gamepad: 'gamepad',
  dices: 'gamepad',
  'grid-3x3': 'gamepad',
};

function iconFor(game: PublicGame): Icon3DName {
  return GAME_ICONS[game.icon] ?? 'gamepad';
}

/* PREVIEW-ONLY: ألعاب وهمية للمعاينة — يُحذف قبل أي التزام. */
function previewGamesList(): PublicGame[] | null {
  const scope = globalThis as unknown as { __WATTAR_PREVIEW_GAMES__?: PublicGame[] };
  return scope.__WATTAR_PREVIEW_GAMES__ ?? null;
}

export default function GamesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile } = useAuthStore();
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const { reduceMotion } = usePreferencesStore();
  const [claimingBonus, setClaimingBonus] = useState(false);
  const { games: fetchedGames, loading, error, reload } = usePublicGames();
  const previewList = previewGamesList();
  const games = previewList ?? fetchedGames;
  const showLoading = !previewList && loading;
  const showLoadingError = !previewList ? error : null;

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

  const claimScale = useSharedValue(1);
  const claimStyle = useAnimatedStyle(() => ({ transform: [{ scale: claimScale.value }] }));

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
      <AmbientBackdrop intensity={0.85} />
      <Animated.ScrollView
        style={entranceStyle}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <LinearGradient colors={gradients.bar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.navBar}>
          <View style={styles.headerCopy}>
            <AppText variant="h1" align="right" numberOfLines={1}>الألعاب</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={1}>اختر لعبتك وابدأ الجولة</AppText>
            <View style={styles.headerAccent} />
          </View>
          <View style={styles.topActions}>
            <NotificationBell />
          </View>
        </LinearGradient>

        <Reveal index={0}>
          <Card padded={false} style={styles.walletStrip} borderColor={colors.goldLine} glowColor={colors.goldGlow} gradient={gradients.heroWarm} sheen>
            <View style={styles.walletRow}>
              <View style={styles.walletIcon}><Icon3D name="coins" size={24} /></View>
              <View style={styles.walletCopy}>
                <AppText variant="micro" color={colors.textSecondary}>رصيدك للعب</AppText>
                <AppText
                  variant="h2"
                  color={colors.gold}
                  style={styles.walletValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {Number(profile?.balance_gold ?? 0).toLocaleString()}
                </AppText>
              </View>
              <Pressable
                onPress={claimDailyBonus}
                disabled={claimingBonus}
                onPressIn={() => { claimScale.value = withSpring(0.94, motion.spring); }}
                onPressOut={() => { claimScale.value = withSpring(1, motion.spring); }}
                accessibilityRole="button"
                accessibilityLabel="استلام مكافأة اليوم"
              >
                <Animated.View style={[styles.claimButton, claimingBonus && styles.claimButtonBusy, claimStyle]}>
                  <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <Icon3D name="gift" size={16} />
                  <AppText variant="micro" color={colors.inkGold}>{claimingBonus ? 'جارٍ الاستلام…' : 'استلام المكافأة'}</AppText>
                </Animated.View>
              </Pressable>
            </View>
          </Card>
        </Reveal>

        <Reveal index={1}>
          <Card padded style={styles.communityCard} gradient={gradients.stageFade} borderColor={colors.borderStrong} glowColor={colors.primaryGlow}>
            <View style={styles.communityContent}>
              <View style={styles.communityIcon}><Icon3D name="users" size={22} /></View>
              <View style={styles.communityCopy}>
                <AppText variant="title">تحديات الأصدقاء</AppText>
                <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
                  نرد جماعي مع أصدقائك
                </AppText>
              </View>
              <Pressable
                onPress={() => router.push('/(tabs)/friends')}
                accessibilityRole="button"
                accessibilityLabel="افتح تحديات الأصدقاء"
              >
                <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.communityButton}>
                  <AppText variant="micro" color={colors.text}>افتح</AppText>
                  <ArrowLeft size={14} color={colors.text} />
                </LinearGradient>
              </Pressable>
            </View>
          </Card>
        </Reveal>

        <Reveal index={2}>
          <SectionHeader
            title="اختر لعبتك"
            caption="العب برصيد Coin"
            accentColor={colors.teal}
            padded={false}
            action={<AppText variant="micro" color={colors.teal}>{games.length} ألعاب</AppText>}
          />
        </Reveal>

        {showLoading ? (
          <Reveal index={3}>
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
        ) : showLoadingError ? (
          <Reveal index={3}>
            <Card padded style={styles.errorCard}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Pressable onPress={() => void reload()} accessibilityRole="button" accessibilityLabel="إعادة المحاولة">
                <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.retryButton}>
                  <AppText variant="caption" color={colors.text}>إعادة المحاولة</AppText>
                </LinearGradient>
              </Pressable>
            </Card>
          </Reveal>
        ) : games.length === 0 ? (
          <Reveal index={3}>
            <Card padded style={styles.emptyCard}>
              <EmptyState
                icon={<Icon3D name="gamepad" size={30} />}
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

      </Animated.ScrollView>
    </Screen>
  );
}

function GameCard({ game, onPress }: { game: PublicGame; onPress: () => void }) {
  const icon = iconFor(game);
  const accent = game.accent_color || colors.primary;
  const scale = useSharedValue(1);
  const pressedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={game.available ? onPress : undefined}
      disabled={!game.available}
      onPressIn={() => { if (game.available) scale.value = withSpring(0.96, motion.spring); }}
      onPressOut={() => { scale.value = withSpring(1, motion.spring); }}
      accessibilityLabel={`افتح لعبة ${game.display_name}`}
      accessibilityRole="button"
    >
      <Animated.View style={pressedStyle}>
        <Card
          padded
          glowColor={game.available ? `${accent}66` : undefined}
          style={[styles.gameCard, !game.available && styles.gameCardDisabled]}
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
            <View style={[styles.gameIconTile, { borderColor: `${accent}55`, backgroundColor: `${accent}14` }]}>
              <Icon3D name={icon} size={28} />
            </View>
            <View style={styles.gameTopMeta}>
              {game.promo ? (
                <View style={styles.promoPill}>
                  <AppText variant="micro" color={colors.gold}>×{game.promo.multiplier}</AppText>
                </View>
              ) : null}
              <View style={[styles.gameArrow, { borderColor: `${accent}44`, backgroundColor: `${accent}16` }]}>
                <ArrowLeft size={15} color={accent} />
              </View>
            </View>
          </View>
          <View style={styles.gameInfo}>
            <AppText variant="title" style={styles.gameName} numberOfLines={1}>{game.display_name}</AppText>
            <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.gameDesc}>
              {game.description ?? 'جولة سريعة.'}
            </AppText>
            <View style={styles.badgeRow}>
              <View style={styles.rtpPill}>
                <AppText variant="micro" color={colors.teal}>RTP {formatPercent(game.declared_rtp * 100)}</AppText>
              </View>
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
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: 118 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginBottom: space.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderLight,
    shadowColor: colors.shadowInk,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 3 },
  headerAccent: { width: 34, height: 3, borderRadius: 2, backgroundColor: colors.gold, marginTop: 6, marginRight: 2, shadowColor: colors.gold, shadowOpacity: 0.6, shadowRadius: 6 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  walletStrip: { marginBottom: space.md },
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  walletIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
    shadowColor: colors.gold,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 4,
  },
  walletCopy: { flex: 1, minWidth: 0, gap: 1 },
  walletValue: { textAlign: 'right' },
  claimButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.sm,
    paddingVertical: 8,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.goldEdge,
    shadowColor: colors.gold,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 4,
  },
  claimButtonBusy: { opacity: 0.7 },
  communityCard: { marginBottom: space.lg },
  communityContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  communityIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryGlow,
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 4,
  },
  communityCopy: { flex: 1, minWidth: 0, gap: 2 },
  communityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.lg },
  skeletonCard: { minHeight: 196 },
  skeletonIcon: { marginBottom: space.md },
  skeletonLine: { marginBottom: space.sm },
  skeletonBadges: { flexDirection: 'row', gap: space.sm },
  errorCard: { alignItems: 'center', marginBottom: space.lg },
  retryButton: { marginTop: space.md, paddingHorizontal: space.lg, paddingVertical: 9, borderRadius: 18, overflow: 'hidden' },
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
  gameTopMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gameIconTile: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
});
