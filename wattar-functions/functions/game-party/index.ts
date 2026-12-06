/**
 * Wattar Edge Function — game-party (اللودو + إكس-أو)
 *
 * POST /functions/v1/game-party
 * Body: { "action": "create" | "join" | "start" | "move" | "forfeit" | "leave" | "state", ... }
 *
 * المبادئ:
 *  • كل النتائج والنرد على الخادم (secureRandomInt) — العميل يرسل نيّته فقط.
 *  • كل حركة تحمل X-Idempotency-Key، وتُطبَّق مرة واحدة عبر apply_party_move.
 *  • تسوية المال في القاعدة: حجز عند الإنشاء/الانضمام، دفع عند الانتهاء.
 *  • الحالة تُحفظ ذرّياً مع فحص الإصدار (state_version) لمنع سباق الحركات.
 *
 * @version 1.0.0
 */
import {
  authenticate,
  errorResponse,
  getSupabaseAdmin,
  HttpError,
  jsonResponse,
  parseBody,
  rateLimitByUser,
  requireIdempotencyKey,
  requireNotMaintenance,
  type AuthContext,
} from '../_shared/supabase.ts';
import {
  assertGameAvailable,
  getBalanceGold,
  getGameConfig,
  getUserGameState,
  readTestMode,
  secureRandomInt,
  validateBetAmount,
} from '../_shared/game-engine.ts';
import {
  createPartyState,
  EngineError,
  isPartyGameType,
  ludoLegalMoves,
  ludoMove,
  ludoPassTurn,
  ludoRoll,
  parsePartyState,
  partyPublicState,
  partySeatLimits,
  partyTimeout,
  type PartyGameType,
  type PartyState,
  ticTacToeApplyMove,
} from '../_shared/party-engine.ts';

type Action = 'create' | 'join' | 'start' | 'move' | 'forfeit' | 'leave' | 'state' | 'timeout';

interface PartyBody {
  action?: Action;
  game_type?: string;
  bet_amount?: number;
  max_players?: number;
  is_private?: boolean;
  match_id?: string;
  match_code?: string;
  test_mode?: boolean;
  expected_version?: number;
  token?: number;
  cell?: number;
  kind?: 'roll' | 'move';
}

interface MatchPlayer {
  user_id: string;
  seat: number;
  status: string;
  is_ready: boolean;
  payout: number;
  display_name: string | null;
  avatar_url: string | null;
  level: number | null;
}

interface MatchPayload {
  match_id: string;
  match_code: string;
  game_type: PartyGameType;
  status: 'waiting' | 'playing' | 'completed' | 'cancelled' | 'expired';
  bet_amount: number;
  entry_fee: number;
  is_test: boolean;
  is_private: boolean;
  max_players: number;
  seat_map: number[];
  state: Record<string, unknown>;
  state_version: number;
  turn_user_id: string | null;
  turn_deadline: string | null;
  winner_id: string | null;
  payout_total: number;
  rtp_applied: number | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  players: MatchPlayer[];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireGameType(raw: unknown): PartyGameType {
  if (!isPartyGameType(raw)) {
    throw new HttpError(400, 'INVALID_GAME', 'نوع اللعبة غير مدعوم');
  }
  return raw;
}

function requireUuid(raw: unknown, field: string): string {
  if (typeof raw !== 'string' || !UUID_PATTERN.test(raw)) {
    throw new HttpError(400, 'INVALID_BODY', `حقل ${field} غير صالح`);
  }
  return raw;
}

function seatOfUser(match: MatchPayload, userId: string): number {
  const player = match.players.find((row) => row.user_id === userId && row.status !== 'left');
  if (!player) throw new HttpError(403, 'NOT_A_PLAYER', 'أنت لست ضمن هذه المباراة');
  return Number(player.seat);
}

function userOfSeat(match: MatchPayload, seat: number): string | null {
  const player = match.players.find((row) => Number(row.seat) === seat && row.status === 'joined');
  return player?.user_id ?? null;
}

function joinedPlayers(match: MatchPayload): MatchPlayer[] {
  return match.players.filter((row) => row.status === 'joined');
}

async function readMatch(supabase: ReturnType<typeof getSupabaseAdmin>, matchId: string): Promise<MatchPayload> {
  const { data, error } = await supabase.rpc('party_match_payload', { p_match_id: matchId });
  if (error || !data) {
    throw new HttpError(404, 'MATCH_NOT_FOUND', 'المباراة غير موجودة');
  }
  return data as MatchPayload;
}

/** يتحقق من أن اللاعب عضو ثم يعيد المباراة. */
async function loadPlayerMatch(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  matchId: string,
): Promise<MatchPayload> {
  const match = await readMatch(supabase, matchId);
  if (!match.players.some((row) => row.user_id === ctx.user_id && row.status !== 'left')) {
    throw new HttpError(403, 'NOT_A_PLAYER', 'أنت لست ضمن هذه المباراة');
  }
  return match;
}

function engineErrorToHttp(err: unknown): never {
  if (err instanceof EngineError) {
    const status = err.code === 'NOT_YOUR_TURN' ? 409 : err.code === 'GAME_FINISHED' ? 409 : 400;
    throw new HttpError(status, err.code, err.message);
  }
  throw err;
}

/** يحسب توزيع الجائزة على الخادم فقط. */
function buildPayouts(
  match: MatchPayload,
  winnerId: string | null,
  draw: boolean,
  winnerShare: number,
): Array<{ user_id: string; amount: number }> {
  if (match.is_test) return [];
  const players = joinedPlayers(match);
  const entry = Number(match.entry_fee);
  if (entry <= 0 || players.length === 0) return [];

  if (draw) {
    return players.map((player) => ({ user_id: player.user_id, amount: entry }));
  }
  if (!winnerId) return [];
  const pot = entry * players.length;
  const share = Math.max(0, Math.min(1, winnerShare));
  const payout = Math.floor(pot * share);
  return [{ user_id: winnerId, amount: payout }];
}

function nextTurnUserId(match: MatchPayload, state: PartyState): string | null {
  return userOfSeat(match, state.turn);
}

async function handleCreate(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const gameType = requireGameType(body.game_type);
  const limits = partySeatLimits(gameType);
  const maxPlayers = Number(body.max_players ?? limits.max);
  if (!Number.isInteger(maxPlayers) || maxPlayers < limits.min || maxPlayers > limits.max) {
    throw new HttpError(400, 'INVALID_PLAYERS', `عدد اللاعبين بين ${limits.min} و${limits.max}`);
  }

  const gate = await assertGameAvailable(supabase, ctx.user_id, gameType);
  const config = await getGameConfig(supabase, gameType);
  const testMode = readTestMode(body, gate);

  const betAmount = Number(body.bet_amount);
  const userState = await getUserGameState(supabase, ctx.user_id);
  validateBetAmount(betAmount, config, userState.bet_limit_override);
  if (!testMode && userState.balance_gold < betAmount) {
    throw new HttpError(400, 'INSUFFICIENT_BALANCE', 'رصيد Coin غير كافٍ');
  }

  const { data, error } = await supabase.rpc('create_party_match', {
    p_user_id: ctx.user_id,
    p_game_type: gameType,
    p_bet_amount: betAmount,
    p_test_mode: testMode,
    p_max_players: maxPlayers,
    p_is_private: body.is_private !== false,
    p_idempotency_key: idempotencyKey,
  });
  if (error || !data) {
    throw new HttpError(400, 'MATCH_CREATE_FAILED', error?.message ?? 'تعذّر إنشاء المباراة');
  }
  return jsonResponse({
    success: true,
    match: data as MatchPayload,
    balance_gold: await getBalanceGold(supabase, ctx.user_id),
  });
}

async function handleJoin(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const code = typeof body.match_code === 'string' ? body.match_code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new HttpError(400, 'INVALID_CODE', 'رمز المباراة غير صالح');
  }

  const { data, error } = await supabase.rpc('join_party_match', {
    p_user_id: ctx.user_id,
    p_match_code: code,
    p_idempotency_key: idempotencyKey,
  });
  if (error || !data) {
    throw new HttpError(400, 'MATCH_JOIN_FAILED', error?.message ?? 'تعذّر الانضمام للمباراة');
  }
  return jsonResponse({
    success: true,
    match: data as MatchPayload,
    balance_gold: await getBalanceGold(supabase, ctx.user_id),
  });
}

async function handleStart(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const match = await loadPlayerMatch(supabase, ctx, matchId);
  if (match.status === 'playing') {
    return jsonResponse({ success: true, match });
  }
  if (match.status !== 'waiting') {
    throw new HttpError(409, 'MATCH_NOT_WAITING', 'المباراة لم تعد بانتظار اللاعبين');
  }

  const players = joinedPlayers(match);
  if (players.length < 2) {
    throw new HttpError(409, 'NOT_ENOUGH_PLAYERS', 'تحتاج لاعبَين على الأقل');
  }

  const seats = players.map((player) => Number(player.seat)).sort((a, b) => a - b);
  const state = createPartyState(match.game_type, seats);

  const { data, error } = await supabase.rpc('start_party_match', {
    p_user_id: ctx.user_id,
    p_match_id: matchId,
    p_state: partyPublicState(state),
    p_seed: crypto.randomUUID().replace(/-/g, ''),
  });
  if (error || !data) {
    throw new HttpError(400, 'MATCH_START_FAILED', error?.message ?? 'تعذّر بدء المباراة');
  }
  return jsonResponse({ success: true, match: data as MatchPayload });
}

async function handleMove(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const match = await loadPlayerMatch(supabase, ctx, matchId);
  if (match.status !== 'playing') {
    throw new HttpError(409, 'MATCH_NOT_PLAYING', 'المباراة ليست قيد اللعب');
  }
  if (match.turn_user_id !== ctx.user_id) {
    throw new HttpError(409, 'NOT_YOUR_TURN', 'ليس دورك');
  }
  const expectedVersion = Number(body.expected_version);
  if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(match.state_version)) {
    throw new HttpError(409, 'STALE_STATE', 'تغيّرت حالة المباراة، حدّث الشاشة');
  }

  const seat = seatOfUser(match, ctx.user_id);
  const state = parsePartyState(match.game_type, match.state);
  const kind = body.kind ?? 'move';

  const applied = ((): { next: PartyState; movePayload: Record<string, unknown> } => {
    try {
      if (state.engine === 'ludo') {
        if (kind === 'roll') {
          if (state.phase !== 'roll') throw new EngineError('WRONG_PHASE', 'النرد رُمي بالفعل');
          const die = secureRandomInt(1, 6);
          return { next: ludoRoll(state, seat, die), movePayload: { type: 'roll', die } };
        }
        const token = Number(body.token);
        return {
          next: ludoMove(state, seat, token),
          movePayload: { type: 'move', token, die: state.die },
        };
      }
      const cell = Number(body.cell);
      return {
        next: ticTacToeApplyMove(state, seat, cell),
        movePayload: { type: 'move', cell },
      };
    } catch (err) {
      return engineErrorToHttp(err);
    }
  })();

  const next = applied.next;
  const movePayload = applied.movePayload;

  const config = await getGameConfig(supabase, match.game_type);
  const settings = (config.settings ?? {}) as Record<string, unknown>;
  const winnerShare = Number(settings.winner_share ?? 0.95);
  const finished = next.phase === 'finished';

  const winnerUserId = finished ? userOfSeat(match, next.winner ?? -1) : null;
  const isDraw = finished && next.engine === 'tictactoe' && next.draw === true;
  const payouts = finished ? buildPayouts(match, winnerUserId, isDraw, winnerShare) : [];

  const { data, error } = await supabase.rpc('apply_party_move', {
    p_user_id: ctx.user_id,
    p_match_id: matchId,
    p_expected_version: expectedVersion,
    p_move: movePayload,
    p_state: partyPublicState(next),
    p_turn_user_id: finished ? null : nextTurnUserId(match, next),
    p_finished: finished,
    p_winner_user_id: winnerUserId,
    p_payouts: payouts,
    p_idempotency_key: idempotencyKey,
    p_timeout: false,
  });
  if (error || !data) {
    throw new HttpError(409, 'MOVE_REJECTED', error?.message ?? 'تعذّر تطبيق الحركة');
  }

  const updated = data as MatchPayload;
  return jsonResponse({
    success: true,
    match: updated,
    move: movePayload,
    legal_moves: next.engine === 'ludo' && next.phase === 'move' ? ludoLegalMoves(next, next.turn) : [],
    balance_gold: finished ? await getBalanceGold(supabase, ctx.user_id) : undefined,
  });
}

async function handleForfeit(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const match = await loadPlayerMatch(supabase, ctx, matchId);
  if (match.status === 'completed' || match.status === 'cancelled') {
    return jsonResponse({ success: true, match });
  }

  const config = await getGameConfig(supabase, match.game_type);
  const settings = (config.settings ?? {}) as Record<string, unknown>;
  const winnerShare = Number(settings.winner_share ?? 0.95);

  const others = joinedPlayers(match).filter((player) => player.user_id !== ctx.user_id);
  let winnerId: string | null = null;
  if (others.length === 1) {
    winnerId = others[0].user_id;
  } else if (others.length > 1) {
    // لودو 3/4 لاعبين: المنسحب يخسر رهانه، والبقية يُسترد لهم رهان الدخول
    // بدل ترك رهاناتهم معلّقة في مباراة لن تكتمل.
    winnerId = null;
  }

  const refundOthers = winnerId
    ? []
    : others.map((player) => ({ user_id: player.user_id, amount: Number(match.entry_fee) }));
  const payouts = winnerId ? buildPayouts(match, winnerId, false, winnerShare) : refundOthers;

  const { data, error } = await supabase.rpc('finish_party_match', {
    p_user_id: ctx.user_id,
    p_match_id: matchId,
    p_state: match.state,
    p_winner_user_id: winnerId,
    p_payouts: payouts,
    p_reason: winnerId ? 'forfeit' : 'abandoned',
    p_idempotency_key: idempotencyKey,
  });
  if (error || !data) {
    throw new HttpError(400, 'FORFEIT_FAILED', error?.message ?? 'تعذّر إنهاء المباراة');
  }
  return jsonResponse({
    success: true,
    match: data as MatchPayload,
    balance_gold: await getBalanceGold(supabase, ctx.user_id),
  });
}

async function handleLeave(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const { data, error } = await supabase.rpc('leave_party_match', {
    p_user_id: ctx.user_id,
    p_match_id: matchId,
    p_idempotency_key: idempotencyKey,
  });
  if (error || !data) {
    throw new HttpError(400, 'LEAVE_FAILED', error?.message ?? 'تعذّرت المغادرة');
  }
  return jsonResponse({
    success: true,
    match: data as MatchPayload,
    balance_gold: await getBalanceGold(supabase, ctx.user_id),
  });
}

async function handleState(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const match = await loadPlayerMatch(supabase, ctx, matchId);
  // مباراة في الانتظار (أو ملغاة) لا تحمل حالة محرك بعد؛ لا نحلّلها حتى لا يفشل الفتح.
  if (match.status !== 'playing' && match.status !== 'completed') {
    return jsonResponse({ success: true, match, legal_moves: [] });
  }
  const state = parsePartyState(match.game_type, match.state);
  return jsonResponse({
    success: true,
    match,
    legal_moves: match.status === 'playing' && state.engine === 'ludo'
      ? ludoLegalMoves(state, seatOfUser(match, ctx.user_id))
      : [],
  });
}

async function handleTimeout(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ctx: AuthContext,
  body: PartyBody,
  idempotencyKey: string,
) {
  const matchId = requireUuid(body.match_id, 'match_id');
  const match = await loadPlayerMatch(supabase, ctx, matchId);
  if (match.status !== 'playing') {
    return jsonResponse({ success: true, match, legal_moves: [] });
  }

  const deadline = match.turn_deadline ? Date.parse(match.turn_deadline) : Number.NaN;
  if (!Number.isFinite(deadline) || Date.now() < deadline) {
    const current = parsePartyState(match.game_type, match.state);
    return jsonResponse({
      success: true,
      match,
      legal_moves: current.engine === 'ludo' ? ludoLegalMoves(current, current.turn) : [],
    });
  }

  const state = parsePartyState(match.game_type, match.state);
  // اللاعب غائب أو متأخر: البرنامج يلعب عنه بدل تمرير الدور الفارغ.
  // - لودو: رمي نرد خادمي + تحريك حركة قانونية، مع متابعة الأدوار الإضافية (6/قبض) بحد أقصى أمان.
  // - إكس-أو: وضع علامة في خانة فارغة عشوائية.
  const absentSeat = state.turn;
  let acted = false;
  let next: PartyState;
  if (state.engine === 'ludo') {
    next = state;
    for (let guard = 0; guard < 8; guard += 1) {
      if (next.phase === 'finished' || next.turn !== absentSeat) break;
      if (next.phase === 'roll') {
        next = ludoRoll(next, absentSeat, secureRandomInt(1, 6));
        acted = true;
        continue;
      }
      const legal = ludoLegalMoves(next, absentSeat);
      if (legal.length === 0) { next = ludoPassTurn(next); break; }
      next = ludoMove(next, absentSeat, legal[secureRandomInt(0, legal.length - 1)]);
      acted = true;
    }
  } else {
    const emptyCells = state.board
      .map((value, index) => (value === null ? index : -1))
      .filter((index) => index >= 0);
    if (emptyCells.length > 0) {
      next = ticTacToeApplyMove(state, absentSeat, emptyCells[secureRandomInt(0, emptyCells.length - 1)]);
      acted = true;
    } else {
      next = partyTimeout(state);
    }
  }
  if (acted && next.phase !== 'finished' && next.turn !== absentSeat) {
    next = { ...next, message: next.message || 'البرنامج لعب عن اللاعب الغائب' } as PartyState;
  }
  const finished = next.phase === 'finished';
  const config = await getGameConfig(supabase, match.game_type);
  const settings = (config.settings ?? {}) as Record<string, unknown>;
  const winnerShare = Number(settings.winner_share ?? 0.95);
  const winnerUserId = finished ? userOfSeat(match, next.winner ?? -1) : null;
  const isDraw = finished && next.engine === 'tictactoe' && next.draw === true;
  const payouts = finished ? buildPayouts(match, winnerUserId, isDraw, winnerShare) : [];

  const { data, error } = await supabase.rpc('apply_party_move', {
    p_user_id: ctx.user_id,
    p_match_id: matchId,
    p_expected_version: match.state_version,
    p_move: { type: 'timeout' },
    p_state: partyPublicState(next),
    p_turn_user_id: finished ? null : nextTurnUserId(match, next),
    p_finished: finished,
    p_winner_user_id: winnerUserId,
    p_payouts: payouts,
    p_idempotency_key: idempotencyKey,
    p_timeout: true,
  });
  if (error || !data) {
    throw new HttpError(409, 'TIMEOUT_REJECTED', error?.message ?? 'تعذّر إنهاء الدور');
  }

  const updated = data as MatchPayload;
  return jsonResponse({
    success: true,
    match: updated,
    legal_moves: updated.status === 'playing' && next.engine === 'ludo' ? ludoLegalMoves(next, next.turn) : [],
    balance_gold: finished ? await getBalanceGold(supabase, ctx.user_id) : undefined,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return jsonResponse({}, 200);
  if (req.method !== 'POST') return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);

  try {
    const ctx = await authenticate(req);
    await requireNotMaintenance(ctx);

    const body = await parseBody<PartyBody>(req);
    const action = body.action;
    if (!action || !['create', 'join', 'start', 'move', 'forfeit', 'leave', 'state', 'timeout'].includes(action)) {
      throw new HttpError(400, 'INVALID_ACTION', 'إجراء غير معروف');
    }

    const supabase = getSupabaseAdmin();

    // قراءة الحالة متاحة بوتيرة أعلى لأنها بلا أثر مالي.
    if (action === 'state') {
      await rateLimitByUser(ctx, 'party_state', 60, 60_000);
      return await handleState(supabase, ctx, body);
    }

    await rateLimitByUser(ctx, `party_${action}`, action === 'move' ? 60 : 12, 60_000);
    const idempotencyKey = requireIdempotencyKey(req);

    switch (action) {
      case 'create':
        return await handleCreate(supabase, ctx, body, idempotencyKey);
      case 'join':
        return await handleJoin(supabase, ctx, body, idempotencyKey);
      case 'start':
        return await handleStart(supabase, ctx, body);
      case 'move':
        return await handleMove(supabase, ctx, body, idempotencyKey);
      case 'timeout':
        return await handleTimeout(supabase, ctx, body, idempotencyKey);
      case 'forfeit':
        return await handleForfeit(supabase, ctx, body, idempotencyKey);
      case 'leave':
        return await handleLeave(supabase, ctx, body, idempotencyKey);
      default:
        throw new HttpError(400, 'INVALID_ACTION', 'إجراء غير معروف');
    }
  } catch (err) {
    return errorResponse(err);
  }
});
