/**
 * Wattar App — بلانغو (M9.4)
 * 12 صفاً ← 13 خانة، والمسار والخانة النهائية يأتيان من الخادم (توزيع ثنائي
 * دقيق C(12,k)/2^12). جدول المضاعفات لكل مستوى مخاطرة من إعدادات الخادم،
 * والرسوم تتبع المسار الذي أعاده الخادم فقط.
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  View, StyleSheet, Alert, Animated, Easing, ScrollView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { AppText, Button, Card, Reveal, ResponsiveGrid } from '@/components/ui';
import {
  GameStage, GameResultBanner, GameActionButton,
} from '@/components/GameStage';
import { GameHeader } from '@/components/GameHeader';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { usePublicGames } from '@/hooks/usePublicGames';
import { formatPercent, newIdempotencyKey, toPlinkoTable } from '@/lib/gameConfig';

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
  const validBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);

  const table = useMemo(
    () => toPlinkoTable(game?.settings ?? {}, risk),
    [game, risk],
  );
  const multipliers = table.multipliers;
  const rows = table.rows;
  const slotCount = multipliers.length;
  const width = Math.max(boardWidth, 200);
  const slotWidth = width / Math.max(1, slotCount);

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

      setLoading(false);
      setDropping(true);

      const stepX = slotWidth / 2;
      const stepDuration = reduceMotion ? 45 : 135;
      let offset = 0;
      const horizontalSteps = path.map((step) => {
        offset += step === 'R' ? stepX : -stepX;
        return Animated.timing(ballX, {
          toValue: offset,
          duration: stepDuration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        });
      });

      await new Promise<void>((resolve) => {
        Animated.parallel([
          Animated.sequence(horizontalSteps),
          Animated.timing(ballY, {
            toValue: 1,
            duration: stepDuration * path.length,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(() => resolve());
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
      setDropping(false);
      setLoading(false);
    }
  };

  const ballTranslateY = ballY.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(120, rows * 19)],
  });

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
                style={styles.pegsBoard}
                onLayout={(event) => setBoardWidth(event.nativeEvent.layout.width)}
              >
                {Array.from({ length: rows }).map((_, row) => {
                  const gap = width / (row + 3);
                  return (
                    <View
                      key={row}
                      style={[
                        styles.pegRow,
                        { top: 10 + row * 19, gap: Math.max(5, Math.min(22, gap)) },
                      ]}
                    >
                      {Array.from({ length: row + 2 }).map((__, index) => (
                        <View key={index} style={styles.peg} />
                      ))}
                    </View>
                  );
                })}

                {dropping && (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.ball,
                      {
                        left: width / 2 - 7,
                        transform: [{ translateX: ballX }, { translateY: ballTranslateY }],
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
            <AppText variant="title" color={colors.text}>مستوى المخاطرة</AppText>

            <ResponsiveGrid minColumnWidth={76} maxColumns={3} horizontalPadding={space.lg * 4}>
              {(['low', 'medium', 'high'] as const).map((level) => (
                <Button
                  key={level}
                  label={RISK_LABELS[level]}
                  size="sm"
                  fullWidth
                  variant={risk === level ? 'gold' : 'ghost'}
                  onPress={() => setRisk(level)}
                  disabled={dropping || loading}
                />
              ))}
            </ResponsiveGrid>

            <AppText variant="caption" color={colors.textSecondary} align="right">
              RTP المعلن {formatPercent(game?.declared_rtp ?? 0)} · {slotCount} خانة.
            </AppText>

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
    height: 246,
    alignItems: 'center',
  },
  pegRow: {
    position: 'absolute',
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'center',
  },
  peg: {
    width: 5,
    height: 5,
    borderRadius: radius.xs / 2,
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
  },
  slotText: { fontSize: 9, textAlign: 'center' },
  sectionCard: { gap: space.md },
});
