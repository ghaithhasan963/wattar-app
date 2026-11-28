/**
 * MessageEntrance — دخول ناعم لرسائل المحادثة الجديدة فقط (لا يُعاد تشغيله لرسائل قديمة).
 * يعمل على السائق الأصلي ويُعطَّل مع reduceMotion أو عند animate=false.
 */
import React, { useEffect } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { usePreferencesStore } from '@/store/preferences';

export function MessageEntrance({
  children,
  style,
  animate = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  animate?: boolean;
}) {
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const shouldAnimate = animate && !reduceMotion;
  const progress = useSharedValue(shouldAnimate ? 0 : 1);

  useEffect(() => {
    if (!shouldAnimate) {
      progress.value = 1;
      return;
    }
    progress.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [progress, shouldAnimate]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 10 }],
  }));

  return <Animated.View style={[animatedStyle, style]}>{children}</Animated.View>;
}
