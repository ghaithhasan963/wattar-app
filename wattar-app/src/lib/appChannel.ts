/**
 * Wattar App — قناة التوزيع الحالية
 * -----------------------------------
 * `full`       : النسخة الكاملة (APK مباشر/موقع) — شحن يدوي بالوكلاء + سحب المضيفين عبر الإدارة.
 * `playstore`  : نسخة Google Play — الشحن عبر Google Play Billing فقط، وبلا أي واجهة
 *                شحن يدوي أو سحب نقدي (متطلب سياسات Google: العملة المشتراة عبر المتجر
 *                ترفيهية غير قابلة للاستبدال بنقود، والسحب النقدي يديره المكتب خارج المتجر).
 *
 * تُحدَّد القناة عند البناء عبر متغير البيئة EXPO_PUBLIC_APP_CHANNEL (انظر eas.json).
 */
export type AppChannel = 'full' | 'playstore';

const RAW_CHANNEL = (process.env.EXPO_PUBLIC_APP_CHANNEL ?? 'full').trim().toLowerCase();

export const APP_CHANNEL: AppChannel = RAW_CHANNEL === 'playstore' ? 'playstore' : 'full';

/** نسخة متجر Google Play: بلا شحن يدوي، بلا سحب نقدي، الشراء عبر Play Billing فقط. */
export const IS_PLAY_STORE_BUILD = APP_CHANNEL === 'playstore';
