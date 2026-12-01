import { describe, expect, it } from 'vitest';
import {
  parsePartyMatch,
  seatForUser,
  toLudoState,
  toTicTacToeState,
} from './partyTypes';

const baseMatch = {
  match_id: '8b3c4d5e-0000-4000-8000-000000000001',
  match_code: 'AB12CD',
  game_type: 'ludo',
  status: 'playing',
  bet_amount: 100,
  entry_fee: '100',
  is_test: false,
  is_private: true,
  max_players: 2,
  seat_map: [0, 2],
  state: { engine: 'ludo' },
  state_version: '4',
  turn_user_id: 'user-a',
  turn_deadline: '2026-12-01T10:00:00.000Z',
  winner_id: null,
  payout_total: 0,
  rtp_applied: '95.00',
  created_at: '2026-12-01T09:00:00.000Z',
  started_at: null,
  ended_at: null,
  players: [
    {
      user_id: 'user-a',
      seat: 0,
      status: 'joined',
      is_ready: true,
      payout: 0,
      display_name: 'لاعب أ',
      avatar_url: null,
      level: 3,
    },
    {
      user_id: 'user-b',
      seat: 2,
      status: 'joined',
      is_ready: false,
      payout: '0',
      display_name: null,
      avatar_url: null,
      level: null,
    },
  ],
};

describe('عقد مباراة جماعية', () => {
  it('يقبل الشكل الصحيح ويحوّل الأرقام النصية', () => {
    const match = parsePartyMatch(baseMatch);
    expect(match).not.toBeNull();
    expect(match?.game_type).toBe('ludo');
    expect(match?.entry_fee).toBe(100);
    expect(match?.state_version).toBe(4);
    expect(match?.rtp_applied).toBe(95);
    expect(match?.players).toHaveLength(2);
    expect(match?.players[1].level).toBeNull();
    expect(match?.seat_map).toEqual([0, 2]);
  });

  it('يرفض نوع لعبة غير مدعوم أو معرّفاً ناقصاً', () => {
    expect(parsePartyMatch({ ...baseMatch, game_type: 'wheel' })).toBeNull();
    expect(parsePartyMatch({ ...baseMatch, match_id: '' })).toBeNull();
    expect(parsePartyMatch(null)).toBeNull();
  });

  it('يمنع حالة غير معروفة ويستبدلها بالانتظار', () => {
    expect(parsePartyMatch({ ...baseMatch, status: 'weird' })?.status).toBe('waiting');
    expect(parsePartyMatch({ ...baseMatch, status: 'expired' })?.status).toBe('expired');
  });

  it('يستخرج مقعد المستخدم', () => {
    const match = parsePartyMatch(baseMatch);
    expect(seatForUser(match, 'user-b')).toBe(2);
    expect(seatForUser(match, 'user-x')).toBeNull();
    expect(seatForUser(null, 'user-a')).toBeNull();

    const withLeaver = parsePartyMatch({
      ...baseMatch,
      players: [{ ...baseMatch.players[1], status: 'left' }],
    });
    expect(seatForUser(withLeaver, 'user-b')).toBeNull();
  });
});

describe('حالة اللودو للعرض', () => {
  it('يحوّل حالة صالحة', () => {
    const state = toLudoState({
      engine: 'ludo',
      seats: [0, 2],
      turn: 2,
      phase: 'move',
      die: 6,
      tokens: { '0': [-1, 0, 5, 57], '2': [10, -1, -1, -1] },
      winner: null,
      message: 'قبض على قطعة',
    });
    expect(state).not.toBeNull();
    expect(state?.turn).toBe(2);
    expect(state?.die).toBe(6);
    expect(state?.tokens['0']).toEqual([-1, 0, 5, 57]);
    expect(state?.message).toBe('قبض على قطعة');
  });

  it('يرفض حالة لعبة أخرى', () => {
    expect(toLudoState({ engine: 'tictactoe' })).toBeNull();
  });

  it('يقبل الحالة العامة كما يحفظها الخادم (بلا حقل engine)', () => {
    const state = toLudoState({
      seats: [0, 2],
      turn: 0,
      phase: 'roll',
      die: null,
      sixStreak: 0,
      tokens: { '0': [-1, -1, -1, -1], '2': [-1, -1, -1, -1] },
      winner: null,
      message: '',
    });
    expect(state).not.toBeNull();
    expect(state?.phase).toBe('roll');
    expect(state?.sixStreak).toBe(0);
  });
});

describe('حالة إكس-أو للعرض', () => {
  it('يحوّل الحالة ويحفظ الخانات الفارغة', () => {
    const state = toTicTacToeState({
      engine: 'tictactoe',
      seats: [0, 1],
      turn: 1,
      phase: 'playing',
      board: [0, null, 1, null, null, null, null, null, null],
      winner: null,
      winningLine: null,
      draw: false,
      moveCount: 2,
      message: '',
    });
    expect(state?.board).toEqual([0, null, 1, null, null, null, null, null, null]);
    expect(state?.turn).toBe(1);
    expect(state?.moveCount).toBe(2);
  });

  it('يقبل الحالة العامة كما يحفظها الخادم (بلا حقل engine)', () => {
    const state = toTicTacToeState({
      seats: [0, 1],
      turn: 0,
      phase: 'playing',
      board: [null, null, null, null, null, null, null, null, null],
      winner: null,
      winningLine: null,
      draw: false,
      moveCount: 0,
      message: '',
    });
    expect(state).not.toBeNull();
    expect(state?.board).toHaveLength(9);
  });

  it('يميّز الفوز والتعادل', () => {
    const win = toTicTacToeState({
      engine: 'tictactoe',
      seats: [0, 1],
      turn: 0,
      phase: 'finished',
      board: [0, 0, 0, 1, 1, null, null, null, null],
      winner: 0,
      winningLine: [0, 1, 2],
    });
    expect(win?.winner).toBe(0);
    expect(win?.winningLine).toEqual([0, 1, 2]);

    const draw = toTicTacToeState({
      engine: 'tictactoe',
      seats: [0, 1],
      turn: 1,
      phase: 'finished',
      board: [0, 1, 1, 1, 0, 0, 0, 1, 1],
      winner: null,
      draw: true,
    });
    expect(draw?.draw).toBe(true);
    expect(draw?.winner).toBeNull();
  });
});