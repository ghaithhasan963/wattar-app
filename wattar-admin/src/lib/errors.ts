/**
 * Wattar Admin — استخراج رسالة خطأ مقروءة من أي شكل استثناء.
 *
 * supabase-js v2 يعيد PostgrestError ككائن خام وليس instanceof Error،
 * لذا فإن الاعتماد على instanceof Error وحده يبتلع رسالة قاعدة البيانات
 * الحقيقية (دالة مفقودة، عمود غير موجود، رفض RLS...) ويعرض رسالة عامة
 * لا تفيد في التشخيص. هذه الدالة تتعامل مع كل الأشكال المعروفة.
 */
export function getErrorMessage(caught: unknown, fallback: string): string {
  if (typeof caught === 'string' && caught.trim()) return caught;
  if (caught && typeof caught === 'object' && 'message' in caught) {
    const message = (caught as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  if (caught instanceof Error && caught.message) return caught.message;
  return fallback;
}
