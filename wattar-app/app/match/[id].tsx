/**
 * Wattar — مسار مباراة جماعية (/match/[id]).
 *
 * يتحقق من شكل المعرّف قبل أي استدعاء، ثم يسلّم العرض إلى PartyMatchView.
 */
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle } from 'lucide-react-native';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui';
import { PartyMatchView } from '@/components/PartyMatchView';
import { colors } from '@/lib/theme';

const MATCH_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function MatchRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const raw = Array.isArray(params.id) ? params.id[0] : params.id;
  const matchId = typeof raw === 'string' ? raw : '';

  if (!MATCH_ID_PATTERN.test(matchId)) {
    return (
      <Screen>
        <EmptyState
          icon={<AlertCircle size={26} color={colors.textSecondary} />}
          title="رابط مباراة غير صالح"
          caption="افتح المباراة من قائمة الألعاب أو من رمز المشاركة."
          actionLabel="العودة"
          onAction={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/games' as never);
          }}
        />
      </Screen>
    );
  }

  return <PartyMatchView matchId={matchId} />;
}
