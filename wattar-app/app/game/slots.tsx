/**
 * Wattar App — Slots 4x4 (M10.1)
 * 4 أعمدة × 4 صفوف، خطوط دفع، شراء بونص اختياري.
 * النتيجة من الخادم فقط؛ العميل يعرض ولا يقرر.
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Zap } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { callFunction } from '@/lib/supabase';
import { colors, fonts, radius, space } from '@/lib/theme';
import { usePreferencesStore } from '@/store/preferences';
import { GameHeader } from '@/components/GameHeader';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { usePublicGames } from '@/hooks/usePublicGames';
import { formatPercent, newIdempotencyKey, toSlotsConfig } from '@/lib/gameConfig';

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
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const cell = Math.min(64, Math.max(48, Math.floor((windowWidth - 82) / COLS)));
  const cellStyle = { width: cell, height: cell };
  const viewportStyle = { width: cell, height: (cell + GAP) * ROWS - GAP };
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

  const buildStrip = (finalCol: string[]) => {
    const strip: string[] = [];
    for (let i = 0; i < STRIP_LEN - ROWS; i++) strip.push(pool[i % pool.length]);
    strip.push(...finalCol);
    return strip;
  };

  const spin = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    if (bet === null || loading || spinning) return;
    const cost = buyBonus && config.bonusBuy.enabled ? bet * config.bonusBuy.costMultiplier : bet;
    if (!testMode && cost > (profile?.balance_gold ?? 0)) {
      setErrorMessage('رصيد Coin غير كافٍ لهذه الجولة.');
      return;
    }
    if (game && !game.available) { setErrorMessage('هذه اللعبة غير متاحة لحسابك حالياً.'); return; }
    if (game && (bet < game.min_bet || bet > game.max_bet)) {
      setErrorMessage(`الحد المسموح من ${game.min_bet} إلى ${game.max_bet} Coin.`); return;
    }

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
        void loadProfile().catch(() => {});
        return;
      }

      setStrips(res.grid.map(buildStrip));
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
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]} keyboardShouldPersistTaps="handled">
      <GameHeader
        title={game?.display_name ?? 'Slots 4x4'}
        subtitle={game?.description ?? '4 أعمدة × 4 صفوف — خطوط دفع وشراء بونص'}
        balance={profile?.balance_gold ?? 0}
      />

      <View style={styles.card}>
        <Text style={styles.label}>الرهان الأساسي (Coin)</Text>
        <GameBetControl
          value={betAmount}
          onChange={setBetAmount}
          disabled={spinning || loading}
          balance={profile?.balance_gold ?? 0}
        />

        {config.bonusBuy.enabled && (
          <Pressable style={[styles.bonusRow, buyBonus && styles.bonusRowActive]} onPress={() => setBuyBonus((v) => !v)} disabled={spinning || loading}>
            <View style={styles.bonusLeft}>
              <Zap size={16} color={buyBonus ? colors.gold : colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.bonusTitle}>شراء البونص</Text>
                <Text style={styles.bonusSub}>التكلفة {config.bonusBuy.costMultiplier}× الرهان الأساسي = {actualCost.toLocaleString()} Coin</Text>
              </View>
            </View>
            <View style={[styles.toggle, buyBonus && styles.toggleOn]}><View style={[styles.toggleDot, buyBonus && styles.toggleDotOn]} /></View>
          </Pressable>
        )}

        <Animated.View style={[styles.gridFrame, { transform: [{ scale: winScale }] }]}>
          <View style={styles.grid}>
            {Array.from({ length: COLS }).map((_, colIdx) => {
              const strip = strips[colIdx];
              const anim = reelAnim[colIdx];
              const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-(STRIP_LEN - ROWS) * (cell + GAP), 0] });
              return (
                <View key={colIdx} style={[styles.colViewport, viewportStyle]}>
                  {strip ? (
                    <Animated.View style={{ transform: [{ translateY }] }}>
                      {strip.map((sym, i) => (
                        <View key={`${colIdx}-${i}`} style={[styles.cell, cellStyle]}><Text style={[styles.symbol, { fontSize: Math.round(cell * 0.47) }]}>{sym}</Text></View>
                      ))}
                    </Animated.View>
                  ) : (
                    <View>
                      {grid[colIdx].map((sym, rowIdx) => {
                        const hit = winningCells.has(`${colIdx}:${rowIdx}`);
                        return (
                          <View key={`${colIdx}-${rowIdx}`} style={[styles.cell, cellStyle, hit && styles.cellWin]}>
                            <Text style={[styles.symbol, { fontSize: Math.round(cell * 0.47) }]}>{sym}</Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </Animated.View>

        <Pressable
          style={[styles.spinButton, (loading || spinning || !baseBet || !canAfford) && styles.spinDisabled]}
          disabled={loading || spinning || !baseBet || !canAfford}
          onPress={spin}
        >
          <Text style={styles.spinText}>{loading || spinning ? '...' : buyBonus ? `شراء بونص (${actualCost.toLocaleString()})` : 'لفّ الآن'}</Text>
        </Pressable>

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
        {result && (
          <View style={[styles.resultBox, result.is_win ? styles.resultWin : styles.resultLose]}>
            <Text style={styles.resultTitle}>{result.is_win ? `فوز ${result.multiplier}x` : 'لا فوز هذه الجولة'}</Text>
            <Text style={styles.resultSub}>
              {result.is_win ? `ربحت +${result.payout.toLocaleString()} Coin` : `خسرت -${result.actual_cost.toLocaleString()} Coin`}
              {result.buy_bonus ? ' (بونص)' : ''}
            </Text>
            {result.winning_paylines?.length ? (
              <Text style={styles.resultLines}>
                {result.winning_paylines.map((w) => w.kind === 'scatter' ? `Scatter ${w.symbol} ×${w.count}` : `خط ${w.line + 1}: ${w.symbol} ×${w.count}`).join(' · ')}
              </Text>
            ) : null}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>الاحتمالات والجوائز (4×4)</Text>
        <Text style={styles.meta}>معدل إصابة تقريبي: {formatPercent(hitRate * 100)} · خطوط الدفع: {config.paylines.length}</Text>
        {config.tiers.map((t, i) => (
          <View key={`${t.symbol}-${t.count}-${i}`} style={styles.tierRow}>
            <Text style={styles.tierSymbol}>{t.symbol} {t.kind === 'scatter' ? 'Scatter' : `${t.count ?? 3}×`}</Text>
            <Text style={styles.tierMeta}>{formatPercent(t.probability * 100)}</Text>
            <Text style={styles.tierMult}>{t.multiplier}x</Text>
          </View>
        ))}
        {config.bonusBuy.enabled && (
          <View style={styles.bonusInfo}>
            <Text style={styles.bonusInfoTitle}>شراء البونص</Text>
            <Text style={styles.meta}>التكلفة {config.bonusBuy.costMultiplier}× الرهان الأساسي. الاحتمالات والجوائز ظاهرة قبل الشراء.</Text>
          </View>
        )}
      </View>

      <GameOddsCard game={game} />
      <GameTestModeRow enabled={Boolean(game?.test_mode_enabled)} value={testMode} onChange={setTestMode} />
      <GameHistoryCard gameType="slots" refreshKey={historyKey} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, paddingBottom: 40, gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, textAlign: 'right' },
  meta: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 12, textAlign: 'right' },
  bonusRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  bonusRowActive: { borderColor: colors.goldLine, backgroundColor: colors.goldSoft },
  bonusLeft: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm, flex: 1 },
  bonusTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 13, textAlign: 'right' },
  bonusSub: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 11, textAlign: 'right' },
  toggle: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.border, padding: 3 },
  toggleOn: { backgroundColor: colors.gold },
  toggleDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text },
  toggleDotOn: { alignSelf: 'flex-start' },
  gridFrame: { alignItems: 'center', paddingVertical: space.sm },
  grid: { flexDirection: 'row-reverse', gap: GAP, padding: space.sm, backgroundColor: colors.background, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderStrong },
  colViewport: { overflow: 'hidden' },
  cell: { marginBottom: GAP, borderRadius: radius.md, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cellWin: { borderColor: colors.gold, backgroundColor: colors.goldSoft, shadowColor: colors.goldGlow, shadowOpacity: 0.8, shadowRadius: 8, elevation: 4 },
  symbol: { fontSize: 30 },
  spinButton: { backgroundColor: colors.primary, borderRadius: radius.md, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  spinDisabled: { opacity: 0.5 },
  spinText: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  errorText: { color: colors.danger, fontFamily: fonts.regular, fontSize: 13, textAlign: 'right' },
  resultBox: { borderRadius: radius.md, padding: space.md, gap: 4 },
  resultWin: { backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.successLine },
  resultLose: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  resultTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, textAlign: 'center' },
  resultSub: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 13, textAlign: 'center' },
  resultLines: { color: colors.gold, fontFamily: fonts.semibold, fontSize: 12, textAlign: 'center' },
  tierRow: { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  tierSymbol: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'right' },
  tierMeta: { width: 70, color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 12, textAlign: 'center' },
  tierMult: { width: 60, color: colors.gold, fontFamily: fonts.bold, fontSize: 14, textAlign: 'left' },
  bonusInfo: { marginTop: space.xs, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.goldSoft, gap: 4 },
  bonusInfoTitle: { color: colors.gold, fontFamily: fonts.semibold, fontSize: 13, textAlign: 'right' },
});
