/**
 * Wattar — إكس-أو (مبارزة ثنائية).
 *
 * هذه شاشة الغلاف: تحمّل إعدادات اللعبة من الخادم وتعرض بهو المباريات.
 * الفوز والتعادل والتسوية تُحسب على الخادم؛ الواجهة تعرض وتوجّه فقط.
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Grid3x3 } from 'lucide-react-native';
import { Screen } from '@/components/ui/Screen';
import { AppText, Card, EmptyState, Reveal, Skeleton } from '@/components/ui';
import { GameHeader } from '@/components/GameHeader';
import { GameOddsCard } from '@/components/GamePanels';
import { PartyLobby } from '@/components/PartyLobby';
import { usePublicGames } from '@/hooks/usePublicGames';
import { useAuthStore } from '@/store/auth';
import { colors, space } from '@/lib/theme';

export default function TicTacToeGame() {
  const profile = useAuthStore((state) => state.profile);
  const { find, loading, reload } = usePublicGames();
  const game = find('tictactoe');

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
            title={game?.display_name ?? 'إكس-أو'}
            subtitle={game?.description ?? 'لاعبان، تسع خانات، ومن يصفّ ثلاث علامات أولاً يفوز.'}
            balance={profile?.balance_gold ?? 0}
            accent={colors.teal}
            badge="ثنائية"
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
            icon={<Grid3x3 size={26} color={colors.textSecondary} />}
            title="اللعبة غير متاحة الآن"
            caption="تعذّر تحميل إعدادات اللعبة. أعد المحاولة بعد قليل."
            actionLabel="إعادة المحاولة"
            onAction={() => void reload()}
          />
        ) : !game.available ? (
          <EmptyState
            icon={<Grid3x3 size={26} color={colors.textSecondary} />}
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
                الخانات والفوز والتعادل تُحدَّد على الخادم، والواجهة تعرض الحالة فقط.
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
