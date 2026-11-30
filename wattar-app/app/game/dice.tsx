/**
 * Wattar App — نرد (M9.4)
 * حد التوقع واتجاهه من المستخدم، والنتيجة والمضاعف من الخادم.
 * المضاعف المعروض = (1 ÷ احتمال الفوز) × RTP المعلن.
 */
import React, { useRef, useState } from 'react';
import {
  View, Pressable, StyleSheet, Alert, ScrollView, Animated, Easing,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Dice5, Minus, Plus, TrendingUp, TrendingDown } from 'lucide-react-native';
import { callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, gradients, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { AppText, Button, Card, Reveal, ResponsiveGrid } from '@/components/ui';
import {
  GameStage, GameResultBanner, GameMetric, GameActionButton,
} from '@/components/GameStage';
import { GameHeader } from '@/components/GameHeader';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { usePublicGames } from '@/hooks/usePublicGames';
import { diceQuote, formatPercent, newIdempotencyKey } from '@/lib/gameConfig';

interface DiceResponse {
  roll: number;
  is_win: boolean;
  payout: number;
  multiplier: number;
  test_mode: boolean;
  promo_reward: boolean;
}

export default function DiceGame() {
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find } = usePublicGames();
  const game = find('dice');
  const rtp = game?.declared_rtp ?? 30;
  const [betAmount, setBetAmount] = useState('100');
  const [target, setTarget] = useState('50');
  const [direction, setDirection] = useState<'over' | 'under'>('over');
  const [rolling, setRolling] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [result, setResult] = useState<{ roll: number; won: boolean; payout: number; mult: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const dieRotation = useRef(new Animated.Value(0)).current;
  const dieBounce = useRef(new Animated.Value(0)).current;
  const resultScale = useRef(new Animated.Value(0)).current;
  const validBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);

  const quote = diceQuote(Number(target), direction, rtp);

  const changeTarget = (amount: number) => {
    const nextTarget = Math.min(98, Math.max(2, Number(target) + amount));
    setTarget(String(nextTarget));
  };

  const play = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    const targetValue = Number(target);
    if (
      bet === null
      || !Number.isInteger(targetValue)
      || targetValue < 2
      || targetValue > 98
      || loading
    ) return;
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
    resultScale.setValue(0);

    const rollAnimation = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(dieRotation, { toValue: 1, duration: 380, easing: Easing.linear, useNativeDriver: true }),
          Animated.timing(dieRotation, { toValue: 0, duration: 380, easing: Easing.linear, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(dieBounce, { toValue: 1, duration: 190, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(dieBounce, { toValue: 0, duration: 190, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ]),
    );

    try {
      setRolling(true);
      if (!reduceMotion) rollAnimation.start();
      const response = await callFunction<DiceResponse>('game-dice', {
        bet_amount: bet,
        target: targetValue,
        direction,
        test_mode: testMode,
      }, newIdempotencyKey('game-dice'));

      if (
        !Number.isInteger(response.roll)
        || response.roll < 1
        || response.roll > 100
        || typeof response.is_win !== 'boolean'
        || !Number.isFinite(response.payout)
        || response.payout < 0
        || !Number.isFinite(response.multiplier)
        || response.multiplier < 0
      ) {
        throw new Error('لم تصل نتيجة النرد بشكل صحيح.');
      }

      rollAnimation.stop();
      if (!reduceMotion) {
        await new Promise<void>((resolve) => {
          Animated.sequence([
            Animated.timing(dieBounce, { toValue: 0.8, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.spring(dieBounce, { toValue: 0, speed: 20, bounciness: 10, useNativeDriver: true }),
          ]).start(() => resolve());
        });
      }
      setResult({
        roll: response.roll,
        won: response.is_win,
        payout: response.payout,
        mult: response.multiplier,
      });
      setHistoryKey((key) => key + 1);
      Animated.spring(resultScale, { toValue: 1, speed: 16, bounciness: 9, useNativeDriver: true }).start();
      void loadProfile().catch((error: unknown) => {
        console.warn('[Wattar] Failed to refresh Coin balance after dice:', error);
      });
    } catch (err: unknown) {
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذر إكمال الجولة.');
    } finally {
      rollAnimation.stop();
      dieRotation.stopAnimation();
      dieBounce.stopAnimation();
      dieRotation.setValue(0);
      dieBounce.setValue(0);
      setRolling(false);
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
            title={game?.display_name ?? 'نرد'}
            subtitle={game?.description ?? 'توقع أعلى أو أدنى من حدّك، ثم شاهد النتيجة.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.teal}
            badge="1–100"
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
            title="جولة النرد"
            caption="الرقم يظهر بعد الرمي."
            badge="نرد"
            accent={colors.teal}
          >
            <View style={styles.diceArea}>
              {rolling ? (
                <Animated.View style={{
                  transform: [
                    { translateY: dieBounce.interpolate({ inputRange: [0, 1], outputRange: [0, -38] }) },
                    { scale: dieBounce.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) },
                    { rotate: dieRotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
                  ],
                }}>
                  <View style={[styles.dieFace, { borderColor: colors.borderStrong }]}>
                    <LinearGradient colors={gradients.primarySoft} style={StyleSheet.absoluteFill} pointerEvents="none" />
                    <Dice5 size={64} color={colors.teal} />
                  </View>
                </Animated.View>
              ) : result ? (
                <Animated.View style={{ transform: [{ scale: resultScale }] }}>
                  <View style={[
                    styles.dieFace,
                    {
                      borderColor: result.won ? colors.tealLine : colors.dangerLine,
                      backgroundColor: result.won ? colors.tealSoft : colors.dangerSoft,
                    },
                  ]}>
                    <LinearGradient
                      colors={result.won ? gradients.teal : gradients.danger}
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                    />
                    <AppText variant="display" align="center" color={colors.text}>{result.roll}</AppText>
                  </View>
                </Animated.View>
              ) : (
                <View style={styles.dieFace}>
                  <LinearGradient colors={gradients.card} style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <Dice5 size={64} color={colors.textMuted} />
                </View>
              )}
            </View>

            <View style={styles.metricsRow}>
              <GameMetric label="احتمال الفوز" value={formatPercent(quote.pWin * 100)} accent={colors.teal} />
              <GameMetric label="المضاعف" value={`×${quote.multiplier.toFixed(2)}`} accent={colors.gold} />
              <GameMetric label="RTP" value={formatPercent(rtp)} accent={colors.text} />
            </View>

            {result ? (
              <GameResultBanner
                won={result.won}
                title={result.won ? `ربحت ${result.payout.toLocaleString()} Coin` : 'لم تربح هذه الجولة'}
                detail={`الرقم ${result.roll}${result.won ? ` · مضاعف ×${result.mult}` : ''}`}
              />
            ) : null}
          </GameStage>
        </Reveal>

        <Reveal index={3}>
          <Card padded radiusSize="lg" style={styles.sectionCard}>
            <View style={styles.sectionHeading}>
              <AppText variant="title" color={colors.text}>حدّ التوقع</AppText>
              <AppText variant="micro" color={colors.textSecondary}>من 2 إلى 98</AppText>
            </View>

            <View style={styles.stepperRow}>
              <Pressable
                style={[styles.stepButton, { opacity: Number(target) <= 2 || loading ? 0.4 : 1 }]}
                onPress={() => changeTarget(-1)}
                disabled={Number(target) <= 2 || loading}
                accessibilityRole="button"
                accessibilityLabel="خفض حد التوقع"
              >
                <Minus size={18} color={colors.text} />
              </Pressable>
              <View style={styles.targetValue}>
                <AppText variant="h1" align="center" color={colors.gold}>{Number(target)}</AppText>
                <AppText variant="micro" align="center" color={colors.textSecondary}>من 100</AppText>
              </View>
              <Pressable
                style={[styles.stepButton, { opacity: Number(target) >= 98 || loading ? 0.4 : 1 }]}
                onPress={() => changeTarget(1)}
                disabled={Number(target) >= 98 || loading}
                accessibilityRole="button"
                accessibilityLabel="رفع حد التوقع"
              >
                <Plus size={18} color={colors.text} />
              </Pressable>
            </View>

            <AppText variant="caption" color={colors.textSecondary} align="center">
              {direction === 'under'
                ? `تربح إذا كانت النتيجة من 1 إلى ${Number(target) - 1}`
                : `تربح إذا كانت النتيجة من ${Number(target) + 1} إلى 100`}
            </AppText>

            <ResponsiveGrid minColumnWidth={76} maxColumns={3} horizontalPadding={space.lg * 4}>
              {[25, 50, 75].map((preset) => (
                <Button
                  key={preset}
                  label={String(preset)}
                  size="sm"
                  fullWidth
                  variant={Number(target) === preset ? 'teal' : 'ghost'}
                  onPress={() => setTarget(String(preset))}
                  disabled={loading}
                />
              ))}
            </ResponsiveGrid>
          </Card>
        </Reveal>

        <Reveal index={4}>
          <Card padded radiusSize="lg" style={styles.sectionCard}>
            <ResponsiveGrid minColumnWidth={76} maxColumns={2} horizontalPadding={space.lg * 4}>
              <Button
                label={`تحت ${Number(target) - 1}`}
                size="sm"
                fullWidth
                variant={direction === 'under' ? 'teal' : 'ghost'}
                onPress={() => setDirection('under')}
                icon={<TrendingDown size={16} color={direction === 'under' ? colors.inkTeal : colors.textSecondary} />}
              />
              <Button
                label={`فوق ${Number(target)}`}
                size="sm"
                fullWidth
                variant={direction === 'over' ? 'teal' : 'ghost'}
                onPress={() => setDirection('over')}
                icon={<TrendingUp size={16} color={direction === 'over' ? colors.inkTeal : colors.textSecondary} />}
              />
            </ResponsiveGrid>

            <GameBetControl
              value={betAmount}
              balance={profile?.balance_gold ?? 0}
              disabled={loading || rolling}
              onChange={setBetAmount}
            />
            {game ? (
              <AppText variant="micro" color={colors.textSecondary} align="right">
                الحد: {game.min_bet.toLocaleString()} – {game.max_bet.toLocaleString()} Coin
              </AppText>
            ) : null}

            <GameActionButton
              label={rolling ? 'يدور...' : loading ? 'جاري...' : 'ارمِ النرد'}
              variant="teal"
              onPress={play}
              disabled={rolling || loading || validBet === null}
            />
          </Card>
        </Reveal>

        <Reveal index={5}>
          <GameOddsCard game={game} />
        </Reveal>
        <Reveal index={6}>
          <GameHistoryCard gameType="dice" refreshKey={historyKey} />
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
  diceArea: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: space.lg * 8,
  },
  dieFace: {
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  metricsRow: { flexDirection: 'row', gap: space.sm },
  sectionCard: { gap: space.md },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  targetValue: { flex: 1, minWidth: 0, alignItems: 'center', gap: space.xs },
});
