import { useEffect, useState } from 'react';

/**
 * يُرجع true بعد ثبات قصير من تركيب الشاشة (~360ms — بعد اكتمال انتقال التنقل).
 *
 * ملاحظة تنفيذية: كان يعتمد على InteractionManager.runAfterInteractions، لكن حلقات
 * Animated.loop اللانهائية (الزخارف المحيطة) تحجز مقبض تفاعل على native وقد تؤجّل
 * الاستدعاء إلى ما لا نهاية — فلا تظهر الزخارف على الهاتف إطلاقاً. مؤقّت محدّد
 * سلوكه مضمون على كل المنصات ويحقق الهدف نفسه: الشاشة الأساسية فوراً والزخرف بعدها.
 */
export function useDeferredMount(delayMs = 360): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);
  return ready;
}
