/**
 * Wattar — شاشة مباراة جماعية (لودو / إكس-أو).
 *
 * تعرض حالة المباراة القادمة من الخادم وترسل نيّة اللاعب فقط.
 * لا تُحسب أي نتيجة أو رصيد هنا؛ الخادم هو المرجع الوحيد.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Clock, LogOut, Play, Share2, Trophy, Users, X } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { colors, radius, space } from '@/lib/theme';
import { AppText, Button, Card, EmptyState, Reveal, Skeleton } from '@/components/ui';
import { ResponsiveGrid } from '@/components/ui/Grid';
import { GameHeader } from '@/components/GameHeader';
import { GameResultBanner } from '@/components/GameStage';
import { LudoBoard, LudoLegend } from '@/components/party/LudoBoard';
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

const GAME_TITLES: Record<string, string> = {
  ludo: 'لودو',
  tictactoe: 'إكس-أو',
};

export function PartyMatchView({ matchId }: { matchId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const { match, legalMoves, loading, error, refresh, applyResponse } = usePartyMatch(matchId);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timeoutGuard = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const mySeat = useMemo(() => seatForUser(match, user?.id ?? null), [match, user?.id]);
  const joinedPlayers = useMemo(
    () => (match?.players ?? []).filter((player) => player.status === 'joined'),
    [match?.players],
  );
  const isMyTurn = Boolean(match && user && match.turn_user_id === user.id);
  const remaining = match?.turn_deadline
    ? Math.max(0, Math.ceil((new Date(match.turn_deadline).getTime() - now) / 1000))
    : null;

  // عند وصول العدّاد للصفر يطلب أحد المشاركين تمرير الدور من الخادم.
  // الخادم يتحقق من المهلة ومن الإصدار، لذا التكرار أو سباق الطرفين آمن.
  useEffect(() => {
    if (!match || match.status !== 'playing' || remaining === null || remaining > 0) return;
    const guardKey = `${match.match_id}:${match.state_version}`;
    const last = timeoutGuard.current;
    // محاولة واحدة كل 5 ثوانٍ لنفس الإصدار: تكفي لسباق الساعة مع الخادم
    // ولا تترك المباراة معلّقة إن رُفض الطلب قبل انتهاء المهلة بقليل.
    if (last && last.key === guardKey && Date.now() - last.at < 5000) return;
    timeoutGuard.current = { key: guardKey, at: Date.now() };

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
  }, [applyResponse, loadProfile, match, refresh, remaining]);

  // الإلغاء/انتهاء الصلاحية قد يحدث خارج اللعب (تنظيف خادمي): نحدّث الرصيد مرة واحدة.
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
    try {
      await action();
    } catch (caught: unknown) {
      Alert.alert('تعذّر تنفيذ الطلب', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const startMatch = () => run('start', async () => {
    const response = await partyRequest('start', { match_id: matchId });
    applyResponse(response);
    void refresh();
  });

  const rollDie = () => run('roll', async () => {
    if (!match) return;
    const response = await partyRequest('move', {
      match_id: matchId,
      expected_version: match.state_version,
      kind: 'roll',
    });
    applyResponse(response);
  });

  const moveToken = (token: number) => run(`token-${token}`, async () => {
    if (!match) return;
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
    const response = await partyRequest('move', {
      match_id: matchId,
      expected_version: match.state_version,
      cell,
    });
    applyResponse(response);
    if (response.match.status === 'completed') await loadProfile();
  });

  const leaveMatch = () => run('leave', async () => {
    await partyRequest('leave', { match_id: matchId });
    await loadProfile();
    // قد تُفتح المباراة من إشعار أو رابط مباشر بلا سجل تنقّل.
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/games' as never);
  });

  const forfeit = () => {
    Alert.alert('الانسحاب', 'إن انسحبت فستخسر رهان الدخول. هل تريد المتابعة؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'انسحاب',
        style: 'destructive',
        onPress: () => void run('forfeit', async () => {
          await partyRequest('forfeit', { match_id: matchId });
          await loadProfile();
          void refresh();
        }),
      },
    ]);
  };

  const shareCode = async () => {
    if (!match) return;
    const message = `انضم لمباراة ${GAME_TITLES[match.game_type] ?? 'لعبة'} على وتر. رمز المباراة: ${match.match_code}`;
    if (Platform.OS === 'web') {
      try {
        const clipboard = (globalThis as unknown as { navigator?: { clipboard?: { writeText?: (value: string) => Promise<void> } } }).navigator?.clipboard;
        await clipboard?.writeText?.(match.match_code);
        Alert.alert('تم النسخ', `رمز المباراة: ${match.match_code}`);
      } catch {
        Alert.alert('رمز المباراة', match.match_code);
      }
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      Alert.alert('رمز المباراة', match.match_code);
    }
  };

  const title = match ? (GAME_TITLES[match.game_type] ?? 'مباراة') : 'مباراة';
  const accent = mySeat !== null ? LUDO_SEAT_COLORS[mySeat] ?? colors.gold : colors.gold;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <GameHeader
        title={title}
        subtitle={match ? `مباراة ${match.match_code}` : 'جارٍ التحميل…'}
        balance={profile?.balance_gold ?? 0}
        accent={accent}
        badge={match?.is_test ? 'تدريبي' : undefined}
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: space.xl + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {loading && !match ? (
          <Card padded style={styles.card}>
            <Skeleton height={22} width="50%" />
            <Skeleton height={160} style={{ marginTop: space.md }} />
            <Skeleton height={46} style={{ marginTop: space.md }} />
          </Card>
        ) : !match ? (
          <EmptyState
            icon={<Users size={26} color={colors.textSecondary} />}
            title="تعذّر تحميل المباراة"
            caption={error ?? 'قد تكون انتهت أو لا تملك صلاحية عرضها.'}
            actionLabel="إعادة المحاولة"
            onAction={() => void refresh()}
          />
        ) : (
          <>
            {match.status === 'waiting' ? (
              <WaitingRoom
                match={match}
                players={joinedPlayers}
                userId={user?.id ?? null}
                busy={busy}
                onShare={() => void shareCode()}
                onStart={startMatch}
                onLeave={leaveMatch}
              />
            ) : null}

            {match.status === 'playing' ? (
              <PlayingStage
                match={match}
                mySeat={mySeat}
                legalMoves={legalMoves}
                isMyTurn={isMyTurn}
                remaining={remaining}
                busy={busy}
                onRoll={rollDie}
                onToken={moveToken}
                onCell={playCell}
                onForfeit={forfeit}
              />
            ) : null}

            {match.status === 'completed' || match.status === 'cancelled' || match.status === 'expired' ? (
              <FinishedStage match={match} userId={user?.id ?? null} />
            ) : null}

            {match.status === 'waiting' ? (
              <Card padded style={styles.card}>
                <AppText variant="label" color={colors.text}>اللاعبون</AppText>
                <View style={styles.players}>
                  {joinedPlayers.map((player) => (
                    <PlayerRow
                      key={player.user_id}
                      player={player}
                      isMe={player.user_id === user?.id}
                      seatColor={LUDO_SEAT_COLORS[player.seat] ?? colors.gold}
                      seatLabel={LUDO_SEAT_LABELS[player.seat] ?? `مقعد ${player.seat}`}
                    />
                  ))}
                  {Array.from({ length: Math.max(0, match.max_players - joinedPlayers.length) }).map((_, index) => (
                    <View key={`empty-${index}`} style={styles.playerRow}>
                      <View style={[styles.playerDot, { backgroundColor: colors.surfaceMuted }]} />
                      <AppText variant="caption" color={colors.textMuted}>بانتظار لاعب…</AppText>
                    </View>
                  ))}
                </View>
              </Card>
            ) : null}

            {match.status === 'playing' && mySeat !== null ? (
              <Card padded style={styles.card}>
                <AppText variant="label" color={colors.text}>المقاعد</AppText>
                <View style={styles.players}>
                  {joinedPlayers.map((player) => (
                    <PlayerRow
                      key={player.user_id}
                      player={player}
                      isMe={player.user_id === user?.id}
                      seatColor={LUDO_SEAT_COLORS[player.seat] ?? colors.gold}
                      seatLabel={LUDO_SEAT_LABELS[player.seat] ?? `مقعد ${player.seat}`}
                      active={match.turn_user_id === player.user_id}
                    />
                  ))}
                </View>
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function WaitingRoom({
  match,
  players,
  userId,
  busy,
  onShare,
  onStart,
  onLeave,
}: {
  match: PartyMatch;
  players: PartyPlayer[];
  userId: string | null;
  busy: string | null;
  onShare: () => void;
  onStart: () => void;
  onLeave: () => void;
}) {
  const isHost = players[0]?.user_id === userId;
  const enough = players.length >= 2;
  return (
    <Reveal>
      <Card padded style={styles.card} borderColor={colors.tealLine}>
        <View style={styles.codeHeader}>
          <View style={styles.codeCopy}>
            <AppText variant="micro" color={colors.teal}>رمز المباراة</AppText>
            <AppText variant="h1" color={colors.text} style={styles.code}>{match.match_code}</AppText>
          </View>
          <Button
            label="مشاركة"
            size="sm"
            variant="teal"
            icon={<Share2 size={14} color={colors.inkTeal} />}
            onPress={onShare}
          />
        </View>
        <AppText variant="caption" color={colors.textSecondary}>
          {match.is_test
            ? 'مباراة تدريبية: لا يُخصم ولا يُضاف أي رصيد حقيقي.'
            : `رهان الدخول ${match.entry_fee.toLocaleString('ar')} Coin للاعب.`}
        </AppText>
        <View style={styles.waitingMeta}>
          <View style={styles.metaChip}>
            <Users size={13} color={colors.textSecondary} />
            <AppText variant="micro" color={colors.textSecondary}>
              {players.length}/{match.max_players}
            </AppText>
          </View>
          {!enough ? (
            <AppText variant="micro" color={colors.gold}>بانتظار لاعبين…</AppText>
          ) : (
            <AppText variant="micro" color={colors.teal}>جاهز للبدء</AppText>
          )}
        </View>
        <Button
          label={isHost ? 'ابدأ المباراة' : 'ابدأ الآن'}
          variant="primary"
          fullWidth
          loading={busy === 'start'}
          disabled={!enough || busy !== null}
          icon={<Play size={16} color={colors.text} />}
          onPress={onStart}
        />
        <Button
          label="مغادرة واسترداد الرهان"
          variant="ghost"
          size="sm"
          fullWidth
          loading={busy === 'leave'}
          disabled={busy !== null}
          icon={<LogOut size={14} color={colors.text} />}
          onPress={onLeave}
        />
      </Card>
    </Reveal>
  );
}

function PlayingStage({
  match,
  mySeat,
  legalMoves,
  isMyTurn,
  remaining,
  busy,
  onRoll,
  onToken,
  onCell,
  onForfeit,
}: {
  match: PartyMatch;
  mySeat: number | null;
  legalMoves: number[];
  isMyTurn: boolean;
  remaining: number | null;
  busy: string | null;
  onRoll: () => void;
  onToken: (token: number) => void;
  onCell: (cell: number) => void;
  onForfeit: () => void;
}) {
  const ludo = toLudoState(match.state);
  const ttt = toTicTacToeState(match.state);
  const turnPlayer = match.players.find((player) => player.user_id === match.turn_user_id);
  const turnLabel = turnPlayer
    ? mySeat !== null && turnPlayer.seat === mySeat
      ? 'دورك الآن'
      : `دور ${turnPlayer.display_name ?? 'الخصم'}`
    : 'جارٍ التحديث…';

  return (
    <>
      <Reveal>
        <Card padded style={styles.card}>
          <View style={styles.turnRow}>
            <View style={[styles.turnDot, { backgroundColor: isMyTurn ? colors.teal : colors.textMuted }]} />
            <AppText variant="title" color={isMyTurn ? colors.teal : colors.text} style={styles.turnLabel}>
              {turnLabel}
            </AppText>
            {remaining !== null ? (
              <View style={[styles.timerChip, remaining <= 10 && styles.timerChipUrgent]}>
                <Clock size={12} color={remaining <= 10 ? colors.danger : colors.textSecondary} />
                <AppText variant="micro" color={remaining <= 10 ? colors.danger : colors.textSecondary}>
                  {remaining} ث
                </AppText>
              </View>
            ) : null}
          </View>

          {ludo ? (
            <View style={styles.stageBody}>
              <View style={styles.dieRow}>
                <LudoDie value={ludo.die} active={isMyTurn && ludo.phase === 'roll'} rolling={busy === 'roll'} />
                <View style={styles.dieCopy}>
                  <AppText variant="caption" color={colors.textSecondary}>
                    {ludo.message || (ludo.phase === 'move' ? 'اختر قطعة للتحريك.' : 'ارمِ النرد لبدء دورك.')}
                  </AppText>
                  {isMyTurn && ludo.phase === 'move' && legalMoves.length > 0 ? (
                    <AppText variant="micro" color={colors.teal}>
                      قطع قابلة للتحريك: {legalMoves.map((token) => token + 1).join('، ')}
                    </AppText>
                  ) : null}
                </View>
              </View>

              <LudoBoard
                state={ludo}
                mySeat={mySeat}
                legalMoves={legalMoves}
                onTokenPress={onToken}
                disabled={!isMyTurn || ludo.phase !== 'move' || busy !== null}
              />
              <LudoLegend seats={ludo.seats} />

              {isMyTurn && ludo.phase === 'roll' ? (
                <Button
                  label="ارمِ النرد"
                  variant="gold"
                  fullWidth
                  loading={busy === 'roll'}
                  disabled={busy !== null}
                  onPress={onRoll}
                />
              ) : null}
            </View>
          ) : null}

          {ttt ? (
            <View style={styles.stageBody}>
              <TicTacToeGrid
                board={ttt.board}
                seats={ttt.seats}
                winningLine={ttt.winningLine}
                onCell={onCell}
                disabled={!isMyTurn || ttt.phase !== 'playing' || busy !== null}
              />
              <AppText variant="caption" color={colors.textSecondary}>
                {ttt.message || 'اضغط خانة فارغة لوضع علامتك.'}
              </AppText>
            </View>
          ) : null}
        </Card>
      </Reveal>

      <Button
        label="انسحاب"
        variant="ghost"
        size="sm"
        fullWidth
        icon={<X size={14} color={colors.danger} />}
        onPress={onForfeit}
      />
    </>
  );
}

function FinishedStage({ match, userId }: { match: PartyMatch; userId: string | null }) {
  const winner = match.players.find((player) => player.user_id === match.winner_id);
  const iWon = Boolean(match.winner_id && match.winner_id === userId);
  const forfeited = match.players.find((player) => player.status === 'forfeited') ?? null;
  const abandoned = match.status === 'completed' && !match.winner_id && forfeited !== null;
  const draw = !match.winner_id && match.status === 'completed' && !abandoned;
  const myPayout = match.players.find((player) => player.user_id === userId)?.payout ?? 0;
  const expired = match.status === 'expired';

  return (
    <Reveal>
      <GameResultBanner
        won={iWon}
        title={expired ? 'أُلغيت المباراة' : abandoned ? 'انتهت المباراة' : draw ? 'تعادل' : iWon ? 'فزت!' : 'انتهت المباراة'}
        detail={
          expired
            ? 'أُلغيت المباراة لعدم اكتمال اللاعبين، وأُعيد رهان الدخول إلى كل مشارك.'
            : abandoned
              ? myPayout > 0
                ? `${forfeited?.display_name ?? 'لاعب'} انسحب — أُعيد إليك رهان الدخول.`
                : `${forfeited?.display_name ?? 'لاعب'} انسحب وخسر رهانه، وأُعيد رهان الدخول لبقية اللاعبين.`
              : draw
                ? 'أُعيد رهان الدخول للطرفين.'
                : winner
                  ? `${winner.display_name ?? 'لاعب'} فاز${myPayout > 0 ? ` — عاد إليك ${myPayout.toLocaleString('ar')} Coin` : ''}`
                  : match.status === 'cancelled' ? 'أُلغيت المباراة.' : 'انتهت الجولة.'
        }
      />
      <Card padded style={styles.card}>
        <AppText variant="label" color={colors.text}>النتائج</AppText>
        <View style={styles.players}>
          {match.players.map((player) => (
            <View key={player.user_id} style={styles.playerRow}>
              <View style={[styles.playerDot, { backgroundColor: LUDO_SEAT_COLORS[player.seat] ?? colors.gold }]} />
              <AppText variant="caption" color={colors.text} style={styles.playerName}>
                {player.display_name ?? 'لاعب'}{player.user_id === userId ? ' (أنت)' : ''}
              </AppText>
              {player.user_id === match.winner_id ? <Trophy size={14} color={colors.gold} /> : null}
              <AppText variant="micro" color={player.payout > 0 ? colors.gold : colors.textSecondary}>
                {player.payout.toLocaleString('ar')} Coin
              </AppText>
            </View>
          ))}
        </View>
      </Card>
    </Reveal>
  );
}

function PlayerRow({
  player,
  isMe,
  seatColor,
  seatLabel,
  active = false,
}: {
  player: PartyPlayer;
  isMe: boolean;
  seatColor: string;
  seatLabel: string;
  active?: boolean;
}) {
  return (
    <View style={styles.playerRow}>
      <View style={[styles.playerDot, { backgroundColor: seatColor }]} />
      <View style={styles.playerCopy}>
        <AppText variant="caption" color={colors.text} numberOfLines={1}>
          {player.display_name ?? 'لاعب'}{isMe ? ' (أنت)' : ''}
        </AppText>
        <AppText variant="micro" color={colors.textMuted}>{seatLabel}</AppText>
      </View>
      {active ? <AppText variant="micro" color={colors.teal}>دوره</AppText> : null}
    </View>
  );
}

function LudoDie({ value, active, rolling }: { value: number | null; active: boolean; rolling: boolean }) {
  const [face, setFace] = useState<number>(value ?? 1);

  useEffect(() => {
    if (!rolling) {
      setFace(value ?? 1);
      return;
    }
    const timer = setInterval(() => setFace((current) => (current % 6) + 1), 90);
    return () => clearInterval(timer);
  }, [rolling, value]);

  const tone = rolling || active ? 'rolling' : 'idle';
  return (
    <View style={[styles.dieWrap, active && styles.dieWrapActive, !rolling && value === null && styles.dieWrapIdle]}>
      <Die value={rolling ? face : value} size={58} tone={tone} />
    </View>
  );
}

function TicTacToeGrid({
  board,
  seats,
  winningLine,
  onCell,
  disabled,
}: {
  board: Array<number | null>;
  seats: number[];
  winningLine: number[] | null;
  onCell: (cell: number) => void;
  disabled: boolean;
}) {
  const firstSeat = seats[0] ?? 0;
  return (
    <ResponsiveGrid minColumnWidth={90} gap={8} maxColumns={3} horizontalPadding={0}>
      {Array.from({ length: 9 }).map((_, index) => {
        const owner = board[index] ?? null;
        const isWin = winningLine?.includes(index) ?? false;
        const seatColor = owner === null ? colors.surfaceMuted : LUDO_SEAT_COLORS[owner] ?? colors.primary;
        const canPress = !disabled && owner === null;
        return (
          <Pressable
            key={index}
            disabled={!canPress}
            onPress={() => onCell(index)}
            accessibilityRole="button"
            accessibilityLabel={`خانة ${index + 1}`}
            style={[
              styles.tttCell,
              { backgroundColor: owner === null ? colors.backgroundDeep : `${seatColor}26` },
              canPress && styles.tttCellOpen,
              isWin && { borderColor: colors.gold, borderWidth: 2, backgroundColor: colors.goldSoft },
            ]}
          >
            {owner === null ? null : (
              <AppText
                variant="display"
                color={seatColor}
                style={[styles.tttMark, { textShadowColor: seatColor }]}
              >
                {owner === firstSeat ? '✕' : '◯'}
              </AppText>
            )}
          </Pressable>
        );
      })}
    </ResponsiveGrid>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.backgroundDeep },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xl },
  card: { gap: space.md },
  codeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  codeCopy: { gap: 2 },
  code: { letterSpacing: 6 },
  waitingMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  players: { gap: space.sm },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 6,
  },
  playerDot: { width: 12, height: 12, borderRadius: 6 },
  playerCopy: { flex: 1, minWidth: 0, gap: 1 },
  playerName: { flex: 1, minWidth: 0 },
  turnRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  turnDot: { width: 9, height: 9, borderRadius: 5 },
  turnLabel: { flex: 1, minWidth: 0 },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  timerChipUrgent: { borderColor: colors.dangerLine, backgroundColor: colors.dangerSoft },
  stageBody: { gap: space.md },
  dieRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dieCopy: { flex: 1, minWidth: 0, gap: 3 },
  dieWrap: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  dieWrapActive: {
    backgroundColor: colors.goldHaze,
    shadowColor: colors.goldGlow,
    shadowOpacity: 0.7,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  dieWrapIdle: { opacity: 0.5 },
  tttCell: {
    aspectRatio: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tttCellOpen: { borderColor: colors.primaryGlow, backgroundColor: colors.surfaceGlass },
  tttMark: { lineHeight: 40, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 },
});
