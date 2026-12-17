/**
 * مفاتيح Idempotency مستقرة لعمليات المال في لوحة الإدارة.
 *
 * المشكلة: توليد `crypto.randomUUID()` داخل onClick يولّد مفتاحاً جديداً في *كل محاولة*،
 * فإذا فشل الطلب بعد أن أنفّذه السيرفر (timeout/انقطاع شبكة) وأعاد الإداري الضغط،
 * يصبح عمل مزدوج رغم أن السيرفر يدعم التكرار عبر المفتاح.
 *
 * الحل: نفس البصمة (fingerprint) ⇒ نفس المفتاح عبر المحاولات، حتى ينجح الطلب.
 * عند النجاح نادِ `clearIdempotencyKey` حتى تعمل العملية المتطابقة لاحقاً كمفتاح جديد.
 *
 * إضافةً لذلك `crypto.randomUUID` متوفر فقط في السياقات الآمنة (HTTPS/localhost)؛
 * لو فُتحت اللوحة عبر HTTP محلي يرمي TypeError قبل أي catch — المولّد البديل هنا يمنع ذلك.
 */

const keys = new Map<string, string>();

function fallbackUuid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** مفتاح مستقر لنفس البصمة؛ يُعاد استخدامه عبر المحاولات الفاشلة حتى يستدعى clearIdempotencyKey. */
export function stableIdempotencyKey(fingerprint: string): string {
  const existing = keys.get(fingerprint);
  if (existing) return existing;
  const key = `${fingerprint}-${fallbackUuid()}`;
  keys.set(fingerprint, key);
  return key;
}

/** يُستدعى بعد نجاح العملية حتى لا يُعاد استخدام المفتاح في عملية لاحقة متطابقة. */
export function clearIdempotencyKey(fingerprint: string): void {
  keys.delete(fingerprint);
}
