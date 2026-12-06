/**
 * Wattar — لوحات الألعاب المشتركة (M9.4 / M10.1)
 * الاحتمالات المعلنة، وضع المحاكاة، وسجل الجولات. كل الأرقام تأتي من الخادم.
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { RefreshCw } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { colors, space } from '@/lib/theme';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Feedback';
import { GameMetric } from '@/components/GameStage';
import { formatPercent, GameType, PublicGame } from '@/lib/gameConfig';

interface GameStat {
  rounds: number;
  wagered: number;
  returned: number;
  net: number;
  wins: number;
}

interface RoundRow {
  bet_id: string;
  bet_amount: number;
  payout: number;
  net: number;
  multiplier: number;
  is_win: boolean;
  is_test: boolean;
  created_at: string;
}

const riskLabels: Record<string, string> = { low: 'منخفض', medium: 'متوسط', high: 'عالي' };

export function GameOddsCard({ game }: { game: PublicGame | null }) {
  if (!game) return null;
  const odds = game.declared_odds ?? {};

  return (
    <Card padded style={{ marginTop: space.md }}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <AppText variant="micro" color={colors.teal}>الشفافية</AppText>
          <AppText variant="title" color={colors.text}>الاحتمالات المعلنة</AppText>
        </View>
        <View style={styles.rtpBadge}>
          <AppText variant="micro" color={colors.teal}>RTP</AppText>
          <AppText variant="label" color={colors.teal}>{formatPercent(game.declared_rtp * 100)}</AppText>
        </View>
      </View>

      {game.promo ? (
        <View style={styles.promo}>
          <AppText variant="label" color={colors.gold}>
            {game.promo.label ?? 'عرض ترويجي'} · ×{game.promo.multiplier}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary}>مكافأة إضافية لهذه الفترة.</AppText>
        </View>
      ) : null}

      <OddsBody gameType={game.game_type} odds={odds} />

      {game.rules ? <AppText variant="caption" color={colors.textSecondary}>{game.rules}</AppText> : null}
      <AppText variant="caption" color={colors.textMuted}>كل جولة موثّقة في سجل حسابك.</AppText>
    </Card>
  );
}

function OddsBody({ gameType, odds }: { gameType: GameType; odds: Record<string, unknown> }) {
  if (gameType === 'wheel') {
    const segments = Array.isArray(odds.segments)
      ? (odds.segments as Array<Record<string, unknown>>)
      : [];
    return (
      <View style={styles.rows}>
        {segments.map((segment) => (
          <View key={String(segment.index)} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: String(segment.color ?? colors.primary) }]} />
            <AppText variant="caption" color={colors.text} style={styles.rowLabel}>{String(segment.label ?? '')}</AppText>
            <AppText variant="micro" color={colors.textSecondary}>احتمال {formatPercent(Number(segment.probability) * 100)}</AppText>
            <AppText variant="micro" color={colors.textSecondary}>عائد {formatPercent(Number(segment.segment_rtp) * 100)}</AppText>
          </View>
        ))}
      </View>
    );
  }

  if (gameType === 'plinko') {
    const risks = (odds.risks ?? {}) as Record<string, { rtp?: number }>;
    return (
      <View style={styles.rows}>
        {Object.entries(risks).map(([risk, value]) => (
          <View key={risk} style={styles.row}>
            <AppText variant="caption" color={colors.text} style={styles.rowLabel}>{riskLabels[risk] ?? risk}</AppText>
            <AppText variant="micro" color={colors.textSecondary}>RTP {formatPercent(Number(value.rtp) * 100)}</AppText>
            <AppText variant="micro" color={colors.textSecondary}>توزيع ثنائي 12 صفاً</AppText>
          </View>
        ))}
      </View>
    );
  }

  if (gameType === 'slots') {
    const tiers = Array.isArray(odds.tiers) ? (odds.tiers as Array<Record<string, unknown>>) : [];
    return (
      <View style={styles.rows}>
        {tiers.map((tier, index) => (
          <View key={index} style={styles.row}>
            <AppText variant="caption" color={colors.text} style={styles.rowLabel}>{String(tier.symbol ?? '')}</AppText>
            <AppText variant="micro" color={colors.gold}>×{Number(tier.multiplier)}</AppText>
            <AppText variant="micro" color={colors.textSecondary}>احتمال {formatPercent(Number(tier.probability) * 100)}</AppText>
          </View>
        ))}
        <AppText variant="caption" color={colors.textSecondary}>نسبة الإصابة {formatPercent(Number(odds.hit_rate ?? 0) * 100)}</AppText>
      </View>
    );
  }

  if (gameType === 'dice') {
    return (
      <View style={styles.rows}>
        <AppText variant="caption" color={colors.textSecondary}>النتيجة رقمية من 1 إلى 100.</AppText>
        <AppText variant="caption" color={colors.textSecondary}>احتمال الفوز يظهر قبل كل جولة.</AppText>
      </View>
    );
  }

  if (gameType === 'ludo' || gameType === 'tictactoe') {
    const share = Number(odds.winner_share ?? 0.95);
    const turnSeconds = Number(odds.turn_seconds ?? 45);
    const playersMax = Number(odds.players_max ?? (gameType === 'ludo' ? 4 : 2));
    return (
      <View style={styles.rows}>
        <View style={styles.row}>
          <AppText variant="caption" color={colors.text} style={styles.rowLabel}>عدد اللاعبين</AppText>
          <AppText variant="micro" color={colors.textSecondary}>
            {gameType === 'ludo' ? `من 2 إلى ${playersMax}` : 'لاعبان'}
          </AppText>
        </View>
        <View style={styles.row}>
          <AppText variant="caption" color={colors.text} style={styles.rowLabel}>حصة الفائز</AppText>
          <AppText variant="micro" color={colors.gold}>{formatPercent(share * 100)} من المجموع</AppText>
        </View>
        <View style={styles.row}>
          <AppText variant="caption" color={colors.text} style={styles.rowLabel}>مدة الدور</AppText>
          <AppText variant="micro" color={colors.textSecondary}>{turnSeconds} ثانية</AppText>
        </View>
        <AppText variant="caption" color={colors.textSecondary}>
          {gameType === 'tictactoe'
            ? 'التعادل يُعيد رهان الدخول للطرفين.'
            : 'الفائز يأخذ حصته من مجموع رهانات الدخول.'}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.rows}>
      <AppText variant="caption" color={colors.textSecondary}>كلما ارتفع هدف السحب قلّ احتمال الوصول.</AppText>
    </View>
  );
}

export function GamePromoBanner({ game }: { game: PublicGame | null }) {
  if (!game?.promo) return null;
  return (
    <Card padded style={styles.promoOnly}>
      <AppText variant="label" color={colors.gold}>
        {game.promo.label ?? 'عرض ترويجي'} · ×{game.promo.multiplier}
      </AppText>
    </Card>
  );
}

export function GameTestModeRow({
  enabled,
  value,
  onChange,
}: {
  enabled: boolean;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  if (!enabled) return null;
  return (
    <Card padded style={styles.testRow}>
      <View style={styles.testCopy}>
        <AppText variant="label" color={colors.text}>وضع المحاكاة</AppText>
        <AppText variant="caption" color={colors.textSecondary}>جولات بلا خصم أو إضافة لأي رصيد حقيقي.</AppText>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.surfaceMuted, true: colors.primarySoft }}
        thumbColor={value ? colors.teal : colors.textSecondary}
        accessibilityLabel="وضع المحاكاة"
      />
    </Card>
  );
}

export function GameHistoryCard({
  gameType,
  refreshKey = 0,
}: {
  gameType: GameType;
  refreshKey?: number;
}) {
  const [stats, setStats] = useState<GameStat | null>(null);
  const [rounds, setRounds] = useState<RoundRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statsResult, roundsResult] = await Promise.all([
        supabase.rpc('get_my_game_stats'),
        supabase.rpc('get_my_game_rounds', { p_game_type: gameType, p_limit: 5 }),
      ]);
      if (!statsResult.error) {
        const payload = (statsResult.data ?? {}) as { by_game?: Array<Record<string, unknown>> };
        const row = (payload.by_game ?? []).find((item) => item.game_type === gameType);
        setStats(row ? {
          rounds: Number(row.rounds ?? 0),
          wagered: Number(row.wagered ?? 0),
          returned: Number(row.returned ?? 0),
          net: Number(row.net ?? 0),
          wins: Number(row.wins ?? 0),
        } : null);
      }
      if (!roundsResult.error && Array.isArray(roundsResult.data)) {
        setRounds(roundsResult.data as RoundRow[]);
      }
    } catch {
      // السجل مكمّل للعرض فقط؛ لا نعطّل اللعب عند تعذّره.
    } finally {
      setLoading(false);
    }
  }, [gameType]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <Card padded style={styles.historyCard}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <AppText variant="micro" color={colors.gold}>سجل الجولات</AppText>
          <AppText variant="title" color={colors.text}>سجلّي في هذه اللعبة</AppText>
        </View>
        <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="تحديث السجل">
          <RefreshCw size={15} color={colors.teal} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.rows}>
          <Skeleton height={44} />
          <Skeleton height={28} />
          <Skeleton height={28} />
        </View>
      ) : (
        <View style={styles.rows}>
          <View style={styles.metrics}>
            <GameMetric label="جولات" value={(stats?.rounds ?? 0).toLocaleString()} />
            <GameMetric label="مراهنات" value={(stats?.wagered ?? 0).toLocaleString()} />
            <GameMetric
              label="صافي"
              value={`${stats?.net && stats.net > 0 ? '+' : ''}${(stats?.net ?? 0).toLocaleString()}`}
              accent={(stats?.net ?? 0) >= 0 ? colors.success : colors.danger}
            />
            <GameMetric label="مكاسب" value={(stats?.wins ?? 0).toLocaleString()} />
          </View>

          {rounds.length === 0 ? (
            <AppText variant="caption" color={colors.textSecondary}>لم تلعب هذه اللعبة بعد.</AppText>
          ) : rounds.map((round) => (
            <View key={round.bet_id} style={styles.roundRow}>
              <AppText variant="label" color={round.is_win ? colors.success : colors.danger}>
                {round.is_win ? `+${round.payout.toLocaleString()}` : `-${round.bet_amount.toLocaleString()}`}
              </AppText>
              <AppText variant="micro" color={colors.textSecondary}>
                ×{Number(round.multiplier).toFixed(2)}
                {round.is_test ? ' · محاكاة' : ''}
                {' · '}
                {new Date(round.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
              </AppText>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = {
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerCopy: { flex: 1, gap: 2 },
  rtpBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.tealSoft },
  promo: { gap: 3, padding: space.md, borderRadius: 14, borderWidth: 1, borderColor: colors.goldLine, backgroundColor: colors.goldSoft },
  promoOnly: { marginTop: space.md },
  rows: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rowLabel: { flex: 1 },
  testRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  testCopy: { flex: 1, gap: 2 },
  historyCard: { marginTop: space.md },
  metrics: { flexDirection: 'row', gap: space.sm },
  roundRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.borderSoft, paddingTop: space.sm },
} as const;
