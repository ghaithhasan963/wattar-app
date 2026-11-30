import { describe, expect, it } from 'vitest';
import {
  createLudoState,
  createPartyState,
  createTicTacToeState,
  EngineError,
  isPartyGameType,
  ludoAbsoluteCell,
  ludoLegalMoves,
  ludoMove,
  ludoRoll,
  ludoSeatsForPlayers,
  LUDO_BASE,
  LUDO_HOME,
  LUDO_SAFE_CELLS,
  partySeatLimits,
  ticTacToeApplyMove,
  type LudoState,
} from '../../../wattar-functions/functions/_shared/party-engine';

describe('محرك اللودو — التهيئة', () => {
  it('يوزّع المقاعد حسب عدد اللاعبين', () => {
    expect(ludoSeatsForPlayers(2)).toEqual([0, 2]);
    expect(ludoSeatsForPlayers(3)).toEqual([0, 1, 2]);
    expect(ludoSeatsForPlayers(4)).toEqual([0, 1, 2, 3]);
    expect(() => ludoSeatsForPlayers(1)).toThrow(EngineError);
  });

  it('كل لاعب يبدأ بأربع قطع في القاعدة', () => {
    const state = createLudoState([0, 2]);
    expect(state.tokens['0']).toEqual([-1, -1, -1, -1]);
    expect(state.tokens['2']).toEqual([-1, -1, -1, -1]);
    expect(state.turn).toBe(0);
    expect(state.phase).toBe('roll');
    expect(state.winner).toBeNull();
  });

  it('يرفض مقاعد مكررة أو خارج النطاق', () => {
    expect(() => createLudoState([0, 0])).toThrow(EngineError);
    expect(() => createLudoState([0, 4])).toThrow(EngineError);
    expect(() => createLudoState([0])).toThrow(EngineError);
  });

  it('خانات البداية تفصل اللاعبين بـ13 خانة', () => {
    expect(ludoAbsoluteCell(0, 0)).toBe(0);
    expect(ludoAbsoluteCell(1, 0)).toBe(13);
    expect(ludoAbsoluteCell(2, 0)).toBe(26);
    expect(ludoAbsoluteCell(3, 0)).toBe(39);
    expect(ludoAbsoluteCell(3, 14)).toBe(1);
  });
});

describe('محرك اللودو — الخروج من القاعدة', () => {
  it('لا يمكن الخروج إلا بستة', () => {
    const state = createLudoState([0, 2]);
    const rolled = ludoRoll(state, 0, 3);
    expect(rolled.die).toBe(3);
    expect(ludoLegalMoves(rolled, 0)).toEqual([]);
    expect(rolled.turn).toBe(2);
    expect(rolled.phase).toBe('roll');
  });

  it('الستة تُخرج قطعة من القاعدة', () => {
    const state = ludoRoll(createLudoState([0, 2]), 0, 6);
    expect(ludoLegalMoves(state, 0)).toEqual([0, 1, 2, 3]);
    expect(state.turn).toBe(0);
    expect(state.phase).toBe('move');
  });

  it('بعد الخروج بستة يبقى الدور لصاحبه', () => {
    const state = ludoRoll(createLudoState([0, 2]), 0, 6);
    const moved = ludoMove(state, 0, 0);
    expect(moved.tokens['0']).toEqual([0, -1, -1, -1]);
    expect(moved.turn).toBe(0);
    expect(moved.phase).toBe('roll');
  });

  it('ثلاث ستّات متتالية تُلغي الدور', () => {
    let state = ludoRoll(createLudoState([0, 2]), 0, 6);
    state = ludoMove(state, 0, 0);
    state = ludoRoll(state, 0, 6);
    state = ludoMove(state, 0, 1);
    state = ludoRoll(state, 0, 6);
    expect(state.turn).toBe(2);
    expect(state.sixStreak).toBe(0);
  });
});

describe('محرك اللودو — الحركة والوصول', () => {
  const withToken = (seat: number, tokenId: number, position: number): LudoState => {
    const base = createLudoState([0, 2]);
    const tokens = { ...base.tokens };
    const row = [...tokens[String(seat)]];
    row[tokenId] = position;
    tokens[String(seat)] = row;
    return { ...base, tokens, phase: 'move', die: 4 };
  };

  it('القطعة تتحرك بمقدار النرد', () => {
    const state = withToken(0, 0, 10);
    expect(ludoMove(state, 0, 0).tokens['0'][0]).toBe(14);
  });

  it('الوصول للمنزل يتطلب رمية دقيقة', () => {
    const exact = { ...withToken(0, 0, 55), die: 2 };
    expect(ludoLegalMoves(exact, 0)).toEqual([0]);
    expect(ludoMove(exact, 0, 0).tokens['0'][0]).toBe(LUDO_HOME);

    const overshoot = { ...withToken(0, 0, 55), die: 4 };
    expect(ludoLegalMoves(overshoot, 0)).toEqual([]);
  });

  it('لا يمكن تجاوز المنزل', () => {
    const state = { ...withToken(0, 0, 55), die: 4 };
    expect(ludoLegalMoves(state, 0)).toEqual([]);
  });

  it('دخول خانة المنزل ينهي القطعة', () => {
    const state = { ...withToken(0, 0, 53), die: 4 };
    expect(ludoMove(state, 0, 0).tokens['0'][0]).toBe(LUDO_HOME);
  });

  it('الفوز بإيصال كل القطع للمنزل', () => {
    const base = createLudoState([0, 2]);
    const tokens = { ...base.tokens };
    tokens['0'] = [LUDO_HOME, LUDO_HOME, LUDO_HOME, 56];
    const state: LudoState = { ...base, tokens, phase: 'move', die: 1 };
    const moved = ludoMove(state, 0, 3);
    expect(moved.phase).toBe('finished');
    expect(moved.winner).toBe(0);
  });

  it('القبض يعيد قطعة الخصم إلى القاعدة', () => {
    const base = createLudoState([0, 2]);
    const tokens = { ...base.tokens };
    // اللاعب 0 على الخانة المطلقة 5، والخصم على الخانة المطلقة 9 (26+35=61→9).
    tokens['0'] = [5, -1, -1, -1];
    tokens['2'] = [35, -1, -1, -1];
    expect(ludoAbsoluteCell(2, 35)).toBe(9);
    const state: LudoState = { ...base, tokens, phase: 'move', die: 4 };
    const moved = ludoMove(state, 0, 0);
    expect(moved.tokens['0'][0]).toBe(9);
    expect(moved.tokens['2'][0]).toBe(LUDO_BASE);
    expect(moved.turn).toBe(0);
  });

  it('لا قبض في الخانات الآمنة', () => {
    const base = createLudoState([0, 2]);
    const tokens = { ...base.tokens };
    tokens['0'] = [4, -1, -1, -1];
    // الخانة المطلقة 8 آمنة؛ اللاعب 2 يحتاج موضعاً يطابق 8: 26+34=60→8.
    tokens['2'] = [34, -1, -1, -1];
    expect(ludoAbsoluteCell(2, 34)).toBe(8);
    expect(LUDO_SAFE_CELLS).toContain(8);
    const state: LudoState = { ...base, tokens, phase: 'move', die: 4 };
    const moved = ludoMove(state, 0, 0);
    expect(moved.tokens['2'][0]).toBe(34);
  });

  it('يرفض تحريك قطعة غير قانونية', () => {
    const state = withToken(0, 0, 10);
    expect(() => ludoMove(state, 0, 3)).toThrow(EngineError);
    expect(() => ludoMove(state, 2, 0)).toThrow(EngineError);
  });

  it('الحالة حتمية: نفس المدخل يعطي نفس المخرج', () => {
    const state = withToken(0, 0, 10);
    expect(ludoMove(state, 0, 0)).toEqual(ludoMove(state, 0, 0));
  });
});

describe('محرك إكس-أو', () => {
  it('يبدأ بلاعبَين فقط', () => {
    expect(() => createTicTacToeState([0, 1, 2])).toThrow(EngineError);
    const state = createTicTacToeState([0, 1]);
    expect(state.board).toHaveLength(9);
    expect(state.board.every((cell) => cell === null)).toBe(true);
  });

  it('يتبادل الأدوار ويرفض اللعب خارج الدور', () => {
    const state = createTicTacToeState([0, 1]);
    const after = ticTacToeApplyMove(state, 0, 4);
    expect(after.board[4]).toBe(0);
    expect(after.turn).toBe(1);
    expect(() => ticTacToeApplyMove(after, 0, 0)).toThrow(EngineError);
    expect(() => ticTacToeApplyMove(after, 1, 4)).toThrow(EngineError);
  });

  it('يكتشف خط الفوز', () => {
    let state = createTicTacToeState([0, 1]);
    state = ticTacToeApplyMove(state, 0, 0);
    state = ticTacToeApplyMove(state, 1, 3);
    state = ticTacToeApplyMove(state, 0, 1);
    state = ticTacToeApplyMove(state, 1, 4);
    state = ticTacToeApplyMove(state, 0, 2);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.winningLine).toEqual([0, 1, 2]);
    expect(() => ticTacToeApplyMove(state, 1, 5)).toThrow(EngineError);
  });

  it('يكتشف التعادل', () => {
    let state = createTicTacToeState([0, 1]);
    // X O X / X O O / O X X
    const moves: Array<[number, number]> = [
      [0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8],
    ];
    for (const [seat, cell] of moves) {
      state = ticTacToeApplyMove(state, seat, cell);
    }
    expect(state.phase).toBe('finished');
    expect(state.draw).toBe(true);
    expect(state.winner).toBeNull();
  });
});

describe('واجهة الألعاب الجماعية', () => {
  it('يحدّد الأنواع والحدود', () => {
    expect(isPartyGameType('ludo')).toBe(true);
    expect(isPartyGameType('tictactoe')).toBe(true);
    expect(isPartyGameType('wheel')).toBe(false);
    expect(partySeatLimits('ludo')).toEqual({ min: 2, max: 4 });
    expect(partySeatLimits('tictactoe')).toEqual({ min: 2, max: 2 });
  });

  it('ينشئ الحالة حسب النوع', () => {
    expect(createPartyState('ludo', [0, 1]).engine).toBe('ludo');
    expect(createPartyState('tictactoe', [0, 1]).engine).toBe('tictactoe');
  });
});
