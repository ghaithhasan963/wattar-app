/**
 * Card — سطح زجاجي بحدود متدرّجة ولمعة علوية، ونسخة قابلة للضغط بضغط مرن.
 *
 * الحدود ليست لوناً مسطّحاً: تدرّج رفيع (1px) من لون التمييز إلى خط زجاجي،
 * وهذا ما يعطي السطح إحساس الزجاج بدل المستطيل المسطّح.
 */
import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, motion, radius } from '@/lib/theme';

export function Card({
  children,
  style,
  padded = true,
  onPress,
  glowColor,
  gradient = gradients.card,
  borderColor = colors.borderSoft,
  radiusSize = 'lg',
  sheen = true,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  onPress?: () => void;
  glowColor?: string;
  gradient?: readonly [string, string, ...string[]];
  borderColor?: string;
  radiusSize?: keyof typeof radius;
  sheen?: boolean;
  accessibilityLabel?: string;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const borderRadius = radius[radiusSize];
  const innerRadius = Math.max(0, borderRadius - 1);

  const surface = (
    <LinearGradient
      colors={[borderColor, colors.glassLine, colors.borderSoft]}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={[
        styles.rim,
        {
          borderRadius,
          shadowColor: glowColor ?? colors.shadowInk,
          shadowOpacity: glowColor ? 0.42 : 0.26,
          shadowRadius: glowColor ? 22 : 16,
          shadowOffset: { width: 0, height: glowColor ? 0 : 8 },
          elevation: glowColor ? 12 : 6,
        },
      ]}
    >
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.surface,
          {
            borderRadius: innerRadius,
            padding: padded ? 16 : 0,
          },
        ]}
      >
        {sheen ? (
          <LinearGradient
            colors={gradients.gloss}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sheen}
            pointerEvents="none"
          />
        ) : null}
        {children}
      </LinearGradient>
    </LinearGradient>
  );

  if (!onPress) return <View style={style}>{surface}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={style}
      onPressIn={() => {
        scale.value = withSpring(0.978, motion.spring);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, motion.spring);
      }}
    >
      <Animated.View style={animatedStyle}>{surface}</Animated.View>
    </Pressable>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

const styles = StyleSheet.create({
  rim: {
    padding: 1,
  },
  surface: {
    overflow: 'hidden',
  },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
    opacity: 0.5,
  },
  divider: { height: 1, backgroundColor: colors.borderSoft, opacity: 0.9 },
});
