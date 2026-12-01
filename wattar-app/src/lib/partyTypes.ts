/**
 * Wattar — أنواع وحالة المباريات الجماعية (بلا أي اعتماد على Supabase).
 *
 * هذا الملف نقي وقابل للاختبار: يحوّل ردود الخادم إلى نماذج عرض فقط،
 * ولا يحسب أي نتيجة أو رصيد. منطق اللعب على الخادم حصراً.
 */
import { isPartyGameType, type PartyGameType } from '@/lib/gameConfig';

export interface PartyPlayer {
  user_id: string;
  seat: number;
  status: 'joined' | 'left' | 'forfeited';
  is_ready: boolean;
  payout: number;
  display_name: string | null;
  avatar_url: string | null;
  level: number | null;
}

export interface PartyMatch {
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
  /** سبب الإنهاء كما سجّله الخادم (forfeit / abandoned / cancelled / timeout…). */
  finish_reason: string | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  players: PartyPlayer[];
}

export type PartyAction = 'create' | 'join' | 'start' | 'move' | 'forfeit' | 'leave' | 'state' | 'timeout';

export interface PartyActionResponse {
  success: boolean;
  match: PartyMatch;
  legal_moves?: number[];
  balance_gold?: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown, fallback: number): number {
  const numeric = typeof value === 'string' ? Number(value) : value;
  return typeof numeric === 'number' && Number.isFinite(numeric) ? numeric : fallback;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

const STATUSES: PartyMatch['status'][] = ['waiting', 'playing', 'completed', 'cancelled', 'expired'];

/** يتحقق من رد الخادم ويحوّله بأمان (يرفض أي شكل غير معروف). */
export function parsePartyMatch(raw: unknown): PartyMatch | null {
  const item = asRecord(raw);
  const matchId = asString(item.match_id);
  if (!matchId || !isPartyGameType(item.game_type)) return null;
  const status = STATUSES.includes(item.status as PartyMatch['status'])
    ? (item.status as PartyMatch['status'])
    : 'waiting';

  const seatMap = Array.isArray(item.seat_map) ? item.seat_map.map((value) => asNumber(value, 0)) : [];
  const playersRaw = Array.isArray(item.players) ? item.players : [];
  const players: PartyPlayer[] = playersRaw.map((entry) => {
    const row = asRecord(entry);
    const playerStatus: PartyPlayer['status'] =
      row.status === 'left' || row.status === 'forfeited' ? row.status : 'joined';
    return {
      user_id: asString(row.user_id),
      seat: asNumber(row.seat, 0),
      status: playerStatus,
      is_ready: row.is_ready === true,
      payout: asNumber(row.payout, 0),
      display_name: typeof row.display_name === 'string' ? row.display_name : null,
      avatar_url: typeof row.avatar_url === 'string' ? row.avatar_url : null,
      level: row.level === null || row.level === undefined ? null : asNumber(row.level, 1),
    };
  }).filter((player) => player.user_id.length > 0);

  return {
    match_id: matchId,
    match_code: asString(item.match_code),
    game_type: item.game_type as PartyGameType,
    status,
    bet_amount: asNumber(item.bet_amount, 0),
    entry_fee: asNumber(item.entry_fee, 0),
    is_test: item.is_test === true,
    is_private: item.is_private === true,
    max_players: asNumber(item.max_players, 2),
    seat_map: seatMap,
    state: asRecord(item.state),
    state_version: asNumber(item.state_version, 0),
    turn_user_id: typeof item.turn_user_id === 'string' ? item.turn_user_id : null,
    turn_deadline: typeof item.turn_deadline === 'string' ? item.turn_deadline : null,
    winner_id: typeof item.winner_id === 'string' ? item.winner_id : null,
    payout_total: asNumber(item.payout_total, 0),
    rtp_applied: item.rtp_applied === null || item.rtp_applied === undefined ? null : asNumber(item.rtp_applied, 0),
    finish_reason: typeof item.finish_reason === 'string' ? item.finish_reason : null,
    created_at: asString(item.created_at),
    started_at: typeof item.started_at === 'string' ? item.started_at : null,
    ended_at: typeof item.ended_at === 'string' ? item.ended_at : null,
    players,
  };
}

/** حالة اللودو كما يرسلها الخادم (للعرض فقط). */
export interface LudoPublicState {
  seats: number[];
  turn: number;
  phase: 'roll' | 'move' | 'finished';
  die: number | null;
  sixStreak: number;
  tokens: Record<string, number[]>;
  winner: number | null;
  message: string;
}

export function toLudoState(raw: Record<string, unknown>): LudoPublicState | null {
  // الخادم يحفظ الحالة العامة بلا حقل engine (النوع معروف من صف المباراة)،
  // فنقبل غيابه ونرفض فقط النوع المخالف الصريح.
  if (raw.engine !== undefined && raw.engine !== 'ludo') return null;
  const tokens = asRecord(raw.tokens);
  const seats = Array.isArray(raw.seats) ? raw.seats.map((value) => asNumber(value, 0)) : [];
  const phase = raw.phase === 'move' || raw.phase === 'finished' ? raw.phase : 'roll';
  const tokensTyped: Record<string, number[]> = {};
  for (const [seat, row] of Object.entries(tokens)) {
    tokensTyped[seat] = Array.isArray(row) ? row.map((value) => asNumber(value, -1)) : [];
  }
  return {
    seats,
    turn: asNumber(raw.turn, 0),
    phase,
    die: raw.die === null || raw.die === undefined ? null : asNumber(raw.die, 0),
    sixStreak: asNumber(raw.sixStreak, 0),
    tokens: tokensTyped,
    winner: raw.winner === null || raw.winner === undefined ? null : asNumber(raw.winner, 0),
    message: asString(raw.message),
  };
}

/** حالة إكس-أو كما يرسلها الخادم (للعرض فقط). */
export interface TicTacToePublicState {
  seats: number[];
  turn: number;
  phase: 'playing' | 'finished';
  board: Array<number | null>;
  winner: number | null;
  winningLine: number[] | null;
  draw: boolean;
  moveCount: number;
  message: string;
}

export function toTicTacToeState(raw: Record<string, unknown>): TicTacToePublicState | null {
  if (raw.engine !== undefined && raw.engine !== 'tictactoe') return null;
  const seats = Array.isArray(raw.seats) ? raw.seats.map((value) => asNumber(value, 0)) : [];
  const board = Array.isArray(raw.board)
    ? raw.board.map((cell) => (cell === null || cell === undefined ? null : asNumber(cell, 0)))
    : [];
  return {
    seats,
    turn: asNumber(raw.turn, 0),
    phase: raw.phase === 'finished' ? 'finished' : 'playing',
    board,
    winner: raw.winner === null || raw.winner === undefined ? null : asNumber(raw.winner, 0),
    winningLine: Array.isArray(raw.winningLine) ? raw.winningLine.map((value) => asNumber(value, 0)) : null,
    draw: raw.draw === true,
    moveCount: asNumber(raw.moveCount, 0),
    message: asString(raw.message),
  };
}

/** يحوّل موضع الحالة إلى مقعد اللاعب الحالي إن وُجد. */
export function seatForUser(match: PartyMatch | null, userId: string | null): number | null {
  if (!match || !userId) return null;
  const player = match.players.find((row) => row.user_id === userId && row.status !== 'left');
  return player ? player.seat : null;
}
