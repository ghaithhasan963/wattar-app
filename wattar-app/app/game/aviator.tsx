/**
 * Wattar App — طيارة المضاعفات (M9.4)
 * المستخدم يحدد مضاعف السحب، والخادم يحدد نقطة الانهيار:
 *   P(crash > x) = RTP ÷ x  →  E[x · 1(crash>x)] = RTP
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  View, TextInput, StyleSheet, Animated, Easing, Alert, ScrollView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Plane } from 'lucide-react-native';
import { callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, fonts, gradients, motion, radius, shadow, space } from '@/lib/theme';
import { GameHeader } from '@/components/GameHeader';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import {
  GameActionButton, GameMetric, GameResultBanner, GameStage,
} from '@/components/GameStage';
import { AppText, Button, Card, Reveal, ResponsiveGrid } from '@/components/ui';
import { Screen } from '@/components/ui/Screen';
import { usePublicGames } from '@/hooks/usePublicGames';
import { aviatorWinProbability, formatPercent, newIdempotencyKey } from '@/lib/gameConfig';

interface AviatorResponse {
  crash_point: number;
  is_win: boolean;
  payout: number;
  multiplier: number;
  test_mode: boolean;
  promo_reward: boolean;
}

export default function AviatorGame() {
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find } = usePublicGames();
  const game = find('aviator');
  const rtp = game?.declared_rtp ?? 25;
  const maxMultiplier = game?.max_multiplier ?? 1000;
  const [betAmount, setBetAmount] = useState('100');
  const [cashoutMult, setCashoutMult] = useState('2.0');
  const [multiplier, setMultiplier] = useState(1.0);
  const [isFlying, setIsFlying] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [result, setResult] = useState<{ crash: number; won: boolean; payout: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const multAnim = useRef(new Animated.Value(1)).current;
  const flightAnim = useRef(new Animated.Value(0)).current;
  const resultFade = useRef(new Animated.Value(0)).current;
  const lastRendered = useRef(1);
  const validBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
  const targetValue = Number(cashoutMult);
  const targetProbability = Number.isFinite(targetValue) && targetValue > 1
    ? aviatorWinProbability(targetValue, rtp)
    : 0;

  useEffect(() => {
    const listenerId = multAnim.addListener(({ value }) => {
      if (Math.abs(value - lastRendered.current) >= 0.01) {
        lastRendered.current = value;
        setMultiplier(value);
      }
    });
    return () => {
      multAnim.removeListener(listenerId);
      multAnim.stopAnimation();
    };
  }, [multAnim]);

  useEffect(() => {
    resultFade.setValue(0);
    if (!result) return;
    Animated.timing(resultFade, {
      toValue: 1,
      duration: reduceMotion ? 0 : motion.base,
      useNativeDriver: true,
    }).start();
  }, [result, resultFade, reduceMotion]);

  const play = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    const target = Number(cashoutMult);
    if (bet === null || !Number.isFinite(target) || target <= 1 || loading || isFlying) return;
    if (target > maxMultiplier) {
      Alert.alert('مضاعف كبير', `أقصى مضاعف سحب هو ${maxMultiplier}x.`);
      return;
    }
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
    setMultiplier(1.0);
    lastRendered.current = 1;
    multAnim.setValue(1);
    flightAnim.setValue(0);

    try {
      const response = await callFunction<AviatorResponse>('game-aviator', {
        bet_amount: bet,
        auto_cashout_multiplier: target,
        test_mode: testMode,
      }, newIdempotencyKey('game-aviator'));
      if (
        typeof response.is_win !== 'boolean'
        || !Number.isFinite(response.crash_point)
        || !Number.isFinite(response.payout)
        || response.crash_point < 1
        || response.payout < 0
      ) {
        throw new Error('لم تصل نتيجة الجولة بشكل صحيح.');
      }

      setLoading(false);
      setIsFlying(true);
      const targetMult = response.is_win ? target : response.crash_point;
      const duration = reduceMotion
        ? 320
        : Math.min(4200, 850 + Math.round(targetMult * 320));

      Animated.parallel([
        Animated.timing(multAnim, {
          toValue: targetMult,
          duration,
          useNativeDriver: false,
          easing: Easing.out(Easing.quad),
        }),
        Animated.timing(flightAnim, {
          toValue: 1,
          duration,
          useNativeDriver: true,
          easing: Easing.out(Easing.quad),
        }),
      ]).start(({ finished }) => {
        if (!finished) return;
        setMultiplier(targetMult);
        setIsFlying(false);
        setResult({
          crash: response.crash_point,
          won: response.is_win,
          payout: response.payout,
        });
        setHistoryKey((key) => key + 1);
        void loadProfile().catch((error: unknown) => {
          console.warn('[Wattar] Failed to refresh Coin balance after Aviator:', error);
        });
      });
    } catch (err: unknown) {
      setLoading(false);
      setIsFlying(false);
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذر إكمال الجولة.');
    }
  };

  const planeX = flightAnim.interpolate({ inputRange: [0, 1], outputRange: [-110, 110] });
  const planeY = flightAnim.interpolate({ inputRange: [0, 1], outputRange: [70, -62] });
  const planeRotation = flightAnim.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '-32deg'] });
  const crashed = result !== null && !result.won;

  return (
    <Screen>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'طيارة المضاعفات'}
            subtitle={game?.description ?? 'حدّد مضاعف السحب قبل الإقلاع. الطيارة تطير حتى نقطة انهيار يحددها الخادم.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge={`أقصى سحب ${maxMultiplier}x`}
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
            title="مسار الرحلة"
            caption="المضاعف حتى لحظة السحب أو الانهيار."
            badge={isFlying ? 'جارية' : result ? (result.won ? 'سحب' : 'انهيار') : 'جاهزة'}
            accent={crashed ? colors.danger : colors.teal}
          >
            <View style={styles.sky}>
              <LinearGradient colors={gradients.stageGlow} style={StyleSheet.absoluteFill} pointerEvents="none" />
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                {[0, 1, 2].map((line) => (
                  <View key={`h-${line}`} style={[styles.gridLine, { top: 48 + line * 44 }]} />
                ))}
                {[1, 2, 3].map((line) => (
                  <View key={`v-${line}`} style={[styles.gridVertical, { left: `${line * 25}%` }]} />
                ))}
              </View>
              {(isFlying || result) && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.plane,
                    { transform: [{ translateX: planeX }, { translateY: planeY }, { rotate: planeRotation }] },
                  ]}
                >
                  <Plane size={30} color={crashed ? colors.danger : colors.teal} />
                </Animated.View>
              )}
              <View style={styles.readout}>
                <AppText variant="micro" color={colors.textSecondary} align="center">المضاعف الحالي</AppText>
                {isFlying || result ? (
                  <AppText
                    variant="display"
                    color={crashed ? colors.danger : colors.teal}
                    align="center"
                    style={styles.multiplier}
                  >
                    {multiplier.toFixed(2)}x
                  </AppText>
                ) : (
                  <AppText variant="label" color={colors.textSecondary} align="center" style={styles.readoutCaption}>
                    ضع رهانك وابدأ الرحلة
                  </AppText>
                )}
              </View>
            </View>

            <View style={styles.metricsRow}>
              <GameMetric label="هدف السحب" value={`${cashoutMult}x`} accent={colors.teal} />
              <GameMetric label="احتمال الوصول" value={formatPercent(targetProbability * 100)} accent={colors.gold} />
            </View>

            {result ? (
              <Animated.View style={{ opacity: resultFade }}>
                <GameResultBanner
                  won={result.won}
                  title={result.won ? `سحب عند ${multiplier.toFixed(2)}x` : 'انهيار الرحلة'}
                  detail={result.won
                    ? `العائد ${result.payout.toLocaleString()} Coin`
                    : `نقطة الانهيار ${result.crash.toFixed(2)}x`}
                />
              </Animated.View>
            ) : null}
          </GameStage>
        </Reveal>

        <Reveal index={3}>
          <Card padded>
            <View style={styles.controls}>
              <AppText variant="h2" color={colors.text}>إعداد الجولة</AppText>

              <GameBetControl
                value={betAmount}
                balance={profile?.balance_gold ?? 0}
                disabled={loading || isFlying}
                onChange={setBetAmount}
              />
              {game ? (
                <AppText variant="caption" color={colors.textSecondary} align="right">
                  الحد: {game.min_bet.toLocaleString()} – {game.max_bet.toLocaleString()} Coin
                </AppText>
              ) : null}

              <View style={styles.inputHeading}>
                <AppText variant="label" color={colors.text}>السحب التلقائي عند (x)</AppText>
                <AppText variant="micro" color={colors.teal}>
                  احتمال الوصول {formatPercent(targetProbability * 100)}
                </AppText>
              </View>
              <TextInput
                style={styles.input}
                value={cashoutMult}
                onChangeText={setCashoutMult}
                keyboardType="decimal-pad"
                placeholder="2.0"
                placeholderTextColor={colors.textMuted}
                editable={!loading && !isFlying}
                accessibilityLabel="مضاعف السحب التلقائي"
              />
              <ResponsiveGrid
                minColumnWidth={100}
                maxColumns={2}
                gap={space.sm}
                horizontalPadding={space.lg * 4}
              >
                {['1.5', '2', '3', '5'].map((preset) => (
                  <Button
                    key={preset}
                    label={`${preset}x`}
                    size="sm"
                    variant={cashoutMult === preset ? 'teal' : 'ghost'}
                    fullWidth
                    onPress={() => setCashoutMult(preset)}
                    disabled={loading || isFlying}
                    haptic="none"
                  />
                ))}
              </ResponsiveGrid>
              <AppText variant="caption" color={colors.textSecondary} align="right">
                RTP المعلن {formatPercent(rtp)}
              </AppText>

              <GameActionButton
                label={loading ? 'جاري...' : isFlying ? 'تطير...' : 'إقلاع'}
                onPress={play}
                variant="teal"
                icon={<Plane size={18} color={colors.inkTeal} />}
                loading={loading}
                disabled={loading || isFlying || validBet === null}
              />
            </View>
          </Card>
        </Reveal>

        <Reveal index={4}>
          <GameOddsCard game={game} />
        </Reveal>
        <Reveal index={5}>
          <GameHistoryCard gameType="aviator" refreshKey={historyKey} />
        </Reveal>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  sky: {
    minHeight: 236,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.backgroundDeep,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  gridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.glassLine },
  gridVertical: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.glassLine },
  plane: { position: 'absolute', left: '50%', bottom: 58, marginLeft: -15, zIndex: 2 },
  readout: { alignItems: 'center', gap: space.xs, zIndex: 3 },
  readoutCaption: { maxWidth: 240 },
  multiplier: { fontSize: 52, lineHeight: 60, textShadowColor: colors.tealEdge, textShadowRadius: 18 },
  metricsRow: { flexDirection: 'row', gap: space.sm },
  controls: { gap: space.md },
  inputHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundDeep,
    color: colors.text,
    fontFamily: fonts.black,
    fontSize: 20,
    textAlign: 'center',
    paddingHorizontal: space.md,
  },
});
