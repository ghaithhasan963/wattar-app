/**
 * Wattar — لوح اللودو (عرض فقط).
 *
 * يرسم شبكة 15×15 وقطع اللاعبين من الحالة القادمة من الخادم.
 * لا يحسب أي حركة أو نتيجة؛ يبلّغ فقط عن نقر قطعة مسموحة.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { colors, radius } from '@/lib/theme';
import { AppText } from '@/components/ui/AppText';
import { Trophy } from 'lucide-react-native';
import { usePreferencesStore } from '@/store/preferences';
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

/* قطعة تنزلق بسلاسة من خانة لأخرى عند وصول حالة جديدة من الخادم */
function MovingToken({
  x, y, cell, size, color, movable, active, label, onPress, reduced,
}: {
  x: number;
  y: number;
  cell: number;
  size: number;
  color: string;
  movable: boolean;
  active: boolean;
  label: string;
  onPress: () => void;
  reduced: boolean;
}) {
  const position = useRef(new Animated.ValueXY({ x: x * cell, y: y * cell })).current;
  const ring = useRef(new Animated.Value(0)).current;
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (reduced) {
      position.setValue({ x: x * cell, y: y * cell });
      return;
    }
    Animated.spring(position, {
      toValue: { x: x * cell, y: y * cell },
      damping: 18,
      stiffness: 190,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [position, x, y, cell, reduced]);

  useEffect(() => {
    if (!movable || reduced) {
      ring.setValue(0);
      return undefined;
    }
    const loop = repeatAnimation(() => Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(ring, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    return () => loop.stop();
  }, [movable, reduced, ring]);

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] });

  return (
    <Animated.View
      style={[
        styles.tokenWrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          marginLeft: -size / 2,
          marginTop: -size / 2,
          transform: [{ translateX: position.x }, { translateY: position.y }],
        },
      ]}
    >
      {movable && !reduced ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tokenRing,
            { borderColor: colors.teal, transform: [{ scale: ringScale }], opacity: ringOpacity },
          ]}
        />
      ) : null}
      <Pressable
        disabled={!movable}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          styles.tokenFace,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            borderColor: movable ? '#FFFFFF' : 'rgba(255,255,255,0.55)',
            borderWidth: movable ? 2.5 : 1.5,
            opacity: active ? 1 : 0.98,
            shadowColor: movable ? color : color,
            shadowOpacity: movable ? 1 : 0.7,
            shadowRadius: movable ? 12 : 6,
          },
        ]}
      >
        <View style={[styles.tokenCore, { width: size * 0.36, height: size * 0.36, borderRadius: size / 2 }]} />
      </Pressable>
    </Animated.View>
  );
}

export function LudoBoard({ state, mySeat, legalMoves, onTokenPress, disabled = false }: LudoBoardProps) {
  const [size, setSize] = useState(0);
  const reduced = usePreferencesStore((s) => s.reduceMotion);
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

  const tokenSize = Math.max(13, cell * 0.9);

  return (
    <View
      style={styles.board}
      onLayout={(event) => setSize(event.nativeEvent.layout.width)}
      accessibilityLabel="لوح اللودو"
    >
        <LinearGradient colors={['#17092C', '#241040', '#17092C']} style={StyleSheet.absoluteFill} pointerEvents="none" />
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
                    borderColor: active ? `${color}CC` : colors.border,
                    backgroundColor: active ? `${color}1E` : colors.surfaceMuted,
                    opacity: active ? 1 : 0.45,
                    shadowColor: color,
                    shadowOpacity: active ? 0.4 : 0,
                    shadowRadius: 18,
                    shadowOffset: { width: 0, height: 0 },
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
                      borderColor: `${color}BB`,
                      backgroundColor: `${color}2E`,
                      shadowColor: color,
                      shadowOpacity: 0.25,
                      shadowRadius: 8,
                      shadowOffset: { width: 0, height: 0 },
                    },
                  ]}
                />
                {active ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      bottom: 5,
                      alignSelf: 'center',
                      paddingHorizontal: 9,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: `${color}33`,
                      borderWidth: 1,
                      borderColor: `${color}AA`,
                    }}
                  >
                    <AppText variant="micro" style={{ color, fontWeight: '700' }}>
                      {LUDO_SEAT_LABELS[seat]}
                    </AppText>
                  </View>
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
                  borderColor: active ? `${color}DD` : colors.borderSoft,
                  backgroundColor: active ? `${color}38` : 'transparent',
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
                    borderColor: startColor ? '#FFFFFFCC' : isSafe ? colors.gold : 'rgba(180,150,240,0.75)',
                    backgroundColor: startColor ? `${startColor}66` : isSafe ? `${colors.gold}30` : 'rgba(10,5,22,0.92)',
                  },
                ]}
              >
                {startColor ? (
                  <View style={[styles.startMarker, { borderColor: 'rgba(255,255,255,0.85)', backgroundColor: `${startColor}CC` }]} />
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
                borderWidth: 1.2,
                borderColor: `${LUDO_SEAT_COLORS[seat]}B0`,
                backgroundColor: `${LUDO_SEAT_COLORS[seat]}55`,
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
              borderRadius: radius.md,
              backgroundColor: 'rgba(8,4,14,0.78)',
              borderWidth: 2,
              borderColor: colors.goldLine,
              shadowColor: colors.gold,
              shadowOpacity: 0.5,
              shadowRadius: 14,
            }}
          >
            {/* مثلثات النهاية الأربعة — كل مثلث بلون المقعد المتجه للمركز */}
            {([0, 1, 2, 3] as const).map((seat) => {
              const color = `${LUDO_SEAT_COLORS[seat]}D0`;
              const half = cell * 0.75;
              const depth = cell * 1.5;
              const style: Record<number, object> = {
                0: { left: 0, top: half, borderLeftWidth: depth, borderTopWidth: half, borderBottomWidth: half, borderLeftColor: color, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
                1: { top: 0, left: half, borderTopWidth: depth, borderLeftWidth: half, borderRightWidth: half, borderTopColor: color, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
                2: { right: 0, top: half, borderRightWidth: depth, borderTopWidth: half, borderBottomWidth: half, borderRightColor: color, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
                3: { bottom: 0, left: half, borderBottomWidth: depth, borderLeftWidth: half, borderRightWidth: half, borderBottomColor: color, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
              };
              return <View key={`tri-${seat}`} style={[{ position: 'absolute', width: 0, height: 0 }, style[seat]]} />;
            })}
            <View
              style={{
                position: 'absolute',
                alignSelf: 'center',
                top: cell * 0.85,
                width: cell * 1.3,
                height: cell * 1.3,
                borderRadius: cell,
                backgroundColor: 'rgba(10,6,20,0.9)',
                borderWidth: 1.5,
                borderColor: colors.goldLine,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: colors.gold,
                shadowOpacity: 0.8,
                shadowRadius: 10,
              }}
            >
              <Trophy size={Math.max(18, cell * 0.85)} color={colors.gold} />
            </View>
          </View>

          {tokens.map((token) => (
            <MovingToken
              key={token.key}
              x={token.x}
              y={token.y}
              cell={cell}
              size={tokenSize}
              color={LUDO_SEAT_COLORS[token.seat] ?? colors.text}
              movable={token.movable && !disabled}
              active={state.turn === token.seat}
              reduced={reduced}
              label={`قطعة ${LUDO_SEAT_LABELS[token.seat]} ${token.token + 1}`}
              onPress={() => onTokenPress?.(token.token)}
            />
          ))}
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
  tokenWrap: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  tokenRing: { position: 'absolute', width: '160%', height: '160%', borderRadius: 100, borderWidth: 2 },
  tokenFace: { alignItems: 'center', justifyContent: 'center', shadowOffset: { width: 0, height: 2 } },
  tokenCore: { backgroundColor: 'rgba(0,0,0,0.14)' },
  cell: {
    position: 'absolute',
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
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
