/**
 * Wattar — لودو (لعبة جماعية 2–4 لاعبين).
 *
 * هذه شاشة الغلاف: تحمّل إعدادات اللعبة من الخادم وتعرض بهو المباريات.
 * كل قواعد اللعب والتسوية المالية على الخادم؛ الواجهة تعرض وتوجّه فقط.
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Users } from 'lucide-react-native';
import { Screen } from '@/components/ui/Screen';
import { AppText, Card, EmptyState, Reveal, Skeleton } from '@/components/ui';
import { GameHeader } from '@/components/GameHeader';
import { GameOddsCard } from '@/components/GamePanels';
import { PartyLobby } from '@/components/PartyLobby';
import { usePublicGames } from '@/hooks/usePublicGames';
import { useAuthStore } from '@/store/auth';
import { colors, space } from '@/lib/theme';

export default function LudoGame() {
  const profile = useAuthStore((state) => state.profile);
  const { find, loading, reload } = usePublicGames();
  const game = find('ludo');

  return (
    <Screen>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <GameHeader
            title={game?.display_name ?? 'لودو'}
            subtitle={game?.description ?? 'من 2 إلى 4 لاعبين، نرد واحد، وأول من يوصل قطعه للمنزل يفوز.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.gold}
            badge="جماعية"
          />
        </Reveal>

        {loading && !game ? (
          <Card padded style={styles.card}>
            <Skeleton height={20} width="45%" />
            <Skeleton height={72} style={{ marginTop: space.md }} />
            <Skeleton height={46} style={{ marginTop: space.md }} />
          </Card>
        ) : !game ? (
          <EmptyState
            icon={<Users size={26} color={colors.textSecondary} />}
            title="اللعبة غير متاحة الآن"
            caption="تعذّر تحميل إعدادات اللعبة. أعد المحاولة بعد قليل."
            actionLabel="إعادة المحاولة"
            onAction={() => void reload()}
          />
        ) : !game.available ? (
          <EmptyState
            icon={<Users size={26} color={colors.textSecondary} />}
            title="اللعبة غير متاحة لحسابك"
            caption="قد تكون غير مفعّلة في منطقتك أو تحتاج استكمال التحقق من حسابك."
          />
        ) : (
          <>
            <Reveal index={1}>
              <PartyLobby game={game} />
            </Reveal>
            <Reveal index={5}>
              <GameOddsCard game={game} />
            </Reveal>
            <View style={styles.footer}>
              <AppText variant="micro" color={colors.textMuted} align="center">
                النرد والحركات والنتيجة تُحدَّد على الخادم، والواجهة تعرض الحالة فقط.
              </AppText>
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  card: { gap: space.sm },
  footer: { paddingTop: space.sm },
});
