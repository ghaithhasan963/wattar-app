/**
 * Wattar — الطيارة المباشرة (Crash Live)
 * حلقة جولات مستمرة: انتظار (رهان) → إقلاع → طيران بمضاعف صاعد → انهيار → تكرار.
 * الجولة تُعرض للجميع حتى بلا رهان (مشاهدة حرة). الرهان يوضع بفترة الانتظار فقط.
 * رياضيات الانهيار: P(crash > x) = RTP ÷ x — نفس معادلة الخادم؛ العميل يعرض ولا يقرر المال.
 * PREVIEW-ONLY: التسوية المحلية (previewWallet + السحب اليدوي) تُحذف قبل أي التزام —
 *   بالإنتاج: تأكيد الرهان يستدعي game-aviator (سحب تلقائي بالهدف) والسحب اليدوي يتطلب
 *   بروتوكول جولات من الخادم قبل تمكينه.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDeferredMount } from '@/lib/useDeferredMount';
import {
  View, TextInput, StyleSheet, Animated, Easing, Alert, ScrollView, Pressable,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Minus, Plus, X } from 'lucide-react-native';
import { Circle, Path, Svg } from 'react-native-svg';
import { callFunction } from '@/lib/supabase';
import { repeatAnimation, type RepeatHandle } from '@/lib/repeatingAnimation';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, fonts, gradients, radius, shadow, space } from '@/lib/theme';
import { GameHeader } from '@/components/GameHeader';
import { parseValidGameBet } from '@/components/GameBetControl';
import { GameHistoryCard } from '@/components/GamePanels';
import { AppText, Icon3D, Reveal, Screen } from '@/components/ui';
import type { Icon3DName } from '@/components/ui';
import { usePublicGames } from '@/hooks/usePublicGames';
import { newIdempotencyKey } from '@/lib/gameConfig';
import { flightPoint } from '@/lib/gameVisuals';

/* ===== ثوابت الجولة المباشرة ===== */
const WAIT_SECONDS = 6;          /* فترة الرهان قبل الإقلاع */
const CRASH_PAUSE_SECONDS = 4.4; /* فترة عرض النتيجة بعد الانهيار */

/* زمن الرحلة المرئي — منفصل عن رياضيات الانهيار (النقطة نفسها لا تتغير، العرض فقط).
   حتى الانهيارات الفورية عند 1.00x تحصل على إقلاع وصعود مرئي قبل الانفجار. */
function visualFlightSeconds(crash: number): number {
  return Math.min(8, Math.max(2.6, 2.2 + Math.log(Math.max(1, crash)) * 0.45));
}
function visualMultiplier(crash: number, ratio: number): number {
  if (crash <= 1.01) return 1;
  return Math.min(crash, Math.pow(crash, ratio));
}
const COIN_BURST_COUNT = 7;

interface AviatorResponse {
  crash_point: number;
  is_win: boolean;
  payout: number;
  multiplier: number;
  test_mode: boolean;
  promo_reward: boolean;
}

/* ===== PREVIEW-ONLY: محاكي انهيار بنفس رياضيات الخادم (يُحذف قبل أي التزام) ===== */
function previewCrashPoint(rtpPercent: number, maxMult: number): number {
  const rtp = Math.min(0.99, Math.max(0.01, rtpPercent / 100));
  const u = Math.random();
  const raw = rtp / Math.max(1e-9, 1 - u);
  return Math.floor(Math.min(Math.max(1, raw), maxMult) * 100) / 100;
}
/* ===== نهاية محاكي المعاينة ===== */

type Phase = 'waiting' | 'flying' | 'crashed';

/* تسوية الرهان المؤكد — تُحسم لحظة التأكيد (المعاينة محلياً، الإنتاج من الخادم) */
interface SettledBet {
  amount: number;
  target: number;
  crash: number;      /* نقطة الانهيار المحددة مسبقاً لهذه الجولة */
  autoWon: boolean;   /* هل target < crash */
  payout: number;     /* دفع التسوية التلقائية عند العبور */
}

interface BetOutcome {
  won: boolean;
  atMult: number;
  payout: number;
}

/* مواضع اللمعات داخل السماء */
const SKY_SPARKLES: Array<{ t: `${number}%`; l: `${number}%` }> = [
  { t: '14%', l: '12%' }, { t: '10%', l: '66%' }, { t: '32%', l: '22%' }, { t: '28%', l: '84%' },
  { t: '52%', l: '8%' }, { t: '58%', l: '90%' }, { t: '76%', l: '30%' }, { t: '82%', l: '74%' },
];

/* لون chip نقطة الانهيار حسب قوتها */
function crashChipColor(m: number): { bg: string; border: string; text: string } {
  if (m >= 10) return { bg: 'rgba(169,71,245,0.30)', border: 'rgba(205,150,255,0.75)', text: '#E3C6FF' };
  if (m >= 3) return { bg: 'rgba(244,159,62,0.22)', border: 'rgba(244,189,85,0.7)', text: '#FFD98A' };
  if (m >= 1.5) return { bg: 'rgba(244,189,85,0.14)', border: 'rgba(244,189,85,0.45)', text: colors.gold };
  return { bg: 'rgba(255,90,90,0.16)', border: 'rgba(255,120,120,0.5)', text: '#FF9B9B' };
}

/* أيقونة عائمة في الخلفية ambient — انجراف بطيء لأعلى وأسفل. */
function AmbientIcon({ anim, name, size, style, flip }: { anim: Animated.Value; name: Icon3DName; size: number; style: object; flip?: boolean }) {
  const y = anim.interpolate({ inputRange: [0, 1], outputRange: flip ? [0, 10] : [0, -12] });
  return (
    <Animated.View style={[styles.ambIcon, style, { transform: [{ translateY: y }] }]} pointerEvents="none">
      <Icon3D name={name} size={size} style={{ opacity: 0.42 }} />
    </Animated.View>
  );
}

/* غيمة تمر بالسماء أثناء الطيران — طبقة parallax بسرعة خاصة. */
function Cloud({ anim, size, top, duration, opacity }: { anim: Animated.Value; size: number; top: number; duration: number; opacity: number }) {
  const x = anim.interpolate({ inputRange: [0, 1], outputRange: [-size * 2, 460] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', top, left: 0, width: size, height: size * 0.42, borderRadius: size,
        backgroundColor: `rgba(226,214,255,${opacity})`, transform: [{ translateX: x }],
      }}
    />
  );
}

/* رش العملات من الخزنة عند السحب الناجح. */
function CoinFly({ anim, index }: { anim: Animated.Value; index: number }) {
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [8, -62] });
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [0, (index % 2 === 0 ? 1 : -1) * (6 + index * 4)] });
  const opacity = anim.interpolate({ inputRange: [0, 0.18, 0.75, 1], outputRange: [0, 1, 0.9, 0] });
  return (
    <Animated.View style={[styles.coinFly, { transform: [{ translateY }, { translateX }], opacity }]}>
      <Icon3D name="slotsCoin" size={16} />
    </Animated.View>
  );
}

/* ===== انفجار الطيارة: أشلاء متطايرة + كرة نار + موجة صدمة + شرر + دخان ===== */
interface DebrisPiece {
  id: number;
  dx: number;
  dy: number;
  rotate: string;
  size: number;
  color: string;
  shape: number; /* 0/1/2 قطع هيكل، 3 شرر، 4 دخان */
  delay: number;
}

const DEBRIS_SHAPES = [
  'M1 5 L15 2 L13 10 L3 11 Z',
  'M3 2 L13 1 L15 14 L2 15 Z',
  'M2 12 L14 13 L11 15 L4 15 Z',
];

function buildExplosionPieces(): DebrisPiece[] {
  const planeColors = ['#D7DBE0', '#45BDF0', '#8A8895', '#5C546A', '#FFE9A8'];
  const pieces: DebrisPiece[] = [];
  for (let i = 0; i < 11; i += 1) {
    const angle = (i / 11) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
    const dist = 46 + Math.random() * 76;
    pieces.push({
      id: i,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist - 12,
      rotate: `${Math.round((Math.random() - 0.5) * 900)}deg`,
      size: 8 + Math.random() * 10,
      color: planeColors[i % planeColors.length],
      shape: i % 3,
      delay: Math.random() * 90,
    });
  }
  for (let i = 0; i < 6; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 84 + Math.random() * 74;
    pieces.push({
      id: 11 + i,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist,
      rotate: '180deg',
      size: 3 + Math.random() * 2,
      color: i % 2 ? '#FFF3D6' : '#F4BD55',
      shape: 3,
      delay: Math.random() * 60,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    pieces.push({
      id: 17 + i,
      dx: (Math.random() - 0.5) * 44,
      dy: -42 - Math.random() * 48,
      rotate: '0deg',
      size: 14 + Math.random() * 12,
      color: 'rgba(186,166,208,0.5)',
      shape: 4,
      delay: i * 80,
    });
  }
  return pieces;
}

function PlaneExplosion({ pieces, reduceMotion }: { pieces: DebrisPiece[]; reduceMotion: boolean }) {
  const anims = useRef(pieces.map(() => new Animated.Value(0))).current;
  const fireAnim = useRef(new Animated.Value(0)).current;
  const ringAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(fireAnim, { toValue: 1, duration: 620, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    Animated.timing(ringAnim, { toValue: 1, duration: 720, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    anims.forEach((value, index) => {
      const piece = pieces[index];
      Animated.sequence([
        Animated.delay(piece.delay),
        Animated.timing(value, { toValue: 1, duration: 1100 + piece.size * 6, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
    });
  }, [anims, pieces, reduceMotion, fireAnim, ringAnim]);

  const fireScale = fireAnim.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.25, 1.5, 2.3] });
  const fireOpacity = fireAnim.interpolate({ inputRange: [0, 0.18, 0.55, 1], outputRange: [0, 1, 0.85, 0] });
  const ringScale = ringAnim.interpolate({ inputRange: [0, 1], outputRange: [0.15, 2.8] });
  const ringOpacity = ringAnim.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.9, 0.8, 0] });

  return (
    <View pointerEvents="none" style={styles.explosionRoot}>
      <Animated.View style={[styles.fireball, { opacity: fireOpacity, transform: [{ scale: fireScale }] }]}>
        <LinearGradient colors={['#FFF6C8', '#FFB347', '#FF5A3C', 'rgba(255,70,70,0)']} style={styles.fireballGradient} />
        <View style={styles.fireballCore} />
      </Animated.View>
      <Animated.View style={[styles.shockRing, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
      {pieces.map((piece, index) => {
        const anim = anims[index];
        const opacity = anim.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 0] });
        const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [piece.size / 16, (piece.size / 16) * 0.45] });
        return (
          <Animated.View
            key={piece.id}
            style={[
              styles.debris,
              {
                opacity,
                transform: [
                  { translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [0, piece.dx] }) },
                  { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, piece.dy] }) },
                  { rotate: anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', piece.rotate] }) },
                  { scale },
                ],
              },
            ]}
          >
            {piece.shape === 4 ? (
              <View style={[styles.smokePuff, { backgroundColor: piece.color }]} />
            ) : (
              <Svg width={16} height={16} viewBox="0 0 16 16">
                <Path d={piece.shape === 3 ? 'M6 6 L10 6 L10 10 L6 10 Z' : DEBRIS_SHAPES[piece.shape]} fill={piece.color} />
              </Svg>
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

export default function AviatorGame() {
  const { profile, loadProfile } = useAuthStore();
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const { find } = usePublicGames();
  const game = find('aviator');
  const rtp = game?.declared_rtp ?? 95;
  const maxMultiplier = game?.max_multiplier ?? 1000;
  const [betAmount, setBetAmount] = useState('100');
  const decorReady = useDeferredMount();
  const [cashoutMult, setCashoutMult] = useState('2.0');

  /* حالة الجولة المباشرة */
  const [phase, setPhase] = useState<Phase>('waiting');
  const [countdown, setCountdown] = useState(WAIT_SECONDS);
  const [multiplier, setMultiplier] = useState(1);
  const [flightProgress, setFlightProgress] = useState(0);
  const [crashHistory, setCrashHistory] = useState<number[]>([]);
  const [roundCrash, setRoundCrash] = useState<number | null>(null);

  /* الرهان: يوضع بفترة الانتظار ويُحسم لحظة التأكيد */
  const [bet, setBet] = useState<SettledBet | null>(null);
  const [outcome, setOutcome] = useState<BetOutcome | null>(null);
  const [placingBet, setPlacingBet] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [skySize, setSkySize] = useState({ width: 0, height: 236 });

  /* PREVIEW-ONLY: محفظة معاينة محلية لعرض الخصم/الربح فوراً (تُحذف قبل أي التزام) */
  const isPreview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;
  const [previewWallet, setPreviewWallet] = useState<number | null>(null);
  useEffect(() => {
    if (isPreview && previewWallet === null && (profile?.balance_gold ?? 0) > 0) {
      setPreviewWallet(profile?.balance_gold ?? 0);
    }
  }, [isPreview, previewWallet, profile?.balance_gold]);
  const displayBalance = isPreview && previewWallet !== null ? previewWallet : (profile?.balance_gold ?? 0);

  /* أنيميشن */
  const multAnim = useRef(new Animated.Value(1)).current;
  const launchSpin = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.35)).current;
  const crashFlash = useRef(new Animated.Value(0)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const raysSpin = useRef(new Animated.Value(0)).current;
  /* مقبض تكرار شعاعات الفوز (يدوي بدل Animated.loop) */
  const raysRepeatRef = useRef<RepeatHandle | null>(null);
  const winPulse = useRef(new Animated.Value(0)).current;
  const chestBob = useRef(new Animated.Value(0)).current;
  const chestPunch = useRef(new Animated.Value(0)).current;
  const countdownPulse = useRef(new Animated.Value(0)).current;
  const fallAnim = useRef(new Animated.Value(0)).current;
  const flightAnim = useRef(new Animated.Value(0)).current;      /* تقدم الطيارة على المسار — 60fps */
  const takeoffAnim = useRef(new Animated.Value(0)).current;     /* إقلاع متدرج من المدرج */
  const exhaustAnim = useRef(new Animated.Value(0)).current;     /* لهب المحرك */
  const dustAnim = useRef(new Animated.Value(0)).current;        /* غبار المدرج */
  const runwayAnim = useRef(new Animated.Value(0)).current;      /* أضواء المدرج */
  const speedAnim = useRef(new Animated.Value(0)).current;       /* خطوط السرعة */
  const [explosionKey, setExplosionKey] = useState(0);
  const explosionPiecesRef = useRef<DebrisPiece[]>([]);
  const winFlash = useRef(new Animated.Value(0)).current;
  const coinAnims = useRef(Array.from({ length: COIN_BURST_COUNT }, () => new Animated.Value(0))).current;
  const cloudsAnim = useRef(new Animated.Value(0)).current;
  const ambient = useRef(new Animated.Value(0)).current;
  const lastRendered = useRef(1);
  /* آخر قيم مرسومة فعلاً — تكميم التحديثات لتقليل إعادة رسم الشاشة الكاملة */
  const lastProgressRendered = useRef(0);
  const lastCountdownRendered = useRef(WAIT_SECONDS);
  /* طابع زمني لآخر إيداع رسم — سقف زمني يمنع أكثر من ~14 إعادة رسم كاملة بالثانية */
  const lastRenderCommitTs = useRef(0);

  /* refs الجولة الحالية — داخل المؤقتات دون إعادة تركيب */
  const crashRef = useRef<{ point: number; startTs: number } | null>(null);
  const lastMultRef = useRef(1);
  const betRef = useRef<SettledBet | null>(null);
  betRef.current = bet;
  const outcomeRef = useRef<BetOutcome | null>(null);
  outcomeRef.current = outcome;

  const validBet = parseValidGameBet(betAmount, displayBalance);

  /* خطوات الرهان — أسلوب منصات الألعاب: − / مبلغ الجولة / + */
  const betSteps = useMemo(() => {
    const min = game?.min_bet ?? 25;
    const max = Math.min(game?.max_bet ?? 2500, Math.max(min, displayBalance));
    const steps = [min, 50, 100, 250, 500, 1000, 2500].filter((v) => v >= min && v <= max);
    return steps.length ? Array.from(new Set(steps)) : [min];
  }, [game, displayBalance]);
  const stepIndex = betSteps.indexOf(validBet ?? NaN);
  const changeBet = (dir: 1 | -1) => {
    const cur = stepIndex >= 0 ? stepIndex : 0;
    const next = betSteps[Math.min(betSteps.length - 1, Math.max(0, cur + dir))];
    if (next != null) setBetAmount(String(next));
  };

  /* مسار الرحلة للعرض فقط: منحنى متسارع ثابت الشكل لكل الجولات. */
  const plot = useMemo(() => {
    const pad = 16;
    const w = Math.max(120, skySize.width - pad * 2);
    const h = Math.max(120, skySize.height - pad * 2);
    const points = Array.from({ length: 25 }, (_, index) => {
      const point = flightPoint(index / 24);
      return { x: pad + point.x * w, y: pad + point.y * h };
    });
    return {
      points,
      fullPath: points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' '),
    };
  }, [skySize]);

  const pointIndex = Math.max(0, Math.min(plot.points.length - 1, flightProgress * (plot.points.length - 1)));
  const idx0 = Math.floor(pointIndex);
  const idx1 = Math.min(plot.points.length - 1, idx0 + 1);
  const frac = pointIndex - idx0;
  const p0 = plot.points[idx0] ?? plot.points[0];
  const p1 = plot.points[idx1] ?? p0;
  const head = { x: p0.x + (p1.x - p0.x) * frac, y: p0.y + (p1.y - p0.y) * frac };
  const flownCount = idx0 + 1;
  const flownPath = [
    ...plot.points.slice(0, flownCount).map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`),
    flownCount > 1 || frac > 0 ? `L ${head.x.toFixed(1)} ${head.y.toFixed(1)}` : '',
  ].filter(Boolean).join(' ');

  /* استيفاءات Animated تقود الطيارة بسلاسة 60fps على المنحنى (بدون خطوات re-render) */
  const progressRange = plot.points.map((_, index) => index / (plot.points.length - 1));
  const planeX = flightAnim.interpolate({ inputRange: progressRange, outputRange: plot.points.map((p) => p.x - 16) });
  const planeY = flightAnim.interpolate({ inputRange: progressRange, outputRange: plot.points.map((p) => p.y - 16) });
  const planeRotate = flightAnim.interpolate({
    inputRange: progressRange,
    outputRange: plot.points.map((_, i) => {
      const a = plot.points[Math.max(0, i - 1)] ?? plot.points[0];
      const b = plot.points[i] ?? a;
      return `${Math.atan2(b.y - a.y, b.x - a.x) * (180 / Math.PI)}deg`;
    }),
  });
  const takeoffY = takeoffAnim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] });
  const takeoffScale = takeoffAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.68, 1.07, 1] });
  const takeoffOpacity = takeoffAnim.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] });
  /* لهب المحرك: يشتعل عند الإقلاع ثم يهدأ مع الصعود */
  const exhaustScale = exhaustAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.2, 1.25, 0.75] });
  const exhaustO = exhaustAnim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0.55] });
  /* غبار المدرج: يتوسع ويتلاشى */
  const dustScale = dustAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.2] });
  const dustO = dustAnim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.65, 0] });
  /* خطوط السرعة: تظهر بعد الإقلاع وتتحرك للخلف */
  const speedO = speedAnim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.75, 0.3] });
  const speedShift = speedAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -34] });
  /* ميلان الطيارة أثناء الإقلاع */
  const bankRotate = takeoffAnim.interpolate({ inputRange: [0, 0.6, 1], outputRange: ['8deg', '-6deg', '0deg'] });

  /* ===== محرك الجولة المباشرة ===== */

  const triggerWinEffects = useCallback(() => {
    if (reduceMotion) return;
    raysSpin.setValue(0);
    raysRepeatRef.current?.stop();
    raysRepeatRef.current = repeatAnimation(
      () => Animated.timing(raysSpin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }),
      () => raysSpin.setValue(0),
    );
    Animated.sequence([
      Animated.timing(winPulse, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(winPulse, { toValue: 0, speed: 14, bounciness: 10, useNativeDriver: true }),
    ]).start();
    Animated.timing(winFlash, { toValue: 1, duration: 200, useNativeDriver: true }).start(() => winFlash.setValue(0));
    chestPunch.setValue(0);
    Animated.sequence([
      Animated.timing(chestPunch, { toValue: 1, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(chestPunch, { toValue: 0, speed: 14, bounciness: 9, useNativeDriver: true }),
    ]).start();
    coinAnims.forEach((v) => v.setValue(0));
    Animated.stagger(70, coinAnims.map((v, i) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 680 + i * 45, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 1, useNativeDriver: true }),
    ]))).start();
  }, [reduceMotion, raysSpin, winPulse, winFlash, chestPunch, coinAnims]);

  /* إيقاف تكرار شعاعات الفوز عند إلغاء تركيب الشاشة */
  useEffect(() => () => raysRepeatRef.current?.stop(), []);

  const triggerCrashEffects = useCallback(() => {
    if (reduceMotion) return;
    crashFlash.setValue(0);
    Animated.sequence([
      Animated.timing(crashFlash, { toValue: 1, duration: 130, useNativeDriver: true }),
      Animated.timing(crashFlash, { toValue: 0, duration: 420, useNativeDriver: true }),
    ]).start();
    /* انهيار الطيارة: انكماش سريع ثم أشلاء متطايرة */
    fallAnim.setValue(0);
    Animated.timing(fallAnim, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    explosionPiecesRef.current = buildExplosionPieces();
    setExplosionKey((key) => key + 1);
    shakeX.setValue(0);
    Animated.sequence([
      Animated.timing(shakeX, { toValue: -1, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -0.6, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0.6, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }, [reduceMotion, crashFlash, fallAnim, shakeX]);

  /* تسوية الرهان لحظة العبور/السحب/الانهيار — PREVIEW-ONLY تسوية محلية؛ الإنتاج من الخادم */
  const [sessionKey, setSessionKey] = useState(0);
  const settleBetAt = useCallback((atMult: number) => {
    const current = betRef.current;
    if (!current || outcomeRef.current) return;
    const won = atMult >= current.target - 1e-9;
    /* بالإنتاج نعرض العائد المُسجَّل من الخادم كما هو؛ بالمعاينة نحسبه محلياً. */
    const payout = isPreview
      ? (won ? Math.round(current.amount * atMult) : 0)
      : (won ? current.payout : 0);
    const result: BetOutcome = { won, atMult, payout };
    outcomeRef.current = result;
    setOutcome(result);
    setSessionKey((k) => k + 1);
    if (isPreview) setPreviewWallet((w) => (w ?? 0) + payout);
    if (won) triggerWinEffects();
    if (!isPreview) void loadProfile().catch((error: unknown) => {
      globalThis.console.warn('[Wattar] Failed to refresh Coin balance after Aviator:', error);
    });
  }, [isPreview, loadProfile, triggerWinEffects]);

  /* تأكيد الرهان بفترة الانتظار — يحسم الجولة الآن (محلياً بالمعاينة، والخادم بالإنتاج). */
  const confirmBet = async () => {
    const amount = parseValidGameBet(betAmount, displayBalance);
    const target = Number(cashoutMult);
    if (amount === null || !Number.isFinite(target) || target <= 1 || bet || placingBet) return;
    if (target > maxMultiplier) {
      Alert.alert('مضاعف كبير', `أقصى مضاعف سحب هو ${maxMultiplier}x.`);
      return;
    }
    if (game && (amount < game.min_bet || amount > game.max_bet)) {
      Alert.alert('الرهان خارج الحدود', `الحد المسموح من ${game.min_bet.toLocaleString()} إلى ${game.max_bet.toLocaleString()} Coin.`);
      return;
    }
    setPlacingBet(true);
    setErrorMessage(null);
    try {
      let settled: SettledBet;
      if (isPreview) {
        /* PREVIEW-ONLY: تسوية محلية بنفس معادلة الخادم */
        const crash = previewCrashPoint(rtp, maxMultiplier);
        const autoWon = target < crash;
        settled = { amount, target, crash, autoWon, payout: autoWon ? Math.round(amount * target) : 0 };
        setPreviewWallet((w) => (w ?? 0) - amount);
      } else {
        const response = await callFunction<AviatorResponse>('game-aviator', {
          bet_amount: amount,
          auto_cashout_multiplier: target,
        }, newIdempotencyKey('game-aviator'));
        if (typeof response.is_win !== 'boolean' || !Number.isFinite(response.crash_point) || response.crash_point < 1) {
          throw new Error('لم تصل نتيجة الجولة بشكل صحيح.');
        }
        settled = {
          amount,
          target,
          crash: response.crash_point,
          autoWon: response.is_win,
          payout: response.is_win ? response.payout : 0,
        };
      }
      setBet(settled);
      setOutcome(null);
      outcomeRef.current = null;
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر تأكيد الرهان.');
    } finally {
      setPlacingBet(false);
    }
  };

  const cancelBet = () => {
    if (!bet || phase !== 'waiting') return;
    /* PREVIEW-ONLY: إرجاع محلي */
    if (isPreview) setPreviewWallet((w) => (w ?? 0) + bet.amount);
    setBet(null);
    setOutcome(null);
    outcomeRef.current = null;
  };

  /* السحب اليدوي أثناء الطيران — PREVIEW-ONLY فقط (الإنتاج يتطلب بروتوكول جولات من الخادم). */
  const manualCashout = () => {
    if (!isPreview || phase !== 'flying' || !bet || outcome) return;
    settleBetAt(lastMultRef.current);
  };

  /* بدء الطيران: نقطة الانهيار من تسوية الرهان إن وُجدت، وإلا توليد عرضي محلي. */
  const beginFlight = useCallback(() => {
    const point = betRef.current
      ? betRef.current.crash
      : previewCrashPoint(rtp, maxMultiplier); /* مشاهدة: عرض محلي بلا مال */
    crashRef.current = { point, startTs: Date.now() };
    lastMultRef.current = 1;
    lastRendered.current = 1;
    lastProgressRendered.current = 0;
    lastCountdownRendered.current = WAIT_SECONDS;
    lastRenderCommitTs.current = 0;
    setRoundCrash(null);
    setMultiplier(1);
    setFlightProgress(0);
    multAnim.setValue(1);
    flightAnim.setValue(0);
    takeoffAnim.setValue(0);
    exhaustAnim.setValue(0);
    dustAnim.setValue(0);
    runwayAnim.setValue(0);
    speedAnim.setValue(0);
    /* الرحلة المرئية مضمونة (≥2.6s) — الإقلاع والحركة يُشاهدان في كل جولة.
       نقطة الانهيار والدفع لا تتغيران: المضاعف يصل لنقطة الخادم/المحاكي في نهاية العرض. */
    const flightSeconds = visualFlightSeconds(point);
    Animated.timing(flightAnim, {
      toValue: 1,
      duration: flightSeconds * 1000,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
    if (!reduceMotion) {
      /* تسلسل الإقلاع: أضواء المدرج → غبار → ارتفاع الطيارة مع لهب محرك → خطوط سرعة */
      Animated.timing(runwayAnim, { toValue: 1, duration: 500, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      Animated.timing(dustAnim, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      Animated.timing(exhaustAnim, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      Animated.sequence([
        Animated.timing(takeoffAnim, { toValue: 0.7, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(takeoffAnim, { toValue: 1, speed: 13, bounciness: 6, useNativeDriver: true }),
      ]).start();
      Animated.timing(speedAnim, { toValue: 1, duration: 1400, delay: 380, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    } else {
      takeoffAnim.setValue(1);
      runwayAnim.setValue(1);
      exhaustAnim.setValue(1);
    }
    setPhase('flying');
  }, [multAnim, flightAnim, takeoffAnim, exhaustAnim, dustAnim, runwayAnim, speedAnim, reduceMotion, rtp, maxMultiplier]);

  /* حلقة الانتظار → الطيران → الانهيار → التكرار */
  useEffect(() => {
    if (phase === 'waiting') {
      const started = Date.now();
      setCountdown(WAIT_SECONDS);
      const iv = setInterval(() => {
        const left = WAIT_SECONDS - (Date.now() - started) / 1000;
        if (left <= 0) {
          clearInterval(iv);
          beginFlight();
        } else if (Math.abs(left - lastCountdownRendered.current) >= 0.1) {
          /* تكميم 0.1s: العرض toFixed(1) لا يتغير عندها أصلاً — تحديث أقل = رسم أقل */
          lastCountdownRendered.current = left;
          setCountdown(left);
        }
      }, 100);
      return () => clearInterval(iv);
    }
    if (phase === 'flying') {
      const iv = setInterval(() => {
        const state = crashRef.current;
        if (!state) return;
        const t = (Date.now() - state.startTs) / 1000;
        const ratio = Math.min(1, t / visualFlightSeconds(state.point));
        const m = visualMultiplier(state.point, ratio);
        const prevMult = lastMultRef.current;
        const current = betRef.current;
        /* الانهيار عند نقطة الخادم/المحاكي — بنهاية الرحلة المرئية */
        if (ratio >= 1 || (state.point > 1.01 && m >= state.point - 1e-9)) {
          lastMultRef.current = state.point;
          setMultiplier(state.point);
          lastProgressRendered.current = 1;
          setFlightProgress(1);
          crashRef.current = null;
          setRoundCrash(state.point);
          setCrashHistory((h) => [state.point, ...h].slice(0, 10));
          triggerCrashEffects();
          /* تسوية تلقائية عند العبور إن لم يسبقها سحب يدوي */
          if (current && !outcomeRef.current) settleBetAt(current.autoWon ? current.target : state.point);
          setPhase('crashed');
          return;
        }
        lastMultRef.current = m;
        /* سقف الرسم ~70ms: المضاعف/الذيل/الشارات إعادة رسم كاملة للشاشة — على الهاتف
           كل تحديث state يعيد بناء الشجرة الضخمة؛ منطق الانهيار والسحب التلقائي أعلاه
           يبقى دقيقاً كل tick بغض النظر عن الرسم، والطيارة نفسها 60fps عبر Animated */
        const nowTs = Date.now();
        const commitDue = nowTs - lastRenderCommitTs.current >= 70;
        if (commitDue && Math.abs(m - lastRendered.current) >= 0.01) {
          lastRenderCommitTs.current = nowTs;
          lastRendered.current = m;
          setMultiplier(m);
        }
        /* تكميم 0.04 (مع نفس السقف الزمني): حوالي 25 تحديثاً لكل رحلة بدل ~60/ثانية — الذيل يتقدم بخطوات غير محسوسة */
        if (commitDue && Math.abs(ratio - lastProgressRendered.current) >= 0.04) {
          lastProgressRendered.current = ratio;
          setFlightProgress(ratio);
        }
        /* عبور الهدف تلقائياً: ومضة فوز لحظة العبور */
        if (current && !outcomeRef.current && current.autoWon && prevMult < current.target && m >= current.target) {
          settleBetAt(current.target);
        }
      }, 60);
      return () => clearInterval(iv);
    }
    /* crashed: فاصل ثم جولة جديدة — الرهان يُفرَّغ بعد عرض النتيجة */
    const to = setTimeout(() => {
      setBet(null);
      betRef.current = null;
      outcomeRef.current = null;
      setOutcome(null);
      setRoundCrash(null);
      fallAnim.setValue(0);
      setPhase('waiting');
    }, CRASH_PAUSE_SECONDS * 1000);
    return () => clearTimeout(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, beginFlight, settleBetAt, triggerCrashEffects]);

  /* دوران أيقونة الطيارة أثناء الطيران (زر السحب) */
  useEffect(() => {
    if (phase !== 'flying' || reduceMotion) {
      launchSpin.setValue(0);
      return undefined;
    }
    const loop = repeatAnimation(
      () => Animated.timing(launchSpin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
      () => launchSpin.setValue(0),
    );
    return () => loop.stop();
  }, [phase, launchSpin, reduceMotion]);

  /* توهج المسار ينبض أثناء الطيران */
  useEffect(() => {
    if (phase !== 'flying' || reduceMotion) {
      glowPulse.setValue(0.35);
      return undefined;
    }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(glowPulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(glowPulse, { toValue: 0.35, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [phase, glowPulse, reduceMotion]);

  /* غيوم parallax تمر أثناء الطيران */
  useEffect(() => {
    if (phase !== 'flying' || reduceMotion) {
      cloudsAnim.setValue(0);
      return undefined;
    }
    cloudsAnim.setValue(0);
    const loop = repeatAnimation(
      () => Animated.timing(cloudsAnim, { toValue: 1, duration: 4200, easing: Easing.linear, useNativeDriver: true }),
      () => cloudsAnim.setValue(0),
    );
    return () => loop.stop();
  }, [phase, cloudsAnim, reduceMotion]);

  /* نبض عدّ الانتظار */
  useEffect(() => {
    if (phase !== 'waiting' || reduceMotion) {
      countdownPulse.setValue(0);
      return undefined;
    }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(countdownPulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(countdownPulse, { toValue: 0, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [phase, countdownPulse, reduceMotion]);

  /* خلفية ambient + تنفس الخزنة */
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ambient, { toValue: 1, duration: 2800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(ambient, { toValue: 0, duration: 2800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [ambient, reduceMotion]);
  useEffect(() => {
    if (reduceMotion) return undefined;
    const bob = repeatAnimation(() => Animated.sequence([
      Animated.timing(chestBob, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(chestBob, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => bob.stop();
  }, [chestBob, reduceMotion]);

  /* ===== الاشتقاقات البصرية ===== */
  const crashed = phase === 'crashed' && roundCrash !== null;
  const flying = phase === 'flying';
  const waiting = phase === 'waiting';
  const pathColor = crashed ? colors.danger : colors.gold;
  const launchRotate = launchSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const planeGlowOpacity = glowPulse.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.44] });
  const planeGlowScale = glowPulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.3] });
  const cabinetShakeX = shakeX.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] });
  const raysRotate = raysSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const winScale = winPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const chestBobY = chestBob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const chestPunchScale = chestPunch.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] });
  const countdownScale = countdownPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  /* انكماش الطيارة في لحظة الانفجار قبل ظهور الأشلاء */
  const fallScale = fallAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] });
  const fallRotate = fallAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-28deg'] });
  const fallOpacity = fallAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.5, 0] });

  /* لون المضاعف يتصاعد مع القوة */
  const multColor = crashed
    ? colors.danger
    : multiplier >= 5 ? '#FF7A3C' : multiplier >= 2 ? colors.gold : '#FFE9A8';

  const canConfirmBet = waiting && !bet && validBet !== null && !placingBet;
  const manualAvailable = isPreview && flying && bet !== null && outcome === null;

  const statusMain = waiting
    ? (bet ? `رهانك مقفل — الإقلاع خلال ${countdown.toFixed(1)}s` : `الجولة القادمة خلال ${countdown.toFixed(1)}s`)
    : flying
      ? `الرحلة جارية… ${multiplier.toFixed(2)}x`
      : roundCrash !== null
        ? `انفجرت عند ${roundCrash.toFixed(2)}x`
        : 'جاهزة للإقلاع';
  const statusSub = outcome
    ? (outcome.won ? `سُحبت عند ${outcome.atMult.toFixed(2)}x — +${outcome.payout.toLocaleString()} Coin` : `خسرت رهانك عند ${outcome.atMult.toFixed(2)}x`)
    : bet && !bet.autoWon && (flying || crashed)
      ? 'انهارت قبل هدفك'
      : bet && bet.autoWon && crashed
        ? `سحب تلقائي عند ${bet.target.toFixed(2)}x`
        : waiting && !bet ? 'ضع رهانك قبل الإقلاع — أو شاهد مجاناً' : null;
  const statusColor = crashed && !outcome ? colors.danger : outcome?.won ? colors.gold : colors.textSecondary;

  const explosionPos = {
    x: Math.min(Math.max(head.x, 72), Math.max(72, skySize.width - 72)),
    y: Math.min(Math.max(head.y, 64), Math.max(64, skySize.height - 64)),
  };

  return (
    <Screen style={styles.screen}>
      <StatusBar style="light" />
      {/* خلفية ambient — القاعدة دائماً والتزيين بعد استقرار انتقال التنقل */}
      <View style={[StyleSheet.absoluteFill, styles.ambWrap]} pointerEvents="none">
        <LinearGradient colors={['#1B0A33', '#2B1152', '#140726']} style={StyleSheet.absoluteFill} />
        {decorReady ? (
          <>
            <LinearGradient colors={['rgba(233,180,90,0.32)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamL} />
            <LinearGradient colors={['rgba(233,180,90,0.32)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamR} />
            <LinearGradient colors={['rgba(244,189,85,0.16)', 'rgba(244,189,85,0)']} style={styles.ambGlowGold} />
            <LinearGradient colors={['rgba(169,71,245,0.26)', 'rgba(169,71,245,0)']} style={styles.ambGlowPurple} />
            <LinearGradient colors={['rgba(169,71,245,0)', 'rgba(169,71,245,0.22)', 'rgba(244,189,85,0.08)']} style={styles.floorGlow} />
            {SKY_SPARKLES.map((p, i) => (
              <View key={i} style={[styles.sparkle, { top: p.t, left: p.l, backgroundColor: i % 2 ? 'rgba(244,189,85,0.6)' : 'rgba(230,210,255,0.5)' }]} />
            ))}
            <AmbientIcon anim={ambient} name="planeGlider" size={26} style={{ top: '10%', right: 14 }} />
            <AmbientIcon anim={ambient} name="gem" size={20} style={{ top: '24%', left: 12 }} flip />
            <AmbientIcon anim={ambient} name="slotsCoin" size={20} style={{ top: '46%', right: 12 }} />
            <AmbientIcon anim={ambient} name="slotsStar" size={18} style={{ top: '60%', left: 14 }} flip />
            <AmbientIcon anim={ambient} name="slotsLuckyCoin" size={22} style={{ top: '78%', right: 16 }} />
          </>
        ) : null}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'الطيارة المباشرة'}
            subtitle="جولات حية لا تتوقف — شاهد مجاناً أو ضع رهانك قبل الإقلاع واسحب قبل الانفجار."
            balance={displayBalance}
            accent={colors.gold}
            badge={`أقصى سحب ${maxMultiplier}x`}
          />
        </Reveal>

        {/* شريط آخر نقاط الانهيار — chips حية */}
        <Reveal index={1}>
          <View style={styles.historyStrip}>
            <AppText variant="micro" color={colors.textMuted}>آخر الجولات</AppText>
            <View style={styles.historyChips}>
              {crashHistory.length === 0 ? (
                <AppText variant="micro" color={colors.textMuted}>الجولة الأولى تبدأ الآن…</AppText>
              ) : crashHistory.map((m, i) => {
                const c = crashChipColor(m);
                return (
                  <View key={`${i}-${m}`} style={[styles.historyChip, { backgroundColor: c.bg, borderColor: c.border, opacity: 1 - i * 0.07 }]}>
                    <AppText variant="micro" color={c.text}>{m.toFixed(2)}x</AppText>
                  </View>
                );
              })}
            </View>
          </View>
        </Reveal>

        <Reveal index={2}>
          <View style={cab.outer}>
            {crashed ? <View style={[cab.outerGlow, styles.outerGlowDanger]} pointerEvents="none" /> : outcome?.won ? <View style={cab.outerGlow} pointerEvents="none" /> : null}
            <Animated.View style={[cab.metal, { transform: [{ translateX: cabinetShakeX }] }]}>
              <LinearGradient colors={['#FFE9A8', '#EDBD55', '#A97621', '#D9A63C', '#FFE9A8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
              <View style={cab.body}>
                <LinearGradient colors={['#2A1148', '#150826']} style={StyleSheet.absoluteFill} pointerEvents="none" />
                <LinearGradient colors={gradients.gloss} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={cab.gloss} pointerEvents="none" />

                {/* شريط أقصى سحب — تاج + نص بوسط اللوحة الذهبية */}
                <View style={cab.topBar}>
                  <LinearGradient colors={['#FFF0BC', '#F2C660', '#C98A2B']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
                  <LinearGradient colors={['rgba(255,255,255,0.6)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={cab.topBarGloss} pointerEvents="none" />
                  <View style={cab.topBarInner}>
                    <Icon3D name="slotsCrownBig" size={24} />
                    <View style={{ alignItems: 'center', flex: 1 }}>
                      <AppText variant="micro" color={colors.inkGold}>أقصى سحب</AppText>
                      <AppText variant="title" color={colors.inkGold}>{maxMultiplier.toLocaleString()}x</AppText>
                    </View>
                    <Icon3D name="slotsCrownBig" size={24} style={{ opacity: 0.85 }} />
                  </View>
                </View>

                {/* سماء الطيران */}
                <View
                  style={styles.sky}
                  onLayout={(event) => {
                    const { width, height } = event.nativeEvent.layout;
                    setSkySize((current) => (
                      Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1
                        ? current
                        : { width, height }
                    ));
                  }}
                >
                  <LinearGradient colors={['#241040', '#160A2B', '#1E0C38']} style={StyleSheet.absoluteFill} />
                  {/* شبكة رادار */}
                  <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    {[0, 1, 2, 3].map((line) => (
                      <View key={`h-${line}`} style={[styles.gridLine, { top: 32 + line * 52 }]} />
                    ))}
                    {[1, 2, 3].map((line) => (
                      <View key={`v-${line}`} style={[styles.gridVertical, { left: `${line * 25}%` }]} />
                    ))}
                  </View>
                  {SKY_SPARKLES.map((p, i) => (
                    <View key={`s-${i}`} style={[styles.skySparkle, { top: p.t, left: p.l }]} pointerEvents="none" />
                  ))}
                  <LinearGradient colors={['rgba(169,71,245,0)', 'rgba(169,71,245,0.2)']} style={styles.skyFloor} pointerEvents="none" />

                  {/* غيوم parallax — أثناء الطيران فقط */}
                  {flying ? (
                    <View style={StyleSheet.absoluteFill} pointerEvents="none">
                      <Cloud anim={cloudsAnim} size={54} top={36} duration={4200} opacity={0.10} />
                      <Cloud anim={cloudsAnim} size={38} top={110} duration={4200} opacity={0.08} />
                      <Cloud anim={cloudsAnim} size={70} top={170} duration={4200} opacity={0.07} />
                    </View>
                  ) : null}

                  {/* أضواء المدرج تضيء بتتابع + غبار الإقلاع */}
                  {flying || crashed ? (
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                      {Array.from({ length: 5 }).map((_, i) => {
                        const light = runwayAnim.interpolate({
                          inputRange: [i * 0.13, i * 0.13 + 0.22, 1],
                          outputRange: [0.15, 1, 0.45],
                        });
                        return (
                          <Animated.View
                            key={`rw-${i}`}
                            style={[
                              styles.runwayLight,
                              { left: 26 + i * 46, bottom: 16, opacity: light },
                            ]}
                          />
                        );
                      })}
                      <Animated.View
                        style={[
                          styles.takeoffDust,
                          { left: 22, bottom: 10, opacity: dustO, transform: [{ scale: dustScale }] },
                        ]}
                      />
                    </View>
                  ) : null}

                  <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                    <Path d={plot.fullPath} stroke="rgba(220,190,120,0.28)" strokeWidth={1.5} strokeDasharray="5 7" fill="none" />
                    {flying || crashed ? (
                      <Path d={flownPath} stroke={crashed ? 'rgba(255,90,90,0.25)' : 'rgba(244,189,85,0.3)'} strokeWidth={9} strokeLinecap="round" fill="none" />
                    ) : null}
                    {flying || crashed ? (
                      <Path d={flownPath} stroke={pathColor} strokeWidth={3.5} strokeLinecap="round" fill="none" />
                    ) : null}
                  </Svg>

                  {/* وميض الانهيار الأحمر */}
                  {crashed ? (
                    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: crashFlash }]}>
                      <LinearGradient colors={['rgba(255,70,70,0.45)', 'rgba(255,70,70,0)']} start={{ x: 0.5, y: 1 }} end={{ x: 0.5, y: 0 }} style={StyleSheet.absoluteFill} />
                    </Animated.View>
                  ) : null}
                  {/* وميض الفوز الذهبي */}
                  {outcome?.won ? (
                    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: winFlash }]}>
                      <LinearGradient colors={['rgba(255,224,130,0.4)', 'rgba(255,224,130,0)']} start={{ x: 0.5, y: 1 }} end={{ x: 0.5, y: 0 }} style={StyleSheet.absoluteFill} />
                    </Animated.View>
                  ) : null}

                  {/* شعاعات الفوز */}
                  {outcome?.won ? (
                    <Animated.View pointerEvents="none" style={[styles.raysWrap, { transform: [{ rotate: raysRotate }] }]}>
                      {Array.from({ length: 12 }).map((_, i) => (
                        <LinearGradient
                          key={i}
                          colors={['rgba(244,189,85,0.28)', 'rgba(244,189,85,0)']}
                          style={[styles.ray, { transform: [{ rotate: `${i * 30}deg` }] }]
                          }
                          pointerEvents="none"
                        />
                      ))}
                    </Animated.View>
                  ) : null}

                  {/* الطيارة: إقلاع انسيابي → طيران ناعم على المنحنى → انفجار أشلاء */}
                  {flying || crashed ? (
                    <View style={StyleSheet.absoluteFill} pointerEvents="none">
                      {/* أثر المحرك: نقاط تتبع المسار خلف الطيارة */}
                      {flying && !reduceMotion ? Array.from({ length: 4 }).map((_, i) => {
                        const trail = plot.points[Math.max(0, flownCount - 3 - i * 3)] ?? head;
                        return (
                          <View
                            key={`t-${i}`}
                            style={[styles.trailDot, { left: trail.x - 3, top: trail.y - 3, opacity: 0.5 - i * 0.11 }]}
                          />
                        );
                      }) : null}
                      {flying ? (
                        <Animated.View
                          style={[styles.planeGlow, { left: head.x - 21, top: head.y - 21, opacity: planeGlowOpacity, transform: [{ scale: planeGlowScale }] }]}
                        />
                      ) : null}
                      {/* الطبقة الخارجية: تتبع المنحنى بـ60fps عبر Animated.Value */}
                      <Animated.View
                        style={[
                          styles.planeFollower,
                          { transform: [{ translateX: planeX }, { translateY: planeY }] },
                        ]}
                      >
                        {/* الطبقة الداخلية: إقلاع متدرج + دوران + انكماش عند الانفجار */}
                        <Animated.View
                          style={[
                            styles.planeBody,
                            {
                              opacity: crashed ? fallOpacity : takeoffOpacity,
                              transform: crashed
                                ? [{ scale: fallScale }, { rotate: fallRotate }]
                                : [{ translateY: takeoffY }, { scale: takeoffScale }, { rotate: planeRotate }, { rotate: bankRotate }],
                            },
                          ]}
                        >
                          <View style={styles.planeHalo} pointerEvents="none" />
                          {/* لهب المحرك + خطوط السرعة + ميلان ديناميكي */}
                          <Animated.View
                            pointerEvents="none"
                            style={[styles.exhaust, { opacity: exhaustO, transform: [{ scale: exhaustScale }, { rotate: '180deg' }] }]}
                          >
                            <LinearGradient colors={['#FFF3D6', '#FFB347', 'rgba(255,90,60,0)']} style={StyleSheet.absoluteFill} />
                          </Animated.View>
                          {!reduceMotion ? [0, 1, 2].map((line) => (
                            <Animated.View
                              key={`spd-${line}`}
                              pointerEvents="none"
                              style={[styles.speedLine, { top: 18 + line * 8, opacity: speedO, transform: [{ translateX: speedShift }] }]}
                            />
                          )) : null}
                          <Icon3D name="planeJet" size={40} />
                        </Animated.View>
                      </Animated.View>
                    </View>
                  ) : waiting ? (
                    <Animated.View pointerEvents="none" style={[styles.runwayPlane, { transform: [{ translateY: chestBobY }] }]}>
                      <Icon3D name="planePropeller" size={44} />
                    </Animated.View>
                  ) : null}

                  {/* انفجار: كرة نار + موجة صدمة + 21 قطعة متطايرة */}
                  {crashed ? (
                    <View pointerEvents="none" style={[styles.explosionAnchor, { left: explosionPos.x, top: explosionPos.y }]}>
                      <PlaneExplosion key={explosionKey} pieces={explosionPiecesRef.current} reduceMotion={reduceMotion} />
                    </View>
                  ) : null}

                  {/* مركز السماء: عدّ انتظار / مضاعف حي / نتيجة انهيار */}
                  {waiting ? (
                    <Animated.View style={[styles.readout, { transform: [{ scale: countdownScale }] }]}>
                      <AppText variant="micro" color={colors.textSecondary} align="center">الإقلاع خلال</AppText>
                      <AppText variant="display" color={colors.gold} align="center" style={styles.countdownText}>
                        {countdown.toFixed(1)}s
                      </AppText>
                      <AppText variant="caption" color={colors.textMuted} align="center">
                        {bet ? 'رهانك مقفل لهذه الجولة' : 'ضع رهانك قبل الإقلاع'}
                      </AppText>
                    </Animated.View>
                  ) : (
                    <Animated.View style={[styles.readout, outcome?.won ? { transform: [{ scale: winScale }] } : null]}>
                      <AppText variant="micro" color={colors.textSecondary} align="center">المضاعف الحالي</AppText>
                      <AppText variant="display" color={multColor} align="center" style={styles.multiplier}>
                        {(crashed && roundCrash !== null ? roundCrash : multiplier).toFixed(2)}x
                      </AppText>
                      {crashed && roundCrash !== null ? (
                        <View style={styles.crashBadge}>
                          <AppText variant="micro" color="#FFB4B4">انفجرت!</AppText>
                        </View>
                      ) : null}
                    </Animated.View>
                  )}
                </View>

                {/* شريط الحالة + الخزنة */}
                <View style={styles.messageStrip} pointerEvents="none">
                  <Animated.View style={[styles.stripChest, { transform: [{ translateY: chestBobY }, { scale: chestPunchScale }] }]}>
                    <Icon3D name="slotsChestOpen" size={30} />
                    {coinAnims.map((v, i) => <CoinFly key={i} anim={v} index={i} />)}
                  </Animated.View>
                  <View style={{ flex: 1, alignItems: 'flex-end', gap: 1 }}>
                    <AppText variant="label" color={statusColor} numberOfLines={1}>{statusMain}</AppText>
                    {statusSub ? <AppText variant="micro" color={colors.textMuted} numberOfLines={1}>{statusSub}</AppText> : null}
                  </View>
                </View>

                {/* منصة التحكم: تتغير مع طور الجولة */}
                <View style={styles.deckCol}>
                  {waiting ? (
                    bet ? (
                      <View style={styles.betLockedRow}>
                        <View style={styles.betLockedChip}>
                          <Icon3D name="slotsLuckyCoin" size={18} />
                          <AppText variant="micro" color={colors.gold}>
                            رهانك {bet.amount.toLocaleString()} عند {bet.target.toFixed(2)}x
                          </AppText>
                        </View>
                        <Pressable
                          onPress={cancelBet}
                          accessibilityRole="button"
                          accessibilityLabel="إلغاء الرهان"
                          style={({ pressed }) => [styles.cancelBtn, pressed && { opacity: 0.7 }]}
                        >
                          <X size={15} color="#FF9B9B" />
                          <AppText variant="micro" color="#FF9B9B">إلغاء</AppText>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.deckRow}>
                        <View style={styles.stepper}>
                          <Pressable
                            onPress={() => changeBet(-1)}
                            accessibilityRole="button"
                            accessibilityLabel="تقليل الرهان"
                            style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                          >
                            <Minus size={17} color={colors.gold} />
                          </Pressable>
                          <View style={styles.stepValue}>
                            <AppText variant="micro" color={colors.textMuted}>الرهان</AppText>
                            <AppText variant="title" color={colors.gold}>{(validBet ?? 0).toLocaleString()}</AppText>
                          </View>
                          <Pressable
                            onPress={() => changeBet(1)}
                            accessibilityRole="button"
                            accessibilityLabel="زيادة الرهان"
                            style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                          >
                            <Plus size={17} color={colors.gold} />
                          </Pressable>
                        </View>
                        <Pressable
                          onPress={() => void confirmBet()}
                          disabled={!canConfirmBet}
                          accessibilityRole="button"
                          accessibilityLabel="تأكيد الرهان"
                          style={({ pressed }) => [styles.confirmBtn, !canConfirmBet && styles.btnOff, pressed && { opacity: 0.85 }]}
                        >
                          <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                          <AppText variant="label" color={colors.inkGold}>{placingBet ? 'جارٍ التأكيد…' : 'ضع الرهان'}</AppText>
                        </Pressable>
                      </View>
                    )
                  ) : null}

                  {flying ? (
                    <Pressable
                      onPress={manualCashout}
                      disabled={!manualAvailable}
                      accessibilityRole="button"
                      accessibilityLabel="سحب الآن"
                      style={({ pressed }) => [styles.cashoutBtn, !manualAvailable && styles.btnOff, pressed && { opacity: 0.85 }]}
                    >
                      <LinearGradient colors={['#FFF0BC', '#F2C660', '#C98A2B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                      <Animated.View style={{ transform: [{ rotate: launchRotate }], opacity: 0.9 }}>
                        <Icon3D name="planeJet" size={22} />
                      </Animated.View>
                      <View style={{ alignItems: 'center' }}>
                        <AppText variant="label" color={colors.inkGold}>
                          {manualAvailable ? 'سحب الآن' : 'رهانك في الرحلة'}
                        </AppText>
                        {manualAvailable ? (
                          <AppText variant="micro" color={colors.inkGold}>
                            عند {multiplier.toFixed(2)}x — +{Math.round((bet?.amount ?? 0) * multiplier).toLocaleString()} Coin
                          </AppText>
                        ) : null}
                      </View>
                    </Pressable>
                  ) : null}

                  {crashed ? (
                    <View style={[styles.roundResultRow, outcome?.won ? styles.roundResultWin : outcome ? styles.roundResultLose : null]}>
                      <AppText variant="label" color={outcome ? (outcome.won ? colors.gold : '#FF9B9B') : colors.textSecondary}>
                        {outcome
                          ? (outcome.won ? `ربحت +${outcome.payout.toLocaleString()} Coin` : 'خسر الرهان — الجولة القادمة قريباً')
                          : 'جولة بلا رهان — الجولة القادمة قريباً'}
                      </AppText>
                    </View>
                  ) : null}
                </View>

                {/* السحب التلقائي: حقل + اختصارات */}
                <View style={styles.cashoutBlock}>
                  <View style={styles.inputHeading}>
                    <AppText variant="label" color={colors.text}>هدف السحب التلقائي (x)</AppText>
                  </View>
                  <TextInput
                    style={styles.input}
                    value={cashoutMult}
                    onChangeText={setCashoutMult}
                    keyboardType="decimal-pad"
                    placeholder="2.0"
                    placeholderTextColor={colors.textMuted}
                    editable={!placingBet}
                    accessibilityLabel="مضاعف السحب التلقائي"
                  />
                  <View style={styles.presetRow}>
                    {['1.5', '2', '3', '5'].map((preset) => {
                      const active = cashoutMult === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => setCashoutMult(preset)}
                          disabled={placingBet}
                          accessibilityRole="button"
                          accessibilityLabel={`هدف السحب ${preset}x`}
                          style={[styles.presetChip, active && styles.presetChipActive, placingBet && { opacity: 0.5 }]}
                        >
                          <AppText variant="micro" color={active ? colors.inkGold : colors.gold}>{preset}x</AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                  {errorMessage ? <AppText variant="micro" color={colors.danger} align="right">{errorMessage}</AppText> : null}
                </View>
              </View>
            </Animated.View>
          </View>
        </Reveal>

        <Reveal index={3}>
          <GameHistoryCard gameType="aviator" refreshKey={sessionKey} />
        </Reveal>
      </ScrollView>
    </Screen>
  );
}

/* أنماط المقصورة — بادئة cab تتجنب التعارض مع كائن console العام */
const cab = StyleSheet.create({
  outer: {
    alignItems: 'center',
    paddingVertical: space.xs,
  },
  outerGlow: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -6,
    right: -6,
    borderRadius: radius.xl + 6,
    backgroundColor: colors.goldGlow,
    opacity: 0.55,
  },
  metal: {
    width: '100%',
    borderRadius: 34,
    padding: 10,
    overflow: 'hidden',
    shadowColor: colors.gold,
    shadowOpacity: 0.45,
    shadowRadius: 26,
    elevation: 14,
  },
  body: {
    borderRadius: 26,
    overflow: 'hidden',
    paddingTop: space.sm + 4,
    paddingBottom: space.sm + 4,
    paddingHorizontal: space.sm + 4,
    backgroundColor: '#160A2B',
  },
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: 90, opacity: 0.4 },
  topBar: {
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFF3D6',
    marginBottom: space.sm,
    shadowColor: colors.gold,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 6,
  },
  topBarInner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 10,
    paddingHorizontal: space.md,
  },
  topBarGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '52%' },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  ambWrap: { overflow: 'hidden' },
  beamL: { position: 'absolute', top: -90, left: -70, width: 210, height: 420, transform: [{ rotate: '20deg' }], borderRadius: 110 },
  beamR: { position: 'absolute', top: -90, right: -70, width: 210, height: 420, transform: [{ rotate: '-20deg' }], borderRadius: 110 },
  floorGlow: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 150 },
  sparkle: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
  ambGlowGold: { position: 'absolute', top: -60, left: -70, width: 260, height: 260, borderRadius: 130 },
  ambGlowPurple: { position: 'absolute', bottom: 40, right: -80, width: 320, height: 320, borderRadius: 160 },
  ambIcon: { position: 'absolute' },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  historyStrip: {
    gap: space.xs,
    paddingVertical: space.xs,
  },
  historyChips: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  historyChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  sky: {
    minHeight: 236,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'rgba(122,75,200,0.65)',
    backgroundColor: '#160A2B',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  gridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(122,75,200,0.28)' },
  gridVertical: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(122,75,200,0.28)' },
  skySparkle: { position: 'absolute', width: 3, height: 3, borderRadius: 1.5, backgroundColor: 'rgba(230,210,255,0.5)' },
  skyFloor: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 40 },
  planeFollower: { position: 'absolute', left: 0, top: 0, zIndex: 5 },
  planeBody: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  planeHalo: {
    position: 'absolute', width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,240,200,0.22)', shadowColor: '#FFE9A8', shadowOpacity: 0.8, shadowRadius: 16,
  },
  exhaust: {
    position: 'absolute', left: 2, top: 17, width: 26, height: 8,
    borderRadius: 5, shadowColor: '#FF9C3C', shadowOpacity: 1, shadowRadius: 12,
  },
  speedLine: {
    position: 'absolute', left: -26, width: 24, height: 1.5, borderRadius: 1,
    backgroundColor: 'rgba(255,240,200,0.8)',
  },
  runwayLight: {
    position: 'absolute', width: 6, height: 6, borderRadius: 3,
    backgroundColor: '#FFE9A8', shadowColor: '#F4BD55', shadowOpacity: 1, shadowRadius: 8,
  },
  takeoffDust: {
    position: 'absolute', width: 48, height: 20, borderRadius: 24,
    backgroundColor: 'rgba(200,180,230,0.42)',
  },
  explosionAnchor: { position: 'absolute', zIndex: 5 },
  explosionRoot: { width: 0, height: 0, alignItems: 'center', justifyContent: 'center' },
  fireball: {
    position: 'absolute', width: 56, height: 56, marginLeft: -28, marginTop: -28,
    borderRadius: 28, overflow: 'hidden', shadowColor: '#FF7A3C', shadowOpacity: 0.9, shadowRadius: 22, elevation: 14,
  },
  fireballGradient: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 28 },
  fireballCore: {
    position: 'absolute', left: 16, top: 16, width: 24, height: 24, borderRadius: 12,
    backgroundColor: 'rgba(255,246,200,0.9)', shadowColor: '#FFF3D6', shadowOpacity: 1, shadowRadius: 14,
  },
  shockRing: {
    position: 'absolute', width: 52, height: 52, marginLeft: -26, marginTop: -26,
    borderRadius: 26, borderWidth: 3, borderColor: 'rgba(255,196,110,0.95)',
  },
  debris: { position: 'absolute', width: 16, height: 16, marginLeft: -8, marginTop: -8 },
  smokePuff: { width: 16, height: 16, borderRadius: 8 },
  runwayPlane: { position: 'absolute', bottom: 14, left: 26, opacity: 0.9 },
  planeGlow: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(244,189,85,0.55)',
    zIndex: 1,
  },
  trailDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,236,190,0.8)',
    zIndex: 1,
  },
  raysWrap: { position: 'absolute', width: 480, height: 480, alignItems: 'center', justifyContent: 'center' },
  ray: { position: 'absolute', width: 34, height: 240, top: -120 },
  readout: {
    position: 'absolute', top: 12, left: 0, right: 0,
    alignItems: 'center', gap: 2, zIndex: 2, paddingHorizontal: space.lg,
  },
  multiplier: { fontSize: 38, lineHeight: 44, textShadowColor: 'rgba(244,189,85,0.55)', textShadowRadius: 18 },
  countdownText: { fontSize: 38, lineHeight: 44, textShadowColor: 'rgba(244,189,85,0.5)', textShadowRadius: 16 },
  crashBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,70,70,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,120,120,0.5)',
  },
  messageStrip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
    paddingVertical: 6,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(122,75,200,0.45)',
  },
  stripChest: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  coinFly: { position: 'absolute', left: 12, top: 12 },
  deckCol: { gap: space.sm, marginTop: space.sm + 2 },
  deckRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.md,
  },
  stepper: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    padding: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderWidth: 1,
    borderColor: 'rgba(122,75,200,0.55)',
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(122,75,200,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(200,160,255,0.45)',
  },
  stepValue: { flex: 1, alignItems: 'center', gap: 0 },
  confirmBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: '#8A5A16',
    shadowColor: colors.gold,
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 10,
  },
  cashoutBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 62,
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: '#8A5A16',
    shadowColor: colors.gold,
    shadowOpacity: 0.8,
    shadowRadius: 22,
    elevation: 14,
  },
  betLockedRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.sm,
  },
  betLockedChip: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(244,189,85,0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(244,189,85,0.55)',
  },
  cancelBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,90,90,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,120,120,0.45)',
  },
  roundResultRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(122,75,200,0.45)',
  },
  roundResultWin: {
    backgroundColor: 'rgba(244,189,85,0.14)',
    borderColor: 'rgba(244,189,85,0.55)',
  },
  roundResultLose: {
    backgroundColor: 'rgba(255,70,70,0.10)',
    borderColor: 'rgba(255,120,120,0.4)',
  },
  btnOff: { opacity: 0.45 },
  cashoutBlock: { gap: space.sm, marginTop: space.sm + 2 },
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
    borderColor: 'rgba(122,75,200,0.55)',
    backgroundColor: 'rgba(0,0,0,0.38)',
    color: colors.gold,
    fontFamily: fonts.black,
    fontSize: 20,
    textAlign: 'center',
    paddingHorizontal: space.md,
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  presetChip: {
    flexBasis: '23%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.goldSoft,
  },
  presetChipActive: { borderColor: colors.goldEdge, backgroundColor: '#4A3210' },
  outerGlowDanger: { backgroundColor: 'rgba(255,90,90,0.35)' },
});
