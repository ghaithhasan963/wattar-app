/**
 * عناصر تزيينية قابلة لإعادة الاستخدام: ضغط مرن، شارة متوهجة، حبة إحصاء،
 * إطار متدرّج، ومربّع أيقونة. كلها بلا منطق عمل — عرض فقط.
 */
import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fonts, gradients, motion, radius } from '@/lib/theme';
import { AppText } from './AppText';

export function PressableScale({
  children,
  onPress,
  disabled = false,
  style,
  accessibilityLabel,
  accessibilityRole = 'button',
  hitSlop,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link' | 'none';
  /** توسيع منطقة اللمس دون تغيير الحجم المرئي — للروابط النصية والأيقونات الصغيرة. */
  hitSlop?: number;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      hitSlop={hitSlop}
      onPressIn={() => {
        scale.value = withSpring(0.965, motion.spring);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, motion.spring);
      }}
      style={style}
    >
      <Animated.View style={animatedStyle}>{children}</Animated.View>
    </Pressable>
  );
}

/** شارة صغيرة بنقطة متوهجة — تُستخدم للحالة (جديد، مباشر، مكافأة). */
export function GlowBadge({
  label,
  color = colors.gold,
  icon,
  style,
}: {
  label: string;
  color?: string;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.badge, { borderColor: `${color}55`, backgroundColor: `${color}1F` }, style]}>
      <View style={[styles.badgeGlow, { backgroundColor: color, shadowColor: color }]} />
      {icon}
      <AppText style={[styles.badgeText, { color }]}>{label}</AppText>
    </View>
  );
}

/** حبة إحصاء: أيقونة + رقم + تسمية، بحدود رفيعة وخلفية زجاجية. */
export function StatPill({
  icon,
  value,
  label,
  color = colors.text,
  style,
}: {
  icon?: React.ReactNode;
  value: string;
  label: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.stat, style]}>
      {icon ? <View style={styles.statIcon}>{icon}</View> : null}
      <View style={styles.statCopy}>
        <AppText style={[styles.statValue, { color }]} numberOfLines={1}>{value}</AppText>
        <AppText style={styles.statLabel} numberOfLines={1}>{label}</AppText>
      </View>
    </View>
  );
}

/** إطار متدرّج (1px) يحيط بأي محتوى — للبطاقات البطلة والعناصر المميّزة. */
export function GradientBorder({
  children,
  style,
  borderGradient = gradients.rimPrimary,
  radiusSize = 'xl',
  innerStyle,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  borderGradient?: readonly [string, string, ...string[]];
  radiusSize?: keyof typeof radius;
  innerStyle?: StyleProp<ViewStyle>;
}) {
  const borderRadius = radius[radiusSize];
  return (
    <LinearGradient
      colors={borderGradient}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[{ borderRadius, padding: 1 }, style]}
    >
      <View style={[{ borderRadius: Math.max(0, borderRadius - 1), overflow: 'hidden' }, innerStyle]}>
        {children}
      </View>
    </LinearGradient>
  );
}

/** مربّع أيقونة متدرّج مع هالة ملوّنة خفيفة. */
export function IconTile({
  children,
  color = colors.primary,
  size = 42,
  radiusSize = 'md',
  style,
}: {
  children: React.ReactNode;
  color?: string;
  size?: number;
  radiusSize?: keyof typeof radius;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <LinearGradient
      colors={[`${color}33`, `${color}0F`]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.iconTile,
        {
          width: size,
          height: size,
          borderRadius: radius[radiusSize],
          borderColor: `${color}44`,
          shadowColor: color,
        },
        style,
      ]}
    >
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgeGlow: {
    width: 5,
    height: 5,
    borderRadius: 3,
    shadowOpacity: 0.9,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  badgeText: { fontSize: 10, lineHeight: 15, fontFamily: fonts.bold },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: colors.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statCopy: { flex: 1, minWidth: 0 },
  statValue: { fontFamily: fonts.black, fontSize: 17, lineHeight: 23 },
  statLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 15,
    color: colors.textMuted,
  },
  iconTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
