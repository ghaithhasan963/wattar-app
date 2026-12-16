/**
 * Wattar — شاشة مباراة جماعية (لودو / إكس-أو).
 * تصميم مسطّح احترافي: سطح داكن هادئ، لمسات فيروزية، أنيميشن وظيفي (لا 3D).
 * كل منطق اللعب والتسوية على الخادم؛ العميل يعرض ويرسل النيّة فقط.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Animated, Easing, Platform, Pressable, ScrollView, Share, StyleSheet, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import {
  Clock, Coins, Crown, Gamepad2, LogOut, Play, RotateCw, Share2, Swords, Trophy, Users, X,
} from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { colors, radius, space } from '@/lib/theme';
import { AppText, Button, EmptyState, Reveal, Skeleton } from '@/components/ui';
import { GameHeader } from '@/components/GameHeader';
import { GameResultBanner } from '@/components/GameStage';
import { LudoBoard } from '@/components/party/LudoBoard';
import { SOLO_MATCH_ID } from '@/lib/ludoSolo';
import { TTT_SOLO_MATCH_ID } from '@/lib/tttSolo';
import {
  partyRequest,
  seatForUser,
  toLudoState,
  toTicTacToeState,
  usePartyMatch,
  type PartyMatch,
  type PartyPlayer,
} from '@/lib/partyMatch';
import { LUDO_SEAT_COLORS, LUDO_SEAT_LABELS } from '@/lib/ludoBoard';
import { Die } from '@/components/game/Die';

const TITLES: Record<string, string> = { ludo: 'لودو', tictactoe: 'إكس-أو' };

/* أيقونة تطفو بهدوء في الخلفية */
function FloatIcon({ anim, children, style }: { anim: Animated.Value; children: React.ReactNode; style: object }) {
  const y = anim.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });
  return (
    <Animated.View style={[styles.floatIcon, style, { transform: [{ translateY: y }] }]} pointerEvents="none">
      {children}
    </Animated.View>
  );
}

/* موجات احتفال عند الفوز */
function WinCelebration({ reduced }: { reduced: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return undefined;
    Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    const loop = repeatAnimation(
      () => Animated.timing(spin, { toValue: 1, duration: 8000, easing: Easing.linear, useNativeDriver: true }),
      () => spin.setValue(0),
    );
    return () => loop.stop();
  }, [fade, spin, reduced]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View pointerEvents="none" style={[styles.celebrate, { opacity: fade, transform: [{ rotate }] }]}>
      {Array.from({ length: 10 }).map((_, i) => (
        <View key={i} style={[styles.celebrateRay, { transform: [{ rotate: `${i * 36}deg` }] }]} />
      ))}
    </Animated.View>
  );
}

export function PartyMatchView({ matchId }: { matchId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const reduced = usePreferencesStore((s) => s.reduceMotion);
  const { match, legalMoves, loading, error, refresh, applyResponse, previewRoll, previewMove, previewPass, previewCell, resetSolo } = usePartyMatch(matchId);
  const isPreview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;
  /* الوضع المجاني: مباراة محلية بلا خادم ولا رصيد (أنت ضد البرنامج) — لودو وإكس-أو */
  const isSolo = matchId === SOLO_MATCH_ID || matchId === TTT_SOLO_MATCH_ID;
  const isLocal = isPreview || isSolo;
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timeoutGuard = useRef<{ key: string; at: number } | null>(null);
  const ambient = useRef(new Animated.Value(0)).current;
  const turnPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (reduced) return undefined;
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ambient, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(ambient, { toValue: 0, duration: 3200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const pulse = repeatAnimation(() => Animated.sequence([
      Animated.timing(turnPulse, { toValue: 1, duration: 720, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(turnPulse, { toValue: 0, duration: 720, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => { loop.stop(); pulse.stop(); };
  }, [ambient, turnPulse, reduced]);

  const mySeat = useMemo(() => seatForUser(match, user?.id ?? null), [match, user?.id]);
  const joined = useMemo(() => (match?.players ?? []).filter((p) => p.status === 'joined'), [match?.players]);
  const isMyTurn = Boolean(match && user && match.turn_user_id === user.id);
  const remaining = match?.turn_deadline
    ? Math.max(0, Math.ceil((new Date(match.turn_deadline).getTime() - now) / 1000))
    : null;

  // المهلة: الخادم يتحقق من الإصدار، وتكرار الطلب آمن.
  useEffect(() => {
    if (!match || match.status !== 'playing' || remaining === null || remaining > 0 || isLocal) return;
    const key = `${match.match_id}:${match.state_version}`;
    const last = timeoutGuard.current;
    if (last && last.key === key && Date.now() - last.at < 5000) return;
    timeoutGuard.current = { key, at: Date.now() };
    if (isLocal) { previewPass(); return; }
    void (async () => {
      try {
        const response = await partyRequest('timeout', {
          match_id: match.match_id,
          expected_version: match.state_version,
        });
        applyResponse(response);
        if (response.match.status === 'completed') await loadProfile();
      } catch {
        timeoutGuard.current = null;
        void refresh();
      }
    })();
  }, [applyResponse, isLocal, loadProfile, match, previewPass, refresh, remaining]);

  const settledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!match || (match.status !== 'expired' && match.status !== 'cancelled')) return;
    if (settledRef.current === match.match_id) return;
    settledRef.current = match.match_id;
    void loadProfile();
  }, [loadProfile, match]);

  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try { await action(); }
    catch (caught: unknown) { Alert.alert('تعذّر تنفيذ الطلب', caught instanceof Error ? caught.message : 'حاول مرة أخرى.'); }
    finally { setBusy(null); }
  }, [busy]);

  const startMatch = () => run('start', async () => {
    const response = await partyRequest('start', { match_id: matchId });
    applyResponse(response);
    void refresh();
  });

  const rollDie = () => run('roll', async () => {
    if (!match) return;
    if (isLocal) { previewRoll(); return; }
    applyResponse(await partyRequest('move', {
      match_id: matchId,
      expected_version: match.state_version,
      kind: 'roll',
    }));
  });

  const moveToken = (token: number) => run(`token-${token}`, async () => {
    if (!match) return;
    if (isLocal) { previewMove(token); return; }
    const response = await partyRequest('move', {
      match_id: matchId,
      expected_version: match.state_version,
      kind: 'move',
      token,
    });
    applyResponse(response);
    if (response.match.status === 'completed') await loadProfile();
  });

  const playCell = (cell: number) => run(`cell-${cell}`, async () => {
    if (!match) return;
    /* الوضع المجاني: الحركة على المحرك المحلي مباشرة — بلا خادم ولا رصيد */
    if (isLocal) { previewCell(cell); return; }
    const response = await partyRequest('move', {
      match_id: matchId,
      expected_version: match.state_version,
      kind: 'cell',
      cell,
    });
    applyResponse(response);
    if (response.match.status === 'completed') await loadProfile();
  });

  const leaveMatch = () => run('leave', async () => {
    /* الوضع المجاني: مغادرة فورية بلا أي طلب خادم — لا يوجد رهان */
    if (isLocal) {
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/games' as never);
      return;
    }
    await partyRequest('leave', { match_id: matchId });
    await loadProfile();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/games' as never);
  });

  const forfeit = () => {
    if (isLocal) {
      /* الوضع المجاني: «الانسحاب» = إنهاء اللعبة التدريبية والعودة — بلا خسارة رهان */
      Alert.alert('إنهاء اللعبة', 'مباراة تدريبية بلا رهان — إنهاؤها لن يمس رصيدك.', [
        { text: 'متابعة اللعب', style: 'cancel' },
        { text: 'إنهاء', style: 'destructive', onPress: () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/games' as never); } },
      ]);
      return;
    }
    Alert.alert('الانسحاب', 'إن انسحبت فستخسر رهان الدخول. هل تريد المتابعة؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'انسحاب', style: 'destructive',
        onPress: () => void run('forfeit', async () => {
          await partyRequest('forfeit', { match_id: matchId });
          await loadProfile();
          void refresh();
        }),
      },
    ]);
  };

  /** الوضع المجاني: بدء جولة جديدة بتصفير المحرك المحلي. */
  const restartSolo = () => {
    resetSolo();
    timeoutGuard.current = null;
  };

  const shareCode = async () => {
    if (!match) return;
    if (Platform.OS === 'web') {
      try {
        const clipboard = (globalThis as unknown as { navigator?: { clipboard?: { writeText?: (v: string) => Promise<void> } } }).navigator?.clipboard;
        await clipboard?.writeText?.(match.match_code);
        Alert.alert('تم النسخ', `رمز المباراة: ${match.match_code}`);
      } catch { Alert.alert('رمز المباراة', match.match_code); }
      return;
    }
    try { await Share.share({ message: `انضم لمباراة ${TITLES[match.game_type] ?? 'لعبة'} على وتر. الرمز: ${match.match_code}` }); }
    catch { Alert.alert('رمز المباراة', match.match_code); }
  };

  const accent = mySeat !== null ? LUDO_SEAT_COLORS[mySeat] ?? colors.teal : colors.teal;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <LinearGradient colors={['#0D0B1A', '#171033', '#0D0B1A']} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.orbBig} pointerEvents="none" />
      <View style={styles.orbSmall} pointerEvents="none" />
      <FloatIcon anim={ambient} style={{ top: '13%', right: 18 }}><Crown size={20} color="rgba(244,189,85,0.3)" /></FloatIcon>
      <FloatIcon anim={ambient} style={{ top: '32%', left: 14 }}><Trophy size={18} color="rgba(88,214,193,0.28)" /></FloatIcon>
      <FloatIcon anim={ambient} style={{ top: '64%', right: 14 }}><Coins size={18} color="rgba(244,189,85,0.26)" /></FloatIcon>

      <View style={{ paddingTop: insets.top }}>
        <GameHeader
          title={match ? TITLES[match.game_type] ?? 'مباراة' : 'مباراة'}
          subtitle={isSolo ? 'لعب مجاني ضد البرنامج' : match ? `مباراة ${match.match_code}` : 'جارٍ التحميل…'}
          balance={profile?.balance_gold ?? 0}
          accent={accent}
          badge={isSolo ? 'مجاني' : match?.is_test ? 'تدريبي' : undefined}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: space.xl + insets.bottom }]} showsVerticalScrollIndicator={false}>
        {loading && !match ? (
          <Reveal>
            <View style={styles.card}>
              <Skeleton height={22} width="50%" />
              <Skeleton height={180} style={{ marginTop: space.md }} />
              <Skeleton height={46} style={{ marginTop: space.md }} />
            </View>
          </Reveal>
        ) : !match ? (
          <EmptyState
            icon={<Gamepad2 size={26} color={colors.teal} />}
            title="تعذّر تحميل المباراة"
            caption={error ?? 'قد تكون انتهت أو لا تملك صلاحية عرضها.'}
            actionLabel="إعادة المحاولة"
            onAction={() => void refresh()}
          />
        ) : (
          <>
            {match.status === 'waiting' ? (
              <WaitingRoom match={match} players={joined} userId={user?.id ?? null} busy={busy}
                onShare={() => void shareCode()} onStart={startMatch} onLeave={leaveMatch} />
            ) : null}

            {match.status === 'playing' ? (
              <PlayingStage match={match} mySeat={mySeat} legalMoves={legalMoves} isMyTurn={isMyTurn}
                remaining={remaining} busy={busy} turnPulse={turnPulse} reduced={reduced} solo={isSolo}
                onRoll={rollDie} onToken={moveToken} onCell={playCell} onForfeit={forfeit} />
            ) : null}

            {match.status === 'completed' || match.status === 'cancelled' || match.status === 'expired' ? (
              <FinishedStage match={match} userId={user?.id ?? null} reduced={reduced} solo={isSolo}
                onRematch={restartSolo}
                onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/games' as never); }} />
            ) : null}

            {match.status === 'waiting' ? (
              <Reveal index={2}>
                <PlayersCard title="اللاعبون" players={joined} userId={user?.id ?? null}
                  emptySlots={match.max_players - joined.length} />
              </Reveal>
            ) : null}
            {match.status === 'playing' && mySeat !== null ? (
              <Reveal index={2}>
                <PlayersCard title="المقاعد" players={joined} userId={user?.id ?? null} turnUserId={match.turn_user_id} />
              </Reveal>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function CardBox({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function PlayersCard({ title, players, userId, emptySlots = 0, turnUserId = null }: {
  title: string; players: PartyPlayer[]; userId: string | null; emptySlots?: number; turnUserId?: string | null;
}) {
  return (
    <CardBox>
      <View style={styles.sectionHead}>
        <Users size={16} color={colors.teal} />
        <AppText variant="label" color={colors.text}>{title}</AppText>
      </View>
      <View style={styles.players}>
        {players.map((p) => (
          <PlayerRow key={p.user_id} player={p} isMe={p.user_id === userId}
            seatColor={LUDO_SEAT_COLORS[p.seat] ?? colors.teal}
            seatLabel={LUDO_SEAT_LABELS[p.seat] ?? `مقعد ${p.seat}`}
            active={turnUserId === p.user_id} />
        ))}
        {Array.from({ length: Math.max(0, emptySlots) }).map((_, i) => (
          <View key={`e-${i}`} style={styles.playerRow}>
            <View style={[styles.playerDot, { backgroundColor: 'rgba(255,255,255,0.1)' }]} />
            <AppText variant="caption" color={colors.textMuted}>بانتظار لاعب…</AppText>
          </View>
        ))}
      </View>
    </CardBox>
  );
}

function WaitingRoom({ match, players, userId, busy, onShare, onStart, onLeave }: {
  match: PartyMatch; players: PartyPlayer[]; userId: string | null; busy: string | null;
  onShare: () => void; onStart: () => void; onLeave: () => void;
}) {
  const isHost = players[0]?.user_id === userId;
  return (
    <Reveal>
      <CardBox>
        <View style={styles.sectionHead}>
          <Gamepad2 size={16} color={colors.teal} />
          <AppText variant="label" color={colors.text}>رمز المباراة</AppText>
        </View>
        <View style={styles.codeRow}>
          <AppText variant="h1" color={colors.teal} style={styles.code}>{match.match_code}</AppText>
          <Pressable onPress={onShare} accessibilityRole="button" accessibilityLabel="مشاركة الرمز"
            style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.7 }]}>
            <Share2 size={14} color={colors.teal} />
            <AppText variant="micro" color={colors.teal}>مشاركة</AppText>
          </Pressable>
        </View>
        <AppText variant="caption" color={colors.textSecondary}>
          {match.is_test ? 'مباراة تدريبية: بلا أي حركة رصيد حقيقية.'
            : `رهان الدخول ${match.entry_fee.toLocaleString('ar')} Coin للاعب.`}
        </AppText>
        <View style={styles.waitMeta}>
          <View style={styles.metaChip}><Users size={13} color={colors.textSecondary} />
            <AppText variant="micro" color={colors.textSecondary}>{players.length}/{match.max_players}</AppText>
          </View>
          <AppText variant="micro" color={players.length >= 2 ? colors.teal : colors.gold}>
            {players.length >= 2 ? 'جاهز للبدء' : 'بانتظار لاعبين…'}
          </AppText>
        </View>
        <Button label={isHost ? 'ابدأ المباراة' : 'ابدأ الآن'} variant="primary" fullWidth
          loading={busy === 'start'} disabled={players.length < 2 || busy !== null}
          icon={<Play size={16} color={colors.inkTeal} />} onPress={onStart} />
        <Button label="مغادرة واسترداد الرهان" variant="ghost" size="sm" fullWidth
          loading={busy === 'leave'} disabled={busy !== null}
          icon={<LogOut size={14} color={colors.text} />} onPress={onLeave} />
      </CardBox>
    </Reveal>
  );
}

function PlayingStage({ match, mySeat, legalMoves, isMyTurn, remaining, busy, turnPulse, reduced, solo = false,
  onRoll, onToken, onCell, onForfeit }: {
  match: PartyMatch; mySeat: number | null; legalMoves: number[]; isMyTurn: boolean;
  remaining: number | null; busy: string | null; turnPulse: Animated.Value; reduced: boolean; solo?: boolean;
  onRoll: () => void; onToken: (t: number) => void; onCell: (c: number) => void; onForfeit: () => void;
}) {
  const ludo = match.game_type === 'ludo' ? toLudoState(match.state) : null;
  const ttt = match.game_type === 'tictactoe' ? toTicTacToeState(match.state) : null;
  const turnPlayer = match.players.find((p) => p.user_id === match.turn_user_id);
  const turnLabel = turnPlayer
    ? mySeat !== null && turnPlayer.seat === mySeat ? 'دورك الآن — انطلق!' : `دور ${turnPlayer.display_name ?? 'الخصم'}`
    : 'جارٍ التحديث…';
  const glow = useMemo(() => turnPulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }), [turnPulse]);
  const isDuel = ttt !== null || match.max_players === 2;
  const me = match.players.find((p) => p.seat === mySeat && p.status === 'joined') ?? null;
  const rival = match.players.find((p) => p.seat !== mySeat && p.status === 'joined') ?? null;
  const firstSeat = ttt?.seats[0] ?? 0;
  const myMark = mySeat !== null && mySeat === firstSeat ? '✕' : '◯';
  const rivalMark = myMark === '✕' ? '◯' : '✕';

  return (
    <>
      <Reveal>
        <CardBox>
          {/* شريط المواجهة: من أنا ومن خصمي — بعلامة إكس-أو أو لون مقعد اللودو */}
          {isDuel ? (
            <View style={styles.vsRow}>
              <VsPlayerChip player={me} mark={ttt ? myMark : undefined} active={isMyTurn} isMe />
              <View style={styles.vsMiddle}>
                <Swords size={15} color={colors.textMuted} />
              </View>
              <VsPlayerChip player={rival} mark={ttt ? rivalMark : undefined} active={!isMyTurn} />
            </View>
          ) : null}

          {/* شريط الدور: حالة موسّعة + عدّاد المهلة */}
          <View style={[styles.turnRow, !isMyTurn && styles.turnRowOpp]}>
            <Animated.View style={[styles.turnDot, { opacity: glow }, !isMyTurn && styles.turnDotIdle]} />
            <AppText variant="label" color={isMyTurn ? colors.teal : colors.text} style={{ flex: 1 }}>
              {turnLabel}
            </AppText>
            {remaining !== null && remaining > 0 ? (
              <View style={[styles.timerChip, remaining <= 10 && styles.timerUrgent]}>
                <Clock size={12} color={remaining <= 10 ? colors.danger : colors.textSecondary} />
                <AppText variant="micro" color={remaining <= 10 ? colors.danger : colors.textSecondary}>{remaining} ث</AppText>
              </View>
            ) : null}
          </View>

          {ludo ? (
            <View style={styles.stage}>
              <View style={styles.dieRow}>
                <LudoDie value={ludo.die} active={isMyTurn && ludo.phase === 'roll'} rolling={busy === 'roll'} reduced={reduced} />
                <View style={{ flex: 1, gap: 3 }}>
                  <AppText variant="caption" color={colors.text}>
                    {ludo.message || (ludo.phase === 'move' ? 'اختر قطعة للتحريك.' : 'ارمِ النرد لبدء دورك.')}
                  </AppText>
                  {isMyTurn && ludo.phase === 'move' && legalMoves.length > 0 ? (
                    <AppText variant="micro" color={colors.teal}>
                      قطع قابلة للتحريك: {legalMoves.map((t) => t + 1).join('، ')}
                    </AppText>
                  ) : null}
                </View>
              </View>

              <LudoBoard state={ludo} mySeat={mySeat} legalMoves={legalMoves}
                onTokenPress={onToken} disabled={!isMyTurn || ludo.phase !== 'move' || busy !== null} />

              {isMyTurn && ludo.phase === 'roll' ? (
                <Pressable onPress={onRoll} disabled={busy === 'roll'} accessibilityRole="button"
                  accessibilityLabel="ارمِ النرد"
                  style={({ pressed }) => [styles.rollBtn, busy === 'roll' && { opacity: 0.55 }, pressed && { opacity: 0.85 }]}>
                  <LinearGradient colors={['#58D6C1', '#2E9E8C']} style={StyleSheet.absoluteFill} />
                  <Die value={ludo.die} size={30} tone={busy === 'roll' ? 'rolling' : 'idle'} />
                  <AppText variant="label" color={colors.inkTeal}>ارمِ النرد</AppText>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {ttt ? (
            <View style={styles.stage}>
              <View style={styles.gridWrap}>
                <TicTacToeGrid board={ttt.board} seats={ttt.seats} winningLine={ttt.winningLine}
                  onCell={onCell} disabled={!isMyTurn || ttt.phase !== 'playing' || busy !== null} />
              </View>
              <AppText variant="caption" color={colors.textSecondary} style={styles.stageHint}>
                {ttt.message || 'اضغط خانة فارغة لوضع علامتك.'}
              </AppText>
            </View>
          ) : null}
        </CardBox>
      </Reveal>
      <Pressable onPress={onForfeit} accessibilityRole="button" accessibilityLabel={solo ? 'إنهاء اللعبة' : 'انسحاب'}
        style={({ pressed }) => [styles.forfeitBtn, pressed && { opacity: 0.7 }]}>
        <X size={13} color={colors.danger} />
        <AppText variant="micro" color={colors.danger}>{solo ? 'إنهاء اللعبة التدريبية' : 'انسحاب من المباراة'}</AppText>
      </Pressable>
    </>
  );
}

/** شريحة لاعب في شريط المواجهة: علامة إكس-أو أو لون مقعد + اسم + مؤشر دور متوهج. */
function VsPlayerChip({ player, mark, active, isMe = false }: {
  player: PartyPlayer | null; mark?: string; active: boolean; isMe?: boolean;
}) {
  const seatColor = player ? LUDO_SEAT_COLORS[player.seat] ?? colors.teal : colors.textMuted;
  return (
    <View style={[styles.vsPlayer, active && styles.vsPlayerActive]}>
      {mark ? (
        <View style={[styles.vsMark, { borderColor: seatColor, backgroundColor: `${seatColor}1F` }]}>
          <AppText variant="micro" color={seatColor}>{mark}</AppText>
        </View>
      ) : (
        <View style={[styles.playerDot, { backgroundColor: seatColor, shadowColor: seatColor, shadowOpacity: active ? 0.9 : 0.3, shadowRadius: 8 }]} />
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <AppText variant="caption" color={colors.text} numberOfLines={1}>
          {player ? `${player.display_name ?? 'لاعب'}${isMe ? ' (أنت)' : ''}` : '…'}
        </AppText>
        {active ? <AppText variant="micro" color={colors.teal}>يلعب الآن</AppText>
          : <AppText variant="micro" color={colors.textMuted}>{isMe ? 'مقعدك' : 'الخصم'}</AppText>}
      </View>
      {active ? <Animated.View style={[styles.turnDot, { opacity: 1 }]} /> : null}
    </View>
  );
}

function FinishedStage({ match, userId, reduced, solo = false, onRematch, onBack }: {
  match: PartyMatch; userId: string | null; reduced: boolean; solo?: boolean;
  onRematch?: () => void; onBack?: () => void;
}) {
  const winner = match.players.find((p) => p.user_id === match.winner_id);
  const iWon = Boolean(match.winner_id && match.winner_id === userId);
  const forfeited = match.players.find((p) => p.status === 'forfeited') ?? null;
  const abandoned = match.status === 'completed' && !match.winner_id && forfeited !== null;
  const draw = !match.winner_id && match.status === 'completed' && !abandoned;
  const myPayout = match.players.find((p) => p.user_id === userId)?.payout ?? 0;
  return (
    <Reveal>
      <CardBox>
        {iWon ? <WinCelebration reduced={reduced} /> : null}
        <View style={styles.sectionHead}>
          <Trophy size={16} color={colors.gold} />
          <AppText variant="label" color={colors.text}>نتيجة المباراة</AppText>
        </View>
        <GameResultBanner
          won={iWon}
          title={match.status === 'expired' ? 'أُلغيت المباراة' : abandoned ? 'انتهت المباراة' : draw ? 'تعادل' : iWon ? (solo ? 'فزت ضد البرنامج!' : 'فزت!') : solo ? 'البرنامج فاز' : 'انتهت المباراة'}
          detail={solo
            ? 'مباراة تدريبية ضد البرنامج — بلا أي حركة رصيد.'
            : match.status === 'expired'
              ? 'أُلغيت لعدم اكتمال اللاعبين، وأُعيد رهان الدخول.'
              : abandoned
                ? myPayout > 0 ? `${forfeited?.display_name ?? 'لاعب'} انسحب — أُعيد إليك رهان الدخول.`
                  : `${forfeited?.display_name ?? 'لاعب'} انسحب وخسر رهانه.`
                : draw ? 'أُعيد رهان الدخول للطرفين.'
                  : winner ? `${winner.display_name ?? 'لاعب'} فاز${myPayout > 0 ? ` — عاد إليك ${myPayout.toLocaleString('ar')} Coin` : ''}`
                    : match.status === 'cancelled' ? 'أُلغيت المباراة.' : 'انتهت الجولة.'}
        />
        <View style={styles.players}>
          {match.players.map((p) => (
            <View key={p.user_id} style={styles.playerRow}>
              <View style={[styles.playerDot, { backgroundColor: LUDO_SEAT_COLORS[p.seat] ?? colors.teal }]} />
              <AppText variant="caption" color={colors.text} style={{ flex: 1 }}>
                {p.display_name ?? 'لاعب'}{p.user_id === userId ? ' (أنت)' : ''}
              </AppText>
              {p.user_id === match.winner_id ? <Trophy size={14} color={colors.gold} /> : null}
              <AppText variant="micro" color={p.payout > 0 ? colors.gold : colors.textSecondary}>
                {p.payout.toLocaleString('ar')} Coin
              </AppText>
            </View>
          ))}
        </View>
        {onRematch || onBack ? (
          <View style={styles.resultActions}>
            {solo && onRematch ? (
              <Button label="جولة جديدة" variant="primary" fullWidth
                icon={<RotateCw size={16} color={colors.inkTeal} />} onPress={onRematch} />
            ) : null}
            {onBack ? (
              <Button label={solo ? 'عودة إلى الألعاب' : 'عودة'} variant="ghost" size="sm" fullWidth onPress={onBack} />
            ) : null}
          </View>
        ) : null}
      </CardBox>
    </Reveal>
  );
}

function PlayerRow({ player, isMe, seatColor, seatLabel, active = false }: {
  player: PartyPlayer; isMe: boolean; seatColor: string; seatLabel: string; active?: boolean;
}) {
  return (
    <View style={[styles.playerRow, active && styles.playerRowActive]}>
      <View style={[styles.playerDot, { backgroundColor: seatColor, shadowColor: seatColor, shadowOpacity: active ? 0.9 : 0.25, shadowRadius: 8 }]} />
      <View style={{ flex: 1, gap: 1 }}>
        <AppText variant="caption" color={colors.text} numberOfLines={1}>
          {player.display_name ?? 'لاعب'}{isMe ? ' (أنت)' : ''}
        </AppText>
        <AppText variant="micro" color={colors.textMuted}>{seatLabel}</AppText>
      </View>
      {active ? <AppText variant="micro" color={colors.teal}>دوره</AppText> : null}
    </View>
  );
}

function LudoDie({ value, active, rolling, reduced }: {
  value: number | null; active: boolean; rolling: boolean; reduced: boolean;
}) {
  const [face, setFace] = useState<number>(value ?? 1);
  const shake = useRef(new Animated.Value(0)).current;
  const previousCleanup = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!rolling) { setFace(value ?? 1); shake.setValue(0); return undefined; }
    const timer = setInterval(() => setFace((c) => (c % 6) + 1), 90);
    if (!reduced) {
      const shakeLoop = repeatAnimation(() => Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 90, useNativeDriver: true }),
      ]));
      previousCleanup.current = () => shakeLoop.stop();
    }
    return () => { clearInterval(timer); previousCleanup.current?.(); previousCleanup.current = null; };
  }, [rolling, value, reduced, shake]);
  const rotate = shake.interpolate({ inputRange: [-1, 1], outputRange: ['-8deg', '8deg'] });
  return (
    <Animated.View style={[styles.dieWrap, active && styles.dieActive, value === null && !rolling && styles.dieIdle, { transform: [{ rotate }] }]}>
      <Die value={rolling ? face : value} size={54} tone={rolling || active ? 'rolling' : 'idle'} />
    </Animated.View>
  );
}

function TicTacToeGrid({ board, seats, winningLine, onCell, disabled }: {
  board: Array<number | null>; seats: number[]; winningLine: number[] | null;
  onCell: (c: number) => void; disabled: boolean;
}) {
  const firstSeat = seats[0] ?? 0;
  /* شبكة 3×3 ثابتة الأعمدة: الخلايا تتمدد على الشاشات الصغيرة وتُحكم على الكبيرة */
  return (
    <View style={styles.gridWrap}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.gridRow}>
          {[0, 1, 2].map((col) => {
            const i = row * 3 + col;
            const owner = board[i] ?? null;
            const isWin = winningLine?.includes(i) ?? false;
            const tint = owner === null ? colors.teal : LUDO_SEAT_COLORS[owner] ?? colors.teal;
            const open = !disabled && owner === null;
            return (
              <Pressable key={i} disabled={!open} onPress={() => onCell(i)} accessibilityRole="button"
                accessibilityLabel={`خانة ${i + 1}`}
                style={({ pressed }) => [styles.tttCell,
                  { backgroundColor: owner === null ? 'rgba(8,12,26,0.7)' : `${tint}22` },
                  open && styles.tttOpen,
                  owner !== null && { borderColor: `${tint}66` },
                  isWin && styles.tttWin,
                  pressed && open && { transform: [{ scale: 0.96 }], opacity: 0.85 }]}>
                {owner === null ? null : (
                  <AppText variant="display" color={tint} style={{ textShadowColor: tint, textShadowRadius: 14 }}>
                    {owner === firstSeat ? '✕' : '◯'}
                  </AppText>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0D0B1A' },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xl },
  orbBig: {
    position: 'absolute', top: -140, left: -110, width: 320, height: 320, borderRadius: 160,
    backgroundColor: 'rgba(88,214,193,0.07)',
  },
  orbSmall: {
    position: 'absolute', bottom: -120, left: -90, width: 280, height: 280, borderRadius: 140,
    backgroundColor: 'rgba(122,75,200,0.12)',
  },
  floatIcon: { position: 'absolute' },
  card: {
    borderRadius: radius.lg, padding: space.md, gap: space.sm,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1, borderColor: 'rgba(160,140,235,0.32)',
  },
  sectionHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  code: { letterSpacing: 6 },
  outlineBtn: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.tealLine, backgroundColor: colors.tealSoft,
  },
  waitMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm },
  metaChip: {
    flexDirection: 'row-reverse', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(150,130,220,0.2)',
  },
  players: { gap: 4 },
  playerRow: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm,
    paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.sm,
    backgroundColor: 'rgba(0,0,0,0.24)', borderWidth: 1, borderColor: 'rgba(160,140,235,0.22)',
  },
  playerRowActive: { borderColor: colors.tealLine, backgroundColor: colors.tealSoft },
  playerDot: { width: 11, height: 11, borderRadius: 6 },
  turnRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 11, paddingHorizontal: space.md, borderRadius: radius.md,
    backgroundColor: 'rgba(88,214,193,0.09)', borderWidth: 1, borderColor: colors.tealLine,
  },
  turnRowOpp: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(160,140,235,0.25)',
  },
  turnDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.teal },
  turnDotIdle: { backgroundColor: colors.textMuted },
  vsRow: { flexDirection: 'row-reverse', alignItems: 'stretch', gap: 8 },
  vsPlayer: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, paddingHorizontal: 9, borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.28)', borderWidth: 1, borderColor: 'rgba(160,140,235,0.22)',
  },
  vsPlayerActive: {
    borderColor: colors.tealLine, backgroundColor: colors.tealSoft,
    shadowColor: colors.teal, shadowOpacity: 0.28, shadowRadius: 10, elevation: 3,
  },
  vsMark: {
    width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
  },
  vsMiddle: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 1 },
  timerChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.25)', borderWidth: 1, borderColor: 'rgba(160,140,235,0.35)',
  },
  timerUrgent: { borderColor: colors.dangerLine, backgroundColor: colors.dangerSoft },
  stage: { gap: space.sm },
  dieRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dieWrap: { borderRadius: radius.md, padding: 4, backgroundColor: 'rgba(0,0,0,0.25)' },
  dieActive: {
    backgroundColor: colors.tealSoft,
    shadowColor: colors.teal, shadowOpacity: 0.65, shadowRadius: 12, elevation: 5,
  },
  dieIdle: { opacity: 0.45 },
  rollBtn: {
    minHeight: 58, borderRadius: radius.pill, overflow: 'hidden',
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: space.sm,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
    shadowColor: colors.teal, shadowOpacity: 0.55, shadowRadius: 14, elevation: 6,
  },
  forfeitBtn: {
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6,
    minHeight: 40, alignSelf: 'center', paddingHorizontal: 22, borderRadius: radius.pill,
    backgroundColor: 'rgba(255,90,90,0.07)', borderWidth: 1, borderColor: 'rgba(255,120,120,0.3)',
  },
  resultActions: { gap: space.sm },
  celebrate: { position: 'absolute', left: '50%', top: 40, width: 0, height: 0, zIndex: 1 },
  celebrateRay: { position: 'absolute', left: -2, top: -70, width: 4, height: 70, backgroundColor: 'rgba(244,189,85,0.16)' },
  tttCell: {
    flex: 1, aspectRatio: 1, borderRadius: radius.md, borderWidth: 1,
    borderColor: 'rgba(160,140,235,0.35)', alignItems: 'center', justifyContent: 'center',
  },
  tttOpen: { borderColor: colors.tealLine, backgroundColor: colors.tealSoft },
  tttWin: {
    borderColor: colors.gold, borderWidth: 2, backgroundColor: 'rgba(244,189,85,0.14)',
    shadowColor: colors.gold, shadowOpacity: 0.55, shadowRadius: 14, elevation: 6,
  },
  gridWrap: { width: '100%', maxWidth: 348, alignSelf: 'center', gap: 9 },
  gridRow: { flexDirection: 'row-reverse', gap: 9 },
  stageHint: { textAlign: 'center', alignSelf: 'center' },
});
