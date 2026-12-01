/**
 * Wattar — تحكم الرهان الموحّد لكل الألعاب.
 * القيم المعروضة للاختيار فقط؛ التحقق النهائي من الحدود والرصيد يتم في الخادم.
 */
import React from 'react';
import { StyleSheet, TextInput, Pressable, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { colors, radius, space } from '@/lib/theme';

const QUICK_BETS = [25, 50, 100, 250];

interface GameBetControlProps {
  value: string;
  balance: number;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function parseValidGameBet(value: string, balance: number): number | null {
  const amount = Number(value);
  const available = Number.isFinite(balance) ? Math.max(0, Math.trunc(balance)) : 0;
  return Number.isSafeInteger(amount) && amount >= 1 && amount <= available ? amount : null;
}

export function GameBetControl({ value, balance, disabled = false, onChange }: GameBetControlProps) {
  const available = Number.isFinite(balance) ? Math.max(0, Math.trunc(balance)) : 0;
  const amount = Number(value);
  const hasInput = value.length > 0;
  const invalid = hasInput && parseValidGameBet(value, available) === null;

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <AppText variant="label" color={colors.text}>مبلغ الجولة</AppText>
        <AppText variant="micro" color={colors.textSecondary}>المتاح {available.toLocaleString('ar')} Coin</AppText>
      </View>
      <View style={[styles.inputRow, invalid && styles.inputRowInvalid]}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(nextValue) => onChange(nextValue.replace(/[^\d]/g, ''))}
          keyboardType="number-pad"
          placeholder="اكتب المبلغ"
          placeholderTextColor={colors.textMuted}
          editable={!disabled}
          accessibilityLabel="عدد عملات اللعب للجولة"
          accessibilityHint="أدخل مبلغًا صحيحًا لا يتجاوز رصيدك المتاح"
        />
        <View style={styles.unit}>
          <AppText variant="micro" color={colors.teal}>COIN</AppText>
        </View>
      </View>
      <View style={styles.quickBets}>
        {QUICK_BETS.map((preset) => {
          const selected = amount === preset;
          const unavailable = disabled || preset > available;
          return (
            <Pressable
              key={preset}
              style={[styles.quickBet, selected && styles.quickBetSelected, unavailable && styles.quickBetDisabled]}
              onPress={() => onChange(String(preset))}
              disabled={unavailable}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: unavailable }}
            >
              <AppText variant="micro" color={selected ? colors.text : colors.textSecondary}>
                {preset.toLocaleString('ar')}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <AppText variant="caption" color={invalid ? colors.danger : colors.textSecondary} style={styles.hint}>
        {invalid
          ? Number.isSafeInteger(amount) && amount > available
            ? 'المبلغ أكبر من رصيد Coin المتاح.'
            : 'أدخل عددًا صحيحًا من Coin يبدأ من 1.'
          : 'الرهان يُخصم من Coin ويُعاد احتساب الرصيد بعد الجولة.'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.sm },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: colors.backgroundDeep,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  inputRowInvalid: { borderColor: colors.dangerLine },
  input: { flex: 1, minWidth: 0, height: 48, paddingHorizontal: space.md, color: colors.text, textAlign: 'center' },
  unit: { alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: space.md, borderLeftWidth: 1, borderLeftColor: colors.border },
  quickBets: { flexDirection: 'row', gap: space.sm },
  quickBet: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickBetSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  quickBetDisabled: { opacity: 0.35 },
  hint: { lineHeight: 16 },
});
