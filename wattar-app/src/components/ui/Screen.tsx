/**
 * Screen — خلفية متدرجة + هالات محيطية + منطقة آمنة، تُستخدم كجذر لكل شاشة جديدة.
 *
 * الهالات طبقة ساكنة (SVG) لا تتحرك، لذلك لا تكلّف إطاراً واحداً على الأجهزة
 * المتوسطة، وتمنح السطح عمقاً بدل اللون المسطّح.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gradients } from '@/lib/theme';

export type AmbientVariant = 'default' | 'warm' | 'cool';

function ambientRamp(variant: AmbientVariant) {
  if (variant === 'warm') {
    return { top: colors.gold, side: colors.primary, bottom: colors.teal };
  }
  if (variant === 'cool') {
    return { top: colors.blue, side: colors.teal, bottom: colors.primary };
  }
  return { top: colors.primary, side: colors.blue, bottom: colors.teal };
}

/**
 * هالات محيطية ثابتة. تُصدَّر مستقلة كي تستخدمها الشاشات التي تبني جذرها بنفسها.
 */
export function AmbientBackdrop({
  variant = 'default',
  intensity = 1,
}: {
  variant?: AmbientVariant;
  intensity?: number;
}) {
  const rawId = React.useId();
  const id = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const ramp = ambientRamp(variant);
  const topId = `amb-top-${id}`;
  const sideId = `amb-side-${id}`;
  const bottomId = `amb-bottom-${id}`;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={topId} cx="86%" cy="-8%" rx="78%" ry="62%">
            <Stop offset="0" stopColor={ramp.top} stopOpacity={0.34 * intensity} />
            <Stop offset="0.5" stopColor={ramp.top} stopOpacity={0.11 * intensity} />
            <Stop offset="1" stopColor={ramp.top} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={sideId} cx="-12%" cy="46%" rx="60%" ry="54%">
            <Stop offset="0" stopColor={ramp.side} stopOpacity={0.20 * intensity} />
            <Stop offset="0.6" stopColor={ramp.side} stopOpacity={0.05 * intensity} />
            <Stop offset="1" stopColor={ramp.side} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={bottomId} cx="62%" cy="108%" rx="70%" ry="48%">
            <Stop offset="0" stopColor={ramp.bottom} stopOpacity={0.16 * intensity} />
            <Stop offset="1" stopColor={ramp.bottom} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${topId})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${sideId})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${bottomId})`} />
      </Svg>
      <LinearGradient
        colors={gradients.vignette}
        locations={[0, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function Screen({
  children,
  style,
  topInset = true,
  bottomInset = false,
  gradient = gradients.screen,
  ambient = true,
  ambientVariant = 'default',
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  topInset?: boolean;
  bottomInset?: boolean;
  gradient?: readonly [string, string, ...string[]];
  ambient?: boolean;
  ambientVariant?: AmbientVariant;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, style]}>
      <LinearGradient
        colors={gradient}
        locations={gradient.length >= 3 ? [0, 0.45, 1] : undefined}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {ambient ? <AmbientBackdrop variant={ambientVariant} /> : null}
      <View
        style={{
          flex: 1,
          paddingTop: topInset ? insets.top : 0,
          paddingBottom: bottomInset ? insets.bottom : 0,
        }}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.backgroundDeep },
});
