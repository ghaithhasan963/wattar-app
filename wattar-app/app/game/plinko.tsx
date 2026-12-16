/**
 * Wattar App — بلانغو (M9.4)
 * 12 صفاً ← 13 خانة، والمسار والخانة النهائية يأتيان من الخادم (توزيع ثنائي
 * دقيق C(12,k)/2^12). جدول المضاعفات لكل مستوى مخاطرة من إعدادات الخادم،
 * والرسوم تتبع المسار الذي أعاده الخادم فقط.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, StyleSheet, Alert, Animated, Easing, Pressable, ScrollView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { callFunction } from '@/lib/supabase';
import { repeatAnimation, type RepeatHandle } from '@/lib/repeatingAnimation';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { AppText, Button, Card, Reveal } from '@/components/ui';
import {
  GameStage, GameResultBanner, GameActionButton,
} from '@/components/GameStage';
import { GameHeader } from '@/components/GameHeader';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { usePublicGames } from '@/hooks/usePublicGames';
import { formatPercent, newIdempotencyKey, toPlinkoTable } from '@/lib/gameConfig';
import { plinkoLayout, plinkoPathPoints } from '@/lib/gameVisuals';

type RiskLevel = 'low' | 'medium' | 'high';

interface PlinkoResponse {
  final_slot: number;
  path: Array<'L' | 'R'>;
  path_length: number;
  multiplier: number;
  payout: number;
  is_win: boolean;
  test_mode: boolean;
  promo_reward: boolean;
}

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'منخفض',
  medium: 'متوسط',
  high: 'عالي',
};

const SLOT_COLORS = {
  high: colors.danger,
  mid: colors.gold,
  low: colors.roomTeal,
  zero: colors.textMuted,
};

function getColor(mult: number): string {
  if (mult >= 5) return SLOT_COLORS.high;
  if (mult >= 1) return SLOT_COLORS.mid;
  if (mult > 0) return SLOT_COLORS.zero;
  return SLOT_COLORS.low;
}

function formatSlot(mult: number): string {
  if (!Number.isFinite(mult)) return '—';
  if (mult >= 10) return String(Math.round(mult));
  if (mult >= 1) return String(Math.round(mult * 10) / 10);
  return String(Math.round(mult * 100) / 100);
}

export default function PlinkoGame() {
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find } = usePublicGames();
  const game = find('plinko');
  const [betAmount, setBetAmount] = useState('100');
  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [dropping, setDropping] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [result, setResult] = useState<{ slot: number; mult: number; payout: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [boardWidth, setBoardWidth] = useState(0);
  const ballX = useRef(new Animated.Value(0)).current;
  const ballY = useRef(new Animated.Value(0)).current;
  const ballGlow = useRef(new Animated.Value(1)).current;
  /* كرة الانتظار: تظهر وتقفز فوق اللوح فور النقر بينما مسار السيرفر في الطريق */
  const [pending, setPending] = useState(false);
  const ballBob = useRef(new Animated.Value(0)).current;
  const pendingLoopRef = useRef<RepeatHandle | null>(null);
  const ballBobY = ballBob.interpolate({ inputRange: [0, 1], outputRange: [0, -9] });

  /* نبض متواصل للكرة أثناء السقوط — أنيميشن وظيفي بلا 3D */
  useEffect(() => {
    if (!dropping || reduceMotion) { ballGlow.setValue(1); return undefined; }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ballGlow, { toValue: 1.4, duration: 160, useNativeDriver: true }),
      Animated.timing(ballGlow, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [dropping, reduceMotion, ballGlow]);
  const validBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);

  const table = useMemo(
    () => toPlinkoTable(game?.settings ?? {}, risk),
    [game, risk],
  );
  const multipliers = table.multipliers;
  const rows = table.rows;
  const slotCount = multipliers.length;
  const width = Math.max(boardWidth, 200);
  const rowPitch = 22;
  const boardHeight = rows * rowPitch + 14;
  const layout = useMemo(() => plinkoLayout(rows, slotCount), [rows, slotCount]);

  const play = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    if (bet === null || loading || dropping) return;
    if (game && !game.available) {
      Alert.alert('اللعبة غير متاحة', 'هذه اللعبة غير متاحة لحسابك حالياً.');
      return;
    }
    if (game && (bet < game.min_bet || bet > game.max_bet)) {
      Alert.alert('الرهان خارج الحدود', `الحد المسموح من ${game.min_bet} إلى ${game.max_bet} Coin.`);
      return;
    }
    setLoading(true);
    setResult(null);
    ballX.setValue(0);
    ballY.setValue(0);

    /* feedback فوري: الكرة تقفز فوق نقطة الإسقاط حتى يصل مسار السيرفر */
    if (!reduceMotion) {
      setPending(true);
      const bob = repeatAnimation(() => Animated.sequence([
        Animated.timing(ballBob, { toValue: 1, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ballBob, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]));
      pendingLoopRef.current = bob;
    }

    try {
      const response = await callFunction<PlinkoResponse>('game-plinko', {
        bet_amount: bet,
        risk_level: risk,
        test_mode: testMode,
      }, newIdempotencyKey('game-plinko'));

      const path = response.path;
      if (
        !Number.isInteger(response.final_slot)
        || response.final_slot < 0
        || response.final_slot >= multipliers.length
        || !Array.isArray(path)
        || path.length !== rows
        || path.some((step) => step !== 'L' && step !== 'R')
        || !Number.isFinite(response.multiplier)
        || response.multiplier < 0
        || !Number.isFinite(response.payout)
        || response.payout < 0
        || typeof response.is_win !== 'boolean'
      ) {
        throw new Error('لم تصل نتيجة بلانغو بشكل صحيح.');
      }

      pendingLoopRef.current?.stop();
      pendingLoopRef.current = null;
      ballBob.setValue(0);
      setPending(false);

      setLoading(false);
      setDropping(true);

      const stepDuration = reduceMotion ? 45 : 135;
      const points = plinkoPathPoints(rows, path);
      const steps = points.slice(1).map((point) => Animated.parallel([
        Animated.timing(ballX, {
          toValue: (point.x - 0.5) * width,
          duration: stepDuration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ballY, {
          toValue: Math.min(point.y, rows) * rowPitch,
          duration: stepDuration,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]));

      await new Promise<void>((resolve) => {
        Animated.sequence(steps).start(() => resolve());
      });
      setDropping(false);
      setResult({
        slot: response.final_slot,
        mult: response.multiplier,
        payout: response.payout,
      });
      setHistoryKey((key) => key + 1);
      void loadProfile().catch((error: unknown) => {
        console.warn('[Wattar] Failed to refresh Coin balance after Plinko:', error);
      });
    } catch (err: unknown) {
      ballX.setValue(0);
      ballY.setValue(0);
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذر إكمال الجولة.');
    } finally {
      pendingLoopRef.current?.stop();
      pendingLoopRef.current = null;
      ballBob.setValue(0);
      setPending(false);
      setDropping(false);
      setLoading(false);
    }
  };

  return (
    <Screen>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <StatusBar style="light" />

        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'بلانغو'}
            subtitle={game?.description ?? 'اختر مستوى المخاطرة وأسقط الكرة.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge={`${slotCount} خانة`}
          />
        </Reveal>

        <Reveal index={1}>
          <GameTestModeRow
            enabled={game?.test_mode_enabled === true}
            value={testMode}
            onChange={setTestMode}
          />
        </Reveal>

        <Reveal index={2}>
          <GameStage
            title="مسار الكرة"
            caption="اختر مستوى المخاطرة وشاهد أين تستقر."
            badge={`${rows} صف`}
            accent={colors.gold}
          >
            <View style={styles.boardContainer}>
              <View
                style={[styles.pegsBoard, { height: boardHeight }]}
                onLayout={(event) => setBoardWidth(event.nativeEvent.layout.width)}
              >
                {layout.pegs.map((peg, index) => (
                  <View
                    key={`peg-${index}`}
                    style={[
                      styles.peg,
                      {
                        left: peg.x * width - 2.5,
                        top: (peg.row + 0.5) * rowPitch - 2.5,
                        opacity: 0.65 + (peg.row / Math.max(1, rows)) * 0.35,
                      },
                    ]}
                  />
                ))}

                {(dropping || pending) && (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.ball,
                      {
                        left: width / 2 - 7,
                        opacity: ballGlow,
                        transform: [{ translateX: ballX }, { translateY: ballY }, { translateY: ballBobY }],
                      },
                    ]}
                  />
                )}
              </View>

              <View style={styles.slotsRow}>
                {multipliers.map((mult, index) => {
                  const color = getColor(mult);
                  const isHit = result?.slot === index;
                  return (
                    <View
                      key={`${index}-${mult}`}
                      style={[
                        styles.slot,
                        {
                          backgroundColor: isHit ? colors.primarySoft : colors.surfaceGlass,
                          borderColor: color,
                          borderWidth: isHit ? 2 : 1,
                          shadowColor: isHit ? color : 'transparent',
                          shadowOpacity: isHit ? 0.8 : 0,
                        },
                      ]}
                    >
                      <AppText
                        variant="micro"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.slotText, { color }]}
                      >
                        {formatSlot(mult)}
                      </AppText>
                    </View>
                  );
                })}
              </View>
            </View>

            {result ? (
              <GameResultBanner
                won={result.payout > 0}
                title={result.payout > 0 ? `ربحت ${result.payout.toLocaleString()} Coin` : 'لم تربح هذه الجولة'}
                detail={`المضاعف ×${formatSlot(result.mult)} · الخانة ${result.slot + 1}`}
              />
            ) : null}
          </GameStage>
        </Reveal>

        <Reveal index={3}>
          <Card padded radiusSize="lg" style={styles.sectionCard}>
            <AppText variant="label" color={colors.text}>مستوى المخاطرة</AppText>
            <View style={styles.riskGrid}>
              {(['low', 'medium', 'high'] as const).map((level) => {
                const active = risk === level;
                const tone = level === 'low' ? colors.teal : level === 'medium' ? colors.gold : colors.danger;
                return (
                  <Pressable
                    key={level}
                    onPress={() => setRisk(level)}
                    disabled={dropping || loading}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [styles.riskChip,
                      { borderColor: active ? tone : colors.borderStrong,
                        backgroundColor: active ? `${tone}22` : colors.surfaceGlass },
                      pressed && { opacity: 0.75 }]}>
                    <View style={[styles.riskDot, { backgroundColor: tone }]} />
                    <AppText variant="caption" color={active ? tone : colors.text}>{RISK_LABELS[level]}</AppText>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.riskMetaRow}>
              <View style={styles.riskMetaChip}>
                <AppText variant="micro" color={colors.textSecondary}>
                  RTP <AppText variant="micro" color={colors.teal}>{formatPercent(game?.declared_rtp != null ? game.declared_rtp * 100 : 0)}</AppText>
                </AppText>
              </View>
              <View style={styles.riskMetaChip}>
                <AppText variant="micro" color={colors.textSecondary}>
                  {slotCount} <AppText variant="micro" color={colors.text}>خانة</AppText> · {rows} <AppText variant="micro" color={colors.text}>صف</AppText>
                </AppText>
              </View>
            </View>

            <GameBetControl
              value={betAmount}
              balance={profile?.balance_gold ?? 0}
              disabled={dropping || loading}
              onChange={setBetAmount}
            />
            {game ? (
              <AppText variant="micro" color={colors.textSecondary} align="right">
                الحد: {game.min_bet.toLocaleString()} – {game.max_bet.toLocaleString()} Coin
              </AppText>
            ) : null}

            <GameActionButton
              label={dropping ? 'تسقط...' : loading ? 'جاري...' : 'أسقط الكرة'}
              variant="gold"
              onPress={play}
              disabled={dropping || loading || validBet === null}
            />
          </Card>
        </Reveal>

        <Reveal index={4}>
          <GameOddsCard game={game} />
        </Reveal>
        <Reveal index={5}>
          <GameHistoryCard gameType="plinko" refreshKey={historyKey} />
        </Reveal>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  boardContainer: {
    width: '100%',
    alignItems: 'center',
    padding: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    overflow: 'hidden',
  },
  pegsBoard: {
    position: 'relative',
    width: '100%',
  },
  peg: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.primaryLight,
    shadowColor: colors.primaryGlow,
    shadowOpacity: 0.6,
    shadowRadius: space.sm / 2,
    elevation: 3,
  },
  ball: {
    position: 'absolute',
    top: space.xs / 2,
    width: 14,
    height: 14,
    borderRadius: radius.sm / 2,
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.backgroundDeep,
    shadowColor: colors.goldGlow,
    shadowOpacity: 0.9,
    shadowRadius: space.md,
    elevation: 7,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: space.xs / 2,
    marginTop: space.sm,
    width: '100%',
  },
  slot: {
    flex: 1,
    minWidth: 0,
    paddingVertical: space.xs / 2,
    borderRadius: radius.xs / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowRadius: space.sm,
    elevation: 2,
  },
  slotText: { fontSize: 9, textAlign: 'center' },
  sectionCard: { gap: space.md },
  riskGrid: { flexDirection: 'row', gap: space.sm },
  riskChip: {
    flex: 1, minHeight: 58, gap: 4, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.md, borderWidth: 1,
  },
  riskDot: { width: 8, height: 8, borderRadius: 4 },
  riskMetaRow: { flexDirection: 'row', gap: space.sm },
  riskMetaChip: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8,
    borderRadius: radius.sm, backgroundColor: 'rgba(0,0,0,0.24)',
    borderWidth: 1, borderColor: colors.borderSoft,
  },
});
