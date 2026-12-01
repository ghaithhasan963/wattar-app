/**
 * Wattar — وجه نرد واقعي (3×3 نقاط).
 *
 * العرض فقط: القيمة تأتي من الخادم أو من تتابع بصري محلي أثناء الدوران.
 * لا تُحسب أي نتيجة هنا.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/lib/theme';
import { diePipCells } from '@/lib/gameVisuals';

export type DieTone = 'idle' | 'rolling' | 'win' | 'lose';

const TONE_BORDER: Record<DieTone, string> = {
  idle: 'rgba(255, 255, 255, 0.28)',
  rolling: colors.gold,
  win: colors.teal,
  lose: colors.danger,
};

export function Die({
  value,
  size = 96,
  tone = 'idle',
}: {
  value: number | null;
  size?: number;
  tone?: DieTone;
}) {
  const cells = diePipCells(value);
  const padding = size * 0.16;
  const pip = Math.max(4, size * 0.13);

  return (
    <View
      style={[
        styles.shell,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.22),
          borderColor: TONE_BORDER[tone],
          shadowColor: tone === 'win' ? colors.teal : tone === 'lose' ? colors.danger : colors.shadowInk,
        },
      ]}
    >
      <LinearGradient
        colors={['#FFFDF5', '#F1E7D2', '#D9CBB1']}
        start={{ x: 0.15, y: 0.05 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={[styles.sheen, { borderRadius: Math.round(size * 0.22) }]} pointerEvents="none" />
      <View style={[styles.pips, { padding }]} pointerEvents="none">
        {[0, 1, 2].map((row) => (
          <View key={`row-${row}`} style={styles.pipRow}>
            {[0, 1, 2].map((col) => {
              const active = cells[row * 3 + col];
              return (
                <View key={`cell-${row}-${col}`} style={styles.pipCell}>
                  <View
                    style={{
                      width: pip,
                      height: pip,
                      borderRadius: pip / 2,
                      backgroundColor: active ? '#211528' : 'transparent',
                      opacity: active ? 1 : 0,
                    }}
                  />
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    overflow: 'hidden',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: '45%',
    height: '46%',
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  pips: { width: '100%', height: '100%' },
  pipRow: { flex: 1, flexDirection: 'row' },
  pipCell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
