# M10.1 — تشخيص عدم وصول رموز التحقق (OTP) — 2026-11-29

## الخلاصة
**المشكلة إعدادات Supabase على الخادم، لا خلل في تطبيق العميل ولا في Edge Function.**
مزوّد الهاتف (Phone provider) **معطّل** في مشروع Supabase، لذلك `auth.sendOtp` يُرفض قبل إرسال أي رسالة. لا يوجد كود ناقص في المستودع يسبب هذا.

## الدليل المباشر (فحص حيّ من هذا الحاسوب)

| الفحص | النتيجة |
|---|---|
| `GET /auth/v1/health` بالمفتاح العام | `200` — المفتاح سليم والمشروع reachable |
| `GET /auth/v1/settings` | `{"external":{"email":true,"phone":false,"google":true,"facebook":false,...},"disable_signup":false,"mailer_autoconfirm":false,"phone_autoconfirm":false,"sms_provider":"twilio"}` — `phone:false` صريحاً. `sb-request-id: 01a228f1-ab8d-74a5-a385-1508ee6525ca`، `Date: Sun, 29 Nov 2026 20:14:17 GMT` |
| `POST /auth/v1/otp` بجسم `{"phone":"+10000000000","channel":"sms"}` | `400` مع `x-sb-error-code: phone_provider_disabled` و`{"code":400,"error_code":"phone_provider_disabled","msg":"Unsupported phone provider"}`. `sb-request-id: 01a228f1-180d-7d21-9191-93c490253de2`، `Date: Sun, 29 Nov 2026 20:13:39 GMT` |
| `POST /functions/v1/auth-send-phone-otp` برقم بصيغة دولية صحيحة | الدالة منشورة وتستجيب، لكنها تُعيد `400 {"error":"OTP_REQUEST_FAILED"}` لأنها تستدعي `signInWithOtp` وتُترجم خطأ Supabase إلى رسالة عربية عامة |
| نفس الدالة برقم غير صالح | `400 {"error":"INVALID_PHONE"}` — إذن التحقق والتدقيق يعملان قبل خطوة الإرسال |

> استُخدم رقم اختبار وهمي غير قابل للتخصيص (`+10000000000`) لتجنّب إرسال رسالة لشخص حقيقي.

## مسار الكود (سليم)
1. `wattar-app/app/(auth)/login.tsx` → `signInWithPhone(phone)` ثم الانتقال إلى `verify`.
2. `wattar-app/src/store/auth.ts:266` → استدعاء `callFunction('auth-send-phone-otp', { phone })`.
3. `wattar-functions/functions/auth-send-phone-otp/index.ts` → تحديد المعدّل + `supabase.auth.signInWithOtp({ phone, channel: 'sms' })`.
4. `verify.tsx` → `supabase.auth.verifyOtp({ phone, token, type: 'sms' })` (متوافق مع OTP الذي ينشئه Supabase Auth).

أي أن السلسلة مكتملة، وتنكسر فقط عند الخطوة 3 بسبب رفض الخادم.

## ما يترتب على الإعدادات الحالية
- **إرسال SMS للمستخدمين: مستحيل الآن** — يحتاج تفعيل Phone provider وربط Twilio بيانات صالحة ورصيد.
- **التسجيل ببريد جديد: غير مكتمل** — `mailer_autoconfirm:false` وSMTP غير مضبوط، فلا تصل رسالة التأكيد.
- **الدخول بحساب بريد موجود: ممكن** — `email:true`، و`signInWithPassword` لا يحتاج SMTP.
- **Google: مفعّل** (`google:true`)، لكن على معاينة الويب يحتاج `http://localhost:19006/callback` مضافاً إلى Redirect URLs؛ مسار الجوال يستخدم `wattar://callback`.

## الخيارات المتاحة (بدون إرسال أي سر في المحادثة)
1. **الأسرع للاختبار الآن:** استخدام حساب بريد موجود وكلمة مرور معروفة عبر «الدخول بالبريد الإلكتروني» — لا SMS ولا SMTP مطلوبين.
2. **حساب اختبار جديد:** من Supabase Dashboard → Authentication → Users → Add user، إنشاء مستخدم بالبريد وكلمة مرور مع تفعيل Auto Confirm، ثم الدخول به من التطبيق.
3. **تفعيل OTP الهاتف نهائياً:** من Supabase Dashboard → Authentication → Providers → Phone: تفعيل المزوّد، إدخال بيانات Twilio (Account SID / Auth Token / From Number) وحفظها، ثم إعادة المحاولة. تُبقى الأسرار داخل لوحة Supabase ولا تُرسل هنا.
4. **تسجيل البريد بالكامل:** ضبط SMTP في Supabase ليصل رابط التأكيد.

## الحالة
البند **BLOCKED على إعداد الخادم**؛ لا تُجرى تغييرات على الكود لأنها لن تُصلح السبب. بعد تفعيل المزوّد يُعاد الفحص ويُحدَّث هذا التقرير بنتيجة حقيقية (طلب/سجل فعلي).
