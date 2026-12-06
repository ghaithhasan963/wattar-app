/**
 * Wattar — بهو الألعاب الجماعية (لودو / إكس-أو).
 *
 * إنشاء مباراة، الانضمام برمز، واستئناف مباراة قائمة.
 * كل التحقق المالي على الخادم؛ هذه الشاشة تعرض فقط وتوجّه.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Hash, LogIn, Play, Plus, RotateCw, Users } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, radius, space } from '@/lib/theme';
import { AppText, Button, Card, Reveal } from '@/components/ui';
import { ResponsiveGrid } from '@/components/ui/Grid';
import { GameBetControl, parseValidGameBet } from '@/components/GameBetControl';
import { GameTestModeRow } from '@/components/GamePanels';
import { partyRequest } from '@/lib/partyMatch';
import {
  partyPotPayout,
  toPartyGameConfig,
  type PartyGameType,
  type PublicGame,
} from '@/lib/gameConfig';

interface OpenMatch {
  match_id: string;
  match_code: string;
  bet_amount: number;
  max_players: number;
  players: number;
  host_name: string | null;
  host_avatar: string | null;
}

function parseOpenMatches(raw: unknown): OpenMatch[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const row = entry as Record<string, unknown>;
    if (typeof row.match_id !== 'string' || typeof row.match_code !== 'string') return [];
    return [{
      match_id: row.match_id,
      match_code: row.match_code,
      bet_amount: Number(row.bet_amount ?? 0),
      max_players: Number(row.max_players ?? 2),
      players: Number(row.players ?? 0),
      host_name: typeof row.host_name === 'string' ? row.host_name : null,
      host_avatar: typeof row.host_avatar === 'string' ? row.host_avatar : null,
    }];
  });
}

export function PartyLobby({ game }: { game: PublicGame }) {
  const router = useRouter();
  const profile = useAuthStore((state) => state.profile);
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const balance = profile?.balance_gold ?? 0;

  const config = toPartyGameConfig(game);
  const gameType = game.game_type as PartyGameType;
  const [betAmount, setBetAmount] = useState(String(Math.max(game.min_bet, 100)));
  const [maxPlayers, setMaxPlayers] = useState<2 | 3 | 4>(2);
  const [isPublic, setIsPublic] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [openMatches, setOpenMatches] = useState<OpenMatch[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [loadingOpen, setLoadingOpen] = useState(false);

  const validBet = parseValidGameBet(betAmount, testMode ? Number.MAX_SAFE_INTEGER : balance);

  const loadOpen = useCallback(async () => {
    setLoadingOpen(true);
    try {
      const [openResult, mineResult] = await Promise.all([
        supabase.rpc('list_open_party_matches', { p_game_type: gameType }),
        supabase.rpc('get_my_party_match', { p_game_type: gameType }),
      ]);
      if (!openResult.error) setOpenMatches(parseOpenMatches(openResult.data));
      const mine = mineResult.data as Record<string, unknown> | null;
      setActiveMatchId(mine && typeof mine.match_id === 'string' ? mine.match_id : null);
    } catch {
      setOpenMatches([]);
    } finally {
      setLoadingOpen(false);
    }
  }, [gameType]);

  useEffect(() => {
    void loadOpen();
  }, [loadOpen]);

  const goToMatch = (matchId: string) => {
    router.push(`/match/${matchId}` as never);
  };

  const createMatch = async () => {
    if (busy) return;
    if (validBet === null) {
      Alert.alert('رهان غير صالح', 'أدخل رهاناً صحيحاً ضمن رصيدك.');
      return;
    }
    if (validBet < game.min_bet || validBet > game.max_bet) {
      Alert.alert('خارج الحدود', `الحد المسموح من ${game.min_bet} إلى ${game.max_bet} Coin.`);
      return;
    }
    if (gameType === 'tictactoe' && maxPlayers !== 2) {
      Alert.alert('إكس-أو', 'هذه اللعبة للاعبَين فقط.');
      return;
    }
    setBusy('create');
    try {
      const response = await partyRequest('create', {
        game_type: gameType,
        bet_amount: validBet,
        max_players: maxPlayers,
        is_private: !isPublic,
        test_mode: testMode,
      });
      await loadProfile();
      goToMatch(response.match.match_id);
    } catch (caught: unknown) {
      Alert.alert('تعذّر إنشاء المباراة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(null);
    }
  };

  const joinMatch = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      Alert.alert('رمز غير صالح', 'رمز المباراة 6 أحرف/أرقام.');
      return;
    }
    if (busy) return;
    setBusy('join');
    try {
      const response = await partyRequest('join', { match_code: normalized });
      await loadProfile();
      goToMatch(response.match.match_id);
    } catch (caught: unknown) {
      Alert.alert('تعذّر الانضمام', caught instanceof Error ? caught.message : 'تحقق من الرمز.');
    } finally {
      setBusy(null);
    }
  };

  const seatOptions: Array<2 | 3 | 4> = gameType === 'ludo' ? [2, 3, 4] : [2];

  return (
    <View style={styles.container}>
      {activeMatchId ? (
        <Reveal>
          <Card padded style={styles.resumeCard} borderColor={colors.tealLine} glowColor={colors.tealGlow}>
            <View style={styles.resumeRow}>
              <View style={styles.resumeCopy}>
                <AppText variant="label" color={colors.teal}>لديك مباراة قائمة</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  أكمل مباراتك بدل بدء واحدة جديدة.
                </AppText>
              </View>
              <Button
                label="متابعة"
                size="sm"
                variant="teal"
                icon={<Play size={14} color={colors.inkTeal} />}
                onPress={() => goToMatch(activeMatchId)}
              />
            </View>
          </Card>
        </Reveal>
      ) : null}

      {gameType === 'ludo' || gameType === 'tictactoe' ? (
        <Reveal index={1}>
          <Card padded style={styles.soloCard} borderColor={colors.goldLine} glowColor={colors.goldGlow}>
            <View style={styles.resumeRow}>
              <View style={styles.resumeCopy}>
                <AppText variant="label" color={colors.gold}>لعب مجاني</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  أنت ضد البرنامج — تدريب كامل بلا أي رهان.
                </AppText>
              </View>
              <Button
                label="ابدأ"
                size="sm"
                variant="gold"
                icon={<Play size={14} color={colors.inkGold} />}
                onPress={() => router.push((gameType === 'tictactoe' ? '/match/ttt-solo' : '/match/solo') as never)}
              />
            </View>
          </Card>
        </Reveal>
      ) : null}

      <Reveal index={1}>
        <Card padded style={styles.card}>
          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <AppText variant="micro" color={colors.textSecondary}>اللاعبون</AppText>
              <AppText variant="label" color={colors.text}>
                {gameType === 'ludo' ? '2 – 4' : 'لاعبان'}
              </AppText>
            </View>
            <View style={styles.metric}>
              <AppText variant="micro" color={colors.textSecondary}>حصة الفائز</AppText>
              <AppText variant="label" color={colors.gold}>{Math.round(config.winnerShare * 100)}%</AppText>
            </View>
            <View style={styles.metric}>
              <AppText variant="micro" color={colors.textSecondary}>مدة الدور</AppText>
              <AppText variant="label" color={colors.text}>{config.turnSeconds} ث</AppText>
            </View>
          </View>
          <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
            {gameType === 'ludo'
              ? 'أخرِج قطعك بنرد الستة وأوصلها للمنزل قبل الجميع. الفائز يأخذ حصته من مجموع الرهانات.'
              : 'من يصفّ ثلاث علامات أولاً يفوز. التعادل يُعيد رهان الدخول للطرفين.'}
          </AppText>
        </Card>
      </Reveal>

      <Reveal index={2}>
        <Card padded style={styles.card}>
          <AppText variant="title" color={colors.text}>مباراة جديدة</AppText>
          <GameBetControl
            value={betAmount}
            balance={testMode ? 1_000_000_000 : balance}
            onChange={setBetAmount}
          />
          {seatOptions.length > 1 ? (
            <View style={styles.seatBlock}>
              <AppText variant="label" color={colors.text}>عدد اللاعبين</AppText>
              <View style={styles.seatRow}>
                {seatOptions.map((option) => {
                  const selected = maxPlayers === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setMaxPlayers(option)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[styles.seatChip, selected && styles.seatChipActive]}
                    >
                      <Users size={13} color={selected ? colors.text : colors.textSecondary} />
                      <AppText variant="micro" color={selected ? colors.text : colors.textSecondary}>
                        {option}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <GameTestModeRow enabled={game.test_mode_enabled} value={testMode} onChange={setTestMode} />

          <View style={styles.seatBlock}>
            <AppText variant="label" color={colors.text}>الظهور في القائمة</AppText>
            <View style={styles.seatRow}>
              {[
                { key: 'private', label: 'برمز خاص', value: false },
                { key: 'public', label: 'مباراة عامة', value: true },
              ].map((option) => {
                const selected = isPublic === option.value;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setIsPublic(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.seatChip, selected && styles.seatChipActive]}
                  >
                    <AppText variant="micro" color={selected ? colors.text : colors.textSecondary}>
                      {option.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <AppText variant="micro" color={colors.textMuted}>
              {isPublic
                ? 'ستظهر مباراتك لبقية اللاعبين للانضمام إليها مباشرة.'
                : 'شارك رمز المباراة مع من تريد فقط.'}
            </AppText>
          </View>

          <View style={styles.payoutRow}>
            <AppText variant="caption" color={colors.textSecondary}>
              الجائزة المتوقعة
            </AppText>
            <AppText variant="label" color={colors.gold}>
              {testMode
                ? 'جولة تدريبية بلا رصيد'
                : `${partyPotPayout(validBet ?? 0, maxPlayers, config.winnerShare).toLocaleString('ar')} Coin`}
            </AppText>
          </View>

          <Button
            label={testMode ? 'إنشاء مباراة تدريبية' : 'إنشاء مباراة'}
            variant="primary"
            size="lg"
            fullWidth
            loading={busy === 'create'}
            disabled={busy !== null || validBet === null}
            icon={<Plus size={18} color={colors.text} />}
            onPress={createMatch}
          />
        </Card>
      </Reveal>

      <Reveal index={3}>
        <Card padded style={styles.card}>
          <AppText variant="title" color={colors.text}>الانضمام برمز</AppText>
          <View style={styles.joinRow}>
            <View style={styles.codeInputWrap}>
              <Hash size={15} color={colors.textMuted} />
              <TextInput
                style={styles.codeInput}
                value={joinCode}
                onChangeText={(value) => setJoinCode(value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6))}
                placeholder="AB12CD"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={6}
                accessibilityLabel="رمز المباراة"
              />
            </View>
            <Button
              label="انضمام"
              size="md"
              variant="teal"
              loading={busy === 'join'}
              disabled={busy !== null || joinCode.length !== 6}
              icon={<LogIn size={14} color={colors.inkTeal} />}
              onPress={() => void joinMatch(joinCode)}
            />
          </View>
        </Card>
      </Reveal>

      <Reveal index={4}>
        <Card padded style={styles.card}>
          <View style={styles.listHeader}>
            <AppText variant="title" color={colors.text}>مباريات مفتوحة</AppText>
            <Pressable onPress={() => void loadOpen()} accessibilityRole="button" accessibilityLabel="تحديث">
              <RotateCw size={16} color={colors.textSecondary} />
            </Pressable>
          </View>
          {loadingOpen ? (
            <AppText variant="caption" color={colors.textSecondary}>جارٍ التحميل…</AppText>
          ) : openMatches.length === 0 ? (
            <AppText variant="caption" color={colors.textSecondary}>
              لا مباريات عامة الآن. أنشئ واحدة وشارك رمزها مع صديقك.
            </AppText>
          ) : (
            <ResponsiveGrid minColumnWidth={150} gap={space.sm}>
              {openMatches.map((row) => (
                <Pressable
                  key={row.match_id}
                  onPress={() => void joinMatch(row.match_code)}
                  style={styles.openRow}
                  accessibilityRole="button"
                >
                  <View style={styles.openCopy}>
                    <AppText variant="label" color={colors.text}>{row.host_name ?? 'لاعب'}</AppText>
                    <AppText variant="micro" color={colors.textSecondary}>
                      {row.players}/{row.max_players} · {row.bet_amount.toLocaleString('ar')} Coin
                    </AppText>
                  </View>
                  <AppText variant="micro" color={colors.teal}>{row.match_code}</AppText>
                </Pressable>
              ))}
            </ResponsiveGrid>
          )}
        </Card>
      </Reveal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.md },
  card: { gap: space.md },
  resumeCard: { gap: space.sm },
  soloCard: { gap: space.sm },
  resumeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  resumeCopy: { flex: 1, gap: 2 },
  metricsRow: { flexDirection: 'row', gap: space.sm },
  metric: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  hint: { lineHeight: 18 },
  seatBlock: { gap: space.sm },
  seatRow: { flexDirection: 'row', gap: space.sm },
  seatChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  seatChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  payoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  codeInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.border,
  },
  codeInput: { flex: 1, minWidth: 0, height: 42, color: colors.text, letterSpacing: 3, textAlign: 'center' },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  openCopy: { flex: 1, gap: 2 },
});
