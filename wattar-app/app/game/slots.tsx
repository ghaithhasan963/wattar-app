/**
 * Wattar — Slots 4x4
 * النتيجة من الخادم فقط؛ العميل يعرض ولا يقرر.
 * التصميم: خزانة ماكينة سلوتس بريميوم (إطار ذهبي، مصابيح نيون، عمود جانبي، بكرات زجاجية).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDeferredMount } from '@/lib/useDeferredMount';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Minus, Plus, RotateCw, Zap } from 'lucide-react-native';
import { AppText, Card, Icon3D, Reveal, Screen } from '@/components/ui';
import type { Icon3DName } from '@/components/ui';
import { parseValidGameBet } from '@/components/GameBetControl';
import { GameHeader } from '@/components/GameHeader';
import { GameHistoryCard, GameOddsCard, GameTestModeRow } from '@/components/GamePanels';
import { usePublicGames } from '@/hooks/usePublicGames';
import { callFunction } from '@/lib/supabase';
import { repeatAnimation, type RepeatHandle } from '@/lib/repeatingAnimation';
import { useAuthStore } from '@/store/auth';
import { DEFAULT_SLOTS_PAYLINES, formatPercent, newIdempotencyKey, toSlotsConfig } from '@/lib/gameConfig';
import { colors, fonts, gradients, radius, shadow, space } from '@/lib/theme';
import { usePreferencesStore } from '@/store/preferences';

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
/* أدنى زمن لف محسوس — حتى لا تومض الجولة ولو جاء رد الخادم فوراً */
const MIN_SPIN_MS = 800;
const DEFAULT_GRID = [
  ['🍋', '🍇', '🍀', '🔷'],
  ['🍒', '🔔', '🍋', '🍇'],
  ['⭐', '🍀', '💎', '🍋'],
  ['🍇', '🔷', '🍒', '🍀'],
];

/* ربط رموز الخادم (إيموجي) بأيقونات SVG 3D — عرض فقط، لا يغيّر النتيجة. */
const SLOT_SYMBOL_ICONS: Record<string, Icon3DName> = {
  '🍒': 'slotsCherries',
  '🔔': 'slotsBellGold',
  '⭐': 'slotsStar',
  '💎': 'gem',
  '🃏': 'slotsWild',
  '🍋': 'slotsOrange',
  '🍇': 'slotsGrapes',
  '🍀': 'slotsClover',
  '🔷': 'slotsDiamond',
};
const COIN_BURST_COUNT = 7;
const BIG_WIN_MULTIPLIER = 15;

/* مواضع اللمعات بالخلفية ambient */
const SPARKLE_POS: Array<{ t: `${number}%`; l: `${number}%` }> = [
  { t: '12%', l: '18%' }, { t: '9%', l: '72%' }, { t: '30%', l: '7%' }, { t: '26%', l: '89%' },
  { t: '48%', l: '12%' }, { t: '52%', l: '84%' }, { t: '68%', l: '20%' }, { t: '76%', l: '80%' },
];

/* تدرّج ندرة الرموز — كل مستوى لأنيميشن أقوى من الذي قبله */
type Rarity = 'common' | 'good' | 'premium' | 'legendary';
const RARITY_OF: Record<string, Rarity> = {
  '🍒': 'common', '🍋': 'common', '🍇': 'common', '🍀': 'common',
  '🔔': 'good', '⭐': 'premium', '💎': 'premium', '🃏': 'legendary',
};
const rarityOf = (symbol: string): Rarity => RARITY_OF[symbol] ?? 'common';
/* حجم الرمز داخل الخلية يكبر مع الندرة حتى في السكوت */
const RARITY_FILL: Record<Rarity, number> = { common: 0.72, good: 0.75, premium: 0.79, legendary: 0.84 };

/* مسار بخطوط مستديرة الزوايا عبر مراكز الخلايا الفائزة */
function roundedPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]; const prev = pts[i - 1]; const next = pts[i + 1];
    const v1 = { x: p.x - prev.x, y: p.y - prev.y }; const l1 = Math.hypot(v1.x, v1.y) || 1;
    const v2 = { x: next.x - p.x, y: next.y - p.y }; const l2 = Math.hypot(v2.x, v2.y) || 1;
    const r = Math.min(16, l1 / 2, l2 / 2);
    const pA = { x: p.x - (v1.x / l1) * r, y: p.y - (v1.y / l1) * r };
    const pB = { x: p.x + (v2.x / l2) * r, y: p.y + (v2.y / l2) * r };
    d += ` L ${pA.x} ${pA.y} Q ${p.x} ${p.y} ${pB.x} ${pB.y}`;
  }
  d += ` L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
  return d;
}

/* شريط بكرة واقعي: يبدأ على الشاشة الحالية (بالنهاية)، حشوات عشوائية، والنتيجة بالأعلى —
   مع المدى [-رحلة, 0] تبدأ البكرات مرسومة على الشاشة الحالية وتسقط نزولاً لتتوقف على النتيجة تماماً */
function spinStrip(
  pool: ReadonlyArray<string>,
  currentColumn: ReadonlyArray<string>,
  finalColumn: ReadonlyArray<string>,
  length: number,
): string[] {
  const symbols = pool.length > 0 ? pool : ['🍋'];
  const fillCount = Math.max(0, length - currentColumn.length - finalColumn.length);
  const fill: string[] = [];
  for (let i = 0; i < fillCount; i += 1) fill.push(symbols[Math.floor(Math.random() * symbols.length)]);
  return [...finalColumn, ...fill, ...currentColumn];
}

/* ===== PREVIEW-ONLY: محاكي لف واقعي — بكرات موزونة + Wild يكمّل + 10 خطوط + نثار (يُحذف قبل أي التزام) ===== */
const WILD = '🃏';
/* ثقل كل رمز على البكرة: العادية شائعة والمميزة (⭐💎🃏) نادرة جداً */
const PREVIEW_WEIGHTS: Array<[string, number]> = [
  ['🍒', 26], ['🍋', 22], ['🍇', 20], ['🍀', 14], ['🔔', 9], ['⭐', 4.5], ['💎', 2.5], ['🃏', 2],
];
/* جداول دفع المعاينة: [3 متطابقة, 4 متطابقة] على خط من اليسار — Wild يكمّل أي رمز */
const PREVIEW_LINE_PAYS: Record<string, [number, number]> = {
  '🍒': [1.5, 4], '🍋': [0.5, 1.5], '🍇': [1, 2.5], '🍀': [2, 5],
  '🔔': [3, 8], '⭐': [5, 15], '💎': [10, 30], '🃏': [5, 25],
};
/* نثار الـWild: يبدأ الربح من عنصرين، وكلما زاد نادراً وأعلى */
const PREVIEW_SCATTER_PAYS: Record<number, number> = { 2: 0.5, 3: 5, 4: 25 };
/* وضع شراء البونص: جداول دفع أعلى (نفس فكرة طبقات البونص بالخادم) */
const PREVIEW_LINE_PAYS_BONUS: Record<string, [number, number]> = {
  '🍒': [4, 8], '🍋': [1, 3], '🍇': [2, 5], '🍀': [3, 8],
  '🔔': [8, 20], '⭐': [15, 45], '💎': [40, 120], '🃏': [25, 80],
};
const PREVIEW_SCATTER_PAYS_BONUS: Record<number, number> = { 2: 1, 3: 25, 4: 80 };
/* طبقات البونص المضمونة: فوز كبير مضمون موزون باحتمالات طبقات الخادم */
const PREVIEW_BONUS_TIERS: Array<{ symbol: string; count: number; p: number }> = [
  { symbol: '🍒', count: 4, p: 0.16 },
  { symbol: '🔔', count: 4, p: 0.08 },
  { symbol: '⭐', count: 4, p: 0.035 },
  { symbol: '💎', count: 4, p: 0.012 },
  { symbol: WILD, count: 3, p: 0.04 },
  { symbol: WILD, count: 4, p: 0.008 },
];

function previewPick(): string {
  const total = PREVIEW_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [sym, w] of PREVIEW_WEIGHTS) { r -= w; if (r <= 0) return sym; }
  return PREVIEW_WEIGHTS[0][0];
}

function previewGrid(buyBonus: boolean): string[][] {
  const g: string[][] = Array.from({ length: COLS }, () => Array.from({ length: ROWS }, previewPick));
  if (!buyBonus) return g;
  /* شراء البونص = فوز مضمون: زرع طبقة موزونة على خط دفع عشوائي (أو نثار وايلد) */
  const total = PREVIEW_BONUS_TIERS.reduce((s, t) => s + t.p, 0);
  let r = Math.random() * total;
  let tier = PREVIEW_BONUS_TIERS[0];
  for (const t of PREVIEW_BONUS_TIERS) { r -= t.p; if (r <= 0) { tier = t; break; } }
  if (tier.symbol === WILD) {
    const spots: Array<[number, number]> = [];
    for (let c = 0; c < COLS; c++) for (let rr = 0; rr < ROWS; rr++) spots.push([c, rr]);
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    for (let i = 0; i < tier.count; i++) g[spots[i][0]][spots[i][1]] = WILD;
  } else {
    const line = DEFAULT_SLOTS_PAYLINES[Math.floor(Math.random() * DEFAULT_SLOTS_PAYLINES.length)];
    for (let c = 0; c < tier.count; c++) g[c][line[c]] = tier.symbol;
  }
  return g;
}

function previewEvaluate(grid: string[][], bet: number, buyBonus: boolean, paylines: number[][]): SlotsResponse {
  const linePays = buyBonus ? PREVIEW_LINE_PAYS_BONUS : PREVIEW_LINE_PAYS;
  const scatterPays = buyBonus ? PREVIEW_SCATTER_PAYS_BONUS : PREVIEW_SCATTER_PAYS;
  const wins: SlotsResponse['winning_paylines'] = [];
  let mult = 0;
  /* 10 خطوط دفع — تسلسل متطابق 3+ من اليسار، الـWild يحل محل أي رمز */
  paylines.forEach((line, li) => {
    const cells = line.map((row, c) => grid[c][row]);
    const base = cells.find((s) => s !== WILD);
    if (!base) return;
    let count = 0;
    for (const s of cells) { if (s === base || s === WILD) count++; else break; }
    const pay = linePays[base];
    if (pay && count >= 3) {
      const m = count >= 4 ? pay[1] : pay[0];
      mult += m;
      wins.push({ line: li, symbol: base, count, multiplier: m, kind: 'line' });
    }
  });
  /* نثار الـWild بأي مكان */
  const wildCount = grid.flat().filter((s) => s === WILD).length;
  const scatterPay = scatterPays[Math.min(wildCount, 4)];
  if (wildCount >= 2 && scatterPay) {
    mult += scatterPay;
    wins.push({ line: -1, symbol: WILD, count: wildCount, multiplier: scatterPay, kind: 'scatter' });
  }
  const payout = Math.round(bet * mult);
  return {
    grid,
    is_win: mult > 0,
    multiplier: mult,
    payout,
    net: payout - bet,
    test_mode: false,
    promo_reward: false,
    buy_bonus: buyBonus,
    cost_multiplier: buyBonus ? 60 : 1,
    actual_cost: bet,
    winning_paylines: wins,
  };
}
/* ===== نهاية محاكي المعاينة ===== */

/* أسماء عربية وظيفية للرموز — تُستخدم في شريط النتيجة والاحتمالات بدل الإيموجي. */
const SLOT_SYMBOL_NAMES: Record<string, string> = {
  '🍒': 'كرز',
  '🔔': 'جرس',
  '⭐': 'نجمة',
  '💎': 'ماسة',
  '🃏': 'وايلد',
  '🍋': 'ليمون',
  '🍇': 'عنب',
  '🍀': 'برسيم',
  '🔷': 'ماسة زرقاء',
};

function symbolName(symbol: string): string {
  return SLOT_SYMBOL_NAMES[symbol] ?? symbol;
}

function SymbolIcon({ symbol, size }: { symbol: string; size: number }) {
  const icon = SLOT_SYMBOL_ICONS[symbol];
  if (icon) return <Icon3D name={icon} size={size} />;
  return <AppText style={{ fontSize: size, lineHeight: size + 2 }}>{symbol}</AppText>;
}

function ReelSymbol({ symbol, cell }: { symbol: string; cell: number }) {
  /* حجم الرمز يتدرج مع الندرة */
  return <SymbolIcon symbol={symbol} size={Math.round(cell * RARITY_FILL[rarityOf(symbol)])} />;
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

export default function SlotsGame() {
  const { width: windowWidth } = useWindowDimensions();
  const cell = Math.min(66, Math.max(46, Math.floor((windowWidth - 146) / COLS)));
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
  const decorReady = useDeferredMount();
  const [strips, setStrips] = useState<string[][]>([]);
  const [spinning, setSpinning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [buyBonus, setBuyBonus] = useState(false);
  const [result, setResult] = useState<SlotsResponse | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const reelAnim = useRef(Array.from({ length: COLS }, () => new Animated.Value(0))).current;
  /* حلقات «لف الانتظار»: تدور فوراً عند النقر بينما النتيجة في الطريق، ثم تُهبط على النتيجة */
  const idleAnims = useRef<Array<RepeatHandle | null>>([null, null, null, null]);
  const winPulse = useRef(new Animated.Value(0)).current;
  const lightA = useRef(new Animated.Value(0)).current;
  const lightB = useRef(new Animated.Value(1)).current;
  const spinScale = useRef(new Animated.Value(1)).current;
  const chestBob = useRef(new Animated.Value(0)).current;
  const chestPunch = useRef(new Animated.Value(0)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const raysSpin = useRef(new Animated.Value(0)).current;
  const bigWinEntrance = useRef(new Animated.Value(0)).current;
  const coinAnims = useRef(Array.from({ length: COIN_BURST_COUNT }, () => new Animated.Value(0))).current;
  const [bigWin, setBigWin] = useState<{ multiplier: number; payout: number } | null>(null);
  const [shownPayout, setShownPayout] = useState(0);
  const [coinTick, setCoinTick] = useState(0);
  const ambient = useRef(new Animated.Value(0)).current;
  const spinIcon = useRef(new Animated.Value(0)).current;
  const linePulse = useRef(new Animated.Value(1)).current;
  const winPop = useRef(new Animated.Value(1)).current;
  const winLife = useRef(new Animated.Value(0.5)).current;
  const premGlow = useRef(new Animated.Value(0)).current;

  /* خط الفوز ينبض، والرموز الفائزة تقفز ثم تعوم بثلاثية أبعاد — القوة تتصاعد مع ندرة الرمز (تتجمد مع reduceMotion). */
  useEffect(() => {
    if (!result?.is_win || reduceMotion) {
      linePulse.setValue(1);
      winPop.setValue(1);
      winLife.setValue(0.5);
      premGlow.setValue(0);
      return;
    }
    winPop.setValue(0);
    Animated.spring(winPop, { toValue: 1, speed: 7, bounciness: 12, useNativeDriver: true }).start();
    /* دورة حياة مستمرة: صعود/نزول + تأرجح + دوران عمقي — إحساس ثلاثي الأبعاد حي */
    const life = repeatAnimation(() => Animated.sequence([
      Animated.timing(winLife, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(winLife, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const glow = repeatAnimation(() => Animated.sequence([
      Animated.timing(premGlow, { toValue: 1, duration: 480, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(premGlow, { toValue: 0.2, duration: 480, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => { life.stop(); glow.stop(); };
  }, [result, reduceMotion, winPop, winLife, premGlow]);

  useEffect(() => {
    if (!result?.is_win || reduceMotion) {
      linePulse.setValue(1);
      return;
    }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(linePulse, { toValue: 0.55, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(linePulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [result, linePulse, reduceMotion]);

  /* خلفية ambient: أيقونات تطفو ببطء (تتجمد مع reduceMotion). */
  useEffect(() => {
    if (reduceMotion) return;
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ambient, { toValue: 1, duration: 2800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(ambient, { toValue: 0, duration: 2800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [ambient, reduceMotion]);

  /* أيقونة زر الدوران تدور أثناء اللف. */
  useEffect(() => {
    if ((!spinning && !loading) || reduceMotion) {
      spinIcon.setValue(0);
      return;
    }
    /* دوران: كل دورة تُعاد من 0 (تكرار يدوي بدل Animated.loop) */
    const loop = repeatAnimation(
      () => Animated.timing(spinIcon, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
      () => spinIcon.setValue(0),
    );
    return () => loop.stop();
  }, [spinning, loading, spinIcon, reduceMotion]);

  /* مصابيح الماركيز نابضة باستمرار (تتجمد مع reduceMotion). */
  useEffect(() => {
    if (reduceMotion) {
      lightA.setValue(1);
      lightB.setValue(0);
      return;
    }
    const make = (v: Animated.Value) => () => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    const a = repeatAnimation(make(lightA));
    const b = repeatAnimation(make(lightB));
    return () => { a.stop(); b.stop(); };
  }, [lightA, lightB, reduceMotion]);

  /* تنفّس الخزنة الساكن + دوران الشعاعات أثناء الفوز الكبير (تتجمد مع reduceMotion). */
  useEffect(() => {
    if (reduceMotion) return;
    const bob = repeatAnimation(() => Animated.sequence([
      Animated.timing(chestBob, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(chestBob, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => bob.stop();
  }, [chestBob, reduceMotion]);

  useEffect(() => {
    if (!bigWin || reduceMotion) return;
    raysSpin.setValue(0);
    const spin = repeatAnimation(
      () => Animated.timing(raysSpin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }),
      () => raysSpin.setValue(0),
    );
    return () => spin.stop();
  }, [bigWin, raysSpin, reduceMotion]);

  /* عدّاد الفوز التصاعدي — تحديثات مُكمَّمة ~18/ث بدل كل إطار: كل تحديث يعيد رسم الشاشة كاملة */
  useEffect(() => {
    if (!bigWin) {
      setShownPayout(0);
      return;
    }
    if (reduceMotion) {
      setShownPayout(bigWin.payout);
      return;
    }
    const start = Date.now();
    const duration = 1100;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      setShownPayout(Math.round(bigWin.payout * (1 - Math.pow(1 - t, 3))));
      return t < 1;
    };
    tick();
    const iv = setInterval(() => {
      if (!tick()) clearInterval(iv);
    }, 55);
    return () => clearInterval(iv);
  }, [bigWin, reduceMotion]);

  /* رش العملات من الخزنة عند الفوز. */
  useEffect(() => {
    if (coinTick === 0 || reduceMotion) return;
    coinAnims.forEach((v) => v.setValue(0));
    Animated.stagger(70, coinAnims.map((v, i) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 680 + i * 45, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 1, useNativeDriver: true }),
    ]))).start();
  }, [coinTick, coinAnims, reduceMotion]);

  const baseBet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
  const costMultiplier = buyBonus && config.bonusBuy.enabled ? config.bonusBuy.costMultiplier : 1;
  const actualCost = baseBet ? baseBet * costMultiplier : 0;
  const canAfford = baseBet !== null && actualCost <= (profile?.balance_gold ?? 0);

  /* خطوات الرهان — أسلوب منصات السلوتس: − / مبلغ الجولة / + */
  const betSteps = useMemo(() => {
    const min = game?.min_bet ?? 25;
    const max = Math.min(game?.max_bet ?? 2500, Math.max(min, profile?.balance_gold ?? 0));
    const steps = [min, 50, 100, 250, 500, 1000, 2500].filter((v) => v >= min && v <= max);
    return steps.length ? Array.from(new Set(steps)) : [min];
  }, [game, profile?.balance_gold]);
  const stepIndex = betSteps.indexOf(baseBet ?? NaN);
  const changeBet = (dir: 1 | -1) => {
    const cur = stepIndex >= 0 ? stepIndex : 0;
    const next = betSteps[Math.min(betSteps.length - 1, Math.max(0, cur + dir))];
    if (next != null) setBetAmount(String(next));
  };

  /* PREVIEW-ONLY: بالمعاينة نحاكي اللف محلياً بدل الخادم — يُحذف قبل أي التزام. */
  const isPreview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;

  /* إيقاف حلقات لف الانتظار — تُستدعى عند وصول النتيجة أو عند الخطأ */
  const stopIdleSpin = () => {
    idleAnims.current.forEach((a) => a?.stop());
    idleAnims.current = [null, null, null, null];
  };

  const spin = async () => {
    const bet = parseValidGameBet(betAmount, profile?.balance_gold ?? 0);
    if (bet === null || loading || spinning) return;
    const cost = buyBonus && config.bonusBuy.enabled ? bet * config.bonusBuy.costMultiplier : bet;
    if (!isPreview && !testMode && cost > (profile?.balance_gold ?? 0)) { setErrorMessage('رصيد Coin غير كافٍ لهذه الجولة.'); return; }
    if (game && !game.available) { setErrorMessage('هذه اللعبة غير متاحة لحسابك حالياً.'); return; }
    if (game && (bet < game.min_bet || bet > game.max_bet)) { setErrorMessage(`الحد المسموح من ${game.min_bet.toLocaleString()} إلى ${game.max_bet.toLocaleString()} Coin.`); return; }

    setLoading(true); setResult(null); setErrorMessage(null); setBigWin(null); winPulse.setValue(0);
    reelAnim.forEach((v) => v.setValue(0));
    const spinStartTs = Date.now();
    try {
      let res: SlotsResponse;
      if (isPreview) {
        /* محاكاة محلية: بكرات موزونة + Wild + 10 خطوط + نثار — وشراء البونص = فوز مضمون بجداول أعلى */
        const bonus = buyBonus && config.bonusBuy.enabled;
        res = previewEvaluate(previewGrid(bonus), bet, bonus, config.paylines);
      } else {
        /* اللف المرئي يبدأ فوراً عند النقر (حلقة بكرات سلسة) — على شبكة هاتف بطيء
           البكرات تدور بدل زر ميت ثوانٍ، والنتيجة تهبطها على نتيجتها متى وصلت.
           نهاية شريط الانتظار = بدايته → دوران مستمر بلا قفزة مرئية. */
        if (!reduceMotion) {
          const idleStrip = () => {
            const head = Array.from({ length: ROWS }, () => pool[Math.floor(Math.random() * pool.length)]);
            const mid = Array.from({ length: ROWS }, () => pool[Math.floor(Math.random() * pool.length)]);
            return [...head, ...mid, ...head];
          };
          setStrips(Array.from({ length: COLS }, idleStrip));
          setSpinning(true);
          reelAnim.forEach((v, i) => {
            idleAnims.current[i] = repeatAnimation(
              () => Animated.timing(v, { toValue: 1, duration: 420 + i * 70, easing: Easing.linear, useNativeDriver: true }),
              () => v.setValue(0),
            );
          });
        }
        res = await callFunction<SlotsResponse>('game-slots', {
          bet_amount: bet,
          buy_bonus: buyBonus && config.bonusBuy.enabled,
          test_mode: testMode,
        }, newIdempotencyKey('game-slots'));

        if (!Array.isArray(res.grid) || res.grid.length !== 4 || res.grid.some((c) => !Array.isArray(c) || c.length !== 4)) {
          throw new Error('لم تصل نتيجة الشبكة بشكل صحيح.');
        }
      }

      /* أدنى زمن لف أثناء انتظار الرد — الحلقات ما زالت تدور فلا تجميد */
      const elapsed = Date.now() - spinStartTs;
      if (!reduceMotion && elapsed < MIN_SPIN_MS) {
        await new Promise<void>((resolve) => setTimeout(resolve, MIN_SPIN_MS - elapsed));
      }
      stopIdleSpin();

      setLoading(false);
      if (reduceMotion) {
        setStrips([]); setGrid(res.grid); setResult(res); setHistoryKey((k) => k + 1);
        void loadProfile().catch(() => {}); return;
      }

      reelAnim.forEach((v) => v.setValue(0));
      setStrips(res.grid.map((column, c) => spinStrip(pool, grid[c] ?? column, column, STRIP_LEN)));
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
        setCoinTick((k) => k + 1);
        if (!reduceMotion) {
          chestPunch.setValue(0);
          Animated.sequence([
            Animated.timing(chestPunch, { toValue: 1, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.spring(chestPunch, { toValue: 0, speed: 14, bounciness: 9, useNativeDriver: true }),
          ]).start();
          shakeX.setValue(0);
          Animated.sequence([
            Animated.timing(shakeX, { toValue: -1, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeX, { toValue: 1, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeX, { toValue: -0.6, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeX, { toValue: 0.6, duration: 55, useNativeDriver: true }),
            Animated.timing(shakeX, { toValue: 0, duration: 55, useNativeDriver: true }),
          ]).start();
        }
        if (res.multiplier >= BIG_WIN_MULTIPLIER) {
          setShownPayout(0);
          bigWinEntrance.setValue(0);
          Animated.spring(bigWinEntrance, { toValue: 1, speed: 9, bounciness: 8, useNativeDriver: true }).start();
          setBigWin({ multiplier: res.multiplier, payout: res.payout });
        }
      }
      void loadProfile().catch(() => {});
    } catch (e: unknown) {
      stopIdleSpin();
      reelAnim.forEach((v) => v.setValue(0));
      setStrips([]); setSpinning(false); setLoading(false); setResult(null);
      setErrorMessage(e instanceof Error ? e.message : 'تعذر إكمال الجولة.');
    }
  };

  const winScale = winPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const lightOnA = lightA.interpolate({ inputRange: [0, 1], outputRange: [0.22, 1] });
  const lightOnB = lightB.interpolate({ inputRange: [0, 1], outputRange: [0.22, 1] });
  const chestBobY = chestBob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const chestPunchScale = chestPunch.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] });
  const cabinetShakeX = shakeX.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] });
  const raysRotate = raysSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const bigWinScale = bigWinEntrance.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const bigWinOpacity = bigWinEntrance.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const spinIconRotate = spinIcon.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  /* قفزة الفوز بتدرّج الندرة + دورة الحياة لكل مستوى */
  const popScale = {
    common: winPop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.32] }),
    good: winPop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.48] }),
    premium: winPop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }),
    legendary: winPop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.95] }),
  };
  const life = (range: [number, number]) => winLife.interpolate({ inputRange: [0, 1], outputRange: range });
  const lifeDeg = (range: [string, string]) => winLife.interpolate({ inputRange: [0, 1], outputRange: range });
  const ANIM_BY_RARITY = {
    common: { float: life([4, -4]), sway: life([-1.5, 1.5]), tilt: lifeDeg(['-3deg', '3deg']), turn: lifeDeg(['-8deg', '8deg']), breath: life([1, 1.04]), auraO: life([0.08, 0.26]), auraS: life([0.82, 1.06]) },
    good: { float: life([6, -6]), sway: life([-2.5, 2.5]), tilt: lifeDeg(['-5deg', '5deg']), turn: lifeDeg(['-14deg', '14deg']), breath: life([1, 1.07]), auraO: life([0.12, 0.36]), auraS: life([0.85, 1.12]) },
    premium: { float: life([8, -8]), sway: life([-3.5, 3.5]), tilt: lifeDeg(['-7deg', '7deg']), turn: lifeDeg(['-20deg', '20deg']), breath: life([1, 1.1]), auraO: life([0.16, 0.46]), auraS: life([0.88, 1.18]) },
    legendary: { float: life([11, -11]), sway: life([-4.5, 4.5]), tilt: lifeDeg(['-9deg', '9deg']), turn: lifeDeg(['-28deg', '28deg']), breath: life([1, 1.13]), auraO: life([0.2, 0.58]), auraS: life([0.9, 1.26]) },
  };
  /* حلقات الخلايا: نابضة للمميزة والأسطورية، هادئة للعادية */
  const ringScale = winLife.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.03] });
  const ringOpacity = winLife.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.65] });
  const premRingScale = premGlow.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.12] });
  const premRingOpacity = premGlow.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.85] });
  /* هالة أهدأ للرموز المتوصلة بالغصن (مجموعة) مقارنة بالفائزة على الخط */
  const supportAuraO = winLife.interpolate({ inputRange: [0, 1], outputRange: [0.06, 0.2] });
  const lineWins = result?.winning_paylines?.filter((w) => w.kind === 'line') ?? [];
  const scatterWin = result?.winning_paylines?.find((w) => w.kind === 'scatter');
  const gridW = COLS * cell + (COLS - 1) * GAP + 16;
  const gridH = ROWS * (cell + GAP) + 16;
  const cellCenter = (c: number, r: number) => ({ x: 8 + (COLS - 1 - c) * (cell + GAP) + cell / 2, y: 8 + r * (cell + GAP) + cell / 2 });
  const linePoints = (line: number, count: number) => Array.from({ length: Math.min(count, COLS) }, (_, c) => cellCenter(c, config.paylines[line]?.[c] ?? 1));
  /* مسار الوايلد النثار: يمر بكل الوايلدات الفائزة (عمود ثم صف) حتى لا تبقى قطعة وحيدة */
  const wildPts: Array<{ x: number; y: number }> = scatterWin
    ? grid
        .flatMap((col, c) => col.map((sym, r) => (sym === WILD ? { c, r } : null)))
        .filter((v): v is { c: number; r: number } => v !== null)
        .sort((a, b) => a.c - b.c || a.r - b.r)
        .map(({ c, r }) => cellCenter(c, r))
    : [];
  const wildD = wildPts.length >= 2 ? roundedPath(wildPts) : '';
  const hitRate = config.tiers.reduce((s, t) => s + t.probability, 0);
  const topMultiplier = config.tiers.length ? Math.max(...config.tiers.map((t) => t.multiplier)) : 0;
  const grandPrize = game ? Math.round(game.max_bet * topMultiplier) : 0;
  const spinDisabled = loading || spinning || !baseBet || !canAfford;
  const stripMain = errorMessage
    ?? (loading || spinning
      ? 'جارٍ الدوران…'
      : result?.is_win ? `+${result.payout.toLocaleString()} Coin` : result ? 'لا فوز هذه الجولة' : 'اضغط بدء الدوران');
  const stripSub = result?.winning_paylines?.length
    ? result.winning_paylines.map((w) => w.kind === 'scatter' ? `وايلد نثار ×${w.count}` : `خط ${w.line + 1}: ${symbolName(w.symbol)}×${w.count}`).join(' · ')
    : null;
  const stripColor = errorMessage ? colors.danger : result?.is_win ? colors.gold : colors.textSecondary;
  const beltBulbs = (count: number) =>
    Array.from({ length: count }).map((_, i) => (
      <Animated.View key={i} style={[styles.bulb, { opacity: i % 2 === 0 ? lightOnA : lightOnB, backgroundColor: i % 3 === 0 ? colors.primary : colors.gold }]} />
    ));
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
  /* خلايا "المجموعة": رموز مطابقة لرمز فائز لكنها خارج خط الدفع — تُوصل بأغصان ناعمة حتى تبقى الصورة كاملة */
  const supportCells = useMemo(() => {
    const set = new Set<string>();
    if (!result?.is_win) return set;
    const winSymbols = new Set((result.winning_paylines ?? []).filter((w) => w.kind === 'line').map((w) => w.symbol));
    if (!winSymbols.size) return set;
    grid.forEach((col, c) => col.forEach((sym, r) => {
      if (winningCells.has(`${c}:${r}`)) return;
      if (winSymbols.has(sym)) set.add(`${c}:${r}`);
    }));
    return set;
  }, [result, grid, winningCells]);
  /* أغصان الوصل: من كل خلية مجموعة إلى أقرب نقطة على خط دفع رمزها */
  const supportBranches = useMemo(() => {
    if (!supportCells.size || !lineWins.length) return [];
    const branches: string[] = [];
    supportCells.forEach((key) => {
      const [c, r] = key.split(':').map(Number);
      const sym = grid[c]?.[r];
      const p = cellCenter(c, r);
      let bestPt = cellCenter(0, 0);
      let bestD = Infinity;
      lineWins.forEach((w) => {
        if (sym !== WILD && w.symbol !== sym) return;
        linePoints(w.line, w.count).forEach((q) => {
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < bestD) { bestD = d; bestPt = q; }
        });
      });
      branches.push(roundedPath([bestPt, p]));
    });
    return branches;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, supportCells, grid, cell]);

  return (
    <Screen style={styles.screen}>
      {/* خلفية ambient: بنفسجي عميق + وهجات نيون + أيقونات عائمة (التزيين يُؤجَّل بعد انتقال التنقل) */}
      <View style={[StyleSheet.absoluteFill, styles.ambWrap]} pointerEvents="none">
        <LinearGradient colors={['#1B0A33', '#2B1152', '#140726']} style={StyleSheet.absoluteFill} />
        {decorReady ? (
          <>
            {/* أشعة مسرح ذهبية من الزاويتين العلويتين */}
            <LinearGradient colors={['rgba(233,180,90,0.32)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamL} />
            <LinearGradient colors={['rgba(233,180,90,0.32)', 'rgba(233,180,90,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.beamR} />
            {/* توهجات نيون */}
            <LinearGradient colors={['rgba(244,189,85,0.16)', 'rgba(244,189,85,0)']} style={styles.ambGlowGold} />
            <LinearGradient colors={['rgba(169,71,245,0.26)', 'rgba(169,71,245,0)']} style={styles.ambGlowPurple} />
            {/* أرضية متوهجة */}
            <LinearGradient colors={['rgba(169,71,245,0)', 'rgba(169,71,245,0.22)', 'rgba(244,189,85,0.08)']} style={styles.floorGlow} />
            {/* لمعات */}
            {SPARKLE_POS.map((p, i) => (
              <View key={i} style={[styles.sparkle, { top: p.t, left: p.l, backgroundColor: i % 2 ? 'rgba(244,189,85,0.6)' : 'rgba(230,210,255,0.5)' }]} />
            ))}
            <AmbientIcon anim={ambient} name="slotsCoin" size={22} style={{ top: '13%', left: 14 }} />
            <AmbientIcon anim={ambient} name="gem" size={20} style={{ top: '21%', right: 16 }} flip />
            <AmbientIcon anim={ambient} name="slotsCherries" size={20} style={{ top: '42%', left: 10 }} flip />
            <AmbientIcon anim={ambient} name="slotsStar" size={18} style={{ top: '56%', right: 12 }} />
            <AmbientIcon anim={ambient} name="slotsBellGold" size={20} style={{ top: '72%', left: 16 }} />
            <AmbientIcon anim={ambient} name="slotsLuckyCoin" size={22} style={{ top: '86%', right: 14 }} flip />
          </>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'Slots 4x4'}
            subtitle={game?.description ?? '4 أعمدة × 4 صفوف — خطوط دفع وشراء بونص'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge={`RTP ${formatPercent(game?.declared_rtp != null ? game.declared_rtp * 100 : 0)}`}
          />
        </Reveal>

        <GameTestModeRow enabled={game?.test_mode_enabled === true} value={testMode} onChange={setTestMode} />

        <Reveal index={1}>
            <View style={styles.machineOuter}>
              {result?.is_win ? <View style={styles.winGlow} pointerEvents="none" /> : null}
              <Animated.View style={[styles.cabinetMetal, { transform: [{ translateX: cabinetShakeX }] }]}>
                <LinearGradient colors={['#FFE9A8', '#EDBD55', '#A97621', '#D9A63C', '#FFE9A8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />

                {/* حزام المصابيح فوق الإطار الذهبي المعدني */}
                <View style={[styles.perimeterRow, styles.perimeterTop]} pointerEvents="none">{beltBulbs(14)}</View>
                <View style={[styles.perimeterRow, styles.perimeterBottom]} pointerEvents="none">{beltBulbs(14)}</View>
                <View style={styles.perimeterCol} pointerEvents="none">
                  {beltBulbs(5).map((b, i) => <View key={`l${i}`} style={styles.perimeterCell}>{b}</View>)}
                </View>
                <View style={styles.perimeterColR} pointerEvents="none">
                  {beltBulbs(5).map((b, i) => <View key={`r${i}`} style={styles.perimeterCell}>{b}</View>)}
                </View>

                {/* جسم الماكينة الغائر داخل الإطار */}
                <View style={styles.cabinet}>
                  <LinearGradient colors={['#2A1148', '#150826']} style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <LinearGradient colors={gradients.gloss} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cabinetGloss} pointerEvents="none" />

                {/* شريط الجائزة الكبرى — تاج + نص بوسط اللوحة الذهبية */}
                <View style={styles.jackpotBar}>
                  <LinearGradient colors={['#FFF0BC', '#F2C660', '#C98A2B']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
                  <LinearGradient colors={['rgba(255,255,255,0.6)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.jackpotGloss} pointerEvents="none" />
                  <View style={styles.jackpotInner}>
                    <Icon3D name="slotsCrownBig" size={26} />
                    <View style={{ alignItems: 'center', flex: 1 }}>
                      <AppText variant="micro" color={colors.inkGold}>الجائزة الكبرى</AppText>
                      <AppText variant="title" color={colors.inkGold}>{grandPrize.toLocaleString()} Coin</AppText>
                    </View>
                    <Icon3D name="slotsCrownBig" size={26} style={{ opacity: 0.85 }} />
                  </View>
                </View>

                {/* إطار البكرات */}
                <View style={styles.reelFrame}>
                  <Animated.View style={[styles.grid, { width: gridW, transform: [{ scale: winScale }] }]}>
                  {Array.from({ length: COLS }).map((_, colIdx) => {
                    const strip = strips[colIdx];
                    const anim = reelAnim[colIdx];
                    const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-(STRIP_LEN - ROWS) * (cell + GAP), 0] });
                    return (
                      <View key={colIdx} style={[styles.reel, { width: cell, height: (cell + GAP) * ROWS - GAP }]}>
                        {strip ? (
                          <Animated.View style={{ transform: [{ translateY }] }}>
                            {strip.map((sym, i) => (
                              <LinearGradient
                                key={`${colIdx}-${i}`}
                                colors={['#452184', '#2A1050']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 0, y: 1 }}
                                style={[styles.cell, { width: cell, height: cell }]}
                              >
                                <ReelSymbol symbol={sym} cell={cell} />
                              </LinearGradient>
                            ))}
                          </Animated.View>
                        ) : (
                          <View>
                            {grid[colIdx].map((sym, rowIdx) => {
                              const hit = winningCells.has(`${colIdx}:${rowIdx}`);
                              const support = !hit && supportCells.has(`${colIdx}:${rowIdx}`);
                              const rarity = rarityOf(sym);
                              const A = ANIM_BY_RARITY[rarity];
                              return (
                                <LinearGradient
                                  key={`${colIdx}-${rowIdx}`}
                                  colors={hit ? ['#6A3ABE', '#3A1670'] : support ? ['#54309A', '#2F1263'] : ['#452184', '#2A1050']}
                                  start={{ x: 0, y: 0 }}
                                  end={{ x: 0, y: 1 }}
                                  style={[styles.cell, { width: cell, height: cell }, hit && (rarity === 'common' || rarity === 'good' ? styles.cellWin : styles.cellWinPrem), support && styles.cellSupport]}
                                >
                                  {hit || support ? (
                                    <Animated.View
                                      pointerEvents="none"
                                      style={{
                                        transform: [
                                          { perspective: 340 },
                                          { scale: popScale[rarity] },
                                          { scale: A.breath },
                                          { translateY: A.float },
                                          { translateX: A.sway },
                                          { rotateZ: A.tilt },
                                          { rotateY: A.turn },
                                        ],
                                      }}
                                    >
                                      {/* هالة توهج تسافر مع الرمز — تزيد قوة وانتشاراً مع الندرة، والمتوصلة بالغصن أهدأ */}
                                      <Animated.View
                                        pointerEvents="none"
                                        style={[
                                          styles.winAura,
                                          rarity === 'good' ? styles.winAuraGood : rarity === 'premium' ? styles.winAuraPremium : rarity === 'legendary' ? styles.winAuraLegendary : null,
                                          support ? { opacity: supportAuraO, transform: [{ scale: A.auraS }] } : { opacity: A.auraO, transform: [{ scale: A.auraS }] },
                                        ]}
                                      />
                                      <ReelSymbol symbol={sym} cell={cell} />
                                    </Animated.View>
                                  ) : (
                                    <ReelSymbol symbol={sym} cell={cell} />
                                  )}
                                  {hit ? (
                                    <Animated.View
                                      pointerEvents="none"
                                      style={[
                                        rarity === 'legendary' ? styles.cellLegRing : rarity === 'premium' ? styles.cellPremRing : styles.cellWinRing,
                                        { opacity: rarity === 'common' || rarity === 'good' ? ringOpacity : premRingOpacity, transform: [{ scale: rarity === 'common' || rarity === 'good' ? ringScale : premRingScale }] },
                                      ]}
                                    />
                                  ) : null}
                                  {support ? <Animated.View pointerEvents="none" style={[styles.cellSupportRing, { opacity: ringOpacity }]} /> : null}
                                </LinearGradient>
                              );
                            })}
                          </View>
                        )}
                        <LinearGradient
                          colors={['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.01)', 'rgba(0,0,0,0.16)']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 0, y: 1 }}
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none"
                        />
                        {spinning ? (
                          <>
                            <LinearGradient
                              colors={['rgba(29,14,58,1)', 'rgba(29,14,58,0)']}
                              style={[styles.reelFade, styles.reelFadeTop]}
                              pointerEvents="none"
                            />
                            <LinearGradient
                              colors={['rgba(29,14,58,0)', 'rgba(29,14,58,1)']}
                              style={[styles.reelFade, styles.reelFadeBottom]}
                              pointerEvents="none"
                            />
                          </>
                        ) : null}
                      </View>
                    );
                  })}
                  {/* خط الفوز: يضلع عبر مراكز كل الخلايا الفائزة + النثار + أغصان المجموعة — شامل بلا استثناء */}
                  {(lineWins.length > 0 || wildD || supportBranches.length > 0) ? (
                    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: linePulse }]}>
                      <Svg width={gridW} height={gridH} style={{ position: 'absolute', top: 0, left: 0 }}>
                        {/* أغصان ناعمة تصل رموز المجموعة (نفس الرمز خارج خط الدفع) بأقرب نقطة على الخط */}
                        {supportBranches.map((d, i) => (
                          <Path key={`sup-${i}`} d={d} fill="none" stroke="rgba(244,189,85,0.4)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 7" />
                        ))}
                        {lineWins.map((w, li) => {
                          const pts = linePoints(w.line, w.count);
                          const d = roundedPath(pts);
                          return (
                            <React.Fragment key={`${w.line}-${li}`}>
                              <Path d={d} fill="none" stroke="rgba(244,189,85,0.35)" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
                              <Path d={d} fill="none" stroke={colors.gold} strokeWidth={3.5} strokeDasharray="10 12" strokeLinecap="round" strokeLinejoin="round" />
                              {pts.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={5} fill="#FFF3D6" stroke={colors.gold} strokeWidth={2} />)}
                            </React.Fragment>
                          );
                        })}
                        {/* مسار الوايلد النثار: يربط كل وايلد فائز حتى المتفرق منها */}
                        {wildD ? (
                          <React.Fragment key="wild-scatter">
                            <Path d={wildD} fill="none" stroke="rgba(244,189,85,0.35)" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
                            <Path d={wildD} fill="none" stroke="#D9BEFF" strokeWidth={3.5} strokeDasharray="10 12" strokeLinecap="round" strokeLinejoin="round" />
                            {wildPts.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={5} fill="#F3E9FF" stroke="#C9A6FF" strokeWidth={2} />)}
                          </React.Fragment>
                        ) : null}
                      </Svg>
                    </Animated.View>
                  ) : null}
                </Animated.View>
                </View>

                {/* شريط الحالة + صندوق الكنز — يتنفس وينبض مع رش العملات عند الفوز */}
                <View style={styles.messageStrip} pointerEvents="none">
                  <Animated.View style={[styles.stripChest, { transform: [{ translateY: chestBobY }, { scale: chestPunchScale }] }]}>
                    <Icon3D name="slotsChestOpen" size={30} />
                    {coinAnims.map((v, i) => <CoinFly key={i} anim={v} index={i} />)}
                  </Animated.View>
                  <View style={{ flex: 1, alignItems: 'flex-end', gap: 1 }}>
                    <AppText variant="label" color={stripColor}>{stripMain}</AppText>
                    {stripSub ? <AppText variant="micro" color={colors.textMuted} numberOfLines={1}>{stripSub}</AppText> : null}
                  </View>
                </View>

                {/* منصة التحكم: خطوات الرهان + زر الدوران — مدمجة بالمقعد السفلي للماكينة */}
                <View style={styles.deckRow}>
                  <View style={styles.stepper}>
                    <Pressable
                      onPress={() => changeBet(-1)}
                      disabled={spinning || loading}
                      accessibilityRole="button"
                      accessibilityLabel="تقليل الرهان"
                      style={({ pressed }) => [styles.stepBtn, (spinning || loading) && styles.stepBtnOff, pressed && { opacity: 0.7 }]}
                    >
                      <Minus size={17} color={colors.gold} />
                    </Pressable>
                    <View style={styles.stepValue}>
                      <AppText variant="micro" color={colors.textMuted}>الرهان</AppText>
                      <AppText variant="title" color={colors.gold}>{(baseBet ?? 0).toLocaleString()}</AppText>
                    </View>
                    <Pressable
                      onPress={() => changeBet(1)}
                      disabled={spinning || loading}
                      accessibilityRole="button"
                      accessibilityLabel="زيادة الرهان"
                      style={({ pressed }) => [styles.stepBtn, (spinning || loading) && styles.stepBtnOff, pressed && { opacity: 0.7 }]}
                    >
                      <Plus size={17} color={colors.gold} />
                    </Pressable>
                  </View>
                  <Pressable
                    onPress={spin}
                    disabled={spinDisabled}
                    onPressIn={() => { if (!spinDisabled) spinScale.setValue(0.93); }}
                    onPressOut={() => { spinScale.setValue(1); }}
                    accessibilityRole="button"
                    accessibilityLabel={buyBonus ? 'شراء بونص وبدء الدوران' : 'بدء الدوران'}
                  >
                    <Animated.View style={[styles.spinCircle, spinDisabled && styles.spinButtonDisabled, { transform: [{ scale: spinScale }] }]}>
                      <LinearGradient colors={buyBonus ? gradients.primary : gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                      <LinearGradient colors={gradients.gloss} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
                      <Animated.View style={{ transform: [{ rotate: spinIconRotate }] }}>
                        <RotateCw size={36} color={colors.inkGold} strokeWidth={2.6} />
                      </Animated.View>
                    </Animated.View>
                  </Pressable>
                </View>

                {config.bonusBuy.enabled ? (
                  <Pressable
                    style={[styles.bonusChip, buyBonus && styles.bonusChipActive]}
                    onPress={() => setBuyBonus((v) => !v)}
                    disabled={spinning || loading}
                    accessibilityRole="button"
                    accessibilityLabel={buyBonus ? 'إلغاء شراء البونص' : 'تفعيل شراء البونص'}
                  >
                    <Zap size={13} color={buyBonus ? colors.gold : colors.textSecondary} />
                    <AppText variant="micro" color={buyBonus ? colors.gold : colors.textSecondary}>
                      {buyBonus ? `شراء البونص مفعّل · التكلفة ${actualCost.toLocaleString()} Coin` : `شراء البونص ×${config.bonusBuy.costMultiplier} من الرهان`}
                    </AppText>
                  </Pressable>
                ) : null}
                </View>
              </Animated.View>

              {/* مشهد الفوز الكبير */}
              {bigWin ? (
                <Pressable onPress={() => setBigWin(null)} style={styles.bigWinOverlay} accessibilityRole="button" accessibilityLabel={`فوز كبير، ربحت ${bigWin.payout.toLocaleString()} عملة. اضغط للمتابعة`}>
                  <Animated.View style={[styles.raysWrap, { transform: [{ rotate: raysRotate }] }]} pointerEvents="none">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <LinearGradient
                        key={i}
                        colors={['rgba(244,189,85,0.30)', 'rgba(244,189,85,0)']}
                        style={[styles.ray, { transform: [{ rotate: `${i * 30}deg` }] }]}
                        pointerEvents="none"
                      />
                    ))}
                  </Animated.View>
                  <Animated.View style={[styles.bigWinCard, { transform: [{ scale: bigWinScale }], opacity: bigWinOpacity }]}>
                    <Icon3D name="slotsCrownBig" size={42} />
                    <Icon3D name="slots777" size={74} />
                    <AppText variant="h1" color={colors.gold}>{bigWin.multiplier >= 100 ? 'فوز أسطوري!' : 'فوز كبير!'}</AppText>
                    <AppText variant="h2" color={colors.text}>+{shownPayout.toLocaleString()} Coin</AppText>
                    <AppText variant="caption" color={colors.textSecondary}>اضغط للمتابعة</AppText>
                  </Animated.View>
                </Pressable>
              ) : null}
            </View>
        </Reveal>

        <Reveal index={2}>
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
                <View style={styles.tierSymbol}><SymbolIcon symbol={t.symbol} size={18} /></View>
                <AppText variant="caption" color={colors.textSecondary} style={styles.tierLabel}>{t.kind === 'scatter' ? 'انتشار — أي مكان' : `${t.count ?? 3}× متطابقة`}</AppText>
                <AppText variant="micro" color={colors.textSecondary}>{formatPercent(t.probability * 100)}</AppText>
                <View style={styles.tierMultiplier}><AppText variant="micro" color={colors.gold}>{t.multiplier}x</AppText></View>
              </View>
            ))}
          </Card>
        </Reveal>

        <Reveal index={3}><GameOddsCard game={game} /></Reveal>
        <Reveal index={4}><GameHistoryCard gameType="slots" refreshKey={historyKey} /></Reveal>
      </ScrollView>
    </Screen>
  );
}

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
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxxl, gap: space.md },
  machineOuter: { alignItems: 'center', paddingVertical: space.xs },
  winGlow: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -6,
    right: -6,
    borderRadius: radius.xl + 6,
    backgroundColor: colors.goldGlow,
    opacity: 0.55,
  },
  cabinetMetal: {
    width: '100%',
    borderRadius: 34,
    padding: 10,
    overflow: 'hidden',
    shadowColor: colors.gold,
    shadowOpacity: 0.45,
    shadowRadius: 26,
    elevation: 14,
  },
  cabinet: {
    borderRadius: 26,
    overflow: 'hidden',
    paddingTop: space.sm + 4,
    paddingBottom: space.sm + 4,
    paddingHorizontal: space.sm + 4,
    backgroundColor: '#160A2B',
  },
  cabinetGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: 90, opacity: 0.4 },
  jackpotBar: {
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
  jackpotInner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 10,
    paddingHorizontal: space.md,
  },
  jackpotGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '52%' },
  perimeterRow: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  perimeterTop: { top: 1 },
  perimeterBottom: { bottom: 1 },
  perimeterCol: { position: 'absolute', top: 26, bottom: 26, left: 1, justifyContent: 'space-between' },
  perimeterColR: { position: 'absolute', top: 26, bottom: 26, right: 1, justifyContent: 'space-between' },
  perimeterCell: { alignItems: 'center' },
  reelFrame: {
    alignSelf: 'stretch',
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: 'rgba(122,75,200,0.65)',
    backgroundColor: 'rgba(30,13,58,0.85)',
    padding: 8,
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 4,
  },
  bulb: { width: 8, height: 8, borderRadius: 4, shadowColor: colors.gold, shadowOpacity: 0.9, shadowRadius: 5 },
  grid: {
    flexDirection: 'row-reverse',
    gap: GAP,
    padding: space.sm,
    backgroundColor: '#1D0E3A',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(122,75,200,0.45)',
    /* عرض الشبكة = محتواها بالضبط (يُمرَّر inline كعرض gridW) وتتوسّط بالإطار —
       إحداثيات خطوط الفوز (SVG) تفترض ذلك؛ وتمدّدها السابق كان يزيح البكرات
       إلى طرف والخطوط تُحسب من الحافة الأخرى (انزياح مرئي على الهاتف) */
    alignSelf: 'center',
    ...shadow.card,
  },
  reel: { overflow: 'hidden', borderRadius: radius.sm },
  reelFade: { position: 'absolute', left: 0, right: 0, height: 22 },
  reelFadeTop: { top: 0 },
  reelFadeBottom: { bottom: 0 },
  cell: {
    marginBottom: GAP,
    borderRadius: 13,
    backgroundColor: '#2A1050',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderTopColor: 'rgba(220,180,255,0.55)',
    borderColor: 'rgba(150,105,235,0.45)',
  },
  /* هالة تتبع الرمز الفائز — القوة والانتشار يتصاعدان مع الندرة */
  winAura: {
    position: 'absolute',
    top: -10,
    left: -10,
    right: -10,
    bottom: -10,
    borderRadius: 999,
    backgroundColor: 'rgba(244,189,85,0.5)',
  },
  winAuraGood: {
    top: -13,
    left: -13,
    right: -13,
    bottom: -13,
    backgroundColor: 'rgba(255,205,110,0.62)',
  },
  winAuraPremium: {
    top: -17,
    left: -17,
    right: -17,
    bottom: -17,
    backgroundColor: 'rgba(255,214,120,0.75)',
  },
  winAuraLegendary: {
    top: -22,
    left: -22,
    right: -22,
    bottom: -22,
    backgroundColor: 'rgba(255,196,96,0.85)',
  },
  cellWinRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.gold,
  },
  cellWin: {
    borderColor: colors.gold,
    borderTopColor: '#FFE9A8',
  },
  cellWinPrem: {
    borderColor: '#FFD98A',
    borderTopColor: '#FFF7DF',
  },
  /* حلقة المميزة أسطع وأسمك من العادية، والأسطورية الأسمك مع توهج ذهبي مائل للبرتقالي */
  cellPremRing: {
    position: 'absolute',
    top: -1,
    left: -1,
    right: -1,
    bottom: -1,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#FFDF9E',
  },
  cellLegRing: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderRadius: 15,
    borderWidth: 3.5,
    borderColor: '#FFC24D',
  },
  /* خلية "المجموعة": رمز مطابق للفائز لكنه خارج خط الدفع — إبراز أهدأ */
  cellSupport: {
    borderColor: 'rgba(244,189,85,0.5)',
    borderTopColor: 'rgba(255,233,168,0.4)',
  },
  cellSupportRing: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(244,189,85,0.55)',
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
  deckRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm + 2,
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
  stepBtnOff: { opacity: 0.45 },
  stepValue: { flex: 1, alignItems: 'center', gap: 0 },
  bonusChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: space.sm,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldLine,
    backgroundColor: colors.goldSoft,
  },
  bonusChipActive: { borderColor: colors.goldEdge, backgroundColor: '#4A3210' },
  coinFly: { position: 'absolute', left: 12, top: 12 },
  bigWinOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.xl + 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,4,14,0.86)',
    overflow: 'hidden',
  },
  raysWrap: { position: 'absolute', width: 480, height: 480, alignItems: 'center', justifyContent: 'center' },
  ray: { position: 'absolute', width: 34, height: 240, top: -120 },
  bigWinCard: { alignItems: 'center', gap: 6, paddingHorizontal: space.xl, paddingVertical: space.lg, borderRadius: radius.xl, backgroundColor: 'rgba(26,14,32,0.94)', borderWidth: 2, borderColor: colors.gold, shadowColor: colors.gold, shadowOpacity: 0.5, shadowRadius: 24, elevation: 12 },
  spinCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 3.5,
    borderColor: '#8A5A16',
    shadowColor: colors.gold,
    shadowOpacity: 0.7,
    shadowRadius: 20,
    elevation: 12,
  },
  spinButtonDisabled: { opacity: 0.55 },
  oddsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  tierRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  tierSymbol: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  tierLabel: { flex: 1, textAlign: 'right' },
  tierMultiplier: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
});
