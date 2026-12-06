/**
 * Wattar — عميل المباريات الجماعية (لودو / إكس-أو).
 *
 * القاعدة: العميل لا يحسب نتيجة ولا رصيداً. كل شيء يأتي من `game-party`
 * على الخادم، وهذا الملف يغلّف الاستدعاء والاشتراك فقط.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, callFunction } from '@/lib/supabase';
import { newIdempotencyKey } from '@/lib/gameConfig';
import { parsePartyMatch, type PartyAction, type PartyActionResponse, type PartyMatch } from '@/lib/partyTypes';
import * as ludoSolo from '@/lib/ludoSolo';
import * as tttSolo from '@/lib/tttSolo';
import { useAuthStore } from '@/store/auth';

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
  /* الوضع المحلي (الوضع المجاني + المعاينة): رمي/تحريك/تمرير/خانة بلا خادم */
  previewRoll: () => void;
  previewMove: (token: number) => void;
  previewPass: () => void;
  previewCell: (cell: number) => void;
  /** الوضع المجاني فقط: يبدأ جولة جديدة بإعادة تعيين المحرك المحلي. */
  resetSolo: () => void;
}

/** الوضع المجاني: مباراة محلية بالكامل بلا خادم ولا رصيد (أنت ضد البرنامج). */
function isSoloMatchId(matchId: string | null): boolean {
  return matchId === ludoSolo.SOLO_MATCH_ID || matchId === tttSolo.TTT_SOLO_MATCH_ID;
}

/** يقرأ المباراة ويشترك بتحديثاتها (postgres_changes + polling احتياطي). */
export function usePartyMatch(matchId: string | null): UsePartyMatchResult {
  const [match, setMatch] = useState<PartyMatch | null>(null);
  const [legalMoves, setLegalMoves] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const disposedRef = useRef(false);
  const isPreview = (globalThis as unknown as { __WATTAR_PREVIEW__?: boolean }).__WATTAR_PREVIEW__ === true;
  const isSolo = isSoloMatchId(matchId);
  const isLocal = isPreview || isSolo;

  /* حالة اللعب المحلي: مباراة الوضع المجاني (والمعاينة قبلها) — بلا أي رصيد */
  const previewMatchRef = useRef<PartyMatch | null>(null);
  const previewLudoRef = useRef<ludoSolo.LudoLocalState | null>(null);
  const previewTttRef = useRef<tttSolo.TttLocalState | null>(null);
  const [previewTick, setPreviewTick] = useState(0);

  /** يبني مباراة الوضع المجاني محلياً: أنت (مقعد 0) ضد البرنامج. */
  const ensureSolo = useCallback(() => {
    if (previewMatchRef.current && (previewLudoRef.current || previewTttRef.current)) return;
    const isTtt = matchId === tttSolo.TTT_SOLO_MATCH_ID;
    const store = useAuthStore.getState();
    const userId = store.user?.id ?? 'local-player';
    const displayName = store.profile?.display_name ?? 'أنت';
    const now = new Date().toISOString();
    const soloMatch: PartyMatch = {
      match_id: isTtt ? tttSolo.TTT_SOLO_MATCH_ID : ludoSolo.SOLO_MATCH_ID,
      match_code: isTtt ? 'TTT-SOLO' : 'SOLO',
      game_type: isTtt ? 'tictactoe' : 'ludo',
      status: 'playing',
      bet_amount: 0,
      entry_fee: 0,
      is_test: true,
      is_private: true,
      max_players: 2,
      seat_map: [0, 2],
      state: isTtt ? tttSolo.publicState(tttSolo.createSoloState()) : ludoSolo.publicState(ludoSolo.createSoloState(0, 2)),
      state_version: 1,
      turn_user_id: userId,
      turn_deadline: null,
      winner_id: null,
      payout_total: 0,
      rtp_applied: null,
      finish_reason: null,
      created_at: now,
      started_at: now,
      ended_at: null,
      players: [
        { user_id: userId, seat: 0, status: 'joined', is_ready: true, payout: 0, display_name: displayName, avatar_url: null, level: store.profile?.level ?? null },
        { user_id: 'local-bot', seat: 2, status: 'joined', is_ready: true, payout: 0, display_name: 'البرنامج', avatar_url: null, level: null },
      ],
    };
    previewLudoRef.current = isTtt ? null : ludoSolo.createSoloState(0, 2);
    previewTttRef.current = isTtt ? tttSolo.createSoloState() : null;
    previewMatchRef.current = soloMatch;
    if (!disposedRef.current) {
      setMatch(soloMatch);
      setLegalMoves([]);
      setLoading(false);
      setError(null);
    }
  }, [matchId]);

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
    /* الوضع المجاني: كل شيء محلي — لا استدعاء خادم إطلاقاً */
    if (isSolo) {
      ensureSolo();
      return;
    }
    /* PREVIEW-ONLY: مباراة توضيحية ثابتة لفحص تصميم شاشة المباراة (تُحذف قبل أي التزام) */
    const injected = (globalThis as unknown as { __WATTAR_PREVIEW_MATCH__?: Record<string, unknown> }).__WATTAR_PREVIEW_MATCH__;
    if (injected !== undefined) {
      const parsed = parsePartyMatch(injected);
      if (parsed) {
        if (isPreview && parsed.game_type === 'ludo' && !previewLudoRef.current) {
          const raw = parsed.state;
          const seats = Array.isArray(raw.seats) ? raw.seats.map((v) => Number(v) || 0) : [0, 1, 2, 3];
          const tokenRows: Record<string, number[]> = {};
          const tokensRaw = raw.tokens && typeof raw.tokens === 'object' ? raw.tokens : {};
          for (const [seat, row] of Object.entries(tokensRaw)) {
            tokenRows[seat] = Array.isArray(row) ? row.map((v) => Number(v)) : [-1, -1, -1, -1];
          }
          for (const seat of seats) if (!tokenRows[String(seat)]) tokenRows[String(seat)] = [-1, -1, -1, -1];
          previewLudoRef.current = {
            seats,
            turn: Number(raw.turn) || 0,
            phase: raw.phase === 'move' || raw.phase === 'finished' ? raw.phase : 'roll',
            die: raw.die === null || raw.die === undefined ? null : Number(raw.die),
            sixStreak: 0,
            tokens: tokenRows,
            winner: null,
            message: '',
          };
          previewMatchRef.current = parsed;
        }
        if (isPreview && previewMatchRef.current) {
          const p = previewLudoRef.current;
          if (p) {
            const seatUser = previewMatchRef.current.players.find((player) => player.seat === p.turn);
            const winner = p.winner === null ? null : previewMatchRef.current.players.find((player) => player.seat === p.winner);
            previewMatchRef.current = {
              ...previewMatchRef.current,
              status: p.phase === 'finished' ? 'completed' : 'playing',
              turn_user_id: seatUser?.user_id ?? null,
              winner_id: winner?.user_id ?? null,
              state: ludoSolo.publicState(p),
            };
          }
          setMatch(previewMatchRef.current);
          setLegalMoves(p ? ludoSolo.legalMoves(p, p.turn) : []);
        } else {
          setMatch(parsed);
        }
        setLoading(false);
        setError(null);
        return;
      }
    }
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
  }, [applyResponse, ensureSolo, isSolo, matchId]);

  useEffect(() => {
    disposedRef.current = false;
    if (!matchId) {
      setLoading(false);
      return () => { disposedRef.current = true; };
    }

    setLoading(true);
    void refresh();

    /* الوضع المجاني: بلا خادم ولا اشتراك ولا polling — الحالة محلية بالكامل */
    if (isSolo) {
      return () => { disposedRef.current = true; };
    }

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

  /* تحديث الحالة المحلية (الوضع المجاني/المعاينة) بعد رمي/تحريك/تمرير/خانة */
  const commitPreview = useCallback(() => {
    const base = previewMatchRef.current;
    if (!base) return;
    const ludo = previewLudoRef.current;
    const ttt = previewTttRef.current;
    if (ludo) {
      const seatUser = base.players.find((player) => player.seat === ludo.turn);
      const winner = ludo.winner === null ? null : base.players.find((player) => player.seat === ludo.winner);
      previewMatchRef.current = {
        ...base,
        status: ludo.phase === 'finished' ? 'completed' : 'playing',
        turn_user_id: seatUser?.user_id ?? null,
        winner_id: winner?.user_id ?? null,
        state: ludoSolo.publicState(ludo),
        state_version: base.state_version + 1,
      };
      setLegalMoves(ludoSolo.legalMoves(ludo, ludo.turn));
    } else if (ttt) {
      const seatUser = base.players.find((player) => player.seat === ttt.turn);
      const winner = ttt.winner === null ? null : base.players.find((player) => player.seat === ttt.winner);
      previewMatchRef.current = {
        ...base,
        status: ttt.phase === 'finished' ? 'completed' : 'playing',
        turn_user_id: seatUser?.user_id ?? null,
        winner_id: winner?.user_id ?? null,
        state: tttSolo.publicState(ttt),
        state_version: base.state_version + 1,
      };
      setLegalMoves([]);
    } else {
      return;
    }
    setMatch(previewMatchRef.current);
    setPreviewTick((t) => t + 1);
  }, []);

  const previewRoll = useCallback(() => {
    const p = previewLudoRef.current;
    if (!p || p.phase !== 'roll') return;
    previewLudoRef.current = ludoSolo.roll(p, 1 + Math.floor(Math.random() * 6));
    commitPreview();
  }, [commitPreview]);

  const previewMove = useCallback((token: number) => {
    const p = previewLudoRef.current;
    if (!p || p.phase !== 'move') return;
    previewLudoRef.current = ludoSolo.move(p, token);
    commitPreview();
  }, [commitPreview]);

  const previewCell = useCallback((cell: number) => {
    const p = previewTttRef.current;
    if (!p || p.phase !== 'playing') return;
    previewTttRef.current = tttSolo.applyMove(p, p.turn, cell);
    commitPreview();
  }, [commitPreview]);

  /** جولة مجانية جديدة: تصفير المحرك المحلي وإعادة بناء المباراة. */
  const resetSolo = useCallback(() => {
    previewMatchRef.current = null;
    previewLudoRef.current = null;
    previewTttRef.current = null;
    ensureSolo();
  }, [ensureSolo]);

  const previewPass = useCallback(() => {
    const p = previewLudoRef.current;
    if (!p) return;
    previewLudoRef.current = ludoSolo.pass(p);
    commitPreview();
  }, [commitPreview]);

  /* خصوم الوضع المحلي (البرنامج) يلعبون تلقائياً عند بدء دورهم — لودو وإكس-أو */
  useEffect(() => {
    if (!isLocal) return undefined;
    const ludo = previewLudoRef.current;
    const ttt = previewTttRef.current;
    if (ludo) {
      if (ludo.phase === 'finished' || ludo.turn === 0) return undefined;
      const timer = setTimeout(() => {
        const current = previewLudoRef.current;
        /* حماية: إن عاد الدور للاعب قبل انطلاق المؤقّت فالبرنامج لا يلعب عنه أبداً */
        if (!current || current.phase === 'finished' || current.turn === 0) return;
        if (current.phase === 'roll') {
          previewRoll();
        } else if (current.phase === 'move') {
          const moves = ludoSolo.legalMoves(current, current.turn);
          if (moves.length > 0) previewMove(ludoSolo.pickBotToken(current, current.turn, moves));
          else previewPass();
        }
      }, 1100);
      return () => clearTimeout(timer);
    }
    if (ttt) {
      if (ttt.phase === 'finished' || ttt.turn === 0) return undefined;
      const timer = setTimeout(() => {
        const current = previewTttRef.current;
        /* حماية: إن عاد الدور للاعب قبل انطلاق المؤقّت فالبرنامج لا يلعب عنه أبداً */
        if (!current || current.phase !== 'playing' || current.turn === 0) return;
        const cell = tttSolo.pickBotCell(current, current.turn);
        if (cell >= 0) previewCell(cell);
      }, 900);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isLocal, previewTick, previewRoll, previewMove, previewPass, previewCell]);

  /* الدوري المحلي يعيد قراءة الحالة عند كل تحديث */
  useEffect(() => {
    if (isLocal && previewTick > 0 && previewMatchRef.current) setMatch(previewMatchRef.current);
  }, [isLocal, previewTick]);

  return { match, legalMoves, loading, error, refresh, applyResponse, previewRoll, previewMove, previewPass, previewCell, resetSolo };
}
