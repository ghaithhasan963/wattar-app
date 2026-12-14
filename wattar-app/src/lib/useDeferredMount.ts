import { useEffect, useState } from 'react';
import { InteractionManager } from 'react-native';

/**
 * يُرجع true بعد استقرار التفاعلات المعلّقة (مثل انتقال التنقل بين الشاشات).
 * يُستخدم لتأجيل الطبقات التزيينية الثقيلة (شرارات/أشعة/أيقونات طافية) كي تُرسم
 * الشاشة الأساسية فوراً ويظهر الزخرف بعد اكتمال الانتقال — بدل تجميد إطار
 * الفتح على الأجهزة المتوسطة والضعيفة.
 */
export function useDeferredMount(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let settled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      settled = true;
      setReady(true);
    });
    return () => {
      if (!settled) task.cancel();
    };
  }, []);
  return ready;
}
