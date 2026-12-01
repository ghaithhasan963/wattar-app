/**
 * Wattar — Slots 4x4
 * النتيجة من الخادم فقط؛ العميل يعرض ولا يقرر.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Zap } from 'lucide-react-native';
import { AppText, Button, Card, Reveal, Screen } from '@/components/ui';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHeader } from '@/components/GameHeader';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { GameResultBanner, GameStage } from '@/components/GameStage';
import { usePublicGames } from '@/hooks/usePublicGames';
import { callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { formatPercent, newIdempotencyKey, toSlotsConfig } from '@/lib/gameConfig';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';
import { usePreferencesStore } from '@/store/preferences';
import { buildReelStrip } from '@/lib/gameVisuals';

interface SlotsResponse {
  grid: string[][];
  is_win: boolean;
  multiplier: number;
  payout: number;
  net: number;
  test_mode: boolean;
  promo_reward: boolean;
  buy_bonus: boolean;
  cost_multiplier: number;
  actual_cost: number;
  winning_paylines: Array<{ line: number; symbol: string; count: number; multiplier: number; kind: string }>;
}

const GAP = 6;
const COLS = 4;
const ROWS = 4;
const STRIP_LEN = 12;
const DEFAULT_GRID = [
  ['🍋', '🍇', '🍀', '🔷'],
  ['🍒', '🔔', '🍋', '🍇'],
  ['⭐', '🍀', '💎', '🍋'],
  ['🍇', '🔷', '🍒', '🍀'],
];

export default function SlotsGame() {
  const { width: windowWidth } = useWindowDimensions();
  const cell = Math.min(66, Math.max(46, Math.floor((windowWidth - 96) / COLS)));
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((s) => s.reduceMotion);
  const { find } = usePublicGames();
  const game = find('slots');
  const config = useMemo(() => toSlotsConfig(game?.settings ?? {}), [game]);
  const pool = useMemo(() => {
    const s = [...config.tiers.map((t) => t.symbol), ...config.lossSymbols, '🃏'];
    return Array.from(new Set(s.length ? s : DEFAULT_GRID.flat()));
  }, [config]);

  const [betAmount, setBetAmount] = useState('100');
  const [grid, setGrid] = useState<string[][]>(DEFAULT_GRID);
  const [strips, setStrips] = useState<string[][]>([]);
  const [spinning, setSpinning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [buyBonus, setBuyBonus] = useState(false);
  const [result, setResult] = useState<SlotsResponse | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const reelAnim = useRef(Array.from({ length: COLS }, () => new Animated.Value(0))).current;
  const winPulse = useRef(new Animated.Value(0)).current;

  const baseBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
  const costMultiplier = buyBonus && config.bonusBuy.enabled ? config.bonusBuy.costMultiplier : 1;
  const actualCost = baseBet ? baseBet * costMultiplier : 0;
  const canAfford = baseBet !== null && actualCost <= (profile?.balance_gold ?? 0);

  const spin = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    if (bet === null || loading || spinning) return;
    const cost = buyBonus && config.bonusBuy.enabled ? bet * config.bonusBuy.costMultiplier : bet;
    if (!testMode && cost > (profile?.balance_gold ?? 0)) { setErrorMessage('رصيد Coin غير كافٍ لهذه الجولة.'); return; }
    if (game && !game.available) { setErrorMessage('هذه اللعبة غير متاحة لحسابك حالياً.'); return; }
    if (game && (bet < game.min_bet || bet > game.max_bet)) { setErrorMessage(`الحد المسموح من ${game.min_bet.toLocaleString()} إلى ${game.max_bet.toLocaleString()} Coin.`); return; }

    setLoading(true); setResult(null); setErrorMessage(null); winPulse.setValue(0);
    reelAnim.forEach((v) => v.setValue(0));
    try {
      const res = await callFunction<SlotsResponse>('game-slots', {
        bet_amount: bet,
        buy_bonus: buyBonus && config.bonusBuy.enabled,
        test_mode: testMode,
      }, newIdempotencyKey('game-slots'));

      if (!Array.isArray(res.grid) || res.grid.length !== 4 || res.grid.some((c) => !Array.isArray(c) || c.length !== 4)) {
        throw new Error('لم تصل نتيجة الشبكة بشكل صحيح.');
      }

      setLoading(false);
      if (reduceMotion) {
        setStrips([]); setGrid(res.grid); setResult(res); setHistoryKey((k) => k + 1);
        void loadProfile().catch(() => {}); return;
      }

      setStrips(res.grid.map((column) => buildReelStrip(pool, column, STRIP_LEN)));
      setSpinning(true);
      await new Promise<void>((resolve) => {
        Animated.stagger(90, reelAnim.map((v, i) => Animated.timing(v, {
          toValue: 1, duration: 900 + i * 180, easing: Easing.out(Easing.cubic), useNativeDriver: true,
        }))).start(() => resolve());
      });
      reelAnim.forEach((v) => v.setValue(0));
      setStrips([]); setSpinning(false); setGrid(res.grid); setResult(res); setHistoryKey((k) => k + 1);
      if (res.is_win) {
        Animated.sequence([
          Animated.timing(winPulse, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.spring(winPulse, { toValue: 0, speed: 14, bounciness: 10, useNativeDriver: true }),
        ]).start();
      }
      void loadProfile().catch(() => {});
    } catch (e: unknown) {
      reelAnim.forEach((v) => v.setValue(0));
      setStrips([]); setSpinning(false); setLoading(false); setResult(null);
      setErrorMessage(e instanceof Error ? e.message : 'تعذر إكمال الجولة.');
    }
  };

  const winScale = winPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const hitRate = config.tiers.reduce((s, t) => s + t.probability, 0);
  const winningCells = useMemo(() => {
    const set = new Set<string>();
    if (!result?.winning_paylines) return set;
    for (const w of result.winning_paylines) {
      if (w.kind === 'scatter') {
        grid.forEach((col, c) => col.forEach((sym, r) => { if (sym === w.symbol) set.add(`${c}:${r}`); }));
      } else if (w.line >= 0 && config.paylines[w.line]) {
        const line = config.paylines[w.line];
        for (let c = 0; c < w.count; c++) set.add(`${c}:${line[c]}`);
      }
    }
    return set;
  }, [result, grid, config.paylines]);

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'Slots 4x4'}
            subtitle={game?.description ?? '4 أعمدة × 4 صفوف — خطوط دفع وشراء بونص'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge={`RTP ${formatPercent(game?.declared_rtp ?? 0)}`}
          />
        </Reveal>

        <GameTestModeRow enabled={game?.test_mode_enabled === true} value={testMode} onChange={setTestMode} />

        <Reveal index={1}>
          <GameStage title="الشبكة" caption="الرموز وخطوط الفوز تُعرض كما تعود من الخادم." accent={colors.gold}>
            <Animated.View style={[styles.gridFrame, { transform: [{ scale: winScale }] }]}>
              {result?.is_win ? <View style={styles.winGlow} pointerEvents="none" /> : null}
              <View style={styles.grid}>
                {Array.from({ length: COLS }).map((_, colIdx) => {
                  const strip = strips[colIdx];
                  const anim = reelAnim[colIdx];
                  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-(STRIP_LEN - ROWS) * (cell + GAP), 0] });
                  return (
                    <View key={colIdx} style={[styles.reel, { width: cell, height: (cell + GAP) * ROWS - GAP }]}>
                      {strip ? (
                        <Animated.View style={{ transform: [{ translateY }] }}>
                          {strip.map((sym, i) => (
                            <View key={`${colIdx}-${i}`} style={[styles.cell, { width: cell, height: cell }]}><AppText variant="h2" align="center" style={[styles.symbol, { fontSize: Math.round(cell * 0.46), lineHeight: Math.round(cell * 0.56) }]}>{sym}</AppText></View>
                          ))}
                        </Animated.View>
                      ) : (
                        <View>
                          {grid[colIdx].map((sym, rowIdx) => {
                            const hit = winningCells.has(`${colIdx}:${rowIdx}`);
                            return (
                              <View key={`${colIdx}-${rowIdx}`} style={[styles.cell, { width: cell, height: cell }, hit && styles.cellWin]}>
                                <AppText variant="h2" align="center" style={[styles.symbol, { fontSize: Math.round(cell * 0.46), lineHeight: Math.round(cell * 0.56) }]}>{sym}</AppText>
                              </View>
                            );
                          })}
                        </View>
                      )}
                      {spinning ? (
                        <LinearGradient
                          colors={[colors.backgroundDeep, 'transparent']}
                          style={[styles.reelFade, styles.reelFadeTop]}
                          pointerEvents="none"
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Animated.View>

            {result ? (
              <GameResultBanner
                won={result.is_win}
                title={result.is_win ? `فوز ${result.multiplier}x` : 'لا فوز هذه الجولة'}
                detail={[
                  result.is_win ? `ربحت +${result.payout.toLocaleString()} Coin` : `خسرت -${result.actual_cost.toLocaleString()} Coin`,
                  result.buy_bonus ? 'شراء بونص' : null,
                  result.winning_paylines?.length
                    ? result.winning_paylines.map((w) => w.kind === 'scatter' ? `Scatter ${w.symbol}×${w.count}` : `خط ${w.line + 1}: ${w.symbol}×${w.count}`).join(' · ')
                    : null,
                ].filter(Boolean).join(' · ')}
              />
            ) : null}
          </GameStage>
        </Reveal>

        <Reveal index={2}>
          <Card padded style={styles.controlCard}>
            <AppText variant="label" color={colors.text}>الرهان الأساسي</AppText>
            <GameBetControl value={betAmount} onChange={setBetAmount} disabled={spinning || loading} balance={profile?.balance_gold ?? 0} />

            {config.bonusBuy.enabled ? (
              <Pressable style={[styles.bonusRow, buyBonus && styles.bonusRowActive]} onPress={() => setBuyBonus((v) => !v)} disabled={spinning || loading}>
                <View style={styles.bonusLeft}>
                  <Zap size={16} color={buyBonus ? colors.gold : colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="label" color={colors.text}>شراء البونص</AppText>
                    <AppText variant="caption" color={colors.textSecondary}>التكلفة {config.bonusBuy.costMultiplier}× الرهان الأساسي = {actualCost.toLocaleString()} Coin</AppText>
                  </View>
                </View>
                <View style={[styles.toggle, buyBonus && styles.toggleOn]}><View style={[styles.toggleDot, buyBonus && styles.toggleDotOn]} /></View>
              </Pressable>
            ) : null}

            {game ? <AppText variant="caption" color={colors.textMuted}>الحد: {game.min_bet.toLocaleString()} – {game.max_bet.toLocaleString()} Coin</AppText> : null}
            {errorMessage ? <AppText variant="caption" color={colors.danger}>{errorMessage}</AppText> : null}
            <Button
              label={loading || spinning ? 'جارٍ اللف...' : buyBonus ? `شراء بونص (${actualCost.toLocaleString()})` : 'لفّ الآن'}
              onPress={spin}
              disabled={loading || spinning || !baseBet || !canAfford}
              loading={loading || spinning}
              variant={buyBonus ? 'gold' : 'primary'}
              size="lg"
              fullWidth
            />
          </Card>
        </Reveal>

        <Reveal index={3}>
          <Card padded>
            <View style={styles.oddsHeader}>
              <View style={{ flex: 1 }}>
                <AppText variant="micro" color={colors.teal}>الاحتمالات والجوائز</AppText>
                <AppText variant="title" color={colors.text}>Slots 4×4</AppText>
              </View>
              <AppText variant="micro" color={colors.textSecondary}>إصابة {formatPercent(hitRate * 100)}</AppText>
            </View>
            {config.tiers.map((t, i) => (
              <View key={`${t.symbol}-${t.count}-${i}`} style={styles.tierRow}>
                <AppText variant="caption" color={colors.text} style={{ flex: 1 }}>{t.symbol} {t.kind === 'scatter' ? 'Scatter' : `${t.count ?? 3}×`}</AppText>
                <AppText variant="micro" color={colors.textSecondary}>{formatPercent(t.probability * 100)}</AppText>
                <AppText variant="label" color={colors.gold}>{t.multiplier}x</AppText>
              </View>
            ))}
          </Card>
        </Reveal>

        <Reveal index={4}><GameOddsCard game={game} /></Reveal>
        <Reveal index={5}><GameHistoryCard gameType="slots" refreshKey={historyKey} /></Reveal>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxxl, gap: space.md },
  gridFrame: { alignItems: 'center', paddingVertical: space.xs },
  winGlow: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -6,
    right: -6,
    borderRadius: radius.xl,
    backgroundColor: colors.goldGlow,
    opacity: 0.55,
  },
  grid: { flexDirection: 'row-reverse', gap: GAP, padding: space.sm, backgroundColor: colors.backgroundDeep, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderStrong, ...shadow.card },
  reel: { overflow: 'hidden', borderRadius: radius.md },
  symbol: { textShadowColor: colors.textShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  reelFade: { position: 'absolute', left: 0, right: 0, height: 22 },
  reelFadeTop: { top: 0 },
  cell: { marginBottom: GAP, borderRadius: radius.md, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cellWin: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  controlCard: { gap: space.md },
  bonusRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted, gap: space.sm },
  bonusRowActive: { borderColor: colors.goldLine, backgroundColor: colors.goldSoft },
  bonusLeft: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm, flex: 1 },
  toggle: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.border, padding: 3 },
  toggleOn: { backgroundColor: colors.gold },
  toggleDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text },
  toggleDotOn: { alignSelf: 'flex-start' },
  oddsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  tierRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
});
