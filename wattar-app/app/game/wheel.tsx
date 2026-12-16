/**
 * Wattar — عجلة الحظ
 * الخانات والاحتمالات والعائد تأتي من الخادم؛ المستخدم يختار خانته فقط.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Circle, Path, Svg, Text as SvgText } from 'react-native-svg';
import { AppText, Button, Card, Reveal, Screen } from '@/components/ui';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameHeader } from '@/components/GameHeader';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { GameResultBanner, GameStage } from '@/components/GameStage';
import { usePublicGames } from '@/hooks/usePublicGames';
import { callFunction } from '@/lib/supabase';
import { repeatAnimation, type RepeatHandle } from '@/lib/repeatingAnimation';
import { useAuthStore } from '@/store/auth';
import { formatPercent, GameSegment, newIdempotencyKey, toWheelSegments } from '@/lib/gameConfig';
import { wheelTargetRotation } from '@/lib/gameVisuals';
import { colors, fonts, radius, shadow, space } from '@/lib/theme';
import { usePreferencesStore } from '@/store/preferences';

interface WheelResponse {
  winning_segment: number;
  is_win: boolean;
  payout: number;
  multiplier: number;
  test_mode: boolean;
  promo_reward: boolean;
}

export default function WheelGame() {
  const { width: windowWidth } = useWindowDimensions();
  const wheelSize = Math.min(300, Math.max(228, windowWidth - 64));
  const wheelCenter = wheelSize / 2;
  const wheelRadius = wheelSize / 2 - 8;
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find } = usePublicGames();
  const game = find('wheel');
  const segments = useMemo<GameSegment[]>(() => toWheelSegments(game?.settings ?? {}), [game]);
  const [betAmount, setBetAmount] = useState('100');
  const [selectedSegment, setSelectedSegment] = useState(1);
  const [rotation] = useState(new Animated.Value(0));
  const [spinning, setSpinning] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [result, setResult] = useState<{ won: boolean; payout: number; segment: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const currentRotation = useRef(0);
  /* حلقة دوران الانتظار: تدور فوراً عند النقر حتى يصل رد السيرفر ثم تتباطأ على القطعة الفائزة */
  const idleSpinRef = useRef<RepeatHandle | null>(null);
  /* هدف الدورة الحالية لدوران الانتظار — يتقدم 360° كل دورة (تكرار يدوي بلا قفزة) */
  const idleTargetRef = useRef(0);
  const pointerShake = useRef(new Animated.Value(0)).current;
  const haloPulse = useRef(new Animated.Value(0)).current;

  /* المؤشر يرتجف أثناء الدوران، والهالة تنبض بهدوء — أنيميشن وظيفي بلا 3D */
  useEffect(() => {
    if (!spinning || reduceMotion) { pointerShake.setValue(0); return undefined; }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(pointerShake, { toValue: 1, duration: 70, useNativeDriver: true }),
      Animated.timing(pointerShake, { toValue: -1, duration: 70, useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [spinning, reduceMotion, pointerShake]);

  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(haloPulse, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(haloPulse, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [reduceMotion, haloPulse]);

  const pointerTilt = pointerShake.interpolate({ inputRange: [-1, 1], outputRange: ['-13deg', '13deg'] });
  const haloOpacity = haloPulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] });
  const haloScale = haloPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const validBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
  const selectedIndex = Math.min(selectedSegment, Math.max(0, segments.length - 1));
  const segmentAngle = 360 / Math.max(1, segments.length);

  const spin = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    if (bet === null || spinning || loading) return;
    if (game && !game.available) { setErrorMessage('هذه اللعبة غير متاحة لحسابك حالياً.'); return; }
    if (game && (bet < game.min_bet || bet > game.max_bet)) {
      setErrorMessage(`الحد المسموح من ${game.min_bet.toLocaleString()} إلى ${game.max_bet.toLocaleString()} Coin.`);
      return;
    }
    setLoading(true);
    setResult(null);
    setErrorMessage(null);

    /* دوران فوري عند النقر — كل دورة 360° تُعاد يدوياً من موضع الإكمال فلا قفزة مرئية */
    if (!reduceMotion) {
      idleTargetRef.current = currentRotation.current;
      idleSpinRef.current = repeatAnimation(
        () => Animated.timing(rotation, {
          toValue: idleTargetRef.current + 360, duration: 900, easing: Easing.linear, useNativeDriver: true,
        }),
        () => { idleTargetRef.current += 360; },
      );
    }

    try {
      const response = await callFunction<WheelResponse>('game-wheel', {
        bet_amount: bet,
        segment_choice: selectedIndex,
        test_mode: testMode,
      }, newIdempotencyKey('game-wheel'));

      const winningSegment = response.winning_segment;
      if (
        !Number.isInteger(winningSegment)
        || winningSegment < 0
        || winningSegment >= segments.length
        || typeof response.is_win !== 'boolean'
        || !Number.isFinite(response.payout)
        || response.payout < 0
      ) throw new Error('لم تصل نتيجة العجلة بشكل صحيح.');

      /* إيقاف دوران الانتظار والتباطؤ على القطعة الفائزة — الهدف قيمة مطلقة
         فتُكمل العجلة من موضعها الحالي وتستقر على القطعة الصحيحة مهما كان الطور */
      idleSpinRef.current?.stop();
      idleSpinRef.current = null;

      setLoading(false);
      setSpinning(true);
      /* القاعدة = أقصى القيمة المسجلة والهدف الحالي للحلقة — قيمة مطلقة
         تضمن دوراناً أمامياً من أي موضع توقف عنده دوران الانتظار */
      const fromBase = Math.max(currentRotation.current, idleTargetRef.current);
      const newRotation = wheelTargetRotation(
        fromBase,
        winningSegment,
        segments.length,
        reduceMotion ? 1 : 6,
      );

      Animated.timing(rotation, {
        toValue: newRotation,
        duration: reduceMotion ? 320 : 4200,
        easing: Easing.bezier(0.12, 0.72, 0.06, 1),
        useNativeDriver: true,
      }).start(() => {
        currentRotation.current = newRotation;
        idleTargetRef.current = newRotation;
        setSpinning(false);
        setResult({ won: response.is_win, payout: response.payout, segment: winningSegment });
        setHistoryKey((key) => key + 1);
        void loadProfile().catch(() => {});
      });
    } catch (err: unknown) {
      idleSpinRef.current?.stop();
      idleSpinRef.current = null;
      setLoading(false);
      setErrorMessage(err instanceof Error ? err.message : 'تعذر إكمال الجولة.');
    }
  };

  const spinDeg = rotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const sectorPath = (index: number) => {
    const start = (index * segmentAngle - 90) * Math.PI / 180;
    const end = ((index + 1) * segmentAngle - 90) * Math.PI / 180;
    const x1 = wheelCenter + wheelRadius * Math.cos(start);
    const y1 = wheelCenter + wheelRadius * Math.sin(start);
    const x2 = wheelCenter + wheelRadius * Math.cos(end);
    const y2 = wheelCenter + wheelRadius * Math.sin(end);
    return `M ${wheelCenter} ${wheelCenter} L ${x1} ${y1} A ${wheelRadius} ${wheelRadius} 0 0 1 ${x2} ${y2} Z`;
  };

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'عجلة الحظ'}
            subtitle={game?.description ?? 'اختر خانتك، ثم أدر العجلة. كل خانة لها احتمال وعائد معلن.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge={`RTP ${formatPercent(game?.declared_rtp != null ? game.declared_rtp * 100 : 0)}`}
          />
        </Reveal>

        <GameTestModeRow enabled={game?.test_mode_enabled === true} value={testMode} onChange={setTestMode} />

        <Reveal index={1}>
          <GameStage title="العجلة" caption="اختر خانتك ثم دُر العجلة لتظهر النتيجة." accent={colors.gold}>
            <View style={styles.wheelWrap}>
              <Animated.View style={[styles.wheelGlow, {
                width: wheelSize, height: wheelSize, borderRadius: wheelSize / 2,
                opacity: haloOpacity, transform: [{ scale: haloScale }],
              }]} pointerEvents="none" />
              <View style={[styles.wheelRim, { width: wheelSize + 14, height: wheelSize + 14, borderRadius: (wheelSize + 14) / 2 }]} pointerEvents="none" />
              <Animated.View style={[styles.pointerWrap, { transform: [{ rotate: pointerTilt }] }]} pointerEvents="none">
                <View style={styles.pointer} />
              </Animated.View>
              <Animated.View style={[styles.wheel, { width: wheelSize, height: wheelSize, borderRadius: wheelSize / 2, transform: [{ rotate: spinDeg }] }]}>
                <Svg width={wheelSize} height={wheelSize} viewBox={`0 0 ${wheelSize} ${wheelSize}`}>
                  {segments.map((segment, index) => {
                    const labelAngle = (index * segmentAngle + segmentAngle / 2 - 90) * Math.PI / 180;
                    const labelX = wheelCenter + (wheelRadius - 46) * Math.cos(labelAngle);
                    const labelY = wheelCenter + (wheelRadius - 46) * Math.sin(labelAngle);
                    const isSelected = index === selectedIndex;
                    return (
                      <React.Fragment key={`${segment.label}-${index}`}>
                        <Path
                          d={sectorPath(index)}
                          fill={segment.color}
                          fillOpacity={isSelected ? 1 : 0.8}
                          stroke={isSelected ? colors.text : colors.backgroundDeep}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                        <SvgText x={labelX} y={labelY} fill={colors.text} fontSize={segments.length > 6 ? 11 : 14} fontFamily={fonts.bold} textAnchor="middle" alignmentBaseline="middle">
                          {segment.label}
                        </SvgText>
                      </React.Fragment>
                    );
                  })}
                  {segments.map((_, index) => {
                    const pegAngle = (index * segmentAngle - 90) * Math.PI / 180;
                    const pegX = wheelCenter + (wheelRadius - 9) * Math.cos(pegAngle);
                    const pegY = wheelCenter + (wheelRadius - 9) * Math.sin(pegAngle);
                    return <Circle key={`peg-${index}`} cx={pegX} cy={pegY} r={2.6} fill={colors.gold} />;
                  })}
                  <Circle cx={wheelCenter} cy={wheelCenter} r={wheelRadius} fill="none" stroke={colors.goldDeep} strokeWidth={3} />
                  <Circle cx={wheelCenter} cy={wheelCenter} r={34} fill={colors.backgroundDeep} stroke={colors.gold} strokeWidth={4} />
                  <Circle cx={wheelCenter} cy={wheelCenter} r={25} fill="none" stroke={colors.goldLine} strokeWidth={1.5} />
                  <SvgText x={wheelCenter} y={wheelCenter + 7} fill={colors.gold} fontSize={20} fontFamily={fonts.bold} textAnchor="middle">W</SvgText>
                </Svg>
              </Animated.View>
            </View>

            {result ? (
              <GameResultBanner
                won={result.won}
                title={result.won ? `ربحت ${result.payout.toLocaleString()} Coin` : 'لا فوز هذه الجولة'}
                detail={result.won ? `الخانة الفائزة: ${segments[result.segment]?.label ?? ''}` : `وقفت العجلة على ${segments[result.segment]?.label ?? ''}`}
              />
            ) : null}
          </GameStage>
        </Reveal>

        <Reveal index={2}>
          <Card padded style={styles.controlCard}>
            <View style={styles.sectionHeader}>
              <AppText variant="label" color={colors.text}>اختر خانتك</AppText>
              <AppText variant="micro" color={colors.textSecondary}>الاحتمالات ظاهرة قبل الجولة</AppText>
            </View>
            <View style={styles.segmentGrid}>
              {segments.map((segment, index) => {
                const selected = selectedIndex === index;
                return (
                  <Pressable
                    key={`${segment.label}-${index}`}
                    onPress={() => setSelectedSegment(index)}
                    disabled={spinning || loading}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [styles.segmentChip,
                      { borderColor: selected ? colors.gold : `${segment.color}55`,
                        backgroundColor: selected ? 'rgba(244,189,85,0.16)' : `${segment.color}18` },
                      pressed && { opacity: 0.75 }]}>
                    <View style={[styles.segmentDot, { backgroundColor: segment.color }]} />
                    <AppText variant="label" color={selected ? colors.gold : colors.text}>{segment.label}</AppText>
                    <AppText variant="micro" color={colors.textSecondary}>
                      {formatPercent((segment.probability ?? 0) * 100)}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.selectedMeta}>
              <View style={styles.metaChip}><AppText variant="micro" color={colors.textSecondary}>
                الخانة: <AppText variant="micro" color={colors.gold}>{segments[selectedIndex]?.label ?? '-'}</AppText>
              </AppText></View>
              <View style={styles.metaChip}><AppText variant="micro" color={colors.textSecondary}>
                الاحتمال: <AppText variant="micro" color={colors.teal}>{formatPercent((segments[selectedIndex]?.probability ?? 0) * 100)}</AppText>
              </AppText></View>
            </View>

            <GameBetControl value={betAmount} balance={profile?.balance_gold ?? 0} disabled={spinning || loading} onChange={setBetAmount} />
            {game ? <AppText variant="caption" color={colors.textMuted}>الحد: {game.min_bet.toLocaleString()} – {game.max_bet.toLocaleString()} Coin</AppText> : null}
            {errorMessage ? <AppText variant="caption" color={colors.danger}>{errorMessage}</AppText> : null}
            <Button
              label={loading ? 'جارٍ الإرسال...' : spinning ? 'العجلة تدور...' : 'أدر العجلة'}
              onPress={spin}
              disabled={spinning || loading || validBet === null}
              loading={loading}
              variant="gold"
              size="lg"
              fullWidth
            />
          </Card>
        </Reveal>

        <Reveal index={3}><GameOddsCard game={game} /></Reveal>
        <Reveal index={4}><GameHistoryCard gameType="wheel" refreshKey={historyKey} /></Reveal>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxxl, gap: space.md },
  wheelWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.md },
  wheelGlow: { position: 'absolute', backgroundColor: colors.goldHaze },
  wheelRim: {
    position: 'absolute', borderWidth: 1, borderColor: colors.goldLine,
    backgroundColor: 'transparent', opacity: 0.8,
  },
  pointerWrap: { position: 'absolute', top: -6, zIndex: 2 },
  pointer: {
    width: 0, height: 0,
    borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 22,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
    borderTopColor: colors.gold,
  },
  wheel: {
    overflow: 'hidden',
    backgroundColor: colors.backgroundDeep,
    ...shadow.card,
  },
  controlCard: { gap: space.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  segmentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  segmentChip: {
    width: '31%', minHeight: 64, flexGrow: 1, gap: 2,
    alignItems: 'center', justifyContent: 'center', borderRadius: radius.md,
    borderWidth: 1,
  },
  segmentDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 2 },
  selectedMeta: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  metaChip: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 8, paddingHorizontal: space.sm, borderRadius: radius.sm,
    backgroundColor: 'rgba(0,0,0,0.24)', borderWidth: 1, borderColor: colors.borderSoft,
  },
});
