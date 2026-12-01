/**
 * Wattar — لوح اللودو (عرض فقط).
 *
 * يرسم شبكة 15×15 وقطع اللاعبين من الحالة القادمة من الخادم.
 * لا يحسب أي حركة أو نتيجة؛ يبلّغ فقط عن نقر قطعة مسموحة.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius } from '@/lib/theme';
import { AppText } from '@/components/ui/AppText';
import {
  LUDO_BASE_ORIGIN,
  LUDO_BASE_SLOTS,
  LUDO_BOARD_SIZE,
  LUDO_HOME_COLUMNS,
  LUDO_SAFE_TRACK_INDEXES,
  LUDO_SEAT_COLORS,
  LUDO_SEAT_LABELS,
  LUDO_START_OFFSETS,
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

/** مثلث المنزل: اتجاهه يشير إلى مركز اللوح. */
function HomeTriangle({
  left,
  top,
  size,
  direction,
  color,
}: {
  left: number;
  top: number;
  size: number;
  direction: 'up' | 'down' | 'left' | 'right';
  color: string;
}) {
  const half = size / 2;
  const base = {
    position: 'absolute' as const,
    left,
    top,
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  };
  if (direction === 'down') {
    return <View pointerEvents="none" style={[base, { borderLeftWidth: half, borderRightWidth: half, borderTopWidth: size, borderTopColor: color }]} />;
  }
  if (direction === 'up') {
    return <View pointerEvents="none" style={[base, { borderLeftWidth: half, borderRightWidth: half, borderBottomWidth: size, borderBottomColor: color }]} />;
  }
  if (direction === 'right') {
    return <View pointerEvents="none" style={[base, { borderTopWidth: half, borderBottomWidth: half, borderLeftWidth: size, borderLeftColor: color }]} />;
  }
  return <View pointerEvents="none" style={[base, { borderTopWidth: half, borderBottomWidth: half, borderRightWidth: size, borderRightColor: color }]} />;
}

export function LudoBoard({ state, mySeat, legalMoves, onTokenPress, disabled = false }: LudoBoardProps) {
  const [size, setSize] = useState(0);
  const cell = size / LUDO_BOARD_SIZE;

  const startCellsByTrackIndex = useMemo(() => {
    const map = new Map<number, number>();
    for (const [seatKey, offset] of Object.entries(LUDO_START_OFFSETS)) {
      map.set(offset, Number(seatKey));
    }
    return map;
  }, []);

  const homeCells = useMemo(
    () => Object.entries(LUDO_HOME_COLUMNS).flatMap(([seat, cells]) =>
      cells.map((item) => ({ seat: Number(seat), cell: item })),
    ),
    [],
  );

  const baseSlots = useMemo(
    () => Object.entries(LUDO_BASE_SLOTS).flatMap(([seat, slots]) =>
      slots.map((item) => ({ seat: Number(seat), cell: item })),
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

    // قطع متشاركة في نفس الخانة تتوزّع في حلقة صغيرة كي لا تختفي إحداها.
    const groups = new Map<string, number[]>();
    rows.forEach((row, index) => {
      const key = `${row.x.toFixed(2)}:${row.y.toFixed(2)}`;
      const bucket = groups.get(key);
      if (bucket) bucket.push(index);
      else groups.set(key, [index]);
    });
    groups.forEach((indexes) => {
      if (indexes.length < 2) return;
      indexes.forEach((index, order) => {
        const angle = (order / indexes.length) * Math.PI * 2 - Math.PI / 2;
        rows[index].x += Math.cos(angle) * 0.2;
        rows[index].y += Math.sin(angle) * 0.2;
      });
    });

    return rows;
  }, [legalMoves, mySeat, state.seats, state.tokens]);

  const tokenSize = Math.max(10, cell * 0.74);

  return (
    <View
      style={styles.board}
      onLayout={(event) => setSize(event.nativeEvent.layout.width)}
      accessibilityLabel="لوح اللودو"
    >
      <LinearGradient
        colors={[colors.backgroundDeep, colors.heroSurface, colors.backgroundDeep]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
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
                    borderColor: active ? `${color}AA` : colors.border,
                    backgroundColor: active ? `${color}18` : colors.surfaceMuted,
                    opacity: active ? 1 : 0.4,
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
                      borderColor: `${color}66`,
                      backgroundColor: `${color}0F`,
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

          {baseSlots.map(({ seat, cell: item }) => {
            const active = state.seats.includes(seat);
            const color = LUDO_SEAT_COLORS[seat];
            return (
              <View
                key={`slot-${seat}-${item.row}-${item.col}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: item.col * cell - cell * 0.42,
                  top: item.row * cell - cell * 0.42,
                  width: cell * 0.84,
                  height: cell * 0.84,
                  borderRadius: cell,
                  borderWidth: 1.5,
                  borderColor: active ? `${color}88` : colors.borderSoft,
                  backgroundColor: active ? `${color}22` : 'transparent',
                }}
              />
            );
          })}

          {LUDO_TRACK.map((item, index) => {
            const isSafe = LUDO_SAFE_TRACK_INDEXES.includes(index);
            const startSeat = startCellsByTrackIndex.get(index);
            const startColor = startSeat === undefined ? null : LUDO_SEAT_COLORS[startSeat];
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
                    borderColor: startColor ? `${startColor}CC` : isSafe ? colors.goldLine : colors.borderSoft,
                    backgroundColor: startColor ? `${startColor}2E` : isSafe ? colors.goldSoft : colors.surface,
                  },
                ]}
              >
                {startColor ? (
                  <View style={[styles.startMarker, { borderColor: startColor }]} />
                ) : isSafe ? (
                  <View style={[styles.safeDot, { backgroundColor: colors.gold }]} />
                ) : null}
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
                backgroundColor: `${LUDO_SEAT_COLORS[seat]}2A`,
              }}
            />
          ))}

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
              overflow: 'hidden',
            }}
          >
            <HomeTriangle left={0} top={0} size={cell * 3} direction="down" color={`${LUDO_SEAT_COLORS[1]}CC`} />
            <HomeTriangle left={0} top={0} size={cell * 3} direction="up" color={`${LUDO_SEAT_COLORS[3]}CC`} />
            <HomeTriangle left={0} top={0} size={cell * 3} direction="right" color={`${LUDO_SEAT_COLORS[0]}CC`} />
            <HomeTriangle left={0} top={0} size={cell * 3} direction="left" color={`${LUDO_SEAT_COLORS[2]}CC`} />
          </View>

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
                  borderColor: token.movable ? colors.text : isTurn ? colors.textSecondary : colors.inkShadow,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: token.home ? 0.9 : 1,
                  shadowColor: token.movable ? color : colors.shadowInk,
                  shadowOpacity: token.movable ? 0.9 : 0.4,
                  shadowRadius: token.movable ? 8 : 3,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: token.movable ? 6 : 2,
                }}
              >
                <LinearGradient
                  colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)', 'rgba(0,0,0,0.28)']}
                  start={{ x: 0.2, y: 0.1 }}
                  end={{ x: 0.8, y: 1 }}
                  style={[StyleSheet.absoluteFill, { borderRadius: tokenSize / 2 }]}
                  pointerEvents="none"
                />
                <View
                  style={{
                    width: tokenSize * 0.36,
                    height: tokenSize * 0.36,
                    borderRadius: tokenSize,
                    backgroundColor: token.home ? colors.text : 'rgba(0,0,0,0.32)',
                    opacity: token.home ? 0.9 : 0.55,
                  }}
                />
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
  startMarker: {
    width: '46%',
    height: '46%',
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: 'rgba(0,0,0,0.18)',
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
