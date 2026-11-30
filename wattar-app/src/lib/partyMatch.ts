/**
 * Wattar — عميل المباريات الجماعية (لودو / إكس-أو).
 *
 * القاعدة: العميل لا يحسب نتيجة ولا رصيداً. كل شيء يأتي من `game-party`
 * على الخادم، وهذا الملف يغلّف الاستدعاء والاشتراك فقط.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, callFunction } from '@/lib/supabase';
import { newIdempotencyKey } from '@/lib/gameConfig';
import {
  parsePartyMatch,
  type PartyAction,
  type PartyActionResponse,
  type PartyMatch,
} from '@/lib/partyTypes';

export type {
  LudoPublicState,
  PartyAction,
  PartyActionResponse,
  PartyMatch,
  PartyPlayer,
  TicTacToePublicState,
} from '@/lib/partyTypes';
export { parsePartyMatch, seatForUser, toLudoState, toTicTacToeState } from '@/lib/partyTypes';

/** استدعاء دالة المباراة. الحركات الحساسة تحمل مفتاح منع تكرار. */
export async function partyRequest<T extends PartyActionResponse>(
  action: PartyAction,
  body: Record<string, unknown>,
): Promise<T> {
  const idempotencyKey = action === 'state' ? undefined : newIdempotencyKey(`party-${action}`);
  return callFunction<T>('game-party', { action, ...body }, idempotencyKey);
}

export interface UsePartyMatchResult {
  match: PartyMatch | null;
  /** القطع/الخانات المسموحة كما أعلنها الخادم في آخر رد (للعرض فقط). */
  legalMoves: number[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** يطبّق رد فعل (بدون إعادة تحميل) ويحدّث الحركات المسموحة. */
  applyResponse: (response: PartyActionResponse) => void;
}

/** يقرأ المباراة ويشترك بتحديثاتها (postgres_changes + polling احتياطي). */
export function usePartyMatch(matchId: string | null): UsePartyMatchResult {
  const [match, setMatch] = useState<PartyMatch | null>(null);
  const [legalMoves, setLegalMoves] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const disposedRef = useRef(false);

  const applyResponse = useCallback((response: PartyActionResponse) => {
    if (disposedRef.current) return;
    const parsed = parsePartyMatch(response.match);
    if (!parsed) return;
    setMatch(parsed);
    setLegalMoves(Array.isArray(response.legal_moves) ? response.legal_moves : []);
    setLoading(false);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!matchId) {
      setLoading(false);
      return;
    }
    try {
      const response = await partyRequest<PartyActionResponse>('state', { match_id: matchId });
      applyResponse(response);
    } catch (caught: unknown) {
      if (!disposedRef.current) {
        setError(caught instanceof Error ? caught.message : 'تعذّر تحميل المباراة');
        setLoading(false);
      }
    }
  }, [applyResponse, matchId]);

  useEffect(() => {
    disposedRef.current = false;
    if (!matchId) {
      setLoading(false);
      return () => { disposedRef.current = true; };
    }

    setLoading(true);
    void refresh();

    let channel: ReturnType<typeof supabase.channel> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;

    const subscribe = async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        try { supabase.realtime.setAuth(token); } catch { /* best effort */ }
      }
      if (disposedRef.current) return;

      channel = supabase
        .channel(`party-match:${matchId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'game_matches', filter: `id=eq.${matchId}` },
          () => { void refresh(); },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'game_match_players', filter: `match_id=eq.${matchId}` },
          () => { void refresh(); },
        )
        .subscribe();
    };

    void subscribe();
    poll = setInterval(() => { void refresh(); }, 4000);

    return () => {
      disposedRef.current = true;
      if (poll) clearInterval(poll);
      if (channel) {
        try { supabase.removeChannel(channel); } catch { /* best effort */ }
      }
    };
  }, [matchId, refresh]);

  return { match, legalMoves, loading, error, refresh, applyResponse };
}
