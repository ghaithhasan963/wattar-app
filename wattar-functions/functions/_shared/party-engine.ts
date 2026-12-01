/**
 * Wattar — محرك الألعاب الجماعية/الثنائية (حتمي، بلا أي واجهة أو مكتبة خارجية).
 *
 * القواعد (نفس مبادئ M9.4):
 *  1) Server-Authoritative: هذا الملف يعمل على الخادم فقط ويُختبر كوحدة نقية.
 *  2) حتمي 100%: لكل مدخل (حالة + نرد) مخرج واحد ثابت — النرد يُولَّد خارج المحرك.
 *  3) لا يعرف شيئاً عن الأرصدة أو الرهان؛ التسوية مسؤولية طبقة القاعدة.
 *
 * الألعاب المدعومة:
 *  - ludo      (2..4 لاعبين، 4 قطع لكل لاعب، مسار 52 + ممر منزل 5 + منزل)
 *  - tictactoe (لاعبان، 3×3)
 *
 * @version 1.0.0
 */

export type PartyGameType = 'ludo' | 'tictactoe';

export const PARTY_GAME_TYPES: readonly PartyGameType[] = ['ludo', 'tictactoe'];

export function isPartyGameType(value: unknown): value is PartyGameType {
  return typeof value === 'string' && (PARTY_GAME_TYPES as readonly string[]).includes(value);
}

// ============================================================================
// 0) مشترك
// ============================================================================

export type EngineErrorCode =
  | 'INVALID_STATE'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'ILLEGAL_MOVE'
  | 'GAME_FINISHED';

export class EngineError extends Error {
  constructor(public code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

function assertSeatInGame(seats: number[], seat: number): void {
  if (!Number.isInteger(seat) || !seats.includes(seat)) {
    throw new EngineError('NOT_YOUR_TURN', 'هذا المقعد ليس ضمن المباراة');
  }
}

function nextSeat(seats: number[], seat: number): number {
  const index = seats.indexOf(seat);
  if (index < 0) throw new EngineError('INVALID_STATE', 'مقعد غير معروف');
  return seats[(index + 1) % seats.length];
}

// ============================================================================
// 1) Ludo
// ============================================================================

/** طول المسار الدائري المشترك. */
export const LUDO_TRACK_LENGTH = 52;
/** أول خانة في ممر المنزل (بعد آخر خانة في المسار). */
export const LUDO_HOME_COLUMN_START = 52;
/** آخر خانة قبل المنزل — الوصول إليها بالفأس الصحيح بالضبط. */
export const LUDO_HOME_COLUMN_END = 56;
/** المنزل: قطعة أنهت اللعبة. */
export const LUDO_HOME = 57;
/** القطعة في قاعدتها. */
export const LUDO_BASE = -1;
/** عدد القطع لكل لاعب. */
export const LUDO_TOKENS_PER_PLAYER = 4;
/** خانات البداية حسب الترتيب (تتوزّع بالتساوي على المسار). */
export const LUDO_START_OFFSETS: Record<number, number> = { 0: 0, 1: 13, 2: 26, 3: 39 };
/** الخانات الآمنة المطلقة (لا يمكن القبض فيها). */
export const LUDO_SAFE_CELLS: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

export interface LudoState {
  engine: 'ludo';
  version: 1;
  /** المقاعد الفعّالة بترتيب الأدوار (0..3). */
  seats: number[];
  /** مقعد صاحب الدور. */
  turn: number;
  /** roll = بانتظار النرد، move = بانتظار اختيار قطعة، finished = انتهت. */
  phase: 'roll' | 'move' | 'finished';
  die: number | null;
  sixStreak: number;
  /** مقعد → 4 مواضع (LUDO_BASE أو 0..57). */
  tokens: Record<string, number[]>;
  /** مقعد الفائز أو null. */
  winner: number | null;
  /** آخر حدث للعرض فقط (لا يُستخدم في أي منطق). */
  message: string;
}

/** خرائط المقاعد المسموحة حسب عدد اللاعبين (تتوزّع على الزوايا). */
export function ludoSeatsForPlayers(count: number): number[] {
  if (count === 2) return [0, 2];
  if (count === 3) return [0, 1, 2];
  if (count === 4) return [0, 1, 2, 3];
  throw new EngineError('INVALID_STATE', 'عدد لاعبين Ludo يجب أن يكون 2 أو 3 أو 4');
}

export function createLudoState(seats: number[]): LudoState {
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 4) {
    throw new EngineError('INVALID_STATE', 'Ludo يحتاج 2 إلى 4 لاعبين');
  }
  const unique = [...new Set(seats)].sort((a, b) => a - b);
  if (unique.length !== seats.length || unique.some((seat) => !(seat in LUDO_START_OFFSETS))) {
    throw new EngineError('INVALID_STATE', 'مقاعد Ludo غير صالحة');
  }
  const tokens: Record<string, number[]> = {};
  for (const seat of unique) {
    tokens[String(seat)] = Array.from({ length: LUDO_TOKENS_PER_PLAYER }, () => LUDO_BASE);
  }
  return {
    engine: 'ludo',
    version: 1,
    seats: unique,
    turn: unique[0],
    phase: 'roll',
    die: null,
    sixStreak: 0,
    tokens,
    winner: null,
    message: '',
  };
}

export function ludoTokenPositions(state: LudoState, seat: number): number[] {
  const row = state.tokens[String(seat)];
  if (!Array.isArray(row)) throw new EngineError('INVALID_STATE', 'لا توجد قطع لهذا المقعد');
  return row;
}

/** الخانة المطلقة على المسار لقطعة في موضع داخلي (0..51). */
export function ludoAbsoluteCell(seat: number, position: number): number {
  const offset = LUDO_START_OFFSETS[seat];
  if (offset === undefined) throw new EngineError('INVALID_STATE', 'مقعد غير معروف');
  return (offset + position) % LUDO_TRACK_LENGTH;
}

export function ludoIsSafeCell(seat: number, position: number): boolean {
  if (position < 0 || position > 51) return true;
  return LUDO_SAFE_CELLS.includes(ludoAbsoluteCell(seat, position));
}

/** القطع القابلة للتحريك بالنرد الحالي. */
export function ludoLegalMoves(state: LudoState, seat: number): number[] {
  if (state.phase !== 'move' || state.die === null) return [];
  if (state.turn !== seat) return [];
  const die = state.die;
  const row = ludoTokenPositions(state, seat);
  const moves: number[] = [];
  for (let token = 0; token < row.length; token += 1) {
    const position = row[token];
    if (position === LUDO_HOME) continue;
    if (position === LUDO_BASE) {
      if (die === 6) moves.push(token);
      continue;
    }
    const target = position + die;
    if (target <= LUDO_HOME) moves.push(token);
  }
  return moves;
}

/** يرفض الدور إن كان صاحبه ليس في الوضع المناسب. */
function assertTurn(state: LudoState, seat: number, phase: LudoState['phase']): void {
  if (state.phase === 'finished') throw new EngineError('GAME_FINISHED', 'انتهت المباراة');
  assertSeatInGame(state.seats, seat);
  if (state.turn !== seat) throw new EngineError('NOT_YOUR_TURN', 'ليس دورك');
  if (state.phase !== phase) throw new EngineError('WRONG_PHASE', 'الحركة غير مسموحة الآن');
}

/**
 * ينهي الدور لصاحب الدور التالي ويهيّئ للنرد.
 * يُبقي قيمة النرد الأخيرة للعرض فقط (phase = roll يمنع استخدامها في الحركة).
 */
function ludoEndTurn(state: LudoState, die: number | null = null): LudoState {
  return {
    ...state,
    turn: nextSeat(state.seats, state.turn),
    phase: 'roll',
    die,
    sixStreak: 0,
  };
}

export function ludoRoll(state: LudoState, seat: number, die: number): LudoState {
  assertTurn(state, seat, 'roll');
  if (!Number.isInteger(die) || die < 1 || die > 6) {
    throw new EngineError('INVALID_STATE', 'قيمة النرد يجب أن تكون 1..6');
  }

  const sixStreak = die === 6 ? state.sixStreak + 1 : 0;
  // ثلاثة ستّات متتالية تُلغي الدور (قاعدة كلاسيكية تمنع الدوران اللانهائي).
  if (sixStreak >= 3) {
    return ludoEndTurn({
      ...state,
      die,
      sixStreak,
      message: 'ثلاث ستّات: يُلغى الدور',
    }, die);
  }

  const rolled: LudoState = { ...state, die, sixStreak, phase: 'move', message: '' };
  if (ludoLegalMoves(rolled, seat).length === 0) {
    return ludoEndTurn({ ...rolled, message: 'لا حركة متاحة' }, die);
  }
  return rolled;
}

export function ludoMove(state: LudoState, seat: number, tokenId: number): LudoState {
  assertTurn(state, seat, 'move');
  if (!Number.isInteger(tokenId)) throw new EngineError('ILLEGAL_MOVE', 'قطعة غير صالحة');
  const legal = ludoLegalMoves(state, seat);
  if (!legal.includes(tokenId)) throw new EngineError('ILLEGAL_MOVE', 'هذه القطعة لا يمكن تحريكها');

  const die = state.die as number;
  const tokens: Record<string, number[]> = { ...state.tokens };
  const row = [...tokens[String(seat)]];
  const from = row[tokenId];
  const to = from === LUDO_BASE ? 0 : from + die;
  row[tokenId] = to;
  tokens[String(seat)] = row;

  let captured = false;

  // القبض: قطعة خصم على نفس الخانة المطلقة خارج الخانات الآمنة.
  if (to <= 51 && !LUDO_SAFE_CELLS.includes(ludoAbsoluteCell(seat, to))) {
    const cell = ludoAbsoluteCell(seat, to);
    for (const other of state.seats) {
      if (other === seat) continue;
      const otherRow = tokens[String(other)];
      if (!otherRow) continue;
      let changed = false;
      const updated = otherRow.map((position) => {
        if (position >= 0 && position <= 51 && ludoAbsoluteCell(other, position) === cell) {
          changed = true;
          return LUDO_BASE;
        }
        return position;
      });
      if (changed) {
        tokens[String(other)] = updated;
        captured = true;
      }
    }
  }

  const finished = row.every((position) => position === LUDO_HOME);
  const next: LudoState = {
    ...state,
    tokens,
    die,
    sixStreak: state.sixStreak,
    message: captured ? 'قبض على قطعة' : '',
  };

  if (finished) {
    return {
      ...next,
      phase: 'finished',
      die: null,
      winner: seat,
      message: 'الفوز بإيصال كل القطع إلى المنزل',
    };
  }

  // دور إضافي عند رمي 6 أو عند القبض.
  if (die === 6 || captured) {
    return { ...next, phase: 'roll', die: null, turn: seat };
  }
  return { ...next, phase: 'roll', die: null, turn: nextSeat(state.seats, seat), sixStreak: 0 };
}

/** تمرير الدور عند انتهاء المهلة دون تحريك أي قطعة. */
export function ludoPassTurn(state: LudoState): LudoState {
  if (state.phase === 'finished') return state;
  return {
    ...state,
    turn: nextSeat(state.seats, state.turn),
    phase: 'roll',
    die: null,
    sixStreak: 0,
    message: 'انتهت المهلة: تمرير الدور',
  };
}

/** الوصف المختصر للحالة الآمنة للإرسال للعميل. */
export function ludoPublicState(state: LudoState) {
  return {
    seats: [...state.seats],
    turn: state.turn,
    phase: state.phase,
    die: state.die,
    sixStreak: state.sixStreak,
    tokens: state.tokens,
    winner: state.winner,
    message: state.message,
  };
}

// ============================================================================
// 2) Tic-Tac-Toe (إكس-أو)
// ============================================================================

export const TTT_SIZE = 3;
export const TTT_CELLS = TTT_SIZE * TTT_SIZE;

export const TTT_WIN_LINES: readonly number[][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export interface TicTacToeState {
  engine: 'tictactoe';
  version: 1;
  seats: number[];
  turn: number;
  phase: 'playing' | 'finished';
  /** كل خانة: مقعد مالكها أو null. */
  board: Array<number | null>;
  winner: number | null;
  winningLine: number[] | null;
  draw: boolean;
  moveCount: number;
  message: string;
}

export function createTicTacToeState(seats: number[]): TicTacToeState {
  const unique = [...new Set(seats)].sort((a, b) => a - b);
  if (unique.length !== 2) {
    throw new EngineError('INVALID_STATE', 'إكس-أو يحتاج لاعبَين فقط');
  }
  return {
    engine: 'tictactoe',
    version: 1,
    seats: unique,
    turn: unique[0],
    phase: 'playing',
    board: Array.from({ length: TTT_CELLS }, () => null),
    winner: null,
    winningLine: null,
    draw: false,
    moveCount: 0,
    message: '',
  };
}

function tttWinningLine(board: Array<number | null>, seat: number): number[] | null {
  for (const line of TTT_WIN_LINES) {
    if (line.every((cell) => board[cell] === seat)) return [...line];
  }
  return null;
}

export function ticTacToeApplyMove(state: TicTacToeState, seat: number, cell: number): TicTacToeState {
  if (state.phase === 'finished') throw new EngineError('GAME_FINISHED', 'انتهت المباراة');
  assertSeatInGame(state.seats, seat);
  if (state.turn !== seat) throw new EngineError('NOT_YOUR_TURN', 'ليس دورك');
  if (!Number.isInteger(cell) || cell < 0 || cell >= TTT_CELLS) {
    throw new EngineError('ILLEGAL_MOVE', 'خانة غير صالحة');
  }
  if (state.board[cell] !== null) throw new EngineError('ILLEGAL_MOVE', 'الخانة مشغولة');

  const board = [...state.board];
  board[cell] = seat;
  const moveCount = state.moveCount + 1;

  const line = tttWinningLine(board, seat);
  if (line) {
    return {
      ...state,
      board,
      moveCount,
      phase: 'finished',
      winner: seat,
      winningLine: line,
      message: 'ثلاثة على خط واحد',
    };
  }
  if (moveCount >= TTT_CELLS) {
    return {
      ...state,
      board,
      moveCount,
      phase: 'finished',
      winner: null,
      winningLine: null,
      draw: true,
      message: 'تعادل',
    };
  }
  return { ...state, board, moveCount, turn: nextSeat(state.seats, seat), message: '' };
}

/** انتهاء المهلة في إكس-أو = استسلام اللاعب الحالي وفوز الخصم. */
export function ticTacToeTimeout(state: TicTacToeState): TicTacToeState {
  if (state.phase === 'finished') return state;
  const opponent = nextSeat(state.seats, state.turn);
  return {
    ...state,
    phase: 'finished',
    winner: opponent,
    winningLine: null,
    draw: false,
    message: 'انتهت المهلة: فوز الخصم',
  };
}

export function ticTacToePublicState(state: TicTacToeState) {
  return {
    seats: [...state.seats],
    turn: state.turn,
    phase: state.phase,
    board: [...state.board],
    winner: state.winner,
    winningLine: state.winningLine ? [...state.winningLine] : null,
    draw: state.draw,
    moveCount: state.moveCount,
    message: state.message,
  };
}

// ============================================================================
// 3) واجهة موحّدة لكل الألعاب الجماعية
// ============================================================================

export type PartyState = LudoState | TicTacToeState;

export function createPartyState(game: PartyGameType, seats: number[]): PartyState {
  if (game === 'ludo') return createLudoState(seats);
  if (game === 'tictactoe') return createTicTacToeState(seats);
  throw new EngineError('INVALID_STATE', 'نوع لعبة غير مدعوم');
}

export function partyPublicState(state: PartyState) {
  return state.engine === 'ludo' ? ludoPublicState(state) : ticTacToePublicState(state);
}

/** يحدّد عدد اللاعبين الأدنى والأقصى لكل لعبة جماعية. */
export function partySeatLimits(game: PartyGameType): { min: number; max: number } {
  if (game === 'ludo') return { min: 2, max: 4 };
  return { min: 2, max: 2 };
}

/**
 * تمرير/إنهاء الدور عند انتهاء مهلة اللاعب الحالي.
 * Ludo: تمرير الدور فقط. إكس-أو: فوز الخصم.
 */
export function partyTimeout(state: PartyState): PartyState {
  if (state.engine === 'ludo') return ludoPassTurn(state);
  return ticTacToeTimeout(state);
}

/** يقرأ حالة محفوظة في القاعدة ويتحقق من سلامتها. */
export function parsePartyState(game: PartyGameType, raw: unknown): PartyState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new EngineError('INVALID_STATE', 'حالة المباراة غير صالحة');
  }
  const record = raw as Record<string, unknown>;
  // الحالة المحفوظة في القاعدة هي الحالة العامة (بلا حقل engine)؛ نوع اللعبة
  // يأتي من صف المباراة نفسه، ولا نرفض إلا إذا حملت الحالة نوعاً مخالفاً صراحةً.
  if (record.engine !== undefined && record.engine !== game) {
    throw new EngineError('INVALID_STATE', 'نوع الحالة لا يطابق اللعبة');
  }
  const seats = Array.isArray(record.seats) ? record.seats.map(Number) : [];
  const turn = Number(record.turn);

  if (game === 'ludo') {
    const tokens = record.tokens;
    if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) {
      throw new EngineError('INVALID_STATE', 'قطع المباراة غير صالحة');
    }
    const phase = record.phase === 'move' || record.phase === 'finished' ? record.phase : 'roll';
    return {
      engine: 'ludo',
      version: 1,
      seats,
      turn,
      phase,
      die: record.die === null || record.die === undefined ? null : Number(record.die),
      sixStreak: Number(record.sixStreak ?? 0),
      tokens: tokens as Record<string, number[]>,
      winner: record.winner === null || record.winner === undefined ? null : Number(record.winner),
      message: typeof record.message === 'string' ? record.message : '',
    };
  }

  const board = Array.isArray(record.board)
    ? record.board.map((cell) => (cell === null || cell === undefined ? null : Number(cell)))
    : [];
  return {
    engine: 'tictactoe',
    version: 1,
    seats,
    turn,
    phase: record.phase === 'finished' ? 'finished' : 'playing',
    board,
    winner: record.winner === null || record.winner === undefined ? null : Number(record.winner),
    winningLine: Array.isArray(record.winningLine) ? record.winningLine.map(Number) : null,
    draw: record.draw === true,
    moveCount: Number(record.moveCount ?? 0),
    message: typeof record.message === 'string' ? record.message : '',
  };
}
