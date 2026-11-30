/**
 * Wattar — لوح اللودو (عرض فقط).
 *
 * يرسم شبكة 15×15 وقطع اللاعبين من الحالة القادمة من الخادم.
 * لا يحسب أي حركة أو نتيجة؛ يبلّغ فقط عن نقر قطعة مسموحة.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius } from '@/lib/theme';
import { AppText } from '@/components/ui/AppText';
import {
  LUDO_BASE_ORIGIN,
  LUDO_BOARD_SIZE,
  LUDO_HOME_COLUMNS,
  LUDO_SAFE_TRACK_INDEXES,
  LUDO_SEAT_COLORS,
  LUDO_SEAT_LABELS,
  LUDO_TRACK,
  tokenPoint,
} from '@/lib/ludoBoard';
import type { LudoPublicState } from '@/lib/partyTypes';

interface LudoBoardProps {
  state: LudoPublicState;
  mySeat: number | null;
  legalMoves: number[];
  onTokenPress?: (token: number) => void;
  disabled?: boolean;
}

export function LudoBoard({ state, mySeat, legalMoves, onTokenPress, disabled = false }: LudoBoardProps) {
  const [size, setSize] = useState(0);
  const cell = size / LUDO_BOARD_SIZE;

  const trackIndexByCell = useMemo(() => {
    const map = new Map<string, number>();
    LUDO_TRACK.forEach((item, index) => map.set(`${item.row}:${item.col}`, index));
    return map;
  }, []);

  const homeCells = useMemo(
    () => Object.entries(LUDO_HOME_COLUMNS).flatMap(([seat, cells]) =>
      cells.map((item) => ({ seat: Number(seat), cell: item })),
    ),
    [],
  );

  const tokens = useMemo(() => {
    const rows: Array<{
      key: string;
      seat: number;
      token: number;
      x: number;
      y: number;
      home: boolean;
      base: boolean;
      movable: boolean;
    }> = [];
    for (const seat of state.seats) {
      const positions = state.tokens[String(seat)] ?? [];
      positions.forEach((position, token) => {
        const point = tokenPoint(seat, position, token);
        rows.push({
          key: `${seat}-${token}`,
          seat,
          token,
          x: point.x,
          y: point.y,
          home: point.home,
          base: point.base,
          movable: mySeat === seat && legalMoves.includes(token),
        });
      });
    }
    return rows;
  }, [legalMoves, mySeat, state.seats, state.tokens]);

  const tokenSize = Math.max(10, cell * 0.74);

  return (
    <View
      style={styles.board}
      onLayout={(event) => setSize(event.nativeEvent.layout.width)}
      accessibilityLabel="لوح اللودو"
    >
      {size > 0 ? (
        <>
          {Object.entries(LUDO_BASE_ORIGIN).map(([seatKey, origin]) => {
            const seat = Number(seatKey);
            const active = state.seats.includes(seat);
            const color = LUDO_SEAT_COLORS[seat];
            return (
              <View
                key={`base-${seat}`}
                pointerEvents="none"
                style={[
                  styles.base,
                  {
                    left: origin.col * cell,
                    top: origin.row * cell,
                    width: cell * 6,
                    height: cell * 6,
                    borderColor: color,
                    backgroundColor: active ? `${color}22` : colors.surfaceMuted,
                    opacity: active ? 1 : 0.45,
                  },
                ]}
              >
                <View
                  style={[
                    styles.baseYard,
                    {
                      width: cell * 4,
                      height: cell * 4,
                      borderRadius: radius.md,
                      borderColor: `${color}55`,
                    },
                  ]}
                />
                {active ? (
                  <AppText
                    variant="micro"
                    style={{ color, position: 'absolute', bottom: 4, alignSelf: 'center' }}
                  >
                    {LUDO_SEAT_LABELS[seat]}
                  </AppText>
                ) : null}
              </View>
            );
          })}

          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: cell * 6,
              top: cell * 6,
              width: cell * 3,
              height: cell * 3,
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceMuted,
              borderWidth: 1,
              borderColor: colors.borderStrong,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppText variant="micro" color={colors.textMuted}>المنزل</AppText>
          </View>

          {LUDO_TRACK.map((item, index) => {
            const isSafe = LUDO_SAFE_TRACK_INDEXES.includes(index);
            return (
              <View
                key={`track-${index}`}
                pointerEvents="none"
                style={[
                  styles.cell,
                  {
                    left: item.col * cell,
                    top: item.row * cell,
                    width: cell,
                    height: cell,
                    borderColor: isSafe ? colors.goldLine : colors.borderSoft,
                    backgroundColor: isSafe ? colors.goldSoft : colors.surface,
                  },
                ]}
              >
                {isSafe ? <View style={[styles.safeDot, { backgroundColor: colors.gold }]} /> : null}
              </View>
            );
          })}

          {homeCells.map(({ seat, cell: item }) => (
            <View
              key={`home-${seat}-${item.row}-${item.col}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: item.col * cell,
                top: item.row * cell,
                width: cell,
                height: cell,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: `${LUDO_SEAT_COLORS[seat]}66`,
                backgroundColor: `${LUDO_SEAT_COLORS[seat]}33`,
              }}
            />
          ))}

          {tokens.map((token) => {
            const color = LUDO_SEAT_COLORS[token.seat] ?? colors.text;
            const isTurn = state.turn === token.seat;
            return (
              <Pressable
                key={token.key}
                disabled={disabled || !token.movable}
                onPress={() => onTokenPress?.(token.token)}
                accessibilityRole="button"
                accessibilityLabel={`قطعة ${LUDO_SEAT_LABELS[token.seat]} ${token.token + 1}`}
                style={{
                  position: 'absolute',
                  left: token.x * cell - tokenSize / 2,
                  top: token.y * cell - tokenSize / 2,
                  width: tokenSize,
                  height: tokenSize,
                  borderRadius: tokenSize / 2,
                  backgroundColor: color,
                  borderWidth: token.movable ? 2.5 : 1.5,
                  borderColor: token.movable ? colors.text : isTurn ? colors.textSecondary : '#00000055',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: token.home ? 0.9 : 1,
                }}
              >
                {token.movable ? (
                  <View
                    style={{
                      width: tokenSize * 0.34,
                      height: tokenSize * 0.34,
                      borderRadius: tokenSize,
                      backgroundColor: '#00000066',
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

/** بطاقة تعريف سريعة بألوان المقاعد. */
export function LudoLegend({ seats }: { seats: number[] }) {
  return (
    <View style={styles.legend}>
      {seats.map((seat) => (
        <View key={seat} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: LUDO_SEAT_COLORS[seat] }]} />
          <AppText variant="micro" color={colors.textSecondary}>{LUDO_SEAT_LABELS[seat]}</AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    position: 'relative',
  },
  base: {
    position: 'absolute',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  baseYard: {
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  cell: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    marginTop: 10,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
});
