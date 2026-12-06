/**
 * Wattar — محرّك إكس-أو المحلي للوضع المجاني (أنت ضد البرنامج).
 *
 * نسخة مطابقة لقواعد الخادم (wattar-functions/_shared/party-engine.ts) لتشغيل
 * مباراة تدريبية محلية بالكامل: بلا خادم، بلا رصيد، بلا أي حركة مالية.
 * مباريات الرهان الحقيقية تعمل حصراً عبر الخادم — هذا المحرك للوضع المجاني فقط.
 */

/** معرّف مباراة الوضع المجاني الثابت (لا يمسّ قاعدة البيانات). */
export const TTT_SOLO_MATCH_ID = 'ttt-solo';

export const TTT_WIN_LINES: readonly number[][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export interface TttLocalState {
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

/** حالة جديدة: اللاعب (X، مقعد 0) يبدأ دائماً في الوضع المجاني. */
export function createSoloState(): TttLocalState {
  return {
    seats: [0, 2],
    turn: 0,
    phase: 'playing',
    board: Array.from({ length: 9 }, () => null),
    winner: null,
    winningLine: null,
    draw: false,
    moveCount: 0,
    message: '',
  };
}

export function publicState(s: TttLocalState): Record<string, unknown> {
  return {
    seats: [...s.seats], turn: s.turn, phase: s.phase, board: [...s.board],
    winner: s.winner, winningLine: s.winningLine ? [...s.winningLine] : null,
    draw: s.draw, moveCount: s.moveCount, message: s.message,
  };
}

function winningLine(board: Array<number | null>, seat: number): number[] | null {
  for (const line of TTT_WIN_LINES) {
    if (line.every((cell) => board[cell] === seat)) return [...line];
  }
  return null;
}

/** وضع علامة — نفس قواعد الخادم: خانة فارغة في دور صاحبها. */
export function applyMove(s: TttLocalState, seat: number, cell: number): TttLocalState {
  if (s.phase === 'finished') return s;
  if (s.turn !== seat) return s;
  if (!Number.isInteger(cell) || cell < 0 || cell >= 9) return s;
  if (s.board[cell] !== null) return s;

  const board = [...s.board];
  board[cell] = seat;
  const moveCount = s.moveCount + 1;

  const line = winningLine(board, seat);
  if (line) {
    return { ...s, board, moveCount, phase: 'finished', winner: seat, winningLine: line, message: 'ثلاثة على خط واحد' };
  }
  if (moveCount >= 9) {
    return { ...s, board, moveCount, phase: 'finished', winner: null, winningLine: null, draw: true, message: 'تعادل' };
  }
  return { ...s, board, moveCount, turn: s.seats.find((x) => x !== seat) ?? seat, message: '' };
}

/** تمرير الدور عند المهلة (للتوافق — الوضع المجاني بلا مهلة). */
export function pass(s: TttLocalState): TttLocalState {
  if (s.phase === 'finished') return s;
  const opponent = s.seats.find((x) => x !== s.turn) ?? s.turn;
  return { ...s, phase: 'finished', winner: opponent, message: 'انتهت المهلة' };
}

/**
 * اختيار خانة البرنامج: minimax عمق كامل (لوح 3×3 = 9! مساراً كحد أقصى).
 * يعيد -1 إن لم توجد خانات فارغة. يفضّل الفوز السريع وتأخير الخسارة.
 */
export function pickBotCell(s: TttLocalState, botSeat: number): number {
  const human = s.seats.find((x) => x !== botSeat) ?? 0;
  const empty: number[] = [];
  for (let i = 0; i < 9; i += 1) if (s.board[i] === null) empty.push(i);
  if (empty.length === 0) return -1;

  const evaluate = (board: Array<number | null>, depth: number, turn: number): number => {
    const line = winningLine(board, turn);
    if (line) return turn === botSeat ? 10 - depth : depth - 10;
    if (board.every((cell) => cell !== null)) return 0;
    const values = empty.filter((cell) => board[cell] === null).map((cell) => {
      const trial = [...board];
      trial[cell] = turn;
      return evaluate(trial, depth + 1, turn === botSeat ? human : botSeat);
    });
    return turn === botSeat ? Math.max(...values) : Math.min(...values);
  };

  let bestCell = empty[0];
  let bestValue = -Infinity;
  for (const cell of empty) {
    const trial = [...s.board];
    trial[cell] = botSeat;
    const value = evaluate(trial, 1, human);
    if (value > bestValue) { bestValue = value; bestCell = cell; }
  }
  return bestCell;
}
