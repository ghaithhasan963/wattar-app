/**
 * Screen — خلفية متدرجة + هالات محيطية + منطقة آمنة، تُستخدم كجذر لكل شاشة جديدة.
 *
 * الهالات صورة PNG مخبوزة مسبقاً (scripts/gen-ambient.mjs) بدل 3 مستطيلات SVG
 * بتدرجات قطنية + تدرج vignette بملء الشاشة — خمس طبقات alpha متراكبة كانت
 * ترسم كل بكسل ~6 مرات كل إطار (overdraw ثقيل على GPU الهاتف). الآن:
 * صورة واحدة رخيصة + تدرج vignette الأصلي. لتغيير شكل الهالات: عدّل
 * GLOWS في scripts/gen-ambient.mjs ثم أعد تشغيله.
 */
import React from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gradients } from '@/lib/theme';

export type AmbientVariant = 'default' | 'warm' | 'cool';

const AMBIENT_IMAGES: Record<AmbientVariant, number> = {
  default: require('../../../assets/ambient/default.png'),
  warm: require('../../../assets/ambient/warm.png'),
  cool: require('../../../assets/ambient/cool.png'),
};

/**
 * هالات محيطية ثابتة كطبقة صورة واحدة. تُصدَّر مستقلة كي تستخدمها الشاشات التي
 * تبني جذرها بنفسها. `intensity` تُطبَّق كشفافية على الطبقة (التراكب ألفا خطي
 * فالنتيجة مطابقة لتخفيف كل الألوان بالمعامل نفسه).
 */
export function AmbientBackdrop({
  variant = 'default',
  intensity = 1,
}: {
  variant?: AmbientVariant;
  intensity?: number;
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={AMBIENT_IMAGES[variant]}
        style={[StyleSheet.absoluteFill, intensity !== 1 ? { opacity: intensity } : undefined]}
        resizeMode="stretch"
      />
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
