/**
 * Wattar — لودو (لعبة جماعية 2–4 لاعبين) — نسخة بريميوم.
 *
 * الرقعة أدناه عرض توضيحي PREVIEW-ONLY (نرد وقطع متحركة بلا أي رهان أو مال)،
 * يُحذف قبل أي التزام. بهو المباريات (PartyLobby) يبقى مسار اللعب الحقيقي:
 * الإنشاء والانضمام والتسوية كلها على الخادم.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Screen } from '@/components/ui/Screen';
import { AppText, EmptyState, Icon3D, Reveal } from '@/components/ui';
import type { Icon3DName } from '@/components/ui';
import { GameHeader } from '@/components/GameHeader';
import { PartyLobby } from '@/components/PartyLobby';
import { usePublicGames } from '@/hooks/usePublicGames';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { colors, radius, shadow, space } from '@/lib/theme';
import {
  LUDO_BASE_ORIGIN,
  LUDO_BOARD_SIZE,
  LUDO_HOME_COLUMNS,
  LUDO_SAFE_TRACK_INDEXES,
  LUDO_SEAT_COLORS,
  LUDO_SEAT_LABELS,
  LUDO_TRACK,
} from '@/lib/ludoBoard';

/* ===== PREVIEW-ONLY: عرض توضيحي للرقعة (يُحذف قبل أي التزام) ===== */
const DEMO_LAP_SECONDS = 9;
const DIE_FACES: number[][] = [
  [0.5, 0.5],
  [0.28, 0.28], [0.72, 0.72],
  [0.28, 0.28], [0.72, 0.72], [0.5, 0.5],
];
const PIP_POSITIONS: Array<Array<[number, number]>> = [
  [[0.5, 0.5]],
  [[0.3, 0.3], [0.7, 0.7]],
  [[0.3, 0.3], [0.5, 0.5], [0.7, 0.7]],
  [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]],
  [[0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7]],
  [[0.3, 0.28], [0.7, 0.28], [0.3, 0.5], [0.7, 0.5], [0.3, 0.72], [0.7, 0.72]],
];
/* ===== نهاية العرض التوضيحي ===== */

/* لمعات الخلفية */
const SPARKLES: Array<{ t: `${number}%`; l: `${number}%` }> = [
  { t: '11%', l: '16%' }, { t: '8%', l: '73%' }, { t: '28%', l: '9%' }, { t: '34%', l: '88%' },
  { t: '54%', l: '14%' }, { t: '62%', l: '84%' }, { t: '80%', l: '22%' }, { t: '86%', l: '70%' },
];

function AmbientIcon({ anim, name, size, style, flip }: { anim: Animated.Value; name: Icon3DName; size: number; style: object; flip?: boolean }) {
  const y = anim.interpolate({ inputRange: [0, 1], outputRange: flip ? [0, 10] : [0, -12] });
  return (
    <Animated.View style={[styles.ambIcon, style, { transform: [{ translateY: y }] }]} pointerEvents="none">
      <Icon3D name={name} size={size} style={{ opacity: 0.4 }} />
    </Animated.View>
  );
}

/* قطعة لودو 3D بسيطة: قرص مع تدرج وحدود */
function LudoToken({ color, size, glow }: { color: string; size: number; glow?: boolean }) {
  return (
    <View style={[
      styles.token,
      {
        width: size, height: size, borderRadius: size / 2,
        marginLeft: -size / 2, marginTop: -size / 2,
        borderColor: color, backgroundColor: `${color}38`,
        shadowColor: color, shadowOpacity: glow ? 1 : 0.55, shadowRadius: glow ? 12 : 6,
      },
    ]}>
      <LinearGradient colors={['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)']} style={styles.tokenGloss} />
      <View style={[styles.tokenCore, { backgroundColor: color }]} />
    </View>
  );
}

/* نرد توضيحي يدور ويتوقف على رقم */
function DemoDie({ face, spin }: { face: number; spin: Animated.Value }) {
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '720deg'] });
  const scale = spin.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.14, 1] });
  return (
    <Animated.View style={[styles.die, { transform: [{ rotate }, { scale }] }]}>
      <LinearGradient colors={['#FFF9E6', '#E8D6B4']} style={StyleSheet.absoluteFill} />
      {(PIP_POSITIONS[Math.max(0, Math.min(5, face - 1))] ?? []).map(([x, y], i) => (
        <View key={i} style={[styles.pip, { left: `${x * 100}%`, top: `${y * 100}%` }]} />
      ))}
    </Animated.View>
  );
}

export default function LudoGame() {
  const profile = useAuthStore((state) => state.profile);
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find, loading, reload } = usePublicGames();
  const game = find('ludo');

  /* PREVIEW-ONLY: أنيميشن العرض التوضيحي */
  const isPreview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;
  const ambient = useRef(new Animated.Value(0)).current;
  const lapAnim = useRef(new Animated.Value(0)).current;
  const dieSpin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const [boardSize, setBoardSize] = useState(0);
  const [dieFace, setDieFace] = useState(6);
  const cell = boardSize / LUDO_BOARD_SIZE;

  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ambient, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(ambient, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const glow = repeatAnimation(() => Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => { loop.stop(); glow.stop(); };
  }, [ambient, pulse, reduceMotion]);

  useEffect(() => {
    if (!isPreview || reduceMotion) return undefined;
    /* قطعة توضيحية تدور حول المسار — بلا أي رهان أو تسوية */
    lapAnim.setValue(0);
    const lap = repeatAnimation(
      () => Animated.timing(lapAnim, {
        toValue: LUDO_TRACK.length - 1,
        duration: DEMO_LAP_SECONDS * 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      () => lapAnim.setValue(0),
    );
    const die = setInterval(() => {
      setDieFace(1 + Math.floor(Math.random() * 6));
      dieSpin.setValue(0);
      Animated.timing(dieSpin, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }, 2400);
    return () => { lap.stop(); clearInterval(die); };
  }, [isPreview, reduceMotion, lapAnim, dieSpin]);

  /* إحداثيات القطعة المتحركة على المسار (52 خانة) */
  const demoX = useMemo(() => lapAnim.interpolate({
    inputRange: LUDO_TRACK.map((_, i) => i),
    outputRange: LUDO_TRACK.map((c) => (c.col + 0.5) * cell),
  }), [lapAnim, cell]);
  const demoY = useMemo(() => lapAnim.interpolate({
    inputRange: LUDO_TRACK.map((_, i) => i),
    outputRange: LUDO_TRACK.map((c) => (c.row + 0.5) * cell),
  }), [lapAnim, cell]);
  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });

  const safeCells = useMemo(() => new Set(LUDO_SAFE_TRACK_INDEXES.map((i) => `${LUDO_TRACK[i].row}:${LUDO_TRACK[i].col}`)), []);
  const homeCells = useMemo(
    () => Object.entries(LUDO_HOME_COLUMNS).flatMap(([seat, cells]) => cells.map((c) => ({ seat: Number(seat), ...c }))),
    [],
  );

  return (
    <Screen style={styles.screen}>
      <StatusBar style="light" />
      {/* خلفية ambient بنفسجية/ذهبية */}
      <View style={[StyleSheet.absoluteFill, styles.ambWrap]} pointerEvents="none">
        <LinearGradient colors={['#1B0A33', '#2B1152', '#140726']} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(233,180,90,0.3)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamL} />
        <LinearGradient colors={['rgba(233,180,90,0.3)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamR} />
        <LinearGradient colors={['rgba(244,189,85,0.14)', 'rgba(244,189,85,0)']} style={styles.ambGlowGold} />
        <LinearGradient colors={['rgba(169,71,245,0.26)', 'rgba(169,71,245,0)']} style={styles.ambGlowPurple} />
        <LinearGradient colors={['rgba(169,71,245,0)', 'rgba(169,71,245,0.2)', 'rgba(244,189,85,0.08)']} style={styles.floorGlow} />
        {SPARKLES.map((p, i) => (
          <View key={i} style={[styles.sparkle, { top: p.t, left: p.l, backgroundColor: i % 2 ? 'rgba(244,189,85,0.6)' : 'rgba(230,210,255,0.5)' }]} />
        ))}
        <AmbientIcon anim={ambient} name="crown" size={22} style={{ top: '12%', right: 16 }} />
        <AmbientIcon anim={ambient} name="trophy" size={22} style={{ top: '26%', left: 14 }} flip />
        <AmbientIcon anim={ambient} name="gamepad" size={24} style={{ top: '48%', right: 14 }} />
        <AmbientIcon anim={ambient} name="slotsLuckyCoin" size={20} style={{ top: '72%', left: 16 }} flip />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'لودو الملوك'}
            subtitle={game?.description ?? 'من 2 إلى 4 لاعبين — اخرج قطعك بنرد الستة وأوصلها للمنزل أولاً.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge="جماعية"
          />
        </Reveal>

        {loading && !game ? (
          <Reveal index={1}>
            <View style={styles.loadingCard}>
              <View style={styles.loadingBar} />
              <View style={[styles.loadingBar, { width: '65%' }]} />
            </View>
          </Reveal>
        ) : !game ? (
          <EmptyState
            icon={<View style={styles.emptyIcon}><Icon3D name="gamepad" size={26} /></View>}
            title="اللعبة غير متاحة الآن"
            caption="تعذّر تحميل إعدادات اللعبة. أعد المحاولة بعد قليل."
            actionLabel="إعادة المحاولة"
            onAction={() => void reload()}
          />
        ) : !game.available ? (
          <EmptyState
            icon={<View style={styles.emptyIcon}><Icon3D name="crown" size={26} /></View>}
            title="اللعبة غير متاحة لحسابك"
            caption="قد تكون غير مفعّلة في منطقتك أو تحتاج استكمال التحقق من حسابك."
          />
        ) : (
          <>
            {/* مقصورة الرقعة الذهبية */}
            <Reveal index={1}>
              <View style={cab.outer}>
                <Animated.View style={[cab.outerGlow, { opacity: pulseScale }]} pointerEvents="none" />
                <View style={cab.metal}>
                  <LinearGradient colors={['#FFE9A8', '#EDBD55', '#A97621', '#D9A63C', '#FFE9A8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <View style={cab.body}>
                    <LinearGradient colors={['#2A1148', '#150826']} style={StyleSheet.absoluteFill} pointerEvents="none" />

                    {/* شريط العنوان بالتاجين */}
                    <View style={cab.topBar}>
                      <LinearGradient colors={['#FFF0BC', '#F2C660', '#C98A2B']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
                      <View style={cab.topBarInner}>
                        <Icon3D name="slotsCrownBig" size={22} />
                        <View style={{ alignItems: 'center', flex: 1 }}>
                          <AppText variant="micro" color={colors.inkGold}>لوح اللودو</AppText>
                          <AppText variant="label" color={colors.inkGold}>4 مقاعد · 4 قطع</AppText>
                        </View>
                        <Icon3D name="slotsCrownBig" size={22} style={{ opacity: 0.85 }} />
                      </View>
                    </View>

                    {/* الرقعة 15×15 */}
                    <View
                      style={styles.board}
                      onLayout={(event) => setBoardSize(event.nativeEvent.layout.width)}
                      accessibilityLabel="لوح اللودو"
                    >
                      <LinearGradient colors={['#17092C', '#241040', '#17092C']} style={StyleSheet.absoluteFill} />
                      {boardSize > 0 ? (
                        <>
                          {/* مناطق القواعد الأربع */}
                          {Object.entries(LUDO_BASE_ORIGIN).map(([seatKey, origin]) => {
                            const seat = Number(seatKey);
                            const color = LUDO_SEAT_COLORS[seat];
                            return (
                              <View
                                key={`base-${seat}`}
                                style={[
                                  styles.base,
                                  {
                                    left: origin.col * cell,
                                    top: origin.row * cell,
                                    width: cell * 6,
                                    height: cell * 6,
                                    borderColor: `${color}AA`,
                                    backgroundColor: `${color}16`,
                                  },
                                ]}
                              />
                            );
                          })}
                          {/* ممر المنزل */}
                          {homeCells.map((c, i) => (
                            <View
                              key={`home-${i}`}
                              style={[styles.homeCell, { left: c.col * cell, top: c.row * cell, width: cell, height: cell, backgroundColor: `${LUDO_SEAT_COLORS[c.seat]}3D` }]}
                            />
                          ))}
                          {/* المسار 52 خانة */}
                          {LUDO_TRACK.map((c, i) => {
                            const safe = safeCells.has(`${c.row}:${c.col}`);
                            return (
                              <View
                                key={`track-${i}`}
                                style={[
                                  styles.trackCell,
                                  {
                                    left: c.col * cell,
                                    top: c.row * cell,
                                    width: cell,
                                    height: cell,
                                    borderColor: safe ? 'rgba(244,189,85,0.75)' : 'rgba(122,75,200,0.5)',
                                    backgroundColor: safe ? 'rgba(244,189,85,0.12)' : 'rgba(14,7,26,0.85)',
                                  },
                                ]}
                              />
                            );
                          })}
                          {/* المركز */}
                          <View style={[styles.center, { left: cell * 6, top: cell * 6, width: cell * 3, height: cell * 3, borderColor: colors.goldLine }]}>
                            <Icon3D name="trophy" size={Math.max(22, cell * 1.6)} style={{ opacity: 0.9 }} />
                          </View>
                          {/* قطع القواعد الأربع (16 قطعة) */}
                          {Object.entries(LUDO_BASE_ORIGIN).flatMap(([seatKey]) => {
                            const seat = Number(seatKey);
                            const slots: Array<[number, number]> = [[1.6, 1.6], [1.6, 3.4], [3.4, 1.6], [3.4, 3.4]];
                            const origin = LUDO_BASE_ORIGIN[seat];
                            return slots.map(([r, c], i) => (
                              <View
                                key={`tk-${seat}-${i}`}
                                pointerEvents="none"
                                style={[styles.tokenAnchor, { left: (origin.col + c) * cell + cell / 2, top: (origin.row + r) * cell + cell / 2 }]}
                              >
                                <LudoToken color={LUDO_SEAT_COLORS[seat]} size={Math.max(10, cell * 0.82)} />
                              </View>
                            ));
                          })}
                          {/* القطعة المتحركة التوضيحية — PREVIEW-ONLY */}
                          {isPreview && !reduceMotion ? (
                            <Animated.View style={StyleSheet.absoluteFill} pointerEvents="none">
                              <Animated.View style={[styles.demoAnchor, { transform: [{ translateX: demoX }, { translateY: demoY }] }]}>
                                <View style={[styles.demoRing, { borderColor: colors.gold, shadowColor: colors.gold }]} />
                                <LudoToken color={LUDO_SEAT_COLORS[0]} size={Math.max(12, cell * 0.9)} glow />
                              </Animated.View>
                            </Animated.View>
                          ) : null}
                        </>
                      ) : null}
                    </View>

                    {/* النرد التوضيحي + مفاتيح الألوان */}
                    <View style={styles.dieRow}>
                      {isPreview ? <DemoDie face={dieFace} spin={dieSpin} /> : <View style={[styles.die, styles.dieStatic]} />}
                      <View style={styles.legend}>
                        {[0, 1, 2, 3].map((seat) => (
                          <View key={seat} style={styles.legendItem}>
                            <View style={[styles.legendDot, { backgroundColor: LUDO_SEAT_COLORS[seat] }]} />
                            <AppText variant="micro" color={colors.textSecondary}>{LUDO_SEAT_LABELS[seat]}</AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            </Reveal>

            {/* بهو المباريات الحقيقي */}
            <Reveal index={2}>
              <PartyLobby game={game} />
            </Reveal>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/* أنماط المقصورة */
const cab = StyleSheet.create({
  outer: { alignItems: 'center', paddingVertical: space.xs },
  outerGlow: {
    position: 'absolute', top: -6, bottom: -6, left: -6, right: -6,
    borderRadius: radius.xl + 6, backgroundColor: colors.goldGlow, opacity: 0.45,
  },
  metal: {
    width: '100%', borderRadius: 34, padding: 10, overflow: 'hidden',
    shadowColor: colors.gold, shadowOpacity: 0.45, shadowRadius: 26, elevation: 14,
  },
  body: {
    borderRadius: 26, overflow: 'hidden', padding: space.sm + 4,
    backgroundColor: '#160A2B', gap: space.sm,
  },
  topBar: {
    borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: '#FFF3D6',
    shadowColor: colors.gold, shadowOpacity: 0.5, shadowRadius: 14, elevation: 6,
  },
  topBarInner: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center',
    gap: space.sm, paddingVertical: 9, paddingHorizontal: space.md,
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  ambWrap: { overflow: 'hidden' },
  beamL: { position: 'absolute', top: -90, left: -70, width: 210, height: 420, transform: [{ rotate: '20deg' }], borderRadius: 110 },
  beamR: { position: 'absolute', top: -90, right: -70, width: 210, height: 420, transform: [{ rotate: '-20deg' }], borderRadius: 110 },
  ambGlowGold: { position: 'absolute', top: -60, left: -70, width: 260, height: 260, borderRadius: 130 },
  ambGlowPurple: { position: 'absolute', bottom: 40, right: -80, width: 320, height: 320, borderRadius: 160 },
  floorGlow: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 150 },
  sparkle: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  ambIcon: { position: 'absolute' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xxxl, gap: space.md },
  loadingCard: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: 'rgba(30,16,50,0.7)' },
  loadingBar: { height: 18, width: '80%', borderRadius: 9, backgroundColor: 'rgba(122,75,200,0.3)' },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft },
  board: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'rgba(122,75,200,0.65)',
    overflow: 'hidden',
    ...shadow.card,
  },
  base: { position: 'absolute', borderWidth: 2, borderRadius: 10 },
  homeCell: { position: 'absolute', borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.12)' },
  trackCell: { position: 'absolute', borderWidth: 1, borderRadius: 3 },
  center: {
    position: 'absolute', borderWidth: 2, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(8,4,14,0.65)',
  },
  tokenAnchor: { position: 'absolute', width: 0, height: 0, zIndex: 2 },
  token: {
    position: 'absolute',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2,
    shadowOffset: { width: 0, height: 2 },
  },
  tokenGloss: {
    position: 'absolute', left: 2, right: 2, top: 2, height: '45%', borderRadius: 20,
  },
  tokenCore: { width: '45%', height: '45%', borderRadius: 20, opacity: 0.9 },
  demoAnchor: { position: 'absolute', left: -100, top: -100, width: 200, height: 200, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  demoRing: {
    position: 'absolute', width: 34, height: 34, borderRadius: 17,
    borderWidth: 2, shadowOpacity: 0.8, shadowRadius: 12,
  },
  dieRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs },
  die: {
    width: 52, height: 52, borderRadius: 12, borderWidth: 2, borderColor: '#B98A3E',
    shadowColor: colors.gold, shadowOpacity: 0.5, shadowRadius: 10, overflow: 'hidden',
  },
  dieStatic: { backgroundColor: '#F4E4C0' },
  pip: {
    position: 'absolute', width: 8, height: 8, borderRadius: 4,
    backgroundColor: '#3A2410', marginLeft: -4, marginTop: -4,
  },
  legend: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 },
  legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
});
