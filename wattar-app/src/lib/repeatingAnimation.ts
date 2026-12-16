import { Animated } from 'react-native';

/**
 * تكرار أنيميشن يدوي — بديل موثوق لـ Animated.loop.
 *
 * لماذا: على المعمارية الجديدة (Fabric / RN 0.86) أُبلغ عن حالات لا تُكرّر فيها
 * NativeAnimated حلقات Animated.loop بuseNativeDriver — تُنفَّذ مرة ثم تتجمد،
 * فتبدو الزخارف واللف الانتظاري «ميتة» على الأجهزة رغم عملها على الويب.
 * الحل: كل دورة timing/sequence عادي (آلية مثبتة العمل)، والـJS يعيد تشغيل
 * الدورة التالية من callback الإكمال — حمل JS مهمل (إعادة تشغيل كل بضع مئات ms).
 */
export interface RepeatHandle {
  stop(): void;
}

export function repeatAnimation(
  make: () => Animated.CompositeAnimation,
  onIteration?: () => void,
): RepeatHandle {
  let alive = true;
  let current: Animated.CompositeAnimation | null = null;

  const start = () => {
    if (!alive) return;
    const anim = make();
    current = anim;
    anim.start(({ finished }) => {
      current = null;
      if (finished && alive) {
        onIteration?.();
        start();
      }
    });
  };

  start();

  return {
    stop() {
      alive = false;
      current?.stop();
      current = null;
    },
  };
}
