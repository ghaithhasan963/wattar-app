/**
 * Wattar — تأثير الدخول (ميزة المتجر).
 * طبقة متحركة تعرض مرة واحدة عند دخول الغرفة للمالك المفعّل التأثير.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { StoreFeature } from '@/lib/storeFeatures';
import { colors, fonts } from '@/lib/theme';

const EFFECT_MS = 2600;

export function EntryEffectOverlay({
  visible,
  feature,
  userName,
  onDone,
}: {
  visible: boolean;
  feature: StoreFeature | null;
  userName: string;
  onDone: () => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      progress.setValue(0);
      return;
    }
    Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 480, easing: Easing.out(Easing.back(1.3)), useNativeDriver: true }),
      Animated.delay(EFFECT_MS - 480 - 430),
      Animated.timing(progress, { toValue: 0, duration: 430, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) onDone();
    });
  }, [visible, progress, onDone]);

  if (!visible || !feature) return null;

  const emojiScale = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.2, 1.12, 1] });
  const spin = progress.interpolate({ inputRange: [0, 1], outputRange: ['-50deg', '0deg'] });
  const copyOpacity = progress.interpolate({ inputRange: [0.2, 0.7, 1], outputRange: [0, 1, 1] });
  const copyTranslate = progress.interpolate({ inputRange: [0.2, 1], outputRange: [14, 0] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <LinearGradient
          colors={[`${feature.colorA}33`, 'rgba(4,8,16,0.10)', `${feature.colorB}26`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <View style={styles.center}>
        <Animated.View style={{ opacity: progress, transform: [{ scale: emojiScale }, { rotate: spin }] }}>
          <View style={[styles.emojiHalo, { borderColor: feature.colorA, shadowColor: feature.colorA }]}>
            <Text style={styles.emoji}>{feature.emoji}</Text>
          </View>
        </Animated.View>
        <Animated.View style={{ opacity: copyOpacity, transform: [{ translateY: copyTranslate }], alignItems: 'center', gap: 6 }}>
          <Text style={[styles.entryLine, { color: feature.colorA }]}>{feature.name_ar}</Text>
          <Text style={styles.userName}>{userName}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  emojiHalo: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    backgroundColor: 'rgba(4, 8, 16, 0.72)',
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 12,
  },
  emoji: { fontSize: 54 },
  entryLine: {
    fontSize: 17,
    fontFamily: fonts.black,
    textAlign: 'center',
  },
  userName: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
});
